import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildStudio } from '../scripts/build-studio.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const WORKFLOWS_DIR = join(REPO_ROOT, '.github/workflows');
const EXPECTED_WORKFLOWS = ['ci.yml', 'pages.yml', 'release.yml', 'validate-theme-pr.yml'];

const UNSAFE_RUN_EXPRESSION_RE = /\$\{\{\s*([^}]+?)\s*\}\}/g;
const DANGEROUS_CONTEXT_RE = /\b(?:github\.event(?:\.[a-z0-9_]+)*|github\.head_ref|inputs(?:\.[a-z0-9_-]+)*)\b/i;

function listWorkflowFiles() {
  return readdirSync(WORKFLOWS_DIR)
    .filter(name => /\.ya?ml$/i.test(name))
    .sort();
}

function parseYamlFile(filePath) {
  const raw = execFileSync(
    'ruby',
    [
      '-ryaml',
      '-rjson',
      '-e',
      'doc = YAML.safe_load(File.read(ARGV[0])); puts JSON.generate(doc)',
      filePath,
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(raw);
}

function getTriggers(workflowDoc) {
  // YAML 1.1 (Ruby Psych) parses an unquoted `on:` key as boolean `true`, which JSON serializes as `"true"`.
  return workflowDoc.on ?? workflowDoc.true;
}

function findUnsafeRunInterpolations(runScript) {
  if (typeof runScript !== 'string') return [];
  const findings = [];
  for (const match of runScript.matchAll(UNSAFE_RUN_EXPRESSION_RE)) {
    const expr = match[1].trim();
    findings.push({
      raw: match[0],
      expr,
      dangerousContext: DANGEROUS_CONTEXT_RE.test(expr),
    });
  }
  return findings;
}

function extractInlineNodeScript(runScript) {
  const match = runScript.match(/node --input-type=module <<'EOF'\n([\s\S]*?)\nEOF/);
  assert.ok(match, 'Expected inline `node --input-type=module <<\'EOF\' ... EOF` script block');
  return match[1];
}

function makeTempDir(t, prefix = 'ab-workflows-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('all .github/workflows/*.yml files are valid YAML with explicit least-privilege permissions and concurrency', () => {
  const files = listWorkflowFiles();
  for (const required of EXPECTED_WORKFLOWS) {
    assert.ok(files.includes(required), `Missing expected workflow file: ${required}`);
  }

  for (const file of files) {
    const filePath = join(WORKFLOWS_DIR, file);
    const doc = parseYamlFile(filePath);
    assert.equal(typeof doc, 'object', `${file} must parse to a YAML mapping`);
    assert.ok(doc && !Array.isArray(doc), `${file} root must be a mapping`);
    assert.ok(typeof doc.name === 'string' && doc.name.trim().length > 0, `${file} must declare a workflow name`);

    const triggers = getTriggers(doc);
    assert.ok(triggers !== undefined && triggers !== null, `${file} must declare trigger(s) under on:`);

    // Explicit least-privilege top-level permissions.
    assert.equal(typeof doc.permissions, 'object', `${file} must declare explicit top-level permissions`);
    assert.ok(doc.permissions && !Array.isArray(doc.permissions), `${file} permissions must be a mapping`);
    assert.equal(doc.permissions.contents, 'read', `${file} top-level permissions.contents must be 'read'`);
    for (const [scope, level] of Object.entries(doc.permissions)) {
      assert.notEqual(level, 'write', `${file} must not grant top-level write permission (${scope}: write)`);
      assert.notEqual(level, 'write-all', `${file} must not grant write-all`);
    }

    // Safe concurrency group declared on every workflow.
    assert.equal(typeof doc.concurrency, 'object', `${file} must declare a concurrency group`);
    assert.ok(typeof doc.concurrency?.group === 'string' && doc.concurrency.group.trim().length > 0, `${file} concurrency.group must be non-empty`);

    // Jobs and job-level permissions audit.
    assert.equal(typeof doc.jobs, 'object', `${file} must declare jobs`);
    const jobEntries = Object.entries(doc.jobs);
    assert.ok(jobEntries.length > 0, `${file} must declare at least one job`);

    for (const [jobId, job] of jobEntries) {
      if (job.permissions) {
        assert.equal(typeof job.permissions, 'object', `${file}:${jobId} permissions must be a mapping`);
        for (const [scope, level] of Object.entries(job.permissions)) {
          if (level !== 'read' && level !== 'none') {
            const allowedElevation =
              (file === 'pages.yml' && jobId === 'deploy' && (scope === 'pages' || scope === 'id-token') && level === 'write') ||
              (file === 'release.yml' && jobId === 'release' && scope === 'contents' && level === 'write');
            assert.ok(
              allowedElevation,
              `${file}:${jobId} has unexpected elevated permission ${scope}: ${level}`,
            );
          }
        }
      }

      for (const step of job.steps ?? []) {
        if (typeof step.uses === 'string' && step.uses.startsWith('actions/checkout@')) {
          assert.equal(
            step.with?.['persist-credentials'],
            false,
            `${file}:${jobId} actions/checkout should set persist-credentials: false`,
          );
        }
      }
    }
  }
});

test('zero unsafe ${{ github.event.* }} or ${{ github.head_ref }} shell injection vectors in any workflow run: block', () => {
  // Self-test our detector against classic GitHub Actions shell injection payloads.
  const samples = [
    'echo "${{ github.event.pull_request.title }}"',
    'echo ${{ github.event.issue.body }}',
    'git checkout ${{ github.head_ref }}',
    'echo ${{ github.event.comment.body }}',
  ];
  for (const sample of samples) {
    const hits = findUnsafeRunInterpolations(sample);
    assert.ok(hits.length > 0 && hits.some(h => h.dangerousContext), `Detector failed to catch unsafe sample: ${sample}`);
  }

  for (const file of listWorkflowFiles()) {
    const doc = parseYamlFile(join(WORKFLOWS_DIR, file));
    for (const [jobId, job] of Object.entries(doc.jobs ?? {})) {
      for (const [idx, step] of (job.steps ?? []).entries()) {
        if (typeof step.run !== 'string') continue;
        const hits = findUnsafeRunInterpolations(step.run);
        assert.deepEqual(
          hits,
          [],
          `${file}:${jobId}:step[${idx}] (${step.name ?? 'unnamed'}) contains direct \${{ ... }} interpolation in run: ${JSON.stringify(hits)}`,
        );
      }
    }
  }
});

test('ci.yml configures concurrency, Ubuntu full E2E/Studio/packaging job, and macOS/Windows cross-OS matrix', () => {
  const ci = parseYamlFile(join(WORKFLOWS_DIR, 'ci.yml'));

  assert.equal(
    ci.concurrency['cancel-in-progress'],
    "${{ github.ref != 'refs/heads/main' }}",
    'ci.yml must cancel in-progress runs on non-main branches',
  );

  // Ubuntu full job.
  const checkJob = ci.jobs.check;
  assert.ok(checkJob, 'ci.yml must define check job');
  assert.equal(checkJob['runs-on'], 'ubuntu-latest');
  assert.equal(checkJob.env?.CI, 'true');

  const checkRuns = checkJob.steps.map(step => step.run ?? '').join('\n');
  assert.ok(checkRuns.includes('npm run check'), 'ci.yml check job must run npm run check');
  assert.ok(checkRuns.includes('npm run validate:recipes'), 'ci.yml check job must run npm run validate:recipes');
  assert.ok(
    checkRuns.includes('node --test --test-concurrency=1 tests/*.test.mjs'),
    'ci.yml check job must run sequential full test suite with --test-concurrency=1',
  );
  assert.ok(checkRuns.includes('npm run build:studio'), 'ci.yml check job must run npm run build:studio');
  for (const artifact of ['catalog.json', 'sitemap.xml', 'robots.txt', 'manifest.webmanifest', 'icon.svg']) {
    assert.ok(checkRuns.includes(artifact), `ci.yml check job must smoke-verify ${artifact}`);
  }
  assert.ok(checkRuns.includes('npm run package:extension'), 'ci.yml check job must package Chromium extension');
  assert.ok(checkRuns.includes('npm run package:extension:firefox'), 'ci.yml check job must package Firefox extension');
  assert.ok(checkRuns.includes('npm pack --dry-run'), 'ci.yml check job must verify npm pack --dry-run');

  const uploadArtifacts = checkJob.steps
    .filter(step => typeof step.uses === 'string' && step.uses.startsWith('actions/upload-artifact@'))
    .map(step => step.with?.name);
  assert.ok(uploadArtifacts.includes('agent-bubbles-extension'), 'ci.yml must upload Chromium extension artifact');
  assert.ok(uploadArtifacts.includes('agent-bubbles-extension-firefox'), 'ci.yml must upload Firefox extension artifact');

  // Cross-OS compatibility matrix job (per-OS split via matrix.include).
  const crossOs = ci.jobs['cross-os'];
  assert.ok(crossOs, 'ci.yml must define cross-os job');
  assert.equal(crossOs['runs-on'], '${{ matrix.os }}');
  assert.equal(crossOs.strategy?.['fail-fast'], false);

  const include = crossOs.strategy?.matrix?.include;
  assert.ok(Array.isArray(include), 'cross-os must split suites per OS using strategy.matrix.include');
  const macEntry = include.find(entry => entry.os === 'macos-latest');
  const winEntry = include.find(entry => entry.os === 'windows-latest');
  assert.ok(macEntry, 'cross-os matrix.include must contain macos-latest');
  assert.ok(winEntry, 'cross-os matrix.include must contain windows-latest');

  const macSuites = String(macEntry.suites ?? '').trim().split(/\s+/).filter(Boolean);
  const winSuites = String(winEntry.suites ?? '').trim().split(/\s+/).filter(Boolean);

  const expectedMacSuites = [
    'tests/harmony.test.mjs',
    'tests/native-theme.test.mjs',
    'tests/import-theme.test.mjs',
    'tests/contrast.test.mjs',
    'tests/diff-and-starters.test.mjs',
    'tests/sdk-types-schema.test.mjs',
    'tests/cli-apply-and-version.test.mjs',
    'tests/cli-harmony.test.mjs',
    'tests/cli-superpowers.test.mjs',
    'tests/a11y-security-audit.test.mjs',
    'tests/package-contents.test.mjs',
  ];
  const expectedWinSuites = [
    'tests/harmony.test.mjs',
    'tests/import-theme.test.mjs',
    'tests/contrast.test.mjs',
    'tests/diff-and-starters.test.mjs',
    'tests/sdk-types-schema.test.mjs',
    'tests/cli-apply-and-version.test.mjs',
    'tests/cli-harmony.test.mjs',
    'tests/cli-superpowers.test.mjs',
    'tests/a11y-security-audit.test.mjs',
    'tests/package-contents.test.mjs',
  ];
  const excludedWinSuites = [
    'tests/native-theme.test.mjs',
  ];

  assert.deepEqual(macSuites, expectedMacSuites, 'macos-latest cross-os entry must run all 11 suites');
  assert.deepEqual(winSuites, expectedWinSuites, 'windows-latest cross-os entry must run all 10 Windows-compatible suites');
  for (const forbidden of excludedWinSuites) {
    assert.ok(!winSuites.includes(forbidden), `windows-latest cross-os entry must exclude ${forbidden}`);
  }
  for (const suite of new Set([...macSuites, ...winSuites])) {
    assert.ok(existsSync(join(REPO_ROOT, suite)), `cross-os matrix references non-existent test file: ${suite}`);
  }

  // Windows LF line-ending preservation step must run before actions/checkout.
  const lfStepIdx = crossOs.steps.findIndex(
    step =>
      step.if === "runner.os == 'Windows'" &&
      typeof step.run === 'string' &&
      step.run.includes('git config --global core.autocrlf false') &&
      step.run.includes('git config --global core.eol lf'),
  );
  const checkoutIdx = crossOs.steps.findIndex(
    step => typeof step.uses === 'string' && step.uses.startsWith('actions/checkout@'),
  );
  assert.ok(lfStepIdx >= 0, 'cross-os must configure LF line endings on Windows');
  assert.ok(checkoutIdx > lfStepIdx, 'Windows LF git config step must run BEFORE actions/checkout');

  const crossRuns = crossOs.steps.map(step => step.run ?? '').join('\n');
  assert.ok(crossRuns.includes('npm run check'), 'cross-os must run npm run check');
  assert.ok(crossRuns.includes('npm run validate:recipes'), 'cross-os must run npm run validate:recipes');
  assert.ok(crossRuns.includes('--test-concurrency=1'), 'cross-os must run tests with --test-concurrency=1');

  const suiteStep = crossOs.steps.find(step => step.env?.TEST_SUITES === '${{ matrix.suites }}');
  assert.ok(suiteStep, 'cross-os test step must pass matrix.suites via env.TEST_SUITES');
  assert.ok(suiteStep.run.includes('--test-concurrency=1'), 'cross-os test step must pass --test-concurrency=1');

  for (const step of crossOs.steps) {
    if (typeof step.run === 'string') {
      assert.ok(!/\\\r?\n/.test(step.run), 'cross-os run commands must avoid bash-only backslash line continuations for Windows PowerShell compatibility');
    }
  }
});

test('pages.yml verifies Studio platform artifacts before uploading Pages artifact and its smoke script passes on real build', async t => {
  const pages = parseYamlFile(join(WORKFLOWS_DIR, 'pages.yml'));
  const buildSteps = pages.jobs.build?.steps ?? [];

  const buildIdx = buildSteps.findIndex(step => typeof step.run === 'string' && step.run.includes('npm run build:studio'));
  const verifyIdx = buildSteps.findIndex(step => typeof step.run === 'string' && step.run.includes('catalog.json'));
  const uploadIdx = buildSteps.findIndex(step => typeof step.uses === 'string' && step.uses.startsWith('actions/upload-pages-artifact@'));

  assert.ok(buildIdx >= 0, 'pages.yml must run npm run build:studio');
  assert.ok(verifyIdx > buildIdx, 'pages.yml must verify Studio artifacts after npm run build:studio');
  assert.ok(uploadIdx > verifyIdx, 'pages.yml must verify Studio artifacts BEFORE uploading Pages artifact');

  const verifyRun = buildSteps[verifyIdx].run;
  for (const token of [
    'index.html',
    'market/index.html',
    'catalog.json',
    'schemaVersion',
    'themeCount >= 30',
    'sitemap.xml',
    'robots.txt',
    'manifest.webmanifest',
    'icon.svg',
  ]) {
    assert.ok(verifyRun.includes(token), `pages.yml verification step must check ${token}`);
  }

  // Execute the EXACT inline smoke scripts from both pages.yml and ci.yml against a real temp Studio build.
  const outDir = join(makeTempDir(t, 'ab-pages-smoke-'), 'dist-studio');
  await buildStudio({ out: outDir });

  const pagesScript = extractInlineNodeScript(verifyRun);
  const passPages = spawnSync(process.execPath, ['--input-type=module', '-e', pagesScript], {
    cwd: REPO_ROOT,
    env: { ...process.env, STUDIO_DIR: outDir },
    encoding: 'utf8',
  });
  assert.equal(passPages.status, 0, `pages.yml smoke script failed:\n${passPages.stderr}\n${passPages.stdout}`);

  const ci = parseYamlFile(join(WORKFLOWS_DIR, 'ci.yml'));
  const ciSmokeStep = ci.jobs.check.steps.find(step => typeof step.run === 'string' && step.run.includes('catalog.json'));
  assert.ok(ciSmokeStep, 'ci.yml must include Studio smoke verification step');
  const ciScript = extractInlineNodeScript(ciSmokeStep.run);
  const passCi = spawnSync(process.execPath, ['--input-type=module', '-e', ciScript], {
    cwd: REPO_ROOT,
    env: { ...process.env, STUDIO_DIR: outDir },
    encoding: 'utf8',
  });
  assert.equal(passCi.status, 0, `ci.yml smoke script failed:\n${passCi.stderr}\n${passCi.stdout}`);

  // Negative check: removing catalog.json must fail the verification gate.
  rmSync(join(outDir, 'catalog.json'));
  const failPages = spawnSync(process.execPath, ['--input-type=module', '-e', pagesScript], {
    cwd: REPO_ROOT,
    env: { ...process.env, STUDIO_DIR: outDir },
    encoding: 'utf8',
  });
  assert.notEqual(failPages.status, 0, 'pages.yml smoke script must fail when catalog.json is missing');
});

test('validate-theme-pr.yml validates recipes, WCAG contrast & XSS safety, writes $GITHUB_STEP_SUMMARY, and passes on all repo recipes', t => {
  const wf = parseYamlFile(join(WORKFLOWS_DIR, 'validate-theme-pr.yml'));
  const triggers = getTriggers(wf);

  assert.ok(triggers.pull_request, 'validate-theme-pr.yml must trigger on pull_request');
  assert.ok(Object.hasOwn(triggers, 'workflow_dispatch'), 'validate-theme-pr.yml must support workflow_dispatch');
  const paths = triggers.pull_request.paths ?? [];
  for (const requiredPath of [
    'examples/recipes/**',
    'playground/theme-pages.mjs',
    'playground/covers/**',
    'schemas/recipe.schema.json',
  ]) {
    assert.ok(paths.includes(requiredPath), `validate-theme-pr.yml pull_request.paths missing ${requiredPath}`);
  }

  assert.deepEqual(wf.permissions, { contents: 'read' });

  const job = wf.jobs['validate-themes'];
  assert.ok(job, 'validate-theme-pr.yml must define validate-themes job');
  const runs = job.steps.map(step => step.run ?? '');
  assert.ok(runs.some(r => r.includes('npm run check')), 'validate-theme-pr.yml must run npm run check');
  assert.ok(runs.some(r => r.includes('npm run validate:recipes')), 'validate-theme-pr.yml must run npm run validate:recipes');

  const auditStep = job.steps.find(step => typeof step.run === 'string' && step.run.includes('auditRecipeContrast'));
  assert.ok(auditStep, 'validate-theme-pr.yml must include inline auditRecipeContrast step');
  assert.ok(auditStep.run.includes('validateRecipe'), 'inline step must invoke validateRecipe');
  assert.ok(auditStep.run.includes('encodeShareRecipe'), 'inline step must invoke encodeShareRecipe');
  assert.ok(auditStep.run.includes('decodeShareRecipe'), 'inline step must invoke decodeShareRecipe');
  assert.ok(auditStep.run.includes('GITHUB_STEP_SUMMARY'), 'inline step must write to $GITHUB_STEP_SUMMARY');

  // Execute the EXACT inline Node script from validate-theme-pr.yml against real examples/recipes/*.json.
  const temp = makeTempDir(t, 'ab-theme-pr-');
  const summaryPath = join(temp, 'step-summary.md');
  const inlineScript = extractInlineNodeScript(auditStep.run);

  const runOk = spawnSync(process.execPath, ['--input-type=module', '-e', inlineScript], {
    cwd: REPO_ROOT,
    env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath },
    encoding: 'utf8',
  });
  assert.equal(runOk.status, 0, `validate-theme-pr.yml inline validator failed:\n${runOk.stderr}\n${runOk.stdout}`);
  assert.ok(existsSync(summaryPath), 'Inline validator must write $GITHUB_STEP_SUMMARY file');

  const summary = readFileSync(summaryPath, 'utf8');
  assert.ok(summary.includes('## Theme PR Validation Report'), 'Summary must contain report heading');
  assert.ok(summary.includes('| Recipe | Schema & XSS (Strict) | Dark WCAG 2.1 | Light WCAG 2.1 | Share Round-Trip | Status |'));

  const recipeFiles = readdirSync(join(REPO_ROOT, 'examples/recipes'))
    .filter(name => name.endsWith('.json'))
    .sort();
  assert.ok(recipeFiles.length >= 20, 'Expected example recipes in examples/recipes');
  for (const recipeFile of recipeFiles) {
    const line = summary.split('\n').find(row => row.includes(`\`${recipeFile}\``));
    assert.ok(line, `Summary table missing row for ${recipeFile}`);
    assert.ok(line.endsWith('| PASS |'), `Expected PASS row for ${recipeFile}, got: ${line}`);
  }

  // Adversarial negative test: XSS SVG data URL + low-contrast accent must fail with exit code != 0.
  const badDir = join(temp, 'bad-recipes');
  const badSummary = join(temp, 'bad-summary.md');
  mkdirSync(badDir, { recursive: true });
  writeFileSync(
    join(badDir, 'xss-and-low-contrast.json'),
    JSON.stringify({
      schemaVersion: 2,
      basePreset: 'starship',
      surface: {
        colorSource: 'custom',
        accent: '#777777',
      },
      backdrop: {
        ambient: 'wallpaper',
        wallpaper: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      },
    }),
    'utf8',
  );

  const runFail = spawnSync(process.execPath, ['--input-type=module', '-e', inlineScript], {
    cwd: REPO_ROOT,
    env: { ...process.env, RECIPES_DIR: badDir, GITHUB_STEP_SUMMARY: badSummary },
    encoding: 'utf8',
  });
  assert.notEqual(runFail.status, 0, 'Inline validator must fail on XSS / low-contrast recipe');
  const badReport = readFileSync(badSummary, 'utf8');
  assert.ok(badReport.includes('xss-and-low-contrast.json'), 'Failure summary must list offending recipe');
  assert.ok(badReport.includes('| FAIL |'), 'Failure summary table must mark offending recipe FAIL');
  assert.ok(badReport.includes('### Failures'), 'Failure summary must include Failures section');
});

test('release.yml verifies slim < 1 MB npm tarball with credited chibi pack, 0-WebP lean SVG build, Chromium & Firefox extension ZIPs + SHA256SUMS', () => {
  const wf = parseYamlFile(join(WORKFLOWS_DIR, 'release.yml'));
  const verifySteps = wf.jobs.verify?.steps ?? [];
  const releaseSteps = wf.jobs.release?.steps ?? [];

  const verifyRuns = verifySteps.map(step => step.run ?? '').join('\n');
  assert.ok(verifyRuns.includes('npm run check'), 'release.yml must run npm run check');
  assert.ok(verifyRuns.includes('npm run validate:recipes'), 'release.yml must run npm run validate:recipes');
  assert.ok(
    verifyRuns.includes('node --test --test-concurrency=1 tests/*.test.mjs'),
    'release.yml must run full test suite sequentially with --test-concurrency=1',
  );
  assert.ok(verifyRuns.includes('npm pack'), 'release.yml must pack npm tarball');
  assert.ok(verifyRuns.includes('1048576'), 'release.yml must enforce < 1 MB tarball size check');
  assert.ok(verifyRuns.includes('^package/assets/chibi/.*\\.webp$'), 'release.yml must verify the 13 credited assets/chibi/*.webp files inside npm tarball');
  assert.ok(verifyRuns.includes('package/assets/chibi/ATTRIBUTION.md'), 'release.yml must verify ATTRIBUTION.md inside npm tarball');
  assert.ok(verifyRuns.includes('build --mascot builtin-svg --lean'), 'release.yml must smoke-test --mascot builtin-svg --lean pure-SVG build');
  assert.ok(verifyRuns.includes("grep -q 'data:image/webp' \"$smoke_dir/build-svg/agent-bubbles.css\" \"$smoke_dir/build-svg/agent-bubbles.js\""), 'release.yml must verify --mascot builtin-svg --lean emits 0 data:image/webp in CSS and JS');
  assert.ok(verifyRuns.includes('npm run package:extension'), 'release.yml must package Chromium MV3 extension ZIP');
  assert.ok(verifyRuns.includes('npm run package:extension:firefox'), 'release.yml must package Firefox MV3 extension ZIP');
  assert.ok(verifyRuns.includes('test -f "$unpack_dir/ATTRIBUTION.md"'), 'release.yml must verify ATTRIBUTION.md inside extension ZIPs');
  assert.ok(verifyRuns.includes('test -f "$unpack_dir/LICENSE"'), 'release.yml must verify LICENSE inside extension ZIPs');
  assert.ok(verifyRuns.includes('assets/avatars/${persona}-idle.webp'), 'release.yml must verify bundled chibi WebP avatars inside extension ZIPs');
  assert.ok(verifyRuns.includes('sha256sum agent-bubbles-*.tgz agent-bubbles-extension.zip agent-bubbles-extension-firefox.zip > SHA256SUMS.txt'), 'release.yml must hash npm tarball and both extension ZIPs');

  const uploadStep = verifySteps.find(step => typeof step.uses === 'string' && step.uses.startsWith('actions/upload-artifact@'));
  assert.ok(uploadStep, 'release.yml verify job must upload release artifacts');
  assert.match(uploadStep.with?.path ?? '', /agent-bubbles-\*\.tgz/);
  assert.match(uploadStep.with?.path ?? '', /agent-bubbles-extension\.zip/);
  assert.match(uploadStep.with?.path ?? '', /agent-bubbles-extension-firefox\.zip/);
  assert.match(uploadStep.with?.path ?? '', /SHA256SUMS\.txt/);

  const ghRelease = releaseSteps.find(step => typeof step.uses === 'string' && step.uses.startsWith('softprops/action-gh-release@'));
  assert.ok(ghRelease, 'release.yml release job must run softprops/action-gh-release');
  assert.match(ghRelease.with?.files ?? '', /agent-bubbles-\*\.tgz/);
  assert.match(ghRelease.with?.files ?? '', /agent-bubbles-extension\.zip/);
  assert.match(ghRelease.with?.files ?? '', /agent-bubbles-extension-firefox\.zip/);
  assert.match(ghRelease.with?.files ?? '', /SHA256SUMS\.txt/);
});

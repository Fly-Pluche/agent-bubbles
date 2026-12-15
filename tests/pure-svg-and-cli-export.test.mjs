import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { BUILTIN_PRESETS } from '../src/core/recipe.mjs';
import { TARGETS } from '../src/adapters/hosts.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const examplesDir = join(repoRoot, 'examples', 'recipes');

function runCli(args, { cwd = repoRoot } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
}

function makeTempDir(t, prefix = 'ab-wave3-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function extractDeepSeekBlock(css) {
  const match = css.match(/\[data-ab-persona="deepseek"\],\s*\[data-ab-turn-persona="deepseek"\]\s*\{([\s\S]*?)\}/);
  assert.ok(match, 'Expected DeepSeek ornament block in compiled CSS');
  return match[1];
}

// ---------------------------------------------------------------------------
// 1. Pure-SVG Guarantee for --mascot builtin-svg --lean across all 4 targets
// ---------------------------------------------------------------------------

test('pure-SVG guarantee: --mascot builtin-svg --lean emits zero data:image/webp in CSS and JS across all 4 targets', t => {
  assert.deepEqual([...TARGETS], ['generic', 'antigravity', 'codex', 'dsh']);
  const dir = makeTempDir(t);

  for (const target of TARGETS) {
    // Programmatic compile API
    const pureSvgOptions = {
      target,
      recipe: { basePreset: 'qq-chibi', ornaments: { tail: 'persona-chibi' }, mascot: { enabled: true, assetPack: 'builtin-svg' } },
      lean: true,
    };
    const css = compileThemeCss(pureSvgOptions);
    const js = compileRuntimeScript(pureSvgOptions);

    assert.equal(css.includes('data:image/webp'), false, `${target} pure-SVG CSS must not contain data:image/webp`);
    assert.equal(js.includes('data:image/webp'), false, `${target} pure-SVG JS must not contain data:image/webp`);
    assert.equal(js.includes('Bundled WebP portraits: AI Gijinka'), false, `${target} pure-SVG JS must omit WebP portrait credit`);
    assert.doesNotMatch(css, /ab-webp-only:/, `${target} pure-SVG CSS must strip webp-only block markers`);
    assert.doesNotThrow(() => new Script(js), `${target} pure-SVG JS must parse cleanly`);

    // DeepSeek pure-SVG ornament visuals remain intact and valid SVG
    const dsBlock = extractDeepSeekBlock(css);
    const tailMatch = dsBlock.match(/--ab-qq-tail:\s*url\("data:image\/svg\+xml,([^"]+)"\);/);
    assert.ok(tailMatch, `${target} pure-SVG CSS must preserve DeepSeek --ab-qq-tail as inline SVG`);
    const decodedSvg = decodeURIComponent(tailMatch[1]);
    assert.match(decodedSvg, /^<svg\b[^>]*viewBox='0 0 38 32'[^>]*>[\s\S]*<\/svg>$/);
    assert.doesNotMatch(decodedSvg, /<script\b|\bon[a-z]+\s*=|javascript:/i);
    assert.match(dsBlock, /--ab-qq-charm:\s*url\("data:image\/svg\+xml,/);
    assert.match(dsBlock, /--ab-qq-ear:\s*url\("data:image\/svg\+xml,/);

    // CLI build --mascot builtin-svg --lean across all 4 targets
    const targetOut = join(dir, `dist-${target}`);
    const buildRes = runCli(['build', '--target', target, '--preset', 'qq-chibi', '--mascot', 'builtin-svg', '--lean', '--out', targetOut]);
    assert.equal(buildRes.status, 0, `${target} build failed: ${buildRes.stderr}`);
    const builtCss = readFileSync(join(targetOut, 'agent-bubbles.css'), 'utf8');
    const builtJs = readFileSync(join(targetOut, 'agent-bubbles.js'), 'utf8');
    assert.equal(builtCss.includes('data:image/webp'), false, `${target} built CSS must have zero data:image/webp`);
    assert.equal(builtJs.includes('data:image/webp'), false, `${target} built JS must have zero data:image/webp`);
    assert.match(extractDeepSeekBlock(builtCss), /--ab-qq-tail:\s*url\("data:image\/svg\+xml,/);
  }
});

test('compiled CSS stays pure-SVG with 0 WebP while JS WebP inclusion follows mascot pack when local assets exist', () => {
  for (const target of TARGETS) {
    const defaultCss = compileThemeCss({ target });
    const defaultJs = compileRuntimeScript({ target });
    assert.equal(defaultCss.includes('data:image/webp'), false, `${target} default CSS must contain 0 data:image/webp`);
    assert.match(extractDeepSeekBlock(defaultCss), /--ab-qq-tail:\s*url\("data:image\/svg\+xml,/, `${target} default CSS keeps MIT SVG DeepSeek tail`);
    assert.equal(defaultJs.includes('data:image/webp'), true, `${target} default JS keeps local WebP portraits in source checkout`);
  }

  for (const [enabled, assetPack, bundleAllModules, expected] of [
    [false, 'builtin-chibi', false, false],
    [true, 'builtin-svg', false, false],
    [true, 'builtin-chibi', false, true],
    [false, 'builtin-svg', true, true],
    [true, 'custom', false, false],
  ]) {
    const opts = { recipe: { mascot: { enabled, assetPack } }, bundleAllModules };
    const css = compileThemeCss(opts);
    const js = compileRuntimeScript(opts);
    assert.equal(css.includes('data:image/webp'), false, `CSS must never embed data:image/webp for [${enabled}, ${assetPack}, ${bundleAllModules}]`);
    assert.equal(js.includes('data:image/webp'), expected, `JS WebP mismatch for [${enabled}, ${assetPack}, ${bundleAllModules}]`);
  }

  // characterPack: false forces pure SVG even if bundleAllModules is true
  assert.equal(compileThemeCss({ characterPack: false, bundleAllModules: true }).includes('data:image/webp'), false);
  assert.equal(compileRuntimeScript({ characterPack: false, bundleAllModules: true }).includes('data:image/webp'), false);
});

// ---------------------------------------------------------------------------
// 2. CLI `validate --all [--strict] [--dir <dir>] [--json]` + CI wiring
// ---------------------------------------------------------------------------

test('validate --all --strict passes all built-in recipes in both JSON and human output', () => {
  const expectedFiles = readdirSync(examplesDir).filter(f => f.endsWith('.json')).sort();
  assert.ok(expectedFiles.length >= 19, `Expected >= 19 example recipes, found ${expectedFiles.length}`);

  const jsonRes = runCli(['validate', '--all', '--strict', '--json']);
  assert.equal(jsonRes.status, 0, `${jsonRes.stdout}\n${jsonRes.stderr}`);
  const payload = JSON.parse(jsonRes.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.valid, true);
  assert.equal(payload.strict, true);
  assert.equal(payload.dir, examplesDir);
  assert.equal(payload.total, expectedFiles.length);
  assert.equal(payload.passed, expectedFiles.length);
  assert.equal(payload.failed, 0);
  assert.deepEqual(payload.results.map(r => r.name), expectedFiles);

  for (const entry of payload.results) {
    assert.equal(entry.valid, true, `${entry.name} should be valid`);
    assert.deepEqual(entry.errors, []);
    assert.deepEqual(entry.warnings, []);
    assert.ok(entry.contrast && entry.contrast.ok, `${entry.name} should pass WCAG contrast`);
    assert.ok(['AA', 'AAA'].includes(entry.contrast.grade));
  }

  const humanRes = runCli(['validate', '--all', '--strict']);
  assert.equal(humanRes.status, 0, humanRes.stderr);
  assert.match(humanRes.stdout, /VALID\s+tokyo-night-storm\.json\s+WCAG\s+(?:AA|AAA)/);
  assert.match(humanRes.stdout, new RegExp(`Validated ${expectedFiles.length} recipe\\(s\\) in examples/recipes \\(strict: on\\): ${expectedFiles.length} passed, 0 failed\\.`));
});

test('validate --all --dir reports per-file failures, honors --strict, and rejects bad CLI combinations', t => {
  const dir = makeTempDir(t);
  const passingDir = join(dir, 'passing');
  const mixedDir = join(dir, 'mixed');
  const emptyDir = join(dir, 'empty');
  mkdirSync(passingDir);
  mkdirSync(mixedDir);
  mkdirSync(emptyDir);

  writeFileSync(join(passingDir, 'clean.json'), JSON.stringify({
    schemaVersion: 2,
    basePreset: 'cyber-neon',
    mode: 'dark',
  }));
  // Non-JSON files are ignored
  writeFileSync(join(passingDir, 'README.md'), '# Notes\n');

  const passRes = runCli(['validate', '--all', '--strict', '--dir', passingDir, '--json']);
  assert.equal(passRes.status, 0, passRes.stderr);
  const passPayload = JSON.parse(passRes.stdout);
  assert.equal(passPayload.ok, true);
  assert.equal(passPayload.total, 1);
  assert.equal(passPayload.passed, 1);

  // Mixed directory: one clean, one with unknown key (warning unless strict), one invalid, one broken JSON
  writeFileSync(join(mixedDir, 'a-valid.json'), JSON.stringify({ basePreset: 'imessage' }));
  writeFileSync(join(mixedDir, 'b-unknown-key.json'), JSON.stringify({ basePreset: 'imessage', extraField: true }));
  writeFileSync(join(mixedDir, 'c-invalid.json'), JSON.stringify({ basePreset: 'nope' }));
  writeFileSync(join(mixedDir, 'd-broken.json'), '{ invalid json');

  const nonStrict = runCli(['validate', '--all', '--dir', mixedDir, '--json']);
  assert.equal(nonStrict.status, 1);
  const nonStrictPayload = JSON.parse(nonStrict.stdout);
  assert.equal(nonStrictPayload.ok, false);
  assert.equal(nonStrictPayload.total, 4);
  assert.equal(nonStrictPayload.passed, 2);
  assert.equal(nonStrictPayload.failed, 2);
  assert.equal(nonStrictPayload.results[1].valid, true);
  assert.ok(nonStrictPayload.results[1].warnings.some(w => w.code === 'UNKNOWN_KEY'));
  assert.ok(nonStrictPayload.results[2].errors.some(e => e.code === 'INVALID_ENUM'));
  assert.ok(nonStrictPayload.results[3].errors.some(e => e.code === 'JSON_PARSE_ERROR'));

  const strictRes = runCli(['validate', '--all', '--strict', '--dir', mixedDir, '--json']);
  assert.equal(strictRes.status, 1);
  const strictPayload = JSON.parse(strictRes.stdout);
  assert.equal(strictPayload.passed, 1);
  assert.equal(strictPayload.failed, 3);
  assert.equal(strictPayload.results[1].valid, false);
  assert.ok(strictPayload.results[1].errors.some(e => e.code === 'UNKNOWN_KEY'));

  const strictHuman = runCli(['validate', '--all', '--strict', '--dir', mixedDir]);
  assert.equal(strictHuman.status, 1);
  assert.match(strictHuman.stdout, /INVALID\s+c-invalid\.json/);
  assert.match(strictHuman.stdout, /1 passed, 3 failed\./);

  // Empty dir & missing dir fail non-zero
  const emptyRes = runCli(['validate', '--all', '--dir', emptyDir, '--json']);
  assert.equal(emptyRes.status, 1);
  assert.equal(JSON.parse(emptyRes.stdout).error.code, 'EMPTY_DIR');

  const missingRes = runCli(['validate', '--all', '--dir', join(dir, 'nope'), '--json']);
  assert.equal(missingRes.status, 1);
  assert.equal(JSON.parse(missingRes.stdout).error.code, 'READ_ERROR');

  // Conflicting CLI argument combinations fail non-zero
  assert.equal(runCli(['validate', '--all', join(passingDir, 'clean.json')]).status, 1);
  assert.equal(runCli(['validate', '--dir', passingDir]).status, 1);
});

test('package.json validate:recipes script and CI workflow gate are wired cleanly', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['validate:recipes'], 'node bin/cli.mjs validate --all --strict');

  const ciYml = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(ciYml, /^\s*(?:-\s+)?run:\s+npm run validate:recipes\s*$/m);
});

// ---------------------------------------------------------------------------
// 3. CLI `export-css` (stdout, --out, pure SVG, .app bundle & symlink safety)
// ---------------------------------------------------------------------------

test('export-css writes standalone CSS to stdout and safely to --out with pure-SVG support', t => {
  const dir = makeTempDir(t);

  // 1. Stdout with --preset --mode --lean --mascot builtin-svg
  const stdoutRes = runCli([
    'export-css', '--preset', 'cyber-neon', '--mode', 'dark', '--lean', '--mascot', 'builtin-svg',
  ]);
  assert.equal(stdoutRes.status, 0, stdoutRes.stderr);
  assert.match(stdoutRes.stdout, /^\/\*! agent-bubbles .* \| MIT License \*\//);
  assert.ok(stdoutRes.stdout.includes('[data-ab-skin="cyber-neon"]'));
  assert.equal(stdoutRes.stdout.includes('data:image/webp'), false);
  assert.match(extractDeepSeekBlock(stdoutRes.stdout), /--ab-qq-tail:\s*url\("data:image\/svg\+xml,/);

  // 2. Stdout from --recipe JSON file with --mode light --mascot builtin-svg --lean
  const recipeRes = runCli([
    'export-css', '--recipe', join(examplesDir, 'tokyo-night-storm.json'), '--mode', 'light', '--lean', '--mascot', 'builtin-svg',
  ]);
  assert.equal(recipeRes.status, 0, recipeRes.stderr);
  assert.ok(recipeRes.stdout.includes('[data-ab-skin="cyber-neon"]'));
  assert.equal(recipeRes.stdout.includes('data:image/webp'), false);

  // 3. Default export-css also emits pure-MIT SVG with 0 data:image/webp
  const defaultRes = runCli(['export-css', '--preset', 'qq-chibi']);
  assert.equal(defaultRes.status, 0, defaultRes.stderr);
  assert.equal(defaultRes.stdout.includes('data:image/webp'), false);
  assert.match(extractDeepSeekBlock(defaultRes.stdout), /--ab-qq-tail:\s*url\("data:image\/svg\+xml,/);

  // 4. Safe atomic write to nested --out path matches stdout exactly
  const outFile = join(dir, 'nested', 'css', 'cyber-neon.css');
  const writeRes = runCli([
    'export-css', '--preset', 'cyber-neon', '--mode', 'dark', '--lean', '--mascot', 'builtin-svg', '--out', outFile,
  ]);
  assert.equal(writeRes.status, 0, writeRes.stderr);
  assert.equal(writeRes.stdout.trim(), outFile);
  assert.equal(readFileSync(outFile, 'utf8'), stdoutRes.stdout);

  // Overwriting existing regular file succeeds atomically
  const overwriteRes = runCli([
    'export-css', '--preset', 'winter-snow', '--mode', 'light', '--mascot', 'builtin-svg', '--out', outFile,
  ]);
  assert.equal(overwriteRes.status, 0, overwriteRes.stderr);
  assert.ok(readFileSync(outFile, 'utf8').includes('[data-ab-skin="winter-snow"]'));
});

test('export-css refuses .app bundles, symlinks, directories, and invalid flags', t => {
  const dir = makeTempDir(t);

  // 1. Direct .app bundle path
  const appOut = join(dir, 'FakeApp.app', 'Contents', 'Resources', 'theme.css');
  const appRes = runCli(['export-css', '--preset', 'imessage', '--out', appOut]);
  assert.equal(appRes.status, 1);
  assert.match(appRes.stderr, /application bundle/i);
  assert.equal(existsSync(appOut), false);

  // 2. Symlinked parent directory pointing into a .app bundle
  const bundleDir = join(dir, 'Hidden.app', 'Contents');
  mkdirSync(bundleDir, { recursive: true });
  const linkDir = join(dir, 'sneaky-link');
  symlinkSync(bundleDir, linkDir);
  const viaLinkOut = join(linkDir, 'theme.css');
  const viaLinkRes = runCli(['export-css', '--preset', 'imessage', '--out', viaLinkOut]);
  assert.equal(viaLinkRes.status, 1);
  assert.match(viaLinkRes.stderr, /application bundle/i);
  assert.equal(existsSync(join(bundleDir, 'theme.css')), false);

  // 3. Existing symlink file target (live)
  const realFile = join(dir, 'real.css');
  const symFile = join(dir, 'sym.css');
  writeFileSync(realFile, '/* untouched */\n');
  symlinkSync(realFile, symFile);
  const symRes = runCli(['export-css', '--preset', 'imessage', '--out', symFile]);
  assert.equal(symRes.status, 1);
  assert.match(symRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(realFile, 'utf8'), '/* untouched */\n');

  // 4. Dangling symlink file target
  const danglingSym = join(dir, 'dangling.css');
  symlinkSync(join(dir, 'does-not-exist.css'), danglingSym);
  const danglingRes = runCli(['export-css', '--preset', 'imessage', '--out', danglingSym]);
  assert.equal(danglingRes.status, 1);
  assert.match(danglingRes.stderr, /symbolic link/i);
  assert.equal(existsSync(join(dir, 'does-not-exist.css')), false);

  // 5. Target is a directory or empty string
  const dirRes = runCli(['export-css', '--preset', 'imessage', '--out', dir]);
  assert.equal(dirRes.status, 1);
  assert.match(dirRes.stderr, /directory/i);

  const emptyOutRes = runCli(['export-css', '--preset', 'imessage', '--out', '   ']);
  assert.equal(emptyOutRes.status, 1);

  // 6. Invalid mode / preset
  assert.equal(runCli(['export-css', '--mode', 'sepia']).status, 1);
  assert.equal(runCli(['export-css', '--preset', 'does-not-exist']).status, 1);
});

// ---------------------------------------------------------------------------
// 4. CLI `themes [--json]` and `--help`
// ---------------------------------------------------------------------------

test('themes lists built-in presets and example recipes with WCAG grades in JSON and terminal modes', () => {
  const expectedRecipes = readdirSync(examplesDir).filter(f => f.endsWith('.json')).sort();

  const jsonRes = runCli(['themes', '--json']);
  assert.equal(jsonRes.status, 0, jsonRes.stderr);
  const data = JSON.parse(jsonRes.stdout);
  assert.equal(typeof data.version, 'string');
  assert.equal(data.presets.length, Object.keys(BUILTIN_PRESETS).length);
  assert.equal(data.recipes.length, expectedRecipes.length);
  assert.equal(data.total, data.presets.length + data.recipes.length);
  assert.deepEqual(data.presets.map(p => p.id), Object.keys(BUILTIN_PRESETS));

  for (const item of [...data.presets, ...data.recipes]) {
    assert.ok(typeof item.id === 'string' && item.id.length > 0);
    assert.ok(typeof item.name === 'string' && item.name.length > 0);
    assert.ok(typeof item.palette === 'string' && item.palette.length > 0);
    assert.ok(typeof item.ambient === 'string' && item.ambient.length > 0);
    assert.ok(typeof item.backdropEffect === 'string' && item.backdropEffect.length > 0);
    assert.ok(typeof item.typingFx === 'string' && item.typingFx.length > 0);
    assert.ok(['AA', 'AAA'].includes(item.contrast.grade), `${item.id} WCAG grade`);
    assert.ok(typeof item.contrast.minRatio === 'number' && item.contrast.minRatio >= 4.5);
    assert.equal(item.contrast.ok, true);
  }

  const humanRes = runCli(['themes']);
  assert.equal(humanRes.status, 0, humanRes.stderr);
  assert.match(humanRes.stdout, /Built-in Presets \(7\)/);
  assert.match(humanRes.stdout, new RegExp(`Example Recipes \\(${expectedRecipes.length}\\)`));
  assert.match(humanRes.stdout, /\bID\s+PALETTE\s+AMBIENT\s+BACKDROP\s+TYPING FX\s+WCAG\b/);
  assert.match(humanRes.stdout, /\bcyber-neon\b.*\bcyber\b.*\bneon-pulse\b.*\b(?:AA|AAA)\b/);
  assert.match(humanRes.stdout, /\btokyo-night-storm\b.*\baurora-glow\b.*\bneon-pulse\b.*\b(?:AA|AAA)\b/);

  // Help mentions all new commands
  const helpRes = runCli(['--help']);
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /\bthemes\b/);
  assert.match(helpRes.stdout, /\bexport-css\b/);
  assert.match(helpRes.stdout, /validate --all/);
});

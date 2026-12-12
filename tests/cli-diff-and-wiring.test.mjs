import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import * as mainSdk from 'agent-bubbles';
import * as diffSubpath from 'agent-bubbles/diff';
import * as diffCore from '../src/core/diff.mjs';
import { HOST_LABELS, SUPPORTED_ORIGINS } from '../extension/controller.mjs';
import { BUILTIN_PRESETS } from '../src/core/recipe.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const examplesDir = join(repoRoot, 'examples', 'recipes');

const DIFF_EXPORTS = [
  'RECIPE_DIFF_LAYERS',
  'diffRecipes',
  'summarizeRecipeDiff',
  'applyRecipeDiff',
  'formatRecipeDiffText',
];

function runCli(args, { cwd = repoRoot } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
}

function makeTempDir(t, prefix = 'ab-diff-cli-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ---------------------------------------------------------------------------
// 1. Public SDK, Subpath Export, package.json & TypeScript Wiring
// ---------------------------------------------------------------------------

test('public SDK (agent-bubbles) and subpath (agent-bubbles/diff) expose identical diff engine APIs and types', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./diff'], './src/core/diff.mjs');

  assert.deepEqual(Object.keys(diffSubpath).sort(), [...DIFF_EXPORTS].sort());
  for (const name of DIFF_EXPORTS) {
    assert.equal(diffSubpath[name], diffCore[name], `agent-bubbles/diff.${name} must match src/core/diff.mjs`);
    assert.equal(mainSdk[name], diffCore[name], `agent-bubbles.${name} must match src/core/diff.mjs`);
  }

  // Exercise all 5 exported bindings via public specifiers
  assert.deepEqual(
    [...mainSdk.RECIPE_DIFF_LAYERS],
    ['core', 'surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'models', 'policy'],
  );
  const diff = diffSubpath.diffRecipes(BUILTIN_PRESETS.imessage, BUILTIN_PRESETS['cyber-neon']);
  assert.equal(diff.equal, false);
  assert.ok(diff.count > 0);

  const summary = mainSdk.summarizeRecipeDiff(BUILTIN_PRESETS.imessage, BUILTIN_PRESETS['cyber-neon']);
  assert.equal(summary.count, diff.count);
  assert.equal(summary.equal, false);
  assert.match(summary.summary, /\d+ changes across/);

  const applied = mainSdk.applyRecipeDiff(BUILTIN_PRESETS.imessage, diff);
  assert.equal(diffSubpath.diffRecipes(applied, BUILTIN_PRESETS['cyber-neon']).equal, true);

  const md = diffSubpath.formatRecipeDiffText(diff, { format: 'markdown' });
  const plain = mainSdk.formatRecipeDiffText(diff, { format: 'terminal' });
  assert.match(md, /^### Recipe Diff —/);
  assert.match(plain, /^Recipe Diff —/);

  // Verify types/index.d.ts syntax and diff declarations
  const dts = readFileSync(join(repoRoot, 'types', 'index.d.ts'), 'utf8');
  assert.doesNotThrow(() => stripTypeScriptTypes(dts));
  for (const symbol of [
    'RecipeDiffLayer',
    'RecipeDiffChangeKind',
    'RecipeDiffChange',
    'DiffRecipesOptions',
    'RecipeDiffResult',
    'RecipeDiffCountsByKind',
    'RecipeDiffSummary',
    'ApplyRecipeDiffOptions',
    'RecipeDiffPatchInput',
    'RecipeDiffTextFormat',
    'FormatRecipeDiffTextOptions',
    'DiffSubpathModule',
  ]) {
    assert.match(dts, new RegExp(`^export\\s+(?:interface|type)\\s+${symbol}\\b`, 'm'), `Missing TS symbol ${symbol}`);
  }
  assert.match(dts, /'\.\/diff':\s*DiffSubpathModule;/);
});

test('bin/cli.mjs static fallback DEFAULT_WEB_SITES stays aligned 1-to-1 with all 12 extension hosts', () => {
  const cliSource = readFileSync(cliPath, 'utf8');
  const blockMatch = cliSource.match(/const DEFAULT_WEB_SITES = Object\.freeze\(\[([\s\S]*?)\]\);/);
  assert.ok(blockMatch, 'Expected DEFAULT_WEB_SITES declaration in bin/cli.mjs');
  const entries = [...blockMatch[1].matchAll(
    /id:\s*'([^']+)',\s*name:\s*'([^']+)',\s*origin:\s*'([^']+)'/g,
  )].map(([, id, name, origin]) => ({ id, name, origin }));

  assert.equal(SUPPORTED_ORIGINS.length, 12);
  assert.equal(entries.length, SUPPORTED_ORIGINS.length);
  assert.deepEqual(
    entries,
    SUPPORTED_ORIGINS.map(origin => {
      const name = HOST_LABELS[origin];
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return { id, name, origin };
    }),
  );
});

// ---------------------------------------------------------------------------
// 2. CLI `agent-bubbles diff`: Preset vs Preset, Theme vs File, Aliases & Formats
// ---------------------------------------------------------------------------

test('agent-bubbles diff compares presets in terminal, --markdown, and --json modes', () => {
  const expectedDiff = diffCore.diffRecipes({ basePreset: 'imessage' }, { basePreset: 'cyber-neon' });
  const expectedSummary = diffCore.summarizeRecipeDiff({ basePreset: 'imessage' }, { basePreset: 'cyber-neon' });

  // Default terminal output
  const termRes = runCli(['diff', 'imessage', 'cyber-neon']);
  assert.equal(termRes.status, 0, termRes.stderr);
  assert.equal(
    termRes.stdout.trimEnd(),
    diffCore.formatRecipeDiffText(expectedDiff, { format: 'terminal', title: 'imessage -> cyber-neon' }),
  );
  assert.match(termRes.stdout, /^imessage -> cyber-neon: Recipe Diff — \d+ changes across \d+ layers/);
  assert.match(termRes.stdout, /\[core\] \(1\)/);
  assert.match(termRes.stdout, /~ basePreset: "imessage" -> "cyber-neon"/);
  assert.doesNotMatch(termRes.stdout, /^### /m);

  // GitHub-ready --markdown output
  const mdRes = runCli(['diff', 'imessage', 'cyber-neon', '--markdown']);
  assert.equal(mdRes.status, 0, mdRes.stderr);
  assert.equal(
    mdRes.stdout.trimEnd(),
    diffCore.formatRecipeDiffText(expectedDiff, { format: 'markdown', title: 'imessage -> cyber-neon' }),
  );
  assert.match(mdRes.stdout, /^### imessage -> cyber-neon: Recipe Diff — \d+ changes across \d+ layers/);
  assert.match(mdRes.stdout, /#### core \(1\)/);
  assert.match(mdRes.stdout, /- `~` `basePreset`: `"imessage"` -> `"cyber-neon"`/);

  // Structured --json output
  const jsonRes = runCli(['diff', 'imessage', 'cyber-neon', '--json']);
  assert.equal(jsonRes.status, 0, jsonRes.stderr);
  const payload = JSON.parse(jsonRes.stdout);
  assert.equal(payload.ok, true);
  assert.deepEqual(payload.before, { ref: 'imessage', kind: 'preset', id: 'imessage' });
  assert.deepEqual(payload.after, { ref: 'cyber-neon', kind: 'preset', id: 'cyber-neon' });
  assert.equal(payload.equal, false);
  assert.equal(payload.count, expectedSummary.count);
  assert.deepEqual(payload.layersChanged, expectedSummary.layersChanged);
  assert.deepEqual(payload.countsByLayer, expectedSummary.countsByLayer);
  assert.deepEqual(payload.countsByKind, expectedSummary.countsByKind);
  assert.equal(payload.summary, expectedSummary.summary);
  assert.deepEqual(payload.changes, expectedSummary.changes);
});

test('agent-bubbles diff resolves catalog themes, slug aliases, and relative JSON files from any cwd', t => {
  const dir = makeTempDir(t);
  const mochaPath = join(examplesDir, 'catppuccin-mocha.json');
  const mocha = JSON.parse(readFileSync(mochaPath, 'utf8'));
  const tweaked = structuredClone(mocha);
  tweaked.mode = 'light';
  tweaked.surface.opacity = 0.82;
  tweaked.typingFx.effect = 'prism';
  const tweakedName = 'custom-mocha.json';
  const tweakedPath = join(dir, tweakedName);
  writeFileSync(tweakedPath, JSON.stringify(tweaked, null, 2));

  // Theme slug vs relative file path from temp cwd
  const res = runCli(['diff', 'catppuccin-mocha', tweakedName, '--json'], { cwd: dir });
  assert.equal(res.status, 0, res.stderr);
  const payload = JSON.parse(res.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.before.kind, 'theme');
  assert.equal(payload.before.id, 'catppuccin-mocha');
  assert.equal(payload.after.kind, 'file');
  assert.equal(payload.after.file, tweakedPath);
  assert.equal(payload.equal, false);
  assert.equal(payload.count, 3);
  assert.deepEqual(payload.layersChanged, ['core', 'surface', 'typingFx']);
  const byPath = new Map(payload.changes.map(c => [c.path, c]));
  assert.equal(byPath.get('mode')?.after, 'light');
  assert.equal(byPath.get('surface.opacity')?.after, 0.82);
  assert.equal(byPath.get('typingFx.effect')?.after, 'prism');

  // Verify --markdown for theme vs file
  const mdRes = runCli(['diff', 'catppuccin-mocha', tweakedName, '--markdown'], { cwd: dir });
  assert.equal(mdRes.status, 0, mdRes.stderr);
  assert.match(mdRes.stdout, /^### catppuccin-mocha -> custom-mocha\.json: Recipe Diff — 3 changes across 3 layers/);
  assert.match(mdRes.stdout, /`typingFx\.effect`: `"sparkles"` -> `"prism"`/);

  // Catalog theme slug aliases match their canonical examples/recipes/*.json files cleanly
  for (const [alias, canonical] of [
    ['starlight', 'obsidian-starlight-cyber.json'],
    ['sakura', 'night-sakura-velvet.json'],
    ['frost', 'arctic-frost-whale.json'],
    ['focus', 'minimal-focus-composer.json'],
  ]) {
    const aliasRes = runCli(['diff', alias, join(examplesDir, canonical), '--json', '--exit-code'], { cwd: dir });
    assert.equal(aliasRes.status, 0, `${alias}: ${aliasRes.stderr}`);
    const aliasJson = JSON.parse(aliasRes.stdout);
    assert.equal(aliasJson.ok, true);
    assert.equal(aliasJson.before.kind, 'theme');
    assert.equal(aliasJson.before.slug, alias);
    assert.equal(aliasJson.equal, true);
    assert.equal(aliasJson.count, 0);
    assert.deepEqual(aliasJson.changes, []);
  }
});

// ---------------------------------------------------------------------------
// 3. Identical Inputs & `--exit-code` CI Workflow Semantics
// ---------------------------------------------------------------------------

test('agent-bubbles diff handles identical inputs and --exit-code across all output modes', t => {
  const dir = makeTempDir(t);

  // Scaffold via init-theme and confirm 0 diff against source preset
  const scaffoldOut = join(dir, 'my-snow.json');
  const initRes = runCli(['init-theme', 'my-snow', '--from', 'winter-snow', '--out', scaffoldOut]);
  assert.equal(initRes.status, 0, initRes.stderr);

  for (const extraFlags of [[], ['--exit-code'], ['--markdown', '--exit-code']]) {
    const sameRes = runCli(['diff', 'winter-snow', scaffoldOut, ...extraFlags]);
    assert.equal(sameRes.status, 0, sameRes.stderr);
    assert.match(sameRes.stdout, /No recipe differences \(0 changes\)\./);
  }

  const sameJson = runCli(['diff', 'winter-snow', scaffoldOut, '--json', '--exit-code']);
  assert.equal(sameJson.status, 0, sameJson.stderr);
  const sameData = JSON.parse(sameJson.stdout);
  assert.equal(sameData.ok, true);
  assert.equal(sameData.equal, true);
  assert.equal(sameData.count, 0);
  assert.deepEqual(sameData.layersChanged, []);
  assert.deepEqual(sameData.changes, []);

  // Legacy v1 equivalent recipe compares equal to canonical preset
  const v1File = join(dir, 'v1-snow.json');
  writeFileSync(v1File, JSON.stringify({ skin: 'winter-snow' }));
  const v1Res = runCli(['diff', 'winter-snow', v1File, '--exit-code', '--json']);
  assert.equal(v1Res.status, 0, v1Res.stderr);
  assert.equal(JSON.parse(v1Res.stdout).equal, true);

  // Different inputs: exit 0 without --exit-code, exit 1 WITH --exit-code in terminal, --markdown, and --json
  assert.equal(runCli(['diff', 'imessage', 'sakura-breeze']).status, 0);

  const termExit = runCli(['diff', 'imessage', 'sakura-breeze', '--exit-code']);
  assert.equal(termExit.status, 1);
  assert.match(termExit.stdout, /Recipe Diff — \d+ changes/);
  assert.equal(termExit.stderr, '');

  const mdExit = runCli(['diff', 'imessage', 'sakura-breeze', '--markdown', '--exit-code']);
  assert.equal(mdExit.status, 1);
  assert.match(mdExit.stdout, /^### imessage -> sakura-breeze: Recipe Diff —/);
  assert.equal(mdExit.stderr, '');

  const jsonExit = runCli(['diff', 'imessage', 'sakura-breeze', '--json', '--exit-code']);
  assert.equal(jsonExit.status, 1);
  const jsonExitData = JSON.parse(jsonExit.stdout);
  assert.equal(jsonExitData.ok, true);
  assert.equal(jsonExitData.equal, false);
  assert.ok(jsonExitData.count > 0);
});

// ---------------------------------------------------------------------------
// 4. Error Handling, Security Rejection & Help Output
// ---------------------------------------------------------------------------

test('agent-bubbles diff rejects missing args, conflicting flags, bad files, invalid JSON/recipes, and prototype pollution', t => {
  const dir = makeTempDir(t);

  // Help works cleanly
  const helpRes = runCli(['diff', '--help']);
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /diff <a\.json\|preset\|theme> <b\.json\|preset\|theme>/);
  assert.match(helpRes.stdout, /--markdown/);
  assert.match(helpRes.stdout, /--exit-code/);

  // Missing / extra / empty positionals
  for (const badArgs of [
    ['diff'],
    ['diff', 'imessage'],
    ['diff', 'imessage', 'cyber-neon', 'starship'],
    ['diff', '   ', 'imessage'],
    ['diff', 'imessage', ''],
  ]) {
    const res = runCli(badArgs);
    assert.equal(res.status, 1, `Expected exit 1 for ${badArgs.join(' ')}`);
    assert.match(res.stderr, /Usage: agent-bubbles diff/);
  }

  // Conflicting --json and --markdown
  const conflict = runCli(['diff', 'imessage', 'cyber-neon', '--json', '--markdown']);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /Conflicting --json and --markdown/i);

  // Unknown theme / missing file (plain & --json)
  const missingLeft = runCli(['diff', 'not-a-real-theme', 'imessage']);
  assert.equal(missingLeft.status, 1);
  assert.match(missingLeft.stderr, /Unknown preset\/theme "not-a-real-theme"/);

  const missingRightJson = runCli(['diff', 'imessage', join(dir, 'absent.json'), '--json']);
  assert.equal(missingRightJson.status, 1);
  const missingPayload = JSON.parse(missingRightJson.stdout);
  assert.equal(missingPayload.ok, false);
  assert.equal(missingPayload.side, 'after');
  assert.equal(missingPayload.error.code, 'READ_ERROR');

  // Malformed JSON file
  const brokenJsonFile = join(dir, 'broken.json');
  writeFileSync(brokenJsonFile, '{ not valid json');
  const brokenRes = runCli(['diff', brokenJsonFile, 'imessage', '--json']);
  assert.equal(brokenRes.status, 1);
  const brokenPayload = JSON.parse(brokenRes.stdout);
  assert.equal(brokenPayload.ok, false);
  assert.equal(brokenPayload.side, 'before');
  assert.equal(brokenPayload.error.code, 'JSON_PARSE_ERROR');

  // Non-object JSON file
  const arrayJsonFile = join(dir, 'array.json');
  writeFileSync(arrayJsonFile, '[1, 2, 3]');
  const arrayRes = runCli(['diff', arrayJsonFile, 'imessage']);
  assert.equal(arrayRes.status, 1);
  assert.match(arrayRes.stderr, /Invalid recipe/i);

  // Invalid recipe enum / out-of-range fields
  const invalidRecipeFile = join(dir, 'invalid-recipe.json');
  writeFileSync(invalidRecipeFile, JSON.stringify({ basePreset: 'not-a-preset', surface: { opacity: 5 } }));
  const invalidRes = runCli(['diff', 'imessage', invalidRecipeFile, '--json']);
  assert.equal(invalidRes.status, 1);
  const invalidPayload = JSON.parse(invalidRes.stdout);
  assert.equal(invalidPayload.ok, false);
  assert.equal(invalidPayload.side, 'after');
  assert.equal(invalidPayload.error.code, 'INVALID_RECIPE');
  assert.ok(Array.isArray(invalidPayload.errors) && invalidPayload.errors.length >= 2);

  // Prototype-pollution JSON & forbidden slug name
  const pollutedFile = join(dir, 'polluted.json');
  writeFileSync(pollutedFile, '{"__proto__":{"polluted":true},"basePreset":"imessage"}');
  const pollutedRes = runCli(['diff', pollutedFile, 'imessage', '--json']);
  assert.equal(pollutedRes.status, 1);
  const pollutedPayload = JSON.parse(pollutedRes.stdout);
  assert.equal(pollutedPayload.ok, false);
  assert.equal(pollutedPayload.error.code, 'INVALID_RECIPE');
  assert.ok(pollutedPayload.errors.some(e => e.code === 'FORBIDDEN_KEY'));

  const protoSlugRes = runCli(['diff', '__proto__', 'imessage']);
  assert.equal(protoSlugRes.status, 1);

  // Directory passed as recipe file
  const dirRes = runCli(['diff', dir, 'imessage']);
  assert.equal(dirRes.status, 1);
});

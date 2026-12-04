import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandFor } from '../playground/command.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';

const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../theme-pack.json', import.meta.url)));
function exported(...args) {
  return JSON.parse(execFileSync(process.execPath, [cli, 'export-recipe', ...args], { encoding: 'utf8' }));
}

test('CLI accepts composer bounds, preserves zero overrides and validates boolean policies', () => {
  for (const [radius, height, glow] of [[0, 40, 0], [36, 180, 1]]) {
    const recipe = exported('--composer-radius', String(radius), '--composer-min-height', String(height),
      '--composer-focus-glow', String(glow), '--mascot-bind', 'single', '--single-persona', 'claude',
      '--quiet-on-dialog', 'false', '--dedupe-turn-mascot', 'true');
    assert.deepEqual(recipe.surface.composer, { radius, minHeight: height, focusGlow: glow });
    assert.equal(recipe.mascot.singlePersona, 'claude');
    assert.equal(recipe.policy.quietOnDialog, false);
    assert.equal(recipe.policy.dedupeTurnMascot, true);
  }
  assert.deepEqual(exported().surface.composer, {});
  const invalid = spawnSync(process.execPath, [cli, 'export-recipe', '--quiet-on-dialog', 'off'], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /expects true or false/);
  const height = manifest.recipeFields['surface.composer.minHeight'];
  assert.deepEqual([height.min, height.max], [40, 180]);
});

test('copied flags round-trip presets, live status, composer overrides, policies and single persona', () => {
  const fixtures = Object.keys(BUILTIN_PRESETS).map(basePreset => ({ basePreset }));
  fixtures.push({
    basePreset: 'qq-chibi', mode: 'dark', status: 'error', persona: 'deepseek',
    surface: { accent: '#abc', colorSource: 'neutral', assistant: { opacity: .8 }, composer: { radius: 0, minHeight: 179, focusGlow: 0 } },
    mascot: { singlePersona: 'claude', bindMode: 'single' }, policy: { quietOnDialog: false, dedupeTurnMascot: false },
    backdrop: { effect: 'starlight' },
  });
  for (const fixture of fixtures) {
    const recipe = normalizeRecipe(fixture, { strict: true });
    const { command, needsRecipeFile } = commandFor(recipe, { cliPath: cli });
    assert.equal(needsRecipeFile, false);
    const exportCommand = command.replace(' install-codex-theme ', ' export-recipe ');
    const output = process.platform === 'win32'
      ? execFileSync('powershell.exe', ['-NoProfile', '-Command', exportCommand])
      : execFileSync('/bin/sh', ['-c', exportCommand]);
    assert.deepEqual(JSON.parse(output), recipe);
  }
});

test('copied commands use JSON for settings that flags cannot reproduce', () => {
  const cases = [
    { surface: { user: { palette: 'sakura' } } },
    { backdrop: { dim: .6 } }, { backdrop: { respectHostNative: false } },
    { backdrop: { effect: 'snowfall', forceEffect: false } },
    { backdrop: { ambient: 'none', wallpaper: 'https://example.org/wall.png' } },
    { mascot: { modelBindings: ['qwen'] } }, { mascot: { enabled: false, assetPack: 'builtin-svg' } },
  ];
  for (const item of cases) {
    const recipe = normalizeRecipe(item, { strict: true });
    const info = { savedRecipePath: '/tmp/saved dir/agent-bubbles.recipe.json' };
    assert.equal(commandFor(recipe, info).needsRecipeFile, true);
    assert.match(commandFor(recipe, { ...info, hasSavedFile: true }).command, /--recipe "[^"]*saved dir[^"]*"/);
    assert.match(commandFor(recipe, { ...info, hasSavedFile: false }).command, /--recipe recipe\.json$/);
  }
});

test('saved recipe and script paths are shell-quoted on POSIX and Windows', t => {
  const recipe = normalizeRecipe({ backdrop: { blur: 3 } });
  const win = commandFor(recipe, { cliPath: 'C:\\Theme kit\\cli.mjs', hasSavedFile: true, savedRecipePath: 'D:\\mix #1\\saved.json' });
  assert.equal(win.command, 'node "C:\\Theme kit\\cli.mjs" install-codex-theme --recipe "D:\\mix #1\\saved.json"');
  if (process.platform === 'win32') return;
  const dir = mkdtempSync(join(tmpdir(), 'ab cli #'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cliPath = join(dir, 'cli $HOME.mjs');
  symlinkSync(cli, cliPath);
  const savedRecipePath = join(dir, "mix '1' !.json");
  writeFileSync(savedRecipePath, JSON.stringify(recipe));
  const { command } = commandFor(recipe, { cliPath, savedRecipePath, hasSavedFile: true });
  const output = execFileSync('/bin/sh', ['-c', command.replace(' install-codex-theme ', ' export-recipe ')]);
  assert.deepEqual(JSON.parse(output), recipe);
});

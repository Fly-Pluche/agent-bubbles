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

import * as mainPkg from 'agent-bubbles';
import * as validateSubpath from 'agent-bubbles/validate';
import * as contrastSubpath from 'agent-bubbles/contrast';
import recipeSchema from 'agent-bubbles/schema' with { type: 'json' };
import { BUILTIN_PRESETS } from '../src/core/recipe.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const examplesDir = join(repoRoot, 'examples', 'recipes');

function runCli(args, { cwd = repoRoot } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
}

function makeTempDir(t, prefix = 'ab-cli-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ---------------------------------------------------------------------------
// 1. Package Exports Wiring (`agent-bubbles`, ./validate, ./contrast, ./schema)
// ---------------------------------------------------------------------------

test('package.json exports wire main re-exports and ./validate, ./contrast, ./schema subpaths', () => {
  assert.equal(mainPkg.validateRecipe, validateSubpath.validateRecipe);
  assert.equal(mainPkg.VALIDATION_LIMITS, validateSubpath.VALIDATION_LIMITS);
  assert.equal(mainPkg.auditRecipeContrast, contrastSubpath.auditRecipeContrast);
  assert.equal(mainPkg.contrastRatio, contrastSubpath.contrastRatio);
  assert.equal(mainPkg.parseHexColor, contrastSubpath.parseHexColor);
  assert.equal(mainPkg.relativeLuminance, contrastSubpath.relativeLuminance);
  assert.equal(mainPkg.suggestReadableAccent, contrastSubpath.suggestReadableAccent);
  assert.equal(recipeSchema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(recipeSchema.title, 'Agent Bubbles Theme Recipe');

  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /\bvalidate\b/);
  assert.match(help.stdout, /\baudit\b/);
  assert.match(help.stdout, /\binit-theme\b/);
});

// ---------------------------------------------------------------------------
// 2. `agent-bubbles validate`
// ---------------------------------------------------------------------------

test('validate passes all built-in example recipes in default, --strict, and --json modes', () => {
  const files = readdirSync(examplesDir).filter(f => f.endsWith('.json')).sort();
  assert.ok(files.length >= 13);

  for (const file of files) {
    const fullPath = join(examplesDir, file);
    const res = runCli(['validate', fullPath, '--strict', '--json']);
    assert.equal(res.status, 0, `${file}: ${res.stdout}\n${res.stderr}`);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.valid, true);
    assert.equal(payload.strict, true);
    assert.deepEqual(payload.errors, []);
    assert.deepEqual(payload.warnings, []);
    assert.equal(payload.contrast.ok, true);
    assert.ok(['AA', 'AAA'].includes(payload.contrast.grade));
    assert.equal(payload.normalized.schemaVersion, 2);
  }

  const human = runCli(['validate', join(examplesDir, 'night-sakura-velvet.json')]);
  assert.equal(human.status, 0);
  assert.match(human.stdout, /^VALID\s+/);
  assert.match(human.stdout, /Schema:\s+0 error\(s\), 0 warning\(s\)/);
  assert.match(human.stdout, /Contrast:\s+(?:AA|AAA)\s+·\s+min\s+\d+\.\d{2}:1/);
});

test('validate rejects invalid recipes, strict-mode violations, missing files, and malformed JSON', t => {
  const dir = makeTempDir(t);

  // Invalid recipe fields + prototype-polluting key
  const badPath = join(dir, 'invalid.json');
  writeFileSync(badPath, '{"basePreset":"nope","surface":{"accent":"not-a-hex","opacity":2},"__proto__":{"pwn":1}}');
  const badJson = runCli(['validate', badPath, '--json']);
  assert.equal(badJson.status, 1);
  const badPayload = JSON.parse(badJson.stdout);
  assert.equal(badPayload.valid, false);
  assert.equal(badPayload.normalized, null);
  assert.equal(badPayload.contrast, null);
  const codes = new Set(badPayload.errors.map(e => e.code));
  assert.ok(codes.has('INVALID_ENUM'));
  assert.ok(codes.has('INVALID_HEX_COLOR'));
  assert.ok(codes.has('OUT_OF_RANGE'));
  assert.ok(codes.has('FORBIDDEN_KEY'));

  const badHuman = runCli(['validate', badPath]);
  assert.equal(badHuman.status, 1);
  assert.match(badHuman.stdout, /^INVALID\s+/);
  assert.match(badHuman.stdout, /INVALID_ENUM/);

  // Strict-mode rejection of unknown fields, clean SVG data URL, and insecure HTTP URL
  const loosePath = join(dir, 'strict-warn.json');
  const cleanSvg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>');
  writeFileSync(loosePath, JSON.stringify({
    basePreset: 'imessage',
    extraUnknownTop: true,
    surface: { extraUnknownSurface: 123 },
    backdrop: { ambient: 'wallpaper', wallpaper: 'http://example.com/bg.png' },
    mascot: { customAvatars: { gemini: { idle: cleanSvg } } },
  }));

  const defaultRes = runCli(['validate', loosePath, '--json']);
  assert.equal(defaultRes.status, 0);
  const defaultPayload = JSON.parse(defaultRes.stdout);
  assert.equal(defaultPayload.valid, true);
  assert.ok(defaultPayload.warnings.some(w => w.code === 'UNKNOWN_KEY'));
  assert.ok(defaultPayload.warnings.some(w => w.code === 'INSECURE_URL'));
  assert.ok(defaultPayload.warnings.some(w => w.code === 'SVG_DATA_URL'));

  const strictRes = runCli(['validate', loosePath, '--strict', '--json']);
  assert.equal(strictRes.status, 1);
  const strictPayload = JSON.parse(strictRes.stdout);
  assert.equal(strictPayload.valid, false);
  assert.ok(strictPayload.errors.some(e => e.path === 'extraUnknownTop' && e.code === 'UNKNOWN_KEY'));
  assert.ok(strictPayload.errors.some(e => e.path === 'surface.extraUnknownSurface' && e.code === 'UNKNOWN_KEY'));
  assert.ok(strictPayload.errors.some(e => e.code === 'INSECURE_URL'));
  assert.ok(strictPayload.errors.some(e => e.code === 'UNSAFE_DATA_URL'));

  // Valid schema with low contrast exits 0 but surfaces contrast issues clearly
  const lowContrastPath = join(dir, 'low-contrast.json');
  writeFileSync(lowContrastPath, JSON.stringify({
    basePreset: 'imessage',
    mode: 'light',
    surface: { colorSource: 'custom', accent: '#ffff00' },
  }));
  const lowRes = runCli(['validate', lowContrastPath, '--strict', '--json']);
  assert.equal(lowRes.status, 0);
  const lowPayload = JSON.parse(lowRes.stdout);
  assert.equal(lowPayload.valid, true);
  assert.equal(lowPayload.contrast.ok, false);
  assert.equal(lowPayload.contrast.grade, 'FAIL');
  assert.ok(lowPayload.contrast.suggestions.length >= 1);

  const lowHuman = runCli(['validate', lowContrastPath]);
  assert.equal(lowHuman.status, 0);
  assert.match(lowHuman.stdout, /Contrast:\s+FAIL/);
  assert.match(lowHuman.stdout, /agent-bubbles audit/);

  // Malformed JSON and missing file errors
  const malformedPath = join(dir, 'broken.json');
  writeFileSync(malformedPath, '{ invalid json');
  const malformedJson = runCli(['validate', malformedPath, '--json']);
  assert.equal(malformedJson.status, 1);
  assert.equal(JSON.parse(malformedJson.stdout).errors[0].code, 'JSON_PARSE_ERROR');

  const missingJson = runCli(['validate', join(dir, 'does-not-exist.json'), '--json']);
  assert.equal(missingJson.status, 1);
  assert.equal(JSON.parse(missingJson.stdout).errors[0].code, 'READ_ERROR');

  const missingHuman = runCli(['validate', join(dir, 'does-not-exist.json')]);
  assert.equal(missingHuman.status, 1);
  assert.match(missingHuman.stderr, /Failed to read/);

  // Missing / extra positional arguments
  assert.equal(runCli(['validate']).status, 1);
  assert.equal(runCli(['validate', badPath, loosePath]).status, 1);
});

// ---------------------------------------------------------------------------
// 3. `agent-bubbles audit`
// ---------------------------------------------------------------------------

test('audit passes compliant themes and enforces --mode and --min-ratio', t => {
  const dir = makeTempDir(t);
  const example = join(examplesDir, 'night-sakura-velvet.json');

  const passRes = runCli(['audit', example, '--json']);
  assert.equal(passRes.status, 0);
  const passPayload = JSON.parse(passRes.stdout);
  assert.equal(passPayload.ok, true);
  assert.deepEqual(passPayload.modes, ['light', 'dark']);
  assert.ok(passPayload.minRatio >= 4.5);

  const darkOnly = runCli(['audit', example, '--mode', 'dark', '--json']);
  assert.equal(darkOnly.status, 0);
  assert.deepEqual(JSON.parse(darkOnly.stdout).modes, ['dark']);

  // night-sakura-velvet is AA (~5.69:1), so --min-ratio 7 (AAA) fails cleanly
  const strictRatio = runCli(['audit', example, '--min-ratio', '7', '--json']);
  assert.equal(strictRatio.status, 1);
  const strictRatioPayload = JSON.parse(strictRatio.stdout);
  assert.equal(strictRatioPayload.ok, false);
  assert.equal(strictRatioPayload.targetMinRatio, 7);

  // Medium-contrast accent (#d97706 ~3.19:1 on light) fails at 4.5 but passes at --min-ratio 3
  const warnPath = join(dir, 'warn-accent.json');
  writeFileSync(warnPath, JSON.stringify({
    basePreset: 'imessage',
    mode: 'light',
    surface: { colorSource: 'custom', accent: '#d97706' },
  }));
  assert.equal(runCli(['audit', warnPath, '--mode', 'light']).status, 1);
  assert.equal(runCli(['audit', warnPath, '--mode', 'light', '--min-ratio', '3']).status, 0);

  // Invalid CLI flags are rejected cleanly
  assert.equal(runCli(['audit', example, '--mode', 'sepia']).status, 1);
  assert.equal(runCli(['audit', example, '--min-ratio', '0.5']).status, 1);
  assert.equal(runCli(['audit', example, '--min-ratio', '25']).status, 1);
  assert.equal(runCli(['audit', example, '--min-ratio', 'abc']).status, 1);
  assert.equal(runCli(['audit', example, '--out', join(dir, 'out.json')]).status, 1);
});

test('audit --fix computes readable fixes without mutating input and --out writes a validated passing file', t => {
  const dir = makeTempDir(t);

  // 1. Light mode low-contrast yellow custom accent
  const yellowPath = join(dir, 'yellow-light.json');
  const yellowRaw = JSON.stringify({
    $schema: '../../schemas/recipe.schema.json',
    schemaVersion: 2,
    meta: { id: 'yellow-light', name: 'Yellow Light', author: 'tester', description: 'Low contrast yellow test.' },
    basePreset: 'imessage',
    mode: 'light',
    surface: { colorSource: 'custom', accent: '#ffff00' },
  }, null, 2) + '\n';
  writeFileSync(yellowPath, yellowRaw);

  // Without --out: outputs fix cleanly, input file MUST NOT change
  const fixDry = runCli(['audit', yellowPath, '--mode', 'light', '--fix', '--json']);
  assert.equal(fixDry.status, 0, fixDry.stderr);
  const fixDryPayload = JSON.parse(fixDry.stdout);
  assert.equal(fixDryPayload.before.ok, false);
  assert.equal(fixDryPayload.after.ok, true);
  assert.equal(fixDryPayload.ok, true);
  assert.ok(fixDryPayload.after.minRatio >= 4.5);
  assert.ok(fixDryPayload.fixes.some(f => f.path === 'surface.accent' && f.from === '#ffff00'));
  assert.equal(fixDryPayload.out, undefined);
  assert.equal(readFileSync(yellowPath, 'utf8'), yellowRaw, 'audit --fix must never mutate input file');

  // With --out: writes fixed JSON safely outside app bundles, input still unchanged
  const yellowOut = join(dir, 'nested', 'yellow-fixed.json');
  const fixOut = runCli(['audit', yellowPath, '--mode', 'light', '--fix', '--out', yellowOut]);
  assert.equal(fixOut.status, 0, fixOut.stderr);
  assert.match(fixOut.stdout, /Fixes applied:/);
  assert.match(fixOut.stdout, /After fix:\s+PASS/);
  assert.match(fixOut.stdout, /input file unchanged/);
  assert.equal(readFileSync(yellowPath, 'utf8'), yellowRaw);
  assert.ok(existsSync(yellowOut));

  // Fixed file passes both validate --strict and audit
  assert.equal(runCli(['validate', yellowOut, '--strict']).status, 0);
  assert.equal(runCli(['audit', yellowOut, '--mode', 'light']).status, 0);

  // 2. Dark mode low-contrast dark purple custom accent
  const purplePath = join(dir, 'purple-dark.json');
  writeFileSync(purplePath, JSON.stringify({
    basePreset: 'cyber-neon',
    mode: 'dark',
    surface: { colorSource: 'custom', accent: '#2d1b4e' },
  }));
  const purpleOut = join(dir, 'purple-fixed.json');
  const purpleRes = runCli(['audit', purplePath, '--mode', 'dark', '--fix', '--out', purpleOut, '--json']);
  assert.equal(purpleRes.status, 0, purpleRes.stderr);
  const purplePayload = JSON.parse(purpleRes.stdout);
  assert.equal(purplePayload.before.ok, false);
  assert.equal(purplePayload.after.ok, true);
  assert.equal(purplePayload.out, purpleOut);
  assert.equal(runCli(['audit', purpleOut, '--mode', 'dark']).status, 0);

  // 3. Per-role custom accent override (surface.user.accent)
  const rolePath = join(dir, 'role-accent.json');
  writeFileSync(rolePath, JSON.stringify({
    basePreset: 'imessage',
    mode: 'light',
    surface: { user: { colorSource: 'custom', accent: '#ffff00' } },
  }));
  const roleRes = runCli(['audit', rolePath, '--mode', 'light', '--fix', '--json']);
  assert.equal(roleRes.status, 0);
  const rolePayload = JSON.parse(roleRes.stdout);
  assert.equal(rolePayload.after.ok, true);
  assert.ok(rolePayload.fixes.some(f => f.path === 'surface.user.accent'));

  // 4. Translucent user bubble opacity failure (surface.user.opacity: 0.56)
  const opacityPath = join(dir, 'low-opacity.json');
  writeFileSync(opacityPath, JSON.stringify({
    basePreset: 'imessage',
    mode: 'light',
    surface: { user: { opacity: 0.56 } },
  }));
  const opacityRes = runCli(['audit', opacityPath, '--mode', 'light', '--fix', '--json']);
  assert.equal(opacityRes.status, 0);
  const opacityPayload = JSON.parse(opacityRes.stdout);
  assert.equal(opacityPayload.before.ok, false);
  assert.equal(opacityPayload.after.ok, true);
  assert.ok(opacityPayload.fixes.some(f => f.path === 'surface.user.opacity' && f.to > 0.56));

  // 5. Custom persona bindings in BOTH light & dark modes (array & top-level models map)
  const personaPath = join(dir, 'bad-persona.json');
  writeFileSync(personaPath, JSON.stringify({
    basePreset: 'imessage',
    mode: 'auto',
    persona: 'sun',
    models: {
      sun: { name: 'Sun', accent: '#ffff00', accentDark: '#2d1b4e' },
    },
  }));
  const personaOut = join(dir, 'bad-persona-fixed.json');
  const personaRes = runCli(['audit', personaPath, '--mode', 'both', '--fix', '--out', personaOut, '--json']);
  assert.equal(personaRes.status, 0, personaRes.stderr);
  const personaPayload = JSON.parse(personaRes.stdout);
  assert.equal(personaPayload.before.ok, false);
  assert.equal(personaPayload.after.ok, true);
  assert.equal(runCli(['validate', personaOut, '--strict']).status, 0);
  assert.equal(runCli(['audit', personaOut, '--mode', 'both']).status, 0);

  // 6. Dual-mode achievable custom accent (--mode both --min-ratio 3.5)
  const dualPath = join(dir, 'dual-custom.json');
  writeFileSync(dualPath, JSON.stringify({
    basePreset: 'imessage',
    mode: 'auto',
    surface: { colorSource: 'custom', accent: '#ffff00' },
  }));
  const dualRes = runCli(['audit', dualPath, '--mode', 'both', '--min-ratio', '3.5', '--fix', '--json']);
  assert.equal(dualRes.status, 0);
  assert.equal(JSON.parse(dualRes.stdout).after.ok, true);

  // 7. Mathematically unresolvable dual-mode custom accent at 4.5 reports remaining failure honestly
  const impossibleRes = runCli(['audit', dualPath, '--mode', 'both', '--min-ratio', '4.5', '--fix', '--json']);
  assert.equal(impossibleRes.status, 1);
  assert.equal(JSON.parse(impossibleRes.stdout).after.ok, false);

  // 8. Safety: --out inside an .app bundle or through a symlink is refused
  const appBundleOut = join(dir, 'FakeHost.app', 'Contents', 'fixed.json');
  const bundleRes = runCli(['audit', yellowPath, '--mode', 'light', '--fix', '--out', appBundleOut]);
  assert.equal(bundleRes.status, 1);
  assert.match(bundleRes.stderr, /application bundle/i);
  assert.equal(existsSync(appBundleOut), false);

  const realTarget = join(dir, 'target.json');
  const linkPath = join(dir, 'link.json');
  writeFileSync(realTarget, '{}');
  symlinkSync(realTarget, linkPath);
  const symRes = runCli(['audit', yellowPath, '--mode', 'light', '--fix', '--out', linkPath]);
  assert.equal(symRes.status, 1);
  assert.match(symRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(realTarget, 'utf8'), '{}');
});

test('audit reports read, JSON parse, and recipe validation errors cleanly', t => {
  const dir = makeTempDir(t);

  const missingRes = runCli(['audit', join(dir, 'missing.json'), '--json']);
  assert.equal(missingRes.status, 1);
  assert.equal(JSON.parse(missingRes.stdout).error.code, 'READ_ERROR');

  const brokenPath = join(dir, 'broken.json');
  writeFileSync(brokenPath, '{ bad');
  const brokenRes = runCli(['audit', brokenPath, '--json']);
  assert.equal(brokenRes.status, 1);
  assert.equal(JSON.parse(brokenRes.stdout).error.code, 'JSON_PARSE_ERROR');

  const invalidRecipePath = join(dir, 'invalid-recipe.json');
  writeFileSync(invalidRecipePath, JSON.stringify({ basePreset: 'not-a-preset' }));
  const invalidRes = runCli(['audit', invalidRecipePath, '--json']);
  assert.equal(invalidRes.status, 1);
  assert.equal(JSON.parse(invalidRes.stdout).error.code, 'INVALID_RECIPE');
});

// ---------------------------------------------------------------------------
// 4. `agent-bubbles init-theme`
// ---------------------------------------------------------------------------

test('init-theme scaffolds valid schema-linked themes for all presets that pass validate --strict and audit', t => {
  const dir = makeTempDir(t);

  // Default preset (imessage) in cwd
  const defaultRes = runCli(['init-theme', 'midnight-ocean', '--json'], { cwd: dir });
  assert.equal(defaultRes.status, 0, defaultRes.stderr);
  const defaultPayload = JSON.parse(defaultRes.stdout);
  const defaultFile = join(dir, 'midnight-ocean.json');
  assert.equal(defaultPayload.ok, true);
  assert.equal(defaultPayload.id, 'midnight-ocean');
  assert.equal(defaultPayload.preset, 'imessage');
  assert.equal(defaultPayload.overwritten, false);
  assert.ok(existsSync(defaultFile));

  const written = JSON.parse(readFileSync(defaultFile, 'utf8'));
  assert.equal(written.$schema, '../../schemas/recipe.schema.json');
  assert.equal(written.schemaVersion, 2);
  assert.equal(written.basePreset, 'imessage');
  assert.equal(written.meta.id, 'midnight-ocean');
  assert.equal(written.meta.name, 'Midnight Ocean');
  assert.equal(written.meta.author, 'community');
  assert.match(written.meta.description, /imessage/);

  // Round-trip through validate --strict and audit
  const valRes = runCli(['validate', defaultFile, '--strict', '--json']);
  assert.equal(valRes.status, 0, valRes.stdout);
  const valPayload = JSON.parse(valRes.stdout);
  assert.equal(valPayload.valid, true);
  assert.deepEqual(valPayload.errors, []);
  assert.deepEqual(valPayload.warnings, []);
  assert.equal(valPayload.contrast.ok, true);

  const auditRes = runCli(['audit', defaultFile, '--json']);
  assert.equal(auditRes.status, 0, auditRes.stdout);
  assert.equal(JSON.parse(auditRes.stdout).ok, true);

  // Every built-in preset scaffolds cleanly with custom --name, --author, and --out directory
  const outSubdir = join(dir, 'themes');
  mkdirSync(outSubdir);
  for (const presetId of Object.keys(BUILTIN_PRESETS)) {
    const id = `custom-${presetId}`;
    const res = runCli([
      'init-theme', id,
      '--from', presetId,
      '--name', `Custom ${presetId}`,
      '--author', 'theme-maker',
      '--out', outSubdir,
    ]);
    assert.equal(res.status, 0, `${presetId}: ${res.stderr}`);
    const file = join(outSubdir, `${id}.json`);
    assert.ok(existsSync(file));
    const json = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(json.basePreset, presetId);
    assert.equal(json.meta.name, `Custom ${presetId}`);
    assert.equal(json.meta.author, 'theme-maker');

    assert.equal(runCli(['validate', file, '--strict']).status, 0, `${id} validate --strict`);
    assert.equal(runCli(['audit', file]).status, 0, `${id} audit`);
  }
});

test('init-theme refuses to overwrite without --force, allows --force, and rejects unsafe/traversal IDs', t => {
  const dir = makeTempDir(t);
  const target = join(dir, 'aurora-glass.json');

  const first = runCli(['init-theme', 'aurora-glass', '--from', 'cyber-neon', '--out', target]);
  assert.equal(first.status, 0, first.stderr);
  const originalContent = readFileSync(target, 'utf8');

  // Second run without --force MUST fail and leave file intact
  const blocked = runCli(['init-theme', 'aurora-glass', '--from', 'sakura-breeze', '--out', target]);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /Refusing to overwrite/i);
  assert.equal(readFileSync(target, 'utf8'), originalContent);

  // With --force: overwrites cleanly
  const forced = runCli(['init-theme', 'aurora-glass', '--from', 'sakura-breeze', '--out', target, '--force', '--json']);
  assert.equal(forced.status, 0, forced.stderr);
  const forcedPayload = JSON.parse(forced.stdout);
  assert.equal(forcedPayload.overwritten, true);
  assert.equal(forcedPayload.preset, 'sakura-breeze');
  assert.equal(JSON.parse(readFileSync(target, 'utf8')).basePreset, 'sakura-breeze');

  // Reject unsafe / traversal / non-slug IDs
  for (const badId of [
    '../escape',
    '../../etc/passwd',
    'foo/bar',
    'foo\\bar',
    '.hidden',
    'UpperCase',
    'has space',
    'under_score',
    '__proto__',
    'constructor',
    'prototype',
    'a'.repeat(65),
  ]) {
    const res = runCli(['init-theme', badId], { cwd: dir });
    assert.equal(res.status, 1, `Expected init-theme to reject ID: ${badId}`);
    assert.match(res.stderr, /Invalid theme ID/i);
  }
  const hyphenId = runCli(['init-theme', '--', '-leading-dash'], { cwd: dir });
  assert.equal(hyphenId.status, 1);
  assert.match(hyphenId.stderr, /Invalid theme ID/i);

  // Reject unknown preset, empty --name, control chars, and .app bundle target
  assert.equal(runCli(['init-theme', 'good-id', '--from', 'unknown-preset'], { cwd: dir }).status, 1);
  assert.equal(runCli(['init-theme', 'good-id', '--name', '   '], { cwd: dir }).status, 1);
  assert.equal(runCli(['init-theme', 'good-id', '--author', 'bad\nauthor'], { cwd: dir }).status, 1);

  const appTarget = join(dir, 'Host.app', 'Contents', 'good-id.json');
  const appRes = runCli(['init-theme', 'good-id', '--out', appTarget]);
  assert.equal(appRes.status, 1);
  assert.match(appRes.stderr, /application bundle/i);
  assert.equal(existsSync(appTarget), false);
});

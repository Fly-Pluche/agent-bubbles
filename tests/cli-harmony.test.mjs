import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import * as mainSdk from 'agent-bubbles';
import * as harmonySubpath from 'agent-bubbles/harmony';
import { exportNativeTheme } from 'agent-bubbles/native-theme';
import * as harmonyCore from '../src/core/harmony.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));

const HARMONY_EXPORTS = [
  'HARMONY_RULES',
  'HARMONY_VIBES',
  'srgbToOklch',
  'oklchToHex',
  'deriveHarmonyHues',
  'generateHarmonyTheme',
  'generateHarmonyVariants',
];

const ALL_NATIVE_FORMATS = [
  'codex',
  'opencode',
  'vscode',
  'zed',
  'css-vars',
  'tailwind',
  'base16',
  'ghostty',
  'alacritty',
  'wezterm',
  'kitty',
  'warp',
];

const ANSI_ESCAPE_RE = /\x1b\[[0-9;]*m/g;
const TRUECOLOR_BG_RE = /\x1b\[48;2;\d{1,3};\d{1,3};\d{1,3}m/;
const TRUECOLOR_FG_RE = /\x1b\[38;2;\d{1,3};\d{1,3};\d{1,3}m/;

function stripAnsi(text) {
  return text.replace(ANSI_ESCAPE_RE, '');
}

function runCli(args, { cwd = repoRoot, env } = {}) {
  const childEnv = { ...process.env };
  delete childEnv.NO_COLOR;
  if (env) {
    for (const [key, val] of Object.entries(env)) {
      if (val === undefined) delete childEnv[key];
      else childEnv[key] = val;
    }
  }
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    env: childEnv,
    encoding: 'utf8',
  });
}

function makeTempDir(t, prefix = 'ab-harmony-cli-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function assertPathInsideDir(filePath, parentDir, message) {
  const rel = relative(resolve(parentDir), resolve(filePath)).replaceAll('\\', '/');
  assert.ok(
    Boolean(rel) && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel),
    message ?? `Path escaped dir: ${filePath}`,
  );
}

// ---------------------------------------------------------------------------
// 1. Public SDK (`agent-bubbles`), Subpath (`agent-bubbles/harmony`) & Types
// ---------------------------------------------------------------------------

test('public SDK (agent-bubbles) and subpath (agent-bubbles/harmony) expose identical OKLCH harmony APIs, zero deps, and TS types', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.exports['./harmony'], {
    types: './types/index.d.ts',
    import: './src/core/harmony.mjs',
  });
  assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0, 'Package must remain zero runtime dependencies');

  assert.deepEqual(Object.keys(harmonySubpath).sort(), [...HARMONY_EXPORTS].sort());
  for (const name of HARMONY_EXPORTS) {
    assert.equal(harmonySubpath[name], harmonyCore[name], `agent-bubbles/harmony.${name} must match src/core/harmony.mjs`);
    assert.equal(mainSdk[name], harmonyCore[name], `agent-bubbles.${name} must match src/core/harmony.mjs`);
  }

  // Exercise all public harmony APIs via both entrypoints
  const oklch = harmonySubpath.srgbToOklch('#7c3aed');
  assert.ok(oklch.l > 0.4 && oklch.l < 0.7 && oklch.c > 0.1);
  assert.match(mainSdk.oklchToHex(oklch), /^#[0-9a-f]{6}$/);

  const hues = harmonySubpath.deriveHarmonyHues(oklch.h, 'triadic');
  assert.equal(hues.rule, 'triadic');
  assert.equal(hues.hues.length, 4);

  const generated = mainSdk.generateHarmonyTheme({
    seed: '#7c3aed',
    harmony: 'triadic',
    vibe: 'midnight',
    contrastTarget: 'AAA',
  });
  assert.equal(mainSdk.validateRecipe(generated.recipe, { strict: true }).valid, true);
  assert.ok(generated.contrast.dark.minRatio >= 7.0);
  assert.ok(generated.contrast.light.minRatio >= 7.0);

  const variants = harmonySubpath.generateHarmonyVariants('#0ea5e9', {
    vibe: 'glass',
    harmonies: ['analogous', 'complementary'],
  });
  assert.equal(variants.length, 2);

  // Verify types/index.d.ts syntax, interfaces, declarations & subpath mapping
  const dts = readFileSync(join(repoRoot, 'types', 'index.d.ts'), 'utf8');
  assert.doesNotThrow(() => stripTypeScriptTypes(dts));
  for (const symbol of [
    'HarmonyRule',
    'HarmonyVibe',
    'HarmonyContrastTarget',
    'OklchColor',
    'OklchColorInput',
    'HarmonyHues',
    'HarmonyPalette',
    'HarmonySwatchRole',
    'HarmonySwatch',
    'HarmonyPaletteContrastCheck',
    'HarmonyModeContrastReport',
    'HarmonyRecipe',
    'HarmonyThemeOptions',
    'HarmonyThemeResult',
    'HarmonyVariantsOptions',
    'HarmonySubpathModule',
  ]) {
    assert.match(dts, new RegExp(`^export\\s+(?:interface|type)\\s+${symbol}\\b`, 'm'), `Missing TS symbol ${symbol}`);
  }
  for (const runtimeExport of HARMONY_EXPORTS) {
    assert.match(
      dts,
      new RegExp(`^export\\s+declare\\s+(?:function|const)\\s+${runtimeExport}\\b`, 'm'),
      `Missing declare for ${runtimeExport}`,
    );
  }
  assert.match(dts, /'\.\/harmony':\s*HarmonySubpathModule;/);

  // Help mentions generate-theme and all flags
  for (const helpArgs of [['--help'], ['generate-theme', '--help']]) {
    const helpRes = runCli(helpArgs);
    assert.equal(helpRes.status, 0, helpRes.stderr);
    assert.match(helpRes.stdout, /\bgenerate-theme\b/);
    assert.match(helpRes.stdout, /--seed/);
    assert.match(helpRes.stdout, /analogous\|complementary\|triadic\|split-complementary\|monochrome\|tetradic/);
    assert.match(helpRes.stdout, /midnight\|glass\|nordic\|pastel\|editorial\|cyber/);
    assert.match(helpRes.stdout, /--contrast AA\|AAA/);
    assert.match(helpRes.stdout, /--out <file\.json>/);
    assert.match(helpRes.stdout, /--export-all <out-dir>/);
    assert.match(helpRes.stdout, /--preview/);
    assert.match(helpRes.stdout, /--no-color/);
    assert.match(helpRes.stdout, /--json/);
  }
});

// ---------------------------------------------------------------------------
// 2. `generate-theme --json`, Positional Seed & Stdout JSON Synthesis
// ---------------------------------------------------------------------------

test('generate-theme --seed "#7c3aed" --harmony triadic --vibe midnight --contrast AAA --json emits strict-valid AAA recipe', () => {
  const res = runCli([
    'generate-theme',
    '--seed', '#7c3aed',
    '--harmony', 'triadic',
    '--vibe', 'midnight',
    '--contrast', 'AAA',
    '--json',
  ]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout.includes('\x1b'), false, '--json output must contain zero ESC sequences');

  const payload = JSON.parse(res.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.seed, '#7c3aed');
  assert.equal(payload.harmony, 'triadic');
  assert.equal(payload.vibe, 'midnight');
  assert.equal(payload.mode, 'dark');
  assert.equal(payload.contrastTarget, 'AAA');
  assert.equal(payload.outFile, null);
  assert.deepEqual(payload.exportedFiles, []);

  // Strict schema validation on emitted recipe
  const validation = mainSdk.validateRecipe(payload.recipe, { strict: true });
  assert.equal(validation.valid, true, JSON.stringify(validation.errors));
  assert.deepEqual(validation.errors, []);
  assert.deepEqual(validation.warnings, []);
  assert.equal(typeof payload.recipe.$schema, 'string');
  assert.equal(payload.recipe.schemaVersion, 2);

  // Dark & Light contrast strictly >= 7.0 (AAA)
  assert.equal(payload.contrast.dark.ok, true);
  assert.equal(payload.contrast.dark.grade, 'AAA');
  assert.ok(payload.contrast.dark.minRatio >= 7.0, `Expected dark minRatio >= 7.0, got ${payload.contrast.dark.minRatio}`);
  assert.equal(payload.contrast.light.ok, true);
  assert.equal(payload.contrast.light.grade, 'AAA');
  assert.ok(payload.contrast.light.minRatio >= 7.0, `Expected light minRatio >= 7.0, got ${payload.contrast.light.minRatio}`);

  // Dual-mode swatches
  assert.ok(Array.isArray(payload.swatches.dark) && payload.swatches.dark.length >= 6);
  assert.ok(Array.isArray(payload.swatches.light) && payload.swatches.light.length >= 6);
  for (const mode of ['dark', 'light']) {
    for (const swatch of payload.swatches[mode]) {
      assert.match(swatch.hex, /^#[0-9a-f]{6}$/);
      assert.equal(typeof swatch.role, 'string');
      assert.equal(typeof swatch.label, 'string');
    }
  }

  // Positional seed hex with custom --mode, --name, --slug
  const posRes = runCli([
    'generate-theme',
    '#f0a',
    '--harmony', 'complementary',
    '--vibe', 'glass',
    '--mode', 'light',
    '--name', 'Rose Glass',
    '--slug', 'rose-glass',
    '--json',
  ]);
  assert.equal(posRes.status, 0, posRes.stderr);
  const posPayload = JSON.parse(posRes.stdout);
  assert.equal(posPayload.seed, '#ff00aa');
  assert.equal(posPayload.harmony, 'complementary');
  assert.equal(posPayload.vibe, 'glass');
  assert.equal(posPayload.mode, 'light');
  assert.equal(posPayload.contrastTarget, 'AA');
  assert.equal(posPayload.recipe.meta.name, 'Rose Glass');
  assert.equal(posPayload.recipe.meta.id, 'rose-glass');
  assert.ok(posPayload.contrast.dark.minRatio >= 4.5);
  assert.ok(posPayload.contrast.light.minRatio >= 4.5);

  // Default stdout (no --json/--preview/--out/--export-all) emits clean strict-valid recipe JSON
  const rawRes = runCli(['generate-theme', '#0ea5e9', '--vibe', 'editorial']);
  assert.equal(rawRes.status, 0, rawRes.stderr);
  const rawRecipe = JSON.parse(rawRes.stdout);
  assert.equal(rawRecipe.schemaVersion, 2);
  assert.equal(mainSdk.validateRecipe(rawRecipe, { strict: true }).valid, true);
});

// ---------------------------------------------------------------------------
// 3. `--out <file.json>` Round-Trip via `validate --strict` & `audit --strict`
// ---------------------------------------------------------------------------

test('generate-theme --out <file.json> writes strict-valid JSON passing validate --strict and audit --strict', t => {
  const dir = makeTempDir(t);
  const outFile = join(dir, 'nested', 'midnight-triadic.json');

  const genRes = runCli([
    'generate-theme',
    '--seed', '#7c3aed',
    '--harmony', 'triadic',
    '--vibe', 'midnight',
    '--contrast', 'AAA',
    '--name', 'Ultraviolet Triadic',
    '--slug', 'ultraviolet-triadic',
    '--out', outFile,
  ]);
  assert.equal(genRes.status, 0, genRes.stderr);
  assert.match(genRes.stdout, /Ultraviolet Triadic/);
  assert.match(genRes.stdout, /midnight-triadic\.json/);
  assert.ok(existsSync(outFile), 'Expected --out file to be created');

  const writtenRecipe = JSON.parse(readFileSync(outFile, 'utf8'));
  assert.equal(typeof writtenRecipe.$schema, 'string');
  assert.equal(writtenRecipe.schemaVersion, 2);
  assert.equal(writtenRecipe.meta.id, 'ultraviolet-triadic');
  assert.equal(writtenRecipe.meta.name, 'Ultraviolet Triadic');

  // Round-trip 1: `agent-bubbles validate <file.json> --strict`
  const validateRes = runCli(['validate', outFile, '--strict', '--json']);
  assert.equal(validateRes.status, 0, `validate --strict failed:\n${validateRes.stdout}\n${validateRes.stderr}`);
  const validatePayload = JSON.parse(validateRes.stdout);
  assert.equal(validatePayload.valid, true);
  assert.equal(validatePayload.strict, true);
  assert.deepEqual(validatePayload.errors, []);
  assert.deepEqual(validatePayload.warnings, []);
  assert.equal(validatePayload.contrast.ok, true);

  // Round-trip 2: `agent-bubbles audit <file.json> --strict` (default & explicit AAA both modes)
  const auditStrictRes = runCli(['audit', outFile, '--strict', '--json']);
  assert.equal(auditStrictRes.status, 0, `audit --strict failed:\n${auditStrictRes.stdout}\n${auditStrictRes.stderr}`);
  const auditStrictPayload = JSON.parse(auditStrictRes.stdout);
  assert.equal(auditStrictPayload.ok, true);
  assert.equal(auditStrictPayload.grade, 'AAA');
  assert.ok(auditStrictPayload.minRatio >= 7.0);

  const auditAaaBothRes = runCli(['audit', outFile, '--strict', '--mode', 'both', '--min-ratio', '7', '--json']);
  assert.equal(auditAaaBothRes.status, 0, auditAaaBothRes.stderr);
  const auditAaaBoth = JSON.parse(auditAaaBothRes.stdout);
  assert.equal(auditAaaBoth.ok, true);
  assert.deepEqual(auditAaaBoth.modes, ['light', 'dark']);
  assert.equal(auditAaaBoth.grade, 'AAA');
  assert.ok(auditAaaBoth.minRatio >= 7.0);

  // Verify `audit --strict` genuinely rejects recipes with unknown keys
  const sloppyFile = join(dir, 'sloppy.json');
  writeFileSync(sloppyFile, JSON.stringify({ ...writtenRecipe, unexpectedExtraKey: true }, null, 2));
  const sloppyAudit = runCli(['audit', sloppyFile, '--strict', '--json']);
  assert.equal(sloppyAudit.status, 1);
  assert.equal(JSON.parse(sloppyAudit.stdout).ok, false);
});

// ---------------------------------------------------------------------------
// 4. `--export-all <dir>` (All 12 Native Formats + INDEX.txt + Safety Guards)
// ---------------------------------------------------------------------------

test('generate-theme --export-all <dir> writes all 12 valid native formats + INDEX.txt and supports combined --out', t => {
  const dir = makeTempDir(t);
  const exportDir = join(dir, 'emerald-pack');
  const recipeOut = join(dir, 'emerald-fjord.json');

  const res = runCli([
    'generate-theme',
    '--seed', '#10b981',
    '--harmony', 'split-complementary',
    '--vibe', 'nordic',
    '--mode', 'dark',
    '--contrast', 'AA',
    '--name', 'Emerald Fjord',
    '--slug', 'emerald-fjord',
    '--out', recipeOut,
    '--export-all', exportDir,
    '--json',
  ]);
  assert.equal(res.status, 0, res.stderr);
  const payload = JSON.parse(res.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.outFile, recipeOut);
  assert.equal(payload.exportDir, exportDir);
  assert.equal(payload.indexFile, join(exportDir, 'INDEX.txt'));
  assert.equal(payload.exportedFiles.length, 12);
  assert.deepEqual(payload.exportedFiles.map(f => f.format), ALL_NATIVE_FORMATS);

  const dirEntries = readdirSync(exportDir).sort();
  assert.equal(dirEntries.length, 13, 'Expected 12 native format files + INDEX.txt');
  assert.ok(dirEntries.includes('INDEX.txt'));

  const indexText = readFileSync(join(exportDir, 'INDEX.txt'), 'utf8');
  assert.match(indexText, /12 formats/);
  assert.match(indexText, /Emerald Fjord \(dark mode\)/);

  const byFormat = Object.fromEntries(payload.exportedFiles.map(f => [f.format, f]));
  for (const format of ALL_NATIVE_FORMATS) {
    const entry = byFormat[format];
    assert.ok(entry, `Missing metadata for ${format}`);
    assert.ok(existsSync(entry.path), `Missing file on disk for ${format}: ${entry.path}`);
    assertPathInsideDir(entry.path, exportDir, `Exported file escaped dir: ${entry.path}`);
    assert.ok(indexText.includes(entry.filename), `INDEX.txt missing ${entry.filename}`);

    const text = readFileSync(entry.path, 'utf8');
    const expected = exportNativeTheme(payload.recipe, {
      target: format,
      mode: 'dark',
      name: payload.recipe.meta.name,
      slug: payload.recipe.meta.id,
    });
    assert.equal(text, expected.text, `${format} exported content mismatch`);

    // Structural validity checks for JSON, TOML, YAML, CSS, Conf & Codex
    if (format === 'opencode' || format === 'vscode' || format === 'zed') {
      assert.doesNotThrow(() => JSON.parse(text), `${format} must be valid JSON`);
    } else if (format === 'codex') {
      assert.ok(text.startsWith('codex-theme-v1:'), 'codex must start with codex-theme-v1:');
    } else if (format === 'css-vars') {
      assert.match(text, /\[data-theme="emerald-fjord"\]/);
      assert.match(text, /--ab-accent:\s*#[0-9a-f]{6};/i);
    } else if (format === 'tailwind') {
      assert.match(text, /@theme\s*\{/);
      assert.match(text, /--color-chat-user:\s*#[0-9a-f]{6};/i);
    } else if (format === 'base16') {
      assert.match(text, /^system: "base16"$/m);
      assert.match(text, /^variant: "dark"$/m);
      assert.match(text, /^  base00: "#[0-9a-f]{6}"$/m);
      assert.match(text, /^  base0F: "#[0-9a-f]{6}"$/m);
    } else if (format === 'ghostty') {
      assert.match(text, /^background = #[0-9a-f]{6}$/m);
      assert.match(text, /^palette = 15=#[0-9a-f]{6}$/m);
    } else if (format === 'alacritty') {
      assert.match(text, /^\[colors\.primary\]$/m);
      assert.match(text, /^background = "#[0-9a-f]{6}"$/m);
      assert.match(text, /^\[colors\.bright\]$/m);
    } else if (format === 'wezterm') {
      assert.match(text, /^\[colors\]$/m);
      assert.match(text, /^ansi = \[$/m);
      assert.match(text, /^\[metadata\]$/m);
    } else if (format === 'kitty') {
      assert.match(text, /^foreground #[0-9a-f]{6}$/m);
      assert.match(text, /^color15 #[0-9a-f]{6}$/m);
    } else if (format === 'warp') {
      assert.match(text, /^details: darker$/m);
      assert.match(text, /^terminal_colors:$/m);
      assert.match(text, /^  bright:$/m);
    }
  }

  // Light mode export-all produces light variant files
  const lightDir = join(dir, 'emerald-light');
  const lightRes = runCli([
    'generate-theme',
    '--seed', '#10b981',
    '--vibe', 'pastel',
    '--mode', 'light',
    '--export-all', lightDir,
  ]);
  assert.equal(lightRes.status, 0, lightRes.stderr);
  assert.match(lightRes.stdout, /Exported 12 native theme formats \(light mode\)/);
  const lightEntries = readdirSync(lightDir);
  assert.equal(lightEntries.length, 13);
  const warpLightFile = lightEntries.find(f => f.endsWith('.warp.yaml'));
  assert.ok(warpLightFile);
  assert.match(readFileSync(join(lightDir, warpLightFile), 'utf8'), /^details: lighter$/m);
});

test('generate-theme enforces symlink, .app bundle, collision, and path-traversal safety on --out and --export-all', t => {
  const dir = makeTempDir(t);

  // 1. Path traversal in --slug never escapes --export-all <dir>
  const slugDir = join(dir, 'slug-guard');
  const slugRes = runCli([
    'generate-theme',
    '--seed', '#7c3aed',
    '--slug', '../../escape',
    '--export-all', slugDir,
    '--json',
  ]);
  assert.equal(slugRes.status, 0, slugRes.stderr);
  const slugPayload = JSON.parse(slugRes.stdout);
  assert.equal(slugPayload.exportedFiles.length, 12);
  for (const entry of slugPayload.exportedFiles) {
    assertPathInsideDir(entry.path, slugDir, `Must stay inside exportDir: ${entry.path}`);
    assert.equal(entry.filename.includes('..'), false);
    assert.equal(entry.filename.includes('/'), false);
    assert.equal(entry.filename.includes('\\'), false);
  }
  assert.equal(existsSync(join(dir, 'escape')), false);

  // 2. --out refuses live symlink, dangling symlink, directory, and .app bundle (direct & via symlinked parent)
  const realJson = join(dir, 'real.json');
  const symJson = join(dir, 'sym.json');
  writeFileSync(realJson, '{"untouched":true}\n');
  symlinkSync(realJson, symJson);
  const symOutRes = runCli(['generate-theme', '--seed', '#7c3aed', '--out', symJson]);
  assert.equal(symOutRes.status, 1);
  assert.match(symOutRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(realJson, 'utf8'), '{"untouched":true}\n');

  const danglingJson = join(dir, 'dangling.json');
  symlinkSync(join(dir, 'missing-target.json'), danglingJson);
  const danglingRes = runCli(['generate-theme', '--seed', '#7c3aed', '--out', danglingJson]);
  assert.equal(danglingRes.status, 1);
  assert.match(danglingRes.stderr, /symbolic link/i);
  assert.equal(existsSync(join(dir, 'missing-target.json')), false);

  const dirOutRes = runCli(['generate-theme', '--seed', '#7c3aed', '--out', dir]);
  assert.equal(dirOutRes.status, 1);
  assert.match(dirOutRes.stderr, /directory/i);

  const appOut = join(dir, 'Fake.app', 'Contents', 'Resources', 'theme.json');
  const appOutRes = runCli(['generate-theme', '--seed', '#7c3aed', '--out', appOut]);
  assert.equal(appOutRes.status, 1);
  assert.match(appOutRes.stderr, /application bundle/i);
  assert.equal(existsSync(appOut), false);

  const hiddenApp = join(dir, 'Hidden.app', 'Contents');
  mkdirSync(hiddenApp, { recursive: true });
  const linkToApp = join(dir, 'link-app');
  symlinkSync(hiddenApp, linkToApp);
  const viaLinkRes = runCli(['generate-theme', '--seed', '#7c3aed', '--out', join(linkToApp, 'theme.json')]);
  assert.equal(viaLinkRes.status, 1);
  assert.match(viaLinkRes.stderr, /application bundle/i);
  assert.equal(existsSync(join(hiddenApp, 'theme.json')), false);

  // 3. --export-all refuses regular file, symlink dir, .app bundle, and poisoned symlink child atomically
  const notADir = join(dir, 'regular-file.txt');
  writeFileSync(notADir, 'keep\n');
  const fileExportRes = runCli(['generate-theme', '--seed', '#7c3aed', '--export-all', notADir]);
  assert.equal(fileExportRes.status, 1);
  assert.match(fileExportRes.stderr, /not a directory/i);
  assert.equal(readFileSync(notADir, 'utf8'), 'keep\n');

  const realDir = join(dir, 'real-dir');
  const symDir = join(dir, 'sym-dir');
  mkdirSync(realDir, { recursive: true });
  symlinkSync(realDir, symDir);
  const symDirRes = runCli(['generate-theme', '--seed', '#7c3aed', '--export-all', symDir]);
  assert.equal(symDirRes.status, 1);
  assert.match(symDirRes.stderr, /symbolic link/i);
  assert.deepEqual(readdirSync(realDir), []);

  const appExportDir = join(dir, 'Bundle.app', 'Contents', 'Themes');
  const appExportRes = runCli(['generate-theme', '--seed', '#7c3aed', '--export-all', appExportDir]);
  assert.equal(appExportRes.status, 1);
  assert.match(appExportRes.stderr, /application bundle/i);
  assert.equal(existsSync(appExportDir), false);

  // Poisoned symlink inside --export-all aborts BEFORE writing ANY file (including --out!)
  const poisonedDir = join(dir, 'poisoned');
  mkdirSync(poisonedDir, { recursive: true });
  const innocentFile = join(dir, 'innocent.yaml');
  writeFileSync(innocentFile, '# safe\n');
  symlinkSync(innocentFile, join(poisonedDir, 'agent-bubbles-safe-slug-dark.warp.yaml'));
  const pairedOut = join(dir, 'should-not-exist.json');
  const poisonedRes = runCli([
    'generate-theme',
    '--seed', '#7c3aed',
    '--slug', 'safe-slug',
    '--out', pairedOut,
    '--export-all', poisonedDir,
  ]);
  assert.equal(poisonedRes.status, 1);
  assert.match(poisonedRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(innocentFile, 'utf8'), '# safe\n');
  assert.deepEqual(readdirSync(poisonedDir), ['agent-bubbles-safe-slug-dark.warp.yaml']);
  assert.equal(existsSync(pairedOut), false, 'Preflight failure must abort before writing --out');

  // 4. --out colliding with --export-all INDEX.txt aborts cleanly before writing anything
  const collideDir = join(dir, 'collide');
  const collideRes = runCli([
    'generate-theme',
    '--seed', '#7c3aed',
    '--out', join(collideDir, 'INDEX.txt'),
    '--export-all', collideDir,
  ]);
  assert.equal(collideRes.status, 1);
  assert.match(collideRes.stderr, /collides/i);
  assert.equal(existsSync(collideDir), false);
});

// ---------------------------------------------------------------------------
// 5. `--preview` Truecolor ANSI & Strict `NO_COLOR` / `--no-color` Compliance
// ---------------------------------------------------------------------------

test('generate-theme --preview renders dual-mode Dark+Light truecolor ANSI card and strictly honors NO_COLOR and --no-color', () => {
  // Color enabled
  const colorRes = runCli([
    'generate-theme',
    '--seed', '#7c3aed',
    '--harmony', 'triadic',
    '--vibe', 'midnight',
    '--contrast', 'AAA',
    '--preview',
  ]);
  assert.equal(colorRes.status, 0, colorRes.stderr);
  assert.match(colorRes.stdout, TRUECOLOR_BG_RE, 'Expected truecolor ANSI background escapes');
  assert.match(colorRes.stdout, TRUECOLOR_FG_RE, 'Expected truecolor ANSI foreground escapes');
  assert.ok(colorRes.stdout.includes('\x1b[0m'), 'Expected ANSI reset sequence');

  const plain = stripAnsi(colorRes.stdout);
  assert.match(plain, /Midnight Triadic #7C3AED/);
  assert.match(plain, /Seed:\s+#7c3aed\s+·\s+Harmony:\s+triadic\s+·\s+Vibe:\s+midnight/);
  assert.match(plain, /WCAG 2\.1:\s+Dark AAA \(\d+\.\d{2}:1\) · Light AAA \(\d+\.\d{2}:1\)/);
  assert.match(plain, /Dark Mode\s+·\s+WCAG AAA \(\d+\.\d{2}:1\)/);
  assert.match(plain, /Light Mode\s+·\s+WCAG AAA \(\d+\.\d{2}:1\)/);
  assert.match(plain, /canvas\s+user\s+accent\s+second\s+tertiary\s+comp/);
  assert.match(plain, /Personas:\s+Gemini · Claude · ChatGPT · DeepSeek \(4\/4 WCAG AAA\)/);

  // Every framed box row has uniform 68-column visible width
  const colorBoxLines = plain.trimEnd().split('\n').slice(0, -1);
  assert.ok(colorBoxLines.length >= 18);
  for (const line of colorBoxLines) {
    assert.equal(line.length, 68, `Expected uniform 68-col colored box row, got ${line.length}: ${line}`);
  }

  // NO_COLOR=1 emits exact zero ESC sequences
  const envNoColor = runCli(
    ['generate-theme', '--seed', '#7c3aed', '--harmony', 'triadic', '--vibe', 'midnight', '--contrast', 'AAA', '--preview'],
    { env: { NO_COLOR: '1' } },
  );
  assert.equal(envNoColor.status, 0, envNoColor.stderr);
  assert.equal(envNoColor.stdout.includes('\x1b'), false, 'NO_COLOR=1 must emit 0 ESC sequences');
  assert.match(envNoColor.stdout, /\[▓▓▓▓▓▓\]/);
  assert.match(envNoColor.stdout, /\[WCAG AAA\]/);
  assert.match(envNoColor.stdout, /Dark Mode/);
  assert.match(envNoColor.stdout, /Light Mode/);

  // NO_COLOR=0 also disables ANSI per no-color.org
  const envZero = runCli(
    ['generate-theme', '--seed', '#7c3aed', '--preview'],
    { env: { NO_COLOR: '0' } },
  );
  assert.equal(envZero.status, 0, envZero.stderr);
  assert.equal(envZero.stdout.includes('\x1b'), false, 'NO_COLOR=0 must emit 0 ESC sequences');

  // Empty NO_COLOR="" keeps truecolor ANSI enabled
  const envEmpty = runCli(
    ['generate-theme', '--seed', '#7c3aed', '--preview'],
    { env: { NO_COLOR: '' } },
  );
  assert.equal(envEmpty.status, 0, envEmpty.stderr);
  assert.match(envEmpty.stdout, TRUECOLOR_BG_RE);

  // --no-color flag emits exact zero ESC sequences and matches NO_COLOR=1
  const flagNoColor = runCli([
    'generate-theme',
    '--seed', '#7c3aed',
    '--harmony', 'triadic',
    '--vibe', 'midnight',
    '--contrast', 'AAA',
    '--preview',
    '--no-color',
  ]);
  assert.equal(flagNoColor.status, 0, flagNoColor.stderr);
  assert.equal(flagNoColor.stdout.includes('\x1b'), false, '--no-color must emit 0 ESC sequences');
  assert.equal(flagNoColor.stdout, envNoColor.stdout);

  const plainBoxLines = flagNoColor.stdout.trimEnd().split('\n').slice(0, -1);
  for (const line of plainBoxLines) {
    assert.equal(line.length, 68, `Expected uniform 68-col plain box row, got ${line.length}: ${line}`);
  }

  // --preview --json emits pure JSON with zero ESC sequences
  const previewJson = runCli(['generate-theme', '--seed', '#7c3aed', '--preview', '--json']);
  assert.equal(previewJson.status, 0, previewJson.stderr);
  assert.equal(previewJson.stdout.includes('\x1b'), false);
  assert.equal(JSON.parse(previewJson.stdout).ok, true);
});

// ---------------------------------------------------------------------------
// 6. Invalid Inputs, Mutual-Exclusivity & Flag-Parsing Regression Checks
// ---------------------------------------------------------------------------

test('generate-theme rejects bad hex, unknown harmony/vibe/contrast/mode, missing seed, and conflicting positional + --seed', () => {
  // Missing seed
  const missingSeed = runCli(['generate-theme']);
  assert.equal(missingSeed.status, 1);
  assert.match(missingSeed.stderr, /Missing seed hex/i);

  const missingSeedJson = runCli(['generate-theme', '--json']);
  assert.equal(missingSeedJson.status, 1);
  assert.equal(JSON.parse(missingSeedJson.stdout).ok, false);

  // Conflicting positional seed and --seed
  const conflictSeed = runCli(['generate-theme', '#7c3aed', '--seed', '#0ea5e9']);
  assert.equal(conflictSeed.status, 1);
  assert.match(conflictSeed.stderr, /Conflicting positional seed/i);

  const conflictSeedJson = runCli(['generate-theme', '#7c3aed', '--seed', '#0ea5e9', '--json']);
  assert.equal(conflictSeedJson.status, 1);
  assert.equal(JSON.parse(conflictSeedJson.stdout).ok, false);

  // Too many positional arguments
  const extraPos = runCli(['generate-theme', '#7c3aed', '#0ea5e9']);
  assert.equal(extraPos.status, 1);
  assert.match(extraPos.stderr, /Usage:/i);

  // Invalid hex strings (including ANSI escape injection attempt)
  for (const badHex of ['not-hex', '#', '#12', '#12345', '#1234567', '#gggggg', 'rgb(0,0,0)', '#7c3aed\x1b[31m']) {
    const res = runCli(['generate-theme', '--seed', badHex]);
    assert.equal(res.status, 1, `Expected exit 1 for bad hex "${badHex}"`);
    assert.equal(res.stderr.includes('\x1b'), false, 'Error stderr must never echo raw ANSI');
    assert.match(res.stderr, /Invalid hex color/i);
  }

  // Unknown harmony
  const badHarmony = runCli(['generate-theme', '--seed', '#7c3aed', '--harmony', 'rainbow']);
  assert.equal(badHarmony.status, 1);
  assert.match(badHarmony.stderr, /Unknown harmony rule/i);

  // Unknown vibe
  const badVibe = runCli(['generate-theme', '--seed', '#7c3aed', '--vibe', 'vaporwave']);
  assert.equal(badVibe.status, 1);
  assert.match(badVibe.stderr, /Unknown harmony vibe/i);

  // Unknown contrast target (including lowercase)
  for (const badContrast of ['AA+', 'aa', 'BBBB']) {
    const res = runCli(['generate-theme', '--seed', '#7c3aed', '--contrast', badContrast]);
    assert.equal(res.status, 1, `Expected exit 1 for bad contrast "${badContrast}"`);
    assert.match(res.stderr, /Unknown contrastTarget/i);
  }

  // Unknown mode
  const badMode = runCli(['generate-theme', '--seed', '#7c3aed', '--mode', 'sepia']);
  assert.equal(badMode.status, 1);
  assert.match(badMode.stderr, /Unknown mode/i);

  // Missing or empty --export-all directory argument
  const missingExportDir = runCli(['generate-theme', '--seed', '#7c3aed', '--export-all']);
  assert.equal(missingExportDir.status, 1);
  assert.match(missingExportDir.stderr, /--export-all.*directory/i);

  const exportDirBeforeFlag = runCli(['generate-theme', '--seed', '#7c3aed', '--export-all', '--preview']);
  assert.equal(exportDirBeforeFlag.status, 1);
  assert.match(exportDirBeforeFlag.stderr, /--export-all.*directory/i);

  const emptyExportDir = runCli(['generate-theme', '--seed', '#7c3aed', '--export-all', '   ']);
  assert.equal(emptyExportDir.status, 1);
  assert.match(emptyExportDir.stderr, /--export-all/i);

  // Regression check: sibling commands keep their exact flag types
  assert.equal(runCli(['validate', '--all', '--strict', '--json']).status, 0);
  assert.equal(runCli(['themes', '--preview', 'catppuccin-mocha', '--no-color']).status, 0);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { exportNativeTheme } from 'agent-bubbles/native-theme';
import { BUILTIN_PRESETS } from '../src/core/recipe.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const examplesDir = join(repoRoot, 'examples', 'recipes');
const dtsPath = join(repoRoot, 'types', 'index.d.ts');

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

const ALL_IMPORT_FORMATS = [
  'vscode',
  'zed',
  'base16',
  'css-vars',
  'ghostty',
  'kitty',
  'alacritty',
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
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete childEnv[k];
      else childEnv[k] = v;
    }
  }
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    env: childEnv,
    encoding: 'utf8',
  });
}

function makeTempDir(t, prefix = 'ab-preview-cli-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ---------------------------------------------------------------------------
// 1. Truecolor ANSI terminal theme preview card
// ---------------------------------------------------------------------------

test('themes --preview catppuccin-mocha renders a truecolor ANSI card with swatches, WCAG grades, and mock chat bubbles', () => {
  const res = runCli(['themes', '--preview', 'catppuccin-mocha']);
  assert.equal(res.status, 0, res.stderr);

  // Truecolor ANSI foreground + background escape sequences present when color enabled
  assert.match(res.stdout, TRUECOLOR_BG_RE, 'Expected truecolor ANSI background escapes');
  assert.match(res.stdout, TRUECOLOR_FG_RE, 'Expected truecolor ANSI foreground escapes');
  assert.ok(res.stdout.includes('\x1b[0m'), 'Expected ANSI reset sequences');

  const plain = stripAnsi(res.stdout);
  assert.match(plain, /Catppuccin Mocha\s+\(catppuccin-mocha\)/);
  assert.match(plain, /\bDARK\b/);
  assert.match(plain, /Palette:\s+pastel-velvet/);
  assert.match(plain, /Backdrop:\s+aurora-glow \/ starlight/);
  assert.match(plain, /Typing FX:\s+sparkles/);
  assert.match(plain, /WCAG 2\.1:\s+Dark (?:AA|AAA) \(\d+\.\d{2}:1\) · Light (?:AA|AAA) \(\d+\.\d{2}:1\)/);
  assert.match(plain, /canvas\s+surface\s+user\s+accent\s+added\s+removed/);
  assert.match(plain, /#[0-9a-f]{6}\s+#[0-9a-f]{6}\s+#[0-9a-f]{6}/);
  assert.match(plain, /User:\s+Preview Catppuccin Mocha bubbles!/);
  assert.match(plain, /Assistant · Claude/);
  assert.match(plain, /> Type a message\.\.\.\s+\[sparkles\]/);
  assert.match(plain, /agent-bubbles export-native --target ghostty --mode dark --recipe examples\/recipes\/catppuccin-mocha\.json/);

  // Every framed box row has uniform 68-column visible width
  const boxLines = plain.trimEnd().split('\n').slice(0, -1);
  assert.ok(boxLines.length >= 16);
  for (const line of boxLines) {
    assert.equal(line.length, 68, `Expected uniform 68-col box row, got ${line.length}: ${line}`);
  }
});

test('themes --preview tokyo-rain --mode light switches to light mode tokens and renders light truecolor preview', () => {
  const lightRes = runCli(['themes', '--preview', 'tokyo-rain', '--mode', 'light']);
  assert.equal(lightRes.status, 0, lightRes.stderr);
  assert.match(lightRes.stdout, TRUECOLOR_BG_RE);
  assert.match(lightRes.stdout, TRUECOLOR_FG_RE);

  const darkRes = runCli(['themes', '--preview', 'tokyo-rain', '--mode', 'dark']);
  assert.equal(darkRes.status, 0, darkRes.stderr);

  const lightPlain = stripAnsi(lightRes.stdout);
  const darkPlain = stripAnsi(darkRes.stdout);

  assert.match(lightPlain, /Tokyo Rain\s+\(tokyo-rain\)/);
  assert.match(lightPlain, /\bLIGHT\b/);
  assert.match(lightPlain, /Palette:\s+tokyo-rain/);
  assert.match(lightPlain, /Backdrop:\s+none \/ tokyo-rain/);
  assert.match(lightPlain, /Typing FX:\s+neon-pulse/);
  assert.match(lightPlain, /WCAG 2\.1:\s+Dark (?:AA|AAA) \(\d+\.\d{2}:1\) · Light (?:AA|AAA) \(\d+\.\d{2}:1\)/);
  assert.match(lightPlain, /Swatches \(light\)/);
  assert.match(darkPlain, /Swatches \(dark\)/);

  // Light and dark outputs produce distinct truecolor swatches & canvas colors
  assert.notEqual(lightRes.stdout, darkRes.stdout);

  const recipe = JSON.parse(readFileSync(join(examplesDir, 'tokyo-rain.json'), 'utf8'));
  const expectedLight = exportNativeTheme(recipe, { target: 'css-vars', mode: 'light' });
  assert.ok(lightPlain.includes(expectedLight.colors.added), 'Expected light semantic added hex in preview');
  assert.ok(lightPlain.includes(expectedLight.colors.removed), 'Expected light semantic removed hex in preview');
});

// ---------------------------------------------------------------------------
// 2. Strict NO_COLOR & --no-color compliance (exact zero ANSI escapes)
// ---------------------------------------------------------------------------

test('themes --preview strictly respects NO_COLOR env var and --no-color flag with zero ANSI escapes', () => {
  // NO_COLOR=1 disables all ANSI escapes
  const envDisabled = runCli(['themes', '--preview', 'catppuccin-mocha'], { env: { NO_COLOR: '1' } });
  assert.equal(envDisabled.status, 0, envDisabled.stderr);
  assert.equal(envDisabled.stdout.includes('\x1b['), false, 'NO_COLOR=1 must emit zero ANSI escapes');
  assert.match(envDisabled.stdout, /\[▓▓▓▓▓▓\]/);
  assert.match(envDisabled.stdout, /#[0-9a-f]{6}/);
  assert.match(envDisabled.stdout, /\[DARK\]/);
  assert.match(envDisabled.stdout, /\[User\] Preview Catppuccin Mocha bubbles!/);
  assert.match(envDisabled.stdout, /\[Assistant · Claude\]/);

  // Any non-empty NO_COLOR value (including "0") disables ANSI per no-color.org
  const envZero = runCli(['themes', '--preview', 'tokyo-rain', '--mode', 'light'], { env: { NO_COLOR: '0' } });
  assert.equal(envZero.status, 0, envZero.stderr);
  assert.equal(envZero.stdout.includes('\x1b['), false, 'NO_COLOR=0 must emit zero ANSI escapes');
  assert.match(envZero.stdout, /\[LIGHT\]/);

  // Empty NO_COLOR="" keeps color enabled per spec (NO_COLOR !== undefined && NO_COLOR !== '')
  const envEmpty = runCli(['themes', '--preview', 'catppuccin-mocha'], { env: { NO_COLOR: '' } });
  assert.equal(envEmpty.status, 0, envEmpty.stderr);
  assert.match(envEmpty.stdout, TRUECOLOR_BG_RE, 'Empty NO_COLOR="" should keep truecolor ANSI enabled');

  // --no-color flag disables all ANSI escapes even when NO_COLOR is unset
  const flagDisabled = runCli(['themes', '--preview', 'catppuccin-mocha', '--no-color']);
  assert.equal(flagDisabled.status, 0, flagDisabled.stderr);
  assert.equal(flagDisabled.stdout.includes('\x1b['), false, '--no-color must emit zero ANSI escapes');
  assert.equal(flagDisabled.stdout, envDisabled.stdout, '--no-color and NO_COLOR=1 should render identical plain cards');

  // Plain-text box rows also maintain uniform 68-column alignment
  const boxLines = flagDisabled.stdout.trimEnd().split('\n').slice(0, -1);
  for (const line of boxLines) {
    assert.equal(line.length, 68, `Expected uniform 68-col plain box row, got ${line.length}: ${line}`);
  }
});

// ---------------------------------------------------------------------------
// 3. Structured --json output & preset / catalog slug / recipe resolution
// ---------------------------------------------------------------------------

test('themes --preview --json returns { id, mode, recipe, colors, contrast } with zero ANSI escapes across presets, slugs, and recipes', t => {
  const externalCwd = makeTempDir(t, 'ab-preview-cwd-');

  const cases = [
    { arg: 'catppuccin-mocha', expectedId: 'catppuccin-mocha', expectedSlug: 'catppuccin-mocha', expectedKind: 'recipe', expectedMode: 'dark' },
    { arg: 'tokyo-rain', mode: 'light', expectedId: 'tokyo-rain', expectedSlug: 'tokyo-rain', expectedKind: 'recipe', expectedMode: 'light' },
    { arg: 'cyber-neon', expectedId: 'cyber-neon', expectedSlug: 'cyber-neon', expectedKind: 'preset', expectedMode: 'dark' },
    { arg: 'imessage', expectedId: 'imessage', expectedSlug: 'imessage', expectedKind: 'preset', expectedMode: 'light' },
    { arg: 'sakura', expectedId: 'night-sakura-velvet', expectedSlug: 'sakura', expectedKind: 'recipe', expectedMode: 'dark' },
    { arg: 'starlight', expectedId: 'obsidian-starlight-cyber', expectedSlug: 'starlight', expectedKind: 'recipe', expectedMode: 'dark' },
    { arg: 'frost', expectedId: 'arctic-frost-whale', expectedSlug: 'frost', expectedKind: 'recipe', expectedMode: 'dark' },
    { arg: 'focus', expectedId: 'minimal-focus-composer', expectedSlug: 'focus', expectedKind: 'recipe', expectedMode: 'dark' },
  ];

  for (const c of cases) {
    const cliArgs = ['themes', '--preview', c.arg, ...(c.mode ? ['--mode', c.mode] : []), '--json'];
    const res = runCli(cliArgs, { cwd: externalCwd });
    assert.equal(res.status, 0, `${c.arg}: ${res.stderr}`);
    assert.equal(res.stdout.includes('\x1b['), false, `${c.arg} --json must emit zero ANSI escapes`);

    const payload = JSON.parse(res.stdout);
    assert.equal(payload.id, c.expectedId);
    assert.equal(payload.slug, c.expectedSlug);
    assert.equal(payload.kind, c.expectedKind);
    assert.equal(payload.mode, c.expectedMode);
    assert.equal(typeof payload.title, 'string');
    assert.ok(payload.title.length > 0);
    assert.equal(payload.recipe.schemaVersion, 2);

    for (const colorKey of [
      'paper', 'ink', 'accent', 'muted', 'added', 'removed', 'warning', 'info', 'skill',
      'canvas', 'surface', 'elevated', 'border',
      'userBg', 'userInk', 'assistantBg', 'assistantInk', 'composerBg', 'composerInk',
      'accentSafe', 'accentInk',
    ]) {
      assert.match(payload.colors[colorKey], /^#[0-9a-f]{6}$/i, `${c.arg} missing valid hex for colors.${colorKey}`);
    }

    assert.equal(payload.contrast.ok, true);
    assert.equal(payload.contrast.activeMode, c.expectedMode);
    assert.ok(['AA', 'AAA'].includes(payload.contrast.grade));
    assert.ok(payload.contrast.minRatio >= 4.5);
    assert.equal(payload.contrast.dark.ok, true);
    assert.ok(payload.contrast.dark.minRatio >= 4.5);
    assert.equal(payload.contrast.light.ok, true);
    assert.ok(payload.contrast.light.minRatio >= 4.5);
  }

  // Every preset and every catalog theme resolves cleanly in terminal preview mode
  for (const presetId of Object.keys(BUILTIN_PRESETS)) {
    const res = runCli(['themes', '--preview', presetId, '--no-color']);
    assert.equal(res.status, 0, `preset ${presetId}: ${res.stderr}`);
    assert.equal(res.stdout.includes('\x1b['), false);
  }
  assert.equal(THEME_PAGES.length, 30);
});

// ---------------------------------------------------------------------------
// 4. Unknown theme ID, invalid --mode, and hostile input rejection
// ---------------------------------------------------------------------------

test('themes --preview rejects unknown IDs, invalid modes, and hostile inputs cleanly with exit code 1 and suggestions', () => {
  // Typo triggers close suggestion
  const typo = runCli(['themes', '--preview', 'catpucin-moca']);
  assert.equal(typo.status, 1);
  assert.equal(typo.stdout, '');
  assert.equal(typo.stderr.includes('\x1b['), false);
  assert.match(typo.stderr, /Unknown theme "catpucin-moca"/);
  assert.match(typo.stderr, /Did you mean:.*catppuccin-mocha/);
  assert.match(typo.stderr, /agent-bubbles themes/);

  // Completely unrelated ID still returns helpful suggestions
  const missing = runCli(['themes', '--preview', 'totally-unknown-theme-xyz']);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Unknown theme "totally-unknown-theme-xyz"/);
  assert.match(missing.stderr, /Did you mean:/);

  // Unknown ID with --json returns structured error JSON with suggestions and zero ANSI
  const missingJson = runCli(['themes', '--preview', 'tokyo-ran', '--json']);
  assert.equal(missingJson.status, 1);
  assert.equal(missingJson.stdout.includes('\x1b['), false);
  const errPayload = JSON.parse(missingJson.stdout);
  assert.equal(errPayload.ok, false);
  assert.equal(errPayload.code, 'UNKNOWN_THEME');
  assert.ok(Array.isArray(errPayload.suggestions) && errPayload.suggestions.includes('tokyo-rain'));

  // Empty theme ID rejected
  const emptyRes = runCli(['themes', '--preview', '   ']);
  assert.equal(emptyRes.status, 1);
  assert.match(emptyRes.stderr, /Missing theme ID/);

  // Path traversal, prototype keys, and control-char/ANSI injection rejected safely
  for (const hostile of ['../../etc/passwd', '__proto__', 'constructor', 'evil\x1b[31mred\x1b[0m']) {
    const res = runCli(['themes', '--preview', hostile]);
    assert.equal(res.status, 1, `Expected exit 1 for ${JSON.stringify(hostile)}`);
    assert.equal(res.stderr.includes('\x1b['), false, 'Error output must never echo raw ANSI escapes');
  }

  // Invalid --mode rejected in both plain and --json modes
  const badMode = runCli(['themes', '--preview', 'catppuccin-mocha', '--mode', 'sepia']);
  assert.equal(badMode.status, 1);
  assert.match(badMode.stderr, /Invalid --mode/i);

  const badModeJson = runCli(['themes', '--preview', 'catppuccin-mocha', '--mode', 'auto', '--json']);
  assert.equal(badModeJson.status, 1);
  assert.equal(JSON.parse(badModeJson.stdout).ok, false);

  // --mode without --preview rejected cleanly
  const orphanMode = runCli(['themes', '--mode', 'light']);
  assert.equal(orphanMode.status, 1);
  assert.match(orphanMode.stderr, /--mode requires --preview/i);
});

// ---------------------------------------------------------------------------
// 5. Full 12-format export-native, 7-format import, info --json, and TypeScript union sync
// ---------------------------------------------------------------------------

test('12-format sync: info --json, export-native CLI, and types/index.d.ts all stay aligned on all 12 export & 7 import formats', t => {
  const dir = makeTempDir(t, 'ab-12fmt-sync-');
  const mochaFile = join(examplesDir, 'catppuccin-mocha.json');
  const mochaRecipe = JSON.parse(readFileSync(mochaFile, 'utf8'));

  // 1. Runtime formats list
  assert.deepEqual([...exportNativeTheme.formats], ALL_NATIVE_FORMATS);

  // 2. TypeScript NativeThemeTarget / NativeThemeFormat & DetectedImportThemeFormat cover all 12 / 7 formats
  const dts = readFileSync(dtsPath, 'utf8');
  const targetMatch = /export type NativeThemeTarget =([\s\S]*?);/.exec(dts);
  assert.ok(targetMatch, 'types/index.d.ts must declare NativeThemeTarget');
  for (const format of ALL_NATIVE_FORMATS) {
    assert.ok(targetMatch[1].includes(`'${format}'`), `NativeThemeTarget missing '${format}'`);
  }
  const importMatch = /export type DetectedImportThemeFormat =([\s\S]*?);/.exec(dts);
  assert.ok(importMatch, 'types/index.d.ts must declare DetectedImportThemeFormat');
  for (const format of ALL_IMPORT_FORMATS) {
    assert.ok(importMatch[1].includes(`'${format}'`), `DetectedImportThemeFormat missing '${format}'`);
  }

  // 3. `info --json` & `info` expose all 12 export formats & 7 import formats with crisp metadata & install path hints
  const infoJsonRes = runCli(['info', '--json']);
  assert.equal(infoJsonRes.status, 0, infoJsonRes.stderr);
  const info = JSON.parse(infoJsonRes.stdout);
  assert.deepEqual(info.nativeExportFormats.map(f => f.id), ALL_NATIVE_FORMATS);
  assert.deepEqual(info.importThemeFormats.map(f => f.id), ALL_IMPORT_FORMATS);
  const byId = Object.fromEntries(info.nativeExportFormats.map(f => [f.id, f]));
  assert.equal(byId.base16.extension, '.base16.yaml');
  assert.match(byId.base16.ecosystem, /Base16/i);
  assert.match(byId.base16.installPath, /tinted-theming\/tinty\/custom-schemes\/base16/);
  assert.equal(byId.ghostty.extension, '.ghostty');
  assert.match(byId.ghostty.ecosystem, /Ghostty/i);
  assert.match(byId.ghostty.installPath, /ghostty\/themes/);
  assert.equal(byId.alacritty.extension, '.alacritty.toml');
  assert.match(byId.alacritty.ecosystem, /Alacritty/i);
  assert.match(byId.alacritty.installPath, /alacritty\/themes/);
  assert.equal(byId.wezterm.extension, '.wezterm.toml');
  assert.match(byId.wezterm.ecosystem, /WezTerm/i);
  assert.match(byId.wezterm.installPath, /wezterm\/colors/);
  assert.equal(byId.kitty.extension, '.kitty.conf');
  assert.match(byId.kitty.ecosystem, /Kitty/i);
  assert.match(byId.kitty.installPath, /kitty\/themes/);
  assert.equal(byId.warp.extension, '.warp.yaml');
  assert.match(byId.warp.ecosystem, /Warp/i);
  assert.match(byId.warp.installPath, /\.warp\/themes/);

  const infoHumanRes = runCli(['info']);
  assert.equal(infoHumanRes.status, 0, infoHumanRes.stderr);
  assert.match(
    infoHumanRes.stdout,
    /Native export:\s+12 formats \(codex, opencode, vscode, zed, css-vars, tailwind, base16, ghostty, alacritty, wezterm, kitty, warp\)/,
  );
  assert.match(
    infoHumanRes.stdout,
    /Theme import:\s+7 formats \(vscode, zed, base16, css-vars, ghostty, kitty, alacritty\)/,
  );

  // 4. `export-native` works for every single one of the 12 formats (stdout, --json, --out)
  for (const format of ALL_NATIVE_FORMATS) {
    const expected = exportNativeTheme(mochaRecipe, { format, mode: 'dark' });

    const jsonRes = runCli(['export-native', '--format', format, '--mode', 'dark', '--recipe', mochaFile, '--json']);
    assert.equal(jsonRes.status, 0, `${format} --json: ${jsonRes.stderr}`);
    const payload = JSON.parse(jsonRes.stdout);
    assert.equal(payload.format, format);
    assert.equal(payload.filename, expected.filename);
    assert.equal(payload.mime, expected.mime);
    assert.equal(payload.text, expected.text);
    assert.deepEqual(payload.colors, expected.colors);

    const outPath = join(dir, format, expected.filename);
    const outRes = runCli(['export-native', '--target', format, '--mode', 'dark', '--recipe', mochaFile, '--out', outPath]);
    assert.equal(outRes.status, 0, `${format} --out: ${outRes.stderr}`);
    assert.equal(outRes.stdout.trim(), outPath);
    assert.equal(readFileSync(outPath, 'utf8'), expected.text);
  }

  // 5. Custom --name / --slug on terminal formats + .app / symlink refusal
  for (const format of ['base16', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp']) {
    const namedRes = runCli([
      'export-native', '--format', format, '--mode', 'light', '--preset', 'winter-snow',
      '--name', 'Arctic Studio', '--slug', 'arctic-studio', '--json',
    ]);
    assert.equal(namedRes.status, 0, `${format} named: ${namedRes.stderr}`);
    const namedPayload = JSON.parse(namedRes.stdout);
    assert.ok(namedPayload.filename.startsWith('agent-bubbles-arctic-studio-light.'));
    assert.match(namedPayload.text, /Arctic Studio/);

    const appOut = join(dir, 'Guard.app', 'Contents', namedPayload.filename);
    assert.equal(runCli(['export-native', '--format', format, '--preset', 'imessage', '--out', appOut]).status, 1);
    assert.equal(existsSync(appOut), false);

    const real = join(dir, `real-${format}.txt`);
    const link = join(dir, `link-${format}.txt`);
    writeFileSync(real, 'keep\n');
    symlinkSync(real, link);
    assert.equal(runCli(['export-native', '--format', format, '--preset', 'imessage', '--out', link]).status, 1);
    assert.equal(readFileSync(real, 'utf8'), 'keep\n');
  }
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import * as mainSdk from 'agent-bubbles';
import * as importThemeSubpath from 'agent-bubbles/import-theme';
import * as importThemeCore from '../src/core/import-theme.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));

const IMPORT_THEME_EXPORTS = [
  'IMPORT_THEME_FORMATS',
  'detectImportFormat',
  'importExternalTheme',
];

function runCli(args, { cwd = repoRoot } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
}

function makeTempDir(t, prefix = 'ab-import-cli-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function assertGeneratedRecipePassesValidateAndAudit(filePath) {
  assert.ok(existsSync(filePath), `Expected generated recipe file to exist: ${filePath}`);
  const validateRes = runCli(['validate', filePath, '--strict', '--json']);
  assert.equal(validateRes.status, 0, `validate --strict failed for ${filePath}:\n${validateRes.stdout}\n${validateRes.stderr}`);
  const validatePayload = JSON.parse(validateRes.stdout);
  assert.equal(validatePayload.valid, true);
  assert.equal(validatePayload.strict, true);
  assert.deepEqual(validatePayload.errors, []);
  assert.deepEqual(validatePayload.warnings, []);
  assert.equal(validatePayload.contrast.ok, true);
  assert.ok(['AA', 'AAA'].includes(validatePayload.contrast.grade));

  const auditRes = runCli(['audit', filePath, '--json']);
  assert.equal(auditRes.status, 0, `audit failed for ${filePath}:\n${auditRes.stdout}\n${auditRes.stderr}`);
  const auditPayload = JSON.parse(auditRes.stdout);
  assert.equal(auditPayload.ok, true);
  assert.ok(auditPayload.minRatio >= 4.5, `Expected minRatio >= 4.5, got ${auditPayload.minRatio}`);
  assert.ok(['AA', 'AAA'].includes(auditPayload.grade));
}

// ---------------------------------------------------------------------------
// 1. Public SDK, Subpath Export, package.json, TypeScript & Help Parity
// ---------------------------------------------------------------------------

test('public SDK (agent-bubbles) and subpath (agent-bubbles/import-theme) expose identical importer APIs and types', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./import-theme'], './src/core/import-theme.mjs');

  assert.deepEqual(Object.keys(importThemeSubpath).sort(), [...IMPORT_THEME_EXPORTS].sort());
  for (const name of IMPORT_THEME_EXPORTS) {
    assert.equal(importThemeSubpath[name], importThemeCore[name], `agent-bubbles/import-theme.${name} must match src/core/import-theme.mjs`);
    assert.equal(mainSdk[name], importThemeCore[name], `agent-bubbles.${name} must match src/core/import-theme.mjs`);
  }

  assert.deepEqual(
    [...mainSdk.IMPORT_THEME_FORMATS],
    ['auto', 'vscode', 'zed', 'base16', 'css-vars', 'ghostty', 'kitty', 'alacritty'],
  );
  assert.equal(Object.isFrozen(mainSdk.IMPORT_THEME_FORMATS), true);

  const sampleCss = ':root { --bg: #111622; --accent: #7aa2f7; --text: #e2e8f0; }';
  assert.equal(importThemeSubpath.detectImportFormat(sampleCss), 'css-vars');
  assert.equal(mainSdk.detectImportFormat(sampleCss), 'css-vars');

  const imported = mainSdk.importExternalTheme(sampleCss, { name: 'SDK Parity Check' });
  assert.equal(imported.ok, true);
  assert.equal(imported.format, 'css-vars');
  assert.equal(imported.name, 'SDK Parity Check');
  assert.equal(imported.mode, 'dark');
  assert.equal(imported.contrast.ok, true);
  assert.equal(mainSdk.validateRecipe(imported.recipe, { strict: true }).valid, true);

  // Verify types/index.d.ts syntax, interfaces, declarations, and subpath map
  const dts = readFileSync(join(repoRoot, 'types', 'index.d.ts'), 'utf8');
  assert.doesNotThrow(() => stripTypeScriptTypes(dts));
  for (const symbol of [
    'ImportThemeFormat',
    'DetectedImportThemeFormat',
    'ImportExternalThemeOptions',
    'ImportedThemeColors',
    'ImportExternalThemeSuccess',
    'ImportExternalThemeFailure',
    'ImportExternalThemeResult',
    'ImportThemeSubpathModule',
  ]) {
    assert.match(dts, new RegExp(`^export\\s+(?:interface|type)\\s+${symbol}\\b`, 'm'), `Missing TS symbol ${symbol}`);
  }
  for (const runtimeExport of IMPORT_THEME_EXPORTS) {
    assert.match(dts, new RegExp(`^export\\s+declare\\s+(?:function|const)\\s+${runtimeExport}\\b`, 'm'), `Missing declare for ${runtimeExport}`);
  }
  assert.match(dts, /'\.\/import-theme':\s*ImportThemeSubpathModule;/);
  const detectedMatch = /export type DetectedImportThemeFormat =([\s\S]*?);/.exec(dts);
  assert.ok(detectedMatch, 'Missing DetectedImportThemeFormat union in types/index.d.ts');
  for (const fmt of ['vscode', 'zed', 'base16', 'css-vars', 'ghostty', 'kitty', 'alacritty']) {
    assert.ok(detectedMatch[1].includes(`'${fmt}'`), `DetectedImportThemeFormat missing '${fmt}'`);
  }

  // Help mentions import-theme and all of its flags (including all 7 formats + auto)
  for (const helpArgs of [['--help'], ['import-theme', '--help']]) {
    const helpRes = runCli(helpArgs);
    assert.equal(helpRes.status, 0);
    assert.match(helpRes.stdout, /\bimport-theme\b/);
    assert.match(helpRes.stdout, /import-theme <file>/);
    assert.match(helpRes.stdout, /--format auto\|vscode\|zed\|base16\|css-vars\|ghostty\|kitty\|alacritty/);
    assert.match(helpRes.stdout, /Ghostty, Kitty, Alacritty/);
    assert.match(helpRes.stdout, /--theme-index <n>/);
    assert.match(helpRes.stdout, /--name <title>/);
    assert.match(helpRes.stdout, /--out <file>/);
    assert.match(helpRes.stdout, /--force/);
    assert.match(helpRes.stdout, /--json/);
  }
});

// ---------------------------------------------------------------------------
// 2. End-to-End VS Code JSONC Import (stdout, --out, --force, --json, --name)
// ---------------------------------------------------------------------------

test('agent-bubbles import-theme imports VS Code JSONC across stdout, --out, --force, --name, and --json', t => {
  const dir = makeTempDir(t);
  const vsCodePath = join(dir, 'tokyo-night.jsonc');
  writeFileSync(vsCodePath, `{
    // VS Code / Cursor JSONC theme with comments and trailing commas
    "$schema": "vscode://schemas/color-theme",
    "name": "Tokyo Night Storm",
    "type": "dark",
    /* Block comment with "fake": "#000000" */
    "colors": {
      "editor.background": "#1a1b26ff",
      "editor.foreground": "#c0caf5",
      "sideBar.background": "#16161e",
      "activityBar.background": "#16161e",
      "panel.background": "#00000000",
      "input.background": "#24283b",
      "input.border": "#3b4261",
      "focusBorder": "#7aa2f7",
      "button.background": "#7aa2f7",
      "chat.requestBackground": "#283457",
    },
  }`);

  // 1. Default stdout outputs clean formatted schema-linked recipe JSON
  const stdoutRes = runCli(['import-theme', vsCodePath], { cwd: dir });
  assert.equal(stdoutRes.status, 0, stdoutRes.stderr);
  assert.equal(stdoutRes.stderr, '');
  const stdoutRecipe = JSON.parse(stdoutRes.stdout);
  assert.equal(stdoutRecipe.$schema, '../../schemas/recipe.schema.json');
  assert.equal(stdoutRecipe.schemaVersion, 2);
  assert.equal(stdoutRecipe.meta.id, 'tokyo-night-storm');
  assert.equal(stdoutRecipe.meta.name, 'Tokyo Night Storm');
  assert.match(stdoutRecipe.meta.description, /VS Code/);
  assert.equal(stdoutRecipe.mode, 'dark');
  assert.equal(stdoutRecipe.surface.accent, '#7aa2f7');

  // 2. --json without --out returns full structured envelope with out: null
  const jsonOnlyRes = runCli(['import-theme', vsCodePath, '--json'], { cwd: dir });
  assert.equal(jsonOnlyRes.status, 0, jsonOnlyRes.stderr);
  const jsonOnly = JSON.parse(jsonOnlyRes.stdout);
  assert.equal(jsonOnly.ok, true);
  assert.equal(jsonOnly.format, 'vscode');
  assert.equal(jsonOnly.name, 'Tokyo Night Storm');
  assert.equal(jsonOnly.mode, 'dark');
  assert.equal(jsonOnly.out, null);
  assert.equal(jsonOnly.recipe.meta.id, 'tokyo-night-storm');
  assert.equal(jsonOnly.extractedColors.accent, '#7aa2f7');
  assert.equal(jsonOnly.contrast.ok, true);
  assert.deepEqual(jsonOnly.warnings, []);

  // 3. --out writes schema-linked recipe JSON and prints concise summary; passes validate --strict & audit
  const outFile = join(dir, 'nested', 'tokyo-night.recipe.json');
  const outRes = runCli(['import-theme', vsCodePath, '--out', outFile], { cwd: dir });
  assert.equal(outRes.status, 0, outRes.stderr);
  assert.match(outRes.stdout, /Imported theme recipe:/);
  assert.match(outRes.stdout, /Source: vscode/);
  assert.match(outRes.stdout, /Tokyo Night Storm/);
  assert.match(outRes.stdout, /Contrast: (?:AA|AAA)/);
  assert.match(outRes.stdout, /agent-bubbles validate .* --strict/);
  assert.match(outRes.stdout, /agent-bubbles audit /);
  assertGeneratedRecipePassesValidateAndAudit(outFile);

  // 4. --force + --name + --format vscode + --json overwrites cleanly and sanitizes XSS in --name
  const forcedRes = runCli([
    'import-theme', vsCodePath,
    '--format', 'vscode',
    '--name', '<script>alert(1)</script><b>Custom Tokyo</b>',
    '--out', outFile,
    '--force',
    '--json',
  ], { cwd: dir });
  assert.equal(forcedRes.status, 0, forcedRes.stderr);
  const forced = JSON.parse(forcedRes.stdout);
  assert.equal(forced.ok, true);
  assert.equal(forced.format, 'vscode');
  assert.equal(forced.name, 'Custom Tokyo');
  assert.equal(forced.out, outFile);
  assert.equal(forced.recipe.meta.id, 'custom-tokyo');
  assert.equal(forced.recipe.meta.name, 'Custom Tokyo');
  const written = JSON.parse(readFileSync(outFile, 'utf8'));
  assert.deepEqual(written, forced.recipe);
  assertGeneratedRecipePassesValidateAndAudit(outFile);

  // 5. Low-contrast external accent auto-upgrades to WCAG AA with warnings and still passes audit
  const lowContrastPath = join(dir, 'low-contrast.json');
  writeFileSync(lowContrastPath, JSON.stringify({
    name: 'Dim Accent Dark',
    type: 'dark',
    colors: {
      'editor.background': '#1b1d28',
      'editor.foreground': '#e6eaf2',
      focusBorder: '#2a2d3a',
    },
  }));
  const lowOut = join(dir, 'dim-accent.recipe.json');
  const lowRes = runCli(['import-theme', lowContrastPath, '--out', lowOut, '--json'], { cwd: dir });
  assert.equal(lowRes.status, 0, lowRes.stderr);
  const lowPayload = JSON.parse(lowRes.stdout);
  assert.equal(lowPayload.ok, true);
  assert.ok(lowPayload.warnings.length >= 1, 'Expected contrast auto-upgrade warning');
  assert.notEqual(lowPayload.recipe.surface.accent, '#2a2d3a');
  assert.equal(lowPayload.contrast.ok, true);
  assertGeneratedRecipePassesValidateAndAudit(lowOut);
});

// ---------------------------------------------------------------------------
// 3. End-to-End Zed v0.2.0 Multi-Theme Family (--theme-index)
// ---------------------------------------------------------------------------

test('agent-bubbles import-theme imports Zed v0.2.0 theme families with --theme-index', t => {
  const dir = makeTempDir(t);
  const zedPath = join(dir, 'nord-family.zed.json');
  writeFileSync(zedPath, JSON.stringify({
    $schema: 'https://zed.dev/schema/themes/v0.2.0.json',
    name: 'Nord Family',
    author: 'Arctic Studio',
    themes: [
      {
        name: 'Nord Dark',
        appearance: 'dark',
        style: {
          background: '#2e3440ff',
          'surface.background': '#3b4252ff',
          'elevated_surface.background': '#434c5eff',
          'editor.background': '#2e3440ff',
          'editor.foreground': '#eceff4ff',
          text: '#eceff4ff',
          'text.accent': '#88c0d0ff',
          border: '#4c566aff',
        },
      },
      {
        name: 'Nord Snow Storm',
        appearance: 'light',
        style: {
          background: '#eceff4ff',
          'surface.background': '#e5e9f0ff',
          'elevated_surface.background': '#ffffffff',
          'editor.background': '#eceff4ff',
          'editor.foreground': '#2e3440ff',
          text: '#2e3440ff',
          border: '#d8dee9ff',
          syntax: {
            function: { color: '#2e5c9aff' },
          },
        },
      },
    ],
  }, null, 2));

  // Default index 0 (dark)
  const darkOut = join(dir, 'nord-dark.json');
  const darkRes = runCli(['import-theme', zedPath, '--out', darkOut, '--json'], { cwd: dir });
  assert.equal(darkRes.status, 0, darkRes.stderr);
  const darkPayload = JSON.parse(darkRes.stdout);
  assert.equal(darkPayload.ok, true);
  assert.equal(darkPayload.format, 'zed');
  assert.equal(darkPayload.name, 'Nord Dark');
  assert.equal(darkPayload.mode, 'dark');
  assert.equal(darkPayload.out, darkOut);
  assert.equal(darkPayload.extractedColors.accent, '#88c0d0');
  assertGeneratedRecipePassesValidateAndAudit(darkOut);

  // Explicit --theme-index 1 (light)
  const lightOut = join(dir, 'nord-light.json');
  const lightRes = runCli(['import-theme', zedPath, '--format', 'zed', '--theme-index', '1', '--out', lightOut, '--json'], { cwd: dir });
  assert.equal(lightRes.status, 0, lightRes.stderr);
  const lightPayload = JSON.parse(lightRes.stdout);
  assert.equal(lightPayload.ok, true);
  assert.equal(lightPayload.format, 'zed');
  assert.equal(lightPayload.name, 'Nord Snow Storm');
  assert.equal(lightPayload.mode, 'light');
  assert.equal(lightPayload.out, lightOut);
  assert.equal(lightPayload.recipe.meta.id, 'nord-snow-storm');
  assert.equal(lightPayload.extractedColors.accent, '#2e5c9a');
  assertGeneratedRecipePassesValidateAndAudit(lightOut);

  // Out-of-range --theme-index returns INVALID_THEME_INDEX cleanly
  const oobRes = runCli(['import-theme', zedPath, '--theme-index', '2', '--json'], { cwd: dir });
  assert.equal(oobRes.status, 1);
  const oobPayload = JSON.parse(oobRes.stdout);
  assert.equal(oobPayload.ok, false);
  assert.equal(oobPayload.code, 'INVALID_THEME_INDEX');
});

// ---------------------------------------------------------------------------
// 4. End-to-End Base16 / Base24 YAML Import
// ---------------------------------------------------------------------------

test('agent-bubbles import-theme imports classic and tinted-theming Base16 YAML files', t => {
  const dir = makeTempDir(t);

  // Classic Base16 YAML (bare hex without #)
  const gruvboxPath = join(dir, 'gruvbox-dark.yaml');
  writeFileSync(gruvboxPath, `
# Classic Base16 YAML
scheme: "Gruvbox dark, medium"
author: "Dawid Kurek"
base00: "282828" # Default Background
base01: "3c3836"
base02: 504945
base03: 665c54
base04: "bdae93"
base05: 'd5c4a1'
base06: "ebdbb2"
base07: "fbf1c7"
base08: "fb4934"
base09: "fe8019"
base0A: "fabd2f"
base0B: "b8bb26"
base0C: "8ec07c"
base0D: "83a598"
base0E: "d3869b"
base0F: "d65d0e"
`);

  const gruvboxOut = join(dir, 'gruvbox.recipe.json');
  const gruvboxRes = runCli(['import-theme', gruvboxPath, '--out', gruvboxOut, '--json'], { cwd: dir });
  assert.equal(gruvboxRes.status, 0, gruvboxRes.stderr);
  const gruvboxPayload = JSON.parse(gruvboxRes.stdout);
  assert.equal(gruvboxPayload.ok, true);
  assert.equal(gruvboxPayload.format, 'base16');
  assert.equal(gruvboxPayload.mode, 'dark');
  assert.equal(gruvboxPayload.name, 'Gruvbox dark, medium');
  assert.equal(gruvboxPayload.recipe.meta.id, 'gruvbox-dark-medium');
  assert.equal(gruvboxPayload.extractedColors.accent, '#83a598');
  assertGeneratedRecipePassesValidateAndAudit(gruvboxOut);

  // Tinted-theming spec YAML with nested palette: and diacritics in name
  const rosePinePath = join(dir, 'rose-pine-dawn.yml');
  writeFileSync(rosePinePath, `---
system: "base16"
name: "Rosé Pine Dawn"
author: "Emilia Dunfelt"
variant: "light"
palette:
  base00: #faf4ed
  base01: #fffaf3
  base02: #f2e9e1
  base03: #9893a5
  base04: #797593
  base05: #575279
  base0d: #286983 # Pine
  base0e: #907aa9
`);

  const roseOut = join(dir, 'rose-pine-dawn.recipe.json');
  const roseRes = runCli(['import-theme', rosePinePath, '--format', 'base16', '--out', roseOut], { cwd: dir });
  assert.equal(roseRes.status, 0, roseRes.stderr);
  assert.match(roseRes.stdout, /Source: base16/);
  const roseRecipe = JSON.parse(readFileSync(roseOut, 'utf8'));
  assert.equal(roseRecipe.mode, 'light');
  assert.equal(roseRecipe.meta.id, 'rose-pine-dawn');
  assert.equal(roseRecipe.meta.name, 'Rosé Pine Dawn');
  assertGeneratedRecipePassesValidateAndAudit(roseOut);
});

// ---------------------------------------------------------------------------
// 5. End-to-End CSS `:root` & Tailwind v4 `@theme` Import + Export Round-Trip
// ---------------------------------------------------------------------------

test('agent-bubbles import-theme imports CSS :root, Tailwind v4 @theme, and export-native round-trips', t => {
  const dir = makeTempDir(t);

  // Multi-block CSS `:root` + `[data-theme="paper-day"]`
  const cssPath = join(dir, 'tokens.css');
  writeFileSync(cssPath, `/* Name: Midnight Cobalt */
:root {
  color-scheme: dark;
  --bg-canvas: #0f172a;
  --bg-surface: #1e293b;
  --text-primary: #f8fafc;
  --brand-accent: #60a5fa;
  --accent: var(--brand-accent);
  --ab-radius: 18px;
  --ab-blur: 14px;
}

[data-theme="paper-day"] {
  color-scheme: light;
  --background: #fcfaf5;
  --surface: #f4efe6;
  --foreground: #1c1917;
  --primary: #1d4ed8;
}
`);

  const cssDarkOut = join(dir, 'midnight-cobalt.recipe.json');
  const cssDarkRes = runCli(['import-theme', cssPath, '--out', cssDarkOut, '--json'], { cwd: dir });
  assert.equal(cssDarkRes.status, 0, cssDarkRes.stderr);
  const cssDarkPayload = JSON.parse(cssDarkRes.stdout);
  assert.equal(cssDarkPayload.ok, true);
  assert.equal(cssDarkPayload.format, 'css-vars');
  assert.equal(cssDarkPayload.mode, 'dark');
  assert.equal(cssDarkPayload.name, 'Midnight Cobalt');
  assert.equal(cssDarkPayload.recipe.surface.radius, 18);
  assert.equal(cssDarkPayload.recipe.surface.blur, 14);
  assertGeneratedRecipePassesValidateAndAudit(cssDarkOut);

  const cssLightOut = join(dir, 'paper-day.recipe.json');
  const cssLightRes = runCli([
    'import-theme', cssPath,
    '--format', 'css-vars',
    '--theme-index', '1',
    '--name', 'Paper Day',
    '--out', cssLightOut,
    '--json',
  ], { cwd: dir });
  assert.equal(cssLightRes.status, 0, cssLightRes.stderr);
  const cssLightPayload = JSON.parse(cssLightRes.stdout);
  assert.equal(cssLightPayload.ok, true);
  assert.equal(cssLightPayload.format, 'css-vars');
  assert.equal(cssLightPayload.mode, 'light');
  assert.equal(cssLightPayload.recipe.meta.id, 'paper-day');
  assertGeneratedRecipePassesValidateAndAudit(cssLightOut);

  // Tailwind v4 `@theme`
  const tailwindPath = join(dir, 'app.tailwind.css');
  writeFileSync(tailwindPath, `/* Theme: Emerald Signal */
@theme {
  --color-chat-canvas: #0c1715;
  --color-chat-surface: #132622;
  --color-chat-ink: #ecfdf5;
  --color-chat-accent: #34d399;
  --color-chat-border: #1f3d36;
  --radius-chat: 12px;
}
`);
  const twOut = join(dir, 'emerald-signal.recipe.json');
  const twRes = runCli(['import-theme', tailwindPath, '--out', twOut, '--json'], { cwd: dir });
  assert.equal(twRes.status, 0, twRes.stderr);
  const twPayload = JSON.parse(twRes.stdout);
  assert.equal(twPayload.ok, true);
  assert.equal(twPayload.format, 'css-vars');
  assert.equal(twPayload.mode, 'dark');
  assert.equal(twPayload.name, 'Emerald Signal');
  assert.equal(twPayload.out, twOut);
  assertGeneratedRecipePassesValidateAndAudit(twOut);

  // Round-trip from `agent-bubbles export-native --format tailwind`
  const exportedTw = join(dir, 'exported-cyber.tailwind.css');
  const exportRes = runCli(['export-native', '--format', 'tailwind', '--preset', 'cyber-neon', '--mode', 'dark', '--out', exportedTw], { cwd: dir });
  assert.equal(exportRes.status, 0, exportRes.stderr);
  const reimportedOut = join(dir, 'reimported-cyber.recipe.json');
  const reimportRes = runCli(['import-theme', exportedTw, '--out', reimportedOut, '--json'], { cwd: dir });
  assert.equal(reimportRes.status, 0, reimportRes.stderr);
  assert.equal(JSON.parse(reimportRes.stdout).ok, true);
  assertGeneratedRecipePassesValidateAndAudit(reimportedOut);
});

// ---------------------------------------------------------------------------
// 5b. End-to-End Ghostty, Kitty, and Alacritty Import + Export Round-Trip
// ---------------------------------------------------------------------------

test('agent-bubbles import-theme imports Ghostty, Kitty, and Alacritty files via auto-detect and explicit --format', t => {
  const dir = makeTempDir(t);

  // 1. Ghostty dark theme (auto-detect + explicit --format ghostty)
  const ghosttyPath = join(dir, 'nord-night.ghostty');
  writeFileSync(ghosttyPath, `# Nord Night Ghostty
background = #2e3440
foreground = #eceff4
cursor-color = #88c0d0
cursor-text = #2e3440
selection-background = #434c5e
selection-foreground = #eceff4
palette = 0=#3b4252
palette = 1=#bf616a
palette = 2=#a3be8c
palette = 4=#81a1c1
palette = 7=#e5e9f0
palette = 15=#eceff4
`);

  const ghosttyAutoOut = join(dir, 'ghostty-auto.recipe.json');
  const ghosttyAutoRes = runCli(['import-theme', ghosttyPath, '--out', ghosttyAutoOut, '--json'], { cwd: dir });
  assert.equal(ghosttyAutoRes.status, 0, ghosttyAutoRes.stderr);
  const ghosttyAuto = JSON.parse(ghosttyAutoRes.stdout);
  assert.equal(ghosttyAuto.ok, true);
  assert.equal(ghosttyAuto.format, 'ghostty');
  assert.equal(ghosttyAuto.mode, 'dark');
  assert.equal(ghosttyAuto.out, ghosttyAutoOut);
  assert.match(ghosttyAuto.recipe.meta.description, /Imported from Ghostty/);
  assertGeneratedRecipePassesValidateAndAudit(ghosttyAutoOut);

  const ghosttyExplicitOut = join(dir, 'ghostty-explicit.recipe.json');
  const ghosttyExplicitRes = runCli([
    'import-theme', ghosttyPath, '--format', 'ghostty', '--name', 'Nord Ghostty', '--out', ghosttyExplicitOut,
  ], { cwd: dir });
  assert.equal(ghosttyExplicitRes.status, 0, ghosttyExplicitRes.stderr);
  assert.match(ghosttyExplicitRes.stdout, /Source: ghostty/);
  assert.match(ghosttyExplicitRes.stdout, /Nord Ghostty/);
  assertGeneratedRecipePassesValidateAndAudit(ghosttyExplicitOut);

  // 2. Kitty light theme (auto-detect + explicit --format kitty)
  const kittyPath = join(dir, 'solar-paper.kitty.conf');
  writeFileSync(kittyPath, `## name: Solar Paper Light
foreground #1e2430
background #fbf7ee
selection_foreground #1e2430
selection_background #dce8f8
cursor #2563eb
cursor_text_color #ffffff
active_tab_foreground #ffffff
active_tab_background #2563eb
inactive_tab_foreground #5c6472
inactive_tab_background #efe9dc
color0 #1e2430
color1 #b91c1c
color2 #15803d
color4 #2563eb
color7 #e5dfd3
color15 #ffffff
`);

  const kittyAutoOut = join(dir, 'kitty-auto.recipe.json');
  const kittyAutoRes = runCli(['import-theme', kittyPath, '--out', kittyAutoOut, '--json'], { cwd: dir });
  assert.equal(kittyAutoRes.status, 0, kittyAutoRes.stderr);
  const kittyAuto = JSON.parse(kittyAutoRes.stdout);
  assert.equal(kittyAuto.ok, true);
  assert.equal(kittyAuto.format, 'kitty');
  assert.equal(kittyAuto.mode, 'light');
  assert.equal(kittyAuto.name, 'Solar Paper Light');
  assert.match(kittyAuto.recipe.meta.description, /Imported from Kitty/);
  assertGeneratedRecipePassesValidateAndAudit(kittyAutoOut);

  const kittyExplicitRes = runCli([
    'import-theme', kittyPath, '--format', 'kitty', '--json',
  ], { cwd: dir });
  assert.equal(kittyExplicitRes.status, 0, kittyExplicitRes.stderr);
  const kittyExplicit = JSON.parse(kittyExplicitRes.stdout);
  assert.equal(kittyExplicit.ok, true);
  assert.equal(kittyExplicit.format, 'kitty');
  assert.equal(kittyExplicit.mode, 'light');

  // 3. Alacritty TOML theme with 0x hex & single quotes (auto-detect + explicit --format alacritty)
  const alacrittyPath = join(dir, 'cyber-dusk.alacritty.toml');
  writeFileSync(alacrittyPath, `# Cyber Dusk Alacritty

[colors.primary]
background = '0x111524'
foreground = '0xeef2ff'

[colors.cursor]
text = '#111524'
cursor = '#8b7dff'

[colors.selection]
text = '#eef2ff'
background = '#2c2b56'

[colors.normal]
black = '#1e2438'
red = '#ff7b8a'
green = '#5ee6a8'
yellow = '#ffd17a'
blue = '#7cc0ff'
magenta = '#c39bff'
cyan = '#5eead4'
white = '#eef2ff'

[colors.bright]
black = '#8f98b2'
red = '#ff9aa6'
green = '#84efc0'
yellow = '#ffe09f'
blue = '#a3d3ff'
magenta = '#d6baff'
cyan = '#86f2e1'
white = '#ffffff'
`);

  const alacrittyAutoOut = join(dir, 'alacritty-auto.recipe.json');
  const alacrittyAutoRes = runCli(['import-theme', alacrittyPath, '--out', alacrittyAutoOut, '--json'], { cwd: dir });
  assert.equal(alacrittyAutoRes.status, 0, alacrittyAutoRes.stderr);
  const alacrittyAuto = JSON.parse(alacrittyAutoRes.stdout);
  assert.equal(alacrittyAuto.ok, true);
  assert.equal(alacrittyAuto.format, 'alacritty');
  assert.equal(alacrittyAuto.mode, 'dark');
  assert.match(alacrittyAuto.recipe.meta.description, /Imported from Alacritty/);
  assertGeneratedRecipePassesValidateAndAudit(alacrittyAutoOut);

  const alacrittyExplicitOut = join(dir, 'alacritty-explicit.recipe.json');
  const alacrittyExplicitRes = runCli([
    'import-theme', alacrittyPath, '--format', 'alacritty', '--name', 'Cyber Dusk', '--out', alacrittyExplicitOut,
  ], { cwd: dir });
  assert.equal(alacrittyExplicitRes.status, 0, alacrittyExplicitRes.stderr);
  assert.match(alacrittyExplicitRes.stdout, /Source: alacritty/);
  assert.match(alacrittyExplicitRes.stdout, /Cyber Dusk/);
  assertGeneratedRecipePassesValidateAndAudit(alacrittyExplicitOut);
});

test('CLI round-trip: export-native --format ghostty|kitty|alacritty -> import-theme (auto & explicit) passes validate & audit', t => {
  const dir = makeTempDir(t);

  for (const format of ['ghostty', 'kitty', 'alacritty']) {
    for (const mode of ['dark', 'light']) {
      const exportedPath = join(dir, `rt-${format}-${mode}.theme`);
      const exportRes = runCli([
        'export-native', 'starship', '--format', format, '--mode', mode, '--out', exportedPath,
      ], { cwd: dir });
      assert.equal(exportRes.status, 0, `export ${format}/${mode}: ${exportRes.stderr}`);

      // Auto-detect round-trip
      const autoOut = join(dir, `rt-${format}-${mode}-auto.recipe.json`);
      const autoRes = runCli(['import-theme', exportedPath, '--out', autoOut, '--json'], { cwd: dir });
      assert.equal(autoRes.status, 0, `import auto ${format}/${mode}: ${autoRes.stderr}`);
      const autoPayload = JSON.parse(autoRes.stdout);
      assert.equal(autoPayload.ok, true);
      assert.equal(autoPayload.format, format);
      assert.equal(autoPayload.mode, mode);
      assert.equal(autoPayload.contrast.ok, true);
      assertGeneratedRecipePassesValidateAndAudit(autoOut);

      // Explicit --format round-trip
      const explicitOut = join(dir, `rt-${format}-${mode}-explicit.recipe.json`);
      const explicitRes = runCli([
        'import-theme', exportedPath, '--format', format, '--out', explicitOut, '--json',
      ], { cwd: dir });
      assert.equal(explicitRes.status, 0, `import explicit ${format}/${mode}: ${explicitRes.stderr}`);
      const explicitPayload = JSON.parse(explicitRes.stdout);
      assert.equal(explicitPayload.ok, true);
      assert.equal(explicitPayload.format, format);
      assert.equal(explicitPayload.mode, mode);
      assertGeneratedRecipePassesValidateAndAudit(explicitOut);
    }
  }
});

// ---------------------------------------------------------------------------
// 6. Error Handling & Security Guards
// ---------------------------------------------------------------------------

test('agent-bubbles import-theme enforces file-read, size, overwrite, symlink, .app bundle, and flag security guards', t => {
  const dir = makeTempDir(t);
  const validVsCode = join(dir, 'valid.json');
  writeFileSync(validVsCode, JSON.stringify({
    name: 'Guard Test Dark',
    type: 'dark',
    colors: {
      'editor.background': '#161822',
      'editor.foreground': '#eef2ff',
      focusBorder: '#818cf8',
    },
  }));

  // 1. Missing / extra / empty positionals
  for (const badArgs of [
    ['import-theme'],
    ['import-theme', '   '],
    ['import-theme', validVsCode, validVsCode],
  ]) {
    const res = runCli(badArgs, { cwd: dir });
    assert.equal(res.status, 1, `Expected exit 1 for ${badArgs.join(' ')}`);
    assert.match(res.stderr, /Usage: agent-bubbles import-theme/);
  }

  // 2. Missing file (plain & --json)
  const missingFile = join(dir, 'does-not-exist.json');
  const missingPlain = runCli(['import-theme', missingFile], { cwd: dir });
  assert.equal(missingPlain.status, 1);
  assert.match(missingPlain.stderr, /Failed to read/);

  const missingJson = runCli(['import-theme', missingFile, '--json'], { cwd: dir });
  assert.equal(missingJson.status, 1);
  const missingPayload = JSON.parse(missingJson.stdout);
  assert.equal(missingPayload.ok, false);
  assert.equal(missingPayload.code, 'READ_ERROR');

  // 3. Directory input refused cleanly (plain & --json)
  const dirPlain = runCli(['import-theme', dir], { cwd: dir });
  assert.equal(dirPlain.status, 1);
  assert.match(dirPlain.stderr, /directory/i);

  const dirJson = runCli(['import-theme', dir, '--json'], { cwd: dir });
  assert.equal(dirJson.status, 1);
  const dirPayload = JSON.parse(dirJson.stdout);
  assert.equal(dirPayload.ok, false);
  assert.equal(dirPayload.code, 'IS_DIRECTORY');

  // 4. Oversized input (> 512 KiB) refused BEFORE reading full buffer (plain & --json)
  const oversizedFile = join(dir, 'oversized.json');
  const oversizedPrefix = '{"type":"dark","colors":{"editor.background":"#111111","focusBorder":"#7aa2f7"},"pad":"';
  const oversizedSuffix = '"}';
  const padBytes = (512 * 1024 + 1) - oversizedPrefix.length - oversizedSuffix.length;
  writeFileSync(oversizedFile, oversizedPrefix + 'a'.repeat(padBytes) + oversizedSuffix);

  const bigPlain = runCli(['import-theme', oversizedFile], { cwd: dir });
  assert.equal(bigPlain.status, 1);
  assert.match(bigPlain.stderr, /512 KiB|exceeds maximum size/i);

  const bigJson = runCli(['import-theme', oversizedFile, '--json'], { cwd: dir });
  assert.equal(bigJson.status, 1);
  const bigPayload = JSON.parse(bigJson.stdout);
  assert.equal(bigPayload.ok, false);
  assert.equal(bigPayload.code, 'INPUT_TOO_LARGE');

  // 5. Overwrite refusal without --force (plain & --json); --force succeeds
  const existingOut = join(dir, 'existing.recipe.json');
  const sentinel = '{"sentinel":true}\n';
  writeFileSync(existingOut, sentinel);

  const noForcePlain = runCli(['import-theme', validVsCode, '--out', existingOut], { cwd: dir });
  assert.equal(noForcePlain.status, 1);
  assert.match(noForcePlain.stderr, /Refusing to overwrite/i);
  assert.equal(readFileSync(existingOut, 'utf8'), sentinel, 'Must not modify existing file without --force');

  const noForceJson = runCli(['import-theme', validVsCode, '--out', existingOut, '--json'], { cwd: dir });
  assert.equal(noForceJson.status, 1);
  const noForcePayload = JSON.parse(noForceJson.stdout);
  assert.equal(noForcePayload.ok, false);
  assert.equal(noForcePayload.code, 'WRITE_ERROR');
  assert.equal(readFileSync(existingOut, 'utf8'), sentinel);

  const withForce = runCli(['import-theme', validVsCode, '--out', existingOut, '--force', '--json'], { cwd: dir });
  assert.equal(withForce.status, 0, withForce.stderr);
  assert.equal(JSON.parse(withForce.stdout).ok, true);
  assert.notEqual(readFileSync(existingOut, 'utf8'), sentinel);
  assertGeneratedRecipePassesValidateAndAudit(existingOut);

  // 6. .app bundle refusal on --out (direct path & through symlinked parent)
  const directAppOut = join(dir, 'FakeHost.app', 'Contents', 'Resources', 'theme.json');
  const directAppRes = runCli(['import-theme', validVsCode, '--out', directAppOut], { cwd: dir });
  assert.equal(directAppRes.status, 1);
  assert.match(directAppRes.stderr, /application bundle/i);
  assert.equal(existsSync(directAppOut), false);

  const realAppDir = join(dir, 'RealHost.app', 'Contents');
  mkdirSync(realAppDir, { recursive: true });
  const appLinkDir = join(dir, 'sneaky-link');
  symlinkSync(realAppDir, appLinkDir);
  const viaLinkOut = join(appLinkDir, 'sub', 'theme.json');
  const viaLinkRes = runCli(['import-theme', validVsCode, '--out', viaLinkOut, '--force'], { cwd: dir });
  assert.equal(viaLinkRes.status, 1);
  assert.match(viaLinkRes.stderr, /application bundle/i);
  assert.equal(existsSync(viaLinkOut), false);

  // 7. Symlink refusal on --out (live symlink & dangling symlink, even with --force)
  const realTarget = join(dir, 'real-target.json');
  writeFileSync(realTarget, sentinel);
  const liveSymlink = join(dir, 'live-link.json');
  symlinkSync(realTarget, liveSymlink);
  const liveSymRes = runCli(['import-theme', validVsCode, '--out', liveSymlink, '--force'], { cwd: dir });
  assert.equal(liveSymRes.status, 1);
  assert.match(liveSymRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(realTarget, 'utf8'), sentinel);

  const danglingTarget = join(dir, 'dangling-target.json');
  const danglingSymlink = join(dir, 'dangling-link.json');
  symlinkSync(danglingTarget, danglingSymlink);
  const danglingSymRes = runCli(['import-theme', validVsCode, '--out', danglingSymlink, '--force'], { cwd: dir });
  assert.equal(danglingSymRes.status, 1);
  assert.match(danglingSymRes.stderr, /symbolic link/i);
  assert.equal(existsSync(danglingTarget), false);

  // 8. Directory & empty path refusal on --out
  const outDirRes = runCli(['import-theme', validVsCode, '--out', dir, '--force'], { cwd: dir });
  assert.equal(outDirRes.status, 1);
  assert.match(outDirRes.stderr, /directory/i);

  const emptyOutRes = runCli(['import-theme', validVsCode, '--out', '   '], { cwd: dir });
  assert.equal(emptyOutRes.status, 1);

  // 9. Invalid --format (plain & --json)
  const badFmtPlain = runCli(['import-theme', validVsCode, '--format', 'sublime'], { cwd: dir });
  assert.equal(badFmtPlain.status, 1);
  assert.match(badFmtPlain.stderr, /Invalid --format/i);

  const badFmtJson = runCli(['import-theme', validVsCode, '--format', 'sublime', '--json'], { cwd: dir });
  assert.equal(badFmtJson.status, 1);
  const badFmtPayload = JSON.parse(badFmtJson.stdout);
  assert.equal(badFmtPayload.ok, false);
  assert.equal(badFmtPayload.code, 'UNSUPPORTED_FORMAT');

  // 10. Invalid --theme-index (negative, float, non-numeric, empty)
  for (const badIdxArgs of [
    ['import-theme', validVsCode, '--theme-index', 'abc'],
    ['import-theme', validVsCode, '--theme-index', '1.5'],
    ['import-theme', validVsCode, '--theme-index', ''],
    ['import-theme', validVsCode, '--theme-index=-1'],
    ['import-theme', validVsCode, '--theme-index', '-1'],
  ]) {
    const res = runCli(badIdxArgs, { cwd: dir });
    assert.equal(res.status, 1, `Expected exit 1 for ${badIdxArgs.join(' ')}`);
  }
  const badIdxJson = runCli(['import-theme', validVsCode, '--theme-index=-1', '--json'], { cwd: dir });
  assert.equal(badIdxJson.status, 1);
  const badIdxPayload = JSON.parse(badIdxJson.stdout);
  assert.equal(badIdxPayload.ok, false);
  assert.equal(badIdxPayload.code, 'INVALID_OPTIONS');

  // 11. Hostile prototype-polluting & unrecognized theme payloads fail cleanly without writing --out
  const pollutedFile = join(dir, 'polluted.json');
  writeFileSync(pollutedFile, '{"__proto__":{"polluted":true},"type":"dark","colors":{"editor.background":"#111111"}}');
  const blockedOut = join(dir, 'should-not-exist.json');
  const pollutedRes = runCli(['import-theme', pollutedFile, '--out', blockedOut, '--json'], { cwd: dir });
  assert.equal(pollutedRes.status, 1);
  const pollutedPayload = JSON.parse(pollutedRes.stdout);
  assert.equal(pollutedPayload.ok, false);
  assert.equal(pollutedPayload.code, 'PROTOTYPE_POLLUTION');
  assert.equal(existsSync(blockedOut), false);

  const garbageFile = join(dir, 'garbage.txt');
  writeFileSync(garbageFile, 'just some random prose without any theme data');
  const garbageRes = runCli(['import-theme', garbageFile, '--json'], { cwd: dir });
  assert.equal(garbageRes.status, 1);
  const garbagePayload = JSON.parse(garbageRes.stdout);
  assert.equal(garbagePayload.ok, false);
  assert.equal(garbagePayload.code, 'UNKNOWN_FORMAT');
});

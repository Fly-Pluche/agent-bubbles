import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  IMPORT_THEME_FORMATS,
  detectImportFormat,
  importExternalTheme,
} from '../src/core/import-theme.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { auditRecipeContrast, contrastRatio, parseHexColor } from '../src/core/contrast.mjs';
import { THEME_PAGES, loadThemePage } from '../playground/theme-pages.mjs';

const HEX6_RE = /^#[0-9a-f]{6}$/;

async function loadAllThemePages(t) {
  t.mock.method(globalThis, 'fetch', async url => Response.json(JSON.parse(await readFile(url, 'utf8'))));
  assert.equal(THEME_PAGES.length, 31);
  const loaded = [];
  for (const page of THEME_PAGES) {
    loaded.push({ page, recipe: await loadThemePage(page) });
  }
  return loaded;
}

function assertValidAccessibleResult(result, { expectedFormat, expectedMode, minRatio = 4.5 } = {}) {
  assert.equal(result.ok, true, `Expected ok=true, got error=${result.error} (code=${result.code})`);
  if (expectedFormat) assert.equal(result.format, expectedFormat);
  if (expectedMode) {
    assert.equal(result.mode, expectedMode);
    assert.equal(result.recipe.mode, expectedMode);
  }
  assert.equal(typeof result.name, 'string');
  assert.ok(result.name.length > 0 && result.name.length <= 64);
  assert.ok(Array.isArray(result.warnings));
  assert.ok(result.extractedColors && typeof result.extractedColors === 'object');
  for (const key of ['canvas', 'surface', 'userBg', 'assistantBg', 'composerBg', 'accent', 'foreground', 'border']) {
    const val = result.extractedColors[key];
    assert.ok(val === null || HEX6_RE.test(val), `Expected extractedColors.${key} to be #rrggbb or null, got ${val}`);
  }

  const validation = validateRecipe(result.recipe, { strict: true });
  assert.equal(
    validation.valid,
    true,
    `Imported recipe failed strict validateRecipe: ${JSON.stringify(validation.errors)}`,
  );
  assert.equal(validation.errors.length, 0);

  assert.equal(result.contrast.ok, true, `Expected contrast.ok=true, got minRatio=${result.contrast.minRatio}`);
  assert.ok(result.contrast.minRatio >= minRatio, `Expected minRatio >= ${minRatio}, got ${result.contrast.minRatio}`);
  assert.ok(['AA', 'AAA'].includes(result.contrast.grade));

  // Cross-check independently via auditRecipeContrast.
  const reaudit = auditRecipeContrast(result.recipe, { mode: result.mode, minRatio });
  assert.equal(reaudit.ok, true);
  assert.ok(reaudit.minRatio >= minRatio);
}

test('src/core/import-theme.mjs has zero node:* imports across its full transitive ESM graph and freezes formats', async () => {
  assert.deepEqual(
    IMPORT_THEME_FORMATS,
    ['auto', 'vscode', 'zed', 'base16', 'css-vars', 'ghostty', 'kitty', 'alacritty'],
  );
  assert.ok(Object.isFrozen(IMPORT_THEME_FORMATS));

  const visited = new Set();
  const queue = [new URL('../src/core/import-theme.mjs', import.meta.url)];
  while (queue.length > 0) {
    const fileUrl = queue.shift();
    if (visited.has(fileUrl.href)) continue;
    visited.add(fileUrl.href);
    const source = await readFile(fileUrl, 'utf8');
    const staticSpecifiers = [...source.matchAll(/\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map(m => m[1]);
    const dynamicSpecifiers = [...source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]);
    for (const specifier of [...staticSpecifiers, ...dynamicSpecifiers]) {
      assert.ok(!specifier.startsWith('node:'), `${fileUrl.pathname} must not import ${specifier}`);
      if (specifier.startsWith('.')) {
        queue.push(new URL(specifier, fileUrl));
      }
    }
  }
  assert.ok(visited.size >= 5, `Expected to traverse import-theme.mjs and its core dependencies, visited ${visited.size}`);
});

test('VS Code / Cursor theme JSON, JSONC (comments + trailing commas), and workbench.colorCustomizations', () => {
  const vsCodeJsonc = `{
    // Tokyo Night Storm JSONC with URL inside string and trailing commas
    "$schema": "vscode://schemas/color-theme",
    "name": "Tokyo Night // Storm /* Test */",
    "type": "dark",
    /* Block comment containing "fake": "quotes" and // nested slashes */
    "colors": {
      "editor.background": "#1a1b26ff",
      "editor.foreground": "#c0caf5",
      "sideBar.background": "#16161e",
      "activityBar.background": "#16161e",
      "panel.background": "#00000000", // transparent should be ignored!
      "input.background": "#24283b",
      "input.border": "#3b4261",
      "focusBorder": "#7aa2f7",
      "button.background": "#7aa2f7",
      "chat.requestBackground": "#283457",
    },
    "tokenColors": [
      { "scope": "entity.name.function", "settings": { "foreground": "#7aa2f7" } },
    ],
  }`;

  assert.equal(detectImportFormat(vsCodeJsonc), 'vscode');
  const fullResult = importExternalTheme(vsCodeJsonc);
  assertValidAccessibleResult(fullResult, { expectedFormat: 'vscode', expectedMode: 'dark' });
  assert.equal(fullResult.extractedColors.canvas, '#16161e');
  assert.equal(fullResult.extractedColors.surface, '#16161e');
  assert.equal(fullResult.extractedColors.userBg, '#283457');
  assert.equal(fullResult.extractedColors.composerBg, '#24283b');
  assert.equal(fullResult.extractedColors.accent, '#7aa2f7');
  assert.equal(fullResult.extractedColors.foreground, '#c0caf5');
  assert.equal(fullResult.extractedColors.border, '#3b4261');
  assert.equal(fullResult.recipe.surface.accent, '#7aa2f7');
  assert.equal(fullResult.warnings.length, 0);

  // Light VS Code theme passed as a plain object with tokenColors accent fallback.
  const vsCodeLightObj = {
    name: 'Solarized Paper',
    type: 'light',
    colors: {
      'editor.background': '#fdf6e3',
      'editor.foreground': '#073642',
      'sideBar.background': '#eee8d5',
      'input.background': '#ffffff',
      'input.border': '#93a1a1',
    },
    tokenColors: [
      { scope: 'keyword', settings: { foreground: '#268bd2' } },
    ],
  };
  assert.equal(detectImportFormat(vsCodeLightObj), 'vscode');
  const lightResult = importExternalTheme(vsCodeLightObj);
  assertValidAccessibleResult(lightResult, { expectedFormat: 'vscode', expectedMode: 'light' });
  assert.equal(lightResult.name, 'Solarized Paper');
  assert.equal(lightResult.extractedColors.accent, '#268bd2');

  // settings.json workbench.colorCustomizations (direct + JSONC comments).
  const settingsJsonc = `{
    "editor.fontSize": 14,
    // Custom workbench palette
    "workbench.colorCustomizations": {
      "editor.background": "#282a36",
      "editor.foreground": "#f8f8f2",
      "sideBar.background": "#21222c",
      "input.background": "#343746",
      "button.background": "#bd93f9",
      "input.border": "#44475a",
    },
  }`;
  assert.equal(detectImportFormat(settingsJsonc), 'vscode');
  const settingsResult = importExternalTheme(settingsJsonc, { name: 'Dracula Custom' });
  assertValidAccessibleResult(settingsResult, { expectedFormat: 'vscode', expectedMode: 'dark' });
  assert.equal(settingsResult.name, 'Dracula Custom');
  assert.equal(settingsResult.extractedColors.accent, '#bd93f9');
  assert.equal(settingsResult.recipe.surface.accent, '#bd93f9');

  // Theme-scoped workbench.colorCustomizations with themeIndex selection.
  const scopedSettings = {
    'workbench.colorCustomizations': {
      '[One Dark Pro]': {
        'editor.background': '#282c34',
        'editor.foreground': '#abb2bf',
        'focusBorder': '#61afef',
      },
      '[GitHub Light]': {
        'editor.background': '#ffffff',
        'editor.foreground': '#24292f',
        'focusBorder': '#0969da',
      },
    },
  };
  assert.equal(detectImportFormat(scopedSettings), 'vscode');
  const scoped0 = importExternalTheme(scopedSettings, { themeIndex: 0 });
  assertValidAccessibleResult(scoped0, { expectedFormat: 'vscode', expectedMode: 'dark' });
  assert.equal(scoped0.name, 'One Dark Pro');
  const scoped1 = importExternalTheme(scopedSettings, { themeIndex: 1 });
  assertValidAccessibleResult(scoped1, { expectedFormat: 'vscode', expectedMode: 'light' });
  assert.equal(scoped1.name, 'GitHub Light');
  assert.equal(importExternalTheme(scopedSettings, { themeIndex: 2 }).code, 'INVALID_THEME_INDEX');
});

test('Zed v0.2.0 theme family JSON supports multi-theme selection via themeIndex and 8-digit hex', () => {
  const zedFamily = {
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
          'element.selected': '#434c5ecc',
          players: [{ cursor: '#88c0d0ff', background: '#88c0d0ff', selection: '#88c0d03d' }],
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
  };

  const zedStr = JSON.stringify(zedFamily);
  assert.equal(detectImportFormat(zedStr), 'zed');
  assert.equal(detectImportFormat(zedFamily), 'zed');

  const darkRes = importExternalTheme(zedStr, { themeIndex: 0 });
  assertValidAccessibleResult(darkRes, { expectedFormat: 'zed', expectedMode: 'dark' });
  assert.equal(darkRes.name, 'Nord Dark');
  assert.equal(darkRes.extractedColors.canvas, '#2e3440');
  assert.equal(darkRes.extractedColors.accent, '#88c0d0');

  const lightRes = importExternalTheme(zedFamily, { themeIndex: 1 });
  assertValidAccessibleResult(lightRes, { expectedFormat: 'zed', expectedMode: 'light' });
  assert.equal(lightRes.name, 'Nord Snow Storm');
  assert.equal(lightRes.extractedColors.accent, '#2e5c9a');

  const outOfRange = importExternalTheme(zedFamily, { themeIndex: 5 });
  assert.equal(outOfRange.ok, false);
  assert.equal(outOfRange.code, 'INVALID_THEME_INDEX');
});

test('Base16 / Base24 YAML (classic + tinted-theming palette) and JSON (with and without #)', () => {
  const classicYaml = `
# Classic Base16 YAML with #-less hex values and inline comments
scheme: "Gruvbox dark, medium"
author: "Dawid Kurek"
base00: "282828" # Default Background
base01: "3c3836"
base02: 504945 # Selection Background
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
`;
  assert.equal(detectImportFormat(classicYaml), 'base16');
  const yamlRes = importExternalTheme(classicYaml);
  assertValidAccessibleResult(yamlRes, { expectedFormat: 'base16', expectedMode: 'dark' });
  assert.equal(yamlRes.name, 'Gruvbox dark, medium');
  assert.equal(yamlRes.extractedColors.canvas, '#282828');
  assert.equal(yamlRes.extractedColors.surface, '#3c3836');
  assert.equal(yamlRes.extractedColors.userBg, '#504945');
  assert.equal(yamlRes.extractedColors.border, '#665c54');
  assert.equal(yamlRes.extractedColors.foreground, '#d5c4a1');
  assert.equal(yamlRes.extractedColors.accent, '#83a598');

  // Tinted-theming spec YAML with nested `palette:` and unquoted `#hex`.
  const tintedYaml = `---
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
`;
  assert.equal(detectImportFormat(tintedYaml), 'base16');
  const tintedRes = importExternalTheme(tintedYaml);
  assertValidAccessibleResult(tintedRes, { expectedFormat: 'base16', expectedMode: 'light' });
  assert.equal(tintedRes.name, 'Rosé Pine Dawn');
  assert.equal(tintedRes.extractedColors.canvas, '#faf4ed');
  assert.equal(tintedRes.extractedColors.accent, '#286983');

  // Base16 JSON with #-less hex strings and lowercase keys.
  const base16Json = JSON.stringify({
    scheme: 'Catppuccin Mocha',
    author: 'Catppuccin',
    base00: '1e1e2e',
    base01: '181825',
    base02: '313244',
    base03: '45475a',
    base05: 'cdd6f4',
    base0d: '89b4fa',
    base0e: 'cba6f7',
  });
  assert.equal(detectImportFormat(base16Json), 'base16');
  const jsonRes = importExternalTheme(base16Json);
  assertValidAccessibleResult(jsonRes, { expectedFormat: 'base16', expectedMode: 'dark' });
  assert.equal(jsonRes.name, 'Catppuccin Mocha');
  assert.equal(jsonRes.extractedColors.canvas, '#1e1e2e');
  assert.equal(jsonRes.extractedColors.accent, '#89b4fa');
});

test('Plain CSS :root (hex, rgb/rgba, hsl, var() indirection), [data-theme], and Tailwind v4 @theme', () => {
  const plainCss = `
    @charset "utf-8";
    /* Theme: Midnight Cyan */
    :root {
      --bg: rgb(15, 23, 42);
      --surface: rgb(30 41 59 / 1);
      --fg: hsl(210, 40%, 98%);
      --brand: #38bdf8;
      --accent: var(--brand);
      --border: rgba(148, 163, 184, 0.45);
    }
    [data-theme="daylight"] {
      color-scheme: light;
      --bg: #ffffff;
      --surface: #f1f5f9;
      --fg: #0f172a;
      --accent: hsl(221deg 83% 45%);
      --border: #cbd5e1;
    }
  `;
  assert.equal(detectImportFormat(plainCss), 'css-vars');

  const darkCss = importExternalTheme(plainCss, { themeIndex: 0 });
  assertValidAccessibleResult(darkCss, { expectedFormat: 'css-vars', expectedMode: 'dark' });
  assert.equal(darkCss.name, 'Midnight Cyan');
  assert.equal(darkCss.extractedColors.canvas, '#0f172a');
  assert.equal(darkCss.extractedColors.surface, '#1e293b');
  assert.equal(darkCss.extractedColors.accent, '#38bdf8');
  assert.ok(darkCss.extractedColors.foreground);
  assert.ok(darkCss.extractedColors.border);

  const lightCss = importExternalTheme(plainCss, { themeIndex: 1 });
  assertValidAccessibleResult(lightCss, { expectedFormat: 'css-vars', expectedMode: 'light' });
  assert.equal(lightCss.extractedColors.canvas, '#ffffff');
  assert.equal(lightCss.extractedColors.surface, '#f1f5f9');

  const tailwindCss = `
    @theme {
      --color-background: #0b1020;
      --color-surface: #151c33;
      --color-foreground: #eef2ff;
      --color-primary: #a78bfa;
      --color-border: #334155;
      --radius-chat: 12px;
      --blur-chat: 10px;
    }
  `;
  assert.equal(detectImportFormat(tailwindCss), 'css-vars');
  const twRes = importExternalTheme(tailwindCss, { name: 'Tailwind Indigo' });
  assertValidAccessibleResult(twRes, { expectedFormat: 'css-vars', expectedMode: 'dark' });
  assert.equal(twRes.name, 'Tailwind Indigo');
  assert.equal(twRes.extractedColors.canvas, '#0b1020');
  assert.equal(twRes.extractedColors.accent, '#a78bfa');
  assert.equal(twRes.recipe.surface.radius, 12);
  assert.equal(twRes.recipe.surface.blur, 10);

  // Minimal CSS without accent (derives harmonious accent with warning) & CSS with only accent.
  const noAccentCss = ':root { --bg: #0f172a; --fg: #f8fafc; }';
  const noAccentRes = importExternalTheme(noAccentCss);
  assertValidAccessibleResult(noAccentRes, { expectedFormat: 'css-vars', expectedMode: 'dark' });
  assert.equal(noAccentRes.extractedColors.accent, null);
  assert.ok(noAccentRes.warnings.some(w => /no accent/i.test(w)));

  const accentOnlyCss = ':root { --accent: hsl(-60deg, 80%, 75%); }';
  const accentOnlyRes = importExternalTheme(accentOnlyCss);
  assertValidAccessibleResult(accentOnlyRes, { expectedFormat: 'css-vars', expectedMode: 'dark' });
  assert.ok(accentOnlyRes.extractedColors.accent);
  assert.ok(accentOnlyRes.warnings.some(w => /no background/i.test(w)));

  // Plain object CSS variable map.
  const cssObjRes = importExternalTheme({ '--bg': '#ffffff', '--fg': '#111827', '--accent': '#2563eb' });
  assertValidAccessibleResult(cssObjRes, { expectedFormat: 'css-vars', expectedMode: 'light' });
  assert.equal(cssObjRes.extractedColors.accent, '#2563eb');
});

test('Full 31-theme × 4-format (vscode, zed, css-vars, tailwind) × 2-mode round-trip fidelity (248 imports)', async t => {
  const pages = await loadAllThemePages(t);
  const targets = [
    { target: 'vscode', expectedFormat: 'vscode' },
    { target: 'zed', expectedFormat: 'zed' },
    { target: 'css-vars', expectedFormat: 'css-vars' },
    { target: 'tailwind', expectedFormat: 'css-vars' },
  ];

  let totalVerified = 0;
  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      for (const { target, expectedFormat } of targets) {
        const exported = exportNativeTheme(recipe, {
          target,
          mode,
          slug: page.slug,
          name: page.title,
        });

        assert.equal(
          detectImportFormat(exported.text),
          expectedFormat,
          `detectImportFormat mismatch for ${page.slug} (${mode}, ${target})`,
        );

        const imported = importExternalTheme(exported.text);
        assertValidAccessibleResult(imported, {
          expectedFormat,
          expectedMode: mode,
          minRatio: 4.5,
        });
        assert.ok(
          imported.extractedColors.canvas && imported.extractedColors.accent && imported.extractedColors.foreground,
          `Expected core semantic colors for ${page.slug} (${mode}, ${target})`,
        );
        totalVerified += 1;
      }
    }
  }
  assert.equal(totalVerified, 31 * 4 * 2);
});

test('Low-contrast hostile palettes are automatically upgraded to WCAG AA (>= 4.5:1) and AAA (>= 7:1) with warnings', () => {
  // 1. Yellow accent on white background (1.07:1 raw -> upgraded >= 4.5:1 preserving yellow hue).
  const yellowOnWhite = {
    name: 'Hostile Yellow Light',
    type: 'light',
    colors: {
      'editor.background': '#ffffff',
      'editor.foreground': '#111111',
      'focusBorder': '#ffff00',
    },
  };
  const lightFix = importExternalTheme(yellowOnWhite);
  assertValidAccessibleResult(lightFix, { expectedFormat: 'vscode', expectedMode: 'light', minRatio: 4.5 });
  assert.equal(lightFix.extractedColors.accent, '#ffff00');
  assert.notEqual(lightFix.recipe.surface.accent, '#ffff00');
  assert.ok(contrastRatio(lightFix.recipe.surface.accent, '#ffffff') >= 4.5);
  const yellowRgb = parseHexColor(lightFix.recipe.surface.accent);
  assert.ok(yellowRgb.r > yellowRgb.b && yellowRgb.g > yellowRgb.b, 'Upgraded yellow accent should preserve yellow hue');
  assert.ok(
    lightFix.warnings.some(w => /accent/i.test(w) && /#ffff00/i.test(w)),
    `Expected auto-upgrade warning mentioning #ffff00, got: ${JSON.stringify(lightFix.warnings)}`,
  );

  // 2. Dark purple accent on dark background (low contrast -> lightened lavender >= 4.5:1).
  const darkPurpleOnDark = `:root {
    --bg: #141932;
    --fg: #eef2ff;
    --accent: #2d1b4e;
  }`;
  const darkFix = importExternalTheme(darkPurpleOnDark);
  assertValidAccessibleResult(darkFix, { expectedFormat: 'css-vars', expectedMode: 'dark', minRatio: 4.5 });
  assert.equal(darkFix.extractedColors.accent, '#2d1b4e');
  assert.notEqual(darkFix.recipe.surface.accent, '#2d1b4e');
  assert.ok(contrastRatio(darkFix.recipe.surface.accent, '#262937') >= 4.5);
  assert.ok(contrastRatio(darkFix.recipe.surface.accent, '#141932') >= 4.5);
  assert.ok(darkFix.warnings.some(w => /#2d1b4e/i.test(w)));

  // 3. Base16 with hostile near-white accent on white canvas.
  const hostileBase16 = `
scheme: "Washed Out"
base00: "fafafa"
base01: "f0f0f0"
base05: "111111"
base0D: "eeeeee"
`;
  const b16Fix = importExternalTheme(hostileBase16);
  assertValidAccessibleResult(b16Fix, { expectedFormat: 'base16', expectedMode: 'light', minRatio: 4.5 });
  assert.ok(contrastRatio(b16Fix.recipe.surface.accent, '#ffffff') >= 4.5);
  assert.ok(contrastRatio(b16Fix.recipe.surface.accent, '#fafafa') >= 4.5);
  assert.ok(b16Fix.warnings.length >= 1);

  // 4. Strict WCAG AAA (minRatio: 7) succeeds in both light and dark modes.
  const aaaLight = importExternalTheme(yellowOnWhite, { minRatio: 7 });
  assertValidAccessibleResult(aaaLight, { expectedFormat: 'vscode', expectedMode: 'light', minRatio: 7 });
  const aaaDark = importExternalTheme(darkPurpleOnDark, { minRatio: 7 });
  assertValidAccessibleResult(aaaDark, { expectedFormat: 'css-vars', expectedMode: 'dark', minRatio: 7 });
});

test('Adversarial inputs: oversized payloads, malformed JSON/CSS, prototype pollution, XSS/CSS injection, and ReDoS defense', () => {
  // 1. Oversized ASCII (> 512 KB) and multi-byte UTF-8 payloads.
  const hugeAscii = '{"colors":{"editor.background":"#111111"},"pad":"' + 'x'.repeat(530_000) + '"}';
  assert.equal(detectImportFormat(hugeAscii), null);
  const hugeRes = importExternalTheme(hugeAscii);
  assert.equal(hugeRes.ok, false);
  assert.equal(hugeRes.code, 'INPUT_TOO_LARGE');

  const hugeUtf8 = '{"colors":{"editor.background":"#111111"},"pad":"' + '🎨'.repeat(150_000) + '"}';
  assert.ok(hugeUtf8.length < 524288, 'UTF-16 length should be under 512 KiB while UTF-8 byte length exceeds it');
  assert.equal(importExternalTheme(hugeUtf8).code, 'INPUT_TOO_LARGE');

  const customBudget = importExternalTheme(':root { --bg: #111111; --accent: #7aa2f7; }', { maxBytes: 16 });
  assert.equal(customBudget.ok, false);
  assert.equal(customBudget.code, 'INPUT_TOO_LARGE');

  const hugeObj = { colors: { 'editor.background': '#111111' }, pad: 'x'.repeat(530_000) };
  assert.equal(importExternalTheme(hugeObj).code, 'INPUT_TOO_LARGE');

  // 2. Malformed JSON / JSONC / unclosed block comments / deep nesting / circular objects.
  for (const broken of ['{', '{"colors": {', '{/* unclosed comment', ':root { /* unclosed']) {
    assert.equal(detectImportFormat(broken), null);
    const res = importExternalTheme(broken);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'PARSE_ERROR');
  }

  const deepJson = '{"a":'.repeat(120) + '{}' + '}'.repeat(120);
  assert.equal(detectImportFormat(deepJson), null);
  assert.equal(importExternalTheme(deepJson).code, 'PARSE_ERROR');

  const deepMediaCss = '@media all { '.repeat(25) + ':root { --bg: #111111; }' + ' }'.repeat(25);
  assert.equal(importExternalTheme(deepMediaCss).code, 'PARSE_ERROR');

  const circular = { colors: { 'editor.background': '#111111' } };
  circular.self = circular;
  assert.equal(detectImportFormat(circular), null);
  assert.equal(importExternalTheme(circular).code, 'PARSE_ERROR');

  // 3. Prototype-pollution payloads across JSON strings, JS objects, and Base16 YAML.
  const protoJson = '{"__proto__":{"abPolluted":true},"colors":{"editor.background":"#111111","focusBorder":"#7aa2f7"}}';
  assert.equal(detectImportFormat(protoJson), null);
  const protoJsonRes = importExternalTheme(protoJson);
  assert.equal(protoJsonRes.ok, false);
  assert.equal(protoJsonRes.code, 'PROTOTYPE_POLLUTION');

  const nestedConstructor = '{"colors":{"constructor":{"prototype":{"abPolluted":true}},"editor.background":"#111111"}}';
  assert.equal(importExternalTheme(nestedConstructor).code, 'PROTOTYPE_POLLUTION');

  const customProtoObj = Object.assign(Object.create({ abPolluted: true }), {
    colors: { 'editor.background': '#111111', focusBorder: '#7aa2f7' },
  });
  assert.equal(detectImportFormat(customProtoObj), null);
  assert.equal(importExternalTheme(customProtoObj).code, 'PROTOTYPE_POLLUTION');

  const protoYaml = '__proto__: "112233"\nbase00: "1e1e2e"\nbase05: "cdd6f4"\nbase0D: "89b4fa"\n';
  assert.equal(detectImportFormat(protoYaml), null);
  assert.equal(importExternalTheme(protoYaml).code, 'PROTOTYPE_POLLUTION');
  assert.equal(({}).abPolluted, undefined);

  // 4. XSS & CSS injection strings in names and color values.
  const xssTheme = {
    name: '<script>alert("xss")</script> <img src=x onerror=alert(1)> javascript:alert(1) */ } @import url("https://evil.test"); /*',
    type: 'dark',
    colors: {
      'editor.background': '#1a1b26',
      'editor.foreground': 'expression(alert(1))',
      'sideBar.background': 'url(javascript:alert(1))',
      'focusBorder': '#7aa2f7',
      'input.border': '#111111; } body { background: red; }',
    },
  };
  const xssRes = importExternalTheme(xssTheme);
  assertValidAccessibleResult(xssRes, { expectedFormat: 'vscode', expectedMode: 'dark' });
  assert.doesNotMatch(xssRes.name, /<|>|script|onerror|javascript:|@import|\/\*|\*\/|[{};]|[\x00-\x1f\x7f]/i);
  assert.doesNotMatch(JSON.stringify(xssRes), /<script|onerror|javascript:|expression\(|@import|background:\s*red/i);
  assert.equal(xssRes.extractedColors.foreground, null);
  assert.equal(xssRes.extractedColors.surface, '#1a1b26'); // unsafe sideBar.background ignored, fell back to clean editor.background
  assert.equal(xssRes.extractedColors.border, '#7aa2f7'); // unsafe input.border ignored, fell back to clean focusBorder
  assert.equal(xssRes.extractedColors.canvas, '#1a1b26');
  assert.equal(xssRes.extractedColors.accent, '#7aa2f7');

  const xssCss = `:root {
    --bg: #101427;
    --accent: url(javascript:alert(1));
    --primary: #a697ff;
    --border: expression(alert(1));
  }`;
  const xssCssRes = importExternalTheme(xssCss, { name: '<script>evil()</script>' });
  assertValidAccessibleResult(xssCssRes, { expectedFormat: 'css-vars', expectedMode: 'dark' });
  assert.equal(xssCssRes.name, 'Imported CSS Theme');
  assert.equal(xssCssRes.extractedColors.accent, '#a697ff');
  assert.equal(xssCssRes.extractedColors.border, null);

  // 5. Empty, wrong-type, empty-colors, and invalid-options inputs never throw.
  for (const bad of [null, undefined, 0, 42, true, false, [], () => {}, new Date(), '', '   ', 'plain prose without colors']) {
    assert.equal(detectImportFormat(bad), null);
    const res = importExternalTheme(bad);
    assert.equal(res.ok, false);
    assert.equal(typeof res.error, 'string');
    assert.equal(typeof res.code, 'string');
    assert.ok(Array.isArray(res.warnings));
  }

  assert.equal(importExternalTheme({ 'workbench.colorCustomizations': {} }).code, 'NO_COLORS_FOUND');
  assert.equal(importExternalTheme({ name: 'Empty', type: 'dark', colors: {} }).code, 'NO_COLORS_FOUND');
  assert.equal(importExternalTheme(':root { --gap: 12px; }', { format: 'css-vars' }).code, 'NO_COLORS_FOUND');
  assert.equal(importExternalTheme(':root { --bg: #111; }', { format: 'nonexistent' }).code, 'UNSUPPORTED_FORMAT');
  assert.equal(importExternalTheme(':root { --bg: #111; }', { minRatio: 99 }).code, 'INVALID_OPTIONS');
  assert.equal(importExternalTheme(':root { --bg: #111; }', { themeIndex: -1 }).code, 'INVALID_OPTIONS');

  // 6. Linear-time ReDoS resilience check on large tricky JSONC and CSS inputs.
  const trickyJsonc = '{"colors":{"editor.background":"#1a1b26","focusBorder":"#7aa2f7"'
    + ','.padEnd(20000, ' ') + '}}' ;
  const start = performance.now();
  const fastJsonc = importExternalTheme(trickyJsonc);
  const elapsed = performance.now() - start;
  assert.equal(fastJsonc.ok, true);
  assert.ok(elapsed < 250, `Expected linear-time JSONC parsing (< 250ms), took ${elapsed.toFixed(1)}ms`);
});

test('Ghostty, Kitty, and Alacritty external terminal theme parsing (comments, bare hex, single quotes, 0x hex, inline tables)', () => {
  // 1. Ghostty: comments, bare hex without #, spaced palette, non-color cursor fallback, light & dark.
  const ghosttyDark = `
# Theme: Tokyo Night Ghostty
font-family = JetBrains Mono
background = 1a1b26 # dark canvas
foreground = #c0caf5
cursor-color = cell-foreground
selection-background = 283457
selection-foreground = c0caf5
palette = 0=15161e
palette = 1=#f7768e
palette = 2=#9ece6a
palette = 4 = 7aa2f7 # blue accent
palette = 8=#414868
palette = 15=#c0caf5
`;
  assert.equal(detectImportFormat(ghosttyDark), 'ghostty');
  const gDark = importExternalTheme(ghosttyDark);
  assertValidAccessibleResult(gDark, { expectedFormat: 'ghostty', expectedMode: 'dark' });
  assert.equal(gDark.name, 'Tokyo Night Ghostty');
  assert.equal(gDark.extractedColors.canvas, '#1a1b26');
  assert.equal(gDark.extractedColors.foreground, '#c0caf5');
  assert.equal(gDark.extractedColors.userBg, '#283457');
  assert.equal(gDark.extractedColors.accent, '#7aa2f7'); // fell back cleanly from cell-foreground to palette 4
  assert.equal(gDark.extractedColors.border, '#414868');
  assert.equal(importExternalTheme(ghosttyDark, { themeIndex: 1 }).code, 'INVALID_THEME_INDEX');

  const ghosttyLight = `
background = #fff8ee
foreground = #2b2420
cursor-color = #bc4527
selection-background = #eed6c4
palette = 0=#2b2420
palette = 7=#efe4d4
`;
  assert.equal(detectImportFormat(ghosttyLight), 'ghostty');
  const gLight = importExternalTheme(ghosttyLight, { format: 'ghostty', name: 'Warm Paper Ghostty' });
  assertValidAccessibleResult(gLight, { expectedFormat: 'ghostty', expectedMode: 'light' });
  assert.equal(gLight.name, 'Warm Paper Ghostty');
  assert.equal(gLight.extractedColors.surface, '#efe4d4'); // polarity-aware: picked light white (7), not dark black (0)!
  assert.equal(gLight.extractedColors.accent, '#bc4527');

  // 2. Kitty: modeline + ## name header, multi-space/tab alignment, active_tab_background, trailing comments.
  const kittyDark = `
# vim:ft=kitty
## name: Catppuccin Mocha Kitty
## author: Catppuccin
font_family             JetBrainsMono Nerd Font
foreground              #cdd6f4
background              #1e1e2e   # base
selection_foreground    none
selection_background    #45475a
cursor\t\t\t#f5e0dc
active_tab_foreground   #11111b
active_tab_background   #cba6f7
inactive_tab_background #181825
color0                  #45475a
color4                  #89b4fa
color8                  #585b70
color15                 #a6adc8
`;
  assert.equal(detectImportFormat(kittyDark), 'kitty');
  const kDark = importExternalTheme(kittyDark);
  assertValidAccessibleResult(kDark, { expectedFormat: 'kitty', expectedMode: 'dark' });
  assert.equal(kDark.name, 'Catppuccin Mocha Kitty');
  assert.equal(kDark.extractedColors.canvas, '#1e1e2e');
  assert.equal(kDark.extractedColors.surface, '#181825');
  assert.equal(kDark.extractedColors.foreground, '#cdd6f4');
  assert.equal(kDark.extractedColors.userBg, '#45475a');
  assert.equal(kDark.extractedColors.accent, '#cba6f7');
  assert.equal(importExternalTheme(kittyDark, { themeIndex: 1 }).code, 'INVALID_THEME_INDEX');

  const kittyLight = `
# Theme: Rosé Pine Dawn Kitty
background #faf4ed
foreground #575279
cursor #286983
selection_background #dfdad9
color0 #575279
color7 #f2e9e1
`;
  assert.equal(detectImportFormat(kittyLight), 'kitty');
  const kLight = importExternalTheme(kittyLight);
  assertValidAccessibleResult(kLight, { expectedFormat: 'kitty', expectedMode: 'light' });
  assert.equal(kLight.name, 'Rosé Pine Dawn Kitty');
  assert.equal(kLight.extractedColors.canvas, '#faf4ed');
  assert.equal(kLight.extractedColors.surface, '#f2e9e1');
  assert.equal(kLight.extractedColors.accent, '#286983');

  // 3. Alacritty TOML: single-quoted strings, 0x/0X hexes, comments, non-color sections, indexed_colors.
  const alacritty0x = `
# Theme: Tomorrow Night 0x
[window]
opacity = 0.95

[colors.primary] # main colors
background = '0x1d1f21' # single quoted 0x
foreground = '0xC5C8C6'

[colors.cursor]
text = '0x1d1f21'
cursor = "0x81a2be"

[colors.selection]
text = 'CellForeground'
background = '0x373b41'

[colors.normal]
black = '0x282a2e'
red = '0xcc6666'
green = '0xb5bd68'
yellow = '0xf0c674'
blue = '0x81a2be'
magenta = '0xb294bb'
cyan = '0x8abeb7'
white = '0xc5c8c6'

[colors.bright]
black = '0x666666'
white = '0xffffff'

[[colors.indexed_colors]]
index = 16
color = "0xde935f"
`;
  assert.equal(detectImportFormat(alacritty0x), 'alacritty');
  const aDark = importExternalTheme(alacritty0x);
  assertValidAccessibleResult(aDark, { expectedFormat: 'alacritty', expectedMode: 'dark' });
  assert.equal(aDark.name, 'Tomorrow Night 0x');
  assert.equal(aDark.extractedColors.canvas, '#1d1f21');
  assert.equal(aDark.extractedColors.foreground, '#c5c8c6');
  assert.equal(aDark.extractedColors.surface, '#282a2e');
  assert.equal(aDark.extractedColors.userBg, '#373b41');
  assert.equal(aDark.extractedColors.accent, '#81a2be');
  assert.equal(aDark.extractedColors.border, '#666666');
  assert.equal(importExternalTheme(alacritty0x, { themeIndex: 1 }).code, 'INVALID_THEME_INDEX');

  // Alacritty dotted keys & inline table + structured JS object.
  const alacrittyInline = `
[colors]
primary = { background = '#faf4ed', foreground = '#575279' }
normal.blue = '0x286983'
`;
  assert.equal(detectImportFormat(alacrittyInline), 'alacritty');
  const aInline = importExternalTheme(alacrittyInline);
  assertValidAccessibleResult(aInline, { expectedFormat: 'alacritty', expectedMode: 'light' });
  assert.equal(aInline.extractedColors.canvas, '#faf4ed');
  assert.equal(aInline.extractedColors.accent, '#286983');

  const alacrittyObj = {
    colors: {
      primary: { background: '0x0f172a', foreground: '#f8fafc' },
      normal: { blue: '#38bdf8' },
    },
  };
  assert.equal(detectImportFormat(alacrittyObj), 'alacritty');
  const aObj = importExternalTheme(alacrittyObj, { name: 'Alacritty Object' });
  assertValidAccessibleResult(aObj, { expectedFormat: 'alacritty', expectedMode: 'dark' });
  assert.equal(aObj.extractedColors.canvas, '#0f172a');
  assert.equal(aObj.extractedColors.accent, '#38bdf8');

  // 4. Non-collision: WezTerm TOML and Warp YAML must NOT be mis-detected as Alacritty, Ghostty, Kitty, or Base16.
  const weztermText = exportNativeTheme({ basePreset: 'cyber-neon' }, { target: 'wezterm', mode: 'dark' }).text;
  const warpText = exportNativeTheme({ basePreset: 'cyber-neon' }, { target: 'warp', mode: 'dark' }).text;
  assert.equal(detectImportFormat(weztermText), null);
  assert.equal(detectImportFormat(warpText), null);
  assert.equal(importExternalTheme(weztermText).code, 'UNKNOWN_FORMAT');
  assert.equal(importExternalTheme(warpText).code, 'UNKNOWN_FORMAT');

  // 5. Quoted Ghostty palette entries (`palette = "4=#89b4fa"`, single quotes, spaced `4 = #...`).
  const ghosttyQuotedPalette = `
background = "#1e1e2e"
foreground = "#cdd6f4"
palette = "4=#89b4fa"
palette = '5=#cba6f7' # mauve
palette = 2 = #a6e3a1 # green
`;
  assert.equal(detectImportFormat(ghosttyQuotedPalette), 'ghostty');
  const gQuoted = importExternalTheme(ghosttyQuotedPalette);
  assertValidAccessibleResult(gQuoted, { expectedFormat: 'ghostty', expectedMode: 'dark' });
  assert.equal(gQuoted.extractedColors.canvas, '#1e1e2e');
  assert.equal(gQuoted.extractedColors.accent, '#89b4fa');

  // 6. Auto-detect parity when terminal/Base16 `#` comments contain both `--` and `/*` (never aborted by CSS parser).
  const commentEdgeCases = [
    [
      'kitty',
      '# Catppuccin Mocha -- Kitty theme\n# Install into ~/.config/kitty/themes/*\nbackground #1e1e2e\nforeground #cdd6f4\ncolor4 #89b4fa\n',
    ],
    [
      'ghostty',
      '# Catppuccin Mocha -- Ghostty theme\n# Path: ~/.config/ghostty/themes/*\nbackground = #1e1e2e\nforeground = #cdd6f4\npalette = "4=#89b4fa"\n',
    ],
    [
      'alacritty',
      '# Catppuccin Mocha -- Alacritty theme\n# Path: ~/.config/alacritty/themes/*\n[colors.primary]\nbackground = "#1e1e2e"\nforeground = "#cdd6f4"\n[colors.normal]\nblue = "#89b4fa"\n',
    ],
    [
      'base16',
      '# Catppuccin Mocha -- Base16\n# Install into ~/.config/tinted-theming/*\nbase00: "1e1e2e"\nbase05: "cdd6f4"\nbase0D: "89b4fa"\n',
    ],
  ];
  for (const [expectedFmt, payload] of commentEdgeCases) {
    assert.equal(detectImportFormat(payload), expectedFmt, `detectImportFormat failed on -- + /* comment for ${expectedFmt}`);
    const res = importExternalTheme(payload);
    assertValidAccessibleResult(res, { expectedFormat: expectedFmt, expectedMode: 'dark' });
    assert.equal(res.extractedColors.canvas, '#1e1e2e');
    assert.equal(res.extractedColors.accent, '#89b4fa');
  }
  // Genuine broken CSS with `--` + unterminated `/*` still reports PARSE_ERROR cleanly.
  const brokenCssComment = ':root { /* unterminated --bg: #111; }';
  assert.equal(detectImportFormat(brokenCssComment), null);
  assert.equal(importExternalTheme(brokenCssComment).code, 'PARSE_ERROR');
});

test('Full 31-theme × 3-terminal-format (ghostty, kitty, alacritty) × 2-mode round-trip symmetry (186 imports)', async t => {
  const pages = await loadAllThemePages(t);
  const targets = ['ghostty', 'kitty', 'alacritty'];
  let totalVerified = 0;

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      for (const target of targets) {
        const exported = exportNativeTheme(recipe, {
          target,
          mode,
          slug: page.slug,
          name: page.title,
        });

        assert.equal(
          detectImportFormat(exported.text),
          target,
          `detectImportFormat mismatch for ${page.slug} (${mode}, ${target})`,
        );

        const imported = importExternalTheme(exported.text);
        assertValidAccessibleResult(imported, {
          expectedFormat: target,
          expectedMode: mode,
          minRatio: 4.5,
        });
        assert.equal(
          imported.extractedColors.canvas,
          exported.colors.paper.toLowerCase(),
          `Canvas mismatch for ${page.slug} (${mode}, ${target})`,
        );
        assert.ok(
          imported.extractedColors.foreground && imported.extractedColors.accent,
          `Expected foreground & accent for ${page.slug} (${mode}, ${target})`,
        );
        totalVerified += 1;
      }
    }
  }

  assert.equal(totalVerified, 31 * 3 * 2);
});

test('Terminal importers upgrade low-contrast accents to WCAG AA/AAA and neutralize adversarial/ReDoS/oversized inputs', () => {
  // 1. Low-contrast hostile terminal themes upgraded cleanly for AA (4.5:1) & AAA (7:1).
  const hostileGhostty = 'background = #ffffff\nforeground = #111111\ncursor-color = #ffff00\n';
  const gAA = importExternalTheme(hostileGhostty);
  assertValidAccessibleResult(gAA, { expectedFormat: 'ghostty', expectedMode: 'light', minRatio: 4.5 });
  assert.notEqual(gAA.recipe.surface.accent, '#ffff00');
  assert.ok(gAA.warnings.some(w => /#ffff00/i.test(w)));

  const hostileKitty = 'background #141932\nforeground #eef2ff\ncursor #2d1b4e\n';
  const kAAA = importExternalTheme(hostileKitty, { minRatio: 7 });
  assertValidAccessibleResult(kAAA, { expectedFormat: 'kitty', expectedMode: 'dark', minRatio: 7 });

  const hostileAlacritty = '[colors.primary]\nbackground = "#ffffff"\nforeground = "#111111"\n[colors.cursor]\ncursor = "#eeeeee"\n';
  const aAA = importExternalTheme(hostileAlacritty);
  assertValidAccessibleResult(aAA, { expectedFormat: 'alacritty', expectedMode: 'light', minRatio: 4.5 });

  // 2. Oversized terminal payloads (> 512 KiB) rejected cleanly.
  const hugeGhostty = 'background = #1a1b26\nforeground = #c0caf5\n' + '# pad\n'.repeat(100_000);
  assert.equal(detectImportFormat(hugeGhostty), null);
  assert.equal(importExternalTheme(hugeGhostty).code, 'INPUT_TOO_LARGE');

  const hugeKitty = 'background #1a1b26\nforeground #c0caf5\n' + '# pad\n'.repeat(100_000);
  assert.equal(detectImportFormat(hugeKitty), null);
  assert.equal(importExternalTheme(hugeKitty).code, 'INPUT_TOO_LARGE');

  const hugeAlacritty = '[colors.primary]\nbackground = "#1a1b26"\n' + '# pad\n'.repeat(100_000);
  assert.equal(detectImportFormat(hugeAlacritty), null);
  assert.equal(importExternalTheme(hugeAlacritty).code, 'INPUT_TOO_LARGE');

  // 3. Malformed Alacritty TOML & empty-color explicit terminal formats.
  for (const brokenToml of [
    '[colors.primary\nbackground = "#1a1b26"',
    '[colors.primary]\nbackground = "#1a1b26',
    "[colors.primary]\nbackground = '#1a1b26",
    '[colors]\nprimary = { background = "#1a1b26"',
    'colors.primary.background = "#1a1b26',
  ]) {
    assert.equal(detectImportFormat(brokenToml), null);
    assert.equal(importExternalTheme(brokenToml).code, 'PARSE_ERROR');
    assert.equal(importExternalTheme(brokenToml, { format: 'alacritty' }).code, 'PARSE_ERROR');
  }

  assert.equal(importExternalTheme('# comments only\nbackground = not-a-color', { format: 'ghostty' }).code, 'NO_COLORS_FOUND');
  assert.equal(importExternalTheme('# comments only\nbackground not-a-color', { format: 'kitty' }).code, 'NO_COLORS_FOUND');
  assert.equal(importExternalTheme('[colors.primary]\nbackground = "not-a-color"', { format: 'alacritty' }).code, 'NO_COLORS_FOUND');

  // 4. Prototype-pollution payloads across Ghostty, Kitty, and Alacritty.
  for (const protoPayload of [
    '__proto__ = #112233\nbackground = #1a1b26\nforeground = #c0caf5\n',
    'constructor = #112233\nbackground = #1a1b26\n',
    '__proto__ #112233\nbackground #1a1b26\nforeground #c0caf5\n',
    'background #1a1b26\nprototype #112233\n',
    '[colors.__proto__]\nbackground = "#1a1b26"\n',
    '[colors."__proto__"]\nbackground = "#1a1b26"\n',
    '[colors.primary]\nconstructor = "#112233"\nbackground = "#1a1b26"\n',
    '[colors]\nprimary = { __proto__ = "#112233", background = "#1a1b26" }\n',
  ]) {
    assert.equal(detectImportFormat(protoPayload), null, `Expected null detect for proto payload: ${protoPayload}`);
    const res = importExternalTheme(protoPayload);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'PROTOTYPE_POLLUTION', `Expected PROTOTYPE_POLLUTION for: ${protoPayload}`);
  }
  assert.equal(({}).abPolluted, undefined);

  // 5. XSS / CSS injection in terminal comments and color values.
  const xssKitty = `
## name: <script>alert("xss")</script> javascript:alert(1) */ } @import url(x); /*
background #1a1b26
foreground expression(alert(1))
cursor #7aa2f7
`;
  const xssKittyRes = importExternalTheme(xssKitty);
  assertValidAccessibleResult(xssKittyRes, { expectedFormat: 'kitty', expectedMode: 'dark' });
  assert.doesNotMatch(xssKittyRes.name, /<|>|script|javascript:|@import|\/\*|\*\/|[{};]|[\x00-\x1f\x7f]/i);
  assert.equal(xssKittyRes.extractedColors.foreground, null);
  assert.equal(xssKittyRes.extractedColors.accent, '#7aa2f7');

  const xssGhostty = `
# Theme: <img src=x onerror=alert(1)> Clean Terminal
background = #1a1b26
foreground = url(javascript:alert(1))
cursor-color = #7aa2f7
`;
  const xssGhosttyRes = importExternalTheme(xssGhostty);
  assertValidAccessibleResult(xssGhosttyRes, { expectedFormat: 'ghostty', expectedMode: 'dark' });
  assert.equal(xssGhosttyRes.name, 'Clean Terminal');
  assert.equal(xssGhosttyRes.extractedColors.foreground, null);

  // 6. Linear O(n) ReDoS resilience across Ghostty, Kitty, and Alacritty (~200 KB tricky payloads).
  const trickyPayloads = [
    ['ghostty', 'background = #1a1b26\nforeground = #c0caf5\ncursor-color = #7aa2f7\n' + ('# ' + 'a'.repeat(120) + '\n').repeat(1500)],
    ['kitty', 'background #1a1b26\nforeground #c0caf5\ncursor #7aa2f7\n' + ('font_family ' + ' '.repeat(80) + 'mono\n').repeat(1500)],
    ['alacritty', '[colors.primary]\nbackground = "#1a1b26"\nforeground = "#c0caf5"\n[colors.cursor]\ncursor = "#7aa2f7"\n' + ('# ' + '='.repeat(120) + '\n').repeat(1500)],
  ];
  for (const [expectedFmt, payload] of trickyPayloads) {
    const t0 = performance.now();
    const res = importExternalTheme(payload);
    const dt = performance.now() - t0;
    assert.equal(res.ok, true, `Expected linear-time parse to succeed for ${expectedFmt}`);
    assert.equal(res.format, expectedFmt);
    assert.ok(dt < 250, `Expected linear-time ${expectedFmt} parsing (< 250ms), took ${dt.toFixed(1)}ms`);
  }
});

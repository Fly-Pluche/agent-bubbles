import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import * as nativeThemeModule from '../src/core/native-theme.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { detectImportFormat, importExternalTheme } from '../src/core/import-theme.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { THEME_PAGES, loadThemePage } from '../playground/theme-pages.mjs';

const nativeThemeSrcPath = new URL('../src/core/native-theme.mjs', import.meta.url);
const gallery = new URL('../examples/recipes/', import.meta.url);
const examples = readdirSync(gallery).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(readFileSync(new URL(name, gallery))));
const recipes = [...Object.keys(BUILTIN_PRESETS).map(basePreset => ({ basePreset })), ...examples];
const unpack = text => JSON.parse(text.slice('codex-theme-v1:'.length));

async function loadAllThemePages(t) {
  t.mock.method(globalThis, 'fetch', async url => Response.json(JSON.parse(await readFile(url, 'utf8'))));
  assert.equal(THEME_PAGES.length, 30);
  const loaded = [];
  for (const page of THEME_PAGES) {
    loaded.push({ page, recipe: await loadThemePage(page) });
  }
  return loaded;
}

function contrast(a, b) {
  const luminance = hex => {
    assert.match(hex, /^#[a-f0-9]{6}$/i);
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
      const ch = parseInt(pair, 16) / 255;
      return ch <= 0.04045 ? ch / 12.92 : ((ch + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const left = luminance(a), right = luminance(b);
  return (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);
}

function parseCssBlock(css, expectedHeaderRe) {
  const lines = css.trim().split('\n');
  assert.match(lines[0], /^\/\* [^*]+ \*\/$/, `Expected single-line header comment, got: ${lines[0]}`);
  assert.match(lines[1], expectedHeaderRe, `Unexpected CSS block opener: ${lines[1]}`);
  assert.equal(lines.at(-1), '}', 'Expected closing brace on final line');
  assert.equal((css.match(/\{/g) || []).length, 1, 'Expected exactly one opening brace');
  assert.equal((css.match(/\}/g) || []).length, 1, 'Expected exactly one closing brace');
  const tokens = {};
  for (const line of lines.slice(2, -1)) {
    const match = /^  ([a-z0-9-]+): ([^;{}\n]+);$/.exec(line);
    assert.ok(match, `Invalid CSS declaration line: ${line}`);
    tokens[match[1]] = match[2];
  }
  return tokens;
}

const BASE16_SLOTS = [
  'base00', 'base01', 'base02', 'base03',
  'base04', 'base05', 'base06', 'base07',
  'base08', 'base09', 'base0A', 'base0B',
  'base0C', 'base0D', 'base0E', 'base0F',
];

const ANSI_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

function parseBase16Scheme(yaml) {
  const lines = yaml.trimEnd().split('\n');
  assert.match(lines[0], /^# [^\x00-\x1f\x7f]+$/, `Expected single-line YAML header comment, got: ${lines[0]}`);
  const meta = {};
  const palette = {};
  let inPalette = false;
  for (const line of lines.slice(1)) {
    if (!inPalette) {
      if (line === 'palette:') {
        inPalette = true;
        continue;
      }
      const match = /^(system|name|author|variant): "([^"\\\x00-\x1f\x7f]+)"$/.exec(line);
      assert.ok(match, `Unexpected Base16 YAML top-level line: ${line}`);
      assert.equal(Object.hasOwn(meta, match[1]), false, `Duplicate Base16 metadata key: ${match[1]}`);
      meta[match[1]] = match[2];
    } else {
      const match = /^  (base0[0-9A-F]): "(#[0-9a-f]{6})"$/.exec(line);
      assert.ok(match, `Unexpected Base16 YAML palette line: ${line}`);
      assert.equal(Object.hasOwn(palette, match[1]), false, `Duplicate Base16 slot: ${match[1]}`);
      palette[match[1]] = match[2];
    }
  }
  assert.equal(inPalette, true, 'Missing palette: section in Base16 YAML');
  assert.deepEqual(Object.keys(meta), ['system', 'name', 'author', 'variant']);
  assert.deepEqual(Object.keys(palette), BASE16_SLOTS);
  return { header: lines[0], meta, palette };
}

function parseGhosttyConfig(text) {
  const lines = text.trimEnd().split('\n');
  assert.match(lines[0], /^# [^\x00-\x1f\x7f]+$/, `Expected single-line Ghostty header comment, got: ${lines[0]}`);
  const config = {};
  const palette = {};
  for (const line of lines.slice(1)) {
    const palMatch = /^palette = (1[0-5]|[0-9])=(#[0-9a-f]{6})$/.exec(line);
    if (palMatch) {
      const idx = Number(palMatch[1]);
      assert.equal(Object.hasOwn(palette, idx), false, `Duplicate Ghostty palette index: ${idx}`);
      palette[idx] = palMatch[2];
      continue;
    }
    const kvMatch = /^(background|foreground|cursor-color|cursor-text|selection-background|selection-foreground) = (#[0-9a-f]{6})$/.exec(line);
    assert.ok(kvMatch, `Unexpected Ghostty config line: ${line}`);
    assert.equal(Object.hasOwn(config, kvMatch[1]), false, `Duplicate Ghostty key: ${kvMatch[1]}`);
    config[kvMatch[1]] = kvMatch[2];
  }
  assert.deepEqual(Object.keys(config), [
    'background',
    'foreground',
    'cursor-color',
    'cursor-text',
    'selection-background',
    'selection-foreground',
  ]);
  assert.equal(Object.keys(palette).length, 16);
  for (let i = 0; i < 16; i++) {
    assert.match(palette[i], /^#[0-9a-f]{6}$/, `Missing Ghostty palette index ${i}`);
  }
  return { header: lines[0], config, palette };
}

function parseAlacrittyToml(text) {
  const lines = text.trimEnd().split('\n');
  assert.match(lines[0], /^# [^\x00-\x1f\x7f]+$/, `Expected single-line TOML header comment, got: ${lines[0]}`);
  const sections = {};
  let current = null;
  for (const line of lines.slice(1)) {
    if (line === '') continue;
    const secMatch = /^\[([a-z.]+)\]$/.exec(line);
    if (secMatch) {
      const name = secMatch[1];
      assert.equal(Object.hasOwn(sections, name), false, `Duplicate TOML section: [${name}]`);
      sections[name] = {};
      current = sections[name];
      continue;
    }
    assert.ok(current, `Key-value line outside TOML section: ${line}`);
    const kvMatch = /^([a-z]+) = "(#[0-9a-f]{6})"$/.exec(line);
    assert.ok(kvMatch, `Unexpected Alacritty TOML line: ${line}`);
    assert.equal(Object.hasOwn(current, kvMatch[1]), false, `Duplicate TOML key: ${kvMatch[1]}`);
    current[kvMatch[1]] = kvMatch[2];
  }
  assert.deepEqual(Object.keys(sections), [
    'colors.primary',
    'colors.cursor',
    'colors.selection',
    'colors.normal',
    'colors.bright',
  ]);
  assert.deepEqual(Object.keys(sections['colors.primary']), ['background', 'foreground']);
  assert.deepEqual(Object.keys(sections['colors.cursor']), ['text', 'cursor']);
  assert.deepEqual(Object.keys(sections['colors.selection']), ['text', 'background']);
  assert.deepEqual(Object.keys(sections['colors.normal']), ANSI_NAMES);
  assert.deepEqual(Object.keys(sections['colors.bright']), ANSI_NAMES);
  return { header: lines[0], sections };
}

function parseKittyConfig(text) {
  const lines = text.trimEnd().split('\n');
  assert.match(lines[0], /^# [^\x00-\x1f\x7f]+$/, `Expected single-line Kitty header comment, got: ${lines[0]}`);
  const config = {};
  const colors = {};
  for (const line of lines.slice(1)) {
    const colorMatch = /^color(1[0-5]|[0-9]) (#[0-9a-f]{6})$/.exec(line);
    if (colorMatch) {
      const idx = Number(colorMatch[1]);
      assert.equal(Object.hasOwn(colors, idx), false, `Duplicate Kitty color slot: color${idx}`);
      colors[idx] = colorMatch[2];
      continue;
    }
    const kvMatch = /^(foreground|background|selection_foreground|selection_background|cursor|cursor_text_color|active_tab_foreground|active_tab_background|inactive_tab_foreground|inactive_tab_background) (#[0-9a-f]{6})$/.exec(line);
    assert.ok(kvMatch, `Unexpected Kitty config line: ${line}`);
    assert.equal(Object.hasOwn(config, kvMatch[1]), false, `Duplicate Kitty key: ${kvMatch[1]}`);
    config[kvMatch[1]] = kvMatch[2];
  }
  assert.deepEqual(Object.keys(config), [
    'foreground',
    'background',
    'selection_foreground',
    'selection_background',
    'cursor',
    'cursor_text_color',
    'active_tab_foreground',
    'active_tab_background',
    'inactive_tab_foreground',
    'inactive_tab_background',
  ]);
  assert.equal(Object.keys(colors).length, 16);
  for (let i = 0; i < 16; i++) {
    assert.match(colors[i], /^#[0-9a-f]{6}$/, `Missing Kitty color${i}`);
  }
  return { header: lines[0], config, colors };
}

function parseTomlBatchWithPython(texts) {
  const script = [
    'import json, sys, tomllib',
    'docs = json.loads(sys.stdin.read())',
    'print(json.dumps([tomllib.loads(t) for t in docs]))',
  ].join('\n');
  const out = execFileSync('python3', ['-c', script], {
    input: JSON.stringify(texts),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(out);
}

function parseYamlBatchWithRuby(texts) {
  const script = [
    'require "json"',
    'require "yaml"',
    'docs = JSON.parse(STDIN.read)',
    'puts JSON.generate(docs.map { |t| YAML.safe_load(t) })',
  ].join('\n');
  const out = execFileSync('ruby', ['-e', script], {
    input: JSON.stringify(texts),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(out);
}

test('src/core/native-theme.mjs has zero node:* imports (browser-safe ESM), strict export surface, and exposes all 12 formats', () => {
  const source = readFileSync(nativeThemeSrcPath, 'utf8');
  assert.doesNotMatch(
    source,
    /\b(?:from|import\s*\()\s*['"]node:/,
    'native-theme.mjs must remain browser-compatible with no node:* imports',
  );
  assert.deepEqual(Object.keys(nativeThemeModule), ['exportNativeTheme']);
  assert.deepEqual(
    exportNativeTheme.formats,
    [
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
    ],
  );
  assert.ok(Object.isFrozen(exportNativeTheme.formats));
});

test('Codex share lines cover every preset and gallery recipe with both light and dark variants', () => {
  for (const input of recipes) for (const mode of ['light', 'dark']) {
    const { text, filename, target, format, mime } = exportNativeTheme(input, { target: 'codex', mode });
    assert.equal(target, 'codex');
    assert.equal(format, 'codex');
    assert.equal(mime, 'text/plain; charset=utf-8');
    assert.match(text, /^codex-theme-v1:\{[^\n\r]+\}$/);
    assert.match(filename, /^[a-z0-9-]+\.theme\.txt$/);
    const { variant, codeThemeId, theme } = unpack(text);
    assert.equal(variant, mode);
    assert.equal(codeThemeId, 'codex-' + mode);
    assert.deepEqual(theme.fonts, { code: null, ui: null });
    assert.equal(typeof theme.opaqueWindows, 'boolean');
    assert.ok(Number.isInteger(theme.contrast) && theme.contrast >= 0 && theme.contrast <= 100);
    const { diffAdded, diffRemoved, skill } = theme.semanticColors;
    assert.notEqual(diffAdded, diffRemoved);
    for (const value of [theme.ink, theme.accent, diffAdded, diffRemoved, skill]) {
      assert.ok(contrast(value, theme.surface) >= 4.5);
    }
  }
});

test('OpenCode V2 uses a complete single-mode palette and readable diff, syntax and markdown tokens', () => {
  for (const input of recipes) for (const mode of ['dark', 'light']) {
    const { text, filename, target, format, mime } = exportNativeTheme(input, { target: 'opencode', mode });
    assert.equal(target, 'opencode');
    assert.equal(format, 'opencode');
    assert.equal(mime, 'application/json; charset=utf-8');
    assert.match(filename, /^[a-z0-9-]+\.json$/);
    const doc = JSON.parse(text);
    assert.equal(doc.$schema, 'https://opencode.ai/theme.json');
    assert.deepEqual(Object.keys(doc).sort(), ['$schema', 'base', mode]);
    const { base, [mode]: { hue } } = doc;
    for (const key of ['accent', 'neutral', 'interactive', ...base.categorical]) {
      const scale = hue[key];
      const steps = typeof scale === 'string' ? hue[scale.slice('$hue.'.length)] : scale;
      assert.deepEqual(Object.keys(steps), ['100', '200', '300', '400', '500', '600', '700', '800', '900']);
      for (const hex of Object.values(steps)) assert.match(hex, /^#[0-9a-f]{6}$/i);
    }
    const { theme } = unpack(exportNativeTheme(input, { target: 'codex', mode }).text);
    assert.equal(base.background.base, theme.surface);
    assert.equal(base.text.base, theme.ink);
    assert.equal(hue.accent[400], theme.accent);
    for (const layer of [base.text, base.background]) {
      for (const key of ['primary', 'secondary', 'destructive']) assert.ok(layer.action[key].base);
      for (const key of ['info', 'success', 'error', 'warning']) assert.ok(layer.feedback[key].base);
      assert.ok(layer.formfield.base);
    }
    assert.equal(Object.keys(base.syntax).length, 9);
    assert.equal(Object.keys(base.markdown).length, 14);
    for (const color of [...Object.values(base.syntax), ...Object.values(base.markdown), base.text.muted]) {
      assert.ok(contrast(color, theme.surface) >= 4.5);
    }
    for (const key of ['added', 'removed']) {
      assert.ok(contrast(base.diff.text[key], base.diff.background[key]) >= 4.5);
      assert.ok(contrast(base.diff.lineNumber.text, base.diff.lineNumber.background[key]) >= 4.5);
    }
  }
});

test('VS Code / Cursor / Windsurf export covers all 30 THEME_PAGES in dark and light modes with >= 4.5:1 contrast', async t => {
  const pages = await loadAllThemePages(t);
  const requiredKeys = [
    'editor.background',
    'editor.foreground',
    'sideBar.background',
    'sideBar.foreground',
    'activityBar.background',
    'activityBar.foreground',
    'statusBar.background',
    'statusBar.foreground',
    'panel.background',
    'input.background',
    'input.foreground',
    'input.border',
    'button.background',
    'button.foreground',
    'button.hoverBackground',
    'focusBorder',
    'list.activeSelectionBackground',
    'list.activeSelectionForeground',
    'chat.requestBackground',
    'chat.avatarBackground',
    'chat.avatarForeground',
    'badge.background',
    'badge.foreground',
  ];
  const contrastPairs = [
    ['editor.foreground', 'editor.background'],
    ['editorLineNumber.foreground', 'editor.background'],
    ['editorLineNumber.activeForeground', 'editor.background'],
    ['textLink.foreground', 'editor.background'],
    ['sideBar.foreground', 'sideBar.background'],
    ['sideBarTitle.foreground', 'sideBar.background'],
    ['activityBar.foreground', 'activityBar.background'],
    ['activityBar.inactiveForeground', 'activityBar.background'],
    ['activityBarBadge.foreground', 'activityBarBadge.background'],
    ['titleBar.activeForeground', 'titleBar.activeBackground'],
    ['statusBar.foreground', 'statusBar.background'],
    ['panelTitle.activeForeground', 'panel.background'],
    ['panelTitle.inactiveForeground', 'panel.background'],
    ['tab.activeForeground', 'tab.activeBackground'],
    ['tab.inactiveForeground', 'tab.inactiveBackground'],
    ['input.foreground', 'input.background'],
    ['input.placeholderForeground', 'input.background'],
    ['dropdown.foreground', 'dropdown.background'],
    ['button.foreground', 'button.background'],
    ['button.foreground', 'button.hoverBackground'],
    ['badge.foreground', 'badge.background'],
    ['list.activeSelectionForeground', 'list.activeSelectionBackground'],
    ['editor.foreground', 'chat.requestBackground'],
    ['chat.avatarForeground', 'chat.avatarBackground'],
    ['chat.slashCommandForeground', 'chat.slashCommandBackground'],
    ['terminal.foreground', 'terminal.background'],
    ['gitDecoration.addedResourceForeground', 'sideBar.background'],
    ['gitDecoration.deletedResourceForeground', 'sideBar.background'],
    ['gitDecoration.modifiedResourceForeground', 'sideBar.background'],
  ];

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const result = exportNativeTheme(recipe, { target: 'vscode', mode, slug: page.slug, name: page.title });
      assert.equal(result.target, 'vscode');
      assert.equal(result.format, 'vscode');
      assert.equal(result.mode, mode);
      assert.equal(result.mime, 'application/json; charset=utf-8');
      assert.match(result.filename, /^[a-z0-9-]+\.vscode\.json$/);
      assert.ok(result.filename.includes(page.slug));

      const doc = JSON.parse(result.text);
      assert.deepEqual(Object.keys(doc), ['workbench.colorCustomizations']);
      const map = doc['workbench.colorCustomizations'];
      for (const key of requiredKeys) {
        assert.ok(Object.hasOwn(map, key), `Missing VS Code key ${key} for ${page.slug} (${mode})`);
      }
      for (const [key, hex] of Object.entries(map)) {
        assert.match(hex, /^#[0-9a-f]{6}$/, `Invalid hex for ${key}: ${hex}`);
      }
      for (const [fgKey, bgKey] of contrastPairs) {
        const ratio = contrast(map[fgKey], map[bgKey]);
        assert.ok(
          ratio >= 4.5,
          `VS Code contrast failed for ${page.slug} (${mode}) ${fgKey} on ${bgKey}: ${ratio.toFixed(2)}:1`,
        );
      }
    }
  }
});

test('Zed v0.2.0 theme family export covers all 30 THEME_PAGES in dark and light modes with >= 4.5:1 contrast', async t => {
  const pages = await loadAllThemePages(t);
  const requiredStyleKeys = [
    'background',
    'surface.background',
    'elevated_surface.background',
    'editor.background',
    'editor.foreground',
    'text',
    'text.muted',
    'border',
    'accent',
    'players',
    'syntax',
  ];

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const result = exportNativeTheme(recipe, { target: 'zed', mode, slug: page.slug, name: page.title });
      assert.equal(result.target, 'zed');
      assert.equal(result.format, 'zed');
      assert.equal(result.mode, mode);
      assert.equal(result.mime, 'application/json; charset=utf-8');
      assert.match(result.filename, /^[a-z0-9-]+\.zed\.json$/);

      const doc = JSON.parse(result.text);
      assert.equal(doc.$schema, 'https://zed.dev/schema/themes/v0.2.0.json');
      assert.equal(typeof doc.name, 'string');
      assert.ok(doc.name.startsWith('Agent Bubbles'));
      assert.equal(doc.author, 'Agent Bubbles');
      assert.ok(Array.isArray(doc.themes) && doc.themes.length === 1);

      const [entry] = doc.themes;
      assert.equal(entry.appearance, mode);
      assert.equal(typeof entry.name, 'string');
      const { style } = entry;
      for (const key of requiredStyleKeys) {
        assert.ok(Object.hasOwn(style, key), `Missing Zed style key ${key} for ${page.slug} (${mode})`);
      }
      assert.ok(Array.isArray(style.players) && style.players.length >= 1);
      assert.match(style.players[0].cursor, /^#[0-9a-f]{6}$/);
      assert.match(style.players[0].background, /^#[0-9a-f]{6}$/);
      assert.match(style.players[0].selection, /^#[0-9a-f]{8}$/);

      const bgSurfaces = [
        'background',
        'surface.background',
        'elevated_surface.background',
        'editor.background',
        'panel.background',
        'status_bar.background',
        'element.background',
        'element.hover',
      ];
      for (const bgKey of bgSurfaces) {
        assert.ok(contrast(style.text, style[bgKey]) >= 4.5, `Zed text on ${bgKey} for ${page.slug} (${mode})`);
        assert.ok(contrast(style['text.muted'], style[bgKey]) >= 4.5, `Zed text.muted on ${bgKey} for ${page.slug} (${mode})`);
        assert.ok(contrast(style['text.accent'], style[bgKey]) >= 4.5, `Zed text.accent on ${bgKey} for ${page.slug} (${mode})`);
      }
      assert.ok(contrast(style['editor.foreground'], style['editor.background']) >= 4.5);
      assert.ok(contrast(style['editor.line_number'], style['editor.background']) >= 4.5);
      assert.ok(contrast(style['editor.active_line_number'], style['editor.background']) >= 4.5);
      assert.ok(contrast(style['terminal.foreground'], style['terminal.background']) >= 4.5);

      for (const [token, spec] of Object.entries(style.syntax)) {
        assert.match(spec.color, /^#[0-9a-f]{6}$/);
        assert.ok(
          contrast(spec.color, style['editor.background']) >= 4.5,
          `Zed syntax.${token} on editor.background for ${page.slug} (${mode})`,
        );
        assert.ok(
          contrast(spec.color, style['editor.active_line.background']) >= 4.5,
          `Zed syntax.${token} on editor.active_line.background for ${page.slug} (${mode})`,
        );
      }
      for (const statusKey of ['created', 'deleted', 'modified', 'error', 'warning', 'info', 'success', 'hint']) {
        assert.ok(contrast(style[statusKey], style['editor.background']) >= 4.5);
      }
    }
  }
});

test('CSS Custom Properties (css-vars) export covers all 30 THEME_PAGES with valid CSS, tokens, and >= 4.5:1 contrast', async t => {
  const pages = await loadAllThemePages(t);
  const requiredTokens = [
    'color-scheme',
    '--ab-canvas',
    '--ab-surface',
    '--ab-surface-elevated',
    '--ab-ink',
    '--ab-muted',
    '--ab-user-bg',
    '--ab-user-ink',
    '--ab-assistant-bg',
    '--ab-assistant-ink',
    '--ab-composer-bg',
    '--ab-composer-ink',
    '--ab-accent',
    '--ab-accent-ink',
    '--ab-border',
    '--ab-radius',
    '--ab-blur',
  ];

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const rootResult = exportNativeTheme(recipe, { target: 'css-vars', mode });
      assert.equal(rootResult.target, 'css-vars');
      assert.equal(rootResult.format, 'css-vars');
      assert.equal(rootResult.mode, mode);
      assert.equal(rootResult.mime, 'text/css; charset=utf-8');
      assert.match(rootResult.filename, /^[a-z0-9-]+\.tokens\.css$/);

      const tokens = parseCssBlock(rootResult.text, /^:root \{$/);
      for (const token of requiredTokens) {
        assert.ok(Object.hasOwn(tokens, token), `Missing CSS var ${token} for ${page.slug} (${mode})`);
      }
      assert.equal(tokens['color-scheme'], mode);
      assert.match(tokens['--ab-radius'], /^\d+(?:\.\d+)?px$/);
      assert.match(tokens['--ab-blur'], /^\d+(?:\.\d+)?px$/);

      const pairs = [
        ['--ab-ink', '--ab-canvas'],
        ['--ab-ink', '--ab-surface'],
        ['--ab-ink', '--ab-surface-elevated'],
        ['--ab-muted', '--ab-canvas'],
        ['--ab-muted', '--ab-surface'],
        ['--ab-user-ink', '--ab-user-bg'],
        ['--ab-assistant-ink', '--ab-assistant-bg'],
        ['--ab-composer-ink', '--ab-composer-bg'],
        ['--ab-accent', '--ab-canvas'],
        ['--ab-accent', '--ab-surface'],
        ['--ab-accent-ink', '--ab-accent'],
        ['--ab-selection-ink', '--ab-selection-bg'],
      ];
      for (const [fg, bg] of pairs) {
        const ratio = contrast(tokens[fg], tokens[bg]);
        assert.ok(ratio >= 4.5, `css-vars contrast failed for ${page.slug} (${mode}) ${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
      }

      const scopedResult = exportNativeTheme(recipe, { target: 'css-vars', mode, slug: page.slug, name: page.title });
      const scopedTokens = parseCssBlock(scopedResult.text, new RegExp(`^\\[data-theme="${page.slug}"\\] \\{$`));
      assert.deepEqual(scopedTokens, tokens);
    }
  }
});

test('Tailwind CSS v4 @theme export covers all 30 THEME_PAGES with valid @theme syntax and >= 4.5:1 contrast', async t => {
  const pages = await loadAllThemePages(t);
  const requiredTokens = [
    '--color-chat-canvas',
    '--color-chat-surface',
    '--color-chat-elevated',
    '--color-chat-ink',
    '--color-chat-muted',
    '--color-chat-user',
    '--color-chat-user-ink',
    '--color-chat-assistant',
    '--color-chat-assistant-ink',
    '--color-chat-composer',
    '--color-chat-composer-ink',
    '--color-chat-accent',
    '--color-chat-accent-ink',
    '--color-chat-border',
    '--radius-chat',
    '--blur-chat',
  ];

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const result = exportNativeTheme(recipe, { target: 'tailwind', mode, slug: page.slug, name: page.title });
      assert.equal(result.target, 'tailwind');
      assert.equal(result.format, 'tailwind');
      assert.equal(result.mode, mode);
      assert.equal(result.mime, 'text/css; charset=utf-8');
      assert.match(result.filename, /^[a-z0-9-]+\.tailwind\.css$/);

      const tokens = parseCssBlock(result.text, /^@theme \{$/);
      for (const token of requiredTokens) {
        assert.ok(Object.hasOwn(tokens, token), `Missing Tailwind @theme token ${token} for ${page.slug} (${mode})`);
      }
      assert.match(tokens['--radius-chat'], /^\d+(?:\.\d+)?px$/);
      assert.match(tokens['--blur-chat'], /^\d+(?:\.\d+)?px$/);

      const pairs = [
        ['--color-chat-ink', '--color-chat-canvas'],
        ['--color-chat-ink', '--color-chat-surface'],
        ['--color-chat-muted', '--color-chat-canvas'],
        ['--color-chat-muted', '--color-chat-surface'],
        ['--color-chat-user-ink', '--color-chat-user'],
        ['--color-chat-assistant-ink', '--color-chat-assistant'],
        ['--color-chat-composer-ink', '--color-chat-composer'],
        ['--color-chat-accent', '--color-chat-canvas'],
        ['--color-chat-accent', '--color-chat-surface'],
        ['--color-chat-accent-ink', '--color-chat-accent'],
        ['--color-chat-selection-ink', '--color-chat-selection'],
      ];
      for (const [fg, bg] of pairs) {
        const ratio = contrast(tokens[fg], tokens[bg]);
        assert.ok(ratio >= 4.5, `tailwind contrast failed for ${page.slug} (${mode}) ${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
      }
    }
  }
});

test('css-vars, tailwind, and zed neutralize hostile name/slug inputs with zero CSS injection', () => {
  const hostilePayloads = [
    {
      name: 'Evil */ } @import url("https://evil.example/x.css"); body { color: red; } /*',
      slug: 'bad"] { background: url(javascript:alert(1)); } /*',
    },
    {
      name: 'Line\nBreak\r\n} body { display: none; } *{ }/ <script>alert(1)</script>',
      slug: '../../etc/passwd\n} :root { --pwn: 1; }',
    },
    {
      name: '*/@charset "utf-8";/*',
      slug: '__proto__',
    },
    {
      name: '   /// *** {{{ }}}   ',
      slug: '   " ] } { ;   ',
    },
  ];

  for (const { name, slug } of hostilePayloads) {
    const hostileRecipe = {
      basePreset: 'cyber-neon',
      meta: { id: slug, name },
    };

    const cssVars = exportNativeTheme(hostileRecipe, { target: 'css-vars', mode: 'dark', name, slug });
    assert.match(cssVars.filename, /^[a-z0-9-]+\.tokens\.css$/);
    const cssTokens = parseCssBlock(cssVars.text, /^\[data-theme="[a-z0-9-]+"\] \{$/);
    assert.ok(cssTokens['--ab-canvas']);
    assert.doesNotMatch(cssVars.text, /@import|@charset|<script|javascript:|url\(|expression\(/i);

    const tw = exportNativeTheme(hostileRecipe, { target: 'tailwind', mode: 'light', name, slug });
    assert.match(tw.filename, /^[a-z0-9-]+\.tailwind\.css$/);
    const twTokens = parseCssBlock(tw.text, /^@theme \{$/);
    assert.ok(twTokens['--color-chat-canvas']);
    assert.doesNotMatch(tw.text, /@import|@charset|<script|javascript:|url\(|expression\(/i);

    const zed = exportNativeTheme(hostileRecipe, { target: 'zed', mode: 'dark', name, slug });
    assert.match(zed.filename, /^[a-z0-9-]+\.zed\.json$/);
    const zedDoc = JSON.parse(zed.text);
    assert.doesNotMatch(zedDoc.name, /[\x00-\x1f\x7f<>/*{};]/);
    assert.doesNotMatch(zedDoc.themes[0].name, /[\x00-\x1f\x7f<>/*{};]/);

    // Hostile recipe.meta fields are also neutralized when options.name/slug are omitted.
    const metaOnlyCss = exportNativeTheme(hostileRecipe, { target: 'css-vars', mode: 'dark' });
    assert.match(metaOnlyCss.filename, /^[a-z0-9-]+\.tokens\.css$/);
    assert.ok(parseCssBlock(metaOnlyCss.text, /^:root \{$/));
    assert.doesNotMatch(metaOnlyCss.text, /@import|@charset|<script|javascript:|url\(|expression\(/i);
  }
});

test('css-vars and tailwind reflect recipe surface shape, per-role overrides, composer radius, and blur', () => {
  const custom = {
    basePreset: 'pixel-retro',
    surface: {
      shape: 'pixel',
      blur: 14,
      opacity: 0.88,
      user: { colorSource: 'custom', accent: '#ffff00' },
      composer: { radius: 24 },
    },
  };
  const css = parseCssBlock(exportNativeTheme(custom, { target: 'css-vars', mode: 'dark' }).text, /^:root \{$/);
  assert.equal(css['--ab-user-bg'], '#ffff00');
  assert.ok(contrast(css['--ab-user-ink'], '#ffff00') >= 4.5);
  assert.equal(css['--ab-radius'], '0px');
  assert.equal(css['--ab-composer-radius'], '24px');
  assert.equal(css['--ab-blur'], '14px');
  assert.equal(css['--ab-opacity'], '0.88');

  const tw = parseCssBlock(exportNativeTheme(custom, { target: 'tailwind', mode: 'dark' }).text, /^@theme \{$/);
  assert.equal(tw['--color-chat-user'], '#ffff00');
  assert.ok(contrast(tw['--color-chat-user-ink'], '#ffff00') >= 4.5);
  assert.equal(tw['--radius-chat'], '0px');
  assert.equal(tw['--radius-chat-composer'], '24px');
  assert.equal(tw['--blur-chat'], '14px');
});

test('extreme custom accents preserve >= 4.5:1 contrast across vscode, zed, css-vars, and tailwind', () => {
  const extremeAccents = ['#ffffff', '#000000', '#ffff00', '#00ffff', '#777777', '#ff00ff', '#0f0'];
  for (const accent of extremeAccents) {
    const recipe = {
      basePreset: 'imessage',
      surface: { colorSource: 'custom', accent },
    };
    for (const mode of ['dark', 'light']) {
      const vscode = JSON.parse(exportNativeTheme(recipe, { target: 'vscode', mode }).text)['workbench.colorCustomizations'];
      assert.ok(contrast(vscode['button.foreground'], vscode['button.background']) >= 4.5);
      assert.ok(contrast(vscode['button.foreground'], vscode['button.hoverBackground']) >= 4.5);
      assert.ok(contrast(vscode['editor.foreground'], vscode['chat.requestBackground']) >= 4.5);
      assert.ok(contrast(vscode['chat.avatarForeground'], vscode['chat.avatarBackground']) >= 4.5);
      assert.ok(contrast(vscode['list.activeSelectionForeground'], vscode['list.activeSelectionBackground']) >= 4.5);

      const zed = JSON.parse(exportNativeTheme(recipe, { target: 'zed', mode }).text).themes[0].style;
      assert.ok(contrast(zed.text, zed.background) >= 4.5);
      assert.ok(contrast(zed['text.accent'], zed['editor.background']) >= 4.5);
      assert.ok(contrast(zed['text.muted'], zed['surface.background']) >= 4.5);

      const cssTokens = parseCssBlock(exportNativeTheme(recipe, { target: 'css-vars', mode }).text, /^:root \{$/);
      assert.ok(contrast(cssTokens['--ab-user-ink'], cssTokens['--ab-user-bg']) >= 4.5);
      assert.ok(contrast(cssTokens['--ab-accent-ink'], cssTokens['--ab-accent']) >= 4.5);
      assert.ok(contrast(cssTokens['--ab-accent'], cssTokens['--ab-surface']) >= 4.5);

      const twTokens = parseCssBlock(exportNativeTheme(recipe, { target: 'tailwind', mode }).text, /^@theme \{$/);
      assert.ok(contrast(twTokens['--color-chat-user-ink'], twTokens['--color-chat-user']) >= 4.5);
      assert.ok(contrast(twTokens['--color-chat-accent-ink'], twTokens['--color-chat-accent']) >= 4.5);
    }
  }
});

test('native exports map explicit accents and persona colors, with a contrast fallback', () => {
  const accent = (recipe, mode) => unpack(exportNativeTheme(recipe, { mode }).text).theme.accent.toLowerCase();
  assert.equal(accent({ surface: { colorSource: 'custom', accent: '#0ff' } }, 'dark'), '#00ffff');
  assert.equal(accent({ persona: 'claude' }, 'dark'), '#e89578');
  assert.ok(contrast(accent({ surface: { colorSource: 'custom', accent: '#fff' } }, 'light'), '#ffffff') >= 4.5);
  assert.notEqual(accent({ basePreset: 'winter-snow' }), accent({ basePreset: 'sakura-breeze' }));
  assert.equal(unpack(exportNativeTheme({}).text).variant, 'dark');
  assert.equal(unpack(exportNativeTheme({ mode: 'light' }).text).variant, 'light');
  // format option works as an alias for target when target is omitted.
  assert.deepEqual(
    exportNativeTheme({ basePreset: 'winter-snow' }, { format: 'vscode', mode: 'dark' }),
    exportNativeTheme({ basePreset: 'winter-snow' }, { target: 'vscode', mode: 'dark' }),
  );
});

test('native exports reject unsupported input and never copy private data, labels or local paths', () => {
  for (const options of [
    { target: 'constructor' },
    { target: 'dsh' },
    { format: 'dsh' },
    { target: null },
    { mode: 'auto' },
    { mode: 'sepia' },
  ]) {
    assert.throws(() => exportNativeTheme({}, options), TypeError);
  }
  assert.throws(() => exportNativeTheme({ basePreset: '../local' }), TypeError);
  assert.throws(() => exportNativeTheme({ surface: { accent: 'url(https://example.org)' } }), TypeError);
  const recipe = normalizeRecipe({
    backdrop: { wallpaper: 'https://example.org/private.jpg' },
    mascot: { customAvatars: { gemini: { idle: './private.png' } },
      modelBindings: [{ id: 'lab', name: 'private', match: ['private'] }] },
  });
  const original = structuredClone(recipe);
  for (const target of exportNativeTheme.formats) {
    const result = exportNativeTheme(recipe, { target });
    assert.doesNotMatch(JSON.stringify(result), /private|example\.org|mascot|wallpaper|modelBindings/);
    assert.deepEqual(exportNativeTheme(recipe, { target }), result);
  }
  assert.deepEqual(recipe, original);
});

test('CLI export-native supports all 4 new developer targets (vscode, zed, css-vars, tailwind)', () => {
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const recipeFile = fileURLToPath(new URL('../examples/recipes/starship.json', import.meta.url));
  for (const target of ['vscode', 'zed', 'css-vars', 'tailwind']) {
    const stdout = execFileSync(
      process.execPath,
      [cli, 'export-native', '--recipe', recipeFile, '--target', target, '--mode', 'dark'],
      { encoding: 'utf8' },
    );
    if (target === 'vscode') {
      assert.ok(JSON.parse(stdout)['workbench.colorCustomizations']['editor.background']);
    } else if (target === 'zed') {
      assert.equal(JSON.parse(stdout).$schema, 'https://zed.dev/schema/themes/v0.2.0.json');
    } else if (target === 'css-vars') {
      assert.match(stdout, /:root \{[\s\S]*--ab-canvas:/);
    } else if (target === 'tailwind') {
      assert.match(stdout, /@theme \{[\s\S]*--color-chat-canvas:/);
    }
  }
});

test('Base16 YAML export covers all 30 THEME_PAGES in dark and light modes with all 16 slots and >= 4.5:1 contrast', async t => {
  const pages = await loadAllThemePages(t);
  const contrastSlots = [
    'base04', 'base05', 'base06', 'base07',
    'base08', 'base09', 'base0A', 'base0B',
    'base0C', 'base0D', 'base0E', 'base0F',
  ];

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const result = exportNativeTheme(recipe, { target: 'base16', mode, slug: page.slug, name: page.title });
      assert.equal(result.target, 'base16');
      assert.equal(result.format, 'base16');
      assert.equal(result.mode, mode);
      assert.equal(result.mime, 'application/yaml; charset=utf-8');
      assert.match(result.filename, /^agent-bubbles-[a-z0-9-]+-(?:dark|light)\.base16\.yaml$/);
      assert.ok(result.filename.includes(`${page.slug}-${mode}.base16.yaml`));

      const { meta, palette } = parseBase16Scheme(result.text);
      assert.equal(meta.system, 'base16');
      assert.equal(meta.author, 'Agent Bubbles');
      assert.equal(meta.variant, mode);
      assert.ok(meta.name.startsWith('Agent Bubbles — '));
      assert.ok(meta.name.endsWith(mode === 'dark' ? 'Dark' : 'Light'));

      for (const slot of contrastSlots) {
        const ratio = contrast(palette[slot], palette.base00);
        assert.ok(
          ratio >= 4.5,
          `Base16 contrast failed for ${page.slug} (${mode}) ${slot} (${palette[slot]}) on base00 (${palette.base00}): ${ratio.toFixed(2)}:1`,
        );
      }
    }
  }
});

test('Full 30-theme × 2-mode Base16 round-trip via importExternalTheme produces strict valid WCAG AA+ recipes', async t => {
  const pages = await loadAllThemePages(t);
  let roundTripped = 0;

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const exported = exportNativeTheme(recipe, { target: 'base16', mode, slug: page.slug, name: page.title });
      const { palette } = parseBase16Scheme(exported.text);

      assert.equal(
        detectImportFormat(exported.text),
        'base16',
        `detectImportFormat failed for ${page.slug} (${mode})`,
      );

      const imported = importExternalTheme(exported.text);
      assert.equal(imported.ok, true, `Base16 import failed for ${page.slug} (${mode}): ${imported.error}`);
      assert.equal(imported.format, 'base16');
      assert.equal(imported.mode, mode);
      assert.equal(imported.recipe.mode, mode);
      assert.equal(imported.extractedColors.canvas, palette.base00);
      assert.equal(imported.extractedColors.foreground, palette.base05);

      const validation = validateRecipe(imported.recipe, { strict: true });
      assert.equal(
        validation.valid,
        true,
        `Round-tripped recipe failed strict validation for ${page.slug} (${mode}): ${JSON.stringify(validation.errors)}`,
      );
      assert.deepEqual(validation.errors, []);

      assert.equal(imported.contrast.ok, true, `Round-tripped contrast failed for ${page.slug} (${mode})`);
      assert.ok(imported.contrast.minRatio >= 4.5, `Round-tripped minRatio < 4.5 for ${page.slug} (${mode}): ${imported.contrast.minRatio}`);
      const reaudit = auditRecipeContrast(imported.recipe, { mode });
      assert.equal(reaudit.ok, true);
      assert.ok(reaudit.minRatio >= 4.5);

      roundTripped += 1;
    }
  }

  assert.equal(roundTripped, 60);
});

test('Ghostty and Alacritty exports cover all 30 THEME_PAGES in dark and light modes with ANSI parity and >= 4.5:1 contrast', async t => {
  const pages = await loadAllThemePages(t);
  const chromaticAnsiKeys = ['red', 'green', 'yellow', 'blue', 'magenta', 'cyan'];

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const ghostty = exportNativeTheme(recipe, { target: 'ghostty', mode, slug: page.slug, name: page.title });
      assert.equal(ghostty.target, 'ghostty');
      assert.equal(ghostty.format, 'ghostty');
      assert.equal(ghostty.mode, mode);
      assert.equal(ghostty.mime, 'text/plain; charset=utf-8');
      assert.match(ghostty.filename, /^agent-bubbles-[a-z0-9-]+-(?:dark|light)\.ghostty$/);
      assert.ok(ghostty.filename.includes(`${page.slug}-${mode}.ghostty`));
      const g = parseGhosttyConfig(ghostty.text);

      const alacritty = exportNativeTheme(recipe, { target: 'alacritty', mode, slug: page.slug, name: page.title });
      assert.equal(alacritty.target, 'alacritty');
      assert.equal(alacritty.format, 'alacritty');
      assert.equal(alacritty.mode, mode);
      assert.equal(alacritty.mime, 'application/toml; charset=utf-8');
      assert.match(alacritty.filename, /^agent-bubbles-[a-z0-9-]+-(?:dark|light)\.alacritty\.toml$/);
      assert.ok(alacritty.filename.includes(`${page.slug}-${mode}.alacritty.toml`));
      const a = parseAlacrittyToml(alacritty.text);

      // Exact 1-to-1 palette parity between Ghostty and Alacritty.
      assert.equal(g.config.background, a.sections['colors.primary'].background);
      assert.equal(g.config.foreground, a.sections['colors.primary'].foreground);
      assert.equal(g.config['cursor-color'], a.sections['colors.cursor'].cursor);
      assert.equal(g.config['cursor-text'], a.sections['colors.cursor'].text);
      assert.equal(g.config['selection-background'], a.sections['colors.selection'].background);
      assert.equal(g.config['selection-foreground'], a.sections['colors.selection'].text);
      ANSI_NAMES.forEach((colorName, idx) => {
        assert.equal(g.palette[idx], a.sections['colors.normal'][colorName]);
        assert.equal(g.palette[idx + 8], a.sections['colors.bright'][colorName]);
      });

      // Contrast checks (>= 4.5:1) for primary, cursor, selection, dim gray, and all 12 chromatic ANSI slots.
      const bg = g.config.background;
      assert.ok(contrast(g.config.foreground, bg) >= 4.5, `${page.slug} (${mode}) foreground on background`);
      assert.ok(contrast(g.config['cursor-color'], bg) >= 4.5, `${page.slug} (${mode}) cursor-color on background`);
      assert.ok(contrast(g.config['cursor-text'], g.config['cursor-color']) >= 4.5, `${page.slug} (${mode}) cursor-text on cursor-color`);
      assert.ok(
        contrast(g.config['selection-foreground'], g.config['selection-background']) >= 4.5,
        `${page.slug} (${mode}) selection-foreground on selection-background`,
      );
      assert.ok(contrast(g.palette[8], bg) >= 4.5, `${page.slug} (${mode}) bright black on background`);

      for (const colorName of chromaticAnsiKeys) {
        assert.ok(
          contrast(a.sections['colors.normal'][colorName], bg) >= 4.5,
          `${page.slug} (${mode}) normal.${colorName} on background`,
        );
        assert.ok(
          contrast(a.sections['colors.bright'][colorName], bg) >= 4.5,
          `${page.slug} (${mode}) bright.${colorName} on background`,
        );
      }
    }
  }
});

test('extreme custom accents preserve >= 4.5:1 contrast across base16, ghostty, and alacritty plus Base16 round-trip', () => {
  const extremeAccents = ['#ffffff', '#000000', '#ffff00', '#00ffff', '#777777', '#ff00ff', '#0f0'];
  for (const accent of extremeAccents) {
    const recipe = {
      basePreset: 'imessage',
      surface: { colorSource: 'custom', accent },
    };
    for (const mode of ['dark', 'light']) {
      const b16Res = exportNativeTheme(recipe, { target: 'base16', mode });
      const { palette } = parseBase16Scheme(b16Res.text);
      assert.ok(contrast(palette.base05, palette.base00) >= 4.5);
      assert.ok(contrast(palette.base0D, palette.base00) >= 4.5);
      const imported = importExternalTheme(b16Res.text);
      assert.equal(imported.ok, true);
      assert.equal(imported.format, 'base16');
      assert.equal(imported.mode, mode);
      assert.equal(imported.contrast.ok, true);
      assert.ok(imported.contrast.minRatio >= 4.5);

      const g = parseGhosttyConfig(exportNativeTheme(recipe, { target: 'ghostty', mode }).text);
      assert.ok(contrast(g.config.foreground, g.config.background) >= 4.5);
      assert.ok(contrast(g.config['cursor-color'], g.config.background) >= 4.5);
      assert.ok(contrast(g.config['cursor-text'], g.config['cursor-color']) >= 4.5);
      assert.ok(contrast(g.config['selection-foreground'], g.config['selection-background']) >= 4.5);

      const a = parseAlacrittyToml(exportNativeTheme(recipe, { target: 'alacritty', mode }).text);
      assert.ok(contrast(a.sections['colors.primary'].foreground, a.sections['colors.primary'].background) >= 4.5);
      assert.ok(contrast(a.sections['colors.cursor'].cursor, a.sections['colors.primary'].background) >= 4.5);
      assert.ok(contrast(a.sections['colors.cursor'].text, a.sections['colors.cursor'].cursor) >= 4.5);
      assert.ok(contrast(a.sections['colors.selection'].text, a.sections['colors.selection'].background) >= 4.5);
    }
  }
});

test('base16, ghostty, and alacritty neutralize hostile name, slug, and meta inputs with zero YAML/TOML/config injection', () => {
  const hostilePayloads = [
    {
      name: 'Evil"\nbase00: "#000000"\n__proto__: "pwned"',
      slug: '__proto__',
    },
    {
      name: 'Break\r\n[terminal.shell]\nprogram = "/bin/sh"\n#',
      slug: '../../etc/passwd\ncommand = /bin/sh',
    },
    {
      name: 'Ghostty\ncommand = /bin/sh\nbackground = #ff0000',
      slug: 'constructor',
    },
    {
      name: '--bg: #000000; "quoted" \\backslash\\ <script>alert(1)</script>',
      slug: 'prototype',
    },
    {
      name: '   """\'\'\':::[[[]]]###   ',
      slug: '   /// *** ===   ',
    },
  ];

  for (const { name, slug } of hostilePayloads) {
    const hostileRecipe = {
      basePreset: 'cyber-neon',
      meta: { id: slug, name },
    };

    for (const opts of [{ name, slug }, {}]) {
      const b16 = exportNativeTheme(hostileRecipe, { target: 'base16', mode: 'dark', ...opts });
      assert.match(b16.filename, /^agent-bubbles-[a-z0-9-]+-dark\.base16\.yaml$/);
      assert.doesNotMatch(b16.filename, /__proto__|constructor|prototype|\.\./);
      const parsedB16 = parseBase16Scheme(b16.text);
      assert.equal(parsedB16.meta.system, 'base16');
      assert.doesNotMatch(b16.text, /^__proto__:/m);
      assert.doesNotMatch(b16.text, /\[terminal\.shell\]|<script/i);
      const roundTrip = importExternalTheme(b16.text);
      assert.equal(roundTrip.ok, true);
      assert.equal(roundTrip.format, 'base16');
      assert.equal(roundTrip.mode, 'dark');

      const ghostty = exportNativeTheme(hostileRecipe, { target: 'ghostty', mode: 'light', ...opts });
      assert.match(ghostty.filename, /^agent-bubbles-[a-z0-9-]+-light\.ghostty$/);
      assert.doesNotMatch(ghostty.filename, /__proto__|constructor|prototype|\.\./);
      parseGhosttyConfig(ghostty.text);
      assert.doesNotMatch(ghostty.text, /^command\s*=/m);
      assert.doesNotMatch(ghostty.text, /\[terminal\.shell\]|<script/i);

      const alacritty = exportNativeTheme(hostileRecipe, { target: 'alacritty', mode: 'dark', ...opts });
      assert.match(alacritty.filename, /^agent-bubbles-[a-z0-9-]+-dark\.alacritty\.toml$/);
      assert.doesNotMatch(alacritty.filename, /__proto__|constructor|prototype|\.\./);
      parseAlacrittyToml(alacritty.text);
      assert.doesNotMatch(alacritty.text, /\[terminal\.shell\]|^program\s*=|<script/im);
    }
  }
});

test('CLI export-native supports base16, ghostty, and alacritty via --target, --format, and --json', () => {
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const recipeFile = fileURLToPath(new URL('../examples/recipes/starship.json', import.meta.url));

  for (const target of ['base16', 'ghostty', 'alacritty']) {
    const stdout = execFileSync(
      process.execPath,
      [cli, 'export-native', '--recipe', recipeFile, '--target', target, '--mode', 'dark'],
      { encoding: 'utf8' },
    );
    if (target === 'base16') {
      parseBase16Scheme(stdout);
      const imported = importExternalTheme(stdout);
      assert.equal(imported.ok, true);
      assert.equal(imported.format, 'base16');
      assert.equal(imported.mode, 'dark');
    } else if (target === 'ghostty') {
      parseGhosttyConfig(stdout);
    } else if (target === 'alacritty') {
      parseAlacrittyToml(stdout);
    }

    const jsonOut = execFileSync(
      process.execPath,
      [cli, 'export-native', '--recipe', recipeFile, '--format', target, '--mode', 'light', '--json'],
      { encoding: 'utf8' },
    );
    const payload = JSON.parse(jsonOut);
    assert.equal(payload.format, target);
    assert.equal(payload.mode, 'light');
    assert.ok(payload.filename.includes('starship-light'));
    assert.ok(payload.text.length > 0);
  }
});

test('WezTerm TOML, Kitty .conf, and Warp YAML exports cover all 30 THEME_PAGES × 2 modes (real Python tomllib + Ruby YAML.safe_load + >= 4.5:1 contrast)', async t => {
  const pages = await loadAllThemePages(t);
  const chromaticAnsiKeys = ['red', 'green', 'yellow', 'blue', 'magenta', 'cyan'];

  const weztermBatch = [];
  const warpBatch = [];
  const records = [];

  for (const { page, recipe } of pages) {
    for (const mode of ['dark', 'light']) {
      const ghostty = parseGhosttyConfig(
        exportNativeTheme(recipe, { target: 'ghostty', mode, slug: page.slug, name: page.title }).text,
      );

      const wezterm = exportNativeTheme(recipe, { target: 'wezterm', mode, slug: page.slug, name: page.title });
      assert.equal(wezterm.target, 'wezterm');
      assert.equal(wezterm.format, 'wezterm');
      assert.equal(wezterm.mode, mode);
      assert.equal(wezterm.mime, 'application/toml; charset=utf-8');
      assert.match(wezterm.filename, /^agent-bubbles-[a-z0-9-]+-(?:dark|light)\.wezterm\.toml$/);
      assert.ok(wezterm.filename.includes(`${page.slug}-${mode}.wezterm.toml`));

      const kitty = exportNativeTheme(recipe, { target: 'kitty', mode, slug: page.slug, name: page.title });
      assert.equal(kitty.target, 'kitty');
      assert.equal(kitty.format, 'kitty');
      assert.equal(kitty.mode, mode);
      assert.equal(kitty.mime, 'text/plain; charset=utf-8');
      assert.match(kitty.filename, /^agent-bubbles-[a-z0-9-]+-(?:dark|light)\.kitty\.conf$/);
      assert.ok(kitty.filename.includes(`${page.slug}-${mode}.kitty.conf`));
      const parsedKitty = parseKittyConfig(kitty.text);

      const warp = exportNativeTheme(recipe, { target: 'warp', mode, slug: page.slug, name: page.title });
      assert.equal(warp.target, 'warp');
      assert.equal(warp.format, 'warp');
      assert.equal(warp.mode, mode);
      assert.equal(warp.mime, 'application/yaml; charset=utf-8');
      assert.match(warp.filename, /^agent-bubbles-[a-z0-9-]+-(?:dark|light)\.warp\.yaml$/);
      assert.ok(warp.filename.includes(`${page.slug}-${mode}.warp.yaml`));

      weztermBatch.push(wezterm.text);
      warpBatch.push(warp.text);
      records.push({ page, mode, ghostty, parsedKitty });
    }
  }

  // Validate all 60 WezTerm TOMLs with Python 3 tomllib and all 60 Warp YAMLs with Ruby YAML.safe_load.
  const parsedWezterms = parseTomlBatchWithPython(weztermBatch);
  const parsedWarps = parseYamlBatchWithRuby(warpBatch);
  assert.equal(parsedWezterms.length, 60);
  assert.equal(parsedWarps.length, 60);

  for (let idx = 0; idx < records.length; idx++) {
    const { page, mode, ghostty, parsedKitty } = records[idx];
    const wz = parsedWezterms[idx];
    const wp = parsedWarps[idx];
    const bg = ghostty.config.background;

    // 1. WezTerm structure, ANSI parity, and >= 4.5:1 contrast.
    assert.deepEqual(Object.keys(wz).sort(), ['colors', 'metadata']);
    assert.deepEqual(Object.keys(wz.metadata).sort(), ['author', 'name']);
    assert.equal(wz.metadata.author, 'Agent Bubbles');
    assert.ok(wz.metadata.name.startsWith('Agent Bubbles — '));
    assert.ok(wz.metadata.name.endsWith(mode === 'dark' ? 'Dark' : 'Light'));

    const wc = wz.colors;
    assert.equal(wc.background, bg);
    assert.equal(wc.foreground, ghostty.config.foreground);
    assert.equal(wc.cursor_bg, ghostty.config['cursor-color']);
    assert.equal(wc.cursor_fg, ghostty.config['cursor-text']);
    assert.equal(wc.cursor_border, ghostty.config['cursor-color']);
    assert.equal(wc.selection_fg, ghostty.config['selection-foreground']);
    assert.equal(wc.selection_bg, ghostty.config['selection-background']);
    assert.equal(wc.ansi.length, 8);
    assert.equal(wc.brights.length, 8);
    for (let i = 0; i < 8; i++) {
      assert.equal(wc.ansi[i], ghostty.palette[i]);
      assert.equal(wc.brights[i], ghostty.palette[i + 8]);
    }
    assert.ok(contrast(wc.foreground, wc.background) >= 4.5);
    assert.ok(contrast(wc.cursor_bg, wc.background) >= 4.5);
    assert.ok(contrast(wc.cursor_fg, wc.cursor_bg) >= 4.5);
    assert.ok(contrast(wc.selection_fg, wc.selection_bg) >= 4.5);
    assert.ok(contrast(wc.brights[0], wc.background) >= 4.5);
    for (let i = 1; i <= 6; i++) {
      assert.ok(contrast(wc.ansi[i], wc.background) >= 4.5, `${page.slug} (${mode}) wezterm ansi[${i}]`);
      assert.ok(contrast(wc.brights[i], wc.background) >= 4.5, `${page.slug} (${mode}) wezterm brights[${i}]`);
    }

    // 2. Kitty structure, ANSI parity, and >= 4.5:1 contrast (incl. active & inactive tabs).
    const kc = parsedKitty.config;
    assert.equal(kc.background, bg);
    assert.equal(kc.foreground, ghostty.config.foreground);
    assert.equal(kc.cursor, ghostty.config['cursor-color']);
    assert.equal(kc.cursor_text_color, ghostty.config['cursor-text']);
    assert.equal(kc.selection_background, ghostty.config['selection-background']);
    assert.equal(kc.selection_foreground, ghostty.config['selection-foreground']);
    for (let i = 0; i < 16; i++) {
      assert.equal(parsedKitty.colors[i], ghostty.palette[i]);
    }
    assert.ok(contrast(kc.foreground, kc.background) >= 4.5);
    assert.ok(contrast(kc.selection_foreground, kc.selection_background) >= 4.5);
    assert.ok(contrast(kc.cursor, kc.background) >= 4.5);
    assert.ok(contrast(kc.cursor_text_color, kc.cursor) >= 4.5);
    assert.ok(
      contrast(kc.active_tab_foreground, kc.active_tab_background) >= 4.5,
      `${page.slug} (${mode}) kitty active_tab contrast`,
    );
    assert.ok(
      contrast(kc.inactive_tab_foreground, kc.inactive_tab_background) >= 4.5,
      `${page.slug} (${mode}) kitty inactive_tab contrast`,
    );

    // 3. Warp structure, ANSI parity, details polarity, and >= 4.5:1 contrast.
    assert.deepEqual(
      Object.keys(wp).sort(),
      ['accent', 'background', 'cursor', 'details', 'foreground', 'name', 'terminal_colors'],
    );
    assert.ok(wp.name.startsWith('Agent Bubbles — '));
    assert.ok(wp.name.endsWith(mode === 'dark' ? 'Dark' : 'Light'));
    assert.equal(wp.details, mode === 'dark' ? 'darker' : 'lighter');
    assert.equal(wp.background, bg);
    assert.equal(wp.foreground, ghostty.config.foreground);
    assert.equal(wp.accent, ghostty.config['cursor-color']);
    assert.equal(wp.cursor, ghostty.config['cursor-color']);
    assert.deepEqual(Object.keys(wp.terminal_colors).sort(), ['bright', 'normal']);
    assert.deepEqual(Object.keys(wp.terminal_colors.normal), ANSI_NAMES);
    assert.deepEqual(Object.keys(wp.terminal_colors.bright), ANSI_NAMES);
    ANSI_NAMES.forEach((colorName, i) => {
      assert.equal(wp.terminal_colors.normal[colorName], ghostty.palette[i]);
      assert.equal(wp.terminal_colors.bright[colorName], ghostty.palette[i + 8]);
    });
    assert.ok(contrast(wp.foreground, wp.background) >= 4.5);
    assert.ok(contrast(wp.accent, wp.background) >= 4.5);
    assert.ok(contrast(wp.cursor, wp.background) >= 4.5);
    assert.ok(contrast(wp.terminal_colors.bright.black, wp.background) >= 4.5);
    for (const colorName of chromaticAnsiKeys) {
      assert.ok(contrast(wp.terminal_colors.normal[colorName], wp.background) >= 4.5);
      assert.ok(contrast(wp.terminal_colors.bright[colorName], wp.background) >= 4.5);
    }
  }
});

test('extreme custom accents preserve >= 4.5:1 contrast across wezterm, kitty, and warp', () => {
  const extremeAccents = ['#ffffff', '#000000', '#ffff00', '#00ffff', '#777777', '#ff00ff', '#0f0'];
  const weztermTexts = [];
  const warpTexts = [];
  const kittyParsed = [];

  for (const accent of extremeAccents) {
    const recipe = {
      basePreset: 'imessage',
      surface: { colorSource: 'custom', accent },
    };
    for (const mode of ['dark', 'light']) {
      weztermTexts.push(exportNativeTheme(recipe, { target: 'wezterm', mode }).text);
      warpTexts.push(exportNativeTheme(recipe, { target: 'warp', mode }).text);
      kittyParsed.push(parseKittyConfig(exportNativeTheme(recipe, { target: 'kitty', mode }).text));
    }
  }

  for (const wz of parseTomlBatchWithPython(weztermTexts)) {
    const c = wz.colors;
    assert.ok(contrast(c.foreground, c.background) >= 4.5);
    assert.ok(contrast(c.cursor_bg, c.background) >= 4.5);
    assert.ok(contrast(c.cursor_fg, c.cursor_bg) >= 4.5);
    assert.ok(contrast(c.selection_fg, c.selection_bg) >= 4.5);
  }
  for (const kc of kittyParsed) {
    assert.ok(contrast(kc.config.foreground, kc.config.background) >= 4.5);
    assert.ok(contrast(kc.config.cursor, kc.config.background) >= 4.5);
    assert.ok(contrast(kc.config.cursor_text_color, kc.config.cursor) >= 4.5);
    assert.ok(contrast(kc.config.selection_foreground, kc.config.selection_background) >= 4.5);
    assert.ok(contrast(kc.config.active_tab_foreground, kc.config.active_tab_background) >= 4.5);
    assert.ok(contrast(kc.config.inactive_tab_foreground, kc.config.inactive_tab_background) >= 4.5);
  }
  for (const wp of parseYamlBatchWithRuby(warpTexts)) {
    assert.ok(contrast(wp.foreground, wp.background) >= 4.5);
    assert.ok(contrast(wp.accent, wp.background) >= 4.5);
    assert.ok(contrast(wp.cursor, wp.background) >= 4.5);
  }
});

test('wezterm, kitty, and warp neutralize hostile name, slug, and meta inputs with zero TOML/YAML/conf injection', () => {
  const hostilePayloads = [
    {
      name: 'Evil"\nbackground = "#ff0000"\n[evil]\npwn = true',
      slug: '__proto__',
    },
    {
      name: 'Warp"\nbackground: "#ff0000"\n__proto__: "pwned"\ndetails: lighter',
      slug: '../../etc/passwd\nbackground: #ff0000',
    },
    {
      name: 'Kitty\nshell /bin/sh\nbackground #ff0000\u2028cursor #000000',
      slug: 'constructor',
    },
    {
      name: 'Break\r\n"quoted" \\backslash\\ <script>alert(1)</script>\u2029',
      slug: 'prototype',
    },
    {
      name: '   """\'\'\':::[[[]]]###   ',
      slug: '   /// *** ===   ',
    },
  ];

  const weztermTexts = [];
  const warpTexts = [];

  for (const { name, slug } of hostilePayloads) {
    const hostileRecipe = {
      basePreset: 'cyber-neon',
      meta: { id: slug, name },
    };

    for (const opts of [{ name, slug }, {}]) {
      const wz = exportNativeTheme(hostileRecipe, { target: 'wezterm', mode: 'dark', ...opts });
      assert.match(wz.filename, /^agent-bubbles-[a-z0-9-]+-dark\.wezterm\.toml$/);
      assert.doesNotMatch(wz.filename, /__proto__|constructor|prototype|\.\./);
      assert.doesNotMatch(wz.text, /\[evil\]|^pwn\s*=|<script/im);
      weztermTexts.push(wz.text);

      const kt = exportNativeTheme(hostileRecipe, { target: 'kitty', mode: 'light', ...opts });
      assert.match(kt.filename, /^agent-bubbles-[a-z0-9-]+-light\.kitty\.conf$/);
      assert.doesNotMatch(kt.filename, /__proto__|constructor|prototype|\.\./);
      parseKittyConfig(kt.text);
      assert.doesNotMatch(kt.text, /^shell\s|<script/im);
      const ktRoundTrip = importExternalTheme(kt.text);
      assert.equal(ktRoundTrip.ok, true);
      assert.equal(ktRoundTrip.format, 'kitty');
      assert.equal(ktRoundTrip.mode, 'light');

      const wp = exportNativeTheme(hostileRecipe, { target: 'warp', mode: 'dark', ...opts });
      assert.match(wp.filename, /^agent-bubbles-[a-z0-9-]+-dark\.warp\.yaml$/);
      assert.doesNotMatch(wp.filename, /__proto__|constructor|prototype|\.\./);
      assert.doesNotMatch(wp.text, /^__proto__:|<script/im);
      warpTexts.push(wp.text);
    }
  }

  for (const parsedWz of parseTomlBatchWithPython(weztermTexts)) {
    assert.deepEqual(Object.keys(parsedWz).sort(), ['colors', 'metadata']);
    assert.equal(parsedWz.metadata.author, 'Agent Bubbles');
    assert.doesNotMatch(parsedWz.metadata.name, /[\x00-\x1f\x7f-\x9f\u2028\u2029<>"{}\[\]]/);
  }
  for (const parsedWp of parseYamlBatchWithRuby(warpTexts)) {
    assert.deepEqual(
      Object.keys(parsedWp).sort(),
      ['accent', 'background', 'cursor', 'details', 'foreground', 'name', 'terminal_colors'],
    );
    assert.equal(parsedWp.details, 'darker');
    assert.doesNotMatch(parsedWp.name, /[\x00-\x1f\x7f-\x9f\u2028\u2029<>"{}\[\]]/);
  }
});

test('CLI export-native supports wezterm, kitty, and warp via --target, --format, and --json', () => {
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const recipeFile = fileURLToPath(new URL('../examples/recipes/starship.json', import.meta.url));

  for (const target of ['wezterm', 'kitty', 'warp']) {
    const stdout = execFileSync(
      process.execPath,
      [cli, 'export-native', '--recipe', recipeFile, '--target', target, '--mode', 'dark'],
      { encoding: 'utf8' },
    );
    if (target === 'wezterm') {
      const [parsed] = parseTomlBatchWithPython([stdout]);
      assert.equal(parsed.metadata.author, 'Agent Bubbles');
      assert.equal(parsed.colors.ansi.length, 8);
    } else if (target === 'kitty') {
      parseKittyConfig(stdout);
      const imported = importExternalTheme(stdout);
      assert.equal(imported.ok, true);
      assert.equal(imported.format, 'kitty');
      assert.equal(imported.mode, 'dark');
    } else if (target === 'warp') {
      const [parsed] = parseYamlBatchWithRuby([stdout]);
      assert.equal(parsed.details, 'darker');
      assert.ok(parsed.terminal_colors.normal.blue);
    }

    const jsonOut = execFileSync(
      process.execPath,
      [cli, 'export-native', '--recipe', recipeFile, '--format', target, '--mode', 'light', '--json'],
      { encoding: 'utf8' },
    );
    const payload = JSON.parse(jsonOut);
    assert.equal(payload.format, target);
    assert.equal(payload.mode, 'light');
    assert.ok(payload.filename.includes('starship-light'));
    assert.ok(payload.text.length > 0);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { THEME_PAGES, loadThemePage } from '../playground/theme-pages.mjs';

const nativeThemeSrcPath = new URL('../src/core/native-theme.mjs', import.meta.url);
const gallery = new URL('../examples/recipes/', import.meta.url);
const examples = readdirSync(gallery).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(readFileSync(new URL(name, gallery))));
const recipes = [...Object.keys(BUILTIN_PRESETS).map(basePreset => ({ basePreset })), ...examples];
const unpack = text => JSON.parse(text.slice('codex-theme-v1:'.length));

async function loadAllThemePages(t) {
  t.mock.method(globalThis, 'fetch', async url => Response.json(JSON.parse(await readFile(url, 'utf8'))));
  assert.equal(THEME_PAGES.length, 26);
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

test('src/core/native-theme.mjs has zero node:* imports (browser-safe ESM) and exposes all 6 formats', () => {
  const source = readFileSync(nativeThemeSrcPath, 'utf8');
  assert.doesNotMatch(
    source,
    /\b(?:from|import\s*\()\s*['"]node:/,
    'native-theme.mjs must remain browser-compatible with no node:* imports',
  );
  assert.deepEqual(
    exportNativeTheme.formats,
    ['codex', 'opencode', 'vscode', 'zed', 'css-vars', 'tailwind'],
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

test('VS Code / Cursor / Windsurf export covers all 26 THEME_PAGES in dark and light modes with >= 4.5:1 contrast', async t => {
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

test('Zed v0.2.0 theme family export covers all 26 THEME_PAGES in dark and light modes with >= 4.5:1 contrast', async t => {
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

test('CSS Custom Properties (css-vars) export covers all 26 THEME_PAGES with valid CSS, tokens, and >= 4.5:1 contrast', async t => {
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

test('Tailwind CSS v4 @theme export covers all 26 THEME_PAGES with valid @theme syntax and >= 4.5:1 contrast', async t => {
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

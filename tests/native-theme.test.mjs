import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';

const gallery = new URL('../examples/recipes/', import.meta.url);
const examples = readdirSync(gallery).filter(name => name.endsWith('.json'))
  .map(name => JSON.parse(readFileSync(new URL(name, gallery))));
const recipes = [...Object.keys(BUILTIN_PRESETS).map(basePreset => ({ basePreset })), ...examples];
const unpack = text => JSON.parse(text.slice('codex-theme-v1:'.length));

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

test('Codex share lines cover every preset and gallery recipe with both light and dark variants', () => {
  for (const input of recipes) for (const mode of ['light', 'dark']) {
    const { text, filename } = exportNativeTheme(input, { target: 'codex', mode });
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
    const { text, filename } = exportNativeTheme(input, { target: 'opencode', mode });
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

test('native exports map explicit accents and persona colors, with a contrast fallback', () => {
  const accent = (recipe, mode) => unpack(exportNativeTheme(recipe, { mode }).text).theme.accent.toLowerCase();
  assert.equal(accent({ surface: { colorSource: 'custom', accent: '#0ff' } }, 'dark'), '#00ffff');
  assert.equal(accent({ persona: 'claude' }, 'dark'), '#e89578');
  assert.ok(contrast(accent({ surface: { colorSource: 'custom', accent: '#fff' } }, 'light'), '#ffffff') >= 4.5);
  assert.notEqual(accent({ basePreset: 'winter-snow' }), accent({ basePreset: 'sakura-breeze' }));
  assert.equal(unpack(exportNativeTheme({}).text).variant, 'dark');
  assert.equal(unpack(exportNativeTheme({ mode: 'light' }).text).variant, 'light');
});

test('native exports reject unsupported input and never copy private data, labels or local paths', () => {
  for (const options of [{ target: 'constructor' }, { target: 'dsh' }, { mode: 'auto' }, { mode: 'sepia' }]) {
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
  for (const target of ['codex', 'opencode']) {
    const result = exportNativeTheme(recipe, { target });
    assert.doesNotMatch(JSON.stringify(result), /private|example\.org|mascot|wallpaper|modelBindings/);
    assert.deepEqual(exportNativeTheme(recipe, { target }), result);
  }
  assert.deepEqual(recipe, original);
});

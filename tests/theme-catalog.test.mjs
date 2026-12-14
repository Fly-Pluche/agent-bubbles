import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { featuredMixes } from '../playground/featured.mjs';
import { I18N } from '../playground/i18n.mjs';
import { DEVELOPER_CLASSICS, THEME_PAGES, loadThemePage } from '../playground/theme-pages.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { decodeShareRecipe, encodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';

const examples = new URL('../examples/recipes/', import.meta.url);
const covers = new URL('../playground/covers/', import.meta.url);
const CLASSIC_IDS = [
  'harness-focus',
  'catppuccin-mocha',
  'tokyo-night-storm',
  'rose-pine-moon',
  'nord-aurora',
  'gruvbox-warm',
  'dracula-prism',
  'one-dark-pro',
  'solarized-dusk',
  'monokai-pro',
  'everforest-moss',
];

test('the preview catalog preserves Studio order, every base preset, all 11 classics and stable public links', () => {
  assert.equal(THEME_PAGES.length, 31);
  const featured = THEME_PAGES.filter(page => page.featured);
  const classics = THEME_PAGES.filter(page => page.classic);
  const presets = THEME_PAGES.filter(page => page.preset);
  assert.deepEqual(featured.map(page => page.id), featuredMixes.map(mix => mix.id));
  assert.deepEqual(classics.map(page => page.id), CLASSIC_IDS);
  assert.deepEqual(DEVELOPER_CLASSICS.map(item => item.id), CLASSIC_IDS);
  assert.deepEqual(presets.map(page => page.id).sort(), Object.keys(BUILTIN_PRESETS).sort());
  assert.deepEqual(featured.filter(page => page.preset).map(page => page.id), ['qq-chibi', 'paper-journal']);
  assert.equal(new Set(THEME_PAGES.map(page => page.id)).size, THEME_PAGES.length);
  assert.equal(new Set(THEME_PAGES.map(page => page.slug)).size, THEME_PAGES.length);
  const links = Object.fromEntries(THEME_PAGES.map(page => [page.slug, page.id]));
  assert.partialDeepStrictEqual(links, {
    sakura: 'night-sakura-velvet', starlight: 'obsidian-starlight-cyber', focus: 'minimal-focus-composer',
    frost: 'arctic-frost-whale',
    'catppuccin-mocha': 'catppuccin-mocha', 'tokyo-night-storm': 'tokyo-night-storm',
    'rose-pine-moon': 'rose-pine-moon', 'nord-aurora': 'nord-aurora',
    'gruvbox-warm': 'gruvbox-warm', 'dracula-prism': 'dracula-prism',
    'one-dark-pro': 'one-dark-pro', 'solarized-dusk': 'solarized-dusk',
    'monokai-pro': 'monokai-pro', 'everforest-moss': 'everforest-moss',
  });
  for (const page of THEME_PAGES) {
    assert.match(page.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(page.title && page.titleZh && page.description);
    if (!page.classic) {
      for (const [lang, title] of [['en', page.title], ['zh', page.titleZh]]) {
        const labels = page.featured ? I18N[lang].featuredNames : I18N[lang].options;
        assert.equal(title, labels[page.id]);
      }
    } else {
      assert.equal(page.collection, 'classics');
      assert.ok(page.descriptionZh && page.mood && page.moodZh, page.id);
      assert.equal(page.swatches?.length, 4, page.id);
      for (const hex of page.swatches) assert.match(hex, /^#[0-9a-f]{6}$/i, page.id);
      assert.equal(page.cover, `playground/covers/${page.slug}.svg`);
    }
    assert.ok(['dark', 'light'].includes(page.previewMode));
    const featuredMix = featuredMixes.find(mix => mix.id === page.id);
    if (featuredMix) {
      assert.equal(page.previewMode, featuredMix.previewMode);
      assert.equal(page.previewPersona, featuredMix.previewPersona);
    }
  }
});

test('preview, original recipe and Studio remix have the same settings, assets and effects for every theme', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    assert.ok(url.href.startsWith(examples.href));
    return Response.json(JSON.parse(await readFile(url, 'utf8')));
  });
  for (const page of THEME_PAGES) {
    const input = page.preset
      ? { basePreset: page.id, mode: 'auto', status: 'auto', persona: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(await readFile(new URL(page.id + '.json', examples), 'utf8'));
    const expected = normalizeRecipe(input, { strict: true });
    const recipe = await loadThemePage(page);
    assert.deepEqual(recipe, expected, page.id);
    assert.equal(matchModel(page.previewPersona, recipe.mascot.modelBindings, null)?.id, page.previewPersona, page.id);
    const { hash, omitted } = await encodeShareRecipe(recipe);
    assert.deepEqual(omitted, []);
    assert.deepEqual((await decodeShareRecipe(hash)).recipe, expected, page.id);
  }
});

test('market entries have public author metadata, searchable tags and traceable source recipes', async () => {
  const allowed = new Set(['space', 'nature', 'glass', 'neon', 'cozy', 'minimal', 'pixel', 'typing']);
  for (const entry of THEME_PAGES) {
    assert.match(entry.author, /\S/);
    assert.match(entry.authorUrl, /^https:\/\/github\.com\/[a-zA-Z0-9-]+$/);
    assert.equal(new Date(entry.published).toISOString().slice(0, 10), entry.published);
    assert.ok(entry.tags.length && entry.tags.every(tag => allowed.has(tag)), entry.id);
    if (!entry.sourceSlug) continue;
    const parent = THEME_PAGES.find(p => p.slug === entry.sourceSlug);
    assert.ok(parent && parent !== entry, entry.slug);
    const ancestors = new Set([entry.slug]);
    for (let item = parent; item; item = THEME_PAGES.find(p => p.slug === item.sourceSlug)) {
      assert.ok(!ancestors.has(item.slug), entry.slug);
      ancestors.add(item.slug);
    }
    const input = JSON.parse(await readFile(new URL(entry.id + '.json', examples), 'utf8'));
    if (parent.preset) assert.equal(input.basePreset, parent.id);
  }
});

test('all 10 developer-classic catalog entries match recipe metadata, pass strict validation, AA/AAA contrast and ship clean static SVG covers', async () => {
  for (const id of CLASSIC_IDS) {
    const entry = THEME_PAGES.find(page => page.id === id);
    assert.ok(entry && entry.classic, `Missing classic catalog entry: ${id}`);
    const raw = JSON.parse(await readFile(new URL(id + '.json', examples), 'utf8'));

    assert.equal(entry.title, raw.meta.name);
    assert.equal(entry.titleZh, raw.meta.nameZh);
    assert.equal(entry.description, raw.meta.description);
    assert.equal(entry.descriptionZh, raw.meta.descriptionZh);
    assert.equal(entry.author, raw.meta.author);
    assert.equal(entry.authorUrl, raw.meta.authorUrl);
    assert.equal(entry.published, raw.meta.published);
    assert.equal(entry.sourceSlug, raw.meta.sourcePreset);
    assert.equal(entry.previewMode, raw.meta.previewMode);
    assert.equal(entry.previewPersona, raw.meta.previewPersona);
    assert.deepEqual(entry.tags, raw.meta.tags);

    const validated = validateRecipe(raw, { strict: true });
    assert.equal(validated.valid, true, `${id} strict validation failed: ${JSON.stringify(validated.errors)}`);
    assert.deepEqual(validated.errors, []);
    assert.deepEqual(validated.warnings, []);

    const audit = auditRecipeContrast(raw);
    assert.equal(audit.ok, true, `${id} contrast failed: minRatio=${audit.minRatio}`);
    assert.ok(['AA', 'AAA'].includes(audit.grade), `${id} expected AA/AAA, got ${audit.grade}`);

    const svg = await readFile(new URL(`${id}.svg`, covers), 'utf8');
    assert.ok(svg.length > 500 && svg.length < 24_000, `${id}.svg unexpected byte size: ${svg.length}`);
    assert.match(svg, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /viewBox="0 0 1200 630"/);
    const body = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
    assert.doesNotMatch(body, /<script|<foreignObject|\son[a-z]+\s*=|javascript:|https?:\/\//i, `Unsafe SVG content in ${id}.svg`);
  }
});

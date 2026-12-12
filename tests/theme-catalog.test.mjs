import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { featuredMixes } from '../playground/featured.mjs';
import { I18N } from '../playground/i18n.mjs';
import { THEME_PAGES, loadThemePage } from '../playground/theme-pages.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { decodeShareRecipe, encodeShareRecipe } from '../src/core/share.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';

const examples = new URL('../examples/recipes/', import.meta.url);

test('the preview catalog preserves Studio order, every base preset and stable public links', () => {
  const featured = THEME_PAGES.filter(page => page.featured);
  const presets = THEME_PAGES.filter(page => page.preset);
  assert.deepEqual(featured.map(page => page.id), featuredMixes.map(mix => mix.id));
  assert.deepEqual(presets.map(page => page.id).sort(), Object.keys(BUILTIN_PRESETS).sort());
  assert.deepEqual(featured.filter(page => page.preset).map(page => page.id), ['qq-chibi', 'paper-journal']);
  assert.equal(new Set(THEME_PAGES.map(page => page.id)).size, THEME_PAGES.length);
  assert.equal(new Set(THEME_PAGES.map(page => page.slug)).size, THEME_PAGES.length);
  const links = Object.fromEntries(THEME_PAGES.map(page => [page.slug, page.id]));
  assert.partialDeepStrictEqual(links, {
    sakura: 'night-sakura-velvet', starlight: 'obsidian-starlight-cyber', focus: 'minimal-focus-composer',
    frost: 'arctic-frost-whale',
  });
  for (const page of THEME_PAGES) {
    assert.match(page.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(page.title && page.titleZh && page.description);
    for (const [lang, title] of [['en', page.title], ['zh', page.titleZh]]) {
      const labels = page.featured ? I18N[lang].featuredNames : I18N[lang].options;
      assert.equal(title, labels[page.id]);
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

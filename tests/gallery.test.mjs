import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';

const gallery = new URL('../examples/recipes/', import.meta.url);
const recipes = readdirSync(gallery).filter(name => name.endsWith('.json'));
const load = name => JSON.parse(readFileSync(new URL(name, gallery), 'utf8'));

for (const file of recipes) {
  test(`Studio can import and round-trip ${file}`, () => {
    const original = load(file);
    const normalized = normalizeRecipe(original, { strict: true });
    assert.partialDeepStrictEqual(normalized, original);
    assert.deepEqual(normalizeRecipe(JSON.parse(JSON.stringify(normalized)), { strict: true }), normalized);
  });
}

test('documented examples mix their advertised modules', () => {
  const read = id => normalizeRecipe(load(id + '.json'), { strict: true });
  assert.partialDeepStrictEqual(read('cyber-frosted-snow'), {
    basePreset: 'cyber-neon', surface: { opacity: 0.65, blur: 12 }, backdrop: { effect: 'snowfall' },
    typingFx: { effect: 'sparkles' }, ornaments: { tail: 'persona-chibi' },
  });
  assert.partialDeepStrictEqual(read('sakura-glass-caret'), {
    basePreset: 'sakura-breeze', surface: { opacity: 0.75, blur: 10 }, backdrop: { effect: 'sakura-rain' },
    typingFx: { effect: 'sakura-burst', anchor: 'caret' },
  });
  assert.partialDeepStrictEqual(read('minimal-focus-composer'), {
    basePreset: 'imessage', surface: { composer: { shape: 'pill', radius: 32, minHeight: 64, focusGlow: 0.55 } },
    mascot: { bindMode: 'single', singlePersona: 'claude' }, policy: { assistantRestraint: 'strict' },
  });
  const retro = read('retro-arcade-pop');
  assert.partialDeepStrictEqual(retro, {
    basePreset: 'pixel-retro', backdrop: { effect: 'starlight' }, typingFx: { effect: 'pixel-pop' },
  });
  assert.equal(matchModel('arcade-mage', retro.mascot.modelBindings).id, 'qwen');
  assert.equal(matchModel('arcade-pilot', retro.mascot.modelBindings).id, 'grok');
});

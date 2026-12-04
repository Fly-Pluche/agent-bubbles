import test from 'node:test';
import assert from 'node:assert/strict';
import { matchModel, modelPattern } from '../src/modules/mascot/matcher.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';

test('model regex validation rejects oversized and ambiguous repetition in every supported input format', () => {
  const unsafe = { name: 'TypeError', message: 'Unsafe or overly complex model match regex' };
  for (const source of ['(a+)+', '(.*a){2,}', '([a-z]+)*', '(?:foo|foobar)+', '((?:ab*)c)+', 'a'.repeat(121)]) {
    for (const rule of [new RegExp(source), { regex: source }, '/' + source + '/i']) {
      assert.throws(() => modelPattern(rule), unsafe);
    }
  }
  assert.doesNotThrow(() => modelPattern('a'.repeat(120)));
  assert.throws(() => modelPattern('a'.repeat(121)), unsafe);
  assert.ok(modelPattern('/^(?:qw|qwq)-[0-9]+$/i').test('QWQ-123'));
  assert.ok(modelPattern({ regex: String.raw`^m\(v[+*]{2}\)$` }).test('m(v+*)'));
  assert.ok(modelPattern(/^(ab)+$/).test('abab'));
  assert.throws(() => modelPattern({ regex: '(one|two)'.repeat(6) }), unsafe);
});

test('long host text can still match literal aliases while custom regexes apply only to model labels', () => {
  const bindings = [{ id: 'first', match: ['/marker$/i'] }, { id: 'second', match: ['marker'] }];
  assert.equal(matchModel('marker', bindings).id, 'first');
  assert.equal(matchModel('many metrics '.repeat(25) + 'marker', bindings).id, 'second');
});

test('binding limits apply to both array and object recipes and preserve exact boundary values', () => {
  const bindings = Array.from({ length: 32 }, (_, i) => ({
    id: 'model' + i, match: Array.from({ length: 16 }, (_, n) => 'keyword' + n),
  }));
  for (const map of [rules => rules, rules => Object.fromEntries(rules.map(rule => [rule.id, rule]))]) {
    const normalize = rules => normalizeRecipe({ mascot: { modelBindings: map(rules) } }, { strict: true });
    const result = normalize(bindings);
    assert.equal(result.mascot.modelBindings.length, 32);
    assert.equal(result.mascot.modelBindings[31].match.length, 16);
    assert.throws(() => normalize([...bindings, { id: 'extra' }]), /at most 32 model bindings/);
    assert.throws(() => normalize([{ id: 'many', match: Array(17).fill('keyword') }]), /at most 16 match patterns/);
    assert.throws(() => normalize([{ id: 'complex', match: [{ regex: '(a+)+' }] }]), /Unsafe or overly complex/);
  }
});

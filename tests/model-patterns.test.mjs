import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_MODEL_BINDINGS,
  EXTRA_MODEL_BINDINGS,
  matchModel,
  modelPattern,
} from '../src/modules/mascot/matcher.mjs';
import { PERSONAS, getPersona, listPersonas } from '../src/personas/assets.mjs';
import { auditRecipeContrast, contrastRatio } from '../src/core/contrast.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';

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

test('2025-2026 flagship built-in models resolve cleanly across OpenAI, Anthropic, Google, and DeepSeek', () => {
  assert.deepEqual(Object.keys(PERSONAS), ['gemini', 'claude', 'chatgpt', 'deepseek']);
  assert.equal(listPersonas().length, 4);
  assert.equal(BUILTIN_MODEL_BINDINGS.length, 4);
  assert.equal(getPersona('chatgpt')?.id, 'chatgpt');

  const cases = {
    chatgpt: [
      'gpt-5', 'GPT-5', 'gpt-5.2-codex', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini',
      'o1', 'o1-pro', 'o3', 'o3-mini', 'o3-pro', 'o4-mini', 'o4-mini-high',
      'codex', 'openai', 'OpenAI / GPT-5', 'chatgpt',
    ],
    claude: [
      'claude', 'claude-4', 'claude-sonnet-4', 'claude-opus-4', 'Claude 4 Sonnet',
      'Claude Opus 4', 'Sonnet 4', 'Opus 4', 'haiku', 'anthropic', 'claude-code', 'claude_code',
    ],
    gemini: [
      'gemini', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-3', 'gemini-4-neon',
      'Gemini 4', 'antigravity', 'gemma', 'gemma-3-27b', 'vertex', 'Vertex AI',
    ],
    deepseek: [
      'deepseek', 'deep-seek', 'deep seek', 'deep_seek', 'deepseek-r1', 'deepseek-v3',
      'DeepSeek R1', 'DeepSeek V3', 'r1', 'v3', 'ds',
    ],
  };

  for (const [expected, labels] of Object.entries(cases)) {
    for (const label of labels) {
      assert.equal(matchModel(label, [], null)?.id, expected, `Expected "${label}" -> ${expected}`);
    }
  }
});

test('EXTRA_MODEL_BINDINGS covers 2025-2026 Qwen, Grok, Kimi, Mistral, Llama, Perplexity, and Copilot models', () => {
  const expectedIds = ['qwen', 'grok', 'kimi', 'mistral', 'llama', 'perplexity', 'copilot'];
  assert.deepEqual(EXTRA_MODEL_BINDINGS.map(entry => entry.id), expectedIds);

  const cases = {
    qwen: ['qwen', 'Qwen3', 'qwen3-coder', 'qwen2.5', 'qwen2.5-72b', '通义千问', 'qwq'],
    grok: ['grok', 'Grok 3', 'grok-3', 'grok-4', 'Grok 4', 'xai', 'x-ai'],
    kimi: ['kimi', 'kimi-k2', 'Kimi K2', 'k2', 'moonshot', '月之暗面'],
    mistral: ['mistral', 'mistral-large', 'codestral', 'devstral', 'pixtral', 'le-chat', 'Le Chat', 'le_chat'],
    llama: ['llama', 'llama-4-maverick', 'llama-4-scout', 'meta-ai', 'Meta AI', 'meta_ai'],
    perplexity: ['perplexity', 'perplexity-sonar', 'sonar', 'sonar-pro'],
    copilot: ['copilot', 'microsoft-copilot', 'Microsoft Copilot'],
  };

  for (const [expected, labels] of Object.entries(cases)) {
    for (const label of labels) {
      assert.equal(
        matchModel(label, EXTRA_MODEL_BINDINGS, null)?.id,
        expected,
        `Expected "${label}" with EXTRA_MODEL_BINDINGS -> ${expected}`,
      );
    }
  }

  // Extra bindings stay strictly opt-in when omitted from matchModel().
  for (const optInLabel of ['qwen3-coder', 'grok-4', 'kimi-k2', 'codestral', 'devstral', 'llama-4-maverick', 'perplexity-sonar', 'copilot']) {
    assert.equal(matchModel(optInLabel, [], null), null, `Opt-in "${optInLabel}" must not match without EXTRA_MODEL_BINDINGS`);
  }
});

test('adversarial disambiguation preserves provider precedence, strict boundaries, and long transcript safety', () => {
  // Explicit provider ALWAYS wins over aliases (with and without EXTRA_MODEL_BINDINGS).
  const precedence = [
    ['Claude v3', [], 'claude'],
    ['Claude 4', [], 'claude'],
    ['Claude R1', [], 'claude'],
    ['Gemini 3', [], 'gemini'],
    ['Gemini 4', [], 'gemini'],
    ['Gemini R1', [], 'gemini'],
    ['Qwen3', EXTRA_MODEL_BINDINGS, 'qwen'],
    ['Qwen3 v3', EXTRA_MODEL_BINDINGS, 'qwen'],
    ['Grok 3', EXTRA_MODEL_BINDINGS, 'grok'],
    ['Grok 4', EXTRA_MODEL_BINDINGS, 'grok'],
    ['Llama 4', EXTRA_MODEL_BINDINGS, 'llama'],
    ['Llama 4 Maverick', EXTRA_MODEL_BINDINGS, 'llama'],
    ['Perplexity Sonar R1', EXTRA_MODEL_BINDINGS, 'perplexity'],
    ['Mistral v3', EXTRA_MODEL_BINDINGS, 'mistral'],
    ['DeepSeek o3', EXTRA_MODEL_BINDINGS, 'deepseek'],
    ['grok2', EXTRA_MODEL_BINDINGS, 'grok'],
    ['deepseek2', EXTRA_MODEL_BINDINGS, 'deepseek'],
    ['Claude 4 vs DeepSeek R1', EXTRA_MODEL_BINDINGS, 'claude'],
    ['DeepSeek R1 vs Claude 4', EXTRA_MODEL_BINDINGS, 'deepseek'],
  ];

  for (const [label, bindings, expected] of precedence) {
    assert.equal(matchModel(label, bindings, null)?.id, expected, `Disambiguation failed for "${label}"`);
  }

  // Boundary safety: never false-match o1/o3/o4/r1/v3/k2/sonar inside unrelated tokens or larger numbers.
  const nonMatchesBuiltIn = [
    'Qwen3', 'Grok 3', 'Grok 4', 'Llama 4', 'o10', 'o30', 'o40',
    'foo3', 'bar4', 'video3', 'neo4j', 'r12', 'r100', 'v30', 'tier1', 'dev3', 'words',
  ];
  for (const label of nonMatchesBuiltIn) {
    assert.equal(matchModel(label, [], null), null, `Unexpected built-in match for "${label}"`);
  }

  const nonMatchesExtra = ['k20', 'ark2', 'book2', 'sonarqube', 'personal', 'o30', 'o40', 'r100', 'v32'];
  for (const label of nonMatchesExtra) {
    assert.equal(matchModel(label, EXTRA_MODEL_BINDINGS, null), null, `Unexpected extra match for "${label}"`);
  }

  // Long transcripts (> 256 chars) preserve literal keyword matching while skipping regex rules.
  const padding = 'session telemetry transcript '.repeat(12);
  assert.ok(padding.length > 256);
  assert.equal(matchModel(padding + 'gpt-5', [], null)?.id, 'chatgpt');
  assert.equal(matchModel(padding + 'o4-mini', [], null)?.id, 'chatgpt');
  assert.equal(matchModel(padding + 'claude-opus-4', [], null)?.id, 'claude');
  assert.equal(matchModel(padding + 'Claude v3', [], null)?.id, 'claude');
  assert.equal(matchModel(padding + 'gemini-2.5-pro', [], null)?.id, 'gemini');
  assert.equal(matchModel(padding + 'deepseek-r1', [], null)?.id, 'deepseek');
  assert.equal(matchModel(padding + 'codestral', EXTRA_MODEL_BINDINGS, null)?.id, 'mistral');
  assert.equal(matchModel(padding + 'perplexity-sonar', EXTRA_MODEL_BINDINGS, null)?.id, 'perplexity');

  const regexOnly = [{ id: 'custom-rx', match: ['/canary-[0-9]+$/i'] }];
  assert.equal(matchModel('canary-42', regexOnly, null)?.id, 'custom-rx');
  assert.equal(matchModel(padding + 'canary-42', regexOnly, null), null);
});

test('all EXTRA_MODEL_BINDINGS accents meet WCAG 2.1 AA contrast (>= 4.5:1) on light and dark chat surfaces', () => {
  const newBindingIds = new Set(['mistral', 'llama', 'perplexity', 'copilot']);

  for (const binding of EXTRA_MODEL_BINDINGS) {
    const lightRatio = contrastRatio(binding.accent, '#ffffff');
    const darkRatio = contrastRatio(binding.accentDark, '#262937');
    assert.ok(lightRatio >= 4.5, `${binding.id} light accent ${binding.accent} ratio ${lightRatio.toFixed(2)} < 4.5`);
    assert.ok(darkRatio >= 4.5, `${binding.id} dark accent ${binding.accentDark} ratio ${darkRatio.toFixed(2)} < 4.5`);

    const audit = auditRecipeContrast(
      {
        basePreset: 'imessage',
        persona: binding.id,
        mascot: { nameplate: 'pill', modelBindings: [binding] },
      },
      { mode: 'both' },
    );
    assert.equal(audit.ok, true, `${binding.id} failed imessage contrast audit: minRatio=${audit.minRatio.toFixed(2)}`);
    assert.ok(['AA', 'AAA'].includes(audit.grade), `${binding.id} expected AA/AAA, got ${audit.grade}`);

    if (newBindingIds.has(binding.id)) {
      for (const [presetId, preset] of Object.entries(BUILTIN_PRESETS)) {
        const presetAudit = auditRecipeContrast(
          {
            ...preset,
            persona: binding.id,
            mascot: { ...(preset.mascot || {}), modelBindings: [binding] },
          },
          { mode: 'both' },
        );
        assert.equal(
          presetAudit.ok,
          true,
          `${binding.id} failed ${presetId} contrast audit: minRatio=${presetAudit.minRatio.toFixed(2)}`,
        );
      }
    }
  }
});

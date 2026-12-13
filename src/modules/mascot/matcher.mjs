import { PERSONAS } from '../../personas/assets.mjs';

export const BUILTIN_MODEL_BINDINGS = Object.freeze(Object.values(PERSONAS).map(persona => Object.freeze({
  ...persona, character: persona.id,
  match: persona.harnesses,
})));

export const EXTRA_MODEL_BINDINGS = Object.freeze([
  { id: 'qwen', name: 'Qwen', character: 'qwen', match: ['qwen', 'qwen3', 'qwen2.5', '通义千问', 'qwq'], accent: '#7764cf', accentDark: '#b9a9ff' },
  { id: 'grok', name: 'Grok', character: 'grok', match: ['grok', 'grok-3', 'grok-4', 'xai', 'x-ai'], accent: '#43566d', accentDark: '#b7c8dc' },
  { id: 'kimi', name: 'Kimi', character: 'kimi', match: ['kimi', 'kimi-k2', 'k2', 'moonshot', '月之暗面'], accent: '#3479ab', accentDark: '#87c6fb' },
  { id: 'mistral', name: 'Mistral', character: 'mistral', match: ['mistral', 'codestral', 'devstral', 'pixtral', 'le-chat', 'le chat'], accent: '#b84b14', accentDark: '#ff9b5e' },
  { id: 'llama', name: 'Llama', character: 'llama', match: ['llama', 'meta-ai', 'meta ai'], accent: '#1d63c4', accentDark: '#7eb6ff' },
  { id: 'perplexity', name: 'Perplexity', character: 'perplexity', match: ['perplexity', 'sonar'], accent: '#11757c', accentDark: '#45c5ce' },
  { id: 'copilot', name: 'Copilot', character: 'copilot', match: ['copilot', 'microsoft-copilot'], accent: '#4a55c6', accentDark: '#9fa8ff' },
].map(entry => Object.freeze({ ...entry, match: Object.freeze(entry.match) })));

export function validModelId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(id) &&
    !['__proto__', 'constructor', 'prototype'].includes(id);
}

const maxPatternLength = 120;
const unsafePattern = () => new TypeError('Unsafe or overly complex model match regex');

// Community rules are short model aliases. Inspect structure before handing them
// to the JS engine, treating classes and escaped punctuation as single atoms.
function checkedRegex(source, flags) {
  if (source.length > maxPatternLength || typeof flags !== 'string' || !/^[dgimsuy]*$/.test(flags)) throw unsafePattern();
  let openRepeats = 0;
  let finiteChoices = 1;
  const groups = [];
  let characterClass = false;
  let lastGroup = null;
  for (let i = 0; i < source.length; i++) {
    const token = source[i];
    if (token === '\\') {
      const escape = source[++i];
      if (!characterClass && /[1-9k]/.test(escape ?? '')) throw unsafePattern(); // backreferences
      lastGroup = null;
    } else if (characterClass) {
      if (token === ']') characterClass = false;
    } else if (token === '[') {
      characterClass = true;
      lastGroup = null;
    } else if (token === '(') {
      if (source.startsWith('(?:', i)) i += 2;
      else if (source[i + 1] === '?') throw unsafePattern();
      groups.push({ branchesOrRepeats: false, alternatives: 1 });
      lastGroup = null;
    } else if (token === ')') {
      lastGroup = groups.pop();
      // Several individually small alternative groups can multiply the number
      // of backtracking paths even when none of the groups has a quantifier.
      finiteChoices *= lastGroup?.alternatives ?? 1;
      if (finiteChoices > 32) throw unsafePattern();
      if (groups.length && lastGroup?.branchesOrRepeats) groups.at(-1).branchesOrRepeats = true;
    } else if (token === '|') {
      if (groups.length) {
        groups.at(-1).branchesOrRepeats = true;
        groups.at(-1).alternatives++;
      }
      lastGroup = null;
    } else {
      const range = token === '{' && /^\{(\d+)(?:,(\d*))?\}/.exec(source.slice(i));
      if ('*+?'.includes(token) || range) {
        if (lastGroup?.branchesOrRepeats) throw unsafePattern();
        if (groups.length) groups.at(-1).branchesOrRepeats = true;
        if (token === '*' || token === '+' || range?.[2] === '') openRepeats++;
        else if (token === '?') finiteChoices *= 2;
        if (range) {
          if (Number(range[1]) > 120 || Number(range[2]) > 120) throw unsafePattern();
          if (range[2]) finiteChoices *= Number(range[2]) - Number(range[1]) + 1;
          i += range[0].length - 1;
        }
        if (openRepeats > 2 || finiteChoices > 32) throw unsafePattern();
        if (source[i + 1] === '?') i++; // lazy modifier on this quantifier
      }
      lastGroup = null;
    }
  }
  return new RegExp(source, flags);
}

// Keywords match model/version boundaries (e.g. Qwen3), never the tail of an unrelated word.
function modelPattern(rule) {
  if (rule instanceof RegExp) return checkedRegex(rule.source, rule.flags);
  if (typeof rule === 'object' && rule && typeof rule.regex === 'string') {
    return checkedRegex(rule.regex, rule.flags ?? 'i');
  }
  if (typeof rule !== 'string' || !rule.trim()) throw new TypeError('Expected a model keyword or regular expression');
  if (rule.startsWith('/')) {
    const end = rule.lastIndexOf('/');
    if (end < 2) throw new TypeError('Invalid model regular expression');
    return checkedRegex(rule.slice(1, end), rule.slice(end + 1));
  }
  if (rule.length > maxPatternLength) throw unsafePattern();
  const trimmed = rule.trim();
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const trailing = /[0-9]$/.test(trimmed) ? '(?=$|[^a-z0-9])' : '(?=$|[^a-z])';
  return new RegExp('(?:^|[^a-z0-9])' + escaped + trailing, 'i');
}

function modelEntries(bindings) {
  if (Array.isArray(bindings)) return bindings;
  return Object.entries(bindings || {}).map(([id, rule]) => ({ ...rule, id }));
}

/** Resolve an explicit provider first, so "Claude v3" never becomes the DeepSeek v3 alias. */
export function matchModel(label, bindings = [], fallback = 'gemini') {
  const input = String(label ?? '').trim();
  const normalized = input.replaceAll('_', '-');
  const matches = pattern => pattern.test(input) || (input !== normalized && pattern.test(normalized));
  const extras = modelEntries(bindings).filter(rule => validModelId(rule?.id));
  const models = new Map(BUILTIN_MODEL_BINDINGS.map(rule => [rule.id, rule]));
  for (const rule of extras) {
    const base = models.get(rule.id) || EXTRA_MODEL_BINDINGS.find(m => m.id === rule.id);
    models.set(rule.id, { name: rule.id, character: rule.id, accent: '#5b6cff', accentDark: '#8fa3ff', ...base, ...rule });
  }
  const entries = [...new Set([...extras.map(m => m.id), ...models.keys()])].map(id => models.get(id));
  const exact = entries.find(m => m.id.toLowerCase() === input.toLowerCase());
  if (exact) return exact;
  let provider = null;
  let first = Infinity;
  for (const model of entries) {
    const pattern = modelPattern(model.id);
    const position = (pattern.exec(input) || pattern.exec(normalized))?.index;
    if (position < first) {
      provider = model;
      first = position;
    }
  }
  if (provider) return provider;
  for (const model of entries) {
    const rules = Array.isArray(model.match) ? model.match : model.match ? [model.match] : [];
    for (const rule of rules) {
      // Host metrics sometimes contain entire turns. Keep keyword detection
      // available there, and run community regexes only against model-size labels.
      if (input.length > 256 && (typeof rule !== 'string' || rule.startsWith('/'))) continue;
      try { if (matches(modelPattern(rule))) return model; } catch { /* Invalid live rules are ignored. */ }
    }
  }
  return models.get(fallback) ?? null;
}

export { modelPattern, modelEntries };

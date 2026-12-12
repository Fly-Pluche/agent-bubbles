import { normalizeRecipe } from './recipe.mjs';
import { modelEntries } from '../modules/mascot/matcher.mjs';

export const RECIPE_DIFF_LAYERS = Object.freeze([
  'core',
  'surface',
  'backdrop',
  'typingFx',
  'ornaments',
  'mascot',
  'models',
  'policy',
]);

const LAYER_RANK = Object.freeze(
  Object.fromEntries(RECIPE_DIFF_LAYERS.map((layer, index) => [layer, index])),
);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ROOT_SCALARS = new Set(['basePreset', 'mode', 'persona', 'status', 'schemaVersion']);
const SURFACE_ROLES = new Set(['user', 'assistant', 'composer']);
const MODEL_FIELDS = new Set(['name', 'character', 'accent', 'accentDark', 'match', 'avatars']);
const VALID_KINDS = new Set(['added', 'removed', 'changed']);
const FLAT_SECTIONS = new Set(['backdrop', 'typingFx', 'ornaments', 'policy']);
const IDENT_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;
const MAX_PATH_LENGTH = 256;
const MAX_PATH_SEGMENTS = 12;
const MAX_VALUE_DEPTH = 16;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function compareCodePoints(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function formatSegment(parent, key) {
  const safe = IDENT_SEGMENT_RE.test(key) ? key : `[${JSON.stringify(key)}]`;
  if (!parent) return safe;
  return IDENT_SEGMENT_RE.test(key) ? `${parent}.${key}` : `${parent}${safe}`;
}

function assertSafeKey(key, context) {
  if (typeof key !== 'string' || !key || DANGEROUS_KEYS.has(key)) {
    throw new TypeError(`Forbidden prototype-pollution key "${String(key)}" in ${context}.`);
  }
}

function assertSafeValue(value, seen = new Set(), depth = 0) {
  if (depth > MAX_VALUE_DEPTH) {
    throw new TypeError(`Diff value exceeds maximum nesting depth of ${MAX_VALUE_DEPTH}.`);
  }
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) {
    throw new TypeError('Circular reference detected in diff value.');
  }
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) assertSafeValue(item, seen, depth + 1);
  } else {
    for (const key of Object.getOwnPropertyNames(value)) {
      if (DANGEROUS_KEYS.has(key)) {
        throw new TypeError(`Forbidden prototype-pollution key "${key}" in diff value.`);
      }
      assertSafeValue(value[key], seen, depth + 1);
    }
  }
  seen.delete(value);
}

function parseDiffPath(path) {
  if (typeof path !== 'string' || !path || path.length > MAX_PATH_LENGTH) {
    throw new TypeError('Expected a non-empty diff path string.');
  }
  const segments = [];
  let i = 0;
  const len = path.length;

  while (i < len) {
    if (segments.length >= MAX_PATH_SEGMENTS) {
      throw new TypeError(`Diff path exceeds maximum depth of ${MAX_PATH_SEGMENTS}: "${path}".`);
    }
    const ch = path[i];
    if (ch === '.') {
      if (segments.length === 0 || i + 1 >= len) {
        throw new TypeError(`Malformed diff path "${path}".`);
      }
      i += 1;
      const start = i;
      while (i < len && path[i] !== '.' && path[i] !== '[') i += 1;
      const seg = path.slice(start, i);
      if (!seg || !IDENT_SEGMENT_RE.test(seg)) {
        throw new TypeError(`Invalid segment "${seg}" in diff path "${path}".`);
      }
      assertSafeKey(seg, `diff path "${path}"`);
      segments.push(seg);
    } else if (ch === '[') {
      const quote = path[i + 1];
      if (quote !== '"' && quote !== "'") {
        throw new TypeError(`Expected quoted bracket segment in diff path "${path}".`);
      }
      i += 2;
      let decoded = '';
      let closed = false;
      while (i < len) {
        const cur = path[i];
        if (cur === '\\') {
          if (i + 1 >= len) throw new TypeError(`Unterminated escape in diff path "${path}".`);
          decoded += path[i + 1];
          i += 2;
          continue;
        }
        if (cur === quote) {
          i += 1;
          closed = true;
          break;
        }
        decoded += cur;
        i += 1;
      }
      if (!closed || path[i] !== ']') {
        throw new TypeError(`Malformed bracket segment in diff path "${path}".`);
      }
      i += 1;
      assertSafeKey(decoded, `diff path "${path}"`);
      segments.push(decoded);
    } else if (segments.length === 0) {
      const start = i;
      while (i < len && path[i] !== '.' && path[i] !== '[') i += 1;
      const seg = path.slice(start, i);
      if (!seg || !IDENT_SEGMENT_RE.test(seg)) {
        throw new TypeError(`Invalid leading segment "${seg}" in diff path "${path}".`);
      }
      assertSafeKey(seg, `diff path "${path}"`);
      segments.push(seg);
    } else {
      throw new TypeError(`Unexpected character "${ch}" in diff path "${path}".`);
    }
  }

  if (segments.length === 0) {
    throw new TypeError(`Empty diff path "${path}".`);
  }
  return segments;
}

function layerForSegments(segments) {
  const [root, second] = segments;
  if (root === 'surface') return 'surface';
  if (root === 'backdrop') return 'backdrop';
  if (root === 'typingFx') return 'typingFx';
  if (root === 'ornaments') return 'ornaments';
  if (root === 'policy') return 'policy';
  if (root === 'models') return 'models';
  if (root === 'mascot') return second === 'modelBindings' ? 'models' : 'mascot';
  if (ROOT_SCALARS.has(root)) return 'core';
  return null;
}

function prepareRecipeInput(input) {
  if (!isPlainObject(input)) return input;
  const out = {};
  for (const key of Object.keys(input)) {
    if (key === '$schema' || key === 'meta' || key === 'models' || DANGEROUS_KEYS.has(key)) continue;
    out[key] = key === 'recipe' && isPlainObject(input[key]) ? prepareRecipeInput(input[key]) : input[key];
  }
  if (input.models !== undefined) {
    const existingMascot = isPlainObject(out.mascot) ? out.mascot : {};
    if (existingMascot.modelBindings === undefined && out.modelBindings === undefined) {
      out.mascot = { ...existingMascot, modelBindings: modelEntries(input.models) };
    }
  }
  return out;
}

function cleanEmptyAvatarMaps(recipe) {
  const avatars = recipe.mascot?.customAvatars;
  if (isPlainObject(avatars)) {
    for (const id of Object.keys(avatars)) {
      if (isPlainObject(avatars[id]) && Object.keys(avatars[id]).length === 0) {
        delete avatars[id];
      }
    }
  }
  const bindings = recipe.mascot?.modelBindings;
  if (Array.isArray(bindings)) {
    for (const binding of bindings) {
      if (isPlainObject(binding?.avatars) && Object.keys(binding.avatars).length === 0) {
        delete binding.avatars;
      }
    }
  }
  return recipe;
}

function normalizeForDiff(input, { strict = false } = {}) {
  const normalized = normalizeRecipe(prepareRecipeInput(input), { strict });
  return cleanEmptyAvatarMaps(normalized);
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const aKeys = Object.keys(a).sort(compareCodePoints);
  const bKeys = Object.keys(b).sort(compareCodePoints);
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i += 1) {
    const key = aKeys[i];
    if (key !== bKeys[i] || !deepEqual(a[key], b[key])) return false;
  }
  return true;
}

function cloneValue(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function pushLeafDiff(changes, path, layer, hasBefore, beforeVal, hasAfter, afterVal) {
  if (!hasBefore && hasAfter) {
    changes.push({ path, layer, kind: 'added', before: undefined, after: cloneValue(afterVal) });
  } else if (hasBefore && !hasAfter) {
    changes.push({ path, layer, kind: 'removed', before: cloneValue(beforeVal), after: undefined });
  } else if (hasBefore && hasAfter && !deepEqual(beforeVal, afterVal)) {
    changes.push({ path, layer, kind: 'changed', before: cloneValue(beforeVal), after: cloneValue(afterVal) });
  }
}

function diffFlatRecord(changes, prefix, layer, beforeObj, afterObj, excludeKeys = null) {
  const keys = new Set([
    ...Object.keys(beforeObj || {}),
    ...Object.keys(afterObj || {}),
  ]);
  for (const key of [...keys].sort(compareCodePoints)) {
    if (DANGEROUS_KEYS.has(key) || excludeKeys?.has(key)) continue;
    const hasBefore = Object.prototype.hasOwnProperty.call(beforeObj || {}, key);
    const hasAfter = Object.prototype.hasOwnProperty.call(afterObj || {}, key);
    pushLeafDiff(
      changes,
      formatSegment(prefix, key),
      layer,
      hasBefore,
      hasBefore ? beforeObj[key] : undefined,
      hasAfter,
      hasAfter ? afterObj[key] : undefined,
    );
  }
}

function diffAvatarTable(changes, prefix, layer, beforeTable, afterTable) {
  const ids = new Set([
    ...Object.keys(beforeTable || {}),
    ...Object.keys(afterTable || {}),
  ]);
  for (const id of [...ids].sort(compareCodePoints)) {
    if (DANGEROUS_KEYS.has(id)) continue;
    const beforeSlots = isPlainObject(beforeTable?.[id]) ? beforeTable[id] : {};
    const afterSlots = isPlainObject(afterTable?.[id]) ? afterTable[id] : {};
    diffFlatRecord(changes, formatSegment(prefix, id), layer, beforeSlots, afterSlots);
  }
}

function diffModelBindings(changes, beforeBindings, afterBindings) {
  const beforeMap = new Map();
  const afterMap = new Map();
  for (const binding of beforeBindings || []) {
    if (binding?.id && !DANGEROUS_KEYS.has(binding.id)) beforeMap.set(binding.id, binding);
  }
  for (const binding of afterBindings || []) {
    if (binding?.id && !DANGEROUS_KEYS.has(binding.id)) afterMap.set(binding.id, binding);
  }

  const ids = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort(compareCodePoints);
  for (const id of ids) {
    const modelPath = formatSegment('models', id);
    const hasBefore = beforeMap.has(id);
    const hasAfter = afterMap.has(id);

    if (!hasBefore && hasAfter) {
      changes.push({
        path: modelPath,
        layer: 'models',
        kind: 'added',
        before: undefined,
        after: cloneValue(afterMap.get(id)),
      });
      continue;
    }
    if (hasBefore && !hasAfter) {
      changes.push({
        path: modelPath,
        layer: 'models',
        kind: 'removed',
        before: cloneValue(beforeMap.get(id)),
        after: undefined,
      });
      continue;
    }

    const b = beforeMap.get(id);
    const a = afterMap.get(id);
    for (const field of ['accent', 'accentDark', 'character', 'match', 'name']) {
      const bHas = Object.prototype.hasOwnProperty.call(b, field);
      const aHas = Object.prototype.hasOwnProperty.call(a, field);
      pushLeafDiff(
        changes,
        formatSegment(modelPath, field),
        'models',
        bHas,
        bHas ? b[field] : undefined,
        aHas,
        aHas ? a[field] : undefined,
      );
    }

    const bAvatars = isPlainObject(b.avatars) ? b.avatars : {};
    const aAvatars = isPlainObject(a.avatars) ? a.avatars : {};
    diffFlatRecord(changes, formatSegment(modelPath, 'avatars'), 'models', bAvatars, aAvatars);
  }
}

/**
 * Compute a deterministic, leaf-level structural diff between two Agent Bubbles
 * recipes after normalizing both inputs via `normalizeRecipe`.
 */
export function diffRecipes(before, after, options = {}) {
  const { strict = false, layers = null } = options || {};
  const beforeNorm = normalizeForDiff(before, { strict });
  const afterNorm = normalizeForDiff(after, { strict });

  const changes = [];

  // 1. Core top-level recipe fields
  for (const key of ['basePreset', 'mode', 'persona', 'status']) {
    pushLeafDiff(changes, key, 'core', true, beforeNorm[key], true, afterNorm[key]);
  }

  // 2. Surface layer (base keys + per-role overrides)
  diffFlatRecord(changes, 'surface', 'surface', beforeNorm.surface, afterNorm.surface, SURFACE_ROLES);
  for (const role of ['assistant', 'composer', 'user']) {
    diffFlatRecord(
      changes,
      formatSegment('surface', role),
      'surface',
      beforeNorm.surface[role],
      afterNorm.surface[role],
    );
  }

  // 3. Backdrop, typingFx, ornaments, policy
  for (const section of ['backdrop', 'typingFx', 'ornaments', 'policy']) {
    diffFlatRecord(changes, section, section, beforeNorm[section], afterNorm[section]);
  }

  // 4. Mascot layer (scalar fields + customAvatars)
  diffFlatRecord(
    changes,
    'mascot',
    'mascot',
    beforeNorm.mascot,
    afterNorm.mascot,
    new Set(['customAvatars', 'modelBindings']),
  );
  diffAvatarTable(
    changes,
    'mascot.customAvatars',
    'mascot',
    beforeNorm.mascot.customAvatars,
    afterNorm.mascot.customAvatars,
  );

  // 5. Custom model routing bindings (`models` layer)
  diffModelBindings(changes, beforeNorm.mascot.modelBindings, afterNorm.mascot.modelBindings);

  let filtered = changes;
  if (layers != null) {
    const allowed = layers instanceof Set ? layers : new Set(Array.isArray(layers) ? layers : [layers]);
    filtered = changes.filter(change => allowed.has(change.layer));
  }

  filtered.sort((a, b) => (LAYER_RANK[a.layer] - LAYER_RANK[b.layer]) || compareCodePoints(a.path, b.path));

  const layerSet = new Set(filtered.map(change => change.layer));
  const layersChanged = RECIPE_DIFF_LAYERS.filter(layer => layerSet.has(layer));

  return {
    equal: filtered.length === 0,
    count: filtered.length,
    layersChanged,
    changes: filtered,
  };
}

/**
 * Compute a structured layer-grouped summary of differences between two recipes.
 */
export function summarizeRecipeDiff(before, after, options = {}) {
  const diff = diffRecipes(before, after, options);
  const countsByLayer = {};
  const byLayer = {};
  const countsByKind = { added: 0, removed: 0, changed: 0 };

  for (const layer of diff.layersChanged) {
    countsByLayer[layer] = 0;
    byLayer[layer] = [];
  }

  for (const change of diff.changes) {
    countsByLayer[change.layer] += 1;
    byLayer[change.layer].push(change);
    countsByKind[change.kind] += 1;
  }

  const summary = diff.equal
    ? 'No changes'
    : `${diff.count} ${diff.count === 1 ? 'change' : 'changes'} across ${diff.layersChanged.map(layer => `${layer} (${countsByLayer[layer]})`).join(', ')}`;

  return {
    equal: diff.equal,
    count: diff.count,
    layersChanged: diff.layersChanged,
    countsByLayer,
    countsByKind,
    byLayer,
    summary,
    changes: diff.changes,
  };
}

/**
 * Safely apply a list of recipe diff changes (or a diff object returned by
 * `diffRecipes`) onto a base recipe, rejecting prototype-pollution keys and
 * returning a freshly normalized target recipe without mutating inputs.
 */
export function applyRecipeDiff(base, changes, options = {}) {
  const { strict = false } = options || {};
  const list = Array.isArray(changes)
    ? changes
    : (isPlainObject(changes) && Array.isArray(changes.changes) ? changes.changes : null);
  if (!list) {
    throw new TypeError('Expected changes to be an array of diff entries or a diff result object.');
  }

  const draft = structuredClone(normalizeForDiff(base, { strict }));
  const modelsMap = new Map(
    (draft.mascot.modelBindings || []).map(binding => [binding.id, structuredClone(binding)]),
  );

  for (const entry of list) {
    if (!isPlainObject(entry)) {
      throw new TypeError('Each recipe diff entry must be a plain object.');
    }
    if (!VALID_KINDS.has(entry.kind)) {
      throw new TypeError(`Invalid diff change kind "${String(entry.kind)}". Expected added, removed, or changed.`);
    }
    const segments = parseDiffPath(entry.path);
    const layer = layerForSegments(segments);
    if (!layer) {
      throw new TypeError(`Unsupported recipe diff path "${entry.path}".`);
    }
    if (entry.kind !== 'removed') {
      assertSafeValue(entry.after);
    }

    const [root, second, third, fourth] = segments;

    // 1. Root scalars
    if (segments.length === 1 && ROOT_SCALARS.has(root)) {
      if (entry.kind === 'removed') delete draft[root];
      else draft[root] = cloneValue(entry.after);
      continue;
    }

    // 2. Custom model bindings (`models.<id>...` or `mascot.modelBindings`)
    if (root === 'models') {
      if (segments.length === 2) {
        if (entry.kind === 'removed') {
          modelsMap.delete(second);
        } else {
          if (!isPlainObject(entry.after)) {
            throw new TypeError(`Expected object binding at "${entry.path}".`);
          }
          if (entry.after.id !== undefined) {
            assertSafeKey(entry.after.id, `model binding id at "${entry.path}"`);
          }
          const next = cloneValue(entry.after);
          next.id = second;
          modelsMap.set(second, next);
        }
        continue;
      }
      if (segments.length === 3 && MODEL_FIELDS.has(third)) {
        if (entry.kind === 'removed') {
          const existing = modelsMap.get(second);
          if (existing) delete existing[third];
        } else {
          let binding = modelsMap.get(second);
          if (!binding) {
            binding = { id: second };
            modelsMap.set(second, binding);
          }
          binding[third] = cloneValue(entry.after);
        }
        continue;
      }
      if (segments.length === 4 && third === 'avatars') {
        if (entry.kind === 'removed') {
          const existing = modelsMap.get(second);
          if (isPlainObject(existing?.avatars)) {
            delete existing.avatars[fourth];
            if (Object.keys(existing.avatars).length === 0) delete existing.avatars;
          }
        } else {
          let binding = modelsMap.get(second);
          if (!binding) {
            binding = { id: second };
            modelsMap.set(second, binding);
          }
          if (!isPlainObject(binding.avatars)) binding.avatars = {};
          binding.avatars[fourth] = cloneValue(entry.after);
        }
        continue;
      }
      throw new TypeError(`Unsupported model diff path "${entry.path}".`);
    }

    if (root === 'mascot' && second === 'modelBindings' && segments.length === 2) {
      modelsMap.clear();
      if (entry.kind !== 'removed') {
        for (const item of modelEntries(entry.after)) {
          if (isPlainObject(item) && typeof item.id === 'string' && !DANGEROUS_KEYS.has(item.id)) {
            modelsMap.set(item.id, cloneValue(item));
          }
        }
      }
      continue;
    }

    // 3. Mascot customAvatars
    if (root === 'mascot' && second === 'customAvatars') {
      if (segments.length === 3) {
        if (entry.kind === 'removed') {
          delete draft.mascot.customAvatars[third];
        } else {
          draft.mascot.customAvatars[third] = cloneValue(entry.after);
        }
        continue;
      }
      if (segments.length === 4) {
        if (entry.kind === 'removed') {
          const existing = draft.mascot.customAvatars[third];
          if (isPlainObject(existing)) {
            delete existing[fourth];
            if (Object.keys(existing).length === 0) delete draft.mascot.customAvatars[third];
          }
        } else {
          if (!isPlainObject(draft.mascot.customAvatars[third])) {
            draft.mascot.customAvatars[third] = {};
          }
          draft.mascot.customAvatars[third][fourth] = cloneValue(entry.after);
        }
        continue;
      }
      throw new TypeError(`Unsupported customAvatars diff path "${entry.path}".`);
    }

    // 4. Surface role overrides (`surface.user.*`, `surface.assistant.*`, `surface.composer.*`)
    if (root === 'surface' && segments.length === 3 && SURFACE_ROLES.has(second)) {
      if (entry.kind === 'removed') delete draft.surface[second][third];
      else draft.surface[second][third] = cloneValue(entry.after);
      continue;
    }

    // 5. Standard 2-segment layer leaves
    if (
      segments.length === 2 &&
      (root === 'surface' || root === 'mascot' || FLAT_SECTIONS.has(root)) &&
      !(root === 'surface' && SURFACE_ROLES.has(second))
    ) {
      if (entry.kind === 'removed') delete draft[root][second];
      else draft[root][second] = cloneValue(entry.after);
      continue;
    }

    throw new TypeError(`Unsupported recipe diff path "${entry.path}".`);
  }

  draft.mascot.modelBindings = [...modelsMap.values()];
  return cleanEmptyAvatarMaps(normalizeRecipe(draft, { strict }));
}

function formatDiffValue(value, maxValueLength) {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) return 'undefined';
  if (Number.isFinite(maxValueLength) && serialized.length > maxValueLength) {
    return serialized.slice(0, Math.max(12, maxValueLength - 3)) + '...';
  }
  return serialized;
}

function inlineCode(text) {
  const value = String(text);
  return value.includes('`') ? `\`\` ${value} \`\`` : `\`${value}\``;
}

/**
 * Format a recipe diff into a crisp, deterministic Markdown (default) or
 * terminal plain-text summary suitable for PR comments, Studio history, and CLI output.
 */
export function formatRecipeDiffText(diff, options = {}) {
  if (!isPlainObject(diff) || !Array.isArray(diff.changes)) {
    throw new TypeError('Expected a diff object produced by diffRecipes() or summarizeRecipeDiff().');
  }
  const {
    format = 'markdown',
    title = '',
    maxValueLength = 120,
  } = options || {};
  const isPlain = format === 'plain' || format === 'terminal';
  const headingPrefix = title ? `${title}: ` : '';

  if (diff.changes.length === 0) {
    return isPlain
      ? `${headingPrefix}No recipe differences (0 changes).`
      : `${headingPrefix}No recipe differences (0 changes).`;
  }

  const grouped = new Map();
  for (const change of diff.changes) {
    if (!grouped.has(change.layer)) grouped.set(change.layer, []);
    grouped.get(change.layer).push(change);
  }
  const orderedLayers = RECIPE_DIFF_LAYERS.filter(layer => grouped.has(layer));
  for (const layer of grouped.keys()) {
    if (!orderedLayers.includes(layer)) orderedLayers.push(layer);
  }

  const changeWord = diff.changes.length === 1 ? 'change' : 'changes';
  const layerWord = orderedLayers.length === 1 ? 'layer' : 'layers';
  const lines = [];

  if (isPlain) {
    lines.push(
      `${headingPrefix}Recipe Diff — ${diff.changes.length} ${changeWord} across ${orderedLayers.length} ${layerWord} (${orderedLayers.join(', ')})`,
    );
  } else {
    const layerList = orderedLayers.map(layer => inlineCode(layer)).join(', ');
    lines.push(
      `### ${headingPrefix}Recipe Diff — ${diff.changes.length} ${changeWord} across ${orderedLayers.length} ${layerWord} (${layerList})`,
    );
  }

  for (const layer of orderedLayers) {
    const entries = grouped.get(layer);
    lines.push('');
    lines.push(isPlain ? `[${layer}] (${entries.length})` : `#### ${layer} (${entries.length})`);
    for (const change of entries) {
      const symbol = change.kind === 'added' ? '+' : change.kind === 'removed' ? '-' : '~';
      if (isPlain) {
        if (change.kind === 'added') {
          lines.push(`  + ${change.path}: ${formatDiffValue(change.after, maxValueLength)}`);
        } else if (change.kind === 'removed') {
          lines.push(`  - ${change.path}: ${formatDiffValue(change.before, maxValueLength)}`);
        } else {
          lines.push(
            `  ~ ${change.path}: ${formatDiffValue(change.before, maxValueLength)} -> ${formatDiffValue(change.after, maxValueLength)}`,
          );
        }
      } else {
        if (change.kind === 'added') {
          lines.push(
            `- ${inlineCode(symbol)} ${inlineCode(change.path)}: ${inlineCode(formatDiffValue(change.after, maxValueLength))}`,
          );
        } else if (change.kind === 'removed') {
          lines.push(
            `- ${inlineCode(symbol)} ${inlineCode(change.path)}: ${inlineCode(formatDiffValue(change.before, maxValueLength))}`,
          );
        } else {
          lines.push(
            `- ${inlineCode(symbol)} ${inlineCode(change.path)}: ${inlineCode(formatDiffValue(change.before, maxValueLength))} -> ${inlineCode(formatDiffValue(change.after, maxValueLength))}`,
          );
        }
      }
    }
  }

  return lines.join('\n');
}

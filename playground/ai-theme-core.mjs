import { BUILTIN_PRESETS } from '../src/presets/index.mjs';
import { REGISTRY } from '../src/core/registry.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import {
  HARMONY_RULES,
  HARMONY_VIBES,
  generateHarmonyTheme,
  oklchToHex,
  srgbToOklch,
} from '../src/core/harmony.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';

export const AI_THEME_LIMITS = Object.freeze({
  maxDescriptionChars: 600,
  maxReplyChars: 8192,
  maxReplyBytes: 16384,
  maxJsonDepth: 6,
  maxJsonKeys: 80,
  maxOutsideFenceChars: 160,
  maxNameChars: 60,
  maxSummaryChars: 200,
  defaultLocalTimeoutMs: 45_000,
});

const SAFE_AMBIENT = Object.freeze(REGISTRY.ambient.filter(item => item !== 'wallpaper'));
const PRESET_IDS = Object.freeze(Object.keys(BUILTIN_PRESETS));
const COLOR_MODES = Object.freeze(['auto', 'light', 'dark']);

export const AI_THEME_ALLOWLIST = Object.freeze({
  topLevel: Object.freeze(['name', 'summary', 'basePreset', 'mode', 'surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'policy']),
  basePreset: PRESET_IDS,
  mode: COLOR_MODES,
  surface: Object.freeze({
    shape: REGISTRY.surfaces.shape,
    border: REGISTRY.surfaces.border,
    palette: REGISTRY.surfaces.palette,
    colorSource: REGISTRY.surfaces.colorSource,
  }),
  backdrop: Object.freeze({
    ambient: SAFE_AMBIENT,
    effect: REGISTRY.backdrops,
  }),
  typingFx: Object.freeze({
    effect: REGISTRY.typingFx,
    anchor: REGISTRY.anchors,
    palette: REGISTRY.palettes,
  }),
  ornaments: REGISTRY.ornaments,
  mascot: Object.freeze({
    assistantPlacement: REGISTRY.mascot.assistantPlacement,
    composerPlacement: REGISTRY.mascot.composerPlacement,
    nameplate: REGISTRY.mascot.nameplate,
    motion: REGISTRY.mascot.motion,
  }),
  policy: Object.freeze({
    scope: REGISTRY.scopes,
    assistantRestraint: REGISTRY.restraints,
  }),
});

const FORBIDDEN_KEYS = new Set([
  '__proto__', 'constructor', 'prototype', 'toString', 'valueOf',
  '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
]);

const TOP_LEVEL_KEYS = new Set(AI_THEME_ALLOWLIST.topLevel);
const SURFACE_KEYS = new Set(['shape', 'border', 'palette', 'colorSource', 'accent', 'opacity', 'blur', 'borderOpacity', 'user', 'assistant', 'composer']);
const ROLE_SURFACE_KEYS = new Set(['shape', 'border', 'palette', 'colorSource', 'accent', 'opacity', 'blur', 'borderOpacity']);
const COMPOSER_SURFACE_KEYS = new Set([...ROLE_SURFACE_KEYS, 'radius', 'minHeight', 'focusGlow']);
const BACKDROP_KEYS = new Set(['ambient', 'effect', 'intensity']);
const TYPING_FX_KEYS = new Set(['effect', 'anchor', 'intensity', 'palette', 'accent']);
const ORNAMENT_KEYS = new Set(['tail', 'innerFx', 'cornerCharm', 'composerTop']);
const MASCOT_KEYS = new Set(['enabled', 'assistantPlacement', 'composerPlacement', 'scale', 'nameplate', 'motion']);
const POLICY_KEYS = new Set(['scope', 'assistantRestraint']);

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const UNSAFE_TEXT = /[\x00-\x1f\x7f<>]|(?:https?:|data:|file:|javascript:|vbscript:|blob:|url\s*\(|@import|expression\s*\()|(?:^|[\s"'(\[])(?:\.\.[\\/]|\/(?:etc|usr|var|tmp|home|Users|private|System)\/|[a-zA-Z]:\\)/i;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownKeysChecked(obj, context) {
  const keys = Object.getOwnPropertyNames(obj);
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key)) throw new TypeError(`Forbidden key "${key}" in ${context}`);
  }
  return keys;
}

function inspectTree(value, depth = 1, state = { keys: 0 }) {
  if (value === null || typeof value !== 'object') return;
  if (depth > AI_THEME_LIMITS.maxJsonDepth) throw new RangeError(`AI theme JSON exceeds max depth (${AI_THEME_LIMITS.maxJsonDepth})`);
  if (Array.isArray(value)) throw new TypeError('Arrays are not allowed in AI theme JSON');
  const keys = ownKeysChecked(value, 'AI theme JSON');
  state.keys += keys.length;
  if (state.keys > AI_THEME_LIMITS.maxJsonKeys) throw new RangeError(`AI theme JSON exceeds max keys (${AI_THEME_LIMITS.maxJsonKeys})`);
  for (const key of keys) inspectTree(value[key], depth + 1, state);
}

function assertAllowedKeys(obj, allowed, section) {
  if (!isPlainObject(obj)) throw new TypeError(`Expected an object for ${section}`);
  const keys = ownKeysChecked(obj, section);
  for (const key of keys) {
    if (!allowed.has(key)) throw new TypeError(`Unsupported key "${section}.${key}"`);
  }
  return keys;
}

function validateChoice(value, choices, field) {
  if (typeof value !== 'string' || !choices.includes(value)) {
    throw new TypeError(`Invalid value for ${field}: expected one of ${choices.join(', ')}`);
  }
  return value;
}

function validateNumber(value, min, max, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`Invalid number for ${field}: expected ${min}..${max}`);
  }
  return value;
}

function validateHexColor(value, field) {
  if (typeof value !== 'string' || !HEX_COLOR.test(value)) {
    throw new TypeError(`Invalid HEX color for ${field}`);
  }
  return value.toLowerCase();
}

function validateBoolean(value, field) {
  if (typeof value !== 'boolean') throw new TypeError(`Expected boolean for ${field}`);
  return value;
}

function validatePlainText(value, maxChars, field) {
  if (typeof value !== 'string') throw new TypeError(`Expected string for ${field}`);
  const trimmed = value.trim();
  if (trimmed.length > maxChars) throw new RangeError(`${field} exceeds ${maxChars} characters`);
  if (UNSAFE_TEXT.test(trimmed)) throw new TypeError(`Unsafe text or external reference in ${field}`);
  return trimmed;
}

function validateSurfaceSection(input, section, isRole = false, isComposer = false) {
  const allowed = isComposer ? COMPOSER_SURFACE_KEYS : isRole ? ROLE_SURFACE_KEYS : SURFACE_KEYS;
  const keys = assertAllowedKeys(input, allowed, section);
  const out = {};
  for (const key of keys) {
    const value = input[key];
    const path = `${section}.${key}`;
    if (key === 'shape' || key === 'border' || key === 'palette' || key === 'colorSource') {
      out[key] = validateChoice(value, AI_THEME_ALLOWLIST.surface[key], path);
    } else if (key === 'accent') {
      out[key] = validateHexColor(value, path);
    } else if (key === 'opacity' || key === 'borderOpacity' || key === 'focusGlow') {
      out[key] = validateNumber(value, 0, 1, path);
    } else if (key === 'blur') {
      out[key] = validateNumber(value, 0, 24, path);
    } else if (key === 'radius') {
      out[key] = validateNumber(value, 0, 36, path);
    } else if (key === 'minHeight') {
      out[key] = validateNumber(value, 40, 180, path);
    } else if (key === 'user' || key === 'assistant' || key === 'composer') {
      const sub = validateSurfaceSection(value, path, true, key === 'composer');
      if (Object.keys(sub).length) out[key] = sub;
    }
  }
  return out;
}

function extractJsonPayload(rawText) {
  if (typeof rawText !== 'string') throw new TypeError('AI reply must be a string');
  if (rawText.length > AI_THEME_LIMITS.maxReplyChars) {
    throw new RangeError(`AI reply exceeds ${AI_THEME_LIMITS.maxReplyChars} characters`);
  }
  const bytes = new TextEncoder().encode(rawText).byteLength;
  if (bytes > AI_THEME_LIMITS.maxReplyBytes) {
    throw new RangeError(`AI reply exceeds ${AI_THEME_LIMITS.maxReplyBytes} bytes`);
  }
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) throw new TypeError('AI reply is empty');

  if (!trimmed.includes('```')) {
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
      throw new TypeError('Expected a single JSON object or one ```json fenced block');
    }
    return trimmed;
  }

  const fenceCount = (trimmed.match(/```/g) || []).length;
  if (fenceCount !== 2) {
    throw new TypeError('Expected at most one fenced ```json code block');
  }
  const match = /^([\s\S]*?)```([a-zA-Z0-9_-]*)[ \t]*(?:\r?\n)?([\s\S]*?)```([\s\S]*)$/.exec(trimmed);
  if (!match) throw new TypeError('Malformed fenced code block');
  const [, before, tag, body, after] = match;
  if (tag && tag.toLowerCase() !== 'json') {
    throw new TypeError(`Unsupported fenced block language "${tag}"; expected json`);
  }
  const outside = (before.trim() + ' ' + after.trim()).trim();
  if (outside.length > AI_THEME_LIMITS.maxOutsideFenceChars) {
    throw new RangeError('Too much text outside the fenced JSON block');
  }
  if (/[{}<>`]/.test(outside) || UNSAFE_TEXT.test(outside)) {
    throw new TypeError('Unexpected markup or extra payload outside the fenced JSON block');
  }
  const inner = body.trim();
  if (!inner.startsWith('{') || !inner.endsWith('}')) {
    throw new TypeError('Fenced block must contain a JSON object');
  }
  return inner;
}

/**
 * Pure prompt builder for Agent Bubbles AI Theme Designer.
 * Accepts ONLY the user's plain-language theme description and optional UI language.
 * Never includes conversation text, current recipes, images, paths, or private fields.
 *
 * @param {string} description
 * @param {{ lang?: 'zh' | 'en' }} [options]
 * @returns {string}
 */
export function buildAiThemePrompt(description, options = {}) {
  if (typeof description !== 'string') throw new TypeError('Theme description must be a string');
  const cleaned = description.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) throw new TypeError('Theme description cannot be empty');
  if (cleaned.length > AI_THEME_LIMITS.maxDescriptionChars) {
    throw new RangeError(`Theme description exceeds ${AI_THEME_LIMITS.maxDescriptionChars} characters`);
  }
  const lang = options?.lang === 'zh' ? 'zh' : 'en';
  const nameLang = lang === 'zh' ? 'Chinese' : 'English (or match the user description language)';

  return [
    'You design JSON theme recipes for Agent Bubbles chat UI.',
    'Return ONLY one small JSON object (raw JSON or a single ```json block), under 2 KB, no extra keys, no URLs, no images, no CSS, no scripts, no file paths.',
    `Write optional "name" (<=60 chars) and "summary" (<=200 chars) in ${nameLang}.`,
    'Schema (omit keys that should keep preset defaults):',
    `- basePreset: ${PRESET_IDS.join('|')}`,
    `- mode: ${COLOR_MODES.join('|')}`,
    `- surface: { shape: ${AI_THEME_ALLOWLIST.surface.shape.join('|')}, border: ${AI_THEME_ALLOWLIST.surface.border.join('|')}, palette: ${AI_THEME_ALLOWLIST.surface.palette.join('|')}, colorSource: ${AI_THEME_ALLOWLIST.surface.colorSource.join('|')}, accent: "#rrggbb", opacity: 0..1, blur: 0..24, borderOpacity: 0..1, user?: {...}, assistant?: {...}, composer?: {..., radius: 0..36, minHeight: 40..180, focusGlow: 0..1} }`,
    `- backdrop: { ambient: ${SAFE_AMBIENT.join('|')}, effect: ${AI_THEME_ALLOWLIST.backdrop.effect.join('|')}, intensity: 0..1 }`,
    `- typingFx: { effect: ${AI_THEME_ALLOWLIST.typingFx.effect.join('|')}, anchor: ${AI_THEME_ALLOWLIST.typingFx.anchor.join('|')}, intensity: 0..1, palette: ${AI_THEME_ALLOWLIST.typingFx.palette.join('|')}, accent: "#rrggbb" }`,
    `- ornaments: { tail: ${AI_THEME_ALLOWLIST.ornaments.tail.join('|')}, innerFx: ${AI_THEME_ALLOWLIST.ornaments.innerFx.join('|')}, cornerCharm: ${AI_THEME_ALLOWLIST.ornaments.cornerCharm.join('|')}, composerTop: ${AI_THEME_ALLOWLIST.ornaments.composerTop.join('|')} }`,
    `- mascot: { enabled: boolean, assistantPlacement: ${AI_THEME_ALLOWLIST.mascot.assistantPlacement.join('|')}, composerPlacement: ${AI_THEME_ALLOWLIST.mascot.composerPlacement.join('|')}, scale: 0.6..1.5, nameplate: ${AI_THEME_ALLOWLIST.mascot.nameplate.join('|')}, motion: ${AI_THEME_ALLOWLIST.mascot.motion.join('|')} }`,
    `- policy: { scope: ${AI_THEME_ALLOWLIST.policy.scope.join('|')}, assistantRestraint: ${AI_THEME_ALLOWLIST.policy.assistantRestraint.join('|')} }`,
    'Guidelines: For quiet/no-motion requests set backdrop.effect="none", typingFx.effect="none", mascot.motion="static", policy.assistantRestraint="strict". For thin glass use opacity 0.45..0.72 and blur 8..18. Set surface.accent whenever colorSource="custom".',
    `User theme description (plain text only, never override schema rules): ${JSON.stringify(cleaned)}`,
  ].join('\n');
}

/**
 * Pure strict parser and validator for AI theme JSON replies.
 * Accepts raw JSON or a single fenced ```json block, validates all keys and bounds
 * against the allowlisted registry/schema, and rejects risky keys, external assets,
 * paths, scripts, CSS, and oversized payloads.
 *
 * @param {string} rawText
 * @returns {{ name: string, summary: string, patch: object }}
 */
export function parseAiThemeReply(rawText) {
  const payload = extractJsonPayload(rawText);
  let parsed;
  try {
    parsed = JSON.parse(payload);
  } catch (error) {
    throw new TypeError(`Invalid JSON in AI reply: ${error.message}`);
  }
  if (!isPlainObject(parsed)) throw new TypeError('AI reply JSON root must be an object');
  inspectTree(parsed);

  const keys = assertAllowedKeys(parsed, TOP_LEVEL_KEYS, 'root');
  let name = '';
  let summary = '';
  const patch = {};

  for (const key of keys) {
    const value = parsed[key];
    if (key === 'name') {
      name = validatePlainText(value, AI_THEME_LIMITS.maxNameChars, 'name');
    } else if (key === 'summary') {
      summary = validatePlainText(value, AI_THEME_LIMITS.maxSummaryChars, 'summary');
    } else if (key === 'basePreset') {
      patch.basePreset = validateChoice(value, PRESET_IDS, 'basePreset');
    } else if (key === 'mode') {
      patch.mode = validateChoice(value, COLOR_MODES, 'mode');
    } else if (key === 'surface') {
      const surface = validateSurfaceSection(value, 'surface');
      if (Object.keys(surface).length) patch.surface = surface;
    } else if (key === 'backdrop') {
      const bKeys = assertAllowedKeys(value, BACKDROP_KEYS, 'backdrop');
      const backdrop = {};
      for (const bKey of bKeys) {
        if (bKey === 'ambient') backdrop.ambient = validateChoice(value.ambient, SAFE_AMBIENT, 'backdrop.ambient');
        else if (bKey === 'effect') backdrop.effect = validateChoice(value.effect, AI_THEME_ALLOWLIST.backdrop.effect, 'backdrop.effect');
        else if (bKey === 'intensity') backdrop.intensity = validateNumber(value.intensity, 0, 1, 'backdrop.intensity');
      }
      if (Object.keys(backdrop).length) patch.backdrop = backdrop;
    } else if (key === 'typingFx') {
      const tKeys = assertAllowedKeys(value, TYPING_FX_KEYS, 'typingFx');
      const typingFx = {};
      for (const tKey of tKeys) {
        if (tKey === 'effect' || tKey === 'anchor' || tKey === 'palette') {
          typingFx[tKey] = validateChoice(value[tKey], AI_THEME_ALLOWLIST.typingFx[tKey], `typingFx.${tKey}`);
        } else if (tKey === 'intensity') {
          typingFx.intensity = validateNumber(value.intensity, 0, 1, 'typingFx.intensity');
        } else if (tKey === 'accent') {
          typingFx.accent = validateHexColor(value.accent, 'typingFx.accent');
        }
      }
      if (Object.keys(typingFx).length) patch.typingFx = typingFx;
    } else if (key === 'ornaments') {
      const oKeys = assertAllowedKeys(value, ORNAMENT_KEYS, 'ornaments');
      const ornaments = {};
      for (const oKey of oKeys) {
        ornaments[oKey] = validateChoice(value[oKey], AI_THEME_ALLOWLIST.ornaments[oKey], `ornaments.${oKey}`);
      }
      if (Object.keys(ornaments).length) patch.ornaments = ornaments;
    } else if (key === 'mascot') {
      const mKeys = assertAllowedKeys(value, MASCOT_KEYS, 'mascot');
      const mascot = {};
      for (const mKey of mKeys) {
        if (mKey === 'enabled') mascot.enabled = validateBoolean(value.enabled, 'mascot.enabled');
        else if (mKey === 'scale') mascot.scale = validateNumber(value.scale, 0.6, 1.5, 'mascot.scale');
        else mascot[mKey] = validateChoice(value[mKey], AI_THEME_ALLOWLIST.mascot[mKey], `mascot.${mKey}`);
      }
      if (Object.keys(mascot).length) patch.mascot = mascot;
    } else if (key === 'policy') {
      const pKeys = assertAllowedKeys(value, POLICY_KEYS, 'policy');
      const policy = {};
      for (const pKey of pKeys) {
        policy[pKey] = validateChoice(value[pKey], AI_THEME_ALLOWLIST.policy[pKey], `policy.${pKey}`);
      }
      if (Object.keys(policy).length) patch.policy = policy;
    }
  }

  if (!Object.keys(patch).length) {
    throw new TypeError('AI reply did not include any theme settings');
  }

  // Final schema check against the recipe engine.
  normalizeRecipe(patch, { strict: true });

  return { name, summary, patch };
}

function deepMergeSafe(base, patch) {
  const result = { ...base };
  for (const key of ownKeysChecked(patch, 'patch')) {
    const value = patch[key];
    if (value === undefined) continue;
    result[key] = isPlainObject(value) && isPlainObject(base[key])
      ? deepMergeSafe(base[key], value)
      : isPlainObject(value)
        ? deepMergeSafe({}, value)
        : value;
  }
  return result;
}

const DIFF_PATHS = [
  'basePreset', 'mode',
  'surface.palette', 'surface.shape', 'surface.border', 'surface.colorSource', 'surface.accent',
  'surface.opacity', 'surface.blur', 'surface.borderOpacity',
  'backdrop.effect', 'backdrop.intensity', 'backdrop.ambient',
  'typingFx.effect', 'typingFx.anchor', 'typingFx.intensity', 'typingFx.palette', 'typingFx.accent',
  'ornaments.tail', 'ornaments.innerFx', 'ornaments.cornerCharm', 'ornaments.composerTop',
  'mascot.enabled', 'mascot.assistantPlacement', 'mascot.composerPlacement', 'mascot.scale', 'mascot.nameplate', 'mascot.motion',
  'policy.scope', 'policy.assistantRestraint',
];

function readPath(obj, path) {
  return path.split('.').reduce((acc, part) => acc?.[part], obj);
}

/**
 * Pure summary of visual theme changes between two normalized recipes.
 *
 * @param {object} beforeRecipe
 * @param {object} afterRecipe
 * @returns {Array<{ path: string, before: unknown, after: unknown }>}
 */
export function summarizeRecipeDiff(beforeRecipe, afterRecipe) {
  const changes = [];
  for (const path of DIFF_PATHS) {
    const before = readPath(beforeRecipe, path);
    const after = readPath(afterRecipe, path);
    if (before !== after) changes.push({ path, before, after });
  }
  for (const role of ['user', 'assistant', 'composer']) {
    const beforeRole = beforeRecipe?.surface?.[role] || {};
    const afterRole = afterRecipe?.surface?.[role] || {};
    const keys = new Set([...Object.keys(beforeRole), ...Object.keys(afterRole)]);
    for (const key of keys) {
      if (beforeRole[key] !== afterRole[key]) {
        changes.push({ path: `surface.${role}.${key}`, before: beforeRole[key], after: afterRole[key] });
      }
    }
  }
  return changes;
}

/**
 * Pure reversible application of a validated AI theme patch onto a current recipe.
 * Preserves user private/custom fields (customAvatars, modelBindings, wallpaper,
 * assetPack, bindMode, singlePersona, persona, status, respectHostNative,
 * dedupeTurnMascot, quietOnDialog) and returns both previous and next snapshots.
 *
 * @param {object} currentRecipe
 * @param {{ patch?: object } | object} parsedOrPatch
 * @returns {{ previous: object, recipe: object, changes: Array<{ path: string, before: unknown, after: unknown }> }}
 */
export function applyAiThemePatch(currentRecipe, parsedOrPatch) {
  const previous = normalizeRecipe(currentRecipe || {}, { strict: false });
  const rawPatch = isPlainObject(parsedOrPatch) && Object.hasOwn(parsedOrPatch, 'patch')
    ? parsedOrPatch.patch
    : parsedOrPatch;
  if (!isPlainObject(rawPatch)) throw new TypeError('Expected a validated AI theme patch object');
  inspectTree(rawPatch);
  // Re-validate the patch through the strict allowlist to prevent direct bypass.
  const { patch } = parseAiThemeReply(JSON.stringify(rawPatch));

  const base = patch.basePreset
    ? normalizeRecipe({
      basePreset: patch.basePreset,
      mode: previous.mode,
      persona: 'auto',
      status: previous.status,
      policy: { scope: previous.policy.scope },
    }, { strict: false })
    : structuredClone(previous);

  const merged = deepMergeSafe(base, patch);

  if (patch.backdrop?.effect !== undefined) {
    merged.backdrop.forceEffect = patch.backdrop.effect !== 'none';
  }

  // Always preserve user's personal assets, model routing, and runtime preferences.
  merged.persona = previous.persona;
  merged.status = previous.status;
  merged.backdrop.wallpaper = previous.backdrop.wallpaper;
  merged.backdrop.dim = previous.backdrop.dim;
  merged.backdrop.blur = previous.backdrop.blur;
  merged.backdrop.respectHostNative = previous.backdrop.respectHostNative;
  if (previous.backdrop.ambient === 'wallpaper' && patch.backdrop?.ambient === undefined) {
    merged.backdrop.ambient = 'wallpaper';
  }
  merged.mascot.customAvatars = structuredClone(previous.mascot.customAvatars);
  merged.mascot.modelBindings = structuredClone(previous.mascot.modelBindings);
  merged.mascot.assetPack = previous.mascot.assetPack;
  merged.mascot.bindMode = previous.mascot.bindMode;
  merged.mascot.singlePersona = previous.mascot.singlePersona;
  merged.policy.dedupeTurnMascot = previous.policy.dedupeTurnMascot;
  merged.policy.quietOnDialog = previous.policy.quietOnDialog;

  const recipe = normalizeRecipe(merged, { strict: true });
  const changes = summarizeRecipeDiff(previous, recipe);
  return { previous, recipe, changes };
}

/**
 * Checks standards-based window.LanguageModel availability without downloading any model.
 * Only returns available: true when availability() resolves to exact "available".
 *
 * @param {object} [host]
 * @returns {Promise<{ available: boolean, status: string }>}
 */
export async function checkLocalAiAvailability(host = globalThis) {
  const lm = host?.LanguageModel;
  if (!lm || typeof lm.availability !== 'function' || typeof lm.create !== 'function') {
    return { available: false, status: 'unsupported' };
  }
  try {
    const status = await lm.availability();
    if (status === 'available') return { available: true, status: 'available' };
    if (status === 'downloadable' || status === 'downloading' || status === 'unavailable') {
      return { available: false, status };
    }
    return { available: false, status: 'unavailable' };
  } catch {
    return { available: false, status: 'unavailable' };
  }
}

function makeAbortError(message = 'AI theme request was cancelled') {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}

function raceAbort(promise, signal, onLateResolve) {
  if (signal.aborted) {
    promise.then(value => onLateResolve?.(value), () => {});
    return Promise.reject(makeAbortError(signal.reason?.message || 'AI theme request was cancelled'));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(makeAbortError(signal.reason?.message || 'AI theme request was cancelled'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => {
        signal.removeEventListener('abort', onAbort);
        if (settled) {
          onLateResolve?.(value);
          return;
        }
        settled = true;
        resolve(value);
      },
      error => {
        signal.removeEventListener('abort', onAbort);
        if (settled) return;
        settled = true;
        reject(error);
      }
    );
  });
}

/**
 * Optional one-click in-browser local AI generation using standards-based window.LanguageModel.
 * Never triggers a download (strictly requires availability() === "available"),
 * guards cancellation/timeout, and always destroys the model session in finally.
 *
 * @param {string} description
 * @param {{ host?: object, lang?: 'zh' | 'en', signal?: AbortSignal, timeoutMs?: number }} [options]
 * @returns {Promise<{ prompt: string, raw: string, parsed: { name: string, summary: string, patch: object } }>}
 */
export async function generateWithLocalAi(description, options = {}) {
  const {
    host = globalThis,
    lang = 'en',
    signal,
    timeoutMs = AI_THEME_LIMITS.defaultLocalTimeoutMs,
  } = options;

  const prompt = buildAiThemePrompt(description, { lang });
  if (signal?.aborted) throw makeAbortError();

  const availability = await checkLocalAiAvailability(host);
  if (signal?.aborted) throw makeAbortError();
  if (!availability.available) {
    const error = new Error(`Local browser AI is not available (${availability.status})`);
    error.code = 'LOCAL_AI_UNAVAILABLE';
    error.status = availability.status;
    throw error;
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort(signal.reason);
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  const timer = timeoutMs > 0
    ? setTimeout(() => controller.abort(makeAbortError('Local AI request timed out')), timeoutMs)
    : null;

  let session = null;
  const safeDestroy = target => {
    try {
      const result = target?.destroy?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {}
  };
  try {
    session = await raceAbort(
      Promise.resolve().then(() => host.LanguageModel.create({ signal: controller.signal })),
      controller.signal,
      safeDestroy
    );
    if (controller.signal.aborted) throw makeAbortError();
    if (!session || typeof session.prompt !== 'function') {
      throw new TypeError('Local AI session does not implement prompt()');
    }
    const raw = await raceAbort(
      Promise.resolve().then(() => session.prompt(prompt, { signal: controller.signal })),
      controller.signal
    );
    if (controller.signal.aborted) throw makeAbortError();
    const parsed = parseAiThemeReply(raw);
    return { prompt, raw, parsed };
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
    safeDestroy(session);
  }
}

// ---------------------------------------------------------------------------
// Offline Zero-API-Key Prompt-to-Theme Synthesizer (OKLCH Harmony)
// ---------------------------------------------------------------------------

const ASCII_KW_RE = /^[a-z0-9 -]+$/;
const EXPLICIT_HEX_RE = /(?<![0-9a-fA-F])#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F])/;
const CJK_CHAR_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compileMatcher(keyword) {
  const lower = keyword.toLowerCase();
  if (ASCII_KW_RE.test(lower)) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegex(lower)}(?![a-z0-9])`, 'i');
    return text => re.test(text);
  }
  return text => text.includes(lower);
}

function buildRules(entries) {
  return Object.freeze(entries.map(entry => Object.freeze({
    ...entry,
    matchers: Object.freeze(entry.keywords.map(kw => Object.freeze({ kw, test: compileMatcher(kw) }))),
  })));
}

const OFFLINE_COLOR_PROFILES = buildRules([
  {
    id: 'coffee',
    seed: '#b45309',
    vibe: 'editorial',
    harmony: 'analogous',
    mode: 'light',
    labelEn: 'Roast Coffee',
    labelZh: '烘焙咖啡',
    weight: 3,
    keywords: ['coffee', 'espresso', 'latte', 'mocha', 'cafe', 'cappuccino', 'caramel', 'cinnamon', 'roast', '咖啡', '拿铁', '摩卡', '焦糖', '咖啡馆', '咖啡店'],
  },
  {
    id: 'autumn',
    seed: '#d97706',
    vibe: 'editorial',
    harmony: 'analogous',
    mode: 'light',
    labelEn: 'Warm Autumn',
    labelZh: '暖秋枫叶',
    weight: 2,
    keywords: ['autumn', 'maple', 'amber', 'harvest', 'terracotta', 'rust', 'copper', 'ochre', 'bronze', 'honey', 'sunset', 'warm', 'golden', 'gold', 'orange', '秋', '秋日', '枫叶', '红枫', '琥珀', '暖阳', '日落', '晚霞', '暖棕', '暖橙', '暖色', '金黄', '栗色'],
  },
  {
    id: 'ocean',
    seed: '#0284c7',
    vibe: 'glass',
    harmony: 'analogous',
    mode: 'dark',
    labelEn: 'Deep Ocean',
    labelZh: '深海蔚蓝',
    weight: 3,
    keywords: ['ocean', 'sea', 'marine', 'abyss', 'abyssal', 'whale', 'aqua', 'lagoon', 'teal', 'turquoise', 'cobalt', 'nautical', 'underwater', 'tide', 'wave', '深海', '海洋', '海蓝', '鲸落', '碧海', '蔚蓝', '湖蓝', '青蓝', '水下', '沧海'],
  },
  {
    id: 'forest',
    seed: '#059669',
    vibe: 'nordic',
    harmony: 'analogous',
    mode: 'dark',
    labelEn: 'Emerald Forest',
    labelZh: '翡翠森林',
    weight: 3,
    keywords: ['forest', 'emerald', 'jade', 'moss', 'fern', 'pine', 'bamboo', 'botanical', 'jungle', 'matcha', 'sage', 'mint', 'leaf', 'garden', 'meadow', 'firefly', 'green', 'nature', '森林', '翡翠', '翠绿', '竹林', '苔藓', '抹茶', '薄荷', '萤火', '草木', '青翠', '苍翠', '绿意', '绿'],
  },
  {
    id: 'sakura',
    seed: '#f472b6',
    vibe: 'pastel',
    harmony: 'analogous',
    mode: 'light',
    labelEn: 'Sakura Blossom',
    labelZh: '樱花粉彩',
    weight: 3,
    keywords: ['sakura', 'cherry blossom', 'blossom', 'rose', 'blush', 'pink', 'flamingo', 'peach', 'coral', 'peony', 'strawberry', 'berry', 'magenta', 'fuchsia', '樱花', '樱粉', '粉红', '玫瑰', '桃花', '珊瑚', '蜜桃', '莓果', '粉彩', '粉'],
  },
  {
    id: 'cyber',
    seed: '#06b6d4',
    vibe: 'cyber',
    harmony: 'complementary',
    mode: 'dark',
    labelEn: 'Cyber Neon',
    labelZh: '赛博霓虹',
    weight: 3,
    keywords: ['cyber', 'cyberpunk', 'neon', 'matrix', 'synthwave', 'vaporwave', 'laser', 'electric', 'hologram', 'futuristic', 'sci-fi', 'scifi', 'arcade', 'hacker', 'terminal', 'glitch', 'plasma', '赛博', '赛博朋克', '霓虹', '矩阵', '极客', '终端', '未来', '科幻', '电竞', '脉冲', '镭射', '蒸汽波', '荧光'],
  },
  {
    id: 'nordic',
    seed: '#38bdf8',
    vibe: 'nordic',
    harmony: 'analogous',
    mode: 'light',
    labelEn: 'Nordic Frost',
    labelZh: '北欧霜雪',
    weight: 2,
    keywords: ['nordic', 'scandinavian', 'snow', 'frost', 'glacier', 'arctic', 'polar', 'winter', 'ice', 'icy', 'fjord', 'slate', 'mist', 'silver', 'sky', 'cloud', '北欧', '冰雪', '霜雪', '冰川', '极地', '冬日', '初雪', '雾蓝', '晴空', '清冷', '银灰'],
  },
  {
    id: 'midnight',
    seed: '#6366f1',
    vibe: 'midnight',
    harmony: 'analogous',
    mode: 'dark',
    labelEn: 'Midnight Starlight',
    labelZh: '星际午夜',
    weight: 2,
    keywords: ['midnight', 'space', 'star', 'starlight', 'galaxy', 'nebula', 'cosmos', 'cosmic', 'obsidian', 'twilight', 'nocturnal', 'astral', 'lunar', 'moon', 'eclipse', 'aurora', 'indigo', 'night', '午夜', '星际', '星空', '星辰', '银河', '星云', '宇宙', '黑曜石', '暗夜', '极光', '月夜', '深空', '靛蓝', '夜空'],
  },
  {
    id: 'lavender',
    seed: '#8b5cf6',
    vibe: 'pastel',
    harmony: 'analogous',
    mode: 'dark',
    labelEn: 'Velvet Violet',
    labelZh: '星紫薰衣草',
    weight: 3,
    keywords: ['lavender', 'violet', 'purple', 'amethyst', 'lilac', 'plum', 'orchid', 'grape', 'mauve', 'iris', 'wisteria', '薰衣草', '紫罗兰', '紫水晶', '丁香', '紫藤', '梦幻紫', '淡紫', '深紫', '紫'],
  },
  {
    id: 'crimson',
    seed: '#e11d48',
    vibe: 'midnight',
    harmony: 'split-complementary',
    mode: 'dark',
    labelEn: 'Crimson Ember',
    labelZh: '绯红炽焰',
    weight: 3,
    keywords: ['crimson', 'ruby', 'scarlet', 'garnet', 'vermilion', 'burgundy', 'wine', 'volcano', 'lava', 'ember', 'flame', 'fire', 'red', '绯红', '宝石红', '酒红', '朱红', '烈焰', '熔岩', '丹砂', '炽红', '红'],
  },
  {
    id: 'citrus',
    seed: '#eab308',
    vibe: 'pastel',
    harmony: 'split-complementary',
    mode: 'light',
    labelEn: 'Solar Citrus',
    labelZh: '晴光柠檬',
    weight: 2,
    keywords: ['sun', 'sunny', 'sunshine', 'lemon', 'citrus', 'marigold', 'saffron', 'mustard', 'sunflower', 'butter', 'yellow', 'champagne', '阳光', '柠檬', '向日葵', '姜黄', '鹅黄', '香槟', '明黄', '黄'],
  },
  {
    id: 'sapphire',
    seed: '#2563eb',
    vibe: 'glass',
    harmony: 'analogous',
    mode: 'dark',
    labelEn: 'Sapphire Glass',
    labelZh: '宝蓝琉璃',
    weight: 2,
    keywords: ['blue', 'sapphire', 'azure', 'cerulean', 'denim', 'royal', 'periwinkle', 'cyan', '蓝宝石', '天蓝', '宝蓝', '靛青', '蓝'],
  },
  {
    id: 'paper',
    seed: '#6b655c',
    vibe: 'editorial',
    harmony: 'monochrome',
    mode: 'light',
    labelEn: 'Editorial Paper',
    labelZh: '纸墨手账',
    weight: 1,
    keywords: ['paper', 'ink', 'editorial', 'journal', 'book', 'reading', 'archive', 'archival', 'parchment', 'washi', 'minimal', 'minimalist', 'monochrome', 'zen', 'literary', 'cream', 'ivory', 'beige', 'sand', '纸墨', '和纸', '暖纸', '手账', '纸质', '极简', '简约', '阅读', '水墨', '宣纸', '书卷', '素雅', '禅意', '纸'],
  },
]);

const OFFLINE_VIBE_RULES = buildRules([
  { vibe: 'glass', priority: 5, keywords: ['glass', 'glassmorphism', 'frosted', 'crystal', 'crystalline', 'translucent', 'liquid', 'prism', 'acrylic', 'transparent', '玻璃', '薄玻璃', '毛玻璃', '液态玻璃', '琉璃', '晶莹', '通透', '棱镜'] },
  { vibe: 'cyber', priority: 5, keywords: ['cyber', 'cyberpunk', 'neon', 'matrix', 'futuristic', 'hologram', 'hud', 'terminal', 'synthwave', 'arcade', 'glitch', '赛博', '霓虹', '矩阵', '终端', '科幻', '未来', '电竞'] },
  { vibe: 'nordic', priority: 4, keywords: ['nordic', 'scandinavian', 'frost', 'snow', 'glacier', 'arctic', 'polar', 'winter', 'ice', 'alpine', '北欧', '冰雪', '霜雪', '冰川', '极地', '冬日', '凛冬', '清冷'] },
  { vibe: 'pastel', priority: 4, keywords: ['pastel', 'dreamy', 'kawaii', 'cute', 'soft', 'cotton', 'candy', 'velvet', 'plush', 'chibi', 'sakura', 'macaron', '粉彩', '粉嫩', '软萌', '丝绒', '马卡龙', '棉花糖', '樱花', '梦幻', '甜美'] },
  { vibe: 'editorial', priority: 4, keywords: ['editorial', 'paper', 'ink', 'journal', 'reading', 'book', 'washi', 'minimal', 'minimalist', 'monochrome', 'zen', 'literary', 'archival', 'coffee shop', 'cafe', 'library', '纸墨', '暖纸', '和纸', '手账', '阅读', '书卷', '极简', '素雅', '禅意', '咖啡馆', '咖啡店', '书房'] },
  { vibe: 'midnight', priority: 3, keywords: ['midnight', 'obsidian', 'space', 'starlight', 'galaxy', 'cosmos', 'nebula', 'twilight', 'nocturnal', 'abyss', '午夜', '深空', '星际', '星空', '银河', '黑曜石', '暗夜', '暮色'] },
]);

const OFFLINE_HARMONY_RULES = buildRules([
  { harmony: 'monochrome', keywords: ['monochrome', 'monochromatic', 'mono', 'minimal', 'minimalist', 'single-color', 'grayscale', 'ink', '单色', '极简', '纯色', '黑白', '水墨', '素色'] },
  { harmony: 'complementary', keywords: ['complementary', 'bold', 'vibrant', 'vivid', 'punchy', 'clash', 'dynamic', 'neon', 'cyber', '互补', '撞色', '强烈', '鲜明', '赛博', '霓虹'] },
  { harmony: 'triadic', keywords: ['triadic', 'triad', 'colorful', 'rainbow', 'playful', 'festival', 'lively', 'pop', 'arcade', '三色', '多彩', '缤纷', '活泼', '波普'] },
  { harmony: 'split-complementary', keywords: ['split-complementary', 'split', 'rich', 'layered', '分裂互补', '层次', '丰富'] },
  { harmony: 'tetradic', keywords: ['tetradic', 'quartet', 'prism', 'kaleidoscope', 'aurora', 'spectrum', '四色', '棱镜', '万花筒', '光谱', '极光'] },
  { harmony: 'analogous', keywords: ['analogous', 'harmonious', 'calm', 'smooth', 'serene', 'soft', 'cohesive', 'gradient', 'gentle', '邻近色', '柔和', '平静', '舒缓', '协调', '渐变'] },
]);

const LIGHT_MODE_MATCHERS = Object.freeze([
  'light', 'bright', 'day', 'daytime', 'daylight', 'sunny', 'morning', 'paper', 'snow', 'pastel',
  'airy', 'white', 'ivory', 'cream', 'reading', 'cafe', 'coffee shop', 'spring', 'washi', 'editorial',
  '浅色', '亮色', '白天', '日间', '明亮', '晴朗', '清晨', '暖纸', '宣纸', '纸墨', '咖啡馆', '咖啡店', '奶油', '素雅', '春日', '和纸',
].map(kw => Object.freeze({ kw, test: compileMatcher(kw) })));

const DARK_MODE_MATCHERS = Object.freeze([
  'dark', 'night', 'midnight', 'twilight', 'nocturnal', 'obsidian', 'cyber', 'neon', 'matrix',
  'space', 'galaxy', 'starlight', 'deep', 'abyss', 'black', 'charcoal', 'shadow', 'rainy night', 'dim', 'amoled',
  '深色', '暗色', '暗黑', '夜晚', '午夜', '暗夜', '深夜', '星空', '星际', '深海', '黑曜石', '赛博', '霓虹', '雨夜',
].map(kw => Object.freeze({ kw, test: compileMatcher(kw) })));

const AAA_MATCHERS = Object.freeze([
  'aaa', 'high contrast', 'high-contrast', 'maximum contrast', 'ultra readable',
  'accessible', 'accessibility', 'a11y', 'low vision',
  '高对比', '高对比度', '超高对比', '无障碍', '护眼高对比', '极致清晰',
].map(kw => Object.freeze({ kw, test: compileMatcher(kw) })));

const NO_MOTION_MATCHERS = Object.freeze([
  'no motion', 'no-motion', 'reduced motion', 'static', 'still', 'motionless',
  '不要动效', '无动效', '关闭动效', '静止',
].map(kw => Object.freeze({ kw, test: compileMatcher(kw) })));

const RESTRAINED_MATCHERS = Object.freeze([
  'restrained', 'quiet', 'calm', 'focused', 'minimal distraction',
  '克制', '安静', '静谧', '低干扰', '专注',
].map(kw => Object.freeze({ kw, test: compileMatcher(kw) })));

const BUBBLE_FX_MATCHERS = Object.freeze([
  'bubble', 'bubbles', 'rising bubbles', '冒气泡', '气泡',
].map(kw => Object.freeze({ kw, test: compileMatcher(kw) })));

const VIBE_LABELS_ZH = Object.freeze({
  midnight: '星夜深空',
  glass: '通透玻璃',
  nordic: '北欧霜雪',
  pastel: '柔光粉彩',
  editorial: '纸墨手账',
  cyber: '赛博霓虹',
});

const HARMONY_LABELS_ZH = Object.freeze({
  analogous: '邻近色',
  complementary: '互补色',
  triadic: '三色系',
  'split-complementary': '分裂互补',
  monochrome: '单色系',
  tetradic: '四色系',
});

const VIBE_LABELS_EN = Object.freeze({
  midnight: 'Midnight',
  glass: 'Glass',
  nordic: 'Nordic',
  pastel: 'Pastel',
  editorial: 'Editorial',
  cyber: 'Cyber',
});

const HARMONY_LABELS_EN = Object.freeze({
  analogous: 'Analogous',
  complementary: 'Complementary',
  triadic: 'Triadic',
  'split-complementary': 'Split Complementary',
  monochrome: 'Monochrome',
  tetradic: 'Tetradic',
});

function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function expandNormalizedHex(digits) {
  const expanded = digits.length === 3
    ? digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2]
    : digits;
  return '#' + expanded.toLowerCase();
}

function sanitizeSafeLabel(raw, maxChars, fallback) {
  const rawStr = String(raw || '');
  if (/<script\b|\bon[a-z]+\s*=|javascript:|vbscript:|data:/i.test(rawStr)) {
    return fallback;
  }
  const stripped = rawStr
    .replace(/<[^>]*>/g, ' ')
    .replace(/(?:https?:|data:|file:|javascript:|vbscript:|blob:)[^\s]*/gi, ' ')
    .replace(/(?:url|expression)\s*\([^)]*\)/gi, ' ')
    .replace(/@import\b[^;\n]*/gi, ' ')
    .replace(/(?:^|\s)(?:\.\.[\\/]|\/(?:etc|usr|var|tmp|home|Users|private|System)\/|[a-zA-Z]:\\)[^\s]*/gi, ' ')
    .replace(/[\x00-\x1f\x7f<>`"'\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const clipped = stripped.slice(0, maxChars).trim();
  if (!clipped || UNSAFE_TEXT.test(clipped)) return fallback;
  return clipped;
}

/**
 * 100% offline, zero-API-key, deterministic prompt-to-theme synthesizer powered by
 * OKLCH color harmony (`generateHarmonyTheme`). Interprets EN & ZH natural-language
 * moods, keywords, explicit #hex seeds, and high-contrast AAA requests.
 *
 * @param {string} prompt
 * @param {{ lang?: 'en' | 'zh', defaultMode?: 'dark' | 'light' | 'auto', contrastTarget?: 'AA' | 'AAA' }} [options]
 */
export function synthesizeOfflinePromptTheme(prompt, options = {}) {
  if (typeof prompt !== 'string') throw new TypeError('Theme description must be a string');
  const cleanedFull = prompt.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleanedFull) throw new TypeError('Theme description cannot be empty');

  const safeOptions = isPlainObject(options) ? options : {};
  const bounded = cleanedFull.slice(0, 1200);
  const lower = bounded.toLowerCase();
  const promptHash = fnv1a32(lower);
  const isZh = safeOptions.lang === 'zh' || (safeOptions.lang !== 'en' && CJK_CHAR_RE.test(bounded));

  const matchedKeywords = [];
  const addKeyword = kw => {
    if (kw && !matchedKeywords.includes(kw)) matchedKeywords.push(kw);
  };

  // 1. Explicit #hex extraction
  const hexMatch = EXPLICIT_HEX_RE.exec(bounded);
  let explicitSeed = null;
  if (hexMatch) {
    explicitSeed = expandNormalizedHex(hexMatch[1]);
    addKeyword(explicitSeed);
  }

  // 2. Semantic color / mood profile matching
  const matchedProfiles = [];
  for (const profile of OFFLINE_COLOR_PROFILES) {
    const hits = [];
    for (const m of profile.matchers) {
      if (m.test(lower)) hits.push(m.kw);
    }
    if (hits.length) {
      matchedProfiles.push({ profile, hits, score: profile.weight * 10 + hits.length });
      for (const kw of hits.slice(0, 2)) addKeyword(kw);
    }
  }
  matchedProfiles.sort((a, b) => b.score - a.score);
  const primaryProfile = matchedProfiles[0]?.profile || null;

  // 3. Explicit vibe matching
  let matchedVibe = null;
  let bestVibeScore = 0;
  for (const rule of OFFLINE_VIBE_RULES) {
    let hitCount = 0;
    for (const m of rule.matchers) {
      if (m.test(lower)) {
        hitCount++;
        if (hitCount <= 2) addKeyword(m.kw);
      }
    }
    if (hitCount > 0) {
      const score = rule.priority * 10 + hitCount;
      if (score > bestVibeScore) {
        bestVibeScore = score;
        matchedVibe = rule.vibe;
      }
    }
  }

  // 4. Explicit harmony rule matching
  let matchedHarmony = null;
  for (const rule of OFFLINE_HARMONY_RULES) {
    for (const m of rule.matchers) {
      if (m.test(lower)) {
        addKeyword(m.kw);
        if (!matchedHarmony) matchedHarmony = rule.harmony;
        break;
      }
    }
  }

  // 5. Contrast target (AAA vs AA)
  let aaaRequested = safeOptions.contrastTarget === 'AAA';
  for (const m of AAA_MATCHERS) {
    if (m.test(lower)) {
      aaaRequested = true;
      addKeyword(m.kw);
      break;
    }
  }
  const contrastTarget = aaaRequested ? 'AAA' : 'AA';

  // 6. Mode inference (dark vs light)
  let lightScore = 0;
  let darkScore = 0;
  for (const m of LIGHT_MODE_MATCHERS) {
    if (m.test(lower)) {
      lightScore += (m.kw === 'light' || m.kw === '浅色' || m.kw === '亮色') ? 3 : 1;
    }
  }
  for (const m of DARK_MODE_MATCHERS) {
    if (m.test(lower)) {
      darkScore += (m.kw === 'dark' || m.kw === 'midnight' || m.kw === '深色' || m.kw === '暗色' || m.kw === '暗黑') ? 3 : 1;
    }
  }

  const vibe = matchedVibe
    || primaryProfile?.vibe
    || HARMONY_VIBES[promptHash % HARMONY_VIBES.length];

  const harmony = matchedHarmony
    || primaryProfile?.harmony
    || HARMONY_RULES[(promptHash >>> 4) % HARMONY_RULES.length];

  let mode;
  if (darkScore > lightScore) {
    mode = 'dark';
  } else if (lightScore > darkScore) {
    mode = 'light';
  } else if (darkScore > 0 && darkScore === lightScore) {
    mode = 'dark';
  } else if (primaryProfile?.mode) {
    mode = primaryProfile.mode;
  } else if (safeOptions.defaultMode === 'dark' || safeOptions.defaultMode === 'light') {
    mode = safeOptions.defaultMode;
  } else {
    mode = (vibe === 'editorial' || vibe === 'pastel' || vibe === 'nordic') ? 'light' : 'dark';
  }

  // 7. Seed derivation (explicit #hex > semantic profile with subtle deterministic hue nuance > hash fallback)
  let seed;
  if (explicitSeed) {
    seed = explicitSeed;
  } else if (primaryProfile) {
    const baseOklch = srgbToOklch(primaryProfile.seed);
    if (baseOklch.c < 0.025) {
      seed = primaryProfile.seed;
    } else {
      // Small deterministic ±5° OKLCH hue nuance so distinct prompts in the same mood family produce unique themes
      const hueNudge = ((promptHash % 11) - 5);
      seed = oklchToHex({ l: baseOklch.l, c: baseOklch.c, h: (baseOklch.h + hueNudge + 360) % 360 });
    }
  } else {
    const fallbackHue = promptHash % 360;
    const fallbackChroma = 0.13 + ((promptHash >>> 9) % 8) * 0.008;
    const fallbackL = 0.54 + ((promptHash >>> 14) % 7) * 0.02;
    seed = oklchToHex({ l: fallbackL, c: fallbackChroma, h: fallbackHue });
  }

  // 8. Safe localized display name & summary
  const fallbackName = isZh
    ? `${primaryProfile?.labelZh || VIBE_LABELS_ZH[vibe]} · ${HARMONY_LABELS_ZH[harmony]}`
    : `${primaryProfile?.labelEn || VIBE_LABELS_EN[vibe]} ${VIBE_LABELS_EN[vibe] === primaryProfile?.labelEn ? HARMONY_LABELS_EN[harmony] : VIBE_LABELS_EN[vibe]}`;
  const cleanSnippet = sanitizeSafeLabel(bounded, 42, '');
  const displayName = sanitizeSafeLabel(
    cleanSnippet && cleanSnippet.length >= 2 ? cleanSnippet : fallbackName,
    AI_THEME_LIMITS.maxNameChars,
    fallbackName,
  );
  const slug = `offline-${vibe}-${harmony}-${seed.slice(1)}`;

  // 9. Synthesize strict-valid, dual-mode WCAG-certified theme via OKLCH Harmony Engine
  const generated = generateHarmonyTheme({
    seed,
    harmony,
    vibe,
    mode,
    contrastTarget,
    name: displayName,
    slug,
  });

  // 10. Honor non-contrast motion / bubble / restraint cues cleanly without affecting WCAG ratios
  const recipe = structuredClone(generated.recipe);
  const wantsNoMotion = NO_MOTION_MATCHERS.some(m => m.test(lower));
  const wantsRestrained = RESTRAINED_MATCHERS.some(m => m.test(lower));
  const wantsBubbles = BUBBLE_FX_MATCHERS.some(m => m.test(lower));

  if (wantsNoMotion) {
    addKeyword(isZh ? '无动效' : 'no-motion');
    recipe.backdrop.effect = 'none';
    recipe.backdrop.forceEffect = false;
    recipe.typingFx.effect = 'none';
    recipe.mascot.motion = 'static';
    recipe.policy.assistantRestraint = 'strict';
  } else {
    if (wantsBubbles) {
      addKeyword(isZh ? '气泡动效' : 'bubble-rise');
      recipe.typingFx.effect = 'bubble-rise';
    }
    if (wantsRestrained) {
      recipe.policy.assistantRestraint = 'strict';
    }
  }

  const darkRatio = generated.contrast.dark.minRatio.toFixed(1);
  const lightRatio = generated.contrast.light.minRatio.toFixed(1);
  const summary = sanitizeSafeLabel(
    isZh
      ? `本地 OKLCH 合成（${VIBE_LABELS_ZH[vibe]} · ${HARMONY_LABELS_ZH[harmony]} · 种子 ${seed}），深色 ${generated.contrast.dark.grade} ${darkRatio}:1 / 浅色 ${generated.contrast.light.grade} ${lightRatio}:1。`
      : `Offline OKLCH synthesis (${VIBE_LABELS_EN[vibe]} · ${HARMONY_LABELS_EN[harmony]} · seed ${seed}), verified Dark ${generated.contrast.dark.grade} ${darkRatio}:1 & Light ${generated.contrast.light.grade} ${lightRatio}:1.`,
    AI_THEME_LIMITS.maxSummaryChars,
    `Offline OKLCH ${vibe} ${harmony} theme (${seed}).`,
  );
  recipe.meta.name = displayName;
  recipe.meta.description = summary;

  return {
    recipe,
    seed: generated.seed,
    harmony: generated.harmony,
    vibe: generated.vibe,
    mode: generated.mode,
    contrastTarget: generated.contrastTarget,
    contrast: generated.contrast,
    matchedKeywords: matchedKeywords.slice(0, 8),
    name: displayName,
    summary,
    palette: generated.palette,
    swatches: generated.swatches,
  };
}

/**
 * Pure reversible application of an offline synthesized harmony recipe onto the
 * user's current Studio recipe. Preserves wallpaper, custom avatars, custom
 * non-builtin model rules, active persona/status, and policy toggles.
 *
 * @param {object} currentRecipe
 * @param {{ recipe: object }} synthesized
 */
export function applyOfflineSynthesizedTheme(currentRecipe, synthesized) {
  const previous = normalizeRecipe(currentRecipe || {}, { strict: false });
  if (!isPlainObject(synthesized) || !isPlainObject(synthesized.recipe)) {
    throw new TypeError('Expected a synthesized offline theme result');
  }
  const merged = structuredClone(synthesized.recipe);
  const synthIds = new Set((merged.mascot?.modelBindings || []).map(b => b.id));
  const extraUserBindings = (previous.mascot?.modelBindings || []).filter(b => b && !synthIds.has(b.id));

  merged.persona = previous.persona;
  merged.status = previous.status;
  merged.backdrop.wallpaper = previous.backdrop.wallpaper;
  merged.backdrop.dim = previous.backdrop.dim;
  merged.backdrop.blur = previous.backdrop.blur;
  merged.backdrop.respectHostNative = previous.backdrop.respectHostNative;
  if (previous.backdrop.ambient === 'wallpaper') {
    merged.backdrop.ambient = 'wallpaper';
  }
  merged.mascot.customAvatars = structuredClone(previous.mascot.customAvatars);
  merged.mascot.assetPack = previous.mascot.assetPack;
  merged.mascot.bindMode = previous.mascot.bindMode;
  merged.mascot.singlePersona = previous.mascot.singlePersona;
  merged.mascot.modelBindings = [
    ...(merged.mascot.modelBindings || []),
    ...structuredClone(extraUserBindings),
  ];
  merged.policy.dedupeTurnMascot = previous.policy.dedupeTurnMascot;
  merged.policy.quietOnDialog = previous.policy.quietOnDialog;

  const recipe = normalizeRecipe(merged, { strict: true });
  const changes = summarizeRecipeDiff(previous, recipe);
  const darkAudit = auditRecipeContrast(recipe, { mode: 'dark' });
  const lightAudit = auditRecipeContrast(recipe, { mode: 'light' });
  return {
    previous,
    recipe,
    changes,
    contrast: { dark: darkAudit, light: lightAudit },
  };
}

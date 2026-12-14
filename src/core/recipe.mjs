import { BUILTIN_PRESETS } from '../presets/index.mjs';
import { REGISTRY, freezeCatalog } from './registry.mjs';
import { normalizeStatus } from './detect.mjs';
import { sanitizeImageUrl } from '../personas/assets.mjs';
import { validModelId, matchModel, modelPattern, modelEntries } from '../modules/mascot/matcher.mjs';

export { BUILTIN_PRESETS, REGISTRY };
export const RECIPE_SCHEMA_VERSION = 2;
export const DEFAULT_RECIPE = freezeCatalog({
  schemaVersion: 2, basePreset: 'imessage', mode: 'auto', persona: 'auto', status: 'auto',
  surface: {
    shape: 'rounded', border: 'hairline', palette: 'default', colorSource: 'follow-model',
    accent: '#5b6cff', opacity: 1, blur: 0, borderOpacity: 1, user: {}, assistant: {}, composer: {},
  },
  backdrop: {
    ambient: 'none', effect: 'none', intensity: 0.4, wallpaper: '', dim: 0.25, blur: 0,
    respectHostNative: true, forceEffect: false,
  },
  typingFx: { effect: 'none', anchor: 'composer-rim', intensity: 0.6, palette: 'follow-model', accent: '#a89aff' },
  ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
  mascot: {
    enabled: true, bindMode: 'per-model', singlePersona: 'gemini', assetPack: 'builtin-chibi',
    modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right',
    scale: 1, nameplate: 'minimal', motion: 'reactive',
  },
  policy: { scope: 'bubbles-only', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true, statusSignal: 'off' },
});

function recipeRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeRecipeFields(base, patch) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(patch || {})) {
    if (['__proto__', 'constructor', 'prototype'].includes(key) || value === undefined) continue;
    merged[key] = recipeRecord(value) ? mergeRecipeFields(recipeRecord(base[key]) ? base[key] : {}, value) : value;
  }
  return merged;
}

function invalidRecipe(strict, message, fallback) {
  if (strict) throw new TypeError(message);
  return fallback;
}

function recipeChoice(value, choices, fallback, key, strict) {
  return choices.includes(value) ? value : invalidRecipe(strict, `Unknown ${key}: ${value}. Choose ${choices.join(', ')}.`, fallback);
}

function recipeNumber(value, low, high, fallback, key, strict) {
  const number = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  return Number.isFinite(number) ? Math.max(low, Math.min(high, number)) : invalidRecipe(strict, `Invalid number for ${key}`, fallback);
}

function recipeColor(value, fallback, key, strict) {
  return typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)
    ? value : invalidRecipe(strict, `Invalid HEX color for ${key}`, fallback);
}

function recipeBoolean(value, fallback, key, strict) {
  return typeof value === 'boolean' ? value : invalidRecipe(strict, `Expected boolean for ${key}`, fallback);
}

function recipeSlots(value, strict, id) {
  const input = typeof value === 'string' ? { default: value } : value;
  if (!recipeRecord(input)) return invalidRecipe(strict, `Invalid avatar slots for ${id}`, {});
  const result = {};
  for (const [state, asset] of Object.entries(input)) {
    if (asset === null) continue;
    if (!['default', 'idle', 'thinking', 'done', 'error'].includes(state)) {
      invalidRecipe(strict, `Unknown avatar slot: ${id}.${state}`);
      continue;
    }
    const url = sanitizeImageUrl(asset);
    if (url) result[state] = url;
    else invalidRecipe(strict, `Invalid image URL for ${id}.${state}`);
  }
  return result;
}

function recipeBindings(input, strict) {
  if (!recipeRecord(input) && !Array.isArray(input)) return invalidRecipe(strict, 'Invalid modelBindings table', []);
  const count = Array.isArray(input) ? input.length : Object.keys(input).length;
  if (count > 32) return invalidRecipe(strict, 'Expected at most 32 model bindings', []);
  const result = new Map();
  for (const value of modelEntries(input)) {
    const rule = typeof value === 'string' ? { id: value } : value;
    if (!validModelId(rule?.id)) {
      invalidRecipe(strict, 'Invalid model binding id');
      continue;
    }
    const model = { id: rule.id };
    for (const key of ['name', 'character']) if (typeof rule[key] === 'string') model[key] = rule[key];
    for (const key of ['accent', 'accentDark']) {
      if (rule[key] != null) model[key] = recipeColor(rule[key], '#5b6cff', key, strict);
    }
    if (rule.avatars) model.avatars = recipeSlots(rule.avatars, strict, rule.id);
    if (rule.match != null) {
      const patterns = Array.isArray(rule.match) ? rule.match : [rule.match];
      if (patterns.length > 16) {
        invalidRecipe(strict, 'Expected at most 16 match patterns per model binding');
        continue;
      }
      model.match = [];
      for (const expr of patterns) {
        try {
          const pattern = modelPattern(expr);
          model.match.push(typeof expr === 'string' ? expr : { regex: pattern.source, flags: pattern.flags });
        } catch (error) { invalidRecipe(strict, `Invalid match rule for ${rule.id}: ${error.message}`); }
      }
    }
    result.set(model.id, model);
  }
  return [...result.values()];
}

function recipeAvatars(input, strict) {
  if (!recipeRecord(input)) return invalidRecipe(strict, 'Invalid customAvatars table', {});
  const result = {};
  for (const [id, slots] of Object.entries(input)) {
    if (!validModelId(id)) { invalidRecipe(strict, `Invalid avatar id: ${id}`); continue; }
    if (slots !== null) result[id] = recipeSlots(slots, strict, id);
  }
  return result;
}

// Translate v1 at the boundary. Once normalized, the recipe contains only JSON data.
function recipeOverrides(input, strict) {
  const fields = {};
  for (const key of ['mode', 'persona', 'status']) if (input[key] != null) fields[key] = input[key];
  if (input.scope !== undefined) fields.policy = { scope: input.scope };
  const mascot = {};
  if (input.showComposerMascot !== undefined) mascot.composerPlacement = input.showComposerMascot ? 'top-right' : 'off';
  if (input.characterPack === false) mascot.assetPack = 'builtin-svg';
  if (input.modelBindings !== undefined) mascot.modelBindings = input.modelBindings;
  if (input.customAvatars !== undefined) mascot.customAvatars = input.customAvatars ?? {};
  if (Object.keys(mascot).length) fields.mascot = mascot;
  const snow = input.snowfall ?? input.snowIntensity;
  if (snow !== undefined) {
    const intensity = recipeChoice(snow, ['off', 'gentle', 'blizzard'], 'gentle', 'snowfall', strict);
    fields.backdrop = intensity === 'off' ? { effect: 'none', forceEffect: false }
      : { effect: 'snowfall', intensity: intensity === 'blizzard' ? 1 : 0.4, forceEffect: true };
  }
  for (const key of ['surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'policy']) {
    if (input[key] === undefined) continue;
    if (!recipeRecord(input[key])) { invalidRecipe(strict, `Invalid ${key} section`); continue; }
    fields[key] = mergeRecipeFields(fields[key] || {}, input[key]);
  }
  if (input.backdrop?.effect !== undefined && input.backdrop.forceEffect === undefined) fields.backdrop.forceEffect = true;
  return fields;
}

function normalizeSurface(source, defaults, strict, override = false) {
  const result = {};
  for (const key of ['shape', 'border', 'palette', 'colorSource', 'accent', 'opacity', 'blur', 'borderOpacity', 'radius', 'minHeight', 'focusGlow']) {
    const value = source[key];
    if (value == null) {
      if (override || ['radius', 'minHeight', 'focusGlow'].includes(key)) continue;
    }
    if (REGISTRY.surfaces[key]) result[key] = recipeChoice(value, REGISTRY.surfaces[key], defaults[key], key, strict);
    else if (key === 'accent') result[key] = recipeColor(value, defaults[key], key, strict);
    else if (key === 'radius') result[key] = recipeNumber(value, 0, 36, 18, key, strict);
    else if (key === 'minHeight') result[key] = recipeNumber(value, 40, 180, 56, key, strict);
    else if (key === 'focusGlow') result[key] = recipeNumber(value, 0, 1, 0.25, key, strict);
    else result[key] = recipeNumber(value, 0, key === 'blur' ? 24 : 1, defaults[key], key, strict);
  }
  return result;
}

export function normalizeRecipe(input = {}, { strict = false } = {}) {
  if (!recipeRecord(input)) input = invalidRecipe(strict, 'Expected a recipe object', {});
  if (input.recipe !== undefined) {
    if (!recipeRecord(input.recipe)) invalidRecipe(strict, 'Expected recipe to be an object');
    const { recipe, ...overrides } = input;
    // Ignore opaque engine options (DOM roots, embedded asset packs, observers) when merging JSON.
    const base = normalizeRecipe(recipeRecord(recipe) ? recipe : {}, { strict });
    return patchRecipe(base, overrides, { strict });
  }
  if (input.schemaVersion !== undefined && ![1, 2].includes(input.schemaVersion)) invalidRecipe(strict, 'Unsupported recipe schemaVersion');
  const basePreset = recipeChoice(input.basePreset ?? input.preset ?? input.skin ?? 'imessage', Object.keys(BUILTIN_PRESETS), 'imessage', 'preset', strict);
  const defaults = mergeRecipeFields(DEFAULT_RECIPE, BUILTIN_PRESETS[basePreset]);
  const source = mergeRecipeFields(defaults, recipeOverrides(input, strict));
  const choice = (obj, key, values, base) => recipeChoice(obj[key], values, base[key], key, strict);
  const result = { schemaVersion: 2, basePreset, mode: choice(source, 'mode', ['auto', 'light', 'dark'], defaults),
    status: source.status === 'auto' ? 'auto' : normalizeStatus(source.status, null) ?? invalidRecipe(strict, `Unknown status: ${source.status}`, 'idle') };
  result.surface = normalizeSurface(source.surface, defaults.surface, strict);
  for (const role of ['user', 'assistant', 'composer']) {
    const overrides = source.surface[role] ?? {};
    if (!recipeRecord(overrides)) invalidRecipe(strict, `Invalid ${role} surface overrides`);
    result.surface[role] = normalizeSurface(overrides, result.surface, strict, true);
  }
  const b = source.backdrop, db = defaults.backdrop;
  result.backdrop = {
    ambient: choice(b, 'ambient', REGISTRY.ambient, db), effect: choice(b, 'effect', REGISTRY.backdrops, db),
    intensity: recipeNumber(b.intensity, 0, 1, db.intensity, 'backdrop.intensity', strict),
    wallpaper: b.wallpaper ? sanitizeImageUrl(b.wallpaper, { wallpaper: true }) || invalidRecipe(strict, 'Invalid wallpaper image URL', '') : '',
    dim: recipeNumber(b.dim, 0, 0.9, db.dim, 'dim', strict), blur: recipeNumber(b.blur, 0, 24, db.blur, 'blur', strict),
    respectHostNative: recipeBoolean(b.respectHostNative, db.respectHostNative, 'respectHostNative', strict),
    forceEffect: recipeBoolean(b.forceEffect, db.forceEffect, 'forceEffect', strict),
  };
  const fx = source.typingFx, df = defaults.typingFx;
  result.typingFx = {
    effect: choice(fx, 'effect', REGISTRY.typingFx, df), anchor: choice(fx, 'anchor', REGISTRY.anchors, df),
    palette: choice(fx, 'palette', REGISTRY.palettes, df), accent: recipeColor(fx.accent, df.accent, 'typingFx.accent', strict),
    intensity: recipeNumber(fx.intensity, 0, 1, df.intensity, 'typingFx.intensity', strict),
  };
  result.ornaments = {};
  for (const [key, values] of Object.entries(REGISTRY.ornaments)) result.ornaments[key] = choice(source.ornaments, key, values, defaults.ornaments);
  const m = source.mascot, dm = defaults.mascot;
  result.mascot = {
    enabled: recipeBoolean(m.enabled, true, 'mascot.enabled', strict), scale: recipeNumber(m.scale, 0.6, 1.5, dm.scale, 'scale', strict),
    modelBindings: recipeBindings(m.modelBindings, strict), customAvatars: recipeAvatars(m.customAvatars, strict),
  };
  for (const [key, values] of Object.entries(REGISTRY.mascot)) result.mascot[key] = choice(m, key, values, dm);
  const persona = label => matchModel(label, result.mascot.modelBindings, null)?.id || invalidRecipe(strict, `Unknown persona: ${label}`, 'gemini');
  result.mascot.singlePersona = persona(m.singlePersona);
  result.persona = source.persona === 'auto' ? 'auto' : persona(source.persona);
  const p = source.policy, dp = defaults.policy;
  result.policy = {
    scope: choice(p, 'scope', REGISTRY.scopes, dp), assistantRestraint: choice(p, 'assistantRestraint', REGISTRY.restraints, dp),
    dedupeTurnMascot: recipeBoolean(p.dedupeTurnMascot, true, 'dedupeTurnMascot', strict),
    quietOnDialog: recipeBoolean(p.quietOnDialog, true, 'quietOnDialog', strict),
    statusSignal: choice(p, 'statusSignal', REGISTRY.statusSignals, dp),
  };
  return result;
}

export function patchRecipe(current, patch = {}, options = {}) {
  if (patch.recipe) return normalizeRecipe(patch, options);
  const changedPreset = patch.basePreset ?? patch.skin ?? patch.preset;
  // Legacy skin switches keep the user's runtime state and personal character pack.
  const base = changedPreset ? {
    basePreset: changedPreset, mode: current.mode, persona: current.persona, status: current.status,
    mascot: { customAvatars: current.mascot.customAvatars, modelBindings: current.mascot.modelBindings,
      ...(patch.skin ? { composerPlacement: current.mascot.composerPlacement, assetPack: current.mascot.assetPack } : {}) },
    ...(patch.skin ? { policy: { scope: current.policy.scope } } : {}),
  } : current;
  const fields = recipeOverrides(patch, options.strict);
  if (!changedPreset && !Object.keys(fields).length) return current;
  const merged = mergeRecipeFields(base, fields);
  if (patch.customAvatars !== undefined) merged.mascot.customAvatars = patch.customAvatars ?? {};
  return normalizeRecipe(merged, options);
}

// Estimate the displayed custom fill over the host's light/dark stock. Keep text solid.
function customSurfaceInk(hex, opacity, mode) {
  const value = hex.length === 4 ? hex.slice(1).replace(/./g, digit => digit + digit) : hex.slice(1);
  const stock = mode === 'dark' ? [38, 41, 55] : [255, 255, 255];
  const linear = [0, 1, 2].map(i => {
    const foreground = parseInt(value.slice(i * 2, i * 2 + 2), 16);
    const channel = (opacity * foreground + (1 - opacity) * stock[i]) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  if ((luminance + 0.05) / 0.0585 >= 4.5) return '#14171c';
  return 1.05 / (luminance + 0.05) >= 4.5 ? '#ffffff' : '#000000';
}

export function resolveSurfaceVars(recipe, mode = 'light', accent) {
  const result = { '--ab-mascot-scale': String(recipe.mascot.scale) };
  if (accent) result['--ab-accent'] = recipeColor(accent, '#5b6cff', 'accent', false);
  for (const role of ['user', 'assistant', 'composer']) {
    const config = { ...recipe.surface, ...recipe.surface[role] };
    const prefix = '--ab-' + role;
    result[prefix + '-opacity'] = String(config.opacity);
    result[prefix + '-blur'] = config.blur + 'px';
    result[prefix + '-border-opacity'] = String(config.borderOpacity);
    result[prefix + '-custom-ink'] = customSurfaceInk(config.accent, config.opacity, mode);
    result[prefix + '-opacity-ink'] = mode !== 'dark' && config.opacity < 0.56 ? 'var(--ab-card-text)' : 'var(--ab-bubble-ink)';
    result[prefix + '-accent'] = config.colorSource === 'custom' ? config.accent :
      config.colorSource === 'neutral' ? (mode === 'dark' ? '#adb3be' : '#737b89') : 'var(--ab-accent)';
  }
  const comp = recipe.surface.composer || {};
  // Null clears a live override and is omitted from compiled CSS so var() can fall back.
  result['--ab-composer-custom-radius'] = comp.radius != null ? comp.radius + 'px' : null;
  result['--ab-composer-min-height'] = comp.minHeight != null ? comp.minHeight + 'px' : null;
  result['--ab-composer-focus-glow'] = String(comp.focusGlow ?? 0.25);
  return result;
}

export function recipeToCssVars(recipe) {
  return resolveSurfaceVars(recipe, recipe.mode);
}

import { createBubbleEngine } from './core/engine.mjs';
import { BUILTIN_PRESETS, normalizeRecipe, patchRecipe } from './core/recipe.mjs';
import { REGISTRY, freezeCatalog } from './core/registry.mjs';
import { auditRecipeContrast } from './core/contrast.mjs';
import { validateRecipe } from './core/validate.mjs';
import { matchModel } from './modules/mascot/matcher.mjs';

export const DEFAULT_ELEMENT_NAME = 'agent-bubbles-chat';
const DEFAULT_ARIA_LABEL = 'Agent Bubbles chat';
export const THEME_CSS_SPECIFIER = 'agent-bubbles/theme.css';
export const THEME_CSS_HREF = new URL('./modules/theme.css', import.meta.url).href;

const CUSTOM_ELEMENT_TAG_RE = /^[a-z][a-z0-9._-]*-[a-z0-9._-]*$/;
const THEME_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const FLAGSHIP_THEME_DEFINITIONS = {
  starship: {
    schemaVersion: 2,
    basePreset: 'cyber-neon',
    surface: {
      palette: 'starship',
      shape: 'sharp',
      border: 'glow-thin',
      opacity: 0.93,
      blur: 12,
      borderOpacity: 0.86,
      accent: '#a697ff',
      composer: { radius: 9, focusGlow: 0.44, minHeight: 56 },
    },
    backdrop: { effect: 'starship', intensity: 0.49 },
    typingFx: { effect: 'sparkles', anchor: 'caret', palette: 'custom', accent: '#8ff6ff', intensity: 0.9 },
    ornaments: { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
    mascot: { assetPack: 'builtin-chibi', assistantPlacement: 'pop-out', composerPlacement: 'top-right', scale: 1.2, nameplate: 'pill' },
    policy: { scope: 'bubbles+composer' },
  },
  'whale-fall': {
    schemaVersion: 2,
    basePreset: 'imessage',
    surface: {
      palette: 'whale-fall',
      shape: 'rounded',
      border: 'hairline',
      opacity: 0.88,
      blur: 15,
      borderOpacity: 0.86,
      accent: '#46cadd',
      composer: { radius: 19, focusGlow: 0.44, minHeight: 56 },
    },
    backdrop: { effect: 'whale-fall', intensity: 0.44 },
    typingFx: { effect: 'bubble-rise', anchor: 'caret', palette: 'custom', accent: '#64e5ff', intensity: 0.9 },
    ornaments: { tail: 'persona-chibi', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { assetPack: 'builtin-chibi', assistantPlacement: 'pop-out', composerPlacement: 'top-right', scale: 1.2, nameplate: 'minimal' },
    policy: { scope: 'bubbles+composer' },
  },
  'tokyo-rain': {
    schemaVersion: 2,
    basePreset: 'cyber-neon',
    surface: {
      palette: 'tokyo-rain',
      shape: 'rounded',
      border: 'glow-thin',
      opacity: 0.89,
      blur: 16,
      borderOpacity: 0.86,
      accent: '#ff75b8',
      composer: { radius: 19, focusGlow: 0.44, minHeight: 56 },
    },
    backdrop: { effect: 'tokyo-rain', intensity: 0.82 },
    typingFx: { effect: 'neon-pulse', anchor: 'caret', palette: 'custom', accent: '#ff69b6', intensity: 0.9 },
    ornaments: { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
    mascot: { assetPack: 'builtin-chibi', assistantPlacement: 'pop-out', composerPlacement: 'top-right', scale: 1.2, nameplate: 'pill' },
    policy: { scope: 'bubbles+composer' },
  },
  'kyoto-autumn': {
    schemaVersion: 2,
    basePreset: 'paper-journal',
    surface: {
      palette: 'kyoto-autumn',
      shape: 'paper',
      border: 'hairline',
      opacity: 0.96,
      blur: 2,
      borderOpacity: 0.86,
      accent: '#bc4527',
      composer: { radius: 11, focusGlow: 0.44, minHeight: 56 },
    },
    backdrop: { effect: 'kyoto-autumn', intensity: 0.31 },
    typingFx: { effect: 'maple-fall', anchor: 'caret', palette: 'custom', accent: '#e3522d', intensity: 0.9 },
    ornaments: { tail: 'none', innerFx: 'paper-stitch', cornerCharm: 'washi-tape', composerTop: 'none' },
    mascot: { assetPack: 'builtin-chibi', assistantPlacement: 'pop-out', composerPlacement: 'top-right', scale: 1.2, nameplate: 'stamp' },
    policy: { scope: 'bubbles+composer' },
  },
  'firefly-forest': {
    schemaVersion: 2,
    basePreset: 'imessage',
    surface: {
      palette: 'firefly-forest',
      shape: 'rounded',
      border: 'hairline',
      opacity: 0.9,
      blur: 8,
      borderOpacity: 0.86,
      accent: '#bcdc67',
      composer: { radius: 19, focusGlow: 0.44, minHeight: 56 },
    },
    backdrop: { effect: 'firefly-forest', intensity: 0.52 },
    typingFx: { effect: 'sparkles', anchor: 'caret', palette: 'custom', accent: '#e4ed79', intensity: 0.9 },
    ornaments: { tail: 'persona-chibi', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { assetPack: 'builtin-chibi', assistantPlacement: 'pop-out', composerPlacement: 'top-right', scale: 1.2, nameplate: 'pill' },
    policy: { scope: 'bubbles+composer' },
  },
  'liquid-glass': {
    schemaVersion: 2,
    basePreset: 'imessage',
    surface: {
      palette: 'liquid-glass',
      shape: 'rounded',
      border: 'hairline',
      opacity: 0.76,
      blur: 22,
      borderOpacity: 0.86,
      accent: '#6f8aff',
      composer: { radius: 32, focusGlow: 0.44, minHeight: 56 },
    },
    backdrop: { effect: 'liquid-glass', intensity: 0.31 },
    typingFx: { effect: 'prism', anchor: 'caret', palette: 'custom', accent: '#8cbcff', intensity: 0.9 },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { assetPack: 'builtin-chibi', assistantPlacement: 'pop-out', composerPlacement: 'top-right', scale: 1.2, nameplate: 'minimal' },
    policy: { scope: 'bubbles+composer' },
  },
};

const DEVELOPER_CLASSIC_DEFINITIONS = {
  'harness-focus': {
    schemaVersion: 2,
    basePreset: 'imessage',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'sharp',
      border: 'hairline',
      palette: 'default',
      colorSource: 'follow-model',
      accent: '#2563eb',
      opacity: 0.98,
      blur: 0,
      borderOpacity: 0.92,
      user: { colorSource: 'neutral', opacity: 0.98 },
      assistant: { opacity: 0.96 },
      composer: { opacity: 0.98, blur: 0, radius: 10, minHeight: 54, focusGlow: 0.24 },
    },
    backdrop: { ambient: 'none', effect: 'none', intensity: 0, wallpaper: '', dim: 0.2, blur: 0, respectHostNative: true, forceEffect: false },
    typingFx: { effect: 'none', anchor: 'composer-rim', intensity: 0, palette: 'follow-model', accent: '#2563eb' },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: false, bindMode: 'per-model', singlePersona: 'claude', assetPack: 'builtin-svg', modelBindings: [], customAvatars: {}, assistantPlacement: 'off', composerPlacement: 'off', scale: 1, nameplate: 'none', motion: 'static' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true, statusSignal: 'rail' },
  },
  'catppuccin-mocha': {
    schemaVersion: 2,
    basePreset: 'qq-chibi',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'hairline',
      palette: 'pastel-velvet',
      colorSource: 'follow-model',
      accent: '#cba6f7',
      opacity: 0.92,
      blur: 14,
      borderOpacity: 0.82,
      user: { opacity: 0.94 },
      assistant: { opacity: 0.9 },
      composer: { opacity: 0.94, blur: 16, radius: 22, minHeight: 58, focusGlow: 0.42 },
    },
    backdrop: { ambient: 'aurora-glow', effect: 'starlight', intensity: 0.24, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: true },
    typingFx: { effect: 'sparkles', anchor: 'caret', palette: 'custom', accent: '#cba6f7', intensity: 0.78 },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'claude', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'pill', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'tokyo-night-storm': {
    schemaVersion: 2,
    basePreset: 'cyber-neon',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'glow-thin',
      palette: 'cyber',
      colorSource: 'follow-model',
      accent: '#7aa2f7',
      opacity: 0.9,
      blur: 14,
      borderOpacity: 0.8,
      user: { opacity: 0.92 },
      assistant: { opacity: 0.88 },
      composer: { opacity: 0.92, blur: 16, radius: 18, minHeight: 56, focusGlow: 0.48 },
    },
    backdrop: { ambient: 'aurora-glow', effect: 'tokyo-rain', intensity: 0.32, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: true },
    typingFx: { effect: 'neon-pulse', anchor: 'caret', palette: 'custom', accent: '#7dcfff', intensity: 0.84 },
    ornaments: { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'gemini', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'pill', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'rose-pine-moon': {
    schemaVersion: 2,
    basePreset: 'sakura-breeze',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'hairline',
      palette: 'sakura',
      colorSource: 'follow-model',
      accent: '#c4a7e7',
      opacity: 0.9,
      blur: 14,
      borderOpacity: 0.78,
      user: { opacity: 0.92 },
      assistant: { opacity: 0.88 },
      composer: { opacity: 0.92, blur: 16, radius: 20, minHeight: 56, focusGlow: 0.38 },
    },
    backdrop: { ambient: 'aurora-glow', effect: 'starlight', intensity: 0.26, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: true },
    typingFx: { effect: 'sparkles', anchor: 'caret', palette: 'custom', accent: '#f6c177', intensity: 0.76 },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'claude', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'minimal', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'nord-aurora': {
    schemaVersion: 2,
    basePreset: 'winter-snow',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'hairline',
      palette: 'frost',
      colorSource: 'follow-model',
      accent: '#88c0d0',
      opacity: 0.92,
      blur: 14,
      borderOpacity: 0.82,
      user: { opacity: 0.9, blur: 12 },
      assistant: { opacity: 0.94, blur: 14 },
      composer: { opacity: 0.94, blur: 16, radius: 18, minHeight: 56, focusGlow: 0.4 },
    },
    backdrop: { ambient: 'aurora-glow', effect: 'snowfall', intensity: 0.22, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: true },
    typingFx: { effect: 'frost-melt', anchor: 'caret', palette: 'custom', accent: '#88c0d0', intensity: 0.8 },
    ornaments: { tail: 'none', innerFx: 'corner-frost', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'deepseek', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'minimal', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'gruvbox-warm': {
    schemaVersion: 2,
    basePreset: 'paper-journal',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'paper',
      border: 'hairline',
      palette: 'kyoto-autumn',
      colorSource: 'follow-model',
      accent: '#fabd2f',
      opacity: 0.96,
      blur: 4,
      borderOpacity: 0.85,
      user: { opacity: 0.96 },
      assistant: { opacity: 0.96 },
      composer: { opacity: 0.98, blur: 6, radius: 12, minHeight: 56, focusGlow: 0.36 },
    },
    backdrop: { ambient: 'dot-grid', effect: 'none', intensity: 0.3, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: false },
    typingFx: { effect: 'sparkles', anchor: 'caret', palette: 'custom', accent: '#fabd2f', intensity: 0.72 },
    ornaments: { tail: 'none', innerFx: 'paper-stitch', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'claude', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'stamp', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'dracula-prism': {
    schemaVersion: 2,
    basePreset: 'cyber-neon',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'glow-thin',
      palette: 'liquid-glass',
      colorSource: 'follow-model',
      accent: '#bd93f9',
      opacity: 0.86,
      blur: 18,
      borderOpacity: 0.86,
      user: { opacity: 0.88 },
      assistant: { opacity: 0.84 },
      composer: { opacity: 0.88, blur: 20, radius: 24, minHeight: 58, focusGlow: 0.46 },
    },
    backdrop: { ambient: 'aurora-glow', effect: 'starlight', intensity: 0.28, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: true },
    typingFx: { effect: 'prism', anchor: 'caret', palette: 'custom', accent: '#bd93f9', intensity: 0.86 },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'chatgpt', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'pill', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'one-dark-pro': {
    schemaVersion: 2,
    basePreset: 'imessage',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'hairline',
      palette: 'default',
      colorSource: 'follow-model',
      accent: '#61afef',
      opacity: 0.94,
      blur: 12,
      borderOpacity: 0.84,
      user: { opacity: 0.96 },
      assistant: { opacity: 0.92 },
      composer: { opacity: 0.95, blur: 14, radius: 16, minHeight: 56, focusGlow: 0.44 },
    },
    backdrop: { ambient: 'dot-grid', effect: 'none', intensity: 0.26, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: false },
    typingFx: { effect: 'aurora-ribbon', anchor: 'caret', palette: 'custom', accent: '#61afef', intensity: 0.8 },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'chatgpt', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'pill', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'solarized-dusk': {
    schemaVersion: 2,
    basePreset: 'imessage',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'hairline',
      palette: 'whale-fall',
      colorSource: 'follow-model',
      accent: '#2aa198',
      opacity: 0.92,
      blur: 14,
      borderOpacity: 0.84,
      user: { opacity: 0.94 },
      assistant: { opacity: 0.9 },
      composer: { opacity: 0.94, blur: 16, radius: 18, minHeight: 56, focusGlow: 0.4 },
    },
    backdrop: { ambient: 'aurora', effect: 'none', intensity: 0.28, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: false },
    typingFx: { effect: 'aurora-ribbon', anchor: 'caret', palette: 'custom', accent: '#2aa198', intensity: 0.76 },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'deepseek', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'minimal', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'monokai-pro': {
    schemaVersion: 2,
    basePreset: 'cyber-neon',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'sharp',
      border: 'glow-thin',
      palette: 'tokyo-rain',
      colorSource: 'follow-model',
      accent: '#ffd866',
      opacity: 0.91,
      blur: 14,
      borderOpacity: 0.84,
      user: { opacity: 0.93 },
      assistant: { opacity: 0.89 },
      composer: { opacity: 0.93, blur: 16, radius: 12, minHeight: 56, focusGlow: 0.46 },
    },
    backdrop: { ambient: 'dot-grid', effect: 'starlight', intensity: 0.2, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: true },
    typingFx: { effect: 'matrix-glyph', anchor: 'caret', palette: 'custom', accent: '#ffd866', intensity: 0.84 },
    ornaments: { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'gemini', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'pill', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
  'everforest-moss': {
    schemaVersion: 2,
    basePreset: 'imessage',
    mode: 'auto',
    persona: 'auto',
    status: 'auto',
    surface: {
      shape: 'rounded',
      border: 'hairline',
      palette: 'firefly-forest',
      colorSource: 'follow-model',
      accent: '#a7c080',
      opacity: 0.93,
      blur: 10,
      borderOpacity: 0.82,
      user: { opacity: 0.94 },
      assistant: { opacity: 0.92 },
      composer: { opacity: 0.95, blur: 12, radius: 18, minHeight: 56, focusGlow: 0.36 },
    },
    backdrop: { ambient: 'aurora', effect: 'firefly-forest', intensity: 0.24, wallpaper: '', dim: 0.25, blur: 0, respectHostNative: true, forceEffect: true },
    typingFx: { effect: 'sparkles', anchor: 'caret', palette: 'custom', accent: '#a7c080', intensity: 0.74 },
    ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'claude', assetPack: 'builtin-chibi', modelBindings: [], customAvatars: {}, assistantPlacement: 'inline', composerPlacement: 'top-right', scale: 1.05, nameplate: 'minimal', motion: 'reactive' },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
  },
};

function buildBuiltinThemes() {
  const entries = {};
  for (const [id, preset] of Object.entries(BUILTIN_PRESETS)) {
    entries[id] = normalizeRecipe({
      ...preset,
      policy: { ...(preset.policy || {}), scope: 'bubbles+composer' },
    }, { strict: true });
  }
  for (const [id, def] of Object.entries(FLAGSHIP_THEME_DEFINITIONS)) {
    entries[id] = normalizeRecipe(def, { strict: true });
  }
  for (const [id, def] of Object.entries(DEVELOPER_CLASSIC_DEFINITIONS)) {
    entries[id] = normalizeRecipe(def, { strict: true });
  }
  return freezeCatalog(entries);
}

export const BUILTIN_THEMES = buildBuiltinThemes();

const customThemes = new Map();

/**
 * Register a custom named recipe usable by `<agent-bubbles-chat theme="id">` or `setTheme(id)`.
 */
export function registerTheme(id, recipe) {
  if (typeof id !== 'string' || !THEME_ID_RE.test(id) || DANGEROUS_KEYS.has(id)) {
    throw new TypeError(`Invalid theme id "${id}". Expected a lowercase slug such as "my-theme".`);
  }
  const checked = validateRecipe(recipe, { strict: false });
  if (!checked.valid || !checked.normalized) {
    throw new TypeError(`Invalid theme recipe for "${id}": ${checked.errors.map(e => e.message).join('; ')}`);
  }
  const frozen = freezeCatalog(structuredClone(checked.normalized));
  customThemes.set(id, frozen);
  return structuredClone(frozen);
}

/**
 * Resolve a built-in or user-registered theme ID to a fresh normalized recipe clone, or null.
 */
export function resolveBuiltinTheme(id) {
  if (typeof id !== 'string') return null;
  const key = id.trim();
  if (!key || DANGEROUS_KEYS.has(key)) return null;
  if (customThemes.has(key)) return structuredClone(customThemes.get(key));
  if (Object.hasOwn(BUILTIN_THEMES, key)) return structuredClone(BUILTIN_THEMES[key]);
  return null;
}

/**
 * Return all available theme IDs (built-in presets, flagship themes, developer classics, and custom themes).
 */
export function listBuiltinThemes() {
  return [...new Set([...Object.keys(BUILTIN_THEMES), ...customThemes.keys()])];
}

/**
 * Generate minimal host stylesheet rules for `<agent-bubbles-chat>` (or a custom element tag name).
 * Pair this with `agent-bubbles/theme.css` (`<link rel="stylesheet" href=".../theme.css">` or bundler CSS import).
 */
export function createChatElementStyles(tagName = DEFAULT_ELEMENT_NAME) {
  const tag = typeof tagName === 'string' && CUSTOM_ELEMENT_TAG_RE.test(tagName)
    ? tagName
    : DEFAULT_ELEMENT_NAME;
  return [
    `/* Agent Bubbles host layout for <${tag}>.`,
    ' * Also include the core theme stylesheet once in your document:',
    ' *   <link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">',
    ` *   or with a bundler: import '${THEME_CSS_SPECIFIER}';`,
    ' */',
    `${tag} {`,
    '  display: block;',
    '  position: relative;',
    '  isolation: isolate;',
    '  box-sizing: border-box;',
    '}',
    `${tag} > :not([data-ab-managed="true"]) {`,
    '  position: relative;',
    '  z-index: 1;',
    '}',
    `${tag}:focus-visible,`,
    `${tag} :focus-visible {`,
    '  outline: 2px solid var(--ab-focus-color, var(--ab-accent, currentColor));',
    '  outline-offset: 2px;',
    '}',
    '@media (prefers-contrast: more) {',
    `  ${tag} [data-ab-role] {`,
    '    outline: 1px solid currentColor;',
    '  }',
    `  ${tag}:focus-visible,`,
    `  ${tag} :focus-visible {`,
    '    outline: 3px solid var(--ab-focus-color, var(--ab-accent, currentColor));',
    '    outline-offset: 2px;',
    '  }',
    '}',
    '@media (forced-colors: active) {',
    `  ${tag} {`,
    '    border: 1px solid CanvasText;',
    '    background-color: Canvas;',
    '    color: CanvasText;',
    '  }',
    `  ${tag} [data-ab-role] {`,
    '    border: 1px solid CanvasText;',
    '    background-color: Canvas;',
    '    color: CanvasText;',
    '  }',
    `  ${tag} [data-ab-managed="true"][data-ab-layer="backdrop"] {`,
    '    display: none !important;',
    '  }',
    `  ${tag}:focus-visible,`,
    `  ${tag} :focus-visible {`,
    '    outline: 2px solid Highlight;',
    '    outline-offset: 2px;',
    '  }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    `  ${tag},`,
    `  ${tag} * {`,
    '    animation: none !important;',
    '    transition: none !important;',
    '  }',
    '}',
  ].join('\n');
}

/**
 * Generate the encapsulated Shadow DOM stylesheet for `<agent-bubbles-chat>`.
 * Enforces semantic region layout inheritance, focus-visible rings, and OS
 * accessibility media queries (`prefers-reduced-motion`, `prefers-contrast`,
 * and `forced-colors`).
 */
function createChatShadowStyles() {
  return [
    ':host {',
    '  display: block;',
    '  position: relative;',
    '  isolation: isolate;',
    '  box-sizing: border-box;',
    '}',
    ':host([hidden]) {',
    '  display: none !important;',
    '}',
    '.ab-wc-region {',
    '  display: inherit;',
    '  flex-direction: inherit;',
    '  flex-wrap: inherit;',
    '  grid-template-columns: inherit;',
    '  grid-template-rows: inherit;',
    '  gap: inherit;',
    '  align-items: inherit;',
    '  align-content: inherit;',
    '  justify-items: inherit;',
    '  justify-content: inherit;',
    '  min-width: 0;',
    '  min-height: 100%;',
    '  width: 100%;',
    '  box-sizing: border-box;',
    '}',
    '::slotted(:not([data-ab-managed="true"])) {',
    '  position: relative;',
    '  z-index: 1;',
    '}',
    ':host(:focus-visible),',
    '.ab-wc-region:focus-visible,',
    '::slotted(:focus-visible) {',
    '  outline: 2px solid var(--ab-focus-color, var(--ab-accent, currentColor));',
    '  outline-offset: 2px;',
    '}',
    '@media (prefers-contrast: more) {',
    '  :host {',
    '    outline: 1px solid currentColor;',
    '  }',
    '  ::slotted([data-ab-role]) {',
    '    outline: 1px solid currentColor;',
    '  }',
    '  :host(:focus-visible),',
    '  .ab-wc-region:focus-visible,',
    '  ::slotted(:focus-visible) {',
    '    outline: 3px solid var(--ab-focus-color, var(--ab-accent, currentColor));',
    '    outline-offset: 2px;',
    '  }',
    '}',
    '@media (forced-colors: active) {',
    '  :host {',
    '    border: 1px solid CanvasText;',
    '    background-color: Canvas;',
    '    color: CanvasText;',
    '  }',
    '  .ab-wc-region {',
    '    color: CanvasText;',
    '  }',
    '  ::slotted([data-ab-role]) {',
    '    border: 1px solid CanvasText;',
    '    background-color: Canvas;',
    '    color: CanvasText;',
    '  }',
    '  ::slotted([data-ab-managed="true"][data-ab-layer="backdrop"]) {',
    '    display: none !important;',
    '  }',
    '  :host(:focus-visible),',
    '  .ab-wc-region:focus-visible,',
    '  ::slotted(:focus-visible) {',
    '    outline: 2px solid Highlight;',
    '    outline-offset: 2px;',
    '  }',
    '}',
    '@media (prefers-reduced-motion: reduce) {',
    '  :host,',
    '  .ab-wc-region,',
    '  ::slotted(*) {',
    '    animation: none !important;',
    '    transition: none !important;',
    '    scroll-behavior: auto !important;',
    '  }',
    '}',
  ].join('\n');
}

/**
 * Helper to create a `<link rel="stylesheet">` pointing to Agent Bubbles `theme.css`.
 */
export function createThemeStylesheetLink(doc = globalThis.document, href = THEME_CSS_HREF) {
  if (!doc || typeof doc.createElement !== 'function') return null;
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = String(href || THEME_CSS_HREF);
  link.setAttribute('data-ab-theme-css', 'true');
  return link;
}

// Track shared host <style> tags per root (Document or ShadowRoot) by tag name so
// disconnecting the last <agent-bubbles-chat> cleans up completely with zero leftovers.
const hostStyleRefs = new WeakMap();

function retainHostStyles(element) {
  const doc = element.ownerDocument;
  if (!doc || typeof doc.createElement !== 'function') return null;
  const rootNode = typeof element.getRootNode === 'function' ? element.getRootNode() : doc;
  const container = rootNode && rootNode.nodeType === 11 ? rootNode : (doc.head || doc.documentElement);
  if (!container) return null;
  const tag = (element.localName || DEFAULT_ELEMENT_NAME).toLowerCase();
  let map = hostStyleRefs.get(container);
  if (!map) hostStyleRefs.set(container, map = new Map());
  let entry = map.get(tag);
  if (!entry || !entry.styleEl.isConnected) {
    const styleEl = doc.createElement('style');
    styleEl.setAttribute('data-ab-element-styles', tag);
    styleEl.textContent = createChatElementStyles(tag);
    container.appendChild(styleEl);
    entry = { count: 0, styleEl };
    map.set(tag, entry);
  }
  entry.count += 1;
  return { container, tag };
}

function releaseHostStyles(ref) {
  if (!ref) return;
  const map = hostStyleRefs.get(ref.container);
  const entry = map?.get(ref.tag);
  if (!entry) return;
  entry.count = Math.max(0, entry.count - 1);
  if (entry.count === 0) {
    entry.styleEl.remove();
    map.delete(ref.tag);
    if (map.size === 0) hostStyleRefs.delete(ref.container);
  }
}

function parseBooleanAttribute(value) {
  if (value === null || value === undefined) return false;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === '' || normalized === 'true' || normalized === '1' || normalized === 'yes' || normalized === 'on') {
    return true;
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'no' || normalized === 'off') {
    return false;
  }
  return false;
}

function parseMascotValue(value) {
  if (typeof value === 'boolean') return { enabled: value };
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized || normalized === 'true' || normalized === 'on' || normalized === '1') {
    return { enabled: true };
  }
  if (normalized === 'false' || normalized === 'off' || normalized === 'none' || normalized === '0') {
    return { enabled: false };
  }
  if (REGISTRY.mascot.assetPack.includes(normalized)) {
    return { enabled: true, assetPack: normalized };
  }
  return null;
}

function parseTypingFxValue(value, currentRecipe) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized || normalized === 'none' || normalized === 'off' || normalized === 'false') {
    return { effect: 'none' };
  }
  if (!REGISTRY.typingFx.includes(normalized)) return null;
  const current = currentRecipe?.typingFx;
  return {
    effect: normalized,
    anchor: current?.anchor || 'caret',
    intensity: current && current.intensity > 0 ? current.intensity : 0.85,
  };
}

function parseModeValue(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toLowerCase();
  return ['auto', 'light', 'dark'].includes(normalized) ? normalized : null;
}

function parseScopeValue(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toLowerCase();
  return REGISTRY.scopes.includes(normalized) ? normalized : null;
}

function parseBackdropValue(value) {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized || normalized === 'none' || normalized === 'off') {
    return { effect: 'none', forceEffect: false };
  }
  if (!REGISTRY.backdrops.includes(normalized)) return null;
  return { effect: normalized, forceEffect: true };
}

function resolveModelToPersona(model, recipe) {
  if (model === null || model === undefined) return 'auto';
  const text = String(model).trim();
  if (!text || text.toLowerCase() === 'auto') return 'auto';
  const matched = matchModel(text, recipe?.mascot?.modelBindings || [], null);
  return matched?.id || null;
}

const BaseHTMLElement = typeof globalThis.HTMLElement === 'function'
  ? globalThis.HTMLElement
  : class HTMLElementShim {};

export class AgentBubblesChatElement extends BaseHTMLElement {
  static get observedAttributes() {
    return ['theme', 'preset', 'mode', 'typing-fx', 'mascot', 'zen', 'persona', 'model', 'status', 'scope', 'backdrop', 'label', 'aria-label'];
  }

  constructor() {
    super();
    this._engine = null;
    this._connected = false;
    this._reflecting = false;
    this._styleRef = null;
    this._shadow = null;
    this._regionEl = null;
    this._themeId = 'imessage';
    this._recipe = resolveBuiltinTheme('imessage');
    this._zen = false;
    this._hasCustomRecipe = false;
    this._modelHint = null;
    if (typeof this.attachShadow === 'function') {
      this._ensureShadowDom();
    }
  }

  _resolveAriaLabel() {
    const aria = this._readAttr('aria-label');
    if (aria && aria.trim()) return aria.trim();
    const label = this._readAttr('label');
    if (label && label.trim()) return label.trim();
    return DEFAULT_ARIA_LABEL;
  }

  _syncAriaLabel() {
    if (!this._regionEl) return;
    this._regionEl.setAttribute('aria-label', this._resolveAriaLabel());
  }

  _ensureShadowDom() {
    if (this._shadow && this._regionEl) return this._shadow;
    if (typeof this.attachShadow !== 'function') return null;
    const doc = this.ownerDocument || globalThis.document;
    if (!doc || typeof doc.createElement !== 'function') return null;

    const shadow = this.shadowRoot || this.attachShadow({ mode: 'open' });
    let region = typeof shadow.querySelector === 'function'
      ? shadow.querySelector('.ab-wc-region[role="region"]')
      : null;

    if (!region) {
      const styleEl = doc.createElement('style');
      styleEl.setAttribute('data-ab-shadow-styles', 'true');
      styleEl.textContent = createChatShadowStyles();

      region = doc.createElement('div');
      region.className = 'ab-wc-region';
      region.setAttribute('part', 'region');
      region.setAttribute('role', 'region');
      region.setAttribute('aria-label', this._resolveAriaLabel());

      const slot = doc.createElement('slot');
      region.appendChild(slot);
      shadow.append(styleEl, region);
    }

    this._shadow = shadow;
    this._regionEl = region;
    this._syncAriaLabel();
    return shadow;
  }

  _readAttr(name) {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  _hasAttr(name) {
    return typeof this.hasAttribute === 'function' ? this.hasAttribute(name) : false;
  }

  _reflectAttr(name, value) {
    if (typeof this.setAttribute !== 'function') return;
    const prev = this._reflecting;
    this._reflecting = true;
    try {
      if (value === null || value === undefined) {
        if (this.hasAttribute(name)) this.removeAttribute(name);
      } else {
        const next = String(value);
        if (this.getAttribute(name) !== next) this.setAttribute(name, next);
      }
    } finally {
      this._reflecting = prev;
    }
  }

  _composeFromAttributes(baseThemeId, { includeSceneAttrs = true } = {}) {
    const requestedTheme = baseThemeId ?? this._readAttr('theme') ?? this._readAttr('preset') ?? this._themeId ?? 'imessage';
    const resolved = resolveBuiltinTheme(requestedTheme);
    const themeId = resolved ? String(requestedTheme).trim() : this._themeId || 'imessage';
    let next = resolved || resolveBuiltinTheme(themeId) || resolveBuiltinTheme('imessage');

    const patch = {};
    const mode = parseModeValue(this._readAttr('mode'));
    if (mode) patch.mode = mode;

    const scope = parseScopeValue(this._readAttr('scope'));
    if (scope) patch.policy = { scope };

    const mascot = parseMascotValue(this._readAttr('mascot'));
    if (mascot) patch.mascot = mascot;

    const status = this._readAttr('status');
    if (status && status.trim()) patch.status = status.trim();

    const modelAttr = this._readAttr('model') ?? this._readAttr('persona');
    if (modelAttr !== null) {
      const persona = resolveModelToPersona(modelAttr, next);
      if (persona) {
        patch.persona = persona;
        this._modelHint = null;
      } else {
        this._modelHint = String(modelAttr).trim();
      }
    }

    if (includeSceneAttrs) {
      const typingFx = parseTypingFxValue(this._readAttr('typing-fx'), next);
      if (typingFx) patch.typingFx = typingFx;

      const backdrop = parseBackdropValue(this._readAttr('backdrop'));
      if (backdrop) patch.backdrop = backdrop;
    }

    if (Object.keys(patch).length) {
      next = patchRecipe(next, patch);
    }

    this._themeId = themeId;
    return next;
  }

  _emitChange(detail = {}) {
    if (typeof this.dispatchEvent !== 'function' || typeof globalThis.CustomEvent !== 'function') return;
    const recipe = this.getRecipe();
    this.dispatchEvent(new globalThis.CustomEvent('ab-change', {
      bubbles: true,
      composed: true,
      detail: {
        theme: this._themeId,
        recipe,
        zen: this.isZen(),
        status: recipe.status,
        model: this._modelHint || recipe.persona,
        ...detail,
      },
    }));
  }

  connectedCallback() {
    if (this._connected) return;
    this._connected = true;
    this._ensureShadowDom();
    this._syncAriaLabel();
    this._styleRef = retainHostStyles(this);

    if (!this._hasCustomRecipe) {
      this._recipe = this._composeFromAttributes(undefined, { includeSceneAttrs: true });
    }
    if (this._hasAttr('zen')) {
      this._zen = parseBooleanAttribute(this._readAttr('zen'));
    }

    this._engine = createBubbleEngine(this, this._recipe).mount();
    if (this._modelHint) {
      this._engine.refresh({ persona: this._modelHint });
    }
    if (this._zen) {
      this._engine.setZen(true);
    }
    this._recipe = this._engine.getRecipe();
    this._emitChange({ reason: 'mount' });
  }

  disconnectedCallback() {
    if (!this._connected && !this._engine) return;
    this._zen = this._engine ? this._engine.isZen() : this._zen;
    this._connected = false;
    if (this._engine) {
      this._engine.destroy();
      this._engine = null;
    }
    releaseHostStyles(this._styleRef);
    this._styleRef = null;
  }

  _ensureRecipeSynced() {
    if (!this._connected && !this._hasCustomRecipe) {
      this._recipe = this._composeFromAttributes(undefined, { includeSceneAttrs: true });
    }
    return this._engine ? this._engine.getRecipe() : this._recipe;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue || this._reflecting) return;

    if (name === 'aria-label' || name === 'label') {
      this._syncAriaLabel();
      return;
    }

    if (name === 'zen') {
      const nextZen = parseBooleanAttribute(newValue);
      this._zen = nextZen;
      if (this._engine) this._engine.setZen(nextZen);
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (!this._connected) {
      if (name === 'theme' || name === 'preset') {
        this._hasCustomRecipe = false;
      }
      // Initial attributes parsed before connectedCallback are resolved cleanly on mount.
      return;
    }

    if (name === 'theme' || name === 'preset') {
      const candidate = (newValue ?? '').trim() || 'imessage';
      if (!resolveBuiltinTheme(candidate)) return;
      this._hasCustomRecipe = false;
      const next = this._composeFromAttributes(candidate, { includeSceneAttrs: false });
      this._recipe = next;
      this._engine.applyRecipe({ recipe: next });
      if (name === 'preset' && this._hasAttr('theme')) this._reflectAttr('theme', candidate);
      if (name === 'theme' && this._hasAttr('preset')) this._reflectAttr('preset', candidate);
      if (this._hasAttr('typing-fx')) {
        this._reflectAttr('typing-fx', next.typingFx.effect);
      }
      if (this._hasAttr('backdrop')) {
        this._reflectAttr('backdrop', next.backdrop.effect);
      }
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (name === 'mode') {
      const mode = parseModeValue(newValue) || 'auto';
      this._engine.setMode(mode);
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (name === 'typing-fx') {
      const typingFx = parseTypingFxValue(newValue ?? 'none', this._recipe);
      if (!typingFx) return;
      this._engine.setTypingFx(typingFx);
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (name === 'mascot') {
      const mascot = parseMascotValue(newValue ?? 'true');
      if (!mascot) return;
      this._engine.setMascot(mascot);
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (name === 'status') {
      const status = (newValue ?? '').trim() || 'auto';
      this._engine.setStatus(status);
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (name === 'persona' || name === 'model') {
      const persona = resolveModelToPersona(newValue, this._recipe);
      if (persona) {
        this._modelHint = null;
        this._engine.setPersona(persona);
      } else {
        this._modelHint = String(newValue).trim();
        this._engine.setPersona('auto');
        this._engine.refresh({ persona: this._modelHint });
      }
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (name === 'scope') {
      const scope = parseScopeValue(newValue) || 'bubbles+composer';
      this._engine.setPolicy({ scope });
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
      return;
    }

    if (name === 'backdrop') {
      const backdrop = parseBackdropValue(newValue ?? 'none');
      if (!backdrop) return;
      this._engine.setBackdrop(backdrop);
      this._recipe = this._engine.getRecipe();
      this._emitChange({ reason: 'attribute', attribute: name, oldValue, newValue });
    }
  }

  /** Switch to any built-in preset, flagship theme, developer classic, or registered theme ID. */
  setTheme(id) {
    if (typeof id !== 'string' || !id.trim()) {
      throw new TypeError('setTheme(id) expects a non-empty theme ID string.');
    }
    const key = id.trim();
    const resolved = resolveBuiltinTheme(key);
    if (!resolved) {
      throw new RangeError(`Unknown Agent Bubbles theme "${key}". Available themes: ${listBuiltinThemes().join(', ')}.`);
    }
    this._hasCustomRecipe = false;
    const next = this._composeFromAttributes(key, { includeSceneAttrs: false });
    this._recipe = next;
    this._reflectAttr('theme', key);
    if (this._hasAttr('typing-fx')) {
      this._reflectAttr('typing-fx', next.typingFx.effect);
    }
    if (this._hasAttr('backdrop')) {
      this._reflectAttr('backdrop', next.backdrop.effect);
    }
    if (this._engine) {
      this._engine.applyRecipe({ recipe: next });
      if (this._modelHint) this._engine.refresh({ persona: this._modelHint });
      this._recipe = this._engine.getRecipe();
    }
    this._emitChange({ reason: 'theme', theme: key });
    return this;
  }

  /** Apply a partial recipe patch or a full recipe JSON object. */
  applyRecipe(patch = {}) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new TypeError('applyRecipe(patch) expects a recipe or patch object.');
    }
    const base = this._ensureRecipeSynced();
    this._hasCustomRecipe = true;
    const next = patch.recipe
      ? normalizeRecipe(patch)
      : patchRecipe(base, patch);
    this._recipe = next;
    if (this._engine) {
      this._engine.applyRecipe({ recipe: next });
      this._recipe = this._engine.getRecipe();
    }
    if (this._hasAttr('mode')) this._reflectAttr('mode', this._recipe.mode);
    if (this._hasAttr('typing-fx')) this._reflectAttr('typing-fx', this._recipe.typingFx.effect);
    if (this._hasAttr('status')) this._reflectAttr('status', this._recipe.status);
    this._emitChange({ reason: 'recipe' });
    return this;
  }

  /** Return a fresh deep clone of the active normalized recipe. */
  getRecipe() {
    return structuredClone(this._ensureRecipeSynced());
  }

  /** Run a WCAG 2.1 contrast audit on the active recipe. */
  auditContrast(options = {}) {
    return auditRecipeContrast(this.getRecipe(), options);
  }

  /** Validate the active recipe with `validateRecipe`. */
  validate(options = {}) {
    return validateRecipe(this.getRecipe(), options);
  }

  /** Update agent activity status (`auto`, `idle`, `thinking`, `done`, `error`). */
  setStatus(status) {
    const nextStatus = typeof status === 'string' && status.trim() ? status.trim() : 'auto';
    const base = this._ensureRecipeSynced();
    this._recipe = patchRecipe(base, { status: nextStatus });
    this._reflectAttr('status', this._recipe.status);
    if (this._engine) {
      this._engine.setStatus(this._recipe.status);
      this._recipe = this._engine.getRecipe();
    }
    this._emitChange({ reason: 'status' });
    return this;
  }

  /** Update the active model/persona (accepts persona IDs or model names like `"Claude 3.7"`). */
  setModel(model) {
    const raw = model === null || model === undefined ? 'auto' : String(model).trim() || 'auto';
    const current = this._ensureRecipeSynced();
    const resolved = resolveModelToPersona(raw, current);
    if (resolved) {
      this._modelHint = null;
      this._recipe = patchRecipe(current, { persona: resolved });
      this._reflectAttr('model', resolved);
      if (this._engine) {
        this._engine.setPersona(resolved);
        this._recipe = this._engine.getRecipe();
      }
    } else {
      this._modelHint = raw;
      this._recipe = patchRecipe(current, { persona: 'auto' });
      this._reflectAttr('model', raw);
      if (this._engine) {
        this._engine.setPersona('auto');
        this._engine.refresh({ persona: raw });
        this._recipe = this._engine.getRecipe();
      }
    }
    this._emitChange({ reason: 'model' });
    return this;
  }

  setPersona(persona) {
    return this.setModel(persona);
  }

  setMode(mode) {
    const nextMode = parseModeValue(mode) || 'auto';
    const base = this._ensureRecipeSynced();
    this._recipe = patchRecipe(base, { mode: nextMode });
    this._reflectAttr('mode', nextMode);
    if (this._engine) {
      this._engine.setMode(nextMode);
      this._recipe = this._engine.getRecipe();
    }
    this._emitChange({ reason: 'mode' });
    return this;
  }

  setTypingFx(value) {
    const base = this._ensureRecipeSynced();
    const typingFx = parseTypingFxValue(value, base);
    if (!typingFx) throw new TypeError(`Unknown typing FX: ${String(value)}`);
    if (typeof value === 'object' && value !== null) this._hasCustomRecipe = true;
    this._recipe = patchRecipe(base, { typingFx });
    this._reflectAttr('typing-fx', this._recipe.typingFx.effect);
    if (this._engine) {
      this._engine.setTypingFx(typingFx);
      this._recipe = this._engine.getRecipe();
    }
    this._emitChange({ reason: 'typing-fx' });
    return this;
  }

  setMascot(value) {
    const mascot = parseMascotValue(value);
    if (!mascot) throw new TypeError(`Invalid mascot configuration: ${String(value)}`);
    const base = this._ensureRecipeSynced();
    if (typeof value === 'object' && value !== null) this._hasCustomRecipe = true;
    this._recipe = patchRecipe(base, { mascot });
    if (typeof value === 'string') this._reflectAttr('mascot', value);
    else if (typeof value === 'boolean') this._reflectAttr('mascot', value ? 'true' : 'off');
    if (this._engine) {
      this._engine.setMascot(mascot);
      this._recipe = this._engine.getRecipe();
    }
    this._emitChange({ reason: 'mascot' });
    return this;
  }

  setZen(enabled) {
    const nextZen = Boolean(enabled);
    this._zen = nextZen;
    this._reflectAttr('zen', String(nextZen));
    if (this._engine) this._engine.setZen(nextZen);
    this._emitChange({ reason: 'zen' });
    return nextZen;
  }

  toggleZen() {
    return this.setZen(!this.isZen());
  }

  isZen() {
    return this._engine ? this._engine.isZen() : this._zen;
  }

  refresh(hostState = {}, patch) {
    if (patch) this.applyRecipe(patch);
    if (this._engine) {
      this._engine.refresh(hostState);
      this._recipe = this._engine.getRecipe();
    }
    return this;
  }

  get engine() { return this._engine; }
  get theme() { return this._themeId; }
  set theme(value) { this.setTheme(value); }
  get preset() { return this._themeId; }
  set preset(value) { this.setTheme(value); }
  get mode() { return this.getRecipe().mode; }
  set mode(value) { this.setMode(value); }
  get typingFx() { return this.getRecipe().typingFx.effect; }
  set typingFx(value) { this.setTypingFx(value); }
  get mascot() { return this._readAttr('mascot') ?? (this.getRecipe().mascot.enabled ? this.getRecipe().mascot.assetPack : 'off'); }
  set mascot(value) { this.setMascot(value); }
  get zen() { return this.isZen(); }
  set zen(value) { this.setZen(value); }
  get status() { return this.getRecipe().status; }
  set status(value) { this.setStatus(value); }
  get model() { return this._modelHint || this.getRecipe().persona; }
  set model(value) { this.setModel(value); }
  get persona() { return this.getRecipe().persona; }
  set persona(value) { this.setModel(value); }
  get label() { return this._resolveAriaLabel(); }
  set label(value) {
    const trimmed = value === null || value === undefined ? '' : String(value).trim();
    this._reflectAttr('label', trimmed || null);
    this._syncAriaLabel();
  }
}

/**
 * Safely register the `<agent-bubbles-chat>` Custom Element when `customElements` is available.
 * Safe no-op (returns `null`) in Node / SSR environments without `HTMLElement` or `customElements`.
 */
export function registerAgentBubblesElement(name = DEFAULT_ELEMENT_NAME, registry = globalThis.customElements) {
  if (typeof name !== 'string' || !CUSTOM_ELEMENT_TAG_RE.test(name)) {
    throw new TypeError(`Invalid custom element tag name "${name}". Custom element names must contain a hyphen (e.g. "agent-bubbles-chat").`);
  }
  if (typeof globalThis.HTMLElement !== 'function' || !registry || typeof registry.define !== 'function') {
    return null;
  }
  const existing = typeof registry.get === 'function' ? registry.get(name) : undefined;
  if (existing) return existing;

  // customElements.define rejects registering the exact same class constructor under two tag names.
  const isDefaultName = name === DEFAULT_ELEMENT_NAME;
  const alreadyBound = typeof registry.getName === 'function'
    ? Boolean(registry.getName(AgentBubblesChatElement))
    : false;
  const ctor = isDefaultName && !alreadyBound
    ? AgentBubblesChatElement
    : class extends AgentBubblesChatElement {};

  registry.define(name, ctor);
  return ctor;
}

if (typeof globalThis.HTMLElement === 'function' && typeof globalThis.customElements?.define === 'function') {
  registerAgentBubblesElement(DEFAULT_ELEMENT_NAME, globalThis.customElements);
}

import { normalizeRecipe } from './recipe.mjs';
import { auditRecipeContrast, contrastRatio } from './contrast.mjs';
import { validateRecipe } from './validate.mjs';

export const HARMONY_RULES = Object.freeze([
  'analogous',
  'complementary',
  'triadic',
  'split-complementary',
  'monochrome',
  'tetradic',
]);

export const HARMONY_VIBES = Object.freeze([
  'midnight',
  'glass',
  'nordic',
  'pastel',
  'editorial',
  'cyber',
]);

const VALID_MODES = Object.freeze(['dark', 'light', 'auto']);
const CONTRAST_TARGETS = Object.freeze({
  AA: 4.5,
  AAA: 7.0,
});

const HOST_STOCK = Object.freeze({
  light: '#ffffff',
  dark: '#262937',
});

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SEED_HEX_RE = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const GAMUT_EPS = 1e-5;
const ACHROMATIC_EPS = 1e-6;
const SEED_ACHROMATIC_THRESHOLD = 0.015;
const SAFETY_MARGIN = 0.05;

const RULE_OFFSETS = Object.freeze({
  analogous: Object.freeze([0, 30, 330, 60]),
  complementary: Object.freeze([0, 180, 15, 195]),
  triadic: Object.freeze([0, 120, 240, 60]),
  'split-complementary': Object.freeze([0, 150, 210, 30]),
  monochrome: Object.freeze([0, 0, 0, 0]),
  tetradic: Object.freeze([0, 90, 180, 270]),
});

const RULE_LABELS = Object.freeze({
  analogous: 'Analogous',
  complementary: 'Complementary',
  triadic: 'Triadic',
  'split-complementary': 'Split Complementary',
  monochrome: 'Monochrome',
  tetradic: 'Tetradic',
});

const VIBE_PROFILES = Object.freeze({
  midnight: Object.freeze({
    label: 'Midnight',
    tagline: 'deep atmospheric twilight surfaces with aurora ribbon glow',
    basePreset: 'imessage',
    palette: 'starship',
    aaaUserPalette: null,
    shape: 'rounded',
    border: 'glow-thin',
    opacity: 0.92,
    userOpacity: 0.94,
    assistantOpacity: 0.90,
    composerOpacity: 0.94,
    blur: 14,
    composerBlur: 16,
    borderOpacity: 0.86,
    composerRadius: 22,
    composerMinHeight: 56,
    composerFocusGlow: 0.44,
    ambient: 'aurora',
    backdropEffect: 'starlight',
    backdropIntensity: 0.30,
    typingFx: 'aurora-ribbon',
    typingIntensity: 0.78,
    innerFx: 'none',
    nameplate: 'minimal',
    fallbackHue: 268,
    dark: Object.freeze({
      bgL: 0.145,
      surfaceL: 0.19,
      elevatedL: 0.235,
      codeBgL: 0.125,
      userBubbleL: 0.30,
      surfaceChroma: 0.024,
      userBubbleChroma: 0.09,
      accentChromaMin: 0.11,
      accentChromaMax: 0.19,
      accentPrefL: 0.78,
      accentPrefLAaa: 0.85,
      mutedL: 0.74,
      borderL: 0.34,
      borderSubtleL: 0.26,
    }),
    light: Object.freeze({
      bgL: 0.975,
      surfaceL: 0.992,
      elevatedL: 0.955,
      codeBgL: 0.945,
      userBubbleL: 0.44,
      surfaceChroma: 0.014,
      userBubbleChroma: 0.13,
      accentChromaMin: 0.11,
      accentChromaMax: 0.19,
      accentPrefL: 0.46,
      accentPrefLAaa: 0.34,
      mutedL: 0.44,
      borderL: 0.82,
      borderSubtleL: 0.90,
    }),
  }),
  glass: Object.freeze({
    label: 'Glass',
    tagline: 'frosted crystalline translucency with specular prism keystrokes',
    basePreset: 'imessage',
    palette: 'liquid-glass',
    aaaUserPalette: null,
    shape: 'rounded',
    border: 'hairline',
    opacity: 0.86,
    userOpacity: 0.88,
    assistantOpacity: 0.84,
    composerOpacity: 0.88,
    blur: 20,
    composerBlur: 22,
    borderOpacity: 0.86,
    composerRadius: 26,
    composerMinHeight: 56,
    composerFocusGlow: 0.46,
    ambient: 'aurora-glow',
    backdropEffect: 'liquid-glass',
    backdropIntensity: 0.32,
    typingFx: 'prism',
    typingIntensity: 0.82,
    innerFx: 'none',
    nameplate: 'minimal',
    fallbackHue: 242,
    dark: Object.freeze({
      bgL: 0.165,
      surfaceL: 0.215,
      elevatedL: 0.26,
      codeBgL: 0.145,
      userBubbleL: 0.33,
      surfaceChroma: 0.022,
      userBubbleChroma: 0.085,
      accentChromaMin: 0.10,
      accentChromaMax: 0.18,
      accentPrefL: 0.80,
      accentPrefLAaa: 0.86,
      mutedL: 0.76,
      borderL: 0.38,
      borderSubtleL: 0.29,
    }),
    light: Object.freeze({
      bgL: 0.978,
      surfaceL: 0.994,
      elevatedL: 0.962,
      codeBgL: 0.950,
      userBubbleL: 0.46,
      surfaceChroma: 0.012,
      userBubbleChroma: 0.12,
      accentChromaMin: 0.10,
      accentChromaMax: 0.18,
      accentPrefL: 0.47,
      accentPrefLAaa: 0.35,
      mutedL: 0.45,
      borderL: 0.84,
      borderSubtleL: 0.91,
    }),
  }),
  nordic: Object.freeze({
    label: 'Nordic',
    tagline: 'calm muted polar slate with frost-melt keystrokes',
    basePreset: 'winter-snow',
    palette: 'frost',
    aaaUserPalette: 'liquid-glass',
    shape: 'rounded',
    border: 'hairline',
    opacity: 0.92,
    userOpacity: 0.92,
    assistantOpacity: 0.94,
    composerOpacity: 0.94,
    blur: 12,
    composerBlur: 14,
    borderOpacity: 0.82,
    composerRadius: 18,
    composerMinHeight: 56,
    composerFocusGlow: 0.38,
    ambient: 'aurora-glow',
    backdropEffect: 'snowfall',
    backdropIntensity: 0.22,
    typingFx: 'frost-melt',
    typingIntensity: 0.76,
    innerFx: 'corner-frost',
    nameplate: 'pill',
    fallbackHue: 220,
    dark: Object.freeze({
      bgL: 0.175,
      surfaceL: 0.22,
      elevatedL: 0.265,
      codeBgL: 0.155,
      userBubbleL: 0.31,
      surfaceChroma: 0.015,
      userBubbleChroma: 0.055,
      accentChromaMin: 0.06,
      accentChromaMax: 0.115,
      accentPrefL: 0.74,
      accentPrefLAaa: 0.84,
      mutedL: 0.75,
      borderL: 0.36,
      borderSubtleL: 0.28,
    }),
    light: Object.freeze({
      bgL: 0.968,
      surfaceL: 0.990,
      elevatedL: 0.948,
      codeBgL: 0.938,
      userBubbleL: 0.43,
      surfaceChroma: 0.010,
      userBubbleChroma: 0.075,
      accentChromaMin: 0.06,
      accentChromaMax: 0.115,
      accentPrefL: 0.44,
      accentPrefLAaa: 0.34,
      mutedL: 0.43,
      borderL: 0.82,
      borderSubtleL: 0.89,
    }),
  }),
  pastel: Object.freeze({
    label: 'Pastel',
    tagline: 'soft airy velvet chroma with fireflies and sakura bursts',
    basePreset: 'qq-chibi',
    palette: 'pastel-velvet',
    aaaUserPalette: null,
    shape: 'pill',
    border: 'double',
    opacity: 0.92,
    userOpacity: 0.94,
    assistantOpacity: 0.90,
    composerOpacity: 0.94,
    blur: 12,
    composerBlur: 14,
    borderOpacity: 0.82,
    composerRadius: 24,
    composerMinHeight: 56,
    composerFocusGlow: 0.40,
    ambient: 'fireflies',
    backdropEffect: 'sakura-rain',
    backdropIntensity: 0.26,
    typingFx: 'sakura-burst',
    typingIntensity: 0.76,
    innerFx: 'none',
    nameplate: 'pill',
    fallbackHue: 325,
    dark: Object.freeze({
      bgL: 0.17,
      surfaceL: 0.215,
      elevatedL: 0.26,
      codeBgL: 0.15,
      userBubbleL: 0.31,
      surfaceChroma: 0.022,
      userBubbleChroma: 0.065,
      accentChromaMin: 0.075,
      accentChromaMax: 0.135,
      accentPrefL: 0.81,
      accentPrefLAaa: 0.86,
      mutedL: 0.76,
      borderL: 0.37,
      borderSubtleL: 0.29,
    }),
    light: Object.freeze({
      bgL: 0.978,
      surfaceL: 0.994,
      elevatedL: 0.958,
      codeBgL: 0.952,
      userBubbleL: 0.925,
      surfaceChroma: 0.016,
      userBubbleChroma: 0.04,
      accentChromaMin: 0.08,
      accentChromaMax: 0.14,
      accentPrefL: 0.46,
      accentPrefLAaa: 0.35,
      mutedL: 0.44,
      borderL: 0.84,
      borderSubtleL: 0.91,
    }),
  }),
  editorial: Object.freeze({
    label: 'Editorial',
    tagline: 'crisp ink and archival paper typography with ink-ripple motion',
    basePreset: 'paper-journal',
    palette: 'journal',
    aaaUserPalette: null,
    shape: 'paper',
    border: 'hairline',
    opacity: 0.98,
    userOpacity: 0.98,
    assistantOpacity: 0.98,
    composerOpacity: 0.98,
    blur: 0,
    composerBlur: 0,
    borderOpacity: 0.90,
    composerRadius: 12,
    composerMinHeight: 56,
    composerFocusGlow: 0.28,
    ambient: 'dot-grid',
    backdropEffect: 'none',
    backdropIntensity: 0.20,
    typingFx: 'ink-ripple',
    typingIntensity: 0.68,
    innerFx: 'paper-stitch',
    nameplate: 'stamp',
    fallbackHue: 55,
    dark: Object.freeze({
      bgL: 0.15,
      surfaceL: 0.195,
      elevatedL: 0.24,
      codeBgL: 0.13,
      userBubbleL: 0.27,
      surfaceChroma: 0.010,
      userBubbleChroma: 0.04,
      accentChromaMin: 0.065,
      accentChromaMax: 0.13,
      accentPrefL: 0.78,
      accentPrefLAaa: 0.85,
      mutedL: 0.74,
      borderL: 0.35,
      borderSubtleL: 0.27,
    }),
    light: Object.freeze({
      bgL: 0.972,
      surfaceL: 0.992,
      elevatedL: 0.952,
      codeBgL: 0.942,
      userBubbleL: 0.935,
      surfaceChroma: 0.011,
      userBubbleChroma: 0.028,
      accentChromaMin: 0.07,
      accentChromaMax: 0.135,
      accentPrefL: 0.43,
      accentPrefLAaa: 0.33,
      mutedL: 0.42,
      borderL: 0.81,
      borderSubtleL: 0.89,
    }),
  }),
  cyber: Object.freeze({
    label: 'Cyber',
    tagline: 'crisp electric neon accents with matrix-glyph HUD energy',
    basePreset: 'cyber-neon',
    palette: 'cyber',
    aaaUserPalette: null,
    shape: 'sharp',
    border: 'glow-thin',
    opacity: 0.94,
    userOpacity: 0.96,
    assistantOpacity: 0.92,
    composerOpacity: 0.96,
    blur: 12,
    composerBlur: 14,
    borderOpacity: 0.92,
    composerRadius: 10,
    composerMinHeight: 56,
    composerFocusGlow: 0.56,
    ambient: 'dot-grid',
    backdropEffect: 'starlight',
    backdropIntensity: 0.36,
    typingFx: 'matrix-glyph',
    typingIntensity: 0.86,
    innerFx: 'hud-reticle',
    nameplate: 'pill',
    fallbackHue: 195,
    dark: Object.freeze({
      bgL: 0.125,
      surfaceL: 0.17,
      elevatedL: 0.215,
      codeBgL: 0.105,
      userBubbleL: 0.27,
      surfaceChroma: 0.026,
      userBubbleChroma: 0.11,
      accentChromaMin: 0.14,
      accentChromaMax: 0.24,
      accentPrefL: 0.79,
      accentPrefLAaa: 0.84,
      mutedL: 0.74,
      borderL: 0.36,
      borderSubtleL: 0.26,
    }),
    light: Object.freeze({
      bgL: 0.980,
      surfaceL: 0.996,
      elevatedL: 0.960,
      codeBgL: 0.950,
      userBubbleL: 0.41,
      surfaceChroma: 0.012,
      userBubbleChroma: 0.16,
      accentChromaMin: 0.14,
      accentChromaMax: 0.23,
      accentPrefL: 0.46,
      accentPrefLAaa: 0.34,
      mutedL: 0.43,
      borderL: 0.82,
      borderSubtleL: 0.90,
    }),
  }),
});

const PERSONA_BINDING_ORDER = Object.freeze([
  Object.freeze({ id: 'gemini', name: 'Gemini', character: 'gemini', slot: 'accent' }),
  Object.freeze({ id: 'claude', name: 'Claude', character: 'claude', slot: 'secondary' }),
  Object.freeze({ id: 'chatgpt', name: 'ChatGPT', character: 'chatgpt', slot: 'tertiary' }),
  Object.freeze({ id: 'deepseek', name: 'DeepSeek', character: 'deepseek', slot: 'companion' }),
]);

// ---------------------------------------------------------------------------
// Input validation & prototype-pollution defenses
// ---------------------------------------------------------------------------

function assertSafePlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Expected ${label} to be a plain object.`);
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError(`${label} has a disallowed custom prototype.`);
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      throw new TypeError(`${label} contains disallowed prototype-polluting key "${key}".`);
    }
  }
  return value;
}

function normalizeSeedHex(input) {
  if (typeof input !== 'string') {
    throw new TypeError('Invalid seed hex color: expected a 3-digit or 6-digit hex string (e.g. "#7c3aed", "7c3aed", or "#f0a").');
  }
  if (input.length > 64) {
    throw new RangeError('Invalid hex color: input exceeds maximum length.');
  }
  const trimmed = input.trim();
  if (!SEED_HEX_RE.test(trimmed)) {
    throw new RangeError(`Invalid hex color "${input}". Expected a 3-digit or 6-digit hex string (e.g. "#7c3aed", "7c3aed", or "#f0a").`);
  }
  const digits = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const expanded = digits.length === 3
    ? digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2]
    : digits;
  return '#' + expanded.toLowerCase();
}

function normalizeHue(deg) {
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped === 0 ? 0 : wrapped;
}

function validateEnum(value, allowed, label) {
  if (typeof value !== 'string') {
    throw new TypeError(`Expected ${label} to be a string. Valid options: ${allowed.join(', ')}.`);
  }
  if (!allowed.includes(value)) {
    throw new RangeError(`Unknown ${label} "${value}". Expected one of: ${allowed.join(', ')}.`);
  }
  return value;
}

function sanitizeDisplayName(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') {
    throw new TypeError('Expected name to be a string.');
  }
  const cleaned = value
    .slice(0, 256)
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/[<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim();
  return cleaned || fallback;
}

function sanitizeSlug(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') {
    throw new TypeError('Expected slug to be a string.');
  }
  const cleaned = value
    .slice(0, 256)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  if (!cleaned || DANGEROUS_KEYS.has(cleaned)) return fallback;
  return cleaned;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function gradeForRatio(ratio) {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'WARN';
  return 'FAIL';
}

// ---------------------------------------------------------------------------
// Exact sRGB <-> Linear RGB <-> OKLab <-> OKLCH Color Math
// ---------------------------------------------------------------------------

function srgbChannelToLinear(channel) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function linearChannelToSrgb(linear) {
  const clamped = clamp(linear, 0, 1);
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * (clamped ** (1 / 2.4)) - 0.055;
}

function linearRgbToHex(r, g, b) {
  const rb = Math.round(linearChannelToSrgb(r) * 255);
  const gb = Math.round(linearChannelToSrgb(g) * 255);
  const bb = Math.round(linearChannelToSrgb(b) * 255);
  return '#'
    + clamp(rb, 0, 255).toString(16).padStart(2, '0')
    + clamp(gb, 0, 255).toString(16).padStart(2, '0')
    + clamp(bb, 0, 255).toString(16).padStart(2, '0');
}

function oklchToLinearRgb(l, c, h) {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const lPrime = l + 0.3963377774 * a + 0.2158037573 * b;
  const mPrime = l - 0.1055613458 * a - 0.0638541728 * b;
  const sPrime = l - 0.0894841775 * a - 1.2914855480 * b;

  const lCubed = lPrime * lPrime * lPrime;
  const mCubed = mPrime * mPrime * mPrime;
  const sCubed = sPrime * sPrime * sPrime;

  return {
    r: +4.0767416621 * lCubed - 3.3077115913 * mCubed + 0.2309699292 * sCubed,
    g: -1.2684380046 * lCubed + 2.6097574011 * mCubed - 0.3413193965 * sCubed,
    b: -0.0041960863 * lCubed - 0.7034186147 * mCubed + 1.7076147010 * sCubed,
  };
}

function isInSrgbGamut({ r, g, b }, eps = 0) {
  return r >= -eps && r <= 1 + eps
    && g >= -eps && g <= 1 + eps
    && b >= -eps && b <= 1 + eps;
}

/**
 * Convert an sRGB HEX string (#RGB, RGB, #RRGGBB, or RRGGBB) into OKLCH { l, c, h }.
 * Lightness `l` is in [0, 1], chroma `c` >= 0, hue `h` is in [0, 360).
 */
export function srgbToOklch(hex) {
  const normalized = normalizeSeedHex(hex);
  if (normalized === '#000000') return { l: 0, c: 0, h: 0 };
  if (normalized === '#ffffff') return { l: 1, c: 0, h: 0 };

  const r = srgbChannelToLinear(parseInt(normalized.slice(1, 3), 16) / 255);
  const g = srgbChannelToLinear(parseInt(normalized.slice(3, 5), 16) / 255);
  const b = srgbChannelToLinear(parseInt(normalized.slice(5, 7), 16) / 255);

  const lLin = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const mLin = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const sLin = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const lPrime = Math.cbrt(lLin);
  const mPrime = Math.cbrt(mLin);
  const sPrime = Math.cbrt(sLin);

  const L = clamp(0.2104542553 * lPrime + 0.7936177850 * mPrime - 0.0040720468 * sPrime, 0, 1);
  const a = 1.9779984951 * lPrime - 2.4285922050 * mPrime + 0.4505937099 * sPrime;
  const bLab = 0.0259040371 * lPrime + 0.7827717662 * mPrime - 0.8086757660 * sPrime;

  const cRaw = Math.hypot(a, bLab);
  if (cRaw < ACHROMATIC_EPS) {
    return { l: L, c: 0, h: 0 };
  }
  const h = normalizeHue((Math.atan2(bLab, a) * 180) / Math.PI);
  return { l: L, c: cRaw, h };
}

/**
 * Convert an OKLCH color { l, c, h } into a lowercase 6-digit sRGB HEX string.
 * Out-of-gamut colors are mapped into the sRGB cube via binary-search chroma reduction,
 * strictly preserving perceptual lightness `l` and hue `h`.
 */
export function oklchToHex(color) {
  assertSafePlainObject(color, 'OKLCH color');
  const { l, c, h = 0 } = color;
  if (typeof l !== 'number' || !Number.isFinite(l)) {
    throw new TypeError('Expected OKLCH lightness `l` to be a finite number in [0, 1].');
  }
  if (l < 0 || l > 1) {
    throw new RangeError(`OKLCH lightness l=${l} is out of range [0, 1].`);
  }
  if (typeof c !== 'number' || !Number.isFinite(c)) {
    throw new TypeError('Expected OKLCH chroma `c` to be a finite non-negative number.');
  }
  if (c < 0) {
    throw new RangeError(`OKLCH chroma c=${c} must be >= 0.`);
  }
  if (typeof h !== 'number' || !Number.isFinite(h)) {
    throw new TypeError('Expected OKLCH hue `h` to be a finite number.');
  }

  if (l <= 0) return '#000000';
  if (l >= 1) return '#ffffff';

  const hue = normalizeHue(h);
  const direct = oklchToLinearRgb(l, c, hue);
  if (isInSrgbGamut(direct, GAMUT_EPS)) {
    return linearRgbToHex(direct.r, direct.g, direct.b);
  }

  // Binary search chroma in [0, min(c, 0.5)] — no sRGB color exceeds OKLCH chroma ~0.34,
  // so capping the upper bound preserves 1e-10 precision even for extreme chroma inputs.
  let low = 0;
  let high = Math.min(c, 0.5);
  let best = oklchToLinearRgb(l, 0, hue);
  for (let i = 0; i < 32; i++) {
    const mid = (low + high) * 0.5;
    const candidate = oklchToLinearRgb(l, mid, hue);
    if (isInSrgbGamut(candidate, 0)) {
      best = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }
  return linearRgbToHex(best.r, best.g, best.b);
}

// ---------------------------------------------------------------------------
// Color-Theory Harmony Hue Derivation
// ---------------------------------------------------------------------------

/**
 * Derive deterministic primary, secondary, accent, and companion hues in [0, 360)
 * from a seed hue angle and color harmony rule.
 */
export function deriveHarmonyHues(seedHue, rule = 'analogous') {
  if (typeof seedHue !== 'number' || !Number.isFinite(seedHue)) {
    throw new TypeError('Expected seedHue to be a finite number.');
  }
  validateEnum(rule, HARMONY_RULES, 'harmony rule');
  const base = normalizeHue(seedHue);
  const offsets = RULE_OFFSETS[rule];
  const primary = normalizeHue(base + offsets[0]);
  const secondary = normalizeHue(base + offsets[1]);
  const accent = normalizeHue(base + offsets[2]);
  const companion = normalizeHue(base + offsets[3]);
  return {
    rule,
    seedHue: base,
    primary,
    secondary,
    accent,
    companion,
    hues: [primary, secondary, accent, companion],
  };
}

// ---------------------------------------------------------------------------
// OKLCH Contrast Optimization & Dual-Mode Palette Synthesis
// ---------------------------------------------------------------------------

function minContrastAgainst(foreground, backgrounds) {
  let lowest = Infinity;
  for (const bg of backgrounds) {
    const ratio = contrastRatio(foreground, bg);
    if (ratio < lowest) lowest = ratio;
  }
  return lowest;
}

/**
 * Search OKLCH lightness `L` (preserving hue `H` and chroma `C` via gamut clipping)
 * to satisfy `>= minRatio` against every surface in `surfaces` plus optional `extraCheck`.
 */
function optimizeOklchForContrast({
  hue,
  chroma,
  preferredL,
  surfaces,
  minRatio,
  direction,
  extraCheck = null,
}) {
  const target = minRatio + SAFETY_MARGIN;
  const passes = (hex, threshold) =>
    minContrastAgainst(hex, surfaces) >= threshold && (!extraCheck || extraCheck(hex));

  const initial = oklchToHex({ l: clamp(preferredL, 0, 1), c: chroma, h: hue });
  if (passes(initial, minRatio)) return initial;

  const searchInDirection = (dir, searchChroma, threshold) => {
    if (dir === 'lighter') {
      const startL = clamp(preferredL, 0, 1);
      // Binary search for the lowest L in [startL, 1] that satisfies all lower-bound checks.
      let low = startL;
      let high = 1;
      let best = null;
      const whiteHex = oklchToHex({ l: 1, c: 0, h: hue });
      if (passes(whiteHex, threshold)) best = whiteHex;
      for (let i = 0; i < 28; i++) {
        const mid = (low + high) * 0.5;
        const hex = oklchToHex({ l: mid, c: searchChroma, h: hue });
        if (passes(hex, threshold)) {
          best = hex;
          high = mid;
        } else {
          low = mid;
        }
      }
      if (!best) {
        // Also scan downward from startL in case preferredL exceeded an upper bound.
        let low2 = 0.25;
        let high2 = startL;
        for (let i = 0; i < 28; i++) {
          const mid = (low2 + high2) * 0.5;
          const hex = oklchToHex({ l: mid, c: searchChroma, h: hue });
          if (passes(hex, threshold)) {
            best = hex;
            low2 = mid;
          } else {
            high2 = mid;
          }
        }
      }
      return best;
    }

    // dir === 'darker': binary search for the highest L in [0, startL] that passes.
    const startL = clamp(preferredL, 0, 1);
    let low = 0;
    let high = startL;
    let best = null;
    const blackHex = '#000000';
    if (passes(blackHex, threshold)) best = blackHex;
    for (let i = 0; i < 28; i++) {
      const mid = (low + high) * 0.5;
      const hex = oklchToHex({ l: mid, c: searchChroma, h: hue });
      if (passes(hex, threshold)) {
        best = hex;
        low = mid;
      } else {
        high = mid;
      }
    }
    return best;
  };

  for (const threshold of [target, minRatio]) {
    for (const scale of [1, 0.72, 0.45, 0]) {
      const found = searchInDirection(direction, chroma * scale, threshold);
      if (found) return found;
    }
  }

  // Deterministic extreme pole fallback (guaranteed max possible WCAG contrast).
  const whiteMin = minContrastAgainst('#ffffff', surfaces);
  const blackMin = minContrastAgainst('#000000', surfaces);
  return whiteMin >= blackMin ? '#ffffff' : '#000000';
}

function pickAccessibleInk({ hue, chroma, backgrounds, minRatio }) {
  const whiteMin = minContrastAgainst('#ffffff', backgrounds);
  const blackMin = minContrastAgainst('#000000', backgrounds);
  const useLightInk = whiteMin >= blackMin;
  return optimizeOklchForContrast({
    hue,
    chroma: Math.min(chroma, 0.014),
    preferredL: useLightInk ? 0.965 : 0.165,
    surfaces: backgrounds,
    minRatio,
    direction: useLightInk ? 'lighter' : 'darker',
  });
}

function computeChromaSet(seedC, harmony, modeProfile) {
  const isNeutralMonochrome = harmony === 'monochrome' && seedC < SEED_ACHROMATIC_THRESHOLD;
  if (isNeutralMonochrome) {
    return {
      surface: 0,
      userBubble: 0,
      primary: 0,
      secondary: 0,
      tertiary: 0,
      companion: 0,
      border: 0,
      ink: 0,
    };
  }

  const normalizedSeedC = seedC < SEED_ACHROMATIC_THRESHOLD
    ? (modeProfile.accentChromaMin + modeProfile.accentChromaMax) * 0.45
    : clamp(
      modeProfile.accentChromaMin + (seedC / 0.28) * (modeProfile.accentChromaMax - modeProfile.accentChromaMin),
      modeProfile.accentChromaMin,
      modeProfile.accentChromaMax,
    );

  if (harmony === 'monochrome') {
    return {
      surface: modeProfile.surfaceChroma * 0.85,
      userBubble: modeProfile.userBubbleChroma * 0.85,
      primary: normalizedSeedC,
      secondary: normalizedSeedC * 0.70,
      tertiary: normalizedSeedC * 0.46,
      companion: normalizedSeedC * 0.24,
      border: modeProfile.surfaceChroma * 1.15,
      ink: 0.010,
    };
  }

  return {
    surface: modeProfile.surfaceChroma,
    userBubble: modeProfile.userBubbleChroma,
    primary: normalizedSeedC,
    secondary: normalizedSeedC * 0.95,
    tertiary: normalizedSeedC * 0.92,
    companion: normalizedSeedC * 0.86,
    border: modeProfile.surfaceChroma * 1.35,
    ink: 0.012,
  };
}

function buildModePalette({ mode, seedOklch, hues, harmony, vibeProfile, minRatio }) {
  const isDark = mode === 'dark';
  const mp = vibeProfile[mode];
  const chroma = computeChromaSet(seedOklch.c, harmony, mp);
  const hostStock = HOST_STOCK[mode];
  const isAaa = minRatio >= 7;

  // Surfaces & containers
  const background = oklchToHex({ l: mp.bgL, c: chroma.surface, h: hues.primary });
  const surface = oklchToHex({ l: mp.surfaceL, c: chroma.surface * 0.92, h: hues.primary });
  const surfaceElevated = oklchToHex({ l: mp.elevatedL, c: chroma.surface * 0.95, h: hues.primary });
  const assistantBubble = oklchToHex({
    l: mp.surfaceL,
    c: chroma.surface * 0.82,
    h: hues.companion,
  });
  const composer = surfaceElevated;
  const codeBg = oklchToHex({ l: mp.codeBgL, c: chroma.surface * 0.85, h: hues.primary });

  // User bubble fill: adjust slightly if AAA needs stronger polarity on mid-lightness bubbles.
  let userBubbleL = mp.userBubbleL;
  if (!isDark && userBubbleL < 0.7 && isAaa) {
    userBubbleL = Math.min(userBubbleL, 0.34);
  }
  const userBubble = oklchToHex({ l: userBubbleL, c: chroma.userBubble, h: hues.primary });

  // Structural borders
  const border = oklchToHex({ l: mp.borderL, c: chroma.border, h: hues.primary });
  const borderSubtle = oklchToHex({ l: mp.borderSubtleL, c: chroma.border * 0.72, h: hues.primary });

  // Primary & muted text optimized across all core containers
  const coreSurfaces = [background, surface, surfaceElevated, assistantBubble, composer];
  const text = optimizeOklchForContrast({
    hue: hues.primary,
    chroma: chroma.ink,
    preferredL: isDark ? 0.945 : 0.18,
    surfaces: coreSurfaces,
    minRatio,
    direction: isDark ? 'lighter' : 'darker',
  });

  const muted = optimizeOklchForContrast({
    hue: hues.primary,
    chroma: chroma.ink * 1.4,
    preferredL: mp.mutedL,
    surfaces: coreSurfaces,
    minRatio,
    direction: isDark ? 'lighter' : 'darker',
  });

  const userBubbleText = pickAccessibleInk({
    hue: hues.primary,
    chroma: chroma.ink,
    backgrounds: [userBubble],
    minRatio,
  });
  const assistantBubbleText = pickAccessibleInk({
    hue: hues.companion,
    chroma: chroma.ink,
    backgrounds: [assistantBubble],
    minRatio,
  });
  const composerText = pickAccessibleInk({
    hue: hues.primary,
    chroma: chroma.ink,
    backgrounds: [composer],
    minRatio,
  });

  // Code block typography & syntax tokens
  const codeText = optimizeOklchForContrast({
    hue: hues.primary,
    chroma: chroma.ink,
    preferredL: isDark ? 0.93 : 0.19,
    surfaces: [codeBg],
    minRatio,
    direction: isDark ? 'lighter' : 'darker',
  });
  const codeAccent = optimizeOklchForContrast({
    hue: hues.primary,
    chroma: chroma.primary,
    preferredL: isAaa ? mp.accentPrefLAaa : mp.accentPrefL,
    surfaces: [codeBg],
    minRatio,
    direction: isDark ? 'lighter' : 'darker',
  });
  const codeKeyword = optimizeOklchForContrast({
    hue: hues.secondary,
    chroma: chroma.secondary,
    preferredL: isAaa ? mp.accentPrefLAaa : mp.accentPrefL,
    surfaces: [codeBg],
    minRatio,
    direction: isDark ? 'lighter' : 'darker',
  });

  // 4 harmony accents verified on all core surfaces AND host stock surface
  const accentSurfaces = [...coreSurfaces, hostStock];
  const baseAccentPrefL = isAaa ? mp.accentPrefLAaa : mp.accentPrefL;
  const accentDir = isDark ? 'lighter' : 'darker';

  const accent = optimizeOklchForContrast({
    hue: hues.primary,
    chroma: chroma.primary,
    preferredL: baseAccentPrefL,
    surfaces: accentSurfaces,
    minRatio,
    direction: accentDir,
  });
  const secondary = optimizeOklchForContrast({
    hue: hues.secondary,
    chroma: chroma.secondary,
    preferredL: harmony === 'monochrome'
      ? clamp(baseAccentPrefL + (isDark ? 0.03 : -0.03), 0.15, 0.95)
      : baseAccentPrefL,
    surfaces: accentSurfaces,
    minRatio,
    direction: accentDir,
  });
  const tertiary = optimizeOklchForContrast({
    hue: hues.accent,
    chroma: chroma.tertiary,
    preferredL: harmony === 'monochrome'
      ? clamp(baseAccentPrefL + (isDark ? 0.06 : -0.06), 0.15, 0.95)
      : baseAccentPrefL,
    surfaces: accentSurfaces,
    minRatio,
    direction: accentDir,
  });
  const companion = optimizeOklchForContrast({
    hue: hues.companion,
    chroma: chroma.companion,
    preferredL: harmony === 'monochrome'
      ? clamp(baseAccentPrefL + (isDark ? 0.09 : -0.09), 0.15, 0.95)
      : baseAccentPrefL,
    surfaces: accentSurfaces,
    minRatio,
    direction: accentDir,
  });

  const accentText = pickAccessibleInk({
    hue: hues.primary,
    chroma: chroma.ink,
    backgrounds: [accent],
    minRatio,
  });

  const palette = {
    background,
    surface,
    surfaceElevated,
    userBubble,
    userBubbleText,
    assistantBubble,
    assistantBubbleText,
    composer,
    composerText,
    text,
    muted,
    accent,
    accentText,
    secondary,
    tertiary,
    companion,
    border,
    borderSubtle,
    codeBg,
    codeText,
    codeAccent,
    codeKeyword,
    focusRing: accent,
  };

  return { palette, accentSurfaces, chroma };
}

function buildSwatches(palette) {
  const entries = [
    ['background', 'Canvas'],
    ['surface', 'Surface'],
    ['userBubble', 'User Bubble'],
    ['accent', 'Primary Accent'],
    ['secondary', 'Secondary'],
    ['tertiary', 'Tertiary'],
    ['companion', 'Companion'],
    ['text', 'Primary Text'],
  ];
  return entries.map(([role, label]) => {
    const hex = palette[role];
    const { l, c, h } = srgbToOklch(hex);
    return {
      role,
      label,
      hex,
      oklch: {
        l: Number(l.toFixed(4)),
        c: Number(c.toFixed(4)),
        h: Number(h.toFixed(2)),
      },
    };
  });
}

function evaluatePaletteContrast(palette, mode, minRatio) {
  const pairs = [
    ['text-on-background', 'Primary text on canvas', palette.text, palette.background],
    ['text-on-surface', 'Primary text on surface', palette.text, palette.surface],
    ['user-bubble-text', 'User bubble text', palette.userBubbleText, palette.userBubble],
    ['assistant-bubble-text', 'Assistant bubble text', palette.assistantBubbleText, palette.assistantBubble],
    ['composer-text', 'Composer text', palette.composerText, palette.composer],
    ['muted-on-surface', 'Muted text on surface', palette.muted, palette.surface],
    ['accent-on-surface', 'Primary accent on surface', palette.accent, palette.surface],
    ['accent-text-on-accent', 'Accent foreground on accent fill', palette.accentText, palette.accent],
    ['secondary-on-surface', 'Secondary accent on surface', palette.secondary, palette.surface],
    ['tertiary-on-surface', 'Tertiary accent on surface', palette.tertiary, palette.surface],
    ['companion-on-surface', 'Companion accent on surface', palette.companion, palette.surface],
    ['code-text', 'Code text on code block', palette.codeText, palette.codeBg],
    ['code-accent', 'Code accent on code block', palette.codeAccent, palette.codeBg],
    ['code-keyword', 'Code keyword on code block', palette.codeKeyword, palette.codeBg],
  ];

  return pairs.map(([id, label, foreground, background]) => {
    const ratio = contrastRatio(foreground, background);
    return {
      id: `${mode}:palette:${id}`,
      mode,
      label: `${label} (${mode})`,
      foreground,
      background,
      ratio,
      minRatio,
      grade: gradeForRatio(ratio),
      pass: ratio >= minRatio,
    };
  });
}

// ---------------------------------------------------------------------------
// Recipe Assembly & Dual-Mode Contrast Refinement
// ---------------------------------------------------------------------------

function buildRecipeObject({
  vibeProfile,
  harmony,
  vibe,
  mode,
  contrastTarget,
  normalizedSeed,
  resolvedName,
  resolvedSlug,
  darkPalette,
  lightPalette,
  useAaaUserPalette,
}) {
  const userOverrides = { opacity: vibeProfile.userOpacity };
  if (useAaaUserPalette && vibeProfile.aaaUserPalette) {
    userOverrides.palette = vibeProfile.aaaUserPalette;
  }

  const tags = [...new Set(['harmony', harmony, vibe, contrastTarget.toLowerCase()])];
  const ruleLabel = RULE_LABELS[harmony];
  const description = `${ruleLabel} OKLCH color harmony from ${normalizedSeed} in ${vibeProfile.label} style (${vibeProfile.tagline}), verified WCAG 2.1 ${contrastTarget} in dark and light modes.`;

  const modelBindings = PERSONA_BINDING_ORDER.map(({ id, name, character, slot }) => ({
    id,
    name,
    character,
    accent: lightPalette[slot],
    accentDark: darkPalette[slot],
  }));

  const recipe = {
    schemaVersion: 2,
    meta: {
      id: resolvedSlug,
      name: resolvedName,
      description,
      author: 'Agent Bubbles Harmony Engine',
      license: 'MIT',
      version: '1.0.0',
      tags,
      previewMode: mode === 'light' ? 'light' : 'dark',
      previewPersona: 'gemini',
      sourcePreset: vibeProfile.basePreset,
    },
    basePreset: vibeProfile.basePreset,
    mode,
    persona: 'gemini',
    status: 'auto',
    surface: {
      shape: vibeProfile.shape,
      border: vibeProfile.border,
      palette: vibeProfile.palette,
      colorSource: 'follow-model',
      accent: mode === 'light' ? lightPalette.accent : darkPalette.accent,
      opacity: vibeProfile.opacity,
      blur: vibeProfile.blur,
      borderOpacity: vibeProfile.borderOpacity,
      user: userOverrides,
      assistant: {
        opacity: vibeProfile.assistantOpacity,
      },
      composer: {
        opacity: vibeProfile.composerOpacity,
        blur: vibeProfile.composerBlur,
        radius: vibeProfile.composerRadius,
        minHeight: vibeProfile.composerMinHeight,
        focusGlow: vibeProfile.composerFocusGlow,
      },
    },
    backdrop: {
      ambient: vibeProfile.ambient,
      effect: vibeProfile.backdropEffect,
      intensity: vibeProfile.backdropIntensity,
      wallpaper: '',
      dim: 0.25,
      blur: 0,
      respectHostNative: true,
      forceEffect: vibeProfile.backdropEffect !== 'none',
    },
    typingFx: {
      effect: vibeProfile.typingFx,
      anchor: 'caret',
      palette: 'custom',
      accent: mode === 'light' ? lightPalette.secondary : darkPalette.secondary,
      intensity: vibeProfile.typingIntensity,
    },
    ornaments: {
      tail: 'none',
      innerFx: vibeProfile.innerFx,
      cornerCharm: 'none',
      composerTop: 'none',
    },
    mascot: {
      enabled: true,
      bindMode: 'per-model',
      singlePersona: 'gemini',
      assetPack: 'builtin-chibi',
      modelBindings,
      customAvatars: {},
      assistantPlacement: 'inline',
      composerPlacement: 'top-right',
      scale: 1,
      nameplate: vibeProfile.nameplate,
      motion: 'reactive',
    },
    policy: {
      scope: 'bubbles+composer',
      assistantRestraint: 'balanced',
      dedupeTurnMascot: true,
      quietOnDialog: true,
    },
  };

  return recipe;
}

/**
 * Refine all 4 model-binding harmony colors for a given mode so that `auditRecipeContrast`
 * passes at `>= minRatio` for every persona binding while remaining readable on all mode surfaces.
 */
function refineModeAccentsForRecipe({
  recipe,
  mode,
  palette,
  accentSurfaces,
  chroma,
  hues,
  minRatio,
}) {
  const isDark = mode === 'dark';
  const hueBySlot = {
    accent: hues.primary,
    secondary: hues.secondary,
    tertiary: hues.accent,
    companion: hues.companion,
  };
  const chromaBySlot = {
    accent: chroma.primary,
    secondary: chroma.secondary,
    tertiary: chroma.tertiary,
    companion: chroma.companion,
  };

  const bindingKey = isDark ? 'accentDark' : 'accent';
  let allPassed = true;

  for (let i = 0; i < PERSONA_BINDING_ORDER.length; i++) {
    const { id, slot } = PERSONA_BINDING_ORDER[i];
    const testRecipeForHex = candidateHex => {
      const bindings = recipe.mascot.modelBindings.map((b, idx) =>
        idx === i ? { ...b, [bindingKey]: candidateHex } : b,
      );
      return {
        ...recipe,
        persona: id,
        mascot: { ...recipe.mascot, modelBindings: bindings },
      };
    };

    const currentHex = palette[slot];
    const currentAudit = auditRecipeContrast(testRecipeForHex(currentHex), { mode, minRatio });
    if (currentAudit.ok) continue;

    const currentOklch = srgbToOklch(currentHex);
    const hue = hueBySlot[slot];
    const slotChroma = chromaBySlot[slot];

    // Search OKLCH lightness preserving hue & chroma for a value passing BOTH surfaces AND auditRecipeContrast.
    let bestHex = null;
    const stepCandidates = [];
    // Fine grid in the mode's readable zone + binary refinement via optimizeOklchForContrast.
    const refined = optimizeOklchForContrast({
      hue,
      chroma: slotChroma,
      preferredL: currentOklch.l,
      surfaces: accentSurfaces,
      minRatio,
      direction: isDark ? 'lighter' : 'darker',
      extraCheck: hex => auditRecipeContrast(testRecipeForHex(hex), { mode, minRatio }).ok,
    });
    if (
      minContrastAgainst(refined, accentSurfaces) >= minRatio
      && auditRecipeContrast(testRecipeForHex(refined), { mode, minRatio }).ok
    ) {
      bestHex = refined;
    } else {
      // Deterministic sweep across lightness & chroma to locate any feasible interior interval.
      const lStart = isDark ? 0.50 : 0.62;
      const lEnd = isDark ? 0.98 : 0.06;
      const steps = 48;
      for (const cScale of [1, 0.72, 0.42, 0]) {
        for (let s = 0; s <= steps; s++) {
          const l = lStart + ((lEnd - lStart) * s) / steps;
          const hex = oklchToHex({ l, c: slotChroma * cScale, h: hue });
          if (minContrastAgainst(hex, accentSurfaces) < minRatio) continue;
          const audit = auditRecipeContrast(testRecipeForHex(hex), { mode, minRatio });
          if (audit.ok) {
            stepCandidates.push({ hex, dist: Math.abs(l - currentOklch.l) });
          }
        }
        if (stepCandidates.length) break;
      }
      if (stepCandidates.length) {
        stepCandidates.sort((a, b) => a.dist - b.dist);
        bestHex = stepCandidates[0].hex;
      }
    }

    if (bestHex) {
      palette[slot] = bestHex;
      recipe.mascot.modelBindings[i][bindingKey] = bestHex;
    } else {
      allPassed = false;
    }
  }

  // Keep derived accent foreground & focus ring synchronized with final primary accent.
  palette.focusRing = palette.accent;
  palette.accentText = pickAccessibleInk({
    hue: hues.primary,
    chroma: chroma.ink,
    backgrounds: [palette.accent],
    minRatio,
  });

  // Keep recipe surface.accent and typingFx.accent synchronized when this mode is active.
  if ((recipe.mode === 'light' && !isDark) || (recipe.mode !== 'light' && isDark)) {
    recipe.surface.accent = palette.accent;
    recipe.typingFx.accent = palette.secondary;
  }

  return allPassed;
}

function summarizeContrastReport(recipeAudit, paletteChecks) {
  const paletteMinRatio = paletteChecks.length
    ? Math.min(...paletteChecks.map(c => c.ratio))
    : 21;
  const minRatio = Math.min(recipeAudit.minRatio, paletteMinRatio);
  const ok = recipeAudit.ok && paletteChecks.every(c => c.pass);
  return {
    ok,
    grade: gradeForRatio(minRatio),
    minRatio,
    recipeMinRatio: recipeAudit.minRatio,
    paletteMinRatio,
    modes: recipeAudit.modes,
    checks: recipeAudit.checks,
    paletteChecks,
    suggestions: recipeAudit.suggestions,
  };
}

// ---------------------------------------------------------------------------
// Public API: generateHarmonyTheme & generateHarmonyVariants
// ---------------------------------------------------------------------------

/**
 * Deterministically synthesize a strict-valid, dual-mode (Dark & Light) Agent Bubbles
 * theme recipe from a single seed HEX color, harmony rule, aesthetic vibe, and WCAG target.
 *
 * @param {object} options
 * @param {string} options.seed 3-digit or 6-digit HEX color (e.g. "#7c3aed", "7c3aed", "#f0a")
 * @param {'analogous'|'complementary'|'triadic'|'split-complementary'|'monochrome'|'tetradic'} [options.harmony='analogous']
 * @param {'midnight'|'glass'|'nordic'|'pastel'|'editorial'|'cyber'} [options.vibe='midnight']
 * @param {'dark'|'light'|'auto'} [options.mode='dark']
 * @param {'AA'|'AAA'} [options.contrastTarget='AA']
 * @param {string} [options.name]
 * @param {string} [options.slug]
 */
export function generateHarmonyTheme(options) {
  assertSafePlainObject(options, 'options');

  const normalizedSeed = normalizeSeedHex(options.seed);
  const harmony = validateEnum(options.harmony === undefined ? 'analogous' : options.harmony, HARMONY_RULES, 'harmony rule');
  const vibe = validateEnum(options.vibe === undefined ? 'midnight' : options.vibe, HARMONY_VIBES, 'harmony vibe');
  const mode = validateEnum(options.mode === undefined ? 'dark' : options.mode, VALID_MODES, 'mode');
  const contrastTarget = validateEnum(
    options.contrastTarget === undefined ? 'AA' : options.contrastTarget,
    Object.keys(CONTRAST_TARGETS),
    'contrastTarget',
  );
  const minRatio = CONTRAST_TARGETS[contrastTarget];

  const vibeProfile = VIBE_PROFILES[vibe];
  const seedOklch = srgbToOklch(normalizedSeed);
  const anchorHue = seedOklch.c < SEED_ACHROMATIC_THRESHOLD && harmony !== 'monochrome'
    ? vibeProfile.fallbackHue
    : seedOklch.h;
  const hues = deriveHarmonyHues(anchorHue, harmony);

  const seedDigits = normalizedSeed.slice(1);
  const defaultSlug = `harmony-${vibe}-${harmony}-${seedDigits}`;
  const defaultName = `${vibeProfile.label} ${RULE_LABELS[harmony]} ${normalizedSeed.toUpperCase()}`;
  const resolvedSlug = sanitizeSlug(options.slug, defaultSlug);
  const resolvedName = sanitizeDisplayName(options.name, defaultName);

  const darkBuilt = buildModePalette({
    mode: 'dark',
    seedOklch,
    hues,
    harmony,
    vibeProfile,
    minRatio,
  });
  const lightBuilt = buildModePalette({
    mode: 'light',
    seedOklch,
    hues,
    harmony,
    vibeProfile,
    minRatio,
  });

  const useAaaUserPaletteInitially = minRatio >= 7 && Boolean(vibeProfile.aaaUserPalette);
  let recipe = buildRecipeObject({
    vibeProfile,
    harmony,
    vibe,
    mode,
    contrastTarget,
    normalizedSeed,
    resolvedName,
    resolvedSlug,
    darkPalette: darkBuilt.palette,
    lightPalette: lightBuilt.palette,
    useAaaUserPalette: useAaaUserPaletteInitially,
  });

  // Refine dual-mode persona accents against actual auditRecipeContrast checks.
  let darkPassed = refineModeAccentsForRecipe({
    recipe,
    mode: 'dark',
    palette: darkBuilt.palette,
    accentSurfaces: darkBuilt.accentSurfaces,
    chroma: darkBuilt.chroma,
    hues,
    minRatio,
  });
  let lightPassed = refineModeAccentsForRecipe({
    recipe,
    mode: 'light',
    palette: lightBuilt.palette,
    accentSurfaces: lightBuilt.accentSurfaces,
    chroma: lightBuilt.chroma,
    hues,
    minRatio,
  });

  // Fallback for palettes whose dark user blend conflicts with nameplate at strict targets (e.g. frost).
  if ((!darkPassed || !lightPassed) && vibeProfile.aaaUserPalette && !useAaaUserPaletteInitially) {
    recipe = buildRecipeObject({
      vibeProfile,
      harmony,
      vibe,
      mode,
      contrastTarget,
      normalizedSeed,
      resolvedName,
      resolvedSlug,
      darkPalette: darkBuilt.palette,
      lightPalette: lightBuilt.palette,
      useAaaUserPalette: true,
    });
    refineModeAccentsForRecipe({
      recipe,
      mode: 'dark',
      palette: darkBuilt.palette,
      accentSurfaces: darkBuilt.accentSurfaces,
      chroma: darkBuilt.chroma,
      hues,
      minRatio,
    });
    refineModeAccentsForRecipe({
      recipe,
      mode: 'light',
      palette: lightBuilt.palette,
      accentSurfaces: lightBuilt.accentSurfaces,
      chroma: lightBuilt.chroma,
      hues,
      minRatio,
    });
  }

  // Normalize engine section while preserving strict-valid metadata, then strictly validate.
  const normalizedEngine = normalizeRecipe(recipe, { strict: true });
  const finalRecipe = {
    schemaVersion: normalizedEngine.schemaVersion,
    meta: recipe.meta,
    basePreset: normalizedEngine.basePreset,
    mode: normalizedEngine.mode,
    persona: normalizedEngine.persona,
    status: normalizedEngine.status,
    surface: normalizedEngine.surface,
    backdrop: normalizedEngine.backdrop,
    typingFx: normalizedEngine.typingFx,
    ornaments: normalizedEngine.ornaments,
    mascot: normalizedEngine.mascot,
    policy: normalizedEngine.policy,
  };

  const validation = validateRecipe(finalRecipe, { strict: true });
  if (!validation.valid) {
    const first = validation.errors[0];
    throw new Error(`Synthesized harmony recipe failed strict validation: ${first?.path || '$'} ${first?.message || 'unknown error'}`);
  }

  const darkRecipeAudit = auditRecipeContrast(finalRecipe, { mode: 'dark', minRatio });
  const lightRecipeAudit = auditRecipeContrast(finalRecipe, { mode: 'light', minRatio });
  const darkPaletteChecks = evaluatePaletteContrast(darkBuilt.palette, 'dark', minRatio);
  const lightPaletteChecks = evaluatePaletteContrast(lightBuilt.palette, 'light', minRatio);

  return {
    recipe: finalRecipe,
    seed: normalizedSeed,
    harmony,
    vibe,
    mode,
    contrastTarget,
    palette: {
      dark: darkBuilt.palette,
      light: lightBuilt.palette,
    },
    swatches: {
      dark: buildSwatches(darkBuilt.palette),
      light: buildSwatches(lightBuilt.palette),
    },
    contrast: {
      dark: summarizeContrastReport(darkRecipeAudit, darkPaletteChecks),
      light: summarizeContrastReport(lightRecipeAudit, lightPaletteChecks),
    },
  };
}

/**
 * Generate a curated multi-harmony preview set (defaulting to all 6 harmony rules)
 * from a single seed HEX color so Studio and CLI can present instant comparisons.
 *
 * @param {string} seed
 * @param {object} [options]
 * @param {'midnight'|'glass'|'nordic'|'pastel'|'editorial'|'cyber'} [options.vibe='midnight']
 * @param {'dark'|'light'|'auto'} [options.mode='dark']
 * @param {'AA'|'AAA'} [options.contrastTarget='AA']
 * @param {string[]} [options.harmonies]
 */
export function generateHarmonyVariants(seed, options = {}) {
  const normalizedSeed = normalizeSeedHex(seed);
  const opts = options === undefined ? {} : assertSafePlainObject(options, 'options');
  const vibe = validateEnum(opts.vibe === undefined ? 'midnight' : opts.vibe, HARMONY_VIBES, 'harmony vibe');
  const mode = validateEnum(opts.mode === undefined ? 'dark' : opts.mode, VALID_MODES, 'mode');
  const contrastTarget = validateEnum(
    opts.contrastTarget === undefined ? 'AA' : opts.contrastTarget,
    Object.keys(CONTRAST_TARGETS),
    'contrastTarget',
  );

  let rules = HARMONY_RULES;
  if (opts.harmonies !== undefined) {
    if (!Array.isArray(opts.harmonies) || opts.harmonies.length === 0) {
      throw new TypeError('Expected options.harmonies to be a non-empty array of harmony rules.');
    }
    if (opts.harmonies.length > HARMONY_RULES.length * 2) {
      throw new RangeError(`options.harmonies exceeds maximum length of ${HARMONY_RULES.length * 2}.`);
    }
    rules = [...new Set(opts.harmonies.map(rule => validateEnum(rule, HARMONY_RULES, 'harmony rule')))];
  }

  return rules.map(harmony => generateHarmonyTheme({
    seed: normalizedSeed,
    harmony,
    vibe,
    mode,
    contrastTarget,
  }));
}

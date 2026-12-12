import { normalizeRecipe } from '../src/core/recipe.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';

const LIGHT_CANVAS = [237, 237, 244];
const DARK_CANVAS = [32, 33, 48];
const LIGHT_STOCK = [255, 255, 255];
const DARK_STOCK = [38, 41, 55];
const LIGHT_PAPER = [255, 255, 255];
const DARK_PAPER = [32, 33, 48];
const LIGHT_CARD_TEXT = [31, 35, 48];
const DARK_CARD_TEXT = [236, 238, 244];

const FLAGSHIP_TOKENS = Object.freeze({
  starship: { day: '#f2f2ff', night: '#141932', rim: '#a697ff', rimAlt: '#55dafa' },
  'whale-fall': { day: '#effbff', night: '#062c40', rim: '#46cadd', rimAlt: '#589aec' },
  'tokyo-rain': { day: '#fff2fa', night: '#2b1c40', rim: '#ff75b8', rimAlt: '#51e2ff' },
  'kyoto-autumn': { day: '#fff7e9', night: '#30211a', rim: '#cf572d', rimAlt: '#f4ad45' },
  'firefly-forest': { day: '#f5fbeb', night: '#0c2927', rim: '#9ccc6a', rimAlt: '#4ec6ae' },
  'liquid-glass': { day: '#f2f6ff', night: '#192337', rim: '#769afa', rimAlt: '#d79be5' },
});

/**
 * Parse a #RGB, #RGBA, #RRGGBB, or #RRGGBBAA hex color string into RGBA [0..255, 0..1].
 */
export function parseHexColor(hex) {
  if (typeof hex !== 'string') return null;
  const trimmed = hex.trim();
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) return null;
  const raw = trimmed.slice(1);
  const full = raw.length <= 4 ? raw.replace(/./g, ch => ch + ch) : raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const a = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

function toRgbTuple(input) {
  if (Array.isArray(input) && input.length >= 3) return [input[0], input[1], input[2]];
  if (typeof input === 'string') {
    const parsed = parseHexColor(input);
    if (parsed) return [parsed.r, parsed.g, parsed.b];
  }
  if (input && typeof input === 'object' && 'r' in input) return [input.r, input.g, input.b];
  return null;
}

export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function srgbToLinear(channel255) {
  const s = Math.max(0, Math.min(255, channel255)) / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * WCAG 2.1 relative luminance (0..1).
 */
export function relativeLuminance(color) {
  const rgb = toRgbTuple(color);
  if (!rgb) return null;
  return 0.2126 * srgbToLinear(rgb[0]) + 0.7152 * srgbToLinear(rgb[1]) + 0.0722 * srgbToLinear(rgb[2]);
}

/**
 * WCAG 2.1 contrast ratio between two opaque colors (1..21).
 */
export function contrastRatio(foreground, background) {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  if (l1 == null || l2 == null) return 1;
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Standard WCAG 2.1 grade classification for normal body text.
 */
export function wcagGrade(ratio) {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA-Large';
  return 'Fail';
}

function mixRgb(a, b, ratioA) {
  const w = Math.max(0, Math.min(1, ratioA));
  return [
    w * a[0] + (1 - w) * b[0],
    w * a[1] + (1 - w) * b[1],
    w * a[2] + (1 - w) * b[2],
  ];
}

function blendOver(fg, bg, alpha) {
  return mixRgb(fg, bg, alpha);
}

// Mirrors src/core/recipe.mjs customSurfaceInk so preview contrast matches runtime DOM.
function engineCustomSurfaceInk(rgb, opacity, mode) {
  const stock = mode === 'dark' ? DARK_STOCK : LIGHT_STOCK;
  const composited = blendOver(rgb, stock, opacity);
  const lum = relativeLuminance(composited);
  if ((lum + 0.05) / 0.0585 >= 4.5) return [20, 23, 28]; // #14171c
  return 1.05 / (lum + 0.05) >= 4.5 ? [255, 255, 255] : [0, 0, 0];
}

function modelAccentRgb(recipe, mode, persona) {
  const targetPersona = recipe.persona !== 'auto' ? recipe.persona : persona || 'gemini';
  const model = matchModel(targetPersona, recipe.mascot?.modelBindings || []);
  const hex = mode === 'dark' ? (model?.accentDark || model?.accent || '#8fa3ff') : (model?.accent || '#5b6cff');
  return toRgbTuple(hex) || [91, 108, 255];
}

function resolveRolePaint(recipe, role, mode, persona) {
  const dark = mode === 'dark';
  const config = { ...recipe.surface, ...(recipe.surface[role] || {}) };
  const opacity = Number.isFinite(config.opacity) ? config.opacity : 1;
  const canvas = dark ? DARK_CANVAS : LIGHT_CANVAS;
  const paper = dark ? DARK_PAPER : LIGHT_PAPER;
  const stock = dark ? DARK_STOCK : LIGHT_STOCK;
  const cardText = dark ? DARK_CARD_TEXT : LIGHT_CARD_TEXT;
  const palette = config.palette || 'default';
  const colorSource = config.colorSource || 'follow-model';
  const customRgb = toRgbTuple(config.accent) || [91, 108, 255];
  const tint = colorSource === 'custom'
    ? customRgb
    : colorSource === 'neutral'
      ? (dark ? [173, 179, 190] : [115, 123, 137])
      : modelAccentRgb(recipe, mode, persona);

  if (colorSource === 'custom') {
    const fill = blendOver(customRgb, canvas, opacity);
    const ink = engineCustomSurfaceInk(customRgb, opacity, mode);
    const textRatio = contrastRatio(ink, fill);
    const accentRatio = contrastRatio(customRgb, paper);
    return {
      role,
      colorSource,
      accent: rgbToHex(customRgb),
      opacity,
      fill,
      ink,
      textRatio,
      accentRatio,
      ratio: Math.min(textRatio, accentRatio),
      reason: accentRatio < textRatio ? 'custom-accent' : 'bubble-text',
    };
  }

  if (colorSource === 'neutral') {
    const start = role === 'user' ? mixRgb(tint, stock, 0.16) : mixRgb(tint, stock, 0.05);
    const baseFill = mixRgb(start, stock, 0.5);
    const fill = blendOver(baseFill, canvas, opacity);
    const ratio = contrastRatio(cardText, fill);
    return { role, colorSource, opacity, fill, ink: cardText, textRatio: ratio, accentRatio: null, ratio, reason: 'bubble-text' };
  }

  let fillBase;
  let ink;
  if (Object.hasOwn(FLAGSHIP_TOKENS, palette)) {
    const tok = FLAGSHIP_TOKENS[palette];
    const day = toRgbTuple(tok.day);
    const night = toRgbTuple(tok.night);
    const rim = toRgbTuple(tok.rim);
    const rimAlt = toRgbTuple(tok.rimAlt);
    const anchor = dark ? night : day;
    if (role === 'user') {
      const s1 = mixRgb(rim, anchor, dark ? 0.38 : 0.36);
      const s2 = mixRgb(rimAlt, anchor, dark ? 0.17 : 0.21);
      fillBase = mixRgb(s1, s2, 0.5);
      ink = dark ? day : [29, 33, 50];
    } else {
      const s1 = mixRgb(rim, anchor, dark ? 0.15 : 0.12);
      const s2 = dark ? mixRgb(rimAlt, anchor, 0.06) : anchor;
      fillBase = mixRgb(s1, s2, 0.5);
      ink = dark ? day : [29, 33, 50];
    }
  } else if (palette === 'sakura') {
    if (dark) {
      fillBase = role === 'user' ? mixRgb([125, 56, 81], [78, 38, 63], 0.5) : mixRgb([69, 38, 53], [38, 29, 48], 0.5);
      ink = [249, 232, 236];
    } else {
      fillBase = role === 'user' ? mixRgb([255, 212, 222], [255, 237, 223], 0.5) : mixRgb([255, 237, 242], [255, 251, 239], 0.5);
      ink = [71, 43, 54];
    }
  } else if (palette === 'frost') {
    if (dark) {
      fillBase = role === 'user' ? mixRgb(mixRgb(tint, [43, 61, 82], 0.44), mixRgb(tint, [25, 31, 49], 0.3), 0.5) : [36, 57, 82];
      ink = role === 'user' ? [255, 255, 255] : cardText;
    } else {
      fillBase = role === 'user' ? mixRgb(mixRgb(tint, [32, 69, 105], 0.3), [24, 57, 103], 0.5) : [238, 247, 255];
      ink = role === 'user' ? (opacity < 0.56 ? cardText : [255, 255, 255]) : cardText;
    }
  } else if (palette === 'pastel-velvet') {
    if (dark) {
      fillBase = role === 'user' ? mixRgb(tint, [24, 26, 45], 0.16) : mixRgb(mixRgb(tint, [41, 35, 68], 0.13), [34, 31, 53], 0.5);
      ink = cardText;
    } else {
      fillBase = role === 'user' ? mixRgb(tint, [255, 255, 255], 0.11) : mixRgb(mixRgb(tint, [250, 244, 255], 0.11), [255, 250, 255], 0.5);
      ink = cardText;
    }
  } else if (palette === 'journal' || palette === 'pixel' || palette === 'cyber') {
    const pDay = palette === 'cyber' ? [249, 251, 254] : palette === 'pixel' ? [251, 247, 236] : [252, 249, 242];
    const pNight = palette === 'cyber' ? [16, 21, 40] : palette === 'pixel' ? [22, 25, 49] : [42, 35, 30];
    const pBase = dark ? pNight : pDay;
    fillBase = role === 'user' ? mixRgb(tint, pBase, dark ? 0.24 : 0.09) : mixRgb(tint, pBase, dark ? 0.08 : 0.04);
    ink = cardText;
  } else {
    // default / custom palette token fallback
    if (dark) {
      fillBase = role === 'user'
        ? mixRgb(mixRgb(tint, [30, 36, 56], 0.44), mixRgb(tint, [25, 31, 49], 0.3), 0.5)
        : blendOver([255, 255, 255], canvas, 0.032);
      ink = role === 'user' ? [243, 245, 251] : cardText;
    } else {
      fillBase = role === 'user'
        ? mixRgb(mixRgb(tint, [29, 37, 71], 0.82), mixRgb(tint, [21, 28, 58], 0.68), 0.5)
        : [255, 255, 255];
      ink = role === 'user' ? (opacity < 0.56 ? cardText : [255, 255, 255]) : cardText;
    }
  }

  const fill = blendOver(fillBase, canvas, opacity);
  const ratio = contrastRatio(ink, fill);
  return { role, colorSource, opacity, fill, ink, textRatio: ratio, accentRatio: null, ratio, reason: 'bubble-text' };
}

/**
 * Evaluate live WCAG 2.1 contrast across active recipe surfaces (user, assistant, composer).
 */
export function evaluateRecipeContrast(input, { mode = 'dark', persona = 'gemini' } = {}) {
  const recipe = normalizeRecipe(input, { strict: false });
  const effectiveMode = recipe.mode === 'light' || recipe.mode === 'dark' ? recipe.mode : (mode === 'light' ? 'light' : 'dark');
  const scope = recipe.policy?.scope || 'bubbles+composer';
  const activeRoles = scope === 'composer-only'
    ? ['composer']
    : scope === 'bubbles-only'
      ? ['user', 'assistant']
      : ['user', 'assistant', 'composer'];

  const details = {};
  let weakest = null;
  const issues = [];

  for (const role of activeRoles) {
    const info = resolveRolePaint(recipe, role, effectiveMode, persona);
    details[role] = info;
    if (!weakest || info.ratio < weakest.ratio) weakest = info;
    if (info.ratio < 4.5) {
      issues.push({
        role,
        ratio: info.ratio,
        reason: info.reason,
        colorSource: info.colorSource,
      });
    }
  }

  const ratio = weakest ? weakest.ratio : 21;
  const grade = wcagGrade(ratio);
  return {
    mode: effectiveMode,
    ratio: Number(ratio.toFixed(2)),
    grade,
    pass: ratio >= 4.5,
    weakest,
    issues,
    details,
  };
}

function adjustColorForMode(hex, mode, targetRatio = 5.2) {
  const start = toRgbTuple(hex) || [91, 108, 255];
  const paper = mode === 'dark' ? DARK_PAPER : LIGHT_PAPER;
  const canvas = mode === 'dark' ? DARK_CANVAS : LIGHT_CANVAS;
  // Pull toward dark ink in light mode, luminous ink in dark mode to preserve hue while maximizing contrast.
  const goal = mode === 'dark' ? [236, 240, 255] : [18, 22, 38];

  const passes = (candidateRgb, opacity = 1) => {
    const accentR = contrastRatio(candidateRgb, paper);
    const fill = blendOver(candidateRgb, canvas, opacity);
    const ink = engineCustomSurfaceInk(candidateRgb, opacity, mode);
    const textR = contrastRatio(ink, fill);
    return accentR >= targetRatio && textR >= targetRatio;
  };

  if (passes(start, 1)) return rgbToHex(start);
  for (let step = 1; step <= 40; step++) {
    const t = step / 40;
    const candidate = mixRgb(goal, start, t);
    if (passes(candidate, 1)) return rgbToHex(candidate);
  }
  return rgbToHex(goal);
}

/**
 * 1-click contrast remediation: preserves hue and restores >= 4.5:1 WCAG AA contrast
 * across custom colors and translucent surfaces, returning a normalized recipe.
 */
export function fixRecipeContrast(input, { mode = 'dark', persona = 'gemini', targetRatio = 5.2 } = {}) {
  const original = normalizeRecipe(input, { strict: false });
  const before = evaluateRecipeContrast(original, { mode, persona });
  if (before.pass) {
    return { recipe: original, changed: false, before, after: before };
  }

  const effectiveMode = before.mode;
  const next = structuredClone(original);

  // Fix global custom accent if active
  if (next.surface.colorSource === 'custom') {
    next.surface.accent = adjustColorForMode(next.surface.accent, effectiveMode, targetRatio);
  }

  // Fix per-role custom overrides if present
  for (const role of ['user', 'assistant', 'composer']) {
    const over = next.surface[role];
    if (over && over.colorSource === 'custom') {
      over.accent = adjustColorForMode(over.accent || next.surface.accent, effectiveMode, targetRatio);
    }
  }

  let normalized = normalizeRecipe(next, { strict: false });
  let after = evaluateRecipeContrast(normalized, { mode: effectiveMode, persona });

  // If low opacity still causes a bubble (e.g. translucent light default user bubble) to fall below 4.5:1,
  // gently raise opacity in steps until contrast clears >= 4.8:1.
  if (!after.pass) {
    for (const issue of after.issues) {
      const role = issue.role;
      const roleOver = next.surface[role] || {};
      const hasRoleOpacity = roleOver.opacity != null;
      for (let op = 0.72; op <= 1.001; op += 0.04) {
        const clamped = Math.min(1, Number(op.toFixed(2)));
        if (hasRoleOpacity) next.surface[role].opacity = clamped;
        else next.surface.opacity = Math.max(next.surface.opacity, clamped);
        const testRecipe = normalizeRecipe(next, { strict: false });
        const testEval = evaluateRecipeContrast(testRecipe, { mode: effectiveMode, persona });
        if ((testEval.details[role]?.ratio ?? 21) >= 4.8) break;
      }
    }
    normalized = normalizeRecipe(next, { strict: false });
    after = evaluateRecipeContrast(normalized, { mode: effectiveMode, persona });
  }

  // Final safety fallback if a mid-tone custom opacity blend still sits under 4.5:1
  if (!after.pass) {
    for (const issue of after.issues) {
      const over = next.surface[issue.role];
      if (over?.colorSource === 'custom') {
        over.accent = adjustColorForMode(over.accent || next.surface.accent, effectiveMode, 7.0);
        if (over.opacity != null && over.opacity < 0.9) over.opacity = 0.92;
      } else if (next.surface.colorSource === 'custom') {
        next.surface.accent = adjustColorForMode(next.surface.accent, effectiveMode, 7.0);
        if (next.surface.opacity < 0.9) next.surface.opacity = 0.92;
      }
    }
    normalized = normalizeRecipe(next, { strict: false });
    after = evaluateRecipeContrast(normalized, { mode: effectiveMode, persona });
  }

  return {
    recipe: normalized,
    changed: JSON.stringify(original) !== JSON.stringify(normalized),
    before,
    after,
  };
}

/**
 * Curated aesthetic harmonies for "Surprise Me / 随机灵感".
 * Every combination pairs compatible palettes, shapes, borders, backdrops, typing FX, and ornaments.
 */
export const REMIX_MOODS = Object.freeze([
  {
    id: 'obsidian-starlight',
    nameEn: 'Obsidian Starlight',
    nameZh: '星夜黑曜石',
    previewMode: 'dark',
    basePreset: 'cyber-neon',
    palettes: ['starship', 'cyber'],
    shapes: ['sharp', 'rounded'],
    borders: ['glow-thin', 'hairline'],
    opacities: [0.88, 0.92, 0.95],
    blurs: [10, 14, 16],
    accents: ['#a697ff', '#7dd3fc', '#c084fc'],
    ambient: ['aurora', 'aurora-glow', 'none'],
    backdrops: ['starship', 'starlight'],
    typingFx: ['sparkles', 'aurora-ribbon', 'neon-pulse'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['pill', 'minimal'],
    composerRadius: [10, 14],
  },
  {
    id: 'tokyo-midnight',
    nameEn: 'Tokyo Midnight Neon',
    nameZh: '东京霓虹夜',
    previewMode: 'dark',
    basePreset: 'cyber-neon',
    palettes: ['tokyo-rain', 'cyber'],
    shapes: ['rounded', 'sharp'],
    borders: ['glow-thin'],
    opacities: [0.85, 0.89, 0.92],
    blurs: [14, 16, 20],
    accents: ['#ff75b8', '#51e2ff', '#f472b6'],
    ambient: ['aurora', 'aurora-glow', 'none'],
    backdrops: ['tokyo-rain', 'starlight'],
    typingFx: ['neon-pulse', 'matrix-glyph', 'prism'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'none', innerFx: 'none', cornerCharm: 'persona-charm', composerTop: 'none' },
    ],
    nameplates: ['pill', 'minimal'],
    composerRadius: [16, 20],
  },
  {
    id: 'abyssal-whale',
    nameEn: 'Abyssal Whale Glass',
    nameZh: '深海琉璃鲸',
    previewMode: 'dark',
    basePreset: 'winter-snow',
    palettes: ['whale-fall', 'frost'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline', 'glow-thin'],
    opacities: [0.8, 0.86, 0.9],
    blurs: [12, 16, 18],
    accents: ['#46cadd', '#67e8f9', '#7dd3fc'],
    ambient: ['aurora', 'aurora-glow', 'none'],
    backdrops: ['whale-fall', 'snowfall'],
    typingFx: ['bubble-rise', 'frost-melt', 'aurora-ribbon'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'corner-frost', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'snow-drift' },
    ],
    nameplates: ['minimal', 'pill'],
    composerRadius: [20, 26],
  },
  {
    id: 'night-sakura',
    nameEn: 'Velvet Night Sakura',
    nameZh: '丝绒夜樱',
    previewMode: 'dark',
    basePreset: 'sakura-breeze',
    palettes: ['sakura', 'pastel-velvet'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline', 'double'],
    opacities: [0.86, 0.9, 0.94],
    blurs: [10, 14, 16],
    accents: ['#f9a8d4', '#e89bb4', '#f472b6'],
    ambient: ['none', 'aurora-glow', 'fireflies'],
    backdrops: ['sakura-rain', 'starlight'],
    typingFx: ['sakura-burst', 'ink-ripple', 'sparkles'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'none', cornerCharm: 'sakura-blossom', composerTop: 'sakura-twig' },
      { tail: 'persona-chibi', innerFx: 'none', cornerCharm: 'sakura-blossom', composerTop: 'none' },
    ],
    nameplates: ['minimal', 'pill'],
    composerRadius: [18, 24],
  },
  {
    id: 'spring-sakura-glass',
    nameEn: 'Spring Blossom Glass',
    nameZh: '春樱透光玻璃',
    previewMode: 'light',
    basePreset: 'sakura-breeze',
    palettes: ['sakura', 'liquid-glass'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline'],
    opacities: [0.86, 0.92, 0.95],
    blurs: [10, 14, 18],
    accents: ['#be185d', '#b8326a', '#9d174d'],
    ambient: ['none', 'aurora-glow'],
    backdrops: ['sakura-rain', 'liquid-glass'],
    typingFx: ['sakura-burst', 'prism'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'none', cornerCharm: 'sakura-blossom', composerTop: 'sakura-twig' },
      { tail: 'imessage', innerFx: 'none', cornerCharm: 'sakura-blossom', composerTop: 'none' },
    ],
    nameplates: ['minimal', 'pill'],
    composerRadius: [22, 28],
  },
  {
    id: 'kyoto-washi',
    nameEn: 'Kyoto Washi Autumn',
    nameZh: '京都枫叶和纸',
    previewMode: 'light',
    basePreset: 'paper-journal',
    palettes: ['kyoto-autumn', 'journal'],
    shapes: ['paper', 'rounded'],
    borders: ['hairline', 'double'],
    opacities: [0.95, 0.98, 1],
    blurs: [0, 2, 4],
    accents: ['#9a3412', '#b45309', '#991b1b'],
    ambient: ['none', 'dot-grid'],
    backdrops: ['kyoto-autumn', 'none'],
    typingFx: ['maple-fall', 'ink-ripple', 'none'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'paper-stitch', cornerCharm: 'washi-tape', composerTop: 'none' },
      { tail: 'none', innerFx: 'paper-stitch', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['stamp', 'minimal'],
    composerRadius: [10, 14],
  },
  {
    id: 'firefly-glade',
    nameEn: 'Firefly Emerald Glade',
    nameZh: '萤火翠林',
    previewMode: 'dark',
    basePreset: 'imessage',
    palettes: ['firefly-forest'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline', 'glow-thin'],
    opacities: [0.86, 0.9, 0.94],
    blurs: [10, 14, 16],
    accents: ['#bcdc67', '#6ee7b7', '#a3e635'],
    ambient: ['fireflies', 'aurora', 'aurora-glow', 'none'],
    backdrops: ['firefly-forest', 'starlight'],
    typingFx: ['sparkles', 'ink-ripple', 'aurora-ribbon', 'prism'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'none', innerFx: 'none', cornerCharm: 'persona-charm', composerTop: 'none' },
    ],
    nameplates: ['minimal', 'pill'],
    composerRadius: [18, 22],
  },
  {
    id: 'liquid-prism',
    nameEn: 'Liquid Prism Glass',
    nameZh: '液态棱镜玻璃',
    previewMode: 'light',
    basePreset: 'imessage',
    palettes: ['liquid-glass'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline'],
    opacities: [0.76, 0.82, 0.88],
    blurs: [16, 20, 22],
    accents: ['#4338ca', '#2563eb', '#4f46e5'],
    ambient: ['none', 'aurora-glow'],
    backdrops: ['liquid-glass', 'none'],
    typingFx: ['prism', 'sparkles'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'imessage', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['minimal', 'pill'],
    composerRadius: [26, 32],
  },
  {
    id: 'nordic-glacier',
    nameEn: 'Nordic Frosted Glacier',
    nameZh: '北欧冰川霜雪',
    previewMode: 'light',
    basePreset: 'winter-snow',
    palettes: ['frost'],
    shapes: ['rounded', 'sharp'],
    borders: ['hairline'],
    opacities: [0.88, 0.92, 0.96],
    blurs: [10, 14, 16],
    accents: ['#1d4ed8', '#0369a1', '#1e40af'],
    ambient: ['aurora', 'none', 'dot-grid'],
    backdrops: ['snowfall'],
    typingFx: ['frost-melt', 'aurora-ribbon', 'sparkles'],
    anchors: ['composer-rim', 'caret'],
    ornaments: [
      { tail: 'none', innerFx: 'corner-frost', cornerCharm: 'none', composerTop: 'snow-drift' },
      { tail: 'imessage', innerFx: 'corner-frost', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['minimal'],
    composerRadius: [16, 20],
  },
  {
    id: 'pastel-plush',
    nameEn: 'Pastel Plush Studio',
    nameZh: '软萌粉彩绒感',
    previewMode: 'dark',
    basePreset: 'qq-chibi',
    palettes: ['pastel-velvet'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline', 'double'],
    opacities: [0.9, 0.94, 0.98],
    blurs: [6, 10, 12],
    accents: ['#c4b5fd', '#d8b4fe', '#a5b4fc'],
    ambient: ['none', 'aurora-glow'],
    backdrops: ['starlight', 'none'],
    typingFx: ['sparkles', 'prism'],
    anchors: ['composer-rim', 'caret'],
    ornaments: [
      { tail: 'persona-chibi', innerFx: 'none', cornerCharm: 'persona-charm', composerTop: 'persona-ears' },
      { tail: 'persona-chibi', innerFx: 'none', cornerCharm: 'none', composerTop: 'persona-ears' },
    ],
    nameplates: ['pill', 'minimal'],
    composerRadius: [20, 26],
  },
  {
    id: 'retro-arcade',
    nameEn: 'Retro Handheld Arcade',
    nameZh: '像素掌机街机',
    previewMode: 'dark',
    basePreset: 'pixel-retro',
    palettes: ['pixel'],
    shapes: ['pixel'],
    borders: ['pixel'],
    opacities: [0.95, 1],
    blurs: [0],
    accents: ['#a78bfa', '#34d399', '#f472b6'],
    ambient: ['dot-grid', 'none'],
    backdrops: ['starlight', 'none'],
    typingFx: ['pixel-pop', 'matrix-glyph'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'none', cornerCharm: 'pixel-cursor', composerTop: 'none' },
      { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'pixel-cursor', composerTop: 'none' },
    ],
    nameplates: ['pixel'],
    composerRadius: [0],
  },
  {
    id: 'monochrome-focus',
    nameEn: 'Monochrome Quiet Focus',
    nameZh: '极简静谧专注',
    previewMode: 'light',
    basePreset: 'imessage',
    palettes: ['default'],
    colorSource: 'neutral',
    shapes: ['rounded', 'sharp'],
    borders: ['hairline'],
    opacities: [0.94, 0.98, 1],
    blurs: [0, 6],
    accents: ['#334155', '#374151', '#4338ca'],
    ambient: ['none', 'dot-grid'],
    backdrops: ['none'],
    typingFx: ['ink-ripple', 'none', 'prism'],
    anchors: ['composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'imessage', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['minimal', 'none'],
    composerRadius: [16, 22],
  },
  {
    id: 'polar-aurora',
    nameEn: 'Polar Aurora Ribbon',
    nameZh: '极地极光丝带',
    previewMode: 'dark',
    basePreset: 'winter-snow',
    palettes: ['frost', 'whale-fall'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline', 'glow-thin'],
    opacities: [0.84, 0.88, 0.92],
    blurs: [12, 16, 18],
    accents: ['#5eead4', '#7dd3fc', '#a78bfa'],
    ambient: ['aurora'],
    backdrops: ['starlight', 'snowfall', 'none'],
    typingFx: ['aurora-ribbon'],
    anchors: ['composer-rim', 'caret'],
    ornaments: [
      { tail: 'none', innerFx: 'corner-frost', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['minimal', 'pill'],
    composerRadius: [18, 24],
  },
  {
    id: 'cyber-matrix',
    nameEn: 'Matrix Terminal Pulse',
    nameZh: '矩阵终端脉冲',
    previewMode: 'dark',
    basePreset: 'cyber-neon',
    palettes: ['cyber', 'starship'],
    shapes: ['sharp', 'rounded'],
    borders: ['glow-thin', 'hairline'],
    opacities: [0.9, 0.94, 0.96],
    blurs: [8, 12, 14],
    accents: ['#34d399', '#5eead4', '#6ee7b7'],
    ambient: ['aurora', 'dot-grid'],
    backdrops: ['none', 'starlight'],
    typingFx: ['matrix-glyph'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['pill', 'minimal'],
    composerRadius: [10, 14],
  },
  {
    id: 'sumi-ink-wash',
    nameEn: 'Sumi Ink Ripple',
    nameZh: '墨韵涟漪手账',
    previewMode: 'light',
    basePreset: 'paper-journal',
    palettes: ['journal', 'default'],
    colorSource: 'neutral',
    shapes: ['paper', 'rounded'],
    borders: ['hairline'],
    opacities: [0.95, 0.98, 1],
    blurs: [0, 4],
    accents: ['#1e293b', '#334155', '#312e81'],
    ambient: ['none', 'dot-grid'],
    backdrops: ['none'],
    typingFx: ['ink-ripple'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'paper-stitch', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['stamp', 'minimal'],
    composerRadius: [12, 16],
  },
  {
    id: 'summer-fireflies',
    nameEn: 'Summer Fireflies Night',
    nameZh: '萤火夏夜',
    previewMode: 'dark',
    basePreset: 'imessage',
    palettes: ['firefly-forest', 'whale-fall'],
    shapes: ['rounded', 'pill'],
    borders: ['hairline', 'glow-thin'],
    opacities: [0.86, 0.9, 0.94],
    blurs: [10, 14, 16],
    accents: ['#fde68a', '#6ee7b7', '#bcdc67'],
    ambient: ['fireflies'],
    backdrops: ['none', 'starlight'],
    typingFx: ['ink-ripple', 'sparkles'],
    anchors: ['caret', 'composer-rim'],
    ornaments: [
      { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
      { tail: 'persona-chibi', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
    ],
    nameplates: ['minimal', 'pill'],
    composerRadius: [18, 24],
  },
]);

function pick(list, random) {
  const index = Math.floor(Math.max(0, Math.min(0.999999, random())) * list.length);
  return list[index];
}

/**
 * Generate a cohesive, tasteful, normalized theme remix while preserving
 * user-uploaded portraits, custom model rules, and WCAG AA contrast.
 */
export function generateHarmoniousRemix(currentInput = {}, { random = Math.random, avoidMood = null, preferMode = null } = {}) {
  const current = normalizeRecipe(currentInput, { strict: false });
  let pool = REMIX_MOODS.filter(m => m.id !== avoidMood);
  if (preferMode === 'light' || preferMode === 'dark') {
    const modePool = pool.filter(m => m.previewMode === preferMode);
    if (modePool.length >= 2) pool = modePool;
  }
  // Prefer switching away from the exact current palette so every click feels fresh.
  const freshPool = pool.filter(m => !m.palettes.includes(current.surface.palette));
  const candidates = freshPool.length ? freshPool : pool;
  const mood = pick(candidates, random);

  const palette = pick(mood.palettes, random);
  const shape = pick(mood.shapes, random);
  const border = pick(mood.borders, random);
  const opacity = pick(mood.opacities, random);
  const blur = pick(mood.blurs, random);
  const accent = pick(mood.accents, random);
  const ambient = pick(mood.ambient, random);
  const backdropEffect = pick(mood.backdrops, random);
  const typingEffect = pick(mood.typingFx, random);
  const anchor = pick(mood.anchors, random);
  const ornaments = pick(mood.ornaments, random);
  const nameplate = pick(mood.nameplates, random);
  const composerRadius = pick(mood.composerRadius, random);

  const draft = {
    schemaVersion: 2,
    basePreset: mood.basePreset,
    mode: 'auto',
    persona: current.persona,
    status: current.status,
    surface: {
      palette,
      shape,
      border,
      colorSource: mood.colorSource || 'follow-model',
      accent,
      opacity,
      blur,
      borderOpacity: border === 'glow-thin' ? 0.88 : 0.86,
      user: {},
      assistant: {},
      composer: {
        radius: composerRadius,
        minHeight: 56,
        focusGlow: border === 'glow-thin' ? 0.42 : 0.3,
      },
    },
    backdrop: {
      ambient,
      effect: backdropEffect,
      intensity: backdropEffect === 'none' ? 0.35 : Number((0.36 + random() * 0.34).toFixed(2)),
      wallpaper: '',
      dim: 0.25,
      blur: 0,
      respectHostNative: current.backdrop.respectHostNative,
      forceEffect: backdropEffect !== 'none',
    },
    typingFx: {
      effect: typingEffect,
      anchor,
      intensity: typingEffect === 'none' ? 0.5 : Number((0.65 + random() * 0.25).toFixed(2)),
      palette: typingEffect === 'none' ? 'follow-model' : 'custom',
      accent,
    },
    ornaments,
    mascot: {
      enabled: current.mascot.enabled,
      bindMode: current.mascot.bindMode,
      singlePersona: current.mascot.singlePersona,
      assetPack: current.mascot.assetPack,
      modelBindings: structuredClone(current.mascot.modelBindings),
      customAvatars: structuredClone(current.mascot.customAvatars),
      assistantPlacement: mood.id === 'monochrome-focus' ? 'inline' : 'pop-out',
      composerPlacement: current.mascot.composerPlacement === 'off' ? 'off' : 'top-right',
      scale: mood.id === 'monochrome-focus' ? 0.95 : 1.1,
      nameplate,
      motion: mood.id === 'monochrome-focus' ? 'static' : 'reactive',
    },
    policy: {
      scope: 'bubbles+composer',
      assistantRestraint: current.policy.assistantRestraint,
      dedupeTurnMascot: current.policy.dedupeTurnMascot,
      quietOnDialog: current.policy.quietOnDialog,
    },
  };

  let recipe = normalizeRecipe(draft, { strict: true });
  const checked = evaluateRecipeContrast(recipe, { mode: mood.previewMode });
  if (!checked.pass) {
    recipe = fixRecipeContrast(recipe, { mode: mood.previewMode }).recipe;
  }
  return { recipe, mood };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pruneDefaults(value, baseline) {
  if (Array.isArray(value)) {
    return JSON.stringify(value) === JSON.stringify(baseline) ? undefined : value;
  }
  if (!isPlainObject(value)) {
    return Object.is(value, baseline) ? undefined : value;
  }
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    const pruned = pruneDefaults(child, isPlainObject(baseline) ? baseline[key] : undefined);
    if (pruned !== undefined) out[key] = pruned;
  }
  return Object.keys(out).length ? out : undefined;
}

function stripInlineImages(value) {
  if (typeof value === 'string') {
    return /^data:image\//i.test(value) ? '' : value;
  }
  if (Array.isArray(value)) return value.map(stripInlineImages);
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const cleaned = stripInlineImages(v);
    if (cleaned === '' && k === 'wallpaper') continue;
    if (isPlainObject(cleaned) && !Object.keys(cleaned).length && (k === 'customAvatars' || k === 'avatars')) continue;
    out[k] = cleaned;
  }
  return out;
}

/**
 * Produce a minimal, portable recipe object relative to its basePreset.
 * normalizeRecipe(compactRecipeForEmbed(recipe)) round-trips identically (when no data: images exist).
 */
export function compactRecipeForEmbed(input) {
  const recipe = normalizeRecipe(input, { strict: false });
  const presetDefaults = normalizeRecipe({ basePreset: recipe.basePreset }, { strict: false });
  const sanitized = stripInlineImages(recipe);
  if (sanitized.backdrop?.ambient === 'wallpaper' && !sanitized.backdrop.wallpaper) {
    sanitized.backdrop.ambient = 'none';
  }
  const diff = pruneDefaults(sanitized, presetDefaults) || {};
  return { basePreset: recipe.basePreset, ...diff };
}

/**
 * Generate a drop-in zero-dependency Web Embed (ESM + CSS) snippet for the current Studio recipe.
 */
export function buildWebEmbedSnippet(input, { lang = 'en' } = {}) {
  const recipe = normalizeRecipe(input, { strict: false });
  const compact = compactRecipeForEmbed(recipe);
  const hasInline = JSON.stringify(recipe).includes('data:image/');
  const json = JSON.stringify(compact, null, 2);
  const commentInstall = lang === 'zh'
    ? '// 1. 安装: npm i agent-bubbles'
    : '// 1. Install: npm i agent-bubbles';
  const commentMount = lang === 'zh'
    ? '// 2. 挂载到你的聊天气泡容器（给消息节点加上 data-ab-role="user" | "assistant" | "composer"）'
    : '// 2. Mount on your chat container (tag nodes with data-ab-role="user" | "assistant" | "composer")';
  const commentImage = hasInline
    ? (lang === 'zh'
      ? '\n// 注：本地内联 data: 图片已省略，请在部署时替换为静态图片 URL 或导出 recipe.json。\n'
      : '\n// Note: inline data: images were omitted; pass hosted URLs or export recipe.json.\n')
    : '\n';

  return `${commentInstall}
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles';
${commentImage}const recipe = ${json};

${commentMount}
const engine = createBubbleEngine(document.querySelector('#chat-root'), {
  recipe,
}).mount();`;
}

import { normalizeRecipe } from './recipe.mjs';
import { matchModel } from '../modules/mascot/matcher.mjs';

const WHITE = Object.freeze({ r: 255, g: 255, b: 255, a: 1 });
const BLACK = Object.freeze({ r: 0, g: 0, b: 0, a: 1 });

const MODE_TOKENS = Object.freeze({
  light: Object.freeze({
    stock: '#ffffff',
    cardText: '#1f2330',
    neutralTint: '#737b89',
  }),
  dark: Object.freeze({
    stock: '#262937',
    cardText: '#eceef4',
    neutralTint: '#adb3be',
  }),
});

const FLAGSHIP_PALETTES = Object.freeze({
  starship: Object.freeze({ day: '#f2f2ff', night: '#141932', rim: '#a697ff', rimAlt: '#55dafa' }),
  'whale-fall': Object.freeze({ day: '#effbff', night: '#062c40', rim: '#46cadd', rimAlt: '#589aec' }),
  'tokyo-rain': Object.freeze({ day: '#fff2fa', night: '#231830', rim: '#ff75b8', rimAlt: '#51e2ff' }),
  'kyoto-autumn': Object.freeze({ day: '#fff7e9', night: '#30211a', rim: '#cf572d', rimAlt: '#f4ad45' }),
  'firefly-forest': Object.freeze({ day: '#f5fbeb', night: '#0c2927', rim: '#9ccc6a', rimAlt: '#4ec6ae' }),
  'liquid-glass': Object.freeze({ day: '#f2f6ff', night: '#192337', rim: '#769afa', rimAlt: '#d79be5' }),
});

const ROLE_LABELS = Object.freeze({
  user: 'User bubble',
  assistant: 'Assistant bubble',
  composer: 'Composer',
  nameplate: 'Nameplate',
  accent: 'Custom accent',
});

/**
 * Parse a CSS HEX color (#RGB, #RGBA, #RRGGBB, or #RRGGBBAA) into sRGB channels.
 * Returns null when the input is not a valid HEX color string.
 */
export function parseHexColor(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)) return null;
  const digits = raw.slice(1);
  if (digits.length === 3 || digits.length === 4) {
    const r = parseInt(digits[0] + digits[0], 16);
    const g = parseInt(digits[1] + digits[1], 16);
    const b = parseInt(digits[2] + digits[2], 16);
    const a = digits.length === 4 ? parseInt(digits[3] + digits[3], 16) / 255 : 1;
    return { r, g, b, a };
  }
  const r = parseInt(digits.slice(0, 2), 16);
  const g = parseInt(digits.slice(2, 4), 16);
  const b = parseInt(digits.slice(4, 6), 16);
  const a = digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

function coerceColor(color, label) {
  if (typeof color === 'string') {
    const parsed = parseHexColor(color);
    if (!parsed) throw new TypeError(`Invalid HEX color for ${label}: ${color}`);
    return parsed;
  }
  if (color && typeof color === 'object') {
    const { r, g, b, a = 1 } = color;
    const validChannel = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 255;
    if (validChannel(r) && validChannel(g) && validChannel(b) && typeof a === 'number' && Number.isFinite(a) && a >= 0 && a <= 1) {
      return { r, g, b, a };
    }
  }
  throw new TypeError(`Invalid color for ${label}`);
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function rgbToHex({ r, g, b }) {
  return '#' + [r, g, b].map(v => clampByte(v).toString(16).padStart(2, '0')).join('');
}

function mixRgb(first, second, weight) {
  const inverse = 1 - weight;
  return {
    r: first.r * weight + second.r * inverse,
    g: first.g * weight + second.g * inverse,
    b: first.b * weight + second.b * inverse,
    a: 1,
  };
}

function compositeOver(foreground, background, opacity = foreground.a) {
  const alpha = Math.max(0, Math.min(1, opacity));
  if (alpha >= 1) return { r: foreground.r, g: foreground.g, b: foreground.b, a: 1 };
  return mixRgb(foreground, background, alpha);
}

function linearizeChannel(channel) {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * Compute WCAG 2.1 relative luminance (0..1) for a HEX color or { r, g, b, a? } object.
 * When `backdrop` is provided and the color has alpha < 1, it is composited over `backdrop` first.
 */
export function relativeLuminance(color, backdrop) {
  const parsed = coerceColor(color, 'color');
  const effective = parsed.a < 1 && backdrop !== undefined
    ? compositeOver(parsed, coerceColor(backdrop, 'backdrop'))
    : parsed;
  const r = linearizeChannel(effective.r);
  const g = linearizeChannel(effective.g);
  const b = linearizeChannel(effective.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Compute WCAG 2.1 contrast ratio (1..21) between two colors.
 * Semi-transparent foregrounds are alpha-composited over the background;
 * semi-transparent backgrounds are composited over `options.backdrop` (defaults to #ffffff).
 */
export function contrastRatio(foreground, background, options = {}) {
  const fg = coerceColor(foreground, 'foreground');
  const bg = coerceColor(background, 'background');
  const base = options?.backdrop !== undefined ? coerceColor(options.backdrop, 'backdrop') : WHITE;
  const effectiveBg = bg.a < 1 ? compositeOver(bg, base) : bg;
  const effectiveFg = fg.a < 1 ? compositeOver(fg, effectiveBg) : fg;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(effectiveBg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((sector % 2) - 1));
  const m = l - c / 2;
  let rn = 0, gn = 0, bn = 0;
  if (sector < 1) [rn, gn, bn] = [c, x, 0];
  else if (sector < 2) [rn, gn, bn] = [x, c, 0];
  else if (sector < 3) [rn, gn, bn] = [0, c, x];
  else if (sector < 4) [rn, gn, bn] = [0, x, c];
  else if (sector < 5) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return {
    r: clampByte((rn + m) * 255),
    g: clampByte((gn + m) * 255),
    b: clampByte((bn + m) * 255),
    a: 1,
  };
}

function validateMinRatio(minRatio) {
  if (typeof minRatio !== 'number' || !Number.isFinite(minRatio) || minRatio < 1 || minRatio > 21) {
    throw new RangeError('minRatio must be a finite number between 1 and 21.');
  }
  return minRatio;
}

/**
 * Adjust `accentHex` in HSL lightness (preserving hue and saturation) until it reaches
 * at least `minRatio` contrast against `surfaceHex`. Returns a normalized 6-digit `#rrggbb`.
 */
export function suggestReadableAccent(accentHex, surfaceHex, { minRatio = 4.5, backdrop } = {}) {
  validateMinRatio(minRatio);
  const accentRaw = coerceColor(accentHex, 'accentHex');
  const surfaceRaw = coerceColor(surfaceHex, 'surfaceHex');
  const base = backdrop !== undefined ? coerceColor(backdrop, 'backdrop') : WHITE;
  const surface = surfaceRaw.a < 1 ? compositeOver(surfaceRaw, base) : surfaceRaw;
  const accent = accentRaw.a < 1 ? compositeOver(accentRaw, surface) : accentRaw;
  const initialHex = rgbToHex(accent);
  if (contrastRatio(initialHex, surface) >= minRatio) return initialHex;

  const { h, s, l: l0 } = rgbToHsl(accent);
  const surfaceLum = relativeLuminance(surface);
  const candidates = [];

  // Search darker direction: luminance <= surfaceLum and contrast >= minRatio.
  if (contrastRatio(BLACK, surface) >= minRatio) {
    let low = 0;
    let high = 1;
    let best = { hex: '#000000', l: 0 };
    for (let i = 0; i < 26; i++) {
      const mid = (low + high) / 2;
      const rgb = hslToRgb(h, s, mid);
      const lum = relativeLuminance(rgb);
      if (lum <= surfaceLum && contrastRatio(rgb, surface) >= minRatio) {
        best = { hex: rgbToHex(rgb), l: mid };
        low = mid;
      } else {
        high = mid;
      }
    }
    candidates.push(best);
  }

  // Search lighter direction: luminance >= surfaceLum and contrast >= minRatio.
  if (contrastRatio(WHITE, surface) >= minRatio) {
    let low = 0;
    let high = 1;
    let best = { hex: '#ffffff', l: 1 };
    for (let i = 0; i < 26; i++) {
      const mid = (low + high) / 2;
      const rgb = hslToRgb(h, s, mid);
      const lum = relativeLuminance(rgb);
      if (lum >= surfaceLum && contrastRatio(rgb, surface) >= minRatio) {
        best = { hex: rgbToHex(rgb), l: mid };
        high = mid;
      } else {
        low = mid;
      }
    }
    candidates.push(best);
  }

  if (candidates.length) {
    candidates.sort((a, b) => Math.abs(a.l - l0) - Math.abs(b.l - l0));
    return candidates[0].hex;
  }

  // Only reached when minRatio exceeds the maximum contrast achievable against surfaceHex.
  return contrastRatio(WHITE, surface) >= contrastRatio(BLACK, surface) ? '#ffffff' : '#000000';
}

function gradeForRatio(ratio) {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'WARN';
  return 'FAIL';
}

function customSurfaceInkHex(accentRgb, opacity, mode) {
  const stock = parseHexColor(MODE_TOKENS[mode].stock);
  const blended = compositeOver(accentRgb, stock, opacity);
  const lum = relativeLuminance(blended);
  if ((lum + 0.05) / 0.0585 >= 4.5) return '#14171c';
  return 1.05 / (lum + 0.05) >= 4.5 ? '#ffffff' : '#000000';
}

function resolveRoleSurface(recipe, role, mode, modelAccent) {
  const dark = mode === 'dark';
  const tokens = MODE_TOKENS[mode];
  const stock = parseHexColor(tokens.stock);
  const cardText = parseHexColor(tokens.cardText);
  const config = { ...recipe.surface, ...recipe.surface[role] };
  const tint = config.colorSource === 'custom'
    ? parseHexColor(config.accent)
    : config.colorSource === 'neutral'
      ? parseHexColor(tokens.neutralTint)
      : modelAccent;
  const palette = config.palette;
  const isUser = role === 'user';

  let stop1;
  let stop2;
  let ink;

  if (config.colorSource === 'custom') {
    stop1 = tint;
    stop2 = tint;
    ink = parseHexColor(customSurfaceInkHex(tint, config.opacity, mode));
  } else if (config.colorSource === 'neutral') {
    stop1 = isUser ? mixRgb(tint, stock, 0.16) : mixRgb(tint, stock, 0.05);
    stop2 = stock;
    ink = cardText;
  } else if (Object.hasOwn(FLAGSHIP_PALETTES, palette)) {
    const f = FLAGSHIP_PALETTES[palette];
    const day = parseHexColor(f.day);
    const night = parseHexColor(f.night);
    const rim = parseHexColor(f.rim);
    const rimAlt = parseHexColor(f.rimAlt);
    if (!dark) {
      ink = parseHexColor('#1d2132');
      stop1 = isUser ? mixRgb(rim, day, 0.36) : mixRgb(rim, day, 0.12);
      stop2 = isUser ? mixRgb(rimAlt, day, 0.21) : day;
    } else {
      const paper = palette === 'tokyo-rain' ? parseHexColor('#2b1c40') : night;
      ink = day;
      if (palette === 'tokyo-rain') {
        stop1 = isUser ? mixRgb(rim, paper, 0.40) : mixRgb(rim, paper, 0.22);
        stop2 = isUser ? mixRgb(rimAlt, paper, 0.22) : mixRgb(rimAlt, paper, 0.14);
      } else {
        stop1 = isUser ? mixRgb(rim, night, 0.38) : mixRgb(rim, night, 0.15);
        stop2 = isUser ? mixRgb(rimAlt, night, 0.17) : mixRgb(rimAlt, night, 0.06);
      }
    }
  } else if (palette === 'default') {
    if (!dark) {
      if (isUser) {
        stop1 = mixRgb(tint, parseHexColor('#1d2547'), 0.82);
        stop2 = mixRgb(tint, parseHexColor('#151c3a'), 0.68);
        ink = config.opacity < 0.56 ? cardText : WHITE;
      } else {
        stop1 = WHITE;
        stop2 = WHITE;
        ink = cardText;
      }
    } else if (isUser) {
      stop1 = mixRgb(tint, parseHexColor('#1e2438'), 0.44);
      stop2 = mixRgb(tint, parseHexColor('#191f31'), 0.30);
      ink = parseHexColor('#f3f5fb');
    } else {
      stop1 = compositeOver(WHITE, stock, 0.032);
      stop2 = stop1;
      ink = cardText;
    }
  } else if (palette === 'frost') {
    if (!dark) {
      if (isUser) {
        stop1 = mixRgb(tint, parseHexColor('#204569'), 0.30);
        stop2 = parseHexColor('#183967');
        ink = config.opacity < 0.56 ? cardText : WHITE;
      } else {
        stop1 = parseHexColor('#e0f1ff');
        stop2 = parseHexColor('#fbfeff');
        ink = cardText;
      }
    } else if (isUser) {
      stop1 = mixRgb(tint, parseHexColor('#2b3d52'), 0.44);
      stop2 = mixRgb(tint, parseHexColor('#191f31'), 0.30);
      ink = WHITE;
    } else {
      stop1 = compositeOver({ r: 55, g: 88, b: 119, a: 0.60 }, stock);
      stop2 = compositeOver({ r: 17, g: 29, b: 51, a: 0.68 }, stock);
      ink = cardText;
    }
  } else if (palette === 'pastel-velvet') {
    if (!dark) {
      if (isUser) {
        stop1 = mixRgb(tint, stock, 0.07);
        stop2 = mixRgb(tint, stock, 0.15);
      } else {
        stop1 = mixRgb(tint, parseHexColor('#faf4ff'), 0.11);
        stop2 = parseHexColor('#fffaff');
      }
      ink = cardText;
    } else {
      if (isUser) {
        stop1 = mixRgb(tint, parseHexColor('#181a2d'), 0.19);
        stop2 = mixRgb(tint, parseHexColor('#181a2d'), 0.13);
      } else if (role === 'composer') {
        stop1 = mixRgb(tint, parseHexColor('#1c1e2c'), 0.11);
        stop2 = compositeOver(parseHexColor('#1c1e2c'), stock, 0.92);
      } else {
        stop1 = mixRgb(tint, parseHexColor('#292344'), 0.13);
        stop2 = parseHexColor('#221f35');
      }
      ink = cardText;
    }
  } else if (palette === 'sakura') {
    if (!dark) {
      ink = isUser && config.opacity < 0.56 ? cardText : parseHexColor('#472b36');
      if (isUser) {
        stop1 = mixRgb(tint, parseHexColor('#ffd4de'), 0.05);
        stop2 = parseHexColor('#ffeddf');
      } else {
        stop1 = parseHexColor('#ffedf2');
        stop2 = parseHexColor('#fffbef');
      }
    } else {
      ink = parseHexColor('#f9e8ec');
      if (isUser) {
        stop1 = mixRgb(tint, parseHexColor('#7d3851'), 0.06);
        stop2 = parseHexColor('#4e263f');
      } else {
        stop1 = parseHexColor('#452635');
        stop2 = parseHexColor('#261d30');
      }
    }
  } else if (palette === 'journal') {
    const paper = parseHexColor(dark ? '#2a231e' : '#fcf9f2');
    stop1 = isUser ? mixRgb(tint, paper, 0.09) : mixRgb(tint, paper, 0.03);
    stop2 = paper;
    ink = cardText;
  } else if (palette === 'pixel') {
    ink = cardText;
    if (!dark) {
      const paper = parseHexColor('#fbf7ec');
      stop1 = isUser ? mixRgb(tint, paper, 0.09) : mixRgb(tint, paper, 0.03);
      stop2 = paper;
    } else if (isUser) {
      stop1 = mixRgb(tint, parseHexColor('#1e2040'), 0.28);
      stop2 = parseHexColor('#27274c');
    } else {
      const paper = parseHexColor('#161931');
      stop1 = mixRgb(tint, paper, 0.03);
      stop2 = paper;
    }
  } else if (palette === 'cyber') {
    ink = cardText;
    if (!dark) {
      const paper = parseHexColor('#f9fbfe');
      stop1 = isUser ? mixRgb(tint, paper, 0.09) : mixRgb(tint, paper, 0.07);
      stop2 = paper;
    } else if (isUser) {
      stop1 = mixRgb(tint, parseHexColor('#10162b'), 0.25);
      stop2 = parseHexColor('#171b35');
    } else {
      stop1 = mixRgb(tint, parseHexColor('#141934'), 0.12);
      stop2 = parseHexColor('#0d1424');
    }
  } else {
    // Fallback / palette: "custom" without colorSource: "custom" uses [data-ab-surface="active"] defaults.
    if (isUser) {
      stop1 = mixRgb(tint, parseHexColor('#202848'), 0.80);
      stop2 = mixRgb(tint, parseHexColor('#171e3c'), 0.65);
      ink = !dark && config.opacity < 0.56 ? cardText : WHITE;
    } else {
      stop1 = mixRgb(tint, stock, 0.04);
      stop2 = stock;
      ink = cardText;
    }
  }

  const surface1Hex = rgbToHex(compositeOver(stop1, stock, config.opacity));
  const surface2Hex = rgbToHex(compositeOver(stop2, stock, config.opacity));
  const inkHex = rgbToHex(ink);
  const ratio1 = contrastRatio(inkHex, surface1Hex);
  const ratio2 = contrastRatio(inkHex, surface2Hex);
  const background = ratio1 <= ratio2 ? surface1Hex : surface2Hex;
  return { config, foreground: inkHex, background, ratio: Math.min(ratio1, ratio2) };
}

function buildCheck({ id, mode, role, label, foreground, background, minRatio }) {
  const ratio = contrastRatio(foreground, background);
  return {
    id,
    mode,
    role,
    label,
    foreground,
    background,
    ratio,
    minRatio,
    grade: gradeForRatio(ratio),
    pass: ratio >= minRatio,
  };
}

function resolveAuditModes(recipe, mode) {
  if (mode === undefined) {
    return recipe.mode === 'light' || recipe.mode === 'dark' ? [recipe.mode] : ['light', 'dark'];
  }
  if (mode === 'light' || mode === 'dark') return [mode];
  if (mode === 'auto' || mode === 'both') return ['light', 'dark'];
  throw new TypeError(`Unsupported audit mode: ${mode}. Choose light, dark, auto, or both.`);
}

/**
 * Audit a recipe (normalized via normalizeRecipe) against WCAG 2.1 contrast rules across
 * light and/or dark mode for user bubble, assistant bubble, composer, nameplate, and custom accents.
 */
export function auditRecipeContrast(recipe = {}, { mode, minRatio = 4.5 } = {}) {
  validateMinRatio(minRatio);
  const normalized = normalizeRecipe(recipe);
  const modes = resolveAuditModes(normalized, mode);
  const model = matchModel(normalized.persona === 'auto' ? undefined : normalized.persona, normalized.mascot.modelBindings);

  const checks = [];
  const suggestions = [];

  for (const activeMode of modes) {
    const dark = activeMode === 'dark';
    const tokens = MODE_TOKENS[activeMode];
    const stockHex = tokens.stock;
    const stockRgb = parseHexColor(stockHex);
    const cardTextRgb = parseHexColor(tokens.cardText);
    const modelAccentHex = rgbToHex(parseHexColor(dark ? (model.accentDark || model.accent) : model.accent));
    const modelAccentRgb = parseHexColor(modelAccentHex);

    const roleResults = {};
    for (const role of ['user', 'assistant', 'composer']) {
      const evaluated = resolveRoleSurface(normalized, role, activeMode, modelAccentRgb);
      roleResults[role] = evaluated;
      const check = buildCheck({
        id: `${activeMode}:${role}`,
        mode: activeMode,
        role,
        label: `${ROLE_LABELS[role]} (${activeMode})`,
        foreground: evaluated.foreground,
        background: evaluated.background,
        minRatio,
      });
      checks.push(check);
      if (!check.pass) {
        const current = evaluated.config.colorSource === 'custom'
          ? rgbToHex(parseHexColor(evaluated.config.accent))
          : modelAccentHex;
        const suggested = suggestReadableAccent(current, check.foreground, { minRatio });
        const suggestedRatio = contrastRatio(suggested, check.foreground);
        suggestions.push({
          checkId: check.id,
          mode: activeMode,
          role,
          property: evaluated.config.colorSource === 'custom' ? `surface.${role}.accent` : `surface.${role}.opacity`,
          current,
          surface: check.foreground,
          suggested,
          currentRatio: check.ratio,
          suggestedRatio,
          minRatio,
          message: `${check.label} contrast is ${check.ratio.toFixed(2)}:1 (needs >= ${minRatio}:1). ` +
            (evaluated.config.opacity < 0.85
              ? `Raise ${role} opacity or adjust accent from ${current} to ${suggested} (${suggestedRatio.toFixed(2)}:1).`
              : `Adjust accent from ${current} to ${suggested} (${suggestedRatio.toFixed(2)}:1).`),
        });
      }
    }

    // Nameplate readability check (follows mascot.css rules).
    if (normalized.mascot.enabled && normalized.mascot.nameplate !== 'none') {
      const assistant = roleResults.assistant;
      let nameplateFg;
      let nameplateBg;
      if (normalized.mascot.nameplate === 'minimal' && assistant.config.colorSource === 'custom') {
        nameplateFg = assistant.foreground;
        nameplateBg = assistant.background;
      } else {
        nameplateFg = rgbToHex(mixRgb(modelAccentRgb, cardTextRgb, 0.65));
        nameplateBg = normalized.mascot.nameplate === 'minimal'
          ? assistant.background
          : rgbToHex(mixRgb(modelAccentRgb, stockRgb, 0.13));
      }
      const check = buildCheck({
        id: `${activeMode}:nameplate`,
        mode: activeMode,
        role: 'nameplate',
        label: `${ROLE_LABELS.nameplate} (${activeMode})`,
        foreground: nameplateFg,
        background: nameplateBg,
        minRatio,
      });
      checks.push(check);
      if (!check.pass) {
        const suggested = suggestReadableAccent(modelAccentHex, stockHex, { minRatio });
        const suggestedRatio = contrastRatio(suggested, stockHex);
        suggestions.push({
          checkId: check.id,
          mode: activeMode,
          role: 'nameplate',
          property: 'mascot.modelBindings',
          current: modelAccentHex,
          surface: stockHex,
          suggested,
          currentRatio: check.ratio,
          suggestedRatio,
          minRatio,
          message: `${check.label} contrast is ${check.ratio.toFixed(2)}:1 (needs >= ${minRatio}:1). ` +
            `Adjust persona accent from ${modelAccentHex} to ${suggested} (${suggestedRatio.toFixed(2)}:1 on ${stockHex}).`,
        });
      }
    }

    // Custom accent readability/separation against the host canvas surface.
    const checkedCustom = new Set();
    const auditCustomAccent = (accentRaw, property, idSuffix, label) => {
      const accentHex = rgbToHex(parseHexColor(accentRaw));
      const dedupeKey = `${property}:${accentHex}`;
      if (checkedCustom.has(dedupeKey)) return;
      checkedCustom.add(dedupeKey);
      const check = buildCheck({
        id: `${activeMode}:${idSuffix}`,
        mode: activeMode,
        role: 'accent',
        label: `${label} (${activeMode})`,
        foreground: accentHex,
        background: stockHex,
        minRatio,
      });
      checks.push(check);
      if (!check.pass) {
        const suggested = suggestReadableAccent(accentHex, stockHex, { minRatio });
        const suggestedRatio = contrastRatio(suggested, stockHex);
        suggestions.push({
          checkId: check.id,
          mode: activeMode,
          role: 'accent',
          property,
          current: accentHex,
          surface: stockHex,
          suggested,
          currentRatio: check.ratio,
          suggestedRatio,
          minRatio,
          message: `${check.label} (${accentHex}) has ${check.ratio.toFixed(2)}:1 contrast on ${stockHex} (needs >= ${minRatio}:1). ` +
            `Use ${suggested} (${suggestedRatio.toFixed(2)}:1) instead.`,
        });
      }
    };

    const topCustom = normalized.surface.colorSource === 'custom' || normalized.surface.palette === 'custom';
    const topAccentHex = rgbToHex(parseHexColor(normalized.surface.accent));
    if (topCustom) {
      auditCustomAccent(topAccentHex, 'surface.accent', 'accent', ROLE_LABELS.accent);
    }
    for (const role of ['user', 'assistant', 'composer']) {
      const roleOverride = normalized.surface[role];
      const merged = roleResults[role].config;
      const roleIsCustom = merged.colorSource === 'custom' || merged.palette === 'custom';
      if (!roleIsCustom) continue;
      const roleAccentHex = rgbToHex(parseHexColor(merged.accent));
      if (topCustom && roleAccentHex === topAccentHex && !roleOverride.accent) continue;
      auditCustomAccent(roleAccentHex, `surface.${role}.accent`, `${role}-accent`, `${ROLE_LABELS[role]} custom accent`);
    }
  }

  const lowestRatio = checks.length ? Math.min(...checks.map(check => check.ratio)) : 21;
  const grade = gradeForRatio(lowestRatio);
  const ok = checks.every(check => check.pass);
  return { ok, grade, minRatio: lowestRatio, modes, checks, suggestions };
}

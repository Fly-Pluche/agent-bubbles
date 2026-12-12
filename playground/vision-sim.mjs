import { normalizeRecipe } from '../src/core/recipe.mjs';
import { auditRecipeContrast, contrastRatio, parseHexColor } from '../src/core/contrast.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const VISION_MODES = Object.freeze([
  'none',
  'protanopia',
  'deuteranopia',
  'tritanopia',
  'achromatopsia',
]);

/**
 * Exact Machado et al. (2009) severe (1.0) dichromacy simulation matrices in linear sRGB,
 * normalized so every row sums strictly to 1.000000 (preserving white/black/neutral grays),
 * plus Rec.709 / WCAG 2.1 luminance weights for achromatopsia.
 */
export const VISION_MATRICES = Object.freeze({
  none: Object.freeze([
    Object.freeze([1, 0, 0]),
    Object.freeze([0, 1, 0]),
    Object.freeze([0, 0, 1]),
  ]),
  protanopia: Object.freeze([
    Object.freeze([0.152286, 1.052583, -0.204869]),
    Object.freeze([0.114503, 0.786281, 0.099216]),
    Object.freeze([-0.003882, -0.048116, 1.051998]),
  ]),
  deuteranopia: Object.freeze([
    Object.freeze([0.367322, 0.860646, -0.227968]),
    Object.freeze([0.280085, 0.672501, 0.047414]),
    Object.freeze([-0.011820, 0.042940, 0.968880]),
  ]),
  tritanopia: Object.freeze([
    Object.freeze([1.255528, -0.076749, -0.178779]),
    Object.freeze([-0.078411, 0.930809, 0.147602]),
    Object.freeze([0.004733, 0.691367, 0.303900]),
  ]),
  achromatopsia: Object.freeze([
    Object.freeze([0.2126, 0.7152, 0.0722]),
    Object.freeze([0.2126, 0.7152, 0.0722]),
    Object.freeze([0.2126, 0.7152, 0.0722]),
  ]),
});

export const VISION_FILTER_IDS = Object.freeze({
  protanopia: 'ab-cvd-protanopia',
  deuteranopia: 'ab-cvd-deuteranopia',
  tritanopia: 'ab-cvd-tritanopia',
  achromatopsia: 'ab-cvd-achromatopsia',
});

const MODE_SURFACES = Object.freeze({
  light: '#ffffff',
  dark: '#262937',
});

const MODE_NEUTRAL_ACCENTS = Object.freeze({
  light: '#737b89',
  dark: '#adb3be',
});

const FLAGSHIP_ACCENTS = Object.freeze({
  starship: '#a697ff',
  'whale-fall': '#46cadd',
  'tokyo-rain': '#ff75b8',
  'kyoto-autumn': '#cf572d',
  'firefly-forest': '#9ccc6a',
  'liquid-glass': '#769afa',
});

const COPY = Object.freeze({
  en: Object.freeze({
    selectAria: 'Color vision simulation',
    options: Object.freeze({
      none: 'Vision: Normal',
      protanopia: 'Protanopia (No Red)',
      deuteranopia: 'Deuteranopia (No Green)',
      tritanopia: 'Tritanopia (No Blue)',
      achromatopsia: 'Achromatopsia (Grayscale)',
    }),
    short: Object.freeze({
      none: 'Normal',
      protanopia: 'Protanopia',
      deuteranopia: 'Deuteranopia',
      tritanopia: 'Tritanopia',
      achromatopsia: 'Grayscale',
    }),
    distinct: 'Distinct',
    lowSplit: 'Low split',
    resetAria: 'Reset color vision simulation',
    pillTitle: (name, distinct, uaRatio, uaDeltaE, asRatio) =>
      `${name} simulation · ${distinct ? 'Bubbles stay visually distinct' : 'User & assistant bubbles have low separation'} ` +
      `(User vs Assistant ${uaRatio.toFixed(2)}:1, ΔE ${uaDeltaE.toFixed(1)} · Accent vs Surface ${asRatio.toFixed(2)}:1). Preview only — recipe & exports stay unchanged.`,
  }),
  zh: Object.freeze({
    selectAria: '色觉无障碍模拟',
    options: Object.freeze({
      none: '视觉：正常',
      protanopia: '红色盲 (Protanopia)',
      deuteranopia: '绿色盲 (Deuteranopia)',
      tritanopia: '蓝色盲 (Tritanopia)',
      achromatopsia: '全色盲 (灰度)',
    }),
    short: Object.freeze({
      none: '正常',
      protanopia: '红色盲',
      deuteranopia: '绿色盲',
      tritanopia: '蓝色盲',
      achromatopsia: '全色盲',
    }),
    distinct: '区分清晰',
    lowSplit: '区分偏弱',
    resetAria: '关闭色觉模拟',
    pillTitle: (name, distinct, uaRatio, uaDeltaE, asRatio) =>
      `${name}模拟 · ${distinct ? '用户与 AI 气泡及强调色保持清晰区分' : '用户与 AI 气泡区分度偏弱，建议强化明度或边框对比'} ` +
      `（用户/AI ${uaRatio.toFixed(2)}:1，ΔE ${uaDeltaE.toFixed(1)} · 强调色/背景 ${asRatio.toFixed(2)}:1）。仅作用于实时预览，不会修改配方与导出内容。`,
  }),
});

function clamp01(value) {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function srgbByteToLinear(byte) {
  const s = Math.max(0, Math.min(255, byte)) / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function linearToSrgbByte(linear) {
  const c = clamp01(linear);
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * (c ** (1 / 2.4)) - 0.055;
  return clampByte(s * 255);
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => clampByte(v).toString(16).padStart(2, '0')).join('');
}

function assertValidMode(mode) {
  if (!VISION_MODES.includes(mode)) {
    throw new RangeError(`Unsupported vision mode "${String(mode)}". Expected one of: ${VISION_MODES.join(', ')}.`);
  }
  return mode;
}

/**
 * Simulate how a CSS HEX color appears under a color-vision deficiency (CVD) mode
 * using Machado (2009) linear-sRGB matrices and Rec.709 luminance for achromatopsia.
 * Always returns a normalized lowercase 6-digit `#rrggbb` string.
 */
export function simulateColorVision(hex, mode = 'none') {
  assertValidMode(mode);
  const parsed = parseHexColor(hex);
  if (!parsed) {
    throw new TypeError(`Invalid HEX color: ${String(hex)}`);
  }
  if (mode === 'none') {
    return rgbToHex(parsed.r, parsed.g, parsed.b);
  }

  const rl = srgbByteToLinear(parsed.r);
  const gl = srgbByteToLinear(parsed.g);
  const bl = srgbByteToLinear(parsed.b);

  if (mode === 'achromatopsia') {
    const y = clamp01(0.2126 * rl + 0.7152 * gl + 0.0722 * bl);
    const gray = linearToSrgbByte(y);
    return rgbToHex(gray, gray, gray);
  }

  const [rowR, rowG, rowB] = VISION_MATRICES[mode];
  const outR = linearToSrgbByte(rowR[0] * rl + rowR[1] * gl + rowR[2] * bl);
  const outG = linearToSrgbByte(rowG[0] * rl + rowG[1] * gl + rowG[2] * bl);
  const outB = linearToSrgbByte(rowB[0] * rl + rowB[1] * gl + rowB[2] * bl);
  return rgbToHex(outR, outG, outB);
}

function hexToCieLab(hex) {
  const parsed = parseHexColor(hex);
  if (!parsed) return [0, 0, 0];
  const rl = srgbByteToLinear(parsed.r);
  const gl = srgbByteToLinear(parsed.g);
  const bl = srgbByteToLinear(parsed.b);

  // sRGB D65 -> CIE XYZ (normalized to D65 white point)
  const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
  const y = (0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl) / 1.00000;
  const z = (0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl) / 1.08883;

  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * Compute CIE76 perceptual color distance (ΔE*) between two HEX colors.
 */
export function deltaE(hexA, hexB) {
  const [L1, a1, b1] = hexToCieLab(hexA);
  const [L2, a2, b2] = hexToCieLab(hexB);
  return Math.hypot(L1 - L2, a1 - a2, b1 - b2);
}

function resolveRecipeAccent(normalized, mode, persona) {
  const dark = mode === 'dark';
  const userOverride = normalized.surface.user;
  if (userOverride?.colorSource === 'custom' && userOverride.accent) {
    return simulateColorVision(userOverride.accent, 'none');
  }
  if (normalized.surface.colorSource === 'custom' && normalized.surface.accent) {
    return simulateColorVision(normalized.surface.accent, 'none');
  }
  if (Object.hasOwn(FLAGSHIP_ACCENTS, normalized.surface.palette)) {
    return FLAGSHIP_ACCENTS[normalized.surface.palette];
  }
  if (normalized.surface.colorSource === 'neutral') {
    return MODE_NEUTRAL_ACCENTS[mode];
  }
  const activePersona = normalized.persona !== 'auto' ? normalized.persona : persona || 'gemini';
  const model = matchModel(activePersona, normalized.mascot.modelBindings);
  const modelHex = dark ? (model?.accentDark || model?.accent || '#8fa3ff') : (model?.accent || '#5b6cff');
  return simulateColorVision(modelHex, 'none');
}

/**
 * Audit whether user bubble, assistant bubble, and accent colors remain visually
 * distinguishable under the selected CVD simulation mode.
 * Never mutates the input recipe.
 */
export function auditColorVisionDistinction(
  recipe = {},
  { mode = 'dark', vision = 'deuteranopia', persona } = {},
) {
  assertValidMode(vision);
  const effectiveMode = mode === 'light' ? 'light' : 'dark';
  const normalized = normalizeRecipe(recipe || {}, { strict: false });
  const targetRecipe = persona && persona !== 'auto'
    ? normalizeRecipe({ ...normalized, persona }, { strict: false })
    : normalized;

  const contrastAudit = auditRecipeContrast(targetRecipe, { mode: effectiveMode });
  const userCheck = contrastAudit.checks.find(check => check.role === 'user');
  const assistantCheck = contrastAudit.checks.find(check => check.role === 'assistant');

  const surfaceHex = MODE_SURFACES[effectiveMode];
  const userBg = userCheck?.background || surfaceHex;
  const userInk = userCheck?.foreground || (effectiveMode === 'dark' ? '#eceef4' : '#1f2330');
  const assistantBg = assistantCheck?.background || surfaceHex;
  const assistantInk = assistantCheck?.foreground || (effectiveMode === 'dark' ? '#eceef4' : '#1f2330');
  const accentHex = resolveRecipeAccent(targetRecipe, effectiveMode, persona);

  const simUser = simulateColorVision(userBg, vision);
  const simAssistant = simulateColorVision(assistantBg, vision);
  const simAccent = simulateColorVision(accentHex, vision);
  const simSurface = simulateColorVision(surfaceHex, vision);
  const simUserInk = simulateColorVision(userInk, vision);
  const simAssistantInk = simulateColorVision(assistantInk, vision);

  const rawUserVsAssistantRatio = contrastRatio(simUser, simAssistant);
  const rawAccentVsSurfaceRatio = contrastRatio(simAccent, simSurface);
  const rawUserVsAssistantDeltaE = deltaE(simUser, simAssistant);
  const rawAccentVsSurfaceDeltaE = deltaE(simAccent, simSurface);

  // Visually distinguishable when user vs assistant bubbles maintain luminance (>= 1.3:1)
  // OR perceptual chromatic separation (ΔE >= 10), AND accent stands clear of the surface.
  const bubblesDistinct = rawUserVsAssistantRatio >= 1.3 || rawUserVsAssistantDeltaE >= 10;
  const accentDistinct = rawAccentVsSurfaceRatio >= 2.0 || rawAccentVsSurfaceDeltaE >= 22;
  const distinct = bubblesDistinct && accentDistinct;

  return {
    vision,
    mode: effectiveMode,
    distinct,
    userVsAssistantRatio: Number(rawUserVsAssistantRatio.toFixed(2)),
    accentVsSurfaceRatio: Number(rawAccentVsSurfaceRatio.toFixed(2)),
    userVsAssistantDeltaE: Number(rawUserVsAssistantDeltaE.toFixed(1)),
    accentVsSurfaceDeltaE: Number(rawAccentVsSurfaceDeltaE.toFixed(1)),
    simulatedColors: {
      user: simUser,
      assistant: simAssistant,
      accent: simAccent,
      surface: simSurface,
      userInk: simUserInk,
      assistantInk: simAssistantInk,
    },
    originalColors: {
      user: userBg,
      assistant: assistantBg,
      accent: accentHex,
      surface: surfaceHex,
      userInk,
      assistantInk,
    },
  };
}

/**
 * Format a 3×3 linear-sRGB matrix as an SVG `<feColorMatrix type="matrix">` 5×4 values string.
 */
export function formatColorMatrixValues(mode) {
  assertValidMode(mode);
  const [r, g, b] = VISION_MATRICES[mode];
  return [
    `${r[0]} ${r[1]} ${r[2]} 0 0`,
    `${g[0]} ${g[1]} ${g[2]} 0 0`,
    `${b[0]} ${b[1]} ${b[2]} 0 0`,
    '0 0 0 1 0',
  ].join(' ');
}

function createVisionDefsSvg(doc) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'ab-vision-defs');
  svg.setAttribute('data-ab-vision-defs', 'true');

  const defs = doc.createElementNS(SVG_NS, 'defs');
  for (const [mode, filterId] of Object.entries(VISION_FILTER_IDS)) {
    const filter = doc.createElementNS(SVG_NS, 'filter');
    filter.setAttribute('id', filterId);
    filter.setAttribute('color-interpolation-filters', 'linearRGB');

    const matrix = doc.createElementNS(SVG_NS, 'feColorMatrix');
    matrix.setAttribute('type', 'matrix');
    matrix.setAttribute('values', formatColorMatrixValues(mode));
    filter.append(matrix);
    defs.append(filter);
  }

  svg.append(defs);
  return svg;
}

/**
 * Mount the Live Color-Vision Deficiency (CVD) Simulator into Studio.
 *
 * - Injects static same-document SVG `<feColorMatrix>` filters via `createElementNS` (zero `innerHTML`, strict CSP safe).
 * - Applies `data-vision="<mode>"` cleanly onto `previewStage` without modifying the recipe, exports, or Share Card.
 * - Renders a compact live status pill (`#vision-pill`, hidden when `none`) with simulated swatches,
 *   distinction status, and a 1-click Reset (`×`) button.
 */
export function mountVisionSimulator({
  select = null,
  previewStage = null,
  badge = null,
  getRecipe = () => ({}),
  getMode = () => 'dark',
  getPersona = () => 'gemini',
  getLang = () => 'en',
  getDict = null,
  onChange = null,
} = {}) {
  const doc = previewStage?.ownerDocument || select?.ownerDocument || badge?.ownerDocument || (typeof document !== 'undefined' ? document : null);
  let activeMode = 'none';
  let lang = getLang() === 'zh' ? 'zh' : 'en';
  let lastAudit = null;
  let injectedSvg = null;

  const copy = () => {
    const base = COPY[lang === 'zh' ? 'zh' : 'en'];
    const d = getDict?.();
    if (!d) return base;
    return {
      selectAria: d.visionModeLabel || base.selectAria,
      options: {
        none: d.visionNormal || base.options.none,
        protanopia: d.visionProtanopia || base.options.protanopia,
        deuteranopia: d.visionDeuteranopia || base.options.deuteranopia,
        tritanopia: d.visionTritanopia || base.options.tritanopia,
        achromatopsia: d.visionAchromatopsia || base.options.achromatopsia,
      },
      short: { ...base.short, ...(d.visionShortNames || {}) },
      distinct: d.visionDistinct || base.distinct,
      lowSplit: d.visionLowSplit || base.lowSplit,
      resetAria: d.visionReset || base.resetAria,
      pillTitle: typeof d.visionPillTitle === 'function' ? d.visionPillTitle : base.pillTitle,
    };
  };

  // Mount same-document SVG filter definitions (CSP-compliant, no data: URI).
  if (doc?.body) {
    const existing = doc.querySelector('svg[data-ab-vision-defs="true"]');
    if (!existing) {
      injectedSvg = createVisionDefsSvg(doc);
      doc.body.append(injectedSvg);
    }
  }

  // Build compact #vision-pill DOM cleanly with createElement (zero innerHTML).
  let pillDot = null;
  let swatchUser = null;
  let swatchAssistant = null;
  let pillLabel = null;
  let resetBtn = null;

  if (badge && doc) {
    pillDot = doc.createElement('span');
    pillDot.className = 'vision-dot';
    pillDot.setAttribute('aria-hidden', 'true');

    const swatches = doc.createElement('span');
    swatches.className = 'vision-swatches';
    swatches.setAttribute('aria-hidden', 'true');

    swatchUser = doc.createElement('span');
    swatchUser.className = 'vision-swatch';
    swatchAssistant = doc.createElement('span');
    swatchAssistant.className = 'vision-swatch';
    swatches.append(swatchUser, swatchAssistant);

    pillLabel = doc.createElement('span');
    pillLabel.id = 'vision-label';
    pillLabel.className = 'vision-label';

    resetBtn = doc.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'vision-reset';
    resetBtn.className = 'vision-reset';
    resetBtn.textContent = '×';

    badge.replaceChildren(pillDot, swatches, pillLabel, resetBtn);
    badge.hidden = true;
  }

  function populateSelect() {
    if (!select) return;
    const t = copy();
    select.setAttribute('aria-label', t.selectAria);
    select.title = t.selectAria;
    select.replaceChildren(...VISION_MODES.map(mode => new Option(t.options[mode], mode)));
    select.value = activeMode;
    select.dataset.visionActive = String(activeMode !== 'none');
  }

  function applyStageAttribute() {
    if (!previewStage) return;
    if (activeMode === 'none') {
      delete previewStage.dataset.vision;
    } else {
      previewStage.dataset.vision = activeMode;
    }
  }

  function sync(overrideRecipe = null) {
    const t = copy();
    if (select) {
      if (select.value !== activeMode) select.value = activeMode;
      select.dataset.visionActive = String(activeMode !== 'none');
    }
    applyStageAttribute();

    if (activeMode === 'none') {
      lastAudit = null;
      if (badge) {
        badge.hidden = true;
        delete badge.dataset.vision;
        delete badge.dataset.distinct;
      }
      return null;
    }

    const recipe = overrideRecipe || getRecipe();
    const mode = getMode() === 'light' ? 'light' : 'dark';
    const persona = getPersona?.();
    const audit = auditColorVisionDistinction(recipe, { mode, vision: activeMode, persona });
    lastAudit = audit;

    if (badge && pillLabel && resetBtn) {
      const modeName = t.short[activeMode] || activeMode;
      const statusText = audit.distinct ? t.distinct : t.lowSplit;
      badge.hidden = false;
      badge.dataset.vision = activeMode;
      badge.dataset.distinct = String(audit.distinct);
      badge.title = t.pillTitle(
        modeName,
        audit.distinct,
        audit.userVsAssistantRatio,
        audit.userVsAssistantDeltaE,
        audit.accentVsSurfaceRatio,
      );
      pillLabel.textContent = `${modeName} · ${statusText} · ${audit.userVsAssistantRatio.toFixed(1)}:1`;
      if (swatchUser) swatchUser.style.backgroundColor = audit.simulatedColors.user;
      if (swatchAssistant) swatchAssistant.style.backgroundColor = audit.simulatedColors.assistant;
      resetBtn.setAttribute('aria-label', t.resetAria);
      resetBtn.title = t.resetAria;
    }

    return audit;
  }

  function setMode(nextMode) {
    const normalized = VISION_MODES.includes(nextMode) ? nextMode : 'none';
    const changed = normalized !== activeMode;
    activeMode = normalized;
    const audit = sync();
    if (changed) {
      onChange?.(activeMode, audit);
    }
    return activeMode;
  }

  function setLang(nextLang) {
    lang = nextLang === 'zh' ? 'zh' : 'en';
    populateSelect();
    sync();
  }

  const handleSelectChange = () => {
    setMode(select.value);
  };
  const handleResetClick = () => {
    setMode('none');
    select?.focus({ preventScroll: true });
  };

  select?.addEventListener('change', handleSelectChange);
  resetBtn?.addEventListener('click', handleResetClick);

  populateSelect();
  sync();

  return {
    getMode: () => activeMode,
    setMode,
    reset: () => setMode('none'),
    sync,
    setLang,
    getLastAudit: () => lastAudit,
    destroy() {
      select?.removeEventListener('change', handleSelectChange);
      resetBtn?.removeEventListener('click', handleResetClick);
      activeMode = 'none';
      lastAudit = null;
      applyStageAttribute();
      if (select) {
        select.value = 'none';
        delete select.dataset.visionActive;
      }
      if (badge) {
        badge.hidden = true;
        delete badge.dataset.vision;
        delete badge.dataset.distinct;
        badge.replaceChildren();
      }
      injectedSvg?.remove();
      injectedSvg = null;
    },
  };
}

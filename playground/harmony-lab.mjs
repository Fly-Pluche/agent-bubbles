import {
  HARMONY_RULES,
  HARMONY_VIBES,
  srgbToOklch,
  oklchToHex,
  generateHarmonyTheme,
  generateHarmonyVariants,
} from '../src/core/harmony.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { shareLinkFor } from './share-link.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SEED_HEX_RE = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const CARD_SWATCH_ROLES = Object.freeze(['background', 'userBubble', 'accent', 'secondary', 'tertiary']);
const PERSONA_SLOTS = Object.freeze([
  Object.freeze({ id: 'gemini', label: 'Gemini', slot: 'accent' }),
  Object.freeze({ id: 'claude', label: 'Claude', slot: 'secondary' }),
  Object.freeze({ id: 'chatgpt', label: 'ChatGPT', slot: 'tertiary' }),
  Object.freeze({ id: 'deepseek', label: 'DeepSeek', slot: 'companion' }),
]);

export const CURATED_HARMONY_SEEDS = Object.freeze([
  Object.freeze({ id: 'violet', hex: '#7c3aed', nameEn: 'Violet', nameZh: '紫罗兰' }),
  Object.freeze({ id: 'ocean', hex: '#0ea5e9', nameEn: 'Ocean', nameZh: '海天蓝' }),
  Object.freeze({ id: 'emerald', hex: '#10b981', nameEn: 'Emerald', nameZh: '翡翠绿' }),
  Object.freeze({ id: 'rose', hex: '#f43f5e', nameEn: 'Rose', nameZh: '玫瑰红' }),
  Object.freeze({ id: 'amber', hex: '#f59e0b', nameEn: 'Amber', nameZh: '琥珀金' }),
  Object.freeze({ id: 'sakura', hex: '#ec4899', nameEn: 'Sakura', nameZh: '樱花粉' }),
  Object.freeze({ id: 'indigo', hex: '#4f46e5', nameEn: 'Indigo', nameZh: '靛青蓝' }),
  Object.freeze({ id: 'forest', hex: '#15803d', nameEn: 'Forest', nameZh: '松林绿' }),
]);

export const HARMONY_RULE_META = Object.freeze({
  analogous: Object.freeze({
    labelEn: 'Analogous',
    labelZh: '邻近色',
    anglesEn: '0° · ±30°',
    anglesZh: '0° · ±30°',
  }),
  complementary: Object.freeze({
    labelEn: 'Complementary',
    labelZh: '互补色',
    anglesEn: '0° · 180°',
    anglesZh: '0° · 180°',
  }),
  triadic: Object.freeze({
    labelEn: 'Triadic',
    labelZh: '三等分',
    anglesEn: '0° · 120° · 240°',
    anglesZh: '0° · 120° · 240°',
  }),
  'split-complementary': Object.freeze({
    labelEn: 'Split-Complementary',
    labelZh: '分裂互补',
    anglesEn: '0° · 150° · 210°',
    anglesZh: '0° · 150° · 210°',
  }),
  monochrome: Object.freeze({
    labelEn: 'Monochrome',
    labelZh: '单色阶',
    anglesEn: 'Single hue',
    anglesZh: '同色相',
  }),
  tetradic: Object.freeze({
    labelEn: 'Tetradic',
    labelZh: '四色矩形',
    anglesEn: '0° · 90° · 180° · 270°',
    anglesZh: '0° · 90° · 180° · 270°',
  }),
});

export const HARMONY_VIBE_META = Object.freeze({
  midnight: Object.freeze({ labelEn: 'Midnight', labelZh: '午夜极光' }),
  glass: Object.freeze({ labelEn: 'Glass', labelZh: '液态玻璃' }),
  nordic: Object.freeze({ labelEn: 'Nordic', labelZh: '北欧冰霜' }),
  pastel: Object.freeze({ labelEn: 'Pastel', labelZh: '粉彩绒感' }),
  editorial: Object.freeze({ labelEn: 'Editorial', labelZh: '手账纸墨' }),
  cyber: Object.freeze({ labelEn: 'Cyber', labelZh: '赛博霓虹' }),
});

const COPY = Object.freeze({
  en: {
    dialogTitle: 'OKLCH Seed Color Harmony Lab',
    dialogSubtitle: 'Pick any brand color to synthesize 6 perceptually uniform harmonies verified for both Dark & Light modes.',
    badge: target => `OKLCH · WCAG ${target}`,
    close: 'Close',
    seedPickerLabel: 'Pick seed color',
    seedHexLabel: 'Seed HEX',
    seedHexPlaceholder: '#7c3aed',
    randomSeed: 'Random Seed',
    randomSeedTip: 'Generate a fresh perceptually balanced OKLCH seed color',
    presetsLabel: 'Brand seeds',
    vibeLabel: 'Vibe',
    contrastLabel: 'Contrast',
    contrastAA: 'WCAG AA (4.5:1)',
    contrastAAA: 'WCAG AAA (7.0:1)',
    modeLabel: 'Preview',
    modeDark: '☾ Dark',
    modeLight: '☼ Light',
    gridTitle: '6 OKLCH Harmony Schemes',
    gridHint: 'Click any scheme to compare Dark + Light swatches and apply in 1 click',
    trackDarkLabel: 'Dark',
    trackLightLabel: 'Light',
    darkContrast: (grade, ratio) => `Dark ${grade} · ${ratio}:1`,
    lightContrast: (grade, ratio) => `Light ${grade} · ${ratio}:1`,
    darkContrastTip: (grade, ratio, target) => `Dark mode minimum WCAG 2.1 contrast is ${ratio}:1 (${grade}, target ${target}).`,
    lightContrastTip: (grade, ratio, target) => `Light mode minimum WCAG 2.1 contrast is ${ratio}:1 (${grade}, target ${target}).`,
    miniUser: 'One seed hex, six WCAG-verified OKLCH harmonies.',
    miniAssistant: 'Every persona accent, bubble surface, and composer token stays legible across Dark & Light.',
    personaGroupLabel: '4 harmonized model accents',
    swatchRoles: {
      background: 'Canvas',
      surface: 'Surface',
      userBubble: 'User',
      accent: 'Accent',
      secondary: 'Secondary',
      tertiary: 'Tertiary',
      companion: 'Companion',
      text: 'Text',
    },
    invalidHexEmpty: 'Enter a 3- or 6-digit hex color (e.g. #7c3aed or #f0a).',
    invalidHexFormat: raw => `"${raw}" is not a valid hex color. Use 3 or 6 hex digits (e.g. #7c3aed or #10b981).`,
    downloadJson: 'Download JSON',
    copyLink: 'Copy #r= Link',
    applyToStudio: 'Apply to Studio',
    shareFallbackLabel: 'Generated #r= theme share URL',
    statusRandom: hex => `Rolled new OKLCH seed ${hex.toUpperCase()}.`,
    statusLinkCopied: 'Copied #r= Studio share link to clipboard.',
    statusLinkFallback: 'Share link ready below — press ⌘C / Ctrl+C to copy.',
    statusLinkFailed: 'Could not encode share link for this recipe.',
    statusDownloaded: file => `Downloaded strict-valid ${file}.`,
    shapeNames: { rounded: 'Rounded', pill: 'Pill', sharp: 'Sharp', pixel: 'Pixel', paper: 'Paper' },
    borderNames: { hairline: 'Hairline', double: 'Double', 'glow-thin': 'Glow thin' },
    fxNames: {
      'aurora-ribbon': 'Aurora ribbon',
      prism: 'Prism glints',
      'frost-melt': 'Frost melt',
      'sakura-burst': 'Sakura burst',
      'ink-ripple': 'Ink ripple',
      'matrix-glyph': 'Matrix glyph',
    },
  },
  zh: {
    dialogTitle: 'OKLCH 种子配色实验室',
    dialogSubtitle: '任选一个品牌种子色，实时推演 6 种感知均匀的 OKLCH 和谐配色，深浅双模式自动通过 WCAG 对比度校验。',
    badge: target => `OKLCH · WCAG ${target}`,
    close: '关闭',
    seedPickerLabel: '选择种子颜色',
    seedHexLabel: '种子色值 (HEX)',
    seedHexPlaceholder: '#7c3aed',
    randomSeed: '随机种子色',
    randomSeedTip: '随机生成一颗高区分度的 OKLCH 感知均匀种子色',
    presetsLabel: '精选种子',
    vibeLabel: '材质氛围',
    contrastLabel: '对比度目标',
    contrastAA: 'WCAG AA (4.5:1)',
    contrastAAA: 'WCAG AAA (7.0:1)',
    modeLabel: '预览外观',
    modeDark: '☾ 深色',
    modeLight: '☼ 浅色',
    gridTitle: '6 种 OKLCH 和谐配色方案',
    gridHint: '点击任意卡片实时对比深浅色板，一键应用到工作台（支持撤销）',
    trackDarkLabel: '深色',
    trackLightLabel: '浅色',
    darkContrast: (grade, ratio) => `深色 ${grade} · ${ratio}:1`,
    lightContrast: (grade, ratio) => `浅色 ${grade} · ${ratio}:1`,
    darkContrastTip: (grade, ratio, target) => `深色模式全界面最低 WCAG 2.1 对比度为 ${ratio}:1（${grade}，目标 ${target}）。`,
    lightContrastTip: (grade, ratio, target) => `浅色模式全界面最低 WCAG 2.1 对比度为 ${ratio}:1（${grade}，目标 ${target}）。`,
    miniUser: '一个种子色，六套 WCAG 达标的 OKLCH 和谐配色。',
    miniAssistant: '四个模型角色强调色、气泡材质与输入框在深浅模式下均自动保持清晰可读。',
    personaGroupLabel: '4 角色和谐强调色',
    swatchRoles: {
      background: '画布底色',
      surface: '卡片表面',
      userBubble: '用户气泡',
      accent: '主强调色',
      secondary: '次强调色',
      tertiary: '第三辅色',
      companion: '伴随点缀',
      text: '主正文色',
    },
    invalidHexEmpty: '请输入 3 位或 6 位十六进制色值（如 #7c3aed 或 #f0a）。',
    invalidHexFormat: raw => `「${raw}」不是有效的十六进制色值，请输入 3 位或 6 位色码（如 #7c3aed 或 #10b981）。`,
    downloadJson: '下载 JSON',
    copyLink: '复制 #r= 链接',
    applyToStudio: '应用到工作台',
    shareFallbackLabel: '生成的 #r= 主题分享链接',
    statusRandom: hex => `已随机生成新种子色 ${hex.toUpperCase()}。`,
    statusLinkCopied: '已复制 #r= 主题分享链接到剪贴板。',
    statusLinkFallback: '已生成分享链接，请按 ⌘C / Ctrl+C 复制下方地址。',
    statusLinkFailed: '无法为此配方编码分享链接。',
    statusDownloaded: file => `已下载严格校验通过的 ${file}。`,
    shapeNames: { rounded: '圆润圆角', pill: '胶囊圆角', sharp: '利落微方', pixel: '像素切角', paper: '手账纸角' },
    borderNames: { hairline: '极细单边', double: '双层描边', 'glow-thin': '细霓虹边' },
    fxNames: {
      'aurora-ribbon': '极光流光',
      prism: '棱镜碎光',
      'frost-melt': '融霜雪粉',
      'sakura-burst': '樱花扬瓣',
      'ink-ripple': '墨韵涟漪',
      'matrix-glyph': '矩阵微光',
    },
  },
});

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function createDiceIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'hl-btn-icon');
  const paths = [
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
    'M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01',
  ];
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

/**
 * Tolerant seed hex normalizer for interactive input controls.
 * Accepts "#7c3aed", "7c3aed", "#F0A", "f0a", with optional surrounding whitespace.
 */
export function normalizeHarmonySeedInput(raw) {
  if (typeof raw !== 'string') return { ok: false, error: 'invalid', value: '' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'empty', value: '' };
  if (trimmed.length > 64 || !SEED_HEX_RE.test(trimmed)) {
    return { ok: false, error: 'invalid', value: trimmed.slice(0, 24) };
  }
  const digits = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const full = digits.length === 3
    ? digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2]
    : digits;
  return { ok: true, hex: '#' + full.toLowerCase() };
}

/**
 * Pick a vibrant, perceptually balanced random OKLCH seed hex distinct from `currentHex`.
 */
export function pickRandomHarmonySeed(currentHex = null, rng = Math.random) {
  const rand = typeof rng === 'function' ? rng : Math.random;
  let currentHue = null;
  const parsed = normalizeHarmonySeedInput(currentHex);
  if (parsed.ok) {
    const cur = srgbToOklch(parsed.hex);
    if (cur.c > 0.02) currentHue = cur.h;
  }

  let hue = rand() * 360;
  if (currentHue !== null) {
    // Shift at least 40 deg away from the current seed so every click feels clearly distinct.
    hue = (currentHue + 40 + rand() * 280) % 360;
  }
  const lightness = 0.48 + rand() * 0.18;
  const chroma = 0.16 + rand() * 0.08;
  const candidate = oklchToHex({ l: lightness, c: chroma, h: hue });
  if (parsed.ok && candidate === parsed.hex) {
    return oklchToHex({ l: 0.56, c: 0.21, h: (hue + 90) % 360 });
  }
  return candidate;
}

/**
 * Synthesize a single harmony theme directly via core `generateHarmonyTheme`.
 */
export function synthesizeHarmonySelection({
  seed = '#7c3aed',
  harmony = 'analogous',
  vibe = 'midnight',
  mode = 'dark',
  contrastTarget = 'AA',
} = {}) {
  const normalized = normalizeHarmonySeedInput(seed);
  if (!normalized.ok) {
    throw new RangeError(`Invalid seed hex "${seed}"`);
  }
  return generateHarmonyTheme({
    seed: normalized.hex,
    harmony,
    vibe,
    mode,
    contrastTarget,
  });
}

function safeDownloadFilename(variant) {
  const rawSlug = String(variant?.recipe?.meta?.id || `harmony-${variant?.vibe || 'midnight'}-${variant?.harmony || 'analogous'}`);
  const clean = rawSlug
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  return `${clean || 'harmony-theme'}.json`;
}

function defaultDownloadJson(text, filename) {
  const blob = new Blob([text], { type: 'application/json; charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wireRovingRadiogroup(container, items, onActivate, { columns = 1 } = {}) {
  container.addEventListener('keydown', event => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const currentIdx = items.indexOf(document.activeElement);
    if (currentIdx < 0) return;
    event.preventDefault();
    let nextIdx = currentIdx;
    if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = items.length - 1;
    else if (event.key === 'ArrowRight') nextIdx = (currentIdx + 1) % items.length;
    else if (event.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + items.length) % items.length;
    else if (event.key === 'ArrowDown') nextIdx = (currentIdx + columns) % items.length;
    else if (event.key === 'ArrowUp') nextIdx = (currentIdx - columns + items.length) % items.length;
    const target = items[nextIdx];
    if (target) {
      onActivate(target);
      target.focus({ preventScroll: true });
    }
  });
}

/**
 * Mount the interactive OKLCH Seed Color Harmony Lab modal inside Studio.
 */
export function mountHarmonyLab({
  trigger = null,
  getLang = () => 'en',
  getMode = () => 'dark',
  isOnline = false,
  getShareBase = () => '',
  onApply = () => {},
  onDownload = null,
} = {}) {
  let lang = getLang() === 'zh' ? 'zh' : 'en';
  let seed = CURATED_HARMONY_SEEDS[0].hex;
  let selectedRule = HARMONY_RULES[0];
  let vibe = HARMONY_VIBES[0];
  let contrastTarget = 'AA';
  let previewMode = getMode() === 'light' ? 'light' : 'dark';
  let variants = [];
  let previousFocus = null;
  let shareTicket = 0;
  let hasRenderedOnce = false;

  const copy = () => COPY[lang === 'zh' ? 'zh' : 'en'];
  const ruleLabel = rule => (lang === 'zh' ? HARMONY_RULE_META[rule].labelZh : HARMONY_RULE_META[rule].labelEn);
  const ruleAngles = rule => (lang === 'zh' ? HARMONY_RULE_META[rule].anglesZh : HARMONY_RULE_META[rule].anglesEn);
  const vibeLabel = id => (lang === 'zh' ? HARMONY_VIBE_META[id].labelZh : HARMONY_VIBE_META[id].labelEn);

  // Build native top-layer <dialog id="harmony-lab-dialog"> (zero innerHTML)
  const dialog = el('dialog', undefined, 'hl-dialog');
  dialog.id = 'harmony-lab-dialog';
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'harmony-lab-title');
  dialog.setAttribute('aria-describedby', 'harmony-lab-subtitle');

  const shell = el('div', undefined, 'hl-shell');

  // Header
  const header = el('header', undefined, 'hl-header');
  const titleGroup = el('div', undefined, 'hl-title-group');
  const titleRow = el('div', undefined, 'hl-title-row');
  const titleEl = el('h2', '', 'hl-title');
  titleEl.id = 'harmony-lab-title';
  const badgeEl = el('span', '', 'hl-badge');
  badgeEl.id = 'harmony-lab-badge';
  titleRow.append(titleEl, badgeEl);
  const subtitleEl = el('p', '', 'hl-subtitle');
  subtitleEl.id = 'harmony-lab-subtitle';
  titleGroup.append(titleRow, subtitleEl);
  const closeBtn = el('button', '', 'hl-close');
  closeBtn.type = 'button';
  closeBtn.id = 'harmony-lab-close';
  header.append(titleGroup, closeBtn);

  // Scrollable body
  const body = el('div', undefined, 'hl-body');

  // 1. Seed Controls Card
  const seedCard = el('section', undefined, 'hl-seed-card');
  const seedTop = el('div', undefined, 'hl-seed-top');

  const pickerWrap = el('label', undefined, 'hl-picker-wrap');
  const pickerInput = el('input', undefined, 'hl-seed-picker');
  pickerInput.type = 'color';
  pickerInput.id = 'harmony-seed-picker';
  pickerInput.value = seed;
  pickerWrap.append(pickerInput);

  const hexGroup = el('div', undefined, 'hl-hex-group');
  const hexLabel = el('label', '', 'hl-field-label');
  hexLabel.htmlFor = 'harmony-seed-hex';
  const hexRow = el('div', undefined, 'hl-hex-row');
  const hexInput = el('input', undefined, 'hl-seed-hex');
  hexInput.type = 'text';
  hexInput.id = 'harmony-seed-hex';
  hexInput.value = seed;
  hexInput.autocomplete = 'off';
  hexInput.spellcheck = false;
  hexInput.maxLength = 16;
  hexInput.dir = 'ltr';
  hexInput.setAttribute('aria-describedby', 'harmony-seed-error');
  hexInput.setAttribute('aria-invalid', 'false');

  const oklchReadout = el('span', '', 'hl-oklch-pill');
  oklchReadout.id = 'harmony-seed-oklch';
  oklchReadout.dir = 'ltr';

  const randomBtn = el('button', undefined, 'hl-random-btn');
  randomBtn.type = 'button';
  randomBtn.id = 'harmony-random-seed';
  const randomText = el('span');
  randomBtn.append(createDiceIcon(), randomText);

  hexRow.append(hexInput, oklchReadout, randomBtn);
  hexGroup.append(hexLabel, hexRow);
  seedTop.append(pickerWrap, hexGroup);

  const seedErrorEl = el('p', '', 'hl-seed-error');
  seedErrorEl.id = 'harmony-seed-error';
  seedErrorEl.setAttribute('role', 'alert');
  seedErrorEl.hidden = true;

  const presetsBar = el('div', undefined, 'hl-presets-bar');
  const presetsLabel = el('span', '', 'hl-bar-label');
  presetsLabel.id = 'harmony-presets-label';
  const presetsGroup = el('div', undefined, 'hl-seed-presets');
  presetsGroup.id = 'harmony-seed-presets';
  presetsGroup.setAttribute('role', 'group');
  presetsGroup.setAttribute('aria-labelledby', 'harmony-presets-label');

  const presetButtons = CURATED_HARMONY_SEEDS.map(preset => {
    const btn = el('button', undefined, 'hl-seed-chip');
    btn.type = 'button';
    btn.dataset.seedPreset = preset.hex;
    btn.setAttribute('aria-pressed', 'false');
    const dot = el('span', undefined, 'hl-seed-dot');
    dot.setAttribute('aria-hidden', 'true');
    dot.style.backgroundColor = preset.hex;
    const nameSpan = el('span', '', 'hl-seed-name');
    btn.append(dot, nameSpan);
    presetsGroup.append(btn);
    return { preset, btn, nameSpan };
  });

  presetsBar.append(presetsLabel, presetsGroup);
  seedCard.append(seedTop, seedErrorEl, presetsBar);

  // 2. Controls Bar (6 Vibes + Contrast Target + Preview Mode)
  const controlsBar = el('section', undefined, 'hl-controls-bar');

  const vibeGroupWrap = el('div', undefined, 'hl-control-group hl-control-group--vibe');
  const vibeLabelEl = el('span', '', 'hl-bar-label');
  vibeLabelEl.id = 'harmony-vibe-label';
  const vibeGroup = el('div', undefined, 'hl-pill-group');
  vibeGroup.id = 'harmony-vibe-group';
  vibeGroup.setAttribute('role', 'radiogroup');
  vibeGroup.setAttribute('aria-labelledby', 'harmony-vibe-label');

  const vibeButtons = HARMONY_VIBES.map(id => {
    const btn = el('button', '', 'hl-pill-btn');
    btn.type = 'button';
    btn.id = `harmony-vibe-${id}`;
    btn.dataset.harmonyVibe = id;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', 'false');
    vibeGroup.append(btn);
    return { id, btn };
  });
  vibeGroupWrap.append(vibeLabelEl, vibeGroup);

  const togglesCluster = el('div', undefined, 'hl-toggles-cluster');

  const contrastGroupWrap = el('div', undefined, 'hl-control-group');
  const contrastLabelEl = el('span', '', 'hl-bar-label');
  contrastLabelEl.id = 'harmony-contrast-label';
  const contrastGroup = el('div', undefined, 'hl-seg-group');
  contrastGroup.id = 'harmony-contrast-group';
  contrastGroup.setAttribute('role', 'radiogroup');
  contrastGroup.setAttribute('aria-labelledby', 'harmony-contrast-label');

  const contrastButtons = ['AA', 'AAA'].map(target => {
    const btn = el('button', '', 'hl-seg-btn');
    btn.type = 'button';
    btn.id = `harmony-contrast-${target.toLowerCase()}`;
    btn.dataset.harmonyContrast = target;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', 'false');
    contrastGroup.append(btn);
    return { target, btn };
  });
  contrastGroupWrap.append(contrastLabelEl, contrastGroup);

  const modeGroupWrap = el('div', undefined, 'hl-control-group');
  const modeLabelEl = el('span', '', 'hl-bar-label');
  modeLabelEl.id = 'harmony-mode-label';
  const modeGroup = el('div', undefined, 'hl-seg-group');
  modeGroup.id = 'harmony-mode-group';
  modeGroup.setAttribute('role', 'radiogroup');
  modeGroup.setAttribute('aria-labelledby', 'harmony-mode-label');

  const modeButtons = ['dark', 'light'].map(mode => {
    const btn = el('button', '', 'hl-seg-btn');
    btn.type = 'button';
    btn.id = `harmony-mode-${mode}`;
    btn.dataset.harmonyMode = mode;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', 'false');
    modeGroup.append(btn);
    return { mode, btn };
  });
  modeGroupWrap.append(modeLabelEl, modeGroup);

  togglesCluster.append(contrastGroupWrap, modeGroupWrap);
  controlsBar.append(vibeGroupWrap, togglesCluster);

  // 3. Live 6-Rule Harmony Grid
  const gridSection = el('section', undefined, 'hl-grid-section');
  const gridHead = el('div', undefined, 'hl-section-head');
  const gridTitle = el('h3', '', 'hl-section-title');
  gridTitle.id = 'harmony-grid-title';
  const gridHint = el('span', '', 'hl-section-hint');
  gridHint.id = 'harmony-grid-hint';
  gridHead.append(gridTitle, gridHint);

  const gridEl = el('div', undefined, 'hl-grid');
  gridEl.id = 'harmony-grid';
  gridEl.setAttribute('role', 'radiogroup');
  gridEl.setAttribute('aria-labelledby', 'harmony-grid-title');

  const cardRefs = HARMONY_RULES.map(rule => {
    const card = el('button', undefined, 'hl-card');
    card.type = 'button';
    card.id = `harmony-card-${rule}`;
    card.dataset.harmonyRule = rule;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', 'false');

    const cardTop = el('div', undefined, 'hl-card-top');
    const nameEl = el('span', '', 'hl-card-title');
    const anglesEl = el('span', '', 'hl-card-angles');
    cardTop.append(nameEl, anglesEl);

    const tracks = el('div', undefined, 'hl-card-tracks');
    const makeTrack = mode => {
      const track = el('div', undefined, `hl-track hl-track--${mode}`);
      track.dataset.trackMode = mode;
      const modeTag = el('span', mode === 'dark' ? '☾' : '☼', 'hl-track-mode');
      modeTag.setAttribute('aria-hidden', 'true');
      const swWrap = el('span', undefined, 'hl-track-swatches');
      swWrap.setAttribute('aria-hidden', 'true');
      const swatches = CARD_SWATCH_ROLES.map(role => {
        const dot = el('span', undefined, 'hl-card-swatch');
        dot.dataset.swatchRole = role;
        swWrap.append(dot);
        return { role, dot };
      });
      const ratioEl = el('span', '', 'hl-track-ratio');
      track.append(modeTag, swWrap, ratioEl);
      return { track, swatches, ratioEl };
    };

    const darkTrack = makeTrack('dark');
    const lightTrack = makeTrack('light');
    tracks.append(darkTrack.track, lightTrack.track);
    card.append(cardTop, tracks);
    gridEl.append(card);

    return { rule, card, nameEl, anglesEl, darkTrack, lightTrack };
  });

  gridSection.append(gridHead, gridEl);

  // 4. Live Mini Dual-Mode Contrast & Swatch Summary
  const summarySection = el('section', undefined, 'hl-summary');
  summarySection.id = 'harmony-summary';

  const summaryHead = el('div', undefined, 'hl-summary-head');
  const summaryIdentity = el('div', undefined, 'hl-summary-identity');
  const selectedNameEl = el('strong', '', 'hl-selected-name');
  selectedNameEl.id = 'harmony-selected-name';
  const selectedMetaEl = el('span', '', 'hl-selected-meta');
  selectedMetaEl.id = 'harmony-selected-meta';
  summaryIdentity.append(selectedNameEl, selectedMetaEl);

  const contrastBadges = el('div', undefined, 'hl-contrast-badges');
  const makeContrastBadge = mode => {
    const pill = el('span', undefined, 'hl-contrast-badge');
    pill.id = `harmony-${mode}-contrast`;
    pill.dataset.mode = mode;
    pill.dataset.grade = 'AA';
    const dot = el('span', undefined, 'hl-contrast-dot');
    dot.setAttribute('aria-hidden', 'true');
    const label = el('span');
    label.id = `harmony-${mode}-contrast-text`;
    pill.append(dot, label);
    return { pill, label };
  };
  const darkBadge = makeContrastBadge('dark');
  const lightBadge = makeContrastBadge('light');
  contrastBadges.append(darkBadge.pill, lightBadge.pill);
  summaryHead.append(summaryIdentity, contrastBadges);

  const summaryBody = el('div', undefined, 'hl-summary-body');

  // Mini Chat Preview
  const miniPreview = el('div', undefined, 'hl-mini-preview');
  miniPreview.id = 'harmony-mini-preview';
  const miniUser = el('div', '', 'hl-mini-bubble hl-mini-user');
  const miniAssistant = el('div', '', 'hl-mini-bubble hl-mini-assistant');
  const miniAssistantText = el('span', '', 'hl-mini-assistant-text');
  const miniPersonas = el('div', undefined, 'hl-mini-personas');
  miniPersonas.setAttribute('role', 'group');
  const personaRefs = PERSONA_SLOTS.map(slotInfo => {
    const chip = el('span', undefined, 'hl-persona-chip');
    chip.dataset.persona = slotInfo.id;
    const dot = el('span', undefined, 'hl-persona-dot');
    dot.setAttribute('aria-hidden', 'true');
    const name = el('span', slotInfo.label, 'hl-persona-name');
    chip.append(dot, name);
    miniPersonas.append(chip);
    return { ...slotInfo, chip, dot };
  });
  miniAssistant.append(miniAssistantText, miniPersonas);
  miniPreview.append(miniUser, miniAssistant);

  // Full 8-swatch active-mode summary strip
  const summarySwatches = el('div', undefined, 'hl-summary-swatches');
  summarySwatches.id = 'harmony-summary-swatches';

  summaryBody.append(miniPreview, summarySwatches);

  // Fallback share link input (shown only when clipboard write fails)
  const shareFallback = el('input', undefined, 'hl-share-fallback');
  shareFallback.id = 'harmony-share-fallback';
  shareFallback.type = 'text';
  shareFallback.readOnly = true;
  shareFallback.dir = 'ltr';
  shareFallback.hidden = true;

  summarySection.append(summaryHead, summaryBody, shareFallback);
  body.append(seedCard, controlsBar, gridSection, summarySection);

  // Footer
  const footer = el('footer', undefined, 'hl-footer');
  const statusEl = el('p', '', 'hl-status');
  statusEl.id = 'harmony-lab-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');

  const footerActions = el('div', undefined, 'hl-footer-actions');
  const downloadBtn = el('button', '', 'hl-sec-btn');
  downloadBtn.type = 'button';
  downloadBtn.id = 'harmony-download-json';
  const copyLinkBtn = el('button', '', 'hl-sec-btn');
  copyLinkBtn.type = 'button';
  copyLinkBtn.id = 'harmony-copy-link';
  const applyBtn = el('button', '', 'hl-primary-btn');
  applyBtn.type = 'button';
  applyBtn.id = 'harmony-apply';
  footerActions.append(downloadBtn, copyLinkBtn, applyBtn);
  footer.append(statusEl, footerActions);

  shell.append(header, body, footer);
  dialog.append(shell);
  document.body.append(dialog);

  function setStatus(text, tone = '') {
    statusEl.textContent = text;
    if (tone) statusEl.dataset.tone = tone;
    else delete statusEl.dataset.tone;
  }

  function clearSeedError() {
    seedErrorEl.hidden = true;
    seedErrorEl.textContent = '';
    hexInput.setAttribute('aria-invalid', 'false');
  }

  function showSeedError(message) {
    seedErrorEl.textContent = message;
    seedErrorEl.hidden = false;
    hexInput.setAttribute('aria-invalid', 'true');
  }

  function currentVariant() {
    return variants.find(v => v.harmony === selectedRule) || variants[0] || null;
  }

  function applyStaticCopy() {
    const t = copy();
    titleEl.textContent = t.dialogTitle;
    subtitleEl.textContent = t.dialogSubtitle;
    badgeEl.textContent = t.badge(contrastTarget);
    closeBtn.textContent = t.close;
    closeBtn.setAttribute('aria-label', t.close);
    pickerInput.setAttribute('aria-label', t.seedPickerLabel);
    hexLabel.textContent = t.seedHexLabel;
    hexInput.placeholder = t.seedHexPlaceholder;
    randomText.textContent = t.randomSeed;
    randomBtn.title = t.randomSeedTip;
    presetsLabel.textContent = t.presetsLabel;
    for (const { preset, btn, nameSpan } of presetButtons) {
      const label = lang === 'zh' ? preset.nameZh : preset.nameEn;
      nameSpan.textContent = label;
      btn.title = `${label} (${preset.hex.toUpperCase()})`;
    }
    vibeLabelEl.textContent = t.vibeLabel;
    for (const { id, btn } of vibeButtons) {
      btn.textContent = vibeLabel(id);
    }
    contrastLabelEl.textContent = t.contrastLabel;
    contrastButtons[0].btn.textContent = t.contrastAA;
    contrastButtons[1].btn.textContent = t.contrastAAA;
    modeLabelEl.textContent = t.modeLabel;
    modeButtons[0].btn.textContent = t.modeDark;
    modeButtons[1].btn.textContent = t.modeLight;
    gridTitle.textContent = t.gridTitle;
    gridHint.textContent = t.gridHint;
    for (const ref of cardRefs) {
      ref.nameEl.textContent = ruleLabel(ref.rule);
      ref.anglesEl.textContent = ruleAngles(ref.rule);
    }
    miniUser.textContent = t.miniUser;
    miniAssistantText.textContent = t.miniAssistant;
    miniPersonas.setAttribute('aria-label', t.personaGroupLabel);
    shareFallback.setAttribute('aria-label', t.shareFallbackLabel);
    downloadBtn.textContent = t.downloadJson;
    copyLinkBtn.textContent = t.copyLink;
    applyBtn.textContent = t.applyToStudio;
  }

  function syncControlStates() {
    badgeEl.textContent = copy().badge(contrastTarget);

    for (const { preset, btn } of presetButtons) {
      btn.setAttribute('aria-pressed', String(preset.hex === seed));
    }

    for (const { id, btn } of vibeButtons) {
      const active = id === vibe;
      btn.setAttribute('aria-checked', String(active));
      btn.tabIndex = active ? 0 : -1;
    }

    for (const { target, btn } of contrastButtons) {
      const active = target === contrastTarget;
      btn.setAttribute('aria-checked', String(active));
      btn.tabIndex = active ? 0 : -1;
    }

    for (const { mode, btn } of modeButtons) {
      const active = mode === previewMode;
      btn.setAttribute('aria-checked', String(active));
      btn.tabIndex = active ? 0 : -1;
    }
  }

  function renderSummary(variant) {
    if (!variant) return;
    const t = copy();
    const activePalette = variant.palette[previewMode];
    const activeSwatches = variant.swatches[previewMode];
    const darkReport = variant.contrast.dark;
    const lightReport = variant.contrast.light;
    const darkRatioText = darkReport.minRatio.toFixed(1);
    const lightRatioText = lightReport.minRatio.toFixed(1);

    selectedNameEl.textContent = `${vibeLabel(variant.vibe)} · ${ruleLabel(variant.harmony)} (${variant.seed.toUpperCase()})`;
    const shapeLabel = t.shapeNames[variant.recipe.surface.shape] || variant.recipe.surface.shape;
    const borderLabel = t.borderNames[variant.recipe.surface.border] || variant.recipe.surface.border;
    const fxLabel = t.fxNames[variant.recipe.typingFx.effect] || variant.recipe.typingFx.effect;
    selectedMetaEl.textContent = `${shapeLabel} · ${borderLabel} · ${fxLabel}`;

    darkBadge.pill.dataset.grade = darkReport.grade;
    darkBadge.pill.dataset.ratio = darkRatioText;
    darkBadge.label.textContent = t.darkContrast(darkReport.grade, darkRatioText);
    darkBadge.pill.title = t.darkContrastTip(darkReport.grade, darkRatioText, contrastTarget);

    lightBadge.pill.dataset.grade = lightReport.grade;
    lightBadge.pill.dataset.ratio = lightRatioText;
    lightBadge.label.textContent = t.lightContrast(lightReport.grade, lightRatioText);
    lightBadge.pill.title = t.lightContrastTip(lightReport.grade, lightRatioText, contrastTarget);

    // Paint live mini chat preview for active previewMode
    const radiusMap = { sharp: '7px', pill: '20px', paper: '5px', rounded: '14px', pixel: '2px' };
    miniPreview.dataset.previewMode = previewMode;
    miniPreview.style.setProperty('--hl-stage-bg', activePalette.background);
    miniPreview.style.setProperty('--hl-stage-border', activePalette.border);
    miniPreview.style.setProperty('--hl-stage-user-bg', activePalette.userBubble);
    miniPreview.style.setProperty('--hl-stage-user-ink', activePalette.userBubbleText);
    miniPreview.style.setProperty('--hl-stage-asst-bg', activePalette.assistantBubble);
    miniPreview.style.setProperty('--hl-stage-asst-ink', activePalette.assistantBubbleText);
    miniPreview.style.setProperty('--hl-stage-accent', activePalette.accent);
    miniPreview.style.setProperty('--hl-stage-radius', radiusMap[variant.recipe.surface.shape] || '14px');

    for (const p of personaRefs) {
      const hex = activePalette[p.slot];
      p.dot.style.backgroundColor = hex;
      p.chip.dataset.hex = hex;
      p.chip.title = `${p.label}: ${hex}`;
    }

    // Active-mode 8-swatch summary chips
    summarySwatches.replaceChildren(...activeSwatches.map(sw => {
      const chip = el('div', undefined, 'hl-swatch-chip');
      chip.dataset.swatchRole = sw.role;
      chip.dataset.hex = sw.hex;
      const dot = el('span', undefined, 'hl-summary-swatch');
      dot.setAttribute('aria-hidden', 'true');
      dot.style.backgroundColor = sw.hex;
      const textWrap = el('span', undefined, 'hl-swatch-text');
      const roleLabelEl = el('span', t.swatchRoles[sw.role] || sw.label, 'hl-summary-swatch-label');
      const hexCode = el('code', sw.hex, 'hl-summary-swatch-hex');
      textWrap.append(roleLabelEl, hexCode);
      chip.append(dot, textWrap);
      return chip;
    }));
  }

  function renderAll({ preserveStatus = false } = {}) {
    hasRenderedOnce = true;
    const t = copy();
    const ok = srgbToOklch(seed);
    oklchReadout.textContent = `L ${ok.l.toFixed(2)} · C ${ok.c.toFixed(2)} · H ${Math.round(ok.h)}°`;

    variants = generateHarmonyVariants(seed, {
      vibe,
      mode: previewMode,
      contrastTarget,
    });

    syncControlStates();

    for (const ref of cardRefs) {
      const variant = variants.find(v => v.harmony === ref.rule);
      if (!variant) continue;
      const isSelected = ref.rule === selectedRule;
      ref.card.setAttribute('aria-checked', String(isSelected));
      ref.card.tabIndex = isSelected ? 0 : -1;
      ref.card.dataset.contrastTarget = contrastTarget;

      for (const [modeKey, trackRef] of [['dark', ref.darkTrack], ['light', ref.lightTrack]]) {
        const pal = variant.palette[modeKey];
        const rep = variant.contrast[modeKey];
        trackRef.track.dataset.activeMode = String(modeKey === previewMode);
        trackRef.track.style.setProperty('--hl-track-bg', pal.background);
        trackRef.track.style.setProperty('--hl-track-ink', pal.text);
        trackRef.track.style.setProperty('--hl-track-border', pal.border);
        for (const sw of trackRef.swatches) {
          sw.dot.style.backgroundColor = pal[sw.role];
          sw.dot.title = `${modeKey === 'dark' ? t.trackDarkLabel : t.trackLightLabel} ${sw.role}: ${pal[sw.role]}`;
        }
        trackRef.ratioEl.textContent = `${rep.grade} ${rep.minRatio.toFixed(1)}:1`;
        trackRef.ratioEl.dataset.ratio = rep.minRatio.toFixed(2);
      }
    }

    renderSummary(currentVariant());
    shareFallback.hidden = true;
    shareFallback.value = '';
    if (!preserveStatus) setStatus('');
  }

  function selectRule(rule) {
    if (!HARMONY_RULES.includes(rule)) return;
    selectedRule = rule;
    for (const ref of cardRefs) {
      const active = ref.rule === selectedRule;
      ref.card.setAttribute('aria-checked', String(active));
      ref.card.tabIndex = active ? 0 : -1;
    }
    renderSummary(currentVariant());
    shareFallback.hidden = true;
    setStatus('');
  }

  function setSeed(nextHex, { syncInput = true, preserveStatus = false } = {}) {
    const parsed = normalizeHarmonySeedInput(nextHex);
    if (!parsed.ok) return false;
    seed = parsed.hex;
    pickerInput.value = seed;
    if (syncInput) hexInput.value = seed;
    clearSeedError();
    renderAll({ preserveStatus });
    return true;
  }

  function open() {
    const other = document.querySelector('dialog[open]');
    if (other && other !== dialog) return;
    lang = getLang() === 'zh' ? 'zh' : 'en';
    previewMode = getMode() === 'light' ? 'light' : 'dark';
    const activeEl = document.activeElement;
    previousFocus = activeEl instanceof HTMLElement && activeEl !== document.body && !activeEl.closest('dialog')
      ? activeEl
      : (triggers[0] || null);
    clearSeedError();
    hexInput.value = seed;
    pickerInput.value = seed;
    applyStaticCopy();
    renderAll();
    if (!dialog.open) dialog.showModal();
    hexInput.focus({ preventScroll: true });
  }

  function close({ restoreFocus = true } = {}) {
    if (!dialog.open) return;
    dialog.close();
    const target = previousFocus;
    previousFocus = null;
    if (restoreFocus && target?.isConnected && typeof target.focus === 'function') {
      const closedMenu = target.closest?.('details.ab-toolbar-menu:not([open])');
      const focusTarget = closedMenu?.querySelector(':scope > summary') || target;
      focusTarget.focus({ preventScroll: true });
    }
  }

  // Event wiring
  const triggers = (Array.isArray(trigger) ? trigger : [trigger]).filter(Boolean);
  for (const btn of triggers) {
    btn.addEventListener('click', () => open());
  }

  closeBtn.addEventListener('click', () => close());
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });

  pickerInput.addEventListener('input', () => {
    setSeed(pickerInput.value, { syncInput: true });
  });
  pickerInput.addEventListener('change', () => {
    setSeed(pickerInput.value, { syncInput: true });
  });

  hexInput.addEventListener('input', () => {
    const t = copy();
    const parsed = normalizeHarmonySeedInput(hexInput.value);
    if (!parsed.ok) {
      showSeedError(parsed.error === 'empty' ? t.invalidHexEmpty : t.invalidHexFormat(parsed.value));
      return;
    }
    setSeed(parsed.hex, { syncInput: false });
  });
  hexInput.addEventListener('blur', () => {
    const parsed = normalizeHarmonySeedInput(hexInput.value);
    if (parsed.ok) {
      hexInput.value = parsed.hex;
      clearSeedError();
    }
  });

  randomBtn.addEventListener('click', () => {
    const next = pickRandomHarmonySeed(seed);
    setSeed(next, { syncInput: true, preserveStatus: true });
    setStatus(copy().statusRandom(next), 'success');
  });

  for (const { preset, btn } of presetButtons) {
    btn.addEventListener('click', () => {
      setSeed(preset.hex, { syncInput: true });
    });
  }

  for (const { id, btn } of vibeButtons) {
    btn.addEventListener('click', () => {
      if (vibe === id) return;
      vibe = id;
      renderAll();
    });
  }
  wireRovingRadiogroup(vibeGroup, vibeButtons.map(v => v.btn), btn => {
    const id = btn.dataset.harmonyVibe;
    if (id && id !== vibe) {
      vibe = id;
      renderAll();
    }
  });

  for (const { target, btn } of contrastButtons) {
    btn.addEventListener('click', () => {
      if (contrastTarget === target) return;
      contrastTarget = target;
      renderAll();
    });
  }
  wireRovingRadiogroup(contrastGroup, contrastButtons.map(c => c.btn), btn => {
    const target = btn.dataset.harmonyContrast;
    if (target && target !== contrastTarget) {
      contrastTarget = target;
      renderAll();
    }
  });

  for (const { mode, btn } of modeButtons) {
    btn.addEventListener('click', () => {
      if (previewMode === mode) return;
      previewMode = mode;
      renderAll();
    });
  }
  wireRovingRadiogroup(modeGroup, modeButtons.map(m => m.btn), btn => {
    const mode = btn.dataset.harmonyMode;
    if (mode && mode !== previewMode) {
      previewMode = mode;
      renderAll();
    }
  });

  for (const ref of cardRefs) {
    ref.card.addEventListener('click', () => selectRule(ref.rule));
  }
  wireRovingRadiogroup(gridEl, cardRefs.map(r => r.card), btn => {
    selectRule(btn.dataset.harmonyRule);
  }, { columns: 3 });

  downloadBtn.addEventListener('click', () => {
    const variant = currentVariant();
    if (!variant) return;
    const filename = safeDownloadFilename(variant);
    const json = JSON.stringify(variant.recipe, null, 2) + '\n';
    if (typeof onDownload === 'function') {
      onDownload(json, filename);
    } else {
      defaultDownloadJson(json, filename);
    }
    setStatus(copy().statusDownloaded(filename), 'success');
  });

  copyLinkBtn.addEventListener('click', async () => {
    const variant = currentVariant();
    if (!variant) return;
    const ticket = ++shareTicket;
    try {
      const { hash } = await encodeShareRecipe(variant.recipe);
      if (ticket !== shareTicket) return;
      const link = shareLinkFor(hash, {
        currentUrl: location.href,
        online: isOnline,
        shareBase: getShareBase(),
      });
      try {
        await navigator.clipboard.writeText(link);
        if (ticket !== shareTicket) return;
        shareFallback.hidden = true;
        setStatus(copy().statusLinkCopied, 'success');
      } catch {
        if (ticket !== shareTicket) return;
        shareFallback.value = link;
        shareFallback.hidden = false;
        shareFallback.focus({ preventScroll: true });
        shareFallback.select();
        setStatus(copy().statusLinkFallback);
      }
    } catch {
      if (ticket === shareTicket) setStatus(copy().statusLinkFailed, 'warning');
    }
  });

  applyBtn.addEventListener('click', () => {
    const variant = currentVariant();
    if (!variant) return;
    // Synthesize via generateHarmonyTheme for the final chosen selection and keep
    // Studio's mode/persona switchable (auto) while syncing previewState to previewMode.
    const synthesized = synthesizeHarmonySelection({
      seed: variant.seed,
      harmony: variant.harmony,
      vibe: variant.vibe,
      mode: previewMode,
      contrastTarget,
    });
    const appliedRecipe = {
      ...structuredClone(synthesized.recipe),
      mode: 'auto',
      persona: 'auto',
    };
    onApply(appliedRecipe, {
      action: 'harmony-lab',
      seed: synthesized.seed,
      harmony: synthesized.harmony,
      ruleLabel: ruleLabel(synthesized.harmony),
      vibe: synthesized.vibe,
      vibeLabel: vibeLabel(synthesized.vibe),
      mode: previewMode,
      contrastTarget: synthesized.contrastTarget,
      darkRatio: synthesized.contrast.dark.minRatio,
      lightRatio: synthesized.contrast.light.minRatio,
      slug: synthesized.recipe.meta?.id || safeDownloadFilename(synthesized).replace(/\.json$/, ''),
      strictRecipe: synthesized.recipe,
    });
    close();
  });

  applyStaticCopy();

  return {
    dialog,
    open,
    close,
    setLang(nextLang) {
      lang = nextLang === 'zh' ? 'zh' : 'en';
      applyStaticCopy();
      if (hasRenderedOnce) {
        if (!seedErrorEl.hidden) {
          const parsed = normalizeHarmonySeedInput(hexInput.value);
          if (!parsed.ok) {
            const t = copy();
            showSeedError(parsed.error === 'empty' ? t.invalidHexEmpty : t.invalidHexFormat(parsed.value));
          }
        }
        renderAll({ preserveStatus: true });
      }
    },
    getState() {
      const active = currentVariant();
      return {
        open: dialog.open,
        seed,
        harmony: selectedRule,
        vibe,
        contrastTarget,
        previewMode,
        darkRatio: active?.contrast?.dark?.minRatio ?? null,
        lightRatio: active?.contrast?.light?.minRatio ?? null,
      };
    },
    destroy() {
      dialog.remove();
    },
  };
}

import { swatchColors } from './swatches.mjs';
import { I18N } from './i18n.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import {
  AI_THEME_LIMITS,
  AI_THEME_ALLOWLIST,
  buildAiThemePrompt,
  parseAiThemeReply,
  applyAiThemePatch,
  summarizeRecipeDiff,
  checkLocalAiAvailability,
  generateWithLocalAi,
  synthesizeOfflinePromptTheme,
  applyOfflineSynthesizedTheme,
} from './ai-theme-core.mjs';

export {
  AI_THEME_LIMITS,
  AI_THEME_ALLOWLIST,
  buildAiThemePrompt,
  parseAiThemeReply,
  applyAiThemePatch,
  summarizeRecipeDiff,
  checkLocalAiAvailability,
  generateWithLocalAi,
  synthesizeOfflinePromptTheme,
  applyOfflineSynthesizedTheme,
};

const COPY = {
  en: {
    title: 'AI Theme Designer',
    close: 'Close',
    step1: '1. Describe the look you want',
    descPlaceholder: 'e.g. Quiet deep ocean, thin glass, rising bubbles on typing',
    examplesLabel: 'Try an example:',
    examples: [
      'Quiet deep ocean, thin glass, rising bubbles on typing',
      'Warm autumn coffee shop, editorial paper',
      '#7c3aed midnight high contrast AAA',
      'Quiet reading, warm paper, no motion',
    ],
    privacyNote: 'Only this description and valid theme choices enter the prompt — never your chat, current recipe, images, or model rules.',
    offlineBtn: 'Generate Locally (No API Key)',
    offlineDone: 'Synthesized locally (100% offline, zero API key) with dual-mode WCAG verification. Review below, then click Apply.',
    offlineFailed: msg => `Could not synthesize theme locally: ${msg}`,
    copyPrompt: 'Copy AI prompt',
    promptCopied: 'Prompt copied. Paste it into Gemini, AGY, or any AI, then paste the JSON reply below.',
    promptManual: 'Prompt selected below. Copy it with your keyboard and send it to any AI.',
    inspectPrompt: 'Inspect or copy prompt manually',
    localBtn: 'Generate with browser AI',
    localRunning: 'Generating…',
    stopLocal: 'Stop',
    localReady: 'On-device browser AI is ready (window.LanguageModel). Generates locally without network.',
    localDownloadable: 'Instant offline OKLCH synthesis is ready above (zero API key). Browser AI needs a model download (not triggered automatically).',
    localDownloading: 'Instant offline OKLCH synthesis is ready above (zero API key). Browser AI is still downloading.',
    localUnavailable: 'Instant offline OKLCH synthesis is ready above (zero API key, zero network). Or copy the prompt to any external AI.',
    wcagDark: (grade, ratio) => `Dark ${grade} · ${ratio}:1`,
    wcagLight: (grade, ratio) => `Light ${grade} · ${ratio}:1`,
    vibeLabels: {
      midnight: 'Midnight',
      glass: 'Glass',
      nordic: 'Nordic',
      pastel: 'Pastel',
      editorial: 'Editorial',
      cyber: 'Cyber',
    },
    harmonyLabels: {
      analogous: 'Analogous',
      complementary: 'Complementary',
      triadic: 'Triadic',
      'split-complementary': 'Split Comp',
      monochrome: 'Monochrome',
      tetradic: 'Tetradic',
    },
    localCancelled: 'Browser AI generation cancelled.',
    localDone: 'Preview ready from browser AI. Review the changes below, then click Apply.',
    localFailed: msg => `Browser AI could not produce a valid theme: ${msg}. You can still copy the prompt to any AI.`,
    step2: '2. Paste the AI JSON reply',
    replyPlaceholder: 'Paste raw JSON or a single ```json code block from any AI…',
    parseBtn: 'Preview theme',
    clearBtn: 'Clear',
    previewHeading: 'Preview before applying',
    defaultName: 'AI Theme Proposal',
    sampleUser: 'Keep it calm and easy to read.',
    sampleAssistant: 'Glass bubbles and matching accents ready to apply.',
    noChanges: 'This proposal matches your current theme settings.',
    changesTitle: n => `${n} setting${n === 1 ? '' : 's'} will change`,
    preservedNote: items => `Preserved from your current theme: ${items}.`,
    preservedWallpaper: 'wallpaper',
    preservedAvatars: 'custom avatars',
    preservedModels: 'model rules',
    previewReady: 'Preview updated. Nothing is changed until you click Apply.',
    cancel: 'Cancel',
    apply: 'Apply to Studio',
    emptyDesc: 'Describe the theme look first.',
    emptyReply: 'Paste a JSON reply from an AI first.',
    invalidReply: msg => `Could not apply reply: ${msg}`,
    fieldNames: {
      basePreset: 'Base preset',
      mode: 'Color mode',
      'surface.palette': 'Material palette',
      'surface.shape': 'Shape',
      'surface.border': 'Border',
      'surface.colorSource': 'Color source',
      'surface.accent': 'Custom color',
      'surface.opacity': 'Surface opacity',
      'surface.blur': 'Glass blur',
      'surface.borderOpacity': 'Border opacity',
      'backdrop.effect': 'Backdrop particles',
      'backdrop.intensity': 'Backdrop intensity',
      'backdrop.ambient': 'Ambient layer',
      'typingFx.effect': 'Typing FX',
      'typingFx.anchor': 'FX anchor',
      'typingFx.intensity': 'FX intensity',
      'typingFx.palette': 'FX palette',
      'typingFx.accent': 'FX color',
      'ornaments.tail': 'Bubble tail',
      'ornaments.innerFx': 'Inner FX',
      'ornaments.cornerCharm': 'Corner charm',
      'ornaments.composerTop': 'Composer top',
      'mascot.enabled': 'Show mascots',
      'mascot.assistantPlacement': 'Assistant mascot',
      'mascot.composerPlacement': 'Composer mascot',
      'mascot.scale': 'Mascot scale',
      'mascot.nameplate': 'Nameplate',
      'mascot.motion': 'Mascot motion',
      'policy.scope': 'Style scope',
      'policy.assistantRestraint': 'Assistant restraint',
    },
    bool: { true: 'On', false: 'Off' },
    unset: 'Inherit',
    modeLabels: { auto: 'Auto', light: 'Light', dark: 'Dark' },
  },
  zh: {
    title: 'AI 主题设计师',
    close: '关闭',
    step1: '1. 用自然语言描述你想要的观感',
    descPlaceholder: '例如：安静的深海，薄玻璃，打字冒气泡',
    examplesLabel: '试试示例：',
    examples: [
      '安静的深海，薄玻璃，打字冒气泡',
      '赛博霓虹，高对比度 AAA',
      '温暖秋日咖啡馆，纸墨质感',
      '安静阅读，暖纸质感，不要动效',
    ],
    privacyNote: '提示词仅包含这段描述和合法主题选项，绝不附带对话内容、当前配方、壁纸、自定义头像或模型规则。',
    offlineBtn: '本地秒生成（免 API Key）',
    offlineDone: '已离线秒生成（免 API Key、零联网）并通过双模式 WCAG 对比度校验。检查预览后点「应用到 Studio」。',
    offlineFailed: msg => `本地生成失败：${msg}`,
    copyPrompt: '复制 AI 提示词',
    promptCopied: '已复制提示词。发给 Gemini、AGY 或任意 AI 后，把返回的 JSON 粘贴到下方即可预览。',
    promptManual: '已在下方选中提示词，请手动复制后发给任意 AI。',
    inspectPrompt: '查看或手动复制提示词',
    localBtn: '用浏览器本地 AI 生成',
    localRunning: '正在本地生成…',
    stopLocal: '停止',
    localReady: '检测到浏览器本地 AI 已就绪（window.LanguageModel），可一键本地生成且不联网。',
    localDownloadable: '上方「本地秒生成」随时离线可用（免 API Key）；浏览器本地 AI 尚未下载模型（不会自动触发下载）。',
    localDownloading: '上方「本地秒生成」随时离线可用（免 API Key）；浏览器本地 AI 正在下载模型。',
    localUnavailable: '上方「本地秒生成」随时离线可用（免 API Key、零联网）；也可复制提示词发给任意外部 AI。',
    wcagDark: (grade, ratio) => `深色 ${grade} · ${ratio}:1`,
    wcagLight: (grade, ratio) => `浅色 ${grade} · ${ratio}:1`,
    vibeLabels: {
      midnight: '星夜深空',
      glass: '通透玻璃',
      nordic: '北欧霜雪',
      pastel: '柔光粉彩',
      editorial: '纸墨手账',
      cyber: '赛博霓虹',
    },
    harmonyLabels: {
      analogous: '邻近色',
      complementary: '互补色',
      triadic: '三色系',
      'split-complementary': '分裂互补',
      monochrome: '单色系',
      tetradic: '四色系',
    },
    localCancelled: '已取消浏览器本地 AI 生成。',
    localDone: '浏览器本地 AI 已返回方案，请先检查下方预览，确认后再点「应用到 Studio」。',
    localFailed: msg => `浏览器本地 AI 未能生成合法主题：${msg}。仍可复制提示词发给任意 AI。`,
    step2: '2. 粘贴 AI 返回的 JSON',
    replyPlaceholder: '粘贴任意 AI 返回的纯 JSON 或单个 ```json 代码块…',
    parseBtn: '解析并预览',
    clearBtn: '清空',
    previewHeading: '应用前预览',
    defaultName: 'AI 主题方案',
    sampleUser: '安静、通透，读起来不累。',
    sampleAssistant: '气泡材质、动效与配色已就绪，确认后应用。',
    noChanges: '该方案与你当前的主题设置完全一致。',
    changesTitle: n => `将改动 ${n} 项设置`,
    preservedNote: items => `已自动保留你的自定义内容：${items}。`,
    preservedWallpaper: '自定义壁纸',
    preservedAvatars: '自定义头像',
    preservedModels: '模型匹配规则',
    previewReady: '预览已生成。点击「应用到 Studio」前不会修改当前主题。',
    cancel: '取消',
    apply: '应用到 Studio',
    emptyDesc: '请先输入你想要的主题描述。',
    emptyReply: '请先粘贴 AI 返回的 JSON 内容。',
    invalidReply: msg => `无法解析该回复：${msg}`,
    fieldNames: {
      basePreset: '基础预设',
      mode: '明暗模式',
      'surface.palette': '材质色板',
      'surface.shape': '气泡形状',
      'surface.border': '边框样式',
      'surface.colorSource': '颜色来源',
      'surface.accent': '自定义颜色',
      'surface.opacity': '气泡透明度',
      'surface.blur': '毛玻璃模糊',
      'surface.borderOpacity': '边框透明度',
      'backdrop.effect': '背景粒子',
      'backdrop.intensity': '背景强度',
      'backdrop.ambient': '氛围层',
      'typingFx.effect': '打字动效',
      'typingFx.anchor': '动效锚点',
      'typingFx.intensity': '动效强度',
      'typingFx.palette': '动效配色',
      'typingFx.accent': '动效颜色',
      'ornaments.tail': '气泡尾巴',
      'ornaments.innerFx': '内部装饰',
      'ornaments.cornerCharm': '角标挂件',
      'ornaments.composerTop': '输入框顶部',
      'mascot.enabled': '显示人偶',
      'mascot.assistantPlacement': '回复区人偶',
      'mascot.composerPlacement': '输入框人偶',
      'mascot.scale': '人偶缩放',
      'mascot.nameplate': '名牌样式',
      'mascot.motion': '人偶动效',
      'policy.scope': '作用范围',
      'policy.assistantRestraint': '回复区克制度',
    },
    bool: { true: '开启', false: '关闭' },
    unset: '继承',
    modeLabels: { auto: '跟随宿主', light: '浅色', dark: '深色' },
  },
};

function makeEl(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function formatFieldLabel(path, t, i18nDict) {
  if (Object.hasOwn(t.fieldNames, path)) return t.fieldNames[path];
  const parts = path.split('.');
  if (parts[0] === 'surface' && parts.length === 3) {
    const role = i18nDict.options[parts[1]] || parts[1];
    const key = i18nDict.labels[parts[2]] || parts[2];
    return `${role} · ${key}`;
  }
  return path;
}

function formatFieldValue(path, value, t, i18nDict) {
  if (value === undefined || value === null) return t.unset;
  if (typeof value === 'boolean') return t.bool[String(value)];
  if (path === 'mode') return t.modeLabels[value] || value;
  if (typeof value === 'number') {
    if (path.endsWith('blur') || path.endsWith('radius') || path.endsWith('minHeight')) return `${value} px`;
    if (path.endsWith('scale')) return `${Number(value).toFixed(2)}×`;
    return `${Math.round(value * 100)}%`;
  }
  if (typeof value === 'string' && value.startsWith('#')) return value;
  return i18nDict.options[value] || value;
}

function preservedItemsFor(recipe, t) {
  const items = [];
  if (recipe?.backdrop?.wallpaper) items.push(t.preservedWallpaper);
  if (recipe?.mascot?.customAvatars && Object.keys(recipe.mascot.customAvatars).length > 0) {
    items.push(t.preservedAvatars);
  }
  if (Array.isArray(recipe?.mascot?.modelBindings) && recipe.mascot.modelBindings.length > 0) {
    items.push(t.preservedModels);
  }
  return items;
}

function parseHexRgb(hex) {
  const clean = typeof hex === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex) ? hex.slice(1) : 'ffffff';
  const full = clean.length === 3 ? clean.replace(/./g, ch => ch + ch) : clean;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function relativeLuminance([r, g, b]) {
  const toLinear = channel => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(lumA, lumB) {
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

function compositeRgb(fg, bg, alpha) {
  const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  return [
    Math.round(a * fg[0] + (1 - a) * bg[0]),
    Math.round(a * fg[1] + (1 - a) * bg[1]),
    Math.round(a * fg[2] + (1 - a) * bg[2]),
  ];
}

const SOFT_DARK_INK = '#14171c';
const SOFT_DARK_LUM = relativeLuminance(parseHexRgb(SOFT_DARK_INK));

function pickAccessibleInk(compositedBgRgb) {
  const bgLum = relativeLuminance(compositedBgRgb);
  if (contrastRatio(bgLum, SOFT_DARK_LUM) >= 4.7) return SOFT_DARK_INK;
  if (contrastRatio(bgLum, 1) >= 4.7) return '#ffffff';
  return contrastRatio(bgLum, 0) >= contrastRatio(bgLum, 1) ? '#000000' : '#ffffff';
}

function rgbaCss([r, g, b], alpha) {
  const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

export function resolvePreviewColors(recipe, effectiveMode = 'light') {
  const surface = recipe?.surface || {};
  const paletteId = surface.palette && surface.palette !== 'default' && surface.palette !== 'custom'
    ? surface.palette
    : recipe?.basePreset || 'imessage';
  const [ground, swatch, edge, reply] = swatchColors(paletteId, recipe?.basePreset || 'imessage');
  const groundRgb = parseHexRgb(ground);

  const userCfg = { ...surface, ...surface.user };
  const assistantCfg = { ...surface, ...surface.assistant };
  const neutral = effectiveMode === 'dark' ? '#adb3be' : '#737b89';
  const userBaseHex = userCfg.colorSource === 'custom'
    ? userCfg.accent
    : userCfg.colorSource === 'neutral'
      ? neutral
      : swatch;
  const assistantBaseHex = surface.assistant?.colorSource === 'custom'
    ? assistantCfg.accent
    : surface.assistant?.colorSource === 'neutral'
      ? neutral
      : reply;

  const userRgb = parseHexRgb(userBaseHex);
  const assistantRgb = parseHexRgb(assistantBaseHex);
  const userOpacity = Number.isFinite(userCfg.opacity) ? userCfg.opacity : 1;
  const assistantOpacity = Number.isFinite(assistantCfg.opacity) ? assistantCfg.opacity : 1;

  return {
    ground,
    edge,
    userBg: rgbaCss(userRgb, userOpacity),
    userInk: pickAccessibleInk(compositeRgb(userRgb, groundRgb, userOpacity)),
    assistantBg: rgbaCss(assistantRgb, assistantOpacity),
    assistantInk: pickAccessibleInk(compositeRgb(assistantRgb, groundRgb, assistantOpacity)),
  };
}

function bubbleRadiusFor(shape) {
  if (shape === 'pill') return '999px';
  if (shape === 'sharp' || shape === 'pixel') return '2px';
  if (shape === 'paper') return '6px';
  return '14px';
}

function bubbleBorderStyleFor(border) {
  if (border === 'none') return 'none';
  if (border === 'double') return '3px double';
  if (border === 'pixel') return '2px solid';
  return '1px solid';
}

export function openAiThemeDesigner({ recipe, lang = 'en', mode = 'light', onApply } = {}) {
  document.getElementById('ai-theme-dialog')?.close();

  const isZh = typeof lang === 'string' && lang.toLowerCase().startsWith('zh');
  const locale = isZh ? 'zh' : 'en';
  const t = COPY[locale];
  const i18nDict = I18N[locale] || I18N.en;
  const currentSnapshot = structuredClone(recipe || {});

  let ticket = 0;
  let activeAbort = null;
  let candidate = null;

  const dialog = makeEl('dialog');
  dialog.id = 'ai-theme-dialog';
  dialog.setAttribute('aria-labelledby', 'ai-theme-title');

  // Header
  const header = makeEl('header', undefined, 'ai-head');
  const title = makeEl('h2', t.title);
  title.id = 'ai-theme-title';
  const closeForm = makeEl('form');
  closeForm.method = 'dialog';
  const closeBtn = makeEl('button', t.close);
  closeBtn.type = 'submit';
  closeForm.append(closeBtn);
  header.append(title, closeForm);

  // Step 1: Description
  const step1 = makeEl('section', undefined, 'ai-section');
  const descLabel = makeEl('label', t.step1, 'ai-label');
  descLabel.htmlFor = 'ai-desc';
  const descInput = makeEl('textarea');
  descInput.id = 'ai-desc';
  descInput.rows = 2;
  descInput.maxLength = AI_THEME_LIMITS.maxDescriptionChars;
  descInput.placeholder = t.descPlaceholder;

  const examplesRow = makeEl('div', undefined, 'ai-chips');
  const examplesHint = makeEl('span', t.examplesLabel, 'ai-chips-label');
  examplesRow.append(examplesHint);
  for (const sample of t.examples) {
    const chip = makeEl('button', sample, 'ai-chip');
    chip.type = 'button';
    chip.addEventListener('click', () => {
      descInput.value = sample;
      descInput.removeAttribute('aria-invalid');
      syncPromptText(false);
      descInput.focus();
    });
    examplesRow.append(chip);
  }

  const privacyNote = makeEl('p', t.privacyNote, 'ai-note');

  const promptActions = makeEl('div', undefined, 'ai-row');
  const offlineBtn = makeEl('button', t.offlineBtn, 'ai-primary');
  offlineBtn.id = 'ai-offline-generate';
  offlineBtn.type = 'button';

  const copyPromptBtn = makeEl('button', t.copyPrompt);
  copyPromptBtn.id = 'ai-copy-prompt';
  copyPromptBtn.type = 'button';

  const localBtn = makeEl('button', t.localBtn);
  localBtn.id = 'ai-local-generate';
  localBtn.type = 'button';
  localBtn.disabled = true;
  localBtn.hidden = true;

  const stopBtn = makeEl('button', t.stopLocal);
  stopBtn.id = 'ai-local-stop';
  stopBtn.type = 'button';
  stopBtn.hidden = true;

  promptActions.append(offlineBtn, copyPromptBtn, localBtn, stopBtn);

  const localHint = makeEl('p', '', 'ai-local-hint');
  localHint.id = 'ai-local-hint';

  const promptDetails = makeEl('details', undefined, 'ai-prompt-details');
  promptDetails.id = 'ai-prompt-details';
  const promptSummary = makeEl('summary', t.inspectPrompt);
  const promptBox = makeEl('textarea');
  promptBox.id = 'ai-prompt-text';
  promptBox.dir = 'ltr';
  promptBox.readOnly = true;
  promptBox.rows = 5;
  promptBox.spellcheck = false;
  promptBox.setAttribute('aria-label', t.inspectPrompt);
  promptDetails.append(promptSummary, promptBox);

  step1.append(descLabel, descInput, examplesRow, privacyNote, promptActions, localHint, promptDetails);

  // Step 2: Paste reply
  const step2 = makeEl('section', undefined, 'ai-section');
  const replyLabel = makeEl('label', t.step2, 'ai-label');
  replyLabel.htmlFor = 'ai-reply';
  const replyInput = makeEl('textarea');
  replyInput.id = 'ai-reply';
  replyInput.dir = 'ltr';
  replyInput.rows = 3;
  replyInput.spellcheck = false;
  replyInput.maxLength = AI_THEME_LIMITS.maxReplyChars;
  replyInput.placeholder = t.replyPlaceholder;

  const replyActions = makeEl('div', undefined, 'ai-row');
  const parseBtn = makeEl('button', t.parseBtn);
  parseBtn.id = 'ai-parse-reply';
  parseBtn.type = 'button';
  const clearBtn = makeEl('button', t.clearBtn);
  clearBtn.id = 'ai-clear-reply';
  clearBtn.type = 'button';
  replyActions.append(parseBtn, clearBtn);

  step2.append(replyLabel, replyInput, replyActions);

  // Status line
  const statusEl = makeEl('p', '', 'ai-status');
  statusEl.id = 'ai-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');

  // Step 3: Preview
  const preview = makeEl('section', undefined, 'ai-preview');
  preview.id = 'ai-preview';
  preview.hidden = true;
  preview.setAttribute('aria-labelledby', 'ai-preview-heading');

  const previewHeading = makeEl('h3', t.previewHeading);
  previewHeading.id = 'ai-preview-heading';
  const previewMeta = makeEl('div', undefined, 'ai-preview-meta');
  const previewTitle = makeEl('b', '', 'ai-preview-name');
  const previewSummary = makeEl('p', '', 'ai-preview-summary');
  previewMeta.append(previewTitle, previewSummary);

  const stage = makeEl('div', undefined, 'ai-mini-stage');
  const miniUser = makeEl('div', t.sampleUser, 'ai-mini-bubble ai-mini-user');
  const miniAssistant = makeEl('div', t.sampleAssistant, 'ai-mini-bubble ai-mini-assistant');
  const badgeBar = makeEl('div', undefined, 'ai-badges');
  stage.append(miniUser, miniAssistant, badgeBar);

  const changesEmpty = makeEl('p', '', 'ai-changes-empty');
  changesEmpty.hidden = true;
  const changesDetails = makeEl('details', undefined, 'ai-changes-details');
  changesDetails.id = 'ai-changes-details';
  changesDetails.open = false;
  const changesSummary = makeEl('summary', '', 'ai-changes-summary');
  changesSummary.id = 'ai-changes-summary';
  const changesList = makeEl('ul', undefined, 'ai-changes');
  changesDetails.append(changesSummary, changesList);
  const preservedEl = makeEl('p', '', 'ai-preserved');
  preservedEl.hidden = true;

  preview.append(previewHeading, previewMeta, stage, changesEmpty, changesDetails, preservedEl);

  // Footer
  const footer = makeEl('footer', undefined, 'ai-footer');
  const cancelBtn = makeEl('button', t.cancel);
  cancelBtn.id = 'ai-cancel';
  cancelBtn.type = 'button';
  const applyBtn = makeEl('button', t.apply, 'ai-primary');
  applyBtn.id = 'ai-apply';
  applyBtn.type = 'button';
  applyBtn.disabled = true;
  footer.append(cancelBtn, applyBtn);

  dialog.append(header, step1, step2, statusEl, preview, footer);
  document.body.append(dialog);

  function setStatus(message, tone = '') {
    statusEl.textContent = message;
    if (tone) statusEl.dataset.tone = tone;
    else delete statusEl.dataset.tone;
  }

  function cancelInFlight() {
    ticket++;
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    stopBtn.hidden = true;
    localBtn.textContent = t.localBtn;
    if (!localBtn.hidden) localBtn.disabled = false;
  }

  function clearCandidate() {
    candidate = null;
    preview.hidden = true;
    applyBtn.disabled = true;
    changesDetails.open = false;
    changesList.replaceChildren();
  }

  function syncPromptText(reportError = true) {
    try {
      const prompt = buildAiThemePrompt(descInput.value, { lang: locale });
      promptBox.value = prompt;
      descInput.removeAttribute('aria-invalid');
      return prompt;
    } catch (error) {
      promptBox.value = '';
      if (reportError) {
        descInput.setAttribute('aria-invalid', 'true');
        setStatus(descInput.value.trim() ? error.message : t.emptyDesc, 'warning');
      }
      return null;
    }
  }

  function scrollPreviewIntoView() {
    if (typeof preview.scrollIntoView === 'function') {
      const reduced = typeof globalThis.matchMedia === 'function'
        && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
      preview.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
    }
  }

  function renderPreview(parsed, applied, synth = null) {
    candidate = { parsed, applied, synth };
    previewTitle.textContent = parsed.name || t.defaultName;
    previewSummary.textContent = parsed.summary || '';
    previewSummary.hidden = !parsed.summary;

    const next = applied.recipe;
    const effectiveMode = next.mode === 'auto' ? mode : next.mode;
    const synthPal = synth?.palette?.[effectiveMode];
    const colors = synthPal
      ? {
        ground: synthPal.background,
        edge: synthPal.border,
        userBg: synthPal.userBubble,
        userInk: synthPal.userBubbleText,
        assistantBg: synthPal.assistantBubble,
        assistantInk: synthPal.assistantBubbleText,
      }
      : resolvePreviewColors(next, effectiveMode);
    const radius = bubbleRadiusFor(next.surface.shape);
    const borderSpec = bubbleBorderStyleFor(next.surface.border);

    stage.dataset.mode = effectiveMode;
    stage.style.setProperty('--ai-ground', colors.ground);
    stage.style.setProperty('--ai-user-bg', colors.userBg);
    stage.style.setProperty('--ai-user-ink', colors.userInk);
    stage.style.setProperty('--ai-assistant-bg', colors.assistantBg);
    stage.style.setProperty('--ai-assistant-ink', colors.assistantInk);
    stage.style.setProperty('--ai-edge', colors.edge);
    stage.style.setProperty('--ai-radius', radius);
    stage.style.setProperty('--ai-border-style', borderSpec);

    const darkContrast = synth?.contrast?.dark || auditRecipeContrast(next, { mode: 'dark' });
    const lightContrast = synth?.contrast?.light || auditRecipeContrast(next, { mode: 'light' });

    const badgeNodes = [];
    if (synth) {
      const seedBadge = makeEl('span', undefined, 'ai-badge');
      seedBadge.id = 'ai-synth-seed';
      seedBadge.dataset.seed = synth.seed;
      const swatchDot = makeEl('span');
      swatchDot.setAttribute('aria-hidden', 'true');
      swatchDot.style.display = 'inline-block';
      swatchDot.style.width = '8px';
      swatchDot.style.height = '8px';
      swatchDot.style.borderRadius = '50%';
      swatchDot.style.marginInlineEnd = '5px';
      swatchDot.style.verticalAlign = 'middle';
      swatchDot.style.backgroundColor = synth.seed;
      seedBadge.append(swatchDot, document.createTextNode ? document.createTextNode(synth.seed) : makeEl('span', synth.seed));
      badgeNodes.push(seedBadge);

      const vibeLabel = t.vibeLabels[synth.vibe] || synth.vibe;
      const harmonyLabel = t.harmonyLabels[synth.harmony] || synth.harmony;
      const vibeBadge = makeEl('span', `${vibeLabel} · ${harmonyLabel}`, 'ai-badge');
      vibeBadge.id = 'ai-synth-vibe';
      vibeBadge.dataset.vibe = synth.vibe;
      vibeBadge.dataset.harmony = synth.harmony;
      badgeNodes.push(vibeBadge);
    }

    const darkBadge = makeEl('span', t.wcagDark(darkContrast.grade, darkContrast.minRatio.toFixed(1)), 'ai-badge');
    darkBadge.id = 'ai-wcag-dark';
    darkBadge.dataset.grade = darkContrast.grade;
    darkBadge.dataset.ratio = darkContrast.minRatio.toFixed(2);
    badgeNodes.push(darkBadge);

    const lightBadge = makeEl('span', t.wcagLight(lightContrast.grade, lightContrast.minRatio.toFixed(1)), 'ai-badge');
    lightBadge.id = 'ai-wcag-light';
    lightBadge.dataset.grade = lightContrast.grade;
    lightBadge.dataset.ratio = lightContrast.minRatio.toFixed(2);
    badgeNodes.push(lightBadge);

    const textBadges = [
      formatFieldValue('basePreset', next.basePreset, t, i18nDict),
      formatFieldValue('surface.palette', next.surface.palette, t, i18nDict),
      next.backdrop.effect !== 'none' ? formatFieldValue('backdrop.effect', next.backdrop.effect, t, i18nDict) : null,
      next.typingFx.effect !== 'none' ? formatFieldValue('typingFx.effect', next.typingFx.effect, t, i18nDict) : null,
      next.surface.blur > 0 ? `${next.surface.blur} px` : null,
    ].filter(Boolean);
    for (const label of textBadges) {
      badgeNodes.push(makeEl('span', label, 'ai-badge'));
    }

    if (synth?.matchedKeywords?.length) {
      const extraKeywords = synth.matchedKeywords.filter(kw => kw !== synth.seed).slice(0, 3);
      for (const kw of extraKeywords) {
        const kwBadge = makeEl('span', `#${kw}`, 'ai-badge');
        kwBadge.dataset.aiKeyword = kw;
        badgeNodes.push(kwBadge);
      }
    }

    badgeBar.replaceChildren(...badgeNodes);

    changesDetails.open = false;
    if (!applied.changes.length) {
      changesEmpty.textContent = t.noChanges;
      changesEmpty.hidden = false;
      changesDetails.hidden = true;
      changesList.replaceChildren();
    } else {
      changesEmpty.hidden = true;
      changesDetails.hidden = false;
      changesSummary.textContent = t.changesTitle(applied.changes.length);
      changesList.replaceChildren(...applied.changes.map(item => {
        const li = makeEl('li');
        li.append(
          makeEl('span', formatFieldLabel(item.path, t, i18nDict), 'ai-diff-key'),
          makeEl('span', `${formatFieldValue(item.path, item.before, t, i18nDict)} → ${formatFieldValue(item.path, item.after, t, i18nDict)}`, 'ai-diff-val')
        );
        return li;
      }));
    }

    const preserved = preservedItemsFor(currentSnapshot, t);
    if (preserved.length) {
      preservedEl.textContent = t.preservedNote(new Intl.ListFormat(locale).format(preserved));
      preservedEl.hidden = false;
    } else {
      preservedEl.hidden = true;
    }

    preview.hidden = false;
    applyBtn.disabled = false;
  }

  function runOfflineSynthesis() {
    if (activeAbort) cancelInFlight();
    const rawDesc = descInput.value.trim();
    if (!rawDesc) {
      clearCandidate();
      descInput.setAttribute('aria-invalid', 'true');
      setStatus(t.emptyDesc, 'warning');
      descInput.focus();
      return false;
    }
    try {
      const synth = synthesizeOfflinePromptTheme(rawDesc, { lang: locale, defaultMode: mode });
      const applied = applyOfflineSynthesizedTheme(currentSnapshot, synth);
      descInput.removeAttribute('aria-invalid');
      replyInput.removeAttribute('aria-invalid');
      renderPreview({ name: synth.name, summary: synth.summary }, applied, synth);
      setStatus(t.offlineDone, 'success');
      scrollPreviewIntoView();
      return true;
    } catch (error) {
      clearCandidate();
      descInput.setAttribute('aria-invalid', 'true');
      setStatus(t.offlineFailed(error?.message || String(error)), 'warning');
      return false;
    }
  }

  function parseAndPreview(raw, successMessage = t.previewReady) {
    if (!raw.trim()) {
      clearCandidate();
      replyInput.setAttribute('aria-invalid', 'true');
      setStatus(t.emptyReply, 'warning');
      return false;
    }
    try {
      const parsed = parseAiThemeReply(raw);
      const applied = applyAiThemePatch(currentSnapshot, parsed);
      replyInput.removeAttribute('aria-invalid');
      renderPreview(parsed, applied, null);
      setStatus(successMessage, 'success');
      scrollPreviewIntoView();
      return true;
    } catch (error) {
      clearCandidate();
      replyInput.setAttribute('aria-invalid', 'true');
      setStatus(t.invalidReply(error.message), 'warning');
      return false;
    }
  }

  promptDetails.addEventListener('toggle', () => {
    if (promptDetails.open && descInput.value.trim()) syncPromptText(false);
  });

  descInput.addEventListener('input', () => {
    descInput.removeAttribute('aria-invalid');
    if (promptDetails.open) syncPromptText(false);
  });

  descInput.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      runOfflineSynthesis();
    }
  });

  offlineBtn.addEventListener('click', () => {
    runOfflineSynthesis();
  });

  copyPromptBtn.addEventListener('click', async () => {
    const prompt = syncPromptText(true);
    if (!prompt) {
      descInput.focus();
      return;
    }
    const copyTicket = ticket;
    try {
      if (!globalThis.navigator?.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await globalThis.navigator.clipboard.writeText(prompt);
      if (copyTicket === ticket && dialog.open) setStatus(t.promptCopied, 'success');
    } catch {
      if (copyTicket !== ticket || !dialog.open) return;
      promptDetails.open = true;
      promptBox.value = prompt;
      promptBox.focus();
      promptBox.select();
      setStatus(t.promptManual, 'warning');
    }
  });

  localBtn.addEventListener('click', async () => {
    const prompt = syncPromptText(true);
    if (!prompt) {
      descInput.focus();
      return;
    }
    cancelInFlight();
    const myTicket = ++ticket;
    const controller = new AbortController();
    activeAbort = controller;
    localBtn.disabled = true;
    localBtn.textContent = t.localRunning;
    stopBtn.hidden = false;
    setStatus(t.localRunning);

    try {
      const result = await generateWithLocalAi(descInput.value, {
        host: globalThis,
        lang: locale,
        signal: controller.signal,
      });
      if (myTicket !== ticket || !dialog.open) return;
      replyInput.value = result.raw.trim();
      parseAndPreview(result.raw, t.localDone);
    } catch (error) {
      if (myTicket !== ticket || !dialog.open) return;
      if (error?.name === 'AbortError') {
        setStatus(t.localCancelled, 'warning');
      } else {
        setStatus(t.localFailed(error?.message || String(error)), 'warning');
      }
    } finally {
      if (myTicket === ticket) {
        activeAbort = null;
        stopBtn.hidden = true;
        localBtn.textContent = t.localBtn;
        if (!localBtn.hidden) localBtn.disabled = false;
      }
    }
  });

  stopBtn.addEventListener('click', () => {
    cancelInFlight();
    setStatus(t.localCancelled, 'warning');
  });

  replyInput.addEventListener('input', () => {
    replyInput.removeAttribute('aria-invalid');
    if (activeAbort) cancelInFlight();
  });

  replyInput.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      parseAndPreview(replyInput.value);
    }
  });

  parseBtn.addEventListener('click', () => {
    if (activeAbort) cancelInFlight();
    parseAndPreview(replyInput.value);
  });

  clearBtn.addEventListener('click', () => {
    if (activeAbort) cancelInFlight();
    replyInput.value = '';
    replyInput.removeAttribute('aria-invalid');
    clearCandidate();
    setStatus('');
    replyInput.focus();
  });

  cancelBtn.addEventListener('click', () => dialog.close());

  applyBtn.addEventListener('click', () => {
    if (!candidate) return;
    const { parsed, applied } = candidate;
    dialog.close();
    onApply?.(applied.recipe, {
      name: parsed.name || t.defaultName,
      summary: parsed.summary,
      previous: applied.previous,
      changes: applied.changes,
    });
  });

  dialog.addEventListener('close', () => {
    cancelInFlight();
    dialog.remove();
  });

  dialog.showModal();
  descInput.focus();

  // Probe standards-based window.LanguageModel without triggering any download.
  const probeTicket = ticket;
  checkLocalAiAvailability(globalThis).then(result => {
    if (probeTicket !== ticket || !dialog.open) return;
    if (result.available) {
      localBtn.hidden = false;
      localBtn.disabled = false;
      localHint.textContent = t.localReady;
    } else if (result.status === 'downloadable') {
      localBtn.hidden = true;
      localHint.textContent = t.localDownloadable;
    } else if (result.status === 'downloading') {
      localBtn.hidden = true;
      localHint.textContent = t.localDownloading;
    } else {
      localBtn.hidden = true;
      localHint.textContent = t.localUnavailable;
    }
  });

  return dialog;
}

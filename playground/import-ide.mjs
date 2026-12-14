import {
  IMPORT_THEME_FORMATS,
  detectImportFormat,
  importExternalTheme,
} from '../src/core/import-theme.mjs';
import { parseHexColor } from '../src/core/contrast.mjs';
import { I18N } from './i18n.mjs';

export const MAX_IDE_IMPORT_BYTES = 524288; // 512 KiB
export const IDE_ACCEPT_EXTENSIONS = Object.freeze([
  '.json',
  '.jsonc',
  '.yaml',
  '.yml',
  '.css',
  '.toml',
  '.conf',
  '.txt',
]);
export const SUPPORTED_IMPORT_FORMATS = Object.freeze(
  IMPORT_THEME_FORMATS.filter(fmt => fmt !== 'auto'),
);
const ALLOWED_EXT_RE = /\.(?:jsonc?|ya?ml|css|toml|conf|txt|ghostty)$/i;
const SINGLE_VARIANT_FORMATS = new Set(['base16', 'ghostty', 'kitty', 'alacritty']);
const MAX_VARIANT_PROBE = 24;

export const IDE_SAMPLE_SNIPPETS = Object.freeze([
  Object.freeze({
    id: 'vscode-jsonc',
    buttonId: 'import-ide-sample-vscode',
    format: 'vscode',
    filename: 'tokyo-night-storm.color-theme.jsonc',
    labelEn: 'Sample VS Code JSONC',
    labelZh: '示例：VS Code JSONC',
    content: `{
  // Tokyo Night Storm — VS Code / Cursor JSONC theme
  "$schema": "vscode://schemas/color-theme",
  "name": "Tokyo Night Storm",
  "type": "dark",
  "colors": {
    "editor.background": "#1a1b26",
    "editor.foreground": "#c0caf5",
    "sideBar.background": "#16161e",
    "activityBar.background": "#16161e",
    "input.background": "#24283b",
    "input.border": "#3b4261",
    "focusBorder": "#7aa2f7",
    "button.background": "#7aa2f7",
    "chat.requestBackground": "#283457",
  },
}`,
  }),
  Object.freeze({
    id: 'base16-yaml',
    buttonId: 'import-ide-sample-base16',
    format: 'base16',
    filename: 'rose-pine-dawn.base16.yaml',
    labelEn: 'Sample Base16 YAML',
    labelZh: '示例：Base16 YAML',
    content: `# Rosé Pine Dawn — Base16 tinted-theming YAML
system: "base16"
name: "Rosé Pine Dawn"
author: "Emilia Dunfelt"
variant: "light"
palette:
  base00: "#faf4ed" # Canvas
  base01: "#fffaf3" # Surface
  base02: "#f2e9e1" # Selection
  base03: "#9893a5" # Border / Muted
  base04: "#797593"
  base05: "#575279" # Foreground
  base0d: "#286983" # Pine Accent
  base0e: "#907aa9" # Iris`,
  }),
  Object.freeze({
    id: 'tailwind-theme',
    buttonId: 'import-ide-sample-tailwind',
    format: 'css-vars',
    filename: 'emerald-midnight.theme.css',
    labelEn: 'Sample Tailwind @theme',
    labelZh: '示例：Tailwind @theme',
    content: `/* Theme: Emerald Midnight */
@theme {
  color-scheme: dark;
  --color-chat-canvas: #0f1722;
  --color-chat-surface: #162231;
  --color-chat-user: #1a3833;
  --color-chat-assistant: #152130;
  --color-chat-composer: #1a293a;
  --color-chat-accent: #34d399;
  --color-chat-ink: #ecfdf5;
  --color-chat-border: #2a4254;
  --radius-chat: 16px;
  --blur-chat: 12px;
}`,
  }),
  Object.freeze({
    id: 'ghostty-conf',
    buttonId: 'import-ide-sample-ghostty',
    format: 'ghostty',
    filename: 'catppuccin-mocha.ghostty',
    labelEn: 'Sample Ghostty',
    labelZh: '示例：Ghostty',
    content: `# Theme: Catppuccin Mocha · Ghostty Terminal
background = #1e1e2e
foreground = #cdd6f4
cursor-color = #cba6f7
cursor-text = #1e1e2e
selection-background = #45475a
selection-foreground = #cdd6f4
palette = 0=#45475a
palette = 1=#f38ba8
palette = 2=#a6e3a1
palette = 3=#f9e2af
palette = 4=#89b4fa
palette = 5=#cba6f7
palette = 6=#94e2d5
palette = 7=#bac2de`,
  }),
  Object.freeze({
    id: 'kitty-conf',
    buttonId: 'import-ide-sample-kitty',
    format: 'kitty',
    filename: 'nord-frost.kitty.conf',
    labelEn: 'Sample Kitty',
    labelZh: '示例：Kitty',
    content: `# Theme: Nord Frost · Kitty Terminal
background #2e3440
foreground #eceff4
selection_background #434c5e
selection_foreground #eceff4
cursor #88c0d0
cursor_text_color #2e3440
active_tab_foreground #2e3440
active_tab_background #88c0d0
inactive_tab_foreground #d8dee9
inactive_tab_background #3b4252
color0 #3b4252
color1 #bf616a
color2 #a3be8c
color4 #81a1c1
color5 #b48ead
color6 #88c0d0
color7 #e5e9f0`,
  }),
  Object.freeze({
    id: 'alacritty-toml',
    buttonId: 'import-ide-sample-alacritty',
    format: 'alacritty',
    filename: 'dracula-orbit.alacritty.toml',
    labelEn: 'Sample Alacritty',
    labelZh: '示例：Alacritty',
    content: `# Theme: Dracula Orbit · Alacritty TOML
[colors.primary]
background = "#282a36"
foreground = "#f8f8f2"

[colors.cursor]
text = "#282a36"
cursor = "#bd93f9"

[colors.selection]
text = "#f8f8f2"
background = "#44475a"

[colors.normal]
black = "#21222c"
red = "#ff5555"
green = "#50fa7b"
yellow = "#f1fa8c"
blue = "#bd93f9"
magenta = "#ff79c6"
cyan = "#8be9fd"
white = "#f8f8f2"`,
  }),
]);

const SWATCH_ORDER = Object.freeze([
  'canvas',
  'surface',
  'userBg',
  'assistantBg',
  'composerBg',
  'accent',
  'foreground',
  'border',
]);

const COPY = Object.freeze({
  en: {
    dialogTitle: 'Import IDE / Terminal Theme',
    dialogSubtitle: 'Drop or paste any of 7 formats (VS Code, Zed, Base16, CSS / Tailwind, Ghostty, Kitty, Alacritty) and turn it into a WCAG-verified Agent Bubbles recipe in 1 second.',
    close: 'Close',
    dropTitle: 'Drop a theme file here or browse',
    dropHint: '.json · .jsonc · .yaml · .yml · .css · .toml · .conf · .txt · max 512 KiB',
    pickFile: 'Choose file',
    formatsBarLabel: '7 formats:',
    formatsGroupLabel: 'Supported import formats',
    formatChipTip: name => `Filter or force ${name} parser (click again for Auto-detect)`,
    samplesLabel: 'Try a sample:',
    clear: 'Clear',
    pasteLabel: 'Theme source (7 formats supported)',
    pastePlaceholder: 'Paste VS Code JSONC, Zed theme JSON, Base16 YAML, CSS / Tailwind @theme, Ghostty config, Kitty .conf, or Alacritty TOML…',
    formatLabel: 'Format',
    formatAuto: 'Auto-detect',
    formatNames: {
      vscode: 'VS Code',
      zed: 'Zed',
      base16: 'Base16',
      'css-vars': 'CSS / Tailwind',
      ghostty: 'Ghostty',
      kitty: 'Kitty',
      alacritty: 'Alacritty',
      unknown: 'Unrecognized',
      empty: 'Waiting for input',
    },
    formatOptions: {
      auto: 'Auto-detect (7 formats)',
      vscode: 'VS Code / Cursor',
      zed: 'Zed Theme Family',
      base16: 'Base16 / Base24',
      'css-vars': 'CSS / Tailwind v4',
      ghostty: 'Ghostty Terminal',
      kitty: 'Kitty Terminal',
      alacritty: 'Alacritty TOML',
    },
    themeIndexLabel: 'Theme variant',
    themeIndexCount: n => `${n} themes`,
    previewHeading: 'Live Conversion Preview',
    emptyTitle: 'Ready to convert your editor or terminal theme',
    emptyDesc: 'Paste a theme above, drop a .json/.yaml/.css/.toml/.conf/.txt file, or click one of the 1-click sample buttons.',
    modeDark: '☾ Dark',
    modeLight: '☼ Light',
    wcagBadge: (grade, ratio) => `WCAG ${grade} · ${ratio}:1`,
    wcagPassTip: (grade, ratio) => `Passes WCAG 2.1 ${grade} across all chat surfaces (minimum ${ratio}:1).`,
    wcagWarnTip: (grade, ratio) => `Contrast grade ${grade} (${ratio}:1).`,
    swatchesHeading: 'Extracted palette',
    swatchRoles: {
      canvas: 'Canvas',
      surface: 'Surface',
      userBg: 'User',
      assistantBg: 'Reply',
      composerBg: 'Input',
      accent: 'Accent',
      wcagAccent: 'WCAG Accent',
      foreground: 'Text',
      border: 'Border',
    },
    warningsHeading: 'Auto-adjustments & notes',
    sampleUser: 'Imported directly from my editor or terminal palette.',
    sampleAssistant: 'Surfaces, contrast, and accent tokens are WCAG-verified and ready to undo anytime.',
    cancel: 'Cancel',
    apply: 'Apply to Studio',
    loadedFileStatus: (name, bytes) => `Loaded ${name} (${Math.max(1, Math.round(bytes / 1024))} KiB).`,
    fileTooLarge: sizeKiB => `File is ${sizeKiB} KiB, exceeding the 512 KiB browser safety limit.`,
    unsupportedFile: name => `Unsupported file "${name}". Drop or pick a .json, .jsonc, .yaml, .yml, .css, .toml, .conf, or .txt file.`,
    fileReadError: 'Could not read the selected file.',
    readyStatus: (name, format, ratio) => `Ready: "${name}" (${format}) · min contrast ${ratio}:1`,
    materialMeta: (palette, shape, border) => `${palette} · ${shape} · ${border}`,
  },
  zh: {
    dialogTitle: '导入编辑器 / 终端主题',
    dialogSubtitle: '拖入或粘贴 7 大格式（VS Code、Zed、Base16、CSS / Tailwind、Ghostty、Kitty、Alacritty），1 秒转换为 WCAG 合规的 Agent Bubbles 配方。',
    close: '关闭',
    dropTitle: '拖拽主题文件到此处，或点击选择文件',
    dropHint: '支持 .json · .jsonc · .yaml · .yml · .css · .toml · .conf · .txt（最大 512 KiB）',
    pickFile: '选择文件',
    formatsBarLabel: '7 种格式：',
    formatsGroupLabel: '支持的导入格式',
    formatChipTip: name => `指定按 ${name} 格式解析（再次点击恢复自动识别）`,
    samplesLabel: '一键体验示例：',
    clear: '清空',
    pasteLabel: '主题源码（支持 7 种格式）',
    pastePlaceholder: '粘贴 VS Code JSONC、Zed 主题 JSON、Base16 YAML、CSS / Tailwind @theme、Ghostty 配置、Kitty .conf 或 Alacritty TOML…',
    formatLabel: '解析格式',
    formatAuto: '自动识别',
    formatNames: {
      vscode: 'VS Code',
      zed: 'Zed',
      base16: 'Base16',
      'css-vars': 'CSS / Tailwind',
      ghostty: 'Ghostty',
      kitty: 'Kitty',
      alacritty: 'Alacritty',
      unknown: '未识别',
      empty: '等待输入',
    },
    formatOptions: {
      auto: '自动识别（7 种格式）',
      vscode: 'VS Code / Cursor',
      zed: 'Zed 主题家族',
      base16: 'Base16 / Base24',
      'css-vars': 'CSS / Tailwind v4',
      ghostty: 'Ghostty 终端',
      kitty: 'Kitty 终端',
      alacritty: 'Alacritty TOML',
    },
    themeIndexLabel: '选择子主题',
    themeIndexCount: n => `共 ${n} 套`,
    previewHeading: '实时转换预览',
    emptyTitle: '随时将编辑器或终端配色转换为气泡主题',
    emptyDesc: '在上方粘贴主题源码、拖入 .json/.yaml/.css/.toml/.conf/.txt 文件，或直接点击一键示例。',
    modeDark: '☾ 深色',
    modeLight: '☼ 浅色',
    wcagBadge: (grade, ratio) => `WCAG ${grade} · ${ratio}:1`,
    wcagPassTip: (grade, ratio) => `全部聊天界面均已通过 WCAG 2.1 ${grade} 对比度校验（最低 ${ratio}:1）。`,
    wcagWarnTip: (grade, ratio) => `当前对比度评级 ${grade}（${ratio}:1）。`,
    swatchesHeading: '提取色板',
    swatchRoles: {
      canvas: '画布',
      surface: '底面',
      userBg: '用户气泡',
      assistantBg: 'AI 回复',
      composerBg: '输入框',
      accent: '主色',
      wcagAccent: 'WCAG 主色',
      foreground: '文字',
      border: '边框',
    },
    warningsHeading: '自动对比度优化与提示',
    sampleUser: '从我常用的编辑器或终端配色一键导入。',
    sampleAssistant: '气泡材质、强调色与文字对比度已完成 WCAG 校验，应用后支持随时撤销。',
    cancel: '取消',
    apply: '应用到工作台',
    loadedFileStatus: (name, bytes) => `已载入 ${name}（${Math.max(1, Math.round(bytes / 1024))} KiB）。`,
    fileTooLarge: sizeKiB => `文件大小为 ${sizeKiB} KiB，超过 512 KiB 浏览器安全上限。`,
    unsupportedFile: name => `不支持的文件「${name}」，请选择 .json、.jsonc、.yaml、.yml、.css、.toml、.conf 或 .txt 文件。`,
    fileReadError: '无法读取所选文件。',
    readyStatus: (name, format, ratio) => `已就绪：「${name}」（${format}）· 最低对比度 ${ratio}:1`,
    materialMeta: (palette, shape, border) => `${palette} · ${shape} · ${border}`,
  },
});

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function getCopy(lang) {
  return COPY[lang === 'zh' ? 'zh' : 'en'];
}

function humanOption(value, lang) {
  const dict = I18N[lang === 'zh' ? 'zh' : 'en'] || I18N.en;
  if (typeof value !== 'string') return String(value);
  return dict.options?.[value] || (value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' '));
}

export function formatDisplayName(format, lang = 'en') {
  const t = getCopy(lang);
  if (!format) return t.formatNames.unknown;
  return t.formatNames[format] || t.formatNames.unknown;
}

export function isSupportedIdeFilename(filename) {
  if (typeof filename !== 'string' || !filename.trim()) return true;
  const trimmed = filename.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0) return true;
  return ALLOWED_EXT_RE.test(trimmed);
}

/**
 * Safely inspect multi-theme payloads (such as Zed Theme Family JSON with
 * multiple dark/light variants, scoped VS Code colorCustomizations, or
 * multi-block CSS files) via `importExternalTheme` without unsafe parsing.
 */
export function inspectThemeVariants(text, format = 'auto') {
  if (typeof text !== 'string' || !text.trim()) return [];
  const effectiveFormat = format === 'auto' ? detectImportFormat(text) : format;
  if (!effectiveFormat || SINGLE_VARIANT_FORMATS.has(effectiveFormat)) return [];

  const first = importExternalTheme(text, { format: effectiveFormat, themeIndex: 0 });
  if (!first.ok) return [];

  const second = importExternalTheme(text, { format: effectiveFormat, themeIndex: 1 });
  if (!second.ok) {
    return [{ index: 0, name: first.name, mode: first.mode }];
  }

  const variants = [
    { index: 0, name: first.name, mode: first.mode },
    { index: 1, name: second.name, mode: second.mode },
  ];
  for (let idx = 2; idx < MAX_VARIANT_PROBE; idx++) {
    const next = importExternalTheme(text, { format: effectiveFormat, themeIndex: idx });
    if (!next.ok) break;
    variants.push({ index: idx, name: next.name, mode: next.mode });
  }
  return variants;
}

/**
 * Build a labeled color swatch strip from an `importExternalTheme` success result.
 */
export function buildExtractedSwatches(result) {
  if (!result?.ok) return [];
  const swatches = [];
  const extracted = result.extractedColors || {};
  for (const key of SWATCH_ORDER) {
    const hex = extracted[key];
    if (hex && parseHexColor(hex)) {
      swatches.push({ role: key, hex: hex.toLowerCase() });
    }
  }
  const finalAccent = result.recipe?.surface?.accent?.toLowerCase();
  if (finalAccent && parseHexColor(finalAccent) && finalAccent !== extracted.accent?.toLowerCase()) {
    swatches.push({ role: 'wcagAccent', hex: finalAccent });
  }
  return swatches;
}

/**
 * Compute mini chat stage styling for the live conversion preview.
 */
export function buildPreviewPaint(result) {
  const mode = result.mode === 'light' ? 'light' : 'dark';
  const checks = result.contrast?.checks || [];
  const byRole = Object.fromEntries(checks.map(check => [check.role, check]));
  const extracted = result.extractedColors || {};

  const ground = extracted.canvas || (mode === 'dark' ? '#1c1f2e' : '#f1f3f9');
  const userBg = byRole.user?.background || result.recipe.surface.accent;
  const userInk = byRole.user?.foreground || (mode === 'dark' ? '#f3f5fb' : '#14171c');
  const assistantBg = byRole.assistant?.background || extracted.assistantBg || (mode === 'dark' ? '#262937' : '#ffffff');
  const assistantInk = byRole.assistant?.foreground || (mode === 'dark' ? '#eceef4' : '#1f2330');
  const accent = result.recipe.surface.accent;
  const edge = extracted.border || accent;
  const radius = result.recipe.surface.radius != null
    ? `${result.recipe.surface.radius}px`
    : ({
      rounded: '14px',
      pill: '20px',
      sharp: '5px',
      pixel: '2px',
      paper: '6px',
    }[result.recipe.surface.shape] || '14px');

  return {
    mode,
    ground,
    userBg,
    userInk,
    assistantBg,
    assistantInk,
    accent,
    edge,
    radius,
  };
}

/**
 * Pure conversion analysis used by both the modal UI and unit tests.
 */
export function analyzeIdeThemeInput(rawText, { format = 'auto', themeIndex = 0, cachedVariants = null } = {}) {
  const text = typeof rawText === 'string' ? rawText : '';
  const trimmed = text.trim();
  const safeFormat = IMPORT_THEME_FORMATS.includes(format) ? format : 'auto';

  if (!trimmed) {
    return {
      empty: true,
      detectedFormat: null,
      effectiveFormat: safeFormat === 'auto' ? null : safeFormat,
      variants: [],
      themeIndex: 0,
      result: null,
      swatches: [],
      paint: null,
    };
  }

  const detectedFormat = detectImportFormat(text);
  const effectiveFormat = safeFormat === 'auto' ? detectedFormat : safeFormat;
  const variants = Array.isArray(cachedVariants)
    ? cachedVariants
    : inspectThemeVariants(text, safeFormat);

  const boundedIndex = variants.length > 0 && themeIndex >= variants.length ? 0 : Math.max(0, themeIndex);
  const result = importExternalTheme(text, {
    format: safeFormat,
    themeIndex: boundedIndex,
    maxBytes: MAX_IDE_IMPORT_BYTES,
  });

  if (!result.ok) {
    return {
      empty: false,
      detectedFormat,
      effectiveFormat,
      variants: [],
      themeIndex: 0,
      result,
      swatches: [],
      paint: null,
    };
  }

  return {
    empty: false,
    detectedFormat: detectedFormat || result.format,
    effectiveFormat: result.format,
    variants,
    themeIndex: boundedIndex,
    result,
    swatches: buildExtractedSwatches(result),
    paint: buildPreviewPaint(result),
  };
}

let activeController = null;

/**
 * Mount (once) and open the accessible Studio IDE Theme Importer modal (`#import-ide-dialog`).
 */
export function openImportIdeDialog(options = {}) {
  const opts = {
    getLang: options.getLang || (() => 'en'),
    getMode: options.getMode || (() => 'dark'),
    onApply: options.onApply || (() => {}),
  };

  if (activeController && activeController.dialog.isConnected) {
    activeController.reopen(opts);
    return activeController;
  }

  let currentOpts = opts;
  let selectedFormat = 'auto';
  let selectedThemeIndex = 0;
  let loadedFilename = '';
  let fileError = null;
  let latestAnalysis = null;
  let variantCacheKey = '';
  let variantCache = [];
  let fileTicket = 0;
  let previousFocus = null;

  // Build native top-layer <dialog> strictly via DOM APIs (zero innerHTML)
  const dialog = document.createElement('dialog');
  dialog.id = 'import-ide-dialog';
  dialog.className = 'im-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'import-ide-title');
  dialog.setAttribute('aria-describedby', 'import-ide-subtitle');

  const shell = el('div', undefined, 'im-shell');

  // Header
  const header = el('header', undefined, 'im-header');
  const titleGroup = el('div', undefined, 'im-title-group');
  const titleEl = el('h2', '', 'im-title');
  titleEl.id = 'import-ide-title';
  const subtitleEl = el('p', '', 'im-subtitle');
  subtitleEl.id = 'import-ide-subtitle';
  titleGroup.append(titleEl, subtitleEl);

  const closeBtn = el('button', '', 'im-close');
  closeBtn.id = 'import-ide-close';
  closeBtn.type = 'button';
  header.append(titleGroup, closeBtn);

  // Scrollable body
  const body = el('div', undefined, 'im-body');

  // 1. Dropzone + File Picker
  const dropzone = el('div', undefined, 'im-dropzone');
  dropzone.id = 'import-ide-dropzone';

  const fileInput = el('input', undefined, 'im-sr');
  fileInput.id = 'import-ide-file';
  fileInput.type = 'file';
  fileInput.accept = [...IDE_ACCEPT_EXTENSIONS, '.ghostty'].join(',');

  const dropMain = el('div', undefined, 'im-drop-main');
  const dropTitleEl = el('strong', '', 'im-drop-title');
  const dropHintEl = el('span', '', 'im-drop-hint');
  dropMain.append(dropTitleEl, dropHintEl);

  const dropActions = el('div', undefined, 'im-drop-actions');
  const filenameBadge = el('span', '', 'im-filename');
  filenameBadge.id = 'import-ide-filename';
  filenameBadge.hidden = true;
  const pickFileBtn = el('button', '', 'im-pick-btn');
  pickFileBtn.id = 'import-ide-pick-file';
  pickFileBtn.type = 'button';
  dropActions.append(filenameBadge, pickFileBtn);

  dropzone.append(fileInput, dropMain, dropActions);

  // 1b. Supported 7-format quick selector / status pills
  const formatsBar = el('div', undefined, 'im-formats-bar');
  const formatsLabelEl = el('span', '', 'im-formats-label');
  const formatPillsWrap = el('div', undefined, 'im-format-pills');
  formatPillsWrap.id = 'import-ide-format-pills';
  formatPillsWrap.setAttribute('role', 'group');
  const formatChipButtons = SUPPORTED_IMPORT_FORMATS.map(fmt => {
    const btn = el('button', '', 'im-format-chip');
    btn.id = `import-ide-fmt-${fmt}`;
    btn.type = 'button';
    btn.dataset.importFormat = fmt;
    btn.setAttribute('aria-pressed', 'false');
    return { format: fmt, btn };
  });
  formatPillsWrap.append(...formatChipButtons.map(item => item.btn));
  formatsBar.append(formatsLabelEl, formatPillsWrap);

  // 2. Built-in 1-click Sample Snippets bar
  const samplesBar = el('div', undefined, 'im-samples-bar');
  const samplesLabelEl = el('span', '', 'im-samples-label');
  const sampleButtonsWrap = el('div', undefined, 'im-samples');
  const sampleButtons = IDE_SAMPLE_SNIPPETS.map(sample => {
    const btn = el('button', '', 'im-sample-btn');
    btn.id = sample.buttonId;
    btn.type = 'button';
    btn.dataset.ideSample = sample.id;
    return { sample, btn };
  });
  const clearBtn = el('button', '', 'im-clear-btn');
  clearBtn.id = 'import-ide-clear';
  clearBtn.type = 'button';
  clearBtn.hidden = true;
  sampleButtonsWrap.append(...sampleButtons.map(s => s.btn), clearBtn);
  samplesBar.append(samplesLabelEl, sampleButtonsWrap);

  // 3. Paste textarea + Live Format Auto-Detection Pill + Optional Format & Variant Selectors
  const inputSection = el('div', undefined, 'im-input-section');
  const inputBar = el('div', undefined, 'im-input-bar');

  const inputMetaLeft = el('div', undefined, 'im-input-meta');
  const pasteLabelEl = el('label', '', 'im-input-label');
  pasteLabelEl.htmlFor = 'import-ide-input';
  const formatPill = el('span', '', 'im-format-pill');
  formatPill.id = 'import-ide-format-pill';
  formatPill.dataset.format = 'empty';
  inputMetaLeft.append(pasteLabelEl, formatPill);

  const inputControlsRight = el('div', undefined, 'im-input-controls');

  const formatControl = el('label', undefined, 'im-inline-select');
  const formatSelectLabel = el('span', '', 'im-select-label');
  const formatSelect = el('select', undefined, 'im-select');
  formatSelect.id = 'import-ide-format-select';
  formatControl.append(formatSelectLabel, formatSelect);

  const themeIndexWrap = el('label', undefined, 'im-inline-select im-variant-wrap');
  themeIndexWrap.id = 'import-ide-theme-index-wrap';
  themeIndexWrap.hidden = true;
  const themeIndexLabel = el('span', '', 'im-select-label');
  const themeIndexSelect = el('select', undefined, 'im-select');
  themeIndexSelect.id = 'import-ide-theme-index';
  themeIndexWrap.append(themeIndexLabel, themeIndexSelect);

  inputControlsRight.append(formatControl, themeIndexWrap);
  inputBar.append(inputMetaLeft, inputControlsRight);

  const textarea = el('textarea', '', 'im-textarea');
  textarea.id = 'import-ide-input';
  textarea.dir = 'ltr';
  textarea.rows = 6;
  textarea.spellcheck = false;
  textarea.autocomplete = 'off';

  inputSection.append(inputBar, textarea);

  // 4. Live Conversion Preview Card
  const previewCard = el('section', undefined, 'im-preview-card');
  previewCard.id = 'import-ide-preview';
  previewCard.setAttribute('aria-live', 'polite');

  const previewHeadingRow = el('div', undefined, 'im-preview-head');
  const previewHeadingEl = el('h3', '', 'im-section-title');
  const wcagBadge = el('span', undefined, 'im-wcag-badge');
  wcagBadge.id = 'import-ide-wcag';
  wcagBadge.hidden = true;
  const wcagDot = el('span', undefined, 'im-wcag-dot');
  wcagDot.setAttribute('aria-hidden', 'true');
  const wcagText = el('span', '', 'im-wcag-text');
  wcagBadge.append(wcagDot, wcagText);
  previewHeadingRow.append(previewHeadingEl, wcagBadge);

  // Empty state
  const emptyBox = el('div', undefined, 'im-empty');
  emptyBox.id = 'import-ide-empty';
  const emptyTitleEl = el('p', '', 'im-empty-title');
  const emptyDescEl = el('p', '', 'im-empty-desc');
  emptyBox.append(emptyTitleEl, emptyDescEl);

  // Error state (strictly textContent, zero XSS)
  const errorBox = el('div', undefined, 'im-error');
  errorBox.id = 'import-ide-error';
  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;
  const errorCodeEl = el('code', '', 'im-error-code');
  errorCodeEl.id = 'import-ide-error-code';
  const errorTextEl = el('p', '', 'im-error-text');
  errorTextEl.id = 'import-ide-error-text';
  errorBox.append(errorCodeEl, errorTextEl);

  // Success preview state
  const resultBox = el('div', undefined, 'im-result');
  resultBox.id = 'import-ide-result';
  resultBox.hidden = true;

  const identityRow = el('div', undefined, 'im-identity');
  const nameEl = el('strong', '', 'im-theme-name');
  nameEl.id = 'import-ide-name';
  const modePill = el('span', '', 'im-mode-pill');
  modePill.id = 'import-ide-mode';
  const materialPill = el('span', '', 'im-material-pill');
  materialPill.id = 'import-ide-material';
  identityRow.append(nameEl, modePill, materialPill);

  const swatchSection = el('div', undefined, 'im-swatches-section');
  const swatchesHeadingEl = el('span', '', 'im-swatches-heading');
  const swatchesWrap = el('div', undefined, 'im-swatches');
  swatchesWrap.id = 'import-ide-swatches';
  swatchSection.append(swatchesHeadingEl, swatchesWrap);

  const miniStage = el('div', undefined, 'im-mini-stage');
  miniStage.id = 'import-ide-mini-stage';
  const miniUser = el('div', '', 'im-mini-bubble im-mini-user');
  const miniAssistant = el('div', '', 'im-mini-bubble im-mini-assistant');
  miniStage.append(miniUser, miniAssistant);

  const warningsBox = el('div', undefined, 'im-warnings');
  warningsBox.id = 'import-ide-warnings';
  warningsBox.hidden = true;
  const warningsHeadingEl = el('p', '', 'im-warnings-title');
  const warningsList = el('ul', undefined, 'im-warnings-list');
  warningsList.id = 'import-ide-warnings-list';
  warningsBox.append(warningsHeadingEl, warningsList);

  resultBox.append(identityRow, swatchSection, miniStage, warningsBox);
  previewCard.append(previewHeadingRow, emptyBox, errorBox, resultBox);

  body.append(dropzone, formatsBar, samplesBar, inputSection, previewCard);

  // Footer
  const footer = el('footer', undefined, 'im-footer');
  const statusEl = el('p', '', 'im-status');
  statusEl.id = 'import-ide-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');

  const footerActions = el('div', undefined, 'im-footer-actions');
  const cancelBtn = el('button', '', 'im-cancel-btn');
  cancelBtn.id = 'import-ide-cancel';
  cancelBtn.type = 'button';
  const applyBtn = el('button', '', 'im-primary-btn');
  applyBtn.id = 'import-ide-apply';
  applyBtn.type = 'button';
  applyBtn.disabled = true;
  footerActions.append(cancelBtn, applyBtn);
  footer.append(statusEl, footerActions);

  shell.append(header, body, footer);
  dialog.append(shell);
  document.body.append(dialog);

  function setStatus(text, tone = '') {
    statusEl.textContent = text;
    if (tone) statusEl.dataset.tone = tone;
    else delete statusEl.dataset.tone;
  }

  function populateFormatSelect() {
    const t = getCopy(currentOpts.getLang());
    const fragment = document.createDocumentFragment();
    for (const fmt of IMPORT_THEME_FORMATS) {
      fragment.append(new Option(t.formatOptions[fmt] || fmt, fmt));
    }
    formatSelect.replaceChildren(fragment);
    formatSelect.value = selectedFormat;
  }

  function populateThemeVariants(variants, activeIndex) {
    const t = getCopy(currentOpts.getLang());
    if (!variants || variants.length <= 1) {
      themeIndexWrap.hidden = true;
      themeIndexSelect.replaceChildren();
      return;
    }
    themeIndexWrap.hidden = false;
    themeIndexLabel.textContent = `${t.themeIndexLabel} (${t.themeIndexCount(variants.length)})`;
    const fragment = document.createDocumentFragment();
    for (const item of variants) {
      const modeTag = item.mode === 'light' ? t.modeLight : t.modeDark;
      fragment.append(new Option(`${item.index + 1}. ${item.name} · ${modeTag}`, String(item.index)));
    }
    themeIndexSelect.replaceChildren(fragment);
    themeIndexSelect.value = String(activeIndex);
  }

  function syncFormatChips(detectedFormat = null) {
    for (const { format, btn } of formatChipButtons) {
      const explicit = selectedFormat === format;
      const detected = selectedFormat === 'auto' && detectedFormat === format;
      btn.setAttribute('aria-pressed', String(explicit));
      btn.dataset.detected = String(detected);
    }
  }

  function applyStaticCopy() {
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    titleEl.textContent = t.dialogTitle;
    subtitleEl.textContent = t.dialogSubtitle;
    closeBtn.textContent = t.close;
    closeBtn.setAttribute('aria-label', t.close);
    dropTitleEl.textContent = t.dropTitle;
    dropHintEl.textContent = t.dropHint;
    pickFileBtn.textContent = t.pickFile;
    formatsLabelEl.textContent = t.formatsBarLabel;
    formatPillsWrap.setAttribute('aria-label', t.formatsGroupLabel);
    for (const { format, btn } of formatChipButtons) {
      const label = formatDisplayName(format, lang);
      btn.textContent = label;
      btn.title = t.formatChipTip(label);
    }
    samplesLabelEl.textContent = t.samplesLabel;
    for (const { sample, btn } of sampleButtons) {
      btn.textContent = lang === 'zh' ? sample.labelZh : sample.labelEn;
    }
    clearBtn.textContent = t.clear;
    pasteLabelEl.textContent = t.pasteLabel;
    textarea.placeholder = t.pastePlaceholder;
    formatSelectLabel.textContent = t.formatLabel;
    themeIndexLabel.textContent = t.themeIndexLabel;
    previewHeadingEl.textContent = t.previewHeading;
    emptyTitleEl.textContent = t.emptyTitle;
    emptyDescEl.textContent = t.emptyDesc;
    swatchesHeadingEl.textContent = t.swatchesHeading;
    warningsHeadingEl.textContent = t.warningsHeading;
    miniUser.textContent = t.sampleUser;
    miniAssistant.textContent = t.sampleAssistant;
    cancelBtn.textContent = t.cancel;
    applyBtn.textContent = t.apply;
    populateFormatSelect();
  }

  function showFileError(code, message) {
    fileError = { code, message };
    latestAnalysis = null;
    formatPill.dataset.format = 'unknown';
    formatPill.textContent = getCopy(currentOpts.getLang()).formatNames.unknown;
    syncFormatChips(null);
    themeIndexWrap.hidden = true;
    wcagBadge.hidden = true;
    emptyBox.hidden = true;
    resultBox.hidden = true;
    errorBox.hidden = false;
    errorCodeEl.textContent = code;
    errorTextEl.textContent = message;
    applyBtn.disabled = true;
    setStatus(message, 'warning');
  }

  function renderPreview({ preserveStatus = false } = {}) {
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    const raw = textarea.value;
    clearBtn.hidden = !raw && !loadedFilename && !fileError;
    filenameBadge.hidden = !loadedFilename;
    filenameBadge.textContent = loadedFilename;

    if (fileError) {
      showFileError(fileError.code, fileError.message);
      return;
    }

    const cacheKey = `${selectedFormat}\u0000${raw}`;
    if (cacheKey !== variantCacheKey) {
      variantCacheKey = cacheKey;
      variantCache = raw.trim() ? inspectThemeVariants(raw, selectedFormat) : [];
      if (variantCache.length <= 1 || selectedThemeIndex >= variantCache.length) {
        selectedThemeIndex = 0;
      }
    }

    const analysis = analyzeIdeThemeInput(raw, {
      format: selectedFormat,
      themeIndex: selectedThemeIndex,
      cachedVariants: variantCache,
    });
    latestAnalysis = analysis;
    selectedThemeIndex = analysis.themeIndex;

    if (analysis.empty) {
      formatPill.dataset.format = 'empty';
      formatPill.textContent = t.formatNames.empty;
      syncFormatChips(null);
      populateThemeVariants([], 0);
      wcagBadge.hidden = true;
      emptyBox.hidden = false;
      errorBox.hidden = true;
      resultBox.hidden = true;
      applyBtn.disabled = true;
      if (!preserveStatus) setStatus('');
      return;
    }

    // Update live auto-detected format pill & 7-format chips
    const resolvedPillFormat = analysis.detectedFormat || (analysis.result?.ok ? analysis.result.format : null);
    const pillKey = resolvedPillFormat || 'unknown';
    formatPill.dataset.format = pillKey;
    formatPill.textContent = formatDisplayName(resolvedPillFormat, lang);
    syncFormatChips(resolvedPillFormat);

    populateThemeVariants(analysis.variants, analysis.themeIndex);

    if (!analysis.result || !analysis.result.ok) {
      wcagBadge.hidden = true;
      emptyBox.hidden = true;
      resultBox.hidden = true;
      errorBox.hidden = false;
      errorCodeEl.textContent = analysis.result?.code || 'UNKNOWN_FORMAT';
      errorTextEl.textContent = analysis.result?.error || t.formatNames.unknown;
      applyBtn.disabled = true;
      if (!preserveStatus) setStatus('');
      return;
    }

    const res = analysis.result;
    emptyBox.hidden = true;
    errorBox.hidden = true;
    resultBox.hidden = false;
    applyBtn.disabled = false;

    nameEl.textContent = res.name;
    modePill.dataset.mode = res.mode;
    modePill.textContent = res.mode === 'light' ? t.modeLight : t.modeDark;
    materialPill.textContent = t.materialMeta(
      humanOption(res.recipe.surface.palette, lang),
      humanOption(res.recipe.surface.shape, lang),
      humanOption(res.recipe.surface.border, lang),
    );

    const ratioText = res.contrast.minRatio.toFixed(1);
    const grade = res.contrast.grade || (res.contrast.ok ? 'AA' : 'WARN');
    wcagBadge.hidden = false;
    wcagBadge.dataset.grade = grade;
    wcagBadge.dataset.ok = String(Boolean(res.contrast.ok));
    wcagBadge.dataset.ratio = ratioText;
    wcagText.textContent = t.wcagBadge(grade, ratioText);
    wcagBadge.title = res.contrast.ok
      ? t.wcagPassTip(grade, ratioText)
      : t.wcagWarnTip(grade, ratioText);

    // Extracted color swatch strip
    swatchesWrap.replaceChildren(...analysis.swatches.map(sw => {
      const chip = el('span', undefined, 'im-swatch-chip');
      chip.dataset.swatchRole = sw.role;
      chip.dataset.hex = sw.hex;
      const dot = el('span', undefined, 'im-swatch-dot');
      dot.style.backgroundColor = sw.hex;
      dot.setAttribute('aria-hidden', 'true');
      const roleEl = el('span', t.swatchRoles[sw.role] || sw.role, 'im-swatch-role');
      const hexEl = el('code', sw.hex, 'im-swatch-hex');
      chip.append(dot, roleEl, hexEl);
      return chip;
    }));

    // Live mini chat preview
    const paint = analysis.paint;
    miniStage.dataset.mode = paint.mode;
    miniStage.style.setProperty('--im-stage-ground', paint.ground);
    miniStage.style.setProperty('--im-stage-user-bg', paint.userBg);
    miniStage.style.setProperty('--im-stage-user-ink', paint.userInk);
    miniStage.style.setProperty('--im-stage-assistant-bg', paint.assistantBg);
    miniStage.style.setProperty('--im-stage-assistant-ink', paint.assistantInk);
    miniStage.style.setProperty('--im-stage-edge', paint.edge);
    miniStage.style.setProperty('--im-stage-radius', paint.radius);

    // Auto-contrast adjustment & conversion warnings
    const warnings = Array.isArray(res.warnings) ? res.warnings : [];
    if (warnings.length > 0) {
      warningsBox.hidden = false;
      warningsList.replaceChildren(...warnings.map(msg => el('li', msg, 'im-warning-item')));
    } else {
      warningsBox.hidden = true;
      warningsList.replaceChildren();
    }

    if (!preserveStatus) {
      setStatus(t.readyStatus(res.name, formatDisplayName(res.format, lang), ratioText), 'success');
    }
  }

  async function handleFile(file) {
    if (!file) return;
    const ticket = ++fileTicket;
    const t = getCopy(currentOpts.getLang());
    fileError = null;
    loadedFilename = file.name || '';

    if (!isSupportedIdeFilename(file.name)) {
      showFileError('UNSUPPORTED_FILE', t.unsupportedFile(file.name));
      return;
    }
    if (file.size > MAX_IDE_IMPORT_BYTES) {
      const sizeKiB = Math.ceil(file.size / 1024);
      showFileError('INPUT_TOO_LARGE', t.fileTooLarge(sizeKiB));
      return;
    }

    try {
      const content = await file.text();
      if (ticket !== fileTicket) return;
      selectedFormat = 'auto';
      selectedThemeIndex = 0;
      formatSelect.value = 'auto';
      textarea.value = content;
      renderPreview({ preserveStatus: true });
      if (latestAnalysis?.result?.ok) {
        setStatus(t.loadedFileStatus(file.name, file.size), 'success');
      }
    } catch {
      if (ticket !== fileTicket) return;
      showFileError('FILE_READ_ERROR', t.fileReadError);
    }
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

  function reopen(nextOpts) {
    currentOpts = { ...currentOpts, ...nextOpts };
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    applyStaticCopy();
    renderPreview();
    if (!dialog.open) dialog.showModal();
    textarea.focus({ preventScroll: true });
  }

  // Event wiring
  closeBtn.addEventListener('click', () => close());
  cancelBtn.addEventListener('click', () => close());

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });

  pickFileBtn.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('click', event => {
    if (event.target === pickFileBtn || event.target === fileInput) return;
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) handleFile(file);
  });

  let dragDepth = 0;
  dropzone.addEventListener('dragenter', event => {
    event.preventDefault();
    dragDepth++;
    dropzone.classList.add('im-drop-over');
  });
  dropzone.addEventListener('dragover', event => {
    event.preventDefault();
    dropzone.classList.add('im-drop-over');
  });
  dropzone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropzone.classList.remove('im-drop-over');
  });
  dropzone.addEventListener('drop', event => {
    event.preventDefault();
    dragDepth = 0;
    dropzone.classList.remove('im-drop-over');
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  for (const { format, btn } of formatChipButtons) {
    btn.addEventListener('click', () => {
      fileError = null;
      selectedFormat = selectedFormat === format ? 'auto' : format;
      selectedThemeIndex = 0;
      formatSelect.value = selectedFormat;
      renderPreview();
    });
  }

  for (const { sample, btn } of sampleButtons) {
    btn.addEventListener('click', () => {
      fileTicket++;
      fileError = null;
      loadedFilename = sample.filename;
      selectedFormat = 'auto';
      selectedThemeIndex = 0;
      formatSelect.value = 'auto';
      textarea.value = sample.content;
      renderPreview();
    });
  }

  clearBtn.addEventListener('click', () => {
    fileTicket++;
    fileError = null;
    loadedFilename = '';
    selectedFormat = 'auto';
    selectedThemeIndex = 0;
    variantCacheKey = '';
    variantCache = [];
    formatSelect.value = 'auto';
    textarea.value = '';
    renderPreview();
    textarea.focus({ preventScroll: true });
  });

  textarea.addEventListener('input', () => {
    fileError = null;
    loadedFilename = '';
    renderPreview();
  });

  formatSelect.addEventListener('change', () => {
    fileError = null;
    selectedFormat = IMPORT_THEME_FORMATS.includes(formatSelect.value) ? formatSelect.value : 'auto';
    selectedThemeIndex = 0;
    renderPreview();
  });

  themeIndexSelect.addEventListener('change', () => {
    const parsed = Number.parseInt(themeIndexSelect.value, 10);
    selectedThemeIndex = Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
    renderPreview();
  });

  applyBtn.addEventListener('click', () => {
    const res = latestAnalysis?.result;
    if (!res?.ok) return;
    const lang = currentOpts.getLang();
    const appliedRecipe = structuredClone(res.recipe);
    currentOpts.onApply(appliedRecipe, {
      action: 'import-ide',
      name: res.name,
      format: res.format,
      formatLabel: formatDisplayName(res.format, lang),
      mode: res.mode,
      contrast: res.contrast,
      warnings: [...res.warnings],
    });
    close();
  });

  activeController = {
    dialog,
    reopen,
    close,
    setLang: () => {
      applyStaticCopy();
      if (dialog.open) renderPreview();
    },
  };

  reopen(opts);
  return activeController;
}

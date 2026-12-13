import { THEME_PAGES } from './theme-pages.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

const COPY = {
  en: {
    dialogTitle: 'Command Palette',
    placeholder: n => `Search ${n} themes or commands…`,
    clear: 'Clear search',
    close: 'Close',
    esc: 'Esc',
    groupActions: 'Quick actions',
    groupThemes: 'Themes',
    emptyTitle: 'No matching commands or themes',
    emptyHint: 'Try a theme name (Sakura, Starship, Catppuccin, 鲸落) or action (VS Code, Zed, Ghostty, WezTerm, Kitty, Warp, Dark, Remix).',
    navHint: 'Navigate',
    selectHint: 'Run',
    closeHint: 'Close',
    activeBadge: 'Active',
    count: n => (n === 1 ? '1 result' : `${n} results`),
  },
  zh: {
    dialogTitle: '命令面板',
    placeholder: n => `搜索 ${n} 套主题或快捷操作…`,
    clear: '清空搜索',
    close: '关闭',
    esc: 'Esc',
    groupActions: '快捷操作',
    groupThemes: '全部主题',
    emptyTitle: '没有找到匹配的命令或主题',
    emptyHint: '可输入主题中英文名（樱花、Starship、Catppuccin、鲸落）或操作（VS Code、Zed、Ghostty、WezTerm、Kitty、Warp、深色、导出）。',
    navHint: '选择',
    selectHint: '执行',
    closeHint: '关闭',
    activeBadge: '当前',
    count: n => `共 ${n} 项`,
  },
};

const ICON_PATHS = {
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'm20 20-3.5-3.5'],
  sparkle: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z', 'M19 3v3m-1.5-1.5h3'],
  moon: ['M20.5 14.8A9 9 0 0 1 9.2 3.5a9 9 0 1 0 11.3 11.3Z'],
  sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'],
  undo: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  redo: ['m15 14 5-5-5-5', 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13'],
  contrast: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 3v18'],
  wand: ['m15 4 5 5L8 21l-5-5L15 4Z', 'm12 7 5 5'],
  desktop: ['M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z', 'M8 21h8m-4-4v4'],
  card: ['M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z', 'M7 11h5m-5 4h10'],
  link: ['M10 13a5 5 0 0 0 7.54.54l2.5-2.5a5 5 0 0 0-7.07-7.07l-1.4 1.4', 'M14 11a5 5 0 0 0-7.54-.54l-2.5 2.5a5 5 0 0 0 7.07 7.07l1.4-1.4'],
  download: ['M12 3v12m0 0-4-4m4 4 4-4', 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2'],
  upload: ['M12 15V3m0 0-4 4m4-4 4 4', 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2'],
  code: ['m8 7-5 5 5 5', 'm16 7 5 5-5 5', 'm14 4-4 16'],
  globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M3 12h18', 'M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18Z'],
  market: ['M4 7h16l-1.2 12a2 2 0 0 1-2 1.8H7.2a2 2 0 0 1-2-1.8L4 7Z', 'M8 7V6a4 4 0 0 1 8 0v1'],
  studio: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  zen: ['M12 4a8 8 0 1 0 8 8', 'M12 8v4l3 2'],
  bookmark: ['M6 4h12a1 1 0 0 1 1 1v15l-7-4.5L5 20V5a1 1 0 0 1 1-1Z'],
  plus: ['M12 5v14', 'M5 12h14'],
  reset: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5'],
  palette: [
    'M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H12a2 2 0 0 1 0-4h4a5 5 0 0 0 5-5c0-2.2-4-4-9-4Z',
    'M7.5 10.5h.01M10.5 7.5h.01M14.5 7.5h.01M7.5 14.5h.01',
  ],
  mixer: [
    'M4 7h10',
    'M18 7h2',
    'M14 5v4',
    'M4 12h4',
    'M12 12h8',
    'M8 10v4',
    'M4 17h12',
    'M20 17h0',
    'M16 15v4',
  ],
  diff: [
    'M6 5v14',
    'M18 5v14',
    'M9 9h6',
    'M12 6v6',
    'M9 17h6',
  ],
  keyboard: [
    'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
    'M7 10h1m3 0h1m3 0h1m-9 3h1m3 0h4m3 0h1m-8 3h6',
  ],
  badge: [
    'M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z',
    'M11 6v12',
    'M7 12h1.5',
    'M14 12h3',
  ],
  dual: [
    'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Z',
    'M12 3v18',
    'M6 8h3m-3 4h3m6-4h3m-3 4h3',
  ],
  terminal: [
    'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Z',
    'm8 9 3 3-3 3',
    'M13 15h3',
  ],
  eye: [
    'M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z',
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  ],
  harmony: [
    'M12 4.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z',
    'M8 10.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z',
    'M16 10.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z',
  ],
};

export const NATIVE_EXPORT_SHORTCUTS = Object.freeze([
  {
    id: 'action-export-vscode',
    format: 'vscode',
    icon: 'palette',
    badge: 'JSON',
    titleEn: 'Export Colors: VS Code / Cursor / Windsurf',
    titleZh: '导出配色：VS Code / Cursor / Windsurf',
    subEn: 'workbench.colorCustomizations JSON (editor, sidebar & AI chat)',
    subZh: 'workbench.colorCustomizations JSON（编辑器、侧栏与内置 AI Chat）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'vscode', 'vs code', 'cursor', 'windsurf', 'settings', 'ide', 'json', '导出', '配色', '编辑器'],
  },
  {
    id: 'action-export-zed',
    format: 'zed',
    icon: 'palette',
    badge: 'JSON',
    titleEn: 'Export Colors: Zed Editor',
    titleZh: '导出配色：Zed 编辑器',
    subEn: 'Zed Theme Family v0.2.0 JSON for ~/.config/zed/themes/',
    subZh: 'Zed Theme Family v0.2.0 JSON（放入 ~/.config/zed/themes/）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'zed', 'editor', 'ide', 'json', '导出', '配色', '编辑器'],
  },
  {
    id: 'action-export-tailwind',
    format: 'tailwind',
    icon: 'code',
    badge: 'CSS',
    titleEn: 'Export Colors: Tailwind CSS v4',
    titleZh: '导出配色：Tailwind CSS v4',
    subEn: 'Drop-in @theme { --color-chat-* } tokens for app.css',
    subZh: '可直接贴入 app.css 的 @theme { --color-chat-* } 设计令牌',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'tailwind', 'tailwindcss', 'tw', 'v4', '@theme', 'css', 'tokens', '导出', '配色', '令牌'],
  },
  {
    id: 'action-export-css-vars',
    format: 'css-vars',
    icon: 'code',
    badge: 'CSS',
    titleEn: 'Export Colors: CSS Variables',
    titleZh: '导出配色：CSS 变量',
    subEn: 'Zero-dependency :root --ab-* CSS custom properties',
    subZh: '零依赖 :root --ab-* 原生 CSS 变量令牌',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'css', 'css-vars', 'vars', 'variables', 'tokens', 'root', 'custom properties', '导出', '配色', '变量', '令牌'],
  },
  {
    id: 'action-export-codex',
    format: 'codex',
    icon: 'palette',
    badge: 'TXT',
    titleEn: 'Export Colors: Codex Desktop',
    titleZh: '导出配色：Codex 桌面端',
    subEn: 'Single-line codex-theme-v1 string for Settings → Appearance',
    subZh: '单行 codex-theme-v1 字符串（设置 → 外观导入）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'codex', 'desktop', 'appearance', 'txt', '导出', '配色', '桌面端'],
  },
  {
    id: 'action-export-opencode',
    format: 'opencode',
    icon: 'palette',
    badge: 'JSON',
    titleEn: 'Export Colors: OpenCode',
    titleZh: '导出配色：OpenCode',
    subEn: 'OpenCode V2 theme JSON for ~/.config/opencode/themes/',
    subZh: 'OpenCode V2 配色 JSON（放入 ~/.config/opencode/themes/）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'opencode', 'tui', 'terminal', 'json', '导出', '配色', '终端'],
  },
  {
    id: 'action-export-ghostty',
    format: 'ghostty',
    icon: 'terminal',
    badge: 'CONF',
    titleEn: 'Export Colors: Ghostty Terminal',
    titleZh: '导出配色：Ghostty 终端',
    subEn: '16-color ANSI Ghostty theme for ~/.config/ghostty/themes/',
    subZh: '16 色 ANSI Ghostty 配色（放入 ~/.config/ghostty/themes/）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'ghostty', 'terminal', 'ansi', 'conf', 'shell', '导出', '配色', '终端'],
  },
  {
    id: 'action-export-alacritty',
    format: 'alacritty',
    icon: 'terminal',
    badge: 'TOML',
    titleEn: 'Export Colors: Alacritty Terminal',
    titleZh: '导出配色：Alacritty 终端',
    subEn: 'Alacritty TOML theme table for ~/.config/alacritty/themes/',
    subZh: 'Alacritty TOML 终端配色（放入 ~/.config/alacritty/themes/）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'alacritty', 'terminal', 'ansi', 'toml', 'shell', '导出', '配色', '终端'],
  },
  {
    id: 'action-export-wezterm',
    format: 'wezterm',
    icon: 'terminal',
    badge: 'TOML',
    titleEn: 'Export Colors: WezTerm Terminal',
    titleZh: '导出配色：WezTerm 终端',
    subEn: 'WezTerm TOML color scheme for ~/.config/wezterm/colors/',
    subZh: 'WezTerm TOML 终端配色（放入 ~/.config/wezterm/colors/）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'wezterm', 'terminal', 'ansi', 'toml', 'shell', '导出', '配色', '终端'],
  },
  {
    id: 'action-export-kitty',
    format: 'kitty',
    icon: 'terminal',
    badge: 'CONF',
    titleEn: 'Export Colors: Kitty Terminal',
    titleZh: '导出配色：Kitty 终端',
    subEn: 'Kitty .conf terminal & tab theme for ~/.config/kitty/themes/',
    subZh: 'Kitty .conf 终端与标签配色（放入 ~/.config/kitty/themes/）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'kitty', 'terminal', 'ansi', 'conf', 'shell', '导出', '配色', '终端'],
  },
  {
    id: 'action-export-warp',
    format: 'warp',
    icon: 'terminal',
    badge: 'YAML',
    titleEn: 'Export Colors: Warp Terminal',
    titleZh: '导出配色：Warp 终端',
    subEn: 'Warp YAML terminal theme for ~/.warp/themes/',
    subZh: 'Warp YAML 终端配色（放入 ~/.warp/themes/）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'warp', 'terminal', 'ansi', 'yaml', 'yml', 'shell', '导出', '配色', '终端'],
  },
  {
    id: 'action-export-base16',
    format: 'base16',
    icon: 'code',
    badge: 'YAML',
    titleEn: 'Export Colors: Base16 YAML',
    titleZh: '导出配色：Base16 YAML',
    subEn: 'Universal Base16 YAML scheme (base00–base0F) for tinted-theming & editors',
    subZh: '通用 Base16 YAML 色板（base00–base0F，兼容 tinted-theming 与多款编辑器）',
    keywords: ['export', 'colors', 'color', 'native', 'theme', 'base16-yaml', 'base16 yaml', 'yaml', 'yml', 'scheme', 'tinted', 'tinted-theming', 'neovim', 'helix', 'tmux', '导出', '配色', '通用'],
  },
]);

/**
 * Build Command Palette quick actions that jump straight to each of the
 * 12 native ecosystem export formats inside Studio's Export Colors dialog.
 */
export function buildNativeExportPaletteItems({ lang = 'en', onSelect } = {}) {
  const zh = lang === 'zh';
  return NATIVE_EXPORT_SHORTCUTS.map(entry => ({
    id: entry.id,
    group: 'actions',
    icon: entry.icon,
    title: zh ? entry.titleZh : entry.titleEn,
    subtitle: zh ? entry.subZh : entry.subEn,
    keywords: entry.keywords,
    badge: entry.badge,
    badgeTone: 'muted',
    keepFocusAfter: true,
    run: () => onSelect?.(entry.format),
  }));
}

export const MIXER_PALETTE_SHORTCUTS = Object.freeze([
  {
    id: 'action-theme-mixer',
    tab: 'blend',
    icon: 'mixer',
    badgeEn: 'Mixer',
    badgeZh: '混搭',
    titleEn: 'Mix / Blend two themes',
    titleZh: '主题混搭 · 混搭两个主题',
    subEn: 'Combine surface, backdrop, typing FX, ornaments & mascot from any two themes',
    subZh: '按图层独立混搭任意两套主题的材质、背景、打字特效、装饰与看板娘',
    keywords: ['mix', 'mixer', 'blend', 'combine', 'merge', 'layer', 'layers', 'theme', 'studio', '混搭', '混合', '主题混搭', '图层', '拼装'],
  },
  {
    id: 'action-recipe-diff',
    tab: 'diff',
    icon: 'diff',
    badgeEn: 'Diff',
    badgeZh: '对比',
    titleEn: 'Inspect recipe diff',
    titleZh: '查看配方差异 (Visual Diff)',
    subEn: 'Compare current draft vs base preset or any theme, copy Markdown & revert layers',
    subZh: '对比当前草稿与基础预设或任意主题的变更，复制 Markdown 或按图层还原',
    keywords: ['diff', 'compare', 'changes', 'inspect', 'revert', 'markdown', 'recipe', 'delta', '对比', '差异', '配方差异', '变更', '还原'],
  },
]);

/**
 * Build Command Palette quick actions that launch Studio's Theme Mixer
 * (Tab 1: Theme Blender) or Visual Recipe Diff (Tab 2: Recipe Diff).
 */
export function buildMixerPaletteItems({ lang = 'en', onOpen } = {}) {
  const zh = lang === 'zh';
  return MIXER_PALETTE_SHORTCUTS.map(entry => ({
    id: entry.id,
    group: 'actions',
    icon: entry.icon,
    title: zh ? entry.titleZh : entry.titleEn,
    subtitle: zh ? entry.subZh : entry.subEn,
    keywords: entry.keywords,
    badge: zh ? entry.badgeZh : entry.badgeEn,
    badgeTone: 'muted',
    keepFocusAfter: true,
    run: () => onOpen?.(entry.tab),
  }));
}

export const IMPORT_IDE_PALETTE_SHORTCUTS = Object.freeze([
  {
    id: 'action-import-ide',
    icon: 'upload',
    badgeEn: 'Import',
    badgeZh: '导入',
    titleEn: 'Import IDE / Terminal theme (7 formats)',
    titleZh: '导入编辑器 / 终端主题 (7 种格式)',
    subEn: 'Drop or paste VS Code, Zed, Base16, CSS / Tailwind, Ghostty, Kitty, or Alacritty for 1-click WCAG conversion',
    subZh: '拖入或粘贴 VS Code、Zed、Base16、CSS / Tailwind、Ghostty、Kitty 或 Alacritty 主题，一键转换为 WCAG 合规主题',
    keywords: [
      'import', 'ide', 'editor', 'terminal', 'shell', 'theme', 'vscode', 'vs code', 'cursor', 'zed',
      'base16', 'base24', 'yml', 'jsonc', 'css', 'css-vars', 'tailwind', '@theme',
      'ghostty', 'kitty', 'alacritty', 'toml', 'conf', 'paste', 'drop',
      '导入', '编辑器', '终端', '主题', '导入主题', '导入编辑器', '导入编辑器主题', '导入终端', '粘贴', '拖放',
    ],
  },
]);

/**
 * Build Command Palette quick action that launches Studio's IDE / Terminal Theme Importer modal.
 */
export function buildImportIdePaletteItems({ lang = 'en', onOpen } = {}) {
  const zh = lang === 'zh';
  return IMPORT_IDE_PALETTE_SHORTCUTS.map(entry => ({
    id: entry.id,
    group: 'actions',
    icon: entry.icon,
    title: zh ? entry.titleZh : entry.titleEn,
    subtitle: zh ? entry.subZh : entry.subEn,
    keywords: entry.keywords,
    badge: zh ? entry.badgeZh : entry.badgeEn,
    badgeTone: 'muted',
    keepFocusAfter: true,
    run: () => onOpen?.(),
  }));
}

export const SHORTCUTS_PALETTE_SHORTCUTS = Object.freeze([
  {
    id: 'action-shortcuts-help',
    icon: 'keyboard',
    shortcut: '?',
    titleEn: 'Keyboard shortcuts',
    titleZh: '快捷键一览',
    subEn: 'View all Studio keyboard shortcuts, compare keys & quick-edit triggers',
    subZh: '查看工作台全部键盘快捷键、按住对比与气泡原地微调提示',
    keywords: [
      'shortcuts', 'keyboard', 'hotkeys', 'keybindings', 'cheat', 'cheatsheet', 'help', '?',
      '快捷键', '快捷键一览', '键盘', '速查表', '帮助',
    ],
  },
]);

/**
 * Build Command Palette quick action that launches Studio's `?` Keyboard Shortcuts modal.
 */
export function buildShortcutsPaletteItems({ lang = 'en', onOpen } = {}) {
  const zh = lang === 'zh';
  return SHORTCUTS_PALETTE_SHORTCUTS.map(entry => ({
    id: entry.id,
    group: 'actions',
    icon: entry.icon,
    title: zh ? entry.titleZh : entry.titleEn,
    subtitle: zh ? entry.subZh : entry.subEn,
    keywords: entry.keywords,
    shortcut: entry.shortcut,
    keepFocusAfter: true,
    run: () => onOpen?.(),
  }));
}

export const README_BADGE_PALETTE_SHORTCUTS = Object.freeze([
  {
    id: 'action-copy-readme-badge',
    icon: 'badge',
    badge: 'MD',
    titleEn: 'Copy GitHub README Badge (Markdown)',
    titleZh: '复制 GitHub README 徽章 (Markdown)',
    subEn: 'Shields.io badge + direct Online Studio #r=v1. interactive link',
    subZh: '生成 Shields.io 徽章 + 在线工作台 #r=v1. 实时试玩链接',
    keywords: [
      'readme', 'badge', 'markdown', 'github', 'shields', 'md', 'pr', 'snippet',
      '徽章', '自述', '标记', 'markdown',
    ],
  },
]);

/**
 * Build Command Palette quick action that copies the GitHub README badge Markdown snippet.
 */
export function buildReadmeBadgePaletteItems({ lang = 'en', onCopy } = {}) {
  const zh = lang === 'zh';
  return README_BADGE_PALETTE_SHORTCUTS.map(entry => ({
    id: entry.id,
    group: 'actions',
    icon: entry.icon,
    title: zh ? entry.titleZh : entry.titleEn,
    subtitle: zh ? entry.subZh : entry.subEn,
    keywords: entry.keywords,
    badge: entry.badge,
    badgeTone: 'muted',
    run: () => onCopy?.(),
  }));
}

export const DUAL_PREVIEW_PALETTE_SHORTCUTS = Object.freeze([
  {
    id: 'action-dual-preview',
    icon: 'dual',
    titleEn: 'Toggle Dark + Light dual preview',
    titleZh: '切换深浅同屏预览',
    subEn: 'Show Dark and Light modes side-by-side with live WCAG contrast audit',
    subZh: '同屏并排预览深色与浅色外观，实时校验双模式 WCAG 对比度',
    keywords: [
      'dual', 'split', 'side by side', 'side-by-side', 'both', 'dark', 'light', 'dark + light',
      'preview', 'contrast', 'wcag', 'companion', 'mode',
      '双栏', '同屏', '深浅', '深浅同屏', '同屏预览', '明暗', '双模式', '并排', '预览', '双屏',
    ],
  },
]);

/**
 * Build Command Palette quick action that toggles Studio's side-by-side Dark + Light dual preview.
 */
export function buildDualPreviewPaletteItems({ lang = 'en', active = false, onToggle } = {}) {
  const zh = lang === 'zh';
  return DUAL_PREVIEW_PALETTE_SHORTCUTS.map(entry => ({
    id: entry.id,
    group: 'actions',
    icon: entry.icon,
    title: zh ? entry.titleZh : entry.titleEn,
    subtitle: zh ? entry.subZh : entry.subEn,
    keywords: entry.keywords,
    badge: active ? (zh ? '已开启' : 'On') : (zh ? '深+浅' : 'Dark + Light'),
    badgeTone: active ? 'active' : 'muted',
    run: () => onToggle?.(),
  }));
}

export const VISION_SIM_PALETTE_SHORTCUTS = Object.freeze([
  {
    id: 'action-vision-protanopia',
    mode: 'protanopia',
    icon: 'eye',
    badgeEn: 'CVD',
    badgeZh: '红色盲',
    titleEn: 'Vision simulation: Protanopia',
    titleZh: '视觉模拟：红色盲 (Protanopia)',
    subEn: 'Simulate red-blind (L-cone) color vision in Live Preview',
    subZh: '在实时预览中模拟红色盲（L 视锥缺失）色觉效果',
    keywords: [
      'vision', 'vision simulation: protanopia', 'cvd', 'colorblind', 'color blind', 'a11y', 'accessibility',
      'simulate', 'protanopia', 'red-blind', 'red green',
      '色盲', '色觉', '视觉模拟', '红色盲', '无障碍',
    ],
  },
  {
    id: 'action-vision-deuteranopia',
    mode: 'deuteranopia',
    icon: 'eye',
    badgeEn: 'CVD',
    badgeZh: '绿色盲',
    titleEn: 'Vision simulation: Deuteranopia',
    titleZh: '视觉模拟：绿色盲 (Deuteranopia)',
    subEn: 'Simulate green-blind (M-cone) color vision in Live Preview',
    subZh: '在实时预览中模拟绿色盲（M 视锥缺失）色觉效果',
    keywords: [
      'vision', 'vision simulation: deuteranopia', 'cvd', 'colorblind', 'color blind', 'a11y', 'accessibility',
      'simulate', 'deuteranopia', 'green-blind', 'red green',
      '色盲', '色觉', '视觉模拟', '绿色盲', '无障碍',
    ],
  },
  {
    id: 'action-vision-tritanopia',
    mode: 'tritanopia',
    icon: 'eye',
    badgeEn: 'CVD',
    badgeZh: '蓝色盲',
    titleEn: 'Vision simulation: Tritanopia',
    titleZh: '视觉模拟：蓝色盲 (Tritanopia)',
    subEn: 'Simulate blue-blind (S-cone) color vision in Live Preview',
    subZh: '在实时预览中模拟蓝色盲（S 视锥缺失）色觉效果',
    keywords: [
      'vision', 'vision simulation: tritanopia', 'cvd', 'colorblind', 'color blind', 'a11y', 'accessibility',
      'simulate', 'tritanopia', 'blue-blind', 'blue yellow',
      '色盲', '色觉', '视觉模拟', '蓝色盲', '无障碍',
    ],
  },
  {
    id: 'action-vision-achromatopsia',
    mode: 'achromatopsia',
    icon: 'eye',
    badgeEn: 'Gray',
    badgeZh: '全色盲',
    titleEn: 'Vision simulation: Grayscale (Achromatopsia)',
    titleZh: '视觉模拟：全色盲 / 灰度 (Achromatopsia)',
    subEn: 'Simulate Rec.709 luminance-only monochrome vision in Live Preview',
    subZh: '在实时预览中模拟全色盲纯灰度亮度视觉效果',
    keywords: [
      'vision', 'vision simulation: grayscale', 'cvd', 'colorblind', 'color blind', 'a11y', 'accessibility',
      'simulate', 'achromatopsia', 'grayscale', 'greyscale', 'monochrome', 'luminance',
      '色盲', '色觉', '视觉模拟', '全色盲', '灰度', '黑白', '无障碍',
    ],
  },
  {
    id: 'action-vision-reset',
    mode: 'none',
    icon: 'reset',
    badgeEn: 'Reset',
    badgeZh: '恢复',
    titleEn: 'Vision simulation: Reset',
    titleZh: '视觉模拟：恢复正常视觉 (Reset)',
    subEn: 'Turn off color-vision deficiency filter and restore normal colors',
    subZh: '关闭色觉障碍模拟滤镜，恢复正常色彩预览',
    keywords: [
      'vision', 'vision simulation: reset', 'cvd', 'colorblind', 'color blind', 'a11y', 'accessibility',
      'reset', 'normal', 'off', 'clear', 'disable',
      '色盲', '色觉', '视觉模拟', '恢复', '正常', '关闭', '重置', '无障碍',
    ],
  },
]);

/**
 * Build Command Palette quick actions for Studio's Live Color-Vision Deficiency (CVD) Simulator.
 */
export function buildVisionSimPaletteItems({ lang = 'en', activeMode = 'none', onSelect } = {}) {
  const zh = lang === 'zh';
  return VISION_SIM_PALETTE_SHORTCUTS.map(entry => {
    const isActive = entry.mode !== 'none' && entry.mode === activeMode;
    const isNormal = entry.mode === 'none' && activeMode === 'none';
    return {
      id: entry.id,
      group: 'actions',
      icon: entry.icon,
      title: zh ? entry.titleZh : entry.titleEn,
      subtitle: zh ? entry.subZh : entry.subEn,
      keywords: entry.keywords,
      active: isActive,
      badge: isActive
        ? undefined
        : isNormal
          ? (zh ? '正常' : 'Normal')
          : (zh ? entry.badgeZh : entry.badgeEn),
      badgeTone: isNormal ? 'active' : 'muted',
      run: () => onSelect?.(entry.mode),
    };
  });
}

export const HARMONY_LAB_PALETTE_SHORTCUTS = Object.freeze([
  {
    id: 'action-harmony-lab',
    icon: 'harmony',
    badgeEn: 'OKLCH',
    badgeZh: 'OKLCH',
    titleEn: 'Seed Color Harmony Lab',
    titleZh: 'OKLCH 种子配色实验室',
    subEn: 'Generate 6 WCAG AA/AAA OKLCH color harmonies across Dark & Light from any single hex seed',
    subZh: '任选单个十六进制种子色，一键生成 6 种 WCAG AA/AAA 深浅双模式 OKLCH 和谐配色',
    keywords: [
      'seed', 'harmony', 'oklch', 'palette', 'generator', 'brand', 'color', 'scheme',
      'analogous', 'complementary', 'triadic', 'split-complementary', 'monochrome', 'tetradic',
      '种子', '配色', '生成', '种子色', '和谐配色', '配色实验室', '色板', '品牌色',
    ],
  },
]);

/**
 * Build Command Palette quick action that opens Studio's OKLCH Seed Color Harmony Lab.
 */
export function buildHarmonyLabPaletteItems({ lang = 'en', onOpen } = {}) {
  const zh = lang === 'zh';
  return HARMONY_LAB_PALETTE_SHORTCUTS.map(entry => ({
    id: entry.id,
    group: 'actions',
    icon: entry.icon,
    title: zh ? entry.titleZh : entry.titleEn,
    subtitle: zh ? entry.subZh : entry.subEn,
    keywords: entry.keywords,
    badge: zh ? entry.badgeZh : entry.badgeEn,
    badgeTone: 'muted',
    keepFocusAfter: true,
    run: () => onOpen?.(),
  }));
}

function createIcon(name, cls = 'ab-cmdk-row-icon') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', cls);
  for (const d of ICON_PATHS[name] || ICON_PATHS.sparkle) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

export function isApplePlatform() {
  if (typeof navigator === 'undefined') return false;
  const platform = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

function scoreTokenAgainstField(token, rawField) {
  if (!rawField) return 0;
  const field = String(rawField).toLowerCase();
  if (!field) return 0;
  if (field === token) return 120;
  if (field.startsWith(token)) return 96;

  const idx = field.indexOf(token);
  if (idx > 0) {
    const prev = field[idx - 1];
    if (/[\s\-_·./:()[\]：→、（）]/.test(prev)) return 82;
    return 66;
  }

  // Ordered subsequence fuzzy match (only for tokens of 2+ characters to avoid noisy 1-char hits)
  if (token.length < 2) return 0;
  let ti = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  let wordStarts = 0;
  let firstMatch = -1;
  let lastMatch = -1;
  for (let fi = 0; fi < field.length && ti < token.length; fi++) {
    if (field[fi] === token[ti]) {
      if (firstMatch === -1) firstMatch = fi;
      if (fi === 0 || /[\s\-_·./]/.test(field[fi - 1])) wordStarts++;
      consecutive = lastMatch === fi - 1 ? consecutive + 1 : 1;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
      lastMatch = fi;
      ti++;
    }
  }
  if (ti < token.length) return 0;
  const span = lastMatch - firstMatch + 1;
  if (span > token.length * 4 + 4) return 0;
  return Math.max(12, 26 + maxConsecutive * 6 + wordStarts * 5 - Math.floor((span - token.length) * 1.2));
}

/**
 * Multi-token bilingual fuzzy match scorer.
 * Every whitespace-separated query token must match at least one searchable field.
 */
export function fuzzyMatchScore(query, fields) {
  const normalized = String(query || '').trim().toLowerCase();
  if (!normalized) return 1;
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (!tokens.length) return 1;
  const list = Array.isArray(fields) ? fields.filter(Boolean) : [fields].filter(Boolean);
  if (!list.length) return 0;

  let total = 0;
  for (const token of tokens) {
    let best = 0;
    let titleMatch = false;
    for (let i = 0; i < list.length; i++) {
      const score = scoreTokenAgainstField(token, list[i]);
      if (score > 0) {
        if (i === 0 && score >= 82) titleMatch = true;
        // Slightly prioritize primary title (index 0) over tags/descriptions
        const weighted = score + (i === 0 ? 14 : i === 1 ? 7 : 0);
        if (weighted > best) best = weighted;
      }
    }
    if (best === 0) return 0;
    if (titleMatch) best += 8;
    total += best;
  }
  return total;
}

/**
 * Filter and rank palette items for a search query.
 */
export function filterPaletteItems(items, query) {
  const normalized = String(query || '').trim();
  if (!normalized) return items.map((item, order) => ({ item, score: 1, order }));
  const scored = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const fields = [item.title, item.subtitle, ...(item.keywords || [])];
    const score = fuzzyMatchScore(normalized, fields);
    if (score > 0) scored.push({ item, score: score + (item.priority || 0), order: i });
  }
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored;
}

function buildSwatch(colors) {
  const swatch = document.createElement('span');
  swatch.className = 'ab-cmdk-swatch';
  swatch.setAttribute('aria-hidden', 'true');
  const props = ['--cmdk-sw-ground', '--cmdk-sw-user', '--cmdk-sw-edge', '--cmdk-sw-reply'];
  for (let i = 0; i < props.length; i++) {
    if (colors[i]) swatch.style.setProperty(props[i], colors[i]);
  }
  return swatch;
}

/**
 * Mount the universal ⌘K / Ctrl+K Command Palette onto Studio or Theme Market.
 */
export function mountCommandPalette({
  trigger = null,
  getLang = () => 'en',
  getItems = () => [],
} = {}) {
  const apple = isApplePlatform();
  const shortcutLabel = apple ? '⌘K' : 'Ctrl K';
  const triggers = (Array.isArray(trigger) ? trigger : [trigger]).filter(Boolean);

  for (const btn of triggers) {
    const kbd = btn.querySelector('.ab-cmdk-kbd');
    if (kbd) kbd.textContent = shortcutLabel;
  }

  // Build native top-layer modal <dialog>
  const dialog = document.createElement('dialog');
  dialog.id = 'ab-cmdk-dialog';
  dialog.className = 'ab-cmdk-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'ab-cmdk-title');

  const panel = document.createElement('div');
  panel.className = 'ab-cmdk-panel';

  const heading = document.createElement('h2');
  heading.id = 'ab-cmdk-title';
  heading.className = 'ab-cmdk-sr';

  const header = document.createElement('div');
  header.className = 'ab-cmdk-header';
  const searchIcon = createIcon('search', 'ab-cmdk-search-icon');

  const input = document.createElement('input');
  input.id = 'ab-cmdk-input';
  input.className = 'ab-cmdk-input';
  input.type = 'search';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-controls', 'ab-cmdk-list');

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.id = 'ab-cmdk-clear';
  clearBtn.className = 'ab-cmdk-clear';
  clearBtn.textContent = '×';
  clearBtn.hidden = true;

  const escBtn = document.createElement('button');
  escBtn.type = 'button';
  escBtn.id = 'ab-cmdk-close';
  escBtn.className = 'ab-cmdk-esc';

  header.append(searchIcon, input, clearBtn, escBtn);

  const list = document.createElement('div');
  list.id = 'ab-cmdk-list';
  list.className = 'ab-cmdk-list';
  list.setAttribute('role', 'listbox');

  const empty = document.createElement('div');
  empty.id = 'ab-cmdk-empty';
  empty.className = 'ab-cmdk-empty';
  empty.hidden = true;
  const emptyTitle = document.createElement('p');
  emptyTitle.className = 'ab-cmdk-empty-title';
  const emptyHint = document.createElement('p');
  emptyHint.className = 'ab-cmdk-empty-hint';
  empty.append(emptyTitle, emptyHint);

  const footer = document.createElement('div');
  footer.className = 'ab-cmdk-footer';
  const hints = document.createElement('div');
  hints.className = 'ab-cmdk-hints';

  const makeHint = keyText => {
    const span = document.createElement('span');
    span.className = 'ab-cmdk-hint-item';
    const kbd = document.createElement('kbd');
    kbd.textContent = keyText;
    const label = document.createElement('span');
    span.append(kbd, label);
    return { span, label };
  };
  const hNav = makeHint('↑↓');
  const hSel = makeHint('↵');
  const hClose = makeHint('Esc');
  hints.append(hNav.span, hSel.span, hClose.span);

  const status = document.createElement('span');
  status.id = 'ab-cmdk-status';
  status.className = 'ab-cmdk-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  footer.append(hints, status);
  panel.append(heading, header, list, empty, footer);
  dialog.append(panel);
  document.body.append(dialog);

  let allItems = [];
  let visible = [];
  let activeIndex = -1;
  let optionNodes = [];
  let previousFocus = null;
  let lastPointer = { x: -1, y: -1 };

  const copy = () => COPY[getLang() === 'zh' ? 'zh' : 'en'];

  function applyCopy() {
    const t = copy();
    const themeCount = allItems.filter(item => item.group === 'themes').length || THEME_PAGES.length;
    const placeholderText = t.placeholder(themeCount);
    heading.textContent = t.dialogTitle;
    input.placeholder = placeholderText;
    input.setAttribute('aria-label', placeholderText);
    clearBtn.setAttribute('aria-label', t.clear);
    clearBtn.title = t.clear;
    escBtn.textContent = t.esc;
    escBtn.setAttribute('aria-label', t.close);
    escBtn.title = t.close;
    emptyTitle.textContent = t.emptyTitle;
    emptyHint.textContent = t.emptyHint;
    hNav.label.textContent = t.navHint;
    hSel.label.textContent = t.selectHint;
    hClose.label.textContent = t.closeHint;
  }

  function setActiveIndex(nextIndex, scroll = true) {
    if (!optionNodes.length) {
      activeIndex = -1;
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const bounded = Math.max(0, Math.min(optionNodes.length - 1, nextIndex));
    activeIndex = bounded;
    for (let i = 0; i < optionNodes.length; i++) {
      optionNodes[i].setAttribute('aria-selected', String(i === activeIndex));
    }
    const activeNode = optionNodes[activeIndex];
    input.setAttribute('aria-activedescendant', activeNode.id);
    if (scroll) activeNode.scrollIntoView({ block: 'nearest' });
  }

  function findNextEnabled(start, delta) {
    const len = visible.length;
    if (!len) return -1;
    let idx = start;
    for (let step = 0; step < len; step++) {
      idx = (idx + delta + len) % len;
      if (!visible[idx].item.disabled) return idx;
    }
    return Math.max(0, Math.min(len - 1, start));
  }

  function renderOption(entry, flatIndex) {
    const { item } = entry;
    const t = copy();
    const row = document.createElement('button');
    row.type = 'button';
    row.id = 'ab-cmdk-opt-' + flatIndex;
    row.className = 'ab-cmdk-item';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    row.dataset.cmdkId = item.id;
    row.dataset.cmdkGroup = item.group || 'actions';
    row.tabIndex = -1;
    if (item.disabled) {
      row.setAttribute('aria-disabled', 'true');
    }

    const lead = item.swatch ? buildSwatch(item.swatch) : createIcon(item.icon || 'sparkle');
    const body = document.createElement('span');
    body.className = 'ab-cmdk-item-body';
    const titleEl = document.createElement('span');
    titleEl.className = 'ab-cmdk-item-title';
    titleEl.textContent = item.title;
    body.append(titleEl);
    if (item.subtitle) {
      const subEl = document.createElement('span');
      subEl.className = 'ab-cmdk-item-sub';
      subEl.textContent = item.subtitle;
      body.append(subEl);
    }

    const trail = document.createElement('span');
    trail.className = 'ab-cmdk-item-trail';
    if (item.active) {
      const pill = document.createElement('span');
      pill.className = 'ab-cmdk-badge';
      pill.dataset.tone = 'active';
      pill.textContent = t.activeBadge;
      trail.append(pill);
    } else if (item.badge) {
      const pill = document.createElement('span');
      pill.className = 'ab-cmdk-badge';
      pill.dataset.tone = item.badgeTone || 'muted';
      pill.textContent = item.badge;
      trail.append(pill);
    }
    if (item.shortcut) {
      const kbd = document.createElement('kbd');
      kbd.className = 'ab-cmdk-row-kbd';
      kbd.textContent = item.shortcut;
      trail.append(kbd);
    }

    row.append(lead, body, trail);

    row.addEventListener('pointermove', event => {
      if (event.clientX === lastPointer.x && event.clientY === lastPointer.y) return;
      lastPointer = { x: event.clientX, y: event.clientY };
      if (!item.disabled && activeIndex !== flatIndex) setActiveIndex(flatIndex, false);
    });
    row.addEventListener('click', event => {
      event.preventDefault();
      if (item.disabled) return;
      setActiveIndex(flatIndex, false);
      executeActive(event);
    });
    return row;
  }

  function renderResults() {
    const t = copy();
    const query = input.value;
    clearBtn.hidden = !query;
    const filtered = filterPaletteItems(allItems, query);
    const hasQuery = Boolean(query.trim());

    list.replaceChildren();
    optionNodes = [];
    visible = [];

    if (!filtered.length) {
      list.hidden = true;
      empty.hidden = false;
      status.textContent = t.count(0);
      setActiveIndex(-1, false);
      return;
    }

    list.hidden = false;
    empty.hidden = true;

    const appendGroup = (label, entries) => {
      if (!entries.length) return;
      const headingEl = document.createElement('div');
      headingEl.className = 'ab-cmdk-group';
      headingEl.setAttribute('aria-hidden', 'true');
      headingEl.textContent = label;
      list.append(headingEl);
      for (const entry of entries) {
        const idx = visible.length;
        visible.push(entry);
        const node = renderOption(entry, idx);
        optionNodes.push(node);
        list.append(node);
      }
    };

    if (!hasQuery) {
      const actions = filtered.filter(e => e.item.group !== 'themes');
      const themes = filtered.filter(e => e.item.group === 'themes');
      appendGroup(t.groupActions, actions);
      appendGroup(`${t.groupThemes} · ${themes.length}`, themes);
    } else {
      const actions = filtered.filter(e => e.item.group !== 'themes');
      const themes = filtered.filter(e => e.item.group === 'themes');
      // Place whichever group has the top-ranked match first for natural Raycast feel
      if (filtered[0]?.item.group === 'themes') {
        appendGroup(`${t.groupThemes} · ${themes.length}`, themes);
        appendGroup(t.groupActions, actions);
      } else {
        appendGroup(t.groupActions, actions);
        appendGroup(`${t.groupThemes} · ${themes.length}`, themes);
      }
    }

    status.textContent = t.count(visible.length);
    const firstEnabled = visible.findIndex(entry => !entry.item.disabled);
    setActiveIndex(firstEnabled >= 0 ? firstEnabled : 0, false);
  }

  function executeActive(event) {
    const entry = visible[activeIndex];
    if (!entry || entry.item.disabled) return;
    const { item } = entry;
    close({ restoreFocus: !item.keepFocusAfter });
    Promise.resolve(item.run?.(event)).catch(() => {});
  }

  function isOpen() {
    return dialog.open;
  }

  function open() {
    if (dialog.open) return;
    const other = document.querySelector('dialog[open]');
    if (other && other !== dialog) return;
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    allItems = getItems() || [];
    applyCopy();
    input.value = '';
    renderResults();
    dialog.showModal();
    input.focus({ preventScroll: true });
    list.scrollTop = 0;
  }

  function close({ restoreFocus = true } = {}) {
    if (!dialog.open) return;
    dialog.close();
    const target = previousFocus;
    previousFocus = null;
    if (restoreFocus && target?.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  input.addEventListener('input', renderResults);

  clearBtn.addEventListener('click', () => {
    input.value = '';
    renderResults();
    input.focus();
  });

  escBtn.addEventListener('click', () => close());

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });

  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });

  const onGlobalKeydown = event => {
    if (event.isComposing) return;
    if (dialog.open) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const next = findNextEnabled(activeIndex, 1);
        if (next >= 0) setActiveIndex(next, true);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        const prev = findNextEnabled(activeIndex === -1 ? 0 : activeIndex, -1);
        if (prev >= 0) setActiveIndex(prev, true);
        return;
      }
      if (event.key === 'Enter') {
        if (document.activeElement === clearBtn || document.activeElement === escBtn) return;
        event.preventDefault();
        executeActive(event);
        return;
      }
    }
    const mod = (event.metaKey && !event.ctrlKey) || (event.ctrlKey && !event.metaKey);
    if (!mod || event.altKey || event.shiftKey) return;
    if (event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    if (dialog.open) close();
    else open();
  };

  // Capture phase ensures Escape closes only the palette and Cmd/Ctrl+K works reliably everywhere.
  document.addEventListener('keydown', onGlobalKeydown, true);

  const onTriggerClick = event => {
    event.preventDefault();
    open();
  };
  for (const btn of triggers) btn.addEventListener('click', onTriggerClick);

  applyCopy();

  return {
    open,
    close,
    isOpen,
    setLang: () => {
      if (dialog.open) {
        allItems = getItems() || [];
        applyCopy();
        renderResults();
      } else {
        applyCopy();
      }
    },
    destroy: () => {
      document.removeEventListener('keydown', onGlobalKeydown, true);
      for (const btn of triggers) btn.removeEventListener('click', onTriggerClick);
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}

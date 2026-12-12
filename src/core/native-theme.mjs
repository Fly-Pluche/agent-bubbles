import { normalizeRecipe } from './recipe.mjs';
import { matchModel } from '../modules/mascot/matcher.mjs';

// Supported export targets (exposed via exportNativeTheme.formats).
const NATIVE_THEME_FORMATS = Object.freeze([
  'codex',
  'opencode',
  'vscode',
  'zed',
  'css-vars',
  'tailwind',
]);

const FLAGSHIP_PALETTES = new Set([
  'starship',
  'whale-fall',
  'tokyo-rain',
  'kyoto-autumn',
  'firefly-forest',
  'liquid-glass',
]);

const SHAPE_RADII = Object.freeze({
  rounded: 18,
  pill: 32,
  sharp: 7,
  pixel: 0,
  paper: 12,
});

const FORBIDDEN_SLUGS = new Set(['__proto__', 'constructor', 'prototype']);

// Opaque counterparts of the translucent chat materials, plus an accent when
// there is no active model. A native theme has one global palette.
const materials = {
  starship: ['#f2f2ff', '#141932', '#a697ff'],
  'whale-fall': ['#effbff', '#062c40', '#46cadd'],
  'tokyo-rain': ['#fff2fa', '#231830', '#ff75b8'],
  'kyoto-autumn': ['#fff7e9', '#30211a', '#bc4527'],
  'firefly-forest': ['#f5fbeb', '#0c2927', '#bcdc67'],
  'liquid-glass': ['#f2f6ff', '#192337', '#6f8aff'],
  default: ['#ffffff', '#171b27', '#4674dd'],
  frost: ['#f3faff', '#142236', '#5da6e3'],
  'pastel-velvet': ['#faf7ff', '#1c1e2c', '#a58cf5'],
  sakura: ['#fffbf5', '#2a2029', '#e49bb4'],
  pixel: ['#fbf7ec', '#151c33', '#68be75'],
  cyber: ['#f9fbfe', '#0e141f', '#8364fc'],
  journal: ['#fcf9f2', '#221f1c', '#b27e45'],
  custom: ['#ffffff', '#1c1f29', '#5b6cff'],
};

function rgb(hex) {
  const digits = hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1);
  return digits.match(/../g).map(value => parseInt(value, 16));
}

function hex6(hex) {
  const digits = hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1);
  return '#' + digits.toLowerCase();
}

function mix(a, b, amount) {
  const end = rgb(b);
  return '#' + rgb(a).map((v, i) => Math.round(v + (end[i] - v) * amount).toString(16).padStart(2, '0')).join('');
}

function luminance(color) {
  const [r, g, b] = rgb(color).map(value => {
    const x = value / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// Keep an exact user color when legible. Otherwise move it towards the ink.
function readable(color, surface, ink) {
  const bg = luminance(surface);
  for (let step = 0; step < 20; step++) {
    const hex = mix(color, ink, step / 20);
    const fg = luminance(hex);
    if ((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) >= 4.5) return hex;
  }
  return ink;
}

// Guarantee >= minRatio contrast against every surface in `surfaces`.
function readableOnAll(color, surfaces, targetInk, minRatio = 4.5) {
  const start = hex6(color);
  const ok = candidate => surfaces.every(bg => contrastRatio(candidate, bg) >= minRatio);
  if (ok(start)) return start;
  for (let step = 1; step <= 40; step++) {
    const candidate = mix(start, targetInk, step / 40);
    if (ok(candidate)) return candidate;
  }
  if (ok(targetInk)) return hex6(targetInk);
  const whiteMin = Math.min(...surfaces.map(bg => contrastRatio('#ffffff', bg)));
  const blackMin = Math.min(...surfaces.map(bg => contrastRatio('#000000', bg)));
  return whiteMin >= blackMin ? '#ffffff' : '#000000';
}

// Pick the higher-contrast ink (always >= 4.5:1 on any solid sRGB background).
function bestInkFor(surface, lightInk = '#ffffff', darkInk = '#10131b', minRatio = 4.5) {
  const light = hex6(lightInk);
  const dark = hex6(darkInk);
  const preferred = contrastRatio(light, surface) >= contrastRatio(dark, surface) ? light : dark;
  if (contrastRatio(preferred, surface) >= minRatio) return preferred;
  return contrastRatio('#ffffff', surface) >= contrastRatio('#000000', surface) ? '#ffffff' : '#000000';
}

function sanitizeSlug(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!cleaned || FORBIDDEN_SLUGS.has(cleaned)) return fallback;
  return cleaned;
}

// Strict character whitelist prevents CSS comment breakouts, selector/at-rule
// injection, and control characters in comments or theme labels.
function sanitizeDisplayName(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[^\p{L}\p{N} \-·&+.,]/gu, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

function titleFromSlug(slug) {
  return slug
    .split('-')
    .filter(Boolean)
    .map(word => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}

function palette({ surface, persona, mascot }, mode) {
  const dark = mode === 'dark';
  const [day, night, seed] = materials[surface.palette];
  const paper = dark ? night : day;
  const ink = mix(dark ? '#ffffff' : '#10131b', paper, 0.06);
  const model = persona !== 'auto' && matchModel(persona, mascot.modelBindings);
  let accent = seed;
  if (surface.colorSource === 'custom') accent = surface.accent;
  else if (surface.colorSource === 'neutral') accent = dark ? '#adb3be' : '#555e70';
  else if (model) accent = dark ? model.accentDark || model.accent : model.accent;
  return {
    paper, ink, accent: readable(accent, paper, ink),
    muted: readable(mix(ink, paper, 0.34), paper, ink),
    added: dark ? '#65e6ac' : '#00643f', removed: dark ? '#ff91a0' : '#a31638',
    warning: dark ? '#ffce82' : '#854300', info: dark ? '#88caff' : '#19579c',
    skill: dark ? '#c7afff' : '#743ca5',
  };
}

// Derive a consistent, WCAG 2.1 AA-verified surface & chat token ramp for
// IDE and CSS token targets from the normalized recipe and core palette.
function deriveDesignTokens(normalized, colors, mode) {
  const dark = mode === 'dark';
  const { paper, ink, accent, muted, added, removed, warning, info, skill } = colors;
  const lightCandidate = dark ? ink : '#ffffff';
  const darkCandidate = dark ? '#10131b' : ink;

  const canvas = dark ? mix(paper, '#000000', 0.22) : mix(paper, ink, 0.04);
  const chrome = dark ? mix(paper, '#000000', 0.11) : mix(paper, ink, 0.025);
  const editorBg = hex6(paper);
  const surface = dark ? mix(paper, ink, 0.06) : (paper === '#ffffff' ? mix(paper, ink, 0.025) : '#ffffff');
  const elevated = dark ? mix(paper, ink, 0.10) : mix(paper, '#ffffff', 0.72);
  const hoverBg = dark ? mix(paper, ink, 0.09) : mix(paper, ink, 0.06);
  const activeBg = dark ? mix(paper, ink, 0.14) : mix(paper, ink, 0.10);
  const border = dark ? mix(paper, ink, 0.22) : mix(paper, ink, 0.16);
  const borderSubtle = dark ? mix(paper, ink, 0.13) : mix(paper, ink, 0.09);

  const primarySurfaces = [canvas, chrome, editorBg, surface, elevated, hoverBg, activeBg];
  const primaryInk = readableOnAll(ink, primarySurfaces, bestInkFor(editorBg, '#ffffff', '#10131b'));
  const mutedInk = readableOnAll(muted, primarySurfaces, primaryInk);
  const accentSafe = readableOnAll(accent, primarySurfaces, primaryInk);
  const addedSafe = readableOnAll(added, [editorBg, surface, chrome], primaryInk);
  const removedSafe = readableOnAll(removed, [editorBg, surface, chrome], primaryInk);
  const warningSafe = readableOnAll(warning, [editorBg, surface, chrome], primaryInk);
  const infoSafe = readableOnAll(info, [editorBg, surface, chrome], primaryInk);
  const skillSafe = readableOnAll(skill, [editorBg, surface, chrome], primaryInk);

  const userConfig = { ...normalized.surface, ...normalized.surface.user };
  const userBg = userConfig.colorSource === 'custom'
    ? hex6(userConfig.accent)
    : mix(paper, accent, dark ? 0.24 : 0.18);
  const userInk = bestInkFor(userBg, lightCandidate, darkCandidate);

  const assistantBg = surface;
  const assistantInk = bestInkFor(assistantBg, lightCandidate, darkCandidate);

  const composerBg = elevated;
  const composerInk = bestInkFor(composerBg, lightCandidate, darkCandidate);

  const buttonBg = accentSafe;
  const buttonFg = bestInkFor(buttonBg, '#ffffff', '#10131b');
  const hoverShiftTarget = contrastRatio('#ffffff', buttonBg) >= contrastRatio('#000000', buttonBg)
    ? '#000000'
    : '#ffffff';
  let buttonHoverBg = mix(buttonBg, hoverShiftTarget, 0.12);
  if (contrastRatio(buttonFg, buttonHoverBg) < 4.5) {
    buttonHoverBg = mix(buttonBg, hoverShiftTarget, 0.06);
  }
  if (contrastRatio(buttonFg, buttonHoverBg) < 4.5) {
    buttonHoverBg = buttonBg;
  }

  const selectionBg = mix(paper, accent, dark ? 0.28 : 0.20);
  const selectionInk = bestInkFor(selectionBg, lightCandidate, darkCandidate);

  let chatRequestBg = mix(paper, accent, dark ? 0.16 : 0.10);
  if (contrastRatio(primaryInk, chatRequestBg) < 4.5) {
    chatRequestBg = mix(paper, accent, 0.08);
  }
  if (contrastRatio(primaryInk, chatRequestBg) < 4.5) {
    chatRequestBg = surface;
  }
  const chatRequestBorder = mix(paper, accent, dark ? 0.36 : 0.28);

  const slashBg = mix(paper, accent, dark ? 0.22 : 0.14);
  const slashFg = readableOnAll(accentSafe, [slashBg], bestInkFor(slashBg, '#ffffff', '#10131b'));

  const baseRadius = normalized.surface.radius ?? SHAPE_RADII[normalized.surface.shape] ?? 18;
  const composerRadius = normalized.surface.composer?.radius ?? baseRadius;
  const blur = normalized.surface.blur ?? 0;
  const opacity = normalized.surface.opacity ?? 1;

  return {
    canvas,
    chrome,
    editorBg,
    surface,
    elevated,
    hoverBg,
    activeBg,
    border,
    borderSubtle,
    primaryInk,
    mutedInk,
    accentRaw: hex6(accent),
    accentSafe,
    accentInk: buttonFg,
    userBg,
    userInk,
    assistantBg,
    assistantInk,
    composerBg,
    composerInk,
    buttonBg,
    buttonFg,
    buttonHoverBg,
    selectionBg,
    selectionInk,
    chatRequestBg,
    chatRequestBorder,
    slashBg,
    slashFg,
    addedSafe,
    removedSafe,
    warningSafe,
    infoSafe,
    skillSafe,
    radius: baseRadius,
    composerRadius,
    blur,
    opacity,
  };
}

function codexShare({ paper, ink, accent, added, removed, skill }, mode) {
  return 'codex-theme-v1:' + JSON.stringify({
    variant: mode,
    codeThemeId: 'codex-' + mode,
    theme: {
      accent, contrast: 65, fonts: { code: null, ui: null }, ink, opaqueWindows: true,
      semanticColors: { diffAdded: added, diffRemoved: removed, skill }, surface: paper,
    },
  });
}

// OpenCode V2 requires a complete base and nine steps for every named hue.
// A lower step always points toward the foreground, even in dark mode.
function scale(ink, color, paper) {
  return {
    100: ink, 200: mix(ink, color, 0.33), 300: mix(ink, color, 0.67), 400: color,
    500: mix(color, paper, 0.33), 600: mix(color, paper, 0.62), 700: mix(color, paper, 0.8),
    800: mix(color, paper, 0.92), 900: paper,
  };
}

function openCodeTheme({ paper, ink, accent, muted, added, removed, warning, info, skill }, mode) {
  const hue = {
    neutral: scale(ink, muted, paper), accent: scale(ink, accent, paper), interactive: '$hue.accent',
    green: scale(ink, added, paper), red: scale(ink, removed, paper), blue: scale(ink, info, paper),
    orange: scale(ink, warning, paper), purple: scale(ink, skill, paper),
  };
  const selection = mix(paper, accent, 0.22);
  const feedback = { error: removed, warning, success: added, info };
  const feedbackColors = background => Object.fromEntries(Object.entries(feedback)
    .map(([name, color]) => [name, { base: background ? paper : color }]));
  const base = {
    categorical: ['accent', 'green', 'orange', 'purple', 'blue', 'red'],
    text: {
      base: ink, muted, selection: ink,
      action: {
        primary: { base: ink, $selected: accent, $disabled: muted },
        secondary: { base: muted, $focused: ink }, destructive: { base: paper },
      },
      formfield: { base: ink, $focused: accent }, feedback: feedbackColors(false),
    },
    background: {
      base: paper, selection,
      raised: { base: hue.neutral[800], high: hue.neutral[700], max: hue.neutral[600] },
      action: {
        primary: { base: paper, $focused: selection, $hovered: hue.neutral[700] },
        secondary: { base: paper, $focused: selection }, destructive: { base: removed },
      },
      formfield: { base: paper }, feedback: feedbackColors(true),
    },
    border: { base: hue.neutral[500] }, scrollbar: { base: muted },
    diff: {
      text: { added, removed, context: ink, hunkHeader: accent },
      background: { added: hue.green[800], removed: hue.red[800], context: paper },
      highlight: { added: hue.green[300], removed: hue.red[300] },
      lineNumber: { text: ink, background: { added: hue.green[700], removed: hue.red[700] } },
    },
    syntax: {
      comment: muted, keyword: skill, function: accent, variable: ink, string: added,
      number: warning, type: info, operator: info, punctuation: ink,
    },
    markdown: {
      text: ink, heading: accent, link: info, linkText: accent, code: added, blockQuote: muted,
      emphasis: skill, strong: accent, horizontalRule: muted, listItem: info,
      listEnumeration: info, image: skill, imageText: accent, codeBlock: ink,
    },
  };
  return JSON.stringify({ $schema: 'https://opencode.ai/theme.json', base, [mode]: { hue } }, null, 2) + '\n';
}

function vsCodeTheme(tokens) {
  const colorCustomizations = {
    foreground: tokens.primaryInk,
    descriptionForeground: tokens.mutedInk,
    focusBorder: tokens.accentSafe,
    'editor.background': tokens.editorBg,
    'editor.foreground': tokens.primaryInk,
    'editorCursor.foreground': tokens.accentSafe,
    'editorLineNumber.foreground': tokens.mutedInk,
    'editorLineNumber.activeForeground': tokens.accentSafe,
    'editor.selectionBackground': tokens.selectionBg,
    'editor.lineHighlightBackground': tokens.surface,
    'sideBar.background': tokens.chrome,
    'sideBar.foreground': tokens.primaryInk,
    'sideBar.border': tokens.borderSubtle,
    'sideBarTitle.foreground': tokens.primaryInk,
    'activityBar.background': tokens.canvas,
    'activityBar.foreground': tokens.primaryInk,
    'activityBar.inactiveForeground': tokens.mutedInk,
    'activityBar.border': tokens.borderSubtle,
    'activityBarBadge.background': tokens.buttonBg,
    'activityBarBadge.foreground': tokens.buttonFg,
    'titleBar.activeBackground': tokens.canvas,
    'titleBar.activeForeground': tokens.primaryInk,
    'titleBar.border': tokens.borderSubtle,
    'statusBar.background': tokens.chrome,
    'statusBar.foreground': tokens.primaryInk,
    'statusBar.border': tokens.borderSubtle,
    'panel.background': tokens.chrome,
    'panel.border': tokens.borderSubtle,
    'panelTitle.activeForeground': tokens.primaryInk,
    'panelTitle.activeBorder': tokens.accentSafe,
    'panelTitle.inactiveForeground': tokens.mutedInk,
    'tab.activeBackground': tokens.editorBg,
    'tab.activeForeground': tokens.primaryInk,
    'tab.activeBorderTop': tokens.accentSafe,
    'tab.inactiveBackground': tokens.chrome,
    'tab.inactiveForeground': tokens.mutedInk,
    'editorGroupHeader.tabsBackground': tokens.chrome,
    'input.background': tokens.composerBg,
    'input.foreground': tokens.composerInk,
    'input.border': tokens.border,
    'input.placeholderForeground': tokens.mutedInk,
    'dropdown.background': tokens.elevated,
    'dropdown.foreground': tokens.composerInk,
    'dropdown.border': tokens.border,
    'button.background': tokens.buttonBg,
    'button.foreground': tokens.buttonFg,
    'button.hoverBackground': tokens.buttonHoverBg,
    'badge.background': tokens.buttonBg,
    'badge.foreground': tokens.buttonFg,
    'list.activeSelectionBackground': tokens.selectionBg,
    'list.activeSelectionForeground': tokens.selectionInk,
    'list.hoverBackground': tokens.hoverBg,
    'list.highlightForeground': tokens.accentSafe,
    'textLink.foreground': tokens.accentSafe,
    'textLink.activeForeground': tokens.infoSafe,
    'chat.requestBackground': tokens.chatRequestBg,
    'chat.requestBorder': tokens.chatRequestBorder,
    'chat.avatarBackground': tokens.buttonBg,
    'chat.avatarForeground': tokens.buttonFg,
    'chat.slashCommandBackground': tokens.slashBg,
    'chat.slashCommandForeground': tokens.slashFg,
    'terminal.background': tokens.editorBg,
    'terminal.foreground': tokens.primaryInk,
    'terminal.ansiGreen': tokens.addedSafe,
    'terminal.ansiRed': tokens.removedSafe,
    'terminal.ansiYellow': tokens.warningSafe,
    'terminal.ansiBlue': tokens.infoSafe,
    'terminal.ansiMagenta': tokens.skillSafe,
    'gitDecoration.addedResourceForeground': tokens.addedSafe,
    'gitDecoration.deletedResourceForeground': tokens.removedSafe,
    'gitDecoration.modifiedResourceForeground': tokens.warningSafe,
  };
  return JSON.stringify({ 'workbench.colorCustomizations': colorCustomizations }, null, 2) + '\n';
}

function zedTheme(tokens, mode, displayName) {
  const modeLabel = mode === 'dark' ? 'Dark' : 'Light';
  const familyName = `Agent Bubbles — ${displayName}`;
  const doc = {
    $schema: 'https://zed.dev/schema/themes/v0.2.0.json',
    name: familyName,
    author: 'Agent Bubbles',
    themes: [
      {
        name: `${familyName} ${modeLabel}`,
        appearance: mode,
        style: {
          background: tokens.canvas,
          'surface.background': tokens.surface,
          'elevated_surface.background': tokens.elevated,
          'editor.background': tokens.editorBg,
          'editor.foreground': tokens.primaryInk,
          'editor.gutter.background': tokens.editorBg,
          'editor.active_line.background': tokens.surface,
          'editor.line_number': tokens.mutedInk,
          'editor.active_line_number': tokens.accentSafe,
          'editor.highlighted_line.background': tokens.hoverBg,
          text: tokens.primaryInk,
          'text.muted': tokens.mutedInk,
          'text.placeholder': tokens.mutedInk,
          'text.disabled': tokens.mutedInk,
          'text.accent': tokens.accentSafe,
          icon: tokens.primaryInk,
          'icon.muted': tokens.mutedInk,
          'icon.accent': tokens.accentSafe,
          border: tokens.border,
          'border.variant': tokens.borderSubtle,
          'border.focused': tokens.accentSafe,
          'border.selected': tokens.accentSafe,
          accent: tokens.accentSafe,
          'element.background': tokens.surface,
          'element.hover': tokens.hoverBg,
          'element.active': tokens.activeBg,
          'element.selected': tokens.selectionBg,
          'ghost_element.hover': tokens.hoverBg,
          'ghost_element.selected': tokens.selectionBg,
          'title_bar.background': tokens.canvas,
          'toolbar.background': tokens.chrome,
          'tab_bar.background': tokens.chrome,
          'tab.active_background': tokens.editorBg,
          'tab.inactive_background': tokens.chrome,
          'status_bar.background': tokens.chrome,
          'panel.background': tokens.chrome,
          'panel.focused_border': tokens.accentSafe,
          'terminal.background': tokens.editorBg,
          'terminal.foreground': tokens.primaryInk,
          'terminal.ansi.green': tokens.addedSafe,
          'terminal.ansi.red': tokens.removedSafe,
          'terminal.ansi.yellow': tokens.warningSafe,
          'terminal.ansi.blue': tokens.infoSafe,
          'terminal.ansi.magenta': tokens.skillSafe,
          created: tokens.addedSafe,
          deleted: tokens.removedSafe,
          modified: tokens.warningSafe,
          conflict: tokens.removedSafe,
          error: tokens.removedSafe,
          warning: tokens.warningSafe,
          info: tokens.infoSafe,
          success: tokens.addedSafe,
          hint: tokens.mutedInk,
          players: [
            {
              cursor: tokens.accentSafe,
              background: tokens.accentSafe,
              selection: tokens.accentSafe + '3d',
            },
          ],
          syntax: {
            comment: { color: tokens.mutedInk, font_style: 'italic' },
            keyword: { color: tokens.skillSafe },
            function: { color: tokens.accentSafe },
            string: { color: tokens.addedSafe },
            number: { color: tokens.warningSafe },
            type: { color: tokens.infoSafe },
            variable: { color: tokens.primaryInk },
            operator: { color: tokens.infoSafe },
            punctuation: { color: tokens.primaryInk },
            property: { color: tokens.accentSafe },
            constant: { color: tokens.warningSafe },
          },
        },
      },
    ],
  };
  return JSON.stringify(doc, null, 2) + '\n';
}

function cssVarsTheme(tokens, mode, displayName, selector) {
  const lines = [
    `/* Agent Bubbles — ${displayName} (${mode}) · CSS Design Tokens */`,
    `${selector} {`,
    `  color-scheme: ${mode};`,
    `  --ab-canvas: ${tokens.canvas};`,
    `  --ab-surface: ${tokens.surface};`,
    `  --ab-surface-elevated: ${tokens.elevated};`,
    `  --ab-ink: ${tokens.primaryInk};`,
    `  --ab-muted: ${tokens.mutedInk};`,
    `  --ab-user-bg: ${tokens.userBg};`,
    `  --ab-user-ink: ${tokens.userInk};`,
    `  --ab-assistant-bg: ${tokens.assistantBg};`,
    `  --ab-assistant-ink: ${tokens.assistantInk};`,
    `  --ab-composer-bg: ${tokens.composerBg};`,
    `  --ab-composer-ink: ${tokens.composerInk};`,
    `  --ab-accent: ${tokens.accentSafe};`,
    `  --ab-accent-ink: ${tokens.accentInk};`,
    `  --ab-border: ${tokens.border};`,
    `  --ab-selection-bg: ${tokens.selectionBg};`,
    `  --ab-selection-ink: ${tokens.selectionInk};`,
    `  --ab-added: ${tokens.addedSafe};`,
    `  --ab-removed: ${tokens.removedSafe};`,
    `  --ab-warning: ${tokens.warningSafe};`,
    `  --ab-info: ${tokens.infoSafe};`,
    `  --ab-skill: ${tokens.skillSafe};`,
    `  --ab-radius: ${tokens.radius}px;`,
    `  --ab-composer-radius: ${tokens.composerRadius}px;`,
    `  --ab-blur: ${tokens.blur}px;`,
    `  --ab-opacity: ${tokens.opacity};`,
    '}',
  ];
  return lines.join('\n') + '\n';
}

function tailwindTheme(tokens, mode, displayName) {
  const lines = [
    `/* Agent Bubbles — ${displayName} (${mode}) · Tailwind CSS v4 @theme */`,
    '@theme {',
    `  --color-chat-canvas: ${tokens.canvas};`,
    `  --color-chat-surface: ${tokens.surface};`,
    `  --color-chat-elevated: ${tokens.elevated};`,
    `  --color-chat-ink: ${tokens.primaryInk};`,
    `  --color-chat-muted: ${tokens.mutedInk};`,
    `  --color-chat-user: ${tokens.userBg};`,
    `  --color-chat-user-ink: ${tokens.userInk};`,
    `  --color-chat-assistant: ${tokens.assistantBg};`,
    `  --color-chat-assistant-ink: ${tokens.assistantInk};`,
    `  --color-chat-composer: ${tokens.composerBg};`,
    `  --color-chat-composer-ink: ${tokens.composerInk};`,
    `  --color-chat-accent: ${tokens.accentSafe};`,
    `  --color-chat-accent-ink: ${tokens.accentInk};`,
    `  --color-chat-border: ${tokens.border};`,
    `  --color-chat-selection: ${tokens.selectionBg};`,
    `  --color-chat-selection-ink: ${tokens.selectionInk};`,
    `  --color-chat-added: ${tokens.addedSafe};`,
    `  --color-chat-removed: ${tokens.removedSafe};`,
    `  --color-chat-warning: ${tokens.warningSafe};`,
    `  --color-chat-info: ${tokens.infoSafe};`,
    `  --color-chat-skill: ${tokens.skillSafe};`,
    `  --radius-chat: ${tokens.radius}px;`,
    `  --radius-chat-composer: ${tokens.composerRadius}px;`,
    `  --blur-chat: ${tokens.blur}px;`,
    '}',
  ];
  return lines.join('\n') + '\n';
}

/** Export colors and design tokens only. This function never opens, embeds or installs recipe assets. */
export function exportNativeTheme(recipe, { target, format, mode, name, slug } = {}) {
  const resolvedTarget = target !== undefined ? target : (format !== undefined ? format : 'codex');
  if (typeof resolvedTarget !== 'string' || !NATIVE_THEME_FORMATS.includes(resolvedTarget)) {
    throw new TypeError(
      'Unsupported native theme target. Expected codex or opencode (also supports vscode, zed, css-vars, tailwind).',
    );
  }
  const normalized = normalizeRecipe(recipe, { strict: true });
  if (mode === undefined) mode = normalized.mode === 'light' ? 'light' : 'dark';
  if (!['light', 'dark'].includes(mode)) throw new TypeError('Expected light or dark mode.');

  const colors = palette(normalized, mode);
  const legacyBase = 'agent-bubbles-' + normalized.basePreset + '-' + mode;

  if (resolvedTarget === 'codex') {
    const text = codexShare(colors, mode);
    return {
      target: 'codex',
      format: 'codex',
      mode,
      filename: legacyBase + '.theme.txt',
      mime: 'text/plain; charset=utf-8',
      text,
      colors,
    };
  }
  if (resolvedTarget === 'opencode') {
    const text = openCodeTheme(colors, mode);
    return {
      target: 'opencode',
      format: 'opencode',
      mode,
      filename: legacyBase + '.json',
      mime: 'application/json; charset=utf-8',
      text,
      colors,
    };
  }

  const inferredSlug = FLAGSHIP_PALETTES.has(normalized.surface.palette)
    ? normalized.surface.palette
    : normalized.basePreset;
  const resolvedSlug = sanitizeSlug(slug, sanitizeSlug(recipe?.meta?.id, inferredSlug));
  const displayName = sanitizeDisplayName(name, sanitizeDisplayName(recipe?.meta?.name, titleFromSlug(resolvedSlug)));
  const tokens = deriveDesignTokens(normalized, colors, mode);
  const fileBase = 'agent-bubbles-' + resolvedSlug + '-' + mode;

  if (resolvedTarget === 'vscode') {
    const text = vsCodeTheme(tokens);
    return {
      target: 'vscode',
      format: 'vscode',
      mode,
      filename: fileBase + '.vscode.json',
      mime: 'application/json; charset=utf-8',
      text,
      colors,
    };
  }
  if (resolvedTarget === 'zed') {
    const text = zedTheme(tokens, mode, displayName);
    return {
      target: 'zed',
      format: 'zed',
      mode,
      filename: fileBase + '.zed.json',
      mime: 'application/json; charset=utf-8',
      text,
      colors,
    };
  }
  if (resolvedTarget === 'css-vars') {
    const hasExplicitSlug = typeof slug === 'string' && slug.length > 0;
    const selector = hasExplicitSlug ? `[data-theme="${resolvedSlug}"]` : ':root';
    const text = cssVarsTheme(tokens, mode, displayName, selector);
    return {
      target: 'css-vars',
      format: 'css-vars',
      mode,
      filename: fileBase + '.tokens.css',
      mime: 'text/css; charset=utf-8',
      text,
      colors,
    };
  }

  const text = tailwindTheme(tokens, mode, displayName);
  return {
    target: 'tailwind',
    format: 'tailwind',
    mode,
    filename: fileBase + '.tailwind.css',
    mime: 'text/css; charset=utf-8',
    text,
    colors,
  };
}

Object.defineProperty(exportNativeTheme, 'formats', {
  value: NATIVE_THEME_FORMATS,
  enumerable: true,
  configurable: false,
  writable: false,
});

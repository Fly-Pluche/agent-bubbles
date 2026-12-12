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
  'base16',
  'ghostty',
  'alacritty',
  'wezterm',
  'kitty',
  'warp',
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

// Defense-in-depth escaping for YAML double-quoted scalars, TOML basic strings,
// and single-line comments across terminal/scheme exporters.
function escapeQuotedString(value) {
  return String(value)
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/ {2,}/g, ' ')
    .trim();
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

// Derive WCAG 2.1 AA-verified 16-color ANSI terminal tokens shared by Ghostty, Alacritty, WezTerm, Kitty, and Warp.
function deriveTerminalPalette(tokens, colors, mode) {
  const dark = mode === 'dark';
  const background = tokens.editorBg;
  const foreground = tokens.primaryInk;
  const cursorColor = readableOnAll(tokens.accentSafe, [background], foreground);
  const cursorText = bestInkFor(cursorColor, '#ffffff', '#10131b');
  const selectionBg = tokens.selectionBg;
  const selectionFg = bestInkFor(selectionBg, dark ? foreground : '#ffffff', dark ? '#10131b' : foreground);

  const red = readableOnAll(colors.removed, [background], foreground);
  const green = readableOnAll(colors.added, [background], foreground);
  const yellow = readableOnAll(colors.warning, [background], foreground);
  const blue = readableOnAll(colors.info, [background], foreground);
  const magenta = readableOnAll(colors.skill, [background], foreground);
  const cyan = readableOnAll(dark ? '#5eead4' : '#006d77', [background], foreground);

  const brightTarget = dark ? '#ffffff' : '#000000';
  const brightMix = dark ? 0.22 : 0.16;
  const brightRed = readableOnAll(mix(red, brightTarget, brightMix), [background], foreground);
  const brightGreen = readableOnAll(mix(green, brightTarget, brightMix), [background], foreground);
  const brightYellow = readableOnAll(mix(yellow, brightTarget, brightMix), [background], foreground);
  const brightBlue = readableOnAll(mix(blue, brightTarget, brightMix), [background], foreground);
  const brightMagenta = readableOnAll(mix(magenta, brightTarget, brightMix), [background], foreground);
  const brightCyan = readableOnAll(mix(cyan, brightTarget, brightMix), [background], foreground);

  const black = dark ? tokens.elevated : foreground;
  const white = dark ? foreground : mix(background, foreground, 0.14);
  const brightBlack = readableOnAll(tokens.mutedInk, [background], foreground);
  const brightWhite = dark ? '#ffffff' : (background === '#ffffff' ? mix(background, foreground, 0.06) : '#ffffff');

  const palette16 = [
    black,
    red,
    green,
    yellow,
    blue,
    magenta,
    cyan,
    white,
    brightBlack,
    brightRed,
    brightGreen,
    brightYellow,
    brightBlue,
    brightMagenta,
    brightCyan,
    brightWhite,
  ];

  return {
    background,
    foreground,
    cursorColor,
    cursorText,
    selectionBg,
    selectionFg,
    normal: { black, red, green, yellow, blue, magenta, cyan, white },
    bright: {
      black: brightBlack,
      red: brightRed,
      green: brightGreen,
      yellow: brightYellow,
      blue: brightBlue,
      magenta: brightMagenta,
      cyan: brightCyan,
      white: brightWhite,
    },
    palette16,
  };
}

function base16Theme(tokens, colors, mode, displayName) {
  const dark = mode === 'dark';
  const modeLabel = dark ? 'Dark' : 'Light';
  const safeName = escapeQuotedString(displayName);

  const base00 = tokens.editorBg;
  const base05 = readableOnAll(tokens.primaryInk, [base00], bestInkFor(base00, '#ffffff', '#10131b'));
  const base01 = dark ? tokens.surface : mix(base00, base05, 0.06);
  const base02 = tokens.selectionBg;
  const base03 = mix(base00, base05, dark ? 0.32 : 0.30);
  const base04 = readableOnAll(tokens.mutedInk, [base00], base05);
  const base06 = readableOnAll(mix(base05, dark ? '#ffffff' : '#000000', 0.45), [base00], base05);
  const base07 = readableOnAll(dark ? '#ffffff' : '#0a0d14', [base00], base05);

  const base08 = readableOnAll(colors.removed, [base00], base05);
  const base09 = readableOnAll(dark ? '#ffab70' : '#a84700', [base00], base05);
  const base0A = readableOnAll(colors.warning, [base00], base05);
  const base0B = readableOnAll(colors.added, [base00], base05);
  const base0C = readableOnAll(dark ? '#5eead4' : '#006d77', [base00], base05);
  const base0D = readableOnAll(tokens.accentSafe, [base00], base05);
  const base0E = readableOnAll(colors.skill, [base00], base05);
  const base0F = readableOnAll(mix(colors.removed, colors.warning, 0.45), [base00], base05);

  const entries = [
    ['base00', base00],
    ['base01', base01],
    ['base02', base02],
    ['base03', base03],
    ['base04', base04],
    ['base05', base05],
    ['base06', base06],
    ['base07', base07],
    ['base08', base08],
    ['base09', base09],
    ['base0A', base0A],
    ['base0B', base0B],
    ['base0C', base0C],
    ['base0D', base0D],
    ['base0E', base0E],
    ['base0F', base0F],
  ];

  const lines = [
    `# Agent Bubbles — ${safeName} (${mode}) · Base16 Scheme`,
    'system: "base16"',
    `name: "Agent Bubbles — ${safeName} ${modeLabel}"`,
    'author: "Agent Bubbles"',
    `variant: "${mode}"`,
    'palette:',
    ...entries.map(([slot, hex]) => `  ${slot}: "${hex}"`),
  ];
  return lines.join('\n') + '\n';
}

function ghosttyTheme(tokens, colors, mode, displayName) {
  const safeName = escapeQuotedString(displayName);
  const term = deriveTerminalPalette(tokens, colors, mode);
  const lines = [
    `# Agent Bubbles — ${safeName} (${mode}) · Ghostty Theme`,
    `background = ${term.background}`,
    `foreground = ${term.foreground}`,
    `cursor-color = ${term.cursorColor}`,
    `cursor-text = ${term.cursorText}`,
    `selection-background = ${term.selectionBg}`,
    `selection-foreground = ${term.selectionFg}`,
    ...term.palette16.map((hex, idx) => `palette = ${idx}=${hex}`),
  ];
  return lines.join('\n') + '\n';
}

function alacrittyTheme(tokens, colors, mode, displayName) {
  const safeName = escapeQuotedString(displayName);
  const term = deriveTerminalPalette(tokens, colors, mode);
  const lines = [
    `# Agent Bubbles — ${safeName} (${mode}) · Alacritty Theme`,
    '',
    '[colors.primary]',
    `background = "${term.background}"`,
    `foreground = "${term.foreground}"`,
    '',
    '[colors.cursor]',
    `text = "${term.cursorText}"`,
    `cursor = "${term.cursorColor}"`,
    '',
    '[colors.selection]',
    `text = "${term.selectionFg}"`,
    `background = "${term.selectionBg}"`,
    '',
    '[colors.normal]',
    `black = "${term.normal.black}"`,
    `red = "${term.normal.red}"`,
    `green = "${term.normal.green}"`,
    `yellow = "${term.normal.yellow}"`,
    `blue = "${term.normal.blue}"`,
    `magenta = "${term.normal.magenta}"`,
    `cyan = "${term.normal.cyan}"`,
    `white = "${term.normal.white}"`,
    '',
    '[colors.bright]',
    `black = "${term.bright.black}"`,
    `red = "${term.bright.red}"`,
    `green = "${term.bright.green}"`,
    `yellow = "${term.bright.yellow}"`,
    `blue = "${term.bright.blue}"`,
    `magenta = "${term.bright.magenta}"`,
    `cyan = "${term.bright.cyan}"`,
    `white = "${term.bright.white}"`,
  ];
  return lines.join('\n') + '\n';
}

function weztermTheme(tokens, colors, mode, displayName) {
  const dark = mode === 'dark';
  const modeLabel = dark ? 'Dark' : 'Light';
  const safeName = escapeQuotedString(displayName);
  const term = deriveTerminalPalette(tokens, colors, mode);
  const lines = [
    `# Agent Bubbles — ${safeName} (${mode}) · WezTerm Color Scheme`,
    '',
    '[colors]',
    `foreground = "${term.foreground}"`,
    `background = "${term.background}"`,
    `cursor_bg = "${term.cursorColor}"`,
    `cursor_fg = "${term.cursorText}"`,
    `cursor_border = "${term.cursorColor}"`,
    `selection_fg = "${term.selectionFg}"`,
    `selection_bg = "${term.selectionBg}"`,
    'ansi = [',
    ...term.palette16.slice(0, 8).map(hex => `  "${hex}",`),
    ']',
    'brights = [',
    ...term.palette16.slice(8, 16).map(hex => `  "${hex}",`),
    ']',
    '',
    '[metadata]',
    `name = "Agent Bubbles — ${safeName} ${modeLabel}"`,
    'author = "Agent Bubbles"',
  ];
  return lines.join('\n') + '\n';
}

function kittyTheme(tokens, colors, mode, displayName) {
  const safeName = escapeQuotedString(displayName);
  const term = deriveTerminalPalette(tokens, colors, mode);
  const activeTabBg = term.cursorColor;
  const activeTabFg = bestInkFor(activeTabBg, '#ffffff', '#10131b');
  const lines = [
    `# Agent Bubbles — ${safeName} (${mode}) · Kitty Theme`,
    `foreground ${term.foreground}`,
    `background ${term.background}`,
    `selection_foreground ${term.selectionFg}`,
    `selection_background ${term.selectionBg}`,
    `cursor ${term.cursorColor}`,
    `cursor_text_color ${term.cursorText}`,
    `active_tab_foreground ${activeTabFg}`,
    `active_tab_background ${activeTabBg}`,
    `inactive_tab_foreground ${tokens.mutedInk}`,
    `inactive_tab_background ${tokens.chrome}`,
    ...term.palette16.map((hex, idx) => `color${idx} ${hex}`),
  ];
  return lines.join('\n') + '\n';
}

function warpTheme(tokens, colors, mode, displayName) {
  const dark = mode === 'dark';
  const modeLabel = dark ? 'Dark' : 'Light';
  const safeName = escapeQuotedString(displayName);
  const term = deriveTerminalPalette(tokens, colors, mode);
  const lines = [
    `# Agent Bubbles — ${safeName} (${mode}) · Warp Theme`,
    `name: "Agent Bubbles — ${safeName} ${modeLabel}"`,
    `accent: "${term.cursorColor}"`,
    `cursor: "${term.cursorColor}"`,
    `background: "${term.background}"`,
    `foreground: "${term.foreground}"`,
    `details: ${dark ? 'darker' : 'lighter'}`,
    'terminal_colors:',
    '  normal:',
    `    black: "${term.normal.black}"`,
    `    red: "${term.normal.red}"`,
    `    green: "${term.normal.green}"`,
    `    yellow: "${term.normal.yellow}"`,
    `    blue: "${term.normal.blue}"`,
    `    magenta: "${term.normal.magenta}"`,
    `    cyan: "${term.normal.cyan}"`,
    `    white: "${term.normal.white}"`,
    '  bright:',
    `    black: "${term.bright.black}"`,
    `    red: "${term.bright.red}"`,
    `    green: "${term.bright.green}"`,
    `    yellow: "${term.bright.yellow}"`,
    `    blue: "${term.bright.blue}"`,
    `    magenta: "${term.bright.magenta}"`,
    `    cyan: "${term.bright.cyan}"`,
    `    white: "${term.bright.white}"`,
  ];
  return lines.join('\n') + '\n';
}

/** Export colors and design tokens only. This function never opens, embeds or installs recipe assets. */
export function exportNativeTheme(recipe, { target, format, mode, name, slug } = {}) {
  const resolvedTarget = target !== undefined ? target : (format !== undefined ? format : 'codex');
  if (typeof resolvedTarget !== 'string' || !NATIVE_THEME_FORMATS.includes(resolvedTarget)) {
    throw new TypeError(
      'Unsupported native theme target. Expected codex or opencode (also supports vscode, zed, css-vars, tailwind, base16, ghostty, alacritty, wezterm, kitty, warp).',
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

  if (resolvedTarget === 'tailwind') {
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
  if (resolvedTarget === 'base16') {
    const text = base16Theme(tokens, colors, mode, displayName);
    return {
      target: 'base16',
      format: 'base16',
      mode,
      filename: fileBase + '.base16.yaml',
      mime: 'application/yaml; charset=utf-8',
      text,
      colors,
    };
  }
  if (resolvedTarget === 'ghostty') {
    const text = ghosttyTheme(tokens, colors, mode, displayName);
    return {
      target: 'ghostty',
      format: 'ghostty',
      mode,
      filename: fileBase + '.ghostty',
      mime: 'text/plain; charset=utf-8',
      text,
      colors,
    };
  }

  if (resolvedTarget === 'alacritty') {
    const text = alacrittyTheme(tokens, colors, mode, displayName);
    return {
      target: 'alacritty',
      format: 'alacritty',
      mode,
      filename: fileBase + '.alacritty.toml',
      mime: 'application/toml; charset=utf-8',
      text,
      colors,
    };
  }
  if (resolvedTarget === 'wezterm') {
    const text = weztermTheme(tokens, colors, mode, displayName);
    return {
      target: 'wezterm',
      format: 'wezterm',
      mode,
      filename: fileBase + '.wezterm.toml',
      mime: 'application/toml; charset=utf-8',
      text,
      colors,
    };
  }
  if (resolvedTarget === 'kitty') {
    const text = kittyTheme(tokens, colors, mode, displayName);
    return {
      target: 'kitty',
      format: 'kitty',
      mode,
      filename: fileBase + '.kitty.conf',
      mime: 'text/plain; charset=utf-8',
      text,
      colors,
    };
  }

  const text = warpTheme(tokens, colors, mode, displayName);
  return {
    target: 'warp',
    format: 'warp',
    mode,
    filename: fileBase + '.warp.yaml',
    mime: 'application/yaml; charset=utf-8',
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

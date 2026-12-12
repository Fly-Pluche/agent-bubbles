import { normalizeRecipe } from './recipe.mjs';
import { matchModel } from '../modules/mascot/matcher.mjs';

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

/** Export colors only. This function never opens, embeds or installs recipe assets. */
export function exportNativeTheme(recipe, { target = 'codex', mode } = {}) {
  if (!['codex', 'opencode'].includes(target)) throw new TypeError('Expected codex or opencode.');
  const normalized = normalizeRecipe(recipe, { strict: true });
  if (mode === undefined) mode = normalized.mode === 'light' ? 'light' : 'dark';
  if (!['light', 'dark'].includes(mode)) throw new TypeError('Expected light or dark mode.');
  const colors = palette(normalized, mode);
  const name = 'agent-bubbles-' + normalized.basePreset + '-' + mode;
  if (target === 'codex') return { text: codexShare(colors, mode), filename: name + '.theme.txt', colors };
  return { text: openCodeTheme(colors, mode), filename: name + '.json', colors };
}

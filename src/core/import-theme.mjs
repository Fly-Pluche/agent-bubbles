import { normalizeRecipe } from './recipe.mjs';
import { validateRecipe } from './validate.mjs';
import {
  auditRecipeContrast,
  contrastRatio,
  parseHexColor,
  relativeLuminance,
  suggestReadableAccent,
} from './contrast.mjs';

export const IMPORT_THEME_FORMATS = Object.freeze([
  'auto',
  'vscode',
  'zed',
  'base16',
  'css-vars',
  'ghostty',
  'kitty',
  'alacritty',
]);

const CONCRETE_FORMATS = new Set([
  'vscode',
  'zed',
  'base16',
  'css-vars',
  'ghostty',
  'kitty',
  'alacritty',
]);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DEFAULT_MAX_BYTES = 524288;
const MAX_TREE_DEPTH = 24;
const MAX_TREE_NODES = 20000;
const MODE_LUMINANCE_THRESHOLD = 0.1791; // WCAG midpoint where white and black have equal contrast.
const ENCODER = new TextEncoder();

const MODE_STOCK = Object.freeze({
  light: '#ffffff',
  dark: '#262937',
});

// Harmonious built-in Agent Bubbles surface materials aligned with native-theme.mjs & contrast.mjs.
const MATERIAL_CATALOG = Object.freeze([
  Object.freeze({ palette: 'default', basePreset: 'imessage', day: '#ffffff', night: '#171b27', seed: '#4674dd', border: 'hairline' }),
  Object.freeze({ palette: 'frost', basePreset: 'winter-snow', day: '#f3faff', night: '#142236', seed: '#5da6e3', border: 'hairline' }),
  Object.freeze({ palette: 'pastel-velvet', basePreset: 'qq-chibi', day: '#faf7ff', night: '#1c1e2c', seed: '#a58cf5', border: 'hairline' }),
  Object.freeze({ palette: 'sakura', basePreset: 'sakura-breeze', day: '#fffbf5', night: '#2a2029', seed: '#e49bb4', border: 'hairline' }),
  Object.freeze({ palette: 'pixel', basePreset: 'pixel-retro', day: '#fbf7ec', night: '#151c33', seed: '#68be75', border: 'hairline' }),
  Object.freeze({ palette: 'cyber', basePreset: 'cyber-neon', day: '#f9fbfe', night: '#0e141f', seed: '#8364fc', border: 'glow-thin' }),
  Object.freeze({ palette: 'journal', basePreset: 'paper-journal', day: '#fcf9f2', night: '#221f1c', seed: '#b27e45', border: 'hairline' }),
  Object.freeze({ palette: 'starship', basePreset: 'cyber-neon', day: '#f2f2ff', night: '#141932', seed: '#a697ff', border: 'glow-thin' }),
  Object.freeze({ palette: 'whale-fall', basePreset: 'imessage', day: '#effbff', night: '#062c40', seed: '#46cadd', border: 'hairline' }),
  Object.freeze({ palette: 'tokyo-rain', basePreset: 'cyber-neon', day: '#fff2fa', night: '#231830', seed: '#ff75b8', border: 'glow-thin' }),
  Object.freeze({ palette: 'kyoto-autumn', basePreset: 'paper-journal', day: '#fff7e9', night: '#30211a', seed: '#bc4527', border: 'hairline' }),
  Object.freeze({ palette: 'firefly-forest', basePreset: 'imessage', day: '#f5fbeb', night: '#0c2927', seed: '#bcdc67', border: 'hairline' }),
  Object.freeze({ palette: 'liquid-glass', basePreset: 'imessage', day: '#f2f6ff', night: '#192337', seed: '#6f8aff', border: 'hairline' }),
]);

const VSCODE_KEY_PREFIXES = [
  'editor.',
  'sideBar.',
  'activityBar.',
  'activityBarBadge.',
  'statusBar.',
  'titleBar.',
  'panel.',
  'panelTitle.',
  'tab.',
  'input.',
  'dropdown.',
  'button.',
  'badge.',
  'list.',
  'textLink.',
  'chat.',
  'terminal.',
  'editorGroup.',
  'editorGroupHeader.',
  'editorWidget.',
  'editorCursor.',
  'editorLineNumber.',
  'gitDecoration.',
  'progressBar.',
];

const VSCODE_EXACT_KEYS = new Set([
  'foreground',
  'focusBorder',
  'contrastBorder',
  'descriptionForeground',
  'selection.background',
  'widget.shadow',
]);

const BASE16_KEY_RE = /^base(?:0[0-9a-f]|1[0-7])$/i;
const BARE_HEX6_RE = /^[0-9a-f]{6}$/i;
const BARE_HEX8_RE = /^[0-9a-f]{8}$/i;
const OX_HEX6_RE = /^0x[0-9a-f]{6}$/i;
const OX_HEX8_RE = /^0x[0-9a-f]{8}$/i;
const CSS_PROP_NAME_RE = /^--[A-Za-z0-9_-]{1,80}$/;

const GHOSTTY_COLOR_KEYS = new Set([
  'background',
  'foreground',
  'cursor-color',
  'cursor-text',
  'selection-background',
  'selection-foreground',
  'split-divider-color',
  'unfocused-split-fill',
  'bold-color',
]);

const GHOSTTY_SIGNATURE_KEYS = new Set([
  'cursor-color',
  'cursor-text',
  'selection-background',
  'selection-foreground',
  'split-divider-color',
  'unfocused-split-fill',
  'bold-color',
]);

const KITTY_COLOR_KEYS = new Set([
  'background',
  'foreground',
  'selection_background',
  'selection_foreground',
  'cursor',
  'cursor_text_color',
  'url_color',
  'active_tab_foreground',
  'active_tab_background',
  'inactive_tab_foreground',
  'inactive_tab_background',
  'tab_bar_background',
  'active_border_color',
  'inactive_border_color',
  'bell_border_color',
  'mark1_foreground',
  'mark1_background',
  'mark2_foreground',
  'mark2_background',
  'mark3_foreground',
  'mark3_background',
]);

const KITTY_SIGNATURE_KEYS = new Set([
  'selection_background',
  'selection_foreground',
  'cursor',
  'cursor_text_color',
  'url_color',
  'active_tab_foreground',
  'active_tab_background',
  'inactive_tab_foreground',
  'inactive_tab_background',
  'tab_bar_background',
  'active_border_color',
  'inactive_border_color',
  'bell_border_color',
]);

const KITTY_COLOR_SLOT_RE = /^color(\d{1,3})$/;

const ALACRITTY_SECTIONS = new Set([
  'colors.primary',
  'colors.cursor',
  'colors.vi_mode_cursor',
  'colors.selection',
  'colors.normal',
  'colors.bright',
  'colors.dim',
]);

const ALACRITTY_COLOR_KEYS = new Set([
  'colors.primary.background',
  'colors.primary.foreground',
  'colors.primary.dim_foreground',
  'colors.primary.bright_foreground',
  'colors.cursor.text',
  'colors.cursor.cursor',
  'colors.vi_mode_cursor.text',
  'colors.vi_mode_cursor.cursor',
  'colors.selection.text',
  'colors.selection.background',
  'colors.normal.black',
  'colors.normal.red',
  'colors.normal.green',
  'colors.normal.yellow',
  'colors.normal.blue',
  'colors.normal.magenta',
  'colors.normal.cyan',
  'colors.normal.white',
  'colors.bright.black',
  'colors.bright.red',
  'colors.bright.green',
  'colors.bright.yellow',
  'colors.bright.blue',
  'colors.bright.magenta',
  'colors.bright.cyan',
  'colors.bright.white',
  'colors.dim.black',
  'colors.dim.red',
  'colors.dim.green',
  'colors.dim.yellow',
  'colors.dim.blue',
  'colors.dim.magenta',
  'colors.dim.cyan',
  'colors.dim.white',
]);

function fail(code, error, warnings = []) {
  return { ok: false, error, code, warnings };
}

function byteLength(str) {
  return ENCODER.encode(str).byteLength;
}

function isNonPlainBuiltin(value) {
  return value instanceof Date
    || value instanceof RegExp
    || value instanceof Map
    || value instanceof Set
    || value instanceof Error
    || ArrayBuffer.isView(value)
    || value instanceof ArrayBuffer;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Iterative tree safety validator: rejects prototype pollution, non-standard
 * prototypes, circular references, excessive depth, and oversized payloads.
 */
function scanObjectSafety(root, maxBytes, maxDepth = MAX_TREE_DEPTH) {
  if (root === null || typeof root !== 'object' || Array.isArray(root) || isNonPlainBuiltin(root)) {
    return fail('INVALID_INPUT', 'Expected a theme string or plain object.');
  }
  const rootProto = Object.getPrototypeOf(root);
  if (rootProto !== Object.prototype && rootProto !== null) {
    return fail('PROTOTYPE_POLLUTION', 'Theme object has a disallowed custom prototype.');
  }

  const ancestors = new WeakSet();
  const stack = [{ node: root, depth: 1, entered: false }];
  let nodeCount = 0;
  let approxBytes = 0;

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];
    const { node, depth, entered } = frame;

    if (entered) {
      ancestors.delete(node);
      stack.pop();
      continue;
    }

    if (ancestors.has(node)) {
      return fail('PARSE_ERROR', 'Circular reference detected in theme input.');
    }
    if (depth > maxDepth) {
      return fail('PARSE_ERROR', `Theme input exceeds maximum nesting depth of ${maxDepth}.`);
    }

    nodeCount += 1;
    if (nodeCount > MAX_TREE_NODES) {
      return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum node budget (${MAX_TREE_NODES}).`);
    }

    frame.entered = true;
    ancestors.add(node);

    if (Array.isArray(node)) {
      approxBytes += 2;
      if (approxBytes > maxBytes) {
        return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum size of ${maxBytes} bytes.`);
      }
      for (let i = node.length - 1; i >= 0; i--) {
        const child = node[i];
        if (typeof child === 'string') {
          if (child.length > maxBytes) {
            return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum size of ${maxBytes} bytes.`);
          }
          approxBytes += byteLength(child) + 3;
        } else if (child !== null && typeof child === 'object') {
          if (!Array.isArray(child)) {
            if (isNonPlainBuiltin(child)) {
              return fail('INVALID_INPUT', 'Theme input contains unsupported object values.');
            }
            const proto = Object.getPrototypeOf(child);
            if (proto !== Object.prototype && proto !== null) {
              return fail('PROTOTYPE_POLLUTION', 'Theme input contains an object with a disallowed prototype.');
            }
          }
          stack.push({ node: child, depth: depth + 1, entered: false });
        } else {
          approxBytes += 8;
        }
        if (approxBytes > maxBytes) {
          return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum size of ${maxBytes} bytes.`);
        }
      }
    } else {
      approxBytes += 2;
      const keys = Object.getOwnPropertyNames(node);
      for (let i = keys.length - 1; i >= 0; i--) {
        const key = keys[i];
        if (DANGEROUS_KEYS.has(key)) {
          return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${key}" in theme input.`);
        }
        if (key.length > maxBytes) {
          return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum size of ${maxBytes} bytes.`);
        }
        approxBytes += byteLength(key) + 4;
        const child = node[key];
        if (typeof child === 'string') {
          if (child.length > maxBytes) {
            return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum size of ${maxBytes} bytes.`);
          }
          approxBytes += byteLength(child) + 3;
        } else if (child !== null && typeof child === 'object') {
          if (!Array.isArray(child)) {
            if (isNonPlainBuiltin(child)) {
              return fail('INVALID_INPUT', 'Theme input contains unsupported object values.');
            }
            const proto = Object.getPrototypeOf(child);
            if (proto !== Object.prototype && proto !== null) {
              return fail('PROTOTYPE_POLLUTION', 'Theme input contains an object with a disallowed prototype.');
            }
          }
          stack.push({ node: child, depth: depth + 1, entered: false });
        } else {
          approxBytes += 8;
        }
        if (approxBytes > maxBytes) {
          return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum size of ${maxBytes} bytes.`);
        }
      }
    }
  }

  return { ok: true };
}

/**
 * Strip `//` line comments and `/* ... *\/` block comments from JSONC in O(n)
 * time while preserving string literals and escape sequences.
 */
function stripJsoncComments(source) {
  let start = 0;
  if (source.charCodeAt(0) === 0xfeff) start = 1;
  const len = source.length;
  const chunks = [];
  let segStart = start;
  let inString = false;

  for (let i = start; i < len; i++) {
    const ch = source[i];
    if (inString) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '/' && i + 1 < len) {
      const next = source[i + 1];
      if (next === '/') {
        if (i > segStart) chunks.push(source.slice(segStart, i));
        i += 2;
        while (i < len && source[i] !== '\n' && source[i] !== '\r') i += 1;
        segStart = i;
        i -= 1;
        continue;
      }
      if (next === '*') {
        if (i > segStart) chunks.push(source.slice(segStart, i));
        i += 2;
        let closed = false;
        while (i + 1 < len) {
          if (source[i] === '*' && source[i + 1] === '/') {
            i += 1;
            closed = true;
            break;
          }
          i += 1;
        }
        if (!closed) {
          return fail('PARSE_ERROR', 'Unterminated block comment in JSONC input.');
        }
        chunks.push(' ');
        segStart = i + 1;
      }
    }
  }

  if (segStart < len) chunks.push(source.slice(segStart));
  return { ok: true, text: chunks.join('') };
}

/**
 * Strip trailing commas before `}` or `]` outside strings in O(n) time.
 */
function stripTrailingCommas(source) {
  const len = source.length;
  const chunks = [];
  let segStart = 0;
  let inString = false;

  for (let i = 0; i < len; i++) {
    const ch = source[i];
    if (inString) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === ',') {
      let j = i + 1;
      while (j < len) {
        const ws = source[j];
        if (ws === ' ' || ws === '\t' || ws === '\n' || ws === '\r') {
          j += 1;
        } else {
          break;
        }
      }
      if (j < len && (source[j] === '}' || source[j] === ']')) {
        if (i > segStart) chunks.push(source.slice(segStart, i));
        segStart = i + 1;
      }
    }
  }

  if (segStart < len) chunks.push(source.slice(segStart));
  return chunks.join('');
}

function parseJsoncSafe(source, maxBytes) {
  const stripped = stripJsoncComments(source);
  if (!stripped.ok) return stripped;
  const cleaned = stripTrailingCommas(stripped.text).trim();
  if (!cleaned) return fail('PARSE_ERROR', 'Empty JSON/JSONC theme payload.');

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return fail('PARSE_ERROR', `Invalid JSON/JSONC syntax: ${err.message}`);
  }

  const safety = scanObjectSafety(parsed, maxBytes);
  if (!safety.ok) return safety;
  return { ok: true, data: parsed };
}

/**
 * Peek past leading BOM, whitespace, and `//` or `/* ... *\/` comments in O(n)
 * to check if a string begins with a JSON object `{`.
 */
function startsLikeJsonObject(source) {
  let i = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '/' && i + 1 < len && source[i + 1] === '/') {
      i += 2;
      while (i < len && source[i] !== '\n' && source[i] !== '\r') i += 1;
      continue;
    }
    if (ch === '/' && i + 1 < len && source[i + 1] === '*') {
      i += 2;
      let closed = false;
      while (i + 1 < len) {
        if (source[i] === '*' && source[i + 1] === '/') {
          i += 2;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) return false;
      continue;
    }
    return ch === '{';
  }
  return false;
}

// ---------------------------------------------------------------------------
// Color parsing, compositing, and CIELAB perceptual matching
// ---------------------------------------------------------------------------

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function rgbToHex({ r, g, b }) {
  return '#' + [r, g, b].map(v => clampByte(v).toString(16).padStart(2, '0')).join('');
}

function compositeOver(fg, bg, opacity = fg.a) {
  const alpha = Math.max(0, Math.min(1, opacity));
  if (alpha >= 1) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  const inv = 1 - alpha;
  return {
    r: fg.r * alpha + bg.r * inv,
    g: fg.g * alpha + bg.g * inv,
    b: fg.b * alpha + bg.b * inv,
    a: 1,
  };
}

function parseAlphaToken(raw) {
  const token = raw.trim();
  if (!token) return null;
  if (token.endsWith('%')) {
    const pct = Number(token.slice(0, -1));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
    return pct / 100;
  }
  const num = Number(token);
  if (!Number.isFinite(num) || num < 0 || num > 1) return null;
  return num;
}

function parseRgbChannel(raw) {
  const token = raw.trim();
  if (!token) return null;
  if (token.endsWith('%')) {
    const pct = Number(token.slice(0, -1));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null;
    return (pct / 100) * 255;
  }
  const num = Number(token);
  if (!Number.isFinite(num) || num < 0 || num > 255) return null;
  return num;
}

function parseHueToken(raw) {
  const token = raw.trim().toLowerCase();
  const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(deg|rad|grad|turn)?$/.exec(token);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;
  const unit = match[2] || 'deg';
  let deg = num;
  if (unit === 'rad') deg = (num * 180) / Math.PI;
  else if (unit === 'grad') deg = num * 0.9;
  else if (unit === 'turn') deg = num * 360;
  return ((deg % 360) + 360) % 360;
}

function hslToRgb(h, s, l, a = 1) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((sector % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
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
    a,
  };
}

function rgbToSaturation({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  if (delta === 0) return 0;
  const l = (max + min) / 2;
  return delta / (1 - Math.abs(2 * l - 1));
}

function parseFunctionalColor(raw) {
  const fnMatch = /^(rgba?|hsla?)\(([^()]{3,60})\)$/i.exec(raw);
  if (!fnMatch) return null;
  const fn = fnMatch[1].toLowerCase();
  const body = fnMatch[2].trim();

  let parts;
  let alphaToken = null;
  if (body.includes(',')) {
    if (body.includes('/')) return null;
    parts = body.split(',').map(s => s.trim());
    if (parts.length === 4) {
      alphaToken = parts.pop();
    } else if (parts.length !== 3) {
      return null;
    }
  } else {
    const slashParts = body.split('/');
    if (slashParts.length > 2) return null;
    parts = slashParts[0].trim().split(/\s+/).filter(Boolean);
    if (parts.length !== 3) return null;
    if (slashParts.length === 2) {
      alphaToken = slashParts[1].trim();
    }
  }

  const alpha = alphaToken !== null ? parseAlphaToken(alphaToken) : 1;
  if (alpha === null) return null;

  if (fn === 'rgb' || fn === 'rgba') {
    const r = parseRgbChannel(parts[0]);
    const g = parseRgbChannel(parts[1]);
    const b = parseRgbChannel(parts[2]);
    if (r === null || g === null || b === null) return null;
    return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a: alpha };
  }

  const h = parseHueToken(parts[0]);
  if (h === null) return null;
  if (!parts[1].endsWith('%') || !parts[2].endsWith('%')) return null;
  const sPct = Number(parts[1].slice(0, -1));
  const lPct = Number(parts[2].slice(0, -1));
  if (!Number.isFinite(sPct) || !Number.isFinite(lPct) || sPct < 0 || sPct > 100 || lPct < 0 || lPct > 100) {
    return null;
  }
  return hslToRgb(h, sPct / 100, lPct / 100, alpha);
}

/**
 * Parse HEX (#RGB/#RGBA/#RRGGBB/#RRGGBBAA), optional bare 6/8-digit hex
 * (Base16 / Ghostty), optional 0x-prefixed hex (Alacritty), and CSS
 * rgb()/rgba()/hsl()/hsla() color strings into { r, g, b, a }.
 */
function parseColor(value, { allowBareHex = false, allow0xHex = false } = {}) {
  if (typeof value !== 'string') return null;
  let trimmed = value.trim();
  if (!trimmed || trimmed.length > 80) return null;
  if (trimmed.toLowerCase().endsWith('!important')) {
    trimmed = trimmed.slice(0, -10).trim();
  }
  if (!trimmed || trimmed.length > 64) return null;

  if (trimmed[0] === '#') {
    return parseHexColor(trimmed);
  }
  if (allow0xHex && (OX_HEX6_RE.test(trimmed) || OX_HEX8_RE.test(trimmed))) {
    return parseHexColor('#' + trimmed.slice(2));
  }
  if (allowBareHex && (BARE_HEX6_RE.test(trimmed) || BARE_HEX8_RE.test(trimmed))) {
    return parseHexColor('#' + trimmed);
  }
  if (trimmed.includes('(')) {
    return parseFunctionalColor(trimmed);
  }
  return null;
}

function resolveOpaqueHex(
  value,
  backdropHex = null,
  { allowBareHex = false, allow0xHex = false, minAlpha = 0.15, keepVividAlpha = false } = {},
) {
  const parsed = parseColor(value, { allowBareHex, allow0xHex });
  if (!parsed || parsed.a < minAlpha) return null;
  if (parsed.a >= 0.99 || (keepVividAlpha && parsed.a >= 0.5)) {
    return rgbToHex(parsed);
  }
  const backdrop = backdropHex ? parseHexColor(backdropHex) : null;
  if (backdrop) {
    return rgbToHex(compositeOver(parsed, backdrop));
  }
  return rgbToHex(parsed);
}

function linearize(channel) {
  const s = channel / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function rgbToLab(hex) {
  const { r, g, b } = parseHexColor(hex);
  const rl = linearize(r);
  const gl = linearize(g);
  const bl = linearize(b);
  // sRGB D65 -> XYZ
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  const z = (rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041) / 1.08883;
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE(hexA, hexB) {
  const [l1, a1, b1] = rgbToLab(hexA);
  const [l2, a2, b2] = rgbToLab(hexB);
  const dl = l1 - l2;
  const da = a1 - a2;
  const db = b1 - b2;
  return Math.sqrt(dl * dl + da * da + db * db);
}

// ---------------------------------------------------------------------------
// Name sanitization (XSS & CSS injection defense, strictly O(n))
// ---------------------------------------------------------------------------

function stripTagBlocks(str, tagName) {
  const lower = str.toLowerCase();
  const openNeedle = '<' + tagName;
  const closeNeedle = '</' + tagName + '>';
  let out = '';
  let pos = 0;
  while (pos < str.length) {
    const start = lower.indexOf(openNeedle, pos);
    if (start === -1) {
      out += str.slice(pos);
      break;
    }
    const afterChar = lower[start + openNeedle.length];
    if (afterChar && !/[\s>/]/.test(afterChar)) {
      out += str.slice(pos, start + openNeedle.length);
      pos = start + openNeedle.length;
      continue;
    }
    out += str.slice(pos, start);
    const closeIdx = lower.indexOf(closeNeedle, start + openNeedle.length);
    if (closeIdx === -1) {
      break;
    }
    pos = closeIdx + closeNeedle.length;
  }
  return out;
}

function stripAngleTags(str) {
  let out = '';
  let inTag = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '<') {
      inTag = true;
    } else if (ch === '>') {
      inTag = false;
      out += ' ';
    } else if (!inTag) {
      out += ch;
    }
  }
  return out;
}

function sanitizeThemeName(raw, fallback = 'Imported Theme') {
  if (typeof raw !== 'string') return fallback;
  let text = raw.slice(0, 512);
  text = stripTagBlocks(text, 'script');
  text = stripTagBlocks(text, 'style');
  text = stripAngleTags(text);
  text = text
    .replace(/\b(?:javascript|vbscript|data):[^\s]*/gi, ' ')
    .replace(/[^\p{L}\p{N} \-·—–_+.,&]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
    .trim();
  return text || fallback;
}

// ---------------------------------------------------------------------------
// Base16 / Base24 YAML parser (linear, zero-dependency, zero ReDoS)
// ---------------------------------------------------------------------------

function parseYamlScalar(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const quote = trimmed[0];
  if (quote === '"' || quote === "'") {
    let value = '';
    for (let i = 1; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (quote === '"' && ch === '\\' && i + 1 < trimmed.length) {
        value += trimmed[i + 1];
        i += 1;
        continue;
      }
      if (quote === "'" && ch === "'" && trimmed[i + 1] === "'") {
        value += "'";
        i += 1;
        continue;
      }
      if (ch === quote) {
        return value;
      }
      value += ch;
    }
    return value;
  }

  // Strip inline YAML comment only when `#` is preceded by whitespace so `#rrggbb` survives.
  for (let i = 1; i < trimmed.length; i++) {
    if (trimmed[i] === '#' && (trimmed[i - 1] === ' ' || trimmed[i - 1] === '\t')) {
      return trimmed.slice(0, i).trim();
    }
  }
  return trimmed;
}

function parseBase16Yaml(source) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const lines = text.split(/\r?\n/);
  const meta = new Map();
  const palette = new Map();
  let inPaletteBlock = false;
  let paletteIndent = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed === '---' || trimmed === '...') {
      continue;
    }

    let indent = 0;
    while (indent < rawLine.length && (rawLine[indent] === ' ' || rawLine[indent] === '\t')) {
      indent += 1;
    }

    if (inPaletteBlock && indent <= paletteIndent) {
      inPaletteBlock = false;
    }

    const colonIdx = rawLine.indexOf(':', indent);
    if (colonIdx === -1) continue;

    const key = rawLine.slice(indent, colonIdx).trim().replace(/^["']|["']$/g, '');
    if (!key || !/^[A-Za-z0-9_.-]{1,64}$/.test(key)) continue;

    if (DANGEROUS_KEYS.has(key)) {
      return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${key}" in Base16 YAML.`);
    }

    const rest = rawLine.slice(colonIdx + 1);
    const val = parseYamlScalar(rest);

    if (key === 'palette' && !val) {
      inPaletteBlock = true;
      paletteIndent = indent;
      continue;
    }

    if (inPaletteBlock || BASE16_KEY_RE.test(key)) {
      if (BASE16_KEY_RE.test(key)) {
        palette.set(key.toLowerCase(), val);
      }
    } else {
      meta.set(key.toLowerCase(), val);
    }
  }

  return { ok: true, meta, palette };
}

function extractBase16FromObject(obj) {
  const meta = new Map();
  const palette = new Map();
  for (const [k, v] of Object.entries(obj)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    const lower = k.toLowerCase();
    if (BASE16_KEY_RE.test(k) && typeof v === 'string') {
      palette.set(lower, v);
    } else if (typeof v === 'string') {
      meta.set(lower, v);
    }
  }
  if (isPlainObject(obj.palette)) {
    for (const [k, v] of Object.entries(obj.palette)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      if (BASE16_KEY_RE.test(k) && typeof v === 'string') {
        palette.set(k.toLowerCase(), v);
      }
    }
  }
  return { meta, palette };
}

function isBase16PaletteMap(palette, meta) {
  if (palette.size === 0) return false;
  let validColorCount = 0;
  for (const raw of palette.values()) {
    if (parseColor(raw, { allowBareHex: true })) validColorCount += 1;
  }
  if (validColorCount >= 2) return true;
  if (validColorCount === 1 && (palette.has('base00') || meta.has('scheme') || meta.get('system') === 'base16' || meta.get('system') === 'base24')) {
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// CSS Custom Properties / Tailwind v4 @theme parser (linear, zero ReDoS)
// ---------------------------------------------------------------------------

function extractCssHeaderHint(source) {
  const firstOpen = source.indexOf('/*');
  if (firstOpen === -1 || firstOpen > 64) return null;
  const firstClose = source.indexOf('*/', firstOpen + 2);
  if (firstClose === -1) return null;
  const comment = source.slice(firstOpen + 2, firstClose).trim();
  const abMatch = /^Agent Bubbles\s*[—–-]\s*([^()\n·]+)/i.exec(comment);
  if (abMatch) return abMatch[1].trim();
  const namedMatch = /^(?:Theme|Name)\s*:\s*([^\n·]+)/i.exec(comment);
  if (namedMatch) return namedMatch[1].trim();
  return null;
}

function stripCssComments(source) {
  const start = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  const len = source.length;
  const chunks = [];
  let segStart = start;
  let quote = null;

  for (let i = start; i < len; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '/' && i + 1 < len && source[i + 1] === '*') {
      if (i > segStart) chunks.push(source.slice(segStart, i));
      i += 2;
      let closed = false;
      while (i + 1 < len) {
        if (source[i] === '*' && source[i + 1] === '/') {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) {
        return fail('PARSE_ERROR', 'Unterminated CSS block comment.');
      }
      chunks.push(' ');
      segStart = i + 1;
    }
  }
  if (segStart < len) chunks.push(source.slice(segStart));
  return { ok: true, text: chunks.join('') };
}

function parseCssDeclarations(body) {
  const vars = new Map();
  let colorScheme = null;
  const len = body.length;
  let i = 0;

  while (i < len) {
    while (i < len && (body[i] === ' ' || body[i] === '\t' || body[i] === '\n' || body[i] === '\r' || body[i] === ';')) {
      i += 1;
    }
    if (i >= len) break;

    const declStart = i;
    let colonIdx = -1;
    let quote = null;
    let parenDepth = 0;

    while (i < len) {
      const ch = body[i];
      if (quote) {
        if (ch === '\\') i += 1;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '(') {
        parenDepth += 1;
      } else if (ch === ')' && parenDepth > 0) {
        parenDepth -= 1;
      } else if (ch === ':' && parenDepth === 0 && colonIdx === -1) {
        colonIdx = i;
      } else if (ch === ';' && parenDepth === 0) {
        break;
      }
      i += 1;
    }

    if (colonIdx > declStart) {
      const prop = body.slice(declStart, colonIdx).trim();
      const val = body.slice(colonIdx + 1, i).trim();
      const propLower = prop.toLowerCase();
      if (propLower === 'color-scheme') {
        const lowerVal = val.replace(/\s*!important$/i, '').trim().toLowerCase();
        if (lowerVal === 'dark' || lowerVal === 'light') {
          colorScheme = lowerVal;
        }
      } else if (CSS_PROP_NAME_RE.test(prop) && val.length > 0 && val.length <= 160) {
        // Ignore obviously unsafe CSS values (url/expression/javascript).
        if (!/(?:url\s*\(|expression\s*\(|javascript\s*:|@import\b)/i.test(val)) {
          vars.set(propLower, val);
        }
      }
    }
    i += 1;
  }

  return { vars, colorScheme };
}

function parseCssBlocks(source, nestingDepth = 0) {
  if (nestingDepth > 8) {
    return fail('PARSE_ERROR', 'CSS theme exceeds maximum at-rule nesting depth.');
  }
  const headerHint = nestingDepth === 0 ? extractCssHeaderHint(source) : null;
  const stripped = nestingDepth === 0 ? stripCssComments(source) : { ok: true, text: source };
  if (!stripped.ok) return stripped;
  const text = stripped.text;
  const blocks = [];
  const bareVars = new Map();
  let bareColorScheme = null;
  const len = text.length;
  let i = 0;

  while (i < len) {
    while (i < len && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r' || text[i] === ';')) i += 1;
    if (i >= len) break;

    const selStart = i;
    let quote = null;
    let parenDepth = 0;
    let foundBrace = false;
    let foundSemicolon = false;

    while (i < len) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\') i += 1;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '(') {
        parenDepth += 1;
      } else if (ch === ')' && parenDepth > 0) {
        parenDepth -= 1;
      } else if (ch === '{' && parenDepth === 0) {
        foundBrace = true;
        break;
      } else if (ch === ';' && parenDepth === 0) {
        foundSemicolon = true;
        break;
      }
      i += 1;
    }

    if (!foundBrace) {
      // Handle a single top-level statement (e.g. `@charset`, `@import`, or bare `--var: #123;`).
      const stmt = text.slice(selStart, i).trim();
      const parsedBare = parseCssDeclarations(stmt);
      for (const [k, v] of parsedBare.vars) bareVars.set(k, v);
      if (parsedBare.colorScheme) bareColorScheme = parsedBare.colorScheme;
      if (foundSemicolon) {
        i += 1;
        continue;
      }
      break;
    }

    const selector = text.slice(selStart, i).trim();
    i += 1; // skip '{'
    const bodyStart = i;
    let depth = 1;
    quote = null;

    while (i < len && depth > 0) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\') i += 1;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
      }
      if (depth > 0) i += 1;
    }

    const body = text.slice(bodyStart, i);
    i += 1; // skip '}'

    // Descend into @media/@supports/@layer wrappers so inner `:root` / `[data-theme]` blocks work.
    if (/^@(?:media|supports|layer)\b/i.test(selector)) {
      const nested = parseCssBlocks(body, nestingDepth + 1);
      if (!nested.ok) return nested;
      for (const inner of nested.blocks) blocks.push(inner);
      continue;
    }

    const parsed = parseCssDeclarations(body);
    if (parsed.vars.size > 0) {
      blocks.push({ selector, vars: parsed.vars, colorScheme: parsed.colorScheme });
    }
  }

  if (bareVars.size > 0) {
    blocks.push({ selector: ':root', vars: bareVars, colorScheme: bareColorScheme });
  }

  return { ok: true, headerHint, blocks };
}

function resolveCssVarValue(varMap, propName, visited = new Set(), depth = 0) {
  if (depth > 4 || visited.has(propName)) return null;
  const raw = varMap.get(propName);
  if (typeof raw !== 'string') return null;
  const trimmed = raw.replace(/\s*!important$/i, '').trim();
  const varRef = /^var\(\s*(--[A-Za-z0-9_-]{1,80})(?:\s*,\s*([^()]{1,64}))?\s*\)$/i.exec(trimmed);
  if (varRef) {
    visited.add(propName);
    const resolved = resolveCssVarValue(varMap, varRef[1].toLowerCase(), visited, depth + 1);
    if (resolved) return resolved;
    return varRef[2] ? varRef[2].trim() : null;
  }
  return trimmed;
}

function cssBlockHasColors(varMap) {
  for (const key of varMap.keys()) {
    const val = resolveCssVarValue(varMap, key);
    if (val && parseColor(val)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Terminal theme parsers: Ghostty, Kitty, Alacritty TOML (linear O(n), zero ReDoS)
// ---------------------------------------------------------------------------

function extractHashHeaderHint(lines) {
  const limit = Math.min(lines.length, 20);
  for (let idx = 0; idx < limit; idx++) {
    const trimmed = lines[idx].trim();
    if (!trimmed) continue;
    if (trimmed[0] !== '#') break;
    let start = 0;
    while (start < trimmed.length && trimmed[start] === '#') start += 1;
    const comment = trimmed.slice(start).trim().slice(0, 256);
    if (!comment) continue;
    const abMatch = /^Agent Bubbles\s*[—–-]\s*([^()\n·]+)/i.exec(comment);
    if (abMatch) return abMatch[1].trim();
    const namedMatch = /^(?:Theme|Name|Scheme)\s*:\s*([^\n·]+)/i.exec(comment);
    if (namedMatch) return namedMatch[1].trim();
  }
  return null;
}

function unquoteTerminalScalar(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const q = trimmed[0];
  if (q === '"' || q === "'") {
    let val = '';
    for (let i = 1; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (q === '"' && ch === '\\' && i + 1 < trimmed.length) {
        val += trimmed[i + 1];
        i += 1;
        continue;
      }
      if (ch === q) {
        const tail = trimmed.slice(i + 1).trim();
        if (tail && tail[0] !== '#') return '';
        return val.trim();
      }
      val += ch;
    }
    return '';
  }
  for (let i = 1; i < trimmed.length; i++) {
    if (trimmed[i] === '#' && (trimmed[i - 1] === ' ' || trimmed[i - 1] === '\t')) {
      return trimmed.slice(0, i).trim();
    }
  }
  return trimmed;
}

function parseGhosttyConfig(source) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const lines = text.split(/\r?\n/);
  const headerHint = extractHashHeaderHint(lines);
  const props = new Map();
  const palette = new Map();
  let hasSectionHeader = false;
  let recognizedColorCount = 0;
  let hasSignatureKey = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed[0] === '#') continue;
    if (trimmed[0] === '[') {
      hasSectionHeader = true;
      continue;
    }

    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;

    const key = trimmed.slice(0, eqIdx).trim().toLowerCase();
    if (!key || key.length > 64 || !/^[a-z0-9_-]+$/.test(key)) continue;

    if (DANGEROUS_KEYS.has(key)) {
      return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${key}" in Ghostty config.`);
    }

    const rawVal = trimmed.slice(eqIdx + 1).trim();
    if (key === 'palette') {
      const paletteSpec = (rawVal[0] === '"' || rawVal[0] === "'")
        ? unquoteTerminalScalar(rawVal)
        : rawVal;
      const innerEq = paletteSpec.indexOf('=');
      if (innerEq <= 0) continue;
      const idxStr = paletteSpec.slice(0, innerEq).trim();
      if (!/^\d{1,3}$/.test(idxStr)) continue;
      const idx = Number(idxStr);
      if (idx < 0 || idx > 255) continue;
      const colorStr = unquoteTerminalScalar(paletteSpec.slice(innerEq + 1));
      if (!colorStr) continue;
      palette.set(idx, colorStr);
      if (parseColor(colorStr, { allowBareHex: true })) {
        recognizedColorCount += 1;
        hasSignatureKey = true;
      }
    } else if (GHOSTTY_COLOR_KEYS.has(key)) {
      const val = unquoteTerminalScalar(rawVal);
      if (!val) continue;
      props.set(key, val);
      if (parseColor(val, { allowBareHex: true })) {
        recognizedColorCount += 1;
        if (GHOSTTY_SIGNATURE_KEYS.has(key)) hasSignatureKey = true;
      }
    }
  }

  return { ok: true, headerHint, props, palette, hasSectionHeader, recognizedColorCount, hasSignatureKey };
}

function isGhosttyConfig(parsed) {
  if (!parsed || !parsed.ok || parsed.hasSectionHeader || parsed.recognizedColorCount < 1) {
    return false;
  }
  if (parsed.hasSignatureKey) return true;
  const bg = parsed.props.get('background');
  const fg = parsed.props.get('foreground');
  return Boolean(
    bg && fg
    && parseColor(bg, { allowBareHex: true })
    && parseColor(fg, { allowBareHex: true }),
  );
}

function parseKittyConfig(source) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const lines = text.split(/\r?\n/);
  const headerHint = extractHashHeaderHint(lines);
  const props = new Map();
  const palette = new Map();
  let recognizedColorCount = 0;
  let hasSignatureKey = false;
  let dangerousKeyFound = null;
  let dangerousKeyLooksLikeColor = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed[0] === '#') continue;

    let wsIdx = -1;
    for (let i = 0; i < trimmed.length; i++) {
      if (trimmed[i] === ' ' || trimmed[i] === '\t') {
        wsIdx = i;
        break;
      }
    }
    if (wsIdx <= 0) continue;

    const key = trimmed.slice(0, wsIdx).toLowerCase();
    if (key.length > 64 || !/^[a-z0-9_]+$/.test(key)) continue;

    let restStart = wsIdx;
    while (restStart < trimmed.length && (trimmed[restStart] === ' ' || trimmed[restStart] === '\t')) {
      restStart += 1;
    }
    if (restStart >= trimmed.length) continue;
    const firstValCh = trimmed[restStart];
    if (firstValCh === '=' || firstValCh === ':') continue;

    let valEnd = restStart;
    while (valEnd < trimmed.length && trimmed[valEnd] !== ' ' && trimmed[valEnd] !== '\t') {
      valEnd += 1;
    }
    const val = trimmed.slice(restStart, valEnd);
    if (!val) continue;

    if (DANGEROUS_KEYS.has(key)) {
      dangerousKeyFound = key;
      if (parseColor(val) !== null || /^['"]?#?[0-9a-f]{3,8}['"]?$/i.test(val)) {
        dangerousKeyLooksLikeColor = true;
      }
      continue;
    }

    const slotMatch = KITTY_COLOR_SLOT_RE.exec(key);
    if (slotMatch) {
      const idx = Number(slotMatch[1]);
      if (idx >= 0 && idx <= 255) {
        palette.set(idx, val);
        if (parseColor(val)) {
          recognizedColorCount += 1;
          hasSignatureKey = true;
        }
      }
    } else if (KITTY_COLOR_KEYS.has(key)) {
      props.set(key, val);
      if (parseColor(val)) {
        recognizedColorCount += 1;
        if (KITTY_SIGNATURE_KEYS.has(key)) hasSignatureKey = true;
      }
    }
  }

  if (dangerousKeyFound && (dangerousKeyLooksLikeColor || recognizedColorCount > 0)) {
    return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${dangerousKeyFound}" in Kitty config.`);
  }

  return { ok: true, headerHint, props, palette, recognizedColorCount, hasSignatureKey, dangerousKeyFound };
}

function isKittyConfig(parsed) {
  if (!parsed || !parsed.ok || parsed.recognizedColorCount < 1) {
    return false;
  }
  if (parsed.hasSignatureKey) return true;
  const bg = parsed.props.get('background');
  const fg = parsed.props.get('foreground');
  return Boolean(bg && fg && parseColor(bg) && parseColor(fg));
}

function stripTomlLineComment(raw) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote) {
      if (quote === '"' && ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#') {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
}

function parseTomlKeyPath(raw) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return null;
  const segments = [];
  let i = 0;
  while (i < trimmed.length) {
    while (i < trimmed.length && (trimmed[i] === ' ' || trimmed[i] === '\t')) i += 1;
    if (i >= trimmed.length) break;
    let seg = '';
    const q = trimmed[i];
    if (q === '"' || q === "'") {
      i += 1;
      let closed = false;
      while (i < trimmed.length) {
        if (q === '"' && trimmed[i] === '\\' && i + 1 < trimmed.length) {
          seg += trimmed[i + 1];
          i += 2;
          continue;
        }
        if (trimmed[i] === q) {
          closed = true;
          i += 1;
          break;
        }
        seg += trimmed[i];
        i += 1;
      }
      if (!closed || !seg) return null;
    } else {
      const start = i;
      while (i < trimmed.length && trimmed[i] !== '.' && trimmed[i] !== ' ' && trimmed[i] !== '\t') {
        i += 1;
      }
      seg = trimmed.slice(start, i);
      if (!seg || !/^[A-Za-z0-9_-]{1,64}$/.test(seg)) return null;
    }
    segments.push(seg);
    while (i < trimmed.length && (trimmed[i] === ' ' || trimmed[i] === '\t')) i += 1;
    if (i < trimmed.length) {
      if (trimmed[i] !== '.') return null;
      i += 1;
      if (i >= trimmed.length) return null;
    }
  }
  return segments.length > 0 ? segments : null;
}

function parseTomlScalar(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, syntaxError: true };
  const q = trimmed[0];
  if (q === '"' || q === "'") {
    let val = '';
    for (let i = 1; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (q === '"' && ch === '\\') {
        if (i + 1 >= trimmed.length) return { ok: false, syntaxError: true };
        val += trimmed[i + 1];
        i += 1;
        continue;
      }
      if (ch === q) {
        const tail = trimmed.slice(i + 1).trim();
        if (tail) return { ok: false, syntaxError: true };
        return { ok: true, value: val };
      }
      val += ch;
    }
    return { ok: false, syntaxError: true };
  }
  return { ok: true, value: trimmed };
}

function splitTomlInlineEntries(body) {
  const entries = [];
  let quote = null;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      if (quote === '"' && ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ',') {
      entries.push(body.slice(start, i));
      start = i + 1;
    }
  }
  if (quote) return null;
  entries.push(body.slice(start));
  return entries;
}

function parseAlacrittyToml(source) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const lines = text.split(/\r?\n/);
  const headerHint = extractHashHeaderHint(lines);
  const values = new Map();
  let currentSection = '';
  let hasAlacrittyHint = false;
  let alacrittyColorCount = 0;
  let hasSyntaxError = false;

  const recordValue = (fullKey, val) => {
    if (!ALACRITTY_COLOR_KEYS.has(fullKey)) return;
    hasAlacrittyHint = true;
    values.set(fullKey, val);
    if (parseColor(val, { allow0xHex: true })) {
      alacrittyColorCount += 1;
    }
  };

  for (const rawLine of lines) {
    const cleaned = stripTomlLineComment(rawLine);
    if (!cleaned) continue;

    if (cleaned[0] === '[') {
      const isArrayTable = cleaned.startsWith('[[');
      const closeDelim = isArrayTable ? ']]' : ']';
      if (!cleaned.endsWith(closeDelim)) {
        if (/^\[+colors\b/i.test(cleaned)) hasAlacrittyHint = true;
        hasSyntaxError = true;
        continue;
      }
      const inner = cleaned.slice(isArrayTable ? 2 : 1, cleaned.length - closeDelim.length).trim();
      const segs = parseTomlKeyPath(inner);
      if (!segs) {
        if (/^colors\b/i.test(inner)) hasAlacrittyHint = true;
        hasSyntaxError = true;
        continue;
      }
      for (const seg of segs) {
        if (DANGEROUS_KEYS.has(seg)) {
          return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${seg}" in Alacritty TOML.`);
        }
      }
      currentSection = segs.map(s => s.toLowerCase()).join('.');
      if (ALACRITTY_SECTIONS.has(currentSection)) {
        hasAlacrittyHint = true;
      }
      continue;
    }

    const eqIdx = cleaned.indexOf('=');
    if (eqIdx <= 0) continue;

    const lhs = cleaned.slice(0, eqIdx).trim();
    const rhs = cleaned.slice(eqIdx + 1).trim();
    const keySegs = parseTomlKeyPath(lhs);
    if (!keySegs) continue;

    for (const seg of keySegs) {
      if (DANGEROUS_KEYS.has(seg)) {
        return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${seg}" in Alacritty TOML.`);
      }
    }

    const keyPath = keySegs.map(s => s.toLowerCase()).join('.');
    const fullKey = currentSection ? `${currentSection}.${keyPath}` : keyPath;
    if (ALACRITTY_COLOR_KEYS.has(fullKey) || ALACRITTY_SECTIONS.has(fullKey)) {
      hasAlacrittyHint = true;
    }

    if (rhs.startsWith('{')) {
      if (!rhs.endsWith('}')) {
        hasSyntaxError = true;
        continue;
      }
      const entries = splitTomlInlineEntries(rhs.slice(1, -1));
      if (!entries) {
        hasSyntaxError = true;
        continue;
      }
      for (const entry of entries) {
        const piece = entry.trim();
        if (!piece) continue;
        const innerEq = piece.indexOf('=');
        if (innerEq <= 0) {
          hasSyntaxError = true;
          continue;
        }
        const subSegs = parseTomlKeyPath(piece.slice(0, innerEq).trim());
        if (!subSegs) {
          hasSyntaxError = true;
          continue;
        }
        for (const seg of subSegs) {
          if (DANGEROUS_KEYS.has(seg)) {
            return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${seg}" in Alacritty TOML.`);
          }
        }
        const parsedVal = parseTomlScalar(piece.slice(innerEq + 1));
        if (!parsedVal.ok) {
          hasSyntaxError = true;
          continue;
        }
        recordValue(`${fullKey}.${subSegs.map(s => s.toLowerCase()).join('.')}`, parsedVal.value);
      }
      continue;
    }

    const parsedVal = parseTomlScalar(rhs);
    if (!parsedVal.ok) {
      hasSyntaxError = true;
      continue;
    }
    recordValue(fullKey, parsedVal.value);
  }

  return { ok: true, headerHint, values, hasAlacrittyHint, alacrittyColorCount, hasSyntaxError };
}

function isAlacrittyToml(parsed) {
  return Boolean(parsed && parsed.ok && parsed.alacrittyColorCount >= 1);
}

function extractAlacrittyFromObject(obj) {
  const values = new Map();
  let alacrittyColorCount = 0;
  if (!isPlainObject(obj) || !isPlainObject(obj.colors)) {
    return { values, alacrittyColorCount };
  }
  const subTables = ['primary', 'cursor', 'vi_mode_cursor', 'selection', 'normal', 'bright', 'dim'];
  for (const sub of subTables) {
    const table = obj.colors[sub];
    if (!isPlainObject(table)) continue;
    for (const [k, v] of Object.entries(table)) {
      if (typeof v !== 'string') continue;
      const fullKey = `colors.${sub}.${k.toLowerCase()}`;
      if (!ALACRITTY_COLOR_KEYS.has(fullKey)) continue;
      values.set(fullKey, v);
      if (parseColor(v, { allow0xHex: true })) {
        alacrittyColorCount += 1;
      }
    }
  }
  return { values, alacrittyColorCount };
}

// ---------------------------------------------------------------------------
// Format detection
// ---------------------------------------------------------------------------

function looksLikeVsCodeColorMap(obj) {
  let colorMatches = 0;
  for (const [key, val] of Object.entries(obj)) {
    if (typeof val !== 'string') continue;
    const isVsKey = VSCODE_EXACT_KEYS.has(key) || VSCODE_KEY_PREFIXES.some(prefix => key.startsWith(prefix));
    if (isVsKey && parseColor(val)) {
      colorMatches += 1;
      if (colorMatches >= 1) return true;
    }
  }
  return false;
}

function detectObjectFormat(obj) {
  if (!isPlainObject(obj)) return null;

  // 1. Zed Theme Family JSON (`themes: [{ appearance, style: {...} }]`)
  if (Array.isArray(obj.themes) && obj.themes.length > 0) {
    const hasZedTheme = obj.themes.some(
      entry => isPlainObject(entry) && (isPlainObject(entry.style) || entry.appearance === 'dark' || entry.appearance === 'light'),
    );
    if (hasZedTheme || (typeof obj.$schema === 'string' && obj.$schema.includes('zed.dev'))) {
      return 'zed';
    }
  }

  // 2. VS Code / Cursor settings.json (`workbench.colorCustomizations`) or full color theme (`colors`)
  if (isPlainObject(obj['workbench.colorCustomizations'])) {
    return 'vscode';
  }
  if (isPlainObject(obj.colors)) {
    const hasType = typeof obj.type === 'string' && ['dark', 'light', 'hc', 'hcdark', 'hclight'].includes(obj.type.toLowerCase());
    if (hasType || Array.isArray(obj.tokenColors) || isPlainObject(obj.semanticTokenColors) || looksLikeVsCodeColorMap(obj.colors)) {
      return 'vscode';
    }
    if (typeof obj.$schema === 'string' && obj.$schema.toLowerCase().includes('vscode')) {
      return 'vscode';
    }
  }

  // 3. Alacritty structured object (`{ colors: { primary: {...}, normal: {...} } }`)
  if (isPlainObject(obj.colors)) {
    const alacObj = extractAlacrittyFromObject(obj);
    if (alacObj.alacrittyColorCount >= 1) {
      return 'alacritty';
    }
  }

  // 4. Base16 / Base24 JSON
  const b16 = extractBase16FromObject(obj);
  if (isBase16PaletteMap(b16.palette, b16.meta)) {
    return 'base16';
  }

  // 5. Bare VS Code color dictionary (e.g. direct copy of colorCustomizations body)
  if (looksLikeVsCodeColorMap(obj)) {
    return 'vscode';
  }

  // 6. Plain object of CSS custom properties (`{ '--bg': '#111', '--accent': '#5b6cff' }`)
  for (const [k, v] of Object.entries(obj)) {
    if (CSS_PROP_NAME_RE.test(k) && typeof v === 'string' && parseColor(v)) {
      return 'css-vars';
    }
  }

  return null;
}

/**
 * Safely inspect a string or plain object and detect its external theme format:
 * `'vscode'`, `'zed'`, `'base16'`, `'css-vars'`, `'ghostty'`, `'kitty'`, `'alacritty'`,
 * or `null` if unrecognizable/unsafe.
 */
export function detectImportFormat(input) {
  if (typeof input === 'string') {
    if (!input || input.length > DEFAULT_MAX_BYTES || byteLength(input) > DEFAULT_MAX_BYTES) {
      return null;
    }
    const trimmed = input.trim();
    if (!trimmed) return null;

    if (startsLikeJsonObject(trimmed)) {
      const parsed = parseJsoncSafe(trimmed, DEFAULT_MAX_BYTES);
      if (!parsed.ok) return null;
      return detectObjectFormat(parsed.data);
    }

    // Check CSS `:root`, `@theme`, `[data-theme]`, or bare `--*` declarations.
    if (trimmed.includes('--')) {
      const css = parseCssBlocks(trimmed);
      if (css.ok && css.blocks.some(block => cssBlockHasColors(block.vars))) {
        return 'css-vars';
      }
    }

    // Check Alacritty TOML (`[colors.primary]`, `[colors.normal]`, etc.).
    const alac = parseAlacrittyToml(trimmed);
    if (!alac.ok) return null;
    if (alac.hasAlacrittyHint && alac.hasSyntaxError) return null;
    if (isAlacrittyToml(alac)) {
      return 'alacritty';
    }

    // Check Base16 / Base24 YAML.
    const yaml = parseBase16Yaml(trimmed);
    if (!yaml.ok) return null;
    if (isBase16PaletteMap(yaml.palette, yaml.meta)) {
      return 'base16';
    }

    // Check Ghostty terminal config (`background = #...`, `palette = 0=#...`).
    const ghostty = parseGhosttyConfig(trimmed);
    if (!ghostty.ok) return null;
    if (isGhosttyConfig(ghostty)) {
      return 'ghostty';
    }

    // Check Kitty terminal config (`background #...`, `color0 #...`).
    const kitty = parseKittyConfig(trimmed);
    if (!kitty.ok) return null;
    if (isKittyConfig(kitty)) {
      return 'kitty';
    }

    return null;
  }

  if (input !== null && typeof input === 'object' && !Array.isArray(input)) {
    const safety = scanObjectSafety(input, DEFAULT_MAX_BYTES);
    if (!safety.ok) return null;
    return detectObjectFormat(input);
  }

  return null;
}

// ---------------------------------------------------------------------------
// Per-format semantic extractors
// ---------------------------------------------------------------------------

function pickFirstColor(getter, keys, backdropHex, opts = {}) {
  for (const key of keys) {
    const raw = getter(key);
    if (typeof raw !== 'string') continue;
    const hex = resolveOpaqueHex(raw, backdropHex, opts);
    if (hex) return hex;
  }
  return null;
}

function pickBestAccent(getter, keys, backdropHex, opts = {}) {
  let firstValid = null;
  for (const key of keys) {
    const raw = getter(key);
    if (typeof raw !== 'string') continue;
    const hex = resolveOpaqueHex(raw, backdropHex, { ...opts, keepVividAlpha: true });
    if (!hex) continue;
    if (!firstValid) firstValid = hex;
    const sat = rgbToSaturation(parseHexColor(hex));
    if (sat >= 0.15) return hex;
  }
  return firstValid;
}

function extractVsCodeTokenAccent(tokenColors, backdropHex) {
  if (!Array.isArray(tokenColors)) return null;
  const preferredScopes = ['entity.name.function', 'support.function', 'keyword', 'markup.heading', 'string'];
  const candidates = [];
  for (const rule of tokenColors) {
    if (!isPlainObject(rule) || !isPlainObject(rule.settings)) continue;
    const fg = rule.settings.foreground;
    if (typeof fg !== 'string') continue;
    const hex = resolveOpaqueHex(fg, backdropHex, { keepVividAlpha: true });
    if (!hex) continue;
    const scopes = Array.isArray(rule.scope)
      ? rule.scope.filter(s => typeof s === 'string')
      : typeof rule.scope === 'string'
        ? rule.scope.split(',').map(s => s.trim())
        : [];
    let rank = preferredScopes.length;
    for (let i = 0; i < preferredScopes.length; i++) {
      if (scopes.some(s => s.includes(preferredScopes[i]))) {
        rank = i;
        break;
      }
    }
    const sat = rgbToSaturation(parseHexColor(hex));
    candidates.push({ hex, rank, sat });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => (a.rank - b.rank) || (b.sat - a.sat));
  return candidates[0].hex;
}

function extractVsCode(doc, { themeIndex = 0, name }) {
  let colorMap = null;
  let inferredName = typeof doc.name === 'string' ? doc.name : null;
  let modeHint = null;

  if (typeof doc.type === 'string') {
    const t = doc.type.toLowerCase();
    if (t === 'dark' || t === 'hc' || t === 'hcdark') modeHint = 'dark';
    else if (t === 'light' || t === 'hclight') modeHint = 'light';
  }

  if (isPlainObject(doc['workbench.colorCustomizations'])) {
    const custom = doc['workbench.colorCustomizations'];
    const directEntries = Object.entries(custom).filter(([, v]) => typeof v === 'string');
    const scopedBlocks = Object.entries(custom).filter(([k, v]) => /^\[.+\]$/.test(k) && isPlainObject(v));

    if (directEntries.length > 0 && themeIndex === 0) {
      colorMap = Object.create(null);
      for (const [k, v] of directEntries) colorMap[k] = v;
    } else if (scopedBlocks.length > 0) {
      if (themeIndex < 0 || themeIndex >= scopedBlocks.length) {
        return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range (0..${scopedBlocks.length - 1}).`);
      }
      const [scopeKey, scopeObj] = scopedBlocks[themeIndex];
      colorMap = Object.create(null);
      for (const [k, v] of directEntries) colorMap[k] = v;
      for (const [k, v] of Object.entries(scopeObj)) {
        if (typeof v === 'string') colorMap[k] = v;
      }
      inferredName = scopeKey.slice(1, -1);
    } else {
      if (themeIndex !== 0) {
        return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for VS Code colorCustomizations.`);
      }
      colorMap = Object.create(null);
    }
  } else if (isPlainObject(doc.colors)) {
    if (themeIndex !== 0) {
      return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for single VS Code theme.`);
    }
    colorMap = Object.create(null);
    for (const [k, v] of Object.entries(doc.colors)) {
      if (typeof v === 'string') colorMap[k] = v;
    }
  } else if (looksLikeVsCodeColorMap(doc)) {
    if (themeIndex !== 0) {
      return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for VS Code color map.`);
    }
    colorMap = Object.create(null);
    for (const [k, v] of Object.entries(doc)) {
      if (typeof v === 'string') colorMap[k] = v;
    }
  } else {
    return fail('UNKNOWN_FORMAT', 'Input does not look like a VS Code theme or workbench.colorCustomizations object.');
  }

  const get = key => (Object.hasOwn(colorMap, key) ? colorMap[key] : undefined);

  const editorBg = pickFirstColor(get, ['editor.background'], null, { minAlpha: 0.5 });
  const canvas = pickFirstColor(
    get,
    ['activityBar.background', 'titleBar.activeBackground', 'editor.background', 'sideBar.background', 'panel.background', 'terminal.background'],
    editorBg,
    { minAlpha: 0.5 },
  ) || editorBg;
  const surfaceRef = editorBg || canvas;

  const surface = pickFirstColor(
    get,
    ['editor.lineHighlightBackground', 'sideBar.background', 'panel.background', 'editorWidget.background', 'statusBar.background', 'tab.inactiveBackground', 'editor.background'],
    surfaceRef,
  );
  const userBg = pickFirstColor(
    get,
    ['chat.requestBackground', 'editor.selectionBackground', 'list.activeSelectionBackground', 'list.focusBackground', 'button.background', 'sideBar.background'],
    surfaceRef,
  );
  const assistantBg = pickFirstColor(
    get,
    ['editor.lineHighlightBackground', 'sideBar.background', 'editorWidget.background', 'panel.background', 'editor.background'],
    surfaceRef,
  );
  const composerBg = pickFirstColor(
    get,
    ['input.background', 'dropdown.background', 'editorWidget.background', 'sideBar.background', 'editor.background'],
    surfaceRef,
  );
  let accent = pickBestAccent(
    get,
    [
      'focusBorder',
      'button.background',
      'textLink.foreground',
      'activityBarBadge.background',
      'badge.background',
      'editorCursor.foreground',
      'chat.avatarBackground',
      'tab.activeBorderTop',
      'tab.activeBorder',
      'panelTitle.activeBorder',
      'list.highlightForeground',
      'progressBar.background',
    ],
    surfaceRef,
  );
  if (!accent && Array.isArray(doc.tokenColors)) {
    accent = extractVsCodeTokenAccent(doc.tokenColors, surfaceRef);
  }
  const foreground = pickFirstColor(
    get,
    ['editor.foreground', 'foreground', 'sideBar.foreground', 'terminal.foreground', 'tab.activeForeground', 'input.foreground', 'activityBar.foreground'],
    surfaceRef,
  );
  const border = pickFirstColor(
    get,
    ['input.border', 'sideBar.border', 'panel.border', 'contrastBorder', 'editorGroup.border', 'tab.border', 'activityBar.border', 'dropdown.border', 'chat.requestBorder', 'focusBorder'],
    surfaceRef,
  );

  return {
    ok: true,
    name: sanitizeThemeName(name ?? inferredName, 'Imported VS Code Theme'),
    modeHint,
    surfaceMatchHex: editorBg || canvas || surface,
    extractedColors: {
      canvas,
      surface,
      userBg,
      assistantBg,
      composerBg,
      accent,
      foreground,
      border,
    },
    designHints: {},
  };
}

function extractZed(doc, { themeIndex = 0, name }) {
  if (!Array.isArray(doc.themes) || doc.themes.length === 0) {
    return fail('UNKNOWN_FORMAT', 'Zed theme family JSON must include a non-empty "themes" array.');
  }
  if (!Number.isInteger(themeIndex) || themeIndex < 0 || themeIndex >= doc.themes.length) {
    return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for Zed theme family (0..${doc.themes.length - 1}).`);
  }

  const entry = doc.themes[themeIndex];
  if (!isPlainObject(entry) || !isPlainObject(entry.style)) {
    return fail('PARSE_ERROR', `Zed theme entry at index ${themeIndex} is missing a valid "style" object.`);
  }

  const style = entry.style;
  const get = key => (Object.hasOwn(style, key) && typeof style[key] === 'string' ? style[key] : undefined);

  const editorBg = pickFirstColor(get, ['editor.background'], null, { minAlpha: 0.5 });
  const canvas = pickFirstColor(
    get,
    ['background', 'editor.background', 'title_bar.background', 'toolbar.background'],
    editorBg,
    { minAlpha: 0.5 },
  ) || editorBg;
  const surfaceRef = editorBg || canvas;

  const surface = pickFirstColor(
    get,
    ['surface.background', 'element.background', 'panel.background', 'tab_bar.background', 'editor.active_line.background', 'editor.background'],
    surfaceRef,
  );
  const userBg = pickFirstColor(
    get,
    ['element.selected', 'ghost_element.selected', 'element.active', 'element.hover', 'surface.background'],
    surfaceRef,
  );
  const assistantBg = pickFirstColor(
    get,
    ['surface.background', 'element.background', 'panel.background', 'editor.background'],
    surfaceRef,
  );
  const composerBg = pickFirstColor(
    get,
    ['elevated_surface.background', 'element.background', 'surface.background', 'editor.background'],
    surfaceRef,
  );
  let accent = pickBestAccent(
    get,
    [
      'accent',
      'text.accent',
      'icon.accent',
      'border.focused',
      'border.selected',
      'panel.focused_border',
      'editor.active_line_number',
    ],
    surfaceRef,
  );

  // Fallback to Zed players[0].cursor / syntax.function / syntax.keyword if UI accent is absent.
  if (!accent && Array.isArray(style.players) && isPlainObject(style.players[0])) {
    accent = resolveOpaqueHex(style.players[0].cursor, surfaceRef, { keepVividAlpha: true })
      || resolveOpaqueHex(style.players[0].background, surfaceRef, { keepVividAlpha: true });
  }
  if (!accent && isPlainObject(style.syntax)) {
    for (const token of ['function', 'keyword', 'link_uri', 'property', 'string', 'type']) {
      const spec = style.syntax[token];
      if (isPlainObject(spec) && typeof spec.color === 'string') {
        const hex = resolveOpaqueHex(spec.color, surfaceRef, { keepVividAlpha: true });
        if (hex) {
          accent = hex;
          break;
        }
      }
    }
  }

  const foreground = pickFirstColor(
    get,
    ['text', 'editor.foreground', 'icon', 'terminal.foreground'],
    surfaceRef,
  );
  const border = pickFirstColor(
    get,
    ['border', 'border.variant', 'border.focused', 'pane.focused_border'],
    surfaceRef,
  );

  const modeHint = entry.appearance === 'dark' || entry.appearance === 'light'
    ? entry.appearance
    : null;
  const inferredName = (typeof entry.name === 'string' && entry.name.trim())
    ? entry.name
    : (typeof doc.name === 'string' ? doc.name : null);

  return {
    ok: true,
    name: sanitizeThemeName(name ?? inferredName, 'Imported Zed Theme'),
    modeHint,
    surfaceMatchHex: editorBg || canvas || surface,
    extractedColors: {
      canvas,
      surface,
      userBg,
      assistantBg,
      composerBg,
      accent,
      foreground,
      border,
    },
    designHints: {},
  };
}

function extractBase16(paletteMap, metaMap, { themeIndex = 0, name }) {
  if (themeIndex !== 0) {
    return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for Base16 theme.`);
  }
  const get = key => paletteMap.get(key);
  const opts = { allowBareHex: true };

  const canvas = pickFirstColor(get, ['base00', 'base01'], null, { ...opts, minAlpha: 0.5 });
  const surface = pickFirstColor(get, ['base01', 'base00', 'base02'], canvas, opts);
  const userBg = pickFirstColor(get, ['base02', 'base01', 'base00'], canvas, opts);
  const assistantBg = pickFirstColor(get, ['base01', 'base00'], canvas, opts);
  const composerBg = pickFirstColor(get, ['base01', 'base02', 'base00'], canvas, opts);
  const accent = pickBestAccent(
    get,
    ['base0d', 'base0e', 'base0c', 'base08', 'base0b', 'base09', 'base0a', 'base0f', 'base16', 'base17'],
    canvas,
    opts,
  );
  const foreground = pickFirstColor(get, ['base05', 'base06', 'base04', 'base07'], canvas, opts);
  const border = pickFirstColor(get, ['base03', 'base02', 'base04'], canvas, opts);

  const rawVariant = (metaMap.get('variant') || '').toLowerCase();
  const modeHint = rawVariant === 'dark' || rawVariant === 'light' ? rawVariant : null;
  const inferredName = metaMap.get('scheme') || metaMap.get('name') || null;

  return {
    ok: true,
    name: sanitizeThemeName(name ?? inferredName, 'Imported Base16 Theme'),
    modeHint,
    surfaceMatchHex: canvas || surface,
    extractedColors: {
      canvas,
      surface,
      userBg,
      assistantBg,
      composerBg,
      accent,
      foreground,
      border,
    },
    designHints: {},
  };
}

function pickCssRoleColor(varMap, exactKeys, fuzzyPredicate, backdropHex, opts = {}) {
  for (const key of exactKeys) {
    const val = resolveCssVarValue(varMap, key);
    if (!val) continue;
    const hex = resolveOpaqueHex(val, backdropHex, opts);
    if (hex) return hex;
  }
  if (!fuzzyPredicate) return null;

  let firstMatch = null;
  for (const key of varMap.keys()) {
    if (!fuzzyPredicate(key)) continue;
    const val = resolveCssVarValue(varMap, key);
    if (!val) continue;
    const hex = resolveOpaqueHex(val, backdropHex, opts);
    if (!hex) continue;
    if (!opts.preferChromatic) return hex;
    if (!firstMatch) firstMatch = hex;
    if (rgbToSaturation(parseHexColor(hex)) >= 0.15) return hex;
  }
  return firstMatch;
}

function parsePxNumber(raw, min, max) {
  if (typeof raw !== 'string') return null;
  const match = /^(\d+(?:\.\d+)?)\s*px$/i.exec(raw.trim());
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function extractCssVars(blocks, headerHint, { themeIndex = 0, name }) {
  const validBlocks = blocks.filter(block => cssBlockHasColors(block.vars));
  if (validBlocks.length === 0) {
    return fail('NO_COLORS_FOUND', 'No valid CSS color custom properties were found.');
  }
  if (!Number.isInteger(themeIndex) || themeIndex < 0 || themeIndex >= validBlocks.length) {
    return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for CSS theme blocks (0..${validBlocks.length - 1}).`);
  }

  const block = validBlocks[themeIndex];
  const vars = block.vars;

  const isInkVar = key => /(?:^|-)(?:ink|fg|foreground|text|muted|placeholder|disabled)(?:-|$)|(?:^|-)on-/.test(key);

  const canvas = pickCssRoleColor(
    vars,
    [
      '--ab-canvas', '--color-chat-canvas', '--canvas', '--bg-canvas', '--color-canvas',
      '--background', '--bg', '--bg-primary', '--bg-color', '--color-background', '--color-bg',
      '--page-bg', '--app-bg', '--editor-bg', '--editor-background', '--theme-bg', '--base-bg',
    ],
    key => !isInkVar(key) && /(?:^|-)(?:canvas|background|bg|base-bg|page-bg)(?:-|$)/.test(key) && !/(?:user|assistant|composer|selection|hover|button|badge|accent)/.test(key),
    null,
    { minAlpha: 0.5 },
  );

  const surface = pickCssRoleColor(
    vars,
    [
      '--ab-surface', '--color-chat-surface', '--surface', '--bg-surface', '--color-surface',
      '--card', '--card-bg', '--color-card', '--bg-secondary', '--surface-1', '--panel-bg',
      '--sidebar-bg', '--ab-surface-elevated', '--color-chat-elevated', '--elevated',
    ],
    key => !isInkVar(key) && /(?:^|-)(?:surface|card|panel|elevated|sidebar)(?:-|$)/.test(key) && !/(?:border|ink|text)/.test(key),
    canvas,
  );

  const surfaceRef = surface && canvas
    ? rgbToHex({
      r: (parseHexColor(canvas).r + parseHexColor(surface).r) / 2,
      g: (parseHexColor(canvas).g + parseHexColor(surface).g) / 2,
      b: (parseHexColor(canvas).b + parseHexColor(surface).b) / 2,
    })
    : (canvas || surface);

  const userBg = pickCssRoleColor(
    vars,
    [
      '--ab-user-bg', '--color-chat-user', '--user-bg', '--chat-user-bg',
      '--bubble-user-bg', '--color-user-bg', '--color-user', '--user-bubble',
    ],
    key => !isInkVar(key) && /(?:^|-)user(?:-bg|-bubble)?$/.test(key),
    canvas,
  );

  const assistantBg = pickCssRoleColor(
    vars,
    [
      '--ab-assistant-bg', '--color-chat-assistant', '--assistant-bg', '--chat-assistant-bg',
      '--bubble-assistant-bg', '--color-assistant-bg', '--color-assistant', '--assistant-bubble',
    ],
    key => !isInkVar(key) && /(?:^|-)assistant(?:-bg|-bubble)?$/.test(key),
    canvas,
  );

  const composerBg = pickCssRoleColor(
    vars,
    [
      '--ab-composer-bg', '--color-chat-composer', '--composer-bg', '--input-bg',
      '--color-input', '--color-composer', '--ab-surface-elevated', '--color-chat-elevated',
      '--surface-elevated', '--elevated',
    ],
    key => !isInkVar(key) && /(?:^|-)(?:composer|input|elevated)(?:-bg)?$/.test(key),
    canvas,
  );

  const accent = pickCssRoleColor(
    vars,
    [
      '--ab-accent', '--color-chat-accent', '--accent', '--color-accent', '--accent-color',
      '--primary', '--color-primary', '--primary-color', '--brand', '--color-brand',
      '--brand-color', '--highlight', '--link', '--color-link', '--focus', '--ring',
      '--color-ring', '--tint', '--theme-accent', '--secondary', '--color-secondary',
    ],
    key => !isInkVar(key) && /(?:^|-)(?:accent|primary|brand|highlight|tint|link|focus|ring)(?:-color)?$/.test(key) && !/(?:bg|background|border|hover|active|muted|subtle)/.test(key),
    canvas,
    { keepVividAlpha: true, preferChromatic: true },
  );

  const foreground = pickCssRoleColor(
    vars,
    [
      '--ab-ink', '--color-chat-ink', '--fg', '--foreground', '--color-foreground', '--color-fg',
      '--ink', '--color-ink', '--text', '--text-primary', '--color-text', '--text-color',
      '--body-color', '--font-color', '--on-surface', '--on-background',
    ],
    key => /(?:^|-)(?:ink|fg|foreground|text|text-primary)(?:-color)?$/.test(key) && !/(?:muted|subtle|placeholder|disabled|user|assistant|composer|accent|selection)/.test(key),
    canvas,
  );

  const border = pickCssRoleColor(
    vars,
    [
      '--ab-border', '--color-chat-border', '--border', '--color-border', '--border-color',
      '--divider', '--outline', '--stroke', '--line', '--separator',
    ],
    key => /(?:^|-)(?:border|divider|outline|stroke|separator)(?:-color)?$/.test(key),
    canvas,
  );

  const selectorThemeMatch = /\[data-theme\s*=\s*["']?([^"'\]]+)["']?\]/i.exec(block.selector || '');
  const selectorName = selectorThemeMatch && !['dark', 'light'].includes(selectorThemeMatch[1].toLowerCase())
    ? selectorThemeMatch[1].replace(/[-_]+/g, ' ')
    : null;

  let modeHint = block.colorScheme;
  if (!modeHint && block.selector) {
    const lowerSel = block.selector.toLowerCase();
    if (/\bdark\b/.test(lowerSel) && !/\blight\b/.test(lowerSel)) modeHint = 'dark';
    else if (/\blight\b/.test(lowerSel) && !/\bdark\b/.test(lowerSel)) modeHint = 'light';
  }

  const radius = parsePxNumber(resolveCssVarValue(vars, '--ab-radius') || resolveCssVarValue(vars, '--radius-chat'), 0, 36);
  const composerRadius = parsePxNumber(resolveCssVarValue(vars, '--ab-composer-radius') || resolveCssVarValue(vars, '--radius-chat-composer'), 0, 36);
  const blur = parsePxNumber(resolveCssVarValue(vars, '--ab-blur') || resolveCssVarValue(vars, '--blur-chat'), 0, 24);

  return {
    ok: true,
    name: sanitizeThemeName(name ?? headerHint ?? selectorName, 'Imported CSS Theme'),
    modeHint,
    surfaceMatchHex: surfaceRef,
    extractedColors: {
      canvas,
      surface,
      userBg,
      assistantBg,
      composerBg,
      accent,
      foreground,
      border,
    },
    designHints: { radius, composerRadius, blur },
  };
}

function sameColorPolarity(hexA, hexB) {
  const darkA = relativeLuminance(hexA) < MODE_LUMINANCE_THRESHOLD;
  const darkB = relativeLuminance(hexB) < MODE_LUMINANCE_THRESHOLD;
  return darkA === darkB;
}

function buildTerminalExtractedColors({
  background,
  foreground,
  selectionBg,
  tabSurfaceBg = null,
  ansiBlack = null,
  ansiWhite = null,
  ansiBrightWhite = null,
  accent,
  border,
}) {
  const canvas = background || null;
  const isDarkBg = canvas
    ? relativeLuminance(canvas) < MODE_LUMINANCE_THRESHOLD
    : (foreground ? relativeLuminance(foreground) >= 0.4 : true);

  let surface = null;
  if (tabSurfaceBg && (!canvas || sameColorPolarity(tabSurfaceBg, canvas))) {
    surface = tabSurfaceBg;
  }
  if (!surface) {
    const ansiSurface = isDarkBg ? ansiBlack : ansiWhite;
    if (ansiSurface && (!canvas || sameColorPolarity(ansiSurface, canvas))) {
      surface = ansiSurface;
    }
  }
  if (!surface && selectionBg && (!canvas || sameColorPolarity(selectionBg, canvas))) {
    surface = selectionBg;
  }
  if (!surface) surface = canvas;

  const userBg = selectionBg || surface || canvas;
  const assistantBg = surface || canvas;
  const composerBg = surface || canvas;

  let resolvedFg = foreground;
  if (!resolvedFg) {
    const candidateFg = isDarkBg ? (ansiWhite || ansiBrightWhite) : ansiBlack;
    if (candidateFg && (!canvas || !sameColorPolarity(candidateFg, canvas))) {
      resolvedFg = candidateFg;
    }
  }

  return {
    surfaceMatchHex: canvas || surface,
    extractedColors: {
      canvas,
      surface,
      userBg,
      assistantBg,
      composerBg,
      accent: accent || null,
      foreground: resolvedFg || null,
      border: border || null,
    },
  };
}

function extractGhostty(parsed, { themeIndex = 0, name }) {
  if (themeIndex !== 0) {
    return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for Ghostty theme.`);
  }
  const opts = { allowBareHex: true };
  const get = key => {
    if (key.startsWith('palette:')) {
      return parsed.palette.get(Number(key.slice(8)));
    }
    return parsed.props.get(key);
  };

  const background = pickFirstColor(get, ['background'], null, { ...opts, minAlpha: 0.5 });
  const foreground = pickFirstColor(get, ['foreground'], background, opts);
  const selectionBg = pickFirstColor(get, ['selection-background'], background, opts);
  const ansiBlack = pickFirstColor(get, ['palette:0'], background, opts);
  const ansiWhite = pickFirstColor(get, ['palette:7'], background, opts);
  const ansiBrightWhite = pickFirstColor(get, ['palette:15'], background, opts);
  const accent = pickBestAccent(
    get,
    [
      'cursor-color',
      'palette:4',
      'palette:5',
      'palette:6',
      'palette:2',
      'palette:1',
      'palette:3',
      'palette:12',
      'palette:13',
      'palette:14',
      'palette:10',
      'palette:9',
      'palette:11',
    ],
    background,
    opts,
  );
  const border = pickFirstColor(
    get,
    ['split-divider-color', 'palette:8', 'selection-background', 'palette:0'],
    background,
    opts,
  );

  const built = buildTerminalExtractedColors({
    background,
    foreground,
    selectionBg,
    ansiBlack,
    ansiWhite,
    ansiBrightWhite,
    accent,
    border,
  });

  return {
    ok: true,
    name: sanitizeThemeName(name ?? parsed.headerHint, 'Imported Ghostty Theme'),
    modeHint: null,
    surfaceMatchHex: built.surfaceMatchHex,
    extractedColors: built.extractedColors,
    designHints: {},
  };
}

function extractKitty(parsed, { themeIndex = 0, name }) {
  if (themeIndex !== 0) {
    return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for Kitty theme.`);
  }
  const get = key => {
    if (key.startsWith('color')) {
      const m = KITTY_COLOR_SLOT_RE.exec(key);
      if (m) return parsed.palette.get(Number(m[1]));
    }
    return parsed.props.get(key);
  };

  const background = pickFirstColor(get, ['background'], null, { minAlpha: 0.5 });
  const foreground = pickFirstColor(get, ['foreground'], background);
  const selectionBg = pickFirstColor(get, ['selection_background'], background);
  const tabSurfaceBg = pickFirstColor(get, ['inactive_tab_background', 'tab_bar_background'], background);
  const ansiBlack = pickFirstColor(get, ['color0'], background);
  const ansiWhite = pickFirstColor(get, ['color7'], background);
  const ansiBrightWhite = pickFirstColor(get, ['color15'], background);
  const accent = pickBestAccent(
    get,
    [
      'active_tab_background',
      'cursor',
      'url_color',
      'active_border_color',
      'color4',
      'color5',
      'color6',
      'color2',
      'color1',
      'color3',
      'color12',
      'color13',
      'color14',
      'color10',
      'color9',
      'color11',
    ],
    background,
  );
  const border = pickFirstColor(
    get,
    ['inactive_border_color', 'active_border_color', 'color8', 'selection_background', 'color0'],
    background,
  );

  const built = buildTerminalExtractedColors({
    background,
    foreground,
    selectionBg,
    tabSurfaceBg,
    ansiBlack,
    ansiWhite,
    ansiBrightWhite,
    accent,
    border,
  });

  return {
    ok: true,
    name: sanitizeThemeName(name ?? parsed.headerHint, 'Imported Kitty Theme'),
    modeHint: null,
    surfaceMatchHex: built.surfaceMatchHex,
    extractedColors: built.extractedColors,
    designHints: {},
  };
}

function extractAlacritty(valuesMap, headerHint, { themeIndex = 0, name }) {
  if (themeIndex !== 0) {
    return fail('INVALID_THEME_INDEX', `themeIndex ${themeIndex} is out of range for Alacritty theme.`);
  }
  const opts = { allow0xHex: true };
  const get = key => valuesMap.get(key);

  const background = pickFirstColor(get, ['colors.primary.background'], null, { ...opts, minAlpha: 0.5 });
  const foreground = pickFirstColor(
    get,
    ['colors.primary.foreground', 'colors.primary.bright_foreground', 'colors.primary.dim_foreground'],
    background,
    opts,
  );
  const selectionBg = pickFirstColor(get, ['colors.selection.background'], background, opts);
  const ansiBlack = pickFirstColor(get, ['colors.normal.black'], background, opts);
  const ansiWhite = pickFirstColor(get, ['colors.normal.white'], background, opts);
  const ansiBrightWhite = pickFirstColor(get, ['colors.bright.white'], background, opts);
  const accent = pickBestAccent(
    get,
    [
      'colors.cursor.cursor',
      'colors.vi_mode_cursor.cursor',
      'colors.normal.blue',
      'colors.normal.magenta',
      'colors.normal.cyan',
      'colors.normal.green',
      'colors.normal.red',
      'colors.normal.yellow',
      'colors.bright.blue',
      'colors.bright.magenta',
      'colors.bright.cyan',
      'colors.bright.green',
      'colors.bright.red',
      'colors.bright.yellow',
    ],
    background,
    opts,
  );
  const border = pickFirstColor(
    get,
    ['colors.bright.black', 'colors.selection.background', 'colors.normal.black'],
    background,
    opts,
  );

  const built = buildTerminalExtractedColors({
    background,
    foreground,
    selectionBg,
    ansiBlack,
    ansiWhite,
    ansiBrightWhite,
    accent,
    border,
  });

  return {
    ok: true,
    name: sanitizeThemeName(name ?? headerHint, 'Imported Alacritty Theme'),
    modeHint: null,
    surfaceMatchHex: built.surfaceMatchHex,
    extractedColors: built.extractedColors,
    designHints: {},
  };
}

// ---------------------------------------------------------------------------
// Mode inference, palette harmony matching & WCAG AA+ recipe synthesis
// ---------------------------------------------------------------------------

function inferMode(extractedColors, modeHint, warnings) {
  const bg = extractedColors.canvas || extractedColors.surface || extractedColors.assistantBg || extractedColors.composerBg;
  if (modeHint === 'dark' || modeHint === 'light') {
    if (bg) {
      const lum = relativeLuminance(bg);
      const lumMode = lum < MODE_LUMINANCE_THRESHOLD ? 'dark' : 'light';
      if (lumMode !== modeHint) {
        warnings.push(`Theme metadata declared "${modeHint}" mode while background ${bg} appears ${lumMode}; keeping declared "${modeHint}" mode.`);
      }
    }
    return modeHint;
  }

  if (bg) {
    return relativeLuminance(bg) < MODE_LUMINANCE_THRESHOLD ? 'dark' : 'light';
  }
  if (extractedColors.foreground) {
    warnings.push('No background color was present; inferred mode from foreground luminance.');
    return relativeLuminance(extractedColors.foreground) >= 0.4 ? 'dark' : 'light';
  }
  if (extractedColors.accent) {
    warnings.push('No background color was present; inferred mode from accent luminance.');
    return relativeLuminance(extractedColors.accent) >= 0.3 ? 'dark' : 'light';
  }
  return 'dark';
}

function rankMaterials(mode, surfaceRefHex, accentRefHex) {
  const scored = MATERIAL_CATALOG.map(item => {
    const matBg = mode === 'dark' ? item.night : item.day;
    const surfaceDist = surfaceRefHex ? deltaE(surfaceRefHex, matBg) : 0;
    const accentDist = accentRefHex ? deltaE(accentRefHex, item.seed) : 0;
    return { item, score: surfaceDist + 0.28 * accentDist };
  });
  scored.sort((a, b) => a.score - b.score);
  return scored.map(entry => entry.item);
}

function inferSurfaceShape(radius) {
  if (radius === 0) return 'pixel';
  if (radius !== null && radius !== undefined) {
    if (radius >= 28) return 'pill';
    if (radius <= 9) return 'sharp';
  }
  return 'rounded';
}

function buildRecipe({ mode, material, accentHex, designHints, disableNameplate = false }) {
  const radius = designHints?.radius ?? null;
  const composerRadius = designHints?.composerRadius ?? null;
  const blur = designHints?.blur ?? (mode === 'dark' ? 12 : 8);
  const shape = inferSurfaceShape(radius);
  const accentSat = rgbToSaturation(parseHexColor(accentHex));
  const border = shape === 'pixel'
    ? 'pixel'
    : (material.border === 'glow-thin' && accentSat >= 0.22 ? 'glow-thin' : 'hairline');

  const surface = {
    shape,
    border,
    palette: material.palette,
    colorSource: 'custom',
    accent: accentHex,
    opacity: 0.94,
    blur,
    borderOpacity: 0.85,
    user: { opacity: 1 },
    assistant: { colorSource: 'follow-model', opacity: 0.94 },
    composer: { colorSource: 'follow-model', opacity: 0.94 },
  };
  if (radius !== null) surface.radius = radius;
  if (composerRadius !== null) surface.composer.radius = composerRadius;

  return normalizeRecipe({
    schemaVersion: 2,
    basePreset: material.basePreset,
    mode,
    persona: 'auto',
    status: 'auto',
    surface,
    backdrop: {
      ambient: 'none',
      effect: 'none',
      intensity: 0.4,
      wallpaper: '',
      dim: 0.25,
      blur: 0,
      respectHostNative: true,
      forceEffect: false,
    },
    typingFx: {
      effect: 'none',
      anchor: 'composer-rim',
      intensity: 0.6,
      palette: 'custom',
      accent: accentHex,
    },
    ornaments: {
      tail: 'none',
      innerFx: 'none',
      cornerCharm: 'none',
      composerTop: 'none',
    },
    mascot: {
      enabled: true,
      bindMode: 'per-model',
      singlePersona: 'gemini',
      assetPack: 'builtin-chibi',
      modelBindings: [],
      customAvatars: {},
      assistantPlacement: 'inline',
      composerPlacement: 'top-right',
      scale: 1,
      nameplate: disableNameplate ? 'none' : 'minimal',
      motion: 'reactive',
    },
    policy: {
      scope: 'bubbles+composer',
      assistantRestraint: 'balanced',
      dedupeTurnMascot: true,
      quietOnDialog: true,
    },
  }, { strict: true });
}

function upgradeAccentForContrast(initialAccent, mode, extractedBg, minRatio) {
  const stockHex = MODE_STOCK[mode];
  let accent = initialAccent;

  if (contrastRatio(accent, stockHex) < minRatio) {
    accent = suggestReadableAccent(accent, stockHex, { minRatio });
  }

  // Also ensure the accent is readable on the imported theme's own canvas when polarity matches.
  if (extractedBg) {
    const bgLum = relativeLuminance(extractedBg);
    const samePolarity = (mode === 'dark' && bgLum < MODE_LUMINANCE_THRESHOLD)
      || (mode === 'light' && bgLum >= MODE_LUMINANCE_THRESHOLD);
    if (samePolarity && contrastRatio(accent, extractedBg) < minRatio) {
      const candidate = suggestReadableAccent(accent, extractedBg, { minRatio });
      if (contrastRatio(candidate, stockHex) >= minRatio) {
        accent = candidate;
      }
    }
  }

  return accent;
}

function synthesizeAccessibleRecipe({ mode, extractedColors, surfaceMatchHex, designHints, minRatio, warnings }) {
  const stockHex = MODE_STOCK[mode];
  const rankedMaterials = rankMaterials(mode, surfaceMatchHex, extractedColors.accent);
  const rawAccent = extractedColors.accent;
  const initialAccent = rawAccent || rankedMaterials[0].seed;
  if (!rawAccent) {
    warnings.push(`No accent color was found; derived harmonious accent ${initialAccent} from the "${rankedMaterials[0].palette}" palette.`);
  }

  const extractedBg = extractedColors.canvas || extractedColors.surface;
  let accentHex = upgradeAccentForContrast(initialAccent, mode, extractedBg, minRatio);

  // Pick the closest material that passes all role checks (assistant, composer, nameplate).
  let selectedMaterial = rankedMaterials[0];
  let recipe = buildRecipe({ mode, material: selectedMaterial, accentHex, designHints });
  let contrast = auditRecipeContrast(recipe, { mode, minRatio });

  // If user-bubble or accent check failed (e.g. high AAA minRatio), refine accent using suggestReadableAccent.
  for (let attempt = 0; attempt < 4 && !contrast.ok; attempt++) {
    const accentFail = contrast.checks.find(c => !c.pass && c.role === 'accent');
    const userFail = contrast.checks.find(c => !c.pass && c.role === 'user');
    if (accentFail) {
      accentHex = suggestReadableAccent(accentHex, stockHex, { minRatio });
    } else if (userFail) {
      const candidate = suggestReadableAccent(accentHex, userFail.foreground, { minRatio });
      if (contrastRatio(candidate, stockHex) >= minRatio) {
        accentHex = candidate;
      } else {
        // Pick highest contrast pole on stockHex (#ffffff in dark, #000000 in light).
        accentHex = mode === 'dark' ? '#ffffff' : '#000000';
      }
    } else {
      break;
    }
    recipe = buildRecipe({ mode, material: selectedMaterial, accentHex, designHints });
    contrast = auditRecipeContrast(recipe, { mode, minRatio });
  }

  // If assistant/composer/nameplate failed (only possible when minRatio > 5.47, e.g. AAA 7:1),
  // search ranked materials for the closest passing material.
  if (!contrast.ok) {
    for (const candidateMat of rankedMaterials) {
      const candidateRecipe = buildRecipe({ mode, material: candidateMat, accentHex, designHints });
      const candidateContrast = auditRecipeContrast(candidateRecipe, { mode, minRatio });
      if (candidateContrast.ok) {
        selectedMaterial = candidateMat;
        recipe = candidateRecipe;
        contrast = candidateContrast;
        break;
      }
    }
  }

  // If nameplate is still the sole failing check at high minRatio (e.g. light-mode AAA >= 7:1),
  // disable nameplate so the recipe achieves full compliance.
  if (!contrast.ok && contrast.checks.every(c => c.pass || c.role === 'nameplate')) {
    const noNameplateRecipe = buildRecipe({
      mode,
      material: selectedMaterial,
      accentHex,
      designHints,
      disableNameplate: true,
    });
    const noNameplateContrast = auditRecipeContrast(noNameplateRecipe, { mode, minRatio });
    if (noNameplateContrast.ok) {
      recipe = noNameplateRecipe;
      contrast = noNameplateContrast;
      warnings.push(`Disabled mascot nameplate to satisfy strict ${minRatio}:1 contrast requirement.`);
    }
  }

  if (rawAccent && accentHex !== rawAccent) {
    const beforeRatio = contrastRatio(rawAccent, stockHex);
    const afterRatio = contrastRatio(accentHex, stockHex);
    const level = minRatio >= 7 ? 'AAA' : 'AA';
    warnings.push(
      `Auto-adjusted low-contrast accent from ${rawAccent} (${beforeRatio.toFixed(2)}:1 on ${stockHex}) `
      + `to ${accentHex} (${afterRatio.toFixed(2)}:1) to meet WCAG ${level} (>= ${minRatio}:1).`,
    );
  }

  if (!contrast.ok) {
    warnings.push(
      `Requested minRatio (${minRatio}:1) exceeds the maximum achievable contrast (${contrast.minRatio.toFixed(2)}:1) on host ${mode} surface ${stockHex}.`,
    );
  }

  return { recipe, contrast };
}

// ---------------------------------------------------------------------------
// Public API: importExternalTheme
// ---------------------------------------------------------------------------

/**
 * Import an external VS Code, Cursor, Zed, Base16/Base24, CSS `:root`/`@theme`,
 * Ghostty, Kitty, or Alacritty theme into a validated, WCAG 2.1 AA+ Agent Bubbles
 * recipe without throwing on hostile or malformed input.
 *
 * @param {string | Record<string, unknown>} input
 * @param {object} [options]
 * @param {'auto' | 'vscode' | 'zed' | 'base16' | 'css-vars' | 'ghostty' | 'kitty' | 'alacritty'} [options.format='auto']
 * @param {number} [options.themeIndex=0]
 * @param {string} [options.name]
 * @param {number} [options.minRatio=4.5]
 * @param {number} [options.maxBytes=524288]
 */
export function importExternalTheme(input, options = {}) {
  const warnings = [];
  const opts = options === undefined ? {} : options;
  if (!isPlainObject(opts)) {
    return fail('INVALID_OPTIONS', 'Expected options to be a plain object.', warnings);
  }

  const formatOpt = opts.format ?? 'auto';
  if (typeof formatOpt !== 'string' || !IMPORT_THEME_FORMATS.includes(formatOpt)) {
    return fail(
      'UNSUPPORTED_FORMAT',
      `Unsupported import format "${String(formatOpt)}". Expected one of: ${IMPORT_THEME_FORMATS.join(', ')}.`,
      warnings,
    );
  }

  const themeIndex = opts.themeIndex ?? 0;
  if (typeof themeIndex !== 'number' || !Number.isInteger(themeIndex) || themeIndex < 0) {
    return fail('INVALID_OPTIONS', 'Expected themeIndex to be a non-negative integer.', warnings);
  }

  const minRatio = opts.minRatio ?? 4.5;
  if (typeof minRatio !== 'number' || !Number.isFinite(minRatio) || minRatio < 1 || minRatio > 21) {
    return fail('INVALID_OPTIONS', 'Expected minRatio to be a finite number between 1 and 21.', warnings);
  }

  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  if (typeof maxBytes !== 'number' || !Number.isFinite(maxBytes) || maxBytes <= 0) {
    return fail('INVALID_OPTIONS', 'Expected maxBytes to be a positive finite number.', warnings);
  }

  const customName = opts.name !== undefined && opts.name !== null ? String(opts.name) : undefined;

  let parsedObj = null;
  let parsedCss = null;
  let parsedBase16Yaml = null;
  let parsedGhostty = null;
  let parsedKitty = null;
  let parsedAlacritty = null;
  let resolvedFormat = formatOpt === 'auto' ? null : formatOpt;

  if (typeof input === 'string') {
    if (input.length > maxBytes || byteLength(input) > maxBytes) {
      return fail('INPUT_TOO_LARGE', `Theme input exceeds maximum size of ${maxBytes} bytes.`, warnings);
    }
    const trimmed = input.trim();
    if (!trimmed) {
      return fail('INVALID_INPUT', 'Theme input string is empty.', warnings);
    }

    if (resolvedFormat === 'vscode' || resolvedFormat === 'zed') {
      const parsed = parseJsoncSafe(trimmed, maxBytes);
      if (!parsed.ok) return parsed;
      parsedObj = parsed.data;
    } else if (resolvedFormat === 'base16') {
      if (startsLikeJsonObject(trimmed)) {
        const parsed = parseJsoncSafe(trimmed, maxBytes);
        if (!parsed.ok) return parsed;
        parsedObj = parsed.data;
      } else {
        const yaml = parseBase16Yaml(trimmed);
        if (!yaml.ok) return yaml;
        parsedBase16Yaml = yaml;
      }
    } else if (resolvedFormat === 'css-vars') {
      const css = parseCssBlocks(trimmed);
      if (!css.ok) return css;
      parsedCss = css;
    } else if (resolvedFormat === 'ghostty') {
      const ghostty = parseGhosttyConfig(trimmed);
      if (!ghostty.ok) return ghostty;
      parsedGhostty = ghostty;
    } else if (resolvedFormat === 'kitty') {
      const kitty = parseKittyConfig(trimmed);
      if (!kitty.ok) return kitty;
      if (kitty.dangerousKeyFound) {
        return fail('PROTOTYPE_POLLUTION', `Disallowed prototype-polluting key "${kitty.dangerousKeyFound}" in Kitty config.`, warnings);
      }
      parsedKitty = kitty;
    } else if (resolvedFormat === 'alacritty') {
      const alac = parseAlacrittyToml(trimmed);
      if (!alac.ok) return alac;
      if (alac.hasSyntaxError) {
        return fail('PARSE_ERROR', 'Invalid Alacritty TOML syntax.', warnings);
      }
      parsedAlacritty = alac;
    } else {
      // Auto-detect format with accurate error reporting on hostile/malformed inputs.
      if (startsLikeJsonObject(trimmed)) {
        const parsed = parseJsoncSafe(trimmed, maxBytes);
        if (!parsed.ok) return parsed;
        parsedObj = parsed.data;
        resolvedFormat = detectObjectFormat(parsedObj);
      } else {
        let cssError = null;
        if (trimmed.includes('--') || /^(?::root\b|@theme\b|\[data-theme\b|\/\*)/i.test(trimmed)) {
          const css = parseCssBlocks(trimmed);
          if (!css.ok) {
            cssError = css;
          } else if (css.blocks.some(block => cssBlockHasColors(block.vars))) {
            parsedCss = css;
            resolvedFormat = 'css-vars';
          }
        }
        if (!resolvedFormat) {
          const alac = parseAlacrittyToml(trimmed);
          if (!alac.ok) return alac;
          if (alac.hasAlacrittyHint && alac.hasSyntaxError) {
            return fail('PARSE_ERROR', 'Invalid Alacritty TOML syntax.', warnings);
          }
          if (isAlacrittyToml(alac)) {
            parsedAlacritty = alac;
            resolvedFormat = 'alacritty';
          }
        }
        if (!resolvedFormat) {
          const yaml = parseBase16Yaml(trimmed);
          if (!yaml.ok) return yaml;
          if (isBase16PaletteMap(yaml.palette, yaml.meta)) {
            parsedBase16Yaml = yaml;
            resolvedFormat = 'base16';
          }
        }
        if (!resolvedFormat) {
          const ghostty = parseGhosttyConfig(trimmed);
          if (!ghostty.ok) return ghostty;
          if (isGhosttyConfig(ghostty)) {
            parsedGhostty = ghostty;
            resolvedFormat = 'ghostty';
          }
        }
        if (!resolvedFormat) {
          const kitty = parseKittyConfig(trimmed);
          if (!kitty.ok) return kitty;
          if (isKittyConfig(kitty)) {
            parsedKitty = kitty;
            resolvedFormat = 'kitty';
          }
        }
        if (!resolvedFormat && cssError) {
          return cssError;
        }
      }
    }
  } else if (input !== null && typeof input === 'object' && !Array.isArray(input)) {
    const safety = scanObjectSafety(input, maxBytes);
    if (!safety.ok) return safety;
    parsedObj = input;
    if (!resolvedFormat) {
      resolvedFormat = detectObjectFormat(parsedObj);
    }
  } else {
    return fail('INVALID_INPUT', 'Expected a theme string (JSON/JSONC, YAML, CSS, TOML, or terminal config) or plain object.', warnings);
  }

  if (!resolvedFormat || !CONCRETE_FORMATS.has(resolvedFormat)) {
    return fail(
      'UNKNOWN_FORMAT',
      'Unable to recognize theme format. Supported formats: vscode, zed, base16, css-vars, ghostty, kitty, alacritty.',
      warnings,
    );
  }

  let extracted;
  if (resolvedFormat === 'vscode') {
    if (!parsedObj) return fail('UNKNOWN_FORMAT', 'VS Code theme input must be a JSON/JSONC object.', warnings);
    extracted = extractVsCode(parsedObj, { themeIndex, name: customName });
  } else if (resolvedFormat === 'zed') {
    if (!parsedObj) return fail('UNKNOWN_FORMAT', 'Zed theme input must be a JSON/JSONC theme family object.', warnings);
    extracted = extractZed(parsedObj, { themeIndex, name: customName });
  } else if (resolvedFormat === 'base16') {
    let paletteMap;
    let metaMap;
    if (parsedBase16Yaml) {
      paletteMap = parsedBase16Yaml.palette;
      metaMap = parsedBase16Yaml.meta;
    } else if (parsedObj) {
      const b16 = extractBase16FromObject(parsedObj);
      paletteMap = b16.palette;
      metaMap = b16.meta;
    } else {
      return fail('UNKNOWN_FORMAT', 'Base16 theme input must be YAML or JSON.', warnings);
    }
    if (!isBase16PaletteMap(paletteMap, metaMap)) {
      return fail('NO_COLORS_FOUND', 'No valid Base16/Base24 palette entries (base00..base0F) were found.', warnings);
    }
    extracted = extractBase16(paletteMap, metaMap, { themeIndex, name: customName });
  } else if (resolvedFormat === 'css-vars') {
    if (parsedCss) {
      extracted = extractCssVars(parsedCss.blocks, parsedCss.headerHint, { themeIndex, name: customName });
    } else if (parsedObj) {
      const vars = new Map();
      let colorScheme = null;
      for (const [k, v] of Object.entries(parsedObj)) {
        if (typeof v !== 'string') continue;
        const lower = k.toLowerCase();
        if (lower === 'color-scheme' && (v === 'dark' || v === 'light')) colorScheme = v;
        else if (CSS_PROP_NAME_RE.test(k)) vars.set(lower, v);
      }
      extracted = extractCssVars([{ selector: ':root', vars, colorScheme }], null, { themeIndex, name: customName });
    } else {
      return fail('UNKNOWN_FORMAT', 'CSS custom property theme input must be a CSS string or variable map object.', warnings);
    }
  } else if (resolvedFormat === 'ghostty') {
    if (!parsedGhostty) {
      return fail('UNKNOWN_FORMAT', 'Ghostty theme input must be a Ghostty config string.', warnings);
    }
    if (parsedGhostty.recognizedColorCount < 1) {
      return fail('NO_COLORS_FOUND', 'No valid Ghostty theme colors were found.', warnings);
    }
    extracted = extractGhostty(parsedGhostty, { themeIndex, name: customName });
  } else if (resolvedFormat === 'kitty') {
    if (!parsedKitty) {
      return fail('UNKNOWN_FORMAT', 'Kitty theme input must be a Kitty config string.', warnings);
    }
    if (parsedKitty.recognizedColorCount < 1) {
      return fail('NO_COLORS_FOUND', 'No valid Kitty theme colors were found.', warnings);
    }
    extracted = extractKitty(parsedKitty, { themeIndex, name: customName });
  } else if (resolvedFormat === 'alacritty') {
    if (parsedAlacritty) {
      if (parsedAlacritty.alacrittyColorCount < 1) {
        return fail('NO_COLORS_FOUND', 'No valid Alacritty theme colors were found.', warnings);
      }
      extracted = extractAlacritty(parsedAlacritty.values, parsedAlacritty.headerHint, { themeIndex, name: customName });
    } else if (parsedObj) {
      const alacObj = extractAlacrittyFromObject(parsedObj);
      if (alacObj.alacrittyColorCount < 1) {
        return fail('NO_COLORS_FOUND', 'No valid Alacritty theme colors were found.', warnings);
      }
      extracted = extractAlacritty(alacObj.values, null, { themeIndex, name: customName });
    } else {
      return fail('UNKNOWN_FORMAT', 'Alacritty theme input must be a TOML string or structured colors object.', warnings);
    }
  }

  if (!extracted || !extracted.ok) {
    return extracted || fail('UNKNOWN_FORMAT', 'Failed to extract colors from theme input.', warnings);
  }

  const hasAnyColor = Object.values(extracted.extractedColors).some(Boolean);
  if (!hasAnyColor) {
    return fail('NO_COLORS_FOUND', `Recognized "${resolvedFormat}" structure, but no valid colors could be extracted.`, warnings);
  }

  const mode = inferMode(extracted.extractedColors, extracted.modeHint, warnings);
  const { recipe, contrast } = synthesizeAccessibleRecipe({
    mode,
    extractedColors: extracted.extractedColors,
    surfaceMatchHex: extracted.surfaceMatchHex,
    designHints: extracted.designHints,
    minRatio,
    warnings,
  });

  const validation = validateRecipe(recipe, { strict: true });
  if (!validation.valid) {
    const firstErr = validation.errors[0]?.message || 'Recipe failed strict schema validation.';
    return fail('VALIDATION_FAILED', firstErr, warnings);
  }

  return {
    ok: true,
    format: resolvedFormat,
    name: extracted.name,
    mode,
    recipe,
    extractedColors: extracted.extractedColors,
    contrast,
    warnings,
  };
}

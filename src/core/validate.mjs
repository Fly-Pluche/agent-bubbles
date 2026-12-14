import { BUILTIN_PRESETS } from '../presets/index.mjs';
import { REGISTRY } from './registry.mjs';
import { normalizeRecipe } from './recipe.mjs';
import { normalizeStatus } from './detect.mjs';
import { sanitizeImageUrl } from '../personas/assets.mjs';
import { validModelId, matchModel, modelPattern, modelEntries } from '../modules/mascot/matcher.mjs';

export const VALIDATION_LIMITS = Object.freeze({
  maxJsonDepth: 10,
  maxTotalBytes: 512 * 1024,
  maxInlineAssetBytes: 128 * 1024,
  maxTotalInlineAssetBytes: 256 * 1024,
  maxModelBindings: 32,
  maxMatchPatterns: 16,
  maxPatternLength: 120,
  maxMetaTextChars: 300,
});

const PRESET_IDS = Object.freeze(Object.keys(BUILTIN_PRESETS));
const COLOR_MODES = Object.freeze(['auto', 'light', 'dark']);
const CANONICAL_STATUSES = Object.freeze(['auto', 'idle', 'thinking', 'done', 'error']);
const SNOWFALL_CHOICES = Object.freeze(['off', 'gentle', 'blizzard']);
const AVATAR_SLOTS = Object.freeze(['default', 'idle', 'thinking', 'done', 'error']);
const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ACTIVE_SVG_RE = /<script\b|<foreignObject\b|<iframe\b|<object\b|<embed\b|<handler\b|<set\b|<animate[^>]*attributeName\s*=\s*["']?(?:href|xlink:href|on)|<use\b[^>]*\b(?:xlink:)?href\s*=\s*["']?\s*(?:https?:|data:|javascript:|vbscript:)|\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*(?:text\/html|image\/svg)|@import\b/i;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const ENCODER = new TextEncoder();
const DECODER = new TextDecoder('utf-8', { fatal: false });
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const XML_NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  colon: ':', tab: '\t', newline: '\n',
};

const CANONICAL_TOP_KEYS = new Set([
  '$schema', 'schemaVersion', 'meta', 'basePreset', 'mode', 'persona', 'status',
  'surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'policy', 'models',
]);

const DEPRECATED_TOP_KEYS = new Set([
  'preset', 'skin', 'scope', 'snowfall', 'snowIntensity',
  'showComposerMascot', 'characterPack', 'customAvatars', 'modelBindings', 'recipe',
]);

const META_KEYS = new Set([
  'id', 'name', 'nameZh', 'description', 'descriptionZh', 'author', 'authorUrl',
  'license', 'homepage', 'version', 'published', 'tags', 'previewMode',
  'previewPersona', 'sourcePreset', 'host',
]);

const SURFACE_ROLE_KEYS = new Set([
  'shape', 'border', 'palette', 'colorSource', 'accent',
  'opacity', 'blur', 'borderOpacity', 'radius', 'minHeight', 'focusGlow',
]);

const SURFACE_KEYS = new Set([...SURFACE_ROLE_KEYS, 'user', 'assistant', 'composer']);

const BACKDROP_KEYS = new Set([
  'ambient', 'effect', 'intensity', 'wallpaper', 'dim', 'blur',
  'respectHostNative', 'forceEffect',
]);

const TYPING_FX_KEYS = new Set(['effect', 'anchor', 'intensity', 'palette', 'accent']);
const ORNAMENT_KEYS = new Set(['tail', 'innerFx', 'cornerCharm', 'composerTop']);
const MASCOT_KEYS = new Set([
  'enabled', 'bindMode', 'singlePersona', 'assetPack', 'modelBindings',
  'customAvatars', 'assistantPlacement', 'composerPlacement', 'scale', 'nameplate', 'motion',
]);
const POLICY_KEYS = new Set(['scope', 'assistantRestraint', 'dedupeTurnMascot', 'quietOnDialog', 'statusSignal']);
const MODEL_BINDING_KEYS = new Set(['id', 'name', 'character', 'accent', 'accentDark', 'avatars', 'match']);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null || Object.prototype.toString.call(value) === '[object Object]';
}

function byteLength(str) {
  return ENCODER.encode(str).byteLength;
}

function joinPath(base, key) {
  return base ? `${base}.${key}` : key;
}

function decodeXmlEntities(text) {
  let current = text;
  for (let pass = 0; pass < 2; pass++) {
    const next = current
      .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '\uFFFD';
      })
      .replace(/&#(\d+);?/g, (_, dec) => {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '\uFFFD';
      })
      .replace(/&(amp|lt|gt|quot|apos|colon|tab|newline);/gi, (_, name) => XML_NAMED_ENTITIES[name.toLowerCase()]);
    if (next === current) break;
    current = next;
  }
  return current;
}

function decodeSvgDataUrl(dataUrl) {
  const match = /^data:image\/svg\+xml([^,]*),([\s\S]*)$/i.exec(dataUrl);
  if (!match) return { ok: false, text: '' };
  const [, params, payload] = match;
  if (/;base64/i.test(params)) {
    const compact = payload.replace(/\s+/g, '');
    if (!compact || compact.length % 4 === 1 || !BASE64_RE.test(compact)) {
      return { ok: false, text: '' };
    }
    try {
      const binary = atob(compact);
      const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
      return { ok: true, text: DECODER.decode(bytes) };
    } catch {
      return { ok: false, text: '' };
    }
  }
  try {
    return { ok: true, text: decodeURIComponent(payload) };
  } catch {
    return { ok: false, text: '' };
  }
}

function hasUnsafeSvgContent(svgText) {
  const normalized = decodeXmlEntities(svgText);
  return ACTIVE_SVG_RE.test(normalized) || ACTIVE_SVG_RE.test(normalized.replace(/[\x00-\x1f\x7f]+/g, ''));
}

function isSafeHttpUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Validate an Agent Bubbles theme recipe without throwing on invalid input.
 * Works identically in Node.js and browsers (zero `node:*` dependencies).
 *
 * @param {unknown} input
 * @param {object} [options]
 * @param {boolean} [options.strict=false] Escalate unknown keys, oversized inline assets, SVG data URLs, and insecure URLs to errors.
 * @param {boolean} [options.allowUnknownKeys] Override unknown-key handling (defaults to warning in default mode, error in strict mode).
 * @param {boolean} [options.allowRemoteAssets=true] Set false to reject remote HTTP(S) image URLs.
 * @param {boolean} [options.allowSvgDataUrls] Set true to allow clean SVG data URLs in strict mode, or false to reject even in default mode.
 * @param {boolean} [options.allowDeprecated=true] Set false to reject deprecated v1 top-level fields.
 * @param {number} [options.maxInlineAssetBytes] Override per-asset inline data URL byte budget.
 * @param {number} [options.maxTotalInlineAssetBytes] Override total inline data URL byte budget.
 * @param {number} [options.maxTotalBytes] Override serialized recipe byte budget.
 * @param {number} [options.maxDepth] Override maximum JSON nesting depth.
 * @returns {{ valid: boolean, errors: Array<{ path: string, code: string, message: string }>, warnings: Array<{ path: string, code: string, message: string }>, normalized: object | null }}
 */
export function validateRecipe(input, options = {}) {
  const opts = isPlainObject(options) ? options : {};
  const strict = opts.strict === true;
  const allowUnknownKeys = opts.allowUnknownKeys ?? !strict;
  const allowRemoteAssets = opts.allowRemoteAssets ?? true;
  const allowSvgDataUrls = opts.allowSvgDataUrls;
  const allowDeprecated = opts.allowDeprecated ?? true;
  const maxInlineAssetBytes = Number.isFinite(opts.maxInlineAssetBytes) && opts.maxInlineAssetBytes > 0
    ? opts.maxInlineAssetBytes : VALIDATION_LIMITS.maxInlineAssetBytes;
  const maxTotalInlineAssetBytes = Number.isFinite(opts.maxTotalInlineAssetBytes) && opts.maxTotalInlineAssetBytes > 0
    ? opts.maxTotalInlineAssetBytes : VALIDATION_LIMITS.maxTotalInlineAssetBytes;
  const maxTotalBytes = Number.isFinite(opts.maxTotalBytes) && opts.maxTotalBytes > 0
    ? opts.maxTotalBytes : VALIDATION_LIMITS.maxTotalBytes;
  const maxDepth = Number.isFinite(opts.maxDepth) && opts.maxDepth > 0
    ? opts.maxDepth : VALIDATION_LIMITS.maxJsonDepth;

  const errors = [];
  const warnings = [];
  let totalInlineAssetBytes = 0;

  function addError(path, code, message) {
    errors.push({ path: path || '$', code, message });
  }

  function addWarning(path, code, message) {
    warnings.push({ path: path || '$', code, message });
  }

  function addPolicyIssue(path, code, message, isError) {
    if (isError) addError(path, code, message);
    else addWarning(path, code, message);
  }

  if (!isPlainObject(input)) {
    addError('$', 'INVALID_TYPE', 'Expected a recipe JSON object.');
    return { valid: false, errors, warnings, normalized: null };
  }

  // Structural safety pass: cycles, nesting depth, and prototype-pollution keys.
  let hasCycle = false;
  let depthExceeded = false;
  const activeAncestors = new WeakSet();

  function scanTree(node, path, depth) {
    if (node === null || typeof node !== 'object') return;
    if (activeAncestors.has(node)) {
      hasCycle = true;
      addError(path || '$', 'CIRCULAR_REFERENCE', 'Recipe contains a circular object reference.');
      return;
    }
    if (depth > maxDepth) {
      if (!depthExceeded) {
        depthExceeded = true;
        addError(path || '$', 'MAX_DEPTH_EXCEEDED', `Recipe exceeds maximum nesting depth of ${maxDepth}.`);
      }
      return;
    }
    activeAncestors.add(node);
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        scanTree(node[i], `${path || '$'}[${i}]`, depth + 1);
      }
    } else {
      const ownKeys = Object.getOwnPropertyNames(node);
      for (const key of ownKeys) {
        const childPath = joinPath(path, key);
        if (DANGEROUS_KEYS.has(key)) {
          addError(childPath, 'FORBIDDEN_KEY', `Disallowed prototype-polluting key "${key}".`);
          continue;
        }
        scanTree(node[key], childPath, depth + 1);
      }
    }
    activeAncestors.delete(node);
  }

  scanTree(input, '', 1);
  if (hasCycle) {
    return { valid: false, errors, warnings, normalized: null };
  }

  try {
    const serialized = JSON.stringify(input);
    if (typeof serialized === 'string') {
      const bytes = byteLength(serialized);
      if (bytes > maxTotalBytes) {
        addPolicyIssue('$', 'OVERSIZED_RECIPE',
          `Serialized recipe size (${bytes} bytes) exceeds recommended limit of ${maxTotalBytes} bytes.`, strict);
      }
    }
  } catch {
    addError('$', 'INVALID_STRUCTURE', 'Recipe could not be serialized as JSON.');
  }

  function checkKnownKeys(obj, allowed, path, deprecated = null) {
    for (const key of Object.keys(obj)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      const keyPath = joinPath(path, key);
      if (allowed.has(key)) continue;
      if (deprecated && deprecated.has(key)) {
        addPolicyIssue(keyPath, 'DEPRECATED_FIELD',
          `Field "${keyPath}" is a legacy v1 alias; prefer the schemaVersion 2 nested structure.`, !allowDeprecated);
        continue;
      }
      addPolicyIssue(keyPath, 'UNKNOWN_KEY', `Unknown property "${keyPath}".`, !allowUnknownKeys);
    }
  }

  function checkChoice(value, choices, path) {
    if (typeof value !== 'string') {
      addError(path, 'INVALID_TYPE', `Expected a string for "${path}".`);
      return false;
    }
    if (!choices.includes(value)) {
      addError(path, 'INVALID_ENUM', `Unknown value ${JSON.stringify(value)} for "${path}". Expected one of: ${choices.join(', ')}.`);
      return false;
    }
    return true;
  }

  function checkNumber(value, min, max, path, { nullable = false } = {}) {
    if (nullable && value === null) return true;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      addError(path, 'INVALID_TYPE', `Expected a finite number${nullable ? ' or null' : ''} for "${path}".`);
      return false;
    }
    if (value < min || value > max) {
      addError(path, 'OUT_OF_RANGE', `Value ${value} for "${path}" is out of range (${min}..${max}).`);
      return false;
    }
    return true;
  }

  function checkBoolean(value, path) {
    if (typeof value !== 'boolean') {
      addError(path, 'INVALID_TYPE', `Expected a boolean for "${path}".`);
      return false;
    }
    return true;
  }

  function checkHexColor(value, path) {
    if (typeof value !== 'string') {
      addError(path, 'INVALID_TYPE', `Expected a HEX color string for "${path}".`);
      return false;
    }
    if (!HEX_COLOR_RE.test(value)) {
      addError(path, 'INVALID_HEX_COLOR', `Invalid HEX color ${JSON.stringify(value)} for "${path}" (expected #RGB or #RRGGBB).`);
      return false;
    }
    return true;
  }

  function checkImageUrl(value, path, { wallpaper = false, allowEmpty = false } = {}) {
    if (typeof value !== 'string') {
      addError(path, 'INVALID_TYPE', `Expected an image URL string for "${path}".`);
      return false;
    }
    if (value === '') {
      if (allowEmpty) return true;
      addError(path, 'UNSAFE_URL', `Image URL for "${path}" cannot be empty.`);
      return false;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      addError(path, 'UNSAFE_URL', `Image URL for "${path}" cannot be whitespace-only.`);
      return false;
    }
    const sanitized = sanitizeImageUrl(trimmed, { wallpaper });
    if (!sanitized) {
      addError(path, 'UNSAFE_URL', `Invalid or disallowed image URL for "${path}".`);
      return false;
    }
    if (/^data:/i.test(sanitized)) {
      const assetBytes = byteLength(sanitized);
      totalInlineAssetBytes += assetBytes;
      if (assetBytes > maxInlineAssetBytes) {
        addPolicyIssue(path, 'OVERSIZED_ASSET',
          `Inline image asset at "${path}" (${assetBytes} bytes) exceeds limit of ${maxInlineAssetBytes} bytes.`, strict);
      }
      if (/^data:image\/svg\+xml/i.test(sanitized)) {
        const decoded = decodeSvgDataUrl(sanitized);
        if (!decoded.ok) {
          addError(path, 'UNSAFE_DATA_URL', `Malformed or undecodable inline SVG data URL at "${path}".`);
          return false;
        }
        if (hasUnsafeSvgContent(decoded.text)) {
          addError(path, 'UNSAFE_DATA_URL', `Inline SVG data URL at "${path}" contains disallowed active script, entity-obfuscated scheme, or event handler content.`);
          return false;
        }
        const rejectCleanSvg = allowSvgDataUrls === false || (strict && allowSvgDataUrls !== true);
        addPolicyIssue(path, rejectCleanSvg ? 'UNSAFE_DATA_URL' : 'SVG_DATA_URL',
          `Inline SVG data URL at "${path}" is discouraged for portable themes; use WebP/PNG raster assets instead.`, rejectCleanSvg);
      }
      return true;
    }
    if (/^http:\/\//i.test(sanitized)) {
      addPolicyIssue(path, 'INSECURE_URL', `Insecure HTTP image URL at "${path}"; prefer HTTPS or inline raster assets.`, strict || !allowRemoteAssets);
      return true;
    }
    if (/^https:\/\//i.test(sanitized)) {
      if (!allowRemoteAssets) {
        addError(path, 'REMOTE_ASSET', `Remote image URL at "${path}" is not allowed when allowRemoteAssets is false.`);
        return false;
      }
      if (strict) {
        addWarning(path, 'REMOTE_ASSET', `Remote HTTPS image URL at "${path}" may fail offline in community themes.`);
      }
      return true;
    }
    // Relative asset path safety checks (reject absolute filesystem paths or traversal segments).
    if (sanitized.startsWith('/') || /^[a-zA-Z]:/.test(sanitized) || /(?:^|\/)\.\.(?:\/|$)/.test(sanitized)) {
      addError(path, 'UNSAFE_URL', `Disallowed absolute or path-traversal image path at "${path}".`);
      return false;
    }
    return true;
  }

  function validateAvatarSlots(slots, path, { allowNull = true } = {}) {
    if (allowNull && slots === null) return;
    if (typeof slots === 'string') {
      checkImageUrl(slots, path, { wallpaper: false, allowEmpty: false });
      return;
    }
    if (!isPlainObject(slots)) {
      addError(path, 'INVALID_TYPE', `Expected an avatar URL string or slot object for "${path}".`);
      return;
    }
    for (const [slot, asset] of Object.entries(slots)) {
      if (DANGEROUS_KEYS.has(slot)) continue;
      const slotPath = joinPath(path, slot);
      if (!AVATAR_SLOTS.includes(slot)) {
        addError(slotPath, 'UNKNOWN_AVATAR_SLOT', `Unknown avatar slot "${slot}" at "${slotPath}". Expected one of: ${AVATAR_SLOTS.join(', ')}.`);
        continue;
      }
      if (asset === null) continue;
      checkImageUrl(asset, slotPath, { wallpaper: false, allowEmpty: false });
    }
  }

  function validateCustomAvatars(table, path, { allowNull = false } = {}) {
    if (allowNull && table === null) return;
    if (!isPlainObject(table)) {
      addError(path, 'INVALID_TYPE', `Expected an object mapping model IDs to avatar slots for "${path}".`);
      return;
    }
    for (const [id, slots] of Object.entries(table)) {
      if (DANGEROUS_KEYS.has(id)) continue;
      const entryPath = joinPath(path, id);
      if (!validModelId(id)) {
        addError(entryPath, 'INVALID_MODEL_ID', `Invalid model ID ${JSON.stringify(id)} at "${entryPath}".`);
        continue;
      }
      validateAvatarSlots(slots, entryPath, { allowNull: true });
    }
  }

  function validateMatchRule(rule, path) {
    if (typeof rule === 'string') {
      if (!rule.trim()) {
        addError(path, 'INVALID_MATCH_RULE', `Match pattern at "${path}" cannot be empty.`);
        return;
      }
      if (rule.length > VALIDATION_LIMITS.maxPatternLength) {
        addError(path, 'UNSAFE_REGEX', `Match pattern at "${path}" exceeds ${VALIDATION_LIMITS.maxPatternLength} characters.`);
        return;
      }
    } else if (isPlainObject(rule)) {
      const allowedMatchKeys = new Set(['regex', 'flags']);
      checkKnownKeys(rule, allowedMatchKeys, path);
      if (typeof rule.regex !== 'string' || !rule.regex) {
        addError(joinPath(path, 'regex'), 'INVALID_TYPE', `Expected a non-empty regex string at "${joinPath(path, 'regex')}".`);
        return;
      }
      if (rule.flags !== undefined && (typeof rule.flags !== 'string' || !/^[dgimsuy]*$/.test(rule.flags))) {
        addError(joinPath(path, 'flags'), 'INVALID_REGEX', `Invalid RegExp flags at "${joinPath(path, 'flags')}".`);
        return;
      }
    } else if (!(rule instanceof RegExp)) {
      addError(path, 'INVALID_TYPE', `Expected a keyword string, /regex/ string, or { regex, flags } object at "${path}".`);
      return;
    }
    try {
      modelPattern(rule);
    } catch (error) {
      addError(path, 'UNSAFE_REGEX', `Invalid or unsafe match pattern at "${path}": ${error.message}`);
    }
  }

  function validateModelBindings(table, path) {
    const validCollected = [];
    const isArray = Array.isArray(table);
    if (!isArray && !isPlainObject(table)) {
      addError(path, 'INVALID_TYPE', `Expected an array or model-keyed object for "${path}".`);
      return validCollected;
    }
    const entries = isArray
      ? table.map((item, idx) => ({ item, itemPath: `${path}[${idx}]`, mapKey: null }))
      : Object.entries(table).filter(([k]) => !DANGEROUS_KEYS.has(k)).map(([k, item]) => ({ item, itemPath: joinPath(path, k), mapKey: k }));

    if (entries.length > VALIDATION_LIMITS.maxModelBindings) {
      addError(path, 'TOO_MANY_ITEMS', `"${path}" exceeds maximum of ${VALIDATION_LIMITS.maxModelBindings} model bindings.`);
    }

    for (const { item, itemPath, mapKey } of entries) {
      if (typeof item === 'string') {
        if (!isArray) {
          addError(itemPath, 'INVALID_TYPE', `Expected a model binding object at "${itemPath}".`);
          continue;
        }
        if (!validModelId(item)) {
          addError(itemPath, 'INVALID_MODEL_ID', `Invalid model ID ${JSON.stringify(item)} at "${itemPath}".`);
        } else {
          validCollected.push({ id: item });
        }
        continue;
      }
      if (!isPlainObject(item)) {
        addError(itemPath, 'INVALID_TYPE', `Expected a model binding object at "${itemPath}".`);
        continue;
      }
      checkKnownKeys(item, MODEL_BINDING_KEYS, itemPath);
      const id = mapKey ?? item.id;
      if (!validModelId(id)) {
        addError(mapKey ? itemPath : joinPath(itemPath, 'id'), 'INVALID_MODEL_ID', `Invalid or missing model ID at "${itemPath}".`);
      } else {
        if (mapKey && item.id !== undefined && item.id !== mapKey) {
          addWarning(joinPath(itemPath, 'id'), 'MISMATCHED_MODEL_ID',
            `Binding id "${item.id}" differs from map key "${mapKey}"; map key takes precedence.`);
        }
        validCollected.push({ ...item, id });
      }
      for (const textKey of ['name', 'character']) {
        if (item[textKey] !== undefined && typeof item[textKey] !== 'string') {
          addError(joinPath(itemPath, textKey), 'INVALID_TYPE', `Expected a string for "${joinPath(itemPath, textKey)}".`);
        }
      }
      for (const colorKey of ['accent', 'accentDark']) {
        if (item[colorKey] !== undefined && item[colorKey] !== null) {
          checkHexColor(item[colorKey], joinPath(itemPath, colorKey));
        }
      }
      if (item.avatars !== undefined) {
        validateAvatarSlots(item.avatars, joinPath(itemPath, 'avatars'), { allowNull: false });
      }
      if (item.match !== undefined && item.match !== null) {
        const list = Array.isArray(item.match) ? item.match : [item.match];
        if (list.length > VALIDATION_LIMITS.maxMatchPatterns) {
          addError(joinPath(itemPath, 'match'), 'TOO_MANY_ITEMS',
            `"${joinPath(itemPath, 'match')}" exceeds maximum of ${VALIDATION_LIMITS.maxMatchPatterns} patterns.`);
        }
        for (let i = 0; i < list.length; i++) {
          validateMatchRule(list[i], Array.isArray(item.match) ? `${itemPath}.match[${i}]` : joinPath(itemPath, 'match'));
        }
      }
    }
    return validCollected;
  }

  function validateMeta(meta, path) {
    if (!isPlainObject(meta)) {
      addError(path, 'INVALID_TYPE', `Expected an object for "${path}".`);
      return;
    }
    checkKnownKeys(meta, META_KEYS, path);
    if (meta.id !== undefined) {
      if (typeof meta.id !== 'string' || !SLUG_ID_RE.test(meta.id)) {
        addError(joinPath(path, 'id'), 'INVALID_FORMAT', `Expected a lowercase slug ID for "${joinPath(path, 'id')}".`);
      }
    }
    for (const key of ['name', 'nameZh', 'description', 'descriptionZh', 'author', 'license', 'version']) {
      if (meta[key] === undefined) continue;
      const fieldPath = joinPath(path, key);
      if (typeof meta[key] !== 'string') {
        addError(fieldPath, 'INVALID_TYPE', `Expected a string for "${fieldPath}".`);
      } else if (CONTROL_CHARS_RE.test(meta[key])) {
        addError(fieldPath, 'INVALID_FORMAT', `Control characters are not allowed in "${fieldPath}".`);
      } else if (meta[key].length > VALIDATION_LIMITS.maxMetaTextChars) {
        addWarning(fieldPath, 'FIELD_TOO_LONG', `"${fieldPath}" exceeds ${VALIDATION_LIMITS.maxMetaTextChars} characters.`);
      }
    }
    if (meta.host !== undefined) {
      checkChoice(meta.host, ['generic', 'antigravity', 'codex', 'dsh'], joinPath(path, 'host'));
    }
    for (const urlKey of ['authorUrl', 'homepage']) {
      if (meta[urlKey] === undefined) continue;
      const fieldPath = joinPath(path, urlKey);
      if (!isSafeHttpUrl(meta[urlKey])) {
        addError(fieldPath, 'UNSAFE_URL', `Expected an HTTP(S) URL for "${fieldPath}".`);
      }
    }
    if (meta.published !== undefined) {
      if (typeof meta.published !== 'string' || !DATE_RE.test(meta.published) || Number.isNaN(Date.parse(meta.published))) {
        addError(joinPath(path, 'published'), 'INVALID_FORMAT', `Expected a YYYY-MM-DD date string for "${joinPath(path, 'published')}".`);
      }
    }
    if (meta.tags !== undefined) {
      const tagsPath = joinPath(path, 'tags');
      if (!Array.isArray(meta.tags)) {
        addError(tagsPath, 'INVALID_TYPE', `Expected an array of tag strings for "${tagsPath}".`);
      } else {
        if (meta.tags.length > 12) addWarning(tagsPath, 'TOO_MANY_ITEMS', `"${tagsPath}" has more than 12 tags.`);
        for (let i = 0; i < meta.tags.length; i++) {
          if (typeof meta.tags[i] !== 'string' || !meta.tags[i].trim() || CONTROL_CHARS_RE.test(meta.tags[i])) {
            addError(`${tagsPath}[${i}]`, 'INVALID_TYPE', `Expected a clean non-empty string at "${tagsPath}[${i}]".`);
          }
        }
      }
    }
    if (meta.previewMode !== undefined) {
      checkChoice(meta.previewMode, ['light', 'dark'], joinPath(path, 'previewMode'));
    }
    if (meta.previewPersona !== undefined) {
      if (typeof meta.previewPersona !== 'string' || !validModelId(meta.previewPersona)) {
        addError(joinPath(path, 'previewPersona'), 'INVALID_MODEL_ID', `Invalid model ID for "${joinPath(path, 'previewPersona')}".`);
      }
    }
    if (meta.sourcePreset !== undefined && meta.sourcePreset !== null) {
      checkChoice(meta.sourcePreset, PRESET_IDS, joinPath(path, 'sourcePreset'));
    }
  }

  function validateSurface(surface, path, isRole = false) {
    if (!isPlainObject(surface)) {
      addError(path, 'INVALID_TYPE', `Expected an object for "${path}".`);
      return;
    }
    checkKnownKeys(surface, isRole ? SURFACE_ROLE_KEYS : SURFACE_KEYS, path);
    for (const key of ['shape', 'border', 'palette', 'colorSource']) {
      if (surface[key] === undefined) continue;
      if (isRole && surface[key] === null) continue;
      checkChoice(surface[key], REGISTRY.surfaces[key], joinPath(path, key));
    }
    if (surface.accent !== undefined && !(isRole && surface.accent === null)) {
      checkHexColor(surface.accent, joinPath(path, 'accent'));
    }
    if (surface.opacity !== undefined) checkNumber(surface.opacity, 0, 1, joinPath(path, 'opacity'), { nullable: isRole });
    if (surface.blur !== undefined) checkNumber(surface.blur, 0, 24, joinPath(path, 'blur'), { nullable: isRole });
    if (surface.borderOpacity !== undefined) checkNumber(surface.borderOpacity, 0, 1, joinPath(path, 'borderOpacity'), { nullable: isRole });
    if (surface.radius !== undefined) checkNumber(surface.radius, 0, 36, joinPath(path, 'radius'), { nullable: true });
    if (surface.minHeight !== undefined) checkNumber(surface.minHeight, 40, 180, joinPath(path, 'minHeight'), { nullable: true });
    if (surface.focusGlow !== undefined) checkNumber(surface.focusGlow, 0, 1, joinPath(path, 'focusGlow'), { nullable: true });
    if (!isRole) {
      for (const role of ['user', 'assistant', 'composer']) {
        if (surface[role] !== undefined) validateSurface(surface[role], joinPath(path, role), true);
      }
    }
  }

  function validateRecipeNode(node, prefix = '') {
    checkKnownKeys(node, CANONICAL_TOP_KEYS, prefix, DEPRECATED_TOP_KEYS);

    if (node.$schema !== undefined) {
      const p = joinPath(prefix, '$schema');
      if (typeof node.$schema !== 'string' || !node.$schema.trim() || CONTROL_CHARS_RE.test(node.$schema)) {
        addError(p, 'INVALID_TYPE', `Expected a non-empty schema URI string for "${p}".`);
      } else if (/^(?:javascript|vbscript|data):/i.test(node.$schema.trim())) {
        addError(p, 'UNSAFE_URL', `Disallowed URI scheme in "${p}".`);
      }
    }

    if (node.schemaVersion !== undefined) {
      const p = joinPath(prefix, 'schemaVersion');
      if (typeof node.schemaVersion !== 'number' || !Number.isInteger(node.schemaVersion)) {
        addError(p, 'INVALID_TYPE', `Expected an integer (1 or 2) for "${p}".`);
      } else if (node.schemaVersion !== 1 && node.schemaVersion !== 2) {
        addError(p, 'INVALID_SCHEMA_VERSION', `Unsupported schemaVersion ${node.schemaVersion}; expected 1 or 2.`);
      } else if (node.schemaVersion === 1) {
        addPolicyIssue(p, 'DEPRECATED_FIELD', 'schemaVersion 1 is legacy; upgrade to schemaVersion 2.', !allowDeprecated);
      }
    }

    if (node.meta !== undefined) {
      validateMeta(node.meta, joinPath(prefix, 'meta'));
    }

    for (const presetKey of ['basePreset', 'preset', 'skin']) {
      if (node[presetKey] !== undefined) {
        checkChoice(node[presetKey], PRESET_IDS, joinPath(prefix, presetKey));
      }
    }

    if (node.mode !== undefined) {
      checkChoice(node.mode, COLOR_MODES, joinPath(prefix, 'mode'));
    }

    if (node.status !== undefined) {
      const p = joinPath(prefix, 'status');
      if (typeof node.status !== 'string') {
        addError(p, 'INVALID_TYPE', `Expected a string for "${p}".`);
      } else if (!CANONICAL_STATUSES.includes(node.status)) {
        const normalizedStatus = normalizeStatus(node.status, null);
        if (normalizedStatus) {
          addPolicyIssue(p, 'DEPRECATED_ALIAS',
            `Status "${node.status}" is a legacy alias for "${normalizedStatus}"; prefer one of: ${CANONICAL_STATUSES.join(', ')}.`, strict);
        } else {
          addError(p, 'INVALID_ENUM', `Unknown status ${JSON.stringify(node.status)}. Expected one of: ${CANONICAL_STATUSES.join(', ')}.`);
        }
      }
    }

    if (node.scope !== undefined) {
      checkChoice(node.scope, REGISTRY.scopes, joinPath(prefix, 'scope'));
    }
    if (node.snowfall !== undefined) {
      checkChoice(node.snowfall, SNOWFALL_CHOICES, joinPath(prefix, 'snowfall'));
    }
    if (node.snowIntensity !== undefined) {
      checkChoice(node.snowIntensity, SNOWFALL_CHOICES, joinPath(prefix, 'snowIntensity'));
    }
    if (node.showComposerMascot !== undefined) {
      checkBoolean(node.showComposerMascot, joinPath(prefix, 'showComposerMascot'));
    }
    if (node.characterPack !== undefined && typeof node.characterPack !== 'boolean' && typeof node.characterPack !== 'string') {
      addError(joinPath(prefix, 'characterPack'), 'INVALID_TYPE', `Expected a boolean or path string for "${joinPath(prefix, 'characterPack')}".`);
    }

    if (node.surface !== undefined) {
      validateSurface(node.surface, joinPath(prefix, 'surface'), false);
    }

    if (node.backdrop !== undefined) {
      const p = joinPath(prefix, 'backdrop');
      if (!isPlainObject(node.backdrop)) {
        addError(p, 'INVALID_TYPE', `Expected an object for "${p}".`);
      } else {
        checkKnownKeys(node.backdrop, BACKDROP_KEYS, p);
        if (node.backdrop.ambient !== undefined) checkChoice(node.backdrop.ambient, REGISTRY.ambient, joinPath(p, 'ambient'));
        if (node.backdrop.effect !== undefined) checkChoice(node.backdrop.effect, REGISTRY.backdrops, joinPath(p, 'effect'));
        if (node.backdrop.intensity !== undefined) checkNumber(node.backdrop.intensity, 0, 1, joinPath(p, 'intensity'));
        if (node.backdrop.wallpaper !== undefined) {
          checkImageUrl(node.backdrop.wallpaper, joinPath(p, 'wallpaper'), { wallpaper: true, allowEmpty: true });
        }
        if (node.backdrop.dim !== undefined) checkNumber(node.backdrop.dim, 0, 0.9, joinPath(p, 'dim'));
        if (node.backdrop.blur !== undefined) checkNumber(node.backdrop.blur, 0, 24, joinPath(p, 'blur'));
        if (node.backdrop.respectHostNative !== undefined) checkBoolean(node.backdrop.respectHostNative, joinPath(p, 'respectHostNative'));
        if (node.backdrop.forceEffect !== undefined) checkBoolean(node.backdrop.forceEffect, joinPath(p, 'forceEffect'));
        if (node.backdrop.ambient === 'wallpaper' && !String(node.backdrop.wallpaper ?? '').trim()) {
          addWarning(joinPath(p, 'wallpaper'), 'MISSING_WALLPAPER', 'backdrop.ambient is "wallpaper" but backdrop.wallpaper is empty.');
        }
      }
    }

    if (node.typingFx !== undefined) {
      const p = joinPath(prefix, 'typingFx');
      if (!isPlainObject(node.typingFx)) {
        addError(p, 'INVALID_TYPE', `Expected an object for "${p}".`);
      } else {
        checkKnownKeys(node.typingFx, TYPING_FX_KEYS, p);
        if (node.typingFx.effect !== undefined) checkChoice(node.typingFx.effect, REGISTRY.typingFx, joinPath(p, 'effect'));
        if (node.typingFx.anchor !== undefined) checkChoice(node.typingFx.anchor, REGISTRY.anchors, joinPath(p, 'anchor'));
        if (node.typingFx.palette !== undefined) checkChoice(node.typingFx.palette, REGISTRY.palettes, joinPath(p, 'palette'));
        if (node.typingFx.intensity !== undefined) checkNumber(node.typingFx.intensity, 0, 1, joinPath(p, 'intensity'));
        if (node.typingFx.accent !== undefined) checkHexColor(node.typingFx.accent, joinPath(p, 'accent'));
      }
    }

    if (node.ornaments !== undefined) {
      const p = joinPath(prefix, 'ornaments');
      if (!isPlainObject(node.ornaments)) {
        addError(p, 'INVALID_TYPE', `Expected an object for "${p}".`);
      } else {
        checkKnownKeys(node.ornaments, ORNAMENT_KEYS, p);
        for (const [key, choices] of Object.entries(REGISTRY.ornaments)) {
          if (node.ornaments[key] !== undefined) checkChoice(node.ornaments[key], choices, joinPath(p, key));
        }
      }
    }

    let modelsBindings = null;
    let legacyBindings = null;
    let mascotBindings = null;

    if (node.models !== undefined) {
      modelsBindings = validateModelBindings(node.models, joinPath(prefix, 'models'));
      if (isPlainObject(node.mascot) && node.mascot.modelBindings !== undefined) {
        addWarning(joinPath(prefix, 'models'), 'DUPLICATE_MODEL_BINDINGS',
          'Both top-level "models" and "mascot.modelBindings" are set; "mascot.modelBindings" takes precedence.');
      }
    }
    if (node.modelBindings !== undefined) {
      legacyBindings = validateModelBindings(node.modelBindings, joinPath(prefix, 'modelBindings'));
    }
    if (node.customAvatars !== undefined) {
      validateCustomAvatars(node.customAvatars, joinPath(prefix, 'customAvatars'), { allowNull: true });
    }

    if (node.mascot !== undefined) {
      const p = joinPath(prefix, 'mascot');
      if (!isPlainObject(node.mascot)) {
        addError(p, 'INVALID_TYPE', `Expected an object for "${p}".`);
      } else {
        checkKnownKeys(node.mascot, MASCOT_KEYS, p);
        if (node.mascot.enabled !== undefined) checkBoolean(node.mascot.enabled, joinPath(p, 'enabled'));
        if (node.mascot.scale !== undefined) checkNumber(node.mascot.scale, 0.6, 1.5, joinPath(p, 'scale'));
        for (const [key, choices] of Object.entries(REGISTRY.mascot)) {
          if (node.mascot[key] !== undefined) checkChoice(node.mascot[key], choices, joinPath(p, key));
        }
        if (node.mascot.modelBindings !== undefined) {
          mascotBindings = validateModelBindings(node.mascot.modelBindings, joinPath(p, 'modelBindings'));
        }
        if (node.mascot.customAvatars !== undefined) {
          validateCustomAvatars(node.mascot.customAvatars, joinPath(p, 'customAvatars'));
        }
      }
    }

    let nestedBindings = null;
    if (node.recipe !== undefined) {
      const p = joinPath(prefix, 'recipe');
      if (!isPlainObject(node.recipe)) {
        addError(p, 'INVALID_TYPE', `Expected an object for "${p}".`);
      } else {
        nestedBindings = validateRecipeNode(node.recipe, p);
      }
    }

    const effectiveBindings = mascotBindings ?? legacyBindings ?? modelsBindings ?? nestedBindings ?? [];

    if (isPlainObject(node.mascot) && node.mascot.singlePersona !== undefined) {
      const spPath = joinPath(joinPath(prefix, 'mascot'), 'singlePersona');
      if (typeof node.mascot.singlePersona !== 'string' || !node.mascot.singlePersona.trim()) {
        addError(spPath, 'INVALID_TYPE', `Expected a non-empty persona string for "${spPath}".`);
      } else if (!matchModel(node.mascot.singlePersona, effectiveBindings, null)) {
        addError(spPath, 'UNKNOWN_PERSONA', `Unknown persona ${JSON.stringify(node.mascot.singlePersona)} for "${spPath}".`);
      }
    }

    if (node.persona !== undefined) {
      const p = joinPath(prefix, 'persona');
      if (typeof node.persona !== 'string' || !node.persona.trim()) {
        addError(p, 'INVALID_TYPE', `Expected a persona string for "${p}".`);
      } else if (node.persona !== 'auto' && !matchModel(node.persona, effectiveBindings, null)) {
        addError(p, 'UNKNOWN_PERSONA', `Unknown persona ${JSON.stringify(node.persona)} for "${p}".`);
      }
    }

    if (node.policy !== undefined) {
      const p = joinPath(prefix, 'policy');
      if (!isPlainObject(node.policy)) {
        addError(p, 'INVALID_TYPE', `Expected an object for "${p}".`);
      } else {
        checkKnownKeys(node.policy, POLICY_KEYS, p);
        if (node.policy.scope !== undefined) checkChoice(node.policy.scope, REGISTRY.scopes, joinPath(p, 'scope'));
        if (node.policy.assistantRestraint !== undefined) checkChoice(node.policy.assistantRestraint, REGISTRY.restraints, joinPath(p, 'assistantRestraint'));
        if (node.policy.dedupeTurnMascot !== undefined) checkBoolean(node.policy.dedupeTurnMascot, joinPath(p, 'dedupeTurnMascot'));
        if (node.policy.quietOnDialog !== undefined) checkBoolean(node.policy.quietOnDialog, joinPath(p, 'quietOnDialog'));
        if (node.policy.statusSignal !== undefined) checkChoice(node.policy.statusSignal, REGISTRY.statusSignals, joinPath(p, 'statusSignal'));
      }
    }

    return effectiveBindings;
  }

  validateRecipeNode(input);

  if (totalInlineAssetBytes > maxTotalInlineAssetBytes) {
    addPolicyIssue('$', 'OVERSIZED_ASSET',
      `Total inline image assets (${totalInlineAssetBytes} bytes) exceed budget of ${maxTotalInlineAssetBytes} bytes.`, strict);
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings, normalized: null };
  }

  // Strip non-engine metadata keys and map top-level `models` into `mascot.modelBindings` when appropriate.
  function prepareForNormalize(node) {
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === '$schema' || key === 'meta' || key === 'models' || DANGEROUS_KEYS.has(key)) continue;
      out[key] = key === 'recipe' && isPlainObject(value) ? prepareForNormalize(value) : value;
    }
    if (node.models !== undefined) {
      const existingMascot = isPlainObject(out.mascot) ? out.mascot : {};
      if (existingMascot.modelBindings === undefined && out.modelBindings === undefined) {
        out.mascot = { ...existingMascot, modelBindings: modelEntries(node.models) };
      }
    }
    return out;
  }

  try {
    const normalized = normalizeRecipe(prepareForNormalize(input), { strict: true });
    return { valid: true, errors, warnings, normalized };
  } catch (error) {
    addError('$', 'NORMALIZATION_FAILED', error?.message || 'Recipe normalization failed.');
    return { valid: false, errors, warnings, normalized: null };
  }
}

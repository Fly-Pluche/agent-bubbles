import { validateRecipe } from '../src/core/validate.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { DEFAULT_SHARE_BASE, normalizeShareBase, shareLinkFor } from './share-link.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ENCODER = new TextEncoder();
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_PACK_SCAN_DEPTH = 24;
const MAX_PACK_INLINE_ASSET_BYTES = 128 * 1024;
const HASH_FRAGMENT_RE = /^#r=v1\.[A-Za-z0-9_-]+$/;
const HEX_3_RE = /^#?([0-9a-f]{3})$/i;
const HEX_6_RE = /^#?([0-9a-f]{6})$/i;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]+/g;
const SCRIPT_SCHEME_RE = /\b(?:javascript|vbscript|data)\s*:/gi;
const MARKDOWN_UNSAFE_RE = /[\[\]()<>`\\|!]/g;
const ALLOWED_BADGE_STYLES = new Set(['flat', 'flat-square', 'plastic', 'for-the-badge', 'social']);

export const THEME_PACK_SCHEMA_VERSION = 1;
export const THEME_PACK_GENERATOR = 'agent-bubbles-studio';
export const MAX_THEME_PACK_BYTES = 512 * 1024;
export const MAX_THEME_PACK_ITEMS = 50;
export const MAX_PACK_ITEM_NAME_CHARS = 80;

function byteLength(text) {
  return ENCODER.encode(String(text)).byteLength;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null || Object.prototype.toString.call(value) === '[object Object]';
}

function scanSafetyTree(root) {
  const active = new WeakSet();
  let error = null;

  function walk(node, depth) {
    if (error || node === null || typeof node !== 'object') return;
    if (active.has(node)) {
      error = { code: 'CIRCULAR_REFERENCE', message: 'Theme pack contains a circular reference.' };
      return;
    }
    if (depth > MAX_PACK_SCAN_DEPTH) {
      error = { code: 'MAX_DEPTH_EXCEEDED', message: `Theme pack exceeds maximum nesting depth (${MAX_PACK_SCAN_DEPTH}).` };
      return;
    }
    active.add(node);
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walk(node[i], depth + 1);
        if (error) break;
      }
    } else {
      for (const key of Object.getOwnPropertyNames(node)) {
        if (DANGEROUS_KEYS.has(key)) {
          error = { code: 'PROTOTYPE_POLLUTION', message: `Disallowed prototype-polluting key "${key}".` };
          break;
        }
        walk(node[key], depth + 1);
        if (error) break;
      }
    }
    active.delete(node);
  }

  walk(root, 1);
  return error;
}

/**
 * Deterministic 8-hex FNV-1a recipe fingerprint (matches Studio history dedupe).
 */
export function recipeSignature(value) {
  const json = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < json.length; i++) {
    hash = Math.imul(hash ^ json.charCodeAt(i), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sanitizePackText(value, fallback, maxLen = MAX_PACK_ITEM_NAME_CHARS) {
  const cleaned = String(value ?? '')
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizePackId(value, fallback) {
  const raw = String(value ?? '').replace(CONTROL_CHARS_RE, '').trim();
  const safe = raw.replace(/[^A-Za-z0-9._:-]/g, '-').slice(0, 64);
  return safe || fallback;
}

function normalizeIsoTimestamp(value, fallback) {
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 946684800000 && value < 4102444800000) {
    return new Date(value).toISOString();
  }
  return fallback;
}

function countInlineAssetBytes(recipe) {
  let total = 0;
  let maxSingle = 0;
  const record = value => {
    if (typeof value !== 'string' || !/^data:/i.test(value)) return;
    const len = byteLength(value);
    total += len;
    if (len > maxSingle) maxSingle = len;
  };
  record(recipe?.backdrop?.wallpaper);
  if (isPlainObject(recipe?.mascot?.customAvatars)) {
    for (const slots of Object.values(recipe.mascot.customAvatars)) {
      if (typeof slots === 'string') record(slots);
      else if (isPlainObject(slots)) {
        for (const asset of Object.values(slots)) record(asset);
      }
    }
  }
  if (Array.isArray(recipe?.mascot?.modelBindings)) {
    for (const binding of recipe.mascot.modelBindings) {
      if (isPlainObject(binding?.avatars)) {
        for (const asset of Object.values(binding.avatars)) record(asset);
      }
    }
  }
  return { total, maxSingle };
}

function stripInlineMedia(recipe) {
  const copy = structuredClone(recipe);
  let stripped = false;
  if (typeof copy?.backdrop?.wallpaper === 'string' && /^data:/i.test(copy.backdrop.wallpaper)) {
    copy.backdrop.wallpaper = '';
    if (copy.backdrop.ambient === 'wallpaper') copy.backdrop.ambient = 'none';
    stripped = true;
  }
  if (isPlainObject(copy?.mascot?.customAvatars)) {
    for (const [id, slots] of Object.entries(copy.mascot.customAvatars)) {
      if (typeof slots === 'string' && /^data:/i.test(slots)) {
        delete copy.mascot.customAvatars[id];
        stripped = true;
      } else if (isPlainObject(slots)) {
        for (const [slot, asset] of Object.entries(slots)) {
          if (typeof asset === 'string' && /^data:/i.test(asset)) {
            delete slots[slot];
            stripped = true;
          }
        }
        if (!Object.keys(slots).length) delete copy.mascot.customAvatars[id];
      }
    }
  }
  if (Array.isArray(copy?.mascot?.modelBindings)) {
    for (const binding of copy.mascot.modelBindings) {
      if (!isPlainObject(binding?.avatars)) continue;
      for (const [slot, asset] of Object.entries(binding.avatars)) {
        if (typeof asset === 'string' && /^data:/i.test(asset)) {
          delete binding.avatars[slot];
          stripped = true;
        }
      }
      if (!Object.keys(binding.avatars).length) delete binding.avatars;
    }
  }
  return { recipe: normalizeRecipe(copy, { strict: false }), stripped };
}

/**
 * Serialize Studio "My Themes" entries into a portable, privacy-safe `.ab-pack.json` bundle.
 * Strips oversized inline images and skips invalid entries cleanly while respecting the 512 KiB / 50 item caps.
 */
export function serializeThemePack(entries, options = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const exportedAt = normalizeIsoTimestamp(options.exportedAt, new Date().toISOString());
  const maxBytes = Number.isFinite(options.maxBytes) && options.maxBytes > 0
    ? Math.floor(options.maxBytes)
    : MAX_THEME_PACK_BYTES;
  const maxItems = Number.isFinite(options.maxItems) && options.maxItems > 0
    ? Math.min(Math.floor(options.maxItems), MAX_THEME_PACK_ITEMS)
    : MAX_THEME_PACK_ITEMS;

  const warnings = [];
  const items = [];
  const seenCanon = new Set();
  let skippedCount = 0;
  let strippedMediaCount = 0;

  for (let i = 0; i < list.length; i++) {
    const rawEntry = list[i];
    if (!isPlainObject(rawEntry) || !isPlainObject(rawEntry.recipe)) {
      skippedCount++;
      warnings.push({ code: 'INVALID_ENTRY', message: `Skipped malformed entry at index ${i}.` });
      continue;
    }

    const safetyError = scanSafetyTree(rawEntry.recipe);
    if (safetyError) {
      skippedCount++;
      warnings.push({ code: safetyError.code, message: `Skipped unsafe entry at index ${i}: ${safetyError.message}` });
      continue;
    }

    const check = validateRecipe(rawEntry.recipe, { strict: false });
    if (!check.valid || !check.normalized) {
      skippedCount++;
      warnings.push({ code: 'INVALID_RECIPE', message: `Skipped invalid recipe "${sanitizePackText(rawEntry.name, `#${i + 1}`)}".` });
      continue;
    }

    let cleanRecipe = check.normalized;
    const media = countInlineAssetBytes(cleanRecipe);
    if (media.maxSingle > MAX_PACK_INLINE_ASSET_BYTES || media.total > MAX_PACK_INLINE_ASSET_BYTES * 2) {
      const stripped = stripInlineMedia(cleanRecipe);
      if (stripped.stripped) {
        cleanRecipe = stripped.recipe;
        strippedMediaCount++;
        warnings.push({
          code: 'STRIPPED_OVERSIZED_MEDIA',
          name: sanitizePackText(rawEntry.name, cleanRecipe.basePreset),
          message: `Stripped oversized inline images from "${sanitizePackText(rawEntry.name, cleanRecipe.basePreset)}" to keep pack portable.`,
        });
      }
    }

    const canonical = JSON.stringify(cleanRecipe);
    if (seenCanon.has(canonical)) continue;
    seenCanon.add(canonical);

    if (items.length >= maxItems) {
      skippedCount++;
      warnings.push({ code: 'ITEM_LIMIT_REACHED', message: `Pack reached the maximum of ${maxItems} themes; remaining entries were omitted.` });
      break;
    }

    const numericId = typeof rawEntry.id === 'string' && /^\d{12,15}$/.test(rawEntry.id)
      ? Number(rawEntry.id)
      : undefined;
    const savedAt = normalizeIsoTimestamp(rawEntry.savedAt ?? numericId, exportedAt);
    const name = sanitizePackText(rawEntry.name, cleanRecipe.basePreset || `Theme ${items.length + 1}`);
    const id = sanitizePackId(rawEntry.id, `theme-${recipeSignature(cleanRecipe)}-${items.length + 1}`);

    const candidateItem = { id, name, savedAt, recipe: cleanRecipe };
    const candidatePack = {
      schemaVersion: THEME_PACK_SCHEMA_VERSION,
      generator: THEME_PACK_GENERATOR,
      exportedAt,
      items: [...items, candidateItem],
    };
    let candidateJson = JSON.stringify(candidatePack, null, 2) + '\n';

    if (byteLength(candidateJson) > maxBytes) {
      const stripped = stripInlineMedia(cleanRecipe);
      if (stripped.stripped) {
        const leanItem = { id, name, savedAt, recipe: stripped.recipe };
        const leanPack = { ...candidatePack, items: [...items, leanItem] };
        const leanJson = JSON.stringify(leanPack, null, 2) + '\n';
        if (byteLength(leanJson) <= maxBytes) {
          seenCanon.add(JSON.stringify(stripped.recipe));
          items.push(leanItem);
          strippedMediaCount++;
          warnings.push({
            code: 'STRIPPED_OVERSIZED_MEDIA',
            name,
            message: `Stripped inline images from "${name}" to fit within the ${Math.round(maxBytes / 1024)} KiB pack budget.`,
          });
          continue;
        }
      }
      skippedCount++;
      warnings.push({
        code: 'BYTE_LIMIT_REACHED',
        name,
        message: `Omitted "${name}" because pack would exceed ${Math.round(maxBytes / 1024)} KiB.`,
      });
      continue;
    }

    items.push(candidateItem);
  }

  const pack = {
    schemaVersion: THEME_PACK_SCHEMA_VERSION,
    generator: THEME_PACK_GENERATOR,
    exportedAt,
    items,
  };
  const json = JSON.stringify(pack, null, 2) + '\n';
  return {
    pack,
    json,
    bytes: byteLength(json),
    warnings,
    skippedCount,
    strippedMediaCount,
  };
}

/**
 * Parse, validate, and deduplicate an imported `.ab-pack.json` file against existing Studio history.
 * Enforces <= 512 KiB, <= 50 items, zero prototype pollution, and `validateRecipe` on every item.
 */
export function parseThemePack(input, options = {}) {
  const maxBytes = Number.isFinite(options.maxBytes) && options.maxBytes > 0
    ? Math.floor(options.maxBytes)
    : MAX_THEME_PACK_BYTES;
  const maxItems = Number.isFinite(options.maxItems) && options.maxItems > 0
    ? Math.min(Math.floor(options.maxItems), MAX_THEME_PACK_ITEMS)
    : MAX_THEME_PACK_ITEMS;
  const existingRaw = Array.isArray(options.existing) ? options.existing : [];

  const fail = (code, error, extra = {}) => ({
    ok: false,
    code,
    error,
    items: [],
    allValidItems: [],
    merged: existingRaw.slice(),
    importedCount: 0,
    duplicateCount: 0,
    rejectedCount: extra.rejectedCount ?? 0,
    rejected: extra.rejected ?? [],
    warnings: extra.warnings ?? [],
  });

  let parsed;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return fail('EMPTY_INPUT', 'Theme pack file is empty.');
    const rawBytes = byteLength(input);
    if (rawBytes > maxBytes) {
      return fail(
        'PACK_TOO_LARGE',
        `Theme pack (${(rawBytes / 1024).toFixed(1)} KiB) exceeds the ${Math.round(maxBytes / 1024)} KiB limit.`,
      );
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      return fail('PARSE_ERROR', `Malformed JSON: ${error.message}`);
    }
  } else if (isPlainObject(input)) {
    const safety = scanSafetyTree(input);
    if (safety) return fail(safety.code, safety.message);
    try {
      const serialized = JSON.stringify(input);
      if (byteLength(serialized) > maxBytes) {
        return fail('PACK_TOO_LARGE', `Theme pack exceeds the ${Math.round(maxBytes / 1024)} KiB limit.`);
      }
      parsed = input;
    } catch {
      return fail('PARSE_ERROR', 'Theme pack could not be serialized.');
    }
  } else {
    return fail('INVALID_PACK', 'Expected a JSON string or theme pack object.');
  }

  const safetyError = scanSafetyTree(parsed);
  if (safetyError) return fail(safetyError.code, safetyError.message);

  if (!isPlainObject(parsed)) {
    return fail('INVALID_PACK', 'Theme pack root must be a JSON object.');
  }
  if (parsed.schemaVersion !== THEME_PACK_SCHEMA_VERSION) {
    return fail(
      'UNSUPPORTED_SCHEMA',
      `Unsupported theme pack schemaVersion (${String(parsed.schemaVersion)}); expected ${THEME_PACK_SCHEMA_VERSION}.`,
    );
  }
  if (parsed.generator !== undefined && typeof parsed.generator !== 'string') {
    return fail('INVALID_PACK', 'Theme pack generator must be a string.');
  }
  if (!Array.isArray(parsed.items)) {
    return fail('INVALID_PACK', 'Theme pack must contain an "items" array.');
  }
  if (parsed.items.length === 0) {
    return fail('EMPTY_PACK', 'Theme pack contains no theme entries.');
  }
  if (parsed.items.length > maxItems) {
    return fail('TOO_MANY_ITEMS', `Theme pack contains ${parsed.items.length} themes (maximum is ${maxItems}).`);
  }

  const nowIso = new Date().toISOString();
  const normalizedExisting = [];
  const existingCanon = new Set();
  for (const entry of existingRaw) {
    if (!isPlainObject(entry) || !isPlainObject(entry.recipe)) continue;
    try {
      const norm = normalizeRecipe(entry.recipe, { strict: false });
      const sig = recipeSignature(norm);
      const canon = JSON.stringify(norm);
      if (existingCanon.has(canon)) continue;
      existingCanon.add(canon);
      normalizedExisting.push({
        ...entry,
        sig,
        recipe: norm,
      });
    } catch {
      // Ignore corrupt pre-existing storage entries during merge.
    }
  }

  const packSeenCanon = new Set();
  const allValidItems = [];
  const importedItems = [];
  const rejected = [];
  const warnings = [];
  let duplicateCount = 0;

  for (let i = 0; i < parsed.items.length; i++) {
    const rawItem = parsed.items[i];
    if (!isPlainObject(rawItem) || !isPlainObject(rawItem.recipe)) {
      rejected.push({ index: i, name: `#${i + 1}`, errors: [{ path: `items[${i}].recipe`, code: 'INVALID_TYPE', message: 'Expected a recipe object.' }] });
      continue;
    }

    const validation = validateRecipe(rawItem.recipe, { strict: false });
    if (!validation.valid || !validation.normalized) {
      rejected.push({
        index: i,
        name: sanitizePackText(rawItem.name, `#${i + 1}`),
        errors: validation.errors,
      });
      continue;
    }

    const norm = validation.normalized;
    const canon = JSON.stringify(norm);
    const sig = recipeSignature(norm);
    const name = sanitizePackText(rawItem.name, norm.basePreset || `Imported ${i + 1}`);
    const savedAt = normalizeIsoTimestamp(rawItem.savedAt, nowIso);
    const id = sanitizePackId(rawItem.id, `pack-${sig}-${Date.now()}-${i}`);

    const cleanEntry = {
      id,
      name,
      savedAt,
      sig,
      recipe: norm,
    };

    if (packSeenCanon.has(canon)) {
      duplicateCount++;
      continue;
    }
    packSeenCanon.add(canon);
    allValidItems.push(cleanEntry);

    if (existingCanon.has(canon)) {
      duplicateCount++;
      continue;
    }

    existingCanon.add(canon);
    importedItems.push(cleanEntry);
  }

  if (allValidItems.length === 0) {
    return fail(
      'INVALID_RECIPES',
      `No valid themes found in pack (${rejected.length} invalid ${rejected.length === 1 ? 'entry' : 'entries'} rejected).`,
      { rejectedCount: rejected.length, rejected },
    );
  }

  if (rejected.length > 0) {
    warnings.push({
      code: 'PARTIAL_INVALID_ENTRIES',
      message: `Skipped ${rejected.length} invalid ${rejected.length === 1 ? 'entry' : 'entries'} while importing pack.`,
    });
  }

  const merged = [...importedItems, ...normalizedExisting].slice(0, maxItems);
  return {
    ok: true,
    schemaVersion: THEME_PACK_SCHEMA_VERSION,
    generator: parsed.generator || THEME_PACK_GENERATOR,
    exportedAt: typeof parsed.exportedAt === 'string' ? normalizeIsoTimestamp(parsed.exportedAt, null) : null,
    items: importedItems,
    allValidItems,
    merged,
    importedCount: importedItems.length,
    duplicateCount,
    rejectedCount: rejected.length,
    rejected,
    warnings,
  };
}

/**
 * Sanitize text for Markdown badge alt text and Shields.io badge labels.
 * Strips control characters, newlines, Markdown/HTML delimiters, and script URI schemes.
 */
export function sanitizeBadgeLabel(raw, fallback = 'Custom Theme', maxLen = 48) {
  const cleaned = String(raw ?? '')
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(SCRIPT_SCHEME_RE, '')
    .replace(MARKDOWN_UNSAFE_RE, ' ')
    .replace(SCRIPT_SCHEME_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
  return cleaned || fallback;
}

/**
 * Normalize a 3- or 6-digit hex color to lowercase 6-digit hex without `#`.
 */
export function normalizeHexColor(value, fallback = '6355c4') {
  const raw = String(value ?? '').trim();
  const short = HEX_3_RE.exec(raw);
  if (short) {
    return [...short[1]].map(ch => ch + ch).join('').toLowerCase();
  }
  const full = HEX_6_RE.exec(raw);
  if (full) return full[1].toLowerCase();
  return fallback;
}

function encodeShieldsSegment(text) {
  return encodeURIComponent(text.replaceAll('-', '--').replaceAll('_', '__'))
    .replaceAll('(', '%28')
    .replaceAll(')', '%29');
}

function resolveBadgeShareUrl({ shareUrl, hash, shareBase }) {
  if (shareUrl !== undefined && shareUrl !== null && shareUrl !== '') {
    if (typeof shareUrl !== 'string') throw new TypeError('Expected shareUrl to be a string.');
    const raw = shareUrl.trim();
    if (!raw || /[\s\x00-\x1f\x7f]/.test(raw)) {
      throw new TypeError('Share URL cannot contain whitespace or control characters.');
    }
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new TypeError('Expected an absolute HTTP(S) Studio share URL.');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new TypeError('Disallowed URL scheme; expected http: or https:.');
    }
    if (parsed.username || parsed.password) {
      throw new TypeError('Studio share URLs cannot contain credentials.');
    }
    if (!HASH_FRAGMENT_RE.test(parsed.hash)) {
      throw new TypeError('Expected a valid #r=v1. recipe share hash.');
    }
    return parsed.href.replaceAll('(', '%28').replaceAll(')', '%29');
  }

  if (typeof hash === 'string' && hash.trim()) {
    const cleanHash = hash.trim();
    if (!HASH_FRAGMENT_RE.test(cleanHash)) {
      throw new TypeError('Expected a valid #r=v1. recipe share hash.');
    }
    const base = normalizeShareBase(shareBase) || DEFAULT_SHARE_BASE;
    return shareLinkFor(cleanHash, { currentUrl: base, online: false, shareBase: base })
      .replaceAll('(', '%28')
      .replaceAll(')', '%29');
  }

  throw new TypeError('Expected a valid #r=v1. Studio shareUrl or hash.');
}

/**
 * Compute contrast-safe metadata for Studio's pure-CSS local badge preview (zero external network calls).
 */
export function resolveReadmeBadgeMeta({ themeName = 'Custom Theme', accentHex = '#6355c4', label = 'Agent Bubbles' } = {}) {
  const safeLabel = sanitizeBadgeLabel(label, 'Agent Bubbles', 28);
  const safeName = sanitizeBadgeLabel(themeName, 'Custom Theme', 48);
  const hex = normalizeHexColor(accentHex, '6355c4');
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const lin = c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ink = lum > 0.42 ? '#161724' : '#ffffff';
  return { label: safeLabel, message: safeName, hex: '#' + hex, ink };
}

/**
 * Build a sanitized, single-line GitHub README Shields.io + Online Studio `#r=v1.` Markdown badge snippet.
 */
export function buildReadmeBadgeMarkdown({
  themeName = 'Custom Theme',
  shareUrl,
  hash,
  shareBase,
  accentHex = '#6355c4',
  style = 'flat-square',
  label = 'Agent Bubbles',
} = {}) {
  const safeLabel = sanitizeBadgeLabel(label, 'Agent Bubbles', 28);
  const safeName = sanitizeBadgeLabel(themeName, 'Custom Theme', 48);
  const targetUrl = resolveBadgeShareUrl({ shareUrl, hash, shareBase });
  const colorHex = normalizeHexColor(accentHex, '6355c4');
  const badgeStyle = ALLOWED_BADGE_STYLES.has(style) ? style : 'flat-square';

  const altText = `${safeLabel}: ${safeName}`;
  const badgeImgUrl = `https://img.shields.io/badge/${encodeShieldsSegment(safeLabel)}-${encodeShieldsSegment(safeName)}-${colorHex}?style=${badgeStyle}`;
  return `[![${altText}](${badgeImgUrl})](${targetUrl})`;
}

/**
 * Returns true if the target element is an interactive text/form control where `?` must type normally.
 */
export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  if (target.isContentEditable === true) return true;
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (typeof target.getAttribute === 'function') {
    const ce = target.getAttribute('contenteditable');
    if (ce !== null && ce.toLowerCase() !== 'false') return true;
    if (target.getAttribute('role') === 'textbox') return true;
  }
  if (typeof target.closest === 'function') {
    if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) {
      return true;
    }
  }
  return false;
}

export const SHORTCUT_GROUPS = Object.freeze([
  {
    id: 'navigation',
    titleEn: 'Navigation & Search',
    titleZh: '导航与搜索',
    items: [
      {
        id: 'cmdk',
        labelEn: 'Open Command Palette',
        labelZh: '打开全局命令面板',
        descEn: 'Jump to any of 30 themes, 9 exports, or Studio tools',
        descZh: '瞬间搜索 30 套主题、9 大生态导出或工作台工具',
        keys: [['⌘', 'K'], ['Ctrl', 'K']],
      },
      {
        id: 'help',
        labelEn: 'Keyboard Shortcuts',
        labelZh: '快捷键一览',
        descEn: 'Toggle this cheat sheet anywhere outside text inputs',
        descZh: '在非输入区域随时打开或关闭快捷键速查表',
        keys: [['?']],
      },
      {
        id: 'esc',
        labelEn: 'Close Modal or Cancel Compare',
        labelZh: '关闭弹窗或退出对比',
        descEn: 'Dismiss the active dialog, palette, or popover cleanly',
        descZh: '关闭当前弹窗、命令面板或快速微调浮层',
        keys: [['Esc']],
      },
      {
        id: 'arrows',
        labelEn: 'Navigate Palette & Tabs',
        labelZh: '菜单与标签页导航',
        descEn: 'Move across Command Palette results and export format tabs',
        descZh: '在命令面板列表与导出格式标签页之间快速切换',
        keys: [['↑', '↓'], ['←', '→']],
      },
    ],
  },
  {
    id: 'editing',
    titleEn: 'Editing & History',
    titleZh: '编辑与历史',
    items: [
      {
        id: 'undo',
        labelEn: 'Undo Theme Edit',
        labelZh: '撤销主题编辑',
        descEn: 'Step backward through up to 40 coalesced edits',
        descZh: '回退上一步主题修改（最多支持 40 步历史栈）',
        keys: [['⌘', 'Z'], ['Ctrl', 'Z']],
      },
      {
        id: 'redo',
        labelEn: 'Redo Theme Edit',
        labelZh: '重做主题编辑',
        descEn: 'Re-apply the last undone change',
        descZh: '重新应用刚刚撤销的修改',
        keys: [['⇧', '⌘', 'Z'], ['Ctrl', 'Y']],
      },
      {
        id: 'compare',
        labelEn: 'Hold to Compare',
        labelZh: '按住对比修改前',
        descEn: 'Hold Space while focused on Hold to Compare to peek before edit',
        descZh: '聚焦「按住对比」按钮时按住空格键即时预览修改前效果',
        keys: [['Space']],
      },
      {
        id: 'quick-edit',
        labelEn: 'Quick-Edit Bubble',
        labelZh: '气泡原地微调',
        descEn: 'Click any user or AI bubble in Live Preview for inline sliders',
        descZh: '直接点击实时预览中的任意气泡，原地调整透明与模糊度',
        keysEn: [['Click bubble']],
        keysZh: [['点击气泡']],
      },
      {
        id: 'send',
        labelEn: 'Send Preview Message',
        labelZh: '发送预览消息',
        descEn: 'Submit in preview composer to fire typing & send particle FX',
        descZh: '在预览输入框中按回车发送消息并触发打字/发送特效',
        keys: [['Enter']],
      },
    ],
  },
  {
    id: 'inspection',
    titleEn: 'Visual Inspection & Power Tools',
    titleZh: '视觉检查与进阶工具',
    wide: true,
    items: [
      {
        id: 'dual-preview',
        action: 'dual-preview',
        labelEn: 'Dual Dark + Light Preview',
        labelZh: '深浅同屏预览 (Dark + Light)',
        descEn: 'Compare Dark & Light modes side-by-side with live WCAG contrast audit',
        descZh: '并排实时预览深色与浅色外观，并同步校验双模式 WCAG 对比度',
        keys: [['⌘K', 'Dual']],
      },
      {
        id: 'vision-sim',
        action: 'vision-sim',
        labelEn: 'Color Vision Simulator (CVD)',
        labelZh: '色觉无障碍模拟 (CVD)',
        descEn: 'Simulate Protanopia, Deuteranopia, Tritanopia, or Grayscale live in preview',
        descZh: '实时模拟红色盲、绿色盲、蓝色盲与全色盲灰度视觉，校验气泡区分度',
        keys: [['⌘K', 'Vision']],
      },
      {
        id: 'mixer',
        action: 'mixer',
        labelEn: 'Theme Mixer & Visual Diff',
        labelZh: '主题混搭与配方差异',
        descEn: 'Blend layers from two themes or revert individual layers',
        descZh: '按图层拼装任意两套主题，或查看配方差异并逐层还原',
        keys: [['⌘K', 'Mix']],
      },
      {
        id: 'import-ide',
        action: 'import-ide',
        labelEn: 'Import IDE Theme',
        labelZh: '导入编辑器主题',
        descEn: 'Drop VS Code, Cursor, Zed, Base16 YAML, or Tailwind CSS v4',
        descZh: '拖放或粘贴 VS Code / Zed / Base16 / Tailwind 一键转 WCAG 主题',
        keys: [['⌘K', 'Import']],
      },
      {
        id: 'export-colors',
        action: 'export-colors',
        labelEn: 'Export Colors (9 Formats)',
        labelZh: '导出 9 大生态配色',
        descEn: 'WCAG AA tokens for VS Code, Zed, Tailwind, CSS, Codex, OpenCode, Ghostty, Alacritty & Base16',
        descZh: '导出 WCAG AA 校验的 VS Code / Zed / Tailwind / CSS / Ghostty / Alacritty / Base16 等 9 大生态配色',
        keys: [['⌘K', 'Export']],
      },
      {
        id: 'share-card',
        action: 'share-card',
        labelEn: 'Create Share Card',
        labelZh: '生成高清展示卡',
        descEn: 'Render a crisp PNG theme poster ready for X, GitHub & social',
        descZh: '生成适合 GitHub 与社交平台分享的高清 PNG 主题海报',
        keys: [['⌘K', 'Card']],
      },
    ],
  },
]);

const MODAL_COPY = {
  en: {
    triggerLabel: 'Keyboard shortcuts',
    triggerTitle: 'Keyboard shortcuts (?)',
    title: 'Keyboard Shortcuts',
    subtitle: 'Navigate, edit, compare, and export in Agent Bubbles Studio without leaving your keyboard.',
    close: 'Close',
    closeAria: 'Close keyboard shortcuts',
    orSep: '/',
    openLabel: 'Open',
    footerTip: 'Press ? anytime outside text inputs to toggle this guide.',
    openPalette: 'Command Palette',
  },
  zh: {
    triggerLabel: '快捷键一览',
    triggerTitle: '快捷键一览 (?)',
    title: '快捷键一览',
    subtitle: '无需离开键盘，流畅完成主题搜索、撤销重做、对比检查与多生态导出。',
    close: '关闭',
    closeAria: '关闭快捷键一览',
    orSep: '/',
    openLabel: '打开',
    footerTip: '在非输入区域随时按 ? 键即可打开或关闭此速查表。',
    openPalette: '命令面板',
  },
};

function createKeyboardIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ab-sh-header-icon');
  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('x', '2.5');
  rect.setAttribute('y', '5.5');
  rect.setAttribute('width', '19');
  rect.setAttribute('height', '13');
  rect.setAttribute('rx', '3');
  svg.append(rect);
  for (const d of [
    'M6.5 9.5h1',
    'M10 9.5h1',
    'M13.5 9.5h1',
    'M17 9.5h.5',
    'M6.5 13h1',
    'M10 13h4',
    'M16.5 13h1',
    'M8.5 15.8h7',
  ]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function buildKeycapGroup(combos, sepText) {
  const wrap = document.createElement('span');
  wrap.className = 'ab-sh-keys';
  combos.forEach((combo, comboIdx) => {
    if (comboIdx > 0) {
      const sep = document.createElement('span');
      sep.className = 'ab-sh-key-sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = sepText;
      wrap.append(sep);
    }
    const chord = document.createElement('span');
    chord.className = 'ab-sh-chord';
    for (const token of combo) {
      const kbd = document.createElement('kbd');
      kbd.className = 'ab-sh-kbd';
      kbd.textContent = token;
      chord.append(kbd);
    }
    wrap.append(chord);
  });
  return wrap;
}

/**
 * Mount the accessible `?` Keyboard Shortcuts Cheat Sheet modal onto Studio.
 */
export function mountShortcutsHelp({
  trigger = null,
  getLang = () => 'en',
  onOpenCommandPalette = null,
  onAction = null,
} = {}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'shortcuts-dialog';
  dialog.className = 'ab-sh-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'shortcuts-title');
  dialog.setAttribute('aria-describedby', 'shortcuts-subtitle');

  const shell = document.createElement('div');
  shell.className = 'ab-sh-shell';

  // Header
  const header = document.createElement('header');
  header.className = 'ab-sh-header';

  const headLeft = document.createElement('div');
  headLeft.className = 'ab-sh-head-left';

  const iconBadge = document.createElement('span');
  iconBadge.className = 'ab-sh-icon-badge';
  iconBadge.setAttribute('aria-hidden', 'true');
  iconBadge.append(createKeyboardIcon());

  const titleGroup = document.createElement('div');
  titleGroup.className = 'ab-sh-title-group';
  const titleEl = document.createElement('h2');
  titleEl.id = 'shortcuts-title';
  titleEl.className = 'ab-sh-title';
  const subtitleEl = document.createElement('p');
  subtitleEl.id = 'shortcuts-subtitle';
  subtitleEl.className = 'ab-sh-subtitle';
  titleGroup.append(titleEl, subtitleEl);
  headLeft.append(iconBadge, titleGroup);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.id = 'shortcuts-close';
  closeBtn.className = 'ab-sh-close';
  const closeEsc = document.createElement('kbd');
  closeEsc.className = 'ab-sh-kbd ab-sh-kbd-subtle';
  closeEsc.setAttribute('aria-hidden', 'true');
  closeEsc.textContent = 'Esc';
  const closeText = document.createElement('span');
  closeBtn.append(closeText, closeEsc);

  header.append(headLeft, closeBtn);

  // Body
  const body = document.createElement('div');
  body.className = 'ab-sh-body';

  // Footer
  const footer = document.createElement('footer');
  footer.className = 'ab-sh-footer';
  const footerTip = document.createElement('p');
  footerTip.className = 'ab-sh-tip';

  const openCmdkBtn = document.createElement('button');
  openCmdkBtn.type = 'button';
  openCmdkBtn.id = 'shortcuts-open-cmdk';
  openCmdkBtn.className = 'ab-sh-cmdk-btn';
  const openCmdkText = document.createElement('span');
  const openCmdkKbd = document.createElement('kbd');
  openCmdkKbd.className = 'ab-sh-kbd';
  const platform = typeof navigator !== 'undefined'
    ? (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '')
    : '';
  openCmdkKbd.textContent = /mac|iphone|ipad|ipod/i.test(platform) ? '⌘K' : 'Ctrl K';
  openCmdkBtn.append(openCmdkText, openCmdkKbd);
  openCmdkBtn.hidden = typeof onOpenCommandPalette !== 'function';

  footer.append(footerTip, openCmdkBtn);

  shell.append(header, body, footer);
  dialog.append(shell);
  document.body.append(dialog);

  let previousFocus = null;
  const copy = () => MODAL_COPY[getLang() === 'zh' ? 'zh' : 'en'];

  function renderBody() {
    const zh = getLang() === 'zh';
    const t = copy();

    if (trigger) {
      trigger.setAttribute('aria-label', t.triggerLabel);
      trigger.title = t.triggerTitle;
    }

    titleEl.textContent = t.title;
    subtitleEl.textContent = t.subtitle;
    closeText.textContent = t.close;
    closeBtn.setAttribute('aria-label', t.closeAria);
    footerTip.textContent = t.footerTip;
    openCmdkText.textContent = t.openPalette;

    const topGrid = document.createElement('div');
    topGrid.className = 'ab-sh-grid';
    const wideCards = [];

    for (const group of SHORTCUT_GROUPS) {
      const section = document.createElement('section');
      section.className = 'ab-sh-section' + (group.wide ? ' ab-sh-section-wide' : '');
      section.dataset.shortcutCategory = group.id;

      const heading = document.createElement('h3');
      heading.className = 'ab-sh-cat-title';
      const dot = document.createElement('span');
      dot.className = 'ab-sh-cat-dot';
      dot.setAttribute('aria-hidden', 'true');
      heading.append(dot, document.createTextNode(zh ? group.titleZh : group.titleEn));
      section.append(heading);

      const list = document.createElement('ul');
      list.className = 'ab-sh-list' + (group.wide ? ' ab-sh-list-wide' : '');

      for (const item of group.items) {
        const li = document.createElement('li');
        li.className = 'ab-sh-row';
        li.dataset.shortcutItem = item.id;

        const info = document.createElement('div');
        info.className = 'ab-sh-row-info';
        const label = document.createElement('span');
        label.className = 'ab-sh-row-label';
        label.textContent = zh ? item.labelZh : item.labelEn;
        const desc = document.createElement('span');
        desc.className = 'ab-sh-row-desc';
        desc.textContent = zh ? item.descZh : item.descEn;
        info.append(label, desc);

        const combos = zh ? (item.keysZh || item.keys) : (item.keysEn || item.keys);
        const keyGroup = buildKeycapGroup(combos, t.orSep);

        if (item.action && typeof onAction === 'function') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ab-sh-action-row';
          btn.dataset.shortcutLaunch = item.action;
          btn.append(info, keyGroup);
          btn.addEventListener('click', () => {
            close({ restoreFocus: false });
            onAction(item.action);
          });
          li.classList.add('ab-sh-row-interactive');
          li.append(btn);
        } else {
          li.append(info, keyGroup);
        }
        list.append(li);
      }

      section.append(list);
      if (group.wide) wideCards.push(section);
      else topGrid.append(section);
    }

    body.replaceChildren(topGrid, ...wideCards);
  }

  function isOpen() {
    return dialog.open;
  }

  function open() {
    if (dialog.open) return;
    const other = document.querySelector('dialog[open]');
    if (other && other !== dialog) return;
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    renderBody();
    dialog.showModal();
    closeBtn.focus({ preventScroll: true });
    body.scrollTop = 0;
  }

  function close({ restoreFocus = true } = {}) {
    if (!dialog.open) return;
    dialog.close();
    const target = previousFocus;
    previousFocus = null;
    if (restoreFocus && target?.isConnected && typeof target.focus === 'function' && target !== document.body) {
      target.focus({ preventScroll: true });
    }
  }

  closeBtn.addEventListener('click', () => close());

  openCmdkBtn.addEventListener('click', () => {
    close({ restoreFocus: false });
    onOpenCommandPalette?.();
  });

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });

  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });

  const onKeydown = event => {
    if (event.isComposing || event.defaultPrevented) return;
    if (dialog.open) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key === '?' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
      return;
    }

    if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    open();
  };

  document.addEventListener('keydown', onKeydown, true);

  const onTriggerClick = event => {
    event.preventDefault();
    open();
  };
  trigger?.addEventListener('click', onTriggerClick);

  renderBody();

  return {
    open,
    close,
    isOpen,
    setLang: () => renderBody(),
    destroy: () => {
      document.removeEventListener('keydown', onKeydown, true);
      trigger?.removeEventListener('click', onTriggerClick);
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}

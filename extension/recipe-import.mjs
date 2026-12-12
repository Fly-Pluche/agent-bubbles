import { normalizeRecipe } from '../src/core/recipe.mjs';
import {
  MAX_DECOMPRESSED_BYTES,
  MAX_SHARE_TOKEN_CHARS,
  SHARE_VERSION,
  encodeShareRecipe,
} from '../src/core/share.mjs';

export { MAX_DECOMPRESSED_BYTES, MAX_SHARE_TOKEN_CHARS, SHARE_VERSION };
export const MAX_IMPORT_BYTES = 512 * 1024;
export const MAX_JSON_DEPTH = 10;
export const MAX_SHARE_URL_CHARS = MAX_SHARE_TOKEN_CHARS + 2048;

const SHARE_PREFIX = `v${SHARE_VERSION}.`;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KNOWN_TOP_KEYS = new Set([
  '$schema', 'meta',
  'schemaVersion', 'basePreset', 'preset', 'skin', 'mode', 'persona', 'status',
  'surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'policy',
  'scope', 'snowfall', 'snowIntensity', 'showComposerMascot', 'characterPack',
  'customAvatars', 'modelBindings', 'recipe',
]);
const SHARE_ENVELOPE_KEYS = new Set(['v', 'r', 'o']);
const URI_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const THEME_PATH_SLUG_RE = /\/themes\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/i;

// Allow only inline raster data URLs so imported recipes never trigger remote requests or inline SVG scripts.
const AVATAR_DATA_URL_RE = /^data:image\/(?:png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const WALLPAPER_DATA_URL_RE = /^data:image\/(?:png|webp|gif|jpeg|jpg|avif);base64,[A-Za-z0-9+/=\s]+$/i;

export class RecipeImportError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RecipeImportError';
    this.code = code;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasEntries(value) {
  return value != null && typeof value === 'object' && Object.keys(value).length > 0;
}

function assertSafeTree(value, depth = 1) {
  if (value === null || typeof value !== 'object') return;
  if (depth > MAX_JSON_DEPTH) {
    throw new RecipeImportError('invalid-structure', 'JSON exceeds maximum nesting depth');
  }
  if (Array.isArray(value)) {
    for (const item of value) assertSafeTree(item, depth + 1);
    return;
  }
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      throw new RecipeImportError('invalid-structure', `Disallowed key: ${key}`);
    }
    assertSafeTree(value[key], depth + 1);
  }
}

function assertLocalImageValue(value, pattern, field) {
  if (value == null || value === '') return;
  if (typeof value !== 'string') {
    throw new RecipeImportError('invalid-recipe', `Invalid image value for ${field}`);
  }
  const trimmed = value.trim();
  if (!trimmed) return;
  if (/[\x00-\x1f\x7f\\]/.test(trimmed) || !pattern.test(trimmed)) {
    throw new RecipeImportError('remote-image', `Disallowed image URL in ${field}`);
  }
}

function assertAvatarSlotsLocal(slots, field) {
  if (slots == null) return;
  if (typeof slots === 'string') {
    assertLocalImageValue(slots, AVATAR_DATA_URL_RE, field);
    return;
  }
  if (!isPlainObject(slots)) return;
  for (const [slot, asset] of Object.entries(slots)) {
    assertLocalImageValue(asset, AVATAR_DATA_URL_RE, `${field}.${slot}`);
  }
}

function assertRawImagesLocal(node) {
  if (!isPlainObject(node)) return;
  if (node.backdrop && isPlainObject(node.backdrop)) {
    assertLocalImageValue(node.backdrop.wallpaper, WALLPAPER_DATA_URL_RE, 'backdrop.wallpaper');
  }
  for (const container of [node, node.mascot]) {
    if (!isPlainObject(container)) continue;
    if (isPlainObject(container.customAvatars)) {
      for (const [id, slots] of Object.entries(container.customAvatars)) {
        assertAvatarSlotsLocal(slots, `customAvatars.${id}`);
      }
    }
    const bindings = Array.isArray(container.modelBindings)
      ? container.modelBindings
      : isPlainObject(container.modelBindings)
        ? Object.values(container.modelBindings)
        : [];
    for (const binding of bindings) {
      if (isPlainObject(binding) && binding.avatars !== undefined) {
        assertAvatarSlotsLocal(binding.avatars, `modelBindings.${binding.id ?? 'entry'}.avatars`);
      }
    }
  }
  if (isPlainObject(node.recipe)) {
    assertRawImagesLocal(node.recipe);
  }
}

function assertNoSharedAssets(node) {
  if (!isPlainObject(node)) return;
  if (node.backdrop && isPlainObject(node.backdrop) && node.backdrop.wallpaper) {
    throw new RecipeImportError('remote-image', 'Shared links cannot contain wallpaper images');
  }
  for (const section of [node, node.mascot]) {
    if (!isPlainObject(section)) continue;
    if (hasEntries(section.customAvatars)) {
      throw new RecipeImportError('remote-image', 'Shared links cannot contain avatar images');
    }
    const bindings = Array.isArray(section.modelBindings)
      ? section.modelBindings
      : isPlainObject(section.modelBindings)
        ? Object.values(section.modelBindings)
        : [];
    if (bindings.some(binding => isPlainObject(binding) && hasEntries(binding.avatars))) {
      throw new RecipeImportError('remote-image', 'Shared links cannot contain avatar images');
    }
  }
  if (isPlainObject(node.recipe)) {
    assertNoSharedAssets(node.recipe);
  }
}

function assertTopLevelKeys(node) {
  if (!isPlainObject(node)) {
    throw new RecipeImportError('invalid-structure', 'Expected a JSON object');
  }
  const keys = Object.keys(node);
  if (!keys.length) {
    throw new RecipeImportError('invalid-structure', 'Recipe object is empty');
  }
  let hasRecipeKey = false;
  for (const key of keys) {
    if (!KNOWN_TOP_KEYS.has(key)) {
      throw new RecipeImportError('invalid-structure', `Unexpected top-level key: ${key}`);
    }
    if (key === '$schema') {
      if (typeof node.$schema !== 'string' || CONTROL_CHARS_RE.test(node.$schema)) {
        throw new RecipeImportError('invalid-structure', 'Invalid $schema field');
      }
      continue;
    }
    if (key === 'meta') {
      if (!isPlainObject(node.meta)) {
        throw new RecipeImportError('invalid-structure', 'Invalid meta field');
      }
      continue;
    }
    hasRecipeKey = true;
  }
  if (!hasRecipeKey) {
    throw new RecipeImportError('invalid-structure', 'Recipe object is missing recipe fields');
  }
  if (node.recipe !== undefined) {
    assertTopLevelKeys(node.recipe);
  }
}

export function parseImportedRecipe(rawText) {
  if (typeof rawText !== 'string') {
    throw new RecipeImportError('invalid-json', 'Expected JSON text');
  }
  const byteLength = new TextEncoder().encode(rawText).byteLength;
  if (byteLength > MAX_IMPORT_BYTES) {
    throw new RecipeImportError('too-large', 'Recipe JSON exceeds 512 KiB');
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new RecipeImportError('invalid-json', 'Malformed JSON');
  }
  assertSafeTree(parsed);
  assertTopLevelKeys(parsed);
  assertRawImagesLocal(parsed);

  let normalized;
  try {
    normalized = normalizeRecipe(parsed, { strict: true });
  } catch (error) {
    throw new RecipeImportError('invalid-recipe', error?.message || 'Validation failed');
  }

  // Re-verify normalized output as defense-in-depth.
  assertRawImagesLocal(normalized);
  return normalized;
}

export async function readImportedRecipeFile(file) {
  if (!file || typeof file.text !== 'function') {
    throw new RecipeImportError('read-failed', 'Invalid file handle');
  }
  if (typeof file.size === 'number' && file.size > MAX_IMPORT_BYTES) {
    throw new RecipeImportError('too-large', 'Recipe JSON exceeds 512 KiB');
  }
  const text = await file.text();
  return parseImportedRecipe(text);
}

export function sanitizeImportLabel(fileName = '') {
  const clean = String(fileName)
    .replace(/^.*[\\/]/, '')
    .replace(/\.json$/i, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim();
  return (clean || 'recipe').slice(0, 48);
}

function deriveRecipeLabel(recipe, preferred = '') {
  const cleaned = typeof preferred === 'string'
    ? preferred.replace(CONTROL_CHARS_RE, '').trim()
    : '';
  if (cleaned) return sanitizeImportLabel(cleaned);
  const palette = recipe?.surface?.palette;
  if (typeof palette === 'string' && palette && palette !== 'default' && palette !== 'custom') {
    return sanitizeImportLabel(palette);
  }
  return sanitizeImportLabel(recipe?.basePreset || 'recipe');
}

function extractShareToken(trimmed) {
  if (trimmed.length > MAX_SHARE_URL_CHARS) {
    throw new RecipeImportError('too-large', 'Share link exceeds size limit');
  }
  if (CONTROL_CHARS_RE.test(trimmed) || /\s/.test(trimmed)) {
    throw new RecipeImportError('invalid-share', 'Share link contains invalid whitespace or control characters');
  }

  if (trimmed.startsWith('//')) {
    throw new RecipeImportError('unsafe-url', 'Protocol-relative URLs are not allowed');
  }

  if (trimmed.startsWith('#')) {
    if (!trimmed.startsWith('#r=')) {
      throw new RecipeImportError('invalid-share', 'Share hash must start with #r=v1.');
    }
    return { token: trimmed.slice(3), slugHint: '' };
  }

  if (trimmed.startsWith('r=')) {
    return { token: trimmed.slice(2), slugHint: '' };
  }

  if (trimmed.startsWith(SHARE_PREFIX)) {
    return { token: trimmed, slugHint: '' };
  }

  if (URI_SCHEME_RE.test(trimmed)) {
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new RecipeImportError('unsafe-url', 'Malformed URL');
    }
    if (parsed.protocol !== 'https:') {
      throw new RecipeImportError('unsafe-url', 'Only HTTPS Studio share URLs are allowed');
    }
    if (parsed.username || parsed.password || !parsed.hostname) {
      throw new RecipeImportError('unsafe-url', 'URLs with embedded credentials are not allowed');
    }
    if (!parsed.hash || !parsed.hash.startsWith('#r=')) {
      throw new RecipeImportError('invalid-share', 'Studio URL is missing a #r=v1. share fragment');
    }
    const slugMatch = parsed.pathname.match(THEME_PATH_SLUG_RE);
    return {
      token: parsed.hash.slice(3),
      slugHint: slugMatch ? slugMatch[1] : '',
    };
  }

  throw new RecipeImportError('invalid-share', 'Expected a Studio #r=v1. share link or JSON recipe');
}

async function inflateShareBytes(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let json = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return json + decoder.decode();
      size += value.byteLength;
      if (size > MAX_DECOMPRESSED_BYTES) {
        throw new RecipeImportError('too-large', 'Share payload exceeds 64 KiB');
      }
      json += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof RecipeImportError) throw error;
    throw new RecipeImportError('invalid-share', 'Malformed compressed share payload');
  } finally {
    reader.releaseLock();
  }
}

async function decodeValidatedShareToken(token) {
  if (!token.startsWith(SHARE_PREFIX)) {
    throw new RecipeImportError('invalid-share', 'Expected a v1 share token');
  }
  if (token.length > MAX_SHARE_TOKEN_CHARS) {
    throw new RecipeImportError('too-large', 'Share token exceeds 16,384 character limit');
  }
  const encoded = token.slice(SHARE_PREFIX.length);
  if (!encoded || !BASE64URL_RE.test(encoded) || encoded.length % 4 === 1) {
    throw new RecipeImportError('invalid-share', 'Invalid share token base64url encoding');
  }

  let binary;
  try {
    binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    throw new RecipeImportError('invalid-share', 'Invalid share token base64url encoding');
  }

  const rawJson = await inflateShareBytes(Uint8Array.from(binary, char => char.charCodeAt(0)));
  let payload;
  try {
    payload = JSON.parse(rawJson);
  } catch {
    throw new RecipeImportError('invalid-share', 'Malformed share payload JSON');
  }

  assertSafeTree(payload);
  if (!isPlainObject(payload)) {
    throw new RecipeImportError('invalid-share', 'Share payload must be an object');
  }
  for (const key of Object.keys(payload)) {
    if (!SHARE_ENVELOPE_KEYS.has(key)) {
      throw new RecipeImportError('invalid-structure', `Unexpected share envelope key: ${key}`);
    }
  }
  if (payload.v !== SHARE_VERSION || !isPlainObject(payload.r)) {
    throw new RecipeImportError('invalid-share', 'Invalid v1 share payload');
  }

  const omitted = Object.hasOwn(payload, 'o') ? payload.o : [];
  if (
    !Array.isArray(omitted) ||
    omitted.length > 8 ||
    !omitted.every(tag => typeof tag === 'string' && /^[a-z0-9:_-]{1,40}$/.test(tag))
  ) {
    throw new RecipeImportError('invalid-share', 'Invalid share omission labels');
  }

  assertTopLevelKeys(payload.r);
  assertNoSharedAssets(payload.r);

  let recipe;
  try {
    recipe = normalizeRecipe(payload.r, { strict: true });
  } catch (error) {
    throw new RecipeImportError('invalid-recipe', error?.message || 'Validation failed');
  }

  assertNoSharedAssets(recipe);
  return { version: SHARE_VERSION, recipe, omitted };
}

export async function parseRecipeOrShareInput(rawText) {
  if (typeof rawText !== 'string') {
    throw new RecipeImportError('empty-input', 'Expected a share link or JSON recipe');
  }
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new RecipeImportError('empty-input', 'Paste a Studio #r=v1. link or JSON recipe first');
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const recipe = parseImportedRecipe(trimmed);
    let metaName = '';
    try {
      const parsed = JSON.parse(trimmed);
      if (isPlainObject(parsed?.meta) && typeof parsed.meta.name === 'string') {
        metaName = parsed.meta.name;
      }
    } catch {
      metaName = '';
    }
    return {
      source: 'json',
      recipe,
      omitted: [],
      name: deriveRecipeLabel(recipe, metaName),
    };
  }

  const { token, slugHint } = extractShareToken(trimmed);
  const decoded = await decodeValidatedShareToken(token);
  return {
    source: 'share',
    recipe: decoded.recipe,
    omitted: decoded.omitted,
    name: deriveRecipeLabel(decoded.recipe, slugHint),
  };
}

export async function buildStudioShareUrl(recipe, baseUrl = 'https://fly-pluche.github.io/agent-bubbles/') {
  if (typeof baseUrl !== 'string' || !baseUrl.startsWith('https://')) {
    throw new RecipeImportError('unsafe-url', 'Share base URL must use HTTPS');
  }
  const encoded = await encodeShareRecipe(recipe);
  const normalizedBase = baseUrl.split('#')[0];
  return {
    url: `${normalizedBase}${encoded.hash}`,
    hash: encoded.hash,
    token: encoded.token,
    omitted: encoded.omitted,
    recipe: encoded.recipe,
  };
}

export function deriveRecipeSwatches(recipe, catalogById) {
  const paletteMatch = recipe?.surface?.palette && catalogById?.get(recipe.surface.palette);
  const fallback = paletteMatch?.swatches
    ?? catalogById?.get(recipe?.basePreset)?.swatches
    ?? ['#e1eaf8', '#4984cd', '#7195c6', '#ffffff'];
  const swatches = [...fallback];
  const customAccent = recipe?.surface?.user?.colorSource === 'custom'
    ? recipe.surface.user.accent
    : recipe?.surface?.colorSource === 'custom'
      ? recipe.surface.accent
      : (!paletteMatch && recipe?.surface?.accent && recipe.surface.accent.toLowerCase() !== '#5b6cff'
        ? recipe.surface.accent
        : null);
  if (customAccent) {
    swatches[2] = customAccent;
  }
  return swatches;
}

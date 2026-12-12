import { normalizeRecipe } from '../src/core/recipe.mjs';

export const MAX_IMPORT_BYTES = 512 * 1024;
export const MAX_JSON_DEPTH = 10;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KNOWN_TOP_KEYS = new Set([
  'schemaVersion', 'basePreset', 'preset', 'skin', 'mode', 'persona', 'status',
  'surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'policy',
  'scope', 'snowfall', 'snowIntensity', 'showComposerMascot', 'characterPack',
  'customAvatars', 'modelBindings', 'recipe',
]);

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

function assertTopLevelKeys(node) {
  if (!isPlainObject(node)) {
    throw new RecipeImportError('invalid-structure', 'Expected a JSON object');
  }
  const keys = Object.keys(node);
  if (!keys.length) {
    throw new RecipeImportError('invalid-structure', 'Recipe object is empty');
  }
  for (const key of keys) {
    if (!KNOWN_TOP_KEYS.has(key)) {
      throw new RecipeImportError('invalid-structure', `Unexpected top-level key: ${key}`);
    }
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

export function deriveRecipeSwatches(recipe, catalogById) {
  const fallback = catalogById?.get(recipe?.basePreset)?.swatches ?? ['#e1eaf8', '#4984cd', '#7195c6', '#ffffff'];
  const swatches = [...fallback];
  const customAccent = recipe?.surface?.user?.colorSource === 'custom'
    ? recipe.surface.user.accent
    : recipe?.surface?.colorSource === 'custom'
      ? recipe.surface.accent
      : null;
  if (customAccent) {
    swatches[2] = customAccent;
  }
  return swatches;
}

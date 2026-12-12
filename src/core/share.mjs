import { normalizeRecipe } from './recipe.mjs';

export const SHARE_VERSION = 1;
export const MAX_SHARE_TOKEN_CHARS = 16384;
export const MAX_DECOMPRESSED_BYTES = 65536;
export const MAX_JSON_DEPTH = 10;
const prefix = 'v' + SHARE_VERSION + '.';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x1000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x1000));
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function checkByteSize(size) {
  if (size > MAX_DECOMPRESSED_BYTES) throw new RangeError('Share payload exceeds 64 KiB');
}

function checkTokenSize(size) {
  if (size > MAX_SHARE_TOKEN_CHARS) throw new RangeError('Share token exceeds 16384 characters');
}

function hasEntries(value) {
  return value != null && Object.keys(value).length > 0;
}

export async function encodeShareRecipe(inputRecipe) {
  const recipe = normalizeRecipe(inputRecipe, { strict: true });
  const omittedTags = new Set();
  if (recipe.backdrop.wallpaper) {
    recipe.backdrop.wallpaper = '';
    if (recipe.backdrop.ambient === 'wallpaper') recipe.backdrop.ambient = 'none';
    omittedTags.add('wallpaper');
  }
  if (hasEntries(recipe.mascot.customAvatars)) {
    recipe.mascot.customAvatars = {};
    omittedTags.add('custom-avatars');
  }
  for (const binding of recipe.mascot.modelBindings) {
    if (hasEntries(binding.avatars)) {
      delete binding.avatars;
      omittedTags.add('model-avatars');
    }
  }
  const omitted = [...omittedTags].sort();
  const payload = { v: SHARE_VERSION, r: recipe };
  if (omitted.length) payload.o = omitted;
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  checkByteSize(bytes.length);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  checkTokenSize(prefix.length + Math.ceil(compressed.length * 4 / 3));
  const encoded = bytesToBase64Url(compressed);
  const token = prefix + encoded;
  return { version: SHARE_VERSION, token, hash: '#r=' + token, omitted, recipe };
}

async function inflate(bytes) {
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
      checkByteSize(size);
      json += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function checkStructure(value, depth = 1) {
  if (value === null || typeof value !== 'object') return;
  if (depth > MAX_JSON_DEPTH) throw new RangeError('Share JSON exceeds maximum nesting depth');
  if (Array.isArray(value)) {
    for (const child of value) checkStructure(child, depth + 1);
    return;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) throw new TypeError(`Share JSON contains forbidden key: ${key}`);
    checkStructure(value[key], depth + 1);
  }
}

function checkAssets(recipe) {
  // normalizeRecipe also accepts nested recipes, v1 aliases, and bindings keyed by ID.
  if (recipe.backdrop?.wallpaper) throw new TypeError('Shared recipes cannot contain wallpaper images');
  for (const section of [recipe, recipe.mascot]) {
    if (hasEntries(section?.customAvatars) ||
        Object.values(section?.modelBindings ?? {}).some(binding => hasEntries(binding?.avatars))) {
      throw new TypeError('Shared recipes cannot contain avatar images');
    }
  }
  if (recipe.recipe && typeof recipe.recipe === 'object') checkAssets(recipe.recipe);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function decodeShareRecipe(input) {
  if (typeof input !== 'string') throw new TypeError('Expected a share token string');
  const token = input.trim().replace(/^#?r=/, '');
  if (!token.startsWith(prefix)) throw new TypeError('Expected a v1 share token');
  checkTokenSize(token.length);
  const encoded = token.slice(prefix.length);
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length % 4 === 1) throw new TypeError('Invalid share token base64url');
  const padded = encoded + '='.repeat((4 - encoded.length % 4) % 4);
  const binary = atob(padded.replaceAll('-', '+').replaceAll('_', '/'));
  const payload = JSON.parse(await inflate(Uint8Array.from(binary, char => char.charCodeAt(0))));
  checkStructure(payload);
  if (!isRecord(payload) || payload.v !== SHARE_VERSION || !isRecord(payload.r)) throw new TypeError('Invalid v1 share payload');
  checkAssets(payload.r);
  const omitted = Object.hasOwn(payload, 'o') ? payload.o : [];
  if (!Array.isArray(omitted) || omitted.length > 8 ||
      !omitted.every(tag => typeof tag === 'string' && /^[a-z0-9:_-]{1,40}$/.test(tag))) {
    throw new TypeError('Invalid share omission labels');
  }
  const recipe = normalizeRecipe(payload.r, { strict: true });
  return { version: SHARE_VERSION, recipe, omitted };
}

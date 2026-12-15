import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getHost } from '../adapters/hosts.mjs';
import { loadCharacterPack } from '../personas/index.mjs';
import { normalizeRecipe, patchRecipe } from './recipe.mjs';

const defaultPackPath = fileURLToPath(new URL('../../assets/chibi/character-pack.json', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
export const licenseBanner = '/*! agent-bubbles v' + version + ' | MIT License */\n/*!\n' +
  readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8').trimEnd() + '\n*/\n';

/** Check whether the default chibi character pack and its local image files are present on disk. */
export function hasDefaultChibiAssets(packPath = defaultPackPath) {
  if (!packPath || !existsSync(packPath)) return false;
  try {
    const data = JSON.parse(readFileSync(packPath, 'utf8'));
    const avatars = data?.customAvatars ?? data;
    if (!avatars || typeof avatars !== 'object' || Array.isArray(avatars)) return false;
    const dir = dirname(packPath);
    let foundLocal = false;
    for (const def of Object.values(avatars)) {
      const slots = typeof def === 'string' ? { default: def } : def;
      if (!slots || typeof slots !== 'object' || Array.isArray(slots)) return false;
      for (const value of Object.values(slots)) {
        if (typeof value !== 'string') continue;
        if (/^(?:data:|https?:\/\/)/i.test(value)) continue;
        foundLocal = true;
        if (!existsSync(resolve(dir, value))) return false;
      }
    }
    return foundLocal;
  } catch {
    return false;
  }
}

/** Resolve file inputs on the Node side. Recipes exported from here remain portable JSON. */
export function resolveCompileRecipe(options = {}) {
  const { recipe: source, characterPack, ...overrides } = options;
  const input = typeof source === 'string' ? JSON.parse(readFileSync(source, 'utf8')) : source;
  if (source !== undefined && (!input || typeof input !== 'object' || Array.isArray(input))) {
    throw new TypeError('Expected a recipe object');
  }
  const strict = { strict: true };
  const selection = overrides.basePreset ?? overrides.preset ?? overrides.skin;
  const base = input === undefined ? {} : { ...input };
  if (selection !== undefined) base.basePreset = selection;
  // File overrides survive a base preset choice; command-line knobs win last.
  const { basePreset, preset, skin, ...fields } = overrides;
  if (characterPack === false) fields.characterPack = false;
  let recipe = input === undefined
    ? normalizeRecipe({ ...base, ...fields }, strict)
    : patchRecipe(normalizeRecipe(base, strict), fields, strict);
  if (typeof characterPack === 'string') {
    const pack = loadCharacterPack(characterPack, recipe.mascot.modelBindings);
    for (const [id, slots] of Object.entries(recipe.mascot.customAvatars)) {
      pack[id] = { ...pack[id], ...(typeof slots === 'string' ? { default: slots } : slots) };
    }
    recipe = patchRecipe(recipe, { mascot: { customAvatars: pack } }, strict);
  }
  return recipe;
}

export function resolveBuildOptions(options) {
  const target = getHost(options.target ?? 'generic').id;
  return {
    target,
    recipe: resolveCompileRecipe(options),
    lean: options.lean === true,
    bundleAllModules: options.bundleAllModules === true,
  };
}

export function runtimeAssets(settings, options = {}) {
  const { recipe, bundleAllModules } = settings;
  if (options.builtinAvatars != null) return options.builtinAvatars;
  const needsPack = options.characterPack !== false && (bundleAllModules ||
    (recipe.mascot.enabled && recipe.mascot.assetPack === 'builtin-chibi'));
  if (!needsPack) return {};
  const packPath = options.defaultPackPath ?? defaultPackPath;
  if (!hasDefaultChibiAssets(packPath)) return {};
  try {
    return loadCharacterPack(packPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return {};
    throw error;
  }
}

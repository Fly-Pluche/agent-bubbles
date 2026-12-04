import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadCharacterPack } from '../personas/index.mjs';
import { normalizeRecipe, patchRecipe } from './recipe.mjs';

const defaultPackPath = fileURLToPath(new URL('../../assets/chibi/character-pack.json', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
export const licenseBanner = '/*! agent-bubbles v' + version + ' | MIT License */\n/*!\n' +
  readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8').trimEnd() + '\n*/\n';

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
  const target = options.target ?? 'generic';
  if (!['generic', 'antigravity'].includes(target)) throw new TypeError('Unknown target: ' + target);
  return {
    target,
    recipe: resolveCompileRecipe(options),
    lean: options.lean === true,
    bundleAllModules: options.bundleAllModules === true,
  };
}

export function runtimeAssets(settings, options) {
  const { recipe, lean, bundleAllModules } = settings;
  const needsPack = options.characterPack !== false && (!lean || bundleAllModules ||
    (recipe.mascot.enabled && recipe.mascot.assetPack === 'builtin-chibi'));
  return options.builtinAvatars ?? (needsPack ? loadCharacterPack(defaultPackPath) : {});
}

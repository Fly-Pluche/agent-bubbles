import { compileThemeCss } from '../core/compile.mjs';
import manifest from '../../theme-pack.json' with { type: 'json' };

export const SKINS = Object.freeze(Object.fromEntries(manifest.skins.map(skin => [
  skin.id,
  Object.freeze({
    ...skin,
    modes: Object.freeze([...skin.modes]),
    supportsEffects: Object.freeze([...skin.supportsEffects]),
  }),
])));

export function listSkins() {
  return Object.values(SKINS);
}

export function getSkin(id = 'imessage') {
  if (!Object.hasOwn(SKINS, id)) throw new RangeError(`Unknown skin: ${id}`);
  return SKINS[id];
}

export function readSkinCss(id) {
  return compileThemeCss({ skin: getSkin(id).id });
}

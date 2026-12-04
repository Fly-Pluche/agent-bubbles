import { readFileSync, realpathSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { sanitizeImageUrl } from './assets.mjs';
import { BUILTIN_MODEL_BINDINGS, EXTRA_MODEL_BINDINGS, modelEntries, validModelId } from '../modules/mascot/matcher.mjs';

export { PERSONAS, listPersonas, getPersona, sanitizeImageUrl, resolveAvatarAsset } from './assets.mjs';
export { renderChibiSvg } from './chibi-svg.mjs';

const mimeTypes = new Map([
  ['.png', 'image/png'], ['.webp', 'image/webp'], ['.gif', 'image/gif'], ['.svg', 'image/svg+xml'],
]);
const slotNames = new Set(['default', 'idle', 'thinking', 'done', 'error']);

function inlineSlot(input, directory) {
  const url = sanitizeImageUrl(input);
  if (!url) throw new Error('Expected an image data URI, HTTP(S) URL, or relative image path');
  if (/^(?:data:|https?:\/\/)/i.test(url)) return url;
  if (isAbsolute(url)) throw new Error(`Character pack image must have a relative path: ${url}`);
  const mime = mimeTypes.get(extname(url).toLowerCase());
  if (!mime) throw new Error(`Unsupported character pack image type: ${url}`);
  const path = realpathSync(resolve(directory, url));
  const local = relative(directory, path);
  if (local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) {
    throw new Error(`Image is outside the character pack directory: ${url}`);
  }
  return `data:${mime};base64,${readFileSync(path).toString('base64')}`;
}

/** Load portable slots; bundle images beside the JSON file or inside a subdirectory. */
export function loadCharacterPack(filePath, modelBindings = []) {
  const path = realpathSync(filePath);
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const avatars = data?.customAvatars ?? data;
  if (!avatars || typeof avatars !== 'object' || Array.isArray(avatars)) {
    throw new Error('Character pack must contain a persona-keyed customAvatars object');
  }
  const models = [...BUILTIN_MODEL_BINDINGS, ...EXTRA_MODEL_BINDINGS, ...modelEntries(modelBindings)];
  const allowed = new Set(models.map(model => model.id));
  const result = {};
  for (const [id, definition] of Object.entries(avatars)) {
    if (!validModelId(id)) throw new Error(`Invalid character pack persona: ${id}`);
    if (!allowed.has(id)) throw new Error(`Unknown character pack persona: ${id}`);
    const slots = typeof definition === 'string' ? { default: definition } : definition;
    if (!slots || typeof slots !== 'object' || Array.isArray(slots)) throw new Error(`Invalid slots for ${id}`);
    result[id] = {};
    for (const [state, input] of Object.entries(slots)) {
      if (!slotNames.has(state)) throw new Error(`Unknown character pack slot: ${id}.${state}`);
      result[id][state] = inlineSlot(input, dirname(path));
    }
  }
  return result;
}

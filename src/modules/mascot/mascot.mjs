import { browserBuiltinAvatars } from './builtin-assets.mjs';
import { matchModel } from './matcher.mjs';
import { resolveAvatarAsset } from '../../personas/assets.mjs';
import { renderChibiSvg } from '../../personas/chibi-svg.mjs';

const portraitCache = new Map();
const displayedSources = new WeakMap();

function vectorPortrait(character, state) {
  const id = ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen', 'grok', 'kimi'].includes(character) ? character : 'gemini';
  const key = id + ':' + state;
  if (!portraitCache.has(key)) {
    portraitCache.set(key, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderChibiSvg(id, state)));
  }
  return portraitCache.get(key);
}

export function renderMascot({ host, role, slots, model, status = 'idle', builtinAvatars }, config) {
  const placement = role === 'assistant' ? config.assistantPlacement : config.composerPlacement;
  if (!config.enabled || placement === 'off') {
    slots.removeSlot(host, 'mascot');
    return null;
  }
  const character = config.bindMode === 'single' ? matchModel(config.singlePersona, config.modelBindings) : model;
  const state = ['thinking', 'error', 'done'].includes(status) ? status : 'idle';
  const key = character.character || character.id;
  const portrait = resolveAvatarAsset(character.id, state, config.customAvatars) ||
    resolveAvatarAsset(character.id, state, { [character.id]: character.avatars }) ||
    (config.assetPack === 'builtin-chibi' && resolveAvatarAsset(key, state, builtinAvatars ?? browserBuiltinAvatars())) ||
    vectorPortrait(key, state);
  const badge = slots.ensureSlot(host, 'mascot', { layer: 'mascot', prepend: true });
  let image = badge.firstChild;
  if (!image) {
    image = host.ownerDocument.createElement('img');
    image.alt = '';
    image.draggable = false;
    badge.append(image, host.ownerDocument.createElement('span'));
  }
  for (const [attr, value] of Object.entries({
    'data-ab-badge': role, 'data-ab-placement': placement, 'data-ab-nameplate': config.nameplate,
    'data-ab-motion': config.motion, 'data-ab-expression': state, 'data-ab-character': character.id,
    'aria-hidden': 'true',
  })) {
    if (badge.getAttribute(attr) !== value) badge.setAttribute(attr, value);
  }
  const label = badge.lastChild;
  if (label.textContent !== character.name) label.textContent = character.name;
  if (displayedSources.get(image) !== portrait) {
    // Failed external and custom images fall back without retrying on each DOM scan.
    image.onerror = () => { image.onerror = null; image.src = vectorPortrait(key, state); };
    displayedSources.set(image, portrait);
    image.setAttribute('src', portrait);
  }
  return badge;
}

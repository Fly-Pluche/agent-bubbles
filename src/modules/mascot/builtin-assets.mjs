// The inline compiler supplies the same pack as portable image data URLs.
// Direct browser ESM uses module-relative assets and loads only visible portraits.
let browserAssets;
export function browserBuiltinAvatars() {
  if (browserAssets) return browserAssets;
  const moduleUrl = import.meta.url;
  if (!moduleUrl) return {};
  const root = new URL('../../../assets/chibi/', moduleUrl);
  const assets = {};
  for (const id of ['gemini', 'claude', 'chatgpt', 'deepseek']) {
    const slots = {};
    for (const state of ['idle', 'thinking', 'done', 'error']) {
      const fallback = (id === 'gemini' && ['done', 'error'].includes(state)) || (id === 'deepseek' && state === 'done');
      slots[state] = new URL(id + '-' + (fallback ? 'idle' : state) + '.webp', root).href;
    }
    slots.default = slots.idle;
    assets[id] = slots;
  }
  browserAssets = assets;
  return browserAssets;
}

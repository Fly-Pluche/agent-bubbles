// Browser-safe metadata and avatar slots. Custom images are only used as <img> sources.
export const PERSONAS = Object.freeze(Object.fromEntries([
  ['gemini', 'Gemini', 'Starlight Cat', '星辰猫耳', '#5B6CFF', '#8FA3FF', ['antigravity', 'gemini', 'google', 'gemma', 'vertex', 'gemini-2.5', 'gemini-3', 'gemini-4']],
  ['claude', 'Claude', 'Apricot Blossom', '暖橙书花', '#D97757', '#E89578', ['claude-code', 'claude', 'anthropic', 'sonnet', 'opus', 'haiku']],
  ['chatgpt', 'ChatGPT', 'Silver Dragon', '银白龙角', '#10A37F', '#38C9A4', ['codex', 'chatgpt', 'openai', 'gpt', 'gpt-5', 'gpt-4.1', 'gpt-4o', 'o1', 'o3', 'o4', 'o4-mini']],
  ['deepseek', 'DeepSeek', 'Azure Whale', '湛蓝鲸鱼', '#2E6BFF', '#6AA1FF', ['deepseek', 'deep-seek', 'deep seek', 'deepseek-r1', 'deepseek-v3', 'ds', 'r1', 'v3']],
].map(([id, name, character, characterZh, accent, accentDark, harnesses]) => [id, Object.freeze({
  id, name, label: `${name} · ${character}`, labelZh: `${name} · ${characterZh}`,
  accent, accentDark, harnesses: Object.freeze(harnesses),
})])));

export function listPersonas() {
  return Object.values(PERSONAS);
}

export function getPersona(id) {
  return Object.hasOwn(PERSONAS, id) ? PERSONAS[id] : null;
}

export function sanitizeImageUrl(input, { wallpaper = false } = {}) {
  if (typeof input !== 'string') return null;
  const url = input.trim();
  if (!url || /[\x00-\x1f\x7f\\]/.test(url)) return null;
  if (/^data:/i.test(url)) {
    const mime = url.match(/^data:image\/([a-z0-9+.-]+)(?:;(?:charset=[\w-]+|utf8))?(?:;base64)?,.+$/i)?.[1].toLowerCase();
    return ['png', 'webp', 'gif', 'svg+xml'].includes(mime) ||
      (wallpaper && ['jpeg', 'jpg', 'avif'].includes(mime)) ? url : null;
  }
  if (/^https?:\/\//i.test(url)) {
    try {
      return new URL(url).hostname ? url : null;
    } catch {
      return null;
    }
  }
  if (/^[a-z][\w+.-]*:|^\/\/|^[?#]/i.test(url)) return null;
  return url;
}

export function resolveAvatarAsset(personaId, state, customAvatars) {
  if (!customAvatars || !Object.hasOwn(customAvatars, personaId)) return null;
  const slots = customAvatars[personaId];
  if (typeof slots === 'string') return sanitizeImageUrl(slots);
  if (!slots || typeof slots !== 'object') return null;
  const override = Object.hasOwn(slots, state) && sanitizeImageUrl(slots[state]);
  return override || (Object.hasOwn(slots, 'default') && sanitizeImageUrl(slots.default)) || null;
}

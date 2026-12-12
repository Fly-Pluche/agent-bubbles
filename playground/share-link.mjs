export const DEFAULT_SHARE_BASE = 'https://fly-pluche.github.io/agent-bubbles/';

// An explicit deployment URL must not carry a session, query or stale recipe.
export function normalizeShareBase(value) {
  if (value == null || value === '') return '';
  if (typeof value !== 'string') throw new TypeError('Expected a Studio URL.');
  const base = value.trim();
  if (!base) return '';
  if (!/^https?:\/\/[^/]/i.test(base) || /[\s\\?#\x00-\x1f\x7f]/.test(base)) {
    throw new TypeError('Expected an absolute HTTP(S) Studio URL without a query or fragment.');
  }
  const url = new URL(base);
  if (url.username || url.password) throw new TypeError('Studio URLs cannot contain credentials.');
  return url.href;
}

export function shareLinkFor(hash, { currentUrl, online, shareBase }) {
  const url = new URL(normalizeShareBase(shareBase) || (online ? currentUrl : DEFAULT_SHARE_BASE));
  url.hash = hash;
  return url.href;
}

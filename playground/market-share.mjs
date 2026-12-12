import { DEFAULT_SHARE_BASE, normalizeShareBase } from './share-link.mjs';

function isLocalUrl(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' ||
    host === '0.0.0.0' || /^127(?:\.\d{1,3}){3}$/.test(host);
}

function canonicalCurrentMarket(currentUrl) {
  if (!currentUrl) return '';
  try {
    const url = new URL(currentUrl);
    if (url.username || url.password || isLocalUrl(url)) return '';
    url.search = '';
    url.hash = '';
    if (url.pathname.endsWith('/index.html')) url.pathname = url.pathname.slice(0, -10);
    else if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url.href;
  } catch {
    return '';
  }
}

export function canonicalMarketBase({ currentUrl = '', shareBase = '' } = {}) {
  try {
    const explicit = normalizeShareBase(shareBase);
    if (explicit) {
      const root = new URL(explicit.endsWith('/') ? explicit : explicit + '/');
      if (!isLocalUrl(root)) return new URL('market/', root).href;
    }
  } catch { /* Fall back to the deployed origin or default Pages URL. */ }
  return canonicalCurrentMarket(currentUrl) || new URL('market/', DEFAULT_SHARE_BASE).href;
}

export function normalizeSlugList(raw, validSlugs) {
  const items = typeof raw === 'string' ? raw.split(',') : raw && typeof raw[Symbol.iterator] === 'function' ? [...raw] : [];
  const seen = new Set();
  let dropped = 0;
  for (const entry of items) {
    if (typeof entry !== 'string') { dropped++; continue; }
    const slug = entry.trim();
    if (!slug) continue;
    if (!validSlugs.has(slug)) { dropped++; continue; }
    if (seen.has(slug)) continue;
    seen.add(slug);
    if (seen.size >= validSlugs.size) break;
  }
  return { slugs: [...seen], dropped };
}

export function collectionQuery(slugs, validSlugs) {
  const { slugs: clean } = normalizeSlugList(slugs, validSlugs);
  return clean.length ? '?list=' + clean.map(encodeURIComponent).join(',') : '';
}

export function collectionShareUrl(slugs, validSlugs, options) {
  const query = collectionQuery(slugs, validSlugs);
  return query ? canonicalMarketBase(options) + query : '';
}

export function authorQuery(author, remixes = false) {
  const params = new URLSearchParams({ author });
  if (remixes) params.set('remixes', '1');
  return '?' + params;
}

export function authorShareUrl(author, catalog, options) {
  if (!author || !catalog.some(page => page.author === author)) return '';
  return canonicalMarketBase(options) + authorQuery(author);
}

export function authorSummary(author, catalog) {
  const authored = catalog.filter(page => page.author === author);
  const slugs = new Set(authored.map(page => page.slug));
  const remixes = catalog.filter(page => page.sourceSlug && slugs.has(page.sourceSlug));
  const profileUrl = authored.find(page => page.authorUrl?.startsWith('https://github.com/'))?.authorUrl || '';
  return { author, authored, remixes, profileUrl };
}

export function parseMarketRoute(search, catalog) {
  const params = new URLSearchParams(search);
  const validSlugs = new Set(catalog.map(page => page.slug));
  if (params.has('list')) {
    const { slugs, dropped } = normalizeSlugList(params.get('list'), validSlugs);
    return { kind: 'collection', slugs, slugSet: new Set(slugs), dropped, invalid: slugs.length === 0 };
  }
  if (params.has('author')) {
    const authorPage = catalog.find(page => page.author === params.get('author'));
    if (authorPage) {
      return { kind: 'author', author: authorPage.author, remixes: params.get('remixes') === '1' };
    }
    return { kind: 'all', badParam: 'author' };
  }
  if (params.has('source')) {
    const source = catalog.find(page => page.slug === params.get('source'));
    if (source) return { kind: 'source', source };
    return { kind: 'all', badParam: 'source' };
  }
  return { kind: 'all' };
}

import { DEFAULT_SHARE_BASE, normalizeShareBase } from '../playground/share-link.mjs';

export const studioCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function studioBase(input) {
  const base = normalizeShareBase(input);
  return !base || base.endsWith('/') ? base : base + '/';
}

export function shareMeta(base) {
  return '<meta name="ab-share-base" content="' + escape(base) + '">';
}

// Social crawlers need a complete document before any JavaScript runs.
export function themePage(template, page, base) {
  if (!template.includes('__SLUG__')) throw new Error('Invalid theme preview template');
  return renderPage(template.replaceAll('__SLUG__', page.slug), page, 'themes/' + page.slug + '/', base);
}

export function marketPage(template, base) {
  return renderPage(template, {
    title: 'Theme market', slug: 'starship',
    description: 'Explore live chat themes. Save your favorites, remix a recipe and share your own design.',
  }, 'market/', base);
}

function renderPage(template, page, path, base) {
  const root = base || DEFAULT_SHARE_BASE;
  const title = escape(page.title + ' · Agent Bubbles');
  const description = escape(page.description);
  const image = escape(new URL(page.cover || 'playground/covers/' + page.slug + '.png', root).href);
  const permalink = escape(new URL(path, root).href);
  const meta = [
    '<meta http-equiv="Content-Security-Policy" content="' + studioCsp + '">',
    shareMeta(base),
    '<title>' + title + '</title>',
    '<meta name="description" content="' + description + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Agent Bubbles">',
    '<meta property="og:title" content="' + title + '">',
    '<meta property="og:description" content="' + description + '">',
    '<meta property="og:url" content="' + permalink + '">',
    '<meta property="og:image" content="' + image + '">',
    '<meta property="og:image:alt" content="' + title + '">',
    '<meta name="twitter:card" content="summary_large_image">',
  ];
  if (!template.includes('<!-- PAGE_META -->')) {
    throw new Error('Invalid theme preview template');
  }
  return template.replace('<!-- PAGE_META -->', () => meta.join('\n  '));
}

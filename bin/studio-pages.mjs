import { readFile } from 'node:fs/promises';
import { DEFAULT_SHARE_BASE, normalizeShareBase } from '../playground/share-link.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { swatchColors } from '../playground/swatches.mjs';
import { auditRecipeContrast, relativeLuminance } from '../src/core/contrast.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';

export const studioCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
export const STUDIO_THEME_COLOR = '#0f172a';
export const STUDIO_BACKGROUND_COLOR = '#0f172a';

const REPO_ROOT_URL = new URL('../', import.meta.url);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const escapeXml = value => escape(value).replaceAll("'", '&apos;');

export function studioBase(input) {
  const base = normalizeShareBase(input);
  return !base || base.endsWith('/') ? base : base + '/';
}

export function resolvePublicBase(input) {
  return studioBase(input) || DEFAULT_SHARE_BASE;
}

export function shareMeta(base = '') {
  return '<meta name="ab-share-base" content="' + escape(base ?? '') + '">';
}

export function studioHeadMeta(base, options = {}) {
  const normalizedBase = studioBase(base);
  const root = normalizedBase || DEFAULT_SHARE_BASE;
  const canonicalPath = options?.canonicalPath ?? '';
  const manifestHref = options?.manifestHref ?? '';
  const themeColor = options?.themeColor ?? STUDIO_THEME_COLOR;
  const canonical = escape(new URL(canonicalPath, root).href);
  const lines = [
    '<meta http-equiv="Content-Security-Policy" content="' + studioCsp + '">',
    shareMeta(normalizedBase),
    '<link rel="canonical" href="' + canonical + '">',
    '<meta name="theme-color" content="' + escape(themeColor) + '">',
  ];
  if (manifestHref) {
    lines.push('<link rel="manifest" href="' + escape(manifestHref) + '">');
  }
  return lines;
}

export function studioIconSvg() {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="Agent Bubbles Studio">',
    '  <defs>',
    '    <linearGradient id="ab-bg" x1="0" y1="0" x2="1" y2="1">',
    '      <stop offset="0%" stop-color="#4f46e5"/>',
    '      <stop offset="100%" stop-color="#7c3aed"/>',
    '    </linearGradient>',
    '    <radialGradient id="ab-glow" cx="80%" cy="18%" r="55%">',
    '      <stop offset="0%" stop-color="#6cd4ff" stop-opacity="0.55"/>',
    '      <stop offset="100%" stop-color="#6cd4ff" stop-opacity="0"/>',
    '    </radialGradient>',
    '  </defs>',
    '  <rect x="32" y="32" width="448" height="448" rx="112" fill="url(#ab-bg)"/>',
    '  <rect x="32" y="32" width="448" height="448" rx="112" fill="url(#ab-glow)"/>',
    '  <rect x="118" y="134" width="276" height="214" rx="72" fill="#ffffff" fill-opacity="0.96"/>',
    '  <circle cx="158" cy="364" r="38" fill="#ffffff" fill-opacity="0.96"/>',
    '  <circle cx="190" cy="241" r="24" fill="#5b6cff"/>',
    '  <circle cx="256" cy="241" r="24" fill="#a855f7"/>',
    '  <circle cx="322" cy="241" r="24" fill="#10b981"/>',
    '</svg>',
    '',
  ].join('\n');
}

// Social crawlers need a complete document before any JavaScript runs.
export function themePage(template, page, base, options = {}) {
  if (!template.includes('__SLUG__')) throw new Error('Invalid theme preview template');
  return renderPage(template.replaceAll('__SLUG__', page.slug), page, 'themes/' + page.slug + '/', base, options);
}

export function marketPage(template, base, options = {}) {
  return renderPage(template, {
    title: 'Theme market', slug: 'starship',
    description: 'Explore live chat themes. Save your favorites, remix a recipe and share your own design.',
  }, 'market/', base, options);
}

function renderPage(template, page, path, base, options = {}) {
  const manifestHref = options?.manifestHref ?? '';
  const root = resolvePublicBase(base);
  const title = escape(page.title + ' · Agent Bubbles');
  const description = escape(page.description);
  const image = escape(new URL(page.cover || 'playground/covers/' + page.slug + '.png', root).href);
  const permalink = escape(new URL(path, root).href);
  const meta = [
    ...studioHeadMeta(base, { canonicalPath: path, manifestHref }),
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

function latestPublishedDate(pages) {
  let latest = '';
  for (const page of pages) {
    if (typeof page?.published === 'string' && ISO_DATE_RE.test(page.published) && page.published > latest) {
      latest = page.published;
    }
  }
  return latest;
}

export function buildSitemapXml(pages = THEME_PAGES, base = '') {
  const root = resolvePublicBase(base);
  const siteLastMod = latestPublishedDate(pages);
  const entries = [
    { loc: root, lastmod: siteLastMod, priority: '1.0' },
    { loc: new URL('market/', root).href, lastmod: siteLastMod, priority: '0.9' },
    ...pages.map(page => {
      if (!page || typeof page.slug !== 'string' || !page.slug.trim()) {
        throw new TypeError('Invalid theme page slug for sitemap');
      }
      return {
        loc: new URL('themes/' + page.slug + '/', root).href,
        lastmod: typeof page?.published === 'string' && ISO_DATE_RE.test(page.published) ? page.published : '',
        priority: '0.8',
      };
    }),
  ];

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const entry of entries) {
    lines.push('  <url>');
    lines.push('    <loc>' + escapeXml(entry.loc) + '</loc>');
    if (entry.lastmod) lines.push('    <lastmod>' + escapeXml(entry.lastmod) + '</lastmod>');
    lines.push('    <priority>' + escapeXml(entry.priority) + '</priority>');
    lines.push('  </url>');
  }
  lines.push('</urlset>');
  return lines.join('\n') + '\n';
}

export function buildRobotsTxt(base = '') {
  const root = resolvePublicBase(base);
  const sitemapUrl = new URL('sitemap.xml', root).href;
  return [
    'User-agent: *',
    'Allow: /',
    'Sitemap: ' + sitemapUrl,
    '',
  ].join('\n');
}

export function buildWebManifest(base = '') {
  // Validate optional base consistently with other studio builders.
  resolvePublicBase(base);
  return {
    name: 'Agent Bubbles Studio',
    short_name: 'Agent Bubbles',
    description: 'Zero-dependency modular AI chat theme studio and theme market with portable JSON recipes.',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: STUDIO_BACKGROUND_COLOR,
    theme_color: STUDIO_THEME_COLOR,
    categories: ['developer', 'utilities', 'personalization'],
    icons: [
      {
        src: './icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any maskable',
      },
      {
        src: './assets/chibi/gemini-idle.webp',
        sizes: '126x160',
        type: 'image/webp',
        purpose: 'any',
      },
    ],
  };
}

function normalizeHex6(hex) {
  const trimmed = String(hex).trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    return '#' + trimmed[1] + trimmed[1] + trimmed[2] + trimmed[2] + trimmed[3] + trimmed[3];
  }
  return trimmed;
}

function deriveModeSwatches(recipe, mode, audit) {
  const { colors } = exportNativeTheme(recipe, { target: 'codex', mode });
  const roleBg = role => audit.checks.find(check => check.mode === mode && check.role === role)?.background;
  return [
    colors.paper,
    roleBg('user') || colors.muted,
    colors.accent,
    roleBg('assistant') || colors.ink,
  ].map(normalizeHex6);
}

function extractThemeSwatches(page, recipe, darkAudit, lightAudit) {
  const curated = (Array.isArray(page.swatches) && page.swatches.length
    ? page.swatches
    : swatchColors(page.id ?? page.slug, recipe.basePreset)).map(normalizeHex6);
  const curatedIsDark = curated.length > 0 && relativeLuminance(curated[0]) < 0.25;
  return {
    dark: curatedIsDark ? curated : deriveModeSwatches(recipe, 'dark', darkAudit),
    light: curatedIsDark ? deriveModeSwatches(recipe, 'light', lightAudit) : curated,
  };
}

function resolveThemeCategory(page) {
  if (typeof page.category === 'string' && page.category.trim()) return page.category.trim();
  if (typeof page.collection === 'string' && page.collection.trim()) return page.collection.trim();
  if (page.classic) return 'classics';
  if (page.preset) return 'preset';
  if (page.featured) return 'featured';
  if (Array.isArray(page.tags) && page.tags.length) return page.tags[0];
  return 'theme';
}

export async function loadThemePageRecipe(page, { rootUrl = REPO_ROOT_URL } = {}) {
  if (page.preset) {
    return normalizeRecipe({
      basePreset: page.id,
      mode: 'auto',
      persona: 'auto',
      status: 'auto',
      policy: { scope: 'bubbles+composer' },
    }, { strict: true });
  }
  const raw = JSON.parse(await readFile(new URL('examples/recipes/' + page.id + '.json', rootUrl), 'utf8'));
  return normalizeRecipe(raw, { strict: true });
}

function summarizeAudit(audit) {
  return {
    passed: Boolean(audit.ok),
    grade: audit.grade,
    minRatio: Number(audit.minRatio.toFixed(2)),
  };
}

export async function buildCatalogPayload({
  pages = THEME_PAGES,
  base = '',
  version,
  loadRecipe = loadThemePageRecipe,
} = {}) {
  const baseUrl = resolvePublicBase(base);
  const resolvedVersion = version ?? JSON.parse(await readFile(new URL('package.json', REPO_ROOT_URL), 'utf8')).version;

  const themes = await Promise.all(pages.map(async page => {
    const recipe = normalizeRecipe(await loadRecipe(page), { strict: true });
    const [darkAudit, lightAudit, overallAudit, encoded] = await Promise.all([
      auditRecipeContrast(recipe, { mode: 'dark' }),
      auditRecipeContrast(recipe, { mode: 'light' }),
      auditRecipeContrast(recipe, { mode: 'both' }),
      encodeShareRecipe(recipe),
    ]);
    const coverPath = page.cover || 'playground/covers/' + page.slug + '.png';
    const recipePath = 'recipes/' + page.slug + '.json';
    const shareHash = encoded.hash;
    const mode = page.previewMode || (recipe.mode === 'light' || recipe.mode === 'dark' ? recipe.mode : 'dark');

    return {
      slug: page.slug,
      id: page.id ?? page.slug,
      title: page.title,
      ...(page.titleZh ? { titleZh: page.titleZh } : {}),
      description: page.description,
      category: resolveThemeCategory(page),
      tags: Array.isArray(page.tags) ? [...page.tags] : [],
      ...(page.author ? { author: page.author } : {}),
      ...(page.published ? { published: page.published } : {}),
      mode,
      ...(page.previewPersona ? { persona: page.previewPersona } : {}),
      urls: {
        try: new URL('themes/' + page.slug + '/', baseUrl).href,
        studio: new URL(shareHash, baseUrl).href,
        cover: new URL(coverPath, baseUrl).href,
        recipe: new URL(recipePath, baseUrl).href,
      },
      swatches: extractThemeSwatches(page, recipe, darkAudit, lightAudit),
      accessibility: {
        ...summarizeAudit(overallAudit),
        dark: summarizeAudit(darkAudit),
        light: summarizeAudit(lightAudit),
      },
      snippets: {
        cli: `npx agent-bubbles apply ${page.slug}`,
        webComponent: `<agent-bubbles-chat preset="${page.slug}"></agent-bubbles-chat>`,
      },
      shareHash,
    };
  }));

  return {
    schemaVersion: 1,
    generator: 'agent-bubbles',
    version: resolvedVersion,
    baseUrl,
    themeCount: themes.length,
    themes,
  };
}

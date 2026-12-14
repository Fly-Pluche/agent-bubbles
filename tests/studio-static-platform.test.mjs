import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import test from 'node:test';

import {
  STUDIO_THEME_COLOR,
  buildCatalogPayload,
  buildRobotsTxt,
  buildSitemapXml,
  buildWebManifest,
  escapeXml,
  loadThemePageRecipe,
  marketPage,
  studioCsp,
  studioIconSvg,
  themePage,
} from '../bin/studio-pages.mjs';
import { DEFAULT_SHARE_BASE } from '../playground/share-link.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { auditRecipeContrast, relativeLuminance } from '../src/core/contrast.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

async function tempDir(t, prefix = 'ab-studio-platform-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function assertWellFormedSitemapXml(xml) {
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n'), 'sitemap must start with XML 1.0 declaration');
  assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
  assert.ok(xml.trimEnd().endsWith('</urlset>'));
  assert.ok(xml.endsWith('\n'), 'sitemap should end with trailing newline');

  // Verify no unescaped ampersands exist anywhere in XML text.
  const withoutEntities = xml.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, '');
  assert.equal(withoutEntities.includes('&'), false, 'Found unescaped & in sitemap.xml');

  // Verify balanced tag nesting for urlset/url/loc/lastmod/priority.
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, '');
  const stack = [];
  const tagRe = /<(\/)?([a-zA-Z_][\w.-]*)(?:\s+[^>]*)?>/g;
  let match;
  while ((match = tagRe.exec(body))) {
    const [, isClose, name] = match;
    if (isClose) {
      assert.equal(stack.pop(), name, `Mismatched closing tag </${name}>`);
    } else {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], 'Unclosed tags in sitemap.xml');
}

function extractLocs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
}

function extractUrlEntries(xml) {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(m => {
    const block = m[1];
    return {
      loc: block.match(/<loc>([^<]+)<\/loc>/)?.[1] ?? '',
      lastmod: block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1] ?? '',
      priority: block.match(/<priority>([^<]+)<\/priority>/)?.[1] ?? '',
    };
  });
}

function resolveFileUnderBase(out, urlString, baseUrl) {
  assert.ok(urlString.startsWith(baseUrl), `URL ${urlString} must start with ${baseUrl}`);
  const relPath = decodeURIComponent(urlString.slice(baseUrl.length)).split(/[?#]/)[0];
  assert.ok(relPath && !relPath.startsWith('/') && !relPath.includes('..'), `Invalid relative path: ${relPath}`);
  const abs = resolve(out, relPath);
  assert.ok(abs.startsWith(out + sep), `Resolved path escaped output dir: ${abs}`);
  return { relPath, abs };
}

test('buildStudio emits catalog.json, sitemap.xml, robots.txt, manifest.webmanifest, icon.svg, and canonical/manifest SEO', async t => {
  const out = await tempDir(t);
  const shareBase = 'https://example.com/bubbles';
  const expectedBase = 'https://example.com/bubbles/';

  const { files } = await buildStudio({ out, shareBase });

  for (const requiredFile of [
    'catalog.json',
    'sitemap.xml',
    'robots.txt',
    'manifest.webmanifest',
    'icon.svg',
    '.nojekyll',
    'index.html',
    'playground/index.html',
    'market/index.html',
  ]) {
    assert.ok(files.includes(requiredFile), `Missing built platform file: ${requiredFile}`);
  }

  // 1. Validate catalog.json structure, determinism, URLs, files, swatches, WCAG audits, snippets, and shareHash
  const rawCatalog = await readFile(join(out, 'catalog.json'), 'utf8');
  assert.ok(rawCatalog.endsWith('\n'), 'catalog.json must end with a trailing newline');
  const catalog = JSON.parse(rawCatalog);
  assert.equal(rawCatalog, JSON.stringify(catalog, null, 2) + '\n', 'catalog.json must be clean 2-space indented JSON');

  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.generator, 'agent-bubbles');
  assert.equal(catalog.version, pkg.version);
  assert.equal(catalog.baseUrl, expectedBase);
  assert.equal(catalog.themeCount, THEME_PAGES.length);
  assert.equal(catalog.themeCount, 31);
  assert.equal(catalog.themes.length, 31);
  assert.deepEqual(catalog.themes.map(item => item.slug), THEME_PAGES.map(page => page.slug));

  const hexRe = /^#[0-9a-f]{6}$/;
  for (let i = 0; i < THEME_PAGES.length; i++) {
    const page = THEME_PAGES[i];
    const entry = catalog.themes[i];

    assert.equal(entry.slug, page.slug);
    assert.equal(entry.id, page.id);
    assert.equal(entry.title, page.title);
    assert.equal(entry.description, page.description);
    assert.equal(typeof entry.category, 'string');
    assert.ok(entry.category.length > 0, `${page.slug}: category must be non-empty`);
    assert.ok(['dark', 'light'].includes(entry.mode), `${page.slug}: mode must be dark or light`);

    // Every URL starts with https://example.com/bubbles/
    for (const [key, value] of Object.entries(entry.urls)) {
      assert.equal(typeof value, 'string', `${page.slug}.urls.${key} must be a string`);
      assert.ok(value.startsWith(expectedBase), `${page.slug}.urls.${key} (${value}) must start with ${expectedBase}`);
      assert.doesNotThrow(() => new URL(value), `${page.slug}.urls.${key} must be a valid URL`);
    }
    assert.equal(entry.urls.try, `${expectedBase}themes/${page.slug}/`);
    assert.equal(entry.urls.studio, `${expectedBase}${entry.shareHash}`);
    assert.match(entry.shareHash, /^#r=v1\.[A-Za-z0-9_-]+$/);

    // Verify cover file actually exists in out and is non-empty
    const coverFile = resolveFileUnderBase(out, entry.urls.cover, expectedBase);
    assert.ok(existsSync(coverFile.abs), `${page.slug}: cover file missing at ${coverFile.relPath}`);
    assert.ok((await stat(coverFile.abs)).size > 0, `${page.slug}: cover file is empty`);

    // Verify recipe file actually exists in out, passes strict validation, and matches shareHash
    const recipeFile = resolveFileUnderBase(out, entry.urls.recipe, expectedBase);
    assert.ok(existsSync(recipeFile.abs), `${page.slug}: recipe file missing at ${recipeFile.relPath}`);
    const recipeRaw = await readFile(recipeFile.abs, 'utf8');
    assert.ok(recipeRaw.endsWith('\n'));
    const diskRecipe = JSON.parse(recipeRaw);
    const validation = validateRecipe(diskRecipe, { strict: true });
    assert.equal(validation.valid, true, `${page.slug}: built recipe failed strict validation: ${JSON.stringify(validation.errors)}`);
    const expectedRecipe = await loadThemePageRecipe(page);
    assert.deepEqual(diskRecipe, expectedRecipe, `${page.slug}: built recipe must match theme-pages recipe source`);

    const decoded = await decodeShareRecipe(entry.shareHash);
    assert.deepEqual(decoded.recipe, expectedRecipe, `${page.slug}: shareHash must round-trip exact recipe`);
    assert.deepEqual(decoded.omitted, []);

    // Swatches for dark & light modes
    assert.ok(Array.isArray(entry.swatches.dark) && entry.swatches.dark.length === 4, `${page.slug}: dark swatches`);
    assert.ok(Array.isArray(entry.swatches.light) && entry.swatches.light.length === 4, `${page.slug}: light swatches`);
    for (const color of [...entry.swatches.dark, ...entry.swatches.light]) {
      assert.match(color, hexRe, `${page.slug}: swatch ${color} must be 6-digit lowercase hex`);
    }
    assert.ok(
      relativeLuminance(entry.swatches.dark[0]) < relativeLuminance(entry.swatches.light[0]),
      `${page.slug}: dark base swatch (${entry.swatches.dark[0]}) should be darker than light base swatch (${entry.swatches.light[0]})`,
    );

    // Real WCAG 2.1 contrast audit summary
    const directBoth = auditRecipeContrast(expectedRecipe, { mode: 'both' });
    const directDark = auditRecipeContrast(expectedRecipe, { mode: 'dark' });
    const directLight = auditRecipeContrast(expectedRecipe, { mode: 'light' });
    assert.equal(entry.accessibility.passed, true, `${page.slug}: WCAG AA contrast must pass`);
    assert.ok(['AA', 'AAA'].includes(entry.accessibility.grade), `${page.slug}: grade must be AA or AAA`);
    assert.ok(entry.accessibility.minRatio >= 4.5, `${page.slug}: minRatio must be >= 4.5`);
    assert.equal(entry.accessibility.minRatio, Number(directBoth.minRatio.toFixed(2)));
    assert.equal(entry.accessibility.dark.passed, true);
    assert.equal(entry.accessibility.dark.minRatio, Number(directDark.minRatio.toFixed(2)));
    assert.equal(entry.accessibility.light.passed, true);
    assert.equal(entry.accessibility.light.minRatio, Number(directLight.minRatio.toFixed(2)));

    // Snippets
    assert.deepEqual(entry.snippets, {
      cli: `npx agent-bubbles apply ${page.slug}`,
      webComponent: `<agent-bubbles-chat preset="${page.slug}"></agent-bubbles-chat>`,
    });
  }

  // 2. Validate sitemap.xml
  const sitemapXml = await readFile(join(out, 'sitemap.xml'), 'utf8');
  assertWellFormedSitemapXml(sitemapXml);
  const urlEntries = extractUrlEntries(sitemapXml);
  assert.equal(urlEntries.length, 33, 'sitemap.xml must contain exactly 33 <url> entries (root + market + 31 themes)');
  assert.equal(extractLocs(sitemapXml).length, 33);
  assert.equal(urlEntries[0].loc, expectedBase);
  assert.equal(urlEntries[0].priority, '1.0');
  assert.equal(urlEntries[1].loc, `${expectedBase}market/`);
  assert.equal(urlEntries[1].priority, '0.9');
  assert.deepEqual(
    urlEntries.slice(2).map(e => [e.loc, e.priority]),
    THEME_PAGES.map(page => [`${expectedBase}themes/${page.slug}/`, '0.8']),
  );

  // 3. Validate robots.txt
  const robotsTxt = await readFile(join(out, 'robots.txt'), 'utf8');
  assert.equal(robotsTxt, [
    'User-agent: *',
    'Allow: /',
    `Sitemap: ${expectedBase}sitemap.xml`,
    '',
  ].join('\n'));

  // 4. Validate manifest.webmanifest and every icon file in out
  const rawManifest = await readFile(join(out, 'manifest.webmanifest'), 'utf8');
  assert.ok(rawManifest.endsWith('\n'));
  const manifest = JSON.parse(rawManifest);
  assert.equal(manifest.name, 'Agent Bubbles Studio');
  assert.equal(manifest.short_name, 'Agent Bubbles');
  assert.ok(typeof manifest.description === 'string' && manifest.description.length > 10);
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.background_color, '#0f172a');
  assert.equal(manifest.theme_color, STUDIO_THEME_COLOR);
  assert.deepEqual(manifest.categories, ['developer', 'utilities', 'personalization']);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1);
  for (const icon of manifest.icons) {
    assert.equal(typeof icon.src, 'string');
    const resolvedIconUrl = new URL(icon.src, expectedBase).href;
    const iconFile = resolveFileUnderBase(out, resolvedIconUrl, expectedBase);
    assert.ok(existsSync(iconFile.abs), `Manifest icon missing in out: ${icon.src}`);
    assert.ok((await stat(iconFile.abs)).size > 0, `Manifest icon is empty: ${icon.src}`);
  }
  const iconSvg = await readFile(join(out, 'icon.svg'), 'utf8');
  assert.match(iconSvg, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(iconSvg, /viewBox="0 0 512 512"/);
  assert.doesNotMatch(iconSvg.replace('xmlns="http://www.w3.org/2000/svg"', ''), /<script|<foreignObject|\son[a-z]+\s*=|javascript:|https?:\/\//i);

  // 5. Validate canonical, manifest, theme-color, and strict CSP across Studio, Playground, Market, and Theme pages
  const rootHtml = await readFile(join(out, 'index.html'), 'utf8');
  assert.ok(rootHtml.includes(`<meta http-equiv="Content-Security-Policy" content="${studioCsp}">`));
  assert.ok(rootHtml.includes(`<link rel="canonical" href="${expectedBase}">`));
  assert.ok(rootHtml.includes('<link rel="manifest" href="./manifest.webmanifest">'));
  assert.ok(rootHtml.includes(`<meta name="theme-color" content="${STUDIO_THEME_COLOR}">`));
  assert.deepEqual(rootHtml.match(/<script\b[^>]*>/g), ['<script type="module" src="./playground/boot.mjs">']);

  const playgroundHtml = await readFile(join(out, 'playground/index.html'), 'utf8');
  assert.ok(playgroundHtml.includes(`<meta http-equiv="Content-Security-Policy" content="${studioCsp}">`));
  assert.ok(playgroundHtml.includes(`<link rel="canonical" href="${expectedBase}">`));
  assert.ok(playgroundHtml.includes('<link rel="manifest" href="../manifest.webmanifest">'));
  assert.ok(playgroundHtml.includes(`<meta name="theme-color" content="${STUDIO_THEME_COLOR}">`));

  const marketHtml = await readFile(join(out, 'market/index.html'), 'utf8');
  assert.ok(marketHtml.includes(`<meta http-equiv="Content-Security-Policy" content="${studioCsp}">`));
  assert.ok(marketHtml.includes(`<link rel="canonical" href="${expectedBase}market/">`));
  assert.ok(marketHtml.includes('<link rel="manifest" href="../manifest.webmanifest">'));
  assert.ok(marketHtml.includes(`<meta name="theme-color" content="${STUDIO_THEME_COLOR}">`));

  for (const { slug } of THEME_PAGES) {
    const html = await readFile(join(out, 'themes', slug, 'index.html'), 'utf8');
    assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${studioCsp}">`), `${slug}: strict CSP`);
    assert.ok(html.includes(`<link rel="canonical" href="${expectedBase}themes/${slug}/">`), `${slug}: canonical`);
    assert.ok(html.includes('<link rel="manifest" href="../../manifest.webmanifest">'), `${slug}: manifest`);
    assert.ok(html.includes(`<meta name="theme-color" content="${STUDIO_THEME_COLOR}">`), `${slug}: theme-color`);
    assert.deepEqual(html.match(/<script\b[^>]*>/g), ['<script type="module" src="../../playground/try.mjs">']);
  }
});

test('buildStudio uses DEFAULT_SHARE_BASE fallback cleanly and produces deterministic platform outputs', async t => {
  const outA = await tempDir(t, 'ab-det-a-');
  const outB = await tempDir(t, 'ab-det-b-');

  await buildStudio({ out: outA, shareBase: '' });
  await buildStudio({ out: outB, shareBase: '' });

  for (const rel of ['catalog.json', 'sitemap.xml', 'robots.txt', 'manifest.webmanifest', 'icon.svg']) {
    const a = await readFile(join(outA, rel), 'utf8');
    const b = await readFile(join(outB, rel), 'utf8');
    assert.equal(a, b, `${rel} must be deterministic across builds`);
  }

  const catalog = JSON.parse(await readFile(join(outA, 'catalog.json'), 'utf8'));
  assert.equal(catalog.baseUrl, DEFAULT_SHARE_BASE);
  for (const entry of catalog.themes) {
    assert.ok(entry.urls.try.startsWith(DEFAULT_SHARE_BASE));
    assert.ok(entry.urls.studio.startsWith(DEFAULT_SHARE_BASE));
    assert.ok(entry.urls.cover.startsWith(DEFAULT_SHARE_BASE));
    assert.ok(entry.urls.recipe.startsWith(DEFAULT_SHARE_BASE));
  }

  const robots = await readFile(join(outA, 'robots.txt'), 'utf8');
  assert.ok(robots.includes(`Sitemap: ${DEFAULT_SHARE_BASE}sitemap.xml`));

  // Portable ab-share-base stays empty when shareBase is omitted, while canonical uses DEFAULT_SHARE_BASE.
  const indexHtml = await readFile(join(outA, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('<meta name="ab-share-base" content="">'));
  assert.ok(indexHtml.includes(`<link rel="canonical" href="${DEFAULT_SHARE_BASE}">`));
});

test('studio-pages helpers escape XML special characters, normalize bases, and reject invalid URLs', async () => {
  assert.equal(escapeXml(`a&b<c>"d"'e'`), 'a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;');

  // Ampersand & apostrophe are valid URL path characters and must be XML-escaped in sitemap.xml.
  const specialBase = "https://example.com/a&b/o'reilly/studio";
  const xml = buildSitemapXml(
    [{ slug: 'sakura', published: '2026-12-12' }, { slug: 'frost', published: '2026-12-07' }],
    specialBase,
  );
  assertWellFormedSitemapXml(xml);
  const locs = extractLocs(xml);
  assert.deepEqual(locs, [
    'https://example.com/a&amp;b/o&apos;reilly/studio/',
    'https://example.com/a&amp;b/o&apos;reilly/studio/market/',
    'https://example.com/a&amp;b/o&apos;reilly/studio/themes/sakura/',
    'https://example.com/a&amp;b/o&apos;reilly/studio/themes/frost/',
  ]);

  assert.equal(
    buildRobotsTxt('https://cdn.example.org/app'),
    'User-agent: *\nAllow: /\nSitemap: https://cdn.example.org/app/sitemap.xml\n',
  );
  assert.equal(
    buildRobotsTxt(''),
    `User-agent: *\nAllow: /\nSitemap: ${DEFAULT_SHARE_BASE}sitemap.xml\n`,
  );

  const manifest = buildWebManifest('https://cdn.example.org/app');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(studioIconSvg().startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));

  // themePage & marketPage keep local preview() manifest-free by default, and include manifest when opted in.
  const tryTemplate = '<!doctype html><html lang="en" data-theme-slug="__SLUG__"><head><!-- PAGE_META --></head><body></body></html>';
  const marketTemplate = '<!doctype html><html lang="en"><head><!-- PAGE_META --></head><body></body></html>';
  const localThemeHtml = themePage(tryTemplate, THEME_PAGES[0], 'https://example.org/app', null);
  assert.ok(localThemeHtml.includes('<meta name="ab-share-base" content="https://example.org/app/">'));
  assert.ok(localThemeHtml.includes('<link rel="canonical" href="https://example.org/app/themes/harness-focus/">'));
  assert.ok(localThemeHtml.includes(`<meta name="theme-color" content="${STUDIO_THEME_COLOR}">`));
  assert.equal(localThemeHtml.includes('rel="manifest"'), false);

  const staticThemeHtml = themePage(tryTemplate, THEME_PAGES[0], 'https://example.org/app', { manifestHref: '../../manifest.webmanifest' });
  assert.ok(staticThemeHtml.includes('<link rel="manifest" href="../../manifest.webmanifest">'));

  const localMarketHtml = marketPage(marketTemplate, 'https://example.org/app', null);
  assert.ok(localMarketHtml.includes('<link rel="canonical" href="https://example.org/app/market/">'));
  assert.equal(localMarketHtml.includes('rel="manifest"'), false);

  assert.throws(() => buildSitemapXml([{ slug: '' }], 'https://example.org/app'), TypeError);

  const staticMarketHtml = marketPage(marketTemplate, 'https://example.org/app', { manifestHref: '../manifest.webmanifest' });
  assert.ok(staticMarketHtml.includes('<link rel="manifest" href="../manifest.webmanifest">'));

  // Standalone buildCatalogPayload on a small subset
  const subset = await buildCatalogPayload({
    pages: THEME_PAGES.slice(0, 2),
    base: 'https://cdn.example.org/app',
    version: '1.2.3',
  });
  assert.equal(subset.version, '1.2.3');
  assert.equal(subset.baseUrl, 'https://cdn.example.org/app/');
  assert.equal(subset.themeCount, 2);
  assert.equal(subset.themes.length, 2);

  // Reject unsafe base URLs consistently across all builders
  for (const unsafe of ['javascript:alert(1)', 'https://user:pass@example.org/', 'https://example.org/?token=1', 'https://example.org/#frag']) {
    assert.throws(() => buildSitemapXml(THEME_PAGES, unsafe), TypeError);
    assert.throws(() => buildRobotsTxt(unsafe), TypeError);
    assert.throws(() => buildWebManifest(unsafe), TypeError);
    await assert.rejects(() => buildCatalogPayload({ pages: THEME_PAGES.slice(0, 1), base: unsafe }), TypeError);
  }
});

test('built Online Studio serves manifest, icon, catalog.json, sitemap.xml, and robots.txt cleanly in Chromium under strict CSP', browserRequired, async t => {
  const out = await tempDir(t, 'ab-platform-browser-');
  const shareBase = 'https://example.com/bubbles';
  await buildStudio({ out, shareBase });

  const prefix = '/bubbles/';
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };
  const requests = [];
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      requests.push(pathname);
      if (!pathname.startsWith(prefix)) throw new Error('Outside mount');
      const file = resolve(out, decodeURIComponent(pathname.slice(prefix.length)) + (pathname.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(out + sep)) throw new Error('Outside directory');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' }).end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));

  const originUrl = `http://127.0.0.1:${server.address().port}${prefix}`;
  const page = await openTestPage(t, originUrl, { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === 31');

  const result = await page.evaluate(`(async () => {
    const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href');
    const manifestLink = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
    const themeColor = document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
    const [catRes, mapRes, robRes, manRes] = await Promise.all([
      fetch('./catalog.json'),
      fetch('./sitemap.xml'),
      fetch('./robots.txt'),
      fetch('./manifest.webmanifest'),
    ]);
    const cat = await catRes.json();
    const mapText = await mapRes.text();
    const robText = await robRes.text();
    const man = await manRes.json();
    return {
      canonical, manifestLink, themeColor,
      statuses: [catRes.status, mapRes.status, robRes.status, manRes.status],
      themeCount: cat.themeCount,
      hasUrlset: mapText.includes('<urlset'),
      hasSitemapLine: robText.includes('Sitemap: https://example.com/bubbles/sitemap.xml'),
      manifestName: man.name,
    };
  })()`);

  assert.equal(result.canonical, 'https://example.com/bubbles/');
  assert.equal(result.manifestLink, './manifest.webmanifest');
  assert.equal(result.themeColor, STUDIO_THEME_COLOR);
  assert.deepEqual(result.statuses, [200, 200, 200, 200]);
  assert.equal(result.themeCount, 31);
  assert.equal(result.hasUrlset, true);
  assert.equal(result.hasSitemapLine, true);
  assert.equal(result.manifestName, 'Agent Bubbles Studio');
  assert.ok(requests.includes('/bubbles/manifest.webmanifest'), 'Browser should fetch manifest.webmanifest');
  assert.deepEqual(page.errors, [], 'Zero console, network, or CSP errors');
});

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import test from 'node:test';
import { preview } from '../bin/preview.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-market-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
function origin(t, server) {
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
}

test('local market is read-only, has no write token, and serves only the prepared template', async t => {
  const base = origin(t, await preview(0, { userDir: await temporary(t), shareBase: 'https://example.org/a/' }));
  const page = await fetch(base + '/market?source=imessage');
  assert.equal(page.url, base + '/market/?source=imessage');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('property="og:url" content="https://example.org/a/market/"'));
  assert.doesNotMatch(html, /ab-studio-token|PAGE_META/);
  assert.equal(await (await fetch(base + '/market/index.html')).text(), html);
  assert.equal((await fetch(base + '/market/', { method: 'POST' })).status, 405);
  assert.equal((await fetch(base + '/playground/market.html')).status, 404);
});

test('market filters, bookmarks, attribution and a live remix work from a Pages subdirectory', browserRequired, async t => {
  const out = await temporary(t);
  const { files } = await buildStudio({ out });
  for (const asset of ['market/index.html', 'playground/market.mjs', 'playground/market.css']) assert.ok(files.includes(asset));
  const prefix = '/my/gallery/';
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      assert.ok(path.startsWith(prefix));
      const file = resolve(out, path.slice(prefix.length) + (path.endsWith('/') ? 'index.html' : ''));
      assert.ok(file.startsWith(out + sep));
      const types = { '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
        '.json': 'application/json', '.webmanifest': 'application/manifest+json',
        '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = origin(t, server) + prefix;
  const url = base + 'market/';
  const page = await openTestPage(t, url, { monitor: true });
  const run = page.evaluate;
  await page.waitFor('document.querySelector("#market-grid .sample[data-ab-runtime]")');
  await run(`window.el = id => document.getElementById('market-' + id);
    window.allSlugs = () => [...el('grid').children].map(row => row.dataset.marketTheme);
    window.choose = (id, value) => { el(id).value=value; el(id).dispatchEvent(new Event(id==='search'?'input':'change')) };
    if (document.documentElement.lang !== 'en') el('language').click();`);
  assert.equal(THEME_PAGES.length, 31);
  assert.deepEqual(await run('allSlugs()'), THEME_PAGES.map(item => item.slug));
  assert.equal(await run('el("count").textContent'), '31 themes');
  // Classics filter pill showcases all 10 developer-classic themes with bespoke SVG covers.
  const classicsState = await run(`(async () => {
    const pill = document.querySelector('#market-style [data-tag="classics"]');
    pill.click();
    const coverEls = [...document.querySelectorAll('#market-grid .cover-art')];
    for (const img of coverEls) {
      img.scrollIntoView({ block: 'center' });
      if (!img.complete || img.naturalWidth === 0) {
        await new Promise(resolve => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 1500);
        });
      }
    }
    window.scrollTo(0, 0);
    const slugs = allSlugs();
    const covers = coverEls.map(img => ({
      hidden: img.hidden,
      src: img.getAttribute('src'),
      loaded: img.complete && img.naturalWidth > 0,
    }));
    const bannerVisible = !el('classics-banner').hidden;
    const count = el('count').textContent;
    const pressed = pill.getAttribute('aria-pressed');
    el('classics-all').click();
    return {
      slugs, covers, bannerVisible, count, pressed,
      restoredCount: el('count').textContent,
      bannerHiddenAfter: el('classics-banner').hidden,
    };
  })()`);
  const expectedClassics = THEME_PAGES.filter(p => p.classic).map(p => p.slug);
  assert.deepEqual(classicsState.slugs, expectedClassics);
  assert.equal(classicsState.count, '11 themes');
  assert.equal(classicsState.pressed, 'true');
  assert.equal(classicsState.bannerVisible, true);
  assert.equal(classicsState.restoredCount, '31 themes');
  assert.equal(classicsState.bannerHiddenAfter, true);
  assert.equal(classicsState.covers.length, 11);
  for (let i = 0; i < expectedClassics.length; i++) {
    assert.equal(classicsState.covers[i].hidden, false);
    assert.equal(classicsState.covers[i].src, `../playground/covers/${expectedClassics[i]}.svg`);
    assert.equal(classicsState.covers[i].loaded, true, `SVG cover failed to load for ${expectedClassics[i]}`);
  }
  assert.deepEqual(await run(`choose('search','catppuccin'); allSlugs()`), ['catppuccin-mocha']);
  assert.deepEqual(await run(`choose('search','德古拉'); allSlugs()`), ['dracula-prism']);
  assert.deepEqual(await run(`choose('search','one-dark-pro'); allSlugs()`), ['one-dark-pro']);
  assert.deepEqual(await run(`choose('search','常青'); allSlugs()`), ['everforest-moss']);
  assert.deepEqual(await run(`choose('search',''); allSlugs()`), THEME_PAGES.map(item => item.slug));
  assert.equal(await run('document.querySelector("[data-market-theme=sakura] .preview").href'), base + 'themes/sakura/');
  assert.ok(await run('document.querySelectorAll(".sample[data-ab-runtime]").length < allSlugs().length'));
  assert.deepEqual(await run(`choose('search','夜樱'); allSlugs()`), ['sakura']);
  assert.deepEqual(await run(`choose('search',''); choose('mode','dark'); document.querySelector('[data-tag=neon]').click();
    choose('sort','latest');allSlugs()`), THEME_PAGES.filter(p => p.tags.includes('neon') && p.previewMode === 'dark')
    .sort((a, b) => b.published.localeCompare(a.published)).map(p => p.slug));
  assert.equal(await run(`choose('search','absent-demo-theme'); el('empty').checkVisibility()`), true);
  assert.deepEqual(await run(`el('reset').click();el('language').click();
    document.querySelector('[data-market-theme=sakura] .bookmark').click();el('saved').click();allSlugs()`), ['sakura']);
  assert.equal(await run('document.querySelector("h1").textContent'), '主题市场');
  assert.equal(await run(`el('submit').click(); el('dialog').open`), true);
  assert.equal(await run(`el('dialog').querySelector('.primary').href`),
    'https://github.com/Fly-Pluche/agent-bubbles/issues/new?template=theme.yml');
  const author = THEME_PAGES.find(p => p.slug === 'sakura').author;
  const authorUrl = await run('document.querySelector(".creator").href');
  assert.equal(new URL(authorUrl).searchParams.get('author'), author);
  const authorView = await openTestPage(t, authorUrl, { monitor: true });
  await authorView.waitFor('document.querySelector("#market-context:not([hidden])")');
  assert.equal(await authorView.evaluate('document.querySelectorAll("[data-market-theme]").length'),
    THEME_PAGES.filter(p => p.author === author).length);
  // A blocked localStorage write must leave the bookmark usable for this page.
  const temporaryBookmark = await authorView.evaluate(`(() => {
    Storage.prototype.setItem = () => { throw Error('Storage blocked'); };
    document.querySelector('.bookmark').click();
    const note = document.querySelector('#market-notice').textContent;
    document.querySelector('#market-saved').click();
    return [note.length > 0, document.querySelectorAll('[data-market-theme]').length];
  })()`);
  assert.deepEqual(temporaryBookmark, [true, 1]);
  await authorView.evaluate(`document.querySelector('.bookmark').click()`);
  assert.equal(await authorView.evaluate('document.getElementById("market-empty").checkVisibility()'), true);
  await authorView.evaluate(`document.querySelector('#market-saved').click()`);
  const sourceUrl = await authorView.evaluate('document.querySelector("[data-market-theme=cyber-neon] .origin a").href');
  assert.equal(sourceUrl, url + '?source=cyber-neon');
  // Continue in the first profile to verify persistence across navigation.
  await run('location.href = ' + JSON.stringify(sourceUrl));
  await page.waitFor('document.getElementById("market-origin")?.href.endsWith("/themes/cyber-neon/")');
  assert.equal(await run('document.getElementById("market-total").textContent'), '1');
  assert.deepEqual(await run('[...document.querySelectorAll("[data-market-theme]")].map(row=>row.dataset.marketTheme)'),
    THEME_PAGES.filter(p => p.sourceSlug === 'cyber-neon').map(p => p.slug));
  await run('document.querySelector("[data-remix=starlight]").click()');
  await page.waitFor('document.querySelector("[data-featured=obsidian-starlight-cyber][aria-pressed=true]")');
  const [query, hash, submission] = await run('[location.search,location.hash,document.getElementById("submit-theme").href]');
  assert.equal(query, '');
  const source = JSON.parse(await readFile(new URL('../examples/recipes/obsidian-starlight-cyber.json', import.meta.url)));
  assert.deepEqual((await decodeShareRecipe(hash)).recipe, normalizeRecipe(source));
  assert.equal(new URL(submission).searchParams.get('sourceSlug'), 'starlight');
  assert.deepEqual([...page.errors, ...authorView.errors], []);
});

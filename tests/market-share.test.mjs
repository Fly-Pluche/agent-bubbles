import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import test from 'node:test';
import {
  authorQuery, authorShareUrl, authorSummary, canonicalMarketBase,
  collectionQuery, collectionShareUrl, normalizeSlugList, parseMarketRoute,
} from '../playground/market-share.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const VALID_SLUGS = new Set(THEME_PAGES.map(page => page.slug));
const DEFAULT_MARKET = 'https://fly-pluche.github.io/agent-bubbles/market/';

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-market-share-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function serveBuiltSite(t, out, prefix = '/sub/site/') {
  const types = {
    '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json',
    '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml',
  };
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      assert.ok(path.startsWith(prefix));
      const file = resolve(out, path.slice(prefix.length) + (path.endsWith('/') ? 'index.html' : ''));
      assert.ok(file.startsWith(out + sep));
      const data = await readFile(file);
      if (res.destroyed || res.writableEnded) return;
      if (!res.headersSent) {
        res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
      }
      if (!res.writableEnded) res.end(data);
    } catch {
      if (res.destroyed || res.writableEnded) return;
      if (!res.headersSent) res.writeHead(404);
      if (!res.writableEnded) res.end();
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port + prefix;
}

test('canonicalMarketBase respects explicit shareBase and subpath deploys while banning localhost', () => {
  assert.equal(canonicalMarketBase({
    currentUrl: 'http://127.0.0.1:4173/market/',
    shareBase: 'https://example.org/a/',
  }), 'https://example.org/a/market/');
  assert.equal(canonicalMarketBase({
    currentUrl: 'http://127.0.0.1:4173/market/',
    shareBase: 'https://example.org/a',
  }), 'https://example.org/a/market/');
  assert.equal(canonicalMarketBase({
    currentUrl: 'https://custom.pages.dev/my/gallery/market/?author=Fly-Pluche',
    shareBase: '',
  }), 'https://custom.pages.dev/my/gallery/market/');
  assert.equal(canonicalMarketBase({
    currentUrl: 'https://custom.pages.dev/my/gallery/market/index.html?list=sakura',
    shareBase: '',
  }), 'https://custom.pages.dev/my/gallery/market/');
  for (const localUrl of [
    'http://127.0.0.1:4173/market/',
    'http://localhost:8080/sub/market/',
    'http://demo.localhost:3000/market/',
    'http://[::1]:8000/market/',
    'file:///tmp/dist-studio/market/index.html',
  ]) {
    const resolved = canonicalMarketBase({ currentUrl: localUrl, shareBase: '' });
    assert.equal(resolved, DEFAULT_MARKET);
    assert.doesNotMatch(resolved, /localhost|127\.0\.0\.1|::1|file:/i);
  }
  assert.equal(canonicalMarketBase({
    currentUrl: 'http://localhost:4173/market/',
    shareBase: 'http://localhost:4173/',
  }), DEFAULT_MARKET);
  assert.equal(canonicalMarketBase({
    currentUrl: 'http://127.0.0.1:4173/market/',
    shareBase: 'javascript:alert(1)',
  }), DEFAULT_MARKET);
});

test('collection and author links only expose validated, deduped, catalog-capped public slugs', () => {
  const mixed = ['sakura', 'sakura', '../secret', '<script>alert(1)</script>', 'starship', 123, 'private-token'];
  assert.deepEqual(normalizeSlugList(mixed, VALID_SLUGS), { slugs: ['sakura', 'starship'], dropped: 4 });
  const oversized = [...THEME_PAGES.map(p => p.slug), 'sakura', 'starship', 'extra-unknown'];
  const capped = normalizeSlugList(oversized, VALID_SLUGS);
  assert.equal(capped.slugs.length, THEME_PAGES.length);
  assert.equal(new Set(capped.slugs).size, THEME_PAGES.length);

  assert.equal(collectionQuery([], VALID_SLUGS), '');
  assert.equal(collectionQuery(['unknown', 'private@email.com'], VALID_SLUGS), '');
  assert.equal(collectionShareUrl([], VALID_SLUGS, { currentUrl: 'https://example.org/market/' }), '');
  assert.equal(
    collectionShareUrl(['starship', 'sakura', 'starship', 'secret-note'], VALID_SLUGS, {
      currentUrl: 'http://127.0.0.1:4173/market/',
      shareBase: '',
    }),
    DEFAULT_MARKET + '?list=starship,sakura',
  );
  assert.equal(authorShareUrl('FakeCreator', THEME_PAGES, { currentUrl: 'https://example.org/market/' }), '');
  assert.equal(
    authorShareUrl('Fly-Pluche', THEME_PAGES, {
      currentUrl: 'https://custom.pages.dev/team/market/',
      shareBase: '',
    }),
    'https://custom.pages.dev/team/market/?author=Fly-Pluche',
  );
  assert.equal(authorQuery('Fly-Pluche', true), '?author=Fly-Pluche&remixes=1');

  const flyPlucheAuthored = THEME_PAGES.filter(p => p.author === 'Fly-Pluche');
  const agentBubblesAuthored = THEME_PAGES.filter(p => p.author === 'Agent Bubbles');
  const flyPlucheSlugs = new Set(flyPlucheAuthored.map(p => p.slug));
  assert.equal(THEME_PAGES.length, 31);
  assert.equal(flyPlucheAuthored.length, 20);
  assert.equal(agentBubblesAuthored.length, 11);

  const summary = authorSummary('Fly-Pluche', THEME_PAGES);
  assert.equal(summary.authored.length, flyPlucheAuthored.length);
  assert.equal(summary.remixes.length, THEME_PAGES.filter(p => p.sourceSlug && flyPlucheSlugs.has(p.sourceSlug)).length);
  assert.equal(summary.profileUrl, 'https://github.com/Fly-Pluche');

  const classicsSummary = authorSummary('Agent Bubbles', THEME_PAGES);
  assert.equal(classicsSummary.authored.length, agentBubblesAuthored.length);
  assert.equal(classicsSummary.remixes.length, 0);
  assert.equal(classicsSummary.profileUrl, 'https://github.com/Fly-Pluche');
});

test('parseMarketRoute safely handles bad links, duplicates, unknown params and remix views', () => {
  assert.deepEqual(parseMarketRoute('', THEME_PAGES), { kind: 'all' });
  assert.equal(parseMarketRoute('?list=', THEME_PAGES).invalid, true);
  assert.equal(parseMarketRoute('?list=,,,', THEME_PAGES).invalid, true);
  const badList = parseMarketRoute('?list=nope,<script>alert(1)</script>', THEME_PAGES);
  assert.equal(badList.kind, 'collection');
  assert.equal(badList.invalid, true);
  assert.equal(badList.dropped, 2);

  const partial = parseMarketRoute('?list=sakura,bogus,sakura,starship&token=secret', THEME_PAGES);
  assert.equal(partial.kind, 'collection');
  assert.equal(partial.invalid, false);
  assert.deepEqual(partial.slugs, ['sakura', 'starship']);
  assert.equal(partial.dropped, 1);

  assert.deepEqual(parseMarketRoute('?author=UnknownCreator', THEME_PAGES), { kind: 'all', badParam: 'author' });
  assert.deepEqual(parseMarketRoute('?source=unknown-theme', THEME_PAGES), { kind: 'all', badParam: 'source' });
  assert.deepEqual(parseMarketRoute('?author=Fly-Pluche&remixes=1', THEME_PAGES), {
    kind: 'author', author: 'Fly-Pluche', remixes: true,
  });
  assert.deepEqual(parseMarketRoute('?author=Fly-Pluche&remixes=bogus', THEME_PAGES), {
    kind: 'author', author: 'Fly-Pluche', remixes: false,
  });
});

test('two separate visitors share and open a collection without merging bookmarks, with zh/en, search, persistence and back/forward', browserRequired, async t => {
  const out = await temporary(t);
  const { files } = await buildStudio({ out, shareBase: '' });
  assert.ok(files.includes('playground/market-share.mjs'));
  const base = await serveBuiltSite(t, out, '/sub/site/');
  const marketUrl = base + 'market/';

  // Visitor A (Sender)
  const sender = await openTestPage(t, marketUrl, { monitor: true });
  await sender.waitFor('document.querySelector("#market-grid .sample[data-ab-runtime]")');
  const sRun = sender.evaluate;
  await sRun(`window.el = id => document.getElementById('market-' + id);
    if (document.documentElement.lang !== 'en') el('language').click();`);

  // Empty state when nothing is bookmarked
  const emptyDialog = await sRun(`(() => {
    el('share').click();
    const state = [el('share-dialog').open, !el('share-empty').hidden, el('share-body').hidden];
    el('share-dialog').close();
    return state;
  })()`);
  assert.deepEqual(emptyDialog, [true, true, true]);

  // Bookmark 2 themes and confirm persistence across reload
  await sRun(`document.querySelector('[data-market-theme=starship] .bookmark').click();
    document.querySelector('[data-market-theme=sakura] .bookmark').click();`);
  await sRun('window.__abReloadMarker = true; location.reload()');
  await sender.waitFor('!window.__abReloadMarker && document.getElementById("market-total")?.textContent === "2" && document.querySelector("#market-grid .sample[data-ab-runtime]")');
  await sRun(`window.el = id => document.getElementById('market-' + id);`);

  // Open Share collection dialog in EN and verify explicit theme list & canonical URL (no localhost)
  const enShare = await sRun(`(() => {
    el('share').click();
    return {
      label: el('share-label').textContent,
      items: [...el('share-list').children].map(li => li.textContent),
      url: el('share-url').value,
      previewHref: el('open-collection').getAttribute('href'),
    };
  })()`);
  const starship = THEME_PAGES.find(p => p.slug === 'starship');
  const sakura = THEME_PAGES.find(p => p.slug === 'sakura');
  assert.equal(enShare.label, 'Included themes (2):');
  assert.deepEqual(enShare.items, [starship.title, sakura.title]);
  assert.equal(enShare.url, DEFAULT_MARKET + '?list=starship,sakura');
  assert.doesNotMatch(enShare.url, /localhost|127\.0\.0\.1/i);
  assert.equal(enShare.previewHref, '?list=starship,sakura');

  // Accessible clipboard fallback when clipboard write fails
  const fallback = await sRun(`(async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('denied')) },
    });
    el('copy-collection').click();
    await new Promise(r => setTimeout(r, 20));
    return {
      status: el('share-status').textContent,
      focused: document.activeElement === el('share-url'),
      selected: el('share-url').selectionEnd - el('share-url').selectionStart === el('share-url').value.length,
    };
  })()`);
  assert.equal(fallback.status, 'Copy the link manually.');
  assert.equal(fallback.focused, true);
  assert.equal(fallback.selected, true);

  // Clipboard success path
  const copied = await sRun(`(async () => {
    let text = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async value => { text = value; } },
    });
    el('copy-collection').click();
    await new Promise(r => setTimeout(r, 20));
    return { text, status: el('share-status').textContent };
  })()`);
  assert.equal(copied.text, DEFAULT_MARKET + '?list=starship,sakura');
  assert.equal(copied.status, 'Collection link copied.');

  // Bilingual zh check in dialog
  const zhShare = await sRun(`(() => {
    el('share-dialog').close();
    el('language').click();
    el('share').click();
    return {
      title: el('share-title').textContent,
      label: el('share-label').textContent,
      items: [...el('share-list').children].map(li => li.textContent),
    };
  })()`);
  assert.equal(zhShare.title, '分享合集');
  assert.equal(zhShare.label, '本次将分享以下 2 套主题：');
  assert.deepEqual(zhShare.items, [starship.titleZh, sakura.titleZh]);

  // Visitor B (Receiver) in an isolated Chromium profile with their own pre-existing bookmark
  const receiver = await openTestPage(t, marketUrl, { monitor: true });
  await receiver.waitFor('document.querySelector("#market-grid .sample[data-ab-runtime]")');
  const rRun = receiver.evaluate;
  await rRun(`document.querySelector('[data-market-theme=focus] .bookmark').click();`);
  assert.equal(await rRun('localStorage.getItem("agent-bubbles.market.saved")'), '["focus"]');

  // Receiver opens Sender's shared collection link
  await rRun('location.href = ' + JSON.stringify(marketUrl + enShare.previewHref));
  await receiver.waitFor('document.querySelector("#market-context[data-kind=collection]:not([hidden])")');
  await rRun(`window.el = id => document.getElementById('market-' + id);
    window.allSlugs = () => [...el('grid').children].map(row => row.dataset.marketTheme);
    window.choose = (id, value) => { el(id).value=value; el(id).dispatchEvent(new Event(id==='search'?'input':'change')) };`);

  // Exact selection shown; receiver's own bookmarks untouched!
  assert.deepEqual(await rRun('allSlugs()'), ['starship', 'sakura']);
  assert.equal(await rRun('el("total").textContent'), '1');
  assert.equal(await rRun('localStorage.getItem("agent-bubbles.market.saved")'), '["focus"]');

  // Search works inside shared collection & zh/en switching works
  assert.deepEqual(await rRun(`choose('search', '夜樱'); allSlugs()`), ['sakura']);
  assert.deepEqual(await rRun(`choose('search', ''); allSlugs()`), ['starship', 'sakura']);
  await rRun(`if (document.documentElement.lang !== 'zh-CN') el('language').click();`);
  assert.ok((await rRun('el("facet").textContent')).includes('分享合集'));
  await rRun(`el('language').click();`);
  assert.ok((await rRun('el("facet").textContent')).includes('Shared collection'));

  // Receiver can try, bookmark individually (persisted), return to all, and use back/forward
  assert.equal(await rRun('document.querySelector("[data-market-theme=starship] .preview").href'), base + 'themes/starship/');
  await rRun(`document.querySelector('[data-market-theme=sakura] .bookmark').click();`);
  assert.equal(await rRun('el("total").textContent'), '2');
  assert.deepEqual(JSON.parse(await rRun('localStorage.getItem("agent-bubbles.market.saved")')), ['focus', 'sakura']);

  await rRun('window.__abReloadMarker = true; location.reload()');
  await receiver.waitFor('!window.__abReloadMarker && document.querySelector("#market-context[data-kind=collection]:not([hidden])") && document.querySelectorAll("[data-market-theme]").length === 2');
  assert.deepEqual(JSON.parse(await rRun('localStorage.getItem("agent-bubbles.market.saved")')), ['focus', 'sakura']);

  await rRun(`document.getElementById('market-clear').click()`);
  await receiver.waitFor('document.getElementById("market-context").hidden && document.querySelectorAll("[data-market-theme]").length === ' + THEME_PAGES.length);
  assert.equal(await rRun('document.querySelectorAll("[data-market-theme]").length'), THEME_PAGES.length);

  await rRun('history.back()');
  await receiver.waitFor('document.querySelector("#market-context[data-kind=collection]:not([hidden])")');
  assert.deepEqual(await rRun('[...document.querySelectorAll("[data-market-theme]")].map(r => r.dataset.marketTheme)'), ['starship', 'sakura']);

  await rRun('history.forward()');
  await receiver.waitFor('document.getElementById("market-context").hidden');
  assert.equal(await rRun('document.querySelectorAll("[data-market-theme]").length'), THEME_PAGES.length);

  // Back to shared collection and remix into Studio
  await rRun('history.back()');
  await receiver.waitFor('document.querySelector("[data-remix=starship]")');
  await rRun('document.querySelector("[data-remix=starship]").click()');
  await receiver.waitFor('document.querySelector("[data-featured=starship][aria-pressed=true]")');
  const [hash, submission] = await rRun('[location.hash, document.getElementById("submit-theme").href]');
  const expectedRecipe = JSON.parse(await readFile(new URL('../examples/recipes/starship.json', import.meta.url)));
  assert.deepEqual((await decodeShareRecipe(hash)).recipe, normalizeRecipe(expectedRecipe));
  assert.equal(new URL(submission).searchParams.get('sourceSlug'), 'starship');

  assert.deepEqual([...sender.errors, ...receiver.errors], []);
});

test('author profile strip, remixes view, custom shareBase, bad links, dark/light mode and small screen work cleanly', browserRequired, async t => {
  const out = await temporary(t);
  await buildStudio({ out, shareBase: 'https://example.org/team/' });
  const base = await serveBuiltSite(t, out, '/team/');
  const marketUrl = base + 'market/';

  const page = await openTestPage(t, marketUrl + '?author=Fly-Pluche', { monitor: true });
  await page.waitFor('document.querySelector("#market-context[data-kind=author]:not([hidden])")');
  const run = page.evaluate;
  await run(`window.el = id => document.getElementById('market-' + id);
    if (document.documentElement.lang !== 'en') el('language').click();`);

  const profile = await run(`({
    name: el('facet').textContent,
    meta: el('meta').textContent,
    github: el('origin').href,
    remixesHref: el('remixes').getAttribute('href'),
    count: document.querySelectorAll('[data-market-theme]').length,
  })`);
  const flyPlucheAuthored = THEME_PAGES.filter(p => p.author === 'Fly-Pluche');
  const flyPlucheSlugs = new Set(flyPlucheAuthored.map(p => p.slug));
  assert.equal(profile.name, 'Fly-Pluche');
  assert.match(profile.meta, /20 authored themes/);
  assert.equal(profile.github, 'https://github.com/Fly-Pluche');
  assert.equal(profile.remixesHref, '?author=Fly-Pluche&remixes=1');
  assert.equal(profile.count, flyPlucheAuthored.length);

  // Author share uses custom canonical shareBase (no localhost) + accessible clipboard fallback
  const authorFallback = await run(`(async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('blocked')) },
    });
    el('share-author').click();
    await new Promise(r => setTimeout(r, 20));
    const result = {
      visible: !el('copy-bar').hidden,
      url: el('copy-url').value,
      focused: document.activeElement === el('copy-url'),
      notice: el('notice').textContent,
    };
    el('copy-close').click();
    return { ...result, closed: el('copy-bar').hidden };
  })()`);
  assert.equal(authorFallback.visible, true);
  assert.equal(authorFallback.url, 'https://example.org/team/market/?author=Fly-Pluche');
  assert.equal(authorFallback.focused, true);
  assert.equal(authorFallback.notice, 'Copy the link manually.');
  assert.equal(authorFallback.closed, true);

  // Browse remixes + back/forward navigation
  const expectedRemixes = THEME_PAGES.filter(p => p.sourceSlug && flyPlucheSlugs.has(p.sourceSlug)).map(p => p.slug);
  await run(`el('remixes').click()`);
  await page.waitFor('location.search === "?author=Fly-Pluche&remixes=1"');
  assert.deepEqual(await run('[...document.querySelectorAll("[data-market-theme]")].map(r => r.dataset.marketTheme)'), expectedRemixes);

  await run('history.back()');
  await page.waitFor('location.search === "?author=Fly-Pluche"');
  assert.equal(await run('document.querySelectorAll("[data-market-theme]").length'), flyPlucheAuthored.length);

  await run('history.forward()');
  await page.waitFor('location.search === "?author=Fly-Pluche&remixes=1"');
  assert.equal(await run('document.querySelectorAll("[data-market-theme]").length'), expectedRemixes.length);

  // Dark/light mode toggle persists and no horizontal overflow at 360px
  const initialMode = await run('document.documentElement.dataset.mode');
  await run(`el('appearance').click()`);
  const nextMode = await run('document.documentElement.dataset.mode');
  assert.notEqual(nextMode, initialMode);
  await run('window.resizeTo(360, 740)');
  assert.equal(await run('document.documentElement.scrollWidth <= window.innerWidth'), true);

  // Bad list link shows empty state, does not reflect untrusted text, and recovers via reset
  await run('location.href = ' + JSON.stringify(marketUrl + '?list=unknown,%3Cscript%3Ealert(1)%3C/script%3E'));
  await page.waitFor('document.getElementById("market-empty") && !document.getElementById("market-empty").hidden');
  assert.equal(await run('document.querySelectorAll("[data-market-theme]").length'), 0);
  assert.equal(await run('document.body.textContent.includes("<script>")'), false);
  await run('document.getElementById("market-reset").click()');
  await page.waitFor('document.querySelectorAll("[data-market-theme]").length === ' + THEME_PAGES.length);

  // Partial bad list link deduplicates, ignores private params, and warns about skipped items
  await run('location.href = ' + JSON.stringify(marketUrl + '?list=sakura,bogus,sakura,starship&token=private-secret'));
  await page.waitFor('document.querySelector("#market-context[data-kind=collection]:not([hidden])")');
  assert.deepEqual(await run('[...document.querySelectorAll("[data-market-theme]")].map(r => r.dataset.marketTheme)'), ['starship', 'sakura']);
  assert.ok((await run('document.getElementById("market-notice").textContent')).length > 0);
  assert.equal(await run('document.body.textContent.includes("private-secret")'), false);

  // Unknown author link falls back safely without inventing a fake creator profile
  await run('location.href = ' + JSON.stringify(marketUrl + '?author=FakeCreatorName'));
  await page.waitFor('document.querySelectorAll("[data-market-theme]").length === ' + THEME_PAGES.length);
  assert.equal(await run('document.getElementById("market-context").hidden'), true);
  assert.ok((await run('document.getElementById("market-notice").textContent')).length > 0);
  assert.equal(await run('document.body.textContent.includes("FakeCreatorName")'), false);

  assert.deepEqual(page.errors, []);
});

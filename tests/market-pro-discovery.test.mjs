import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import test from 'node:test';

import { loadThemePageRecipe } from '../bin/studio-pages.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

async function tempDir(t, prefix = 'ab-market-pro-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function serveBuiltSite(t, out, prefix = '/agent-bubbles/', { failPath = null, onRequest = null } = {}) {
  const httpErrors = [];
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname;
      onRequest?.(path);
      if (failPath && path === failPath) {
        res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Simulated recipe failure');
        return;
      }
      if (!path.startsWith(prefix)) throw new Error('Outside mount');
      const rel = path.slice(prefix.length);
      const file = resolve(out, rel + (path.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(resolve(out) + sep) && file !== resolve(out, 'index.html')) {
        throw new Error('Forbidden');
      }
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' }).end(data);
    } catch {
      httpErrors.push(req.url);
      res.writeHead(404).end('Not found');
    }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return { base: `http://127.0.0.1:${server.address().port}${prefix}`, httpErrors };
}

async function connectCdp(t, debuggingPort, expectedUrlPrefix = '') {
  const targets = await (await fetch(`http://127.0.0.1:${debuggingPort}/json/list`)).json();
  const target = targets.find(item => item.type === 'page' && (!expectedUrlPrefix || item.url.startsWith(expectedUrlPrefix)))
    || targets.find(item => item.type === 'page');
  assert.ok(target, `CDP page target not found on port ${debuggingPort}`);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await once(ws, 'open');

  const pending = new Map();
  let seq = 0;
  ws.addEventListener('message', event => {
    const msg = JSON.parse(event.data);
    if (!pending.has(msg.id)) return;
    const { resolve: ok, reject: fail, timer } = pending.get(msg.id);
    clearTimeout(timer);
    pending.delete(msg.id);
    if (msg.error) fail(new Error(msg.error.message || JSON.stringify(msg.error)));
    else ok(msg.result);
  });

  t.after(() => {
    for (const { reject: fail, timer } of pending.values()) {
      clearTimeout(timer);
      fail(new Error('CDP socket closed during teardown'));
    }
    pending.clear();
    ws.close();
  });

  function send(method, params = {}) {
    return new Promise((resolveReq, rejectReq) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        rejectReq(new Error(`CDP timeout for ${method}`));
      }, 10_000).unref();
      pending.set(id, { resolve: resolveReq, reject: rejectReq, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  return {
    send,
    setEmulatedMedia(features) {
      return send('Emulation.setEmulatedMedia', { features });
    },
    setViewport(width, height = 900, deviceScaleFactor = 2) {
      return send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor,
        mobile: width <= 500,
      });
    },
    async pressKey(key, code, windowsVirtualKeyCode, text = '') {
      await send('Input.dispatchKeyEvent', {
        type: text ? 'keyDown' : 'rawKeyDown',
        key,
        code,
        text,
        unmodifiedText: text,
        windowsVirtualKeyCode,
        nativeVirtualKeyCode: windowsVirtualKeyCode,
      });
      await send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key,
        code,
        windowsVirtualKeyCode,
        nativeVirtualKeyCode: windowsVirtualKeyCode,
      });
    },
    pressSlash() {
      return this.pressKey('/', 'Slash', 191, '/');
    },
    pressEscape() {
      return this.pressKey('Escape', 'Escape', 27, '');
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Static Contract & Security Audit
// ---------------------------------------------------------------------------

test('market pro discovery static contract: live contrast import, zero innerHTML/inline scripts/node:* imports, and a11y hooks', async () => {
  const js = await readFile(resolve('playground/market.mjs'), 'utf8');
  const html = await readFile(resolve('playground/market.html'), 'utf8');
  const css = await readFile(resolve('playground/market.css'), 'utf8');

  assert.match(js, /import\s*\{\s*auditRecipeContrast\s*\}\s*from\s*['"]\.\.\/src\/core\/contrast\.mjs['"]/);
  assert.doesNotMatch(js, /from\s+['"]node:|import\s*\(\s*['"]node:/);
  assert.doesNotMatch(js, /\.innerHTML\s*[+]?=|\.outerHTML\s*[+]?=|\.insertAdjacentHTML\s*\(|\beval\s*\(|\bnew\s+Function\s*\(/);

  // Zero inline scripts in market.html (only external module script)
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  assert.match(scripts[0][1], /\bsrc\s*=\s*["']\.\.\/playground\/market\.mjs["']/);
  assert.equal(scripts[0][2].trim(), '');

  assert.match(html, /<option\s+value="contrast"/);
  assert.match(html, /<option\s+value="alpha"/);
  assert.match(html, /class="wcag-pill"/);
  assert.match(html, /class="copy-cli-btn"/);
  assert.match(html, /id="market-sr-status"/);
  assert.match(html, /aria-keyshortcuts="\/"/);

  assert.match(css, /\.wcag-pill/);
  assert.match(css, /\.copy-cli-btn/);
  assert.match(css, /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/);
  assert.match(css, /@media\s*\(\s*prefers-contrast\s*:\s*more\s*\)/);
});

// ---------------------------------------------------------------------------
// 2. Real Chromium E2E: Live WCAG Badges, Contrast/Alpha Sort, Copy CLI
// ---------------------------------------------------------------------------

test('Chromium E2E: live WCAG badges update on Dark/Light toggle, contrast & alpha sorts work, and Copy CLI handles dark/light + fallback', browserRequired, async t => {
  const out = await tempDir(t, 'ab-market-pro-e2e-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const asset of ['market/index.html', 'playground/market.mjs', 'playground/market.css', 'src/core/contrast.mjs']) {
    assert.ok(files.includes(asset), `Missing built asset: ${asset}`);
  }

  // Compute authoritative WCAG expectations directly from core contrast engine
  const expected = { dark: new Map(), light: new Map() };
  for (const page of THEME_PAGES) {
    const recipe = await loadThemePageRecipe(page);
    for (const mode of ['dark', 'light']) {
      const audit = auditRecipeContrast(recipe, { mode });
      expected[mode].set(page.slug, {
        grade: audit.grade,
        ratioText: audit.minRatio.toFixed(1),
        minRatio: audit.minRatio,
      });
    }
  }

  const { base, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const marketUrl = base + 'market/';
  const page = await openTestPage(t, marketUrl, { monitor: true });
  const cdp = await connectCdp(t, page.debuggingPort, marketUrl);
  await cdp.setViewport(1280, 900, 2);
  const run = page.evaluate;

  // Wait for all 30 live WCAG badges to finish computing
  await page.waitFor(`document.querySelectorAll('#market-grid .wcag-pill[data-state="ready"]').length === ${THEME_PAGES.length}`);
  await run(`if (document.documentElement.lang !== 'en') document.getElementById('market-language').click();
    if (document.documentElement.dataset.mode !== 'dark') document.getElementById('market-appearance').click();`);

  // 1. Verify every card renders a real AA/AAA WCAG badge matching auditRecipeContrast in Dark mode
  const darkBadges = await run(`[...document.querySelectorAll('#market-grid article')].map(card => {
    const pill = card.querySelector('.wcag-pill');
    return {
      slug: card.dataset.marketTheme,
      state: pill.dataset.state,
      mode: pill.dataset.mode,
      grade: pill.dataset.grade,
      ratio: pill.dataset.ratio,
      minRatio: Number(pill.dataset.minRatio),
      text: pill.textContent.trim(),
    };
  })`);
  assert.equal(darkBadges.length, THEME_PAGES.length);
  for (const badge of darkBadges) {
    const exp = expected.dark.get(badge.slug);
    assert.equal(badge.state, 'ready');
    assert.equal(badge.mode, 'dark');
    assert.equal(badge.grade, exp.grade, `Dark WCAG grade mismatch for ${badge.slug}`);
    assert.equal(badge.ratio, exp.ratioText, `Dark WCAG ratio mismatch for ${badge.slug}`);
    assert.match(badge.text, /^(AAA|AA) · \d+\.\d:1$/);
  }

  // 2. Sort by Highest Contrast (WCAG) in Dark mode -> monotonically non-increasing ratios
  const darkSorted = await run(`(() => {
    const sort = document.getElementById('market-sort');
    sort.value = 'contrast';
    sort.dispatchEvent(new Event('change', { bubbles: true }));
    return [...document.querySelectorAll('#market-grid article')].map(card => ({
      slug: card.dataset.marketTheme,
      grade: card.querySelector('.wcag-pill').dataset.grade,
      ratio: Number(card.querySelector('.wcag-pill').dataset.ratio),
      minRatio: Number(card.querySelector('.wcag-pill').dataset.minRatio),
    }));
  })()`);
  assert.equal(darkSorted.length, THEME_PAGES.length);
  assert.equal(darkSorted[0].grade, 'AAA');
  for (let i = 1; i < darkSorted.length; i++) {
    assert.ok(
      darkSorted[i - 1].minRatio >= darkSorted[i].minRatio,
      `Dark contrast sort not monotonically non-increasing at index ${i}: ${darkSorted[i - 1].slug} (${darkSorted[i - 1].minRatio}) < ${darkSorted[i].slug} (${darkSorted[i].minRatio})`,
    );
    assert.ok(darkSorted[i - 1].ratio >= darkSorted[i].ratio);
  }

  // 3. Switch Dark -> Light mode: WCAG badges update live AND contrast sort re-orders for Light mode!
  await run(`document.getElementById('market-appearance').click();`);
  const lightSorted = await run(`[...document.querySelectorAll('#market-grid article')].map(card => {
    const pill = card.querySelector('.wcag-pill');
    return {
      slug: card.dataset.marketTheme,
      mode: pill.dataset.mode,
      grade: pill.dataset.grade,
      ratio: pill.dataset.ratio,
      minRatio: Number(pill.dataset.minRatio),
      text: pill.textContent.trim(),
    };
  })`);
  assert.equal(lightSorted.length, THEME_PAGES.length);
  let changedRatioCount = 0;
  for (let i = 0; i < lightSorted.length; i++) {
    const item = lightSorted[i];
    const exp = expected.light.get(item.slug);
    assert.equal(item.mode, 'light');
    assert.equal(item.grade, exp.grade, `Light WCAG grade mismatch for ${item.slug}`);
    assert.equal(item.ratio, exp.ratioText, `Light WCAG ratio mismatch for ${item.slug}`);
    assert.match(item.text, /^(AAA|AA) · \d+\.\d:1$/);
    if (item.ratio !== expected.dark.get(item.slug).ratioText) changedRatioCount++;
    if (i > 0) {
      assert.ok(
        lightSorted[i - 1].minRatio >= item.minRatio,
        `Light contrast sort not monotonically non-increasing at index ${i}: ${lightSorted[i - 1].slug} < ${item.slug}`,
      );
    }
  }
  assert.ok(changedRatioCount >= 20, `Expected WCAG ratios to update across Dark -> Light, changed: ${changedRatioCount}`);

  // 4. Sort A -> Z in EN and then in ZH -> deterministic localized alphabetical ordering
  const alphaEn = await run(`(() => {
    const sort = document.getElementById('market-sort');
    sort.value = 'alpha';
    sort.dispatchEvent(new Event('change', { bubbles: true }));
    return [...document.querySelectorAll('#market-grid article')].map(c => ({
      slug: c.dataset.marketTheme,
      title: c.querySelector('h2 a').textContent,
    }));
  })()`);
  const expectedAlphaEn = [...THEME_PAGES]
    .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }) || a.slug.localeCompare(b.slug))
    .map(p => p.slug);
  assert.deepEqual(alphaEn.map(x => x.slug), expectedAlphaEn);

  const alphaZh = await run(`(() => {
    document.getElementById('market-language').click();
    return [...document.querySelectorAll('#market-grid article')].map(c => ({
      slug: c.dataset.marketTheme,
      title: c.querySelector('h2 a').textContent,
    }));
  })()`);
  const expectedAlphaZh = [...THEME_PAGES]
    .sort((a, b) => a.titleZh.localeCompare(b.titleZh, 'zh-CN', { sensitivity: 'base' }) || a.slug.localeCompare(b.slug))
    .map(p => p.slug);
  assert.deepEqual(alphaZh.map(x => x.slug), expectedAlphaZh);

  // Switch back to EN + Dark for Copy CLI tests
  await run(`document.getElementById('market-language').click();
    if (document.documentElement.dataset.mode !== 'dark') document.getElementById('market-appearance').click();`);

  // 5. Copy CLI button: Dark mode, Light mode (--mode light), ZH feedback, SR announcement, and manual fallback
  const cliTest = await run(`(async () => {
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { copied.push(text); } },
    });

    const draculaBtn = document.querySelector('[data-copy-cli="dracula-prism"]');
    draculaBtn.click();
    await new Promise(r => setTimeout(r, 25));
    const darkState = {
      copiedText: copied.at(-1),
      dataCopied: draculaBtn.dataset.copied,
      label: draculaBtn.querySelector('.copy-cli-label').textContent,
      srStatus: document.getElementById('market-sr-status').textContent,
    };

    // Switch to Light mode via appearance toggle -> appends --mode light
    document.getElementById('market-appearance').click();
    const draculaLightBtn = document.querySelector('[data-copy-cli="dracula-prism"]');
    draculaLightBtn.click();
    await new Promise(r => setTimeout(r, 25));
    const lightState = {
      copiedText: copied.at(-1),
      dataCopied: draculaLightBtn.dataset.copied,
      label: draculaLightBtn.querySelector('.copy-cli-label').textContent,
      srStatus: document.getElementById('market-sr-status').textContent,
    };

    // Switch to ZH -> localized feedback ("已复制") + --mode light preserved
    document.getElementById('market-language').click();
    const starshipZhBtn = document.querySelector('[data-copy-cli="starship"]');
    const zhBeforeLabel = starshipZhBtn.querySelector('.copy-cli-label').textContent;
    starshipZhBtn.click();
    await new Promise(r => setTimeout(r, 25));
    const zhState = {
      copiedText: copied.at(-1),
      beforeLabel: zhBeforeLabel,
      afterLabel: starshipZhBtn.querySelector('.copy-cli-label').textContent,
      srStatus: document.getElementById('market-sr-status').textContent,
    };

    // Clipboard failure fallback -> shows accessible copy bar & restores focus on close
    document.getElementById('market-language').click();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('denied'); } },
    });
    const fallbackBtn = document.querySelector('[data-copy-cli="nord-aurora"]');
    fallbackBtn.click();
    await new Promise(r => setTimeout(r, 25));
    const fallbackVisible = !document.getElementById('market-copy-bar').hidden;
    const fallbackValue = document.getElementById('market-copy-url').value;
    const fallbackFocusedInput = document.activeElement === document.getElementById('market-copy-url');
    document.getElementById('market-copy-close').click();
    const restoredFocus = document.activeElement === fallbackBtn;

    return {
      darkState,
      lightState,
      zhState,
      fallback: { fallbackVisible, fallbackValue, fallbackFocusedInput, restoredFocus },
    };
  })()`);

  assert.equal(cliTest.darkState.copiedText, 'npx agent-bubbles apply dracula-prism --dry-run');
  assert.equal(cliTest.darkState.dataCopied, 'true');
  assert.equal(cliTest.darkState.label, 'Copied!');
  assert.ok(cliTest.darkState.srStatus.includes('npx agent-bubbles apply dracula-prism --dry-run'));
  assert.match(cliTest.darkState.srStatus, /remove --dry-run/);
  assert.match(cliTest.darkState.srStatus, /--target codex\|dsh/);
  assert.match(cliTest.darkState.srStatus, /Export Colors/i);

  assert.equal(cliTest.lightState.copiedText, 'npx agent-bubbles apply dracula-prism --mode light --dry-run');
  assert.equal(cliTest.lightState.dataCopied, 'true');
  assert.equal(cliTest.lightState.label, 'Copied!');
  assert.ok(cliTest.lightState.srStatus.includes('--mode light --dry-run'));

  assert.equal(cliTest.zhState.copiedText, 'npx agent-bubbles apply starship --mode light --dry-run');
  assert.equal(cliTest.zhState.beforeLabel, '复制 CLI');
  assert.equal(cliTest.zhState.afterLabel, '已复制');
  assert.ok(cliTest.zhState.srStatus.includes('npx agent-bubbles apply starship --mode light --dry-run'));
  assert.match(cliTest.zhState.srStatus, /--dry-run/);
  assert.match(cliTest.zhState.srStatus, /--target codex\|dsh/);

  assert.equal(cliTest.fallback.fallbackVisible, true);
  assert.equal(cliTest.fallback.fallbackValue, 'npx agent-bubbles apply nord-aurora --mode light --dry-run');
  assert.equal(cliTest.fallback.fallbackFocusedInput, true);
  assert.equal(cliTest.fallback.restoredFocus, true);

  assert.deepEqual([...page.errors, ...httpErrors], []);
});

// ---------------------------------------------------------------------------
// 3. Real Chromium E2E: `/` Keyboard Search, Escape Clear & Shareable URL State
// ---------------------------------------------------------------------------

test('Chromium E2E: / focuses search, Escape clears it, and ?q/?cat/?sort/?mode sync & restore while preserving ?compare= and #hash', browserRequired, async t => {
  const out = await tempDir(t, 'ab-market-url-');
  await buildStudio({ out, shareBase: '' });
  const { base, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const marketUrl = base + 'market/';

  // Start with ?compare= and #hash to verify zero clobbering across filter edits & reload
  const initialUrl = marketUrl + '?compare=catppuccin-mocha,tokyo-night-storm#gallery';
  const page = await openTestPage(t, initialUrl, { monitor: true });
  const cdp = await connectCdp(t, page.debuggingPort, marketUrl);
  await cdp.setViewport(1280, 900, 2);
  const run = page.evaluate;

  // Deep-link auto-opened Compare Arena; wait for it and close it to interact with Market filters
  await page.waitFor('document.getElementById("market-compare-dialog")?.open === true');
  await page.waitFor(`document.querySelectorAll('#market-grid .wcag-pill[data-state="ready"]').length === ${THEME_PAGES.length}`);

  // While a <dialog open> is active, pressing `/` must NOT steal focus to #market-search
  await cdp.pressSlash();
  assert.notEqual(await run('document.activeElement?.id'), 'market-search');

  await run('document.getElementById("market-compare-close").click(); document.activeElement?.blur?.();');
  assert.equal(await run('document.getElementById("market-compare-dialog").open'), false);

  // Pressing `/` outside inputs focuses #market-search cleanly without typing "/" into it
  await cdp.pressSlash();
  const afterSlash = await run('({ focusedId: document.activeElement?.id, value: document.getElementById("market-search").value })');
  assert.deepEqual(afterSlash, { focusedId: 'market-search', value: '' });

  // Type a search query -> filters results & syncs ?q= without growing history.length
  const historyBefore = await run('history.length');
  await run(`(() => {
    const input = document.getElementById('market-search');
    input.value = 'sakura';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const afterQuery = await run(`({
    search: location.search,
    hash: location.hash,
    historyLength: history.length,
    slugs: [...document.querySelectorAll('#market-grid article')].map(c => c.dataset.marketTheme),
  })`);
  assert.equal(afterQuery.historyLength, historyBefore, 'URL filter sync must use history.replaceState');
  assert.equal(afterQuery.hash, '#gallery');
  assert.ok(afterQuery.search.includes('compare=catppuccin-mocha,tokyo-night-storm'));
  assert.equal(new URLSearchParams(afterQuery.search).get('q'), 'sakura');
  assert.ok(afterQuery.slugs.length > 0 && afterQuery.slugs.length < THEME_PAGES.length);

  // Pressing Escape inside #market-search clears the query, removes ?q=, and restores all 30 results
  await run('document.getElementById("market-search").focus()');
  await cdp.pressEscape();
  const afterEscape = await run(`({
    value: document.getElementById('market-search').value,
    search: location.search,
    hash: location.hash,
    count: document.querySelectorAll('#market-grid article').length,
  })`);
  assert.equal(afterEscape.value, '');
  assert.equal(new URLSearchParams(afterEscape.search).has('q'), false);
  assert.ok(afterEscape.search.includes('compare=catppuccin-mocha,tokyo-night-storm'));
  assert.equal(afterEscape.hash, '#gallery');
  assert.equal(afterEscape.count, THEME_PAGES.length);

  // Apply all 4 filter params: q, cat, sort, mode -> verify URL sync preserves ?compare= and #gallery
  await run(`(() => {
    document.querySelector('#market-style [data-tag="nature"]').click();
    const modeSel = document.getElementById('market-mode');
    modeSel.value = 'light';
    modeSel.dispatchEvent(new Event('change', { bubbles: true }));
    const sortSel = document.getElementById('market-sort');
    sortSel.value = 'contrast';
    sortSel.dispatchEvent(new Event('change', { bubbles: true }));
    const input = document.getElementById('market-search');
    input.value = 'sakura';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  const beforeReload = await run(`({
    href: location.href,
    search: location.search,
    hash: location.hash,
    historyLength: history.length,
    slugs: [...document.querySelectorAll('#market-grid article')].map(c => c.dataset.marketTheme),
    wcagModes: [...document.querySelectorAll('#market-grid .wcag-pill')].map(p => p.dataset.mode),
    cliCommands: [...document.querySelectorAll('#market-grid .copy-cli-btn')].map(b => b.dataset.cliCommand),
  })`);
  assert.equal(beforeReload.historyLength, historyBefore);
  assert.equal(beforeReload.hash, '#gallery');
  const params = new URLSearchParams(beforeReload.search);
  assert.equal(params.get('compare'), 'catppuccin-mocha,tokyo-night-storm');
  assert.equal(params.get('q'), 'sakura');
  assert.equal(params.get('cat'), 'nature');
  assert.equal(params.get('sort'), 'contrast');
  assert.equal(params.get('mode'), 'light');
  assert.ok(beforeReload.slugs.length >= 2, 'Expected sakura-glass-caret and sakura-breeze to match');
  assert.ok(beforeReload.wcagModes.every(m => m === 'light'));
  assert.ok(beforeReload.cliCommands.every(cmd => cmd.startsWith('npx agent-bubbles apply ') && cmd.endsWith(' --mode light --dry-run')));

  // Reload page -> exact filter/sort/mode state AND ?compare= arena restore cleanly!
  await run('window.__abReloadMarker = true; location.reload()');
  await page.waitFor('!window.__abReloadMarker && document.getElementById("market-compare-dialog")?.open === true && document.getElementById("market-grid")?.dataset.sortState === "ready"');
  const afterReload = await run(`({
    search: location.search,
    hash: location.hash,
    qVal: document.getElementById('market-search').value,
    catPressed: document.querySelector('#market-style [data-tag="nature"]')?.getAttribute('aria-pressed'),
    sortVal: document.getElementById('market-sort').value,
    modeVal: document.getElementById('market-mode').value,
    slugs: [...document.querySelectorAll('#market-grid article')].map(c => c.dataset.marketTheme),
    compareSlugs: [...document.querySelectorAll('#market-compare-pills [data-compare-pill]')].map(n => n.dataset.comparePill),
  })`);
  assert.equal(afterReload.hash, '#gallery');
  assert.equal(afterReload.qVal, 'sakura');
  assert.equal(afterReload.catPressed, 'true');
  assert.equal(afterReload.sortVal, 'contrast');
  assert.equal(afterReload.modeVal, 'light');
  assert.deepEqual(afterReload.slugs, beforeReload.slugs);
  assert.deepEqual(afterReload.compareSlugs, ['catppuccin-mocha', 'tokyo-night-storm']);

  // Verify ?author=, ?collection=, ?favorites= are never clobbered and hostile filter params are safely ignored
  const preservedPage = await openTestPage(
    t,
    marketUrl + '?author=Fly-Pluche&collection=my-favs&favorites=1&cat=__proto__&sort=%3Cscript%3E&mode=invalid',
    { monitor: true },
  );
  await preservedPage.waitFor('document.querySelector("#market-context[data-kind=author]:not([hidden])")');
  const preserved = await preservedPage.evaluate(`(() => {
    const sortSel = document.getElementById('market-sort');
    const beforeSort = sortSel.value;
    sortSel.value = 'alpha';
    sortSel.dispatchEvent(new Event('change', { bubbles: true }));
    const p = new URLSearchParams(location.search);
    return {
      beforeSort,
      author: p.get('author'),
      collection: p.get('collection'),
      favorites: p.get('favorites'),
      sort: p.get('sort'),
      hasScriptText: document.body.textContent.includes('<script>'),
    };
  })()`);
  assert.deepEqual(preserved, {
    beforeSort: 'curated',
    author: 'Fly-Pluche',
    collection: 'my-favs',
    favorites: '1',
    sort: 'alpha',
    hasScriptText: false,
  });

  assert.deepEqual([...page.errors, ...preservedPage.errors, ...httpErrors], []);
});

// ---------------------------------------------------------------------------
// 4. Real Chromium E2E: EN & ZH Zero-Overflow Matrix + forced-colors: active
// ---------------------------------------------------------------------------

test('Chromium E2E: EN & ZH zero-overflow matrix across viewports and forced-colors: active legibility for WCAG badges & Copy CLI', browserRequired, async t => {
  const out = await tempDir(t, 'ab-market-a11y-');
  await buildStudio({ out, shareBase: '' });
  const { base, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const marketUrl = base + 'market/?sort=contrast';

  const page = await openTestPage(t, marketUrl, { monitor: true });
  const cdp = await connectCdp(t, page.debuggingPort, base);
  const run = page.evaluate;

  await page.waitFor(`document.querySelectorAll('#market-grid .wcag-pill[data-state="ready"]').length === ${THEME_PAGES.length} && document.getElementById('market-grid')?.dataset.sortState === 'ready'`);

  // 1. EN & ZH zero-overflow matrix across mobile & desktop widths in dark and light modes
  for (const width of [320, 390, 1280, 1440]) {
    await cdp.setViewport(width, 900, 2);
    for (const targetLang of ['en', 'zh']) {
      for (const targetMode of ['dark', 'light']) {
        const check = await run(`(() => {
          const wantLang = ${JSON.stringify(targetLang)} === 'zh' ? 'zh-CN' : 'en';
          if (document.documentElement.lang !== wantLang) document.getElementById('market-language').click();
          if (document.documentElement.dataset.mode !== ${JSON.stringify(targetMode)}) document.getElementById('market-appearance').click();
          const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          const firstCard = document.querySelector('#market-grid article');
          const cardRect = firstCard.getBoundingClientRect();
          const pillRect = firstCard.querySelector('.wcag-pill').getBoundingClientRect();
          const cliRect = firstCard.querySelector('.copy-cli-btn').getBoundingClientRect();
          return {
            overflow,
            pillVisible: pillRect.width > 40 && pillRect.height >= 18 && pillRect.right <= cardRect.right + 1,
            cliVisible: cliRect.width > 50 && cliRect.height >= 30 && cliRect.right <= cardRect.right + 1,
          };
        })()`);
        assert.ok(check.overflow <= 1, `Overflow at ${width}px ${targetLang} ${targetMode}: +${check.overflow}px`);
        assert.equal(check.pillVisible, true, `WCAG pill clipped at ${width}px ${targetLang} ${targetMode}`);
        assert.equal(check.cliVisible, true, `Copy CLI button clipped at ${width}px ${targetLang} ${targetMode}`);
      }
    }
  }

  // 2. forced-colors: active legibility check on .wcag-pill, .copy-cli-btn, and .search-kbd
  await cdp.setViewport(1280, 900, 2);
  await cdp.setEmulatedMedia([
    { name: 'forced-colors', value: 'active' },
    { name: 'prefers-color-scheme', value: 'dark' },
  ]);

  const hcReport = await run(`(async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => {} },
    });
    const bw = el => {
      if (!el) return 0;
      const s = getComputedStyle(el);
      return Math.max(
        parseFloat(s.borderTopWidth) || 0,
        parseFloat(s.borderRightWidth) || 0,
        parseFloat(s.borderBottomWidth) || 0,
        parseFloat(s.borderLeftWidth) || 0,
      );
    };
    const pill = document.querySelector('#market-grid .wcag-pill');
    const cliBtn = document.querySelector('#market-grid .copy-cli-btn');
    const kbd = document.querySelector('.search-kbd');

    const pillStyle = getComputedStyle(pill);
    const cliBeforeStyle = getComputedStyle(cliBtn);

    cliBtn.click();
    await new Promise(r => setTimeout(r, 20));
    const cliAfterStyle = getComputedStyle(cliBtn);

    return {
      forcedMatches: matchMedia('(forced-colors: active)').matches,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      pillBorder: bw(pill),
      pillFca: pillStyle.forcedColorAdjust,
      pillColor: pillStyle.color,
      pillBg: pillStyle.backgroundColor,
      cliBorderBefore: bw(cliBtn),
      cliFca: cliBeforeStyle.forcedColorAdjust,
      cliCopied: cliBtn.dataset.copied,
      cliBorderAfter: bw(cliBtn),
      cliColorAfter: cliAfterStyle.color,
      cliBgAfter: cliAfterStyle.backgroundColor,
      kbdBorder: bw(kbd),
    };
  })()`);

  assert.equal(hcReport.forcedMatches, true);
  assert.ok(hcReport.overflow <= 1, `Market forced-colors overflow: +${hcReport.overflow}px`);
  assert.ok(hcReport.pillBorder >= 1, 'WCAG pill must keep a crisp >= 1px border in forced-colors');
  assert.equal(hcReport.pillFca, 'auto', 'WCAG pill must NOT disable forced-color-adjust');
  assert.notEqual(hcReport.pillColor, hcReport.pillBg);
  assert.ok(hcReport.cliBorderBefore >= 1, 'Copy CLI button must keep a crisp >= 1px border in forced-colors');
  assert.equal(hcReport.cliFca, 'auto', 'Copy CLI button must NOT disable forced-color-adjust');
  assert.equal(hcReport.cliCopied, 'true');
  assert.ok(hcReport.cliBorderAfter >= 2, 'Copied Copy CLI button must keep a >= 2px Highlight border in forced-colors');
  assert.notEqual(hcReport.cliColorAfter, hcReport.cliBgAfter);
  assert.equal(hcReport.kbdBorder >= 1, true, 'Search / kbd badge must keep a >= 1px border in forced-colors');

  assert.deepEqual([...page.errors, ...httpErrors], []);
});

// ---------------------------------------------------------------------------
// 5. Regression: Partial Recipe Failure Under sort=contrast Must Settle Cleanly
// ---------------------------------------------------------------------------

test('Chromium E2E regression: partial recipe failure under sort=contrast settles at data-sort-state="ready" with bounded fetches (no infinite retry loop)', browserRequired, async t => {
  const out = await tempDir(t, 'ab-market-fail-');
  await buildStudio({ out, shareBase: '' });
  const failingPath = '/agent-bubbles/examples/recipes/starship.json';
  const recipeRequests = new Map();
  const { base, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/', {
    failPath: failingPath,
    onRequest(path) {
      if (path.startsWith('/agent-bubbles/examples/recipes/')) {
        recipeRequests.set(path, (recipeRequests.get(path) || 0) + 1);
      }
    },
  });

  const marketUrl = base + 'market/?sort=contrast';
  const page = await openTestPage(t, marketUrl, { monitor: true });
  const cdp = await connectCdp(t, page.debuggingPort, base);
  await cdp.setViewport(1280, 900, 2);
  const run = page.evaluate;

  // Wait for sort=contrast hydration to settle cleanly to "ready"
  await page.waitFor(`document.getElementById('market-grid')?.dataset.sortState === 'ready' && document.querySelectorAll('#market-grid .wcag-pill[data-state="ready"]').length === ${THEME_PAGES.length - 1}`);

  // Let a generous window elapse to verify zero background retry/re-render loop
  const countAtReady = recipeRequests.get(failingPath) || 0;
  await new Promise(r => setTimeout(r, 450));
  const countAfterWait = recipeRequests.get(failingPath) || 0;

  const state = await run(`(() => {
    const cards = [...document.querySelectorAll('#market-grid article')];
    return {
      sortState: document.getElementById('market-grid').dataset.sortState,
      totalCards: cards.length,
      readyCount: cards.filter(c => c.querySelector('.wcag-pill').dataset.state === 'ready').length,
      unavailableSlugs: cards
        .filter(c => c.querySelector('.wcag-pill').dataset.state === 'unavailable')
        .map(c => ({ slug: c.dataset.marketTheme, text: c.querySelector('.wcag-pill').textContent.trim() })),
      lastSlug: cards.at(-1)?.dataset.marketTheme,
      readyMinRatios: cards
        .filter(c => c.querySelector('.wcag-pill').dataset.state === 'ready')
        .map(c => Number(c.querySelector('.wcag-pill').dataset.minRatio)),
    };
  })()`);

  assert.equal(state.sortState, 'ready');
  assert.equal(state.totalCards, THEME_PAGES.length);
  assert.equal(state.readyCount, THEME_PAGES.length - 1);
  assert.deepEqual(state.unavailableSlugs, [{ slug: 'starship', text: 'WCAG —' }]);
  assert.equal(state.lastSlug, 'starship', 'Unavailable contrast card should sort after ready cards');
  for (let i = 1; i < state.readyMinRatios.length; i++) {
    assert.ok(state.readyMinRatios[i - 1] >= state.readyMinRatios[i]);
  }

  // Bounded fetches: failing recipe fetched at most twice (hydrate + optional card mount) and ZERO retries after settling
  assert.ok(countAtReady >= 1 && countAtReady <= 2, `Expected bounded 1-2 requests for failing recipe, got ${countAtReady}`);
  assert.equal(countAfterWait, countAtReady, `Detected retry loop: requests grew from ${countAtReady} to ${countAfterWait}`);
  for (const [path, count] of recipeRequests) {
    assert.ok(count <= 2, `Expected bounded requests for ${path}, got ${count}`);
  }

  // Only the intentionally simulated 503 network entry is expected; zero JS exceptions or unexpected HTTP errors
  const unexpectedErrors = page.errors.filter(err => !err.includes('503 ') || !err.includes('starship.json'));
  assert.deepEqual(unexpectedErrors, []);
  assert.deepEqual(httpErrors, []);
});

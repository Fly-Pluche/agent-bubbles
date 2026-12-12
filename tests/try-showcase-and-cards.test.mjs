import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { CARD_FORMATS, resolveCardFormat } from '../playground/card-painter.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const STRICT_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

async function tempDir(t, prefix = 'ab-try-showcase-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function serveBuiltSite(t, out, prefix = '/agent-bubbles/') {
  const httpErrors = [];
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname;
      if (!path.startsWith(prefix)) throw new Error('Outside mount');
      const rel = path.slice(prefix.length);
      const file = resolve(out, rel + (path.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(resolve(out) + sep) && file !== resolve(out, 'index.html')) throw new Error('Forbidden');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' }).end(data);
    } catch {
      httpErrors.push(req.url);
      res.writeHead(404).end('Not found');
    }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return { url: 'http://127.0.0.1:' + server.address().port + prefix, httpErrors };
}

test('card aspect presets, browser-safe playground modules, and built Try pages pass static checks', async t => {
  assert.deepEqual(
    [CARD_FORMATS['16:9'].width, CARD_FORMATS['16:9'].height],
    [1200, 675],
  );
  assert.deepEqual(
    [CARD_FORMATS['4:3'].width, CARD_FORMATS['4:3'].height],
    [1200, 900],
  );
  assert.deepEqual(
    [CARD_FORMATS['1:1'].width, CARD_FORMATS['1:1'].height],
    [1080, 1080],
  );
  assert.equal(resolveCardFormat({ aspect: '16:9' }).fileTag, '16x9');
  assert.equal(resolveCardFormat({ format: '4:3' }).fileTag, '4x3');
  assert.equal(resolveCardFormat({ format: '1:1' }).fileTag, '1x1');
  assert.equal(resolveCardFormat({ tall: true }).id, 'tall');
  assert.equal(resolveCardFormat().id, 'wide');

  const entries = await readdir(resolve('playground'), { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.mjs')) continue;
    const src = await readFile(resolve('playground', entry.name), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in playground/${entry.name}`);
  }

  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const tokyoHtml = await readFile(join(out, 'themes/tokyo-rain/index.html'), 'utf8');
  assert.ok(tokyoHtml.includes(STRICT_CSP));
  assert.ok(tokyoHtml.includes('../../playground/command-palette.css'));
  assert.ok(tokyoHtml.includes('id="try-split"'));
  assert.ok(tokyoHtml.includes('id="try-split-handle"'));
  assert.ok(tokyoHtml.includes('id="try-cmdk"'));
});

test('Before/After Split Curtain and ⌘K Command Palette work end-to-end on /themes/tokyo-rain/', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  const page = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await page.waitFor('document.body.dataset.ready === "true" && document.querySelector("#try-card:enabled") !== null');

  // Switch to EN for deterministic label checks
  await page.evaluate(`
    if (document.documentElement.lang !== 'en') document.getElementById('try-lang').click();
  `);

  // 1. Split Curtain toggles on/off, maintains single engine & zero duplicate IDs, supports keyboard + pointer drag
  const splitResult = await page.evaluate(`(() => {
    const toggle = document.getElementById('try-split');
    const stage = document.getElementById('try-stage');
    const beforeLayer = document.getElementById('try-before-layer');
    const splitUi = document.getElementById('try-split-ui');
    const handle = document.getElementById('try-split-handle');

    const initiallyOff = toggle.getAttribute('aria-pressed') === 'false' && beforeLayer.hidden && splitUi.hidden;
    toggle.click();
    const opened = toggle.getAttribute('aria-pressed') === 'true' && !beforeLayer.hidden && !splitUi.hidden && stage.hasAttribute('data-split');
    const aria = {
      role: handle.getAttribute('role'),
      min: handle.getAttribute('aria-valuemin'),
      max: handle.getAttribute('aria-valuemax'),
      now: handle.getAttribute('aria-valuenow'),
    };
    const singleEngine = document.querySelectorAll('[data-ab-runtime=mounted]').length === 1;
    const beforeHasAbRole = beforeLayer.querySelector('[data-ab-role]') !== null;
    const beforeHasPlainTurns = beforeLayer.querySelectorAll('[data-plain-role="user"]').length >= 1
      && beforeLayer.querySelectorAll('[data-plain-role="assistant"]').length >= 1;
    const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
    const uniqueIds = new Set(ids).size === ids.length;

    // Keyboard navigation on slider handle
    handle.focus();
    const press = (key, opts = {}) => {
      handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts }));
      return Number(handle.getAttribute('aria-valuenow'));
    };
    const keys = {
      right: press('ArrowRight'),
      left: press('ArrowLeft'),
      shiftRight: press('ArrowRight', { shiftKey: true }),
      home: press('Home'),
      end: press('End'),
      stepBack: press('ArrowLeft'),
    };

    // Pointer drag across stage
    const rect = stage.getBoundingClientRect();
    handle.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: rect.left + rect.width * 0.5, clientY: rect.top + 80,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, cancelable: true, pointerId: 1, clientX: rect.left + rect.width * 0.25, clientY: rect.top + 80,
    }));
    const dragLow = Number(handle.getAttribute('aria-valuenow'));
    window.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, cancelable: true, pointerId: 1, clientX: rect.left + rect.width * 0.72, clientY: rect.top + 80,
    }));
    const dragHigh = Number(handle.getAttribute('aria-valuenow'));
    const cssVar = stage.style.getPropertyValue('--split-pos');
    window.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, pointerId: 1, clientX: rect.left + rect.width * 0.72, clientY: rect.top + 80,
    }));

    // Live mirroring of user message & scene switch
    const input = document.getElementById('try-input');
    input.textContent = 'Check split mirror';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const mirroredDraft = document.getElementById('try-before-input').textContent;
    document.getElementById('try-form').requestSubmit();
    const mirroredMessage = document.getElementById('try-before-messages').textContent.includes('Check split mirror');

    const scene = document.getElementById('try-scene');
    scene.value = 'review';
    scene.dispatchEvent(new Event('change'));
    const mirroredScene = document.getElementById('try-before-scene').querySelectorAll('[data-plain-role="assistant"]').length === 3;

    // Toggle OFF cleanly
    toggle.click();
    const closed = toggle.getAttribute('aria-pressed') === 'false' && beforeLayer.hidden && splitUi.hidden && !stage.hasAttribute('data-split');

    return {
      initiallyOff, opened, aria, singleEngine, beforeHasAbRole, beforeHasPlainTurns, uniqueIds,
      keys, dragLow, dragHigh, cssVar, mirroredDraft, mirroredMessage, mirroredScene, closed,
    };
  })()`);

  assert.equal(splitResult.initiallyOff, true);
  assert.equal(splitResult.opened, true);
  assert.deepEqual(splitResult.aria, { role: 'slider', min: '0', max: '100', now: '50' });
  assert.equal(splitResult.singleEngine, true);
  assert.equal(splitResult.beforeHasAbRole, false);
  assert.equal(splitResult.beforeHasPlainTurns, true);
  assert.equal(splitResult.uniqueIds, true);
  assert.deepEqual(splitResult.keys, { right: 55, left: 50, shiftRight: 60, home: 0, end: 100, stepBack: 95 });
  assert.ok(Math.abs(splitResult.dragLow - 25) <= 2, `Expected ~25 after drag, got ${splitResult.dragLow}`);
  assert.ok(Math.abs(splitResult.dragHigh - 72) <= 2, `Expected ~72 after drag, got ${splitResult.dragHigh}`);
  assert.equal(splitResult.cssVar, splitResult.dragHigh + '%');
  assert.equal(splitResult.mirroredDraft, 'Check split mirror');
  assert.equal(splitResult.mirroredMessage, true);
  assert.equal(splitResult.mirroredScene, true);
  assert.equal(splitResult.closed, true);

  // 2. ⌘K Command Palette opens on /themes/tokyo-rain/, toggles split via action, and switches theme to Starship
  const cmdkOpen = await page.evaluate(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    const dlg = document.getElementById('ab-cmdk-dialog');
    const activeTheme = dlg.querySelector('[data-cmdk-id="try-theme-tokyo-rain"] [data-tone="active"]')?.textContent;
    const themeCount = dlg.querySelectorAll('[data-cmdk-group="themes"]').length;
    const input = document.getElementById('ab-cmdk-input');
    input.value = 'Before / After';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    return {
      opened: dlg.getAttribute('role') === 'dialog' && dlg.getAttribute('aria-modal') === 'true',
      closedAfterRun: !dlg.open,
      themeCount,
      activeTheme,
      splitActivated: document.getElementById('try-split').getAttribute('aria-pressed') === 'true',
    };
  })()`);
  assert.equal(cmdkOpen.opened, true);
  assert.equal(cmdkOpen.closedAfterRun, true);
  assert.equal(cmdkOpen.themeCount, THEME_PAGES.length);
  assert.equal(cmdkOpen.activeTheme, 'Active');
  assert.equal(cmdkOpen.splitActivated, true);

  // Switch theme from /themes/tokyo-rain/ to /themes/starship/ via ⌘K
  await page.evaluate(`(() => {
    document.getElementById('try-cmdk').click();
    const input = document.getElementById('ab-cmdk-input');
    input.value = '深空星舰';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await page.waitFor('location.pathname.endsWith("/themes/starship/") && document.documentElement.dataset.themeSlug === "starship"');
  assert.equal(await page.evaluate('document.querySelectorAll("[data-ab-runtime=mounted]").length'), 1);

  assert.deepEqual([...httpErrors, ...page.errors], []);
});

test('Try page Split Curtain and ⌘K Command Palette have zero horizontal overflow at 320, 390, 1280, 1440 in dark & light', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  const host = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await host.waitFor('document.body.dataset.ready === "true"');

  const matrix = await host.evaluate(`(async () => {
    const results = [];
    const targetPath = ${JSON.stringify(new URL(url + 'themes/tokyo-rain/').pathname)};
    for (const width of [320, 390, 1280, 1440]) {
      for (const mode of ['dark', 'light']) {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;height:820px;border:0;width:' + width + 'px';
        frame.src = targetPath;
        document.body.append(frame);
        await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
        const doc = frame.contentDocument;
        for (let i = 0; i < 160 && doc.body?.dataset.ready !== 'true'; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        if (doc.documentElement.dataset.mode !== mode) doc.getElementById('try-mode').click();
        const overflowBase = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;

        // Enable Split Curtain and check 50%, 0%, and 100%
        doc.getElementById('try-split').click();
        const overflowSplitMid = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const handle = doc.getElementById('try-split-handle');
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
        const overflowSplitMin = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
        const overflowSplitMax = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;

        // Open ⌘K Command Palette and check fit
        doc.getElementById('try-cmdk').click();
        const dlgRect = doc.querySelector('.ab-cmdk-panel').getBoundingClientRect();
        const overflowCmdk = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;

        results.push({
          width,
          mode,
          overflowBase,
          overflowSplitMid,
          overflowSplitMin,
          overflowSplitMax,
          overflowCmdk,
          modalFits: dlgRect.width <= width && dlgRect.left >= -1 && dlgRect.right <= width + 1,
        });
        frame.remove();
      }
    }
    return results;
  })()`);

  for (const row of matrix) {
    assert.ok(row.overflowBase <= 1, `Base overflow at ${row.width}px ${row.mode}: +${row.overflowBase}px`);
    assert.ok(row.overflowSplitMid <= 1, `Split 50% overflow at ${row.width}px ${row.mode}: +${row.overflowSplitMid}px`);
    assert.ok(row.overflowSplitMin <= 1, `Split 0% overflow at ${row.width}px ${row.mode}: +${row.overflowSplitMin}px`);
    assert.ok(row.overflowSplitMax <= 1, `Split 100% overflow at ${row.width}px ${row.mode}: +${row.overflowSplitMax}px`);
    assert.ok(row.overflowCmdk <= 1, `⌘K overflow at ${row.width}px ${row.mode}: +${row.overflowCmdk}px`);
    assert.equal(row.modalFits, true, `⌘K panel exceeded viewport at ${row.width}px ${row.mode}`);
  }
  assert.deepEqual([...httpErrors, ...host.errors], []);
});

test('Multi-aspect Share Cards render crisp 16:9, 4:3, and 1:1 PNGs with live swatch bar, WCAG badge, and Copy PNG handling', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  const page = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await page.waitFor('document.body.dataset.ready === "true" && document.querySelector("#try-card:enabled") !== null');

  await page.evaluate(`
    if (document.documentElement.lang !== 'en') document.getElementById('try-lang').click();
    window.$card = name => document.getElementById('card-' + name);
    const origCreate = URL.createObjectURL;
    window._blobs = new Map();
    URL.createObjectURL = blob => {
      const href = origCreate(blob);
      window._blobs.set(href, blob);
      return href;
    };
    window._drawnTexts = [];
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
      window._drawnTexts.push(String(text));
      return origFillText.call(this, text, ...args);
    };
    window.readPngInfo = async () => {
      const blob = window._blobs.get($card('download').href);
      const buf = await blob.arrayBuffer();
      const view = new DataView(buf);
      const magic = [...new Uint8Array(buf, 0, 8)];
      return {
        type: blob.type,
        isPng: magic.join(',') === '137,80,78,71,13,10,26,10',
        width: view.getUint32(16),
        height: view.getUint32(20),
        download: $card('download').download,
        dimsText: $card('dims').textContent,
        wcagText: $card('wcag').textContent,
        swatchCount: $card('swatches').querySelectorAll('.card-swatch-pill').length,
      };
    };
    document.getElementById('try-input').textContent = 'TOP SECRET PRIVATE DRAFT';
    document.getElementById('try-card').click();
  `);

  const ready = `document.querySelector('#share-card[open] #card-download[href]') && !$card('copy-image').disabled`;
  await page.waitFor(ready);

  const expectedFormats = [
    ['16:9', 1200, 675, 'agent-bubbles-tokyo-rain-16x9.png'],
    ['4:3', 1200, 900, 'agent-bubbles-tokyo-rain-4x3.png'],
    ['1:1', 1080, 1080, 'agent-bubbles-tokyo-rain-1x1.png'],
  ];

  for (const [aspect, width, height, filename] of expectedFormats) {
    await page.evaluate(`
      window._drawnTexts = [];
      document.querySelector('[data-card-aspect="${aspect}"]').click();
    `);
    await page.waitFor(`${ready} && $card('download').download === '${filename}'`);
    const info = await page.evaluate('readPngInfo()');
    assert.equal(info.type, 'image/png');
    assert.equal(info.isPng, true);
    assert.equal(info.width, width);
    assert.equal(info.height, height);
    assert.equal(info.download, filename);
    assert.equal(info.dimsText, `${width} × ${height}`);
    assert.match(info.wcagText, /^WCAG (AAA|AA) · \d+\.\d:1$/);
    assert.equal(info.swatchCount, 4);

    const drawn = await page.evaluate('window._drawnTexts.join(" | ")');
    assert.match(drawn, /WCAG (AAA|AA)/, `Missing WCAG badge in ${aspect} canvas`);
    for (const pill of ['Canvas', 'User', 'Reply', 'Accent']) {
      assert.ok(drawn.includes(pill), `Missing swatch pill "${pill}" in ${aspect} canvas`);
    }
    assert.doesNotMatch(drawn, /TOP SECRET PRIVATE DRAFT/);
  }

  // Test Copy PNG Image button: success, unsupported fallback, and rejected-write fallback
  const copyResult = await page.evaluate(`(async () => {
    let capturedBlob = null;
    class FakeClipboardItem {
      constructor(items) { this.items = items; }
    }
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: FakeClipboardItem });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        write: async entries => { capturedBlob = entries[0].items['image/png']; },
        writeText: async () => {},
      },
    });
    $card('copy-image').click();
    await new Promise(r => setTimeout(r, 40));
    const okStatus = $card('status').textContent;
    const view = new DataView(await capturedBlob.arrayBuffer());
    const copiedDims = [capturedBlob.type, view.getUint32(16), view.getUint32(20)];

    // Fallback when clipboard.write is unsupported
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {} });
    $card('copy-image').click();
    await new Promise(r => setTimeout(r, 20));
    const unsupportedStatus = $card('status').textContent;

    // Fallback when clipboard.write rejects
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write: async () => { throw new Error('Permission denied'); } },
    });
    $card('copy-image').click();
    await new Promise(r => setTimeout(r, 20));
    const failedStatus = $card('status').textContent;

    return { okStatus, copiedDims, unsupportedStatus, failedStatus };
  })()`);

  assert.match(copyResult.okStatus, /copied/i);
  assert.deepEqual(copyResult.copiedDims, ['image/png', 1080, 1080]);
  assert.match(copyResult.unsupportedStatus, /Download PNG/i);
  assert.match(copyResult.failedStatus, /Download PNG/i);

  // Verify Chinese labels in Share Card canvas & UI too
  await page.evaluate(`
    document.getElementById('share-card').close();
    document.getElementById('try-lang').click();
    window._drawnTexts = [];
    document.getElementById('try-card').click();
  `);
  await page.waitFor(ready);
  const zhTexts = await page.evaluate('window._drawnTexts.join(" | ")');
  for (const pill of ['画布', '用户', '回复', '强调']) {
    assert.ok(zhTexts.includes(pill), `Missing Chinese swatch pill "${pill}"`);
  }
  assert.match(await page.evaluate("$card('copy-image').textContent"), /复制图片/);

  assert.deepEqual([...httpErrors, ...page.errors], []);
});

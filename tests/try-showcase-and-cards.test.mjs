import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { buildStudio } from '../scripts/build-studio.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { CARD_FORMATS, resolveCardFormat } from '../playground/card-painter.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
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
  assert.ok(tokyoHtml.includes('id="try-fx"'));
  assert.ok(tokyoHtml.includes('id="try-wcag"'));
  assert.ok(tokyoHtml.includes('id="try-quick-use"'));
  assert.ok(tokyoHtml.includes('id="try-snippet-dialog"'));
  assert.ok(tokyoHtml.includes('id="try-nav-hint"'));
});

test('Before/After Split Curtain and ⌘K Command Palette work end-to-end on /themes/tokyo-rain/', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  const page = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await page.waitFor('document.body?.dataset?.ready === "true" && document.querySelector("#try-card:enabled") !== null');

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
  await page.waitFor('location.pathname.endsWith("/themes/starship/") && document.documentElement?.dataset?.themeSlug === "starship"');
  assert.equal(await page.evaluate('document.querySelectorAll("[data-ab-runtime=mounted]").length'), 1);

  assert.deepEqual([...httpErrors, ...page.errors], []);
});

test('Try page Split Curtain and ⌘K Command Palette have zero horizontal overflow at 320, 390, 1280, 1440 in dark & light', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  const host = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await host.waitFor('document.body?.dataset?.ready === "true"');

  const matrix = await host.evaluate(`(async () => {
    const results = [];
    const targetPath = ${JSON.stringify(new URL(url + 'themes/tokyo-rain/').pathname)};
    for (const width of [320, 390, 1280, 1440]) {
      for (const mode of ['dark', 'light']) {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;height:820px;border:0;width:' + width + 'px';
        const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
        frame.src = targetPath;
        document.body.append(frame);
        await loaded;
        for (let i = 0; i < 160 && frame.contentDocument?.body?.dataset?.ready !== 'true'; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        const doc = frame.contentDocument;
        if (doc?.body?.dataset?.ready !== 'true') {
          throw new Error('Timed out waiting for iframe ready at ' + width + 'px ' + mode);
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
  await page.waitFor('document.body?.dataset?.ready === "true" && document.querySelector("#try-card:enabled") !== null');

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

test('Live Typing FX switcher, WCAG 2.1 contrast badge, Quick-Use snippets, and keyboard navigation work end-to-end', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  const tokyoRaw = JSON.parse(await readFile(resolve('examples/recipes/tokyo-rain.json'), 'utf8'));
  const tokyoDarkAudit = auditRecipeContrast(tokyoRaw, { mode: 'dark' });
  const tokyoLightAudit = auditRecipeContrast(tokyoRaw, { mode: 'light' });
  const cyberNeonDarkAudit = auditRecipeContrast(normalizeRecipe({ basePreset: 'cyber-neon' }), { mode: 'dark' });
  const cyberNeonLightAudit = auditRecipeContrast(normalizeRecipe({ basePreset: 'cyber-neon' }), { mode: 'light' });

  const page = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await page.waitFor('document.body?.dataset?.ready === "true" && document.querySelector("#try-quick-use:enabled") !== null && document.querySelector("#try-remix")?.hash.startsWith("#r=v1.")');

  // Ensure EN for deterministic checks
  await page.evaluate(`if (document.documentElement.lang !== 'en') document.getElementById('try-lang').click();`);

  // 1. Live WCAG 2.1 contrast badge matches auditRecipeContrast and updates on Dark <-> Light and theme switch
  const wcagInitial = await page.evaluate(`(() => {
    const b = document.getElementById('try-wcag');
    return { hidden: b.hidden, text: b.textContent, grade: b.dataset.grade, label: b.getAttribute('aria-label') };
  })()`);
  assert.equal(wcagInitial.hidden, false);
  assert.equal(wcagInitial.text, `${tokyoDarkAudit.grade} · ${tokyoDarkAudit.minRatio.toFixed(1)}:1`);
  assert.equal(wcagInitial.grade, tokyoDarkAudit.grade);
  assert.match(wcagInitial.label, /WCAG 2\.1.*dark mode/i);

  await page.evaluate(`document.getElementById('try-mode').click()`);
  const wcagLight = await page.evaluate(`(() => {
    const b = document.getElementById('try-wcag');
    return { text: b.textContent, grade: b.dataset.grade, label: b.getAttribute('aria-label') };
  })()`);
  assert.equal(wcagLight.text, `${tokyoLightAudit.grade} · ${tokyoLightAudit.minRatio.toFixed(1)}:1`);
  assert.equal(wcagLight.grade, tokyoLightAudit.grade);
  assert.match(wcagLight.label, /WCAG 2\.1.*light mode/i);

  // Switch back to dark mode on tokyo-rain
  await page.evaluate(`document.getElementById('try-mode').click()`);

  // 2. Live Typing FX switcher updates active engine attribute, details panel, Remix #r= hash, and Share URL
  const baseRemixHash = await page.evaluate(`new URL(document.getElementById('try-remix').href).hash`);
  const baseTypingAttr = await page.evaluate(`document.getElementById('try-form').querySelector('[data-ab-typing]')?.dataset.abTyping`);
  assert.equal(baseTypingAttr, 'neon-pulse');

  await page.evaluate(`(() => {
    const fx = document.getElementById('try-fx');
    fx.value = 'aurora-ribbon';
    fx.dispatchEvent(new Event('change'));
  })()`);
  await page.waitFor(`new URL(document.getElementById('try-remix').href).hash !== ${JSON.stringify(baseRemixHash)}`);

  const auroraState = await page.evaluate(`(() => ({
    typingAttr: document.getElementById('try-form').querySelector('[data-ab-typing]')?.dataset.abTyping,
    fxCustom: document.getElementById('try-fx').dataset.fxCustom,
    detailsText: document.getElementById('try-details').textContent,
    remixHash: new URL(document.getElementById('try-remix').href).hash,
    shareUrl: document.getElementById('try-share').dataset.shareUrl,
  }))()`);
  assert.equal(auroraState.typingAttr, 'aurora-ribbon');
  assert.equal(auroraState.fxCustom, 'true');
  assert.match(auroraState.detailsText, /Aurora ribbon/i);
  assert.ok(auroraState.remixHash.startsWith('#r=v1.'));
  assert.notEqual(auroraState.remixHash, baseRemixHash);
  assert.equal((await decodeShareRecipe(auroraState.remixHash)).recipe.typingFx.effect, 'aurora-ribbon');
  assert.ok(auroraState.shareUrl.includes('?fx=aurora-ribbon' + auroraState.remixHash));

  // Switch to matrix-glyph and ink-ripple and none
  for (const fxId of ['matrix-glyph', 'ink-ripple']) {
    await page.evaluate(`(() => {
      const fx = document.getElementById('try-fx');
      fx.value = ${JSON.stringify(fxId)};
      fx.dispatchEvent(new Event('change'));
    })()`);
    assert.equal(
      await page.evaluate(`document.getElementById('try-form').querySelector('[data-ab-typing]')?.dataset.abTyping`),
      fxId,
    );
  }
  await page.evaluate(`(() => {
    const fx = document.getElementById('try-fx');
    fx.value = 'none';
    fx.dispatchEvent(new Event('change'));
  })()`);
  assert.equal(await page.evaluate(`document.getElementById('try-form').querySelector('[data-ab-typing]')`), null);

  // Restore theme default -> restores neon-pulse & exact original hash
  await page.evaluate(`(() => {
    const fx = document.getElementById('try-fx');
    fx.value = 'default';
    fx.dispatchEvent(new Event('change'));
  })()`);
  assert.equal(await page.evaluate(`document.getElementById('try-form').querySelector('[data-ab-typing]')?.dataset.abTyping`), 'neon-pulse');
  assert.equal(await page.evaluate(`new URL(document.getElementById('try-remix').href).hash`), baseRemixHash);
  assert.equal(await page.evaluate(`document.getElementById('try-share').dataset.shareUrl`), url + 'themes/tokyo-rain/');

  // 3. Quick-Use snippet dialog switches CLI / Web Component / Extension tabs with exact slug, mode, and copy handling
  const snippetDark = await page.evaluate(`(async () => {
    const copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async value => { copied.push(value); } },
    });
    document.getElementById('try-quick-use').click();
    const dlg = document.getElementById('try-snippet-dialog');
    const cliDesc = document.getElementById('try-desc-cli').textContent;
    const cliCode = document.getElementById('try-code-cli').textContent;
    dlg.querySelector('[data-snippet-copy="cli"]').click();
    await new Promise(r => setTimeout(r, 20));
    const cliCopiedStatus = document.getElementById('try-snippet-status').textContent;

    document.getElementById('try-tab-wc').click();
    const wcVisible = !document.getElementById('try-panel-wc').hidden && document.getElementById('try-panel-cli').hidden;
    const wcCode = document.getElementById('try-code-wc').textContent;
    dlg.querySelector('[data-snippet-copy="wc"]').click();
    await new Promise(r => setTimeout(r, 20));

    document.getElementById('try-tab-ext').click();
    const extVisible = !document.getElementById('try-panel-ext').hidden && document.getElementById('try-panel-wc').hidden;
    const extCode = document.getElementById('try-code-ext').textContent;
    dlg.querySelector('[data-snippet-copy="ext"]').click();
    await new Promise(r => setTimeout(r, 20));

    // Close dialog cleanly
    dlg.close();
    return {
      openBeforeClose: true,
      closedAfter: !dlg.open,
      cliDesc, cliCode, cliCopiedStatus, wcVisible, wcCode, extVisible, extCode, copied,
    };
  })()`);
  assert.equal(snippetDark.closedAfter, true);
  assert.equal(snippetDark.cliCode, 'npx agent-bubbles apply tokyo-rain --dry-run');
  assert.match(snippetDark.cliDesc, /--dry-run/);
  assert.match(snippetDark.cliDesc, /--target codex\|dsh/);
  assert.match(snippetDark.cliDesc, /zero \.app mutation/i);
  assert.match(snippetDark.cliCopiedStatus, /copied/i);
  assert.equal(snippetDark.wcVisible, true);
  assert.equal(snippetDark.wcCode, '<agent-bubbles-chat preset="tokyo-rain" mode="dark" typing-fx="neon-pulse"></agent-bubbles-chat>');
  assert.equal(snippetDark.extVisible, true);
  assert.equal(snippetDark.extCode, baseRemixHash);
  assert.deepEqual(snippetDark.copied, [snippetDark.cliCode, snippetDark.wcCode, baseRemixHash]);

  // Verify light mode + custom FX reflected inside Quick-Use snippets
  await page.evaluate(`(() => {
    document.getElementById('try-mode').click();
    const fx = document.getElementById('try-fx');
    fx.value = 'ink-ripple';
    fx.dispatchEvent(new Event('change'));
  })()`);
  await page.waitFor(`new URL(document.getElementById('try-remix').href).hash !== ${JSON.stringify(baseRemixHash)}`);
  const snippetLightCustom = await page.evaluate(`(() => {
    document.getElementById('try-quick-use').click();
    const result = {
      cli: document.getElementById('try-code-cli').textContent,
      wc: document.getElementById('try-code-wc').textContent,
      ext: document.getElementById('try-code-ext').textContent,
      remixHash: new URL(document.getElementById('try-remix').href).hash,
    };
    document.getElementById('try-snippet-dialog').close();
    return result;
  })()`);
  // Chat-theme apply preserves --mode light, custom --typing-fx ink-ripple, and safe --dry-run preview.
  assert.equal(snippetLightCustom.cli, 'npx agent-bubbles apply tokyo-rain --mode light --typing-fx ink-ripple --dry-run');
  assert.equal(snippetLightCustom.wc, '<agent-bubbles-chat preset="tokyo-rain" mode="light" typing-fx="ink-ripple"></agent-bubbles-chat>');
  assert.equal(snippetLightCustom.ext, snippetLightCustom.remixHash);
  assert.equal((await decodeShareRecipe(snippetLightCustom.ext)).recipe.typingFx.effect, 'ink-ripple');

  // 4. Switching theme resets Typing FX override and updates AAA WCAG badge on cyber-neon
  await page.evaluate(`document.querySelector('[data-try-theme="cyber-neon"]').click()`);
  await page.waitFor(`document.documentElement?.dataset?.themeSlug === 'cyber-neon'`);
  const cyberState = await page.evaluate(`(() => {
    const b = document.getElementById('try-wcag');
    const fx = document.getElementById('try-fx');
    return {
      fxValue: fx.value,
      fxCustom: fx.dataset.fxCustom,
      typingAttr: document.getElementById('try-form').querySelector('[data-ab-typing]')?.dataset.abTyping,
      wcagDarkText: b.textContent,
      wcagDarkGrade: b.dataset.grade,
    };
  })()`);
  assert.equal(cyberState.fxValue, 'default');
  assert.equal(cyberState.fxCustom, 'false');
  assert.equal(cyberState.typingAttr, BUILTIN_PRESETS['cyber-neon'].typingFx.effect);
  assert.equal(cyberState.wcagDarkText, `${cyberNeonDarkAudit.grade} · ${cyberNeonDarkAudit.minRatio.toFixed(1)}:1`);
  assert.equal(cyberState.wcagDarkGrade, 'AAA');

  await page.evaluate(`document.getElementById('try-mode').click()`);
  assert.equal(
    await page.evaluate(`document.getElementById('try-wcag').textContent`),
    `${cyberNeonLightAudit.grade} · ${cyberNeonLightAudit.minRatio.toFixed(1)}:1`,
  );

  // Switch to ZH and check localized WCAG aria-label & Quick-Use labels
  await page.evaluate(`document.getElementById('try-lang').click()`);
  const zhCheck = await page.evaluate(`(() => ({
    wcagLabel: document.getElementById('try-wcag').getAttribute('aria-label'),
    quickUseLabel: document.getElementById('try-quick-use').textContent.trim(),
    tabCli: document.getElementById('try-tab-cli').textContent.trim(),
    tabWc: document.getElementById('try-tab-wc').textContent.trim(),
    tabExt: document.getElementById('try-tab-ext').textContent.trim(),
  }))()`);
  assert.match(zhCheck.wcagLabel, /WCAG 2\.1.*浅色模式/);
  assert.equal(zhCheck.quickUseLabel, '快速使用');
  assert.equal(zhCheck.tabCli, '命令行 CLI');
  assert.equal(zhCheck.tabWc, 'Web 组件');
  assert.equal(zhCheck.tabExt, '浏览器扩展');

  // 5. Gallery keyboard navigation ([ / ] and j / k) wraps cleanly and NEVER intercepts typing in #try-input or open dialogs
  await page.evaluate(`document.querySelector('[data-try-theme="harness-focus"]').click()`);
  await page.waitFor(`document.documentElement?.dataset?.themeSlug === 'harness-focus'`);
  assert.equal(THEME_PAGES[0].slug, 'harness-focus');
  const lastSlug = THEME_PAGES.at(-1).slug;
  const secondSlug = THEME_PAGES[1].slug;

  // Blur any focused control, then press '[' to wrap from first theme to last theme
  await page.evaluate(`(() => {
    document.activeElement?.blur?.();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '[', bubbles: true, cancelable: true }));
  })()`);
  await page.waitFor(`document.documentElement?.dataset?.themeSlug === ${JSON.stringify(lastSlug)}`);

  // Press ']' to wrap from last theme back to first theme
  await page.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true, cancelable: true }))`);
  await page.waitFor(`document.documentElement?.dataset?.themeSlug === 'harness-focus'`);

  // Press 'j' -> next theme, then 'k' -> previous theme (harness-focus)
  await page.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }))`);
  await page.waitFor(`document.documentElement?.dataset?.themeSlug === ${JSON.stringify(secondSlug)}`);
  await page.evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true, cancelable: true }))`);
  await page.waitFor(`document.documentElement?.dataset?.themeSlug === 'harness-focus'`);

  // Focus #try-input: pressing j, k, [, ] must NOT change the theme!
  const ignoredInInput = await page.evaluate(`(async () => {
    const input = document.getElementById('try-input');
    input.focus();
    for (const key of ['j', 'k', ']', '[']) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
    await new Promise(r => setTimeout(r, 80));
    return document.documentElement.dataset.themeSlug;
  })()`);
  assert.equal(ignoredInInput, 'harness-focus');

  // Open Quick-Use dialog: pressing j or ] must NOT change theme while modal is open!
  const ignoredInDialog = await page.evaluate(`(async () => {
    document.activeElement?.blur?.();
    document.getElementById('try-quick-use').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 80));
    const slug = document.documentElement.dataset.themeSlug;
    document.getElementById('try-snippet-dialog').close();
    return slug;
  })()`);
  assert.equal(ignoredInDialog, 'harness-focus');

  assert.deepEqual([...httpErrors, ...page.errors], []);
});

test('Upgraded Try page and Quick-Use dialog have zero horizontal overflow in EN and ZH across mobile, tablet, and desktop', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  const host = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await host.waitFor('document.body?.dataset?.ready === "true"');

  const matrix = await host.evaluate(`(async () => {
    const results = [];
    const targetPath = ${JSON.stringify(new URL(url + 'themes/tokyo-rain/').pathname)};
    for (const width of [320, 390, 768, 1280, 1440]) {
      for (const targetLang of ['en', 'zh']) {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;height:800px;border:0;width:' + width + 'px';
        const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
        frame.src = targetPath;
        document.body.append(frame);
        await loaded;
        for (let i = 0; i < 160 && frame.contentDocument?.body?.dataset?.ready !== 'true'; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        const doc = frame.contentDocument;
        if (doc?.body?.dataset?.ready !== 'true') {
          throw new Error('Timed out waiting for iframe ready at ' + width + 'px ' + targetLang);
        }
        if (doc.documentElement.lang !== targetLang) doc.getElementById('try-lang').click();
        const overflowBase = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;

        // Open Quick-Use dialog and check fit across all 3 tabs (including long #r= hash on Extension tab)
        doc.getElementById('try-quick-use').click();
        doc.getElementById('try-tab-ext').click();
        const dlgRect = doc.getElementById('try-snippet-dialog').getBoundingClientRect();
        const overflowDialog = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const wcagVisible = !doc.getElementById('try-wcag').hidden;
        doc.getElementById('try-snippet-dialog').close();

        results.push({
          width,
          lang: targetLang,
          overflowBase,
          overflowDialog,
          wcagVisible,
          dialogFits: dlgRect.width <= width && dlgRect.left >= -1 && dlgRect.right <= width + 1,
        });
        frame.remove();
      }
    }
    return results;
  })()`);

  for (const row of matrix) {
    assert.equal(row.wcagVisible, true, `WCAG badge hidden at ${row.width}px ${row.lang}`);
    assert.ok(row.overflowBase <= 1, `Base overflow at ${row.width}px ${row.lang}: +${row.overflowBase}px`);
    assert.ok(row.overflowDialog <= 1, `Snippet dialog overflow at ${row.width}px ${row.lang}: +${row.overflowDialog}px`);
    assert.equal(row.dialogFits, true, `Snippet dialog exceeded viewport at ${row.width}px ${row.lang}`);
  }
  assert.deepEqual([...httpErrors, ...host.errors], []);
});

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
  };
}

test('Try Side-by-Side Compare renders pure-DOM cards with live WCAG contrast pills, zero overflow in EN & ZH, and crisp forced-colors borders', browserRequired, async t => {
  // Confirm zero innerHTML in playground/try-compare.mjs
  const compareSrc = await readFile(resolve('playground/try-compare.mjs'), 'utf8');
  assert.doesNotMatch(compareSrc, /\.innerHTML\s*[+]?=/, 'playground/try-compare.mjs must use pure DOM APIs (zero innerHTML)');

  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  // Precompute expected WCAG contrast grades/ratios for Night voyage and Classic trio
  const loadAudit = async (slug, mode) => {
    const entry = THEME_PAGES.find(p => p.slug === slug);
    const recipe = entry.preset
      ? normalizeRecipe({ basePreset: entry.id })
      : JSON.parse(await readFile(resolve(`examples/recipes/${entry.id}.json`), 'utf8'));
    return auditRecipeContrast(recipe, { mode });
  };
  const expectedNight = await Promise.all([
    loadAudit('starship', 'dark'),
    loadAudit('tokyo-rain', 'dark'),
    loadAudit('whale-fall', 'dark'),
  ]);
  const expectedClassicDark = await Promise.all([
    loadAudit('starlight', 'dark'),
    loadAudit('sakura', 'dark'),
    loadAudit('frost', 'dark'),
  ]);

  const page = await openTestPage(t, url + 'themes/tokyo-rain/', { monitor: true });
  await page.waitFor('document.body?.dataset?.ready === "true"');
  const cdp = await connectCdp(t, page.debuggingPort, url);
  await cdp.setViewport(1280, 900, 2);

  await page.evaluate(`if (document.documentElement.lang !== 'en') document.getElementById('try-lang').click();`);
  await page.evaluate(`document.getElementById('try-compare').click();`);
  await page.waitFor('document.querySelectorAll("#try-comparison[open] .compare-card .compare-wcag").length === 3');

  const nightReport = await page.evaluate(`(() => {
    const dlg = document.getElementById('try-comparison');
    const cards = [...dlg.querySelectorAll('.compare-card')];
    return {
      collection: document.getElementById('try-collection').value,
      dialogOverflow: dlg.scrollWidth - dlg.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cards: cards.map(card => {
        const badge = card.querySelector('.compare-wcag');
        return {
          slug: card.querySelector('[data-compare-theme]').dataset.compareTheme,
          app: card.querySelector('.compare-title strong').textContent,
          wcagText: badge.textContent,
          grade: badge.dataset.grade,
          ok: badge.dataset.ok,
          ariaLabel: badge.getAttribute('aria-label'),
          codeText: card.querySelector('.compare-snippet code').textContent,
        };
      }),
    };
  })()`);

  assert.equal(nightReport.collection, 'night');
  assert.ok(nightReport.dialogOverflow <= 1, `Night compare dialog overflow: +${nightReport.dialogOverflow}px`);
  assert.ok(nightReport.pageOverflow <= 1, `Night compare page overflow: +${nightReport.pageOverflow}px`);
  assert.deepEqual(nightReport.cards.map(c => c.slug), ['starship', 'tokyo-rain', 'whale-fall']);
  assert.deepEqual(nightReport.cards.map(c => c.app), ['Antigravity', 'Codex Desktop', 'DSH Harness']);
  for (let i = 0; i < 3; i++) {
    const card = nightReport.cards[i];
    const audit = expectedNight[i];
    assert.equal(card.wcagText, `${audit.grade} · ${audit.minRatio.toFixed(1)}:1`);
    assert.equal(card.grade, audit.grade);
    assert.equal(card.ok, 'true');
    assert.match(card.ariaLabel, /WCAG 2\.1.*dark mode/i);
    assert.match(card.codeText, /chat\.setBackdrop/);
  }

  // Switch collection to classic and test live synced typing + message send
  await page.evaluate(`(() => {
    const sel = document.getElementById('try-collection');
    sel.value = 'classic';
    sel.dispatchEvent(new Event('change'));
  })()`);
  await page.waitFor('document.querySelectorAll("#try-comparison[open] [data-compare-theme=starlight]").length === 1 && document.querySelectorAll("#try-comparison[open] .compare-wcag").length === 3');

  const classicReport = await page.evaluate(`(() => {
    const dlg = document.getElementById('try-comparison');
    const inputs = [...dlg.querySelectorAll('[data-compare-input]')];
    inputs[0].textContent = 'Synced pure DOM check';
    inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    return {
      mirrored: inputs.map(el => el.textContent),
      wcagTexts: [...dlg.querySelectorAll('.compare-wcag')].map(b => b.textContent),
    };
  })()`);
  assert.deepEqual(classicReport.mirrored, ['Synced pure DOM check', 'Synced pure DOM check', 'Synced pure DOM check']);
  assert.deepEqual(
    classicReport.wcagTexts,
    expectedClassicDark.map(a => `${a.grade} · ${a.minRatio.toFixed(1)}:1`),
  );

  // Switch to ZH and verify localized WCAG labels + zero overflow at 1280px and 390px
  await page.evaluate(`(() => {
    document.getElementById('try-comparison').close();
    document.getElementById('try-lang').click();
    document.getElementById('try-compare').click();
  })()`);
  await page.waitFor('document.querySelectorAll("#try-comparison[open] .compare-card .compare-wcag").length === 3');

  const zhDesktop = await page.evaluate(`(() => {
    const dlg = document.getElementById('try-comparison');
    return {
      lang: document.documentElement.lang,
      dialogOverflow: dlg.scrollWidth - dlg.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      labels: [...dlg.querySelectorAll('.compare-wcag')].map(b => b.getAttribute('aria-label')),
    };
  })()`);
  assert.equal(zhDesktop.lang, 'zh');
  assert.ok(zhDesktop.dialogOverflow <= 1, `ZH desktop compare dialog overflow: +${zhDesktop.dialogOverflow}px`);
  assert.ok(zhDesktop.pageOverflow <= 1, `ZH desktop compare page overflow: +${zhDesktop.pageOverflow}px`);
  for (const label of zhDesktop.labels) {
    assert.match(label, /WCAG 2\.1.*深色模式/);
  }

  await cdp.setViewport(390, 844, 2);
  const zhMobile = await page.evaluate(`(() => {
    const dlg = document.getElementById('try-comparison');
    return {
      dialogOverflow: dlg.scrollWidth - dlg.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      tabsVisible: getComputedStyle(dlg.querySelector('.compare-tabs')).display !== 'none',
    };
  })()`);
  assert.ok(zhMobile.dialogOverflow <= 1, `ZH mobile compare dialog overflow: +${zhMobile.dialogOverflow}px`);
  assert.ok(zhMobile.pageOverflow <= 1, `ZH mobile compare page overflow: +${zhMobile.pageOverflow}px`);
  assert.equal(zhMobile.tabsVisible, true);

  // Emulate forced-colors: active at desktop viewport and verify crisp high-contrast borders
  await cdp.setViewport(1280, 900, 2);
  await cdp.setEmulatedMedia([
    { name: 'forced-colors', value: 'active' },
    { name: 'prefers-color-scheme', value: 'dark' },
  ]);

  const hcReport = await page.evaluate(`(() => {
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
    const dlg = document.getElementById('try-comparison');
    const card = dlg.querySelector('.compare-card');
    const badge = dlg.querySelector('.compare-wcag');
    const snippet = dlg.querySelector('.compare-snippet');
    const select = document.getElementById('try-collection');
    const sendBtn = dlg.querySelector('.compare-controls button');
    return {
      forcedMatches: matchMedia('(forced-colors: active)').matches,
      dialogOverflow: dlg.scrollWidth - dlg.clientWidth,
      dialogBorder: bw(dlg),
      cardBorder: bw(card),
      badgeBorder: bw(badge),
      badgeFca: getComputedStyle(badge).forcedColorAdjust,
      snippetBorder: bw(snippet),
      selectBorder: bw(select),
      sendBtnBorder: bw(sendBtn),
    };
  })()`);

  assert.equal(hcReport.forcedMatches, true);
  assert.ok(hcReport.dialogOverflow <= 1, `Forced-colors compare dialog overflow: +${hcReport.dialogOverflow}px`);
  assert.ok(hcReport.dialogBorder >= 2, `Expected >= 2px forced-colors dialog border, got ${hcReport.dialogBorder}`);
  assert.ok(hcReport.cardBorder >= 1, `Expected >= 1px forced-colors card border, got ${hcReport.cardBorder}`);
  assert.ok(hcReport.badgeBorder >= 1, `Expected >= 1px forced-colors WCAG badge border, got ${hcReport.badgeBorder}`);
  assert.equal(hcReport.badgeFca, 'auto', 'WCAG badge must NOT disable forced-color-adjust');
  assert.ok(hcReport.snippetBorder >= 1, `Expected >= 1px forced-colors snippet border, got ${hcReport.snippetBorder}`);
  assert.ok(hcReport.selectBorder >= 1, `Expected >= 1px forced-colors select border, got ${hcReport.selectBorder}`);
  assert.ok(hcReport.sendBtnBorder >= 1, `Expected >= 1px forced-colors send button border, got ${hcReport.sendBtnBorder}`);

  assert.deepEqual([...httpErrors, ...page.errors], []);
});

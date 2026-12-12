import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import test from 'node:test';

import { buildStudio } from '../scripts/build-studio.mjs';
import { studioCsp } from '../bin/studio-pages.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { createChatElementStyles } from '../src/web-component.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const DEFAULT_ARIA_LABEL = 'Agent Bubbles chat';

const OWNED_CSS_FILES = [
  'playground/market.css',
  'playground/market-compare.css',
  'playground/dual-preview.css',
  'playground/theme-mixer.css',
  'playground/shortcuts-help.css',
  'playground/setup.css',
  'playground/command-palette.css',
  'playground/vision-sim.css',
];

const ALLOWED_FORCED_COLOR_ADJUST_SELECTORS = new Set([
  '.classics-swatches i',
  '.ab-cmp-pill-dot',
  '.ab-cmp-swatch',
  '#mixer-dialog .mx-theme-swatch',
  '#mixer-dialog .mx-theme-swatch::before',
  '#mixer-dialog .mx-theme-swatch::after',
  '#mixer-dialog .mx-swatch-dot',
  '#mixer-dialog .mx-hex-swatch',
  '.ab-cmdk-swatch',
  '.ab-cmdk-swatch::before',
  '.ab-cmdk-swatch::after',
  '.vision-swatch',
]);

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

const WEB_COMPONENT_TEST_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${studioCsp}">
  <title>Web Component High-Contrast &amp; Keyboard A11y Fixture</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/agent-bubbles/playground/theme.css">
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px; font: 15px/1.5 system-ui, sans-serif; background: #141624; color: #eef0f8; }
    main { max-width: 760px; margin: 0 auto; display: grid; gap: 16px; }
    agent-bubbles-chat#wc-chat { display: grid; gap: 16px; padding: 20px; border-radius: 16px; min-height: 360px; }
    .wc-transcript { display: grid; gap: 12px; align-content: start; }
    .wc-composer { display: flex; gap: 8px; padding: 10px 12px; border-radius: 12px; }
    .wc-composer input { flex: 1; min-width: 0; font: inherit; color: inherit; background: transparent; border: 0; }
  </style>
  <script type="module" src="/agent-bubbles/src/web-component.mjs"></script>
</head>
<body>
  <header>
    <h1>Agent Bubbles Web Component A11y Fixture</h1>
    <button type="button" id="wc-theme-toggle">Switch Theme</button>
  </header>
  <main>
    <agent-bubbles-chat id="wc-chat" theme="tokyo-rain" mode="dark" typing-fx="neon-pulse" mascot="builtin-svg">
      <div class="wc-transcript">
        <div data-ab-role="user">How does forced-colors mode look inside &lt;agent-bubbles-chat&gt;?</div>
        <article data-ab-role="assistant" data-ab-live-turn="true">
          <p>Borders, semantic region landmarks, and focus-visible rings stay unmistakable.</p>
        </article>
      </div>
      <form class="wc-composer" data-ab-role="composer">
        <input id="wc-input" type="text" aria-label="Chat message" placeholder="Type a message">
        <button id="wc-send" type="submit">Send</button>
      </form>
    </agent-bubbles-chat>
  </main>
</body>
</html>
`;

async function tempDir(t, prefix = 'ab-hc-a11y-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function serveOnlineStudioWithWcFixture(t, out, prefix = '/agent-bubbles/') {
  const httpErrors = [];
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname;
      if (path === `${prefix}wc-a11y-fixture.html`) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(WEB_COMPONENT_TEST_HTML);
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
    async pressKey(key, code, windowsVirtualKeyCode, modifiers = 0) {
      await send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key,
        code,
        windowsVirtualKeyCode,
        nativeVirtualKeyCode: windowsVirtualKeyCode,
        modifiers,
      });
      await send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key,
        code,
        windowsVirtualKeyCode,
        nativeVirtualKeyCode: windowsVirtualKeyCode,
        modifiers,
      });
    },
    pressTab(shift = false) {
      return this.pressKey('Tab', 'Tab', 9, shift ? 8 : 0);
    },
    pressEscape() {
      return this.pressKey('Escape', 'Escape', 27, 0);
    },
    async navigate(url) {
      await send('Page.enable');
      await send('Page.navigate', { url });
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Static CSS & Web Component Accessibility Contract Audit
// ---------------------------------------------------------------------------

test('all 8 owned CSS modules implement forced-colors, prefers-contrast, focus-visible, reduced-motion, and selective swatch-only forced-color-adjust', async () => {
  for (const rel of OWNED_CSS_FILES) {
    const css = await readFile(resolve(rel), 'utf8');
    assert.match(css, /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/, `${rel} missing @media (forced-colors: active)`);
    assert.match(css, /@media\s*\(\s*prefers-contrast\s*:\s*more\s*\)/, `${rel} missing @media (prefers-contrast: more)`);
    assert.match(css, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/, `${rel} missing @media (prefers-reduced-motion: reduce)`);
    assert.match(css, /:focus-visible\b/, `${rel} missing :focus-visible outline rule`);
    assert.match(css, /\bCanvas\b/, `${rel} forced-colors should use Canvas system color`);
    assert.match(css, /\bCanvasText\b/, `${rel} forced-colors should use CanvasText system color`);
    assert.match(css, /\bButtonText\b/, `${rel} forced-colors should use ButtonText system color`);
    assert.match(css, /\bHighlight\b/, `${rel} forced-colors should use Highlight system color`);

    // Verify forced-color-adjust: none appears ONLY on genuine color preview swatch selectors.
    const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
    let match;
    while ((match = ruleRe.exec(css))) {
      const selectorList = match[1].trim();
      const body = match[2];
      if (!/forced-color-adjust\s*:\s*none/i.test(body)) continue;
      for (const sel of selectorList.split(',').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
        assert.ok(
          ALLOWED_FORCED_COLOR_ADJUST_SELECTORS.has(sel),
          `${rel}: forced-color-adjust: none must ONLY target color swatches, found unexpected selector "${sel}"`,
        );
      }
    }
  }

  // Static audit of src/web-component.mjs Shadow DOM & host accessibility rules + zero unsafe sinks
  const wcSrc = await readFile(resolve('src/web-component.mjs'), 'utf8');
  assert.doesNotMatch(wcSrc, /from\s+['"]node:|import\s*\(\s*['"]node:/, 'src/web-component.mjs must have zero node:* imports');
  assert.doesNotMatch(wcSrc, /\.innerHTML\s*[+]?=|\.outerHTML\s*[+]?=|\.insertAdjacentHTML\s*\(|\beval\s*\(|\bnew\s+Function\s*\(/, 'src/web-component.mjs must have zero unsafe HTML/eval sinks');

  assert.match(wcSrc, /DEFAULT_ARIA_LABEL\s*=\s*'Agent Bubbles chat'/);
  assert.match(wcSrc, /function\s+createChatShadowStyles\s*\(\)/);
  assert.match(wcSrc, /role',\s*'region'/);
  assert.match(wcSrc, /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/);
  assert.match(wcSrc, /@media\s*\(\s*prefers-contrast\s*:\s*more\s*\)/);
  assert.match(wcSrc, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
  assert.match(wcSrc, /:focus-visible\b/);

  const hostCss = createChatElementStyles();
  assert.match(hostCss, /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/);
  assert.match(hostCss, /@media\s*\(\s*prefers-contrast\s*:\s*more\s*\)/);
  assert.match(hostCss, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
  assert.match(hostCss, /\bCanvasText\b/);
  assert.match(hostCss, /\bHighlight\b/);
});

// ---------------------------------------------------------------------------
// 2. Real Chromium CDP Emulation: forced-colors: active across Studio, Market, Try & <agent-bubbles-chat>
// ---------------------------------------------------------------------------

test('Chromium forced-colors: active keeps borders, dialogs, active controls, and color swatches visible with zero errors or overflow across Studio, Market, Try, and <agent-bubbles-chat>', browserRequired, async t => {
  const out = await tempDir(t, 'ab-hc-studio-');
  await buildStudio({ out, shareBase: '' });
  const { base, httpErrors } = await serveOnlineStudioWithWcFixture(t, out, '/agent-bubbles/');

  const page = await openTestPage(t, base, { monitor: true });
  const cdp = await connectCdp(t, page.debuggingPort, base);
  await cdp.setViewport(1280, 900, 2);
  await cdp.setEmulatedMedia([
    { name: 'forced-colors', value: 'active' },
    { name: 'prefers-color-scheme', value: 'dark' },
  ]);

  // --- A. Studio under forced-colors: active ---
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.getElementById("toggle-dual-preview")');
  const studioReport = await page.evaluate(`(async () => {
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
    const forcedMatches = matchMedia('(forced-colors: active)').matches;

    // 1. Dual Preview + Vision Simulator
    document.getElementById('toggle-dual-preview').click();
    for (let i = 0; i < 80 && !document.getElementById('dual-chat')?.dataset.abMode; i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const visionSelect = document.getElementById('vision-mode');
    visionSelect.value = 'deuteranopia';
    visionSelect.dispatchEvent(new Event('change', { bubbles: true }));

    const dualToggleBorder = bw(document.getElementById('toggle-dual-preview'));
    const dualPaneBorder = bw(document.getElementById('dual-preview-pane'));
    const dualBarBorder = bw(document.querySelector('#dual-preview-pane .dual-pane-bar'));
    const primaryBarBorder = bw(document.getElementById('primary-pane-bar'));
    const visionSelectBorder = bw(visionSelect);
    const visionPillBorder = bw(document.getElementById('vision-pill'));
    const visionSwatch = document.querySelector('#vision-pill .vision-swatch');
    const visionSwatchFca = visionSwatch ? getComputedStyle(visionSwatch).forcedColorAdjust : null;
    const visionSwatchBorder = bw(visionSwatch);
    const visionPillFca = getComputedStyle(document.getElementById('vision-pill')).forcedColorAdjust;
    const dualOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;

    // 2. Theme Mixer Modal
    document.getElementById('open-mixer').click();
    for (let i = 0; i < 60 && !document.getElementById('mixer-dialog')?.open; i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const mixerDialog = document.getElementById('mixer-dialog');
    const mixerDialogBorder = bw(mixerDialog);
    const mixerActiveTab = mixerDialog.querySelector('.mx-tab[aria-selected="true"]');
    const mixerActiveTabBorder = bw(mixerActiveTab);
    const mixerActiveTabColor = getComputedStyle(mixerActiveTab).color;
    const mixerActiveTabBg = getComputedStyle(mixerActiveTab).backgroundColor;
    const mixerSwatch = mixerDialog.querySelector('.mx-theme-swatch');
    const mixerSwatchFca = mixerSwatch ? getComputedStyle(mixerSwatch).forcedColorAdjust : null;
    const mixerDot = mixerDialog.querySelector('.mx-swatch-dot');
    const mixerDotFca = mixerDot ? getComputedStyle(mixerDot).forcedColorAdjust : null;
    mixerDialog.querySelector('.mx-close').click();

    // 3. Shortcuts Help Modal
    document.getElementById('open-shortcuts').click();
    for (let i = 0; i < 60 && !document.getElementById('shortcuts-dialog')?.open; i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const shortcutsDialog = document.getElementById('shortcuts-dialog');
    const shortcutsDialogBorder = bw(shortcutsDialog);
    const shortcutsKbdBorder = bw(shortcutsDialog.querySelector('.ab-sh-kbd'));
    const shortcutsSectionBorder = bw(shortcutsDialog.querySelector('.ab-sh-section'));
    shortcutsDialog.querySelector('.ab-sh-close').click();

    // 4. Desktop Setup Modal
    document.getElementById('desktop-setup').click();
    for (let i = 0; i < 60 && !document.getElementById('ab-setup')?.open; i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const setupDialog = document.getElementById('ab-setup');
    const setupDialogBorder = bw(setupDialog);
    const setupBtnBorder = bw(setupDialog.querySelector('button'));
    setupDialog.close();

    // 5. Command Palette (⌘K)
    document.getElementById('cmdk-trigger').click();
    for (let i = 0; i < 60 && !document.querySelector('dialog.ab-cmdk-dialog[open]'); i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const cmdkDialog = document.querySelector('dialog.ab-cmdk-dialog[open]');
    const cmdkPanelBorder = bw(cmdkDialog.querySelector('.ab-cmdk-panel'));
    const cmdkSelected = cmdkDialog.querySelector('.ab-cmdk-item[aria-selected="true"]');
    const cmdkSelectedEdge = Math.max(bw(cmdkSelected), parseFloat(getComputedStyle(cmdkSelected).outlineWidth) || 0);
    const cmdkSwatch = cmdkDialog.querySelector('.ab-cmdk-swatch');
    const cmdkSwatchFca = cmdkSwatch ? getComputedStyle(cmdkSwatch).forcedColorAdjust : null;
    const cmdkTriggerKbdBorder = bw(document.querySelector('#cmdk-trigger .ab-cmdk-kbd'));
    cmdkDialog.close();

    return {
      forcedMatches,
      dualOverflow,
      dualToggleBorder,
      dualPaneBorder,
      dualBarBorder,
      primaryBarBorder,
      visionSelectBorder,
      visionPillBorder,
      visionPillFca,
      visionSwatchFca,
      visionSwatchBorder,
      mixerDialogBorder,
      mixerActiveTabBorder,
      mixerActiveTabColor,
      mixerActiveTabBg,
      mixerSwatchFca,
      mixerDotFca,
      shortcutsDialogBorder,
      shortcutsKbdBorder,
      shortcutsSectionBorder,
      setupDialogBorder,
      setupBtnBorder,
      cmdkPanelBorder,
      cmdkSelectedEdge,
      cmdkSwatchFca,
      cmdkTriggerKbdBorder,
    };
  })()`);

  assert.equal(studioReport.forcedMatches, true);
  assert.ok(studioReport.dualOverflow <= 1, `Studio forced-colors overflow: ${studioReport.dualOverflow}`);
  assert.ok(studioReport.dualToggleBorder >= 1);
  assert.ok(studioReport.dualPaneBorder >= 1);
  assert.ok(studioReport.dualBarBorder >= 1);
  assert.ok(studioReport.primaryBarBorder >= 1);
  assert.ok(studioReport.visionSelectBorder >= 1);
  assert.ok(studioReport.visionPillBorder >= 1);
  assert.equal(studioReport.visionPillFca, 'auto');
  assert.equal(studioReport.visionSwatchFca, 'none');
  assert.ok(studioReport.visionSwatchBorder >= 1);
  assert.ok(studioReport.mixerDialogBorder >= 2);
  assert.ok(studioReport.mixerActiveTabBorder >= 2);
  assert.notEqual(studioReport.mixerActiveTabColor, studioReport.mixerActiveTabBg);
  assert.notEqual(studioReport.mixerActiveTabColor, 'rgb(0, 0, 0)', 'Active tab text must remain legible on dark forced-colors backplate');
  assert.equal(studioReport.mixerSwatchFca, 'none');
  assert.equal(studioReport.mixerDotFca, 'none');
  assert.ok(studioReport.shortcutsDialogBorder >= 2);
  assert.ok(studioReport.shortcutsKbdBorder >= 1);
  assert.ok(studioReport.shortcutsSectionBorder >= 1);
  assert.ok(studioReport.setupDialogBorder >= 2);
  assert.ok(studioReport.setupBtnBorder >= 1);
  assert.ok(studioReport.cmdkPanelBorder >= 2);
  assert.ok(studioReport.cmdkSelectedEdge >= 1);
  assert.equal(studioReport.cmdkSwatchFca, 'none');
  assert.ok(studioReport.cmdkTriggerKbdBorder >= 1);

  // --- B. Market + Compare Arena under forced-colors: active ---
  await cdp.navigate(`${base}market/`);
  await page.waitFor('document.querySelectorAll("#market-grid article").length === ' + THEME_PAGES.length);
  const marketReport = await page.evaluate(`(async () => {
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
    const forcedMatches = matchMedia('(forced-colors: active)').matches;
    const marketOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const cardBorder = bw(document.querySelector('#market-grid .preview'));
    const navPillBorder = bw(document.querySelector('#market-style button'));
    const searchBorder = bw(document.querySelector('.search'));
    const submitBtn = document.getElementById('market-submit');
    const submitBorder = bw(submitBtn);
    const submitColor = getComputedStyle(submitBtn).color;
    const submitBg = getComputedStyle(submitBtn).backgroundColor;

    // Activate Developer Classics pill to inspect classics banner + swatch forced-color-adjust
    document.querySelector('#market-style .pill-classics').click();
    const classicsBannerBorder = bw(document.getElementById('market-classics-banner'));
    const classicsSwatch = document.querySelector('#market-classics-swatches i');
    const classicsSwatchFca = classicsSwatch ? getComputedStyle(classicsSwatch).forcedColorAdjust : null;

    // Select 2 themes into Compare Dock and open Compare Arena modal
    const toggles = [...document.querySelectorAll('#market-grid [data-compare-toggle]')];
    toggles[0].click();
    toggles[1].click();
    const dock = document.getElementById('market-compare-bar');
    const dockBorder = bw(dock);
    const pillDot = dock.querySelector('.ab-cmp-pill-dot');
    const pillDotFca = pillDot ? getComputedStyle(pillDot).forcedColorAdjust : null;

    document.getElementById('market-compare-open').click();
    for (let i = 0; i < 80 && document.querySelectorAll('#market-compare-columns .ab-cmp-col').length < 2; i++) {
      await new Promise(r => setTimeout(r, 25));
    }
    const compareDialog = document.getElementById('market-compare-dialog');
    const compareDialogBorder = bw(compareDialog);
    const compareColBorder = bw(compareDialog.querySelector('.ab-cmp-col'));
    const compareModeBtnBorder = bw(compareDialog.querySelector('.ab-cmp-mode-btn[aria-pressed="true"]'));
    const compareSwatch = compareDialog.querySelector('.ab-cmp-swatch');
    const compareSwatchFca = compareSwatch ? getComputedStyle(compareSwatch).forcedColorAdjust : null;
    const compareOverflow = compareDialog.scrollWidth - compareDialog.clientWidth;
    document.getElementById('market-compare-close').click();

    return {
      forcedMatches,
      marketOverflow,
      cardBorder,
      navPillBorder,
      searchBorder,
      submitBorder,
      submitColor,
      submitBg,
      classicsBannerBorder,
      classicsSwatchFca,
      dockBorder,
      pillDotFca,
      compareDialogBorder,
      compareColBorder,
      compareModeBtnBorder,
      compareSwatchFca,
      compareOverflow,
    };
  })()`);

  assert.equal(marketReport.forcedMatches, true);
  assert.ok(marketReport.marketOverflow <= 1, `Market forced-colors overflow: ${marketReport.marketOverflow}`);
  assert.ok(marketReport.cardBorder >= 1);
  assert.ok(marketReport.navPillBorder >= 1);
  assert.ok(marketReport.searchBorder >= 1);
  assert.ok(marketReport.submitBorder >= 2);
  assert.notEqual(marketReport.submitColor, marketReport.submitBg);
  assert.notEqual(marketReport.submitColor, 'rgb(0, 0, 0)', 'Primary button text must remain legible on dark forced-colors backplate');
  assert.ok(marketReport.classicsBannerBorder >= 1);
  assert.equal(marketReport.classicsSwatchFca, 'none');
  assert.ok(marketReport.dockBorder >= 2);
  assert.equal(marketReport.pillDotFca, 'none');
  assert.ok(marketReport.compareDialogBorder >= 2);
  assert.ok(marketReport.compareColBorder >= 1);
  assert.ok(marketReport.compareModeBtnBorder >= 1);
  assert.equal(marketReport.compareSwatchFca, 'none');
  assert.ok(marketReport.compareOverflow <= 1, `Compare dialog overflow: ${marketReport.compareOverflow}`);

  // --- C. Try Page under forced-colors: active ---
  await cdp.navigate(`${base}themes/tokyo-rain/`);
  await page.waitFor('document.getElementById("try-chat")?.getAttribute("data-ab-runtime") === "mounted"');
  const tryReport = await page.evaluate(`(async () => {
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
    const forcedMatches = matchMedia('(forced-colors: active)').matches;
    const tryOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const cmdkBtnBorder = bw(document.getElementById('try-cmdk'));
    const cmdkKbdBorder = bw(document.querySelector('#try-cmdk .ab-cmdk-kbd'));
    document.getElementById('try-install').click();
    for (let i = 0; i < 60 && !document.getElementById('ab-setup')?.open; i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const setupBorder = bw(document.getElementById('ab-setup'));
    document.getElementById('ab-setup')?.close();
    return { forcedMatches, tryOverflow, cmdkBtnBorder, cmdkKbdBorder, setupBorder };
  })()`);

  assert.equal(tryReport.forcedMatches, true);
  assert.ok(tryReport.tryOverflow <= 1, `Try forced-colors overflow: ${tryReport.tryOverflow}`);
  assert.ok(tryReport.cmdkBtnBorder >= 1);
  assert.ok(tryReport.cmdkKbdBorder >= 1);
  assert.ok(tryReport.setupBorder >= 2);

  // --- D. Live <agent-bubbles-chat> Web Component under forced-colors: active ---
  await cdp.navigate(`${base}wc-a11y-fixture.html`);
  await page.waitFor('document.getElementById("wc-chat")?.getAttribute("data-ab-runtime") === "mounted"');
  const wcReport = await page.evaluate(`(() => {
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
    const chat = document.getElementById('wc-chat');
    const region = chat.shadowRoot?.querySelector('[role="region"]');
    const backdrop = chat.querySelector('[data-ab-managed="true"][data-ab-layer="backdrop"]');
    return {
      forcedMatches: matchMedia('(forced-colors: active)').matches,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      hasShadowRoot: Boolean(chat.shadowRoot),
      regionRole: region?.getAttribute('role') || null,
      regionLabel: region?.getAttribute('aria-label') || null,
      hostBorder: bw(chat),
      userBubbleBorder: bw(chat.querySelector('[data-ab-role="user"]')),
      assistantBubbleBorder: bw(chat.querySelector('[data-ab-role="assistant"]')),
      composerBorder: bw(chat.querySelector('[data-ab-role="composer"]')),
      backdropDisplay: backdrop ? getComputedStyle(backdrop).display : 'none',
    };
  })()`);

  assert.equal(wcReport.forcedMatches, true);
  assert.ok(wcReport.overflow <= 1, `Web component forced-colors overflow: ${wcReport.overflow}`);
  assert.equal(wcReport.hasShadowRoot, true);
  assert.equal(wcReport.regionRole, 'region');
  assert.equal(wcReport.regionLabel, DEFAULT_ARIA_LABEL);
  assert.ok(wcReport.hostBorder >= 1);
  assert.ok(wcReport.userBubbleBorder >= 1);
  assert.ok(wcReport.assistantBubbleBorder >= 1);
  assert.ok(wcReport.composerBorder >= 1);
  assert.equal(wcReport.backdropDisplay, 'none');

  assert.deepEqual([...page.errors, ...httpErrors], []);
});

// ---------------------------------------------------------------------------
// 3. Real Chromium CDP Emulation: prefers-contrast: more & prefers-reduced-motion: reduce
// ---------------------------------------------------------------------------

test('Chromium prefers-contrast: more and prefers-reduced-motion: reduce collapse animations/transitions and harden <agent-bubbles-chat> Shadow DOM ARIA', browserRequired, async t => {
  const out = await tempDir(t, 'ab-contrast-motion-');
  await buildStudio({ out, shareBase: '' });
  const { base, httpErrors } = await serveOnlineStudioWithWcFixture(t, out, '/agent-bubbles/');

  const page = await openTestPage(t, base, { monitor: true });
  const cdp = await connectCdp(t, page.debuggingPort, base);
  await cdp.setViewport(1280, 900, 2);
  await cdp.setEmulatedMedia([
    { name: 'prefers-contrast', value: 'more' },
    { name: 'prefers-reduced-motion', value: 'reduce' },
  ]);

  // --- A. Studio under prefers-contrast: more + prefers-reduced-motion: reduce ---
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.getElementById("toggle-dual-preview")');
  const studioMotion = await page.evaluate(`(async () => {
    const style = el => getComputedStyle(el);
    const dualBtn = document.getElementById('toggle-dual-preview');
    const visionSel = document.getElementById('vision-mode');
    const cmdkBtn = document.getElementById('cmdk-trigger');
    const shortcutsBtn = document.getElementById('open-shortcuts');

    document.getElementById('open-mixer').click();
    for (let i = 0; i < 60 && !document.getElementById('mixer-dialog')?.open; i++) await new Promise(r => setTimeout(r, 20));
    const mixerDialog = document.getElementById('mixer-dialog');
    const mixerShellAnim = style(mixerDialog.querySelector('.mx-shell')).animationName;
    const mixerDialogBorder = parseFloat(style(mixerDialog).borderTopWidth) || 0;
    mixerDialog.querySelector('.mx-close').click();

    shortcutsBtn.click();
    for (let i = 0; i < 60 && !document.getElementById('shortcuts-dialog')?.open; i++) await new Promise(r => setTimeout(r, 20));
    const shortcutsDialog = document.getElementById('shortcuts-dialog');
    const shortcutsShellAnim = style(shortcutsDialog.querySelector('.ab-sh-shell')).animationName;
    const shortcutsDialogBorder = parseFloat(style(shortcutsDialog).borderTopWidth) || 0;
    shortcutsDialog.querySelector('.ab-sh-close').click();

    cmdkBtn.click();
    for (let i = 0; i < 60 && !document.querySelector('dialog.ab-cmdk-dialog[open]'); i++) await new Promise(r => setTimeout(r, 20));
    const cmdkDialog = document.querySelector('dialog.ab-cmdk-dialog[open]');
    const cmdkPanel = cmdkDialog.querySelector('.ab-cmdk-panel');
    const cmdkPanelAnim = style(cmdkPanel).animationName;
    const cmdkPanelBorder = parseFloat(style(cmdkPanel).borderTopWidth) || 0;
    cmdkDialog.close();

    return {
      contrastMore: matchMedia('(prefers-contrast: more)').matches,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dualTransition: style(dualBtn).transitionDuration,
      visionTransition: style(visionSel).transitionDuration,
      cmdkTransition: style(cmdkBtn).transitionDuration,
      shortcutsTransition: style(shortcutsBtn).transitionDuration,
      mixerShellAnim,
      mixerDialogBorder,
      shortcutsShellAnim,
      shortcutsDialogBorder,
      cmdkPanelAnim,
      cmdkPanelBorder,
    };
  })()`);

  assert.equal(studioMotion.contrastMore, true);
  assert.equal(studioMotion.reducedMotion, true);
  assert.ok(studioMotion.overflow <= 1);
  assert.equal(studioMotion.dualTransition, '0s');
  assert.equal(studioMotion.visionTransition, '0s');
  assert.equal(studioMotion.cmdkTransition, '0s');
  assert.equal(studioMotion.shortcutsTransition, '0s');
  assert.equal(studioMotion.mixerShellAnim, 'none');
  assert.ok(studioMotion.mixerDialogBorder >= 2);
  assert.equal(studioMotion.shortcutsShellAnim, 'none');
  assert.ok(studioMotion.shortcutsDialogBorder >= 2);
  assert.equal(studioMotion.cmdkPanelAnim, 'none');
  assert.ok(studioMotion.cmdkPanelBorder >= 2);

  // --- B. Market under prefers-contrast: more + prefers-reduced-motion: reduce ---
  await cdp.navigate(`${base}market/`);
  await page.waitFor('document.querySelectorAll("#market-grid article").length === ' + THEME_PAGES.length);
  const marketMotion = await page.evaluate(`(() => {
    const preview = document.querySelector('#market-grid .preview');
    const action = preview.querySelector('.action');
    const toggles = [...document.querySelectorAll('#market-grid [data-compare-toggle]')];
    toggles[0].click();
    toggles[1].click();
    const dock = document.getElementById('market-compare-bar');
    return {
      contrastMore: matchMedia('(prefers-contrast: more)').matches,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      previewTransition: getComputedStyle(preview).transitionDuration,
      actionTransition: getComputedStyle(action).transitionDuration,
      dockAnimation: getComputedStyle(dock).animationName,
      dockBorder: parseFloat(getComputedStyle(dock).borderTopWidth) || 0,
    };
  })()`);

  assert.equal(marketMotion.contrastMore, true);
  assert.equal(marketMotion.reducedMotion, true);
  assert.ok(marketMotion.overflow <= 1);
  assert.equal(marketMotion.previewTransition, '0s');
  assert.equal(marketMotion.actionTransition, '0s');
  assert.equal(marketMotion.dockAnimation, 'none');
  assert.ok(marketMotion.dockBorder >= 2);

  // --- C. <agent-bubbles-chat> Shadow DOM CSS, ARIA role="region", customizable aria-label, and reduced-motion ---
  await cdp.navigate(`${base}wc-a11y-fixture.html`);
  await page.waitFor('document.getElementById("wc-chat")?.getAttribute("data-ab-runtime") === "mounted"');
  const wcA11y = await page.evaluate(`(() => {
    const chat = document.getElementById('wc-chat');
    const shadow = chat.shadowRoot;
    const styleText = shadow?.querySelector('style[data-ab-shadow-styles="true"]')?.textContent || '';
    const sheetCount = shadow?.styleSheets?.length || 0;
    const region = shadow?.querySelector('[role="region"]');
    const defaultLabel = region?.getAttribute('aria-label') || null;
    const defaultProp = chat.label;

    // Customize via label attribute
    chat.setAttribute('label', 'Engineering assistant chat');
    const afterLabelAttr = region?.getAttribute('aria-label') || null;

    // Customize via aria-label attribute (takes precedence over label)
    chat.setAttribute('aria-label', 'Production support conversation');
    const afterAriaAttr = region?.getAttribute('aria-label') || null;

    // Removing both falls back to default accessible name
    chat.removeAttribute('aria-label');
    chat.removeAttribute('label');
    const afterReset = region?.getAttribute('aria-label') || null;

    // Programmatic label setter
    chat.label = 'Design review thread';
    const afterPropSet = region?.getAttribute('aria-label') || null;

    const hostStyle = getComputedStyle(chat);
    const regionStyle = getComputedStyle(region);
    const rect = region.getBoundingClientRect();

    return {
      contrastMore: matchMedia('(prefers-contrast: more)').matches,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      sheetCount,
      hasReducedMotionRule: /@media\\s*\\(\\s*prefers-reduced-motion\\s*:\\s*reduce\\s*\\)/.test(styleText),
      hasForcedColorsRule: /@media\\s*\\(\\s*forced-colors\\s*:\\s*active\\s*\\)/.test(styleText),
      hasPrefersContrastRule: /@media\\s*\\(\\s*prefers-contrast\\s*:\\s*more\\s*\\)/.test(styleText),
      hasFocusVisibleRule: /:focus-visible\\b/.test(styleText),
      regionRole: region?.getAttribute('role') || null,
      defaultLabel,
      defaultProp,
      afterLabelAttr,
      afterAriaAttr,
      afterReset,
      afterPropSet,
      effectsPaused: chat.getAttribute('data-ab-effects-paused'),
      hostTransition: hostStyle.transitionDuration,
      regionAnimation: regionStyle.animationName,
      hostOutlineWidth: parseFloat(hostStyle.outlineWidth) || 0,
      regionWidth: rect.width,
      regionHeight: rect.height,
    };
  })()`);

  assert.equal(wcA11y.contrastMore, true);
  assert.equal(wcA11y.reducedMotion, true);
  assert.ok(wcA11y.sheetCount >= 1);
  assert.equal(wcA11y.hasReducedMotionRule, true);
  assert.equal(wcA11y.hasForcedColorsRule, true);
  assert.equal(wcA11y.hasPrefersContrastRule, true);
  assert.equal(wcA11y.hasFocusVisibleRule, true);
  assert.equal(wcA11y.regionRole, 'region');
  assert.equal(wcA11y.defaultLabel, DEFAULT_ARIA_LABEL);
  assert.equal(wcA11y.defaultProp, DEFAULT_ARIA_LABEL);
  assert.equal(wcA11y.afterLabelAttr, 'Engineering assistant chat');
  assert.equal(wcA11y.afterAriaAttr, 'Production support conversation');
  assert.equal(wcA11y.afterReset, DEFAULT_ARIA_LABEL);
  assert.equal(wcA11y.afterPropSet, 'Design review thread');
  assert.equal(wcA11y.effectsPaused, 'true');
  assert.equal(wcA11y.hostTransition, '0s');
  assert.equal(wcA11y.regionAnimation, 'none');
  assert.ok(wcA11y.hostOutlineWidth >= 1, 'prefers-contrast: more should render a crisp outline on <agent-bubbles-chat>');
  assert.ok(wcA11y.regionWidth > 200 && wcA11y.regionHeight > 200, 'Shadow region must preserve real rendered box geometry');

  assert.deepEqual([...page.errors, ...httpErrors], []);
});

// ---------------------------------------------------------------------------
// 4. Real Chromium Keyboard-Only Tab Focus, Visible Focus Rings, Escape Dismissal & Landmarks
// ---------------------------------------------------------------------------

test('keyboard-only Tab navigation, visible focus rings, Escape modal dismissal, and header/main/h1 landmarks work cleanly across Studio, Market, and Try', browserRequired, async t => {
  const out = await tempDir(t, 'ab-kbd-a11y-');
  await buildStudio({ out, shareBase: '' });
  const { base, httpErrors } = await serveOnlineStudioWithWcFixture(t, out, '/agent-bubbles/');

  const page = await openTestPage(t, base, { monitor: true });
  const cdp = await connectCdp(t, page.debuggingPort, base);
  await cdp.setViewport(1280, 900, 2);

  async function auditLandmarksAndTabWalk(label) {
    const landmarks = await page.evaluate(`(() => {
      const header = document.querySelector('header');
      const main = document.querySelector('main');
      const h1 = main?.querySelector('h1') || document.querySelector('h1');
      const h1Rect = h1?.getBoundingClientRect();
      return {
        hasHeader: Boolean(header && header.getBoundingClientRect().height > 0),
        hasMain: Boolean(main && main.getBoundingClientRect().height > 0),
        h1Text: h1?.textContent?.trim() || '',
        h1Visible: Boolean(h1Rect && h1Rect.width > 0 && h1Rect.height > 0),
      };
    })()`);

    assert.equal(landmarks.hasHeader, true, `${label}: missing visible <header> landmark`);
    assert.equal(landmarks.hasMain, true, `${label}: missing visible <main> landmark`);
    assert.ok(landmarks.h1Text.length > 0 && landmarks.h1Visible, `${label}: missing accessible visible <h1>`);

    // Start from body and send real Chromium Tab keystrokes
    await page.evaluate('window.__abTabEls = []; document.activeElement?.blur?.(); document.body.focus?.();');
    const visited = [];
    for (let step = 0; step < 12; step++) {
      await cdp.pressTab(false);
      const info = await page.evaluate(`(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        let elId = window.__abTabEls.indexOf(el);
        if (elId === -1) {
          elId = window.__abTabEls.length;
          window.__abTabEls.push(el);
        }
        const own = getComputedStyle(el);
        const labelEl = el.closest('label');
        const labelStyle = labelEl ? getComputedStyle(labelEl) : null;
        const ownOutline = own.outlineStyle !== 'none' ? (parseFloat(own.outlineWidth) || 0) : 0;
        const labelOutline = labelStyle && labelStyle.outlineStyle !== 'none' ? (parseFloat(labelStyle.outlineWidth) || 0) : 0;
        return {
          elId,
          desc: el.tagName + (el.id ? '#' + el.id : '') + (el.name ? '[name=' + el.name + ']' : ''),
          tag: el.tagName,
          id: el.id || '',
          focusVisible: el.matches(':focus-visible'),
          outlineWidth: Math.max(ownOutline, labelOutline),
        };
      })()`);
      assert.ok(info, `${label}: Tab step ${step} did not land on a focusable element`);
      visited.push(info);
    }

    const distinctEls = new Set(visited.map(item => item.elId));
    assert.ok(distinctEls.size >= 8, `${label}: expected >= 8 distinct Tab stops without traps, got ${distinctEls.size}`);

    // Verify no consecutive stuck focus trap
    for (let i = 1; i < visited.length; i++) {
      assert.notEqual(visited[i].elId, visited[i - 1].elId, `${label}: detected keyboard trap at ${visited[i].desc}`);
    }

    // Every keyboard-focused interactive control must exhibit a visible >= 2px focus ring
    const visibleRingCount = visited.filter(item => item.focusVisible && item.outlineWidth >= 2).length;
    assert.equal(
      visibleRingCount,
      visited.length,
      `${label}: expected all ${visited.length} keyboard Tab stops to render >= 2px :focus-visible rings, got ${visibleRingCount}: ${JSON.stringify(visited.filter(item => !(item.focusVisible && item.outlineWidth >= 2)))}`,
    );

    // Shift+Tab must move focus backward cleanly
    const beforeShift = visited.at(-1).elId;
    await cdp.pressTab(true);
    const afterShift = await page.evaluate(`(() => {
      const el = document.activeElement;
      return el ? window.__abTabEls.indexOf(el) : -2;
    })()`);
    assert.notEqual(afterShift, beforeShift, `${label}: Shift+Tab failed to move focus backward`);
  }

  // 1. Studio landmarks, Tab walk, and Escape dismissal on Shortcuts & Mixer modals
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.getElementById("open-shortcuts")');
  await auditLandmarksAndTabWalk('Studio');

  await page.evaluate('document.getElementById("open-shortcuts").click()');
  await page.waitFor('document.getElementById("shortcuts-dialog")?.open === true');
  await cdp.pressEscape();
  await page.waitFor('document.getElementById("shortcuts-dialog")?.open === false');

  await page.evaluate('document.getElementById("open-mixer").click()');
  await page.waitFor('document.getElementById("mixer-dialog")?.open === true');
  await cdp.pressEscape();
  await page.waitFor('document.getElementById("mixer-dialog")?.open === false');

  // 2. Market landmarks, Tab walk, and Escape dismissal on Command Palette
  await cdp.navigate(`${base}market/`);
  await page.waitFor('document.querySelectorAll("#market-grid article").length === ' + THEME_PAGES.length);
  await auditLandmarksAndTabWalk('Market');

  await page.evaluate('document.getElementById("market-cmdk").click()');
  await page.waitFor('Boolean(document.querySelector("dialog.ab-cmdk-dialog[open]"))');
  await cdp.pressEscape();
  await page.waitFor('!document.querySelector("dialog.ab-cmdk-dialog[open]")');

  // 3. Try page landmarks and Tab walk
  await cdp.navigate(`${base}themes/starship/`);
  await page.waitFor('document.getElementById("try-chat")?.getAttribute("data-ab-runtime") === "mounted"');
  await auditLandmarksAndTabWalk('Try');

  assert.deepEqual([...page.errors, ...httpErrors], []);
});

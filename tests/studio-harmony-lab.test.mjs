import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

import { HARMONY_RULES, HARMONY_VIBES } from '../src/core/harmony.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  CURATED_HARMONY_SEEDS,
  HARMONY_RULE_META,
  HARMONY_VIBE_META,
  normalizeHarmonySeedInput,
  pickRandomHarmonySeed,
  synthesizeHarmonySelection,
} from '../playground/harmony-lab.mjs';
import {
  HARMONY_LAB_PALETTE_SHORTCUTS,
  buildHarmonyLabPaletteItems,
  buildMixerPaletteItems,
  buildNativeExportPaletteItems,
  buildImportIdePaletteItems,
  buildShortcutsPaletteItems,
  buildDualPreviewPaletteItems,
  buildVisionSimPaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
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

const ALLOWED_HARMONY_FORCED_COLOR_ADJUST_SELECTORS = new Set([
  '#harmony-lab-dialog .hl-seed-dot',
  '#harmony-lab-dialog .hl-card-swatch',
  '#harmony-lab-dialog .hl-summary-swatch',
  '#harmony-lab-dialog .hl-persona-dot',
]);

async function tempDir(t, prefix = 'ab-harmony-lab-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-harmony-local-');
  const server = await preview(0, { userDir: join(dir, 'user') });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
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

// ---------------------------------------------------------------------------
// 1. Static Security, Accessibility CSS Contract, Unit Helpers & ⌘K Ranking
// ---------------------------------------------------------------------------

test('harmony-lab security, zero node:* / innerHTML, CSS a11y contracts, helpers, and ⌘K bilingual ranking', async () => {
  for (const rel of [
    'playground/harmony-lab.mjs',
    'playground/playground.mjs',
    'playground/command-palette.mjs',
    'playground/i18n.mjs',
  ]) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(
      src,
      /\.innerHTML\s*[+]?=|\.outerHTML\s*[+]?=|\.insertAdjacentHTML\s*\(|\beval\s*\(|\bnew\s+Function\s*\(/,
      `Forbidden unsafe sink in ${rel}`,
    );
  }

  // Strict CSS a11y contracts in playground/harmony-lab.css
  const css = await readFile(resolve('playground/harmony-lab.css'), 'utf8');
  assert.match(css, /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/);
  assert.match(css, /@media\s*\(\s*prefers-contrast\s*:\s*more\s*\)/);
  assert.match(css, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
  assert.match(css, /:focus-visible\b/);
  assert.match(css, /\bCanvas\b/);
  assert.match(css, /\bCanvasText\b/);
  assert.match(css, /\bButtonFace\b/);
  assert.match(css, /\bButtonText\b/);
  assert.match(css, /\bHighlight\b/);

  // Verify forced-color-adjust: none appears ONLY on genuine swatch selectors
  const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
  let match;
  let swatchAdjustCount = 0;
  while ((match = ruleRe.exec(css))) {
    const selectorList = match[1].trim();
    const body = match[2];
    if (!/forced-color-adjust\s*:\s*none/i.test(body)) continue;
    for (const sel of selectorList.split(',').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
      swatchAdjustCount++;
      assert.ok(
        ALLOWED_HARMONY_FORCED_COLOR_ADJUST_SELECTORS.has(sel),
        `forced-color-adjust: none must ONLY target swatches, found "${sel}"`,
      );
    }
  }
  assert.equal(swatchAdjustCount, ALLOWED_HARMONY_FORCED_COLOR_ADJUST_SELECTORS.size);

  // Curated seeds & metadata completeness
  assert.equal(CURATED_HARMONY_SEEDS.length, 8);
  for (const item of CURATED_HARMONY_SEEDS) {
    assert.match(item.hex, /^#[0-9a-f]{6}$/);
    assert.ok(item.nameEn.length > 0 && item.nameZh.length > 0);
  }
  for (const rule of HARMONY_RULES) {
    assert.ok(HARMONY_RULE_META[rule]?.labelEn && HARMONY_RULE_META[rule]?.labelZh);
  }
  for (const vibe of HARMONY_VIBES) {
    assert.ok(HARMONY_VIBE_META[vibe]?.labelEn && HARMONY_VIBE_META[vibe]?.labelZh);
  }

  // Tolerant hex normalization & error handling
  assert.deepEqual(normalizeHarmonySeedInput('#7C3AED'), { ok: true, hex: '#7c3aed' });
  assert.deepEqual(normalizeHarmonySeedInput('  10b981  '), { ok: true, hex: '#10b981' });
  assert.deepEqual(normalizeHarmonySeedInput('#f0a'), { ok: true, hex: '#ff00aa' });
  assert.deepEqual(normalizeHarmonySeedInput('0AF'), { ok: true, hex: '#00aaff' });
  assert.equal(normalizeHarmonySeedInput('').ok, false);
  assert.equal(normalizeHarmonySeedInput('#zzzzzz').ok, false);
  assert.equal(normalizeHarmonySeedInput('#12345').ok, false);
  assert.equal(normalizeHarmonySeedInput('#'.repeat(100)).ok, false);

  // Random seed generator produces valid distinct hexes
  let prev = '#7c3aed';
  for (let i = 0; i < 12; i++) {
    const next = pickRandomHarmonySeed(prev);
    assert.match(next, /^#[0-9a-f]{6}$/);
    assert.notEqual(next, prev);
    prev = next;
  }

  // Single synthesis helper guarantees strict validity and AAA ratios
  const synthesized = synthesizeHarmonySelection({
    seed: '10b981',
    harmony: 'triadic',
    vibe: 'cyber',
    mode: 'dark',
    contrastTarget: 'AAA',
  });
  assert.equal(validateRecipe(synthesized.recipe, { strict: true }).valid, true);
  assert.ok(synthesized.contrast.dark.minRatio >= 7.0);
  assert.ok(synthesized.contrast.light.minRatio >= 7.0);

  // ⌘K Command Palette bilingual ranking & isolation
  assert.equal(HARMONY_LAB_PALETTE_SHORTCUTS.length, 1);
  for (const lang of ['en', 'zh']) {
    let opened = 0;
    const harmonyItems = buildHarmonyLabPaletteItems({ lang, onOpen: () => { opened++; } });
    assert.equal(harmonyItems.length, 1);
    assert.equal(harmonyItems[0].id, 'action-harmony-lab');
    assert.equal(harmonyItems[0].keepFocusAfter, true);
    harmonyItems[0].run();
    assert.equal(opened, 1);

    const combined = [
      ...harmonyItems,
      ...buildMixerPaletteItems({ lang, onOpen: () => {} }),
      ...buildDualPreviewPaletteItems({ lang, active: false, onToggle: () => {} }),
      ...buildVisionSimPaletteItems({ lang, activeMode: 'none', onSelect: () => {} }),
      ...buildNativeExportPaletteItems({ lang, onSelect: () => {} }),
      ...buildImportIdePaletteItems({ lang, onOpen: () => {} }),
      ...buildShortcutsPaletteItems({ lang, onOpen: () => {} }),
    ];

    assert.equal(filterPaletteItems(combined, 'oklch')[0].item.id, 'action-harmony-lab');
    assert.equal(filterPaletteItems(combined, 'seed')[0].item.id, 'action-harmony-lab');
    assert.equal(filterPaletteItems(combined, 'harmony')[0].item.id, 'action-harmony-lab');
    assert.equal(filterPaletteItems(combined, '种子')[0].item.id, 'action-harmony-lab');
    // Existing Studio queries keep their exact #1 winners
    assert.equal(filterPaletteItems(combined, 'vscode')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'dual preview')[0].item.id, 'action-dual-preview');
    assert.equal(filterPaletteItems(combined, 'import ide')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, 'shortcuts')[0].item.id, 'action-shortcuts-help');
    assert.equal(filterPaletteItems(combined, 'Protanopia')[0].item.id, 'action-vision-protanopia');
  }
});

// ---------------------------------------------------------------------------
// 2. Real Chromium E2E: Full Interactive Harmony Lab Workflow inside Studio
// ---------------------------------------------------------------------------

test('Studio E2E: Harmony Lab opens via toolbar & ⌘K, live 6-rule grid, vibes, AA→AAA contrast >= 7.0, Apply + Undo + #r= Share + Download JSON', browserRequired, async t => {
  const baseUrl = await startLocalStudio(t);
  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.getElementById("open-harmony-lab")');

  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=en]').click();
    window.readRecipe = () => {
      const d = document.getElementById('recipe-source');
      const was = d.open;
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
      const parsed = JSON.parse(document.getElementById('json').textContent);
      if (!was) { d.open = false; d.dispatchEvent(new Event('toggle')); }
      return parsed;
    };
  })()`);

  const initialRecipe = await page.evaluate('window.readRecipe()');

  // 1. Open via toolbar dropdown button, verify focus & 6 cards, close via Escape, reopen via ⌘K ("oklch" and "seed")
  const openFlow = await page.evaluate(`(() => {
    const menu = document.getElementById('toolbar-design-menu');
    if (menu) menu.open = true;
    const trigger = document.getElementById('open-harmony-lab');
    trigger.focus();
    trigger.click();
    const dlg = document.getElementById('harmony-lab-dialog');
    const openedByBtn = dlg.open && dlg.getAttribute('aria-modal') === 'true';
    const cardCount = dlg.querySelectorAll('#harmony-grid [role="radio"]').length;
    const presetCount = dlg.querySelectorAll('#harmony-seed-presets [data-seed-preset]').length;
    const vibeCount = dlg.querySelectorAll('#harmony-vibe-group [role="radio"]').length;
    const focusedHex = document.activeElement === document.getElementById('harmony-seed-hex');

    // Escape closes dialog and restores focus to trigger or its toolbar menu summary
    dlg.dispatchEvent(new Event('cancel', { cancelable: true }));
    const closedByEsc = !dlg.open;
    const summary = menu?.querySelector(':scope > summary');
    const restoredTrigger = document.activeElement === trigger || document.activeElement === summary;

    // Backdrop click also closes dialog
    trigger.click();
    dlg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const closedByBackdrop = !dlg.open;

    // Open via ⌘K Command Palette ("oklch")
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    const cmdkInput = document.getElementById('ab-cmdk-input');
    cmdkInput.value = 'oklch';
    cmdkInput.dispatchEvent(new Event('input', { bubbles: true }));
    const cmdkOklchTop = document.querySelector('#ab-cmdk-list [aria-selected="true"]')?.dataset.cmdkId || null;
    cmdkInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const openedByOklch = dlg.open;
    document.getElementById('harmony-lab-close').click();

    // Open via ⌘K Command Palette ("seed")
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    cmdkInput.value = 'seed';
    cmdkInput.dispatchEvent(new Event('input', { bubbles: true }));
    const cmdkSeedTop = document.querySelector('#ab-cmdk-list [aria-selected="true"]')?.dataset.cmdkId || null;
    cmdkInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const openedBySeed = dlg.open;

    return {
      openedByBtn,
      cardCount,
      presetCount,
      vibeCount,
      focusedHex,
      closedByEsc,
      restoredTrigger,
      closedByBackdrop,
      cmdkOklchTop,
      openedByOklch,
      cmdkSeedTop,
      openedBySeed,
    };
  })()`);

  assert.deepEqual(openFlow, {
    openedByBtn: true,
    cardCount: 6,
    presetCount: 8,
    vibeCount: 6,
    focusedHex: true,
    closedByEsc: true,
    restoredTrigger: true,
    closedByBackdrop: true,
    cmdkOklchTop: 'action-harmony-lab',
    openedByOklch: true,
    cmdkSeedTop: 'action-harmony-lab',
    openedBySeed: true,
  });

  // 2. Seed controls: quick-seed preset, custom hex (#10b981), invalid hex inline error, Random Seed
  const seedFlow = await page.evaluate(`(() => {
    const picker = document.getElementById('harmony-seed-picker');
    const hex = document.getElementById('harmony-seed-hex');
    const err = document.getElementById('harmony-seed-error');

    // Click Rose curated preset (#f43f5e)
    const roseBtn = document.querySelector('#harmony-seed-presets [data-seed-preset="#f43f5e"]');
    roseBtn.click();
    const afterPreset = {
      picker: picker.value,
      hex: hex.value,
      pressed: roseBtn.getAttribute('aria-pressed'),
      errHidden: err.hidden,
    };

    // Type invalid hex -> inline error shown, aria-invalid="true"
    hex.value = '#zzzzzz';
    hex.dispatchEvent(new Event('input', { bubbles: true }));
    const afterInvalid = {
      errHidden: err.hidden,
      errText: err.textContent,
      ariaInvalid: hex.getAttribute('aria-invalid'),
    };

    // Type custom hex #10b981 -> clears error, syncs picker & summary
    hex.value = '#10b981';
    hex.dispatchEvent(new Event('input', { bubbles: true }));
    const afterCustom = {
      picker: picker.value,
      hex: hex.value,
      errHidden: err.hidden,
      ariaInvalid: hex.getAttribute('aria-invalid'),
      summaryTitle: document.getElementById('harmony-selected-name').textContent,
    };

    // Random Seed button rolls a fresh distinct seed
    document.getElementById('harmony-random-seed').click();
    const afterRandom = {
      picker: picker.value,
      hex: hex.value,
      changed: picker.value !== '#10b981' && picker.value === hex.value,
      status: document.getElementById('harmony-lab-status').textContent,
    };

    // Reset back to #10b981 for deterministic contrast/rule assertions
    hex.value = '#10b981';
    hex.dispatchEvent(new Event('input', { bubbles: true }));

    return { afterPreset, afterInvalid, afterCustom, afterRandom };
  })()`);

  assert.deepEqual(seedFlow.afterPreset, {
    picker: '#f43f5e',
    hex: '#f43f5e',
    pressed: 'true',
    errHidden: true,
  });
  assert.equal(seedFlow.afterInvalid.errHidden, false);
  assert.equal(seedFlow.afterInvalid.ariaInvalid, 'true');
  assert.match(seedFlow.afterInvalid.errText, /not a valid hex color/i);
  assert.equal(seedFlow.afterCustom.picker, '#10b981');
  assert.equal(seedFlow.afterCustom.errHidden, true);
  assert.equal(seedFlow.afterCustom.ariaInvalid, 'false');
  assert.match(seedFlow.afterCustom.summaryTitle, /#10B981/);
  assert.equal(seedFlow.afterRandom.changed, true);
  assert.match(seedFlow.afterRandom.status, /Rolled new OKLCH seed #[0-9A-F]{6}/);

  // 3. Switch all 6 harmony rules, all 6 vibes, preview mode Dark/Light, and toggle AA -> AAA (>= 7.0:1)
  const matrixFlow = await page.evaluate(`(() => {
    const visitedRules = [];
    for (const rule of ${JSON.stringify(HARMONY_RULES)}) {
      const card = document.getElementById('harmony-card-' + rule);
      card.click();
      visitedRules.push({
        rule,
        checked: card.getAttribute('aria-checked'),
        title: document.getElementById('harmony-selected-name').textContent,
        swatchCount: document.querySelectorAll('#harmony-summary-swatches .hl-swatch-chip').length,
      });
    }

    const visitedVibes = [];
    for (const vibe of ${JSON.stringify(HARMONY_VIBES)}) {
      const btn = document.getElementById('harmony-vibe-' + vibe);
      btn.click();
      visitedVibes.push({
        vibe,
        checked: btn.getAttribute('aria-checked'),
        meta: document.getElementById('harmony-selected-meta').textContent,
      });
    }

    // Select Triadic + Midnight + Light preview, then toggle AA -> AAA
    document.getElementById('harmony-vibe-midnight').click();
    document.getElementById('harmony-card-triadic').click();
    document.getElementById('harmony-mode-light').click();
    const previewModeLight = document.getElementById('harmony-mini-preview').dataset.previewMode;
    document.getElementById('harmony-mode-dark').click();

    const aaDark = parseFloat(document.getElementById('harmony-dark-contrast').dataset.ratio);
    const aaLight = parseFloat(document.getElementById('harmony-light-contrast').dataset.ratio);

    document.getElementById('harmony-contrast-aaa').click();
    const aaaDark = parseFloat(document.getElementById('harmony-dark-contrast').dataset.ratio);
    const aaaLight = parseFloat(document.getElementById('harmony-light-contrast').dataset.ratio);
    const aaaDarkGrade = document.getElementById('harmony-dark-contrast').dataset.grade;
    const aaaLightGrade = document.getElementById('harmony-light-contrast').dataset.grade;
    const aaaDarkText = document.getElementById('harmony-dark-contrast-text').textContent;
    const aaaLightText = document.getElementById('harmony-light-contrast-text').textContent;
    const cardRatios = [...document.querySelectorAll('#harmony-grid .hl-track-ratio')].map(n => parseFloat(n.dataset.ratio));

    return {
      visitedRules,
      visitedVibes,
      previewModeLight,
      aaDark,
      aaLight,
      aaaDark,
      aaaLight,
      aaaDarkGrade,
      aaaLightGrade,
      aaaDarkText,
      aaaLightText,
      cardRatios,
    };
  })()`);

  assert.equal(matrixFlow.visitedRules.length, 6);
  for (const r of matrixFlow.visitedRules) {
    assert.equal(r.checked, 'true');
    assert.equal(r.swatchCount, 8);
  }
  assert.equal(matrixFlow.visitedVibes.length, 6);
  for (const v of matrixFlow.visitedVibes) {
    assert.equal(v.checked, 'true');
    assert.ok(v.meta.length > 0);
  }
  assert.equal(matrixFlow.previewModeLight, 'light');
  assert.ok(matrixFlow.aaDark >= 4.5 && matrixFlow.aaLight >= 4.5);
  assert.ok(matrixFlow.aaaDark >= 7.0, `Expected Dark AAA >= 7.0, got ${matrixFlow.aaaDark}`);
  assert.ok(matrixFlow.aaaLight >= 7.0, `Expected Light AAA >= 7.0, got ${matrixFlow.aaaLight}`);
  assert.equal(matrixFlow.aaaDarkGrade, 'AAA');
  assert.equal(matrixFlow.aaaLightGrade, 'AAA');
  assert.match(matrixFlow.aaaDarkText, /Dark AAA · \d+\.\d:1/);
  assert.match(matrixFlow.aaaLightText, /Light AAA · \d+\.\d:1/);
  assert.equal(matrixFlow.cardRatios.length, 12);
  for (const ratio of matrixFlow.cardRatios) {
    assert.ok(ratio >= 7.0, `Every card track at AAA must be >= 7.0:1, got ${ratio}`);
  }

  // 4. Copy #r= Link + Download JSON (filename & strict recipe validity)
  const shareAndDownload = await page.evaluate(`(async () => {
    let copiedUrl = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async v => { copiedUrl = v; } },
    });

    document.getElementById('harmony-copy-link').click();
    for (let i = 0; i < 60 && !copiedUrl; i++) await new Promise(r => setTimeout(r, 20));
    const copyStatus = document.getElementById('harmony-lab-status').textContent;

    let capturedFilename = '';
    let capturedBlob = null;
    const origCreateObjectURL = URL.createObjectURL.bind(URL);
    const origClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = blob => {
      capturedBlob = blob;
      return origCreateObjectURL(blob);
    };
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) {
        capturedFilename = this.download;
        return;
      }
      return origClick.apply(this, arguments);
    };
    try {
      document.getElementById('harmony-download-json').click();
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      HTMLAnchorElement.prototype.click = origClick;
    }
    const downloadedText = capturedBlob ? await capturedBlob.text() : '';
    const downloadStatus = document.getElementById('harmony-lab-status').textContent;
    return { copiedUrl, copyStatus, capturedFilename, downloadedText, downloadStatus };
  })()`);

  assert.match(shareAndDownload.copiedUrl, /#r=v1\./);
  assert.match(shareAndDownload.copyStatus, /Copied #r= Studio share link/i);
  const decodedFromModal = await decodeShareRecipe(new URL(shareAndDownload.copiedUrl).hash);
  assert.equal(decodedFromModal.recipe.surface.palette, 'starship');
  assert.equal(decodedFromModal.recipe.typingFx.effect, 'aurora-ribbon');

  assert.equal(shareAndDownload.capturedFilename, 'harmony-midnight-triadic-10b981.json');
  const downloadedRecipe = JSON.parse(shareAndDownload.downloadedText);
  assert.equal(validateRecipe(downloadedRecipe, { strict: true }).valid, true);
  assert.equal(downloadedRecipe.meta.id, 'harmony-midnight-triadic-10b981');
  assert.equal(downloadedRecipe.mascot.modelBindings.length, 4);

  // 5. Apply to Studio (with Dual Preview active!) -> live stage, Dual Preview, Contrast Pill, #r= URL, and Undo
  const applyAndUndo = await page.evaluate(`(async () => {
    // Switch to Cyber vibe + Tetradic + #10b981 + AAA and enable Dual Preview underneath after closing or before
    document.getElementById('harmony-lab-close').click();
    document.getElementById('toggle-dual-preview').click();
    for (let i = 0; i < 60 && !document.getElementById('dual-chat')?.dataset.abMode; i++) {
      await new Promise(r => setTimeout(r, 20));
    }

    document.getElementById('open-harmony-lab').click();
    document.getElementById('harmony-vibe-cyber').click();
    document.getElementById('harmony-card-tetradic').click();
    document.getElementById('harmony-contrast-aaa').click();
    document.getElementById('harmony-apply').click();

    // Wait for async #r= hash update
    for (let i = 0; i < 80 && !location.hash.startsWith('#r=v1.'); i++) {
      await new Promise(r => setTimeout(r, 20));
    }

    const afterApply = {
      dialogClosed: !document.getElementById('harmony-lab-dialog').open,
      notice: document.getElementById('notice').textContent,
      hash: location.hash,
      chatSkin: document.getElementById('chat').dataset.abSkin,
      chatPalette: document.getElementById('chat').dataset.abPalette,
      dualPalette: document.getElementById('dual-chat')?.dataset.abPalette || null,
      contrastGrade: document.getElementById('contrast-pill').dataset.grade,
      dualContrastGrade: document.getElementById('dual-contrast-pill')?.dataset.grade || null,
      undoEnabled: !document.getElementById('undo-recipe').disabled,
      recipe: window.readRecipe(),
    };

    // Undo restores exact previous theme
    document.getElementById('undo-recipe').click();
    const afterUndo = {
      recipe: window.readRecipe(),
      chatSkin: document.getElementById('chat').dataset.abSkin,
    };

    return { afterApply, afterUndo };
  })()`);

  assert.equal(applyAndUndo.afterApply.dialogClosed, true);
  assert.match(applyAndUndo.afterApply.notice, /Applied Cyber · Tetradic \(#10B981\) · WCAG AAA/);
  assert.match(applyAndUndo.afterApply.hash, /^#r=v1\./);
  assert.equal(applyAndUndo.afterApply.chatSkin, 'cyber-neon');
  assert.equal(applyAndUndo.afterApply.chatPalette, 'cyber');
  assert.equal(applyAndUndo.afterApply.dualPalette, 'cyber');
  assert.ok(['AA', 'AAA'].includes(applyAndUndo.afterApply.contrastGrade));
  assert.ok(['AA', 'AAA'].includes(applyAndUndo.afterApply.dualContrastGrade));
  assert.equal(applyAndUndo.afterApply.undoEnabled, true);
  assert.equal(applyAndUndo.afterApply.recipe.typingFx.effect, 'matrix-glyph');
  assert.equal(applyAndUndo.afterApply.recipe.mascot.modelBindings.length, 4);
  assert.notDeepEqual(applyAndUndo.afterApply.recipe, initialRecipe);

  // Hash decodes cleanly back to the applied recipe
  const decodedHash = await decodeShareRecipe(applyAndUndo.afterApply.hash);
  assert.equal(decodedHash.recipe.basePreset, 'cyber-neon');
  assert.equal(decodedHash.recipe.typingFx.effect, 'matrix-glyph');

  // Undo restored exact initial Studio recipe
  assert.deepEqual(applyAndUndo.afterUndo.recipe, initialRecipe);
  assert.deepEqual(page.errors, []);
});

// ---------------------------------------------------------------------------
// 3. Online Studio Strict CSP + Responsive Zero Overflow (EN/ZH, Desktop/Mobile)
//    + Real Chromium CDP forced-colors: active, prefers-contrast, reduced-motion
// ---------------------------------------------------------------------------

test('Online Studio build: strict CSP, zero overflow in EN & ZH across 320/390/1280/1440, and forced-colors / prefers-contrast / reduced-motion legibility', browserRequired, async t => {
  const out = await tempDir(t, 'ab-harmony-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const required of ['playground/harmony-lab.mjs', 'playground/harmony-lab.css', 'src/core/harmony.mjs']) {
    assert.ok(files.includes(required), `Online Studio build missing ${required}`);
  }

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.getElementById("open-harmony-lab") && document.getElementById("harmony-lab-dialog")');

  const studioPath = new URL(url).pathname;
  const checks = [
    { width: 320, lang: 'en', mode: 'dark' },
    { width: 320, lang: 'zh', mode: 'light' },
    { width: 390, lang: 'en', mode: 'light' },
    { width: 390, lang: 'zh', mode: 'dark' },
    { width: 1280, lang: 'en', mode: 'dark' },
    { width: 1280, lang: 'zh', mode: 'light' },
    { width: 1440, lang: 'en', mode: 'light' },
    { width: 1440, lang: 'zh', mode: 'dark' },
  ];

  const matrix = [];
  for (const item of checks) {
    const row = await host.evaluate(`(async () => {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;left:0;top:0;height:900px;border:0;width:${item.width}px';
      frame.src = ${JSON.stringify(studioPath)};
      document.body.append(frame);
      await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
      const doc = frame.contentDocument;
      for (let i = 0; i < 200 && doc.querySelectorAll('#featured-strip .swatch').length < ${THEME_PAGES.length}; i++) {
        await new Promise(r => setTimeout(r, 25));
      }
      doc.querySelector('[name=lang][value=${item.lang}]').click();
      doc.querySelector('[name=mode][value=${item.mode}]').click();
      const closedOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;

      doc.getElementById('open-harmony-lab').click();
      doc.getElementById('harmony-contrast-aaa').click();
      const dlg = doc.getElementById('harmony-lab-dialog');
      const body = dlg.querySelector('.hl-body');
      const dlgRect = dlg.getBoundingClientRect();
      const openOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
      const bodyHorizOverflow = body.scrollWidth - body.clientWidth;
      const cspMeta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '';
      const titleText = doc.getElementById('harmony-lab-title').textContent;
      frame.remove();
      return {
        width: ${item.width},
        lang: ${JSON.stringify(item.lang)},
        mode: ${JSON.stringify(item.mode)},
        hasStrictCsp: cspMeta.includes("script-src 'self'"),
        closedOverflow,
        openOverflow,
        bodyHorizOverflow,
        dialogFits: dlgRect.width <= ${item.width} + 1 && dlgRect.left >= -1 && dlgRect.right <= ${item.width} + 1,
        titleText,
      };
    })()`);
    matrix.push(row);
  }

  for (const row of matrix) {
    assert.equal(row.hasStrictCsp, true);
    assert.ok(row.closedOverflow <= 1, `Closed overflow at ${row.width}px ${row.lang} ${row.mode}: +${row.closedOverflow}px`);
    assert.ok(row.openOverflow <= 1, `Open overflow at ${row.width}px ${row.lang} ${row.mode}: +${row.openOverflow}px`);
    assert.ok(row.bodyHorizOverflow <= 1, `Dialog body horizontal overflow at ${row.width}px ${row.lang} ${row.mode}: +${row.bodyHorizOverflow}px`);
    assert.equal(row.dialogFits, true, `Dialog exceeded viewport at ${row.width}px ${row.lang} ${row.mode}`);
    if (row.lang === 'zh') assert.match(row.titleText, /种子配色实验室/);
    else assert.match(row.titleText, /OKLCH Seed Color Harmony Lab/);
  }

  // Real Chromium CDP forced-colors: active + prefers-contrast: more + prefers-reduced-motion: reduce
  const cdp = await connectCdp(t, host.debuggingPort, url);
  await cdp.setViewport(1280, 900, 2);
  await cdp.setEmulatedMedia([
    { name: 'forced-colors', value: 'active' },
    { name: 'prefers-color-scheme', value: 'dark' },
  ]);

  const forcedReport = await host.evaluate(`(() => {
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
    document.getElementById('open-harmony-lab').click();
    const dlg = document.getElementById('harmony-lab-dialog');
    const activeCard = dlg.querySelector('#harmony-grid [aria-checked="true"]');
    const primaryBtn = document.getElementById('harmony-apply');
    const swatchDots = [
      dlg.querySelector('.hl-seed-dot'),
      dlg.querySelector('.hl-card-swatch'),
      dlg.querySelector('.hl-summary-swatch'),
      dlg.querySelector('.hl-persona-dot'),
    ];
    const nonSwatchPanel = dlg.querySelector('.hl-summary');
    const res = {
      forcedMatches: matchMedia('(forced-colors: active)').matches,
      dialogBorder: bw(dlg),
      activeCardBorder: bw(activeCard),
      primaryBtnBorder: bw(primaryBtn),
      primaryColorsDistinct: getComputedStyle(primaryBtn).color !== getComputedStyle(primaryBtn).backgroundColor,
      swatchAdjustNone: swatchDots.every(n => getComputedStyle(n).forcedColorAdjust === 'none'),
      nonSwatchAdjustAuto: getComputedStyle(nonSwatchPanel).forcedColorAdjust === 'auto',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
    document.getElementById('harmony-lab-close').click();
    return res;
  })()`);

  assert.equal(forcedReport.forcedMatches, true);
  assert.ok(forcedReport.dialogBorder >= 2, `Expected forced-colors dialog border >= 2px, got ${forcedReport.dialogBorder}`);
  assert.ok(forcedReport.activeCardBorder >= 2, `Expected forced-colors active card border >= 2px, got ${forcedReport.activeCardBorder}`);
  assert.ok(forcedReport.primaryBtnBorder >= 2, `Expected forced-colors primary button border >= 2px, got ${forcedReport.primaryBtnBorder}`);
  assert.equal(forcedReport.primaryColorsDistinct, true, 'Primary CTA text must stay legible against background in forced-colors');
  assert.equal(forcedReport.swatchAdjustNone, true, 'Color swatches must preserve true colors in forced-colors');
  assert.equal(forcedReport.nonSwatchAdjustAuto, true, 'Non-swatch containers must not opt out of forced-colors');
  assert.ok(forcedReport.overflow <= 1);

  await cdp.setEmulatedMedia([
    { name: 'forced-colors', value: 'none' },
    { name: 'prefers-contrast', value: 'more' },
    { name: 'prefers-reduced-motion', value: 'reduce' },
  ]);

  const contrastMotionReport = await host.evaluate(`(() => {
    document.getElementById('open-harmony-lab').click();
    const dlg = document.getElementById('harmony-lab-dialog');
    const shellStyle = getComputedStyle(dlg.querySelector('.hl-shell'));
    const cardStyle = getComputedStyle(dlg.querySelector('.hl-card'));
    const dlgBorder = parseFloat(getComputedStyle(dlg).borderTopWidth) || 0;
    document.getElementById('harmony-lab-close').click();
    return {
      contrastMore: matchMedia('(prefers-contrast: more)').matches,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      dlgBorder,
      shellAnim: shellStyle.animationName,
      cardTrans: cardStyle.transitionDuration,
    };
  })()`);

  assert.equal(contrastMotionReport.contrastMore, true);
  assert.equal(contrastMotionReport.reducedMotion, true);
  assert.ok(contrastMotionReport.dlgBorder >= 2);
  assert.equal(contrastMotionReport.shellAnim, 'none');
  assert.equal(contrastMotionReport.cardTrans, '0s');

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

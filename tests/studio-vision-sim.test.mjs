import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { parseHexColor, relativeLuminance } from '../src/core/contrast.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  VISION_MODES,
  VISION_MATRICES,
  VISION_FILTER_IDS,
  simulateColorVision,
  deltaE,
  auditColorVisionDistinction,
  formatColorMatrixValues,
} from '../playground/vision-sim.mjs';
import {
  VISION_SIM_PALETTE_SHORTCUTS,
  buildVisionSimPaletteItems,
  buildDualPreviewPaletteItems,
  buildNativeExportPaletteItems,
  buildMixerPaletteItems,
  buildImportIdePaletteItems,
  buildShortcutsPaletteItems,
  buildReadmeBadgePaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
import { SHORTCUT_GROUPS } from '../playground/shortcuts-help.mjs';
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

async function tempDir(t, prefix = 'ab-vision-sim-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-vision-local-');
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

async function readRecipeFixture(id) {
  const raw = JSON.parse(await readFile(resolve('examples/recipes', `${id}.json`), 'utf8'));
  return normalizeRecipe(raw, { strict: true });
}

test('vision-sim browser safety, zero innerHTML, CSP-safe CSS (zero data: SVG filters), reduced-motion, and ⌘K / ? wiring', async () => {
  for (const rel of [
    'playground/vision-sim.mjs',
    'playground/playground.mjs',
    'playground/command-palette.mjs',
    'playground/shortcuts-help.mjs',
    'playground/i18n.mjs',
  ]) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(src, /\.innerHTML\s*[+]?=/, `Forbidden innerHTML assignment in ${rel}`);
  }

  const css = await readFile(resolve('playground/vision-sim.css'), 'utf8');
  assert.doesNotMatch(css, /data:image\/svg\+xml/i, 'CSS must use same-document SVG #id filters, never data: URIs');
  assert.match(css, /url\(#ab-cvd-protanopia\)/);
  assert.match(css, /url\(#ab-cvd-deuteranopia\)/);
  assert.match(css, /url\(#ab-cvd-tritanopia\)/);
  assert.match(css, /url\(#ab-cvd-achromatopsia\)/);
  assert.match(css, /@media[^{]*prefers-reduced-motion\s*:\s*reduce/);

  // ? Shortcuts inspection group includes vision-sim
  const inspection = SHORTCUT_GROUPS.find(g => g.id === 'inspection');
  const visionShortcut = inspection?.items.find(i => i.id === 'vision-sim');
  assert.ok(visionShortcut, 'Visual Inspection shortcuts must include vision-sim');
  assert.equal(visionShortcut.action, 'vision-sim');
  assert.match(visionShortcut.labelEn, /Color Vision Simulator/);
  assert.match(visionShortcut.labelZh, /色觉无障碍模拟/);

  // ⌘K Command Palette actions & bilingual ranking isolation
  assert.equal(VISION_SIM_PALETTE_SHORTCUTS.length, 5);
  for (const lang of ['en', 'zh']) {
    const chosen = [];
    const visionItems = buildVisionSimPaletteItems({
      lang,
      activeMode: 'deuteranopia',
      onSelect: mode => chosen.push(mode),
    });
    assert.equal(visionItems.length, 5);
    assert.equal(visionItems.find(i => i.id === 'action-vision-deuteranopia').active, true);
    for (const item of visionItems) item.run();
    assert.deepEqual(chosen, ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia', 'none']);

    const combined = [
      ...buildDualPreviewPaletteItems({ lang, active: false, onToggle: () => {} }),
      ...visionItems,
      ...buildMixerPaletteItems({ lang, onOpen: () => {} }),
      ...buildNativeExportPaletteItems({ lang, onSelect: () => {} }),
      ...buildImportIdePaletteItems({ lang, onOpen: () => {} }),
      ...buildShortcutsPaletteItems({ lang, onOpen: () => {} }),
      ...buildReadmeBadgePaletteItems({ lang, onCopy: () => {} }),
    ];

    assert.equal(filterPaletteItems(combined, 'Protanopia')[0].item.id, 'action-vision-protanopia');
    assert.equal(filterPaletteItems(combined, 'Deuteranopia')[0].item.id, 'action-vision-deuteranopia');
    assert.equal(filterPaletteItems(combined, 'Tritanopia')[0].item.id, 'action-vision-tritanopia');
    assert.equal(filterPaletteItems(combined, 'Grayscale')[0].item.id, 'action-vision-achromatopsia');
    assert.equal(filterPaletteItems(combined, 'Vision simulation: Reset')[0].item.id, 'action-vision-reset');
    assert.equal(filterPaletteItems(combined, '红色盲')[0].item.id, 'action-vision-protanopia');
    assert.equal(filterPaletteItems(combined, '绿色盲')[0].item.id, 'action-vision-deuteranopia');
    assert.equal(filterPaletteItems(combined, '蓝色盲')[0].item.id, 'action-vision-tritanopia');
    assert.equal(filterPaletteItems(combined, '全色盲')[0].item.id, 'action-vision-achromatopsia');
    // Existing Studio ⌘K queries preserve exact #1 rankings
    assert.equal(filterPaletteItems(combined, 'dual preview')[0].item.id, 'action-dual-preview');
    assert.equal(filterPaletteItems(combined, 'vscode')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'shortcuts')[0].item.id, 'action-shortcuts-help');
    assert.equal(filterPaletteItems(combined, 'import ide')[0].item.id, 'action-import-ide');
  }
});

test('simulateColorVision: exact identity, neutral preservation, Machado red/green & blue/yellow shifts, Rec.709 grayscale, and matrix invariants', () => {
  assert.deepEqual(VISION_MODES, ['none', 'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia']);
  assert.equal(Object.isFrozen(VISION_MODES), true);
  assert.deepEqual(Object.keys(VISION_FILTER_IDS), ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia']);

  // Every matrix row sums to 1.000000 (white, black, and neutral grays stay invariant)
  for (const mode of VISION_MODES) {
    const matrix = VISION_MATRICES[mode];
    for (const row of matrix) {
      const sum = row[0] + row[1] + row[2];
      assert.ok(Math.abs(sum - 1) < 1e-6, `${mode} matrix row sum ${sum} !== 1`);
    }
    assert.equal(simulateColorVision('#000000', mode), '#000000');
    assert.equal(simulateColorVision('#ffffff', mode), '#ffffff');
    assert.equal(simulateColorVision('#808080', mode), '#808080');
    const values = formatColorMatrixValues(mode).trim().split(/\s+/);
    assert.equal(values.length, 20);
  }

  // 1. Exact identity for 'none' (normalizes case & 3-digit shorthand)
  for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#a697ff', '#cf572d', '#46cadd', '#123456']) {
    assert.equal(simulateColorVision(hex, 'none'), hex);
  }
  assert.equal(simulateColorVision('#AbC', 'none'), '#aabbcc');

  // 2. Achromatopsia: strict R === G === B and Rec.709 luminance ordering (green > red > blue)
  for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ff75b8', '#cf572d', '#46cadd', '#facc15']) {
    const sim = simulateColorVision(hex, 'achromatopsia');
    const rgb = parseHexColor(sim);
    assert.equal(rgb.r, rgb.g, `Expected R===G for ${hex} -> ${sim}`);
    assert.equal(rgb.g, rgb.b, `Expected G===B for ${hex} -> ${sim}`);
  }
  const grayR = parseHexColor(simulateColorVision('#ff0000', 'achromatopsia')).r;
  const grayG = parseHexColor(simulateColorVision('#00ff00', 'achromatopsia')).r;
  const grayB = parseHexColor(simulateColorVision('#0000ff', 'achromatopsia')).r;
  assert.ok(grayG > grayR && grayR > grayB, `Expected Rec.709 gray ordering G(${grayG}) > R(${grayR}) > B(${grayB})`);

  // 3. Protanopia & Deuteranopia: red/green shift toward yellow-olive while blue stays blue
  const protRed = parseHexColor(simulateColorVision('#ff0000', 'protanopia'));
  const protGreen = parseHexColor(simulateColorVision('#00ff00', 'protanopia'));
  const protBlue = parseHexColor(simulateColorVision('#0000ff', 'protanopia'));
  const deutRed = parseHexColor(simulateColorVision('#ff0000', 'deuteranopia'));
  const deutGreen = parseHexColor(simulateColorVision('#00ff00', 'deuteranopia'));
  const deutBlue = parseHexColor(simulateColorVision('#0000ff', 'deuteranopia'));

  // Under protanopia & deuteranopia, pure red loses redness into yellow-olive (G becomes close to R, B ~ 0)
  assert.ok(protRed.g > 80 && protRed.r < 140 && protRed.b < 10);
  assert.ok(deutRed.g > 130 && deutRed.r > protRed.r && deutRed.b < 10, 'Protanopia red must darken more than deuteranopia red');
  // Pure green shifts strongly into R (yellow) while blue channel stays minimal
  assert.ok(protGreen.r > 220 && protGreen.g > 200 && protGreen.b < 20);
  assert.ok(deutGreen.r > 210 && deutGreen.g > 190 && deutGreen.b < 80);
  // Pure blue stays dominantly blue
  assert.ok(protBlue.b > 240 && protBlue.r === 0);
  assert.ok(deutBlue.b > 240 && deutBlue.r === 0);
  // Distance between red (#c9382b) and green (#4d8a32) collapses dramatically under deuteranopia
  assert.ok(deltaE('#c9382b', '#4d8a32') > 70);
  assert.ok(
    deltaE(simulateColorVision('#c9382b', 'deuteranopia'), simulateColorVision('#4d8a32', 'deuteranopia')) < 12,
    'Red and green must collapse under deuteranopia',
  );

  // 4. Tritanopia: blue-yellow confusion (red stays red, green shifts toward cyan, yellow loses yellowness)
  const tritRed = parseHexColor(simulateColorVision('#ff0000', 'tritanopia'));
  const tritGreen = parseHexColor(simulateColorVision('#00ff00', 'tritanopia'));
  const tritYellow = parseHexColor(simulateColorVision('#ffff00', 'tritanopia'));
  const tritBlue = parseHexColor(simulateColorVision('#0000ff', 'tritanopia'));
  assert.ok(tritRed.r === 255 && tritRed.g === 0 && tritRed.b < 30, 'Pure red stays vivid red under tritanopia');
  assert.ok(tritGreen.b > 190 && tritGreen.g > 220, 'Pure green shifts toward cyan/teal under tritanopia');
  assert.ok(tritYellow.b > 200, 'Pure yellow gains heavy blue channel (pink/pale shift) under tritanopia');
  assert.ok(tritBlue.g > 80 && tritBlue.b < 190, 'Pure blue shifts toward muted teal under tritanopia');
  assert.ok(relativeLuminance(simulateColorVision('#0000ff', 'tritanopia')) > relativeLuminance('#0000ff'));

  // 5. Input validation
  assert.throws(() => simulateColorVision('not-a-color', 'deuteranopia'), TypeError);
  assert.throws(() => simulateColorVision('#ff0000', 'invalid-mode'), RangeError);
});

test('auditColorVisionDistinction: audits flagship & classic themes cleanly and flags red-green collapse without mutating recipes', async () => {
  // All 6 flagship themes stay distinct across all 5 vision modes in their native dark mode
  for (const id of ['starship', 'whale-fall', 'tokyo-rain', 'kyoto-autumn', 'firefly-forest', 'liquid-glass']) {
    const recipe = await readRecipeFixture(id);
    const before = structuredClone(recipe);
    for (const vision of VISION_MODES) {
      const report = auditColorVisionDistinction(recipe, { mode: 'dark', vision });
      assert.equal(report.vision, vision);
      assert.equal(report.distinct, true, `Flagship "${id}" should remain distinct under ${vision}: ${JSON.stringify(report)}`);
      assert.ok(Number.isFinite(report.userVsAssistantRatio) && report.userVsAssistantRatio >= 1);
      assert.ok(Number.isFinite(report.accentVsSurfaceRatio) && report.accentVsSurfaceRatio >= 1);
      assert.match(report.simulatedColors.user, /^#[0-9a-f]{6}$/);
      assert.match(report.simulatedColors.assistant, /^#[0-9a-f]{6}$/);
      assert.match(report.simulatedColors.accent, /^#[0-9a-f]{6}$/);
      assert.match(report.simulatedColors.surface, /^#[0-9a-f]{6}$/);
    }
    assert.deepEqual(recipe, before, 'auditColorVisionDistinction must never mutate input recipe');
  }

  // Classic themes: iMessage & Winter Snow & Nord Aurora have strong user/assistant separation in both dark & light
  for (const recipe of [
    normalizeRecipe(BUILTIN_PRESETS.imessage),
    normalizeRecipe(BUILTIN_PRESETS['winter-snow']),
    await readRecipeFixture('nord-aurora'),
  ]) {
    for (const mode of ['dark', 'light']) {
      for (const vision of VISION_MODES) {
        const report = auditColorVisionDistinction(recipe, { mode, vision });
        assert.equal(report.distinct, true, `Classic ${recipe.basePreset} (${mode}) should be distinct under ${vision}`);
        assert.ok(report.userVsAssistantRatio >= 1.5);
      }
    }
  }

  // Red-green confusion trap: looks distinct in normal vision, collapses under deuteranopia & achromatopsia!
  const redGreenTrap = normalizeRecipe({
    basePreset: 'imessage',
    surface: {
      user: { colorSource: 'custom', accent: '#c9382b', opacity: 0.95 },
      assistant: { colorSource: 'custom', accent: '#4d8a32', opacity: 0.95 },
    },
  });
  const normalReport = auditColorVisionDistinction(redGreenTrap, { mode: 'dark', vision: 'none' });
  const deutReport = auditColorVisionDistinction(redGreenTrap, { mode: 'dark', vision: 'deuteranopia' });
  const achromReport = auditColorVisionDistinction(redGreenTrap, { mode: 'dark', vision: 'achromatopsia' });
  const tritReport = auditColorVisionDistinction(redGreenTrap, { mode: 'dark', vision: 'tritanopia' });

  assert.equal(normalReport.distinct, true);
  assert.equal(deutReport.distinct, false, `Expected red/green trap to fail deuteranopia: ${JSON.stringify(deutReport)}`);
  assert.ok(deutReport.userVsAssistantRatio < 1.2);
  assert.equal(achromReport.distinct, false, `Expected red/green trap to fail achromatopsia: ${JSON.stringify(achromReport)}`);
  assert.equal(tritReport.distinct, true, 'Red vs green remains distinct under tritanopia');

  // Subtle pastel theme (qq-chibi) cleanly reports low bubble fill split
  const qqReport = auditColorVisionDistinction(BUILTIN_PRESETS['qq-chibi'], { mode: 'light', vision: 'deuteranopia' });
  assert.equal(qqReport.distinct, false);
  assert.ok(qqReport.userVsAssistantRatio < 1.15);

  assert.throws(() => auditColorVisionDistinction(BUILTIN_PRESETS.imessage, { vision: 'unknown' }), RangeError);
});

test('Studio E2E: switching all 5 vision modes via #vision-mode & ⌘K, SVG filters, Dual Preview + Hold-to-Compare compatibility, and 100% untouched recipe/exports', browserRequired, async t => {
  const baseUrl = await startLocalStudio(t);
  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent');

  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=en]').click();
    window.readRecipeText = () => {
      const d = document.getElementById('recipe-source');
      const was = d.open;
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
      const text = document.getElementById('json').textContent;
      if (!was) { d.open = false; d.dispatchEvent(new Event('toggle')); }
      return text;
    };
  })()`);

  // Switch to Starship flagship so User vs Assistant distinction is strong, capture baseline recipe & embed
  await page.evaluate('document.querySelector("[data-featured=starship]").click()');
  await page.waitFor('document.querySelector("[data-featured=starship][aria-pressed=true]")');

  const baseline = await page.evaluate(`(() => {
    const svg = document.querySelector('svg.ab-vision-defs');
    const filters = [...document.querySelectorAll('svg.ab-vision-defs filter')].map(f => ({
      id: f.id,
      interp: f.getAttribute('color-interpolation-filters'),
      matrixType: f.querySelector('feColorMatrix')?.getAttribute('type'),
      valuesCount: f.querySelector('feColorMatrix')?.getAttribute('values')?.trim().split(/\\s+/).length,
    }));
    return {
      hasSvg: Boolean(svg),
      svgAriaHidden: svg?.getAttribute('aria-hidden'),
      filters,
      selectValue: document.getElementById('vision-mode').value,
      stageVision: document.getElementById('preview-stage').dataset.vision ?? null,
      pillHidden: document.getElementById('vision-pill').hidden,
      chatFilter: getComputedStyle(document.getElementById('chat')).filter,
      recipeJson: window.readRecipeText(),
      embedCode: document.getElementById('embed-code').textContent,
      cliCommand: document.getElementById('command').textContent,
    };
  })()`);

  assert.equal(baseline.hasSvg, true);
  assert.equal(baseline.svgAriaHidden, 'true');
  assert.deepEqual(
    baseline.filters.map(f => f.id),
    ['ab-cvd-protanopia', 'ab-cvd-deuteranopia', 'ab-cvd-tritanopia', 'ab-cvd-achromatopsia'],
  );
  for (const f of baseline.filters) {
    assert.equal(f.interp, 'linearRGB');
    assert.equal(f.matrixType, 'matrix');
    assert.equal(f.valuesCount, 20);
  }
  assert.equal(baseline.selectValue, 'none');
  assert.equal(baseline.stageVision, null);
  assert.equal(baseline.pillHidden, true);
  assert.equal(baseline.chatFilter, 'none');

  // 1. Cycle through all 5 modes via #vision-mode select
  const selectSweep = await page.evaluate(`(() => {
    const sel = document.getElementById('vision-mode');
    const results = [];
    for (const mode of ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia', 'none']) {
      sel.value = mode;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      results.push({
        mode,
        stageVision: document.getElementById('preview-stage').dataset.vision ?? null,
        chatFilter: getComputedStyle(document.getElementById('chat')).filter,
        pillHidden: document.getElementById('vision-pill').hidden,
        pillDistinct: document.getElementById('vision-pill').dataset.distinct ?? null,
        pillLabel: document.getElementById('vision-label')?.textContent || '',
        recipeUnchanged: window.readRecipeText() === ${JSON.stringify(baseline.recipeJson)},
        embedUnchanged: document.getElementById('embed-code').textContent === ${JSON.stringify(baseline.embedCode)},
        cliUnchanged: document.getElementById('command').textContent === ${JSON.stringify(baseline.cliCommand)},
      });
    }
    return results;
  })()`);

  for (const row of selectSweep) {
    assert.equal(row.recipeUnchanged, true, `Recipe changed under ${row.mode}`);
    assert.equal(row.embedUnchanged, true, `Embed changed under ${row.mode}`);
    assert.equal(row.cliUnchanged, true, `CLI command changed under ${row.mode}`);
    if (row.mode === 'none') {
      assert.equal(row.stageVision, null);
      assert.equal(row.chatFilter, 'none');
      assert.equal(row.pillHidden, true);
    } else {
      assert.equal(row.stageVision, row.mode);
      assert.ok(row.chatFilter.includes(`#ab-cvd-${row.mode}`), `Expected #ab-cvd-${row.mode} filter, got ${row.chatFilter}`);
      assert.equal(row.pillHidden, false);
      assert.equal(row.pillDistinct, 'true');
      assert.match(row.pillLabel, /Distinct · \d+\.\d:1/);
    }
  }

  // 2. Switch via ⌘K Command Palette (EN & ZH) and test 1-click Reset button (#vision-reset)
  const cmdkSweep = await page.evaluate(`(() => {
    const runCmdk = query => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
      const input = document.getElementById('ab-cmdk-input');
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const selectedId = document.querySelector('#ab-cmdk-list [aria-selected="true"]')?.dataset.cmdkId || null;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      return {
        selectedId,
        mode: document.getElementById('vision-mode').value,
        stageVision: document.getElementById('preview-stage').dataset.vision ?? null,
        pillHidden: document.getElementById('vision-pill').hidden,
      };
    };

    const enProt = runCmdk('Vision simulation: Protanopia');
    const enDeut = runCmdk('Vision simulation: Deuteranopia');
    const enTrit = runCmdk('Vision simulation: Tritanopia');
    const enGray = runCmdk('Vision simulation: Grayscale');
    const enReset = runCmdk('Vision simulation: Reset');

    // Switch to ZH and activate via Chinese query + click 1-click Reset (×)
    document.querySelector('[name=lang][value=zh]').click();
    const zhDeut = runCmdk('绿色盲');
    const zhPillText = document.getElementById('vision-label').textContent;
    document.getElementById('vision-reset').click();
    const afterClickReset = {
      mode: document.getElementById('vision-mode').value,
      stageVision: document.getElementById('preview-stage').dataset.vision ?? null,
      pillHidden: document.getElementById('vision-pill').hidden,
    };
    document.querySelector('[name=lang][value=en]').click();

    return { enProt, enDeut, enTrit, enGray, enReset, zhDeut, zhPillText, afterClickReset };
  })()`);

  assert.equal(cmdkSweep.enProt.selectedId, 'action-vision-protanopia');
  assert.equal(cmdkSweep.enProt.stageVision, 'protanopia');
  assert.equal(cmdkSweep.enDeut.selectedId, 'action-vision-deuteranopia');
  assert.equal(cmdkSweep.enDeut.stageVision, 'deuteranopia');
  assert.equal(cmdkSweep.enTrit.selectedId, 'action-vision-tritanopia');
  assert.equal(cmdkSweep.enTrit.stageVision, 'tritanopia');
  assert.equal(cmdkSweep.enGray.selectedId, 'action-vision-achromatopsia');
  assert.equal(cmdkSweep.enGray.stageVision, 'achromatopsia');
  assert.equal(cmdkSweep.enReset.selectedId, 'action-vision-reset');
  assert.equal(cmdkSweep.enReset.stageVision, null);
  assert.equal(cmdkSweep.enReset.pillHidden, true);
  assert.equal(cmdkSweep.zhDeut.selectedId, 'action-vision-deuteranopia');
  assert.match(cmdkSweep.zhPillText, /绿色盲 · 区分清晰/);
  assert.deepEqual(cmdkSweep.afterClickReset, { mode: 'none', stageVision: null, pillHidden: true });

  // 3. Launch from ? Shortcuts modal + Dual Dark+Light Preview + Hold-to-Compare + Export Colors untouched!
  const dualAndExports = await page.evaluate(`(async () => {
    // Open Export Colors BEFORE vision simulation to capture exact baseline palette text
    document.getElementById('export-colors').click();
    for (let i = 0; i < 60 && !document.getElementById('color-text').value; i++) await new Promise(r => setTimeout(r, 20));
    const exportBefore = document.getElementById('color-text').value;
    document.getElementById('color-close').click();

    // Launch Vision Simulator from ? Shortcuts modal -> activates deuteranopia
    document.getElementById('open-shortcuts').click();
    const hasVisionItem = Boolean(document.querySelector('#shortcuts-dialog [data-shortcut-item="vision-sim"]'));
    document.querySelector('#shortcuts-dialog [data-shortcut-launch="vision-sim"]').click();
    const afterShortcutMode = document.getElementById('vision-mode').value;

    // Enable Dual Dark+Light Preview -> BOTH #chat and #dual-chat receive #ab-cvd-deuteranopia filter!
    document.getElementById('toggle-dual-preview').click();
    const primaryFilter = getComputedStyle(document.getElementById('chat')).filter;
    const companionFilter = getComputedStyle(document.getElementById('dual-chat')).filter;
    const headerBarFilter = getComputedStyle(document.getElementById('primary-pane-bar')).filter;

    // Hold-to-Compare works seamlessly while vision simulation is active
    const opacity = document.getElementById('surface-opacity');
    opacity.value = '0.82';
    opacity.dispatchEvent(new Event('input', { bubbles: true }));
    opacity.dispatchEvent(new Event('change', { bubbles: true }));
    const compareBtn = document.getElementById('compare-before');
    compareBtn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
    const comparingVision = document.getElementById('preview-stage').dataset.vision;
    const comparingActive = document.getElementById('preview').hasAttribute('data-comparing');
    compareBtn.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
    document.getElementById('undo-recipe').click();

    // Verify Export Colors & recipe JSON remain 100% untouched by active CVD filter
    document.getElementById('export-colors').click();
    for (let i = 0; i < 60 && !document.getElementById('color-text').value; i++) await new Promise(r => setTimeout(r, 20));
    const exportAfter = document.getElementById('color-text').value;
    document.getElementById('color-close').click();

    return {
      hasVisionItem,
      afterShortcutMode,
      primaryFilter,
      companionFilter,
      headerBarFilter,
      comparingVision,
      comparingActive,
      exportIdentical: exportBefore === exportAfter,
      recipeIdentical: window.readRecipeText() === ${JSON.stringify(baseline.recipeJson)},
    };
  })()`);

  assert.equal(dualAndExports.hasVisionItem, true);
  assert.equal(dualAndExports.afterShortcutMode, 'deuteranopia');
  assert.ok(dualAndExports.primaryFilter.includes('#ab-cvd-deuteranopia'));
  assert.ok(dualAndExports.companionFilter.includes('#ab-cvd-deuteranopia'));
  assert.equal(dualAndExports.headerBarFilter, 'none', 'Dual pane status bars remain unfiltered for legibility');
  assert.equal(dualAndExports.comparingVision, 'deuteranopia');
  assert.equal(dualAndExports.comparingActive, true);
  assert.equal(dualAndExports.exportIdentical, true);
  assert.equal(dualAndExports.recipeIdentical, true);

  assert.deepEqual(page.errors, []);
});

test('Online Studio build:studio passes strict CSP with SVG filters and zero horizontal overflow across 320/390/1280/1440 in dark & light', browserRequired, async t => {
  const out = await tempDir(t, 'ab-vision-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const required of ['playground/vision-sim.mjs', 'playground/vision-sim.css']) {
    assert.ok(files.includes(required), `Online Studio build missing ${required}`);
  }

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.getElementById("vision-mode") && document.querySelector("svg.ab-vision-defs")');

  const studioPath = new URL(url).pathname;
  const matrix = [];
  for (const width of [320, 390, 1280, 1440]) {
    for (const mode of ['dark', 'light']) {
      const row = await host.evaluate(`(async () => {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;height:900px;border:0;width:${width}px';
        frame.src = ${JSON.stringify(studioPath)};
        document.body.append(frame);
        await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
        const doc = frame.contentDocument;
        for (let i = 0; i < 200 && doc.querySelectorAll('#featured-strip .swatch').length < ${THEME_PAGES.length}; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        doc.querySelector('[name=mode][value=${mode}]').click();
        const sel = doc.getElementById('vision-mode');
        sel.value = 'deuteranopia';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        const singleOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const singleFilter = frame.contentWindow.getComputedStyle(doc.getElementById('chat')).filter;
        const pillVisible = !doc.getElementById('vision-pill').hidden;

        // Also enable Dual Dark+Light Preview while Deuteranopia is active
        doc.getElementById('toggle-dual-preview').click();
        for (let i = 0; i < 80 && !doc.getElementById('dual-chat')?.dataset.abMode; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        const dualOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const previewOverflow = doc.getElementById('preview').scrollWidth - doc.getElementById('preview').clientWidth;
        const dualFilter = frame.contentWindow.getComputedStyle(doc.getElementById('dual-chat')).filter;
        const cspMeta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '';
        frame.remove();
        return {
          width: ${width},
          mode: ${JSON.stringify(mode)},
          hasStrictCsp: cspMeta.includes("script-src 'self'"),
          singleOverflow,
          dualOverflow,
          previewOverflow,
          singleFilter,
          dualFilter,
          pillVisible,
        };
      })()`);
      matrix.push(row);
    }
  }

  for (const row of matrix) {
    assert.equal(row.hasStrictCsp, true);
    assert.equal(row.pillVisible, true);
    assert.ok(row.singleFilter.includes('#ab-cvd-deuteranopia'), `Single filter missing at ${row.width}px ${row.mode}: ${row.singleFilter}`);
    assert.ok(row.dualFilter.includes('#ab-cvd-deuteranopia'), `Dual filter missing at ${row.width}px ${row.mode}: ${row.dualFilter}`);
    assert.ok(row.singleOverflow <= 1, `Single horizontal overflow at ${row.width}px ${row.mode}: +${row.singleOverflow}px`);
    assert.ok(row.dualOverflow <= 1, `Dual horizontal overflow at ${row.width}px ${row.mode}: +${row.dualOverflow}px`);
    assert.ok(row.previewOverflow <= 1, `Preview overflow at ${row.width}px ${row.mode}: +${row.previewOverflow}px`);
  }

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

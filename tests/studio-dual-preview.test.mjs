import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  DUAL_PREVIEW_SCOPE,
  oppositeMode,
  buildCompanionRecipe,
  evaluateDualContrast,
} from '../playground/dual-preview.mjs';
import {
  DUAL_PREVIEW_PALETTE_SHORTCUTS,
  buildDualPreviewPaletteItems,
  buildNativeExportPaletteItems,
  buildMixerPaletteItems,
  buildImportIdePaletteItems,
  buildShortcutsPaletteItems,
  buildReadmeBadgePaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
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

async function tempDir(t, prefix = 'ab-dual-preview-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-dual-local-');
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

test('dual-preview core helpers: browser safety, zero innerHTML, reduced-motion CSS, contrast audit parity, and ⌘K ranking', async () => {
  // 1. Browser safety & zero innerHTML across all owned browser modules
  for (const rel of [
    'playground/dual-preview.mjs',
    'playground/playground.mjs',
    'playground/command-palette.mjs',
    'playground/i18n.mjs',
  ]) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(src, /\.innerHTML\s*[+]?=/, `Forbidden innerHTML assignment in ${rel}`);
  }
  const dualCss = await readFile(resolve('playground/dual-preview.css'), 'utf8');
  assert.match(dualCss, /@media[^{]*prefers-reduced-motion\s*:\s*reduce/);
  assert.match(dualCss, /@media\s*\(min-width:\s*960px\)/);

  // 2. Scope & companion recipe helpers preserve policy.scope without mutating input
  assert.equal(DUAL_PREVIEW_SCOPE, 'ab-dual-pane');
  assert.equal(oppositeMode('dark'), 'light');
  assert.equal(oppositeMode('light'), 'dark');

  const mocha = await readRecipeFixture('catppuccin-mocha');
  const tokyo = await readRecipeFixture('tokyo-rain');
  const snapshot = structuredClone(mocha);
  const companionLight = buildCompanionRecipe(mocha, 'light');
  assert.deepEqual(mocha, snapshot, 'buildCompanionRecipe must not mutate original recipe');
  assert.equal(companionLight.mode, 'light');
  assert.equal(companionLight.policy.scope, 'bubbles+composer');

  // 3. evaluateDualContrast matches auditRecipeContrast from src/core/contrast.mjs
  for (const [recipe, mode, persona] of [
    [mocha, 'light', 'claude'],
    [mocha, 'dark', 'claude'],
    [tokyo, 'light', 'chatgpt'],
    [tokyo, 'dark', 'chatgpt'],
  ]) {
    const dual = evaluateDualContrast(recipe, { mode, persona });
    const core = auditRecipeContrast(normalizeRecipe({ ...recipe, persona }), { mode });
    assert.equal(dual.mode, mode);
    assert.equal(dual.ok, core.ok);
    assert.equal(dual.grade, core.grade);
    assert.equal(dual.ratioText, core.minRatio.toFixed(1));
    assert.ok(['AA', 'AAA'].includes(dual.badgeGrade));
  }

  // Asymmetric dark/light contrast imbalance: light silver #cbd5e1 passes Dark AAA but fails Light!
  const imbalanced = normalizeRecipe({
    basePreset: 'imessage',
    surface: { colorSource: 'custom', accent: '#cbd5e1', opacity: 0.92 },
  });
  const darkEval = evaluateDualContrast(imbalanced, { mode: 'dark', persona: 'gemini' });
  const lightEval = evaluateDualContrast(imbalanced, { mode: 'light', persona: 'gemini' });
  assert.equal(darkEval.ok, true);
  assert.equal(darkEval.badgeGrade, 'AAA');
  assert.equal(lightEval.ok, false);
  assert.equal(lightEval.badgeGrade, 'low');
  assert.ok(lightEval.ratio < 2.0);

  // 4. Command Palette action wiring & ranking isolation
  assert.equal(DUAL_PREVIEW_PALETTE_SHORTCUTS.length, 1);
  for (const lang of ['en', 'zh']) {
    let toggled = 0;
    const dualItems = buildDualPreviewPaletteItems({ lang, active: false, onToggle: () => { toggled++; } });
    assert.equal(dualItems.length, 1);
    assert.equal(dualItems[0].id, 'action-dual-preview');
    dualItems[0].run();
    assert.equal(toggled, 1);

    const combined = [
      {
        id: 'action-toggle-mode',
        group: 'actions',
        title: lang === 'zh' ? '切换到浅色模式' : 'Switch to Light Mode',
        subtitle: 'Toggle light and dark appearance',
        keywords: ['dark', 'light', 'mode', 'toggle', '深色', '浅色'],
      },
      ...dualItems,
      ...buildMixerPaletteItems({ lang, onOpen: () => {} }),
      ...buildNativeExportPaletteItems({ lang, onSelect: () => {} }),
      ...buildImportIdePaletteItems({ lang, onOpen: () => {} }),
      ...buildShortcutsPaletteItems({ lang, onOpen: () => {} }),
      ...buildReadmeBadgePaletteItems({ lang, onCopy: () => {} }),
    ];

    assert.equal(filterPaletteItems(combined, 'dual preview')[0].item.id, 'action-dual-preview');
    assert.equal(filterPaletteItems(combined, 'Dark + Light')[0].item.id, 'action-dual-preview');
    assert.equal(filterPaletteItems(combined, '深浅同屏')[0].item.id, 'action-dual-preview');
    assert.equal(filterPaletteItems(combined, '同屏预览')[0].item.id, 'action-dual-preview');
    // Existing Studio ⌘K queries keep their exact #1 matches
    if (lang === 'en') {
      assert.equal(filterPaletteItems(combined, 'Switch to Light')[0].item.id, 'action-toggle-mode');
    }
    assert.equal(filterPaletteItems(combined, 'vscode')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'shortcuts')[0].item.id, 'action-shortcuts-help');
    assert.equal(filterPaletteItems(combined, 'import ide')[0].item.id, 'action-import-ide');
  }
});

test('Studio E2E: Dark & Light Dual-Mode Preview toggle, ⌘K trigger, live sync, WCAG pill, and clean destroy', browserRequired, async t => {
  const baseUrl = await startLocalStudio(t);
  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent');

  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=en]').click();
    window.previewDuplicateIds = () => {
      const seen = new Set();
      const dups = [];
      for (const node of document.querySelectorAll('#preview [id]')) {
        if (seen.has(node.id)) dups.push(node.id);
        seen.add(node.id);
      }
      return dups;
    };
    window.dualPaneIdCollisions = () => {
      const pane = document.getElementById('dual-preview-pane');
      if (!pane) return [];
      const outside = new Set(
        [...document.querySelectorAll('[id]')]
          .filter(node => !pane.contains(node))
          .map(node => node.id),
      );
      const seenInside = new Set();
      const collisions = [];
      for (const node of pane.querySelectorAll('[id]')) {
        if (outside.has(node.id) || seenInside.has(node.id)) collisions.push(node.id);
        seenInside.add(node.id);
      }
      return collisions;
    };
  })()`);

  // 1. Default state: Dual Mode OFF, single primary engine, zero duplicate IDs in preview
  const defaultState = await page.evaluate(`({
    pressed: document.getElementById('toggle-dual-preview').getAttribute('aria-pressed'),
    dualAttr: document.getElementById('preview').dataset.dualPreview ?? null,
    pane: document.getElementById('dual-preview-pane'),
    primaryBarHidden: document.getElementById('primary-pane-bar').hidden,
    mountedEngines: document.querySelectorAll('[data-ab-runtime="mounted"]').length,
    duplicateIds: window.previewDuplicateIds(),
  })`);
  assert.deepEqual(defaultState, {
    pressed: 'false',
    dualAttr: null,
    pane: null,
    primaryBarHidden: true,
    mountedEngines: 1,
    duplicateIds: [],
  });

  // 2. Click #toggle-dual-preview ON in dark mode -> companion mounts in light mode with zero duplicate IDs
  await page.evaluate(`(() => {
    document.querySelector('[name=mode][value=dark]').click();
    document.getElementById('toggle-dual-preview').click();
  })()`);

  const darkWithLightCompanion = await page.evaluate(`(() => {
    const pane = document.getElementById('dual-preview-pane');
    const dualChat = document.getElementById('dual-chat');
    const pill = document.getElementById('dual-contrast-pill');
    return {
      pressed: document.getElementById('toggle-dual-preview').getAttribute('aria-pressed'),
      dualAttr: document.getElementById('preview').dataset.dualPreview,
      primaryBarHidden: document.getElementById('primary-pane-bar').hidden,
      primaryTitle: document.getElementById('primary-pane-title').textContent,
      primaryMode: document.getElementById('chat').dataset.abMode,
      companionPaneMode: pane?.dataset.dualMode,
      companionTitle: document.getElementById('dual-preview-title')?.textContent,
      companionChatMode: dualChat?.dataset.abMode,
      companionScope: dualChat?.dataset.abDualScope,
      companionRuntime: dualChat?.dataset.abRuntime,
      mountedEngines: document.querySelectorAll('[data-ab-runtime="mounted"]').length,
      contrastGrade: pill?.dataset.grade,
      contrastText: document.getElementById('dual-contrast-label')?.textContent,
      duplicateIds: [...window.previewDuplicateIds(), ...window.dualPaneIdCollisions()],
    };
  })()`);
  assert.equal(darkWithLightCompanion.pressed, 'true');
  assert.equal(darkWithLightCompanion.dualAttr, 'true');
  assert.equal(darkWithLightCompanion.primaryBarHidden, false);
  assert.match(darkWithLightCompanion.primaryTitle, /Dark Preview/);
  assert.equal(darkWithLightCompanion.primaryMode, 'dark');
  assert.equal(darkWithLightCompanion.companionPaneMode, 'light');
  assert.match(darkWithLightCompanion.companionTitle, /Light Preview/);
  assert.equal(darkWithLightCompanion.companionChatMode, 'light');
  assert.equal(darkWithLightCompanion.companionScope, 'ab-dual-pane');
  assert.equal(darkWithLightCompanion.companionRuntime, 'mounted');
  assert.equal(darkWithLightCompanion.mountedEngines, 2);
  assert.ok(['AA', 'AAA'].includes(darkWithLightCompanion.contrastGrade));
  assert.match(darkWithLightCompanion.contrastText, /^(AA|AAA) · \d+\.\d:1$/);
  assert.deepEqual(darkWithLightCompanion.duplicateIds, []);

  // 3. Flip main preview to light mode -> companion automatically flips to dark mode
  await page.evaluate('document.querySelector("[name=mode][value=light]").click()');
  const lightWithDarkCompanion = await page.evaluate(`({
    primaryMode: document.getElementById('chat').dataset.abMode,
    primaryTitle: document.getElementById('primary-pane-title').textContent,
    companionPaneMode: document.getElementById('dual-preview-pane').dataset.dualMode,
    companionChatMode: document.getElementById('dual-chat').dataset.abMode,
    companionTitle: document.getElementById('dual-preview-title').textContent,
  })`);
  assert.equal(lightWithDarkCompanion.primaryMode, 'light');
  assert.match(lightWithDarkCompanion.primaryTitle, /Light Preview/);
  assert.equal(lightWithDarkCompanion.companionPaneMode, 'dark');
  assert.equal(lightWithDarkCompanion.companionChatMode, 'dark');
  assert.match(lightWithDarkCompanion.companionTitle, /Dark Preview/);

  // 4. Switch themes: catppuccin-mocha -> tokyo-rain and verify live sync & exact WCAG contrast ratio
  const mochaRecipe = await readRecipeFixture('catppuccin-mocha');
  const tokyoRecipe = await readRecipeFixture('tokyo-rain');
  const expectedMochaLight = evaluateDualContrast(mochaRecipe, { mode: 'light', persona: 'claude' });
  const expectedTokyoLight = evaluateDualContrast(tokyoRecipe, { mode: 'light', persona: 'chatgpt' });

  await page.evaluate('document.querySelector("[data-featured=catppuccin-mocha]").click()');
  await page.waitFor('document.querySelector("[data-featured=catppuccin-mocha][aria-pressed=true]")');
  const mochaSync = await page.evaluate(`({
    primarySkin: document.getElementById('chat').dataset.abSkin,
    primaryPalette: document.getElementById('chat').dataset.abPalette,
    primaryMode: document.getElementById('chat').dataset.abMode,
    dualSkin: document.getElementById('dual-chat').dataset.abSkin,
    dualPalette: document.getElementById('dual-chat').dataset.abPalette,
    dualMode: document.getElementById('dual-chat').dataset.abMode,
    dualPersona: document.getElementById('dual-chat').dataset.abPersona,
    dualContrastRatio: document.getElementById('dual-contrast-pill').dataset.ratio,
    dualContrastGrade: document.getElementById('dual-contrast-pill').dataset.grade,
  })`);
  assert.deepEqual(mochaSync, {
    primarySkin: 'qq-chibi',
    primaryPalette: 'pastel-velvet',
    primaryMode: 'dark',
    dualSkin: 'qq-chibi',
    dualPalette: 'pastel-velvet',
    dualMode: 'light',
    dualPersona: 'claude',
    dualContrastRatio: expectedMochaLight.ratioText,
    dualContrastGrade: expectedMochaLight.badgeGrade,
  });

  await page.evaluate('document.querySelector("[data-featured=tokyo-rain]").click()');
  await page.waitFor('document.querySelector("[data-featured=tokyo-rain][aria-pressed=true]")');
  const tokyoSync = await page.evaluate(`({
    primarySkin: document.getElementById('chat').dataset.abSkin,
    primaryPalette: document.getElementById('chat').dataset.abPalette,
    primaryMode: document.getElementById('chat').dataset.abMode,
    dualSkin: document.getElementById('dual-chat').dataset.abSkin,
    dualPalette: document.getElementById('dual-chat').dataset.abPalette,
    dualMode: document.getElementById('dual-chat').dataset.abMode,
    dualPersona: document.getElementById('dual-chat').dataset.abPersona,
    dualSnippet: document.querySelector('#dual-chat pre code').textContent,
    dualContrastRatio: document.getElementById('dual-contrast-pill').dataset.ratio,
    dualContrastGrade: document.getElementById('dual-contrast-pill').dataset.grade,
  })`);
  assert.equal(tokyoSync.primarySkin, 'cyber-neon');
  assert.equal(tokyoSync.primaryPalette, 'tokyo-rain');
  assert.equal(tokyoSync.primaryMode, 'dark');
  assert.equal(tokyoSync.dualSkin, 'cyber-neon');
  assert.equal(tokyoSync.dualPalette, 'tokyo-rain');
  assert.equal(tokyoSync.dualMode, 'light');
  assert.equal(tokyoSync.dualPersona, 'chatgpt');
  assert.match(tokyoSync.dualSnippet, /neon-pulse/);
  assert.equal(tokyoSync.dualContrastRatio, expectedTokyoLight.ratioText);
  assert.equal(tokyoSync.dualContrastGrade, expectedTokyoLight.badgeGrade);

  // 5. Edit custom accent (#cbd5e1) & opacity slider -> companion immediately catches light-mode contrast drop + syncs opacity + Undo restores!
  const editAndUndo = await page.evaluate(`(() => {
    const source = document.getElementById('surface-colorSource');
    source.value = 'custom';
    source.dispatchEvent(new Event('change', { bubbles: true }));
    const color = document.getElementById('surface-accent');
    color.value = '#cbd5e1';
    color.dispatchEvent(new Event('input', { bubbles: true }));
    color.dispatchEvent(new Event('change', { bubbles: true }));

    const opacity = document.getElementById('surface-opacity');
    opacity.value = '0.72';
    opacity.dispatchEvent(new Event('input', { bubbles: true }));
    opacity.dispatchEvent(new Event('change', { bubbles: true }));

    const afterEdit = {
      primaryContrastGrade: document.getElementById('contrast-pill').dataset.grade,
      dualContrastGrade: document.getElementById('dual-contrast-pill').dataset.grade,
      dualContrastLabel: document.getElementById('dual-contrast-label').textContent,
      primaryOpacity: document.getElementById('chat').style.getPropertyValue('--ab-user-opacity'),
      dualOpacity: document.getElementById('dual-chat').style.getPropertyValue('--ab-user-opacity'),
      dualAccent: document.getElementById('dual-chat').style.getPropertyValue('--ab-user-accent'),
    };

    // Also test Quick Edit slider drag + Surprise Me + Undo/Redo sync
    document.querySelector('[data-qe-target="user"]').click();
    const qeOpacity = document.getElementById('qe-opacity');
    qeOpacity.value = '0.55';
    qeOpacity.dispatchEvent(new Event('input', { bubbles: true }));
    qeOpacity.dispatchEvent(new Event('change', { bubbles: true }));
    const afterQeOpacity = document.getElementById('dual-chat').style.getPropertyValue('--ab-user-opacity');
    document.getElementById('qe-close').click();

    // Undo quick edit -> back to 0.72; Redo -> back to 0.55
    document.getElementById('undo-recipe').click();
    const afterUndoOpacity = document.getElementById('dual-chat').style.getPropertyValue('--ab-user-opacity');
    document.getElementById('redo-recipe').click();
    const afterRedoOpacity = document.getElementById('dual-chat').style.getPropertyValue('--ab-user-opacity');

    // Zen mode syncs to companion chat too
    document.getElementById('toggle-zen').click();
    const dualZenOn = document.getElementById('dual-chat').dataset.abZen;
    document.getElementById('toggle-zen').click();
    const dualZenOff = document.getElementById('dual-chat').dataset.abZen ?? null;

    // Surprise Me syncs palette & opposite mode
    document.getElementById('surprise-remix').click();
    const remixModesOpposite = document.getElementById('chat').dataset.abMode !== document.getElementById('dual-chat').dataset.abMode;
    const remixPaletteSynced = document.getElementById('chat').dataset.abPalette === document.getElementById('dual-chat').dataset.abPalette;

    return {
      afterEdit,
      afterQeOpacity,
      afterUndoOpacity,
      afterRedoOpacity,
      dualZenOn,
      dualZenOff,
      remixModesOpposite,
      remixPaletteSynced,
    };
  })()`);
  assert.ok(['AA', 'AAA'].includes(editAndUndo.afterEdit.primaryContrastGrade));
  assert.equal(editAndUndo.afterEdit.dualContrastGrade, 'low');
  assert.match(editAndUndo.afterEdit.dualContrastLabel, /^Low · 1\.\d:1$/);
  assert.equal(editAndUndo.afterEdit.primaryOpacity, '0.72');
  assert.equal(editAndUndo.afterEdit.dualOpacity, '0.72');
  assert.equal(editAndUndo.afterEdit.dualAccent, '#cbd5e1');
  assert.equal(editAndUndo.afterQeOpacity, '0.55');
  assert.equal(editAndUndo.afterUndoOpacity, '0.72');
  assert.equal(editAndUndo.afterRedoOpacity, '0.55');
  assert.equal(editAndUndo.dualZenOn, 'true');
  assert.equal(editAndUndo.dualZenOff, null);
  assert.equal(editAndUndo.remixModesOpposite, true);
  assert.equal(editAndUndo.remixPaletteSynced, true);

  // 6. Toggle OFF via #toggle-dual-preview -> cleanly destroys secondary engine & DOM with zero leaks
  await page.evaluate('document.getElementById("toggle-dual-preview").click()');
  const afterOff = await page.evaluate(`({
    pressed: document.getElementById('toggle-dual-preview').getAttribute('aria-pressed'),
    dualAttr: document.getElementById('preview').dataset.dualPreview ?? null,
    pane: document.getElementById('dual-preview-pane'),
    dualChat: document.getElementById('dual-chat'),
    primaryBarHidden: document.getElementById('primary-pane-bar').hidden,
    mountedEngines: document.querySelectorAll('[data-ab-runtime="mounted"]').length,
    duplicateIds: window.previewDuplicateIds(),
  })`);
  assert.deepEqual(afterOff, {
    pressed: 'false',
    dualAttr: null,
    pane: null,
    dualChat: null,
    primaryBarHidden: true,
    mountedEngines: 1,
    duplicateIds: [],
  });

  // 7. Toggle ON & OFF via ⌘K Command Palette in EN and ZH
  const cmdkRoundTrip = await page.evaluate(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    const input = document.getElementById('ab-cmdk-input');
    input.value = 'Toggle Dark + Light dual preview';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const enMatchId = document.querySelector('#ab-cmdk-list [aria-selected="true"]')?.dataset.cmdkId;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const onAfterEn = Boolean(document.getElementById('dual-preview-pane')) && document.querySelectorAll('[data-ab-runtime="mounted"]').length === 2;

    // Switch to ZH and verify Chinese copy + toggle OFF via Ctrl+K ("切换深浅同屏预览")
    document.querySelector('[name=lang][value=zh]').click();
    const zhToggleLabel = document.getElementById('toggle-dual-preview').textContent.trim();
    const zhCompanionTitle = document.getElementById('dual-preview-title').textContent;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    input.value = '切换深浅同屏预览';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const zhMatchId = document.querySelector('#ab-cmdk-list [aria-selected="true"]')?.dataset.cmdkId;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const offAfterZh = document.getElementById('dual-preview-pane') === null && document.querySelectorAll('[data-ab-runtime="mounted"]').length === 1;

    return { enMatchId, onAfterEn, zhToggleLabel, zhCompanionTitle, zhMatchId, offAfterZh };
  })()`);
  assert.equal(cmdkRoundTrip.enMatchId, 'action-dual-preview');
  assert.equal(cmdkRoundTrip.onAfterEn, true);
  assert.equal(cmdkRoundTrip.zhToggleLabel, '深浅同屏');
  assert.match(cmdkRoundTrip.zhCompanionTitle, /(深色预览|浅色预览)/);
  assert.equal(cmdkRoundTrip.zhMatchId, 'action-dual-preview');
  assert.equal(cmdkRoundTrip.offAfterZh, true);

  assert.deepEqual(page.errors, []);
});

test('Online Studio build:studio passes strict CSP and Dual-Mode Preview layout has zero overflow across 320/390/960/1280/1440 in dark & light', browserRequired, async t => {
  const out = await tempDir(t, 'ab-dual-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const required of [
    'playground/dual-preview.mjs',
    'playground/dual-preview.css',
    'src/core/contrast.mjs',
  ]) {
    assert.ok(files.includes(required), `Online Studio build missing ${required}`);
  }

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.getElementById("toggle-dual-preview") && document.getElementById("ab-cmdk-dialog")');

  const studioPath = new URL(url).pathname;
  const matrix = [];
  for (const width of [320, 390, 960, 1280, 1440]) {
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
        doc.getElementById('toggle-dual-preview').click();
        for (let i = 0; i < 80 && !doc.getElementById('dual-chat')?.dataset.abMode; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        const primaryRect = doc.querySelector('.dual-primary-pane').getBoundingClientRect();
        const dualRect = doc.getElementById('dual-preview-pane').getBoundingClientRect();
        const previewRect = doc.getElementById('preview').getBoundingClientRect();
        const pageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const previewOverflow = doc.getElementById('preview').scrollWidth - doc.getElementById('preview').clientWidth;
        const primaryMode = doc.getElementById('chat').dataset.abMode;
        const dualMode = doc.getElementById('dual-chat').dataset.abMode;
        const contrastText = doc.getElementById('dual-contrast-label').textContent;
        frame.remove();
        return {
          width: ${width},
          mode: ${JSON.stringify(mode)},
          primaryMode,
          dualMode,
          contrastText,
          pageOverflow,
          previewOverflow,
          sideBySide: Math.abs(dualRect.top - primaryRect.top) <= 2 && dualRect.left >= primaryRect.right - 2,
          stacked: dualRect.top >= primaryRect.bottom - 1 && Math.abs(dualRect.left - primaryRect.left) <= 2,
          fitsPreview: dualRect.right <= previewRect.right + 1 && primaryRect.left >= previewRect.left - 1,
        };
      })()`);
      matrix.push(row);
    }
  }

  for (const row of matrix) {
    assert.equal(row.primaryMode, row.mode, `Primary mode mismatch at ${row.width}px ${row.mode}`);
    assert.equal(row.dualMode, oppositeMode(row.mode), `Companion mode must be opposite at ${row.width}px ${row.mode}`);
    assert.match(row.contrastText, /^(AA|AAA|Low) · \d+\.\d:1$/);
    assert.ok(row.pageOverflow <= 1, `Page horizontal overflow at ${row.width}px ${row.mode}: +${row.pageOverflow}px`);
    assert.ok(row.previewOverflow <= 1, `Preview horizontal overflow at ${row.width}px ${row.mode}: +${row.previewOverflow}px`);
    assert.equal(row.fitsPreview, true, `Dual panes exceeded preview container at ${row.width}px ${row.mode}`);
    if (row.width >= 960) {
      assert.equal(row.sideBySide, true, `Expected 2-column side-by-side layout at ${row.width}px ${row.mode}`);
    } else {
      assert.equal(row.stacked, true, `Expected vertical stacked layout at ${row.width}px ${row.mode}`);
    }
  }

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

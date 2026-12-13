import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { diffRecipes, formatRecipeDiffText } from '../src/core/diff.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  MIXER_PALETTE_SHORTCUTS,
  buildMixerPaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
import {
  CURRENT_DRAFT_ID,
  BASE_PRESET_REF_ID,
  MIXER_LAYERS,
  isHexColorValue,
  blendRecipes,
  revertDiffLayer,
  boostRecipeContrastAAA,
  previewBlendedRecipe,
  pickDefaultThemeB,
} from '../playground/theme-mixer.mjs';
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

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6ioAAAAASUVORK5CYII=';

async function tempDir(t, prefix = 'ab-mixer-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-mixer-local-');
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
  const page = THEME_PAGES.find(item => item.id === id);
  assert.ok(page, `Expected theme page "${id}" in THEME_PAGES`);
  if (page.preset) {
    return normalizeRecipe({ basePreset: page.id, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } });
  }
  const raw = JSON.parse(await readFile(resolve('examples/recipes', `${id}.json`), 'utf8'));
  return normalizeRecipe(raw, { strict: true });
}

test('theme-mixer core helpers: layer blending, selective revert, live WCAG audit, ⌘K shortcuts, and browser safety', async () => {
  // 1. Browser safety + zero unsafe DOM sinks in touched modules
  for (const rel of ['playground/theme-mixer.mjs', 'playground/playground.mjs', 'playground/command-palette.mjs', 'playground/i18n.mjs']) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(src, /\.innerHTML\s*[+]?=/, `Forbidden innerHTML assignment in ${rel}`);
  }
  const mixerCss = await readFile(resolve('playground/theme-mixer.css'), 'utf8');
  assert.match(mixerCss, /@media[^{]*prefers-reduced-motion\s*:\s*reduce/);

  // 2. Pure layer blending across all 5 visual layers
  assert.deepEqual(MIXER_LAYERS, ['surface', 'backdrop', 'typingFx', 'ornaments', 'mascot']);
  const starship = await readRecipeFixture('starship');
  const kyoto = await readRecipeFixture('kyoto-autumn');
  const snapshotA = structuredClone(starship);
  const snapshotB = structuredClone(kyoto);

  const mixed = blendRecipes(starship, kyoto, {
    surface: 'A',
    backdrop: 'B',
    typingFx: 'B',
    ornaments: 'A',
    mascot: 'B',
  });
  assert.deepEqual(starship, snapshotA, 'blendRecipes must not mutate recipeA');
  assert.deepEqual(kyoto, snapshotB, 'blendRecipes must not mutate recipeB');
  assert.deepEqual(mixed, normalizeRecipe(mixed, { strict: true }));
  assert.equal(mixed.basePreset, starship.basePreset);
  assert.deepEqual(mixed.surface, starship.surface);
  assert.deepEqual(mixed.backdrop, kyoto.backdrop);
  assert.deepEqual(mixed.typingFx, kyoto.typingFx);
  assert.deepEqual(mixed.ornaments, starship.ornaments);
  assert.deepEqual(mixed.mascot, kyoto.mascot);

  // When surface comes from B, basePreset follows B so skin CSS matches B's surface
  const surfaceFromB = blendRecipes(starship, kyoto, {
    surface: 'B',
    backdrop: 'A',
    typingFx: 'A',
    ornaments: 'B',
    mascot: 'A',
  });
  assert.equal(surfaceFromB.basePreset, kyoto.basePreset);
  assert.deepEqual(surfaceFromB.surface, kyoto.surface);
  assert.deepEqual(surfaceFromB.backdrop, starship.backdrop);
  assert.deepEqual(surfaceFromB.typingFx, starship.typingFx);
  assert.deepEqual(surfaceFromB.ornaments, kyoto.ornaments);
  assert.deepEqual(surfaceFromB.mascot, starship.mascot);

  // 3. Selective per-layer revert restores ONLY the targeted layer
  const baseRef = normalizeRecipe({ basePreset: 'cyber-neon', mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } });
  const customDraft = normalizeRecipe({
    basePreset: 'cyber-neon',
    mode: 'dark',
    surface: { colorSource: 'custom', accent: '#7aa2f7', opacity: 0.86, blur: 12, user: { accent: '#c4a7e7', colorSource: 'custom' } },
    backdrop: { effect: 'sakura-rain', ambient: 'aurora', intensity: 0.72, forceEffect: true },
    typingFx: { effect: 'maple-fall', anchor: 'caret', palette: 'custom', accent: '#f4ad45', intensity: 0.8 },
    ornaments: { tail: 'persona-chibi', cornerCharm: 'sakura-blossom', composerTop: 'sakura-twig' },
    mascot: {
      scale: 1.2,
      nameplate: 'stamp',
      customAvatars: { gemini: { default: TINY_PNG } },
      modelBindings: [{ id: 'custom-bot', name: 'Custom Bot', character: 'claude', match: ['custom-bot'], accent: '#4ec6ae' }],
    },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'strict' },
  });

  for (const targetLayer of ['backdrop', 'typingFx', 'surface', 'ornaments', 'mascot', 'models', 'policy', 'core']) {
    const reverted = revertDiffLayer(customDraft, baseRef, targetLayer);
    assert.equal(diffRecipes(baseRef, reverted, { layers: [targetLayer] }).equal, true, `Layer "${targetLayer}" must match reference after revert`);
    for (const other of ['backdrop', 'typingFx', 'surface', 'ornaments', 'mascot', 'models', 'policy', 'core']) {
      if (other === targetLayer) continue;
      assert.equal(
        diffRecipes(customDraft, reverted, { layers: [other] }).equal,
        true,
        `Reverting "${targetLayer}" must not alter "${other}"`,
      );
    }
  }
  assert.throws(() => revertDiffLayer(customDraft, baseRef, 'unknown-layer'), TypeError);

  // 4. Live contrast preview & hex detection
  assert.equal(isHexColorValue('#7aa2f7'), true);
  assert.equal(isHexColorValue('#fff'), true);
  assert.equal(isHexColorValue('starship'), false);
  const previewOk = previewBlendedRecipe(mixed, { mode: 'dark', surfaceThemeId: 'starship' });
  const realAudit = auditRecipeContrast(mixed, { mode: 'dark' });
  assert.equal(previewOk.grade, realAudit.grade);
  assert.equal(previewOk.minRatio, realAudit.minRatio);
  assert.equal(previewOk.ok, realAudit.ok);
  assert.equal(previewOk.swatches.length, 5);
  for (const sw of previewOk.swatches) {
    assert.equal(isHexColorValue(sw.hex), true, `Swatch ${sw.key} must be valid HEX: ${sw.hex}`);
  }

  const lowContrast = normalizeRecipe({ basePreset: 'imessage', surface: { colorSource: 'custom', accent: '#232436', opacity: 0.92 } });
  const previewLow = previewBlendedRecipe(lowContrast, { mode: 'dark' });
  assert.equal(previewLow.ok, false);
  assert.ok(['WARN', 'FAIL'].includes(previewLow.grade));
  assert.ok(previewLow.dualContrast.dark && previewLow.dualContrast.light);

  // 4b. 1-click WCAG AAA Contrast Boost upgrades custom low-contrast AND all 30 catalog themes cleanly
  const lowSnapshot = structuredClone(lowContrast);
  const boostedLow = boostRecipeContrastAAA(lowContrast, { mode: 'dark' });
  assert.deepEqual(lowContrast, lowSnapshot, 'boostRecipeContrastAAA must not mutate input');
  assert.equal(boostedLow.changed, true);
  assert.ok(boostedLow.before.active.minRatio < 4.5);
  assert.ok(boostedLow.after.active.minRatio >= 7.0, `Expected AAA >= 7.0, got ${boostedLow.after.active.minRatio}`);
  assert.equal(boostedLow.after.active.grade, 'AAA');
  assert.deepEqual(boostedLow.recipe, normalizeRecipe(boostedLow.recipe, { strict: true }));

  // Every single one of the 30 catalog themes reaches BOTH Dark AAA AND Light AAA
  for (const page of THEME_PAGES) {
    const base = await readRecipeFixture(page.id);
    const boosted = boostRecipeContrastAAA(base, { mode: 'dark' });
    assert.ok(boosted.after.dark.minRatio >= 7.0, `${page.id} dark boost ${boosted.after.dark.minRatio} < 7.0`);
    assert.ok(boosted.after.light.minRatio >= 7.0, `${page.id} light boost ${boosted.after.light.minRatio} < 7.0`);
    assert.equal(boosted.after.dark.grade, 'AAA');
    assert.equal(boosted.after.light.grade, 'AAA');
  }

  // Default Theme B picker chooses a contrasting theme dynamically from THEME_PAGES
  const defaultB = pickDefaultThemeB(starship);
  assert.ok(THEME_PAGES.some(p => p.id === defaultB));
  assert.notEqual(defaultB, starship.basePreset);
  assert.notEqual(defaultB, CURRENT_DRAFT_ID);
  assert.notEqual(defaultB, BASE_PRESET_REF_ID);

  // 5. Command Palette shortcuts cover Theme Mixer & Recipe Diff in EN and ZH
  assert.deepEqual(MIXER_PALETTE_SHORTCUTS.map(s => s.tab), ['blend', 'diff']);
  for (const lang of ['en', 'zh']) {
    const opened = [];
    const items = buildMixerPaletteItems({ lang, onOpen: tab => opened.push(tab) });
    assert.equal(items.length, 2);
    for (const item of items) {
      assert.equal(item.group, 'actions');
      assert.equal(item.keepFocusAfter, true);
      item.run();
    }
    assert.deepEqual(opened, ['blend', 'diff']);
    assert.equal(filterPaletteItems(items, 'blend')[0].item.id, 'action-theme-mixer');
    assert.equal(filterPaletteItems(items, '混搭')[0].item.id, 'action-theme-mixer');
    assert.equal(filterPaletteItems(items, 'diff')[0].item.id, 'action-recipe-diff');
    assert.equal(filterPaletteItems(items, '配方差异')[0].item.id, 'action-recipe-diff');
  }
});

test('Studio Theme Mixer & Visual Diff: open via button and ⌘K, blend + swap + apply + undo, diff + hex swatches + Copy Markdown + Revert Layer', browserRequired, async t => {
  const baseUrl = await startLocalStudio(t);
  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent');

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

  const starshipExpected = await readRecipeFixture('starship');
  const kyotoExpected = await readRecipeFixture('kyoto-autumn');
  const initialRecipe = await page.evaluate('readRecipe()');

  // 1. Open Theme Mixer via #open-mixer button and verify accessible modal + dynamic THEME_PAGES population
  await page.evaluate('document.getElementById("open-mixer").click()');
  await page.waitFor('document.getElementById("mixer-dialog")?.open && document.querySelectorAll("#mixer-swatches .mx-swatch-dot").length === 5');

  const initialModal = await page.evaluate(`(() => {
    const dlg = document.getElementById('mixer-dialog');
    const aOpts = [...document.querySelectorAll('#mixer-theme-a option')].map(o => o.value);
    const bOpts = [...document.querySelectorAll('#mixer-theme-b option')].map(o => o.value);
    const refOpts = [...document.querySelectorAll('#mixer-diff-ref option')].map(o => o.value);
    return {
      open: dlg.open,
      role: dlg.getAttribute('role'),
      modal: dlg.getAttribute('aria-modal'),
      blendSelected: document.getElementById('mixer-tab-blend').getAttribute('aria-selected'),
      diffSelected: document.getElementById('mixer-tab-diff').getAttribute('aria-selected'),
      aCount: aOpts.length,
      bCount: bOpts.length,
      refCount: refOpts.length,
      aStartsWithCurrent: aOpts[0],
      refStartsWithBase: refOpts[0],
      layerCount: document.querySelectorAll('#mixer-layer-matrix .mx-layer-row').length,
      swatchCount: document.querySelectorAll('#mixer-swatches .mx-swatch-dot').length,
      contrastGrade: document.getElementById('mixer-contrast-badge').dataset.grade,
      contrastText: document.getElementById('mixer-contrast-badge').textContent,
    };
  })()`);

  assert.deepEqual(initialModal, {
    open: true,
    role: 'dialog',
    modal: 'true',
    blendSelected: 'true',
    diffSelected: 'false',
    aCount: THEME_PAGES.length + 1,
    bCount: THEME_PAGES.length + 1,
    refCount: THEME_PAGES.length + 1,
    aStartsWithCurrent: CURRENT_DRAFT_ID,
    refStartsWithBase: BASE_PRESET_REF_ID,
    layerCount: 5,
    swatchCount: 5,
    contrastGrade: initialModal.contrastGrade,
    contrastText: initialModal.contrastText,
  });
  assert.ok(['AAA', 'AA'].includes(initialModal.contrastGrade));
  assert.match(initialModal.contrastText, /WCAG (AAA|AA) · \d+\.\d:1/);

  // 2. Pick Theme A = starship, Theme B = kyoto-autumn, verify Swap A <-> B, then blend specific layers
  await page.evaluate(`(() => {
    const selA = document.getElementById('mixer-theme-a');
    const selB = document.getElementById('mixer-theme-b');
    selA.value = 'starship';
    selA.dispatchEvent(new Event('change', { bubbles: true }));
    selB.value = 'kyoto-autumn';
    selB.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await page.waitFor('!document.getElementById("mixer-apply").disabled');

  // Test Swap A <-> B and swap back
  const swapCheck = await page.evaluate(`(() => {
    document.getElementById('mixer-swap').click();
    const afterSwap = {
      a: document.getElementById('mixer-theme-a').value,
      b: document.getElementById('mixer-theme-b').value,
    };
    document.getElementById('mixer-swap').click();
    const restored = {
      a: document.getElementById('mixer-theme-a').value,
      b: document.getElementById('mixer-theme-b').value,
    };
    return { afterSwap, restored };
  })()`);
  assert.deepEqual(swapCheck, {
    afterSwap: { a: 'kyoto-autumn', b: 'starship' },
    restored: { a: 'starship', b: 'kyoto-autumn' },
  });

  // Set explicit layer matrix: surface=A (starship), backdrop=B (kyoto), typingFx=B (kyoto), ornaments=A (starship), mascot=B (kyoto)
  await page.evaluate(`(() => {
    const picks = { surface: 'A', backdrop: 'B', typingFx: 'B', ornaments: 'A', mascot: 'B' };
    for (const [layer, side] of Object.entries(picks)) {
      document.querySelector('[data-mixer-layer="' + layer + '"][data-mixer-source="' + side + '"]').click();
    }
  })()`);

  const preApplyChips = await page.evaluate(`
    [...document.querySelectorAll('#mixer-mini-chips .mx-mini-chip')].map(n => [n.dataset.layer, n.dataset.side])
  `);
  assert.deepEqual(preApplyChips, [
    ['surface', 'A'],
    ['backdrop', 'B'],
    ['typingFx', 'B'],
    ['ornaments', 'A'],
    ['mascot', 'B'],
  ]);

  // Apply Blended Theme and verify Studio recipe + live preview DOM reflect exact chosen layers
  await page.evaluate('document.getElementById("mixer-apply").click()');
  await page.waitFor('!document.getElementById("mixer-dialog").open');

  const appliedRecipe = await page.evaluate('readRecipe()');
  const expectedBlend = blendRecipes(starshipExpected, kyotoExpected, {
    surface: 'A',
    backdrop: 'B',
    typingFx: 'B',
    ornaments: 'A',
    mascot: 'B',
  });
  assert.deepEqual(appliedRecipe, expectedBlend);

  const liveChatAttrs = await page.evaluate(`(() => {
    const chat = document.getElementById('chat');
    return {
      skin: chat.dataset.abSkin,
      palette: chat.dataset.abPalette,
      ambient: chat.dataset.abAmbientMode,
      nameplate: chat.dataset.abNameplate,
      sampleTyping: document.getElementById('sample-typing').textContent,
      undoDisabled: document.getElementById('undo-recipe').disabled,
    };
  })()`);
  assert.equal(liveChatAttrs.skin, starshipExpected.basePreset);
  assert.equal(liveChatAttrs.palette, starshipExpected.surface.palette);
  assert.equal(liveChatAttrs.ambient, kyotoExpected.backdrop.ambient);
  assert.equal(liveChatAttrs.nameplate, kyotoExpected.mascot.nameplate);
  assert.equal(liveChatAttrs.sampleTyping, `'${kyotoExpected.typingFx.effect}'`);
  assert.equal(liveChatAttrs.undoDisabled, false);

  // Verify Studio Undo cleanly restores the exact pre-blend recipe in 1 click!
  await page.evaluate('document.getElementById("undo-recipe").click()');
  assert.deepEqual(await page.evaluate('readRecipe()'), initialRecipe);

  // 3. Customize multiple layers (including HEX color diff) and open Visual Recipe Diff via ⌘K!
  await page.evaluate(`(() => {
    document.querySelector('[data-featured="tokyo-night-storm"]').click();
  })()`);
  await page.waitFor('document.querySelector("[data-featured=tokyo-night-storm][aria-pressed=true]")');

  // Also tweak typingFx accent to a distinct HEX color and backdrop effect so multiple layers have clear diffs
  await page.evaluate(`(() => {
    const fxPalette = document.getElementById('typingFx-palette');
    fxPalette.value = 'custom';
    fxPalette.dispatchEvent(new Event('change', { bubbles: true }));
    const fxColor = document.getElementById('typingFx-accent');
    fxColor.value = '#ff6b9d';
    fxColor.dispatchEvent(new Event('input', { bubbles: true }));
    fxColor.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);

  const draftBeforeDiff = await page.evaluate('readRecipe()');
  const baseForDraft = normalizeRecipe({ basePreset: draftBeforeDiff.basePreset, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } });
  const expectedDiff = diffRecipes(baseForDraft, draftBeforeDiff);
  assert.ok(expectedDiff.layersChanged.includes('surface'), 'Expected surface changes vs base preset');
  assert.ok(expectedDiff.layersChanged.includes('backdrop'), 'Expected backdrop changes vs base preset');
  assert.ok(expectedDiff.layersChanged.includes('typingFx'), 'Expected typingFx changes vs base preset');

  // Launch Visual Recipe Diff directly via ⌘K Command Palette
  await page.evaluate(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    const input = document.getElementById('ab-cmdk-input');
    input.value = 'Inspect recipe diff';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await page.waitFor('document.getElementById("mixer-dialog")?.open && document.getElementById("mixer-tab-diff").getAttribute("aria-selected") === "true" && document.querySelectorAll("#mixer-diff-list .mx-diff-row").length > 0');

  const diffUi = await page.evaluate(`(() => ({
    paletteOpen: document.getElementById('ab-cmdk-dialog').open,
    blendHidden: document.getElementById('mixer-panel-blend').hidden,
    diffHidden: document.getElementById('mixer-panel-diff').hidden,
    badgeCount: Number(document.getElementById('mixer-diff-count-badge').textContent),
    layers: [...document.querySelectorAll('#mixer-diff-list .mx-diff-group')].map(n => n.dataset.diffLayer),
    paths: [...document.querySelectorAll('#mixer-diff-list .mx-diff-row')].map(n => n.dataset.diffPath),
    hexSwatches: [...document.querySelectorAll('#mixer-diff-list .mx-hex-swatch')].map(n => n.dataset.hex),
  }))()`);

  assert.equal(diffUi.paletteOpen, false);
  assert.equal(diffUi.blendHidden, true);
  assert.equal(diffUi.diffHidden, false);
  assert.equal(diffUi.badgeCount, expectedDiff.count);
  assert.deepEqual(diffUi.layers, expectedDiff.layersChanged);
  assert.deepEqual(diffUi.paths, expectedDiff.changes.map(c => c.path));
  assert.ok(diffUi.hexSwatches.includes('#ff6b9d'), `Expected #ff6b9d hex swatch in diff UI, got: ${JSON.stringify(diffUi.hexSwatches)}`);
  assert.ok(diffUi.hexSwatches.length >= 2, 'Expected multiple HEX swatches for color diffs');

  // 4. Test Copy Markdown Diff (clipboard success + clipboard fallback)
  const mdCopy = await page.evaluate(`(async () => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { copied = text; } },
    });
    document.getElementById('mixer-diff-copy').click();
    await new Promise(r => setTimeout(r, 20));
    const statusOk = document.getElementById('mixer-status').textContent;

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('denied'); } },
    });
    document.getElementById('mixer-diff-copy').click();
    await new Promise(r => setTimeout(r, 20));
    const fallbackVisible = !document.getElementById('mixer-diff-fallback-wrap').hidden;
    const fallbackText = document.getElementById('mixer-diff-fallback').value;
    return { copied, statusOk, fallbackVisible, fallbackText };
  })()`);

  const expectedMarkdown = formatRecipeDiffText(expectedDiff, {
    format: 'markdown',
    title: 'Base Preset (Cyber Neon) → Current Draft',
  });
  assert.equal(mdCopy.copied, expectedMarkdown);
  assert.match(mdCopy.statusOk, /copied/i);
  assert.equal(mdCopy.fallbackVisible, true);
  assert.equal(mdCopy.fallbackText, expectedMarkdown);

  // 4b. Test layer chip filtering & switching reference theme to a catalog theme (catppuccin-mocha) + keyboard tab nav
  const chipAndRef = await page.evaluate(`(async () => {
    const surfaceChip = document.querySelector('#mixer-diff-chips [data-diff-filter="surface"]');
    surfaceChip.click();
    const filteredLayers = [...document.querySelectorAll('#mixer-diff-list .mx-diff-group')].map(n => n.dataset.diffLayer);
    document.querySelector('#mixer-diff-chips [data-diff-filter="all"]').click();

    const refSel = document.getElementById('mixer-diff-ref');
    refSel.value = 'catppuccin-mocha';
    refSel.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 80 && !document.getElementById('mixer-diff-direction').textContent.includes('Catppuccin Mocha'); i++) {
      await new Promise(r => setTimeout(r, 25));
    }
    const vsMochaDirection = document.getElementById('mixer-diff-direction').textContent;
    const vsMochaCount = Number(document.getElementById('mixer-diff-count-badge').textContent);

    refSel.value = '__base__';
    refSel.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 80 && !document.getElementById('mixer-diff-direction').textContent.includes('Base Preset'); i++) {
      await new Promise(r => setTimeout(r, 25));
    }

    // Keyboard tab switch: ArrowLeft from diff -> blend, ArrowRight -> diff
    const tabs = document.getElementById('mixer-tabs');
    document.getElementById('mixer-tab-diff').focus();
    tabs.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    const afterLeft = document.activeElement.dataset.mixerTab;
    tabs.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    const afterRight = document.activeElement.dataset.mixerTab;
    return { filteredLayers, vsMochaDirection, vsMochaCount, afterLeft, afterRight };
  })()`);
  const mochaRecipe = await readRecipeFixture('catppuccin-mocha');
  assert.deepEqual(chipAndRef.filteredLayers, ['surface']);
  assert.match(chipAndRef.vsMochaDirection, /Catppuccin Mocha/);
  assert.equal(chipAndRef.vsMochaCount, diffRecipes(mochaRecipe, draftBeforeDiff).count);
  assert.equal(chipAndRef.afterLeft, 'blend');
  assert.equal(chipAndRef.afterRight, 'diff');

  // 5. Test selective per-layer Revert Layer: revert ONLY backdrop, verify surface & typingFx remain intact, and Studio Undo restores it!
  await page.evaluate('document.querySelector("[data-revert-layer=backdrop]").click()');
  const afterRevert = await page.evaluate(`(() => ({
    recipe: readRecipe(),
    remainingLayers: [...document.querySelectorAll('#mixer-diff-list .mx-diff-group')].map(n => n.dataset.diffLayer),
    status: document.getElementById('mixer-status').textContent,
  }))()`);

  assert.equal(diffRecipes(baseForDraft, afterRevert.recipe, { layers: ['backdrop'] }).equal, true, 'Backdrop layer must now match base preset');
  assert.equal(diffRecipes(draftBeforeDiff, afterRevert.recipe, { layers: ['surface'] }).equal, true, 'Surface colors must be untouched');
  assert.equal(diffRecipes(draftBeforeDiff, afterRevert.recipe, { layers: ['typingFx'] }).equal, true, 'Typing FX must be untouched');
  assert.equal(afterRevert.remainingLayers.includes('backdrop'), false);
  assert.equal(afterRevert.remainingLayers.includes('surface'), true);
  assert.equal(afterRevert.remainingLayers.includes('typingFx'), true);
  assert.match(afterRevert.status, /Reverted Backdrop/i);

  // Close modal and click Studio Undo -> restores backdrop cleanly!
  await page.evaluate(`(() => {
    document.getElementById('mixer-close').click();
    document.getElementById('undo-recipe').click();
  })()`);
  assert.deepEqual(await page.evaluate('readRecipe()'), draftBeforeDiff);

  // 6. Test ZH locale + launching Theme Blender via ⌘K ("主题混搭") + Dual WCAG pills & 1-Click AAA Contrast Boost
  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=zh]').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    const input = document.getElementById('ab-cmdk-input');
    input.value = '主题混搭';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await page.waitFor('document.getElementById("mixer-dialog")?.open && document.getElementById("mixer-tab-blend").getAttribute("aria-selected") === "true"');
  const zhCheck = await page.evaluate(`({
    title: document.getElementById('mixer-title').textContent,
    applyLabel: document.getElementById('mixer-apply').textContent,
    triggerLabel: document.getElementById('open-mixer').textContent,
    darkPill: document.getElementById('mixer-contrast-dark')?.textContent,
    lightPill: document.getElementById('mixer-contrast-light')?.textContent,
    boostLabel: document.getElementById('mixer-boost-aaa')?.textContent,
  })`);
  assert.match(zhCheck.title, /主题混搭/);
  assert.match(zhCheck.applyLabel, /应用混搭/);
  assert.equal(zhCheck.triggerLabel, '混搭与对比');
  assert.match(zhCheck.darkPill, /深色 (AAA|AA|WARN|FAIL) · \d+\.\d:1/);
  assert.match(zhCheck.lightPill, /浅色 (AAA|AA|WARN|FAIL) · \d+\.\d:1/);
  assert.match(zhCheck.boostLabel, /AAA/);

  // Pick starship x kyoto-autumn (initially AA in Dark & Light), click 1-click AAA Contrast Boost, verify BOTH Dark & Light reach AAA + Apply + Undo!
  await page.evaluate(`(() => {
    const selA = document.getElementById('mixer-theme-a');
    const selB = document.getElementById('mixer-theme-b');
    selA.value = 'starship';
    selA.dispatchEvent(new Event('change', { bubbles: true }));
    selB.value = 'kyoto-autumn';
    selB.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await page.waitFor('!document.getElementById("mixer-apply").disabled');

  const aaaE2E = await page.evaluate(`(() => {
    const beforeDark = {
      grade: document.getElementById('mixer-contrast-dark').dataset.grade,
      ratio: Number(document.getElementById('mixer-contrast-dark').dataset.ratio),
    };
    const beforeLight = {
      grade: document.getElementById('mixer-contrast-light').dataset.grade,
      ratio: Number(document.getElementById('mixer-contrast-light').dataset.ratio),
    };
    document.getElementById('mixer-boost-aaa').click();
    return {
      beforeDark,
      beforeLight,
      afterDark: {
        grade: document.getElementById('mixer-contrast-dark').dataset.grade,
        ratio: Number(document.getElementById('mixer-contrast-dark').dataset.ratio),
      },
      afterLight: {
        grade: document.getElementById('mixer-contrast-light').dataset.grade,
        ratio: Number(document.getElementById('mixer-contrast-light').dataset.ratio),
      },
      status: document.getElementById('mixer-status').textContent,
      meta: document.getElementById('mixer-blend-meta').textContent,
      boostedFlag: document.getElementById('mixer-boost-aaa').dataset.boosted,
    };
  })()`);

  assert.equal(aaaE2E.beforeDark.grade, 'AA');
  assert.equal(aaaE2E.beforeLight.grade, 'AA');
  assert.equal(aaaE2E.afterDark.grade, 'AAA');
  assert.equal(aaaE2E.afterLight.grade, 'AAA');
  assert.ok(aaaE2E.afterDark.ratio >= 7.0);
  assert.ok(aaaE2E.afterLight.ratio >= 7.0);
  assert.equal(aaaE2E.boostedFlag, 'true');
  assert.match(aaaE2E.status, /→/);
  assert.match(aaaE2E.meta, /→/);

  // Apply boosted blend to Studio and verify real auditRecipeContrast passes AAA in both modes + Undo restores cleanly
  const beforeBoostApply = await page.evaluate('readRecipe()');
  await page.evaluate('document.getElementById("mixer-apply").click()');
  await page.waitFor('!document.getElementById("mixer-dialog").open');
  const boostedStudioRecipe = await page.evaluate('readRecipe()');
  assert.equal(auditRecipeContrast(boostedStudioRecipe, { mode: 'dark', minRatio: 7.0 }).ok, true);
  assert.equal(auditRecipeContrast(boostedStudioRecipe, { mode: 'light', minRatio: 7.0 }).ok, true);
  await page.evaluate('document.getElementById("undo-recipe").click()');
  assert.deepEqual(await page.evaluate('readRecipe()'), beforeBoostApply);

  assert.deepEqual(page.errors, []);
});

test('Online Studio build:studio passes strict CSP and Theme Mixer / Visual Diff have zero horizontal overflow across 320/390/1280/1440 in dark & light', browserRequired, async t => {
  const out = await tempDir(t, 'ab-mixer-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const required of [
    'playground/theme-mixer.mjs',
    'playground/theme-mixer.css',
    'src/core/diff.mjs',
    'src/core/contrast.mjs',
  ]) {
    assert.ok(files.includes(required), `Online Studio build missing ${required}`);
  }

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.querySelector("#open-mixer") && document.querySelector("#ab-cmdk-dialog")');

  const studioPath = new URL(url).pathname;
  const matrix = [];
  for (const width of [320, 390, 1280, 1440]) {
    for (const mode of ['dark', 'light']) {
      const row = await host.evaluate(`(async () => {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;height:860px;border:0;width:${width}px';
        frame.src = ${JSON.stringify(studioPath)};
        document.body.append(frame);
        await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
        const doc = frame.contentDocument;
        for (let i = 0; i < 200 && doc.querySelectorAll('#featured-strip .swatch').length < ${THEME_PAGES.length}; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        doc.querySelector('[name=mode][value=${mode}]').click();
        doc.querySelector('[data-featured="tokyo-night-storm"]').click();
        for (let i = 0; i < 80 && !doc.querySelector('[data-featured="tokyo-night-storm"][aria-pressed="true"]'); i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        doc.getElementById('open-mixer').click();
        for (let i = 0; i < 120 && !(doc.getElementById('mixer-dialog')?.open && doc.querySelectorAll('#mixer-swatches .mx-swatch-dot').length === 5); i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        const dlg = doc.getElementById('mixer-dialog');
        const body = dlg.querySelector('.mx-body');
        const blendRect = dlg.getBoundingClientRect();
        const blendPageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const blendDialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        const blendBodyOverflow = body.scrollWidth - body.clientWidth;

        // Switch to Visual Diff tab and measure overflow there too
        doc.getElementById('mixer-tab-diff').click();
        for (let i = 0; i < 80 && doc.querySelectorAll('#mixer-diff-list .mx-diff-row').length === 0; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        const diffRect = dlg.getBoundingClientRect();
        const diffPageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const diffDialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        const diffBodyOverflow = body.scrollWidth - body.clientWidth;
        const diffRowCount = doc.querySelectorAll('#mixer-diff-list .mx-diff-row').length;

        frame.remove();
        return {
          width: ${width},
          mode: ${JSON.stringify(mode)},
          blendPageOverflow,
          blendDialogOverflow,
          blendBodyOverflow,
          blendFits: blendRect.width <= ${width} && blendRect.left >= -1 && blendRect.right <= ${width} + 1,
          diffPageOverflow,
          diffDialogOverflow,
          diffBodyOverflow,
          diffFits: diffRect.width <= ${width} && diffRect.left >= -1 && diffRect.right <= ${width} + 1,
          diffRowCount,
        };
      })()`);
      matrix.push(row);
    }
  }

  for (const row of matrix) {
    assert.ok(row.diffRowCount > 0, `Expected diff rows at ${row.width}px ${row.mode}`);
    assert.ok(row.blendPageOverflow <= 1, `Blend page overflow at ${row.width}px ${row.mode}: +${row.blendPageOverflow}px`);
    assert.ok(row.blendDialogOverflow <= 1, `Blend dialog overflow at ${row.width}px ${row.mode}: +${row.blendDialogOverflow}px`);
    assert.ok(row.blendBodyOverflow <= 1, `Blend body overflow at ${row.width}px ${row.mode}: +${row.blendBodyOverflow}px`);
    assert.equal(row.blendFits, true, `Blend dialog exceeded viewport at ${row.width}px ${row.mode}`);
    assert.ok(row.diffPageOverflow <= 1, `Diff page overflow at ${row.width}px ${row.mode}: +${row.diffPageOverflow}px`);
    assert.ok(row.diffDialogOverflow <= 1, `Diff dialog overflow at ${row.width}px ${row.mode}: +${row.diffDialogOverflow}px`);
    assert.ok(row.diffBodyOverflow <= 1, `Diff body overflow at ${row.width}px ${row.mode}: +${row.diffBodyOverflow}px`);
    assert.equal(row.diffFits, true, `Diff dialog exceeded viewport at ${row.width}px ${row.mode}`);
  }

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

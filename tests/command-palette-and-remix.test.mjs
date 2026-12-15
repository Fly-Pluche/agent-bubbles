import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { fuzzyMatchScore, filterPaletteItems } from '../playground/command-palette.mjs';
import {
  parseHexColor,
  relativeLuminance,
  contrastRatio,
  wcagGrade,
  evaluateRecipeContrast,
  fixRecipeContrast,
  REMIX_MOODS,
  generateHarmoniousRemix,
  compactRecipeForEmbed,
  buildWebEmbedSnippet,
} from '../playground/remix.mjs';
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

async function tempDir(t, prefix = 'ab-cmdk-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-cmdk-local-');
  const server = await preview(0, { userDir: join(dir, 'user') });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
}

async function serveBuiltSite(t, out, prefix = '/studio/') {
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

test('playground modules are 100% browser-safe with zero node:* imports', async () => {
  const entries = await readdir(resolve('playground'), { withFileTypes: true });
  const mjsFiles = entries.filter(e => e.isFile() && e.name.endsWith('.mjs')).map(e => e.name);
  assert.ok(mjsFiles.includes('command-palette.mjs'));
  assert.ok(mjsFiles.includes('remix.mjs'));
  for (const file of mjsFiles) {
    const src = await readFile(resolve('playground', file), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in playground/${file}`);
  }
});

test('fuzzyMatchScore and filterPaletteItems rank exact, prefix, bilingual, and subsequence queries accurately', () => {
  assert.equal(fuzzyMatchScore('', ['Starship']), 1);
  assert.ok(fuzzyMatchScore('starship', ['Deep Space', 'starship']) > fuzzyMatchScore('stsp', ['Deep Space', 'starship']));
  assert.ok(fuzzyMatchScore('夜樱', ['Night Sakura Velvet', '夜樱物语']) > 0);
  assert.ok(fuzzyMatchScore('sakura dark', ['Night Sakura Velvet', 'dark', 'sakura']) > 0);
  assert.equal(fuzzyMatchScore('sakura neon', ['Night Sakura Velvet', 'cozy', 'nature']), 0);
  assert.equal(fuzzyMatchScore('zzzzzz', ['Deep Space', '深空星舰']), 0);

  const items = [
    { id: 'a', group: 'actions', title: 'Export Recipe JSON', keywords: ['download', 'json', '导出'] },
    { id: 'b', group: 'themes', title: 'Tokyo Rain', subtitle: '东京雨夜', keywords: ['tokyo-rain', 'neon'] },
    { id: 'c', group: 'themes', title: 'Night Sakura Velvet', subtitle: '夜樱物语', keywords: ['sakura', 'cozy'] },
  ];
  assert.deepEqual(filterPaletteItems(items, '').map(x => x.item.id), ['a', 'b', 'c']);
  assert.deepEqual(filterPaletteItems(items, '夜樱').map(x => x.item.id), ['c']);
  assert.deepEqual(filterPaletteItems(items, 'tokyo neon').map(x => x.item.id), ['b']);
  assert.deepEqual(filterPaletteItems(items, '导出').map(x => x.item.id), ['a']);
});

test('WCAG 2.1 contrast math, recipe evaluation, and 1-click remediation work accurately across modes and custom colors', async () => {
  assert.deepEqual(parseHexColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseHexColor('#00000080'), { r: 0, g: 0, b: 0, a: 128 / 255 });
  assert.equal(parseHexColor('not-a-color'), null);
  assert.equal(relativeLuminance('#000000'), 0);
  assert.equal(relativeLuminance('#ffffff'), 1);
  assert.equal(Number(contrastRatio('#000000', '#ffffff').toFixed(2)), 21);
  assert.equal(Number(contrastRatio('#ffffff', '#ffffff').toFixed(2)), 1);
  assert.ok(contrastRatio('#767676', '#ffffff') >= 4.5);
  assert.ok(contrastRatio('#777777', '#ffffff') < 4.5);
  assert.equal(wcagGrade(8.4), 'AAA');
  assert.equal(wcagGrade(5.2), 'AA');
  assert.equal(wcagGrade(3.4), 'AA-Large');
  assert.equal(wcagGrade(2.1), 'Fail');

  // All 31 catalog themes pass WCAG AA in their native preview modes
  assert.equal(THEME_PAGES.length, 31);
  for (const page of THEME_PAGES) {
    const raw = page.preset
      ? { basePreset: page.id, policy: { scope: 'bubbles+composer' } }
      : JSON.parse(await readFile(resolve('examples/recipes', page.id + '.json'), 'utf8'));
    const report = evaluateRecipeContrast(raw, { mode: page.previewMode, persona: page.previewPersona });
    assert.equal(report.pass, true, `Catalog theme ${page.slug} should pass AA (${report.ratio}:1)`);
  }

  // Low-contrast custom colors in dark and light mode are flagged and fixed to >= 4.5:1
  for (const [mode, accent] of [
    ['dark', '#1e2030'],
    ['dark', '#262937'],
    ['dark', '#4338ca'],
    ['light', '#f0f0f5'],
    ['light', '#facc15'],
    ['light', '#777777'],
  ]) {
    const low = normalizeRecipe({ basePreset: 'imessage', surface: { colorSource: 'custom', accent, opacity: 0.9 } });
    const before = evaluateRecipeContrast(low, { mode });
    assert.equal(before.pass, false, `Expected ${mode} ${accent} to fail AA (got ${before.ratio}:1)`);
    const fixed = fixRecipeContrast(low, { mode });
    assert.equal(fixed.changed, true);
    assert.equal(fixed.after.pass, true, `Expected fixed ${mode} ${accent} to pass AA (got ${fixed.after.ratio}:1)`);
    assert.ok(fixed.after.ratio >= 4.5);
  }

  // Role-level custom override is also detected and fixed cleanly
  const roleLow = normalizeRecipe({
    basePreset: 'imessage',
    surface: { user: { colorSource: 'custom', accent: '#232436', opacity: 0.92 } },
  });
  const roleBefore = evaluateRecipeContrast(roleLow, { mode: 'dark' });
  assert.equal(roleBefore.pass, false);
  const roleFixed = fixRecipeContrast(roleLow, { mode: 'dark' });
  assert.equal(roleFixed.after.pass, true);
  assert.ok(roleFixed.after.ratio >= 4.5);
});

test('generateHarmoniousRemix produces cohesive valid recipes, avoids repeats, preserves user avatars, and compact embed round-trips', () => {
  assert.ok(REMIX_MOODS.length >= 10);
  const seed = normalizeRecipe({
    basePreset: 'qq-chibi',
    mascot: {
      customAvatars: { gemini: { default: TINY_PNG } },
      modelBindings: [{ id: 'my-bot', name: 'My Bot', character: 'claude', match: ['my-bot'] }],
    },
  });

  let current = seed;
  let lastMood = null;
  const seenMoods = new Set();
  for (let i = 0; i < 16; i++) {
    const { recipe, mood } = generateHarmoniousRemix(current, { avoidMood: lastMood });
    assert.notEqual(mood.id, lastMood);
    seenMoods.add(mood.id);
    assert.deepEqual(recipe, normalizeRecipe(recipe, { strict: true }));
    assert.equal(recipe.mascot.customAvatars.gemini.default, TINY_PNG);
    assert.equal(recipe.mascot.modelBindings[0].id, 'my-bot');
    const contrast = evaluateRecipeContrast(recipe, { mode: mood.previewMode });
    assert.equal(contrast.pass, true, `Remix mood ${mood.id} failed contrast (${contrast.ratio}:1)`);
    current = recipe;
    lastMood = mood.id;
  }
  assert.ok(seenMoods.size >= 4);

  // Compact embed snippet omits inline data: images cleanly and round-trips clean recipes identically
  const embedWithImg = buildWebEmbedSnippet(current, { lang: 'en' });
  assert.match(embedWithImg, /import 'agent-bubbles\/theme\.css'/);
  assert.match(embedWithImg, /createBubbleEngine/);
  assert.doesNotMatch(embedWithImg, /data:image\//);
  assert.match(embedWithImg, /inline data: images were omitted/);

  const clean = normalizeRecipe({ basePreset: 'cyber-neon', surface: { palette: 'starship', blur: 14, opacity: 0.9 } });
  const compact = compactRecipeForEmbed(clean);
  assert.deepEqual(normalizeRecipe(compact, { strict: true }), clean);
  const zhEmbed = buildWebEmbedSnippet(clean, { lang: 'zh' });
  assert.match(zhEmbed, /安装: npm i agent-bubbles/);
});

test('Studio ⌘K Command Palette, Surprise Me Remix + Undo, Live Contrast Pill + Fix, and Web Embed tab work end-to-end', browserRequired, async t => {
  const baseUrl = await startLocalStudio(t);
  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent');

  // Switch to EN for deterministic label checks
  await page.evaluate(`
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
  `);

  // 1. Typing normal letters in #message does NOT open palette, while Cmd+K inside #message DOES open it
  const openState = await page.evaluate(`(() => {
    const msg = document.getElementById('message');
    msg.focus();
    msg.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true, cancelable: true }));
    const stayedClosed = !document.getElementById('ab-cmdk-dialog').open;
    msg.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    const dlg = document.getElementById('ab-cmdk-dialog');
    const input = document.getElementById('ab-cmdk-input');
    return {
      stayedClosed,
      opened: dlg.open,
      role: dlg.getAttribute('role'),
      modal: dlg.getAttribute('aria-modal'),
      focusedInput: document.activeElement === input,
      themeCount: dlg.querySelectorAll('[data-cmdk-group="themes"]').length,
    };
  })()`);
  assert.deepEqual(openState, {
    stayedClosed: true,
    opened: true,
    role: 'dialog',
    modal: 'true',
    focusedInput: true,
    themeCount: THEME_PAGES.length,
  });

  // 2. Escape closes ONLY Command Palette and restores focus without closing Quick Edit underneath
  const escIsolation = await page.evaluate(`(() => {
    // Close palette first, open Quick Edit, reopen via #cmdk-trigger, press Escape
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    document.querySelector('[data-qe-target="user"]').click();
    const qeOpenBefore = !document.getElementById('qe-panel').hidden;
    const trigger = document.getElementById('cmdk-trigger');
    trigger.focus();
    trigger.click();
    const paletteOpen = document.getElementById('ab-cmdk-dialog').open;
    document.getElementById('ab-cmdk-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const paletteClosed = !document.getElementById('ab-cmdk-dialog').open;
    const qeStillOpen = !document.getElementById('qe-panel').hidden;
    const restoredTrigger = document.activeElement === trigger;
    document.getElementById('qe-close').click();
    return { qeOpenBefore, paletteOpen, paletteClosed, qeStillOpen, restoredTrigger };
  })()`);
  assert.deepEqual(escIsolation, {
    qeOpenBefore: true,
    paletteOpen: true,
    paletteClosed: true,
    qeStillOpen: true,
    restoredTrigger: true,
  });

  // 3. Filter Chinese theme name ("夜樱") + keyboard ArrowDown/ArrowUp/Enter executes theme switch
  await page.evaluate(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    const input = document.getElementById('ab-cmdk-input');
    input.value = '夜樱';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const firstId = document.querySelector('#ab-cmdk-list [aria-selected="true"]')?.dataset.cmdkId;
    window.firstMatch = firstId;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  assert.equal(await page.evaluate('window.firstMatch'), 'theme-sakura');
  await page.waitFor('document.querySelector("[data-featured=night-sakura-velvet][aria-pressed=true]")');
  assert.equal(await page.evaluate('readRecipe().basePreset'), 'sakura-breeze');

  // 4. Filter action ("dark" / "light") + keyboard ArrowDown + Enter executes mode toggle
  const beforeMode = await page.evaluate('document.documentElement.dataset.uiMode');
  await page.evaluate(`(() => {
    document.getElementById('cmdk-trigger').click();
    const input = document.getElementById('ab-cmdk-input');
    input.value = 'Switch to ' + (${JSON.stringify(beforeMode)} === 'dark' ? 'Light' : 'Dark');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  const afterMode = await page.evaluate('document.documentElement.dataset.uiMode');
  assert.notEqual(afterMode, beforeMode);

  // 5. Surprise Me Remix creates a valid normalized recipe change and Undo restores exact previous recipe
  const beforeRemix = await page.evaluate('readRecipe()');
  await page.evaluate('document.getElementById("surprise-remix").click()');
  const afterRemix = await page.evaluate('readRecipe()');
  assert.notDeepEqual(afterRemix, beforeRemix);
  assert.deepEqual(afterRemix, normalizeRecipe(afterRemix, { strict: true }));
  assert.equal(await page.evaluate('document.getElementById("undo-recipe").disabled'), false);
  await page.evaluate('document.getElementById("undo-recipe").click()');
  const afterUndo = await page.evaluate('readRecipe()');
  assert.deepEqual(afterUndo, beforeRemix);

  // 6. Live WCAG Contrast badge flags low-contrast custom color & 1-click Fix restores >= 4.5:1 (and is undoable)
  await page.evaluate(`(() => {
    document.querySelector('[name=mode][value=dark]').click();
    const source = document.getElementById('surface-colorSource');
    source.value = 'custom';
    source.dispatchEvent(new Event('change'));
    const color = document.getElementById('surface-accent');
    color.value = '#1e2030';
    color.dispatchEvent(new Event('input'));
    color.dispatchEvent(new Event('change'));
  })()`);
  const lowBadge = await page.evaluate(`({
    grade: document.getElementById('contrast-pill').dataset.grade,
    label: document.getElementById('contrast-label').textContent,
    fixHidden: document.getElementById('contrast-fix').hidden,
  })`);
  assert.equal(lowBadge.grade, 'low');
  assert.match(lowBadge.label, /Low · 1\.\d:1/);
  assert.equal(lowBadge.fixHidden, false);

  await page.evaluate('document.getElementById("contrast-fix").click()');
  const fixedBadge = await page.evaluate(`({
    grade: document.getElementById('contrast-pill').dataset.grade,
    label: document.getElementById('contrast-label').textContent,
    fixHidden: document.getElementById('contrast-fix').hidden,
    accent: readRecipe().surface.accent,
  })`);
  assert.ok(['AA', 'AAA'].includes(fixedBadge.grade), 'Expected AA or AAA after fix: ' + JSON.stringify(fixedBadge));
  assert.equal(fixedBadge.fixHidden, true);
  assert.notEqual(fixedBadge.accent, '#1e2030');
  assert.equal(evaluateRecipeContrast(await page.evaluate('readRecipe()'), { mode: 'dark' }).pass, true);

  // 7. Web Embed (ESM / CSS) tab renders live copyable snippet and Copy works
  const embedState = await page.evaluate(`(async () => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async v => { copied = v; } },
    });
    document.getElementById('tab-embed').click();
    const panelVisible = !document.getElementById('panel-embed').hidden && document.getElementById('panel-cli').hidden;
    const text = document.getElementById('embed-code').textContent;
    document.getElementById('copy-embed').click();
    await new Promise(r => setTimeout(r, 20));
    document.getElementById('tab-json').click();
    const jsonVisible = !document.getElementById('panel-json').hidden && document.getElementById('recipe-source').open;
    const jsonValid = Boolean(JSON.parse(document.getElementById('json').textContent).basePreset);
    return { panelVisible, text, copied, jsonVisible, jsonValid };
  })()`);
  assert.equal(embedState.panelVisible, true);
  assert.match(embedState.text, /import 'agent-bubbles\/theme\.css'/);
  assert.match(embedState.text, /createBubbleEngine/);
  assert.equal(embedState.copied, embedState.text);
  assert.equal(embedState.jsonVisible, true);
  assert.equal(embedState.jsonValid, true);

  assert.deepEqual(page.errors, []);
});

test('Online Studio & Theme Market ⌘K keyboard navigation, theme switching, and 320/390/1280/1440 dark/light responsive checks', browserRequired, async t => {
  const out = await tempDir(t, 'ab-cmdk-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const name of ['playground/command-palette.mjs', 'playground/command-palette.css', 'playground/remix.mjs']) {
    assert.ok(files.includes(name), `Missing built file: ${name}`);
  }
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');

  // 1. Test Theme Market ⌘K actions + theme switch navigation
  const market = await openTestPage(t, url + 'market/', { monitor: true });
  await market.waitFor('document.querySelector("#market-grid .sample[data-ab-runtime]")');
  const marketCheck = await market.evaluate(`(() => {
    const startMode = document.documentElement.dataset.mode;
    const startLang = document.documentElement.lang;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    const dlg = document.getElementById('ab-cmdk-dialog');
    const opened = dlg.open && dlg.getAttribute('role') === 'dialog' && dlg.getAttribute('aria-modal') === 'true';
    const themeCount = dlg.querySelectorAll('[data-cmdk-group="themes"]').length;
    const input = document.getElementById('ab-cmdk-input');
    input.value = startMode === 'dark' ? 'Light' : 'Dark';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const toggledMode = document.documentElement.dataset.mode;
    return { startMode, startLang, opened, themeCount, toggledMode };
  })()`);
  assert.equal(marketCheck.opened, true);
  assert.equal(marketCheck.themeCount, THEME_PAGES.length);
  assert.equal(marketCheck.themeCount, 31);
  assert.notEqual(marketCheck.toggledMode, marketCheck.startMode);

  // Verify ⌘K search in Theme Market discovers existing & Wave 6 developer classics
  const classicCmdk = await market.evaluate(`(() => {
    document.getElementById('market-cmdk').click();
    const input = document.getElementById('ab-cmdk-input');
    const matches = {};
    for (const q of ['Catppuccin', 'Dracula', 'Nord', 'One Dark', 'Solarized', 'Monokai', 'Everforest']) {
      input.value = q;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      matches[q] = document.querySelector('#ab-cmdk-list [aria-selected="true"]')?.dataset.cmdkId || null;
    }
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    return matches;
  })()`);
  assert.deepEqual(classicCmdk, {
    Catppuccin: 'market-theme-catppuccin-mocha',
    Dracula: 'market-theme-dracula-prism',
    Nord: 'market-theme-nord-aurora',
    'One Dark': 'market-theme-one-dark-pro',
    Solarized: 'market-theme-solarized-dusk',
    Monokai: 'market-theme-monokai-pro',
    Everforest: 'market-theme-everforest-moss',
  });

  // Switch theme from Market via ⌘K (navigates to /themes/starship/)
  await market.evaluate(`(() => {
    document.getElementById('market-cmdk').click();
    const input = document.getElementById('ab-cmdk-input');
    input.value = '深空星舰';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await market.waitFor('location.pathname.endsWith("/themes/starship/") && document.documentElement?.dataset?.themeSlug === "starship"');

  // 2. Responsive layout & zero horizontal overflow matrix across 320, 390, 1280, 1440 in dark & light for Studio & Market
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.querySelector("#cmdk-trigger")');
  const matrix = await host.evaluate(`(async () => {
    const results = [];
    const pages = [
      { name: 'studio', path: ${JSON.stringify(new URL(url).pathname)} },
      { name: 'market', path: ${JSON.stringify(new URL(url + 'market/').pathname)} },
    ];
    for (const target of pages) {
      for (const width of [320, 390, 1280, 1440]) {
        for (const mode of ['dark', 'light']) {
          const frame = document.createElement('iframe');
          frame.style.cssText = 'position:fixed;left:0;top:0;height:820px;border:0;width:' + width + 'px';
          const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
          frame.src = target.path;
          document.body.append(frame);
          await loaded;
          const readySel = target.name === 'studio' ? '#ab-cmdk-dialog' : '#ab-cmdk-dialog';
          for (let i = 0; i < 160 && !frame.contentDocument?.querySelector(readySel); i++) {
            await new Promise(r => setTimeout(r, 25));
          }
          const doc = frame.contentDocument;
          if (target.name === 'studio') {
            doc.querySelector('[name=mode][value=' + mode + ']').click();
          } else {
            if (doc.documentElement.dataset.mode !== mode) doc.getElementById('market-appearance').click();
            doc.querySelector('#market-style [data-tag="classics"]')?.click();
          }
          const overflowClosed = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
          // Open Command Palette and ensure modal fits cleanly without overflow
          doc.querySelector(target.name === 'studio' ? '#cmdk-trigger' : '#market-cmdk').click();
          const dlgRect = doc.querySelector('.ab-cmdk-panel').getBoundingClientRect();
          const overflowOpen = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
          results.push({
            page: target.name,
            width,
            mode,
            overflowClosed,
            overflowOpen,
            modalFits: dlgRect.width <= width && dlgRect.left >= -1 && dlgRect.right <= width + 1,
          });
          frame.remove();
        }
      }
    }
    return results;
  })()`);

  for (const row of matrix) {
    assert.ok(row.overflowClosed <= 1, `Horizontal overflow closed on ${row.page} ${row.width}px ${row.mode}: +${row.overflowClosed}px`);
    assert.ok(row.overflowOpen <= 1, `Horizontal overflow open on ${row.page} ${row.width}px ${row.mode}: +${row.overflowOpen}px`);
    assert.equal(row.modalFits, true, `Command Palette exceeded viewport on ${row.page} ${row.width}px ${row.mode}`);
  }
  assert.deepEqual([...market.errors, ...host.errors, ...httpErrors], []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  MIN_COMPARE_THEMES,
  MAX_COMPARE_THEMES,
  COMPARE_SCOPE_PREFIX,
  parseCompareSlugs,
  inspectCompareSearch,
  buildCompareQuery,
  buildCompareSearchUrl,
  evaluateCompareContrast,
} from '../playground/market-compare.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const DEFAULT_MARKET = 'https://fly-pluche.github.io/agent-bubbles/market/';
const VALID_SLUGS = new Set(THEME_PAGES.map(page => page.slug));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

async function tempDir(t, prefix = 'ab-market-compare-') {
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

async function readRecipe(id) {
  return JSON.parse(await readFile(resolve('examples/recipes', `${id}.json`), 'utf8'));
}

test('market-compare static safety: zero node:* imports, zero innerHTML, and reduced-motion CSS guard', async () => {
  for (const rel of ['playground/market-compare.mjs', 'playground/market.mjs']) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(src, /\.innerHTML\s*[+]?=/, `Forbidden innerHTML assignment in ${rel}`);
    assert.doesNotMatch(src, /\.outerHTML\s*[+]?=|\.insertAdjacentHTML\s*\(/, `Forbidden HTML sink in ${rel}`);
  }
  const css = await readFile(resolve('playground/market-compare.css'), 'utf8');
  assert.match(css, /@media[^{]*prefers-reduced-motion\s*:\s*reduce/);
  assert.match(css, /@media\s*\(min-width:\s*900px\)/);
});

test('parseCompareSlugs validates 2-3 catalog slugs, dedupes, caps at 3, and rejects hostile/XSS/prototype inputs', () => {
  assert.equal(MIN_COMPARE_THEMES, 2);
  assert.equal(MAX_COMPARE_THEMES, 3);
  assert.equal(COMPARE_SCOPE_PREFIX, 'ab-cmp-');

  // Valid 2- and 3-theme search strings, URLSearchParams, full URLs, raw lists, and arrays
  assert.deepEqual(
    parseCompareSlugs('?compare=catppuccin-mocha,tokyo-night-storm'),
    ['catppuccin-mocha', 'tokyo-night-storm'],
  );
  assert.deepEqual(
    parseCompareSlugs('?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism'),
    ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism'],
  );
  assert.deepEqual(
    parseCompareSlugs(new URLSearchParams('compare=starship,sakura&mode=dark')),
    ['starship', 'sakura'],
  );
  assert.deepEqual(
    parseCompareSlugs('https://example.org/market/?compare=nord-aurora,gruvbox-warm,one-dark-pro'),
    ['nord-aurora', 'gruvbox-warm', 'one-dark-pro'],
  );
  assert.deepEqual(
    parseCompareSlugs('catppuccin-mocha, dracula-prism'),
    ['catppuccin-mocha', 'dracula-prism'],
  );
  assert.deepEqual(
    parseCompareSlugs(['tokyo-night-storm', 'dracula-prism']),
    ['tokyo-night-storm', 'dracula-prism'],
  );

  // Deduplication preserves first-seen order; duplicate single theme cannot compare against itself
  assert.deepEqual(
    parseCompareSlugs('?compare=dracula-prism,catppuccin-mocha,dracula-prism,tokyo-night-storm,catppuccin-mocha'),
    ['dracula-prism', 'catppuccin-mocha', 'tokyo-night-storm'],
  );
  assert.deepEqual(parseCompareSlugs('?compare=catppuccin-mocha,catppuccin-mocha'), []);
  assert.deepEqual(parseCompareSlugs('?compare=catppuccin-mocha'), []);

  // Strict cap at 3 even when 4+ valid themes are provided
  const oversized = parseCompareSlugs('?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism,nord-aurora,gruvbox-warm');
  assert.deepEqual(oversized, ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism']);
  const inspected = inspectCompareSearch('?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism,nord-aurora,gruvbox-warm');
  assert.equal(inspected.capped, 2);
  assert.equal(inspected.compareReady, true);

  // Rejects unknown, hostile, XSS, path traversal, uppercase, non-string, and prototype slugs
  const hostile = [
    '__proto__',
    'constructor',
    'prototype',
    'toString',
    'valueOf',
    'hasOwnProperty',
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '../etc/passwd',
    'javascript:alert(1)',
    'CATPPUCCIN-MOCHA',
    'unknown-theme',
    'sakura\u0000',
    '',
    123,
    null,
    {},
  ];
  assert.deepEqual(parseCompareSlugs(hostile), []);
  assert.deepEqual(
    parseCompareSlugs('?compare=__proto__,constructor,prototype,<script>alert(1)</script>,../secret,unknown-slug'),
    [],
  );

  // Mixed hostile + valid retains only valid catalog slugs
  assert.deepEqual(
    parseCompareSlugs('?compare=__proto__,catppuccin-mocha,<script>alert(1)</script>,tokyo-night-storm,constructor,dracula-prism,nord-aurora'),
    ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism'],
  );

  // Non-compare queries and malformed inputs return []
  assert.deepEqual(parseCompareSlugs('?list=sakura,starship'), []);
  assert.deepEqual(parseCompareSlugs('?author=Fly-Pluche'), []);
  assert.deepEqual(parseCompareSlugs(''), []);
  assert.deepEqual(parseCompareSlugs(null), []);
  assert.deepEqual(parseCompareSlugs(undefined), []);
  assert.deepEqual(parseCompareSlugs(42), []);

  // Prototype-safety check even with custom validSlugs containing prototype keys
  assert.deepEqual(parseCompareSlugs(['__proto__', 'constructor', 'sakura', 'starship'], new Set(['__proto__', 'constructor', 'sakura', 'starship'])), ['sakura', 'starship']);
  assert.equal(({}).polluted, undefined);
});

test('buildCompareSearchUrl builds canonical, deduped, capped, localhost-free compare URLs', () => {
  // Rejects < 2 valid themes
  assert.equal(buildCompareQuery([]), '');
  assert.equal(buildCompareQuery(['catppuccin-mocha']), '');
  assert.equal(buildCompareQuery(['catppuccin-mocha', 'catppuccin-mocha']), '');
  assert.equal(buildCompareSearchUrl(['__proto__', '<script>alert(1)</script>']), '');
  assert.equal(buildCompareSearchUrl(['catppuccin-mocha'], { currentUrl: 'https://example.org/market/' }), '');

  // Relative query helper
  assert.equal(
    buildCompareQuery(['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism', 'nord-aurora']),
    '?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism',
  );
  assert.equal(
    buildCompareSearchUrl(['catppuccin-mocha', 'dracula-prism'], { relative: true }),
    '?compare=catppuccin-mocha,dracula-prism',
  );

  // Canonical URL bans localhost/127.0.0.1/::1/file: and strips private query params
  for (const localUrl of [
    'http://127.0.0.1:4173/market/?token=secret',
    'http://localhost:8080/sub/market/',
    'http://demo.localhost:3000/market/',
    'http://[::1]:8000/market/',
    'file:///tmp/dist-studio/market/index.html',
  ]) {
    const built = buildCompareSearchUrl(
      ['catppuccin-mocha', 'tokyo-night-storm', 'catppuccin-mocha', 'bad-slug', 'dracula-prism', 'nord-aurora'],
      { currentUrl: localUrl, shareBase: '' },
    );
    assert.equal(built, DEFAULT_MARKET + '?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism');
    assert.doesNotMatch(built, /localhost|127\.0\.0\.1|::1|file:|token|secret/i);
  }

  // Respects explicit shareBase & deployed Pages subpaths
  assert.equal(
    buildCompareSearchUrl(['catppuccin-mocha', 'tokyo-night-storm'], {
      currentUrl: 'http://127.0.0.1:4173/market/',
      shareBase: 'https://example.org/team/',
    }),
    'https://example.org/team/market/?compare=catppuccin-mocha,tokyo-night-storm',
  );
  assert.equal(
    buildCompareSearchUrl(['starship', 'sakura', 'frost'], VALID_SLUGS, {
      currentUrl: 'https://custom.pages.dev/my/gallery/market/?author=Fly-Pluche',
      shareBase: '',
    }),
    'https://custom.pages.dev/my/gallery/market/?compare=starship,sakura,frost',
  );
});

test('evaluateCompareContrast matches core auditRecipeContrast across dark & light modes', async () => {
  for (const [slug, persona] of [
    ['catppuccin-mocha', 'claude'],
    ['tokyo-night-storm', 'gemini'],
    ['dracula-prism', 'chatgpt'],
  ]) {
    const recipe = await readRecipe(slug);
    for (const mode of ['dark', 'light']) {
      const actual = evaluateCompareContrast(recipe, { mode, persona });
      const expected = auditRecipeContrast(normalizeRecipe({ ...recipe, persona }), { mode });
      assert.equal(actual.mode, mode);
      assert.equal(actual.ok, expected.ok);
      assert.equal(actual.grade, expected.grade);
      assert.equal(actual.ratioText, expected.minRatio.toFixed(1));
      assert.ok(['AA', 'AAA'].includes(actual.badgeGrade));
    }
  }
});

test('Theme Market Compare Arena E2E: selection dock, max-3 cap, live 3-engine modal, Dark/Light sync, copy link, clean destroy, and deep-link', browserRequired, async t => {
  const out = await tempDir(t, 'ab-cmp-e2e-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const asset of [
    'market/index.html',
    'playground/market-compare.mjs',
    'playground/market-compare.css',
    'src/core/contrast.mjs',
  ]) {
    assert.ok(files.includes(asset), `Online Studio build missing ${asset}`);
  }

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const marketUrl = url + 'market/';
  const page = await openTestPage(t, marketUrl, { monitor: true });
  await page.waitFor('document.querySelector("#market-grid .sample[data-ab-runtime]")');
  const run = page.evaluate;

  await run(`if (document.documentElement.lang !== 'en') document.getElementById('market-language').click();`);

  // 1. Dock starts hidden; selecting 1 -> 2 -> 3 themes updates dock, pills, and enables Compare at >= 2
  assert.equal(await run('document.getElementById("market-compare-bar").hidden'), true);

  const selectionFlow = await run(`(() => {
    const pick = slug => document.querySelector('[data-compare-toggle="' + slug + '"]').click();
    const state = () => ({
      dockHidden: document.getElementById('market-compare-bar').hidden,
      pills: [...document.querySelectorAll('#market-compare-pills [data-compare-pill]')].map(n => n.dataset.comparePill),
      openText: document.getElementById('market-compare-open').textContent,
      openDisabled: document.getElementById('market-compare-open').disabled,
      copyDisabled: document.getElementById('market-compare-copy').disabled,
      countText: document.getElementById('market-compare-count').textContent,
    });

    pick('catppuccin-mocha');
    const after1 = state();

    pick('tokyo-night-storm');
    const after2 = state();

    pick('dracula-prism');
    const after3 = state();

    // Attempt selecting a 4th theme -> strictly capped at 3 cleanly
    const fourthBtn = document.querySelector('[data-compare-toggle="nord-aurora"]');
    const fourthFullBefore = fourthBtn.dataset.compareFull;
    const fourthAriaDisabled = fourthBtn.getAttribute('aria-disabled');
    fourthBtn.click();
    const after4Attempt = {
      ...state(),
      fourthPressed: fourthBtn.getAttribute('aria-pressed'),
      fourthFullBefore,
      fourthAriaDisabled,
      dockStatus: document.getElementById('market-compare-dock-status').textContent,
    };

    return { after1, after2, after3, after4Attempt };
  })()`);

  assert.equal(selectionFlow.after1.dockHidden, false);
  assert.deepEqual(selectionFlow.after1.pills, ['catppuccin-mocha']);
  assert.equal(selectionFlow.after1.openDisabled, true);
  assert.equal(selectionFlow.after1.copyDisabled, true);

  assert.deepEqual(selectionFlow.after2.pills, ['catppuccin-mocha', 'tokyo-night-storm']);
  assert.equal(selectionFlow.after2.openText, 'Compare 2 Themes');
  assert.equal(selectionFlow.after2.openDisabled, false);
  assert.equal(selectionFlow.after2.copyDisabled, false);

  assert.deepEqual(selectionFlow.after3.pills, ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism']);
  assert.equal(selectionFlow.after3.openText, 'Compare 3 Themes');
  assert.equal(selectionFlow.after3.openDisabled, false);
  assert.equal(selectionFlow.after3.countText, '3 / 3 selected');

  assert.deepEqual(selectionFlow.after4Attempt.pills, ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism']);
  assert.equal(selectionFlow.after4Attempt.fourthPressed, 'false');
  assert.equal(selectionFlow.after4Attempt.fourthFullBefore, 'true');
  assert.equal(selectionFlow.after4Attempt.fourthAriaDisabled, 'true');
  assert.match(selectionFlow.after4Attempt.dockStatus, /Up to 3 themes/);

  // 2. Open Compare Arena modal and verify 3 live mounted bubble engines, unique scopes, WCAG pills, and metadata
  await run('document.getElementById("market-compare-open").click()');
  await page.waitFor('document.querySelectorAll("#market-compare-dialog [data-compare-theme][data-ab-runtime=mounted]").length === 3');

  const expectedDark = {};
  const expectedLight = {};
  for (const [slug, persona] of [
    ['catppuccin-mocha', 'claude'],
    ['tokyo-night-storm', 'gemini'],
    ['dracula-prism', 'chatgpt'],
  ]) {
    const recipe = await readRecipe(slug);
    expectedDark[slug] = evaluateCompareContrast(recipe, { mode: 'dark', persona });
    expectedLight[slug] = evaluateCompareContrast(recipe, { mode: 'light', persona });
  }

  const darkArena = await run(`(() => {
    const dlg = document.getElementById('market-compare-dialog');
    const cols = [...dlg.querySelectorAll('[data-compare-col]')];
    return {
      open: dlg.open,
      role: dlg.getAttribute('role'),
      ariaModal: dlg.getAttribute('aria-modal'),
      compareMode: dlg.dataset.compareMode,
      darkPressed: document.getElementById('market-compare-mode-dark').getAttribute('aria-pressed'),
      lightPressed: document.getElementById('market-compare-mode-light').getAttribute('aria-pressed'),
      columns: cols.map(col => {
        const stage = col.querySelector('[data-compare-theme]');
        const wcag = col.querySelector('[data-compare-wcag]');
        return {
          slug: col.dataset.compareCol,
          scope: stage.dataset.compareScope,
          runtime: stage.dataset.abRuntime,
          abMode: stage.dataset.abMode,
          wcagGrade: wcag.dataset.grade,
          wcagRatio: wcag.dataset.ratio,
          wcagText: wcag.textContent,
          swatches: col.querySelectorAll('.ab-cmp-swatch').length,
          palette: col.querySelector('[data-compare-meta="palette"] dd').textContent,
          ambient: col.querySelector('[data-compare-meta="ambient"] dd').textContent,
          typing: col.querySelector('[data-compare-meta="typing"] dd').textContent,
          studioBtn: col.querySelector('[data-compare-studio]').textContent,
          tryHref: col.querySelector('[data-compare-try]').getAttribute('href'),
        };
      }),
    };
  })()`);

  assert.equal(darkArena.open, true);
  assert.equal(darkArena.role, 'dialog');
  assert.equal(darkArena.ariaModal, 'true');
  assert.equal(darkArena.compareMode, 'dark');
  assert.equal(darkArena.darkPressed, 'true');
  assert.equal(darkArena.lightPressed, 'false');
  assert.deepEqual(darkArena.columns.map(c => c.slug), ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism']);
  assert.deepEqual(darkArena.columns.map(c => c.scope), ['ab-cmp-0', 'ab-cmp-1', 'ab-cmp-2']);
  for (const col of darkArena.columns) {
    assert.equal(col.runtime, 'mounted');
    assert.equal(col.abMode, 'dark');
    assert.equal(col.wcagGrade, expectedDark[col.slug].badgeGrade);
    assert.equal(col.wcagRatio, expectedDark[col.slug].ratioText);
    assert.match(col.wcagText, /^(AA|AAA) · \d+\.\d:1$/);
    assert.equal(col.swatches, 4);
    assert.ok(col.palette.length > 0);
    assert.ok(col.ambient.length > 0);
    assert.ok(col.typing.length > 0);
    assert.equal(col.studioBtn, 'Open in Studio');
    assert.equal(col.tryHref, `../themes/${col.slug}/`);
  }

  // 3. Synchronized Dark -> Light -> Dark toggle updates all 3 engines + WCAG pills live
  const lightArena = await run(`(() => {
    document.getElementById('market-compare-mode-light').click();
    const dlg = document.getElementById('market-compare-dialog');
    return {
      compareMode: dlg.dataset.compareMode,
      darkPressed: document.getElementById('market-compare-mode-dark').getAttribute('aria-pressed'),
      lightPressed: document.getElementById('market-compare-mode-light').getAttribute('aria-pressed'),
      columns: [...dlg.querySelectorAll('[data-compare-col]')].map(col => ({
        slug: col.dataset.compareCol,
        abMode: col.querySelector('[data-compare-theme]').dataset.abMode,
        wcagGrade: col.querySelector('[data-compare-wcag]').dataset.grade,
        wcagRatio: col.querySelector('[data-compare-wcag]').dataset.ratio,
      })),
    };
  })()`);

  assert.equal(lightArena.compareMode, 'light');
  assert.equal(lightArena.darkPressed, 'false');
  assert.equal(lightArena.lightPressed, 'true');
  for (const col of lightArena.columns) {
    assert.equal(col.abMode, 'light');
    assert.equal(col.wcagGrade, expectedLight[col.slug].badgeGrade);
    assert.equal(col.wcagRatio, expectedLight[col.slug].ratioText);
  }

  // Toggle back to Dark + verify mirrored typing across all 3 composers
  const mirrored = await run(`(() => {
    document.getElementById('market-compare-mode-dark').click();
    const inputs = [...document.querySelectorAll('#market-compare-dialog [data-compare-input]')];
    inputs[0].textContent = 'Side-by-side live typing!';
    inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    return {
      modes: [...document.querySelectorAll('#market-compare-dialog [data-compare-theme]')].map(s => s.dataset.abMode),
      values: inputs.map(i => i.textContent),
    };
  })()`);
  assert.deepEqual(mirrored.modes, ['dark', 'dark', 'dark']);
  assert.deepEqual(mirrored.values, ['Side-by-side live typing!', 'Side-by-side live typing!', 'Side-by-side live typing!']);

  // 4. Copy Compare Link (clipboard success + accessible fallback)
  const copyResult = await run(`(async () => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { copied = text; } },
    });
    document.getElementById('market-compare-dialog-copy').click();
    await new Promise(r => setTimeout(r, 20));
    const successStatus = document.getElementById('market-compare-status').textContent;

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('denied'); } },
    });
    document.getElementById('market-compare-dialog-copy').click();
    await new Promise(r => setTimeout(r, 20));
    const field = document.getElementById('market-compare-copy-url');
    const fallbackVisible = !document.getElementById('market-compare-copy-bar').hidden;
    const fallbackValue = field.value;
    const fallbackFocused = document.activeElement === field;
    document.getElementById('market-compare-copy-close').click();
    return { copied, successStatus, fallbackVisible, fallbackValue, fallbackFocused };
  })()`);

  const expectedShareUrl = DEFAULT_MARKET + '?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism';
  assert.equal(copyResult.copied, expectedShareUrl);
  assert.equal(copyResult.successStatus, 'Compare link copied.');
  assert.equal(copyResult.fallbackVisible, true);
  assert.equal(copyResult.fallbackValue, expectedShareUrl);
  assert.equal(copyResult.fallbackFocused, true);

  // 5. Close dialog -> cleanly destroys all 3 secondary engines with 0 leaked DOM/scopes
  const afterClose = await run(`(() => {
    document.getElementById('market-compare-close').click();
    const dlg = document.getElementById('market-compare-dialog');
    return {
      open: dlg.open,
      leakedRuntimes: dlg.querySelectorAll('[data-ab-runtime]').length,
      leakedScopes: dlg.querySelectorAll('[data-compare-scope]').length,
      leakedManaged: dlg.querySelectorAll('[data-ab-managed]').length,
      columnChildren: document.getElementById('market-compare-columns').childElementCount,
    };
  })()`);
  assert.deepEqual(afterClose, {
    open: false,
    leakedRuntimes: 0,
    leakedScopes: 0,
    leakedManaged: 0,
    columnChildren: 0,
  });

  // Clear dock resets everything cleanly
  const afterClear = await run(`(() => {
    document.getElementById('market-compare-clear').click();
    return {
      dockHidden: document.getElementById('market-compare-bar').hidden,
      pressedToggles: document.querySelectorAll('[data-compare-toggle][aria-pressed="true"]').length,
    };
  })()`);
  assert.deepEqual(afterClear, { dockHidden: true, pressedToggles: 0 });

  // 6. Deep-linking directly to ?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism auto-opens Arena
  const deepLinkPage = await openTestPage(
    t,
    marketUrl + '?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism',
    { monitor: true },
  );
  await deepLinkPage.waitFor('document.getElementById("market-compare-dialog")?.open && document.querySelectorAll("#market-compare-dialog [data-compare-theme][data-ab-runtime=mounted]").length === 3');

  const deepState = await deepLinkPage.evaluate(`({
    open: document.getElementById('market-compare-dialog').open,
    slugs: [...document.querySelectorAll('#market-compare-dialog [data-compare-col]')].map(n => n.dataset.compareCol),
    scopes: [...document.querySelectorAll('#market-compare-dialog [data-compare-theme]')].map(n => n.dataset.compareScope),
    dockPills: [...document.querySelectorAll('#market-compare-pills [data-compare-pill]')].map(n => n.dataset.comparePill),
  })`);
  assert.deepEqual(deepState, {
    open: true,
    slugs: ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism'],
    scopes: ['ab-cmp-0', 'ab-cmp-1', 'ab-cmp-2'],
    dockPills: ['catppuccin-mocha', 'tokyo-night-storm', 'dracula-prism'],
  });

  // Clicking "Open in Studio" from Compare Arena launches Studio with the exact recipe
  await deepLinkPage.evaluate('document.querySelector(\'[data-compare-studio="dracula-prism"]\').click()');
  await deepLinkPage.waitFor('document.querySelector("[data-featured=dracula-prism][aria-pressed=true]")');
  const [studioHash, submitHref] = await deepLinkPage.evaluate('[location.hash, document.getElementById("submit-theme").href]');
  assert.deepEqual((await decodeShareRecipe(studioHash)).recipe, normalizeRecipe(await readRecipe('dracula-prism')));
  assert.equal(new URL(submitHref).searchParams.get('sourceSlug'), 'dracula-prism');

  // 7. Malicious ?compare= URL stays closed with zero XSS reflection
  const hostilePage = await openTestPage(
    t,
    marketUrl + '?compare=__proto__,%3Cscript%3Ealert(1)%3C/script%3E,unknown-theme',
    { monitor: true },
  );
  await hostilePage.waitFor('document.querySelector("#market-grid .sample[data-ab-runtime]")');
  const hostileState = await hostilePage.evaluate(`({
    dialogOpen: document.getElementById('market-compare-dialog').open,
    dockHidden: document.getElementById('market-compare-bar').hidden,
    leakedXss: document.body.textContent.includes('<script>'),
    noticeNonEmpty: document.getElementById('market-notice').textContent.length > 0,
  })`);
  assert.deepEqual(hostileState, {
    dialogOpen: false,
    dockHidden: true,
    leakedXss: false,
    noticeNonEmpty: true,
  });

  assert.deepEqual([...page.errors, ...deepLinkPage.errors, ...hostilePage.errors, ...httpErrors], []);
});

test('Online Studio Compare Arena responsive matrix: strict CSP and zero horizontal overflow across 320/390/1280/1440px in dark & light', browserRequired, async t => {
  const out = await tempDir(t, 'ab-cmp-responsive-');
  await buildStudio({ out, shareBase: '' });
  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const marketPath = new URL(url + 'market/').pathname;
  const host = await openTestPage(t, url + 'market/', { monitor: true });
  await host.waitFor('document.querySelector("#market-grid .sample[data-ab-runtime]")');

  const matrix = [];
  for (const width of [320, 390, 1280, 1440]) {
    for (const mode of ['dark', 'light']) {
      const row = await host.evaluate(`(async () => {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;height:900px;border:0;width:${width}px';
        frame.src = ${JSON.stringify(marketPath + '?compare=catppuccin-mocha,tokyo-night-storm,dracula-prism')};
        document.body.append(frame);
        await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
        const doc = frame.contentDocument;
        for (let i = 0; i < 200 && doc.querySelectorAll('#market-compare-dialog [data-compare-theme][data-ab-runtime=mounted]').length < 3; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        if (doc.documentElement.dataset.mode !== ${JSON.stringify(mode)}) {
          doc.getElementById('market-appearance').click();
        }
        doc.getElementById('market-compare-mode-' + ${JSON.stringify(mode)}).click();
        await new Promise(r => setTimeout(r, 30));

        const dlg = doc.getElementById('market-compare-dialog');
        const dlgRect = dlg.getBoundingClientRect();
        const colRects = [...dlg.querySelectorAll('[data-compare-col]')].map(el => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width };
        });
        const openPageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const openDialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        const modalFits = dlgRect.left >= -1 && dlgRect.right <= ${width} + 1 && dlgRect.width <= ${width} + 1;

        // Close dialog and check floating dock overflow as well
        doc.getElementById('market-compare-close').click();
        await new Promise(r => setTimeout(r, 20));
        const dock = doc.getElementById('market-compare-bar');
        const dockRect = dock.getBoundingClientRect();
        const dockPageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const dockFits = dockRect.left >= -1 && dockRect.right <= ${width} + 1;

        const sideBySide = colRects.length === 3 &&
          Math.abs(colRects[0].top - colRects[1].top) <= 2 &&
          Math.abs(colRects[1].top - colRects[2].top) <= 2 &&
          colRects[1].left >= colRects[0].right - 2 &&
          colRects[2].left >= colRects[1].right - 2;
        const stacked = colRects.length === 3 &&
          colRects[1].top >= colRects[0].bottom - 1 &&
          colRects[2].top >= colRects[1].bottom - 1;

        frame.remove();
        return {
          width: ${width},
          mode: ${JSON.stringify(mode)},
          openPageOverflow,
          openDialogOverflow,
          dockPageOverflow,
          modalFits,
          dockFits,
          sideBySide,
          stacked,
        };
      })()`);
      matrix.push(row);
    }
  }

  for (const row of matrix) {
    assert.ok(row.openPageOverflow <= 1, `Page overflow with Compare modal open at ${row.width}px ${row.mode}: +${row.openPageOverflow}px`);
    assert.ok(row.openDialogOverflow <= 1, `Dialog internal overflow at ${row.width}px ${row.mode}: +${row.openDialogOverflow}px`);
    assert.ok(row.dockPageOverflow <= 1, `Page overflow with Compare dock open at ${row.width}px ${row.mode}: +${row.dockPageOverflow}px`);
    assert.equal(row.modalFits, true, `Compare dialog exceeded viewport at ${row.width}px ${row.mode}`);
    assert.equal(row.dockFits, true, `Compare dock exceeded viewport at ${row.width}px ${row.mode}`);
    if (row.width >= 900) {
      assert.equal(row.sideBySide, true, `Expected 3-column side-by-side layout at ${row.width}px ${row.mode}`);
    } else {
      assert.equal(row.stacked, true, `Expected vertical stacked layout at ${row.width}px ${row.mode}`);
    }
  }

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

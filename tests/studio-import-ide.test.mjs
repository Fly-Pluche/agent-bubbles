import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { detectImportFormat, importExternalTheme } from '../src/core/import-theme.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  IMPORT_IDE_PALETTE_SHORTCUTS,
  buildImportIdePaletteItems,
  buildNativeExportPaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
import {
  MAX_IDE_IMPORT_BYTES,
  IDE_ACCEPT_EXTENSIONS,
  IDE_SAMPLE_SNIPPETS,
  formatDisplayName,
  isSupportedIdeFilename,
  inspectThemeVariants,
  analyzeIdeThemeInput,
} from '../playground/import-ide.mjs';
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

const MULTI_THEME_ZED_JSON = JSON.stringify({
  $schema: 'https://zed.dev/schema/themes/v0.2.0.json',
  name: 'Nord Family',
  author: 'Arctic Studio',
  themes: [
    {
      name: 'Nord Polar Night',
      appearance: 'dark',
      style: {
        background: '#2e3440ff',
        'surface.background': '#3b4252ff',
        'elevated_surface.background': '#434c5eff',
        'editor.background': '#2e3440ff',
        'editor.foreground': '#eceff4ff',
        text: '#eceff4ff',
        'text.accent': '#88c0d0ff',
        border: '#4c566aff',
        'element.selected': '#434c5ecc',
      },
    },
    {
      name: 'Nord Snow Storm',
      appearance: 'light',
      style: {
        background: '#eceff4ff',
        'surface.background': '#e5e9f0ff',
        'elevated_surface.background': '#ffffffff',
        'editor.background': '#eceff4ff',
        'editor.foreground': '#2e3440ff',
        text: '#2e3440ff',
        border: '#d8dee9ff',
        syntax: {
          function: { color: '#2e5c9aff' },
        },
      },
    },
  ],
}, null, 2);

const LOW_CONTRAST_VSCODE_JSONC = `{
  // Intentionally low-contrast dark accent to verify auto-WCAG adjustment warnings
  "name": "Midnight Slate",
  "type": "dark",
  "colors": {
    "editor.background": "#181a24",
    "editor.foreground": "#e2e8f0",
    "sideBar.background": "#151720",
    "input.background": "#202330",
    "focusBorder": "#2c2f42",
    "input.border": "#31354a",
  },
}`;

const BASE16_GRUVBOX_YAML = `# Gruvbox Dark Medium Base16 YAML
scheme: "Gruvbox Dark"
author: "Dawid Kurek"
base00: "282828"
base01: "3c3836"
base02: "504945"
base03: "665c54"
base04: "bdae93"
base05: "d5c4a1"
base0d: "83a598"
base0e: "d3869b"
`;

const TAILWIND_CUSTOM_CSS = `/* Theme: Solar Sunset */
@theme {
  color-scheme: light;
  --color-chat-canvas: #fffaf0;
  --color-chat-surface: #fff3df;
  --color-chat-user: #ffedd5;
  --color-chat-assistant: #ffffff;
  --color-chat-composer: #fff8eb;
  --color-chat-accent: #c2410c;
  --color-chat-ink: #29180d;
  --color-chat-border: #fed7aa;
  --radius-chat: 18px;
  --blur-chat: 10px;
}`;

async function tempDir(t, prefix = 'ab-import-ide-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-import-ide-local-');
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

test('import-ide helpers: browser-safety, 3 built-in samples, Zed multi-theme variants, auto-contrast warnings, hostile safety & ⌘K shortcuts', async () => {
  // 1. Browser safety & zero unsafe DOM sinks across owned modules
  for (const rel of [
    'playground/import-ide.mjs',
    'playground/playground.mjs',
    'playground/command-palette.mjs',
    'playground/i18n.mjs',
    'src/core/import-theme.mjs',
  ]) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(src, /\.innerHTML\s*[+]?=/, `Forbidden innerHTML assignment in ${rel}`);
  }
  const importCss = await readFile(resolve('playground/import-ide.css'), 'utf8');
  assert.match(importCss, /@media[^{]*prefers-reduced-motion\s*:\s*reduce/);

  // 2. Extensions & byte cap checks
  assert.equal(MAX_IDE_IMPORT_BYTES, 524288);
  assert.deepEqual(IDE_ACCEPT_EXTENSIONS, ['.json', '.jsonc', '.yaml', '.yml', '.css']);
  assert.equal(isSupportedIdeFilename('theme.jsonc'), true);
  assert.equal(isSupportedIdeFilename('base16.yml'), true);
  assert.equal(isSupportedIdeFilename('tokens.css'), true);
  assert.equal(isSupportedIdeFilename('avatar.png'), false);
  assert.equal(isSupportedIdeFilename('archive.zip'), false);

  // 3. All 3 built-in sample snippets convert cleanly with WCAG AA+ & valid swatches
  assert.equal(IDE_SAMPLE_SNIPPETS.length, 3);
  for (const sample of IDE_SAMPLE_SNIPPETS) {
    assert.equal(detectImportFormat(sample.content), sample.format);
    const analysis = analyzeIdeThemeInput(sample.content);
    assert.equal(analysis.empty, false);
    assert.equal(analysis.detectedFormat, sample.format);
    assert.equal(analysis.result.ok, true, `Sample "${sample.id}" failed: ${analysis.result.error}`);
    assert.equal(analysis.result.contrast.ok, true);
    assert.ok(['AA', 'AAA'].includes(analysis.result.contrast.grade));
    assert.equal(validateRecipe(analysis.result.recipe, { strict: true }).valid, true);
    assert.ok(analysis.swatches.length >= 4, `Expected >=4 swatches for sample "${sample.id}"`);
    assert.ok(analysis.paint?.userBg && analysis.paint?.assistantBg);
  }

  // 4. Multi-theme Zed Theme Family inspection + themeIndex switching
  const variants = inspectThemeVariants(MULTI_THEME_ZED_JSON, 'auto');
  assert.deepEqual(variants, [
    { index: 0, name: 'Nord Polar Night', mode: 'dark' },
    { index: 1, name: 'Nord Snow Storm', mode: 'light' },
  ]);
  const zed0 = analyzeIdeThemeInput(MULTI_THEME_ZED_JSON, { themeIndex: 0 });
  const zed1 = analyzeIdeThemeInput(MULTI_THEME_ZED_JSON, { themeIndex: 1 });
  assert.equal(zed0.result.ok, true);
  assert.equal(zed0.result.name, 'Nord Polar Night');
  assert.equal(zed0.result.mode, 'dark');
  assert.equal(zed1.result.ok, true);
  assert.equal(zed1.result.name, 'Nord Snow Storm');
  assert.equal(zed1.result.mode, 'light');

  // 5. Low-contrast accent auto-adjustment emits warning & wcagAccent swatch
  const lowAnalysis = analyzeIdeThemeInput(LOW_CONTRAST_VSCODE_JSONC);
  assert.equal(lowAnalysis.result.ok, true);
  assert.equal(lowAnalysis.result.contrast.ok, true);
  assert.ok(lowAnalysis.result.warnings.some(w => /Auto-adjusted low-contrast accent/i.test(w)));
  assert.ok(lowAnalysis.swatches.some(sw => sw.role === 'wcagAccent'));

  // 6. Malformed & hostile payloads fail cleanly without throwing
  for (const [payload, expectedCode] of [
    ['{ broken json', 'PARSE_ERROR'],
    ['{"__proto__": {"polluted": true}, "colors": {"editor.background": "#111"}}', 'PROTOTYPE_POLLUTION'],
    ['just some plain english prose with no colors', 'UNKNOWN_FORMAT'],
    ['a'.repeat(MAX_IDE_IMPORT_BYTES + 16), 'INPUT_TOO_LARGE'],
  ]) {
    const res = analyzeIdeThemeInput(payload);
    assert.equal(res.result.ok, false);
    assert.equal(res.result.code, expectedCode);
  }
  assert.equal(({}).polluted, undefined);
  assert.equal(formatDisplayName('vscode', 'en'), 'VS Code');
  assert.equal(formatDisplayName('css-vars', 'zh'), 'CSS 变量');

  // 7. Command Palette shortcut works in EN/ZH and does not steal native-export #1 ranking
  assert.equal(IMPORT_IDE_PALETTE_SHORTCUTS.length, 1);
  for (const lang of ['en', 'zh']) {
    let opened = 0;
    const importItems = buildImportIdePaletteItems({ lang, onOpen: () => { opened++; } });
    assert.equal(importItems.length, 1);
    assert.equal(importItems[0].id, 'action-import-ide');
    assert.equal(importItems[0].keepFocusAfter, true);
    importItems[0].run();
    assert.equal(opened, 1);

    const combined = [
      ...buildNativeExportPaletteItems({ lang, onSelect: () => {} }),
      ...importItems,
    ];
    assert.equal(filterPaletteItems(combined, 'import ide')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, 'base16')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, '导入编辑器')[0].item.id, 'action-import-ide');
    // Existing native export queries must keep native export items ranked #1
    assert.equal(filterPaletteItems(combined, 'vscode')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'zed')[0].item.id, 'action-export-zed');
    assert.equal(filterPaletteItems(combined, 'tailwind')[0].item.id, 'action-export-tailwind');
    assert.equal(filterPaletteItems(combined, 'css-vars')[0].item.id, 'action-export-css-vars');
  }
});

test('Studio IDE Theme Importer E2E: button & ⌘K launch, 3 samples, VS Code JSONC / Zed multi-theme / Base16 / Tailwind paste, file drop, Apply + Undo, hostile XSS safety', browserRequired, async t => {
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

  const initialRecipe = await page.evaluate('readRecipe()');

  // 1. Open modal via #open-import-ide button and verify accessible dialog & empty state
  await page.evaluate('document.getElementById("open-import-ide").click()');
  await page.waitFor('document.getElementById("import-ide-dialog")?.open');

  const initialState = await page.evaluate(`(() => {
    const dlg = document.getElementById('import-ide-dialog');
    return {
      open: dlg.open,
      role: dlg.getAttribute('role'),
      modal: dlg.getAttribute('aria-modal'),
      emptyVisible: !document.getElementById('import-ide-empty').hidden,
      resultHidden: document.getElementById('import-ide-result').hidden,
      errorHidden: document.getElementById('import-ide-error').hidden,
      applyDisabled: document.getElementById('import-ide-apply').disabled,
      formatPill: document.getElementById('import-ide-format-pill').dataset.format,
      sampleCount: document.querySelectorAll('[data-ide-sample]').length,
    };
  })()`);

  assert.deepEqual(initialState, {
    open: true,
    role: 'dialog',
    modal: 'true',
    emptyVisible: true,
    resultHidden: true,
    errorHidden: true,
    applyDisabled: true,
    formatPill: 'empty',
    sampleCount: 3,
  });

  // 2. Click all 3 built-in 1-click sample buttons and verify live conversion preview
  for (const sample of IDE_SAMPLE_SNIPPETS) {
    const expected = importExternalTheme(sample.content);
    const snap = await page.evaluate(`(() => {
      document.getElementById(${JSON.stringify(sample.buttonId)}).click();
      return {
        formatAttr: document.getElementById('import-ide-format-pill').dataset.format,
        formatText: document.getElementById('import-ide-format-pill').textContent,
        name: document.getElementById('import-ide-name').textContent,
        mode: document.getElementById('import-ide-mode').dataset.mode,
        wcagGrade: document.getElementById('import-ide-wcag').dataset.grade,
        wcagText: document.getElementById('import-ide-wcag').textContent,
        swatchCount: document.querySelectorAll('#import-ide-swatches .im-swatch-chip').length,
        applyDisabled: document.getElementById('import-ide-apply').disabled,
        resultVisible: !document.getElementById('import-ide-result').hidden,
      };
    })()`);
    assert.equal(snap.formatAttr, sample.format);
    assert.equal(snap.name, expected.name);
    assert.equal(snap.mode, expected.mode);
    assert.ok(['AA', 'AAA'].includes(snap.wcagGrade));
    assert.match(snap.wcagText, /WCAG (AA|AAA) · \d+\.\d:1/);
    assert.ok(snap.swatchCount >= 4);
    assert.equal(snap.applyDisabled, false);
    assert.equal(snap.resultVisible, true);
  }

  // 3. Paste low-contrast VS Code JSONC -> verify auto-contrast adjustment warnings & wcagAccent swatch
  const lowRes = await page.evaluate(`(() => {
    const ta = document.getElementById('import-ide-input');
    ta.value = ${JSON.stringify(LOW_CONTRAST_VSCODE_JSONC)};
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return {
      format: document.getElementById('import-ide-format-pill').dataset.format,
      name: document.getElementById('import-ide-name').textContent,
      wcagGrade: document.getElementById('import-ide-wcag').dataset.grade,
      warningsVisible: !document.getElementById('import-ide-warnings').hidden,
      warnings: [...document.querySelectorAll('#import-ide-warnings-list li')].map(li => li.textContent),
      hasWcagAccentSwatch: Boolean(document.querySelector('#import-ide-swatches [data-swatch-role="wcagAccent"]')),
    };
  })()`);
  assert.equal(lowRes.format, 'vscode');
  assert.equal(lowRes.name, 'Midnight Slate');
  assert.ok(['AA', 'AAA'].includes(lowRes.wcagGrade));
  assert.equal(lowRes.warningsVisible, true);
  assert.ok(lowRes.warnings.some(w => /Auto-adjusted low-contrast accent/i.test(w)));
  assert.equal(lowRes.hasWcagAccentSwatch, true);

  // 4. Paste multi-theme Zed Theme Family -> verify themeIndex selector appears & switches dark -> light
  const zedMulti = await page.evaluate(`(() => {
    const ta = document.getElementById('import-ide-input');
    ta.value = ${JSON.stringify(MULTI_THEME_ZED_JSON)};
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const sel = document.getElementById('import-ide-theme-index');
    const first = {
      format: document.getElementById('import-ide-format-pill').dataset.format,
      variantHidden: document.getElementById('import-ide-theme-index-wrap').hidden,
      optionCount: sel.options.length,
      name: document.getElementById('import-ide-name').textContent,
      mode: document.getElementById('import-ide-mode').dataset.mode,
    };
    sel.value = '1';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const second = {
      name: document.getElementById('import-ide-name').textContent,
      mode: document.getElementById('import-ide-mode').dataset.mode,
      wcagGrade: document.getElementById('import-ide-wcag').dataset.grade,
    };
    return { first, second };
  })()`);
  assert.deepEqual(zedMulti.first, {
    format: 'zed',
    variantHidden: false,
    optionCount: 2,
    name: 'Nord Polar Night',
    mode: 'dark',
  });
  assert.equal(zedMulti.second.name, 'Nord Snow Storm');
  assert.equal(zedMulti.second.mode, 'light');
  assert.ok(['AA', 'AAA'].includes(zedMulti.second.wcagGrade));

  // 5. Paste Base16 YAML & Tailwind @theme -> verify live detection and Apply + Studio Undo
  const base16Snap = await page.evaluate(`(() => {
    const ta = document.getElementById('import-ide-input');
    ta.value = ${JSON.stringify(BASE16_GRUVBOX_YAML)};
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return {
      format: document.getElementById('import-ide-format-pill').dataset.format,
      name: document.getElementById('import-ide-name').textContent,
      variantHidden: document.getElementById('import-ide-theme-index-wrap').hidden,
      mode: document.getElementById('import-ide-mode').dataset.mode,
    };
  })()`);
  assert.deepEqual(base16Snap, {
    format: 'base16',
    name: 'Gruvbox Dark',
    variantHidden: true,
    mode: 'dark',
  });

  const tailwindExpected = importExternalTheme(TAILWIND_CUSTOM_CSS);
  await page.evaluate(`(() => {
    const ta = document.getElementById('import-ide-input');
    ta.value = ${JSON.stringify(TAILWIND_CUSTOM_CSS)};
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

  const twSnap = await page.evaluate(`({
    format: document.getElementById('import-ide-format-pill').dataset.format,
    name: document.getElementById('import-ide-name').textContent,
    mode: document.getElementById('import-ide-mode').dataset.mode,
    applyDisabled: document.getElementById('import-ide-apply').disabled,
  })`);
  assert.deepEqual(twSnap, {
    format: 'css-vars',
    name: 'Solar Sunset',
    mode: 'light',
    applyDisabled: false,
  });

  // Apply to Studio -> closes modal, applies exact recipe, updates Studio mode + notice, and Undo restores initialRecipe!
  await page.evaluate('document.getElementById("import-ide-apply").click()');
  await page.waitFor('!document.getElementById("import-ide-dialog").open');

  const appliedState = await page.evaluate(`({
    recipe: readRecipe(),
    uiMode: document.documentElement.dataset.uiMode,
    notice: document.getElementById('notice').textContent,
    undoDisabled: document.getElementById('undo-recipe').disabled,
  })`);
  assert.deepEqual(appliedState.recipe, tailwindExpected.recipe);
  assert.equal(appliedState.uiMode, 'light');
  assert.match(appliedState.notice, /Solar Sunset/);
  assert.equal(appliedState.undoDisabled, false);

  await page.evaluate('document.getElementById("undo-recipe").click()');
  assert.deepEqual(await page.evaluate('readRecipe()'), initialRecipe);

  // 6. Test file picker / dropzone (valid .jsonc, oversized >512 KiB, unsupported .png) + hostile/XSS inputs
  await page.evaluate('document.getElementById("open-import-ide").click()');
  await page.waitFor('document.getElementById("import-ide-dialog").open');

  const fileAndHostile = await page.evaluate(`(async () => {
    const input = document.getElementById('import-ide-file');
    const dz = document.getElementById('import-ide-dropzone');

    // Valid dropped .jsonc file
    const dtValid = new DataTransfer();
    dtValid.items.add(new File([${JSON.stringify(IDE_SAMPLE_SNIPPETS[0].content)}], 'dropped-tokyo.jsonc', { type: 'application/json' }));
    const dropEvent = new DragEvent('drop', { dataTransfer: dtValid, bubbles: true, cancelable: true });
    dz.dispatchEvent(dropEvent);
    for (let i = 0; i < 60 && document.getElementById('import-ide-filename').textContent !== 'dropped-tokyo.jsonc'; i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const afterValidDrop = {
      filename: document.getElementById('import-ide-filename').textContent,
      name: document.getElementById('import-ide-name').textContent,
      applyDisabled: document.getElementById('import-ide-apply').disabled,
    };

    // Oversized file (>512 KiB) via file input
    const dtBig = new DataTransfer();
    dtBig.items.add(new File(['x'.repeat(530000)], 'huge.json', { type: 'application/json' }));
    input.files = dtBig.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 20));
    const afterBigFile = {
      errorVisible: !document.getElementById('import-ide-error').hidden,
      errorCode: document.getElementById('import-ide-error-code').textContent,
      applyDisabled: document.getElementById('import-ide-apply').disabled,
    };

    // Unsupported extension (.png)
    const dtPng = new DataTransfer();
    dtPng.items.add(new File(['fake'], 'cat.png', { type: 'image/png' }));
    input.files = dtPng.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 20));
    const afterPngFile = {
      errorVisible: !document.getElementById('import-ide-error').hidden,
      errorCode: document.getElementById('import-ide-error-code').textContent,
    };

    // Malformed & hostile XSS payloads in textarea
    const ta = document.getElementById('import-ide-input');
    ta.value = '{"__proto__": {"abPolluted": true}, "name": "<script>window.__xss=1</script>", "colors": {"editor.background": "#111"}}';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const afterProto = {
      errorVisible: !document.getElementById('import-ide-error').hidden,
      errorCode: document.getElementById('import-ide-error-code').textContent,
      applyDisabled: document.getElementById('import-ide-apply').disabled,
      polluted: ({}).abPolluted === true,
    };

    ta.value = JSON.stringify({
      name: '<img src=x onerror="window.__xss=1">Evil<b>Theme</b>',
      type: 'dark',
      colors: {
        'editor.background': '#161822',
        'editor.foreground': '#eef2ff',
        'focusBorder': '#7aa2f7',
      },
    });
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const afterXssName = {
      name: document.getElementById('import-ide-name').textContent,
      xssRan: window.__xss === 1,
      injectedImgs: document.getElementById('import-ide-dialog').querySelectorAll('img, script').length,
    };

    // Malformed syntax error
    ta.value = '{ "colors": { broken';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const afterMalformed = {
      format: document.getElementById('import-ide-format-pill').dataset.format,
      errorVisible: !document.getElementById('import-ide-error').hidden,
      errorCode: document.getElementById('import-ide-error-code').textContent,
      applyDisabled: document.getElementById('import-ide-apply').disabled,
    };

    // Clear resets to empty cleanly
    document.getElementById('import-ide-clear').click();
    const afterClear = {
      emptyVisible: !document.getElementById('import-ide-empty').hidden,
      value: ta.value,
      applyDisabled: document.getElementById('import-ide-apply').disabled,
    };

    document.getElementById('import-ide-close').click();
    return { afterValidDrop, afterBigFile, afterPngFile, afterProto, afterXssName, afterMalformed, afterClear };
  })()`);

  assert.deepEqual(fileAndHostile.afterValidDrop, {
    filename: 'dropped-tokyo.jsonc',
    name: 'Tokyo Night Storm',
    applyDisabled: false,
  });
  assert.deepEqual(fileAndHostile.afterBigFile, {
    errorVisible: true,
    errorCode: 'INPUT_TOO_LARGE',
    applyDisabled: true,
  });
  assert.deepEqual(fileAndHostile.afterPngFile, {
    errorVisible: true,
    errorCode: 'UNSUPPORTED_FILE',
  });
  assert.deepEqual(fileAndHostile.afterProto, {
    errorVisible: true,
    errorCode: 'PROTOTYPE_POLLUTION',
    applyDisabled: true,
    polluted: false,
  });
  assert.equal(fileAndHostile.afterXssName.xssRan, false);
  assert.equal(fileAndHostile.afterXssName.injectedImgs, 0);
  assert.doesNotMatch(fileAndHostile.afterXssName.name, /<|onerror|script/i);
  assert.deepEqual(fileAndHostile.afterMalformed, {
    format: 'unknown',
    errorVisible: true,
    errorCode: 'PARSE_ERROR',
    applyDisabled: true,
  });
  assert.deepEqual(fileAndHostile.afterClear, {
    emptyVisible: true,
    value: '',
    applyDisabled: true,
  });

  // 7. Launch via ⌘K Command Palette in EN and ZH
  await page.evaluate(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    const input = document.getElementById('ab-cmdk-input');
    input.value = 'Import VS Code / Zed / Base16 / CSS theme';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await page.waitFor('document.getElementById("import-ide-dialog").open');
  assert.equal(await page.evaluate('document.getElementById("ab-cmdk-dialog").open'), false);
  assert.equal(await page.evaluate('document.getElementById("import-ide-title").textContent'), 'Import IDE Theme');
  await page.evaluate('document.getElementById("import-ide-close").click()');

  // Switch to ZH and launch via Ctrl+K ("导入编辑器主题")
  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=zh]').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    const input = document.getElementById('ab-cmdk-input');
    input.value = '导入编辑器主题';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await page.waitFor('document.getElementById("import-ide-dialog").open');
  const zhCheck = await page.evaluate(`({
    triggerLabel: document.getElementById('open-import-ide').textContent,
    title: document.getElementById('import-ide-title').textContent,
    applyLabel: document.getElementById('import-ide-apply').textContent,
    sample0Label: document.getElementById('import-ide-sample-vscode').textContent,
  })`);
  assert.equal(zhCheck.triggerLabel, '导入编辑器主题');
  assert.equal(zhCheck.title, '导入编辑器主题');
  assert.equal(zhCheck.applyLabel, '应用到工作台');
  assert.match(zhCheck.sample0Label, /VS Code JSONC/);
  await page.evaluate('document.getElementById("import-ide-close").click()');

  assert.deepEqual(page.errors, []);
});

test('Online Studio build:studio passes strict CSP and Import IDE Theme dialog has zero horizontal overflow across 320/390/1280/1440 in dark & light', browserRequired, async t => {
  const out = await tempDir(t, 'ab-import-ide-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const required of [
    'playground/import-ide.mjs',
    'playground/import-ide.css',
    'src/core/import-theme.mjs',
  ]) {
    assert.ok(files.includes(required), `Online Studio build missing ${required}`);
  }

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.querySelector("#open-import-ide") && document.querySelector("#ab-cmdk-dialog")');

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
        for (let i = 0; i < 200 && !doc.getElementById('ab-cmdk-dialog'); i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        doc.querySelector('[name=mode][value=${mode}]').click();
        doc.getElementById('open-import-ide').click();
        for (let i = 0; i < 120 && !doc.getElementById('import-ide-dialog')?.open; i++) {
          await new Promise(r => setTimeout(r, 25));
        }

        // Load VS Code JSONC sample and then multi-theme Zed family to stress-test variant selector + swatches
        doc.getElementById('import-ide-sample-vscode').click();
        const dlg = doc.getElementById('import-ide-dialog');
        const body = dlg.querySelector('.im-body');
        const sampleRect = dlg.getBoundingClientRect();
        const samplePageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const sampleDialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        const sampleBodyOverflow = body.scrollWidth - body.clientWidth;

        // Also test multi-theme Zed + auto-contrast warning state for overflow
        const ta = doc.getElementById('import-ide-input');
        ta.value = ${JSON.stringify(LOW_CONTRAST_VSCODE_JSONC)};
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const warnDialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        const warnBodyOverflow = body.scrollWidth - body.clientWidth;

        ta.value = ${JSON.stringify(MULTI_THEME_ZED_JSON)};
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        const zedRect = dlg.getBoundingClientRect();
        const zedDialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        const zedBodyOverflow = body.scrollWidth - body.clientWidth;
        const swatchCount = doc.querySelectorAll('#import-ide-swatches .im-swatch-chip').length;

        frame.remove();
        return {
          width: ${width},
          mode: ${JSON.stringify(mode)},
          swatchCount,
          samplePageOverflow,
          sampleDialogOverflow,
          sampleBodyOverflow,
          warnDialogOverflow,
          warnBodyOverflow,
          zedDialogOverflow,
          zedBodyOverflow,
          fitsViewport: sampleRect.width <= ${width} && sampleRect.left >= -1 && sampleRect.right <= ${width} + 1
            && zedRect.width <= ${width} && zedRect.left >= -1 && zedRect.right <= ${width} + 1,
        };
      })()`);
      matrix.push(row);
    }
  }

  for (const row of matrix) {
    assert.ok(row.swatchCount >= 4, `Expected swatches at ${row.width}px ${row.mode}`);
    assert.ok(row.samplePageOverflow <= 1, `Page overflow at ${row.width}px ${row.mode}: +${row.samplePageOverflow}px`);
    assert.ok(row.sampleDialogOverflow <= 1, `Dialog overflow at ${row.width}px ${row.mode}: +${row.sampleDialogOverflow}px`);
    assert.ok(row.sampleBodyOverflow <= 1, `Body overflow at ${row.width}px ${row.mode}: +${row.sampleBodyOverflow}px`);
    assert.ok(row.warnDialogOverflow <= 1, `Warn dialog overflow at ${row.width}px ${row.mode}: +${row.warnDialogOverflow}px`);
    assert.ok(row.warnBodyOverflow <= 1, `Warn body overflow at ${row.width}px ${row.mode}: +${row.warnBodyOverflow}px`);
    assert.ok(row.zedDialogOverflow <= 1, `Zed dialog overflow at ${row.width}px ${row.mode}: +${row.zedDialogOverflow}px`);
    assert.ok(row.zedBodyOverflow <= 1, `Zed body overflow at ${row.width}px ${row.mode}: +${row.zedBodyOverflow}px`);
    assert.equal(row.fitsViewport, true, `Import IDE dialog exceeded viewport at ${row.width}px ${row.mode}`);
  }

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

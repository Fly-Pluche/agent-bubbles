import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  NATIVE_EXPORT_SHORTCUTS,
  buildNativeExportPaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const ALL_FORMATS = ['vscode', 'zed', 'tailwind', 'css-vars', 'codex', 'opencode'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

async function tempDir(t, prefix = 'ab-native-export-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-native-local-');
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

function assertValidFormatOutput(format, mode, text) {
  if (format === 'vscode') {
    const parsed = JSON.parse(text);
    assert.ok(parsed['workbench.colorCustomizations'], 'vscode output must have workbench.colorCustomizations');
    assert.match(parsed['workbench.colorCustomizations']['editor.background'], /^#[0-9a-f]{6}$/i);
    assert.match(parsed['workbench.colorCustomizations']['chat.requestBackground'], /^#[0-9a-f]{6}$/i);
  } else if (format === 'zed') {
    const parsed = JSON.parse(text);
    assert.equal(parsed.$schema, 'https://zed.dev/schema/themes/v0.2.0.json');
    assert.equal(parsed.themes[0].appearance, mode);
    assert.match(parsed.themes[0].style['editor.background'], /^#[0-9a-f]{6}$/i);
  } else if (format === 'tailwind') {
    assert.match(text, /@theme\s*\{/);
    assert.match(text, /--color-chat-canvas:\s*#[0-9a-f]{6};/i);
    assert.match(text, /--color-chat-user:\s*#[0-9a-f]{6};/i);
    assert.match(text, /--radius-chat:\s*\d+px;/);
  } else if (format === 'css-vars') {
    assert.match(text, /:root\s*\{/);
    assert.match(text, new RegExp(`color-scheme:\\s*${mode};`));
    assert.match(text, /--ab-canvas:\s*#[0-9a-f]{6};/i);
    assert.match(text, /--ab-user-bg:\s*#[0-9a-f]{6};/i);
    assert.match(text, /--ab-accent:\s*#[0-9a-f]{6};/i);
  } else if (format === 'codex') {
    assert.ok(text.startsWith('codex-theme-v1:'));
    const parsed = JSON.parse(text.slice('codex-theme-v1:'.length));
    assert.equal(parsed.variant, mode);
    assert.match(parsed.theme.surface, /^#[0-9a-f]{6}$/i);
  } else if (format === 'opencode') {
    const parsed = JSON.parse(text);
    assert.equal(parsed.$schema, 'https://opencode.ai/theme.json');
    assert.ok(parsed[mode]?.hue?.accent, `opencode output missing ${mode}.hue.accent`);
  } else {
    assert.fail('Unexpected format: ' + format);
  }
}

test('types/index.d.ts and command-palette shortcuts cover all 6 native export formats cleanly and remain browser-safe', async () => {
  const dts = await readFile(resolve('types/index.d.ts'), 'utf8');
  assert.doesNotThrow(() => stripTypeScriptTypes(dts));
  assert.match(
    dts,
    /export\s+type\s+NativeThemeTarget\s*=\s*'codex'\s*\|\s*'opencode'\s*\|\s*'vscode'\s*\|\s*'zed'\s*\|\s*'css-vars'\s*\|\s*'tailwind';/,
  );
  assert.match(dts, /export\s+interface\s+ExportNativeThemeOptions\s*\{[\s\S]*?format\?:\s*NativeThemeTarget;/);
  assert.match(dts, /export\s+interface\s+NativeThemeExport\s*\{[\s\S]*?format:\s*NativeThemeTarget;[\s\S]*?mime:\s*string;/);
  assert.match(dts, /readonly\s+formats:\s*readonly\s+NativeThemeTarget\[\];/);

  // Command palette exports all 6 formats in both EN and ZH
  assert.deepEqual(NATIVE_EXPORT_SHORTCUTS.map(s => s.format), ALL_FORMATS);
  for (const lang of ['en', 'zh']) {
    const selected = [];
    const items = buildNativeExportPaletteItems({ lang, onSelect: fmt => selected.push(fmt) });
    assert.equal(items.length, 6);
    for (const item of items) {
      assert.equal(item.group, 'actions');
      assert.equal(item.keepFocusAfter, true);
      item.run();
    }
    assert.deepEqual(selected, ALL_FORMATS);

    // Search discovery checks
    assert.equal(filterPaletteItems(items, 'vscode')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(items, 'cursor')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(items, 'windsurf')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(items, 'zed')[0].item.id, 'action-export-zed');
    assert.equal(filterPaletteItems(items, 'tailwind')[0].item.id, 'action-export-tailwind');
    assert.equal(filterPaletteItems(items, 'css-vars')[0].item.id, 'action-export-css-vars');
    assert.equal(filterPaletteItems(items, 'codex')[0].item.id, 'action-export-codex');
    assert.equal(filterPaletteItems(items, 'opencode')[0].item.id, 'action-export-opencode');
  }

  // Zero node:* imports in touched browser modules
  for (const rel of ['playground/playground.mjs', 'playground/command-palette.mjs', 'playground/i18n.mjs', 'src/core/native-theme.mjs']) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
  }
});

test('Studio Export Colors dialog supports all 6 formats, dark/light live updates, Copy + Download, and ⌘K launch', browserRequired, async t => {
  const baseUrl = await startLocalStudio(t);
  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent');

  // Select a rich flagship theme (starship) and switch to EN for deterministic checks
  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=en]').click();
    document.querySelector('[data-featured="starship"]').click();
  })()`);
  await page.waitFor('document.querySelector("[data-featured=starship][aria-pressed=true]")');

  const expectedRecipe = await page.evaluate(`(() => {
    const d = document.getElementById('recipe-source');
    const was = d.open;
    d.open = true;
    d.dispatchEvent(new Event('toggle'));
    const parsed = JSON.parse(document.getElementById('json').textContent);
    if (!was) { d.open = false; d.dispatchEvent(new Event('toggle')); }
    return parsed;
  })()`);

  // 1. Open Export Colors dialog and inspect initial 6-tab ARIA state
  await page.evaluate('document.getElementById("export-colors").click()');
  await page.waitFor('document.getElementById("color-dialog").open');

  const tabMeta = await page.evaluate(`(() => {
    const tabs = [...document.querySelectorAll('#color-format-tabs [role="tab"]')];
    return tabs.map(t => ({
      id: t.id,
      format: t.dataset.colorFormat,
      selected: t.getAttribute('aria-selected'),
      controls: t.getAttribute('aria-controls'),
      tabIndex: t.tabIndex,
    }));
  })()`);
  assert.deepEqual(tabMeta.map(t => t.format), ALL_FORMATS);
  assert.equal(tabMeta[0].selected, 'true');
  assert.equal(tabMeta[0].tabIndex, 0);
  for (const tab of tabMeta.slice(1)) {
    assert.equal(tab.selected, 'false');
    assert.equal(tab.tabIndex, -1);
    assert.equal(tab.controls, 'color-panel');
  }

  // 2. Test keyboard navigation across format tabs (ArrowRight -> zed, End -> opencode, Home -> vscode)
  const keyboardNav = await page.evaluate(`(() => {
    const list = document.getElementById('color-format-tabs');
    const first = document.getElementById('color-tab-vscode');
    first.focus();
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    const afterRight = document.activeElement.dataset.colorFormat;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    const afterEnd = document.activeElement.dataset.colorFormat;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    const afterLeft = document.activeElement.dataset.colorFormat;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    const afterHome = document.activeElement.dataset.colorFormat;
    return { afterRight, afterEnd, afterLeft, afterHome };
  })()`);
  assert.deepEqual(keyboardNav, {
    afterRight: 'zed',
    afterEnd: 'opencode',
    afterLeft: 'codex',
    afterHome: 'vscode',
  });

  // 3. Switch across all 6 formats × dark/light modes and verify exact output, filename, hint, swatches, and sample preview
  const seenHintsEn = new Set();
  for (const format of ALL_FORMATS) {
    const byMode = {};
    for (const mode of ['dark', 'light']) {
      const snap = await page.evaluate(`(() => {
        document.getElementById('color-tab-${format}').click();
        document.getElementById('color-mode-${mode}').click();
        return {
          text: document.getElementById('color-text').value,
          filename: document.getElementById('color-filename').textContent,
          badge: document.getElementById('color-format-badge').textContent,
          hint: document.getElementById('color-hint').textContent,
          sampleBg: document.getElementById('color-sample').style.background,
          swatchCount: document.querySelectorAll('#color-swatches .color-swatch-dot').length,
          selectedTab: document.querySelector('#color-format-tabs [aria-selected="true"]').dataset.colorFormat,
          pressedMode: document.querySelector('#color-mode-switch [aria-pressed="true"]').dataset.colorMode,
          selectApp: document.getElementById('color-app').value,
          selectMode: document.getElementById('color-mode').value,
        };
      })()`);
      const expected = exportNativeTheme(expectedRecipe, { target: format, mode });
      assert.equal(snap.text, expected.text, `Output mismatch for ${format}/${mode}`);
      assertValidFormatOutput(format, mode, snap.text);
      assert.equal(snap.filename, expected.filename);
      assert.ok(snap.badge.length >= 2);
      assert.ok(snap.hint.length > 15);
      assert.equal(snap.swatchCount, 8);
      assert.equal(snap.selectedTab, format);
      assert.equal(snap.pressedMode, mode);
      assert.equal(snap.selectApp, format);
      assert.equal(snap.selectMode, mode);
      byMode[mode] = snap;
    }
    assert.notEqual(byMode.dark.text, byMode.light.text, `${format} dark/light output must differ`);
    assert.notEqual(byMode.dark.sampleBg, byMode.light.sampleBg, `${format} sample preview must update for dark/light`);
    seenHintsEn.add(byMode.dark.hint);
  }
  assert.equal(seenHintsEn.size, 6, 'Each of the 6 formats must show a distinct 1-line usage hint');

  // 4. Verify Copy + Download (with exact result.filename & MIME type)
  const copyDownload = await page.evaluate(`(async () => {
    const copies = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { copies.push(text); } },
    });
    const downloads = [];
    const origCreate = URL.createObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = blob => {
      downloads.push({ blob, type: blob.type });
      return origCreate(blob);
    };
    HTMLAnchorElement.prototype.click = function () {
      if (downloads.length) downloads[downloads.length - 1].download = this.download;
    };
    try {
      for (const fmt of ['vscode', 'tailwind', 'codex']) {
        document.getElementById('color-tab-' + fmt).click();
        document.getElementById('color-mode-dark').click();
        document.getElementById('color-copy').click();
        await new Promise(r => setTimeout(r, 15));
        const copyNotice = document.getElementById('color-notice').textContent;
        document.getElementById('color-download').click();
        const dlNotice = document.getElementById('color-notice').textContent;
        downloads[downloads.length - 1].copyNotice = copyNotice;
        downloads[downloads.length - 1].dlNotice = dlNotice;
        downloads[downloads.length - 1].fmt = fmt;
        downloads[downloads.length - 1].text = await downloads[downloads.length - 1].blob.text();
        delete downloads[downloads.length - 1].blob;
      }
      return { copies, downloads };
    } finally {
      URL.createObjectURL = origCreate;
      HTMLAnchorElement.prototype.click = origClick;
    }
  })()`);

  assert.equal(copyDownload.copies.length, 3);
  for (let i = 0; i < 3; i++) {
    const dl = copyDownload.downloads[i];
    const expected = exportNativeTheme(expectedRecipe, { target: dl.fmt, mode: 'dark' });
    assert.equal(copyDownload.copies[i], expected.text);
    assert.equal(dl.text, expected.text);
    assert.equal(dl.download, expected.filename);
    assert.ok(dl.type.startsWith(expected.mime.split(';')[0]), `Expected MIME starting with ${expected.mime}, got ${dl.type}`);
    assert.match(dl.copyNotice, /copied/i);
    assert.ok(dl.dlNotice.includes(expected.filename));
  }

  // Close dialog and verify ZH localization works inside Export Colors
  await page.evaluate(`(() => {
    document.getElementById('color-dialog').close();
    document.querySelector('[name=lang][value=zh]').click();
  })()`);

  // 5. Verify ⌘K Command Palette launches Export Colors directly to each of the 6 formats
  const cmdkQueries = [
    ['vscode', 'vscode'],
    ['zed', 'zed'],
    ['tailwind', 'tailwind'],
    ['css-vars', 'css-vars'],
    ['codex', 'codex'],
    ['opencode', 'opencode'],
  ];
  for (const [query, expectedFormat] of cmdkQueries) {
    await page.evaluate(`(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
      const input = document.getElementById('ab-cmdk-input');
      input.value = ${JSON.stringify(query)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    })()`);
    await page.waitFor('document.getElementById("color-dialog").open');
    const launched = await page.evaluate(`({
      paletteOpen: document.getElementById('ab-cmdk-dialog').open,
      selectedFormat: document.querySelector('#color-format-tabs [aria-selected="true"]')?.dataset.colorFormat,
      hint: document.getElementById('color-hint').textContent,
      text: document.getElementById('color-text').value,
      filename: document.getElementById('color-filename').textContent,
    })`);
    assert.equal(launched.paletteOpen, false);
    assert.equal(launched.selectedFormat, expectedFormat);
    assert.ok(/[\u4e00-\u9fff]/.test(launched.hint), `Expected ZH hint for ${expectedFormat}, got: ${launched.hint}`);
    const mode = await page.evaluate('document.getElementById("color-mode").value');
    const expected = exportNativeTheme(expectedRecipe, { target: expectedFormat, mode });
    assert.equal(launched.text, expected.text);
    assert.equal(launched.filename, expected.filename);
    await page.evaluate('document.getElementById("color-dialog").close()');
  }

  assert.deepEqual(page.errors, []);
});

test('Online Studio build:studio passes strict CSP and Export Colors dialog has zero horizontal overflow across 320/390/1280/1440 in dark & light', browserRequired, async t => {
  const out = await tempDir(t, 'ab-native-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  assert.ok(files.includes('src/core/native-theme.mjs'));
  assert.ok(files.includes('playground/playground.mjs'));
  assert.ok(files.includes('playground/command-palette.mjs'));

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.querySelector("#export-colors") && document.querySelector("#ab-cmdk-dialog")');

  // Verify Online Studio Export Colors works under strict CSP across all 6 formats
  await host.evaluate('document.getElementById("export-colors").click()');
  await host.waitFor('document.getElementById("color-dialog").open');
  const onlineFormats = await host.evaluate(`(() => {
    const out = {};
    for (const fmt of ${JSON.stringify(ALL_FORMATS)}) {
      document.getElementById('color-tab-' + fmt).click();
      out[fmt] = {
        filename: document.getElementById('color-filename').textContent,
        len: document.getElementById('color-text').value.length,
      };
    }
    document.getElementById('color-dialog').close();
    return out;
  })()`);
  for (const fmt of ALL_FORMATS) {
    assert.ok(onlineFormats[fmt].filename.startsWith('agent-bubbles-'), `Missing filename for ${fmt}`);
    assert.ok(onlineFormats[fmt].len > 80, `Expected non-empty export for ${fmt}`);
  }

  // Responsive viewport matrix: 320, 390, 1280, 1440 × dark/light with Export Colors dialog open
  const studioPath = new URL(url).pathname;
  const matrix = [];
  for (const width of [320, 390, 1280, 1440]) {
    for (const mode of ['dark', 'light']) {
      const row = await host.evaluate(`(async () => {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;height:840px;border:0;width:${width}px';
        frame.src = ${JSON.stringify(studioPath)};
        document.body.append(frame);
        await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
        const doc = frame.contentDocument;
        for (let i = 0; i < 160 && !doc.getElementById('export-colors'); i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        doc.querySelector('[name=mode][value=${mode}]').click();
        doc.getElementById('export-colors').click();
        for (let i = 0; i < 120 && !doc.getElementById('color-dialog').open; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        const dlg = doc.getElementById('color-dialog');
        const rect = dlg.getBoundingClientRect();
        const pageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
        const dialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        const tabsVisible = doc.querySelectorAll('#color-format-tabs [role="tab"]').length;
        // Also check Codex single-line payload wrapping doesn't cause overflow
        doc.getElementById('color-tab-codex').click();
        const codexDialogOverflow = dlg.scrollWidth - dlg.clientWidth;
        frame.remove();
        return {
          width: ${width},
          mode: ${JSON.stringify(mode)},
          pageOverflow,
          dialogOverflow,
          codexDialogOverflow,
          tabsVisible,
          fitsViewport: rect.width <= ${width} && rect.left >= -1 && rect.right <= ${width} + 1,
        };
      })()`);
      matrix.push(row);
    }
  }

  for (const row of matrix) {
    assert.equal(row.tabsVisible, 6);
    assert.ok(row.pageOverflow <= 1, `Page horizontal overflow at ${row.width}px ${row.mode}: +${row.pageOverflow}px`);
    assert.ok(row.dialogOverflow <= 1, `Dialog horizontal overflow at ${row.width}px ${row.mode}: +${row.dialogOverflow}px`);
    assert.ok(row.codexDialogOverflow <= 1, `Codex tab horizontal overflow at ${row.width}px ${row.mode}: +${row.codexDialogOverflow}px`);
    assert.equal(row.fitsViewport, true, `Export Colors dialog exceeded viewport at ${row.width}px ${row.mode}`);
  }

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

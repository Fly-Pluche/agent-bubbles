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
  buildImportIdePaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const ALL_FORMATS = [
  'vscode',
  'zed',
  'tailwind',
  'css-vars',
  'codex',
  'opencode',
  'ghostty',
  'alacritty',
  'wezterm',
  'kitty',
  'warp',
  'base16',
];
const EXPECTED_BADGES = Object.freeze({
  vscode: 'JSON',
  zed: 'JSON',
  tailwind: 'CSS',
  'css-vars': 'CSS',
  codex: 'TXT',
  opencode: 'JSON',
  ghostty: 'CONF',
  alacritty: 'TOML',
  wezterm: 'TOML',
  kitty: 'CONF',
  warp: 'YAML',
  base16: 'YAML',
});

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
  } else if (format === 'ghostty') {
    assert.match(text, new RegExp(`^# Agent Bubbles .*\\(${mode}\\) · Ghostty Theme`));
    for (const key of ['background', 'foreground', 'cursor-color', 'cursor-text', 'selection-background', 'selection-foreground']) {
      assert.match(text, new RegExp(`^${key} = #[0-9a-f]{6}$`, 'm'), `ghostty missing ${key}`);
    }
    for (let i = 0; i < 16; i++) {
      assert.match(text, new RegExp(`^palette = ${i}=#[0-9a-f]{6}$`, 'm'), `ghostty missing palette ${i}`);
    }
  } else if (format === 'alacritty') {
    assert.match(text, new RegExp(`^# Agent Bubbles .*\\(${mode}\\) · Alacritty Theme`));
    for (const section of ['[colors.primary]', '[colors.cursor]', '[colors.selection]', '[colors.normal]', '[colors.bright]']) {
      assert.ok(text.includes(section), `alacritty missing section ${section}`);
    }
    assert.match(text, /^background = "#[0-9a-f]{6}"$/m);
    assert.match(text, /^foreground = "#[0-9a-f]{6}"$/m);
    assert.match(text, /^cursor = "#[0-9a-f]{6}"$/m);
    assert.match(text, /^magenta = "#[0-9a-f]{6}"$/m);
  } else if (format === 'wezterm') {
    assert.match(text, new RegExp(`^# Agent Bubbles .*\\(${mode}\\) · WezTerm Color Scheme`));
    assert.ok(text.includes('[colors]'));
    assert.ok(text.includes('[metadata]'));
    assert.match(text, /^foreground = "#[0-9a-f]{6}"$/m);
    assert.match(text, /^background = "#[0-9a-f]{6}"$/m);
    assert.match(text, /^cursor_bg = "#[0-9a-f]{6}"$/m);
    assert.match(text, /^selection_bg = "#[0-9a-f]{6}"$/m);
    assert.ok(text.includes('ansi = ['));
    assert.ok(text.includes('brights = ['));
  } else if (format === 'kitty') {
    assert.match(text, new RegExp(`^# Agent Bubbles .*\\(${mode}\\) · Kitty Theme`));
    for (const key of ['foreground', 'background', 'selection_foreground', 'selection_background', 'cursor', 'cursor_text_color', 'active_tab_background']) {
      assert.match(text, new RegExp(`^${key} #[0-9a-f]{6}$`, 'm'), `kitty missing ${key}`);
    }
    for (let i = 0; i < 16; i++) {
      assert.match(text, new RegExp(`^color${i} #[0-9a-f]{6}$`, 'm'), `kitty missing color${i}`);
    }
  } else if (format === 'warp') {
    assert.match(text, new RegExp(`^# Agent Bubbles .*\\(${mode}\\) · Warp Theme`));
    assert.match(text, /^name: "Agent Bubbles — .+"$/m);
    assert.match(text, /^accent: "#[0-9a-f]{6}"$/m);
    assert.match(text, /^background: "#[0-9a-f]{6}"$/m);
    assert.match(text, /^foreground: "#[0-9a-f]{6}"$/m);
    assert.match(text, new RegExp(`^details: ${mode === 'dark' ? 'darker' : 'lighter'}$`, 'm'));
    assert.ok(text.includes('terminal_colors:'));
    assert.ok(text.includes('  normal:'));
    assert.ok(text.includes('  bright:'));
  } else if (format === 'base16') {
    assert.match(text, /^system: "base16"$/m);
    assert.match(text, new RegExp(`^variant: "${mode}"$`, 'm'));
    assert.match(text, /^palette:$/m);
    for (const slot of ['base00', 'base01', 'base02', 'base03', 'base04', 'base05', 'base06', 'base07', 'base08', 'base09', 'base0A', 'base0B', 'base0C', 'base0D', 'base0E', 'base0F']) {
      assert.match(text, new RegExp(`^  ${slot}: "#[0-9a-f]{6}"$`, 'm'), `base16 missing ${slot}`);
    }
  } else {
    assert.fail('Unexpected format: ' + format);
  }
}

test('types/index.d.ts, exportNativeTheme.formats, and command-palette shortcuts cover all 12 native export formats cleanly and remain browser-safe', async () => {
  const dts = await readFile(resolve('types/index.d.ts'), 'utf8');
  assert.doesNotThrow(() => stripTypeScriptTypes(dts));
  assert.match(
    dts,
    /export\s+type\s+NativeThemeTarget\s*=\s*[^;]*'codex'[^;]*'opencode'[^;]*'vscode'[^;]*'zed'[^;]*'css-vars'[^;]*'tailwind'[^;]*;/,
  );
  assert.match(dts, /export\s+interface\s+ExportNativeThemeOptions\s*\{[\s\S]*?format\?:\s*NativeThemeTarget;/);
  assert.match(dts, /export\s+interface\s+NativeThemeExport\s*\{[\s\S]*?format:\s*NativeThemeTarget;[\s\S]*?mime:\s*string;/);
  assert.match(dts, /readonly\s+formats:\s*readonly\s+NativeThemeTarget\[\];/);

  assert.equal(exportNativeTheme.formats.length, 12);
  assert.deepEqual([...exportNativeTheme.formats].sort(), [...ALL_FORMATS].sort());

  // Command palette exports all 12 formats in both EN and ZH without clashing with Import IDE / Terminal
  assert.deepEqual(NATIVE_EXPORT_SHORTCUTS.map(s => s.format), ALL_FORMATS);
  for (const lang of ['en', 'zh']) {
    const selected = [];
    const items = buildNativeExportPaletteItems({ lang, onSelect: fmt => selected.push(fmt) });
    assert.equal(items.length, 12);
    for (const item of items) {
      assert.equal(item.group, 'actions');
      assert.equal(item.keepFocusAfter, true);
      item.run();
    }
    assert.deepEqual(selected, ALL_FORMATS);

    const combined = [
      ...items,
      ...buildImportIdePaletteItems({ lang, onOpen: () => {} }),
    ];

    // Search discovery checks across all 12 formats + Import IDE / Terminal isolation
    assert.equal(filterPaletteItems(combined, 'vscode')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'cursor')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'windsurf')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'zed')[0].item.id, 'action-export-zed');
    assert.equal(filterPaletteItems(combined, 'tailwind')[0].item.id, 'action-export-tailwind');
    assert.equal(filterPaletteItems(combined, 'css-vars')[0].item.id, 'action-export-css-vars');
    assert.equal(filterPaletteItems(combined, 'codex')[0].item.id, 'action-export-codex');
    assert.equal(filterPaletteItems(combined, 'opencode')[0].item.id, 'action-export-opencode');
    assert.equal(filterPaletteItems(combined, 'ghostty')[0].item.id, 'action-export-ghostty');
    assert.equal(filterPaletteItems(combined, 'alacritty')[0].item.id, 'action-export-alacritty');
    assert.equal(filterPaletteItems(combined, 'wezterm')[0].item.id, 'action-export-wezterm');
    assert.equal(filterPaletteItems(combined, 'kitty')[0].item.id, 'action-export-kitty');
    assert.equal(filterPaletteItems(combined, 'warp')[0].item.id, 'action-export-warp');
    assert.equal(filterPaletteItems(combined, 'toml')[0].item.id, 'action-export-alacritty');
    assert.equal(filterPaletteItems(combined, 'base16 yaml')[0].item.id, 'action-export-base16');
    assert.equal(filterPaletteItems(combined, 'base16-yaml')[0].item.id, 'action-export-base16');
    assert.equal(filterPaletteItems(combined, 'export base16')[0].item.id, 'action-export-base16');
    assert.equal(filterPaletteItems(combined, 'tinted')[0].item.id, 'action-export-base16');
    // Terminal search surfaces all 5 terminal exports + terminal importer
    const terminalHits = filterPaletteItems(combined, 'terminal').map(r => r.item.id);
    for (const expectedId of ['action-export-ghostty', 'action-export-alacritty', 'action-export-wezterm', 'action-export-kitty', 'action-export-warp', 'action-import-ide']) {
      assert.ok(terminalHits.includes(expectedId), `Expected "terminal" query (${lang}) to include ${expectedId}`);
    }
    // Plain "base16", "import ide", and "import <terminal>" keep Import IDE / Terminal ranked #1
    assert.equal(filterPaletteItems(combined, 'base16')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, 'import ide')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, 'import ghostty')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, 'import kitty')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, 'import alacritty')[0].item.id, 'action-import-ide');
    assert.equal(filterPaletteItems(combined, 'import terminal')[0].item.id, 'action-import-ide');
  }

  // Zero node:* imports and zero innerHTML assignments in owned browser modules
  for (const rel of ['playground/playground.mjs', 'playground/command-palette.mjs', 'playground/i18n.mjs', 'src/core/native-theme.mjs']) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(src, /\.innerHTML\s*[+]?=/, `Forbidden innerHTML assignment in ${rel}`);
  }
});

test('Studio Export Colors dialog supports all 12 formats, dark/light live updates, Copy + Download, and ⌘K launch', browserRequired, async t => {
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

  // 1. Open Export Colors dialog and inspect initial 12-tab ARIA state + WCAG 12-format badge
  await page.evaluate('document.getElementById("export-colors").click()');
  await page.waitFor('document.getElementById("color-dialog").open');

  const wcagBadgeEn = await page.evaluate('document.querySelector("#color-dialog .color-wcag-badge").textContent');
  assert.match(wcagBadgeEn, /12 formats/);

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
  assert.equal(tabMeta.length, 12);
  assert.equal(tabMeta[0].selected, 'true');
  assert.equal(tabMeta[0].tabIndex, 0);
  for (const tab of tabMeta.slice(1)) {
    assert.equal(tab.selected, 'false');
    assert.equal(tab.tabIndex, -1);
    assert.equal(tab.controls, 'color-panel');
  }

  // 2. Test full keyboard navigation across all 12 format tabs (ArrowRight walk + wrap, End, ArrowLeft, ArrowUp, ArrowDown, Home)
  const keyboardNav = await page.evaluate(`(() => {
    const list = document.getElementById('color-format-tabs');
    const first = document.getElementById('color-tab-vscode');
    first.focus();
    const walkRight = [document.activeElement.dataset.colorFormat];
    for (let i = 0; i < 12; i++) {
      list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      walkRight.push(document.activeElement.dataset.colorFormat);
    }
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    const afterEnd = document.activeElement.dataset.colorFormat;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    const afterLeft = document.activeElement.dataset.colorFormat;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    const afterUp = document.activeElement.dataset.colorFormat;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    const afterDown = document.activeElement.dataset.colorFormat;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    const afterHome = document.activeElement.dataset.colorFormat;
    return { walkRight, afterEnd, afterLeft, afterUp, afterDown, afterHome };
  })()`);
  assert.deepEqual(keyboardNav, {
    walkRight: [...ALL_FORMATS, 'vscode'],
    afterEnd: 'base16',
    afterLeft: 'warp',
    afterUp: 'kitty',
    afterDown: 'warp',
    afterHome: 'vscode',
  });

  // 3. Switch across all 12 formats × dark/light modes and verify exact output, filename, badge, hint, swatches, and sample preview
  const seenHintsEn = new Set();
  const hintsByFormatEn = {};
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
      assert.equal(snap.badge, EXPECTED_BADGES[format], `Unexpected badge for ${format}`);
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
    hintsByFormatEn[format] = byMode.dark.hint;
  }
  assert.equal(seenHintsEn.size, 12, 'Each of the 12 formats must show a distinct usage hint');
  assert.ok(hintsByFormatEn.ghostty.includes('~/.config/ghostty/themes/'));
  assert.ok(hintsByFormatEn.alacritty.includes('~/.config/alacritty/themes/'));
  assert.ok(hintsByFormatEn.wezterm.includes('~/.config/wezterm/colors/<slug>.toml'));
  assert.ok(hintsByFormatEn.kitty.includes('~/.config/kitty/themes/<slug>.conf'));
  assert.ok(hintsByFormatEn.warp.includes('~/.warp/themes/<slug>.yaml'));
  assert.ok(hintsByFormatEn.base16.includes('Base16 YAML'));

  // 4. Verify Copy + Download (with exact result.filename & MIME type across core + all terminal/universal formats)
  const downloadTargets = ['vscode', 'tailwind', 'codex', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp', 'base16'];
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
      for (const fmt of ${JSON.stringify(downloadTargets)}) {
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

  assert.equal(copyDownload.copies.length, downloadTargets.length);
  for (let i = 0; i < downloadTargets.length; i++) {
    const dl = copyDownload.downloads[i];
    const expected = exportNativeTheme(expectedRecipe, { target: dl.fmt, mode: 'dark' });
    assert.equal(copyDownload.copies[i], expected.text);
    assert.equal(dl.text, expected.text);
    assert.equal(dl.download, expected.filename);
    assert.ok(dl.type.startsWith(expected.mime.split(';')[0]), `Expected MIME starting with ${expected.mime}, got ${dl.type}`);
    assert.match(dl.copyNotice, /copied/i);
    assert.ok(dl.dlNotice.includes(expected.filename));
  }
  assert.ok(copyDownload.downloads.find(d => d.fmt === 'wezterm').download.endsWith('.wezterm.toml'));
  assert.ok(copyDownload.downloads.find(d => d.fmt === 'kitty').download.endsWith('.kitty.conf'));
  assert.ok(copyDownload.downloads.find(d => d.fmt === 'warp').download.endsWith('.warp.yaml'));

  // Close dialog and verify ZH localization works inside Export Colors
  await page.evaluate(`(() => {
    document.getElementById('color-dialog').close();
    document.querySelector('[name=lang][value=zh]').click();
  })()`);
  const wcagBadgeZh = await page.evaluate('document.querySelector("#color-dialog .color-wcag-badge").textContent');
  assert.match(wcagBadgeZh, /12 种格式/);

  // 5. Verify ⌘K Command Palette launches Export Colors directly to each of the 12 formats
  const cmdkQueries = [
    ['vscode', 'vscode'],
    ['zed', 'zed'],
    ['tailwind', 'tailwind'],
    ['css-vars', 'css-vars'],
    ['codex', 'codex'],
    ['opencode', 'opencode'],
    ['ghostty', 'ghostty'],
    ['alacritty', 'alacritty'],
    ['wezterm', 'wezterm'],
    ['kitty', 'kitty'],
    ['warp', 'warp'],
    ['base16 yaml', 'base16'],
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
      badge: document.getElementById('color-format-badge').textContent,
    })`);
    assert.equal(launched.paletteOpen, false);
    assert.equal(launched.selectedFormat, expectedFormat);
    assert.equal(launched.badge, EXPECTED_BADGES[expectedFormat]);
    assert.ok(/[\u4e00-\u9fff]/.test(launched.hint), `Expected ZH hint for ${expectedFormat}, got: ${launched.hint}`);
    if (expectedFormat === 'ghostty') assert.ok(launched.hint.includes('~/.config/ghostty/themes/'));
    if (expectedFormat === 'alacritty') assert.ok(launched.hint.includes('~/.config/alacritty/themes/'));
    if (expectedFormat === 'wezterm') assert.ok(launched.hint.includes('~/.config/wezterm/colors/<slug>.toml'));
    if (expectedFormat === 'kitty') assert.ok(launched.hint.includes('~/.config/kitty/themes/<slug>.conf'));
    if (expectedFormat === 'warp') assert.ok(launched.hint.includes('~/.warp/themes/<slug>.yaml'));
    if (expectedFormat === 'base16') assert.ok(launched.hint.includes('Base16 YAML'));
    const mode = await page.evaluate('document.getElementById("color-mode").value');
    const expected = exportNativeTheme(expectedRecipe, { target: expectedFormat, mode });
    assert.equal(launched.text, expected.text);
    assert.equal(launched.filename, expected.filename);
    await page.evaluate('document.getElementById("color-dialog").close()');
  }

  assert.deepEqual(page.errors, []);
});

test('Online Studio build:studio passes strict CSP and 12-format Export Colors dialog has zero horizontal overflow across 320/390/1280/1440 in EN/ZH dark & light', browserRequired, async t => {
  const out = await tempDir(t, 'ab-native-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  assert.ok(files.includes('src/core/native-theme.mjs'));
  assert.ok(files.includes('playground/playground.mjs'));
  assert.ok(files.includes('playground/command-palette.mjs'));

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.querySelector("#export-colors") && document.querySelector("#ab-cmdk-dialog")');

  // Verify Online Studio Export Colors works under strict CSP across all 12 formats
  await host.evaluate('document.getElementById("export-colors").click()');
  await host.waitFor('document.getElementById("color-dialog").open');
  const onlineFormats = await host.evaluate(`(() => {
    const out = {};
    for (const fmt of ${JSON.stringify(ALL_FORMATS)}) {
      document.getElementById('color-tab-' + fmt).click();
      out[fmt] = {
        filename: document.getElementById('color-filename').textContent,
        badge: document.getElementById('color-format-badge').textContent,
        len: document.getElementById('color-text').value.length,
      };
    }
    document.getElementById('color-dialog').close();
    return out;
  })()`);
  for (const fmt of ALL_FORMATS) {
    assert.ok(onlineFormats[fmt].filename.startsWith('agent-bubbles-'), `Missing filename for ${fmt}`);
    assert.equal(onlineFormats[fmt].badge, EXPECTED_BADGES[fmt], `Unexpected Online Studio badge for ${fmt}`);
    assert.ok(onlineFormats[fmt].len > 80, `Expected non-empty export for ${fmt}`);
  }
  assert.ok(onlineFormats.ghostty.filename.endsWith('.ghostty'));
  assert.ok(onlineFormats.alacritty.filename.endsWith('.alacritty.toml'));
  assert.ok(onlineFormats.wezterm.filename.endsWith('.wezterm.toml'));
  assert.ok(onlineFormats.kitty.filename.endsWith('.kitty.conf'));
  assert.ok(onlineFormats.warp.filename.endsWith('.warp.yaml'));
  assert.ok(onlineFormats.base16.filename.endsWith('.base16.yaml'));

  // Responsive viewport matrix: 320, 390, 1280, 1440 × EN/ZH × dark/light with 12-format Export Colors dialog open
  const studioPath = new URL(url).pathname;
  const matrix = [];
  for (const width of [320, 390, 1280, 1440]) {
    for (const mode of ['dark', 'light']) {
      for (const lang of ['en', 'zh']) {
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
          doc.querySelector('[name=lang][value=${lang}]').click();
          doc.querySelector('[name=mode][value=${mode}]').click();
          doc.getElementById('export-colors').click();
          for (let i = 0; i < 120 && !doc.getElementById('color-dialog').open; i++) {
            await new Promise(r => setTimeout(r, 25));
          }
          const dlg = doc.getElementById('color-dialog');
          const tablist = doc.getElementById('color-format-tabs');
          const open = dlg.open;
          const rect = dlg.getBoundingClientRect();
          const tablistRect = tablist.getBoundingClientRect();
          const pageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
          const dialogOverflow = dlg.scrollWidth - dlg.clientWidth;
          const tabs = [...doc.querySelectorAll('#color-format-tabs [role="tab"]')];
          const rowBuckets = [];
          let anyTabClipped = false;
          for (const t of tabs) {
            const tr = t.getBoundingClientRect();
            if (tr.left < tablistRect.left - 1 || tr.right > tablistRect.right + 1 || tr.width <= 0) {
              anyTabClipped = true;
            }
            const top = Math.round(tr.top);
            const bucket = rowBuckets.find(b => Math.abs(b.top - top) <= 3);
            if (bucket) bucket.count++;
            else rowBuckets.push({ top, count: 1 });
          }
          // Check Codex single-line payload + terminal/universal tabs don't cause horizontal overflow
          const tabOverflows = {};
          for (const fmt of ['codex', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp', 'base16']) {
            doc.getElementById('color-tab-' + fmt).click();
            tabOverflows[fmt] = dlg.scrollWidth - dlg.clientWidth;
          }
          frame.remove();
          return {
            width: ${width},
            mode: ${JSON.stringify(mode)},
            lang: ${JSON.stringify(lang)},
            open,
            pageOverflow,
            dialogOverflow,
            tabOverflows,
            tabsVisible: tabs.length,
            anyTabClipped,
            rowCounts: rowBuckets.map(b => b.count),
            fitsViewport: rect.width > 0 && rect.width <= ${width} && rect.left >= -1 && rect.right <= ${width} + 1,
          };
        })()`);
        matrix.push(row);
      }
    }
  }

  for (const row of matrix) {
    assert.equal(row.open, true, `Export Colors dialog did not open at ${row.width}px ${row.lang} ${row.mode}`);
    assert.equal(row.tabsVisible, 12);
    assert.equal(row.anyTabClipped, false, `Clipped tab at ${row.width}px ${row.lang} ${row.mode}`);
    if (row.width >= 1280) {
      assert.deepEqual(row.rowCounts, [4, 4, 4], `Expected crisp 4x3 grid at ${row.width}px ${row.lang} ${row.mode}, got ${JSON.stringify(row.rowCounts)}`);
    } else if (row.width <= 390) {
      assert.deepEqual(row.rowCounts, [2, 2, 2, 2, 2, 2], `Expected crisp 2x6 grid at ${row.width}px ${row.lang} ${row.mode}, got ${JSON.stringify(row.rowCounts)}`);
    }
    assert.ok(row.pageOverflow <= 1, `Page horizontal overflow at ${row.width}px ${row.lang} ${row.mode}: +${row.pageOverflow}px`);
    assert.ok(row.dialogOverflow <= 1, `Dialog horizontal overflow at ${row.width}px ${row.lang} ${row.mode}: +${row.dialogOverflow}px`);
    for (const [fmt, ov] of Object.entries(row.tabOverflows)) {
      assert.ok(ov <= 1, `${fmt} tab horizontal overflow at ${row.width}px ${row.lang} ${row.mode}: +${ov}px`);
    }
    assert.equal(row.fitsViewport, true, `Export Colors dialog exceeded viewport at ${row.width}px ${row.lang} ${row.mode}`);
  }

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

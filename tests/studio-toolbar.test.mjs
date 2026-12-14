import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import test from 'node:test';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

function makeTempDir(t, prefix = 'ab-toolbar-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

async function serveDir(t, dir) {
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = resolve(dir, rel);
    if (!file.startsWith(dir) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}/`;
}

test('Slimmed Studio toolbar preserves all action IDs, toggles mutually exclusive details menus, handles Escape/outside-click, and has zero overflow across viewports', browserRequired, async t => {
  const userDir = makeTempDir(t, 'ab-toolbar-local-');
  const server = await preview(0, { userDir });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}/`;

  const page = await openTestPage(t, url, { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === 31');

  const check = await page.evaluate(`(async () => {
    const design = document.getElementById('toolbar-design-menu');
    const share = document.getElementById('toolbar-share-menu');
    const designSummary = design.querySelector(':scope > summary');
    const shareSummary = share.querySelector(':scope > summary');

    // Verify every preserved legacy button ID still exists in DOM.
    const requiredIds = [
      'undo-recipe', 'redo-recipe', 'target-host-top', 'save-recipe', 'desktop-setup',
      'export-colors', 'open-harmony-lab', 'open-mixer', 'ai-theme-open', 'surprise-remix',
      'open-import-ide', 'import', 'share-link', 'share-card-open', 'reset', 'recipe-file',
    ];
    const missingIds = requiredIds.filter(id => !document.getElementById(id));
    const topMenusCount = document.querySelectorAll('.ab-toolbar-actions > details.ab-toolbar-menu').length;

    // Opening Design menu opens it; opening Share menu automatically closes Design menu.
    designSummary.click();
    const designOpened = design.open;
    shareSummary.click();
    const shareOpened = share.open;
    const designClosedBySibling = !design.open;

    // Escape closes active menu and returns focus to its summary.
    document.getElementById('share-link').focus();
    share.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const closedByEscape = !share.open;
    const focusedSummaryAfterEsc = document.activeElement === shareSummary;

    // Clicking outside closes open menu.
    designSummary.click();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const closedByOutside = !design.open;

    // Clicking a child button inside menu closes menu cleanly.
    designSummary.click();
    document.getElementById('open-harmony-lab').click();
    const closedAfterChildClick = !design.open;
    const harmonyOpened = document.getElementById('harmony-lab-dialog').open;
    document.getElementById('harmony-lab-dialog').dispatchEvent(new Event('cancel', { cancelable: true }));

    return {
      missingIds,
      topMenusCount,
      designOpened,
      shareOpened,
      designClosedBySibling,
      closedByEscape,
      focusedSummaryAfterEsc,
      closedByOutside,
      closedAfterChildClick,
      harmonyOpened,
    };
  })()`);

  assert.deepEqual(check.missingIds, []);
  assert.equal(check.topMenusCount, 2);
  assert.equal(check.designOpened, true);
  assert.equal(check.shareOpened, true);
  assert.equal(check.designClosedBySibling, true);
  assert.equal(check.closedByEscape, true);
  assert.equal(check.focusedSummaryAfterEsc, true);
  assert.equal(check.closedByOutside, true);
  assert.equal(check.closedAfterChildClick, true);
  assert.equal(check.harmonyOpened, true);
  assert.deepEqual(page.errors, []);

  // Verify Online Studio slimmed toolbar has zero horizontal overflow across 320/390/1280/1440 in EN & ZH.
  const outDir = join(makeTempDir(t, 'ab-toolbar-online-'), 'site');
  await buildStudio({ out: outDir, shareBase: '' });
  const onlineUrl = await serveDir(t, outDir);
  const host = await openTestPage(t, onlineUrl, { monitor: true });
  await host.waitFor('document.querySelectorAll("#featured-strip .swatch").length === 31');

  const overflows = await host.evaluate(`(async () => {
    const issues = [];
    for (const lang of ['en', 'zh']) {
      for (const width of [320, 390, 1280, 1440]) {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:0;top:0;border:0;width:' + width + 'px;height:720px;visibility:hidden';
        frame.src = location.origin + '/?lang=' + lang;
        document.body.append(frame);
        await new Promise(resolve => { frame.onload = resolve; });
        const fdoc = frame.contentDocument;
        for (let i = 0; i < 60 && fdoc.querySelectorAll('#featured-strip .swatch').length < 31; i++) {
          await new Promise(r => setTimeout(r, 25));
        }
        for (const menuId of ['toolbar-design-menu', 'toolbar-share-menu']) {
          const menu = fdoc.getElementById(menuId);
          if (menu) menu.open = true;
          const delta = fdoc.documentElement.scrollWidth - fdoc.documentElement.clientWidth;
          if (delta > 1) issues.push({ lang, width, menuId, delta });
          if (menu) menu.open = false;
        }
        frame.remove();
      }
    }
    return issues;
  })()`);

  assert.deepEqual(overflows, [], `Unexpected toolbar overflow: ${JSON.stringify(overflows)}`);
  assert.deepEqual(host.errors, []);
});

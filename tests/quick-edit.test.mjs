import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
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

async function startStudio(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-quick-edit-'));
  const userDir = join(dir, 'user');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await preview(0, { userDir });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port + '/';
}

async function serveDir(t, root) {
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname;
      const rel = path === '/' ? 'index.html' : path.endsWith('/') ? path.slice(1) + 'index.html' : path.slice(1);
      const file = resolve(root, rel);
      if (!file.startsWith(resolve(root) + sep) && file !== resolve(root, 'index.html')) throw new Error('Forbidden');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port + '/';
}

async function attachHelpers(page) {
  await page.waitFor('document.querySelector("#qe-bar") && document.querySelector("#command")?.textContent');
  await page.evaluate(`
    window.readRecipe = () => {
      const details = document.getElementById('recipe-source');
      const wasOpen = details.open;
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
      const data = JSON.parse(document.getElementById('json').textContent);
      if (!wasOpen) { details.open = false; details.dispatchEvent(new Event('toggle')); }
      return data;
    };
    window.exportRecipe = async () => {
      let blob;
      const create = URL.createObjectURL;
      const click = HTMLAnchorElement.prototype.click;
      try {
        URL.createObjectURL = value => { blob = value; return create(value); };
        HTMLAnchorElement.prototype.click = () => {};
        document.querySelector('[data-export]').click();
        return JSON.parse(await blob.text());
      } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
    };
    window.dragSlider = (id, values) => {
      const el = document.getElementById(id);
      for (const v of values) {
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    document.querySelector('[name=lang][value=en]').click();
  `);
}

test('Quick edit direct click, non-hijack boundaries, toolbar toggle, Escape, and typing', browserRequired, async t => {
  const url = await startStudio(t);
  const page = await openTestPage(t, url, { monitor: true });
  await attachHelpers(page);

  // Clicking interactive/code/editor targets never opens quick edit
  assert.deepEqual(await page.evaluate(`(() => {
    document.querySelector('#chat pre code').click();
    const afterCode = document.getElementById('qe-panel').hidden;
    document.getElementById('message').click();
    const afterEditor = document.getElementById('qe-panel').hidden;
    document.querySelector('#composer button[type=submit]').click();
    const afterSend = document.getElementById('qe-panel').hidden;
    // Non-collapsed text selection inside a bubble must not open quick edit
    const userBubble = document.querySelector('#chat [data-ab-role="user"]');
    const range = document.createRange();
    range.selectNodeContents(userBubble);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    userBubble.click();
    const afterSelection = document.getElementById('qe-panel').hidden;
    sel.removeAllRanges();
    return [afterCode, afterEditor, afterSend, afterSelection];
  })()`), [true, true, true, true]);

  // Direct click on user bubble, assistant bubble, and non-editable composer shell
  assert.deepEqual(await page.evaluate(`(() => {
    document.querySelector('#chat [data-ab-role="user"]').click();
    const r1 = [document.getElementById('qe-panel').hidden, document.getElementById('preview').dataset.qeRole];
    document.querySelector('#chat [data-ab-role="assistant"] p').click();
    const r2 = [document.getElementById('qe-panel').hidden, document.getElementById('preview').dataset.qeRole];
    document.getElementById('composer').click();
    const r3 = [document.getElementById('qe-panel').hidden, document.getElementById('preview').dataset.qeRole];
    // Clicking code block while open does not hijack or switch role away from composer
    document.querySelector('#chat pre code').click();
    const r4 = [document.getElementById('qe-panel').hidden, document.getElementById('preview').dataset.qeRole];
    return [r1, r2, r3, r4];
  })()`), [[false, 'user'], [false, 'assistant'], [false, 'composer'], [false, 'composer']]);

  // Typing & sending in #message still works cleanly while panel is open, with zero overlap
  assert.deepEqual(await page.evaluate(`(() => {
    const panelRect = document.getElementById('qe-panel').getBoundingClientRect();
    const composerRect = document.getElementById('composer').getBoundingClientRect();
    const noOverlap = panelRect.bottom <= composerRect.top + 1;
    const msg = document.getElementById('message');
    msg.focus();
    msg.textContent = 'Hello quick edit';
    msg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const bubbles = [...document.querySelectorAll('#transcript [data-ab-role="user"]')].map(n => n.textContent);
    return [noOverlap, bubbles.at(-1), msg.textContent];
  })()`), [true, 'Hello quick edit', '']);

  // Escape closes panel and restores focus to role pill when focus was inside panel
  assert.deepEqual(await page.evaluate(`(() => {
    document.getElementById('qe-opacity').focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const closed = document.getElementById('qe-panel').hidden;
    const activeTarget = document.activeElement?.dataset?.qeTarget ?? null;
    // Toolbar click opens and toggles closed
    document.querySelector('[data-qe-target="assistant"]').click();
    const opened = [!document.getElementById('qe-panel').hidden, document.getElementById('preview').dataset.qeRole];
    document.querySelector('[data-qe-target="assistant"]').click();
    const toggledClosed = document.getElementById('qe-panel').hidden;
    return [closed, activeTarget, opened, toggledClosed];
  })()`), [true, 'composer', [true, 'assistant'], true]);

  assert.deepEqual(page.errors, []);
});

test('Quick edit isolates chosen role, coalesces slider drag, obeys Undo/Redo, restores base, and resyncs on theme switch', browserRequired, async t => {
  const url = await startStudio(t);
  const page = await openTestPage(t, url, { monitor: true });
  await attachHelpers(page);

  const before = await page.evaluate('readRecipe()');

  // Edit user bubble via Quick Edit: continuous opacity drag, continuous blur drag, swatch, shape
  await page.evaluate(`
    document.querySelector('[data-qe-target="user"]').click();
    dragSlider('qe-opacity', [0.85, 0.72, 0.45]);
    dragSlider('qe-blur', [4, 9, 13]);
    document.querySelector('[data-qe-swatch="#ec6fa0"]').click();
    document.querySelector('[data-qe-shape="pixel"]').click();
  `);

  const edited = await page.evaluate('readRecipe()');
  assert.deepEqual(edited.surface.user, {
    opacity: 0.45, blur: 13, colorSource: 'custom', accent: '#ec6fa0', shape: 'pixel',
  });
  // Shared fields and other roles preserved untouched
  assert.equal(edited.surface.opacity, before.surface.opacity);
  assert.equal(edited.surface.blur, before.surface.blur);
  assert.equal(edited.surface.shape, before.surface.shape);
  assert.deepEqual(edited.surface.assistant, before.surface.assistant);
  assert.deepEqual(edited.surface.composer, before.surface.composer);

  // Live preview DOM and Inspector stay synced
  assert.deepEqual(await page.evaluate(`(() => {
    const userNode = document.querySelector('#chat [data-ab-role="user"]');
    const chat = document.getElementById('chat');
    return [
      userNode.dataset.abShape,
      userNode.dataset.abColorSource,
      chat.style.getPropertyValue('--ab-user-opacity'),
      chat.style.getPropertyValue('--ab-user-blur'),
      userNode.style.getPropertyValue('--ab-user-accent'),
      document.getElementById('surface-user-opacityEnabled').checked,
      document.getElementById('surface-user-opacity').value,
      document.getElementById('surface-user-blur').value,
    ];
  })()`), ['pixel', 'custom', '0.45', '13px', '#ec6fa0', true, '0.45', '13']);

  // Closing and reopening preserves values
  await page.evaluate(`
    document.getElementById('qe-close').click();
    document.querySelector('[data-qe-target="user"]').click();
  `);
  assert.deepEqual(await page.evaluate(`[
    document.getElementById('qe-opacity').value,
    document.getElementById('qe-blur').value,
    document.querySelector('[data-qe-swatch="#ec6fa0"]').getAttribute('aria-pressed'),
    document.querySelector('[data-qe-shape="pixel"]').getAttribute('aria-pressed'),
  ]`), ['0.45', '13', 'true', 'true']);

  // Undo step-by-step: shape -> swatch -> entire blur drag (1 step) -> entire opacity drag (1 step)
  const afterUndo1 = await page.evaluate('document.getElementById("undo-recipe").click(); readRecipe().surface.user');
  assert.equal(afterUndo1.shape, undefined);
  assert.equal(afterUndo1.accent, '#ec6fa0');

  const afterUndo2 = await page.evaluate('document.getElementById("undo-recipe").click(); readRecipe().surface.user');
  assert.equal(afterUndo2.accent, undefined);
  assert.equal(afterUndo2.blur, 13);

  const afterUndo3 = await page.evaluate('document.getElementById("undo-recipe").click(); readRecipe().surface.user');
  assert.equal(afterUndo3.blur, undefined);
  assert.equal(afterUndo3.opacity, 0.45);

  const afterUndo4 = await page.evaluate('document.getElementById("undo-recipe").click(); readRecipe().surface.user');
  assert.deepEqual(afterUndo4, before.surface.user);
  assert.equal(await page.evaluate('document.getElementById("undo-recipe").disabled'), true);

  // Redo all 4 back
  await page.evaluate('for (let i = 0; i < 4; i++) document.getElementById("redo-recipe").click()');
  assert.deepEqual(await page.evaluate('readRecipe().surface.user'), edited.surface.user);

  // Restore base clears only user overrides in 1 undoable step
  await page.evaluate('document.getElementById("qe-restore").click()');
  assert.deepEqual(await page.evaluate('readRecipe().surface.user'), {});
  assert.equal(await page.evaluate('document.getElementById("qe-restore").disabled'), true);
  await page.evaluate('document.getElementById("undo-recipe").click()');
  assert.deepEqual(await page.evaluate('readRecipe().surface.user'), edited.surface.user);

  // Theme switch resyncs quick edit controls; composer shape overrides custom radius visually
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length > 5');
  await page.evaluate('document.querySelector("[data-featured=night-sakura-velvet]").click()');
  await page.waitFor('readRecipe().basePreset === "sakura-breeze"');
  assert.deepEqual(await page.evaluate(`[
    document.getElementById('qe-opacity').value,
    document.getElementById('qe-blur').value,
    document.getElementById('qe-restore').disabled,
  ]`), ['0.9', '16', false]);

  // Switch to composer on night-sakura-velvet (which has composer.radius = 20) and pick pixel shape
  await page.evaluate(`
    document.querySelector('[data-qe-target="composer"]').click();
    document.querySelector('[data-qe-shape="pixel"]').click();
  `);
  assert.deepEqual(await page.evaluate(`(() => {
    const r = readRecipe();
    const radius = getComputedStyle(document.getElementById('composer')).borderRadius;
    return [r.surface.composer.shape, r.surface.composer.radius ?? null, radius];
  })()`), ['pixel', null, '0px']);

  assert.deepEqual(page.errors, []);
});

test('Quick edit bilingual zh/en, JSON export, share link roundtrip, and Online Studio strict CSP + responsive layout', browserRequired, async t => {
  const out = await mkdtemp(join(tmpdir(), 'ab-qe-online-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await buildStudio({ out, shareBase: '' });
  const url = await serveDir(t, out);
  const page = await openTestPage(t, url, { monitor: true });
  await attachHelpers(page);

  // Bilingual zh <-> en live switching
  await page.evaluate(`
    document.querySelector('[data-qe-target="user"]').click();
    document.querySelector('[name=lang][value=zh]').click();
  `);
  assert.deepEqual(await page.evaluate(`[
    document.querySelector('.qe-label').textContent,
    document.querySelector('[data-qe-target="user"]').textContent,
    document.querySelector('[data-qe-target="assistant"]').textContent,
    document.querySelector('[data-qe-target="composer"]').textContent,
    document.getElementById('qe-title').textContent,
    document.getElementById('qe-restore').textContent,
  ]`), ['快速调节', '用户', '回复', '输入框', '用户气泡', '恢复继承']);

  await page.evaluate('document.querySelector("[name=lang][value=en]").click()');
  assert.deepEqual(await page.evaluate(`[
    document.querySelector('.qe-label').textContent,
    document.getElementById('qe-title').textContent,
    document.getElementById('qe-restore').textContent,
  ]`), ['Quick edit', 'User bubble', 'Restore base']);

  // Edit multiple roles (user is already open), then test JSON export + Share link roundtrip
  await page.evaluate(`
    document.querySelector('[data-qe-shape="pill"]').click();
    document.querySelector('[data-qe-target="assistant"]').click();
    dragSlider('qe-blur', [9]);
    document.querySelector('[data-qe-swatch="#38bdf8"]').click();
    document.querySelector('[data-qe-target="composer"]').click();
    dragSlider('qe-opacity', [0.77]);
    document.querySelector('[data-qe-shape="sharp"]').click();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async v => { window.shared = v; } } });
    document.getElementById('share-link').click();
  `);
  const exported = await page.evaluate('exportRecipe()');
  assert.equal(exported.surface.user.shape, 'pill');
  assert.equal(exported.surface.assistant.blur, 9);
  assert.equal(exported.surface.assistant.accent, '#38bdf8');
  assert.equal(exported.surface.composer.opacity, 0.77);
  assert.equal(exported.surface.composer.shape, 'sharp');

  const sharedUrl = await page.waitFor('window.shared');
  const decoded = await decodeShareRecipe(new URL(sharedUrl).hash);
  assert.deepEqual(decoded.recipe, exported);

  // Light/Dark mode switch + 320 / 390 / 1440 responsive overflow & non-overlap checks via same-origin iframe
  const layoutChecks = await page.evaluate(`(async () => {
    const results = [];
    for (const [width, mode] of [[320, 'dark'], [390, 'light'], [1440, 'dark']]) {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;left:0;top:0;height:820px;border:0;width:' + width + 'px';
      frame.src = location.pathname;
      document.body.append(frame);
      await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
      const doc = frame.contentDocument;
      for (let i = 0; i < 120 && !doc.querySelector('[data-qe-target="composer"]'); i++) {
        await new Promise(r => setTimeout(r, 25));
      }
      doc.querySelector('[name=mode][value=' + mode + ']').click();
      doc.querySelector('[data-qe-target="composer"]').click();
      const overflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
      const panelRect = doc.getElementById('qe-panel').getBoundingClientRect();
      const composerRect = doc.getElementById('composer').getBoundingClientRect();
      results.push({
        width,
        mode: doc.documentElement.dataset.uiMode,
        overflow: overflow <= 1,
        panelVisible: panelRect.height > 40 && panelRect.width <= width,
        noObscureComposer: panelRect.bottom <= composerRect.top + 1,
      });
      frame.remove();
    }
    return results;
  })()`);

  for (const check of layoutChecks) {
    assert.equal(check.overflow, true, `Horizontal overflow at ${check.width}px`);
    assert.equal(check.panelVisible, true, `Quick edit panel not visible cleanly at ${check.width}px`);
    assert.equal(check.noObscureComposer, true, `Quick edit panel obscured composer at ${check.width}px`);
  }
  assert.deepEqual(layoutChecks.map(c => c.mode), ['dark', 'light', 'dark']);
  assert.deepEqual(page.errors, []);
});

test('Tokyo Rain quick edit keeps the composer visible and the live turn in sync', browserRequired, async t => {
  const out = await mkdtemp(join(tmpdir(), 'ab-qe-tokyo-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  await buildStudio({ out, shareBase: '' });
  const page = await openTestPage(t, await serveDir(t, out), { monitor: true });
  await attachHelpers(page);
  for (const [width, height] of [[1536, 960], [1280, 720]]) {
    await page.evaluate(`(() => {
      document.querySelector('iframe')?.remove();
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;top:0;left:0;border:0;width:${width}px;height:${height}px';
      frame.src = location.pathname;
      document.body.append(frame);
    })()`);
    await page.waitFor("document.querySelector('iframe').contentDocument.querySelector('#qe-bar')");
    await page.evaluate(`(() => {
      const doc = document.querySelector('iframe').contentDocument;
      doc.querySelector('[name=lang][value=zh]').click();
      doc.querySelector('#featured-strip [data-featured="tokyo-rain"]').click();
    })()`);
    await page.waitFor("document.querySelector('iframe').contentDocument.querySelector('#chat[data-ab-palette=tokyo-rain]')");
    const result = await page.evaluate(`(async () => {
      const doc = document.querySelector('iframe').contentDocument;
      const el = s => doc.querySelector(s);
      const rect = s => el(s).getBoundingClientRect();
      const tick = () => new Promise(resolve => setTimeout(resolve, 150));
      const label = () => el('#chat [data-ab-live-turn] [data-ab-badge] > span').textContent;
      el('#preview').scrollIntoView({block: 'center', behavior: 'instant'});
      await tick();
      const top = rect('#preview').top;
      const before = label();
      const idle = el('#progress').textContent;
      el('#chat article p').click();
      await tick();
      const open = rect('#preview').top;
      el('[data-qe-swatch="#5b6cff"]').click();
      await tick();
      const edited = rect('#preview').top;
      const bottom = rect('#composer').bottom;
      for (const [id, value] of [['#active-model', 'deepseek'], ['#preview-status', 'thinking']]) {
        el(id).value = value;
        el(id).dispatchEvent(new Event('change'));
      }
      return { top, open, edited, bottom, before, idle, after: label(), status: el('#progress').textContent };
    })()`);
    assert.equal(result.before, 'ChatGPT');
    assert.equal(result.after, 'DeepSeek');
    assert.match(result.idle, /待机/);
    assert.match(result.status, /思考/);
    assert.ok(Math.abs(result.open - result.top) < 2, JSON.stringify(result));
    assert.ok(Math.abs(result.edited - result.open) < 2, JSON.stringify(result));
    assert.ok(result.bottom <= height, JSON.stringify(result));
  }
  assert.deepEqual(page.errors, []);
});

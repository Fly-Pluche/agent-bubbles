import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { preview } from '../bin/preview.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

// This function runs inside the actual Studio page on its ephemeral loopback port.
async function useStudio() {
  const el = id => document.getElementById(id);
  const wait = async predicate => {
    for (let i = 0; i < 200; i++) {
      if (predicate()) return;
      await new Promise(done => setTimeout(done, 25));
    }
    throw new Error('Timed out waiting for ' + predicate);
  };
  const apply = document.querySelector('[data-apply-live]');
  await wait(() => el('command').textContent.includes('install-codex-theme'));
  const language = document.querySelector('[name=lang][value=zh]');
  language.checked = true;
  language.dispatchEvent(new Event('change'));

  // Custom bindings require a recipe file, which makes its path observable.
  const transfer = new DataTransfer();
  transfer.items.add(new File([JSON.stringify({
    mascot: { modelBindings: [{ id: 'test-model' }] },
  })], 'custom.json', { type: 'application/json' }));
  el('recipe-file').files = transfer.files;
  el('recipe-file').dispatchEvent(new Event('change'));
  const command = () => el('command').textContent;
  await wait(() => command().endsWith('--recipe recipe.json'));
  const blur = el('surface-blur');
  function editBlur(n) {
    blur.value = n;
    blur.dispatchEvent(new Event('input'));
  }
  apply.click();
  editBlur(7); // Same task, before the Apply response can arrive.
  await wait(() => !apply.disabled);
  if (!command().endsWith('--recipe recipe.json')) throw new Error('Pending Apply replaced the current recipe');
  if (!el('notice').textContent.includes('CDP inject')) throw new Error('Missing host-free install instructions');

  apply.click();
  await wait(() => !apply.disabled);
  if (!command().includes('agent-bubbles.recipe.json')) throw new Error('Saved recipe path missing');
  editBlur(8);
  if (!command().endsWith('--recipe recipe.json')) throw new Error('Edit reused the old saved recipe');
  el('uninstall-live').click();
  await wait(() => !el('uninstall-live').disabled);
  if (!el('notice').textContent.includes('已清除本地')) throw new Error('Missing uninstall receipt');
}

async function startStudio(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-studio-browser-'));
  const userDir = join(dir, 'user');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await preview(0, { userDir });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return { userDir, server, url: 'http://127.0.0.1:' + server.address().port + '/' };
}

test('Studio applies and removes through browser controls and invalidates stale copied recipes', browserRequired, async t => {
  const { userDir, server, url } = await startStudio(t);
  // Append the test driver to the normal HTML response. All modules, requests
  // and button handlers run unmodified, including the browser's Origin handling.
  server.prependListener('request', (req, res) => {
    if (req.url !== '/') return;
    const end = res.end.bind(res);
    res.end = function (html) {
      const probe = '<output id="probe"></output><script>(' + useStudio.toString() + ')()' +
        '.then(() => "passed", e => e.message).then(s => document.getElementById("probe").textContent = s)</script>';
      return end(String(html).replace('</body>', probe + '</body>'));
    };
  });
  const page = await openTestPage(t, url);
  assert.equal(await page.waitFor('document.getElementById("probe")?.textContent'), 'passed');
  const saved = JSON.parse(await readFile(join(userDir, 'agent-bubbles.recipe.json')));
  assert.equal(saved.surface.blur, 7);
  for (const name of ['custom.css', 'custom.js']) await assert.rejects(readFile(join(userDir, name)), { code: 'ENOENT' });
});

test('preview simulation preserves automatic exports across all presets and seven exact featured recipes', browserRequired, async t => {
  const { url } = await startStudio(t);
  const page = await openTestPage(t, url);
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === 14 && document.querySelector("#command").textContent');
  // Capture the actual Blob produced by the Export button.
  await page.evaluate(`window.exportRecipe = async () => {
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
  window.change = (selector, value) => {
    const node = document.querySelector(selector);
    node.value = value;
    node.dispatchEvent(new Event('change'));
  }; true`);
  async function assertAuto() {
    const recipe = await page.evaluate('exportRecipe()');
    assert.deepEqual([recipe.mode, recipe.persona, recipe.status], ['auto', 'auto', 'auto']);
    assert.doesNotMatch(await page.evaluate('document.querySelector("#command").textContent'), /--(?:mode|persona|status)\b/);
    return recipe;
  }
  await assertAuto();
  assert.equal(await page.evaluate("document.documentElement.dataset.uiMode === (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')"), true);
  await page.evaluate(`document.querySelector('[name=mode][value=dark]').click();
    change('#active-model', 'claude'); change('#preview-status', 'thinking');`);
  const simulated = () => page.evaluate(`['Mode','Persona','Status'].map(k => document.querySelector('#chat').dataset['ab'+k])`);
  assert.deepEqual(await simulated(), ['dark', 'claude', 'thinking']);
  await assertAuto();
  await page.evaluate("change('#mode', 'light'); change('#status', 'error')");
  assert.deepEqual(await simulated(), ['light', 'claude', 'error']);
  for (const [id, mode, persona] of [
    ['qq-chibi', 'dark', 'gemini'], ['paper-journal', 'light', 'claude'],
    ['imessage', 'light', 'chatgpt'], ['winter-snow', 'dark', 'deepseek'],
    ['sakura-breeze', 'light', 'claude'], ['pixel-retro', 'dark', 'gemini'], ['cyber-neon', 'dark', 'gemini'],
  ]) {
    await page.evaluate(`document.querySelector('[data-featured="${id}"]').click()`);
    const exported = await assertAuto();
    assert.deepEqual(exported, normalizeRecipe({ basePreset: id, policy: { scope: 'bubbles+composer' } }));
    assert.deepEqual(await simulated(), [mode, persona, 'thinking']);
    assert.equal(await page.evaluate(`document.querySelector('#featured-strip [aria-pressed=true]').dataset.featured`), id);
  }
  for (const [id, mode, persona] of [
    ['obsidian-starlight-cyber', 'dark', 'gemini'], ['night-sakura-velvet', 'dark', 'chatgpt'],
    ['arctic-frost-whale', 'dark', 'deepseek'], ['cyber-frosted-snow', 'dark', 'gemini'],
    ['sakura-glass-caret', 'light', 'gemini'], ['minimal-focus-composer', 'dark', 'claude'],
    ['retro-arcade-pop', 'dark', 'qwen'],
  ]) {
    const expected = normalizeRecipe(JSON.parse(await readFile(new URL('../examples/recipes/' + id + '.json', import.meta.url))), { strict: true });
    await page.evaluate(`document.querySelector('[data-featured="${id}"]').click()`);
    assert.deepEqual(await assertAuto(), expected);
    assert.deepEqual(await simulated(), [mode, persona, 'thinking']);
    assert.equal(await page.evaluate(`document.querySelector('#featured-strip [aria-pressed=true]').dataset.featured`), id);
    assert.equal(await page.evaluate("document.querySelector('#active-model').value"), persona);
  }
});

test('Studio shows honest window receipts, retries history quota, and uses the custom port for each action', browserRequired, async t => {
  const { url } = await startStudio(t);
  const page = await openTestPage(t, url);
  await page.waitFor('document.querySelector("#command")?.textContent');
  // Only the transport is simulated. Exercise the real button, receipt, history and CLI handlers.
  await page.evaluate(`window.requests = [];
    const originalFetch = window.fetch;
    window.scenario = 'zero';
    window.fetch = async (path, options) => {
      if (!String(path).startsWith('/api/')) return originalFetch(path, options);
      const body = options?.body && JSON.parse(options.body);
      requests.push({path, port: body?.port});
      if (path.startsWith('/api/host-status')) return Response.json({
        reachable: true, port: 54329, windowCount: 2, status: 'ready'
      });
      if (path === '/api/uninstall-host') return Response.json({ok: true});
      if (path !== '/api/apply-host') throw new Error(path);
      const updated = scenario === 'zero' ? [] : ['chat'];
      const failed = scenario === 'full' ? [] : [{id:'closed', error:'Fixture window closed'}];
      return Response.json({ok: !!updated.length, applied: !!updated.length, partial: scenario === 'partial',
        saved: true, recipePath: '/fixture/saved.json', port: 54329, updated, skipped: ['helper'], failed});
    };
    const set = Storage.prototype.setItem;
    window.quotaRetries = 0;
    Storage.prototype.setItem = function(key, value) {
      if (key.endsWith('.history') && JSON.parse(value).length > 1) {
        quotaRetries++; throw new DOMException('Full', 'QuotaExceededError');
      }
      set.call(this, key, value);
    };
    document.querySelector('[name=lang][value=en]').click();
    const host = document.querySelector('#target-host-top');
    host.value = 'codex'; host.dispatchEvent(new Event('change'));
    const port = document.querySelector('#target-port');
    port.value = '54329'; port.dispatchEvent(new Event('input'));
    document.querySelector('[data-featured="retro-arcade-pop"]').click();
  `);
  await page.waitFor('document.querySelector("#command").textContent.includes("--recipe recipe.json")');
  await page.waitFor('document.querySelector("#host-status").textContent.includes("54329")');
  assert.match(await page.evaluate('document.querySelector("#launch-command").textContent'), /--remote-debugging-port=54329/);
  const apply = async scenario => {
    await page.evaluate(`window.scenario = '${scenario}'; document.querySelector('[data-apply-live]').click()`);
    await page.waitFor('!document.querySelector("[data-apply-live]").disabled');
    return page.evaluate('document.querySelector("#notice").textContent');
  };
  const zero = await apply('zero');
  assert.match(zero, /0 updated, 1 skipped, 1 failed/);
  assert.match(zero, /closed: Fixture window closed/);
  assert.doesNotMatch(zero, /✓/);
  assert.match(await page.evaluate('document.querySelector("#command").textContent'), /--port 54329 .*--recipe \/fixture\/saved.json/);
  await page.evaluate(`const blur = document.querySelector('#surface-blur'); blur.value = 9; blur.dispatchEvent(new Event('input'))`);
  const partial = await apply('partial');
  assert.match(partial, /Updated 1 window/);
  assert.match(partial, /closed: Fixture window closed/);
  assert.doesNotMatch(partial, /✓/);
  assert.equal(await page.evaluate('quotaRetries'), 1);
  const history = await page.evaluate("JSON.parse(localStorage.getItem('agent-bubbles.studio.history'))");
  assert.equal(history.length, 1);
  assert.match(history[0].sig, /^[0-9a-f]{8}$/);
  assert.equal(history[0].recipe.surface.blur, 9);
  assert.match(await apply('full'), /port 54329 \(1 window updated\) ✓/);
  await page.evaluate("document.querySelector('#uninstall-live').click()");
  await page.waitFor("!document.querySelector('#uninstall-live').disabled");
  await page.evaluate("document.querySelector('#refresh-host-status').click()");
  const requests = await page.evaluate('window.requests');
  assert.deepEqual(requests.filter(req => req.port).map(req => [req.path, req.port]), [
    ...Array(3).fill(['/api/apply-host', '54329']), ['/api/uninstall-host', '54329'],
  ]);
  assert.equal(requests.filter(req => req.path === '/api/host-status?target=codex&port=54329').length, 6);
});

test('legacy history keeps a single copy of inline wallpaper after reload', browserRequired, async t => {
  const { url } = await startStudio(t);
  const page = await openTestPage(t, url);
  const key = 'agent-bubbles.studio.history';
  await page.waitFor('document.querySelector("#command")?.textContent');
  await page.evaluate(`const asset = 'data:image/png;base64,' + 'AAAA'.repeat(130000);
    const recipe = {basePreset:'winter-snow', backdrop:{ambient:'wallpaper', wallpaper:asset}};
    localStorage.setItem('${key}', JSON.stringify([{id:'old', target:'dsh', name:'Wallpaper', sig:JSON.stringify(recipe), recipe}]));`);
  await page.evaluate('location.reload()');
  await page.waitFor(`document.querySelector('#my-theme-strip .my-theme-card') && /^[a-f0-9]{8}$/.test(JSON.parse(localStorage.getItem('${key}'))[0].sig)`);
  assert.equal(await page.evaluate(`localStorage.getItem('${key}').split('data:image/png;base64,').length - 1`), 1);
  assert.equal(await page.evaluate("document.querySelector('#my-theme-strip .my-theme-card b').textContent"), 'Wallpaper');
});

async function editingPage(t, setup) {
  const { userDir, url } = await startStudio(t);
  if (setup) await setup(userDir);
  const page = await openTestPage(t, url, { monitor: true });
  await page.waitFor('document.querySelector("#featured-strip .swatch") && document.querySelector("#command").textContent');
  await page.evaluate(`window.byId = id => document.getElementById(id);
    window.inputAt = (id, value, event = 'input') => {
      const node = byId(id);
      node.value = value;
      node.dispatchEvent(new Event(event, { bubbles: true }));
    };
    window.shortcut = (key, modifiers) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
      document.activeElement.dispatchEvent(event);
      return event.defaultPrevented;
    };
    document.querySelector('[name=lang][value=en]').click();`);
  return page;
}

test('Studio coalesces a slider drag, supports undo and redo shortcuts, and preserves text editing', browserRequired, async t => {
  const page = await editingPage(t);
  const initial = await page.evaluate("byId('surface-blur').value");
  const state = () => page.evaluate("['surface-blur', 'undo-recipe', 'redo-recipe'].map((id, i) => i ? byId(id).disabled : byId(id).value)");
  assert.deepEqual(await state(), [initial, true, true]);
  await page.evaluate(`for (const value of [1, 3, 5, 7, 19]) inputAt('surface-blur', value);
    byId('surface-blur').dispatchEvent(new Event('change'));
    byId('undo-recipe').click();`);
  assert.deepEqual(await state(), [initial, true, false]);
  await page.evaluate("byId('redo-recipe').click()");
  assert.deepEqual(await state(), ['19', false, true]);
  for (const modifiers of [{ ctrlKey: true }, { metaKey: true }]) {
    assert.equal(await page.evaluate(`shortcut('z', ${JSON.stringify(modifiers)})`), true);
    assert.deepEqual(await state(), [initial, true, false]);
    assert.equal(await page.evaluate(`shortcut('Z', ${JSON.stringify({ ...modifiers, shiftKey: true })})`), true);
    assert.deepEqual(await state(), ['19', false, true]);
  }
  await page.evaluate("byId('message').focus(); document.execCommand('insertText', false, 'Keep typing')");
  assert.equal(await page.evaluate("shortcut('z', {ctrlKey:true})"), false);
  assert.deepEqual(await state(), ['19', false, true]);
  assert.equal(await page.evaluate("document.execCommand('undo'); byId('message').textContent"), '');
  await page.evaluate("byId('surface-blur').focus(); shortcut('z', {ctrlKey:true}); shortcut('y', {ctrlKey:true})");
  assert.deepEqual(await state(), ['19', false, true]);
  assert.deepEqual(page.errors, []);
});

test('Studio preserves each host’s edited recipe and history across both target selectors and Save', browserRequired, async t => {
  const page = await editingPage(t, async userDir => {
    await mkdir(userDir);
    await writeFile(join(userDir, 'agent-bubbles.recipe.json'), '{"basePreset":"winter-snow","surface":{"blur":4}}');
    await writeFile(join(userDir, 'agent-bubbles.codex.recipe.json'), '{"basePreset":"paper-journal","surface":{"blur":8}}');
  });
  await page.waitFor("byId('surface-blur').value === '4'");
  await page.evaluate(`inputAt('surface-blur', 17);
    inputAt('target-host', 'codex', 'change');`);
  assert.deepEqual(await page.evaluate("[byId('surface-blur').value, byId('undo-recipe').disabled]"), ['8', true]);
  await page.evaluate(`document.querySelector('[data-featured="qq-chibi"]').click();
    inputAt('target-host-top', 'antigravity', 'change');`);
  assert.equal(await page.evaluate("byId('surface-blur').value"), '17');
  await page.evaluate("byId('undo-recipe').click()");
  assert.deepEqual(await page.evaluate("[byId('surface-blur').value, byId('undo-recipe').disabled]"), ['4', true]);
  await page.evaluate(`inputAt('target-host-top', 'codex', 'change');
    byId('undo-recipe').click();`);
  assert.equal(await page.evaluate("byId('surface-blur').value"), '8');
  await page.evaluate(`inputAt('target-host', 'antigravity', 'change');
    byId('redo-recipe').click(); byId('save-recipe').click();
    inputAt('target-host-top', 'codex', 'change');`);
  await page.waitFor("!byId('save-recipe').disabled");
  assert.equal(await page.evaluate("byId('surface-blur').value"), '8');
  await page.evaluate("inputAt('target-host', 'antigravity', 'change')");
  assert.deepEqual(await page.evaluate("[byId('surface-blur').value, byId('undo-recipe').disabled]"), ['17', false]);
  assert.deepEqual(page.errors, []);
});

test('Studio rejects oversized images before FileReader and displays payload size for a small wallpaper', browserRequired, async t => {
  const page = await editingPage(t);
  await page.evaluate(`window.imageReads = 0;
    const Reader = window.FileReader;
    window.FileReader = class extends Reader { constructor() { super(); imageReads++; } };
    window.wallpaperFile = file => {
      const dt = new DataTransfer();
      dt.items.add(file);
      const field = document.querySelector('#panel-backdrop input[type=file]');
      field.files = dt.files;
      field.dispatchEvent(new Event('change'));
    };
    wallpaperFile(new File([new Uint8Array(7 * 1024 * 1024)], 'large.png', {type:'image/png'}));`);
  assert.equal(await page.evaluate('imageReads'), 0);
  assert.match(await page.evaluate("byId('notice').textContent"), /7\.00 MiB.*6 MiB/);
  assert.deepEqual(await page.evaluate("[byId('notice').dataset.tone, byId('recipe-size').hidden, byId('undo-recipe').disabled]"),
    ['warning', true, true]);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12"/></svg>';
  await page.evaluate(`wallpaperFile(new File([${JSON.stringify(svg)}], 'small.svg', {type:'image/svg+xml'}))`);
  await page.waitFor("!byId('recipe-size').hidden");
  assert.equal(await page.evaluate('imageReads'), 1);
  assert.match(await page.evaluate("byId('recipe-size').textContent"), /^~\d+ KB \/ 10 MB$/);
  await page.evaluate("byId('undo-recipe').click()");
  assert.deepEqual(await page.evaluate("[byId('recipe-size').hidden, byId('undo-recipe').disabled]"), [true, true]);
  assert.deepEqual(page.errors, []);
});

test('Studio flushes color and range gestures before other edits and caps each history stack at 40', browserRequired, async t => {
  const page = await editingPage(t);
  await page.evaluate(`inputAt('surface-colorSource', 'custom', 'change');
    window.originalColor = byId('surface-accent').value;
    inputAt('surface-accent', '#778899'); inputAt('surface-accent', '#112233');
    inputAt('surface-blur', 15); inputAt('surface-blur', 16);
    byId('surface-blur').dispatchEvent(new Event('pointerup'));
    byId('undo-recipe').click();`);
  assert.equal(await page.evaluate("byId('surface-accent').value"), '#112233');
  await page.evaluate("byId('undo-recipe').click()");
  assert.equal(await page.evaluate("byId('surface-accent').value === originalColor"), true);
  await page.evaluate(`inputAt('surface-accent', '#ffffff'); byId('surface-accent').dispatchEvent(new Event('blur'));
    inputAt('surface-accent', '#ff0000'); inputAt('surface-colorSource', 'neutral', 'change');
    byId('undo-recipe').click();`);
  assert.equal(await page.evaluate("byId('surface-accent').value"), '#ff0000');
  await page.evaluate("byId('undo-recipe').click()");
  assert.equal(await page.evaluate("byId('surface-accent').value"), '#ffffff');
  const counts = await page.evaluate(`(() => {
    for (let i = 0; i < 45; i++) {
      inputAt('surface-blur', i % 20);
      byId('surface-blur').dispatchEvent(new Event('change'));
    }
    const count = button => {
      let n = 0;
      while (!button.disabled && n < 50) { button.click(); n++; }
      return n;
    };
    return [byId('redo-recipe').disabled, count(byId('undo-recipe')), count(byId('redo-recipe'))];
  })()`);
  assert.deepEqual(counts, [true, 40, 40]);
  assert.deepEqual(page.errors, []);
});

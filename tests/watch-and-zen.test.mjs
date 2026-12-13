import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import timers, { setTimeout as delay } from 'node:timers/promises';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { watchHost } from 'agent-bubbles/adapters/watch';
import { injectIntoHost } from 'agent-bubbles/adapters/cdp';
import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { preview } from '../bin/preview.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(check) {
  for (let i = 0; i < 750; i++) {
    if (await check()) return;
    await delay(20);
  }
  assert.fail('Timed out waiting for ' + check);
}
async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-watch-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
async function serve(t, listener) {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    listener(req, res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
}

// Count bytes on the real watcher's WebSocket, excluding the test driver's evaluations.
test('watch recovers reloaded and new Chromium windows, follows saved edits and stops', browserRequired, async t => {
  const userDir = await temp(t);
  const origin = await serve(t, (req, res) => res.end('<title>Watch fixture</title><body data-agy-theme><main>Chat</main>'));
  const page = await openTestPage(t, origin + '/');
  const nativeSend = WebSocket.prototype.send;
  const sizes = [];
  t.mock.method(WebSocket.prototype, 'send', function (data) {
    const msg = JSON.parse(data);
    if (msg.params?.expression && msg.params.returnByValue && !msg.params.awaitPromise) sizes.push(data.length);
    return nativeSend.call(this, data);
  });
  const port = page.debuggingPort;
  const events = [];
  const applied = () => events.filter(e => e.type === 'applied');
  const watcher = watchHost({ port, userDir, interval: 250, onEvent: e => events.push(e) });
  t.after(() => watcher.stop());
  const heavy = () => sizes.filter(n => n > 10000).length;
  await until(() => applied().length === 1);
  const first = applied()[0].updated[0];
  const digest = await page.evaluate('window.__AGENT_BUBBLES_STANDALONE__.digest');
  await until(() => sizes.length >= 4);
  assert.equal(heavy(), 1);
  assert.ok(sizes.filter(n => n < 2500).length >= 3);
  const status = await injectIntoHost({ port, watchDigest: digest });
  assert.ok(!status.skipped.includes(first));
  assert.deepEqual([status.port, status.clean, status.targets, status.updated, status.unchanged, status.failed],
    [port, false, [], [], [first], []]);

  await page.evaluate('window.__abReloadMarker = true; location.reload()');
  await page.waitFor('!window.__abReloadMarker');
  await until(() => applied().length === 2);
  assert.deepEqual(applied()[1].updated, [first]);
  assert.equal(await page.evaluate('window.__AGENT_BUBBLES_STANDALONE__?.digest'), digest);
  const createPage = await fetch('http://127.0.0.1:' + port + '/json/new?' + encodeURIComponent(origin + '/second'), { method: 'PUT' });
  const second = (await createPage.json()).id;
  await until(() => applied().length === 3);
  assert.deepEqual(applied()[2].updated, [second]);
  assert.deepEqual(applied()[2].unchanged, [first]);
  assert.equal(heavy(), 3);

  const saved = join(userDir, 'agent-bubbles.recipe.json');
  await page.evaluate('window.__AGENT_BUBBLES__.setZen(true)');
  await writeFile(saved, JSON.stringify({ basePreset: 'paper-journal' }));
  await until(() => applied().length === 4);
  assert.deepEqual(applied()[3].updated.toSorted(), [first, second].sort());
  assert.equal(await page.evaluate('window.__AGENT_BUBBLES__.getRecipe().basePreset'), 'paper-journal');
  assert.equal(await page.evaluate('window.__AGENT_BUBBLES__.isZen()'), true);
  assert.notEqual(await page.evaluate('window.__AGENT_BUBBLES_STANDALONE__.digest'), digest);

  assert.equal(watcher.stop(), watcher.done);
  await watcher.stop();
  const stoppedCount = sizes.length;
  await page.evaluate('window.__abReloadMarker = true; location.reload()');
  await page.waitFor('!window.__abReloadMarker');
  await delay(510);
  assert.equal(sizes.length, stoppedCount);
  assert.equal(await page.evaluate('!!window.__AGENT_BUBBLES__'), false);
  assert.deepEqual(events.filter(e => e.type !== 'waiting').map(e => e.type), ['applied', 'applied', 'applied', 'applied', 'stopped']);
});

function stubSocket(t, answer) {
  const native = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = native; });
  globalThis.WebSocket = class {
    static CLOSED = 3;
    constructor(endpoint) {
      this.id = endpoint.pathname.split('/').at(-1);
      queueMicrotask(() => this.onopen());
    }
    async send(data) {
      const { id, params } = JSON.parse(data);
      try {
        const value = await answer(this.id, params.expression);
        this.onmessage({ data: JSON.stringify({ id, result: { result: { value } } }) });
      } catch (error) {
        this.onmessage({ data: JSON.stringify({ id, error: { message: error.message } }) });
      }
    }
    close() { this.readyState = 3; this.onclose(); }
  };
}
const listed = (id, port, url = 'app://-/') => ({
  id, url, type: 'page', webSocketDebuggerUrl: 'ws://127.0.0.1:' + port + '/devtools/page/' + id,
});

test('unreachable ticks back off per host, cap retries and reset on restart', { timeout: 5000 }, async t => {
  const intervals = [];
  const realDelay = delay;
  const timer = t.mock.method(timers, 'setTimeout', (ms, value, opts) => {
    intervals.push(ms);
    return realDelay(1, value, opts);
  });
  syncBuiltinESMExports();
  t.after(() => { timer.mock.restore(); syncBuiltinESMExports(); });
  let polls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    polls++;
    if ([2, 3, 4, 7].includes(polls)) throw new Error('App exited');
    return Response.json([listed(polls === 1 ? 'before' : 'restarted', 41001)]);
  });
  const installed = new Set();
  stubSocket(t, (id, expr) => {
    if (expr.length < 2500) return installed.has(id) ? 'unchanged' : 'stale';
    installed.add(id);
    return true;
  });
  const events = [];
  const watcher = watchHost({ target: 'codex', port: 41001, intervalMs: 250, maxBackoffMs: 750,
    preset: 'imessage', onEvent(event) {
      events.push(event.type);
      if (polls === 7) watcher.stop();
    } });
  t.after(() => watcher.stop());
  await watcher.done;
  assert.deepEqual(intervals.slice(0, 6), [250, 500, 750, 750, 250, 250]);
  assert.deepEqual([...installed], ['before', 'restarted']);
  assert.deepEqual(events, ['applied', 'waiting', 'applied', 'waiting', 'stopped']);
});

test('stop fences a delayed probe and never dispatches its pending full injection', async t => {
  const started = Promise.withResolvers(), reply = Promise.withResolvers();
  let full = 0;
  t.mock.method(globalThis, 'fetch', async () => Response.json([listed('chat', 41002), listed('other', 41002)]));
  stubSocket(t, (_id, expr) => {
    if (expr.length > 2500) { full++; return true; }
    started.resolve();
    return reply.promise;
  });
  const events = [];
  const watcher = watchHost({ target: 'codex', port: 41002, preset: 'qq-chibi', onEvent: e => events.push(e.type) });
  await started.promise;
  const stopped = watcher.stop();
  reply.resolve('stale');
  await stopped;
  assert.equal(full, 0);
  assert.deepEqual(events, ['stopped']);
});

test('stop drains dispatched work before a single optional clean per host', async t => {
  const dispatched = Promise.withResolvers(), reply = Promise.withResolvers();
  const order = [];
  t.mock.method(globalThis, 'fetch', async () => Response.json([listed('chat', 41002)]));
  stubSocket(t, (_id, expr) => {
    if (expr.includes('delete window.__AGENT_BUBBLES_STANDALONE__')) { order.push('clean'); return true; }
    if (expr.length < 2500) return 'stale';
    order.push('sent');
    dispatched.resolve();
    return reply.promise;
  });
  const watcher = watchHost({ target: 'codex', port: 41002, preset: 'imessage', cleanOnStop: true,
    onEvent: e => order.push(e.type) });
  await dispatched.promise;
  const done = watcher.stop();
  assert.equal(done, watcher.stop());
  await tick();
  assert.deepEqual(order, ['sent']);
  reply.resolve(true);
  await done;
  assert.deepEqual(order, ['sent', 'clean', 'stopped']);
});

test('multi-host watch deduplicates hosts and explicit theme flags override saved recipes', async t => {
  const userDir = await temp(t);
  await writeFile(join(userDir, 'agent-bubbles.codex.recipe.json'), 'invalid saved JSON');
  t.mock.method(globalThis, 'fetch', async input => {
    const port = Number(new URL(input).port);
    if (port === 9223) return Response.json([listed('c', port)]);
    if (port === 9224) return Response.json([listed('d', port, 'dsh-app://app/')]);
    return Response.json([]);
  });
  const writes = [];
  stubSocket(t, (id, expr) => {
    if (expr.length < 2500) return 'stale';
    writes.push(id);
    return true;
  });
  const events = [];
  const watcher = watchHost({ userDir, target: 'codex, dsh,codex', skin: 'cyber-neon', onEvent: e => events.push(e) });
  try {
    assert.deepEqual(watcher.targets, ['codex', 'dsh']);
    await until(() => events.length >= 2);
    assert.deepEqual(events.map(e => [e.type, e.target]).sort(), [['applied', 'codex'], ['applied', 'dsh']]);
    assert.deepEqual(writes.sort(), ['c', 'd']);
  } finally { await watcher.stop(); }
});

test('watch rechecks the live URL and document between probe and apply, even on an owned window', async t => {
  const target = 'antigravity', port = 41003;
  const ids = ['navigated', 'lost-marker', 'foreign', 'disconnected-style', 'replaced-handle'];
  t.mock.method(globalThis, 'fetch', async () => Response.json(ids.map(id => listed(id, port, 'http://localhost/chat'))));
  const phases = [];
  stubSocket(t, (id, expr) => {
    const heavy = expr.length > 2500;
    phases.push([id, heavy]);
    const handle = {};
    const owned = { target, handle, style: { isConnected: id !== 'disconnected-style' },
      digest: ['disconnected-style', 'replaced-handle'].includes(id) ? 'v2' : 'old' };
    const window = { __AGENT_BUBBLES__: id === 'replaced-handle' ? {} : handle, __AGENT_BUBBLES_STANDALONE__: owned };
    if (id === 'foreign') owned.target = 'codex';
    const url = heavy && id === 'navigated' ? 'https://example.org/' : 'http://localhost/chat';
    const document = { querySelector: () => !(heavy && id !== 'replaced-handle'), getElementById: () => null };
    return runInNewContext(expr, { window, document, location: new URL(url) });
  });
  const result = await injectIntoHost({ target, port, watchDigest: 'v2' });
  assert.deepEqual(result.updated, []);
  assert.deepEqual(result.unchanged, []);
  assert.deepEqual(result.skipped, ids.slice(0, 4));
  assert.deepEqual(result.failed.map(f => f.id), ['replaced-handle']);
  assert.match(result.failed[0].error, /already owns/);
  assert.deepEqual(phases.filter(([, full]) => full).map(([id]) => id), ['navigated', 'lost-marker', 'disconnected-style']);
});

test('watch CLI validates flags and documents the stop and interval controls', () => {
  const result = spawnSync(process.execPath, [cli, 'watch', '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /watch .*--target codex,dsh/);
  assert.match(result.stdout, /--clean-on-stop/);
  for (const value of [249, 60001, 250.5, '1e3']) assert.throws(() => watchHost({ interval: value }), /--interval/);
  for (const override of [{ port: 9223 }, { portFile: 'unused' }]) {
    assert.throws(() => watchHost({ target: 'codex,dsh', ...override }),
      new TypeError('--port and --port-file require a single --target.'));
  }
  for (const [args, expected] of [
    [['--interval', '249'], /--interval/], [['--target', 'generic'], /desktop host/],
    [['--target', 'codex,dsh', '--port', '9223'], /single --target/],
    [['--port-file', 'file', '--port', '123'], /either --port/], [['--port', '0'], /Invalid debugging port/],
  ]) {
    const run = spawnSync(process.execPath, [cli, 'watch', ...args], { encoding: 'utf8', timeout: 3000 });
    assert.equal(run.status, 1);
    assert.match(run.stderr, expected);
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  test('watch CLI stops cleanly on ' + signal, { timeout: 5000 }, async t => {
    const dir = await temp(t);
    const args = [cli, 'watch', '--port-file', join(dir, 'missing'), '--user-dir', dir];
    // Windows kills a child outright on child.kill(signal). Deliver the same
    // process event over IPC there, and exercise native signals on POSIX.
    const windows = process.platform === 'win32';
    if (windows) args.unshift('--import', 'data:text/javascript,' + encodeURIComponent(
      "process.once('message', s => { process.disconnect(); process.emit(s); });"));
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe', ...(windows ? ['ipc'] : [])] });
    t.after(() => child.kill());
    const closed = once(child, 'close');
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    await until(() => stdout.includes('waiting'));
    if (windows) child.send(signal);
    else child.kill(signal);
    assert.deepEqual(await closed, [0, null]);
    assert.match(stdout, /Watch stopped\./);
  });
}

test('package entry points expose watchHost and the SDK theme stylesheet', async () => {
  assert.equal(import.meta.resolve('agent-bubbles/theme.css'), new URL('../src/modules/theme.css', import.meta.url).href);
  assert.equal((await import('agent-bubbles')).watchHost, watchHost);
});

test('Chromium Zen pauses managed decoration, preserves paint and recipe, and respects editors', browserRequired, async t => {
  const origin = await serve(t, (req, res) => res.end('<main data-ab-role="user">Readable text</main>' +
    '<article data-ab-role="assistant">A reply</article><div data-ab-role="composer"><textarea></textarea></div>' +
    '<input><select></select><div contenteditable="plaintext-only"><span id="nested">Edit</span></div>' +
    '<span data-ab-ornament="host">Host decoration</span>'));
  const page = await openTestPage(t, origin + '/');
  await page.waitFor("document.querySelector('textarea') !== null");
  const options = { basePreset: 'winter-snow', scope: 'bubbles+composer',
    backdrop: { effect: 'snowfall', ambient: 'dot-grid' }, typingFx: { effect: 'sparkles' },
    ornaments: { tail: 'persona-chibi', innerFx: 'corner-frost' }, mascot: { enabled: true, assetPack: 'builtin-svg' } };
  await page.evaluate(`document.head.append(Object.assign(document.createElement('style'), {
    textContent: ${JSON.stringify(compileThemeCss(options))}
  })); ${compileRuntimeScript(options)}`);
  await page.evaluate(`window.api = window.__AGENT_BUBBLES__;
    window.press = (el, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown',
      { code: 'KeyZ', altKey: true, shiftKey: true, bubbles: true, cancelable: true, ...extra }));
    window.visible = sel => [...document.querySelectorAll(sel)].map(el => getComputedStyle(el).display !== 'none');
    window.decoration = ['[data-ab-badge]', '[data-ab-managed][data-ab-ornament]', '[data-ab-slot="typing-fx"]',
      '[data-ab-slot="inner-fx"]', '[data-ab-particles]'];
    window.surfaces = () => [...document.querySelectorAll('[data-ab-surface]')].map(el => [
      el.dataset.abRole, el.checkVisibility(), getComputedStyle(el).backgroundImage, getComputedStyle(el).color
    ]); true`);
  const before = await page.evaluate('({ recipe: JSON.stringify(api.getRecipe()), surfaces: surfaces(), visible: decoration.map(visible) })');
  assert.equal(before.surfaces.length, 3);
  for (const group of before.visible) assert.ok(group.length && group.every(Boolean));
  assert.equal(await page.evaluate('api.isZen()'), false);
  assert.equal(await page.evaluate('api.setZen(true)'), true);
  assert.ok((await page.evaluate('decoration.map(visible)')).flat().every(v => !v));
  assert.deepEqual(await page.evaluate('surfaces()'), before.surfaces);
  assert.equal(await page.evaluate("document.querySelector('main').innerText"), 'Readable text');
  assert.equal(await page.evaluate("visible('[data-ab-ambient=dot-grid], [data-ab-ornament=host]').every(Boolean)"), true);
  assert.equal(await page.evaluate(`document.querySelector('textarea').dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-ab-slot="typing-fx"]').childElementCount`), 0);
  assert.equal(await page.evaluate('JSON.stringify(api.getRecipe())'), before.recipe);
  assert.equal(await page.evaluate('api.setZen(false)'), false);
  assert.deepEqual(await page.evaluate('decoration.map(visible)'), before.visible);
  assert.equal(await page.evaluate("press(document.body); api.isZen()"), true);
  for (const selector of ['textarea', 'input', 'select', '#nested']) {
    assert.equal(await page.evaluate('press(document.querySelector(' + JSON.stringify(selector) + ')); api.isZen()'), true);
  }
  assert.equal(await page.evaluate('press(document.body, {ctrlKey:true}); press(document.body, {metaKey:true}); api.isZen()'), true);
  assert.equal(await page.evaluate('api.toggleZen()'), false);
  assert.equal(await page.evaluate("document.documentElement.hasAttribute('data-ab-zen')"), false);
  assert.equal(await page.evaluate("api.toggleZen(); api.destroy(); press(document.body); document.documentElement.hasAttribute('data-ab-zen')"), false);
});

test('Studio Zen button and keyboard share preview state without changing history or exported bytes', browserRequired, async t => {
  const dir = await temp(t);
  const nativeFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, opts) => opts?.redirect === 'error' && new URL(url).pathname === '/json/list'
    ? Promise.resolve(Response.json([])) : nativeFetch(url, opts));
  const server = await preview(0, { userDir: dir });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const page = await openTestPage(t, 'http://127.0.0.1:' + server.address().port + '/');
  await page.waitFor('document.querySelector("#command")?.textContent');
  await page.evaluate(`window.button = document.querySelector('#preview .window-bar #toggle-zen');
    window.chat = document.querySelector('#chat');
    window.snapshot = async () => {
      let blob;
      const original = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
      try {
        URL.createObjectURL = b => { blob = b; return original(b); };
        HTMLAnchorElement.prototype.click = () => {};
        document.querySelector('[data-export]').click();
        return [await blob.text(), document.querySelector('#undo-recipe').disabled,
          document.querySelector('#redo-recipe').disabled, document.querySelector('#command').textContent];
      } finally { URL.createObjectURL = original; HTMLAnchorElement.prototype.click = click; }
    };
    window.shortcut = el => el.dispatchEvent(new KeyboardEvent('keydown',
      { bubbles: true, altKey: true, shiftKey: true, code: 'KeyZ' })); true`);
  const before = await page.evaluate('snapshot()');
  assert.equal(await page.evaluate("button.getAttribute('aria-pressed')"), 'false');
  await page.evaluate('button.click()');
  await page.waitFor("button.getAttribute('aria-pressed') === 'true' && chat.dataset.abZen === 'true'");
  assert.deepEqual(await page.evaluate('snapshot()'), before);
  assert.equal(await page.evaluate("shortcut(document.querySelector('#message')); chat.dataset.abZen"), 'true');
  await page.evaluate('shortcut(button)');
  await page.waitFor("button.getAttribute('aria-pressed') === 'false' && !chat.hasAttribute('data-ab-zen')");
  assert.deepEqual(await page.evaluate('snapshot()'), before);
});

test('auto-relaunch watch backs off to 3s, yields promptly, then fast-polls until an attached window', async t => {
  const intervals = [];
  const realDelay = delay;
  const timer = t.mock.method(timers, 'setTimeout', (ms, value, opts) => {
    intervals.push(ms);
    return realDelay(1, value, opts);
  });
  syncBuiltinESMExports();
  t.after(() => { timer.mock.restore(); syncBuiltinESMExports(); });
  let polls = 0, attached = 0;
  const outcomes = ['idle', 'wait', 'relaunched', 'idle', 'idle'];
  t.mock.method(globalThis, 'fetch', async () => {
    if (++polls <= outcomes.length) throw Error('Offline');
    return Response.json([listed('chat', 41001, 'http://localhost/chat')]);
  });
  stubSocket(t, (_id, expr) => expr.length > 2500 ? true : 'stale');
  const events = [];
  const watcher = watchHost({ target: 'antigravity', port: 41001, basePreset: 'qq-chibi', autoRelaunch: true,
    deferToHostIntegration: true, relaunchController: {
      maybeAutoRelaunch(args) {
        assert.deepEqual(args, { hasActivePort: false });
        return { action: outcomes[polls - 1], pid: 123, elapsedSec: 56, reason: 'boot-race-unflagged' };
      },
      markCdpAttached() { attached++; },
    }, onEvent(event) { events.push(event); if (event.type === 'applied') watcher.stop(); } });
  await watcher.done;
  assert.deepEqual(intervals.slice(0, 5), [3000, 1000, 400, 400, 400]);
  assert.equal(attached, 1);
  assert.deepEqual(events.find(e => e.type === 'relaunched'), { type: 'relaunched', target: 'antigravity', pid: 123,
    elapsedSec: 56, reason: 'boot-race-unflagged' });
  assert.deepEqual(events.find(e => e.type === 'applied').updated, ['chat']);
});

test('a host-owned window yields on probe or apply, removing only stale standalone style', async t => {
  const port = 41002;
  t.mock.method(globalThis, 'fetch', async () => Response.json([listed('chat', port, 'http://localhost/chat')]));
  let window, style, marker, deferOnApply, full;
  stubSocket(t, (_id, expr) => {
    if (expr.length > 10000) full++;
    if (deferOnApply && !full) return 'stale';
    const document = { querySelector: () => true, getElementById: id => id === 'ag-user-custom-style' && marker };
    return runInNewContext(expr, { window, document, location: new URL('http://localhost/chat') });
  });
  for (const mode of ['style', 'context', 'takeover-between-probe-and-apply', 'strict']) {
    style = { isConnected: true, remove() { this.isConnected = false; } };
    const hostHandle = {};
    const owned = { target: 'antigravity', style, handle: {} };
    window = { __AGENT_BUBBLES__: hostHandle, __AGENT_BUBBLES_STANDALONE__: owned };
    marker = mode !== 'context';
    if (!marker) window.__AG_CODEX_CTX__ = {};
    deferOnApply = mode === 'takeover-between-probe-and-apply';
    full = 0;
    const result = await injectIntoHost({ port, watchDigest: 'fixture', deferToHostIntegration: mode !== 'strict' });
    if (mode === 'strict') {
      assert.match(result.failed[0].error, /already owns/);
      assert.ok(style.isConnected && window.__AGENT_BUBBLES_STANDALONE__ === owned);
      assert.ok(!('hostManaged' in result));
    } else {
      assert.deepEqual(result.failed, []);
      assert.deepEqual(result.updated, []);
      assert.deepEqual(result.unchanged, ['chat']);
      assert.deepEqual(result.hostManaged, ['chat']);
      assert.equal(style.isConnected, false);
      assert.equal(window.__AGENT_BUBBLES_STANDALONE__, undefined);
    }
    assert.equal(window.__AGENT_BUBBLES__, hostHandle);
    assert.equal(full, deferOnApply ? 1 : 0);
  }
});

test('a host-managed attachment acknowledges the relay and relay errors and exemptions are deduplicated', async t => {
  const userDir = await temp(t);
  let polls = 0, attached = 0;
  const outcomes = [{ action: 'error', error: 'relay unavailable' }, { action: 'error', error: 'relay unavailable' },
    { action: 'exempt', firstNotice: true }, { action: 'exempt', firstNotice: false }];
  t.mock.method(globalThis, 'fetch', async () => {
    if (++polls <= outcomes.length) throw Error('Offline');
    return Response.json([listed('chat', 41001, 'http://localhost/chat')]);
  });
  stubSocket(t, (_id, expr) => { assert.ok(expr.length < 10000); return 'host-managed'; });
  const events = [];
  const watcher = watchHost({ port: 41001, userDir, autoRelaunch: true, deferToHostIntegration: true, intervalMs: 250, maxBackoffMs: 250,
    relaunchController: { maybeAutoRelaunch: () => ({ ...outcomes[polls - 1], pid: 123, elapsedSec: 56, reason: 'active-wal-write' }),
      markCdpAttached() { attached++; watcher.stop(); } }, onEvent: event => events.push(event) });
  await watcher.done;
  assert.equal(attached, 1);
  assert.deepEqual(events.map(e => e.type), ['waiting', 'error', 'exempt', 'stopped']);
});

test('stopping on an unreachable endpoint fences the pending relaunch', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw Error('Offline'); });
  const watcher = watchHost({ port: 41003, basePreset: 'imessage', autoRelaunch: true,
    relaunchController: { maybeAutoRelaunch: () => assert.fail('Watch stopped before relay') },
    onEvent: e => { if (e.type === 'waiting') watcher.stop(); } });
  await watcher.done;
});

test('watch emits structured reachable-no-window vs unreachable transitions and never blind-relaunches', async t => {
  const realDelay = delay;
  const timer = t.mock.method(timers, 'setTimeout', (_ms, value, opts) => realDelay(1, value, opts));
  syncBuiltinESMExports();
  t.after(() => { timer.mock.restore(); syncBuiltinESMExports(); });

  const port = 41010;
  let polls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    polls++;
    if (polls === 1 || polls === 2 || polls === 5) throw new Error('Connection refused');
    if (polls === 3) {
      return Response.json([{
        id: 'launchpad',
        type: 'page',
        title: 'Launchpad',
        url: 'http://localhost/launchpad',
        webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/launchpad`,
      }]);
    }
    if (polls === 4) return Response.json([]);
    return Response.json([listed('chat', port, 'http://localhost/chat')]);
  });
  stubSocket(t, (_id, expr) => expr.length > 2500 ? true : 'stale');

  let relaunchChecks = 0;
  let attached = 0;
  const events = [];
  const watcher = watchHost({
    target: 'antigravity',
    port,
    basePreset: 'imessage',
    intervalMs: 250,
    maxBackoffMs: 750,
    autoRelaunch: true,
    relaunchController: {
      maybeAutoRelaunch(args) {
        assert.deepEqual(args, { hasActivePort: false });
        relaunchChecks++;
        return { action: 'idle' };
      },
      markCdpAttached() { attached++; },
    },
    onEvent(event) {
      events.push(event);
      if (event.type === 'applied') watcher.stop();
    },
  });
  t.after(() => watcher.stop());
  await watcher.done;

  const waiting = events.filter(e => e.type === 'waiting');
  assert.deepEqual(waiting.map(e => e.status), ['unreachable', 'reachable-no-window', 'unreachable']);

  assert.equal(waiting[0].reachable, false);
  assert.equal(waiting[0].port, port);
  assert.equal(waiting[0].skippedCount, 0);

  assert.equal(waiting[1].reachable, true);
  assert.equal(waiting[1].port, port);
  assert.equal(waiting[1].skippedCount, 1);
  assert.equal(waiting[1].totalTargets, 1);
  assert.equal(waiting[1].autoRelaunchSkipped, true);
  assert.match(waiting[1].error, /No matching chat window.*port 41010.*1 non-chat target/i);

  assert.equal(waiting[2].reachable, false);
  assert.equal(relaunchChecks, 3, 'maybeAutoRelaunch must only run on unreachable polls (1, 2, 5)');
  assert.equal(attached, 1);
});

test('watch reports reachable-no-window on empty targets and re-emits when the reachable port changes', async t => {
  const dir = await temp(t);
  const portFile = join(dir, 'DevToolsActivePort');
  await writeFile(portFile, '41011\n');
  const realDelay = delay;
  const timer = t.mock.method(timers, 'setTimeout', (_ms, value, opts) => realDelay(1, value, opts));
  syncBuiltinESMExports();
  t.after(() => { timer.mock.restore(); syncBuiltinESMExports(); });

  let polls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    polls++;
    if (polls === 2) await writeFile(portFile, '41012\n');
    return Response.json([]);
  });

  const waiting = [];
  const watcher = watchHost({
    target: 'codex',
    portFile,
    basePreset: 'imessage',
    intervalMs: 250,
    onEvent(event) {
      if (event.type === 'waiting') {
        waiting.push(event);
        if (waiting.length === 2) watcher.stop();
      }
    },
  });
  t.after(() => watcher.stop());
  await watcher.done;

  assert.equal(waiting.length, 2);
  assert.equal(waiting[0].status, 'reachable-no-window');
  assert.equal(waiting[0].reachable, true);
  assert.equal(waiting[0].port, 41011);
  assert.equal(waiting[0].skippedCount, 0);
  assert.equal(waiting[0].autoRelaunchSkipped, false);
  assert.match(waiting[0].error, /No matching chat window.*port 41011.*0 open targets/i);

  assert.equal(waiting[1].status, 'reachable-no-window');
  assert.equal(waiting[1].reachable, true);
  assert.equal(waiting[1].port, 41012);
});

test('watchHost supports AbortSignal teardown, idempotent stop(), option validation, and zero-leak Node exit', { timeout: 10000 }, async t => {
  // Option validation for signal, onEvent, target, fastWatchMs
  assert.throws(() => watchHost({ signal: 'bad' }), /AbortSignal/);
  assert.throws(() => watchHost({ onEvent: 'bad' }), /onEvent/);
  assert.throws(() => watchHost({ target: '' }), /desktop host/);
  assert.throws(() => watchHost({ fastWatchMs: 10 }), /fastWatchMs/);

  // 1. Pre-aborted AbortSignal exits immediately without polling
  let fetchCalled = false;
  t.mock.method(globalThis, 'fetch', async () => { fetchCalled = true; throw new Error('Offline'); });
  const preEvents = [];
  const preWatcher = watchHost({
    target: 'codex',
    port: 41020,
    preset: 'imessage',
    signal: AbortSignal.abort(),
    onEvent: e => preEvents.push(e.type),
  });
  await preWatcher.done;
  assert.equal(fetchCalled, false);
  assert.deepEqual(preEvents, ['stopped']);

  // 2. Live AbortController teardown + idempotent repeated stop() calls
  const ac = new AbortController();
  const events = [];
  const watcher = watchHost({
    target: 'codex',
    port: 41021,
    preset: 'imessage',
    interval: 60000,
    signal: ac.signal,
    onEvent(e) {
      events.push(e.type);
      if (e.type === 'waiting') ac.abort();
    },
  });
  assert.equal(watcher.stop(), watcher.done);
  assert.equal(watcher.stop(), watcher.done);
  assert.equal(watcher.stop(), watcher.done);
  await watcher.done;
  assert.equal(events.filter(type => type === 'stopped').length, 1);

  // 3. Real Node subprocess proof: stopping a 60s watcher via stop() OR AbortSignal leaves ZERO hanging timers
  const watchModuleUrl = new URL('../src/adapters/watch.mjs', import.meta.url).href;
  const dir = await temp(t);
  const missingPortFile = join(dir, 'missing-port');
  for (const mode of ['stop', 'abort']) {
    const script = `
      import { watchHost } from ${JSON.stringify(watchModuleUrl)};
      const ac = new AbortController();
      const events = [];
      const watcher = watchHost({
        target: 'codex',
        portFile: ${JSON.stringify(missingPortFile)},
        userDir: ${JSON.stringify(dir)},
        interval: 60000,
        signal: ac.signal,
        onEvent(event) {
          events.push(event.type);
          if (event.type === 'waiting') {
            if (${JSON.stringify(mode)} === 'abort') ac.abort();
            else { watcher.stop(); watcher.stop(); }
          }
        },
      });
      await watcher.done;
      console.log(JSON.stringify(events));
    `;
    const startedAt = Date.now();
    const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      timeout: 5000,
    });
    const elapsedMs = Date.now() - startedAt;
    assert.equal(res.status, 0, `${mode} subprocess failed: ${res.stderr}`);
    assert.ok(elapsedMs < 4000, `${mode} subprocess should exit immediately without hanging 60s timer (took ${elapsedMs}ms)`);
    assert.deepEqual(JSON.parse(res.stdout.trim()), ['waiting', 'stopped']);
  }
});

test('watchHost recovers from transient CDP disconnects, relaunch throws, and observer throws with bounded backoff', { timeout: 5000 }, async t => {
  const intervals = [];
  const realDelay = delay;
  const timer = t.mock.method(timers, 'setTimeout', (ms, value, opts) => {
    intervals.push(ms);
    return realDelay(1, value, opts);
  });
  syncBuiltinESMExports();
  t.after(() => { timer.mock.restore(); syncBuiltinESMExports(); });

  const port = 41025;
  let polls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    polls++;
    if (polls === 5) throw new Error('Temporarily offline');
    return Response.json([listed('chat', port, 'http://localhost/chat')]);
  });

  // Polls 1: healthy apply
  // Polls 2, 3, 4: transient CDP WebSocket abrupt disconnect (closes before reply) -> bounded backoff 250 -> 500 -> 750 -> 750
  // Poll 5: HOST_UNREACHABLE + throwing relaunchController.maybeAutoRelaunch (must NOT crash loop!)
  // Poll 6: recovers cleanly -> resets backoff back to 250 and applies!
  let appliedOnce = false;
  const nativeWs = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = nativeWs; });
  globalThis.WebSocket = class {
    static CLOSED = 3;
    constructor(endpoint) {
      this.id = endpoint.pathname.split('/').at(-1);
      if (polls >= 2 && polls <= 4) {
        queueMicrotask(() => { this.readyState = 3; this.onclose(); });
      } else {
        queueMicrotask(() => this.onopen());
      }
    }
    send(data) {
      const { id, params } = JSON.parse(data);
      if (params.expression.length < 2500) {
        this.onmessage({ data: JSON.stringify({ id, result: { result: { value: appliedOnce && polls === 1 ? 'unchanged' : 'stale' } } }) });
      } else {
        appliedOnce = true;
        this.onmessage({ data: JSON.stringify({ id, result: { result: { value: true } } }) });
      }
    }
    close() { this.readyState = 3; this.onclose(); }
  };

  const events = [];
  let threwObserverOnce = false;
  const watcher = watchHost({
    target: 'antigravity',
    port,
    preset: 'cyber-neon',
    intervalMs: 250,
    maxBackoffMs: 750,
    autoRelaunch: true,
    relaunchController: {
      maybeAutoRelaunch() { throw new Error('Relaunch probe glitch'); },
      markCdpAttached() {},
    },
    onEvent(event) {
      events.push(event);
      if (event.type === 'error' && !threwObserverOnce) {
        threwObserverOnce = true;
        throw new Error('Observer callback bug');
      }
      if (event.type === 'applied' && polls >= 6) watcher.stop();
    },
  });
  t.after(() => watcher.stop());
  await watcher.done;

  // Backoff on transient CDP disconnect capped at 750ms, then recovered cleanly on poll 6.
  assert.deepEqual(intervals.slice(0, 5), [250, 500, 750, 750, 750]);
  assert.equal(events.filter(e => e.type === 'applied').length, 2);
  assert.ok(events.some(e => e.type === 'error' && /closed its debugging connection/i.test(e.error)));
  assert.ok(events.some(e => e.type === 'error' && /Relaunch probe glitch/i.test(e.error)));
  assert.equal(events.at(-1).type, 'stopped');
});

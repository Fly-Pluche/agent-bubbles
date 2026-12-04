import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { injectIntoAntigravity } from '../src/adapters/antigravity/standalone-cdp.mjs';

async function fixture(t, windows) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-cdp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const portFile = join(dir, 'DevToolsActivePort');
  await writeFile(portFile, '43210\n/devtools/browser/fixture');
  const targets = Object.keys(windows).map(id => ({
    id, type: 'page', title: 'Antigravity', url: 'vscode-file://app/antigravity',
    webSocketDebuggerUrl: 'ws://127.0.0.1:43210/devtools/page/' + id,
    ...windows[id].target,
  }));
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, 'http://127.0.0.1:43210/json/list');
    return Response.json(targets);
  });
  const connections = [];
  const OriginalWebSocket = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = OriginalWebSocket; });
  globalThis.WebSocket = class {
    static CLOSED = 3;
    constructor(endpoint) {
      this.id = endpoint.pathname.split('/').at(-1);
      connections.push(this.id);
      queueMicrotask(() => this.onopen());
    }
    send(message) {
      const { id, params } = JSON.parse(message);
      const model = windows[this.id];
      if (model.disconnect) { this.close(); return; }
      const result = model.error ? { error: { message: model.error } }
        : { result: { result: { value: model.evaluate(params.expression) } } };
      this.onmessage({ data: JSON.stringify({ id, ...result }) });
    }
    close() { this.readyState = 3; this.onclose(); }
  };
  return { portFile, connections };
}

test('inject records a disconnected and a rejected target while updating later workbenches', async t => {
  const { portFile, connections } = await fixture(t, {
    before: { evaluate: () => true },
    gone: { disconnect: true },
    denied: { error: 'Another integration owns this window' },
    external: { target: { url: 'https://example.com/' } },
    foreignEndpoint: { target: { webSocketDebuggerUrl: 'ws://example.com:43210/devtools/page/redir' } },
    after: { evaluate: () => true },
  });
  const result = await injectIntoAntigravity({ portFile, characterPack: false });
  assert.deepEqual(connections, ['before', 'gone', 'denied', 'after']);
  assert.deepEqual(result.updated, ['before', 'after']);
  assert.deepEqual(result.targets, result.updated);
  assert.deepEqual(result.skipped, ['external', 'foreignEndpoint']);
  assert.deepEqual(result.failed, [
    { id: 'gone', error: 'Antigravity closed its debugging connection.' },
    { id: 'denied', error: 'Another integration owns this window' },
  ]);
});

test('clean counts only a removed standalone handle or connected style, and a second clean is idempotent', async t => {
  let destroys = 0;
  const handle = { destroy() { destroys++; delete installed.__AGENT_BUBBLES__; } };
  const style = { isConnected: true, remove() { this.isConnected = false; } };
  const installed = { __AGENT_BUBBLES__: handle, __AGENT_BUBBLES_STANDALONE__: { style, handle } };
  const foreign = { __AGENT_BUBBLES__: { destroy: assert.fail } };
  const orphanStyle = { isConnected: true, remove() { this.isConnected = false; } };
  const orphan = { __AGENT_BUBBLES_STANDALONE__: { style: orphanStyle } };
  const stale = { __AGENT_BUBBLES_STANDALONE__: { style: { isConnected: false, remove() {} } } };
  const evaluateIn = window => expression => runInNewContext(expression, {
    window, location: new URL('vscode-file://app/Antigravity/workbench'),
  });
  const { portFile } = await fixture(t, Object.fromEntries(Object.entries({
    installed, foreign, orphan, stale, untouched: {},
  }).map(([id, window]) => [id, { evaluate: evaluateIn(window) }])));
  const first = await injectIntoAntigravity({ portFile, clean: true });
  assert.deepEqual(first.updated, ['installed', 'orphan']);
  assert.deepEqual(first.skipped, ['foreign', 'stale', 'untouched']);
  assert.deepEqual(first.failed, []);
  assert.equal(destroys, 1);
  assert.equal(style.isConnected, false);
  assert.equal(orphanStyle.isConnected, false);
  assert.deepEqual(installed, {});
  const second = await injectIntoAntigravity({ portFile, clean: true });
  assert.deepEqual(second.updated, []);
  assert.equal(second.skipped.length, 5);
  assert.deepEqual(second.failed, []);
});

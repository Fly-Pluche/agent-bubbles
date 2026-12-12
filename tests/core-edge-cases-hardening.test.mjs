import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';

import {
  decodeShareRecipe,
  encodeShareRecipe,
  MAX_DECOMPRESSED_BYTES,
  MAX_SHARE_TOKEN_CHARS,
} from '../src/core/share.mjs';
import { createBubbleEngine } from '../src/core/engine.mjs';
import { createSlotManager, hasHostMutation, isManagedNode } from '../src/core/slots.mjs';
import {
  attachHostRuntime,
  captureScrollSnapshot,
  restoreScrollSnapshot,
} from '../src/adapters/attach-host.mjs';
import { injectIntoHost, probeHost } from '../src/adapters/cdp.mjs';
import { compileThemeCss } from '../src/core/compile.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const tokenForRaw = bytes => 'v1.' + Buffer.from(bytes).toString('base64url');
const tokenForJsonString = raw => tokenForRaw(deflateRawSync(Buffer.from(raw, 'utf8'), { level: 9 }));

function makeTempDir(t, prefix = 'ab-hardening-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function trackTimers(t) {
  const active = new Map();
  const origSet = globalThis.setTimeout;
  const origClear = globalThis.clearTimeout;
  globalThis.setTimeout = function trackedSetTimeout(fn, delay, ...args) {
    const stack = new Error().stack || '';
    const isInternal = stack.split('\n').slice(1, 5).some(line => line.includes('node:internal/'));
    let handle;
    handle = origSet((...cbArgs) => {
      active.delete(handle);
      return fn(...cbArgs);
    }, delay, ...args);
    if (!isInternal) active.set(handle, { delay, stack });
    return handle;
  };
  globalThis.clearTimeout = function trackedClearTimeout(handle) {
    active.delete(handle);
    return origClear(handle);
  };
  t.after(() => {
    globalThis.setTimeout = origSet;
    globalThis.clearTimeout = origClear;
  });
  return active;
}

function trackUnhandledRejections(t) {
  const rejections = [];
  const onRejection = reason => rejections.push(reason);
  process.on('unhandledRejection', onRejection);
  t.after(() => process.off('unhandledRejection', onRejection));
  return rejections;
}

// ===========================================================================
// 1. src/core/share.mjs — Unicode, Canonical Round-Trips, Zip-Bombs, Fuzz, Proto Pollution
// ===========================================================================

test('share.mjs: Unicode/CJK/emoji/surrogate pairs & canonical round-trips remain deterministic', async () => {
  const recipeA = {
    meta: {
      name: 'Sakura 東京 🌸✨👨‍👩‍👧‍👦',
      author: 'テスト開発者 🦊',
      description: 'Surrogate pairs 𝕯𝖊𝖊𝖕𝕾𝖊𝖊𝖐 & RTL مساعد & combining café',
    },
    mode: 'dark',
    basePreset: 'cyber-neon',
    persona: 'auto',
    surface: {
      blur: 10,
      opacity: 0.88,
      accent: '#ff66cc',
      shape: 'pill',
    },
    mascot: {
      enabled: true,
      modelBindings: [
        {
          id: 'qwen-cn',
          name: '通义千问 🚀✨👨‍👩‍👧‍👦',
          character: 'qwen',
          accent: '#7764cf',
          accentDark: '#b9a9ff',
          match: ['通义千问', '🚀', { regex: '千问\\d+', flags: 'iu' }, '/🦊+/u'],
        },
        {
          id: 'moonshot-rtl',
          name: '月之暗面 · 𝕯𝖊𝖊𝖕 · مساعد · café',
          character: 'kimi',
          accent: '#3479ab',
          accentDark: '#87c6fb',
          match: ['月之暗面', '👩🏽‍💻', '日本語モデル'],
        },
      ],
    },
  };

  // Same canonical recipe with scrambled property order & no meta
  const recipeB = {
    mascot: {
      modelBindings: [
        {
          match: ['通义千问', '🚀', { flags: 'iu', regex: '千问\\d+' }, '/🦊+/u'],
          accentDark: '#b9a9ff',
          accent: '#7764cf',
          character: 'qwen',
          name: '通义千问 🚀✨👨‍👩‍👧‍👦',
          id: 'qwen-cn',
        },
        {
          accentDark: '#87c6fb',
          accent: '#3479ab',
          match: ['月之暗面', '👩🏽‍💻', '日本語モデル'],
          character: 'kimi',
          name: '月之暗面 · 𝕯𝖊𝖊𝖕 · مساعد · café',
          id: 'moonshot-rtl',
        },
      ],
      enabled: true,
    },
    surface: {
      shape: 'pill',
      accent: '#ff66cc',
      opacity: 0.88,
      blur: 10,
    },
    persona: 'auto',
    basePreset: 'cyber-neon',
    mode: 'dark',
  };

  const encA = await encodeShareRecipe(recipeA);
  const encB = await encodeShareRecipe(recipeB);
  assert.equal(encA.token, encB.token, 'Equivalent recipes with different key orders must encode identically');

  const dec = await decodeShareRecipe(encA.hash);
  assert.deepEqual(dec.recipe, encA.recipe);
  assert.equal(dec.recipe.mascot.modelBindings[0].name, '通义千问 🚀✨👨‍👩‍👧‍👦');
  assert.equal(dec.recipe.mascot.modelBindings[1].name, '月之暗面 · 𝕯𝖊𝖊𝖕 · مساعد · café');
  assert.deepEqual(dec.recipe.mascot.modelBindings[0].match, [
    '通义千问', '🚀', { regex: '千问\\d+', flags: 'iu' }, '/🦊+/u',
  ]);

  // Second canonical encode -> decode -> encode must be byte-for-byte identical
  const encAgain = await encodeShareRecipe(dec.recipe);
  assert.equal(encAgain.token, encA.token);

  // Large high-entropy Unicode/ASCII model names producing > 4096 compressed bytes (exercises chunked base64url)
  let seed = 0x5eed1234;
  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed;
  };
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_~';
  const bindings = Array.from({ length: 16 }, (_, idx) => {
    let name = '';
    for (let k = 0; k < 360; k++) {
      name += k % 9 === 0
        ? String.fromCodePoint(0x4e00 + (nextRand() % 0x4000))
        : alphabet[nextRand() % alphabet.length];
    }
    return { id: `model-${idx}`, name: name + '🚀✨' };
  });
  const largeEnc = await encodeShareRecipe({ basePreset: 'imessage', mascot: { modelBindings: bindings } });
  assert.ok(largeEnc.token.length > 5500 && largeEnc.token.length <= MAX_SHARE_TOKEN_CHARS,
    `Expected large compressed token in (5500, ${MAX_SHARE_TOKEN_CHARS}], got ${largeEnc.token.length}`);
  const largeDec = await decodeShareRecipe(largeEnc.token);
  assert.deepEqual(largeDec.recipe, largeEnc.recipe);
});

test('share.mjs: rejects zip-bombs and exact 64 KiB boundary overflows cleanly without unhandled rejections', async t => {
  const rejections = trackUnhandledRejections(t);

  // 10 MB highly compressible payload whose compressed token fits well under 16384 chars
  const bomb10M = deflateRawSync(Buffer.alloc(10 * 1024 * 1024, 0x61), { level: 9 });
  const bomb10MToken = tokenForRaw(bomb10M);
  assert.ok(bomb10MToken.length < MAX_SHARE_TOKEN_CHARS, `Expected zip-bomb token < ${MAX_SHARE_TOKEN_CHARS}, got ${bomb10MToken.length}`);
  await assert.rejects(decodeShareRecipe(bomb10MToken), { name: 'RangeError', message: /64 KiB/ });

  // Valid JSON wrapper zip-bomb (2 MB string)
  const jsonBomb = tokenForJsonString('{"v":1,"r":{},"pad":"' + 'z'.repeat(2 * 1024 * 1024) + '"}');
  assert.ok(jsonBomb.length < 4000);
  await assert.rejects(decodeShareRecipe(jsonBomb), { name: 'RangeError', message: /64 KiB/ });

  // Exact 64 KiB boundary using 4-byte UTF-8 emoji characters
  const shell = { v: 1, r: {}, u: '' };
  const overhead = Buffer.byteLength(JSON.stringify(shell), 'utf8');
  const rem = MAX_DECOMPRESSED_BYTES - overhead;
  const emojiCount = Math.floor(rem / 4);
  const padBytes = rem - emojiCount * 4;
  shell.u = '🚀'.repeat(emojiCount) + 'x'.repeat(padBytes);
  assert.equal(Buffer.byteLength(JSON.stringify(shell), 'utf8'), MAX_DECOMPRESSED_BYTES);
  const exactOk = await decodeShareRecipe(tokenForJsonString(JSON.stringify(shell)));
  assert.equal(exactOk.version, 1);

  // +1 byte over 64 KiB must reject
  shell.u += 'a';
  assert.equal(Buffer.byteLength(JSON.stringify(shell), 'utf8'), MAX_DECOMPRESSED_BYTES + 1);
  await assert.rejects(decodeShareRecipe(tokenForJsonString(JSON.stringify(shell))), { name: 'RangeError', message: /64 KiB/ });

  await new Promise(r => setImmediate(r));
  assert.deepEqual(rejections, []);
});

test('share.mjs: rejects truncated/corrupt raw-deflate, bad base64url, invalid UTF-8, and broken JSON cleanly', async t => {
  const rejections = trackUnhandledRejections(t);

  // Bad base64url tokens
  for (const bad of [
    null, undefined, 123, {}, '', 'v1.', 'v2.AA', 'v1.a', 'v1.abcde',
    'v1.YQ==', 'v1.ab+cd', 'v1.ab/cd', 'v1.ab cd', 'v1.ab\ncd', '#r= v1.AA',
  ]) {
    await assert.rejects(decodeShareRecipe(bad), TypeError, `Expected TypeError for ${String(bad)}`);
  }

  // Truncated valid raw-deflate at multiple cut points
  const valid = await encodeShareRecipe({ basePreset: 'winter-snow', mode: 'dark' });
  const rawBytes = Buffer.from(valid.token.slice(3), 'base64url');
  for (const cut of [1, 2, Math.floor(rawBytes.length * 0.25), Math.floor(rawBytes.length * 0.5), rawBytes.length - 2, rawBytes.length - 1]) {
    await assert.rejects(decodeShareRecipe(tokenForRaw(rawBytes.subarray(0, cut))), Error, `Truncated cut=${cut} must reject`);
  }

  // Corrupt raw-deflate bytes (invalid block type 0b11, flipped payload bytes)
  const flipped = Buffer.from(rawBytes);
  flipped[Math.floor(flipped.length / 2)] ^= 0xff;
  for (const corrupt of [
    Buffer.from([0x06]), // BTYPE = 11 (reserved/invalid)
    Buffer.from([0xff, 0xff, 0xff, 0xff]),
    Buffer.from([0x00, 0x05, 0x00, 0x00, 0x00]), // mismatched LEN/NLEN stored block
    flipped,
  ]) {
    await assert.rejects(decodeShareRecipe(tokenForRaw(corrupt)), Error);
  }

  // Valid deflate containing invalid UTF-8 sequences (lone continuation, truncated 4-byte emoji)
  for (const badUtf8 of [
    Buffer.from([0x7b, 0x22, 0x80, 0xff, 0x22, 0x7d]),
    Buffer.from([0x7b, 0x22, 0xf0, 0x9f, 0x9a, 0x22, 0x7d]), // truncated 🚀
  ]) {
    await assert.rejects(decodeShareRecipe(tokenForRaw(deflateRawSync(badUtf8))), TypeError);
  }

  // Valid deflate containing truncated or invalid JSON
  for (const brokenJson of ['', '{', '{"v":1,"r":', 'undefined']) {
    await assert.rejects(decodeShareRecipe(tokenForJsonString(brokenJson)), SyntaxError);
  }

  await new Promise(r => setImmediate(r));
  assert.deepEqual(rejections, []);
});

test('share.mjs: rejects prototype-pollution keys at every JSON nesting level without polluting Object.prototype', async () => {
  const maliciousPayloads = [
    '{"__proto__":{"polluted":"root"},"v":1,"r":{}}',
    '{"v":1,"r":{"__proto__":{"polluted":"recipe"}}}',
    '{"v":1,"r":{"constructor":{"prototype":{"polluted":"ctor"}}}}',
    '{"v":1,"r":{"surface":{"__proto__":{"polluted":"surface"}}}}',
    '{"v":1,"r":{"surface":{"prototype":{"polluted":"proto"}}}}',
    '{"v":1,"r":{"mascot":{"modelBindings":[{"id":"qwen","__proto__":{"polluted":"arr"}}]}}}',
    '{"v":1,"r":{},"extra":[{"nested":{"constructor":{"polluted":"extra"}}}]}',
  ];

  for (const raw of maliciousPayloads) {
    await assert.rejects(
      decodeShareRecipe(tokenForJsonString(raw)),
      { name: 'TypeError', message: /forbidden key/i },
      `Must reject prototype-pollution payload: ${raw}`,
    );
  }

  assert.equal(({}).polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.keys(Object.prototype).length, 0);
});

// ===========================================================================
// 2. Node-only Guards (Missing window/document globals, slots.mjs & attach-host.mjs)
// ===========================================================================

test('engine.mjs, slots.mjs & attach-host.mjs handle missing window/document globals and invalid roots cleanly', () => {
  assert.equal(typeof globalThis.window, 'undefined');
  assert.equal(typeof globalThis.document, 'undefined');

  for (const badRoot of [
    null,
    undefined,
    {},
    { nodeType: 9, documentElement: null },
    { querySelectorAll: () => [] },
    { querySelectorAll: () => [], ownerDocument: null },
    { querySelectorAll: () => [], ownerDocument: { defaultView: null } },
  ]) {
    assert.throws(() => createBubbleEngine(badRoot), TypeError);
  }

  assert.equal(attachHostRuntime({ basePreset: 'imessage' }, null, null), undefined);
  assert.equal(captureScrollSnapshot(null, null), null);
  assert.doesNotThrow(() => restoreScrollSnapshot(null));
  assert.doesNotThrow(() => restoreScrollSnapshot({ container: null, scrollTop: 50 }));

  assert.equal(isManagedNode(null), false);
  assert.equal(isManagedNode(undefined), false);
  assert.equal(isManagedNode({}), false);
  assert.equal(isManagedNode({ nodeType: 3, parentNode: { nodeType: 1, closest: sel => sel === '[data-ab-managed="true"]' } }), true);
  assert.equal(hasHostMutation(null), false);
  assert.equal(hasHostMutation([]), false);
  assert.equal(hasHostMutation([{ type: 'childList', target: {}, addedNodes: [], removedNodes: [] }]), false);

  const slots = createSlotManager({ createElement: () => { throw new Error('should not create'); } });
  assert.equal(slots.ensureSlot(null, 'mascot'), null);
  assert.doesNotThrow(() => slots.removeSlot(null, 'mascot'));
  assert.doesNotThrow(() => slots.clearAll());
});

// ===========================================================================
// 3. Scroll Snapshot Collapse, Detach, Hidden-Anchor & Moved-Anchor Edge Cases
// ===========================================================================

test('attach-host.mjs: restoreScrollSnapshot handles collapsed, shrunk, detached containers and hidden/moved/detached anchors', () => {
  // Helper to build a synthetic scroll container + anchor
  function makeContainer({ scrollTop = 800, scrollHeight = 2400, clientHeight = 500, isConnected = true, anchorConnected = true, anchorInContainer = true, anchorRect = { top: 25, bottom: 105, width: 500, height: 80 } } = {}) {
    let top = scrollTop;
    const anchor = {
      nodeType: 1,
      isConnected: anchorConnected,
      getBoundingClientRect: () => anchorRect,
    };
    const container = {
      nodeType: 1,
      isConnected,
      scrollHeight,
      clientHeight,
      get scrollTop() { return top; },
      set scrollTop(v) { top = v; },
      contains: el => anchorInContainer && el === anchor,
      getBoundingClientRect: () => ({ top: 100, bottom: 100 + clientHeight, width: 600, height: clientHeight }),
    };
    return { container, anchor };
  }

  // 1. Container collapses completely (scrollHeight <= clientHeight => maxScroll === 0)
  {
    const { container, anchor } = makeContainer({ scrollTop: 800, scrollHeight: 300, clientHeight: 500 });
    restoreScrollSnapshot({
      container, scrollTop: 800, scrollHeight: 2400, clientHeight: 500,
      wasAtBottom: false, anchor, anchorOffset: 25, isScrollingEl: false,
    });
    assert.equal(container.scrollTop, 0);
  }

  // 2. Container shrinks so old scrollTop exceeds new maxScroll, while bottom-pinned
  {
    const { container, anchor } = makeContainer({ scrollTop: 1900, scrollHeight: 900, clientHeight: 500 });
    restoreScrollSnapshot({
      container, scrollTop: 1900, scrollHeight: 2400, clientHeight: 500,
      wasAtBottom: true, anchor: null, anchorOffset: 0, isScrollingEl: false,
    });
    assert.equal(container.scrollTop, 400);
  }

  // 3. Container detaches before restore -> must no-op without mutating scrollTop
  {
    const { container, anchor } = makeContainer({ scrollTop: 777, isConnected: false });
    restoreScrollSnapshot({
      container, scrollTop: 800, scrollHeight: 2400, clientHeight: 500,
      wasAtBottom: false, anchor, anchorOffset: 25, isScrollingEl: false,
    });
    assert.equal(container.scrollTop, 777);
  }

  // 4. Anchor becomes display:none (0x0 rect at top:0) while still connected -> MUST NOT jump by -vpTop - anchorOffset!
  {
    const { container, anchor } = makeContainer({
      scrollTop: 800, scrollHeight: 2000, clientHeight: 500,
      anchorRect: { top: 0, bottom: 0, width: 0, height: 0 },
    });
    restoreScrollSnapshot({
      container, scrollTop: 800, scrollHeight: 2400, clientHeight: 500,
      wasAtBottom: false, anchor, anchorOffset: 25, isScrollingEl: false,
    });
    assert.equal(container.scrollTop, 800, 'Hidden 0x0 anchor must fall back to clamped scrollTop instead of jumping');
  }

  // 5. Anchor moved outside container while still connected -> MUST NOT compute delta from foreign subtree!
  {
    const { container, anchor } = makeContainer({
      scrollTop: 800, scrollHeight: 2000, clientHeight: 500,
      anchorInContainer: false,
      anchorRect: { top: 500, bottom: 580, width: 400, height: 80 },
    });
    restoreScrollSnapshot({
      container, scrollTop: 800, scrollHeight: 2400, clientHeight: 500,
      wasAtBottom: false, anchor, anchorOffset: 25, isScrollingEl: false,
    });
    assert.equal(container.scrollTop, 800);
  }

  // 6. Anchor detached + container shrunk -> falls back to clamped scrollTop (400)
  {
    const { container, anchor } = makeContainer({
      scrollTop: 800, scrollHeight: 900, clientHeight: 500, anchorConnected: false,
    });
    restoreScrollSnapshot({
      container, scrollTop: 800, scrollHeight: 2400, clientHeight: 500,
      wasAtBottom: false, anchor, anchorOffset: 25, isScrollingEl: false,
    });
    assert.equal(container.scrollTop, 400);
  }

  // 7. captureScrollSnapshot ignores detached effectRoot and falls back to doc.body
  {
    const bodyScroller = {
      nodeType: 1, tagName: 'DIV', isConnected: true,
      scrollTop: 320, scrollHeight: 1500, clientHeight: 500,
      children: [], parentElement: null, querySelectorAll: () => [],
    };
    const detachedEffectRoot = {
      nodeType: 1, tagName: 'DIV', isConnected: false,
      scrollTop: 999, scrollHeight: 2000, clientHeight: 500,
      children: [], parentElement: null, querySelectorAll: () => [],
    };
    const doc = {
      documentElement: { nodeType: 1, scrollTop: 0, scrollHeight: 500, clientHeight: 500 },
      body: bodyScroller,
      scrollingElement: null,
      defaultView: { getComputedStyle: () => ({ overflowY: 'auto' }) },
    };
    doc.scrollingElement = doc.documentElement;
    const snap = captureScrollSnapshot(doc, detachedEffectRoot);
    assert.equal(snap.container, bodyScroller);
    assert.equal(snap.scrollTop, 320);
  }
});

// ===========================================================================
// 4. src/adapters/cdp.mjs — Timer Cleanup, Malformed Frames, Disconnects, Out-of-Order IDs
// ===========================================================================

test('cdp.mjs: clears all timers and emits zero unhandled rejections across timeout, disconnect, malformed frames, out-of-order IDs, and throwing ws.close()', async t => {
  const activeTimers = trackTimers(t);
  const rejections = trackUnhandledRejections(t);

  const port = 43299;
  const page = id => ({
    id, type: 'page', title: 'Antigravity', url: 'vscode-file://app/Antigravity/workbench',
    webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/${id}`,
  });

  const targetIds = [
    'timeout-hang',
    'sudden-close-before-open',
    'sudden-close-after-send',
    'error-then-close',
    'truncated-json',
    'non-json-text',
    'json-null',
    'json-array',
    'binary-frame',
    'error-without-message',
    'out-of-order-success',
    'throwing-close-success',
  ];

  t.mock.method(globalThis, 'fetch', async () => Response.json(targetIds.map(page)));

  const sockets = [];
  const OriginalWebSocket = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = OriginalWebSocket; });
  globalThis.WebSocket = class MockWs {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(endpoint) {
      this.id = endpoint.pathname.split('/').at(-1);
      this.readyState = 0;
      this.closedCount = 0;
      sockets.push(this);
      queueMicrotask(() => {
        if (this.id === 'sudden-close-before-open') {
          this.readyState = 3;
          this.onclose?.();
          return;
        }
        if (this.id === 'error-then-close') {
          this.onerror?.(new Event('error'));
          this.readyState = 3;
          this.onclose?.();
          return;
        }
        if (this.id === 'timeout-hang') {
          this.readyState = 1;
          this.onopen?.();
          // Intentionally never answers
          return;
        }
        this.readyState = 1;
        this.onopen?.();
      });
    }
    send(raw) {
      const { id } = JSON.parse(raw);
      queueMicrotask(() => {
        if (this.readyState === 3) return;
        switch (this.id) {
          case 'timeout-hang':
            return;
          case 'sudden-close-after-send':
            this.readyState = 3;
            this.onclose?.();
            return;
          case 'truncated-json':
            this.onmessage?.({ data: '{"id":1,"result":{' });
            return;
          case 'non-json-text':
            this.onmessage?.({ data: '<<<corrupt>>>' });
            return;
          case 'json-null':
            this.onmessage?.({ data: 'null' });
            return;
          case 'json-array':
            this.onmessage?.({ data: '[1,2,3]' });
            return;
          case 'binary-frame':
            this.onmessage?.({ data: new Uint8Array([0x01, 0x02, 0x03]) });
            return;
          case 'error-without-message':
            this.onmessage?.({ data: JSON.stringify({ id, error: { code: -32000 } }) });
            return;
          case 'out-of-order-success':
            // Emit unsolicited CDP event + wrong response ID before the real id: 1 response
            this.onmessage?.({ data: JSON.stringify({ method: 'Runtime.consoleAPICalled', params: { args: [] } }) });
            this.onmessage?.({ data: JSON.stringify({ id: 999, result: { result: { value: false } } }) });
            this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value: true } } }) });
            // Duplicate late message after settle must be ignored
            this.onmessage?.({ data: 'not-even-json-after-settle' });
            return;
          case 'throwing-close-success':
            this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value: true } } }) });
            return;
        }
      });
    }
    close() {
      this.closedCount++;
      this.readyState = 3;
      if (this.id === 'throwing-close-success') throw new Error('Simulated ws.close failure');
      this.onclose?.();
    }
  };

  const result = await injectIntoHost({ target: 'antigravity', port, timeoutMs: 80, characterPack: false });

  assert.deepEqual(result.updated, ['out-of-order-success', 'throwing-close-success']);
  assert.equal(result.failed.length, 10);

  const byId = Object.fromEntries(result.failed.map(f => [f.id, f.error]));
  assert.match(byId['timeout-hang'], /80 ms/);
  assert.match(byId['sudden-close-before-open'], /closed its debugging connection/);
  assert.match(byId['sudden-close-after-send'], /closed its debugging connection/);
  assert.match(byId['error-then-close'], /Could not connect/);
  assert.ok(byId['truncated-json'], 'truncated JSON must fail cleanly');
  assert.ok(byId['non-json-text'], 'non-JSON text must fail cleanly');
  assert.match(byId['json-null'], /invalid CDP frame/i);
  assert.match(byId['json-array'], /invalid CDP frame/i);
  assert.match(byId['binary-frame'], /non-text CDP frame/i);
  assert.match(byId['error-without-message'], /-32000/);

  // Every socket must have its event handlers detached (replaced with a safe no-op) and zero lingering timers remain
  for (const ws of sockets) {
    assert.equal(ws.onopen, ws.onmessage, `${ws.id}: handlers should be detached to shared noop`);
    assert.equal(ws.onmessage, ws.onclose, `${ws.id}: handlers should be detached to shared noop`);
    assert.equal(ws.onclose, ws.onerror, `${ws.id}: handlers should be detached to shared noop`);
    assert.doesNotThrow(() => { ws.onopen(); ws.onmessage({ data: 'late' }); ws.onclose(); ws.onerror(); });
  }
  assert.equal(activeTimers.size, 0, `Expected 0 lingering timers, found ${activeTimers.size}`);

  await new Promise(r => setImmediate(r));
  assert.deepEqual(rejections, []);
});

test('cdp.mjs: respects custom timeoutMs during /json/list discovery and clears all timers on abort, timeout, and blackhole TCP connect', async t => {
  const activeTimers = trackTimers(t);
  const rejections = trackUnhandledRejections(t);

  let fetchImpl = async () => Response.json([]);
  t.mock.method(globalThis, 'fetch', (...args) => fetchImpl(...args));

  // 1. Discovery timeout without passing an explicit AbortSignal
  fetchImpl = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  const started = Date.now();
  await assert.rejects(
    injectIntoHost({ target: 'antigravity', port: 43298, timeoutMs: 75, characterPack: false }),
    error => error.code === 'HOST_UNREACHABLE',
  );
  assert.ok(Date.now() - started < 1000, 'Custom timeoutMs should bound /json/list discovery without signal');
  assert.equal(activeTimers.size, 0);

  // 2. Pre-aborted signal must reject immediately with zero timers
  const ac = new AbortController();
  ac.abort(new Error('caller cancelled'));
  await assert.rejects(
    injectIntoHost({ target: 'antigravity', port: 43298, signal: ac.signal, characterPack: false }),
    /caller cancelled/,
  );
  assert.equal(activeTimers.size, 0);

  // 3. probeHost clears its 1200ms timer cleanly on immediate failure
  fetchImpl = async () => { throw new Error('ECONNREFUSED'); };
  const probed = await probeHost({ target: 'antigravity', port: 43298 });
  assert.equal(probed.reachable, false);
  assert.equal(activeTimers.size, 0);

  // 4. Real blackhole TCP socket WebSocket connect timeout clears timer & causes zero unhandled rejections
  const sockets = new Set();
  const blackhole = net.createServer(sock => {
    sockets.add(sock);
    sock.on('close', () => sockets.delete(sock));
    sock.on('error', () => {});
  });
  await new Promise(resolve => blackhole.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    for (const s of sockets) s.destroy();
    await new Promise(resolve => blackhole.close(resolve));
  });
  const blackholePort = blackhole.address().port;
  fetchImpl = async () => Response.json([{
    id: 'blackhole-1', type: 'page', title: 'Antigravity',
    url: 'vscode-file://app/Antigravity/workbench',
    webSocketDebuggerUrl: `ws://127.0.0.1:${blackholePort}/devtools/page/blackhole-1`,
  }]);
  const res = await injectIntoHost({ target: 'antigravity', port: blackholePort, timeoutMs: 90, characterPack: false });
  assert.equal(res.failed.length, 1);
  assert.match(res.failed[0].error, /90 ms|Could not connect|closed/);
  assert.equal(activeTimers.size, 0);

  await new Promise(r => setImmediate(r));
  assert.deepEqual(rejections, []);
});

test('cdp.mjs: clean:true still removes standalone style, marker, and restores scroll even when handle.destroy() throws', async t => {
  const { runInNewContext } = await import('node:vm');
  const activeTimers = trackTimers(t);
  const port = 43297;
  t.mock.method(globalThis, 'fetch', async () => Response.json([{
    id: 'broken-handle', type: 'page', title: 'Antigravity',
    url: 'vscode-file://app/Antigravity/workbench',
    webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/broken-handle`,
  }]));

  let scrollTop = 500;
  const scroller = {
    nodeType: 1, tagName: 'DIV', isConnected: true,
    get scrollTop() { return scrollTop; },
    set scrollTop(v) { scrollTop = v; },
    scrollHeight: 1600, clientHeight: 400,
    children: [], parentElement: null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, bottom: 400, width: 500, height: 400 }),
  };
  const style = {
    isConnected: true,
    remove() {
      this.isConnected = false;
      // Simulate scrollHeight collapsing when CSS removed
      scroller.scrollHeight = 300;
    },
  };
  const handle = {
    destroy() { throw new Error('Simulated broken handle destroy'); },
  };
  const win = {
    __AGENT_BUBBLES__: handle,
    __AGENT_BUBBLES_STANDALONE__: { style, handle, target: 'antigravity' },
  };
  const doc = {
    documentElement: { nodeType: 1, scrollTop: 0, scrollHeight: 400, clientHeight: 400, querySelectorAll: () => [] },
    body: scroller,
    scrollingElement: null,
    defaultView: { getComputedStyle: () => ({ overflowY: 'auto' }) },
    querySelector: () => scroller,
    querySelectorAll: () => [],
  };
  doc.scrollingElement = doc.documentElement;

  const OriginalWebSocket = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = OriginalWebSocket; });
  globalThis.WebSocket = class {
    static CLOSED = 3;
    constructor() { queueMicrotask(() => this.onopen()); }
    send(raw) {
      const { id, params } = JSON.parse(raw);
      try {
        const value = runInNewContext(params.expression, {
          window: win, document: doc, location: new URL('vscode-file://app/Antigravity/workbench'),
        });
        this.onmessage({ data: JSON.stringify({ id, result: { result: { value } } }) });
      } catch (err) {
        this.onmessage({ data: JSON.stringify({ id, error: { message: err.message } }) });
      }
    }
    close() { this.readyState = 3; this.onclose(); }
  };

  const result = await injectIntoHost({ target: 'antigravity', port, clean: true });
  assert.equal(result.failed.length, 1);
  assert.match(result.failed[0].error, /Simulated broken handle destroy/);
  assert.equal(style.isConnected, false, 'Style must still be removed in finally even if destroy() throws');
  assert.equal(win.__AGENT_BUBBLES_STANDALONE__, undefined, 'Standalone marker must still be cleared in finally');
  assert.equal(scroller.scrollTop, 0, 'Collapsed scroll container must still clamp cleanly to 0 in finally');
  assert.equal(activeTimers.size, 0);
});

// ===========================================================================
// 5. Headless Chromium Hardening Suite: engine.mjs, slots.mjs, share.mjs, attach-host.mjs
// ===========================================================================

async function runChromiumHardeningSuite(createBubbleEngine, attachHostRuntime, encodeShareRecipe, decodeShareRecipe, captureScrollSnapshot, restoreScrollSnapshot, bombToken) {
  const check = (cond, msg) => { if (!cond) throw new Error(msg); };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  const root = document.querySelector('#chat');
  const userHost = document.querySelector('#user-1');
  const assistantHost = document.querySelector('#assistant-1');
  const composerHost = document.querySelector('#composer-1');
  const editor = composerHost.querySelector('[contenteditable]');

  // --- A. Browser DecompressionStream zip-bomb & Unicode round-trip ---
  {
    let bombErr = null;
    try { await decodeShareRecipe(bombToken); } catch (e) { bombErr = e; }
    check(bombErr instanceof RangeError && /64 KiB/.test(bombErr.message),
      `Browser zip-bomb expected RangeError /64 KiB/, got ${bombErr}`);

    const enc = await encodeShareRecipe({
      basePreset: 'cyber-neon',
      mascot: { modelBindings: [{ id: 'jp-fox', name: '狐モデル 🦊✨👨‍👩‍👧‍👦', match: ['狐', '🦊'] }] },
    });
    const dec = await decodeShareRecipe(enc.hash);
    check(dec.recipe.mascot.modelBindings[0].name === '狐モデル 🦊✨👨‍👩‍👧‍👦', 'Browser Unicode share round-trip failed');
  }

  // --- B. Detached document (defaultView === null) & partial-mount failure rollback ---
  {
    const detachedDoc = document.implementation.createHTMLDocument('detached');
    const detachedBody = detachedDoc.body;
    let err = null;
    try { createBubbleEngine(detachedBody); } catch (e) { err = e; }
    check(err instanceof TypeError, `Expected TypeError for defaultView===null document, got ${err}`);
    check(detachedBody.attributes.length === 0, 'Failed createBubbleEngine dirtied detached body attributes');

    // Simulate an exception partway through mount() and verify zero leaked runtime/skin attributes
    const flakyRoot = document.createElement('div');
    document.body.append(flakyRoot);
    const origMatchMedia = window.matchMedia;
    let mountErr = null;
    try {
      window.matchMedia = () => { throw new Error('Simulated matchMedia failure'); };
      const flaky = createBubbleEngine(flakyRoot, { basePreset: 'cyber-neon', observe: false });
      try { flaky.mount(); } catch (e) { mountErr = e; }
    } finally {
      window.matchMedia = origMatchMedia;
    }
    check(mountErr && /Simulated matchMedia failure/.test(mountErr.message), `Expected simulated mount error, got ${mountErr}`);
    check(flakyRoot.getAttribute('data-ab-runtime') === null, 'Failed mount leaked data-ab-runtime');
    check(flakyRoot.getAttribute('data-ab-skin') === null, 'Failed mount leaked data-ab-skin');
    flakyRoot.remove();
  }

  // --- C. Post-destroy() total inertia & double-destroy() ---
  {
    const engine = createBubbleEngine(root, {
      basePreset: 'winter-snow',
      effectRoot: document.body,
      backdrop: { ambient: 'fireflies', effect: 'snowfall', intensity: 0.5, forceEffect: true },
      typingFx: { effect: 'sparkles', intensity: 1, anchor: 'composer-rim' },
      ornaments: { tail: 'imessage', innerFx: 'corner-frost', cornerCharm: 'sakura-blossom', composerTop: 'snow-drift' },
      mascot: { enabled: true, assetPack: 'builtin-svg', assistantPlacement: 'inline', composerPlacement: 'top-right' },
      policy: { scope: 'bubbles+composer' },
    }).mount();

    check(document.querySelectorAll('[data-ab-managed="true"]').length > 0, 'Expected managed nodes while mounted');
    engine.setZen(true);
    check(engine.isZen() === true && root.getAttribute('data-ab-zen') === 'true', 'Zen did not activate');

    // Double destroy
    engine.destroy();
    engine.destroy();

    // Every post-destroy mutator must be a safe no-op leaving exact 0 managed nodes
    engine.applyRecipe({ basePreset: 'cyber-neon', backdrop: { ambient: 'aurora', effect: 'starlight', intensity: 1, forceEffect: true } });
    engine.update({ mode: 'dark', policy: { scope: 'bubbles+composer' } });
    engine.refresh({ persona: 'claude', status: 'thinking', effectRoot: document.body });
    engine.setPreset('qq-chibi');
    engine.setBackdrop({ ambient: 'fireflies', effect: 'snowfall', intensity: 1, forceEffect: true });
    engine.setTypingFx({ effect: 'ink-ripple', intensity: 1 });
    check(engine.setZen(true) === false, 'Post-destroy setZen(true) must return false');
    check(engine.toggleZen() === false, 'Post-destroy toggleZen() must return false');
    check(engine.isZen() === false, 'Post-destroy isZen() must remain false');
    engine.mount(); // Must NOT resurrect destroyed engine

    // Trigger host mutations, typing events & zen shortcut after destroy
    editor.textContent = 'after-destroy';
    editor.dispatchEvent(new Event('beforeinput', { bubbles: true }));
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', altKey: true, shiftKey: true, bubbles: true }));
    const tempChild = document.createElement('div');
    tempChild.setAttribute('data-ab-role', 'assistant');
    root.append(tempChild);
    await sleep(60);
    tempChild.remove();

    check(document.querySelectorAll('[data-ab-managed="true"]').length === 0, 'Post-destroy calls resurrected managed nodes');
    check(document.querySelectorAll('[data-ab-slot]').length === 0, 'Post-destroy calls resurrected slot nodes');
    check(root.getAttribute('data-ab-runtime') === null, 'Post-destroy leaked data-ab-runtime');
    check(root.getAttribute('data-ab-zen') === null, 'Post-destroy leaked data-ab-zen');
    check(root.getAttribute('data-ab-skin') === null, 'Post-destroy leaked data-ab-skin');
  }

  // --- D. Externally removed, moved, cloned slots self-healing & detached/replaced host handling ---
  {
    // Unmanaged host child with data-ab-slot="tail" must NOT be mistaken for a managed slot
    const hostOwnedSpan = document.createElement('span');
    hostOwnedSpan.setAttribute('data-ab-slot', 'tail');
    hostOwnedSpan.textContent = 'host-owned';
    userHost.append(hostOwnedSpan);

    const customEffectRoot = document.createElement('div');
    customEffectRoot.id = 'custom-effect-root';
    document.body.append(customEffectRoot);

    const engine = createBubbleEngine(root, {
      basePreset: 'qq-chibi',
      effectRoot: customEffectRoot,
      backdrop: { ambient: 'aurora', effect: 'starlight', intensity: 0.4, forceEffect: true },
      ornaments: { tail: 'imessage', cornerCharm: 'sakura-blossom' },
      mascot: { enabled: true, assetPack: 'builtin-svg', assistantPlacement: 'inline', composerPlacement: 'top-right' },
      policy: { scope: 'bubbles+composer' },
      observe: false,
    }).mount();

    try {
      check(userHost.contains(hostOwnedSpan), 'Unmanaged host child was unexpectedly removed');
      check(userHost.querySelectorAll(':scope > [data-ab-managed="true"][data-ab-slot="tail"]').length === 1,
        'Managed tail slot missing alongside unmanaged host child');

      // 1. Externally remove mascot & tail slots (e.g. framework replaceChildren) -> refresh() self-heals!
      const mascotSlot = assistantHost.querySelector(':scope > [data-ab-managed="true"][data-ab-slot="mascot"]');
      check(Boolean(mascotSlot), 'Initial mascot slot missing');
      mascotSlot.remove();
      userHost.querySelector(':scope > [data-ab-managed="true"][data-ab-slot="tail"]').remove();
      engine.refresh();
      check(assistantHost.querySelectorAll(':scope > [data-ab-managed="true"][data-ab-slot="mascot"]').length === 1,
        'Externally removed mascot slot did not self-heal on refresh()');
      check(userHost.querySelectorAll(':scope > [data-ab-managed="true"][data-ab-slot="tail"]').length === 1,
        'Externally removed tail slot did not self-heal on refresh()');

      // 2. Externally move managed slot into a sibling wrapper -> refresh() cleans stray moved slot & recreates in host
      const strayBucket = document.createElement('div');
      document.body.append(strayBucket);
      const movedMascot = assistantHost.querySelector(':scope > [data-ab-managed="true"][data-ab-slot="mascot"]');
      strayBucket.append(movedMascot);
      engine.refresh();
      check(strayBucket.children.length === 0, 'Moved stray managed slot was not cleaned up on refresh()');
      check(assistantHost.querySelectorAll(':scope > [data-ab-managed="true"][data-ab-slot="mascot"]').length === 1,
        'Replacement mascot slot missing after external move');
      strayBucket.remove();

      // 3. Externally duplicate/clone managed slot inside host -> update/destroy cleans ALL duplicates
      const origCharm = assistantHost.querySelector(':scope > [data-ab-managed="true"][data-ab-slot="corner-charm"]');
      assistantHost.append(origCharm.cloneNode(true));
      check(assistantHost.querySelectorAll(':scope > [data-ab-managed="true"][data-ab-slot="corner-charm"]').length === 2,
        'Failed to inject cloned slot');
      engine.setOrnaments({ cornerCharm: 'none' });
      check(assistantHost.querySelectorAll(':scope > [data-ab-managed="true"][data-ab-slot="corner-charm"]').length === 0,
        'Cloned duplicate managed slot leaked after ornament disabled');

      // 4. Detached explicit effectRoot -> refresh() removes backdrop cleanly and does not mount on detached node
      check(customEffectRoot.querySelectorAll('[data-ab-slot="backdrop"]').length === 1, 'Backdrop missing on customEffectRoot');
      customEffectRoot.remove();
      engine.refresh();
      check(customEffectRoot.querySelectorAll('[data-ab-slot="backdrop"]').length === 0,
        'Detached effectRoot still retained backdrop slot after refresh()');
      check(root.getAttribute('data-ab-backdrop') === 'none', 'data-ab-backdrop should be none when effectRoot detached');

      // 5. Replace an assistant host node -> old detached host cleaned, new host decorated
      const replacement = document.createElement('article');
      replacement.id = 'assistant-replacement';
      replacement.setAttribute('data-ab-role', 'assistant');
      replacement.textContent = 'Replacement assistant message';
      assistantHost.replaceWith(replacement);
      engine.refresh();
      check(assistantHost.querySelectorAll('[data-ab-managed="true"]').length === 0,
        'Detached replaced host still contained managed slots');
      check(assistantHost.getAttribute('data-ab-surface') === null,
        'Detached replaced host retained data-ab-surface');
      check(replacement.getAttribute('data-ab-surface') === 'active', 'Replacement host was not decorated');
      check(replacement.querySelectorAll(':scope > [data-ab-managed="true"][data-ab-slot="mascot"]').length === 1,
        'Replacement host missing mascot slot');

      // Restore original assistantHost for later tests
      replacement.replaceWith(assistantHost);
      engine.refresh();
    } finally {
      engine.destroy();
      hostOwnedSpan.remove();
      customEffectRoot.remove();
    }

    // 6. Detached root with effectRoot = document.body must NOT leave zombie backdrop on document.body
    const ephemeralRoot = document.createElement('section');
    const ephemeralMsg = document.createElement('div');
    ephemeralMsg.setAttribute('data-ab-role', 'user');
    ephemeralMsg.textContent = 'ephemeral';
    ephemeralRoot.append(ephemeralMsg);
    document.body.append(ephemeralRoot);
    const ephEngine = createBubbleEngine(ephemeralRoot, {
      basePreset: 'cyber-neon',
      effectRoot: document.body,
      backdrop: { ambient: 'aurora', effect: 'starlight', intensity: 0.4, forceEffect: true },
      observe: false,
    }).mount();
    try {
      check(document.body.querySelectorAll(':scope > [data-ab-slot="backdrop"]').length === 1, 'Expected body backdrop while connected');
      ephemeralRoot.remove();
      ephEngine.refresh();
      check(document.body.querySelectorAll(':scope > [data-ab-slot="backdrop"]').length === 0,
        'Detached root left zombie backdrop on document.body');
    } finally {
      ephEngine.destroy();
    }

    check(document.querySelectorAll('[data-ab-managed="true"]').length === 0, 'Phase D leaked managed nodes');
  }

  // --- E. Rapid sequential attachHostRuntime -> update -> clean cycles with listener leak tracking ---
  {
    let activeCleanupCallbacks = 0;
    const cleanups = new Set();
    const fakeHost = {
      onCleanup(fn) {
        cleanups.add(fn);
        activeCleanupCallbacks++;
        return () => {
          if (cleanups.delete(fn)) activeCleanupCallbacks--;
        };
      },
    };
    const fakeAdapter = {
      defaultPersona: 'gemini',
      syncRoles(api) {
        api.user(userHost);
        api.assistantTurn([assistantHost], { live: true });
        api.composer(composerHost, false);
      },
      personaSources: () => ['claude'],
      status: () => 'idle',
      // Intentionally omit effectRoot to also verify optional-chaining fix in attachHostRuntime!
    };

    const listenerDelta = { doc: 0, html: 0 };
    const origDocAdd = document.addEventListener.bind(document);
    const origDocRem = document.removeEventListener.bind(document);
    const origHtmlAdd = document.documentElement.addEventListener.bind(document.documentElement);
    const origHtmlRem = document.documentElement.removeEventListener.bind(document.documentElement);
    document.addEventListener = (...args) => { listenerDelta.doc++; return origDocAdd(...args); };
    document.removeEventListener = (...args) => { listenerDelta.doc--; return origDocRem(...args); };
    document.documentElement.addEventListener = (...args) => { listenerDelta.html++; return origHtmlAdd(...args); };
    document.documentElement.removeEventListener = (...args) => { listenerDelta.html--; return origHtmlRem(...args); };

    try {
      const presets = ['imessage', 'cyber-neon', 'winter-snow', 'qq-chibi', 'paper-journal'];
      let lastHandle = null;
      for (let i = 0; i < 12; i++) {
        const handle = attachHostRuntime({
          basePreset: presets[i % presets.length],
          policy: { scope: 'bubbles+composer' },
          typingFx: { effect: 'sparkles', intensity: 1 },
          ornaments: { tail: 'imessage', cornerCharm: 'sakura-blossom' },
          mascot: { enabled: true, assetPack: 'builtin-svg' },
        }, fakeHost, fakeAdapter);

        check(window.__AGENT_BUBBLES__ === handle, `Cycle ${i}: window.__AGENT_BUBBLES__ mismatch`);
        check(activeCleanupCallbacks === 1, `Cycle ${i}: expected 1 active host cleanup listener, got ${activeCleanupCallbacks}`);

        handle.update({ mode: i % 2 === 0 ? 'dark' : 'light' });
        handle.applyRecipe({ basePreset: presets[(i + 1) % presets.length], policy: { scope: 'bubbles+composer' } });
        handle.setZen(true);
        handle.setZen(false);

        if (i % 3 === 2) {
          handle.destroy();
          handle.destroy();
          handle.update({ mode: 'dark' });
          check(handle.setZen(true) === false, `Cycle ${i}: post-destroy handle.setZen must return false`);
          check(activeCleanupCallbacks === 0, `Cycle ${i}: cleanup callback leaked after destroy`);
          check(window.__AGENT_BUBBLES__ === undefined, `Cycle ${i}: global handle not cleared after destroy`);
        }
        lastHandle = handle;
      }
      lastHandle?.destroy();
    } finally {
      document.addEventListener = origDocAdd;
      document.removeEventListener = origDocRem;
      document.documentElement.addEventListener = origHtmlAdd;
      document.documentElement.removeEventListener = origHtmlRem;
    }

    await sleep(60);
    check(activeCleanupCallbacks === 0, `Leaked host onCleanup callbacks: ${activeCleanupCallbacks}`);
    check(listenerDelta.doc === 0, `Leaked document listeners across rapid re-attach cycles: ${listenerDelta.doc}`);
    check(listenerDelta.html === 0, `Leaked html root listeners across rapid re-attach cycles: ${listenerDelta.html}`);
    check(document.querySelectorAll('[data-ab-managed="true"]').length === 0, 'Rapid re-attach cycles leaked managed nodes');
    check(window.__AGENT_BUBBLES__ === undefined, 'window.__AGENT_BUBBLES__ leaked after final destroy');
  }

  // --- F. Real browser scroll snapshot collapse & hidden anchor restore ---
  {
    const scroller = document.querySelector('#scroll-box');
    const items = [...scroller.querySelectorAll('.scroll-row')];
    scroller.scrollTop = 420;
    const snap = captureScrollSnapshot(document, scroller);
    check(snap && snap.container === scroller && snap.scrollTop === 420 && snap.anchor, 'Failed to capture browser scroll snapshot');

    // Hide anchor with display:none -> restoreScrollSnapshot must fall back to clamped scrollTop (420), not jump to 0
    snap.anchor.style.display = 'none';
    restoreScrollSnapshot(snap);
    check(Math.abs(scroller.scrollTop - 420) <= 2, `Hidden anchor caused scroll jump to ${scroller.scrollTop}`);
    snap.anchor.style.display = '';

    // Collapse scroll container content so scrollHeight <= clientHeight -> clamps cleanly to 0
    for (const row of items.slice(2)) row.style.display = 'none';
    restoreScrollSnapshot(snap);
    check(scroller.scrollTop === 0, `Collapsed container expected scrollTop=0, got ${scroller.scrollTop}`);
    for (const row of items.slice(2)) row.style.display = '';
  }

  return { ok: true };
}

test('headless Chromium hardening: browser zip-bomb, post-destroy inertia, slot self-healing, detached hosts, scroll collapse, and rapid re-attach leak check', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const dir = makeTempDir(t, 'ab-chromium-hardening-');
  writeFileSync(join(dir, 'theme.css'), compileThemeCss({ target: 'generic' }));

  const engineUrl = new URL('../src/core/engine.mjs', import.meta.url).href;
  const attachUrl = new URL('../src/adapters/attach-host.mjs', import.meta.url).href;
  const shareUrl = new URL('../src/core/share.mjs', import.meta.url).href;
  const bombToken = tokenForRaw(deflateRawSync(Buffer.alloc(4 * 1024 * 1024, 0x61), { level: 9 }));

  writeFileSync(
    join(dir, 'runner.mjs'),
    `
      import { createBubbleEngine } from ${JSON.stringify(engineUrl)};
      import { attachHostRuntime, captureScrollSnapshot, restoreScrollSnapshot } from ${JSON.stringify(attachUrl)};
      import { encodeShareRecipe, decodeShareRecipe } from ${JSON.stringify(shareUrl)};
      window.__RUN_HARDENING__ = () => (${runChromiumHardeningSuite})(
        createBubbleEngine, attachHostRuntime, encodeShareRecipe, decodeShareRecipe,
        captureScrollSnapshot, restoreScrollSnapshot, ${JSON.stringify(bombToken)}
      );
    `,
  );

  const rows = Array.from({ length: 24 }, (_, i) => `<div class="scroll-row" id="row-${i}">Scroll row ${i} content</div>`).join('');
  writeFileSync(
    join(dir, 'fixture.html'),
    `<!doctype html>
    <meta charset="utf-8">
    <link rel="stylesheet" href="theme.css">
    <style>
      body { margin: 0; padding: 16px; font-family: system-ui, sans-serif; }
      #chat { position: relative; max-width: 640px; margin: 0 auto 24px; display: flex; flex-direction: column; gap: 12px; }
      [data-ab-role] { position: relative; padding: 12px 14px; min-height: 40px; }
      #scroll-box { height: 220px; overflow-y: auto; border: 1px solid #444; }
      .scroll-row { height: 64px; padding: 8px; box-sizing: border-box; }
    </style>
    <main id="chat">
      <div id="user-1" data-ab-role="user">User bubble message</div>
      <article id="assistant-1" data-ab-role="assistant" data-ab-live-turn="true">Assistant bubble message with substantial prose for testing.</article>
      <form id="composer-1" data-ab-role="composer"><div contenteditable="true">Draft</div></form>
    </main>
    <section id="scroll-box">${rows}</section>
    <script type="module" src="runner.mjs"></script>`,
  );

  const page = await openTestPage(t, pathToFileURL(join(dir, 'fixture.html')).href, { monitor: true });
  await page.waitFor('typeof window.__RUN_HARDENING__ === "function"');
  const result = await page.evaluate('window.__RUN_HARDENING__()');
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(page.errors, []);
});

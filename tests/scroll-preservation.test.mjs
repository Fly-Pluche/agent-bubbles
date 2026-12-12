import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { injectIntoHost } from '../src/adapters/cdp.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const THEMES = ['tokyo-rain', 'kyoto-autumn', 'liquid-glass'].map(id => ({
  id,
  recipe: normalizeRecipe(
    JSON.parse(readFileSync(new URL('../examples/recipes/' + id + '.json', import.meta.url), 'utf8')),
    { strict: true },
  ),
}));

function buildLongConversationHtml(target, { scrollingElement = false } = {}) {
  const turns = Array.from({ length: 18 }, (_, idx) => {
    const n = idx + 1;
    const userMsg = `Turn ${n}: Inspect long conversation scroll preservation under theme changes.`;
    const assistantP1 = `Turn ${n} response paragraph one: verifying that injected bubble padding, margins, and mascot badges do not shift the reader's viewport position when re-injecting or cleaning themes.`;
    const assistantP2 = `Turn ${n} response paragraph two: confirming anchor alignment remains accurate even in tall multi-paragraph turns across desktop hosts.`;
    if (target === 'antigravity') {
      return `
        <div class="agy-user-bubble-frame">
          <div class="agy-user-bubble" id="user-${n}">
            <div data-testid="user-message-content">${userMsg}</div>
          </div>
        </div>
        <div class="turn-shell" data-host-turn="${n}">
          <div data-testid="agent-response" id="turn-${n}">
            <div data-testid="planner-response-text">
              <div data-markdown-root id="assistant-${n}">
                <p id="p-${n}-1">${assistantP1}</p>
                <p id="p-${n}-2">${assistantP2}</p>
              </div>
            </div>
          </div>
        </div>`;
    }
    if (target === 'codex') {
      return `
        <section data-turn-key="turn-${n}" id="turn-${n}">
          <div data-conversation-bubble>
            <div id="user-${n}" data-user-message-bubble="true">
              <span class="break-words">${userMsg}</span>
            </div>
          </div>
          <div data-local-conversation-final-assistant="true">
            <div data-markdown-text-style="assistant-message" id="assistant-${n}">
              <p id="p-${n}-1">${assistantP1}</p>
              <p id="p-${n}-2">${assistantP2}</p>
            </div>
          </div>
        </section>`;
    }
    return `
      <div data-chat-flow-kind="user" data-chat-turn="${n}">
        <div class="Sixlwa_userRow"><div class="Sixlwa_userStack">
          <div data-message-bubble id="user-${n}">${userMsg}</div>
        </div></div>
      </div>
      <div data-chat-flow-kind="assistant-step" data-chat-turn="${n}" data-chat-group-part="response" id="turn-${n}">
        <div data-slot="conversation.chat.node"><div class="hWmORq_root"><div class="hWmORq_body">
          <div data-text-interaction-source id="assistant-${n}">
            <p id="p-${n}-1">${assistantP1}</p>
            <p id="p-${n}-2">${assistantP2}</p>
          </div>
        </div></div></div>
      </div>`;
  }).join('\n');

  if (target === 'antigravity') {
    const viewStyle = scrollingElement
      ? 'width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px;'
      : 'width: 720px; height: 480px; overflow-y: auto; margin: 0 auto; display: flex; flex-direction: column; gap: 12px;';
    return `<!doctype html>
<html lang="en" data-ag-theme-mode="dark">
<head>
  <meta charset="utf-8">
  <title>Antigravity Scroll Fixture</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: rgb(20, 22, 30); color: rgb(226, 232, 240); font: 14px/1.5 system-ui, sans-serif; }
    [data-testid="conversation-view"] { ${viewStyle} }
    #messages { display: flex; flex-direction: column; gap: 10px; }
    .agy-user-bubble { padding: 8px 12px; }
    [data-markdown-root] { padding: 8px 12px; }
    [id="antigravity.agentSidePanelInputBox"] { padding: 8px; }
  </style>
</head>
<body data-agy-theme="dark">
  <div data-testid="conversation-view" id="conversation-view">
    <div id="messages">${turns}</div>
    <div id="composer-mount">
      <div id="antigravity.agentSidePanelInputBox">
        <div class="bg-card"><div id="editor" data-lexical-editor="true" contenteditable="true">Draft</div></div>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  if (target === 'codex') {
    return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="codex-primary-runtime-preload">
  <title>ChatGPT</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: rgb(24, 24, 24); color: rgb(226, 232, 240); font: 14px/1.5 system-ui, sans-serif; }
    #root { width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 8px; }
    [data-request-input-activity-root] { overflow: hidden; height: 480px; }
    [data-app-action-timeline-scroll] { height: 100%; overflow-y: auto; }
    #messages { display: flex; flex-direction: column; gap: 10px; }
    [data-user-message-bubble] { padding: 8px 12px; }
    [data-markdown-text-style="assistant-message"] { padding: 8px 12px; }
  </style>
</head>
<body>
  <div id="root">
    <div data-request-input-activity-root id="thread-view">
      <main id="timeline" data-app-action-timeline-scroll>
        <div id="messages">${turns}</div>
      </main>
    </div>
    <div data-thread-scroll-footer id="composer-mount">
      <div data-codex-composer-root id="composer-1">
        <div data-composer-input-layout><div data-composer-input><div id="editor" class="ProseMirror" contenteditable="true" data-codex-composer="true">Draft</div></div></div>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="apple-mobile-web-app-title" content="DSH">
  <title>DeepSeek Harness</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 16px; background: rgb(21, 21, 23); color: rgb(226, 232, 240); font: 14px/1.5 system-ui, sans-serif; }
    #root { width: 720px; margin: 0 auto; }
    [data-conversation-scroll] { height: 480px; overflow-y: auto; }
    [data-chat-flow] { display: flex; flex-direction: column; gap: 10px; }
    [data-message-bubble] { padding: 8px 12px; }
    .hWmORq_body > [data-text-interaction-source] { padding: 8px 12px; }
    [data-composer-seat] { position: sticky; bottom: 0; background: rgb(21, 21, 23); }
  </style>
</head>
<body data-ds-dark-theme="dark">
  <div id="root">
    <main data-conversation-content data-conversation-session="scroll-s1">
      <div id="timeline" data-conversation-scroll>
        <div data-chat-flow id="messages">${turns}</div>
        <div data-composer-seat id="composer-mount">
          <div class="uV2eYG_root">
            <div data-composer-card id="composer-1">
              <div contenteditable="true" role="textbox" data-composer-input id="editor">Draft</div>
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</body>
</html>`;
}

async function startFixtureServer(t) {
  const pages = {
    'antigravity': buildLongConversationHtml('antigravity'),
    'antigravity-window': buildLongConversationHtml('antigravity', { scrollingElement: true }),
    'codex': buildLongConversationHtml('codex'),
    'dsh': buildLongConversationHtml('dsh'),
  };
  const server = createServer((req, res) => {
    const key = req.url?.replace(/^\//, '').split('?')[0];
    if (key === 'favicon.ico') { res.writeHead(204).end(); return; }
    if (Object.hasOwn(pages, key)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pages[key]);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
}

function makePayloads(target) {
  return THEMES.map(({ id, recipe }) => ({
    id,
    css: compileThemeCss({ target, recipe }),
    js: compileRuntimeScript({ target, recipe, lean: true }),
  }));
}

test('Antigravity Chromium CDP re-injection and clean preserve top, mid-conversation anchor, and bottom-pinned scroll', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const baseUrl = await startFixtureServer(t);
  for (const variant of [
    { path: '/antigravity', scrollerExpr: 'document.querySelector("[data-testid=conversation-view]")', isRoot: false },
    { path: '/antigravity-window', scrollerExpr: 'document.scrollingElement', isRoot: true },
  ]) {
    const page = await openTestPage(t, baseUrl + variant.path, { monitor: true });
    await page.waitFor('Boolean(document.querySelector("#assistant-18"))');
    const port = page.debuggingPort;
    const scroller = variant.scrollerExpr;
    const vpTopExpr = variant.isRoot ? '0' : `${scroller}.getBoundingClientRect().top`;
    const anchorSel = '#p-10-1';

    // 1. Top (scrollTop === 0) stays untouched across inject, re-inject, and clean.
    await page.evaluate(`${scroller}.scrollTop = 0; true`);
    for (const { recipe } of THEMES.slice(0, 2)) {
      const res = await injectIntoHost({ target: 'antigravity', port, recipe, lean: true, timeoutMs: 15_000 });
      assert.deepEqual(res.failed, []);
      assert.equal(res.updated.length, 1);
      assert.equal(await page.evaluate(`${scroller}.scrollTop`), 0);
      assert.equal(await page.evaluate(`Object.getOwnPropertySymbols(window).includes(Symbol.for('agent-bubbles.scrollSnapshot'))`), false);
    }
    const cleanTop = await injectIntoHost({ target: 'antigravity', port, clean: true, timeoutMs: 15_000 });
    assert.equal(cleanTop.updated.length, 1);
    assert.equal(await page.evaluate(`${scroller}.scrollTop`), 0);

    // 2. Mid-conversation anchor stays within <= 2px across initial inject, theme re-inject, and clean.
    const midSetup = await page.evaluate(`(() => {
      const s = ${scroller};
      s.scrollTop = Math.round((s.scrollHeight - s.clientHeight) * 0.5);
      const vpTop = ${vpTopExpr};
      const el = [...document.querySelectorAll('[id^="p-"], [id^="user-"]')].find(n => {
        const r = n.getBoundingClientRect();
        return r.bottom > vpTop + 1 && r.top < vpTop + 200;
      });
      return { id: el.id, offset: el.getBoundingClientRect().top - vpTop, scrollTop: s.scrollTop };
    })()`);
    const midAnchorSel = '#' + midSetup.id;
    const beforeMidOffset = midSetup.offset;
    assert.ok(midSetup.scrollTop > 100);

    for (const { id, recipe } of THEMES) {
      const res = await injectIntoHost({ target: 'antigravity', port, recipe, lean: true, timeoutMs: 15_000 });
      assert.deepEqual(res.failed, []);
      assert.equal(res.updated.length, 1);
      const afterOffset = await page.evaluate(`document.querySelector(${JSON.stringify(midAnchorSel)}).getBoundingClientRect().top - (${vpTopExpr})`);
      assert.ok(Math.abs(afterOffset - beforeMidOffset) <= 2,
        `${variant.path} ${id} mid-scroll (${midAnchorSel}) drifted by ${afterOffset - beforeMidOffset}px`);
      assert.equal(await page.evaluate(`Object.getOwnPropertySymbols(window).includes(Symbol.for('agent-bubbles.scrollSnapshot'))`), false);
    }
    const cleanMid = await injectIntoHost({ target: 'antigravity', port, clean: true, timeoutMs: 15_000 });
    assert.equal(cleanMid.updated.length, 1);
    const afterCleanMidOffset = await page.evaluate(`document.querySelector(${JSON.stringify(midAnchorSel)}).getBoundingClientRect().top - (${vpTopExpr})`);
    assert.ok(Math.abs(afterCleanMidOffset - beforeMidOffset) <= 2,
      `${variant.path} clean mid-scroll (${midAnchorSel}) drifted by ${afterCleanMidOffset - beforeMidOffset}px`);

    // 3. Bottom-pinned stays pinned (gap <= 2px) across initial inject, theme re-inject, and clean.
    await page.evaluate(`(() => {
      const s = ${scroller};
      s.scrollTop = s.scrollHeight - s.clientHeight - 8;
      return true;
    })()`);
    for (const { id, recipe } of THEMES) {
      const res = await injectIntoHost({ target: 'antigravity', port, recipe, lean: true, timeoutMs: 15_000 });
      assert.deepEqual(res.failed, []);
      assert.equal(res.updated.length, 1);
      const gap = await page.evaluate(`(() => { const s = ${scroller}; return s.scrollHeight - s.scrollTop - s.clientHeight; })()`);
      assert.ok(gap <= 2, `${variant.path} ${id} bottom gap was ${gap}px`);
    }
    await injectIntoHost({ target: 'antigravity', port, clean: true, timeoutMs: 15_000 });
    const cleanGap = await page.evaluate(`(() => { const s = ${scroller}; return s.scrollHeight - s.scrollTop - s.clientHeight; })()`);
    assert.ok(cleanGap <= 2, `${variant.path} clean bottom gap was ${cleanGap}px`);

    assert.deepEqual(page.errors, []);
  }
});

for (const [target, scrollerExpr] of [
  ['codex', 'document.querySelector("[data-app-action-timeline-scroll]")'],
  ['dsh', 'document.querySelector("[data-conversation-scroll]")'],
]) {
  test(`${target} Chromium long-conversation re-injection preserves top, mid-conversation anchor, and bottom-pinned scroll`, {
    ...browserRequired,
    timeout: 60_000,
  }, async t => {
    const baseUrl = await startFixtureServer(t);
    const page = await openTestPage(t, baseUrl + '/' + target, { monitor: true });
    await page.waitFor('Boolean(document.querySelector("#assistant-18"))');
    const payloads = makePayloads(target);
    const anchorSel = '#p-10-1';

    const runScenario = `(() => {
      const payloads = ${JSON.stringify(payloads)};
      const scroller = ${scrollerExpr};
      const apply = payload => {
        let style = document.getElementById('agent-bubbles-style');
        if (!style) {
          style = document.createElement('style');
          style.id = 'agent-bubbles-style';
          document.head.append(style);
        }
        style.textContent = payload.css;
        (0, eval)(payload.js);
      };
      const results = { top: [], mid: [], bottom: [] };

      scroller.scrollTop = 0;
      for (const p of payloads) {
        apply(p);
        results.top.push({ id: p.id, scrollTop: scroller.scrollTop });
      }

      scroller.scrollTop = Math.round((scroller.scrollHeight - scroller.clientHeight) * 0.5);
      const vpTop = scroller.getBoundingClientRect().top;
      const anchor = [...document.querySelectorAll('[id^="p-"], [id^="user-"]')].find(n => {
        const r = n.getBoundingClientRect();
        return r.bottom > vpTop + 1 && r.top < vpTop + 200;
      });
      const midBefore = anchor.getBoundingClientRect().top - vpTop;
      for (const p of payloads) {
        apply(p);
        const midAfter = anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        results.mid.push({ id: p.id, delta: Math.abs(midAfter - midBefore) });
      }

      scroller.scrollTop = scroller.scrollHeight - scroller.clientHeight - 10;
      for (const p of payloads) {
        apply(p);
        results.bottom.push({ id: p.id, gap: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight });
      }
      return { results, leakedSymbol: Object.getOwnPropertySymbols(window).includes(Symbol.for('agent-bubbles.scrollSnapshot')) };
    })()`;

    const { results, leakedSymbol } = await page.evaluate(runScenario);
    assert.equal(leakedSymbol, false);
    for (const entry of results.top) {
      assert.equal(entry.scrollTop, 0, `${target} ${entry.id} altered scrollTop=0`);
    }
    for (const entry of results.mid) {
      assert.ok(entry.delta <= 2, `${target} ${entry.id} mid-scroll drifted by ${entry.delta}px`);
    }
    for (const entry of results.bottom) {
      assert.ok(entry.gap <= 2, `${target} ${entry.id} bottom gap was ${entry.gap}px`);
    }
    assert.deepEqual(page.errors, []);
  });
}

test('cdp.mjs captures pre-CSS snapshot before style mutation and restores after clean: true across Codex, DSH, and Antigravity', async t => {
  const NativeWs = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = NativeWs; });
  let activePage = null;
  t.mock.method(globalThis, 'fetch', async () => Response.json([activePage]));
  for (const [target, url, docQuery] of [
    ['codex', 'app://-/chat', '[data-app-action-timeline-scroll]'],
    ['dsh', 'dsh-app://app/chat', '[data-conversation-scroll]'],
    ['antigravity', 'vscode-file://app/Antigravity/workbench', '[data-testid="conversation-view"]'],
  ]) {
    activePage = {
      id: 'win-1', type: 'page', title: target, url,
      webSocketDebuggerUrl: 'ws://127.0.0.1:43219/devtools/page/win-1',
    };

    let scrollTop = 640;
    let scrollHeight = 2400;
    const clientHeight = 500;
    let anchorTop = 20;
    let cssInjected = false;

    const anchor = {
      nodeType: 1,
      isConnected: true,
      children: [],
      hasAttribute: () => false,
      getAttribute: () => null,
      getBoundingClientRect: () => ({ top: anchorTop, bottom: anchorTop + 80, width: 500, height: 80 }),
    };
    const scroller = {
      nodeType: 1,
      tagName: 'DIV',
      isConnected: true,
      get scrollTop() { return scrollTop; },
      set scrollTop(value) {
        const delta = value - scrollTop;
        scrollTop = value;
        anchorTop -= delta;
      },
      get scrollHeight() { return scrollHeight; },
      clientHeight,
      children: [anchor],
      parentElement: null,
      closest: () => null,
      querySelectorAll: () => [],
      getBoundingClientRect: () => ({ top: 0, bottom: clientHeight, width: 600, height: clientHeight }),
    };
    const hiddenWrapper = {
      nodeType: 1,
      tagName: 'DIV',
      scrollTop: 0,
      scrollHeight: 2400,
      clientHeight: 500,
      parentElement: null,
      closest: () => null,
      querySelectorAll: () => [scroller],
    };
    scroller.parentElement = hiddenWrapper;

    const style = {
      id: '',
      isConnected: false,
      _text: '',
      set textContent(v) {
        this._text = v;
        cssInjected = true;
        // Simulate CSS mutating layout BEFORE attachRuntime runs!
        scrollHeight = 2700;
        anchorTop = 95;
      },
      get textContent() { return this._text; },
      remove() {
        this.isConnected = false;
        cssInjected = false;
        scrollHeight = 2400;
        anchorTop += 35;
      },
    };
    const document = {
      documentElement: { nodeType: 1, tagName: 'HTML', attributes: [], style: {}, querySelectorAll: () => [] },
      body: hiddenWrapper,
      scrollingElement: null,
      defaultView: {
        innerHeight: clientHeight,
        getComputedStyle(el) {
          if (el === scroller) return { overflowY: 'auto', display: 'block', visibility: 'visible', position: 'static' };
          return { overflowY: 'hidden', display: 'block', visibility: 'visible', position: 'static' };
        },
      },
      head: { append(el) { el.isConnected = true; } },
      createElement: () => style,
      getElementById: id => id === 'agent-bubbles-style' && style.isConnected ? style : null,
      querySelector: () => true,
      querySelectorAll(sel) {
        if (sel.includes(docQuery) || sel === docQuery || sel.includes('conversation-content') || sel.includes('timeline')) {
          return [target === 'dsh' ? { closest: () => null, querySelector: () => scroller } : scroller];
        }
        return [];
      },
    };
    document.scrollingElement = document.documentElement;
    const window = {};
    globalThis.WebSocket = class {
      static CLOSED = 3;
      constructor() { queueMicrotask(() => this.onopen()); }
      send(raw) {
        const { id, params } = JSON.parse(raw);
        let value;
        if (params.expression.includes('createElement(\'style\')') && params.expression.includes('scrollSnapshot')) {
          // Verify pre-CSS snapshot capture and clean-up without evaluating full DOM engine.
          const start = params.expression.indexOf('style.textContent =');
          const end = params.expression.lastIndexOf('} catch (error) {');
          const preCssOnly = params.expression.slice(0, start) +
            `style.textContent = 'mock';
            document.head.append(style);
            const snap = window[scrollKey];
            if (!snap || snap.container !== scroller || snap.scrollTop !== 640 || snap.anchorOffset !== 20) {
              throw new Error('Expected pre-CSS snapshot');
            }
            delete window[scrollKey];
            // Emulate attachHostRuntime restore using snap after CSS layout shift.
            const maxScroll = Math.max(0, snap.container.scrollHeight - snap.container.clientHeight);
            const delta = snap.anchor.getBoundingClientRect().top - 0 - snap.anchorOffset;
            snap.container.scrollTop = Math.max(0, Math.min(maxScroll, snap.container.scrollTop + delta));
            window.__AGENT_BUBBLES__ = {
              destroy() { delete window.__AGENT_BUBBLES__; }
            };
            window.__AGENT_BUBBLES_STANDALONE__ = { style, handle: window.__AGENT_BUBBLES__, target };
            ` + params.expression.slice(end);
          value = runInNewContext(preCssOnly, { window, document, location: new URL(url), scroller });
        } else {
          value = runInNewContext(params.expression, { window, document, location: new URL(url) });
        }
        this.onmessage({ data: JSON.stringify({ id, result: { result: { value } } }) });
      }
      close() { this.readyState = 3; this.onclose(); }
    };

    const injected = await injectIntoHost({ target, port: 43219, recipe: THEMES[0].recipe, lean: true });
    assert.deepEqual(injected.failed, []);
    assert.deepEqual(injected.updated, ['win-1']);
    assert.equal(cssInjected, true);
    assert.equal(anchorTop, 20, `${target} pre-CSS anchor offset was not restored`);
    assert.equal(Object.getOwnPropertySymbols(window).includes(Symbol.for('agent-bubbles.scrollSnapshot')), false);

    const cleaned = await injectIntoHost({ target, port: 43219, clean: true });
    assert.deepEqual(cleaned.failed, []);
    assert.deepEqual(cleaned.updated, ['win-1']);
    assert.equal(cssInjected, false);
    assert.equal(anchorTop, 20, `${target} clean:true did not restore anchor offset`);
  }
});

test('universal light-mode mascot contrast filter applies on desktop hosts', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const baseUrl = await startFixtureServer(t);
  const page = await openTestPage(t, baseUrl + '/antigravity', { monitor: true });
  await page.waitFor('Boolean(document.querySelector("#assistant-18"))');
  await page.evaluate('document.documentElement.setAttribute("data-ag-theme-mode", "light"); true');
  const res = await injectIntoHost({
    target: 'antigravity',
    port: page.debuggingPort,
    recipe: { ...THEMES[0].recipe, mode: 'light' },
    lean: true,
    timeoutMs: 15_000,
  });
  assert.deepEqual(res.failed, []);
  const filter = await page.evaluate(`(() => {
    const img = document.querySelector('[data-ab-mode="light"] [data-ab-badge][data-ab-managed] > img');
    return img ? getComputedStyle(img).filter : '';
  })()`);
  assert.match(filter, /drop-shadow\([^)]*44,\s*42,\s*84/i);
  assert.match(filter, /drop-shadow\([^)]*46,\s*37,\s*81/i);
  assert.deepEqual(page.errors, []);
});


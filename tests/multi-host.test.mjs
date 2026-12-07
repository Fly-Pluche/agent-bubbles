import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { getDefaultPortFile, injectIntoHost } from '../src/adapters/cdp.mjs';
import { preview } from '../bin/preview.mjs';
import { commandFor } from '../playground/command.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const prose = tableAttributes => '<p>A substantial reply about the conversation.</p><div ' + tableAttributes +
  '><table><tr><td>Result</td></tr></table></div>';
const recipe = {
  basePreset: 'qq-chibi', mode: 'auto', persona: 'auto', status: 'auto',
  mascot: { enabled: true, assetPack: 'builtin-svg', composerPlacement: 'top-right' },
  policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', quietOnDialog: true },
  ornaments: { composerTop: 'persona-ears' }, backdrop: { effect: 'starlight' },
  typingFx: { effect: 'sparkles', intensity: 1 },
};

// The renderer attributes are independent of the adapter's selector tables.
// IDs only let the assertions locate the original host nodes after injection.
const codexReply = (id, content) => `<div data-markdown-text-style="assistant-message" id="${id}">${content}</div>`;
const dshReply = (id, content) => `<div data-slot="conversation.chat.node"><div class="hWmORq_root"><div class="hWmORq_body">
  <div class="_markdown_rve47_5" data-text-interaction-source id="${id}">${content}</div></div></div></div>`;
const fixtures = {
  codex: {
    url: 'app://-/index.html', title: 'ChatGPT', port: 9223, persona: 'chatgpt', preset: 'cyber-neon',
    html: `<html data-theme="dark"><head><meta name="codex-primary-runtime-preload"><title>ChatGPT</title></head>
      <body><div id="root"><div data-request-input-activity-root id="thread-view"><main id="timeline" data-app-action-timeline-scroll>
      <section data-turn-key="1"><div data-conversation-bubble><div id="user" data-user-message-bubble="true">Hello!</div></div>
        ${codexReply('short-step', 'Working.')}
        <div data-local-conversation-final-assistant="true">${codexReply('reply', prose('data-markdown-table'))}</div>
        <div data-testid="turn-subagent-calls">${codexReply('tool', '<pre>command result</pre>')}</div>
        <div data-diff>${codexReply('diff', '<pre>diff or system details</pre>')}</div>
      </section></main></div><div data-codex-composer-root data-composer-placement="bottom">
        <div data-composer-input-layout><div data-composer-input><div id="editor" class="ProseMirror" contenteditable="true" data-codex-composer="true"></div></div></div>
      </div></div></body></html>`,
    dialog: '<div data-codex-approval-surface="true"><div role="radiogroup">Allow?</div></div>',
    model: '<button data-model-selection-label="gemini">Gemini</button>',
    busy: '<button aria-label="Stop">Stop</button>', error: '<div role="alert">Request failed</div>',
  },
  dsh: {
    url: 'dsh-app://app/', title: 'DeepSeek Harness', port: 9224, persona: 'deepseek', preset: 'qq-chibi',
    html: `<html><head><meta name="apple-mobile-web-app-title" content="DSH"><title>DeepSeek Harness</title></head>
      <body data-ds-dark-theme="dark"><div id="root"><main data-conversation-content data-conversation-region="chat" data-conversation-session="s1">
        <div id="timeline" data-conversation-scroll><div data-chat-flow>
          <div data-chat-flow-kind="user" data-chat-turn="1"><div class="Sixlwa_userRow"><div class="Sixlwa_userStack"><div data-message-bubble id="user">Hello!</div></div></div></div>
          <div data-chat-flow-kind="assistant-step" data-chat-turn="1">${dshReply('short-step', 'Working.')}</div>
          <div data-chat-flow-kind="assistant-step" data-chat-turn="1" data-chat-group-part="response">${dshReply('reply', prose('class="_tableScroll_rve47_199"'))}</div>
          <div data-chat-flow-kind="command">${dshReply('tool', '<pre>command result</pre>')}</div>
          <div data-chat-flow-kind="system-prompt">${dshReply('diff', '<pre>diff or system details</pre>')}</div>
        </div><div data-composer-seat data-conversation-region="composer"><div class="uV2eYG_root">
          <div data-composer-card><div contenteditable="true" role="textbox" data-composer-input id="editor"></div></div>
        </div></div></div></main></div></body></html>`,
    dialog: '<div data-approval-key="a"><button>Allow?</button></div>',
    model: '<button aria-haspopup="menu"><span data-provider-id="google" data-model-id="gemini">Gemini</span></button>',
    busy: '<div data-chat-running>Running</div>', error: '<div data-chat-flow-kind="turn-error">Request failed</div>',
  },
};

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-host-'));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 4 }));
  return dir;
}

function emulateDiscovery(t, fixture, evaluate) {
  const port = fixture.port;
  const page = (id, extra) => ({
    id, type: 'page', title: fixture.title, url: fixture.url,
    webSocketDebuggerUrl: 'ws://127.0.0.1:' + port + '/devtools/page/' + id, ...extra,
  });
  const pages = [page('devtools', { url: 'devtools://devtools/bundled/inspector.html' }),
    page('failed'), page('helper'), page('redirected'), page('foreign', {
      webSocketDebuggerUrl: 'ws://example.org:' + port + '/devtools/page/foreign',
    }), page('workbench')];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:' + port + '/json/list');
    assert.equal(options.redirect, 'error');
    return Response.json(pages);
  });
  const previous = globalThis.WebSocket;
  t.after(() => { globalThis.WebSocket = previous; });
  globalThis.WebSocket = class {
    static CLOSED = 3;
    constructor(endpoint) {
      this.page = endpoint.pathname.split('/').at(-1);
      queueMicrotask(() => this.onopen());
    }
    async send(message) {
      const { id, method, params } = JSON.parse(message);
      let response;
      try {
        assert.equal(method, 'Runtime.evaluate');
        assert.ok(['failed', 'helper', 'redirected', 'workbench'].includes(this.page));
        if (this.page === 'failed') throw new Error('Fixture window closed');
        const url = this.page === 'redirected' ? 'https://example.org/' : fixture.url;
        // A second, unowned document models a splash page on the correct scheme.
        const doc = this.page === 'helper' ? 'document.implementation.createHTMLDocument()' : 'document';
        const value = await evaluate(`((location, document, window) => ${params.expression})(new URL(${JSON.stringify(url)}), ${doc}, ${this.page === 'helper' ? '{}' : 'window'})`);
        response = { result: { result: { value } } };
      } catch (error) {
        response = { error: { message: error.message } };
      }
      this.onmessage({ data: JSON.stringify({ id, ...response }) });
    }
    close() { this.readyState = 3; this.onclose?.(); }
  };
}

async function checkDecorations(target, fixture) {
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const editor = document.querySelector('#editor');
  const composer = editor.closest('[data-ab-role=composer]');
  const user = document.querySelector('#user');
  const reply = document.querySelector('#reply');
  const root = document.documentElement;
  const slot = name => composer.querySelector(':scope > [data-ab-slot="' + name + '"]');
  const wait = async (predicate, message) => {
    for (let n = 0; n < 80; n++) {
      if (predicate()) return;
      await new Promise(done => setTimeout(done, 20));
    }
    throw new Error(message);
  };
  check(composer && user.dataset.abRole === 'user' && reply.dataset.abRole === 'assistant', 'Missing host roles');
  check(document.querySelectorAll('[data-ab-role=assistant]').length === 1, 'Tool or other host card was tagged');
  check(root.dataset.abPersona === fixture.persona && root.dataset.abMode === 'dark', 'Host fallback model or dark mode');
  check(root.dataset.abStatus === 'idle', 'Initial idle status');
  const backdropRoot = target === 'codex' ? '#thread-view' : '#timeline';
  check(document.querySelector(backdropRoot + ' > [data-ab-slot=backdrop]'), 'Backdrop is outside the conversation viewport');
  check(getComputedStyle(composer).overflow === 'visible', 'Composer clips ornaments');
  check(slot('mascot') && slot('composer-top'), 'Composer decorations were not mounted');
  check(getComputedStyle(user).overflowWrap === 'anywhere', 'Long words escape the user bubble');
  check(getComputedStyle(reply.querySelector('table').parentElement).overflowX === 'auto', 'Wide tables escape prose');
  const api = window.__AGENT_BUBBLES__;
  const shortStep = document.querySelector('#short-step');
  api.setPolicy({ assistantRestraint: 'full' });
  check(shortStep.dataset.abRole === 'assistant', 'Full restraint missed intermediate prose');
  check(!document.querySelector('#tool').dataset.abRole && !document.querySelector('#diff').dataset.abRole, 'Full restraint included interactive rows');
  api.setPolicy({ assistantRestraint: 'strict' });
  check(!shortStep.dataset.abRole && reply.dataset.abRole === 'assistant', 'Strict restraint did not isolate the final reply');
  const toolbarInput = document.createElement('input');
  composer.append(toolbarInput);
  toolbarInput.dispatchEvent(new InputEvent('input', { bubbles: true }));
  check(!slot('typing-fx')?.childElementCount, 'A toolbar input triggered editor particles');
  toolbarInput.remove();
  editor.addEventListener('input', event => event.stopPropagation(), { once: true });
  editor.textContent = 'Typed';
  editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'd' }));
  check(slot('typing-fx')?.querySelector('i'), 'Typing FX missed a host-cancelled input');

  function append(host, markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    const node = template.content.firstElementChild;
    host.append(node);
    return node;
  }
  const approval = append(composer.parentElement, fixture.dialog);
  const promptText = document.createElement('div');
  if (target === 'codex') promptText.dataset.markdownTextStyle = 'assistant-message';
  else promptText.className = '_markdown_rve47_5';
  promptText.textContent = 'Permission details. '.repeat(20);
  approval.append(promptText);
  await wait(() => composer.dataset.abComposerQuiet === 'true' && !slot('mascot') && !slot('composer-top'), 'Approval did not quiet composer decorations');
  check(!approval.querySelector('[data-ab-role]'), 'Approval text received message decoration');
  approval.remove();
  await wait(() => !!slot('mascot'), 'Composer mascot did not return after approval');

  const flow = target === 'dsh' ? document.querySelector('[data-chat-flow]') : composer;
  const busy = append(flow, fixture.busy);
  await wait(() => root.dataset.abStatus === 'thinking', 'Running was not detected');
  busy.remove();
  await wait(() => root.dataset.abStatus === 'done', 'Completed stream was not detected');
  const error = append(flow, fixture.error);
  await wait(() => root.dataset.abStatus === 'error', 'Error signal was not detected');
  error.remove();

  append(composer, fixture.model);
  await wait(() => root.dataset.abPersona === 'gemini', 'Model picker did not override host fallback');
  if (target === 'codex') {
    const turn = reply.closest('[data-turn-key]');
    turn.insertAdjacentHTML('afterbegin', '<div class="@container/divider"><span class="text-center">Model changed from GPT-5 to Claude Sonnet.</span></div>');
  } else {
    append(flow, '<div data-chat-flow-kind="turn-tail" data-chat-turn="1"><div data-turn-tail="1"><button class="Q51KRG_trigger" aria-expanded="true">Usage</button></div></div>');
    append(document.body, '<div role="dialog"><dl data-turn-usage-details><dd class="bRhRbq_route">anthropic/claude-sonnet</dd></dl></div>');
  }
  await wait(() => reply.dataset.abTurnPersona === 'claude', 'Per-turn model was not recognized');
  check(root.dataset.abPersona === 'gemini', 'Historical model changed the active composer');
  if (target === 'dsh') document.body.removeAttribute('data-ds-dark-theme');
  else root.dataset.theme = 'light';
  await wait(() => root.dataset.abMode === 'light', 'Did not follow host theme switch');
}

for (const [target, fixture] of Object.entries(fixtures)) {
  test(target + ' builds mixed and preset recipes, exports valid artifacts and generates Studio commands', async t => {
    for (const basePreset of ['imessage', 'cyber-neon', 'qq-chibi']) {
      const settings = { target, recipe: { ...recipe, basePreset }, characterPack: false };
      const css = compileThemeCss(settings);
      const js = compileRuntimeScript(settings);
      for (const output of [css, js]) assert.match(output, /^\/\*! agent-bubbles .*MIT License/);
      assert.doesNotMatch(css, /:\s*(?:null|undefined)\s*;/);
      assert.doesNotThrow(() => new Function(js));
    }
    const dir = await temporary(t);
    execFileSync(process.execPath, [cli, 'build', '--target', target, '--preset', fixture.preset, '--out', dir]);
    execFileSync(process.execPath, ['--check', join(dir, 'agent-bubbles.js')]);
    const { resolved } = JSON.parse(await readFile(join(dir, 'theme-pack.resolved.json'), 'utf8'));
    assert.equal(resolved.target, target);
    assert.equal(resolved.recipe.basePreset, fixture.preset);
    const studio = commandFor(normalizeRecipe({ basePreset: fixture.preset }), { cliPath: cli, platform: 'darwin' }, target);
    assert.ok(studio.command.endsWith(`inject --target ${target} --port ${fixture.port} --preset ${fixture.preset}`));
    assert.ok(studio.launchCommand.includes('--remote-debugging-port=' + fixture.port));
  });

  test(target + ' injects and cleans its workbench, decorates replies and reacts to host events in Chromium', {
    ...browserRequired, timeout: 60_000,
  }, async t => {
    const file = join(await temporary(t), 'fixture.html');
    await writeFile(file, '<!doctype html>' + fixture.html);
    const { evaluate, waitFor } = await openTestPage(t, pathToFileURL(file).href);
    await waitFor('!!document.querySelector("#editor")');
    emulateDiscovery(t, fixture, evaluate);
    const options = { target, port: fixture.port, recipe, characterPack: false };
    const expectedSkipped = ['devtools', 'helper', 'redirected', 'foreign'];
    for (let pass = 0; pass < 2; pass++) {
      const result = await injectIntoHost(options);
      assert.deepEqual(result.failed, [{ id: 'failed', error: 'Fixture window closed' }]);
      assert.deepEqual(result.updated, ['workbench']);
      assert.deepEqual(result.skipped, expectedSkipped);
      assert.equal(await evaluate('document.querySelectorAll("#agent-bubbles-style").length'), 1);
    }
    await evaluate(`(${checkDecorations})(${JSON.stringify(target)}, ${JSON.stringify(fixture)})`);
    const clean = await injectIntoHost({ ...options, clean: true });
    assert.deepEqual(clean.updated, ['workbench']);
    assert.deepEqual(clean.skipped, expectedSkipped);
    assert.equal(await evaluate('document.querySelectorAll("[data-ab-managed=true], [data-ab-role], [data-ab-skin], #agent-bubbles-style").length'), 0);
    assert.equal(await evaluate('!!window.__AGENT_BUBBLES__ || !!window.__AGENT_BUBBLES_STANDALONE__'), false);
    const again = await injectIntoHost({ ...options, clean: true });
    assert.deepEqual(again.updated, []);
    assert.deepEqual(again.skipped, [...expectedSkipped, 'workbench']);
  });
}

test('Studio switches the launch and inject commands using the visible target selector', browserRequired, async t => {
  const userDir = await temporary(t);
  const server = await preview(0, { userDir });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const page = await openTestPage(t, 'http://127.0.0.1:' + server.address().port + '/');
  await page.waitFor('document.querySelector("#command")?.textContent.includes("install-codex-theme")');
  for (const [id, fixture] of Object.entries(fixtures)) {
    await page.evaluate(`(() => {
      const select = document.querySelector('#target-host');
      select.value = ${JSON.stringify(id)};
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await page.waitFor(`document.querySelector("#command").textContent.includes("inject --target ${id} --port ${fixture.port}")`);
    assert.ok(await page.evaluate('document.getElementById("launch-command").checkVisibility()'));
    assert.ok((await page.evaluate('document.getElementById("launch-command").textContent')).includes('--remote-debugging-port=' + fixture.port));
    assert.equal(await page.evaluate('[...document.querySelectorAll("[data-apply-live]")].some(node => node.checkVisibility())'), true);
    assert.match(await page.evaluate('document.querySelector("[data-apply-live]").textContent'), id === 'codex' ? /Codex/ : /DSH Harness/);
  }
});

test('CLI lists the four supported targets', () => {
  const catalog = execFileSync(process.execPath, [cli, 'list'], { encoding: 'utf8' });
  assert.match(catalog, /targets:\s*generic, antigravity, codex, dsh/i);
});

test('CDP discovery checks the selected profile, then its default port, and respects explicit choices', async t => {
  const dir = await temporary(t);
  for (const key of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME', 'APPDATA']) {
    const previous = process.env[key];
    process.env[key] = dir;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  const ports = [];
  t.mock.method(globalThis, 'fetch', async url => {
    ports.push(Number(new URL(url).port));
    return Response.json([]);
  });
  for (const [target, fixture] of Object.entries(fixtures)) {
    const portFile = getDefaultPortFile(target);
    assert.ok(portFile.startsWith(dir + sep), 'Port fixture must live inside the temporary profile');
    await mkdir(dirname(portFile), { recursive: true });
    await writeFile(portFile, '54321\n/devtools/browser/fixture\n');
    await injectIntoHost({ target, clean: true });
    assert.deepEqual(ports.splice(0), [54321, fixture.port]);
    await injectIntoHost({ target, clean: true, portFile });
    assert.deepEqual(ports.splice(0), [54321]);
    await assert.rejects(injectIntoHost({ target, port: 0 }), /Invalid debugging port/);
    await assert.rejects(injectIntoHost({ target, port: fixture.port, portFile }), /either/);
    assert.deepEqual(ports, []);
  }
});

test('desktop CLI inject and clean accept a direct loopback port', async t => {
  let calls = 0;
  const server = createServer((req, res) => {
    assert.equal(req.url, '/json/list');
    calls++;
    res.writeHead(200, { 'content-type': 'application/json' }).end('[]');
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => server.close(done)));
  const run = promisify(execFile);
  for (const id of Object.keys(fixtures)) {
    const flags = ['--target', id, '--port', String(server.address().port)];
    await assert.rejects(run(process.execPath, [cli, 'inject', ...flags]), error =>
      error.code === 1 && /0 updated, 0 skipped, 0 failed/.test(error.stdout));
    const clean = await run(process.execPath, [cli, 'clean-inject', ...flags]);
    assert.match(clean.stdout, /0 updated, 0 skipped, 0 failed/);
  }
  assert.equal(calls, 4);
});

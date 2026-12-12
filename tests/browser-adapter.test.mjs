import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bundleRuntime } from '../src/core/inline-bundle.mjs';
import { compileThemeCss } from '../src/core/compile.mjs';
import { resolveBuildOptions, runtimeAssets } from '../src/core/compile-options.mjs';
import { HOSTS, TARGETS } from '../src/adapters/hosts.mjs';
import { canAttach, attachRuntime } from '../src/adapters/browser/attach.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const chatGptFixtureUrl = new URL('./fixtures/browser-chatgpt.html', import.meta.url).href;
const geminiFixtureUrl = new URL('./fixtures/browser-gemini.html', import.meta.url).href;

const testRecipe = {
  basePreset: 'qq-chibi',
  mode: 'auto',
  persona: 'auto',
  status: 'auto',
  mascot: { enabled: true, assetPack: 'builtin-chibi', composerPlacement: 'top-right' },
  policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', quietOnDialog: true },
  ornaments: { composerTop: 'persona-ears' },
  backdrop: { effect: 'starlight' },
  typingFx: { effect: 'sparkles', intensity: 1 },
};

const browserBundle = bundleRuntime({
  target: 'generic',
  browserExtension: true,
  bundleAllModules: true,
});
const genericCss = compileThemeCss({ target: 'generic', bundleAllModules: true });
const builtinAvatars = runtimeAssets(
  resolveBuildOptions({ target: 'generic', recipe: testRecipe, bundleAllModules: true }),
  {},
);

// Helper evaluated inside headless Chromium to mount the exact extension-style strict IIFE
// while supplying a controlled origin/top-frame view without any live network access.
function buildExtensionMountHelper(origin, pathname = '/', { subframe = false } = {}) {
  return `((urlHref, isSubframe, cssText, bundleCode, recipe, avatars) => {
    if (!document.getElementById('ab-test-style')) {
      const style = document.createElement('style');
      style.id = 'ab-test-style';
      style.textContent = cssText;
      document.head.append(style);
    }
    const loc = new URL(urlHref);
    const winProxy = new Proxy(window, {
      get(target, prop) {
        if (prop === 'location') return loc;
        if (prop === 'top') return isSubframe ? {} : winProxy;
        if (prop === 'parent') return isSubframe ? {} : winProxy;
        if (prop === 'frameElement') return isSubframe ? document.createElement('iframe') : null;
        const value = Reflect.get(target, prop);
        return typeof value === 'function' ? value.bind(target) : value;
      },
      set(target, prop, value) {
        target[prop] = value;
        return true;
      },
      deleteProperty(target, prop) {
        return delete target[prop];
      },
    });
    const docProxy = new Proxy(document, {
      get(target, prop) {
        if (prop === 'location') return loc;
        if (prop === 'defaultView') return winProxy;
        const value = Reflect.get(target, prop);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const run = new Function('window', 'document', 'recipe', 'builtinAvatars', \`
      'use strict';
      (() => {
        \${bundleCode}
        globalThis.__AB_EXT_MOUNT__ = nextRecipe => Boolean(attachRuntime({
          target: 'generic',
          recipe: nextRecipe,
          builtinAvatars,
        }));
      })();
      return globalThis.__AB_EXT_MOUNT__(recipe);
    \`);
    return {
      mounted: run(winProxy, docProxy, recipe, avatars),
      mountWith: nextRecipe => globalThis.__AB_EXT_MOUNT__(nextRecipe),
    };
  })`;
}

test('inline-bundle emits strict classic browser extension fragment without adding public hosts', () => {
  assert.deepEqual(TARGETS, ['generic', 'antigravity', 'codex', 'dsh']);
  assert.equal('browser' in HOSTS, false);
  assert.match(browserBundle, /\nconst attachRuntime = abModule\d+\.attachRuntime;$/);
  assert.ok(browserBundle.includes('https://chatgpt.com'));
  assert.ok(browserBundle.includes('https://gemini.google.com'));
  assert.ok(browserBundle.includes('canAttach'));

  const defaultGeneric = bundleRuntime({ target: 'generic', bundleAllModules: true });
  assert.equal(defaultGeneric.includes('https://chatgpt.com'), false);
  assert.match(defaultGeneric, /\nconst attachRuntime = abModule\d+\.attachRuntime;$/);

  assert.doesNotThrow(() => new Function(`
    'use strict';
    (() => {
      ${browserBundle}
      const builtinAvatars = {};
      globalThis.__AB_EXT_MOUNT_CHECK__ = recipe => Boolean(attachRuntime({ target: 'generic', recipe, builtinAvatars }));
    })();
  `));

  assert.ok(genericCss.includes('[data-ab-role="composer"]'));
  assert.ok(Object.keys(builtinAvatars).length > 0);
});

test('browser adapter uses no network or persistent storage APIs and returns safe values outside browser', () => {
  const source = readFileSync(new URL('../src/adapters/browser/attach.mjs', import.meta.url), 'utf8');
  for (const forbidden of [
    /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bsendBeacon\b/,
    /\blocalStorage\b/, /\bsessionStorage\b/, /\bindexedDB\b/, /\bdocument\.cookie\b/,
    /\bchrome\.storage\b/, /\bstorage\.local\b/,
  ]) {
    assert.doesNotMatch(source, forbidden);
  }
  assert.equal(canAttach(null), false);
  assert.equal(canAttach(undefined), false);
  assert.equal(canAttach({}), false);
  assert.equal(attachRuntime({ target: 'generic', recipe: testRecipe }), undefined);
});

test('canAttach enforces exact origin allowlist, top-frame, and visible host markers', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate } = await openTestPage(t, chatGptFixtureUrl);

  // Real file:// document must be rejected directly by attachRuntime and canAttach.
  const fileRejected = await evaluate(`(() => {
    'use strict';
    ${browserBundle}
    const handle = attachRuntime({ target: 'generic', recipe: ${JSON.stringify(testRecipe)}, builtinAvatars: {} });
    return {
      handleType: typeof handle,
      hasGlobal: '__AGENT_BUBBLES__' in window,
      tagged: document.querySelectorAll('[data-ab-role], [data-ab-skin], [data-ab-managed]').length,
    };
  })()`);
  assert.deepEqual(fileRejected, { handleType: 'undefined', hasGlobal: false, tagged: 0 });

  // Exact origin matrix against real ChatGPT fixture DOM.
  const rejectedOrigins = [
    'http://chatgpt.com/',
    'http://gemini.google.com/',
    'https://chatgpt.com:8443/',
    'https://gemini.google.com:8443/',
    'https://sub.chatgpt.com/',
    'https://chatgpt.com.evil.com/',
    'https://evil-chatgpt.com/',
    'https://chat.openai.com/',
    'https://aistudio.google.com/',
    'https://gemini.google.com.evil.com/',
    'https://user:pass@chatgpt.com/',
    'https://example.com/',
    'file:///tmp/chatgpt.html',
    'about:blank',
  ];

  const matrix = await evaluate(`((origins, bundleCode) => {
    'use strict';
    const checkWith = (href, { subframe = false } = {}) => {
      const loc = new URL(href);
      const winProxy = new Proxy(window, {
        get(target, prop) {
          if (prop === 'location') return loc;
          if (prop === 'top') return subframe ? {} : winProxy;
          if (prop === 'parent') return subframe ? {} : winProxy;
          if (prop === 'frameElement') return subframe ? document.createElement('iframe') : null;
          const v = Reflect.get(target, prop);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
      const docProxy = new Proxy(document, {
        get(target, prop) {
          if (prop === 'location') return loc;
          if (prop === 'defaultView') return winProxy;
          const v = Reflect.get(target, prop);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
      const fn = new Function('doc', \`
        'use strict';
        \${bundleCode}
        return abModule0.canAttach(doc);
      \`);
      return fn(docProxy);
    };
    return {
      chatgptTop: checkWith('https://chatgpt.com/c/abc-123'),
      chatgptSubframe: checkWith('https://chatgpt.com/c/abc-123', { subframe: true }),
      // Cross-host mismatch: gemini origin on chatgpt DOM must be rejected.
      geminiOriginOnChatGptDom: checkWith('https://gemini.google.com/app'),
      rejected: Object.fromEntries(origins.map(o => [o, checkWith(o)])),
    };
  })(${JSON.stringify(rejectedOrigins)}, ${JSON.stringify(browserBundle)})`);

  assert.equal(matrix.chatgptTop, true);
  assert.equal(matrix.chatgptSubframe, false);
  assert.equal(matrix.geminiOriginOnChatGptDom, false);
  for (const origin of rejectedOrigins) {
    assert.equal(matrix.rejected[origin], false, 'Expected origin rejection for ' + origin);
  }

  // Wrong page on https://chatgpt.com (pricing/login page without visible chat/composer).
  const wrongPageResults = await evaluate(`((bundleCode) => {
    'use strict';
    const testDom = (href, html) => {
      document.body.innerHTML = html;
      const loc = new URL(href);
      const winProxy = new Proxy(window, {
        get(target, prop) {
          if (prop === 'location') return loc;
          if (prop === 'top') return winProxy;
          if (prop === 'parent') return winProxy;
          if (prop === 'frameElement') return null;
          const v = Reflect.get(target, prop);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
      const docProxy = new Proxy(document, {
        get(target, prop) {
          if (prop === 'location') return loc;
          if (prop === 'defaultView') return winProxy;
          const v = Reflect.get(target, prop);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
      return new Function('window', 'document', \`
        'use strict';
        \${bundleCode}
        return {
          can: abModule0.canAttach(document),
          attached: attachRuntime({ target: 'generic', recipe: {}, builtinAvatars: {} }) !== undefined,
        };
      \`)(winProxy, docProxy);
    };
    return {
      pricingPage: testDom('https://chatgpt.com/pricing', '<main><h1>Plans</h1><form><input type="email"></form></main>'),
      hiddenComposerOnly: testDom('https://chatgpt.com/', '<main><form hidden><div id="prompt-textarea" contenteditable="true"></div></form></main>'),
      dialogComposerOnly: testDom('https://chatgpt.com/', '<div role="dialog"><form><div id="prompt-textarea" contenteditable="true"></div></form></div>'),
      promptOutsideForm: testDom('https://chatgpt.com/', '<main><div id="prompt-textarea" contenteditable="true" style="height:40px"></div></main>'),
      geminiAboutPage: testDom('https://gemini.google.com/about', '<main><h1>About Gemini</h1><p>Landing copy</p></main>'),
      geminiNonEditableRich: testDom('https://gemini.google.com/app', '<main><div class="input-area-container"><rich-textarea><div contenteditable="false" style="height:40px"></div></rich-textarea></div></main>'),
    };
  })(${JSON.stringify(browserBundle)})`);

  for (const [name, result] of Object.entries(wrongPageResults)) {
    assert.deepEqual(result, { can: false, attached: false }, 'Expected wrong page rejection for ' + name);
  }
});

test('ChatGPT adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate } = await openTestPage(t, chatGptFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://chatgpt.com', '/c/test-thread');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const mount = ${mountHelper}(
      'https://chatgpt.com/c/test-thread',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true, 'Expected ChatGPT mount to succeed');
    check(Boolean(window.__AGENT_BUBBLES__), 'Expected window.__AGENT_BUBBLES__ handle');

    const root = document.documentElement;
    const composer = document.getElementById('composer-surface');
    const editor = document.getElementById('prompt-textarea');
    const userBubble = document.getElementById('user-bubble-1');
    const assistantMd = document.getElementById('assistant-md-1');

    // Role tagging and exclusions.
    check(composer.dataset.abRole === 'composer', 'Expected composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Editor #prompt-textarea must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant', 'Expected assistant markdown to be tagged');
    check(assistantMd.dataset.abLiveTurn === 'true', 'Expected newest assistant turn to be live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected exactly 1 user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected exactly 1 assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected exactly 1 composer role');

    for (const id of ['nav-fake-msg', 'reasoning-details', 'reasoning-md', 'nested-md', 'code-widget', 'feedback-bar', 'hidden-assistant', 'hidden-md', 'dialog-msg', 'dialog-md']) {
      const el = document.getElementById(id);
      check(!el.dataset.abRole, 'Excluded node must not be tagged: ' + id);
    }

    // Host defaults: persona, dark mode, initial idle status, built-in chibi avatar.
    check(root.dataset.abPersona === 'chatgpt', 'Expected default chatgpt persona, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from html.dark, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar image in composer mascot');

    // Typing safety: editor text untouched, typing FX fires cleanly.
    editor.textContent = 'Draft prompt text';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 't' }));
    check(editor.textContent === 'Draft prompt text', 'Editor content was altered during typing');
    check(!editor.querySelector('[data-ab-managed]'), 'Typing injected managed nodes inside editor');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected typing FX particles');

    // Inline message edit mode: adding a visible textarea inside user msg removes user role cleanly.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('user-msg-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole, 'Inline edit mode should untag user bubble');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting inline edit should re-tag user bubble');

    // SPA mutation: new turn appears dynamically.
    const thread = document.getElementById('thread');
    const nextUser = document.createElement('article');
    nextUser.dataset.testid = 'conversation-turn-3';
    nextUser.innerHTML = '<div data-message-author-role="user"><div class="user-message-bubble-color" id="user-bubble-2">Follow-up question</div></div>';
    const nextAssistant = document.createElement('article');
    nextAssistant.dataset.testid = 'conversation-turn-4';
    nextAssistant.innerHTML = '<div data-message-author-role="assistant" data-message-model-slug="gpt-4o"><div class="markdown prose" id="assistant-md-2"><p>Second turn answer with details.</p></div></div>';
    thread.append(nextUser, nextAssistant);
    await wait(() => document.getElementById('user-bubble-2')?.dataset.abRole === 'user'
      && document.getElementById('assistant-md-2')?.dataset.abRole === 'assistant'
      && document.getElementById('assistant-md-2')?.dataset.abLiveTurn === 'true'
      && !assistantMd.dataset.abLiveTurn, 'SPA appended turn was not tagged or live turn did not move');

    // Status transitions: thinking -> done -> error -> recovery.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.dataset.testid = 'stop-button';
    stopBtn.setAttribute('aria-label', 'Stop generating');
    stopBtn.textContent = 'Stop';
    document.querySelector('#composer-surface .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Stop button did not set thinking status');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing stop button did not transition to done');

    const errBanner = document.createElement('div');
    errBanner.dataset.testid = 'error-message';
    errBanner.textContent = 'Network error';
    document.getElementById('chat-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Error banner did not set error status');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing error banner did not recover status');

    // Dialog quiet mode and exclusion.
    const dlg = document.getElementById('settings-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open dialog did not quiet composer');
    check(!document.getElementById('dialog-md').dataset.abRole, 'Open dialog message must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing dialog did not restore composer mascot');

    // Theme mode toggle.
    root.classList.remove('dark');
    root.classList.add('light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow ChatGPT light theme toggle');

    // Reapply while mounted.
    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'cyber-neon' });
    check(remounted === true, 'Reapply while mounted failed');
    check(root.dataset.abSkin === 'cyber-neon', 'Reapply did not update preset');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Reapply created duplicate mascot slots');

    // Destroy must restore owned nodes/attributes and clear window.__AGENT_BUBBLES__.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'destroy() did not remove window.__AGENT_BUBBLES__');
    check(document.querySelectorAll('[data-ab-managed="true"]').length === 0, 'destroy() left managed nodes');
    check(document.querySelectorAll('[data-ab-role]').length === 0, 'destroy() left data-ab-role attributes');
    check(!root.hasAttribute('data-ab-skin') && !root.hasAttribute('data-ab-runtime'), 'destroy() left root attributes');
    check(editor.textContent === 'Draft prompt text', 'destroy() altered editor text');

    // Reapply after destroy.
    const afterDestroy = mount.mountWith(${JSON.stringify(testRecipe)});
    check(afterDestroy === true && Boolean(window.__AGENT_BUBBLES__), 'Reapply after destroy failed');
    check(composer.dataset.abRole === 'composer' && userBubble.dataset.abRole === 'user', 'Reapply after destroy did not re-tag roles');
    window.__AGENT_BUBBLES__.destroy();

    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
});

test('Gemini adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate } = await openTestPage(t, geminiFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://gemini.google.com', '/app/session-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    // Subframe on allowed origin must be refused.
    const subMount = ${mountHelper}(
      'https://gemini.google.com/app/session-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false, 'Subframe mount on gemini.google.com must be refused');
    check(!window.__AGENT_BUBBLES__, 'Subframe refusal must not set window.__AGENT_BUBBLES__');

    // Cross-host mismatch: chatgpt.com origin on Gemini DOM must be refused.
    const crossHost = ${mountHelper}(
      'https://chatgpt.com/',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(crossHost.mounted === false, 'Cross-host origin on Gemini DOM must be refused');

    // Top-frame Gemini mount.
    const mount = ${mountHelper}(
      'https://gemini.google.com/app/session-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true, 'Expected Gemini mount to succeed');
    check(Boolean(window.__AGENT_BUBBLES__), 'Expected window.__AGENT_BUBBLES__ handle');

    const root = document.documentElement;
    const composer = document.getElementById('gemini-composer');
    const editor = document.getElementById('gemini-editor');
    const userBubble = document.getElementById('gemini-user-1');
    const assistantMd = document.getElementById('gemini-assistant-1');

    // Role tagging and exclusions.
    check(composer.dataset.abRole === 'composer', 'Expected Gemini composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Gemini contenteditable editor must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Gemini editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Gemini user query bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant', 'Expected Gemini assistant markdown to be tagged');
    check(assistantMd.dataset.abLiveTurn === 'true', 'Expected newest Gemini response to be live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected exactly 1 Gemini user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected exactly 1 Gemini assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected exactly 1 Gemini composer role');

    for (const id of ['nav-user-query', 'gemini-thoughts', 'gemini-thoughts-md', 'gemini-nested-md', 'gemini-code-widget', 'gemini-feedback', 'gemini-hidden-response', 'gemini-hidden-md', 'gemini-dialog-response', 'gemini-dialog-md', 'gemini-dialog-composer']) {
      const el = document.getElementById(id);
      check(!el.dataset.abRole, 'Excluded Gemini node must not be tagged: ' + id);
    }

    // Host defaults: persona, dark mode, initial idle status, built-in chibi avatar.
    check(root.dataset.abPersona === 'gemini', 'Expected default gemini persona, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from body.dark-theme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status, got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar image in Gemini composer mascot');

    // Typing safety in rich-textarea contenteditable.
    editor.textContent = 'Ask Gemini something';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'g' }));
    check(editor.textContent === 'Ask Gemini something', 'Gemini editor text was altered');
    check(!editor.querySelector('[data-ab-managed]'), 'Typing injected managed nodes inside Gemini editor');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Gemini typing FX particles');

    // SPA mutation: append new user-query + model-response.
    const list = document.getElementById('conversation-list');
    const turn2 = document.createElement('div');
    turn2.className = 'conversation-container';
    turn2.innerHTML = '<user-query><div class="user-query-bubble-with-background" id="gemini-user-2"><div class="query-text">Next question</div></div></user-query>'
      + '<model-response id="gemini-response-2"><message-content><div class="markdown markdown-main-panel" id="gemini-assistant-2"><p>Second Gemini answer.</p></div></message-content></model-response>';
    list.append(turn2);
    await wait(() => document.getElementById('gemini-user-2')?.dataset.abRole === 'user'
      && document.getElementById('gemini-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('gemini-assistant-2')?.dataset.abLiveTurn === 'true'
      && !assistantMd.dataset.abLiveTurn, 'SPA appended Gemini turn was not tagged');

    // Status transitions via aria-busy, stop-button, and response-error.
    const resp2 = document.getElementById('gemini-response-2');
    resp2.setAttribute('aria-busy', 'true');
    await wait(() => root.dataset.abStatus === 'thinking', 'aria-busy did not set thinking status');
    resp2.removeAttribute('aria-busy');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing aria-busy did not set done status');

    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'stop-button';
    stopBtn.setAttribute('aria-label', 'Stop response');
    stopBtn.textContent = 'Stop';
    document.querySelector('#gemini-composer .input-buttons-wrapper-bottom').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Gemini stop button did not set thinking status');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Gemini stop button did not transition to done');

    const errEl = document.createElement('response-error');
    errEl.textContent = 'Something went wrong';
    resp2.append(errEl);
    await wait(() => root.dataset.abStatus === 'error', 'response-error did not set error status');
    errEl.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing response-error did not recover status');

    // Dialog quiet mode.
    const dlg = document.getElementById('gemini-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Gemini dialog did not quiet composer');
    check(!document.getElementById('gemini-dialog-md').dataset.abRole && !document.getElementById('gemini-dialog-composer').dataset.abRole, 'Open Gemini dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Gemini dialog did not restore composer mascot');

    // Theme mode switch: body.dark-theme -> body.light-theme.
    document.body.classList.remove('dark-theme');
    document.body.classList.add('light-theme');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Gemini light-theme toggle');

    // Reapply while mounted.
    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'winter-snow' });
    check(remounted === true && root.dataset.abSkin === 'winter-snow', 'Gemini reapply while mounted failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Gemini reapply created duplicate mascot slots');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Gemini destroy() did not delete window.__AGENT_BUBBLES__');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Gemini destroy() left managed nodes or attributes');
    check(editor.textContent === 'Ask Gemini something', 'Gemini destroy() altered editor content');

    const afterDestroy = mount.mountWith(${JSON.stringify(testRecipe)});
    check(afterDestroy === true && Boolean(window.__AGENT_BUBBLES__), 'Gemini reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();

    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
});

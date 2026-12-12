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
const claudeFixtureUrl = new URL('./fixtures/browser-claude.html', import.meta.url).href;
const deepSeekFixtureUrl = new URL('./fixtures/browser-deepseek.html', import.meta.url).href;
const perplexityFixtureUrl = new URL('./fixtures/browser-perplexity.html', import.meta.url).href;
const grokFixtureUrl = new URL('./fixtures/browser-grok.html', import.meta.url).href;
const qwenFixtureUrl = new URL('./fixtures/browser-qwen.html', import.meta.url).href;
const mistralFixtureUrl = new URL('./fixtures/browser-mistral.html', import.meta.url).href;
const poeFixtureUrl = new URL('./fixtures/browser-poe.html', import.meta.url).href;
const kimiFixtureUrl = new URL('./fixtures/browser-kimi.html', import.meta.url).href;
const copilotFixtureUrl = new URL('./fixtures/browser-copilot.html', import.meta.url).href;
const metaAiFixtureUrl = new URL('./fixtures/browser-meta-ai.html', import.meta.url).href;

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
  assert.ok(browserBundle.includes('https://claude.ai'));
  assert.ok(browserBundle.includes('https://chat.deepseek.com'));
  assert.ok(browserBundle.includes('https://www.perplexity.ai'));
  assert.ok(browserBundle.includes('https://grok.com'));
  assert.ok(browserBundle.includes('https://chat.qwen.ai'));
  assert.ok(browserBundle.includes('https://chat.mistral.ai'));
  assert.ok(browserBundle.includes('https://poe.com'));
  assert.ok(browserBundle.includes('https://www.kimi.com'));
  assert.ok(browserBundle.includes('https://copilot.microsoft.com'));
  assert.ok(browserBundle.includes('https://www.meta.ai'));
  assert.ok(browserBundle.includes('canAttach'));

  const defaultGeneric = bundleRuntime({ target: 'generic', bundleAllModules: true });
  assert.equal(defaultGeneric.includes('https://chatgpt.com'), false);
  assert.equal(defaultGeneric.includes('https://claude.ai'), false);
  assert.equal(defaultGeneric.includes('https://chat.deepseek.com'), false);
  assert.equal(defaultGeneric.includes('https://www.perplexity.ai'), false);
  assert.equal(defaultGeneric.includes('https://grok.com'), false);
  assert.equal(defaultGeneric.includes('https://chat.qwen.ai'), false);
  assert.equal(defaultGeneric.includes('https://chat.mistral.ai'), false);
  assert.equal(defaultGeneric.includes('https://poe.com'), false);
  assert.equal(defaultGeneric.includes('https://www.kimi.com'), false);
  assert.equal(defaultGeneric.includes('https://copilot.microsoft.com'), false);
  assert.equal(defaultGeneric.includes('https://www.meta.ai'), false);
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
    'http://claude.ai/',
    'http://chat.deepseek.com/',
    'http://www.perplexity.ai/',
    'http://grok.com/',
    'http://chat.qwen.ai/',
    'http://chat.mistral.ai/',
    'http://poe.com/',
    'http://www.kimi.com/',
    'http://copilot.microsoft.com/',
    'http://www.meta.ai/',
    'https://chatgpt.com:8443/',
    'https://gemini.google.com:8443/',
    'https://claude.ai:8443/',
    'https://chat.deepseek.com:8443/',
    'https://www.perplexity.ai:8443/',
    'https://grok.com:8443/',
    'https://chat.qwen.ai:8443/',
    'https://chat.mistral.ai:8443/',
    'https://poe.com:8443/',
    'https://www.kimi.com:8443/',
    'https://copilot.microsoft.com:8443/',
    'https://www.meta.ai:8443/',
    'https://microsoft.com/',
    'https://www.copilot.microsoft.com/',
    'https://copilot.microsoft.com.evil.com/',
    'https://evil-copilot.microsoft.com/',
    'https://bing.com/chat',
    'https://meta.ai/',
    'https://ai.meta.com/',
    'https://sub.www.meta.ai/',
    'https://www.meta.ai.evil.com/',
    'https://evil-meta.ai/',
    'https://user:pass@copilot.microsoft.com/',
    'https://user:pass@www.meta.ai/',
    'https://sub.chatgpt.com/',
    'https://docs.claude.ai/',
    'https://deepseek.com/',
    'https://platform.deepseek.com/',
    'https://perplexity.ai/',
    'https://labs.perplexity.ai/',
    'https://docs.perplexity.ai/',
    'https://sub.www.perplexity.ai/',
    'https://www.grok.com/',
    'https://api.grok.com/',
    'https://docs.grok.com/',
    'https://grok.x.ai/',
    'https://x.ai/',
    'https://qwen.ai/',
    'https://www.qwen.ai/',
    'https://sub.chat.qwen.ai/',
    'https://qwenlm.ai/',
    'https://chat.qwenlm.ai/',
    'https://mistral.ai/',
    'https://www.mistral.ai/',
    'https://console.mistral.ai/',
    'https://docs.mistral.ai/',
    'https://sub.chat.mistral.ai/',
    'https://www.poe.com/',
    'https://creator.poe.com/',
    'https://api.poe.com/',
    'https://kimi.com/',
    'https://kimi.moonshot.cn/',
    'https://platform.moonshot.cn/',
    'https://sub.www.kimi.com/',
    'https://chatgpt.com.evil.com/',
    'https://claude.ai.evil.com/',
    'https://chat.deepseek.com.evil.com/',
    'https://www.perplexity.ai.evil.com/',
    'https://grok.com.evil.com/',
    'https://evil-grok.com/',
    'https://chat.qwen.ai.evil.com/',
    'https://evil-chat.qwen.ai/',
    'https://chat.mistral.ai.evil.com/',
    'https://evil-chat.mistral.ai/',
    'https://poe.com.evil.com/',
    'https://evil-poe.com/',
    'https://www.kimi.com.evil.com/',
    'https://evil-kimi.com/',
    'https://evil-chatgpt.com/',
    'https://chat.openai.com/',
    'https://aistudio.google.com/',
    'https://gemini.google.com.evil.com/',
    'https://user:pass@chatgpt.com/',
    'https://user:pass@claude.ai/',
    'https://user:pass@chat.deepseek.com/',
    'https://user:pass@www.perplexity.ai/',
    'https://user:pass@grok.com/',
    'https://user:pass@chat.qwen.ai/',
    'https://user:pass@chat.mistral.ai/',
    'https://user:pass@poe.com/',
    'https://user:pass@www.kimi.com/',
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
      claudeOriginOnChatGptDom: checkWith('https://claude.ai/chat/123'),
      deepSeekOriginOnChatGptDom: checkWith('https://chat.deepseek.com/a/chat/s/123'),
      perplexityOriginOnChatGptDom: checkWith('https://www.perplexity.ai/search/123'),
      grokOriginOnChatGptDom: checkWith('https://grok.com/chat/123'),
      qwenOriginOnChatGptDom: checkWith('https://chat.qwen.ai/c/123'),
      mistralOriginOnChatGptDom: checkWith('https://chat.mistral.ai/chat/123'),
      poeOriginOnChatGptDom: checkWith('https://poe.com/chat/123'),
      kimiOriginOnChatGptDom: checkWith('https://www.kimi.com/chat/123'),
      copilotOriginOnChatGptDom: checkWith('https://copilot.microsoft.com/chats/123'),
      metaAiOriginOnChatGptDom: checkWith('https://www.meta.ai/prompt/123'),
      rejected: Object.fromEntries(origins.map(o => [o, checkWith(o)])),
    };
  })(${JSON.stringify(rejectedOrigins)}, ${JSON.stringify(browserBundle)})`);

  assert.equal(matrix.chatgptTop, true);
  assert.equal(matrix.chatgptSubframe, false);
  assert.equal(matrix.geminiOriginOnChatGptDom, false);
  assert.equal(matrix.claudeOriginOnChatGptDom, false);
  assert.equal(matrix.deepSeekOriginOnChatGptDom, false);
  assert.equal(matrix.perplexityOriginOnChatGptDom, false);
  assert.equal(matrix.grokOriginOnChatGptDom, false);
  assert.equal(matrix.qwenOriginOnChatGptDom, false);
  assert.equal(matrix.mistralOriginOnChatGptDom, false);
  assert.equal(matrix.poeOriginOnChatGptDom, false);
  assert.equal(matrix.kimiOriginOnChatGptDom, false);
  assert.equal(matrix.copilotOriginOnChatGptDom, false);
  assert.equal(matrix.metaAiOriginOnChatGptDom, false);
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
      claudePasswordForm: testDom('https://claude.ai/login', '<main><form><input type="password"><div class="ProseMirror" contenteditable="true" style="height:40px"></div></form></main>'),
      deepSeekSidebarOnly: testDom('https://chat.deepseek.com/chat/1', '<aside><div class="ds-message"><div class="ds-markdown"><p>Nav preview</p></div></div></aside>'),
      claudeLoginPage: testDom('https://claude.ai/login', '<main><form><input type="email"><button type="submit">Continue</button></form></main>'),
      claudeStandaloneProseMirror: testDom('https://claude.ai/settings', '<main><div class="ProseMirror" contenteditable="true" style="height:40px"></div></main>'),
      claudeStrayStreaming: testDom('https://claude.ai/pricing', '<main><div data-is-streaming="false"><p>Marketing copy</p></div></main>'),
      deepSeekLoginPage: testDom('https://chat.deepseek.com/sign_in', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      deepSeekStrayMessageNotice: testDom('https://chat.deepseek.com/sign_in', '<main><div class="ds-message">Please sign in to continue</div></main>'),
      deepSeekBareTextarea: testDom('https://chat.deepseek.com/settings', '<main><textarea class="ds-scroll-area" style="height:40px"></textarea></main>'),
      perplexityLoginPage: testDom('https://www.perplexity.ai/login', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      perplexityAuthFormWithAskInput: testDom('https://www.perplexity.ai/login', '<main><form><input type="password"><textarea id="ask-input" style="height:40px"></textarea></form></main>'),
      perplexityAboutProse: testDom('https://www.perplexity.ai/about', '<main><div class="prose"><h1>About Perplexity</h1><p>Marketing copy</p></div></main>'),
      perplexityBareAskInput: testDom('https://www.perplexity.ai/settings', '<main><textarea id="ask-input" style="height:40px"></textarea></main>'),
      perplexitySidebarOnly: testDom('https://www.perplexity.ai/search/1', '<aside><div data-testid="answer-section"><div class="prose"><p>Sidebar snippet</p></div></div></aside>'),
      grokLoginPage: testDom('https://grok.com/sign-in', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      grokAuthQueryBar: testDom('https://grok.com/sign-in', '<main><div class="query-bar"><input type="password"><textarea data-testid="grok-input" style="height:40px"></textarea></div></main>'),
      grokAuthParentFormQueryBar: testDom('https://grok.com/sign-in', '<main><form><input type="password"><div class="query-bar"><textarea data-testid="grok-input" style="height:40px"></textarea></div></form></main>'),
      grokAboutProse: testDom('https://grok.com/about', '<main><div class="prose"><h1>About Grok</h1><p>Marketing copy</p></div></main>'),
      grokStrayBubbleNotice: testDom('https://grok.com/sign-in', '<main><div class="message-bubble">Please sign in to continue</div></main>'),
      grokBareInput: testDom('https://grok.com/settings', '<main><textarea data-testid="grok-input" style="height:40px"></textarea></main>'),
      grokSidebarOnly: testDom('https://grok.com/chat/1', '<aside><div data-testid="grok-assistant-message"><div class="response-content-markdown"><p>Sidebar snippet</p></div></div></aside>'),
      qwenLoginPage: testDom('https://chat.qwen.ai/auth', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      qwenAuthComposer: testDom('https://chat.qwen.ai/auth', '<main><div class="chat-input-container"><input type="password"><textarea data-testid="qwen-chat-input" style="height:40px"></textarea></div></main>'),
      qwenAuthParentFormComposer: testDom('https://chat.qwen.ai/auth', '<main><form><input type="password"><div class="chat-input-container"><textarea data-testid="qwen-chat-input" style="height:40px"></textarea></div></form></main>'),
      qwenAboutProse: testDom('https://chat.qwen.ai/about', '<main><div class="prose"><h1>About Qwen</h1><p>Landing copy</p></div></main>'),
      qwenBareInput: testDom('https://chat.qwen.ai/settings', '<main><textarea data-testid="qwen-chat-input" style="height:40px"></textarea></main>'),
      qwenSidebarOnly: testDom('https://chat.qwen.ai/c/1', '<aside><div class="chat-assistant"><div class="response-message-content"><p>Sidebar snippet</p></div></div></aside>'),
      mistralLoginPage: testDom('https://chat.mistral.ai/login', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      mistralAuthComposer: testDom('https://chat.mistral.ai/login', '<main><div class="le-chat-composer"><input type="password"><textarea name="message.text" style="height:40px"></textarea></div></main>'),
      mistralAuthParentFormComposer: testDom('https://chat.mistral.ai/login', '<main><form><input type="password"><div class="le-chat-composer"><textarea name="message.text" style="height:40px"></textarea></div></form></main>'),
      mistralAboutProse: testDom('https://chat.mistral.ai/about', '<main><div class="prose"><h1>About Le Chat</h1><p>Marketing copy</p></div></main>'),
      mistralBareInput: testDom('https://chat.mistral.ai/settings', '<main><textarea name="message.text" style="height:40px"></textarea></main>'),
      mistralSidebarOnly: testDom('https://chat.mistral.ai/chat/1', '<aside><div data-testid="mistral-assistant-message"><div data-testid="text-message-part"><p>Sidebar snippet</p></div></div></aside>'),
      poeLoginPage: testDom('https://poe.com/login', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      poeAuthComposer: testDom('https://poe.com/login', '<main><div class="ChatMessageInputContainer_inputContainer__c1"><input type="password"><textarea class="GrowingTextArea_textArea__a1" style="height:40px"></textarea></div></main>'),
      poeAuthParentFormComposer: testDom('https://poe.com/login', '<main><form><input type="password"><div class="ChatMessageInputContainer_inputContainer__c1"><textarea class="GrowingTextArea_textArea__a1" style="height:40px"></textarea></div></form></main>'),
      poeAboutProse: testDom('https://poe.com/about', '<main><div class="prose"><h1>About Poe</h1><p>Marketing copy</p></div></main>'),
      poeBareInput: testDom('https://poe.com/settings', '<main><textarea class="GrowingTextArea_textArea__a1" style="height:40px"></textarea></main>'),
      poeSidebarOnly: testDom('https://poe.com/chat/1', '<aside><div data-testid="poe-bot-message"><div class="Markdown_markdownContainer__m1"><p>Sidebar snippet</p></div></div></aside>'),
      kimiLoginPage: testDom('https://www.kimi.com/login', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      kimiAuthComposer: testDom('https://www.kimi.com/login', '<main><div class="chat-editor"><input type="password"><div class="chat-input-editor" contenteditable="true" style="height:40px"></div></div></main>'),
      kimiAuthParentFormComposer: testDom('https://www.kimi.com/login', '<main><form><input type="password"><div class="chat-editor"><div class="chat-input-editor" contenteditable="true" style="height:40px"></div></div></form></main>'),
      kimiAboutProse: testDom('https://www.kimi.com/about', '<main><div class="prose"><h1>About Kimi</h1><p>Landing copy</p></div></main>'),
      kimiBareInput: testDom('https://www.kimi.com/settings', '<main><div class="chat-input-editor" contenteditable="true" style="height:40px"></div></main>'),
      kimiSidebarOnly: testDom('https://www.kimi.com/chat/1', '<aside><div class="chat-content-item-assistant"><div class="markdown-container"><p>Sidebar snippet</p></div></div></aside>'),
      copilotLoginPage: testDom('https://copilot.microsoft.com/signin', '<main><form><input type="email"><input type="password"><button>Sign in</button></form></main>'),
      copilotAuthComposer: testDom('https://copilot.microsoft.com/signin', '<main><div class="copilot-composer"><input type="password"><textarea id="userInput" style="height:40px"></textarea></div></main>'),
      copilotAuthParentFormComposer: testDom('https://copilot.microsoft.com/signin', '<main><form><input type="password"><div class="copilot-composer"><textarea id="userInput" style="height:40px"></textarea></div></form></main>'),
      copilotDiscoverOnly: testDom('https://copilot.microsoft.com/discover', '<main><section role="feed" data-testid="copilot-discover-feed"><div data-content="ai-message"><div class="copilot-markdown"><p>Daily card</p></div></div></section></main>'),
      copilotBareInput: testDom('https://copilot.microsoft.com/settings', '<main><textarea id="userInput" style="height:40px"></textarea></main>'),
      copilotSidebarOnly: testDom('https://copilot.microsoft.com/chats/1', '<aside><div data-content="ai-message"><div class="copilot-markdown"><p>Sidebar snippet</p></div></div></aside>'),
      metaAiLoginPage: testDom('https://www.meta.ai/login', '<main><form><input type="email"><input type="password"><button>Log in</button></form></main>'),
      metaAiAuthComposer: testDom('https://www.meta.ai/login', '<main><div class="meta-ai-composer"><input type="password"><div data-testid="meta-ai-input" contenteditable="true" style="height:40px"></div></div></main>'),
      metaAiAuthParentFormComposer: testDom('https://www.meta.ai/login', '<main><form><input type="password"><div class="meta-ai-composer"><div data-testid="meta-ai-input" contenteditable="true" style="height:40px"></div></div></form></main>'),
      metaAiDiscoverOnly: testDom('https://www.meta.ai/discover', '<main><section role="feed" data-testid="meta-ai-discover-feed"><div data-testid="meta-ai-assistant-message"><div class="meta-ai-markdown"><p>Feed card</p></div></div></section></main>'),
      metaAiBareInput: testDom('https://www.meta.ai/settings', '<main><div data-testid="meta-ai-input" contenteditable="true" style="height:40px"></div></main>'),
      metaAiSidebarOnly: testDom('https://www.meta.ai/prompt/1', '<aside><div data-testid="meta-ai-assistant-message"><div class="meta-ai-markdown"><p>Sidebar snippet</p></div></div></aside>'),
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

    // Cross-host mismatch: foreign origins on Gemini DOM must be refused.
    for (const foreignUrl of ['https://chatgpt.com/', 'https://grok.com/chat/1', 'https://chat.qwen.ai/c/1', 'https://chat.mistral.ai/chat/1', 'https://poe.com/chat/1', 'https://www.kimi.com/chat/1', 'https://copilot.microsoft.com/chats/1', 'https://www.meta.ai/prompt/1']) {
      const crossHost = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(crossHost.mounted === false, 'Cross-host origin on Gemini DOM must be refused: ' + foreignUrl);
    }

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

test('Claude adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate } = await openTestPage(t, claudeFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://claude.ai', '/chat/test-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://claude.ai/chat/test-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on claude.ai must be refused');

    for (const foreignUrl of ['https://chat.deepseek.com/a/chat/s/1', 'https://grok.com/chat/1', 'https://chat.qwen.ai/c/1', 'https://chat.mistral.ai/chat/1', 'https://poe.com/chat/1', 'https://www.kimi.com/chat/1', 'https://copilot.microsoft.com/chats/1', 'https://www.meta.ai/prompt/1']) {
      const crossHost = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(crossHost.mounted === false, 'Foreign origin on Claude DOM must be refused: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://claude.ai/chat/test-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Claude mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('claude-composer');
    const editor = document.getElementById('claude-editor');
    const userBubble = document.getElementById('claude-user-1');
    const assistantBody = document.getElementById('claude-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Claude composer wrapper to be tagged');
    check(!editor.dataset.abRole && !editor.querySelector('[data-ab-managed]'), 'Claude ProseMirror editor must stay untouched');
    check(userBubble.dataset.abRole === 'user', 'Expected Claude user message to be tagged');
    check(assistantBody.dataset.abRole === 'assistant' && assistantBody.dataset.abLiveTurn === 'true', 'Expected Claude assistant reply to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Claude user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Claude assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Claude composer role');

    for (const id of ['claude-nav-user', 'claude-nav-md', 'claude-thinking', 'claude-thinking-md', 'claude-nested-md', 'claude-code-widget', 'claude-artifact', 'claude-artifact-md', 'claude-feedback', 'claude-hidden-turn', 'claude-hidden-md', 'claude-dialog-msg', 'claude-dialog-md', 'claude-dialog-composer']) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Claude node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'claude', 'Expected claude persona, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-mode, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status, got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Claude composer mascot');

    editor.textContent = 'Draft Claude prompt';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 't' }));
    check(editor.textContent === 'Draft Claude prompt' && !editor.querySelector('[data-ab-managed]'), 'Claude editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Claude typing FX particles');

    // Inline message edit untags and restores cleanly.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    userBubble.append(editBox);
    await wait(() => !userBubble.dataset.abRole, 'Claude inline edit should untag user bubble');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Claude inline edit should re-tag user bubble');

    // SPA mutation using [data-testid="assistant-message"] and streaming state.
    const thread = document.getElementById('claude-thread');
    const turn2 = document.createElement('div');
    turn2.innerHTML = '<div data-testid="user-message" id="claude-user-2"><p>Second question</p></div>'
      + '<div data-testid="assistant-message" data-is-streaming="true" id="claude-turn-2"><div class="font-claude-message" id="claude-assistant-2"><p>Second Claude reply with detail.</p></div></div>';
    thread.append(turn2);
    await wait(() => document.getElementById('claude-user-2')?.dataset.abRole === 'user'
      && document.getElementById('claude-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('claude-assistant-2')?.dataset.abLiveTurn === 'true'
      && !assistantBody.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Claude SPA streaming turn did not tag or set thinking');

    document.getElementById('claude-turn-2').setAttribute('data-is-streaming', 'false');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing data-is-streaming did not set done');

    const errBanner = document.createElement('div');
    errBanner.dataset.testid = 'error-message';
    errBanner.textContent = 'Rate limited';
    document.getElementById('claude-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Claude error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Claude error banner did not recover');

    const dlg = document.getElementById('claude-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Claude dialog did not quiet composer');
    check(!document.getElementById('claude-dialog-md').dataset.abRole && !document.getElementById('claude-dialog-composer').dataset.abRole, 'Open Claude dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Claude dialog did not restore mascot');

    root.setAttribute('data-mode', 'light');
    await wait(() => root.dataset.abMode === 'light', 'Claude light mode toggle failed');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'paper-journal' });
    check(remounted === true && root.dataset.abSkin === 'paper-journal', 'Claude reapply failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Claude reapply duplicated mascot');

    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Claude destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Claude destroy() left artifacts');
    check(editor.textContent === 'Draft Claude prompt', 'Claude destroy() altered editor');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Claude reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
});

test('DeepSeek adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate } = await openTestPage(t, deepSeekFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://chat.deepseek.com', '/a/chat/s/test-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://chat.deepseek.com/a/chat/s/test-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on chat.deepseek.com must be refused');

    for (const foreignUrl of ['https://claude.ai/chat/1', 'https://grok.com/chat/1', 'https://chat.qwen.ai/c/1', 'https://chat.mistral.ai/chat/1', 'https://poe.com/chat/1', 'https://www.kimi.com/chat/1', 'https://copilot.microsoft.com/chats/1', 'https://www.meta.ai/prompt/1']) {
      const crossHost = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(crossHost.mounted === false, 'Foreign origin on DeepSeek DOM must be refused: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://chat.deepseek.com/a/chat/s/test-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected DeepSeek mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('ds-composer');
    const editor = document.getElementById('chat-input');
    const userBubble = document.getElementById('ds-user-1');
    const assistantMd = document.getElementById('ds-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected DeepSeek composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'DeepSeek #chat-input must never be tagged directly');
    check(userBubble.dataset.abRole === 'user', 'Expected DeepSeek user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected DeepSeek assistant markdown to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 DeepSeek user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 DeepSeek assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 DeepSeek composer role');

    for (const id of ['ds-nav-msg', 'ds-nav-md', 'ds-thinking', 'ds-thinking-md', 'ds-nested-md', 'ds-code-widget', 'ds-feedback', 'ds-hidden-turn', 'ds-hidden-md', 'ds-dialog-msg', 'ds-dialog-md', 'ds-dialog-composer']) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded DeepSeek node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'deepseek', 'Expected deepseek persona, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-ds-dark-theme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status, got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in DeepSeek composer mascot');

    editor.value = 'Draft DeepSeek prompt';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 't' }));
    check(editor.value === 'Draft DeepSeek prompt', 'DeepSeek editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected DeepSeek typing FX particles');

    // Inline message edit inside .ds-message untags and restores cleanly.
    const editBox = document.createElement('textarea');
    editBox.className = 'ds-scroll-area';
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('ds-user-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'DeepSeek inline edit should untag user bubble without adding a composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting DeepSeek inline edit should re-tag user bubble');

    // SPA mutation with explicit role markers and streaming state.
    const thread = document.getElementById('deepseek-thread');
    const user2 = document.createElement('div');
    user2.className = 'ds-message';
    user2.dataset.role = 'user';
    user2.id = 'ds-user-2';
    user2.textContent = 'Explain LSM trees too.';
    const assistant2 = document.createElement('div');
    assistant2.className = 'ds-message';
    assistant2.dataset.role = 'assistant';
    assistant2.setAttribute('aria-busy', 'true');
    assistant2.id = 'ds-assistant-turn-2';
    assistant2.innerHTML = '<div class="ds-markdown" id="ds-assistant-2"><p>LSM trees buffer writes in memory and flush sorted runs.</p></div>';
    thread.append(user2, assistant2);
    await wait(() => user2.dataset.abRole === 'user'
      && document.getElementById('ds-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('ds-assistant-2')?.dataset.abLiveTurn === 'true'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'DeepSeek SPA streaming turn did not tag or set thinking');

    assistant2.removeAttribute('aria-busy');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing DeepSeek aria-busy did not set done');

    const errBanner = document.createElement('div');
    errBanner.className = 'ds-error-message';
    errBanner.textContent = 'Server busy';
    document.getElementById('deepseek-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'DeepSeek error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing DeepSeek error banner did not recover');

    const dlg = document.getElementById('ds-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open DeepSeek dialog did not quiet composer');
    check(!document.getElementById('ds-dialog-md').dataset.abRole && !document.getElementById('ds-dialog-composer').dataset.abRole, 'Open DeepSeek dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing DeepSeek dialog did not restore mascot');

    document.body.setAttribute('data-ds-dark-theme', 'light');
    await wait(() => root.dataset.abMode === 'light', 'DeepSeek light mode toggle failed');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'winter-snow' });
    check(remounted === true && root.dataset.abSkin === 'winter-snow', 'DeepSeek reapply failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'DeepSeek reapply duplicated mascot');

    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'DeepSeek destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'DeepSeek destroy() left artifacts');
    check(editor.value === 'Draft DeepSeek prompt', 'DeepSeek destroy() altered editor');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'DeepSeek reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
});

test('DeepSeek locates its composer by structure when there is no form or stable wrapper class', browserRequired, async t => {
  const { evaluate, errors } = await openTestPage(t, deepSeekFixtureUrl);
  const result = await evaluate(`(() => {
    document.body.innerHTML = '<main><div id="opaque-card">' +
      '<div><textarea id="chat-input" class="ds-scroll-area">Unsent draft</textarea></div>' +
      '<div><button type="button" aria-label="Send">Send</button></div></div></main>';
    const mount = ${buildExtensionMountHelper('https://chat.deepseek.com')}(
      'https://chat.deepseek.com/', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const card = document.getElementById('opaque-card');
    const editor = document.getElementById('chat-input');
    const state = [mount.mounted, card.dataset.abRole, editor.hasAttribute('data-ab-role')];
    window.__AGENT_BUBBLES__.destroy();
    return [...state, editor.value, card.hasAttribute('data-ab-role')];
  })()`);
  assert.deepEqual(result, [true, 'composer', false, 'Unsent draft', false]);
  assert.deepEqual(errors, []);
});

test('Perplexity adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, perplexityFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://www.perplexity.ai', '/search/http3-tail-latency');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://www.perplexity.ai/search/http3-tail-latency',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on www.perplexity.ai must be refused');

    for (const foreignUrl of ['https://chatgpt.com/c/1', 'https://grok.com/chat/1', 'https://chat.qwen.ai/c/1', 'https://chat.mistral.ai/chat/1', 'https://poe.com/chat/1', 'https://www.kimi.com/chat/1', 'https://copilot.microsoft.com/chats/1', 'https://www.meta.ai/prompt/1']) {
      const crossHost = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(crossHost.mounted === false, 'Foreign origin on Perplexity DOM must be refused: ' + foreignUrl);
    }

    const bareHost = ${mountHelper}(
      'https://perplexity.ai/search/http3-tail-latency',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(bareHost.mounted === false, 'Bare perplexity.ai without www must be refused');

    const mount = ${mountHelper}(
      'https://www.perplexity.ai/search/http3-tail-latency',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Perplexity mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('pplx-composer');
    const editor = document.getElementById('ask-input');
    const userBubble = document.getElementById('pplx-user-1');
    const assistantProse = document.getElementById('pplx-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Perplexity composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Perplexity #ask-input must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Perplexity editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Perplexity user query to be tagged');
    check(assistantProse.dataset.abRole === 'assistant' && assistantProse.dataset.abLiveTurn === 'true', 'Expected Perplexity answer prose to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Perplexity user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Perplexity assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Perplexity composer role');

    for (const id of [
      'pplx-nav-query', 'pplx-nav-answer', 'pplx-nav-prose',
      'pplx-sources', 'pplx-sources-prose', 'pplx-steps', 'pplx-steps-prose',
      'pplx-nested-prose', 'pplx-code-widget', 'pplx-feedback',
      'pplx-related', 'pplx-related-prose',
      'pplx-hidden-answer', 'pplx-hidden-prose',
      'pplx-dialog-answer', 'pplx-dialog-prose', 'pplx-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Perplexity node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'gemini', 'Expected default gemini persona fallback for Sonar, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-color-scheme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status, got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Perplexity composer mascot');

    editor.value = 'What about QUIC connection migration?';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: '?' }));
    check(editor.value === 'What about QUIC connection migration?', 'Perplexity editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Perplexity typing FX particles');

    // Inline query edit untags user query without spawning a second composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('pplx-query-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Perplexity inline edit should untag query without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Perplexity inline edit should re-tag query');

    // SPA mutation: follow-up turn with Claude model label and streaming state.
    const thread = document.getElementById('pplx-thread');
    const turn2 = document.createElement('article');
    turn2.dataset.testid = 'thread-turn-2';
    turn2.innerHTML = '<div data-testid="user-query" id="pplx-query-turn-2"><span data-testid="query-text" id="pplx-user-2">How does QUIC connection migration work?</span></div>'
      + '<div data-testid="answer-section" data-model="claude-3-7-sonnet" data-is-streaming="true" id="pplx-answer-2">'
      + '<div data-testid="answer-prose" class="prose" id="pplx-assistant-2"><p>QUIC identifies connections by a Connection ID independent of IP and port, so clients survive Wi-Fi to cellular switches smoothly.</p></div>'
      + '</div>';
    thread.append(turn2);
    await wait(() => document.getElementById('pplx-user-2')?.dataset.abRole === 'user'
      && document.getElementById('pplx-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('pplx-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('pplx-assistant-2')?.dataset.abTurnPersona === 'claude'
      && !assistantProse.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Perplexity SPA streaming turn did not tag, route persona, or set thinking');

    document.getElementById('pplx-answer-2').setAttribute('data-is-streaming', 'false');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing Perplexity data-is-streaming did not set done');

    // Stop button triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.dataset.testid = 'stop-generating-button';
    stopBtn.setAttribute('aria-label', 'Stop generating');
    stopBtn.textContent = 'Stop';
    document.querySelector('#pplx-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Perplexity stop button did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Perplexity stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.dataset.testid = 'answer-error';
    errBanner.textContent = 'Rate limit exceeded';
    document.getElementById('pplx-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Perplexity error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Perplexity error banner did not recover');

    // Open dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('pplx-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Perplexity dialog did not quiet composer');
    check(!document.getElementById('pplx-dialog-prose').dataset.abRole && !document.getElementById('pplx-dialog-composer').dataset.abRole, 'Open Perplexity dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Perplexity dialog did not restore mascot');

    // Theme mode toggle: dark -> light, and explicit mode override.
    root.setAttribute('data-color-scheme', 'light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Perplexity light color-scheme toggle');

    const forcedDark = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'cyber-neon', mode: 'dark' });
    check(forcedDark === true && root.dataset.abSkin === 'cyber-neon' && root.dataset.abMode === 'dark', 'Perplexity explicit dark mode override failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Perplexity reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Perplexity destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Perplexity destroy() left artifacts');
    check(editor.value === 'What about QUIC connection migration?', 'Perplexity destroy() altered editor value');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Perplexity reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

test('Perplexity locates Lexical contenteditable composer safely without touching editor DOM', browserRequired, async t => {
  const { evaluate, errors } = await openTestPage(t, perplexityFixtureUrl);
  const result = await evaluate(`(() => {
    document.body.innerHTML = '<main><div id="lexical-card">' +
      '<div id="ask-input" data-lexical-editor="true" contenteditable="true" style="min-height:36px">Draft lexical query</div>' +
      '<div><button type="button" aria-label="Submit">Ask</button></div></div></main>';
    const mount = ${buildExtensionMountHelper('https://www.perplexity.ai')}(
      'https://www.perplexity.ai/', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const card = document.getElementById('lexical-card');
    const editor = document.getElementById('ask-input');
    const state = [
      mount.mounted,
      card.dataset.abRole,
      editor.hasAttribute('data-ab-role'),
      Boolean(editor.querySelector('[data-ab-managed]')),
    ];
    window.__AGENT_BUBBLES__.destroy();
    return [...state, editor.textContent, card.hasAttribute('data-ab-role')];
  })()`);
  assert.deepEqual(result, [true, 'composer', false, false, 'Draft lexical query', false]);
  assert.deepEqual(errors, []);
});

test('Grok adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, grokFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://grok.com', '/chat/demo-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://grok.com/chat/demo-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on grok.com must be refused');

    for (const foreignUrl of [
      'https://chatgpt.com/c/1',
      'https://gemini.google.com/app/1',
      'https://claude.ai/chat/1',
      'https://chat.deepseek.com/a/chat/s/1',
      'https://www.perplexity.ai/search/1',
      'https://chat.qwen.ai/c/1',
      'https://chat.mistral.ai/chat/1',
      'https://poe.com/chat/1',
      'https://www.kimi.com/chat/1',
      'https://copilot.microsoft.com/chats/1',
      'https://www.meta.ai/prompt/1',
      'https://www.grok.com/chat/demo-1',
      'https://grok.com:8443/chat/demo-1',
      'https://grok.com.evil.com/chat/demo-1',
    ]) {
      const foreign = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(foreign.mounted === false, 'Origin must be refused on Grok DOM: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://grok.com/chat/demo-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Grok mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('grok-composer');
    const editor = document.getElementById('grok-editor');
    const userBubble = document.getElementById('grok-user-1');
    const assistantMd = document.getElementById('grok-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Grok composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Grok textarea must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Grok editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Grok user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected Grok assistant markdown to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Grok user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Grok assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Grok composer role');

    for (const id of [
      'grok-nav-user', 'grok-nav-assistant', 'grok-nav-md',
      'grok-thinking', 'grok-thinking-md', 'grok-sources', 'grok-sources-md',
      'grok-nested-md', 'grok-code-widget', 'grok-feedback',
      'grok-hidden-md', 'grok-dialog-msg', 'grok-dialog-md', 'grok-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Grok node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'gemini', 'Expected fallback gemini persona without grok binding, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from html.dark, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Grok composer mascot');

    // Enabling grok modelBinding resolves the native Grok persona and chibi portrait.
    const withGrokPersona = mount.mountWith({
      ...${JSON.stringify(testRecipe)},
      mascot: { ...${JSON.stringify(testRecipe.mascot)}, modelBindings: ['grok'] },
    });
    check(withGrokPersona === true && root.dataset.abPersona === 'grok', 'Expected grok persona with modelBindings, got ' + root.dataset.abPersona);
    const grokMascot = composer.querySelector(':scope > [data-ab-slot="mascot"]');
    check(grokMascot?.getAttribute('data-ab-character') === 'grok', 'Expected grok character badge');
    check(grokMascot?.querySelector('img')?.src.startsWith('data:image/svg+xml'), 'Expected built-in Grok SVG chibi portrait');

    // Typing safety: editor text untouched, typing FX fires cleanly.
    editor.value = 'Compare speculative decoding with Medusa heads';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 's' }));
    check(editor.value === 'Compare speculative decoding with Medusa heads', 'Grok editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Grok typing FX particles');

    // Inline message edit inside user turn untags user bubble without adding a composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('response-user-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Grok inline edit should untag user bubble without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Grok inline edit should re-tag user bubble');

    // SPA mutation: structural user bubble + streaming assistant turn.
    const thread = document.getElementById('grok-thread');
    const user2 = document.createElement('div');
    user2.id = 'response-user-2';
    user2.className = 'items-end';
    user2.innerHTML = '<div class="message-bubble" id="grok-user-2">What acceptance rate is typical?</div>';
    const assistant2 = document.createElement('div');
    assistant2.id = 'response-assistant-2';
    assistant2.className = 'items-start';
    assistant2.setAttribute('data-is-streaming', 'true');
    assistant2.setAttribute('data-grok-model', 'grok-3-mini');
    assistant2.innerHTML = '<div class="message-bubble"><div class="response-content-markdown" id="grok-assistant-2"><p>Acceptance rates typically range from 65% to 85% depending on domain alignment between draft and target models.</p></div></div>';
    thread.append(user2, assistant2);
    await wait(() => document.getElementById('grok-user-2')?.dataset.abRole === 'user'
      && document.getElementById('grok-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('grok-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('grok-assistant-2')?.dataset.abTurnPersona === 'grok'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Grok SPA streaming turn did not tag, route persona, or set thinking');

    assistant2.setAttribute('data-is-streaming', 'false');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing Grok data-is-streaming did not set done');

    // Stop button triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.setAttribute('aria-label', 'Stop model response');
    stopBtn.textContent = 'Stop';
    document.querySelector('#grok-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Grok stop button did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Grok stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.className = 'grok-error';
    errBanner.textContent = 'Rate limit reached';
    document.getElementById('grok-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Grok error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Grok error banner did not recover');

    // Open dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('grok-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Grok dialog did not quiet composer');
    check(!document.getElementById('grok-dialog-md').dataset.abRole && !document.getElementById('grok-dialog-composer').dataset.abRole, 'Open Grok dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Grok dialog did not restore mascot');

    // Theme mode toggle: html.dark -> html.light, and explicit mode override.
    root.classList.remove('dark');
    root.classList.add('light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Grok light class toggle');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'cyber-neon', mode: 'dark' });
    check(remounted === true && root.dataset.abSkin === 'cyber-neon' && root.dataset.abMode === 'dark', 'Grok reapply with explicit dark mode failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Grok reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Grok destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Grok destroy() left artifacts');
    check(editor.value === 'Compare speculative decoding with Medusa heads', 'Grok destroy() altered editor value');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Grok reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

test('Grok locates TipTap contenteditable composer safely without touching editor DOM or colliding with Claude', browserRequired, async t => {
  const { evaluate, errors } = await openTestPage(t, grokFixtureUrl);
  const result = await evaluate(`(() => {
    document.body.innerHTML = '<main><form><div class="query-bar" id="tiptap-bar">' +
      '<div class="tiptap ProseMirror" contenteditable="true" aria-label="Ask Grok anything" id="grok-tiptap" style="min-height:36px"><p>Draft TipTap prompt</p></div>' +
      '<div><button type="submit" aria-label="Submit">Send</button></div></div></form></main>';
    const claudeAttempt = ${buildExtensionMountHelper('https://claude.ai')}(
      'https://claude.ai/chat/1', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const mount = ${buildExtensionMountHelper('https://grok.com')}(
      'https://grok.com/', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const bar = document.getElementById('tiptap-bar');
    const editor = document.getElementById('grok-tiptap');
    const state = [
      claudeAttempt.mounted,
      mount.mounted,
      bar.dataset.abRole,
      editor.hasAttribute('data-ab-role'),
      Boolean(editor.querySelector('[data-ab-managed]')),
    ];
    window.__AGENT_BUBBLES__.destroy();
    return [...state, editor.textContent, bar.hasAttribute('data-ab-role')];
  })()`);
  assert.deepEqual(result, [false, true, 'composer', false, false, 'Draft TipTap prompt', false]);
  assert.deepEqual(errors, []);
});

test('Qwen adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, qwenFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://chat.qwen.ai', '/c/demo-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://chat.qwen.ai/c/demo-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on chat.qwen.ai must be refused');

    for (const foreignUrl of [
      'https://chatgpt.com/c/1',
      'https://gemini.google.com/app/1',
      'https://claude.ai/chat/1',
      'https://chat.deepseek.com/a/chat/s/1',
      'https://www.perplexity.ai/search/1',
      'https://grok.com/chat/1',
      'https://chat.mistral.ai/chat/1',
      'https://poe.com/chat/1',
      'https://www.kimi.com/chat/1',
      'https://copilot.microsoft.com/chats/1',
      'https://www.meta.ai/prompt/1',
      'https://qwen.ai/c/demo-1',
      'https://chat.qwen.ai:8443/c/demo-1',
      'https://chat.qwen.ai.evil.com/c/demo-1',
    ]) {
      const foreign = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(foreign.mounted === false, 'Origin must be refused on Qwen DOM: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://chat.qwen.ai/c/demo-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Qwen mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('qwen-composer');
    const editor = document.getElementById('qwen-chat-input');
    const userBubble = document.getElementById('qwen-user-1');
    const assistantMd = document.getElementById('qwen-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Qwen composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Qwen textarea must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Qwen editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Qwen user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected Qwen assistant markdown to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Qwen user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Qwen assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Qwen composer role');

    for (const id of [
      'qwen-nav-user', 'qwen-nav-assistant', 'qwen-nav-md',
      'qwen-thinking', 'qwen-thinking-md', 'qwen-sources', 'qwen-sources-md',
      'qwen-nested-md', 'qwen-code-widget', 'qwen-feedback',
      'qwen-hidden-turn', 'qwen-hidden-md',
      'qwen-dialog-msg', 'qwen-dialog-md', 'qwen-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Qwen node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'gemini', 'Expected fallback gemini persona without qwen binding, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-theme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Qwen composer mascot');

    // Enabling qwen modelBinding resolves the native Qwen persona and chibi portrait.
    const withQwenPersona = mount.mountWith({
      ...${JSON.stringify(testRecipe)},
      mascot: { ...${JSON.stringify(testRecipe.mascot)}, modelBindings: ['qwen'] },
    });
    check(withQwenPersona === true && root.dataset.abPersona === 'qwen', 'Expected qwen persona with modelBindings, got ' + root.dataset.abPersona);
    const qwenMascot = composer.querySelector(':scope > [data-ab-slot="mascot"]');
    check(qwenMascot?.getAttribute('data-ab-character') === 'qwen', 'Expected qwen character badge');
    check(qwenMascot?.querySelector('img')?.src.startsWith('data:image/svg+xml'), 'Expected built-in Qwen SVG chibi portrait');

    // Typing safety: editor text untouched, typing FX fires cleanly.
    editor.value = '帮我对比 Qwen3 的混合思考模式';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: '式' }));
    check(editor.value === '帮我对比 Qwen3 的混合思考模式', 'Qwen editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Qwen typing FX particles');

    // Inline message edit inside user turn untags user bubble without adding a composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('qwen-user-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Qwen inline edit should untag user bubble without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Qwen inline edit should re-tag user bubble');

    // SPA mutation: follow-up turn with QwQ reasoning model and streaming state.
    const thread = document.getElementById('qwen-thread');
    const user2 = document.createElement('div');
    user2.className = 'chat-user';
    user2.innerHTML = '<div class="user-message-content" id="qwen-user-2">How does hybrid thinking mode switch dynamically?</div>';
    const assistant2 = document.createElement('div');
    assistant2.className = 'chat-assistant';
    assistant2.setAttribute('aria-busy', 'true');
    assistant2.setAttribute('data-qwen-model', 'qwq-32b');
    assistant2.id = 'qwen-assistant-turn-2';
    assistant2.innerHTML = '<div class="response-message-content" id="qwen-assistant-2"><p>Qwen3 toggles between fast non-thinking replies and deep chain-of-thought reasoning via a prompt-level thinking budget.</p></div>';
    thread.append(user2, assistant2);
    await wait(() => document.getElementById('qwen-user-2')?.dataset.abRole === 'user'
      && document.getElementById('qwen-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('qwen-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('qwen-assistant-2')?.dataset.abTurnPersona === 'qwen'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Qwen SPA streaming turn did not tag, route persona, or set thinking');

    assistant2.removeAttribute('aria-busy');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing Qwen aria-busy did not set done');

    // Chinese stop button triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.setAttribute('aria-label', '停止生成');
    stopBtn.textContent = '停止';
    document.querySelector('#qwen-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Qwen stop button did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Qwen stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.className = 'qwen-error';
    errBanner.textContent = 'Service temporarily unavailable';
    document.getElementById('qwen-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Qwen error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Qwen error banner did not recover');

    // Open settings dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('qwen-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Qwen dialog did not quiet composer');
    check(!document.getElementById('qwen-dialog-md').dataset.abRole && !document.getElementById('qwen-dialog-composer').dataset.abRole, 'Open Qwen dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Qwen dialog did not restore mascot');

    // Theme mode toggle: data-theme dark -> light, and explicit mode override.
    root.setAttribute('data-theme', 'light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Qwen light data-theme toggle');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'paper-journal', mode: 'dark' });
    check(remounted === true && root.dataset.abSkin === 'paper-journal' && root.dataset.abMode === 'dark', 'Qwen reapply with explicit dark mode failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Qwen reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Qwen destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Qwen destroy() left artifacts');
    check(editor.value === '帮我对比 Qwen3 的混合思考模式', 'Qwen destroy() altered editor value');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Qwen reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

test('Qwen locates contenteditable and #chat-input composers safely without colliding with DeepSeek', browserRequired, async t => {
  const { evaluate, errors } = await openTestPage(t, qwenFixtureUrl);
  const result = await evaluate(`(() => {
    document.body.innerHTML = '<main><div class="qwen-chat-input" id="qwen-ce-card">' +
      '<div id="chat-input" contenteditable="true" aria-label="Message Qwen" style="min-height:36px">Draft Qwen contenteditable</div>' +
      '<div><button type="button" aria-label="Send">Send</button></div></div></main>';
    const deepSeekAttempt = ${buildExtensionMountHelper('https://chat.deepseek.com')}(
      'https://chat.deepseek.com/a/chat/s/1', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const mount = ${buildExtensionMountHelper('https://chat.qwen.ai')}(
      'https://chat.qwen.ai/', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const card = document.getElementById('qwen-ce-card');
    const editor = document.getElementById('chat-input');
    const state = [
      deepSeekAttempt.mounted,
      mount.mounted,
      card.dataset.abRole,
      editor.hasAttribute('data-ab-role'),
      Boolean(editor.querySelector('[data-ab-managed]')),
    ];
    window.__AGENT_BUBBLES__.destroy();
    return [...state, editor.textContent, card.hasAttribute('data-ab-role')];
  })()`);
  assert.deepEqual(result, [false, true, 'composer', false, false, 'Draft Qwen contenteditable', false]);
  assert.deepEqual(errors, []);
});

test('Mistral Le Chat adapter tags wrappers safely, reacts to SPA mutations, preserves typing, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, mistralFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://chat.mistral.ai', '/chat/demo-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://chat.mistral.ai/chat/demo-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on chat.mistral.ai must be refused');

    for (const foreignUrl of [
      'https://chatgpt.com/c/1',
      'https://gemini.google.com/app/1',
      'https://claude.ai/chat/1',
      'https://chat.deepseek.com/a/chat/s/1',
      'https://www.perplexity.ai/search/1',
      'https://grok.com/chat/1',
      'https://chat.qwen.ai/c/1',
      'https://poe.com/chat/1',
      'https://www.kimi.com/chat/1',
      'https://copilot.microsoft.com/chats/1',
      'https://www.meta.ai/prompt/1',
      'https://mistral.ai/chat/demo-1',
      'https://chat.mistral.ai:8443/chat/demo-1',
      'https://chat.mistral.ai.evil.com/chat/demo-1',
    ]) {
      const foreign = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(foreign.mounted === false, 'Origin must be refused on Mistral DOM: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://chat.mistral.ai/chat/demo-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Mistral mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('mistral-composer');
    const editor = document.getElementById('mistral-editor');
    const userBubble = document.getElementById('mistral-user-1');
    const assistantMd = document.getElementById('mistral-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Mistral composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Mistral textarea must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Mistral editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Mistral user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected Mistral assistant markdown to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Mistral user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Mistral assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Mistral composer role');

    for (const id of [
      'mistral-nav-user', 'mistral-nav-assistant', 'mistral-nav-md',
      'mistral-thinking', 'mistral-thinking-md', 'mistral-sources', 'mistral-sources-md',
      'mistral-nested-md', 'mistral-code-widget', 'mistral-feedback',
      'mistral-hidden-turn', 'mistral-hidden-md',
      'mistral-dialog-msg', 'mistral-dialog-md', 'mistral-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Mistral node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'gemini', 'Expected fallback gemini persona without mistral binding, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from html.dark, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Mistral composer mascot');

    // Custom Mistral modelBinding resolves the mistral persona cleanly.
    const withMistralPersona = mount.mountWith({
      ...${JSON.stringify(testRecipe)},
      mascot: {
        ...${JSON.stringify(testRecipe.mascot)},
        modelBindings: [{ id: 'mistral', name: 'Mistral', match: ['mistral', 'le chat', 'codestral'] }],
      },
    });
    check(withMistralPersona === true && root.dataset.abPersona === 'mistral', 'Expected mistral persona with custom modelBinding, got ' + root.dataset.abPersona);

    // Typing safety: editor text untouched, typing FX fires cleanly.
    editor.value = 'Compare Mistral Large and Codestral';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'l' }));
    check(editor.value === 'Compare Mistral Large and Codestral', 'Mistral editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Mistral typing FX particles');

    // Inline message edit inside user turn untags user bubble without adding a composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('mistral-user-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Mistral inline edit should untag user bubble without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Mistral inline edit should re-tag user bubble');

    // SPA mutation: follow-up turn with Codestral model label and streaming state.
    const thread = document.getElementById('mistral-thread');
    const turn2 = document.createElement('article');
    turn2.dataset.testid = 'mistral-turn-3';
    turn2.innerHTML = '<div data-testid="mistral-user-message" id="mistral-user-turn-2"><div class="mistral-user-bubble" id="mistral-user-2">How does Codestral handle fill-in-the-middle?</div></div>'
      + '<div data-testid="mistral-assistant-message" data-mistral-model="codestral-latest" data-is-streaming="true" id="mistral-assistant-turn-2">'
      + '<div data-message-part-type="answer"><div data-testid="text-message-part" class="mistral-markdown" id="mistral-assistant-2"><p>Codestral uses prefix and suffix sentinel tokens so the model predicts only the missing middle span cleanly.</p></div></div>'
      + '</div>';
    thread.append(turn2);
    await wait(() => document.getElementById('mistral-user-2')?.dataset.abRole === 'user'
      && document.getElementById('mistral-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('mistral-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('mistral-assistant-2')?.dataset.abTurnPersona === 'mistral'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Mistral SPA streaming turn did not tag, route persona, or set thinking');

    document.getElementById('mistral-assistant-turn-2').setAttribute('data-is-streaming', 'false');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing Mistral data-is-streaming did not set done');

    // Stop button triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.setAttribute('aria-label', 'Arrêter la génération');
    stopBtn.textContent = 'Stop';
    document.querySelector('#mistral-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Mistral stop button did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Mistral stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.className = 'mistral-error';
    errBanner.textContent = 'Request failed';
    document.getElementById('mistral-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Mistral error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Mistral error banner did not recover');

    // Open dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('mistral-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Mistral dialog did not quiet composer');
    check(!document.getElementById('mistral-dialog-md').dataset.abRole && !document.getElementById('mistral-dialog-composer').dataset.abRole, 'Open Mistral dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Mistral dialog did not restore mascot');

    // Theme mode toggle: html.dark -> html.light, and explicit mode override.
    root.classList.remove('dark');
    root.classList.add('light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Mistral light class toggle');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'cyber-neon', mode: 'dark' });
    check(remounted === true && root.dataset.abSkin === 'cyber-neon' && root.dataset.abMode === 'dark', 'Mistral reapply with explicit dark mode failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Mistral reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Mistral destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Mistral destroy() left artifacts');
    check(editor.value === 'Compare Mistral Large and Codestral', 'Mistral destroy() altered editor value');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Mistral reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

test('Mistral Le Chat handles ProseMirror composer and data-message-author-role safely without colliding with Claude', browserRequired, async t => {
  const { evaluate, errors } = await openTestPage(t, mistralFixtureUrl);
  const result = await evaluate(`(() => {
    document.body.innerHTML = '<main>' +
      '<div data-message-author-role="user" id="lechat-u"><div data-testid="text-message-part" id="lechat-u-part">Bonjour</div></div>' +
      '<div data-message-author-role="assistant" id="lechat-a"><div data-message-part-type="answer"><div data-testid="text-message-part" id="lechat-a-part"><p>Bonjour! Comment puis-je vous aider?</p></div></div></div>' +
      '<form><div class="le-chat-composer" id="lechat-pm-bar">' +
      '<div class="ProseMirror" contenteditable="true" aria-label="Ask Le Chat" id="lechat-pm" style="min-height:36px"><p>Draft Le Chat prompt</p></div>' +
      '<div><button type="submit" aria-label="Send">Send</button></div></div></form></main>';
    const claudeAttempt = ${buildExtensionMountHelper('https://claude.ai')}(
      'https://claude.ai/chat/1', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const mount = ${buildExtensionMountHelper('https://chat.mistral.ai')}(
      'https://chat.mistral.ai/chat/1', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const bar = document.getElementById('lechat-pm-bar');
    const editor = document.getElementById('lechat-pm');
    const userPart = document.getElementById('lechat-u-part');
    const assistantPart = document.getElementById('lechat-a-part');
    const state = [
      claudeAttempt.mounted,
      mount.mounted,
      bar.dataset.abRole,
      userPart.dataset.abRole,
      assistantPart.dataset.abRole,
      editor.hasAttribute('data-ab-role'),
      Boolean(editor.querySelector('[data-ab-managed]')),
    ];
    window.__AGENT_BUBBLES__.destroy();
    return [...state, editor.textContent, bar.hasAttribute('data-ab-role')];
  })()`);
  assert.deepEqual(result, [false, true, 'composer', 'user', 'assistant', false, false, 'Draft Le Chat prompt', false]);
  assert.deepEqual(errors, []);
});

test('Poe adapter tags wrappers safely, routes multi-bot personas, reacts to SPA mutations, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, poeFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://poe.com', '/chat/demo-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://poe.com/chat/demo-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on poe.com must be refused');

    for (const foreignUrl of [
      'https://chatgpt.com/c/1',
      'https://gemini.google.com/app/1',
      'https://claude.ai/chat/1',
      'https://chat.deepseek.com/a/chat/s/1',
      'https://www.perplexity.ai/search/1',
      'https://grok.com/chat/1',
      'https://chat.qwen.ai/c/1',
      'https://chat.mistral.ai/chat/1',
      'https://www.kimi.com/chat/1',
      'https://copilot.microsoft.com/chats/1',
      'https://www.meta.ai/prompt/1',
      'https://www.poe.com/chat/demo-1',
      'https://poe.com:8443/chat/demo-1',
      'https://poe.com.evil.com/chat/demo-1',
    ]) {
      const foreign = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(foreign.mounted === false, 'Origin must be refused on Poe DOM: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://poe.com/chat/demo-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Poe mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('poe-composer');
    const editor = document.getElementById('poe-editor');
    const userBubble = document.getElementById('poe-user-1');
    const assistantMd = document.getElementById('poe-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Poe composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Poe textarea must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Poe editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Poe human message bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected Poe bot markdown to be tagged and live');
    check(assistantMd.dataset.abTurnPersona === 'claude', 'Expected Claude turn persona on Poe Claude bot, got ' + assistantMd.dataset.abTurnPersona);
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Poe user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Poe assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Poe composer role');

    for (const id of [
      'poe-nav-user', 'poe-nav-bot', 'poe-nav-md',
      'poe-thinking', 'poe-thinking-md', 'poe-sources', 'poe-sources-md',
      'poe-nested-md', 'poe-code-widget', 'poe-feedback',
      'poe-suggested', 'poe-suggested-md',
      'poe-hidden-turn', 'poe-hidden-md',
      'poe-dialog-msg', 'poe-dialog-md', 'poe-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Poe node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'claude', 'Expected claude persona from Poe bot header, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-theme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Poe composer mascot');

    // Typing safety: editor text untouched, typing FX fires cleanly.
    editor.value = 'Ask @GPT-4o to compare Raft snapshots';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 's' }));
    check(editor.value === 'Ask @GPT-4o to compare Raft snapshots', 'Poe editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Poe typing FX particles');

    // Inline message edit inside user turn untags user bubble without adding a composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('poe-user-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Poe inline edit should untag user bubble without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Poe inline edit should re-tag user bubble');

    // SPA mutation: @GPT-4o multi-bot turn with data-complete="false" streaming state.
    const thread = document.getElementById('poe-thread');
    const user2 = document.createElement('div');
    user2.className = 'ChatMessage_chatMessage__row3';
    user2.dataset.testid = 'poe-user-message';
    user2.innerHTML = '<div class="Message_humanMessageBubble__h1" id="poe-user-2">How does Raft log compaction work?</div>';
    const bot2 = document.createElement('div');
    bot2.className = 'ChatMessage_chatMessage__row4';
    bot2.dataset.testid = 'poe-bot-message';
    bot2.setAttribute('data-complete', 'false');
    bot2.id = 'poe-bot-turn-2';
    bot2.innerHTML = '<div class="ChatMessage_botName__b2">GPT-4o</div>'
      + '<div class="Message_botMessageBubble__b2"><div class="Markdown_markdownContainer__m2" id="poe-assistant-2"><p>Raft periodically snapshots committed state machine state so older log entries can be discarded safely.</p></div></div>';
    thread.append(user2, bot2);
    await wait(() => document.getElementById('poe-user-2')?.dataset.abRole === 'user'
      && document.getElementById('poe-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('poe-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('poe-assistant-2')?.dataset.abTurnPersona === 'chatgpt'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Poe SPA streaming turn did not tag, route GPT-4o persona, or set thinking');

    bot2.setAttribute('data-complete', 'true');
    await wait(() => root.dataset.abStatus === 'done', 'Setting Poe data-complete="true" did not set done');

    // ChatStopMessageButton triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'ChatStopMessageButton_button__s1';
    stopBtn.textContent = 'Stop';
    document.querySelector('#poe-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Poe ChatStopMessageButton did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Poe stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.className = 'ChatMessageError_error__e1';
    errBanner.textContent = 'Bot temporarily unavailable';
    document.getElementById('poe-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Poe error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Poe error banner did not recover');

    // Open dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('poe-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Poe dialog did not quiet composer');
    check(!document.getElementById('poe-dialog-md').dataset.abRole && !document.getElementById('poe-dialog-composer').dataset.abRole, 'Open Poe dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Poe dialog did not restore mascot');

    // Theme mode toggle: data-theme dark -> light, and explicit mode override.
    root.setAttribute('data-theme', 'light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Poe light data-theme toggle');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'winter-snow', mode: 'dark' });
    check(remounted === true && root.dataset.abSkin === 'winter-snow' && root.dataset.abMode === 'dark', 'Poe reapply with explicit dark mode failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Poe reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Poe destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Poe destroy() left artifacts');
    check(editor.value === 'Ask @GPT-4o to compare Raft snapshots', 'Poe destroy() altered editor value');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Poe reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

test('Kimi adapter tags Lexical composer & wrappers safely without colliding with Perplexity, resolves Kimi chibi portrait, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, kimiFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://www.kimi.com', '/chat/demo-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://www.kimi.com/chat/demo-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on www.kimi.com must be refused');

    for (const foreignUrl of [
      'https://chatgpt.com/c/1',
      'https://gemini.google.com/app/1',
      'https://claude.ai/chat/1',
      'https://chat.deepseek.com/a/chat/s/1',
      'https://www.perplexity.ai/search/1',
      'https://grok.com/chat/1',
      'https://chat.qwen.ai/c/1',
      'https://chat.mistral.ai/chat/1',
      'https://poe.com/chat/1',
      'https://copilot.microsoft.com/chats/1',
      'https://www.meta.ai/prompt/1',
      'https://kimi.com/chat/demo-1',
      'https://www.kimi.com:8443/chat/demo-1',
      'https://www.kimi.com.evil.com/chat/demo-1',
    ]) {
      const foreign = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(foreign.mounted === false, 'Origin must be refused on Kimi DOM: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://www.kimi.com/chat/demo-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Kimi mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('kimi-composer');
    const editor = document.getElementById('kimi-chat-input');
    const userBubble = document.getElementById('kimi-user-1');
    const assistantMd = document.getElementById('kimi-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Kimi composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Kimi Lexical editor must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Kimi Lexical editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Kimi user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected Kimi assistant markdown to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Kimi user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Kimi assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Kimi composer role');

    for (const id of [
      'kimi-nav-user', 'kimi-nav-assistant', 'kimi-nav-md',
      'kimi-thinking', 'kimi-thinking-md', 'kimi-sources', 'kimi-sources-md',
      'kimi-nested-md', 'kimi-code-widget', 'kimi-feedback',
      'kimi-hidden-turn', 'kimi-hidden-md',
      'kimi-dialog-msg', 'kimi-dialog-md', 'kimi-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Kimi node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'gemini', 'Expected fallback gemini persona without kimi binding, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-color-scheme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Kimi composer mascot');

    // Enabling kimi modelBinding resolves the native Kimi persona and SVG chibi portrait.
    const withKimiPersona = mount.mountWith({
      ...${JSON.stringify(testRecipe)},
      mascot: { ...${JSON.stringify(testRecipe.mascot)}, modelBindings: ['kimi'] },
    });
    check(withKimiPersona === true && root.dataset.abPersona === 'kimi', 'Expected kimi persona with modelBindings, got ' + root.dataset.abPersona);
    const kimiMascot = composer.querySelector(':scope > [data-ab-slot="mascot"]');
    check(kimiMascot?.getAttribute('data-ab-character') === 'kimi', 'Expected kimi character badge');
    check(kimiMascot?.querySelector('img')?.src.startsWith('data:image/svg+xml'), 'Expected built-in Kimi SVG chibi portrait');

    // Typing safety in contenteditable Lexical editor.
    editor.textContent = '总结一下 Kimi K2 的长上下文优势';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: '势' }));
    check(editor.textContent === '总结一下 Kimi K2 的长上下文优势', 'Kimi editor disrupted during typing');
    check(!editor.querySelector('[data-ab-managed]'), 'Typing injected managed nodes inside Kimi editor');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Kimi typing FX particles');

    // Inline message edit inside user turn untags user bubble without adding a composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('kimi-user-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Kimi inline edit should untag user bubble without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Kimi inline edit should re-tag user bubble');

    // SPA mutation: follow-up turn with Moonshot model and streaming state.
    const thread = document.getElementById('kimi-thread');
    const user2 = document.createElement('div');
    user2.className = 'chat-content-item-user';
    user2.innerHTML = '<div class="user-content" id="kimi-user-2">How big is the Kimi K2 context window?</div>';
    const assistant2 = document.createElement('div');
    assistant2.className = 'chat-content-item-assistant';
    assistant2.setAttribute('aria-busy', 'true');
    assistant2.setAttribute('data-kimi-model', 'moonshot-v1-128k');
    assistant2.id = 'kimi-assistant-turn-2';
    assistant2.innerHTML = '<div class="markdown-container" id="kimi-assistant-2"><p>Kimi supports long-context reasoning across hundreds of thousands of tokens for papers, codebases, and multi-file analysis.</p></div>';
    thread.append(user2, assistant2);
    await wait(() => document.getElementById('kimi-user-2')?.dataset.abRole === 'user'
      && document.getElementById('kimi-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('kimi-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('kimi-assistant-2')?.dataset.abTurnPersona === 'kimi'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Kimi SPA streaming turn did not tag, route persona, or set thinking');

    assistant2.removeAttribute('aria-busy');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing Kimi aria-busy did not set done');

    // Chinese stop button triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.setAttribute('aria-label', '停止生成');
    stopBtn.textContent = '停止';
    document.querySelector('#kimi-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Kimi stop button did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Kimi stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.className = 'kimi-error';
    errBanner.textContent = 'Network timeout';
    document.getElementById('kimi-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Kimi error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Kimi error banner did not recover');

    // Open dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('kimi-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Kimi dialog did not quiet composer');
    check(!document.getElementById('kimi-dialog-md').dataset.abRole && !document.getElementById('kimi-dialog-composer').dataset.abRole, 'Open Kimi dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Kimi dialog did not restore mascot');

    // Theme mode toggle: data-color-scheme dark -> light, and explicit mode override.
    root.setAttribute('data-color-scheme', 'light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Kimi light data-color-scheme toggle');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'paper-journal', mode: 'dark' });
    check(remounted === true && root.dataset.abSkin === 'paper-journal' && root.dataset.abMode === 'dark', 'Kimi reapply with explicit dark mode failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Kimi reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Kimi destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Kimi destroy() left artifacts');
    check(editor.textContent === '总结一下 Kimi K2 的长上下文优势', 'Kimi destroy() altered editor content');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Kimi reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

test('Microsoft Copilot adapter tags wrappers safely, ignores discover feeds & citations, reacts to SPA mutations, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, copilotFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://copilot.microsoft.com', '/chats/demo-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://copilot.microsoft.com/chats/demo-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on copilot.microsoft.com must be refused');

    for (const foreignUrl of [
      'https://chatgpt.com/c/1',
      'https://gemini.google.com/app/1',
      'https://claude.ai/chat/1',
      'https://chat.deepseek.com/a/chat/s/1',
      'https://www.perplexity.ai/search/1',
      'https://grok.com/chat/1',
      'https://chat.qwen.ai/c/1',
      'https://chat.mistral.ai/chat/1',
      'https://poe.com/chat/1',
      'https://www.kimi.com/chat/1',
      'https://www.meta.ai/prompt/1',
      'https://microsoft.com/chats/demo-1',
      'https://www.copilot.microsoft.com/chats/demo-1',
      'https://copilot.microsoft.com:8443/chats/demo-1',
      'https://copilot.microsoft.com.evil.com/chats/demo-1',
    ]) {
      const foreign = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(foreign.mounted === false, 'Origin must be refused on Copilot DOM: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://copilot.microsoft.com/chats/demo-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Copilot mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('copilot-composer');
    const editor = document.getElementById('userInput');
    const userBubble = document.getElementById('copilot-user-1');
    const assistantMd = document.getElementById('copilot-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Copilot composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Copilot #userInput textarea must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Copilot editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Copilot user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected Copilot assistant markdown to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Copilot user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Copilot assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Copilot composer role');

    for (const id of [
      'copilot-nav-user', 'copilot-nav-assistant', 'copilot-nav-md',
      'copilot-discover', 'copilot-discover-msg', 'copilot-discover-md',
      'copilot-thinking', 'copilot-thinking-md', 'copilot-sources', 'copilot-sources-md',
      'copilot-nested-md', 'copilot-code-widget', 'copilot-feedback',
      'copilot-suggestions', 'copilot-suggestions-md',
      'copilot-hidden-turn', 'copilot-hidden-md',
      'copilot-dialog-msg', 'copilot-dialog-md', 'copilot-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Copilot node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'gemini', 'Expected fallback gemini persona without copilot binding, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-theme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Copilot composer mascot');

    // Custom Copilot modelBinding resolves cleanly.
    const withCopilotPersona = mount.mountWith({
      ...${JSON.stringify(testRecipe)},
      mascot: {
        ...${JSON.stringify(testRecipe.mascot)},
        modelBindings: [{ id: 'copilot', name: 'Copilot', match: ['copilot', 'think deeper'] }],
      },
    });
    check(withCopilotPersona === true && root.dataset.abPersona === 'copilot', 'Expected copilot persona with custom modelBinding, got ' + root.dataset.abPersona);

    // Typing safety & typing FX.
    editor.value = 'Summarize DirectStorage GPU decompression';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'n' }));
    check(editor.value === 'Summarize DirectStorage GPU decompression', 'Copilot editor disrupted during typing');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Copilot typing FX particles');

    // Inline message edit untags user bubble without spawning a second composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('copilot-user-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Copilot inline edit should untag user bubble without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Copilot inline edit should re-tag user bubble');

    // SPA mutation: new turn with streaming state.
    const thread = document.getElementById('copilot-thread');
    const turn2 = document.createElement('article');
    turn2.dataset.testid = 'copilot-turn-3';
    turn2.innerHTML = '<div data-content="user-message"><div data-testid="user-message-content" id="copilot-user-2">How does GDeflate work?</div></div>'
      + '<div data-content="ai-message" data-state="streaming" data-copilot-model="copilot-think-deeper" id="copilot-assistant-turn-2">'
      + '<div class="copilot-markdown" id="copilot-assistant-2"><p>GDeflate divides compressed buffers into independent 64 KiB streams so GPU compute shaders can decode them in parallel.</p></div>'
      + '</div>';
    thread.append(turn2);
    await wait(() => document.getElementById('copilot-user-2')?.dataset.abRole === 'user'
      && document.getElementById('copilot-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('copilot-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('copilot-assistant-2')?.dataset.abTurnPersona === 'copilot'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Copilot SPA streaming turn did not tag, route persona, or set thinking');

    document.getElementById('copilot-assistant-turn-2').setAttribute('data-state', 'complete');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing Copilot streaming state did not set done');

    // Stop responding button triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.setAttribute('aria-label', 'Stop responding');
    stopBtn.textContent = 'Stop';
    document.querySelector('#copilot-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Copilot stop button did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Copilot stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.className = 'copilot-error';
    errBanner.textContent = 'Connection lost';
    document.getElementById('copilot-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Copilot error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Copilot error banner did not recover');

    // Open dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('copilot-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Copilot dialog did not quiet composer');
    check(!document.getElementById('copilot-dialog-md').dataset.abRole && !document.getElementById('copilot-dialog-composer').dataset.abRole, 'Open Copilot dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Copilot dialog did not restore mascot');

    // Theme mode toggle & explicit override.
    root.setAttribute('data-theme', 'light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Copilot light data-theme toggle');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'cyber-neon', mode: 'dark' });
    check(remounted === true && root.dataset.abSkin === 'cyber-neon' && root.dataset.abMode === 'dark', 'Copilot reapply with explicit dark mode failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Copilot reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Copilot destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Copilot destroy() left artifacts');
    check(editor.value === 'Summarize DirectStorage GPU decompression', 'Copilot destroy() altered editor value');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Copilot reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

test('Microsoft Copilot tags light-DOM composer around shadow-input safely without tagging shadow host or auth shadow forms', browserRequired, async t => {
  const { evaluate, errors } = await openTestPage(t, copilotFixtureUrl);
  const result = await evaluate(`(() => {
    document.body.innerHTML = '<main><div class="copilot-composer" id="shadow-wrapper"><div id="shadow-host"></div><button type="button" aria-label="Send">Send</button></div></main>';
    const host = document.getElementById('shadow-host');
    const sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = '<textarea id="shadow-ta" style="width:200px;height:40px">Shadow draft</textarea>';

    const mount = ${buildExtensionMountHelper('https://copilot.microsoft.com')}(
      'https://copilot.microsoft.com/', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    const wrapper = document.getElementById('shadow-wrapper');
    const ta = sr.getElementById('shadow-ta');
    const state = [
      mount.mounted,
      wrapper.dataset.abRole,
      host.hasAttribute('data-ab-role'),
      Boolean(sr.querySelector('[data-ab-managed]')),
      ta.value,
    ];
    window.__AGENT_BUBBLES__.destroy();

    // Auth password input inside shadow root must cause fail-closed refusal.
    sr.innerHTML = '<input type="password"><textarea style="width:200px;height:40px"></textarea>';
    const authAttempt = ${buildExtensionMountHelper('https://copilot.microsoft.com')}(
      'https://copilot.microsoft.com/signin', false, ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)}, ${JSON.stringify(testRecipe)}, {}
    );
    return [...state, wrapper.hasAttribute('data-ab-role'), authAttempt.mounted];
  })()`);
  assert.deepEqual(result, [true, 'composer', false, false, 'Shadow draft', false, false]);
  assert.deepEqual(errors, []);
});

test('Meta AI adapter tags Lexical composer & wrappers safely without colliding with Perplexity or Kimi, ignores discover feeds, cleans up and reapplies', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const { evaluate, errors } = await openTestPage(t, metaAiFixtureUrl);
  const mountHelper = buildExtensionMountHelper('https://www.meta.ai', '/prompt/demo-1');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const wait = async (pred, msg) => {
      for (let i = 0; i < 80; i++) {
        if (pred()) return;
        await new Promise(r => setTimeout(r, 25));
      }
      throw new Error(msg);
    };

    const subMount = ${mountHelper}(
      'https://www.meta.ai/prompt/demo-1',
      true,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(subMount.mounted === false && !window.__AGENT_BUBBLES__, 'Subframe mount on www.meta.ai must be refused');

    for (const foreignUrl of [
      'https://chatgpt.com/c/1',
      'https://gemini.google.com/app/1',
      'https://claude.ai/chat/1',
      'https://chat.deepseek.com/a/chat/s/1',
      'https://www.perplexity.ai/search/1',
      'https://grok.com/chat/1',
      'https://chat.qwen.ai/c/1',
      'https://chat.mistral.ai/chat/1',
      'https://poe.com/chat/1',
      'https://www.kimi.com/chat/1',
      'https://copilot.microsoft.com/chats/1',
      'https://meta.ai/prompt/demo-1',
      'https://ai.meta.com/prompt/demo-1',
      'https://www.meta.ai:8443/prompt/demo-1',
      'https://www.meta.ai.evil.com/prompt/demo-1',
    ]) {
      const foreign = ${mountHelper}(
        foreignUrl,
        false,
        ${JSON.stringify(genericCss)},
        ${JSON.stringify(browserBundle)},
        ${JSON.stringify(testRecipe)},
        ${JSON.stringify(builtinAvatars)}
      );
      check(foreign.mounted === false, 'Origin must be refused on Meta AI DOM: ' + foreignUrl);
    }

    const mount = ${mountHelper}(
      'https://www.meta.ai/prompt/demo-1',
      false,
      ${JSON.stringify(genericCss)},
      ${JSON.stringify(browserBundle)},
      ${JSON.stringify(testRecipe)},
      ${JSON.stringify(builtinAvatars)}
    );
    check(mount.mounted === true && Boolean(window.__AGENT_BUBBLES__), 'Expected Meta AI mount to succeed');

    const root = document.documentElement;
    const composer = document.getElementById('meta-composer');
    const editor = document.getElementById('meta-chat-input');
    const userBubble = document.getElementById('meta-user-1');
    const assistantMd = document.getElementById('meta-assistant-1');

    check(composer.dataset.abRole === 'composer', 'Expected Meta AI composer wrapper to be tagged');
    check(!editor.dataset.abRole, 'Meta AI Lexical editor must never be tagged directly');
    check(!editor.querySelector('[data-ab-managed]'), 'Meta AI Lexical editor must never receive managed children');
    check(userBubble.dataset.abRole === 'user', 'Expected Meta AI user bubble to be tagged');
    check(assistantMd.dataset.abRole === 'assistant' && assistantMd.dataset.abLiveTurn === 'true', 'Expected Meta AI assistant markdown to be tagged and live');
    check(document.querySelectorAll('[data-ab-role="user"]').length === 1, 'Expected 1 Meta AI user role');
    check(document.querySelectorAll('[data-ab-role="assistant"]').length === 1, 'Expected 1 Meta AI assistant role');
    check(document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Expected 1 Meta AI composer role');

    for (const id of [
      'meta-nav-user', 'meta-nav-assistant', 'meta-nav-md',
      'meta-discover', 'meta-discover-msg', 'meta-discover-md',
      'meta-thinking', 'meta-thinking-md', 'meta-sources', 'meta-sources-md',
      'meta-nested-md', 'meta-code-widget', 'meta-feedback',
      'meta-suggestions', 'meta-suggestions-md',
      'meta-hidden-turn', 'meta-hidden-md',
      'meta-dialog-msg', 'meta-dialog-md', 'meta-dialog-composer',
    ]) {
      check(!document.getElementById(id).dataset.abRole, 'Excluded Meta AI node must not be tagged: ' + id);
    }

    check(root.dataset.abPersona === 'gemini', 'Expected fallback gemini persona without meta-ai binding, got ' + root.dataset.abPersona);
    check(root.dataset.abMode === 'dark', 'Expected dark mode from data-color-scheme, got ' + root.dataset.abMode);
    check(root.dataset.abStatus === 'idle', 'Expected initial idle status (sr-only alert ignored), got ' + root.dataset.abStatus);
    const mascotImg = composer.querySelector(':scope > [data-ab-slot="mascot"] img');
    check(mascotImg && mascotImg.src.startsWith('data:image/'), 'Expected builtin avatar in Meta AI composer mascot');

    // Custom Llama / Meta AI modelBinding resolves cleanly.
    const withMetaPersona = mount.mountWith({
      ...${JSON.stringify(testRecipe)},
      mascot: {
        ...${JSON.stringify(testRecipe.mascot)},
        modelBindings: [{ id: 'meta-ai', name: 'Meta AI', match: ['llama', 'meta ai'] }],
      },
    });
    check(withMetaPersona === true && root.dataset.abPersona === 'meta-ai', 'Expected meta-ai persona with custom modelBinding, got ' + root.dataset.abPersona);

    // Typing safety in contenteditable Lexical editor.
    editor.textContent = 'Compare Llama 4 Maverick and Scout';
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 't' }));
    check(editor.textContent === 'Compare Llama 4 Maverick and Scout', 'Meta AI editor disrupted during typing');
    check(!editor.querySelector('[data-ab-managed]'), 'Typing injected managed nodes inside Meta AI editor');
    check(Boolean(composer.querySelector(':scope > [data-ab-slot="typing-fx"] i')), 'Expected Meta AI typing FX particles');

    // Inline message edit untags user bubble without spawning a second composer.
    const editBox = document.createElement('textarea');
    editBox.style.width = '200px';
    editBox.style.height = '40px';
    document.getElementById('meta-user-turn-1').append(editBox);
    await wait(() => !userBubble.dataset.abRole && document.querySelectorAll('[data-ab-role="composer"]').length === 1, 'Meta AI inline edit should untag user bubble without adding composer');
    editBox.remove();
    await wait(() => userBubble.dataset.abRole === 'user', 'Exiting Meta AI inline edit should re-tag user bubble');

    // SPA mutation: follow-up turn with streaming state.
    const thread = document.getElementById('meta-thread');
    const turn2 = document.createElement('article');
    turn2.dataset.testid = 'meta-ai-turn-3';
    turn2.innerHTML = '<div data-testid="meta-ai-user-message"><div class="meta-ai-user-bubble" id="meta-user-2">What is Llama 4 Scout context length?</div></div>'
      + '<div data-testid="meta-ai-assistant-message" data-is-streaming="true" data-meta-ai-model="llama-4-scout" id="meta-assistant-turn-2">'
      + '<div class="meta-ai-markdown" id="meta-assistant-2"><p>Llama 4 Scout uses interleaved attention layers without positional embeddings (iRoPE) to generalize cleanly to multi-million token context windows.</p></div>'
      + '</div>';
    thread.append(turn2);
    await wait(() => document.getElementById('meta-user-2')?.dataset.abRole === 'user'
      && document.getElementById('meta-assistant-2')?.dataset.abRole === 'assistant'
      && document.getElementById('meta-assistant-2')?.dataset.abLiveTurn === 'true'
      && document.getElementById('meta-assistant-2')?.dataset.abTurnPersona === 'meta-ai'
      && !assistantMd.dataset.abLiveTurn
      && root.dataset.abStatus === 'thinking', 'Meta AI SPA streaming turn did not tag, route persona, or set thinking');

    document.getElementById('meta-assistant-turn-2').setAttribute('data-is-streaming', 'false');
    await wait(() => root.dataset.abStatus === 'done', 'Clearing Meta AI data-is-streaming did not set done');

    // Stop button triggers thinking -> done.
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.dataset.testid = 'stop-generating-button';
    stopBtn.setAttribute('aria-label', 'Stop generating');
    stopBtn.textContent = 'Stop';
    document.querySelector('#meta-composer .composer-actions').append(stopBtn);
    await wait(() => root.dataset.abStatus === 'thinking', 'Meta AI stop button did not set thinking');
    stopBtn.remove();
    await wait(() => root.dataset.abStatus === 'done', 'Removing Meta AI stop button did not set done');

    // Error banner triggers error -> idle recovery.
    const errBanner = document.createElement('div');
    errBanner.className = 'meta-ai-error';
    errBanner.textContent = 'Something went wrong';
    document.getElementById('meta-main').append(errBanner);
    await wait(() => root.dataset.abStatus === 'error', 'Meta AI error banner did not set error');
    errBanner.remove();
    await wait(() => root.dataset.abStatus === 'idle', 'Removing Meta AI error banner did not recover');

    // Open dialog quiets composer and excludes dialog nodes.
    const dlg = document.getElementById('meta-dialog');
    dlg.hidden = false;
    await wait(() => composer.dataset.abComposerQuiet === 'true' && !composer.querySelector(':scope > [data-ab-slot="mascot"]'), 'Open Meta AI dialog did not quiet composer');
    check(!document.getElementById('meta-dialog-md').dataset.abRole && !document.getElementById('meta-dialog-composer').dataset.abRole, 'Open Meta AI dialog nodes must not be tagged');
    dlg.hidden = true;
    await wait(() => Boolean(composer.querySelector(':scope > [data-ab-slot="mascot"]')), 'Closing Meta AI dialog did not restore mascot');

    // Theme mode toggle & explicit override.
    root.setAttribute('data-color-scheme', 'light');
    await wait(() => root.dataset.abMode === 'light', 'Did not follow Meta AI light data-color-scheme toggle');

    const remounted = mount.mountWith({ ...${JSON.stringify(testRecipe)}, basePreset: 'winter-snow', mode: 'dark' });
    check(remounted === true && root.dataset.abSkin === 'winter-snow' && root.dataset.abMode === 'dark', 'Meta AI reapply with explicit dark mode failed');
    check(composer.querySelectorAll(':scope > [data-ab-slot="mascot"]').length === 1, 'Meta AI reapply duplicated mascot');

    // Destroy cleanup & reapply after destroy.
    window.__AGENT_BUBBLES__.destroy();
    check(window.__AGENT_BUBBLES__ === undefined, 'Meta AI destroy() did not delete handle');
    check(document.querySelectorAll('[data-ab-managed="true"], [data-ab-role], [data-ab-skin]').length === 0, 'Meta AI destroy() left artifacts');
    check(editor.textContent === 'Compare Llama 4 Maverick and Scout', 'Meta AI destroy() altered editor content');

    check(mount.mountWith(${JSON.stringify(testRecipe)}) === true, 'Meta AI reapply after destroy failed');
    window.__AGENT_BUBBLES__.destroy();
    return { ok: true };
  })()`);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(errors, []);
});

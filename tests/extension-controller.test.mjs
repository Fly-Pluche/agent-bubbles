import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CUSTOM_ID_PREFIX,
  DEFAULT_QUICK_OVERRIDES,
  LEGACY_CUSTOM_THEME_ID,
  MAX_CUSTOM_NAME_LENGTH,
  MAX_CUSTOM_RECIPES,
  MAX_SITE_THEMES,
  RUNTIME_CSS_FILE,
  RUNTIME_JS_FILE,
  STUDIO_BASE_URL,
  SUPPORTED_ORIGINS,
  VALID_MODES,
  addCustomRecipe,
  applyModeOverride,
  applyPopupOverrides,
  applyThemeToTab,
  buildStudioThemeUrl,
  classifyTabCompatibility,
  classifyTabUrl,
  copyTextWithFallback,
  countActiveQuickOverrides,
  createCustomRecipeId,
  deleteCustomRecipe,
  getSiteTheme,
  hasActiveQuickOverrides,
  isCustomThemeId,
  loadState,
  probeTabState,
  removeThemeFromTab,
  renameCustomRecipe,
  resolveExtensionApi,
  sanitizeCustomRecipeName,
  sanitizeCustomRecipes,
  sanitizeQuickOverrides,
  sanitizeSiteThemes,
  saveState,
} from '../extension/controller.mjs';
import { getCopy } from '../extension/i18n.mjs';
import {
  MAX_IMPORT_BYTES,
  RecipeImportError,
  deriveRecipeSwatches,
  parseImportedRecipe,
  readImportedRecipeFile,
  sanitizeImportLabel,
} from '../extension/recipe-import.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';

function createMockChrome({
  mountResult = true,
  failInsertCss = false,
  failRemoveCss = false,
  failProbe = false,
  failMount = false,
  failUnmount = false,
  failStorage = false,
  skipDefiningHook = false,
} = {}) {
  const storage = new Map();
  const cssByTab = new Map();
  const worlds = new Map();
  const calls = [];
  let destroyCount = 0;
  let mountCount = 0;

  function worldFor(tabId) {
    if (!worlds.has(tabId)) {
      const w = { __AGENT_BUBBLES__: undefined, __AB_EXT_MOUNT__: undefined };
      worlds.set(tabId, w);
    }
    return worlds.get(tabId);
  }

  function runInWorld(world, fn, args = []) {
    // Evaluate serialized function in a minimal scope mirroring top-frame ISOLATED world globals.
    const runner = new Function('window', 'globalThis', `return (${fn.toString()})(...arguments[2]);`);
    return runner(world, world, args);
  }

  const chromeApi = {
    scripting: {
      async insertCSS({ target, files }) {
        calls.push({ op: 'insertCSS', target, files });
        if (failInsertCss) throw new Error('insertCSS blocked');
        const list = cssByTab.get(target.tabId) ?? [];
        for (const f of files) list.push(f);
        cssByTab.set(target.tabId, list);
      },
      async removeCSS({ target, files }) {
        calls.push({ op: 'removeCSS', target, files });
        if (failRemoveCss) throw new Error('removeCSS not inserted');
        const list = cssByTab.get(target.tabId) ?? [];
        const remaining = list.filter(f => !files.includes(f));
        cssByTab.set(target.tabId, remaining);
      },
      async executeScript({ target, world, files, func, args = [] }) {
        calls.push({ op: 'executeScript', target, world, files, funcName: func?.name ?? null });
        assert.equal(world, 'ISOLATED', 'Must execute in ISOLATED world');
        assert.equal(target.allFrames, undefined, 'Must target top frame only');
        const page = worldFor(target.tabId);
        if (files) {
          assert.deepEqual(files, [RUNTIME_JS_FILE]);
          if (!skipDefiningHook) {
            page.__AB_EXT_MOUNT__ = recipe => {
              mountCount++;
              const allow = typeof mountResult === 'function' ? mountResult(recipe) : mountResult;
              if (!allow) return false;
              page.__AGENT_BUBBLES__?.destroy?.();
              page.__AGENT_BUBBLES__ = {
                zen: false,
                setZen(flag) {
                  this.zen = Boolean(flag);
                },
                isZen() {
                  return this.zen;
                },
                getRecipe: () => recipe,
                destroy() {
                  destroyCount++;
                  delete page.__AGENT_BUBBLES__;
                },
              };
              return true;
            };
          }
          return [{ result: undefined }];
        }
        if (func.name === 'probePageRuntime' && failProbe) throw new Error('Cannot access tab');
        if (func.name === 'mountPageRecipe' && failMount) throw new Error('Mount threw');
        if (func.name === 'unmountPageRuntime' && failUnmount) throw new Error('Unmount threw');
        return [{ result: runInWorld(page, func, args) }];
      },
    },
    storage: {
      local: {
        async get(key) {
          if (failStorage) throw new Error('Storage read failed');
          return storage.has(key) ? { [key]: structuredClone(storage.get(key)) } : {};
        },
        async set(obj) {
          if (failStorage) throw new Error('Storage quota exceeded');
          for (const [k, v] of Object.entries(obj)) storage.set(k, structuredClone(v));
        },
      },
    },
  };

  return {
    chromeApi,
    calls,
    cssCount: tabId => (cssByTab.get(tabId) ?? []).filter(f => f === RUNTIME_CSS_FILE).length,
    worldFor,
    simulateReload: tabId => {
      worlds.delete(tabId);
      cssByTab.delete(tabId);
    },
    stats: () => ({ destroyCount, mountCount }),
  };
}

test('classifyTabUrl enforces the exact HTTPS origin allowlist', () => {
  assert.deepEqual(SUPPORTED_ORIGINS, [
    'https://chatgpt.com',
    'https://gemini.google.com',
    'https://claude.ai',
    'https://chat.deepseek.com',
    'https://www.perplexity.ai',
    'https://grok.com',
    'https://chat.qwen.ai',
    'https://chat.mistral.ai',
    'https://poe.com',
    'https://www.kimi.com',
    'https://copilot.microsoft.com',
    'https://www.meta.ai',
  ]);

  assert.deepEqual(classifyTabUrl('https://chatgpt.com/c/abc?model=gpt-5'), {
    supported: true,
    origin: 'https://chatgpt.com',
    hostLabel: 'ChatGPT',
  });
  assert.deepEqual(classifyTabUrl('https://chatgpt.com:443/'), {
    supported: true,
    origin: 'https://chatgpt.com',
    hostLabel: 'ChatGPT',
  });
  assert.deepEqual(classifyTabUrl('https://gemini.google.com/app/123'), {
    supported: true,
    origin: 'https://gemini.google.com',
    hostLabel: 'Gemini',
  });
  assert.deepEqual(classifyTabUrl('https://claude.ai/chat/123'), {
    supported: true,
    origin: 'https://claude.ai',
    hostLabel: 'Claude',
  });
  assert.deepEqual(classifyTabUrl('https://claude.ai:443/new'), {
    supported: true,
    origin: 'https://claude.ai',
    hostLabel: 'Claude',
  });
  assert.deepEqual(classifyTabUrl('https://chat.deepseek.com/a/chat/s/demo'), {
    supported: true,
    origin: 'https://chat.deepseek.com',
    hostLabel: 'DeepSeek',
  });
  assert.deepEqual(classifyTabUrl('https://chat.deepseek.com:443/'), {
    supported: true,
    origin: 'https://chat.deepseek.com',
    hostLabel: 'DeepSeek',
  });
  assert.deepEqual(classifyTabUrl('https://www.perplexity.ai/search/demo-123'), {
    supported: true,
    origin: 'https://www.perplexity.ai',
    hostLabel: 'Perplexity',
  });
  assert.deepEqual(classifyTabUrl('https://www.perplexity.ai:443/'), {
    supported: true,
    origin: 'https://www.perplexity.ai',
    hostLabel: 'Perplexity',
  });
  assert.deepEqual(classifyTabUrl('https://grok.com/chat/demo-123'), {
    supported: true,
    origin: 'https://grok.com',
    hostLabel: 'Grok',
  });
  assert.deepEqual(classifyTabUrl('https://grok.com:443/'), {
    supported: true,
    origin: 'https://grok.com',
    hostLabel: 'Grok',
  });
  assert.deepEqual(classifyTabUrl('https://chat.qwen.ai/c/demo-123'), {
    supported: true,
    origin: 'https://chat.qwen.ai',
    hostLabel: 'Qwen',
  });
  assert.deepEqual(classifyTabUrl('https://chat.qwen.ai:443/'), {
    supported: true,
    origin: 'https://chat.qwen.ai',
    hostLabel: 'Qwen',
  });
  assert.deepEqual(classifyTabUrl('https://chat.mistral.ai/chat/demo-123'), {
    supported: true,
    origin: 'https://chat.mistral.ai',
    hostLabel: 'Mistral',
  });
  assert.deepEqual(classifyTabUrl('https://chat.mistral.ai:443/'), {
    supported: true,
    origin: 'https://chat.mistral.ai',
    hostLabel: 'Mistral',
  });
  assert.deepEqual(classifyTabUrl('https://poe.com/chat/demo-123'), {
    supported: true,
    origin: 'https://poe.com',
    hostLabel: 'Poe',
  });
  assert.deepEqual(classifyTabUrl('https://poe.com:443/'), {
    supported: true,
    origin: 'https://poe.com',
    hostLabel: 'Poe',
  });
  assert.deepEqual(classifyTabUrl('https://www.kimi.com/chat/demo-123'), {
    supported: true,
    origin: 'https://www.kimi.com',
    hostLabel: 'Kimi',
  });
  assert.deepEqual(classifyTabUrl('https://www.kimi.com:443/'), {
    supported: true,
    origin: 'https://www.kimi.com',
    hostLabel: 'Kimi',
  });
  assert.deepEqual(classifyTabUrl('https://copilot.microsoft.com/chats/demo-123'), {
    supported: true,
    origin: 'https://copilot.microsoft.com',
    hostLabel: 'Copilot',
  });
  assert.deepEqual(classifyTabUrl('https://copilot.microsoft.com:443/'), {
    supported: true,
    origin: 'https://copilot.microsoft.com',
    hostLabel: 'Copilot',
  });
  assert.deepEqual(classifyTabUrl('https://www.meta.ai/prompt/demo-123'), {
    supported: true,
    origin: 'https://www.meta.ai',
    hostLabel: 'Meta AI',
  });
  assert.deepEqual(classifyTabUrl('https://www.meta.ai:443/'), {
    supported: true,
    origin: 'https://www.meta.ai',
    hostLabel: 'Meta AI',
  });

  for (const rejected of [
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
    'https://microsoft.com/',
    'https://www.copilot.microsoft.com/',
    'https://copilot.microsoft.com:8443/chats/1',
    'https://copilot.microsoft.com.evil.com/',
    'https://evil-copilot.microsoft.com/',
    'https://user:pass@copilot.microsoft.com/',
    'https://bing.com/chat',
    'https://meta.ai/',
    'https://ai.meta.com/',
    'https://sub.www.meta.ai/',
    'https://www.meta.ai:8443/prompt/1',
    'https://www.meta.ai.evil.com/',
    'https://evil-meta.ai/',
    'https://user:pass@www.meta.ai/',
    'https://sub.chatgpt.com/',
    'https://chatgpt.com.evil.com/',
    'https://chatgpt.com:8443/',
    'https://gemini.google.com:8443/app',
    'https://docs.claude.ai/',
    'https://claude.ai.evil.com/',
    'https://claude.ai:8443/chat/1',
    'https://user:pass@claude.ai/new',
    'https://deepseek.com/',
    'https://platform.deepseek.com/',
    'https://api.deepseek.com/',
    'https://chat.deepseek.com.evil.com/',
    'https://chat.deepseek.com:8443/',
    'https://user:pass@chat.deepseek.com/',
    'https://perplexity.ai/',
    'https://labs.perplexity.ai/',
    'https://docs.perplexity.ai/',
    'https://sub.www.perplexity.ai/',
    'https://www.perplexity.ai:8443/search/1',
    'https://www.perplexity.ai.evil.com/',
    'https://user:pass@www.perplexity.ai/',
    'https://www.grok.com/',
    'https://api.grok.com/',
    'https://docs.grok.com/',
    'https://grok.x.ai/',
    'https://x.ai/',
    'https://grok.com:8443/chat/1',
    'https://grok.com.evil.com/',
    'https://evil-grok.com/',
    'https://user:pass@grok.com/',
    'https://qwen.ai/',
    'https://www.qwen.ai/',
    'https://sub.chat.qwen.ai/',
    'https://qwenlm.ai/',
    'https://chat.qwenlm.ai/',
    'https://chat.qwen.ai:8443/c/1',
    'https://chat.qwen.ai.evil.com/',
    'https://evil-chat.qwen.ai/',
    'https://user:pass@chat.qwen.ai/',
    'https://mistral.ai/',
    'https://www.mistral.ai/',
    'https://console.mistral.ai/',
    'https://docs.mistral.ai/',
    'https://sub.chat.mistral.ai/',
    'https://chat.mistral.ai:8443/chat/1',
    'https://chat.mistral.ai.evil.com/',
    'https://evil-chat.mistral.ai/',
    'https://user:pass@chat.mistral.ai/',
    'https://www.poe.com/',
    'https://creator.poe.com/',
    'https://api.poe.com/',
    'https://poe.com:8443/chat/1',
    'https://poe.com.evil.com/',
    'https://evil-poe.com/',
    'https://user:pass@poe.com/',
    'https://kimi.com/',
    'https://kimi.moonshot.cn/',
    'https://platform.moonshot.cn/',
    'https://sub.www.kimi.com/',
    'https://www.kimi.com:8443/chat/1',
    'https://www.kimi.com.evil.com/',
    'https://evil-kimi.com/',
    'https://user:pass@www.kimi.com/',
    'chrome://extensions/',
    'edge://extensions/',
    'about:blank',
    'file:///tmp/index.html',
    'javascript:alert(1)',
    '',
    null,
    undefined,
  ]) {
    assert.equal(classifyTabUrl(rejected).supported, false, 'Should reject: ' + String(rejected));
  }

  for (const lang of ['zh', 'en']) {
    const copy = getCopy(lang);
    for (const host of [
      'chatgpt.com', 'gemini.google.com', 'claude.ai', 'chat.deepseek.com',
      'www.perplexity.ai', 'grok.com', 'chat.qwen.ai', 'chat.mistral.ai',
      'poe.com', 'www.kimi.com', 'copilot.microsoft.com', 'www.meta.ai',
    ]) {
      assert.ok(copy.statusUnsupported.includes(host), `Expected ${host} in ${lang} statusUnsupported`);
    }
  }
});

test('apply, reapply, reload detection and remove avoid duplicate CSS/observers and track state cleanly', async () => {
  const mock = createMockChrome();
  const tab = { id: 42, url: 'https://chatgpt.com/c/demo', status: 'complete' };
  const recipeA = normalizeRecipe({ basePreset: 'imessage' }, { strict: true });
  const recipeB = normalizeRecipe({ basePreset: 'cyber-neon' }, { strict: true });

  // Initial probe reports ready.
  const initial = await probeTabState(mock.chromeApi, tab, await loadState(mock.chromeApi));
  assert.equal(initial.status, 'ready');
  assert.equal(initial.active, false);

  // First apply injects runtime once and CSS once.
  const applied = await applyThemeToTab(mock.chromeApi, tab, recipeA, { themeId: 'imessage' });
  assert.equal(applied.ok, true);
  assert.equal(applied.status, 'active');
  assert.equal(mock.cssCount(42), 1);
  assert.equal(mock.calls.filter(c => c.op === 'executeScript' && c.files).length, 1);

  // Probe now reports active.
  const activeProbe = await probeTabState(mock.chromeApi, tab, await loadState(mock.chromeApi));
  assert.equal(activeProbe.status, 'active');
  assert.equal(activeProbe.active, true);
  assert.equal(activeProbe.activePreset, 'imessage');

  // Reapply does NOT re-inject runtime.js, keeps CSS count at 1, and destroys previous handle cleanly.
  const reapplied = await applyThemeToTab(mock.chromeApi, tab, recipeB, { themeId: 'cyber-neon' });
  assert.equal(reapplied.ok, true);
  assert.equal(reapplied.status, 'active');
  assert.equal(mock.cssCount(42), 1);
  assert.equal(mock.calls.filter(c => c.op === 'executeScript' && c.files).length, 1);
  assert.equal(mock.stats().destroyCount, 1);
  assert.equal(mock.stats().mountCount, 2);

  // Simulated browser reload clears runtime & CSS; probe detects reload reset.
  mock.simulateReload(42);
  const reloadedProbe = await probeTabState(mock.chromeApi, tab, await loadState(mock.chromeApi));
  assert.equal(reloadedProbe.status, 'reloaded');
  assert.equal(reloadedProbe.active, false);

  // Navigating the same tab to Gemini is treated as fresh ready, not reloaded.
  const geminiTab = { id: 42, url: 'https://gemini.google.com/app', status: 'complete' };
  const geminiProbe = await probeTabState(mock.chromeApi, geminiTab, await loadState(mock.chromeApi));
  assert.equal(geminiProbe.status, 'ready');

  // Re-apply on ChatGPT, then explicitly remove.
  await applyThemeToTab(mock.chromeApi, tab, recipeA, { themeId: 'imessage' });
  assert.equal(mock.cssCount(42), 1);
  const removed = await removeThemeFromTab(mock.chromeApi, tab);
  assert.equal(removed.ok, true);
  assert.equal(removed.status, 'removed');
  assert.equal(removed.hadRuntime, true);
  assert.equal(mock.cssCount(42), 0);
  assert.equal(mock.worldFor(42).__AGENT_BUBBLES__, undefined);

  // Removing again on an already-clean tab succeeds cleanly.
  const removedAgain = await removeThemeFromTab(mock.chromeApi, tab);
  assert.equal(removedAgain.ok, true);
  assert.equal(removedAgain.status, 'already-clean');
  assert.equal(removedAgain.hadRuntime, false);

  // Apply, reload detection, and clean removal on Claude, DeepSeek, Perplexity, Grok, Qwen, Mistral, Poe, and Kimi tabs.
  for (const [id, url, label] of [
    [51, 'https://claude.ai/chat/demo', 'Claude'],
    [52, 'https://chat.deepseek.com/a/chat/s/demo', 'DeepSeek'],
    [53, 'https://www.perplexity.ai/search/demo', 'Perplexity'],
    [54, 'https://grok.com/chat/demo', 'Grok'],
    [55, 'https://chat.qwen.ai/c/demo', 'Qwen'],
    [56, 'https://chat.mistral.ai/chat/demo', 'Mistral'],
    [57, 'https://poe.com/chat/demo', 'Poe'],
    [58, 'https://www.kimi.com/chat/demo', 'Kimi'],
    [59, 'https://copilot.microsoft.com/chats/demo', 'Copilot'],
    [60, 'https://www.meta.ai/prompt/demo', 'Meta AI'],
  ]) {
    const siteTab = { id, url, status: 'complete' };
    const ready = await probeTabState(mock.chromeApi, siteTab, await loadState(mock.chromeApi));
    assert.equal(ready.status, 'ready');
    assert.equal(ready.tabInfo.hostLabel, label);

    const siteApplied = await applyThemeToTab(mock.chromeApi, siteTab, recipeA, { themeId: 'imessage' });
    assert.equal(siteApplied.ok, true);
    assert.equal(siteApplied.status, 'active');
    assert.equal(mock.cssCount(id), 1);

    mock.simulateReload(id);
    const siteReloaded = await probeTabState(mock.chromeApi, siteTab, await loadState(mock.chromeApi));
    assert.equal(siteReloaded.status, 'reloaded');

    await applyThemeToTab(mock.chromeApi, siteTab, recipeB, { themeId: 'cyber-neon' });
    const siteRemoved = await removeThemeFromTab(mock.chromeApi, siteTab);
    assert.equal(siteRemoved.ok, true);
    assert.equal(siteRemoved.status, 'removed');
    assert.equal(mock.cssCount(id), 0);
  }
});

test('controller handles unsupported tabs, empty/no-chat pages and scripting/storage failures cleanly', async () => {
  const recipe = normalizeRecipe({ basePreset: 'imessage' }, { strict: true });

  // Unsupported tab never touches chrome.scripting.
  const unsupportedMock = createMockChrome();
  const otherTab = { id: 7, url: 'https://example.com/', status: 'complete' };
  assert.equal((await probeTabState(unsupportedMock.chromeApi, otherTab)).status, 'unsupported');
  assert.equal((await applyThemeToTab(unsupportedMock.chromeApi, otherTab, recipe)).status, 'unsupported');
  assert.equal((await removeThemeFromTab(unsupportedMock.chromeApi, otherTab)).status, 'unsupported');
  assert.equal(unsupportedMock.calls.length, 0);

  // Loading tab reports loading without throwing.
  const loadingTab = { id: 8, url: 'https://chatgpt.com/', status: 'loading' };
  assert.equal((await probeTabState(unsupportedMock.chromeApi, loadingTab)).status, 'loading');

  // No-chat page (attachRuntime returns undefined / mount returns false) rolls back CSS cleanly.
  const noChatMock = createMockChrome({ mountResult: false });
  const chatTab = { id: 9, url: 'https://chatgpt.com/auth/login', status: 'complete' };
  const noChat = await applyThemeToTab(noChatMock.chromeApi, chatTab, recipe, { themeId: 'imessage' });
  assert.equal(noChat.ok, false);
  assert.equal(noChat.status, 'no-chat');
  assert.equal(noChatMock.cssCount(9), 0);

  // Missing mount hook after runtime injection rolls back CSS cleanly.
  const missingHookMock = createMockChrome({ skipDefiningHook: true });
  const missingHook = await applyThemeToTab(missingHookMock.chromeApi, chatTab, recipe);
  assert.equal(missingHook.ok, false);
  assert.equal(missingHook.status, 'error');
  assert.equal(missingHookMock.cssCount(9), 0);

  // insertCSS error is caught and returned cleanly.
  const cssErrMock = createMockChrome({ failInsertCss: true });
  const cssErr = await applyThemeToTab(cssErrMock.chromeApi, chatTab, recipe);
  assert.equal(cssErr.ok, false);
  assert.equal(cssErr.status, 'error');
  assert.match(cssErr.error, /insertCSS blocked/);

  // Mount exception rolls back already-inserted CSS.
  const mountErrMock = createMockChrome({ failMount: true });
  const mountErr = await applyThemeToTab(mountErrMock.chromeApi, chatTab, recipe);
  assert.equal(mountErr.ok, false);
  assert.equal(mountErr.status, 'error');
  assert.equal(mountErrMock.cssCount(9), 0);

  // Remove still attempts removeCSS even when executeScript fails.
  const removeErrMock = createMockChrome({ failUnmount: true });
  const removeErr = await removeThemeFromTab(removeErrMock.chromeApi, chatTab);
  assert.equal(removeErr.ok, false);
  assert.equal(removeErr.status, 'error');
  assert.ok(removeErrMock.calls.some(c => c.op === 'removeCSS'));

  // Storage failure does not crash apply or remove.
  const storageErrMock = createMockChrome({ failStorage: true, failRemoveCss: true });
  const appliedNoStorage = await applyThemeToTab(storageErrMock.chromeApi, chatTab, recipe);
  assert.equal(appliedNoStorage.ok, true);
  assert.equal(appliedNoStorage.status, 'active');

  // Probe error is reported cleanly.
  const probeErrMock = createMockChrome({ failProbe: true });
  const probeErr = await probeTabState(probeErrMock.chromeApi, chatTab);
  assert.equal(probeErr.ok, false);
  assert.equal(probeErr.status, 'error');
});

test('parseImportedRecipe strictly validates untrusted Studio JSON and blocks remote or unsafe image URLs', () => {
  const valid = normalizeRecipe({ basePreset: 'sakura-breeze', mode: 'dark' }, { strict: true });
  assert.deepEqual(parseImportedRecipe(JSON.stringify(valid)), valid);

  // Allows valid inline raster Base64 data URLs.
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const withLocalAvatar = parseImportedRecipe(JSON.stringify({
    basePreset: 'imessage',
    backdrop: { ambient: 'wallpaper', wallpaper: tinyPng },
    mascot: { customAvatars: { gemini: { idle: tinyPng } } },
  }));
  assert.equal(withLocalAvatar.backdrop.wallpaper, tinyPng);
  assert.equal(withLocalAvatar.mascot.customAvatars.gemini.idle, tinyPng);

  // Rejects remote, protocol-relative, relative, SVG, javascript and file image URLs.
  for (const badUrl of [
    'https://evil.example/bg.png',
    'http://evil.example/bg.png',
    '//evil.example/bg.png',
    '/local/bg.png',
    'avatars/local.png',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'blob:https://chatgpt.com/1234',
    'data:image/svg+xml;base64,PHN2Zy8+',
  ]) {
    assert.throws(
      () => parseImportedRecipe(JSON.stringify({ basePreset: 'imessage', backdrop: { ambient: 'wallpaper', wallpaper: badUrl } })),
      err => err instanceof RecipeImportError && err.code === 'remote-image',
      'Should reject wallpaper: ' + badUrl
    );
    assert.throws(
      () => parseImportedRecipe(JSON.stringify({ basePreset: 'imessage', mascot: { customAvatars: { gemini: { idle: badUrl } } } })),
      err => err instanceof RecipeImportError && err.code === 'remote-image',
      'Should reject custom avatar: ' + badUrl
    );
    assert.throws(
      () => parseImportedRecipe(JSON.stringify({
        basePreset: 'imessage',
        mascot: { modelBindings: [{ id: 'custom', avatars: { default: badUrl } }] },
      })),
      err => err instanceof RecipeImportError && err.code === 'remote-image',
      'Should reject binding avatar: ' + badUrl
    );
  }

  // Rejects oversized payloads, malformed JSON, empty/wrong objects, deep nesting, prototype pollution, bad enums and ReDoS.
  assert.throws(
    () => parseImportedRecipe(' '.repeat(MAX_IMPORT_BYTES + 1)),
    err => err instanceof RecipeImportError && err.code === 'too-large'
  );
  assert.throws(
    () => parseImportedRecipe('{bad json'),
    err => err instanceof RecipeImportError && err.code === 'invalid-json'
  );
  assert.throws(
    () => parseImportedRecipe('{}'),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  assert.throws(
    () => parseImportedRecipe('[]'),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  assert.throws(
    () => parseImportedRecipe(JSON.stringify({ name: 'package-json', version: '1.0.0' })),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  assert.throws(
    () => parseImportedRecipe('{"basePreset":"imessage","__proto__":{"polluted":true}}'),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  assert.throws(
    () => parseImportedRecipe(JSON.stringify({ basePreset: 'nonexistent-preset' })),
    err => err instanceof RecipeImportError && err.code === 'invalid-recipe'
  );
  assert.throws(
    () => parseImportedRecipe(JSON.stringify({
      basePreset: 'imessage',
      mascot: { modelBindings: [{ id: 'evil', match: ['/(a+)+$/'] }] },
    })),
    err => err instanceof RecipeImportError && err.code === 'invalid-recipe'
  );

  // Verify label sanitization and swatch derivation helpers.
  assert.equal(sanitizeImportLabel('/Users/me/my-theme.json'), 'my-theme');
  assert.equal(sanitizeImportLabel(''), 'recipe');
  const catalogById = new Map([['imessage', { swatches: ['#e1eaf8', '#4984cd', '#7195c6', '#fff'] }]]);
  const derived = deriveRecipeSwatches(
    normalizeRecipe({ basePreset: 'imessage', surface: { colorSource: 'custom', accent: '#ff3366' } }, { strict: true }),
    catalogById
  );
  assert.equal(derived[2], '#ff3366');
});

test('readImportedRecipeFile enforces MAX_IMPORT_BYTES before calling file.text()', async () => {
  let readCalled = false;
  const oversizedFile = {
    size: MAX_IMPORT_BYTES + 1,
    async text() {
      readCalled = true;
      return '{}';
    },
  };
  await assert.rejects(
    () => readImportedRecipeFile(oversizedFile),
    err => err instanceof RecipeImportError && err.code === 'too-large'
  );
  assert.equal(readCalled, false, 'file.text() must not be called for files exceeding MAX_IMPORT_BYTES');

  const validJson = JSON.stringify({ basePreset: 'imessage' });
  const validFile = {
    size: Buffer.byteLength(validJson),
    async text() {
      return validJson;
    },
  };
  const parsed = await readImportedRecipeFile(validFile);
  assert.equal(parsed.basePreset, 'imessage');
});

test('controller persists pinnedThemes and modeOverride safely and applies Quick Mode overrides without mutating recipes', async () => {
  assert.deepEqual(VALID_MODES, ['auto', 'dark', 'light']);
  const mock = createMockChrome();

  const initial = await loadState(mock.chromeApi);
  assert.deepEqual(initial.pinnedThemes, []);
  assert.equal(initial.modeOverride, 'auto');

  // Persist deduplicated/sanitized pins and mode override.
  await saveState(mock.chromeApi, {
    pinnedThemes: ['starship', 'whale-fall', 'starship', '', '  ', '__proto__', 'constructor', 42],
    modeOverride: 'dark',
  });
  const loaded = await loadState(mock.chromeApi);
  assert.deepEqual(loaded.pinnedThemes, ['starship', 'whale-fall']);
  assert.equal(loaded.modeOverride, 'dark');

  // Invalid modeOverride sanitizes back to 'auto'.
  await saveState(mock.chromeApi, { modeOverride: 'neon-invalid' });
  assert.equal((await loadState(mock.chromeApi)).modeOverride, 'auto');

  // applyModeOverride returns a shallow override without mutating the source recipe.
  const base = normalizeRecipe({ basePreset: 'imessage', mode: 'auto' }, { strict: true });
  assert.equal(applyModeOverride(base, 'auto'), base);
  const darkRecipe = applyModeOverride(base, 'dark');
  assert.equal(darkRecipe.mode, 'dark');
  assert.equal(base.mode, 'auto');
  const lightRecipe = applyModeOverride(base, 'light');
  assert.equal(lightRecipe.mode, 'light');
  assert.equal(base.mode, 'auto');

  // applyThemeToTab forwards modeOverride into the mounted page recipe.
  const tab = { id: 77, url: 'https://www.perplexity.ai/search/mode-test', status: 'complete' };
  const darkApplied = await applyThemeToTab(mock.chromeApi, tab, base, { themeId: 'imessage', modeOverride: 'dark' });
  assert.equal(darkApplied.ok, true);
  assert.equal(mock.worldFor(77).__AGENT_BUBBLES__.getRecipe().mode, 'dark');
  assert.equal(base.mode, 'auto');

  const lightApplied = await applyThemeToTab(mock.chromeApi, tab, base, { themeId: 'imessage', modeOverride: 'light' });
  assert.equal(lightApplied.ok, true);
  assert.equal(mock.worldFor(77).__AGENT_BUBBLES__.getRecipe().mode, 'light');

  const autoApplied = await applyThemeToTab(mock.chromeApi, tab, base, { themeId: 'imessage', modeOverride: 'auto' });
  assert.equal(autoApplied.ok, true);
  assert.equal(mock.worldFor(77).__AGENT_BUBBLES__.getRecipe().mode, 'auto');
});

test('controller sanitizes per-site theme preferences, builds safe Studio URLs, and resolves browser/chrome APIs', async () => {
  assert.equal(MAX_SITE_THEMES, SUPPORTED_ORIGINS.length);

  // resolveExtensionApi respects explicit DI arguments and falls back to globalThis.browser ?? globalThis.chrome.
  const prevBrowser = globalThis.browser;
  const prevChrome = globalThis.chrome;
  try {
    const fakeBrowser = { id: 'firefox-browser' };
    const fakeChrome = { id: 'chromium-chrome' };
    const injected = { id: 'explicit-di' };

    globalThis.browser = fakeBrowser;
    globalThis.chrome = fakeChrome;
    assert.equal(resolveExtensionApi(injected), injected);
    assert.equal(resolveExtensionApi(null), null);
    assert.equal(resolveExtensionApi(), fakeBrowser);

    delete globalThis.browser;
    assert.equal(resolveExtensionApi(), fakeChrome);

    delete globalThis.chrome;
    assert.equal(resolveExtensionApi(), null);
  } finally {
    if (prevBrowser === undefined) delete globalThis.browser;
    else globalThis.browser = prevBrowser;
    if (prevChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = prevChrome;
  }

  // sanitizeSiteThemes rejects unknown origins, prototype pollution, oversized maps, and unknown theme IDs.
  const validIds = new Set(['imessage', 'starship', 'kyoto-autumn', 'cyber-neon']);
  const pollutedInput = JSON.parse(
    '{"__proto__":{"polluted":true},"constructor":"imessage","prototype":"imessage",' +
    '"https://chatgpt.com":"imessage","https://claude.ai":"kyoto-autumn",' +
    '"https://chat.mistral.ai":"starship","https://poe.com":"cyber-neon","https://www.kimi.com":"imessage",' +
    '"https://copilot.microsoft.com":"starship","https://www.meta.ai":"kyoto-autumn",' +
    '"https://grok.com":"unknown-theme","https://chat.qwen.ai":"__custom__",' +
    '"https://mistral.ai":"imessage","https://www.poe.com":"imessage","https://kimi.com":"imessage",' +
    '"https://meta.ai":"imessage","https://microsoft.com":"imessage",' +
    '"https://evil.example":"imessage","http://chatgpt.com":"imessage","https://claude.ai:8443":"imessage"}'
  );
  const cleaned = sanitizeSiteThemes(pollutedInput, validIds);
  assert.deepEqual(cleaned, {
    'https://chatgpt.com': 'imessage',
    'https://claude.ai': 'kyoto-autumn',
    'https://chat.mistral.ai': 'starship',
    'https://poe.com': 'cyber-neon',
    'https://www.kimi.com': 'imessage',
    'https://copilot.microsoft.com': 'starship',
    'https://www.meta.ai': 'kyoto-autumn',
  });
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.hasOwn(cleaned, '__proto__'), false);

  // Inherited prototype properties must never be copied.
  const inherited = Object.create({ 'https://claude.ai': 'kyoto-autumn' });
  assert.deepEqual(sanitizeSiteThemes(inherited, validIds), {});

  // Oversized maps are bounded strictly to SUPPORTED_ORIGINS (<= MAX_SITE_THEMES).
  const oversized = {};
  for (let i = 0; i < 200; i++) oversized[`https://site-${i}.example`] = 'imessage';
  oversized['https://grok.com'] = 'starship';
  oversized['https://chat.qwen.ai'] = 'a'.repeat(81);
  const bounded = sanitizeSiteThemes(oversized, validIds);
  assert.deepEqual(bounded, { 'https://grok.com': 'starship' });
  assert.ok(Object.keys(bounded).length <= MAX_SITE_THEMES);

  // getSiteTheme returns null for unsupported origins or unknown theme IDs.
  assert.equal(getSiteTheme(cleaned, 'https://claude.ai', validIds), 'kyoto-autumn');
  assert.equal(getSiteTheme(cleaned, 'https://chat.mistral.ai', validIds), 'starship');
  assert.equal(getSiteTheme(cleaned, 'https://poe.com', validIds), 'cyber-neon');
  assert.equal(getSiteTheme(cleaned, 'https://www.kimi.com', validIds), 'imessage');
  assert.equal(getSiteTheme(cleaned, 'https://copilot.microsoft.com', validIds), 'starship');
  assert.equal(getSiteTheme(cleaned, 'https://www.meta.ai', validIds), 'kyoto-autumn');
  assert.equal(getSiteTheme(cleaned, 'https://meta.ai', validIds), null);
  assert.equal(getSiteTheme(cleaned, 'https://grok.com', validIds), null);
  assert.equal(getSiteTheme(cleaned, 'https://kimi.com', validIds), null);
  assert.equal(getSiteTheme(cleaned, 'https://evil.example', validIds), null);

  // buildStudioThemeUrl handles slug aliases, standard IDs, custom recipes, and untrusted values safely.
  assert.equal(buildStudioThemeUrl({ id: 'starship', slug: 'starship' }), `${STUDIO_BASE_URL}themes/starship/`);
  assert.equal(
    buildStudioThemeUrl({ id: 'obsidian-starlight-cyber', slug: 'starlight' }),
    `${STUDIO_BASE_URL}themes/starlight/`
  );
  assert.equal(buildStudioThemeUrl({ id: '__custom__', isCustom: true }), STUDIO_BASE_URL);
  assert.equal(buildStudioThemeUrl('../escape'), STUDIO_BASE_URL);
  assert.equal(buildStudioThemeUrl('javascript:alert(1)'), STUDIO_BASE_URL);
  assert.equal(buildStudioThemeUrl(null), STUDIO_BASE_URL);

  // Per-site memory persists across ChatGPT, Claude, Grok, Qwen, Mistral, Poe, and Kimi without overwriting on failure or remove.
  const mock = createMockChrome();
  const recipe = normalizeRecipe({ basePreset: 'imessage' }, { strict: true });
  const tabs = [
    [{ id: 101, url: 'https://chatgpt.com/c/1', status: 'complete' }, 'imessage'],
    [{ id: 102, url: 'https://claude.ai/chat/2', status: 'complete' }, 'kyoto-autumn'],
    [{ id: 103, url: 'https://grok.com/chat/3', status: 'complete' }, 'starship'],
    [{ id: 104, url: 'https://chat.qwen.ai/c/4', status: 'complete' }, 'cyber-neon'],
    [{ id: 105, url: 'https://chat.mistral.ai/chat/5', status: 'complete' }, 'starship'],
    [{ id: 106, url: 'https://poe.com/chat/6', status: 'complete' }, 'kyoto-autumn'],
    [{ id: 107, url: 'https://www.kimi.com/chat/7', status: 'complete' }, 'cyber-neon'],
    [{ id: 108, url: 'https://copilot.microsoft.com/chats/8', status: 'complete' }, 'starship'],
    [{ id: 109, url: 'https://www.meta.ai/prompt/9', status: 'complete' }, 'kyoto-autumn'],
  ];
  for (const [tab, themeId] of tabs) {
    const res = await applyThemeToTab(mock.chromeApi, tab, recipe, { themeId, validThemeIds: validIds });
    assert.equal(res.ok, true);
    assert.equal(res.siteThemes[new URL(tab.url).origin], themeId);
  }

  // Applying a custom recipe does not clobber the remembered catalog theme for that host.
  await applyThemeToTab(mock.chromeApi, tabs[1][0], recipe, { themeId: '__custom__', validThemeIds: validIds });
  // Removing a theme from the tab preserves the remembered site preference for next popup open.
  const removed = await removeThemeFromTab(mock.chromeApi, tabs[1][0]);
  assert.equal(removed.ok, true);

  const saved = await loadState(mock.chromeApi, { validThemeIds: validIds });
  assert.deepEqual(saved.siteThemes, {
    'https://chatgpt.com': 'imessage',
    'https://claude.ai': 'kyoto-autumn',
    'https://grok.com': 'starship',
    'https://chat.qwen.ai': 'cyber-neon',
    'https://chat.mistral.ai': 'starship',
    'https://poe.com': 'kyoto-autumn',
    'https://www.kimi.com': 'cyber-neon',
    'https://copilot.microsoft.com': 'starship',
    'https://www.meta.ai': 'kyoto-autumn',
  });
});

test('controller sanitizes quickOverrides strictly, applies popup overrides immutably, and wires Zen into mounted tabs', async () => {
  assert.deepEqual(DEFAULT_QUICK_OVERRIDES, { opacity: null, blur: null, zen: null, mascotOff: null });

  // Non-objects, prototype pollution, inherited properties, NaN/Infinity, out-of-range, and wrong types fail closed.
  assert.deepEqual(sanitizeQuickOverrides(null), DEFAULT_QUICK_OVERRIDES);
  assert.deepEqual(sanitizeQuickOverrides([]), DEFAULT_QUICK_OVERRIDES);
  assert.deepEqual(sanitizeQuickOverrides('bad'), DEFAULT_QUICK_OVERRIDES);
  assert.deepEqual(sanitizeQuickOverrides(Object.create({ opacity: 0.5, blur: 10, zen: true, mascotOff: true })), DEFAULT_QUICK_OVERRIDES);

  const polluted = JSON.parse(
    '{"__proto__":{"polluted":true},"opacity":1.75,"blur":-4,"zen":"true","mascotOff":1,"extra":"evil"}'
  );
  const sanitizedPolluted = sanitizeQuickOverrides(polluted);
  assert.deepEqual(sanitizedPolluted, { opacity: 1, blur: 0, zen: null, mascotOff: null });
  assert.equal(({}).polluted, undefined);
  assert.equal(Object.hasOwn(sanitizedPolluted, 'extra'), false);

  assert.deepEqual(sanitizeQuickOverrides({ opacity: -0.5, blur: 99, zen: true, mascotOff: false }), {
    opacity: 0,
    blur: 24,
    zen: true,
    mascotOff: false,
  });
  assert.deepEqual(sanitizeQuickOverrides({ opacity: NaN, blur: Infinity, zen: null, mascotOff: true }), {
    opacity: null,
    blur: null,
    zen: null,
    mascotOff: true,
  });
  assert.deepEqual(sanitizeQuickOverrides({ opacity: 0, blur: 0 }), {
    opacity: 0,
    blur: 0,
    zen: null,
    mascotOff: null,
  });
  assert.equal(hasActiveQuickOverrides(DEFAULT_QUICK_OVERRIDES), false);
  assert.equal(countActiveQuickOverrides({ opacity: 0, blur: 0, zen: true, mascotOff: true }), 4);
  assert.equal(hasActiveQuickOverrides({ opacity: 0, blur: null, zen: null, mascotOff: null }), true);

  // applyPopupOverrides is strictly immutable and overrides per-role surface opacity/blur cleanly.
  const source = normalizeRecipe({
    basePreset: 'qq-chibi',
    mode: 'auto',
    surface: {
      opacity: 0.92,
      blur: 14,
      user: { opacity: 0.96, blur: 10 },
      assistant: { opacity: 0.88, blur: 16 },
      composer: { opacity: 0.94, blur: 18 },
    },
    backdrop: { ambient: 'aurora', effect: 'starlight', forceEffect: true },
    typingFx: { effect: 'sparkles', intensity: 0.8 },
    ornaments: { tail: 'imessage', innerFx: 'corner-frost', cornerCharm: 'sakura-blossom', composerTop: 'persona-ears' },
    mascot: { enabled: true },
  }, { strict: true });
  const snapshot = structuredClone(source);

  assert.equal(applyPopupOverrides(source, { modeOverride: 'auto', quickOverrides: DEFAULT_QUICK_OVERRIDES }), source);

  const overridden = applyPopupOverrides(source, {
    modeOverride: 'light',
    quickOverrides: { opacity: 0.55, blur: 20, zen: true, mascotOff: true },
  });
  assert.deepEqual(source, snapshot, 'Source recipe must never be mutated');
  assert.equal(overridden.mode, 'light');
  assert.equal(overridden.surface.opacity, 0.55);
  assert.equal(overridden.surface.blur, 20);
  assert.equal(overridden.surface.user.opacity, undefined);
  assert.equal(overridden.surface.user.blur, undefined);
  assert.equal(overridden.surface.assistant.opacity, undefined);
  assert.equal(overridden.surface.composer.blur, undefined);
  assert.equal(overridden.backdrop.effect, 'none');
  assert.equal(overridden.backdrop.ambient, 'none');
  assert.equal(overridden.backdrop.forceEffect, false);
  assert.equal(overridden.typingFx.effect, 'none');
  assert.deepEqual(overridden.ornaments, {
    tail: 'none',
    innerFx: 'none',
    cornerCharm: 'none',
    composerTop: 'none',
  });
  assert.equal(overridden.mascot.enabled, false);
  // Output must remain 100% strict schema-valid.
  assert.doesNotThrow(() => normalizeRecipe(overridden, { strict: true }));

  // Persistence & live mounting via applyThemeToTab (including Copilot & Meta AI tabs).
  const mock = createMockChrome();
  assert.deepEqual((await loadState(mock.chromeApi)).quickOverrides, DEFAULT_QUICK_OVERRIDES);

  await saveState(mock.chromeApi, {
    quickOverrides: { opacity: 0.42, blur: 18, zen: true, mascotOff: true },
  });
  assert.deepEqual((await loadState(mock.chromeApi)).quickOverrides, {
    opacity: 0.42,
    blur: 18,
    zen: true,
    mascotOff: true,
  });

  const copilotTab = { id: 88, url: 'https://copilot.microsoft.com/chats/fine-tune', status: 'complete' };
  const applied = await applyThemeToTab(mock.chromeApi, copilotTab, source, {
    themeId: 'qq-chibi',
    modeOverride: 'dark',
    quickOverrides: { opacity: 0.42, blur: 18, zen: true, mascotOff: true },
  });
  assert.equal(applied.ok, true);
  const mountedHandle = mock.worldFor(88).__AGENT_BUBBLES__;
  assert.equal(mountedHandle.getRecipe().mode, 'dark');
  assert.equal(mountedHandle.getRecipe().surface.opacity, 0.42);
  assert.equal(mountedHandle.getRecipe().surface.blur, 18);
  assert.equal(mountedHandle.getRecipe().mascot.enabled, false);
  assert.equal(mountedHandle.isZen(), true);

  // Resetting overrides restores Zen off and natural recipe values.
  const resetApplied = await applyThemeToTab(mock.chromeApi, copilotTab, source, {
    themeId: 'qq-chibi',
    modeOverride: 'auto',
    quickOverrides: DEFAULT_QUICK_OVERRIDES,
  });
  assert.equal(resetApplied.ok, true);
  assert.equal(mock.worldFor(88).__AGENT_BUBBLES__.isZen(), false);
  assert.equal(mock.worldFor(88).__AGENT_BUBBLES__.getRecipe().mascot.enabled, true);
  assert.equal(mock.worldFor(88).__AGENT_BUBBLES__.getRecipe().surface.opacity, 0.92);
});

test('copyTextWithFallback uses navigator.clipboard first, falls back to execCommand without inline styles, and handles failure cleanly', async () => {
  // Rejects empty inputs safely.
  assert.deepEqual(await copyTextWithFallback(''), { ok: false, method: 'none' });
  assert.deepEqual(await copyTextWithFallback(null), { ok: false, method: 'none' });

  // Uses navigator.clipboard.writeText when available.
  const written = [];
  const primary = await copyTextWithFallback('https://fly-pluche.github.io/agent-bubbles/#r=v1.demo', {
    clipboard: { async writeText(text) { written.push(text); } },
    doc: null,
  });
  assert.deepEqual(primary, { ok: true, method: 'clipboard' });
  assert.deepEqual(written, ['https://fly-pluche.github.io/agent-bubbles/#r=v1.demo']);

  // Falls back to execCommand('copy') using a CSS-classed textarea (zero inline styles) and restores focus.
  let removed = false;
  let restoredFocus = false;
  const attrs = new Map();
  const prevActive = { focus() { restoredFocus = true; } };
  let appendedNode = null;
  const fakeDoc = {
    activeElement: prevActive,
    body: {
      append(node) { appendedNode = node; },
    },
    createElement(tag) {
      assert.equal(tag, 'textarea');
      return {
        className: '',
        value: '',
        tabIndex: 0,
        setAttribute(k, v) { attrs.set(k, v); },
        focus() {},
        select() {},
        setSelectionRange() {},
        remove() { removed = true; },
      };
    },
    execCommand(cmd) {
      assert.equal(cmd, 'copy');
      assert.equal(appendedNode.className, 'sr-copy-buffer');
      assert.equal(attrs.get('readonly'), '');
      assert.equal(attrs.get('aria-hidden'), 'true');
      return true;
    },
  };
  const fallback = await copyTextWithFallback('https://fly-pluche.github.io/agent-bubbles/#r=v1.fallback', {
    clipboard: { async writeText() { throw new Error('denied'); } },
    doc: fakeDoc,
  });
  assert.deepEqual(fallback, { ok: true, method: 'execCommand' });
  assert.equal(removed, true);
  assert.equal(restoredFocus, true);

  // Clean failure when neither clipboard nor execCommand works.
  const failed = await copyTextWithFallback('https://fly-pluche.github.io/agent-bubbles/#r=v1.fail', {
    clipboard: { async writeText() { throw new Error('denied'); } },
    doc: { ...fakeDoc, execCommand: () => false },
  });
  assert.deepEqual(failed, { ok: false, method: 'none' });
});

test('controller manages multi-theme custom recipes library (12-item cap, rename, delete, per-site memory, and legacy migration)', async () => {
  assert.equal(MAX_CUSTOM_RECIPES, 12);
  assert.equal(MAX_CUSTOM_NAME_LENGTH, 48);
  assert.equal(CUSTOM_ID_PREFIX, 'custom-');
  assert.equal(LEGACY_CUSTOM_THEME_ID, '__custom__');

  // Name sanitization & ID generation.
  assert.equal(sanitizeCustomRecipeName('  Rose\t\nRemix\x07  '), 'Rose Remix');
  assert.equal(sanitizeCustomRecipeName('A'.repeat(80)).length, MAX_CUSTOM_NAME_LENGTH);
  assert.equal(sanitizeCustomRecipeName('   ', 'Fallback'), 'Fallback');
  const xssName = '<img src=x onerror=alert(1)>';
  assert.equal(sanitizeCustomRecipeName(xssName), xssName);

  const id1 = createCustomRecipeId('Rose Remix', []);
  assert.equal(id1, 'custom-rose-remix');
  assert.equal(isCustomThemeId(id1), true);
  assert.equal(createCustomRecipeId('Rose Remix', [id1]), 'custom-rose-remix-2');
  assert.equal(isCustomThemeId('__custom__'), false);
  assert.equal(isCustomThemeId('imessage'), false);
  assert.equal(isCustomThemeId('custom-'), false);
  assert.equal(isCustomThemeId('custom-../evil'), false);
  assert.equal(buildStudioThemeUrl('custom-rose-remix'), STUDIO_BASE_URL);

  // Add up to 12 recipes, reject 13th cleanly without losing existing entries.
  const baseRecipe = normalizeRecipe({ basePreset: 'imessage', surface: { colorSource: 'custom', accent: '#ff3366' } }, { strict: true });
  let list = [];
  for (let i = 1; i <= MAX_CUSTOM_RECIPES; i++) {
    const res = addCustomRecipe(list, { name: `Custom Theme ${i}`, recipe: baseRecipe, now: 1_700_000_000_000 + i });
    assert.equal(res.ok, true);
    assert.equal(res.entry.name, `Custom Theme ${i}`);
    list = res.list;
  }
  assert.equal(list.length, MAX_CUSTOM_RECIPES);
  assert.equal(list[0].name, 'Custom Theme 12');

  const overflow = addCustomRecipe(list, { name: 'Thirteenth Theme', recipe: baseRecipe });
  assert.equal(overflow.ok, false);
  assert.equal(overflow.reason, 'limit-reached');
  assert.equal(overflow.list.length, MAX_CUSTOM_RECIPES);
  assert.equal(overflow.list[0].name, 'Custom Theme 12');

  // Tampered 20-item array is strictly capped at 12 and drops invalid / non-object recipes.
  const tampered = [
    ...list,
    { id: 'custom-extra-1', name: 'Extra 1', recipe: baseRecipe },
    { id: 'custom-extra-2', name: 'Extra 2', recipe: 'not-an-object' },
    { id: 'custom-extra-3', name: 'Extra 3', recipe: { basePreset: 'nonexistent-preset' } },
  ];
  const sanitized = sanitizeCustomRecipes(tampered, {
    validateRecipe: raw => parseImportedRecipe(JSON.stringify(raw)),
  });
  assert.equal(sanitized.length, MAX_CUSTOM_RECIPES);

  // Rename & delete helpers.
  const targetId = list[0].id;
  const renamed = renameCustomRecipe(list, targetId, '  Midnight   Bloom  ');
  assert.equal(renamed.ok, true);
  assert.equal(renamed.entry.name, 'Midnight Bloom');
  assert.equal(renamed.list[0].name, 'Midnight Bloom');

  const emptyRename = renameCustomRecipe(renamed.list, targetId, '   \x00  ');
  assert.equal(emptyRename.ok, false);
  assert.equal(emptyRename.reason, 'empty-name');

  const deleted = deleteCustomRecipe(renamed.list, targetId);
  assert.equal(deleted.ok, true);
  assert.equal(deleted.removed.id, targetId);
  assert.equal(deleted.list.length, MAX_CUSTOM_RECIPES - 1);
  assert.equal(deleteCustomRecipe(deleted.list, 'custom-does-not-exist').ok, false);

  // Backwards-compatibility migration from legacy single customRecipe inside agentBubblesExtensionState.
  const legacyMock = createMockChrome();
  await legacyMock.chromeApi.storage.local.set({
    agentBubblesExtensionState: {
      selectedThemeId: '__custom__',
      customRecipe: { name: 'Legacy Nebula', recipe: baseRecipe },
      siteThemes: { 'https://chatgpt.com': 'imessage' },
    },
  });
  const validCatalogIds = new Set(['imessage', 'starship']);
  const migrated = await loadState(legacyMock.chromeApi, {
    validThemeIds: validCatalogIds,
    validateRecipe: raw => parseImportedRecipe(JSON.stringify(raw)),
  });
  assert.equal(migrated.customRecipes.length, 1);
  assert.equal(migrated.customRecipes[0].id, 'custom-legacy');
  assert.equal(migrated.customRecipes[0].name, 'Legacy Nebula');
  assert.equal(migrated.selectedThemeId, 'custom-legacy');
  assert.equal(migrated.customRecipe.name, 'Legacy Nebula');

  // Backwards-compatibility migration from standalone top-level customRecipe storage key.
  const topLegacyMock = createMockChrome();
  await topLegacyMock.chromeApi.storage.local.set({
    customRecipe: { name: 'Standalone Legacy', recipe: baseRecipe },
  });
  const migratedTop = await loadState(topLegacyMock.chromeApi, {
    validThemeIds: validCatalogIds,
    validateRecipe: raw => parseImportedRecipe(JSON.stringify(raw)),
  });
  assert.equal(migratedTop.customRecipes.length, 1);
  assert.equal(migratedTop.customRecipes[0].name, 'Standalone Legacy');

  // Named custom recipes can be remembered per-site and cleaned up automatically when deleted.
  const siteMock = createMockChrome();
  const added = addCustomRecipe([], { name: 'Rose Remix', recipe: baseRecipe });
  await saveState(siteMock.chromeApi, {
    customRecipes: added.list,
    selectedThemeId: added.entry.id,
  }, { validThemeIds: validCatalogIds });

  const claudeTab = { id: 61, url: 'https://claude.ai/chat/custom-site', status: 'complete' };
  const appliedCustom = await applyThemeToTab(siteMock.chromeApi, claudeTab, baseRecipe, {
    themeId: added.entry.id,
    validThemeIds: validCatalogIds,
  });
  assert.equal(appliedCustom.ok, true);
  assert.equal(appliedCustom.siteThemes['https://claude.ai'], added.entry.id);

  const reloaded = await loadState(siteMock.chromeApi, { validThemeIds: validCatalogIds });
  assert.equal(reloaded.siteThemes['https://claude.ai'], added.entry.id);

  // Deleting the custom recipe removes its stale siteThemes reference automatically.
  const afterDelete = await saveState(siteMock.chromeApi, {
    customRecipes: [],
    selectedThemeId: 'imessage',
  }, { validThemeIds: validCatalogIds });
  assert.equal(afterDelete.customRecipes.length, 0);
  assert.equal(afterDelete.customRecipe, null);
  assert.equal(afterDelete.siteThemes['https://claude.ai'], undefined);
});

test('classifyTabCompatibility distinguishes supported AI chat hosts, generic web pages, and restricted browser URLs', () => {
  const supported = classifyTabCompatibility('https://chat.deepseek.com/a/chat/s/demo');
  assert.deepEqual(supported, {
    supported: true,
    origin: 'https://chat.deepseek.com',
    hostLabel: 'DeepSeek',
    kind: 'supported',
    hostname: 'chat.deepseek.com',
  });

  const generic = classifyTabCompatibility('https://example.com/docs/intro');
  assert.equal(generic.supported, false);
  assert.equal(generic.kind, 'generic');
  assert.equal(generic.hostname, 'example.com');

  for (const restrictedUrl of [
    'chrome://extensions/',
    'edge://settings/',
    'about:blank',
    'moz-extension://1234/popup.html',
    'file:///tmp/demo.html',
    '',
    null,
  ]) {
    const info = classifyTabCompatibility(restrictedUrl);
    assert.equal(info.supported, false, 'Expected unsupported for ' + String(restrictedUrl));
    assert.equal(info.kind, 'restricted', 'Expected restricted for ' + String(restrictedUrl));
  }
});

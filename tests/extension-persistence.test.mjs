import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import test from 'node:test';
import { buildExtension } from '../scripts/build-extension.mjs';
import {
  AUTO_APPLY_JS_FILE,
  OPTIONAL_HOST_PERMISSIONS,
  PERSIST_SCRIPT_ID_PREFIX,
  RUNTIME_CSS_FILE,
  RUNTIME_JS_FILE,
  STORAGE_KEY,
  SUPPORTED_ORIGINS,
  disableSitePersistence,
  enableSitePersistence,
  loadState,
  originToHostSlug,
  originToMatchPattern,
  persistScriptIdForOrigin,
  reconcilePersistedOrigins,
  revokeAllSitePersistence,
  syncPersistedSiteRecipe,
} from '../extension/controller.mjs';
import { AUTO_APPLY_MAX_WAIT_MS, runAutoApply } from '../extension/auto-apply.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

function makeTempDir(t, prefix = 'ab-ext-persist-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createMockExtensionApi({ grantPermissions = true, failRegister = false } = {}) {
  const store = {};
  const grantedOrigins = new Set();
  const registeredScripts = new Map();
  const calls = {
    request: [],
    remove: [],
    contains: [],
    register: [],
    unregister: [],
  };

  const api = {
    storage: {
      local: {
        async get(key) {
          return key in store ? { [key]: structuredClone(store[key]) } : {};
        },
        async set(obj) {
          Object.assign(store, structuredClone(obj));
        },
      },
    },
    permissions: {
      async request({ origins }) {
        calls.request.push([...origins]);
        if (!grantPermissions) return false;
        for (const o of origins) grantedOrigins.add(o);
        return true;
      },
      async remove({ origins }) {
        calls.remove.push([...origins]);
        for (const o of origins) grantedOrigins.delete(o);
        return true;
      },
      async contains({ origins }) {
        calls.contains.push([...origins]);
        return origins.every(o => grantedOrigins.has(o));
      },
    },
    scripting: {
      async registerContentScripts(specs) {
        calls.register.push(structuredClone(specs));
        if (failRegister) throw new Error('Simulated registerContentScripts failure');
        for (const spec of specs) {
          registeredScripts.set(spec.id, structuredClone(spec));
        }
      },
      async unregisterContentScripts({ ids }) {
        calls.unregister.push([...ids]);
        for (const id of ids) registeredScripts.delete(id);
      },
      async getRegisteredContentScripts() {
        return [...registeredScripts.values()].map(s => structuredClone(s));
      },
    },
  };

  return { api, store, grantedOrigins, registeredScripts, calls };
}

test('Chromium & Firefox MV3 builds ship exact 12 optional_host_permissions and valid zero-sink runtime/auto-apply.js', async t => {
  const dir = makeTempDir(t);
  const expectedOrigins = SUPPORTED_ORIGINS.map(origin => `${origin}/*`);
  assert.deepEqual(OPTIONAL_HOST_PERMISSIONS, expectedOrigins);
  assert.equal(expectedOrigins.length, 12);

  for (const target of ['chromium', 'firefox']) {
    const out = join(dir, `ext-${target}`);
    const built = await buildExtension({ target, out });
    assert.ok(built.files.includes(AUTO_APPLY_JS_FILE), `${target}: missing ${AUTO_APPLY_JS_FILE}`);

    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage']);
    assert.equal(manifest.host_permissions, undefined);
    assert.equal(manifest.content_scripts, undefined);
    assert.equal(manifest.background, undefined);
    assert.deepEqual(manifest.optional_host_permissions, expectedOrigins);

    const autoApplyPath = join(out, AUTO_APPLY_JS_FILE);
    const autoApplySrc = readFileSync(autoApplyPath, 'utf8');
    assert.doesNotMatch(autoApplySrc, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval|Function)\b/);
    assert.doesNotMatch(autoApplySrc, /\bexport\s+/);
    assert.doesNotMatch(autoApplySrc, /node:/);
    execFileSync(process.execPath, ['--check', autoApplyPath]);
  }
});

test('controller per-site persistence handles grant, deny, rollback, sync, disable, reconcile, and revoke-all cleanly', async () => {
  const sampleRecipe = { basePreset: 'imessage', mode: 'auto', policy: { scope: 'bubbles+composer', statusSignal: 'rail' } };

  // Helper invariants
  assert.equal(originToHostSlug('https://chatgpt.com'), 'chatgpt-com');
  assert.equal(persistScriptIdForOrigin('https://chatgpt.com'), `${PERSIST_SCRIPT_ID_PREFIX}chatgpt-com`);
  assert.equal(originToMatchPattern('https://chatgpt.com'), 'https://chatgpt.com/*');
  assert.equal(originToHostSlug('https://evil.example.com'), null);
  assert.equal(originToMatchPattern('http://chatgpt.com'), null);
  assert.equal(persistScriptIdForOrigin('__proto__'), null);

  // 1. Denied permission mutates nothing and registers no script.
  {
    const mock = createMockExtensionApi({ grantPermissions: false });
    const res = await enableSitePersistence(mock.api, 'https://chatgpt.com', sampleRecipe, { themeId: 'harness-focus' });
    assert.equal(res.ok, false);
    assert.equal(res.status, 'denied');
    assert.equal(mock.calls.request.length, 1);
    assert.deepEqual(mock.calls.request[0], ['https://chatgpt.com/*']);
    assert.equal(mock.registeredScripts.size, 0);
    const state = await loadState(mock.api);
    assert.deepEqual(state.persistedOrigins, {});
    assert.deepEqual(state.persistedRecipes, {});
  }

  // 2. Registration failure rolls back storage cleanly.
  {
    const mock = createMockExtensionApi({ grantPermissions: true, failRegister: true });
    const res = await enableSitePersistence(mock.api, 'https://claude.ai', sampleRecipe, { themeId: 'harness-focus' });
    assert.equal(res.ok, false);
    assert.equal(res.status, 'error');
    const state = await loadState(mock.api);
    assert.deepEqual(state.persistedOrigins, {});
    assert.deepEqual(state.persistedRecipes, {});
  }

  // 3. Unsupported origin rejected without calling browser APIs.
  {
    const mock = createMockExtensionApi({ grantPermissions: true });
    const res = await enableSitePersistence(mock.api, 'https://example.com', sampleRecipe);
    assert.equal(res.ok, false);
    assert.equal(res.status, 'unsupported');
    assert.equal(mock.calls.request.length, 0);
  }

  // 4. Full lifecycle: enable 2 sites -> sync updates -> reconcile external revoke -> disable -> revoke all.
  {
    const mock = createMockExtensionApi({ grantPermissions: true });
    const r1 = await enableSitePersistence(mock.api, 'https://chatgpt.com', sampleRecipe, {
      themeId: 'harness-focus',
      modeOverride: 'dark',
      quickOverrides: { zen: true },
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.status, 'enabled');
    assert.equal(r1.scriptId, 'ab-persist-chatgpt-com');
    const reg = mock.registeredScripts.get('ab-persist-chatgpt-com');
    assert.deepEqual(reg, {
      id: 'ab-persist-chatgpt-com',
      matches: ['https://chatgpt.com/*'],
      css: [RUNTIME_CSS_FILE],
      js: [RUNTIME_JS_FILE, AUTO_APPLY_JS_FILE],
      runAt: 'document_idle',
      world: 'ISOLATED',
      persistAcrossSessions: true,
    });
    assert.equal(r1.persistedOrigins['https://chatgpt.com'], true);
    assert.equal(r1.persistedRecipes['https://chatgpt.com'].recipe.mode, 'dark');
    assert.equal(r1.persistedRecipes['https://chatgpt.com'].zen, true);

    // Sync recipe update on persisted site updates storage snapshot automatically.
    const synced = await syncPersistedSiteRecipe(
      mock.api,
      'https://chatgpt.com',
      { basePreset: 'cyber-neon', mode: 'auto' },
      { themeId: 'tokyo-night-storm', modeOverride: 'light', quickOverrides: { zen: false } },
    );
    assert.equal(synced.ok, true);
    assert.equal(synced.updated, true);
    assert.equal(synced.persistedRecipes['https://chatgpt.com'].recipe.basePreset, 'cyber-neon');
    assert.equal(synced.persistedRecipes['https://chatgpt.com'].recipe.mode, 'light');
    assert.equal(synced.persistedRecipes['https://chatgpt.com'].zen, false);

    // Sync on non-persisted site is a clean no-op.
    const noop = await syncPersistedSiteRecipe(mock.api, 'https://grok.com', sampleRecipe);
    assert.equal(noop.updated, false);

    // Enable second site (Claude), then simulate browser revoking Claude externally.
    await enableSitePersistence(mock.api, 'https://claude.ai', sampleRecipe, { themeId: 'harness-focus' });
    await enableSitePersistence(mock.api, 'https://www.perplexity.ai', sampleRecipe, { themeId: 'harness-focus' });
    assert.equal(mock.registeredScripts.size, 3);

    mock.grantedOrigins.delete('https://claude.ai/*');
    const reconciled = await reconcilePersistedOrigins(mock.api);
    assert.equal(reconciled.changed, true);
    assert.equal(reconciled.persistedOrigins['https://claude.ai'], undefined);
    assert.equal(reconciled.persistedOrigins['https://chatgpt.com'], true);
    assert.equal(mock.registeredScripts.has('ab-persist-claude-ai'), false);

    // Disable single site.
    const disabled = await disableSitePersistence(mock.api, 'https://chatgpt.com');
    assert.equal(disabled.ok, true);
    assert.equal(disabled.persistedOrigins['https://chatgpt.com'], undefined);
    assert.equal(mock.registeredScripts.has('ab-persist-chatgpt-com'), false);
    assert.equal(mock.grantedOrigins.has('https://chatgpt.com/*'), false);

    // Revoke all remaining sites.
    const revoked = await revokeAllSitePersistence(mock.api);
    assert.equal(revoked.ok, true);
    assert.equal(revoked.revokedCount, 1);
    assert.deepEqual(revoked.persistedOrigins, {});
    assert.equal(mock.registeredScripts.size, 0);
    assert.equal(mock.grantedOrigins.size, 0);
  }
});

test('auto-apply.mjs respects persistedOrigins, mounts immediately or on delayed SPA mutation, and disconnects cleanly on timeout', async () => {
  assert.equal(AUTO_APPLY_MAX_WAIT_MS, 8000);
  const recipe = { basePreset: 'imessage', mode: 'dark', policy: { scope: 'bubbles+composer', statusSignal: 'rail' } };

  // 1. Silent exit when origin not persisted.
  {
    let mountCalls = 0;
    const res = await runAutoApply({
      locationOrigin: 'https://chatgpt.com',
      api: { storage: { local: { async get() { return { [STORAGE_KEY]: { persistedOrigins: {}, persistedRecipes: {} } }; } } } },
      win: { __AB_EXT_MOUNT__: () => { mountCalls++; return true; } },
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 'not-persisted');
    assert.equal(mountCalls, 0);
  }

  // 2. Immediate mount + setZen when DOM ready.
  {
    let mountedRecipe = null;
    let zenApplied = null;
    const win = {
      __AB_EXT_MOUNT__: r => {
        mountedRecipe = r;
        win.__AGENT_BUBBLES__ = { setZen: v => { zenApplied = v; } };
        return true;
      },
    };
    const res = await runAutoApply({
      locationOrigin: 'https://chatgpt.com',
      api: {
        storage: {
          local: {
            async get() {
              return {
                [STORAGE_KEY]: {
                  persistedOrigins: { 'https://chatgpt.com': true },
                  persistedRecipes: { 'https://chatgpt.com': { recipe, zen: true } },
                },
              };
            },
          },
        },
      },
      win,
    });
    assert.deepEqual(res, { ok: true, status: 'mounted', immediate: true });
    assert.deepEqual(mountedRecipe, recipe);
    assert.equal(zenApplied, true);
  }

  // 3. Delayed SPA mount via MutationObserver disconnects cleanly as soon as mounted.
  {
    let chatReady = false;
    let disconnected = false;
    let triggerMutation = null;
    class FakeObserver {
      constructor(cb) { triggerMutation = cb; }
      observe() {}
      disconnect() { disconnected = true; }
    }
    const win = {
      __AB_EXT_MOUNT__: () => chatReady,
    };
    const pending = runAutoApply({
      locationOrigin: 'https://claude.ai',
      maxWaitMs: 500,
      MutationObserverCtor: FakeObserver,
      doc: { body: {} },
      api: {
        storage: {
          local: {
            async get() {
              return {
                [STORAGE_KEY]: {
                  persistedOrigins: { 'https://claude.ai': true },
                  persistedRecipes: { 'https://claude.ai': { recipe, zen: false } },
                },
              };
            },
          },
        },
      },
      win,
    });
    await new Promise(r => setTimeout(r, 15));
    chatReady = true;
    triggerMutation();
    const res = await pending;
    assert.deepEqual(res, { ok: true, status: 'mounted', immediate: false });
    assert.equal(disconnected, true, 'MutationObserver must disconnect immediately after mount');
  }

  // 4. Bounded timeout disconnects observer cleanly with zero leaks when chat never appears.
  {
    let disconnected = false;
    class FakeObserver {
      observe() {}
      disconnect() { disconnected = true; }
    }
    const res = await runAutoApply({
      locationOrigin: 'https://claude.ai',
      maxWaitMs: 30,
      MutationObserverCtor: FakeObserver,
      doc: { body: {} },
      api: {
        storage: {
          local: {
            async get() {
              return {
                [STORAGE_KEY]: {
                  persistedOrigins: { 'https://claude.ai': true },
                  persistedRecipes: { 'https://claude.ai': { recipe, zen: false } },
                },
              };
            },
          },
        },
      },
      win: { __AB_EXT_MOUNT__: () => false },
    });
    assert.deepEqual(res, { ok: false, status: 'timeout', immediate: false });
    assert.equal(disconnected, true, 'MutationObserver must disconnect cleanly on timeout');
  }
});

test('Chromium E2E: popup per-site auto-apply toggle, grant/deny, live sync, and revoke-all work with zero overflow or CSP errors', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const tmp = makeTempDir(t, 'ab-ext-persist-e2e-');
  const out = join(tmp, 'dist-extension');
  await buildExtension({ out });

  const mimeTypes = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.json': 'application/json',
  };
  const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'";

  const mockScript = `
(() => {
  const store = {};
  const granted = new Set();
  const scripts = new Map();
  let nextGrant = false;
  let tabActive = false;
  window.__MOCK_PERSIST__ = {
    store,
    granted,
    scripts,
    setNextGrant(v) { nextGrant = Boolean(v); },
  };
  const activeTab = { id: 42, url: 'https://chatgpt.com/c/demo', status: 'complete' };
  window.chrome = {
    tabs: { async query() { return [activeTab]; } },
    storage: {
      local: {
        async get(key) { return key in store ? { [key]: structuredClone(store[key]) } : {}; },
        async set(obj) { Object.assign(store, structuredClone(obj)); },
      },
    },
    permissions: {
      async request({ origins }) {
        if (!nextGrant) return false;
        for (const o of origins) granted.add(o);
        return true;
      },
      async remove({ origins }) {
        for (const o of origins) granted.delete(o);
        return true;
      },
      async contains({ origins }) {
        return origins.every(o => granted.has(o));
      },
    },
    scripting: {
      async insertCSS() {},
      async removeCSS() {},
      async registerContentScripts(specs) {
        for (const s of specs) scripts.set(s.id, structuredClone(s));
      },
      async unregisterContentScripts({ ids }) {
        for (const id of ids) scripts.delete(id);
      },
      async getRegisteredContentScripts() {
        return [...scripts.values()];
      },
      async executeScript({ func }) {
        if (!func) return [{ result: undefined }];
        if (func.name === 'probePageRuntime') return [{ result: { active: tabActive, hasMount: true, activePreset: null } }];
        if (func.name === 'mountPageRecipe') { tabActive = true; return [{ result: { ok: true, missingMount: false, active: true } }]; }
        if (func.name === 'unmountPageRuntime') { tabActive = false; return [{ result: { hadRuntime: true, active: false } }]; }
        return [{ result: undefined }];
      },
    },
  };
})();
`;
  const bootHtml = readFileSync(join(out, 'popup/popup.html'), 'utf8').replace(
    '<script type="module" src="popup.mjs"></script>',
    '<script src="mock-persist.js"></script>\n  <script type="module" src="popup.mjs"></script>',
  );

  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    if (pathname === '/popup/test-persist.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP }).end(bootHtml);
      return;
    }
    if (pathname === '/popup/mock-persist.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Security-Policy': CSP }).end(mockScript);
      return;
    }
    const filePath = resolve(out, pathname.replace(/^\/+/, ''));
    if (!filePath.startsWith(out + '/') || !existsSync(filePath)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream', 'Content-Security-Policy': CSP });
    res.end(readFileSync(filePath));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const { port } = server.address();

  const page = await openTestPage(t, `http://127.0.0.1:${port}/popup/test-persist.html`, { monitor: true });
  await page.waitFor('document.getElementById("persist-bar") && !document.getElementById("persist-bar").hidden');

  const summary = await page.evaluate(`(async () => {
    const tick = () => new Promise(r => setTimeout(r, 40));
    const toggle = document.getElementById('persist-toggle');
    const details = document.getElementById('persist-sites-details');
    const feedback = document.getElementById('import-feedback');
    const initialChecked = toggle.getAttribute('aria-checked');
    const initialDetailsHidden = details.hidden;

    // 1. Denied permission flow keeps switch off and shows gentle notice.
    window.__MOCK_PERSIST__.setNextGrant(false);
    toggle.click();
    await tick();
    const afterDenyChecked = toggle.getAttribute('aria-checked');
    const afterDenyNotice = feedback.textContent;
    const afterDenyScripts = window.__MOCK_PERSIST__.scripts.size;

    // 2. Granted permission flow turns switch on, registers content script, mounts tab, shows details.
    window.__MOCK_PERSIST__.setNextGrant(true);
    toggle.click();
    await tick();
    const afterGrantChecked = toggle.getAttribute('aria-checked');
    const afterGrantScripts = [...window.__MOCK_PERSIST__.scripts.keys()];
    const afterGrantDetailsHidden = details.hidden;
    const afterGrantSummary = document.getElementById('persist-sites-summary').textContent;
    const afterGrantRefreshNote = document.getElementById('refresh-note').textContent;

    // 3. Selecting another theme updates persistedRecipes in storage automatically.
    document.querySelector('.theme-item[data-theme-id="catppuccin-mocha"]').click();
    await tick();
    const syncedThemeId = window.__MOCK_PERSIST__.store.agentBubblesExtensionState.persistedRecipes['https://chatgpt.com']?.themeId;

    // 4. Open details & verify zero horizontal overflow in EN and ZH.
    details.open = true;
    const overflowEn = document.documentElement.scrollWidth > document.documentElement.clientWidth;
    document.querySelector('.lang-btn[data-lang="zh"]').click();
    await tick();
    const zhLabel = document.getElementById('persist-label').textContent;
    const overflowZh = document.documentElement.scrollWidth > document.documentElement.clientWidth;

    // 5. Revoke all clears scripts, permissions, and hides details.
    document.getElementById('revoke-all-persist-btn').click();
    await tick();
    const afterRevokeChecked = toggle.getAttribute('aria-checked');
    const afterRevokeDetailsHidden = details.hidden;
    const afterRevokeScripts = window.__MOCK_PERSIST__.scripts.size;
    const afterRevokeGranted = window.__MOCK_PERSIST__.granted.size;

    return {
      initialChecked, initialDetailsHidden,
      afterDenyChecked, afterDenyNotice, afterDenyScripts,
      afterGrantChecked, afterGrantScripts, afterGrantDetailsHidden, afterGrantSummary, afterGrantRefreshNote,
      syncedThemeId, overflowEn, zhLabel, overflowZh,
      afterRevokeChecked, afterRevokeDetailsHidden, afterRevokeScripts, afterRevokeGranted,
    };
  })()`);

  assert.equal(summary.initialChecked, 'false');
  assert.equal(summary.initialDetailsHidden, true);
  assert.equal(summary.afterDenyChecked, 'false');
  assert.match(summary.afterDenyNotice, /Apply to Tab/);
  assert.equal(summary.afterDenyScripts, 0);
  assert.equal(summary.afterGrantChecked, 'true');
  assert.deepEqual(summary.afterGrantScripts, ['ab-persist-chatgpt-com']);
  assert.equal(summary.afterGrantDetailsHidden, false);
  assert.match(summary.afterGrantSummary, /1/);
  assert.match(summary.afterGrantRefreshNote, /ChatGPT/);
  assert.equal(summary.syncedThemeId, 'catppuccin-mocha');
  assert.equal(summary.overflowEn, false);
  assert.match(summary.zhLabel, /自动保持/);
  assert.equal(summary.overflowZh, false);
  assert.equal(summary.afterRevokeChecked, 'false');
  assert.equal(summary.afterRevokeDetailsHidden, true);
  assert.equal(summary.afterRevokeScripts, 0);
  assert.equal(summary.afterRevokeGranted, 0);
  assert.deepEqual(page.errors, []);
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import {
  DEFAULT_EXTENSION_OUT,
  EXTENSION_TARGETS,
  FIREFOX_GECKO_SETTINGS,
  buildExtension,
} from '../scripts/build-extension.mjs';
import {
  DEFAULT_ZIP_OUT,
  packageExtension,
  verifyZipBuffer,
} from '../scripts/package-extension.mjs';
import {
  MAX_SITE_THEMES,
  RUNTIME_CSS_FILE,
  RUNTIME_JS_FILE,
  STORAGE_KEY,
  STUDIO_BASE_URL,
  SUPPORTED_ORIGINS,
  applyThemeToTab,
  getActiveTab,
  getSiteTheme,
  loadState,
  probeTabState,
  removeThemeFromTab,
  sanitizeSiteThemes,
  saveState,
} from '../extension/controller.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const STRICT_MV3_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'";

function readZipEntry(zipBuffer, targetName) {
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 22 - 65535);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, 'Missing EOCD header');
  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  let cursor = zipBuffer.readUInt32LE(eocdOffset + 16);
  for (let i = 0; i < totalEntries; i++) {
    const method = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localOffset = zipBuffer.readUInt32LE(cursor + 42);
    const name = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;
    if (name !== targetName) continue;
    const localNameLen = zipBuffer.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const payload = zipBuffer.subarray(dataStart, dataStart + compressedSize);
    return method === 8 ? inflateRawSync(payload) : payload;
  }
  throw new Error('ZIP entry not found: ' + targetName);
}

function assertStrictManifestSecurity(manifest) {
  const expectedOptionalHosts = SUPPORTED_ORIGINS.map(origin => `${origin}/*`);
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, pkg.version);
  assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'scripting', 'storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.deepEqual(manifest.optional_host_permissions, expectedOptionalHosts);
  assert.equal(manifest.background, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.web_accessible_resources, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  assert.doesNotMatch(JSON.stringify(manifest), /<all_urls>|http:\/\/|\*:\/\/\*|https?:\/\/\*/i);
  const { optional_host_permissions: _optHosts, ...manifestWithoutOptionalHosts } = manifest;
  assert.doesNotMatch(JSON.stringify(manifestWithoutOptionalHosts), /https?:\/\//i);
  const csp = manifest.content_security_policy?.extension_pages ?? '';
  assert.equal(csp, STRICT_MV3_CSP);
}

function createMockFirefoxApi(initialTabs = []) {
  const storage = new Map();
  const worlds = new Map();
  const cssByTab = new Map();
  let activeTabs = initialTabs;

  function worldFor(tabId) {
    if (!worlds.has(tabId)) {
      worlds.set(tabId, { __AGENT_BUBBLES__: undefined, __AB_EXT_MOUNT__: undefined });
    }
    return worlds.get(tabId);
  }

  function runInWorld(world, fn, args = []) {
    const runner = new Function('window', 'globalThis', `return (${fn.toString()})(...arguments[2]);`);
    return runner(world, world, args);
  }

  return {
    setActiveTabs(nextTabs) {
      activeTabs = nextTabs;
    },
    api: {
      tabs: {
        async query() {
          return activeTabs;
        },
      },
      storage: {
        local: {
          async get(key) {
            return storage.has(key) ? { [key]: structuredClone(storage.get(key)) } : {};
          },
          async set(obj) {
            for (const [k, v] of Object.entries(obj)) storage.set(k, structuredClone(v));
          },
        },
      },
      scripting: {
        async insertCSS({ target, files }) {
          const list = cssByTab.get(target.tabId) ?? [];
          list.push(...files);
          cssByTab.set(target.tabId, list);
        },
        async removeCSS({ target, files }) {
          const list = cssByTab.get(target.tabId) ?? [];
          cssByTab.set(target.tabId, list.filter(item => !files.includes(item)));
        },
        async executeScript({ target, world, files, func, args = [] }) {
          assert.equal(world, 'ISOLATED');
          const page = worldFor(target.tabId);
          if (files) {
            assert.deepEqual(files, [RUNTIME_JS_FILE]);
            page.__AB_EXT_MOUNT__ = recipe => {
              page.__AGENT_BUBBLES__?.destroy?.();
              page.__AGENT_BUBBLES__ = {
                getRecipe: () => recipe,
                destroy() {
                  delete page.__AGENT_BUBBLES__;
                },
              };
              return true;
            };
            return [{ result: undefined }];
          }
          return [{ result: runInWorld(page, func, args) }];
        },
      },
    },
    cssCount: tabId => (cssByTab.get(tabId) ?? []).filter(f => f === RUNTIME_CSS_FILE).length,
  };
}

test('buildExtension({ target: "firefox" }) generates strict Firefox MV3 manifest without modifying source manifest', async t => {
  assert.deepEqual(EXTENSION_TARGETS, ['chromium', 'firefox']);
  assert.equal(DEFAULT_EXTENSION_OUT.chromium, 'dist-extension');
  assert.equal(DEFAULT_EXTENSION_OUT.firefox, 'dist-extension-firefox');
  assert.equal(DEFAULT_ZIP_OUT.chromium, 'dist/agent-bubbles-extension.zip');
  assert.equal(DEFAULT_ZIP_OUT.firefox, 'dist/agent-bubbles-extension-firefox.zip');

  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-ff-build-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  const chromiumOut = join(tmp, 'dist-extension');
  const firefoxOut = join(tmp, 'dist-extension-firefox');

  const chromiumResult = await buildExtension({ target: 'chromium', out: chromiumOut });
  const firefoxResult = await buildExtension({ target: 'firefox', out: firefoxOut });

  assert.equal(chromiumResult.target, 'chromium');
  assert.equal(firefoxResult.target, 'firefox');
  assert.deepEqual(firefoxResult.files, chromiumResult.files);
  assert.ok(firefoxResult.files.includes('src/core/share.mjs'), 'Firefox MV3 build should include browser-safe share codec');

  // Source extension/manifest.json and Chromium build must remain free of Firefox-only keys.
  const sourceManifest = JSON.parse(readFileSync(join(root, 'extension/manifest.json'), 'utf8'));
  assert.equal(sourceManifest.browser_specific_settings, undefined);

  const chromiumManifest = JSON.parse(readFileSync(join(chromiumOut, 'manifest.json'), 'utf8'));
  assertStrictManifestSecurity(chromiumManifest);
  assert.equal(chromiumManifest.browser_specific_settings, undefined);

  // Firefox MV3 manifest includes gecko settings while preserving exact permissions and strict CSP.
  const firefoxManifest = JSON.parse(readFileSync(join(firefoxOut, 'manifest.json'), 'utf8'));
  assertStrictManifestSecurity(firefoxManifest);
  assert.deepEqual(firefoxManifest.browser_specific_settings, {
    gecko: {
      id: 'agent-bubbles@fly-pluche.github.io',
      strict_min_version: '121.0',
      data_collection_permissions: {
        required: ['none'],
      },
    },
  });
  assert.deepEqual(firefoxManifest.browser_specific_settings.gecko, {
    id: FIREFOX_GECKO_SETTINGS.id,
    strict_min_version: FIREFOX_GECKO_SETTINGS.strict_min_version,
    data_collection_permissions: {
      required: [...FIREFOX_GECKO_SETTINGS.data_collection_permissions.required],
    },
  });

  // Rebuilding into the same Firefox output directory succeeds cleanly.
  const rebuilt = await buildExtension({ target: 'firefox', out: firefoxOut });
  assert.deepEqual(rebuilt.files, firefoxResult.files);

  // CLI --target firefox --out works and unknown targets fail cleanly.
  const cliOut = join(tmp, 'cli-firefox');
  const stdout = execFileSync(
    process.execPath,
    [join(root, 'scripts/build-extension.mjs'), '--target', 'firefox', '--out', cliOut],
    { encoding: 'utf8' }
  );
  assert.match(stdout, /firefox/i);
  const cliManifest = JSON.parse(readFileSync(join(cliOut, 'manifest.json'), 'utf8'));
  assert.deepEqual(cliManifest, firefoxManifest);

  await assert.rejects(() => buildExtension({ target: 'safari', out: join(tmp, 'bad') }), /Unsupported extension target/);
});

test('packageExtension({ target: "firefox" }) creates deterministic CRC-verified zip with gecko manifest and untouched siblings', async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-ff-zip-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  const outDir = join(tmp, 'dist');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'keep-sibling.txt'), 'sibling intact');

  const chromiumZip = join(outDir, 'agent-bubbles-extension.zip');
  const firefoxZip = join(outDir, 'agent-bubbles-extension-firefox.zip');

  const chromePkg = await packageExtension({ target: 'chromium', out: chromiumZip });
  const ffPkg1 = await packageExtension({ target: 'firefox', out: firefoxZip });
  const ffBuf1 = readFileSync(firefoxZip);

  assert.equal(ffPkg1.target, 'firefox');
  assert.equal(ffPkg1.out, firefoxZip);
  assert.deepEqual(ffPkg1.files, chromePkg.files);
  assert.equal(readFileSync(join(outDir, 'keep-sibling.txt'), 'utf8'), 'sibling intact');

  // Verify CRC-32 and archived manifest contents inside Firefox zip.
  const archivedFiles = verifyZipBuffer(ffBuf1, ffPkg1.files);
  assert.ok(archivedFiles.includes('manifest.json'));
  const zippedManifest = JSON.parse(readZipEntry(ffBuf1, 'manifest.json').toString('utf8'));
  assertStrictManifestSecurity(zippedManifest);
  assert.deepEqual(zippedManifest.browser_specific_settings, {
    gecko: {
      id: 'agent-bubbles@fly-pluche.github.io',
      strict_min_version: '121.0',
      data_collection_permissions: {
        required: ['none'],
      },
    },
  });

  // Verify deterministic SHA-256 across repeated Firefox packaging runs and distinct hash from Chromium zip.
  const ffPkg2 = await packageExtension({ target: 'firefox', out: firefoxZip });
  assert.equal(ffPkg2.sha256, ffPkg1.sha256);
  assert.deepEqual(readFileSync(firefoxZip), ffBuf1);
  assert.notEqual(ffPkg1.sha256, chromePkg.sha256);

  // Verify CLI packaging for Firefox target.
  const cliZip = join(outDir, 'cli-firefox.zip');
  const stdout = execFileSync(
    process.execPath,
    [join(root, 'scripts/package-extension.mjs'), '--target', 'firefox', '--out', cliZip],
    { encoding: 'utf8' }
  );
  assert.match(stdout, /firefox/i);
  const cliBuf = readFileSync(cliZip);
  verifyZipBuffer(cliBuf, ffPkg1.files);
  assert.deepEqual(cliBuf, ffBuf1);

  await assert.rejects(
    () => packageExtension({ target: 'opera', out: join(outDir, 'bad.zip') }),
    /Unsupported extension target/
  );
});

test('controller works via Firefox globalThis.browser and strictly sanitizes per-site theme preferences across hosts', async () => {
  const catalogIds = new Set(THEME_PAGES.map(page => page.id));
  const mock = createMockFirefoxApi([{ id: 11, url: 'https://claude.ai/chat/abc', status: 'complete' }]);
  const prevBrowser = globalThis.browser;
  const prevChrome = globalThis.chrome;

  try {
    globalThis.browser = mock.api;
    delete globalThis.chrome;

    // Default API resolution uses globalThis.browser when chromeApi argument is omitted.
    const tab = await getActiveTab();
    assert.equal(tab.id, 11);

    const probe = await probeTabState(undefined, tab);
    assert.equal(probe.status, 'ready');
    assert.equal(probe.tabInfo.hostLabel, 'Claude');

    const recipe = normalizeRecipe({ basePreset: 'imessage' }, { strict: true });

    // Apply different themes across ChatGPT, Claude, Grok, Qwen, Copilot, and Meta AI via globalThis.browser.
    const matrix = [
      [{ id: 21, url: 'https://chatgpt.com/c/1', status: 'complete' }, 'imessage'],
      [{ id: 22, url: 'https://claude.ai/chat/2', status: 'complete' }, 'kyoto-autumn'],
      [{ id: 23, url: 'https://grok.com/chat/3', status: 'complete' }, 'starship'],
      [{ id: 24, url: 'https://chat.qwen.ai/c/4', status: 'complete' }, 'whale-fall'],
      [{ id: 25, url: 'https://copilot.microsoft.com/chats/5', status: 'complete' }, 'tokyo-rain'],
      [{ id: 26, url: 'https://www.meta.ai/prompt/6', status: 'complete' }, 'firefly-forest'],
    ];
    for (const [siteTab, themeId] of matrix) {
      const applied = await applyThemeToTab(undefined, siteTab, recipe, {
        themeId,
        validThemeIds: catalogIds,
      });
      assert.equal(applied.ok, true);
      assert.equal(mock.cssCount(siteTab.id), 1);
    }

    // Tamper with storage to inject unknown origins, prototype pollution, oversized entries, and unknown theme IDs.
    const hugeTampered = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":"imessage","prototype":"imessage",' +
      '"https://evil.example":"imessage","http://grok.com":"starship",' +
      '"https://chatgpt.com":"imessage","https://claude.ai":"kyoto-autumn",' +
      '"https://grok.com":"starship","https://chat.qwen.ai":"whale-fall",' +
      '"https://copilot.microsoft.com":"tokyo-rain","https://www.meta.ai":"firefly-forest",' +
      '"https://meta.ai":"starship","https://microsoft.com":"starship",' +
      '"https://gemini.google.com":"not-a-real-theme","https://chat.deepseek.com":"../evil"}'
    );
    for (let i = 0; i < 300; i++) {
      hugeTampered[`https://spam-${i}.example`] = 'imessage';
    }

    await mock.api.storage.local.set({
      [STORAGE_KEY]: {
        siteThemes: hugeTampered,
        selectedThemeId: 'cyber-neon',
      },
    });

    const loaded = await loadState(undefined, { validThemeIds: catalogIds });
    assert.deepEqual(loaded.siteThemes, {
      'https://chatgpt.com': 'imessage',
      'https://claude.ai': 'kyoto-autumn',
      'https://grok.com': 'starship',
      'https://chat.qwen.ai': 'whale-fall',
      'https://copilot.microsoft.com': 'tokyo-rain',
      'https://www.meta.ai': 'firefly-forest',
    });
    assert.ok(Object.keys(loaded.siteThemes).length <= MAX_SITE_THEMES);
    assert.equal(({}).polluted, undefined);
    assert.equal(getSiteTheme(loaded.siteThemes, 'https://gemini.google.com', catalogIds), null);
    assert.equal(getSiteTheme(loaded.siteThemes, 'https://claude.ai', catalogIds), 'kyoto-autumn');

    // Saving a patch preserves valid siteThemes and strips invalid additions.
    const saved = await saveState(
      undefined,
      {
        siteThemes: {
          ...loaded.siteThemes,
          'https://www.perplexity.ai': 'bogus-theme',
          'https://unknown.host': 'starship',
        },
      },
      { validThemeIds: catalogIds }
    );
    assert.deepEqual(saved.siteThemes, loaded.siteThemes);
    assert.equal(sanitizeSiteThemes(null, catalogIds) && Object.keys(sanitizeSiteThemes(null, catalogIds)).length, 0);
    assert.equal(SUPPORTED_ORIGINS.length, 12);

    // Removing theme from Claude cleans CSS while preserving Claude's remembered preference.
    const removed = await removeThemeFromTab(undefined, matrix[1][0]);
    assert.equal(removed.ok, true);
    assert.equal(mock.cssCount(22), 0);
    assert.equal((await loadState(undefined, { validThemeIds: catalogIds })).siteThemes['https://claude.ai'], 'kyoto-autumn');
  } finally {
    if (prevBrowser === undefined) delete globalThis.browser;
    else globalThis.browser = prevBrowser;
    if (prevChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = prevChrome;
  }
});

test('built Firefox MV3 popup pre-selects per-site themes without auto-injecting, renders localized hint + safe Studio link, and has zero overflow or CSP errors', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-ff-popup-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const out = join(tmp, 'dist-extension-firefox');
  await buildExtension({ target: 'firefox', out });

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

  // Serve unmodified built files PLUS an external-script test boot harness (obeying strict CSP script-src 'self')
  // so we can verify cold-start init() with pre-seeded Firefox globalThis.browser storage across multiple hosts.
  const mockBrowserScript = `
(() => {
  const params = new URLSearchParams(location.search);
  const hostKey = params.get('host') || 'claude';
  const hostMap = {
    claude: { id: 101, url: 'https://claude.ai/chat/demo', status: 'complete' },
    chatgpt: { id: 102, url: 'https://chatgpt.com/c/demo', status: 'complete' },
    grok: { id: 103, url: 'https://grok.com/chat/demo', status: 'complete' },
    perplexity: { id: 104, url: 'https://www.perplexity.ai/search/demo', status: 'complete' },
    copilot: { id: 105, url: 'https://copilot.microsoft.com/chats/demo', status: 'complete' },
    metaAi: { id: 106, url: 'https://www.meta.ai/prompt/demo', status: 'complete' },
    generic: { id: 107, url: 'https://example.com/articles/demo', status: 'complete' },
    restricted: { id: 108, url: 'chrome://extensions/', status: 'complete' },
  };
  const activeTab = hostMap[hostKey] || hostMap.claude;
  const legacyCustom = params.get('legacyCustom') === '1';
  const store = {
    agentBubblesExtensionState: {
      lang: params.get('lang') || 'en',
      selectedThemeId: legacyCustom ? '__custom__' : 'cyber-neon',
      ...(legacyCustom ? {
        customRecipe: {
          name: 'Migrated Legacy Glow',
          recipe: {
            basePreset: 'cyber-neon',
            mode: 'dark',
            surface: { shape: 'sharp', border: 'glow-thin', colorSource: 'custom', accent: '#00e5ff', opacity: 0.9 },
          },
        },
      } : {}),
      pinnedThemes: [],
      modeOverride: 'auto',
      quickOverrides: { opacity: null, blur: null, zen: null, mascotOff: null },
      appliedTabs: {},
      siteThemes: legacyCustom ? {} : {
        'https://chatgpt.com': 'imessage',
        'https://claude.ai': 'kyoto-autumn',
        'https://grok.com': 'starship',
        'https://copilot.microsoft.com': 'tokyo-rain',
        'https://www.meta.ai': 'firefly-forest',
        'https://evil.example': 'starship',
      },
    },
  };
  const telemetry = {
    insertCssCount: 0,
    mountCalls: [],
    probeCount: 0,
  };
  globalThis.__TEST_TELEMETRY__ = telemetry;
  globalThis.__TEST_STORE__ = store;
  globalThis.browser = {
    tabs: {
      async query() {
        return [activeTab];
      },
    },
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
    scripting: {
      async insertCSS() {
        telemetry.insertCssCount++;
      },
      async removeCSS() {},
      async executeScript({ func, args = [] }) {
        if (!func) return [{ result: undefined }];
        if (func.name === 'probePageRuntime') {
          telemetry.probeCount++;
          return [{ result: { active: false, hasMount: true, activePreset: null } }];
        }
        if (func.name === 'mountPageRecipe') {
          telemetry.mountCalls.push(structuredClone(args[0]));
          return [{ result: { ok: true, missingMount: false, active: true } }];
        }
        if (func.name === 'unmountPageRuntime') {
          return [{ result: { hadRuntime: true, active: false } }];
        }
        return [{ result: undefined }];
      },
    },
  };
})();
`;

  const rawPopupHtml = readFileSync(join(out, 'popup/popup.html'), 'utf8');
  const testBootHtml = rawPopupHtml.replace(
    '<script type="module" src="popup.mjs"></script>',
    '<script src="test-mock-browser.js"></script>\n  <script type="module" src="popup.mjs"></script>'
  );

  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = url.pathname;
    if (pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    if (pathname === '/popup/test-boot.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': STRICT_MV3_CSP,
      });
      res.end(testBootHtml);
      return;
    }
    if (pathname === '/popup/test-mock-browser.js') {
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Security-Policy': STRICT_MV3_CSP,
      });
      res.end(mockBrowserScript);
      return;
    }
    const filePath = resolve(out, pathname.replace(/^\/+/, ''));
    if (!filePath.startsWith(out + '/') || !existsSync(filePath)) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream',
      'Content-Security-Policy': STRICT_MV3_CSP,
    });
    res.end(readFileSync(filePath));
  });
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => new Promise(resolveClose => { server.close(resolveClose); server.closeAllConnections(); }));
  const { port } = server.address();

  // Part A: Unmodified built popup.html renders cleanly with safe Studio link and zero overflow.
  {
    const { evaluate, waitFor, errors } = await openTestPage(t, `http://127.0.0.1:${port}/popup/popup.html`, { monitor: true });
    await waitFor(`document.querySelectorAll(".theme-item").length === ${THEME_PAGES.length}`);

    const res = await evaluate(`(() => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      const link = document.getElementById('studio-link');
      check(Boolean(link), 'Missing #studio-link');
      check(link.getAttribute('rel') === 'noopener noreferrer', 'Studio link must have rel="noopener noreferrer"');
      check(link.getAttribute('target') === '_blank', 'Studio link must open in new tab');
      check(link.href === ${JSON.stringify(`${STUDIO_BASE_URL}themes/harness-focus/`)}, 'Initial Studio link href mismatch: ' + link.href);

      // Selecting an aliased theme updates Studio link to its real deployed slug page.
      document.querySelector('.theme-item[data-theme-id="obsidian-starlight-cyber"]').click();
      check(link.href === ${JSON.stringify(`${STUDIO_BASE_URL}themes/starlight/`)}, 'Aliased theme should link to /themes/starlight/, got ' + link.href);

      // Layout check: zero horizontal overflow & footer 2x2 buttons do not overlap.
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Popup has horizontal overflow');
      const importRect = document.getElementById('import-btn').getBoundingClientRect();
      const pasteRect = document.getElementById('paste-toggle-btn').getBoundingClientRect();
      const copyRect = document.getElementById('copy-share-btn').getBoundingClientRect();
      const studioRect = link.getBoundingClientRect();
      const popupRect = document.querySelector('.popup').getBoundingClientRect();
      check(importRect.right <= pasteRect.left + 1, 'Import and Paste buttons overlap');
      check(copyRect.right <= studioRect.left + 1, 'Copy #r= and Studio buttons overlap');
      check(importRect.right <= studioRect.left + 1, 'Footer buttons overlap');
      check(studioRect.right <= popupRect.right + 1, 'Studio link exceeds popup width');
      check(Boolean(document.getElementById('theme-mini-preview') && document.getElementById('preview-composer')), 'Firefox popup missing live mini-chat preview');
      return { ok: true, href: link.href };
    })()`);

    assert.equal(res.ok, true);
    assert.deepEqual(errors, []);
  }

  // Part B: Cold-start init() on Claude via Firefox globalThis.browser pre-selects kyoto-autumn,
  // shows localized hint in EN & ZH, never auto-injects, and updates remembered theme on Apply.
  {
    const { evaluate, waitFor, errors } = await openTestPage(
      t,
      `http://127.0.0.1:${port}/popup/test-boot.html?host=claude&lang=en`,
      { monitor: true }
    );
    await waitFor('document.getElementById("site-theme-hint") && !document.getElementById("site-theme-hint").hidden');

    const res = await evaluate(`(async () => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      const tick = () => new Promise(r => setTimeout(r, 25));

      const hint = document.getElementById('site-theme-hint');
      const link = document.getElementById('studio-link');
      const selectedCard = document.querySelector('.theme-item[aria-checked="true"]');

      check(selectedCard?.dataset.themeId === 'kyoto-autumn', 'Expected Claude to pre-select kyoto-autumn, got ' + selectedCard?.dataset.themeId);
      check(hint.hidden === false && hint.textContent === 'Last used on Claude', 'Expected EN per-site hint, got ' + hint.textContent);
      check(document.getElementById('host-compat-badge').textContent === 'Claude · Ready', 'Expected Claude · Ready host badge, got ' + document.getElementById('host-compat-badge').textContent);
      check(document.getElementById('host-compat-badge').dataset.compat === 'supported', 'Expected supported host compat dataset');
      check(/^(AAA|AA) · \\d+\\.\\d:1$/.test(document.getElementById('preview-wcag-badge').textContent), 'Expected live WCAG contrast badge');
      check(link.href === ${JSON.stringify(`${STUDIO_BASE_URL}themes/kyoto-autumn/`)}, 'Expected Studio link for kyoto-autumn, got ' + link.href);
      check(link.getAttribute('rel') === 'noopener noreferrer', 'Expected rel=noopener noreferrer');

      // CRITICAL SECURITY INVARIANT: popup open NEVER auto-injects CSS or runtime into page.
      check(globalThis.__TEST_TELEMETRY__.insertCssCount === 0, 'Must never auto-insert CSS on popup open');
      check(globalThis.__TEST_TELEMETRY__.mountCalls.length === 0, 'Must never auto-mount theme on popup open');

      // Layout check in EN with hint badge visible.
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'EN popup has horizontal overflow');
      const hintRect = hint.getBoundingClientRect();
      const toolsRect = document.querySelector('.hero-tools').getBoundingClientRect();
      check(hintRect.width > 0 && hintRect.right <= toolsRect.left + 1, 'Site hint overlaps hero tools');

      // Switch language to ZH and verify localized hint + Studio button + zero overflow.
      document.querySelector('.lang-btn[data-lang="zh"]').click();
      await tick();
      check(hint.hidden === false && hint.textContent === '上次在 Claude 使用', 'Expected ZH per-site hint, got ' + hint.textContent);
      check(document.getElementById('studio-link-label').textContent === '在 Studio 微调', 'Expected ZH Studio button label');
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'ZH popup has horizontal overflow');

      // Selecting another theme hides the site hint and updates the Studio link.
      document.querySelector('.theme-item[data-theme-id="whale-fall"]').click();
      await tick();
      check(hint.hidden === true, 'Hint should hide when selecting a different theme');
      check(link.href === ${JSON.stringify(`${STUDIO_BASE_URL}themes/whale-fall/`)}, 'Studio link should follow whale-fall');

      // Clicking Apply mounts whale-fall and updates remembered site theme for Claude.
      document.getElementById('apply-btn').click();
      await tick();
      check(globalThis.__TEST_TELEMETRY__.mountCalls.length === 1, 'Expected 1 mount call after user click');
      check(globalThis.__TEST_STORE__.agentBubblesExtensionState.siteThemes['https://claude.ai'] === 'whale-fall', 'siteThemes should update on Apply');
      check(hint.hidden === false && hint.textContent === '上次在 Claude 使用', 'Hint should reappear for newly applied theme');
      check(document.getElementById('host-compat-badge').textContent === 'Claude · 已生效', 'Expected ZH Claude · 已生效 host badge, got ' + document.getElementById('host-compat-badge').textContent);

      return { ok: true };
    })()`);

    assert.equal(res.ok, true);
    assert.deepEqual(errors, []);
  }

  // Part C: Cold-start init() on Grok and Perplexity verifies host isolation and clean fallback.
  {
    const { evaluate, waitFor, errors } = await openTestPage(
      t,
      `http://127.0.0.1:${port}/popup/test-boot.html?host=grok&lang=en`,
      { monitor: true }
    );
    await waitFor('document.getElementById("site-theme-hint") && !document.getElementById("site-theme-hint").hidden');

    const grokRes = await evaluate(`(() => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      check(document.querySelector('.theme-item[aria-checked="true"]')?.dataset.themeId === 'starship', 'Grok should pre-select starship');
      check(document.getElementById('site-theme-hint').textContent === 'Last used on Grok', 'Grok hint mismatch');
      check(document.getElementById('studio-link').href === ${JSON.stringify(`${STUDIO_BASE_URL}themes/starship/`)}, 'Grok Studio link mismatch');
      check(globalThis.__TEST_TELEMETRY__.mountCalls.length === 0, 'Grok must never auto-inject');
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Grok popup overflow');
      return { ok: true };
    })()`);
    assert.equal(grokRes.ok, true);
    assert.deepEqual(errors, []);
  }

  {
    const { evaluate, waitFor, errors } = await openTestPage(
      t,
      `http://127.0.0.1:${port}/popup/test-boot.html?host=perplexity&lang=en`,
      { monitor: true }
    );
    await waitFor('document.getElementById("status-text").textContent.includes("Perplexity")');

    const perpRes = await evaluate(`(() => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      check(document.querySelector('.theme-item[aria-checked="true"]')?.dataset.themeId === 'cyber-neon', 'Perplexity should fall back to selectedThemeId');
      check(document.getElementById('site-theme-hint').hidden === true, 'Perplexity without saved site theme should hide hint');
      check(document.getElementById('studio-link').href === ${JSON.stringify(`${STUDIO_BASE_URL}themes/cyber-neon/`)}, 'Perplexity Studio link mismatch');
      check(globalThis.__TEST_TELEMETRY__.mountCalls.length === 0, 'Perplexity must never auto-inject');
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Perplexity popup overflow');
      return { ok: true };
    })()`);
    assert.equal(perpRes.ok, true);
    assert.deepEqual(errors, []);
  }

  // Part D: Cold-start init() on Copilot and Meta AI verifies per-site pre-selection without auto-injecting.
  for (const [hostParam, expectedTheme, expectedHint] of [
    ['copilot', 'tokyo-rain', 'Last used on Copilot'],
    ['metaAi', 'firefly-forest', 'Last used on Meta AI'],
  ]) {
    const { evaluate, waitFor, errors } = await openTestPage(
      t,
      `http://127.0.0.1:${port}/popup/test-boot.html?host=${hostParam}&lang=en`,
      { monitor: true }
    );
    await waitFor('document.getElementById("site-theme-hint") && !document.getElementById("site-theme-hint").hidden');

    const hostRes = await evaluate(`(() => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      check(document.querySelector('.theme-item[aria-checked="true"]')?.dataset.themeId === ${JSON.stringify(expectedTheme)}, 'Expected ' + ${JSON.stringify(expectedTheme)});
      check(document.getElementById('site-theme-hint').textContent === ${JSON.stringify(expectedHint)}, 'Hint mismatch: ' + document.getElementById('site-theme-hint').textContent);
      check(globalThis.__TEST_TELEMETRY__.mountCalls.length === 0, 'Must never auto-inject on ' + ${JSON.stringify(hostParam)});
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Popup overflow on ' + ${JSON.stringify(hostParam)});
      return { ok: true };
    })()`);
    assert.equal(hostRes.ok, true);
    assert.deepEqual(errors, []);
  }

  // Part E: Generic & restricted tabs show crisp non-supported host compatibility badges with Apply disabled.
  for (const [hostParam, expectedCompat, expectedEn, expectedZh] of [
    ['generic', 'generic', 'Generic page', '普通网页'],
    ['restricted', 'restricted', 'Restricted page', '受限页面'],
  ]) {
    const { evaluate, waitFor, errors } = await openTestPage(
      t,
      `http://127.0.0.1:${port}/popup/test-boot.html?host=${hostParam}&lang=en`,
      { monitor: true }
    );
    await waitFor(`document.getElementById("host-compat-badge")?.dataset.compat === ${JSON.stringify(expectedCompat)}`);

    const compatRes = await evaluate(`(async () => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      const tick = () => new Promise(r => setTimeout(r, 20));
      const badge = document.getElementById('host-compat-badge');
      check(badge.textContent === ${JSON.stringify(expectedEn)}, 'Expected EN badge ' + ${JSON.stringify(expectedEn)} + ', got ' + badge.textContent);
      check(document.getElementById('apply-btn').disabled === true, 'Apply must be disabled on non-supported page');
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'EN overflow on ' + ${JSON.stringify(hostParam)});

      document.querySelector('.lang-btn[data-lang="zh"]').click();
      await tick();
      check(badge.textContent === ${JSON.stringify(expectedZh)}, 'Expected ZH badge ' + ${JSON.stringify(expectedZh)} + ', got ' + badge.textContent);
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'ZH overflow on ' + ${JSON.stringify(hostParam)});
      return { ok: true };
    })()`);
    assert.equal(compatRes.ok, true);
    assert.deepEqual(errors, []);
  }

  // Part F: Cold-start migration from legacy single customRecipe + __custom__ selection remembers per-site on Apply.
  {
    const { evaluate, waitFor, errors } = await openTestPage(
      t,
      `http://127.0.0.1:${port}/popup/test-boot.html?host=chatgpt&lang=en&legacyCustom=1`,
      { monitor: true }
    );
    await waitFor('document.querySelectorAll(".custom-recipe-card").length === 1');

    const migratedRes = await evaluate(`(async () => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      const tick = () => new Promise(r => setTimeout(r, 25));
      const card = document.querySelector('.custom-recipe-card');
      check(card?.dataset.themeId === 'custom-legacy', 'Expected legacy customRecipe to migrate to custom-legacy, got ' + card?.dataset.themeId);
      check(document.getElementById('selected-name').textContent === 'Migrated Legacy Glow', 'Expected migrated title in hero');
      check(document.getElementById('custom-count').textContent === '1', 'Expected Custom badge to show 1');
      check(document.getElementById('host-compat-badge').textContent === 'ChatGPT · Ready', 'Expected ChatGPT · Ready badge');
      check(globalThis.__TEST_TELEMETRY__.mountCalls.length === 0, 'Migration must never auto-inject');

      document.getElementById('apply-btn').click();
      await tick();
      check(globalThis.__TEST_STORE__.agentBubblesExtensionState.siteThemes['https://chatgpt.com'] === 'custom-legacy', 'Named custom recipe should be remembered per-site on Apply');
      check(document.getElementById('site-theme-hint').hidden === false && document.getElementById('site-theme-hint').textContent === 'Last used on ChatGPT', 'Per-site hint should appear for applied custom recipe');
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Overflow after legacy custom migration');
      return { ok: true };
    })()`);
    assert.equal(migratedRes.ok, true);
    assert.deepEqual(errors, []);
  }
});

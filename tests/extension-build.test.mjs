import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { buildExtension } from '../scripts/build-extension.mjs';
import { SUPPORTED_ORIGINS } from '../extension/controller.mjs';
import { createZipBuffer, packageExtension, verifyZipBuffer } from '../scripts/package-extension.mjs';
import { compileThemeCss } from '../src/core/compile.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { swatchColors } from '../playground/swatches.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function readPngDimensions(buffer) {
  assert.deepEqual(buffer.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(buffer.subarray(12, 16).toString('ascii'), 'IHDR');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function stripBlockComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

test('buildExtension creates a self-contained MV3 package with strict manifest, icons, attribution and valid syntax', async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-build-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const out = join(tmp, 'dist-extension');

  const result = await buildExtension({ out });
  assert.equal(result.out, out);

  const fileSet = new Set(result.files);
  for (const required of [
    'manifest.json',
    'LICENSE',
    'ATTRIBUTION.md',
    'runtime/theme.css',
    'runtime/runtime.js',
    'popup/catalog.mjs',
    'popup/controller.mjs',
    'popup/i18n.mjs',
    'popup/popup.css',
    'popup/popup.html',
    'popup/popup.mjs',
    'popup/recipe-import.mjs',
    'icons/icon-16.png',
    'icons/icon-32.png',
    'icons/icon-48.png',
    'icons/icon-128.png',
    'assets/avatars/gemini-idle.webp',
    'assets/avatars/claude-idle.webp',
    'assets/avatars/chatgpt-idle.webp',
    'assets/avatars/deepseek-idle.webp',
    'assets/avatars/qwen-idle.svg',
    'assets/avatars/grok-idle.svg',
    'assets/avatars/kimi-idle.svg',
    'assets/scenes/starship.svg',
    'assets/scenes/whale-fall.svg',
    'assets/scenes/tokyo-rain.svg',
    'assets/scenes/kyoto-autumn.svg',
    'assets/scenes/firefly-forest.svg',
    'assets/scenes/liquid-glass.svg',
    'assets/scenes/sakura-rain.svg',
    'assets/scenes/starlight.svg',
    'assets/scenes/snowfall.svg',
    'assets/scenes/pixel-starlight.svg',
    'src/core/recipe.mjs',
    'src/core/contrast.mjs',
    'src/core/validate.mjs',
    'src/core/harmony.mjs',
  ]) {
    assert.ok(fileSet.has(required), 'Missing built file: ' + required);
  }

  const expectedWebps = [
    'assets/avatars/chatgpt-idle.webp',
    'assets/avatars/claude-idle.webp',
    'assets/avatars/deepseek-idle.webp',
    'assets/avatars/gemini-idle.webp',
  ];
  assert.deepEqual(result.files.filter(f => /\.webp$/i.test(f)).sort(), expectedWebps, 'Chromium extension build must include the 4 default chibi WebP avatars');

  // Verify self-contained harmony module imports and synthesizes cleanly from both Chromium and Firefox builds.
  const firefoxOut = join(tmp, 'dist-extension-firefox');
  const firefoxResult = await buildExtension({ target: 'firefox', out: firefoxOut });
  assert.deepEqual(firefoxResult.files.filter(f => /\.webp$/i.test(f)).sort(), expectedWebps, 'Firefox extension build must include the 4 default chibi WebP avatars');
  assert.ok(firefoxResult.files.includes('src/core/harmony.mjs'), 'Firefox build missing src/core/harmony.mjs');
  assert.ok(firefoxResult.files.includes('src/core/validate.mjs'), 'Firefox build missing src/core/validate.mjs');
  for (const [label, dir] of [['chromium', out], ['firefox', firefoxOut]]) {
    const builtHarmony = await import(pathToFileURL(join(dir, 'src/core/harmony.mjs')).href);
    const synth = builtHarmony.generateHarmonyTheme({
      seed: '#7c3aed',
      harmony: 'triadic',
      vibe: 'cyber',
      mode: 'dark',
      contrastTarget: 'AAA',
    });
    assert.equal(synth.seed, '#7c3aed', `${label} harmony seed mismatch`);
    assert.ok(synth.contrast.dark.minRatio >= 7.0, `${label} harmony dark AAA ratio < 7.0`);
    assert.ok(synth.contrast.light.minRatio >= 7.0, `${label} harmony light AAA ratio < 7.0`);
  }

  // Verify manifest permissions and strict security boundaries.
  const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, pkg.version);
  assert.ok(manifest.description.length <= 132, 'Manifest description should stay within store limit');
  for (const platform of ['ChatGPT', 'Gemini', 'Claude', 'DeepSeek', 'Perplexity', 'Grok', 'Qwen', 'Mistral', 'Poe', 'Kimi', 'Copilot', 'Meta AI']) {
    assert.ok(manifest.description.includes(platform), `Expected ${platform} in manifest description`);
  }
  const allowedPerms = new Set(['activeTab', 'scripting', 'storage']);
  assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'scripting', 'storage']);
  for (const perm of manifest.permissions) {
    assert.ok(allowedPerms.has(perm), 'Disallowed manifest permission: ' + perm);
  }
  const expectedOptionalHosts = SUPPORTED_ORIGINS.map(origin => `${origin}/*`);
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
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-eval|unsafe-inline|https?:/i);

  // Verify all files referenced by manifest exist and PNG icons are valid.
  assert.ok(fileSet.has(manifest.action.default_popup));
  for (const size of [16, 32, 48, 128]) {
    const iconPath = manifest.icons[String(size)];
    assert.equal(manifest.action.default_icon[String(size)], iconPath);
    const dims = readPngDimensions(readFileSync(join(out, iconPath)));
    assert.deepEqual(dims, { width: size, height: size });
  }

  // Verify every built JS/MJS file passes Node syntax checking.
  for (const file of result.files) {
    if (file.endsWith('.mjs') || file.endsWith('.js')) {
      execFileSync(process.execPath, ['--check', join(out, file)], { stdio: 'pipe' });
    }
  }

  // Rebuilding into the same output directory succeeds cleanly.
  const second = await buildExtension({ out });
  assert.deepEqual(second.files, result.files);
});

test('built runtime bundle follows the integration contract, deduplicates avatars once and loads cleanly in an isolated context', async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'ab-ext-runtime-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const out = join(tmp, 'dist-extension');
  await buildExtension({ out });

  const builtCss = readFileSync(join(out, 'runtime/theme.css'), 'utf8');
  const expectedCss = compileThemeCss({ target: 'generic', bundleAllModules: true });
  assert.equal(builtCss, expectedCss);

  const runtimeJs = readFileSync(join(out, 'runtime/runtime.js'), 'utf8');
  assert.match(runtimeJs, /MIT License/);
  assert.match(runtimeJs, /ATTRIBUTION\.md/);
  assert.match(runtimeJs, /globalThis\.__AB_EXT_MOUNT__\s*=/);
  for (const origin of [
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
  ]) {
    assert.ok(runtimeJs.includes(origin), 'Missing supported origin in built runtime.js: ' + origin);
  }

  // Verify embedded WebP portraits are deduplicated once in the images array.
  const webpMatches = runtimeJs.match(/data:image\/webp;base64,[A-Za-z0-9+/=]+/g) ?? [];
  assert.ok(webpMatches.length >= 10, 'Expected bundled WebP portraits');
  assert.equal(new Set(webpMatches).size, webpMatches.length, 'Each unique WebP should be inlined exactly once');

  // Verify the runtime script evaluates cleanly in a fresh isolated VM context and is idempotent on re-run.
  const sandbox = { console };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(runtimeJs, ctx, { filename: 'runtime.js' });
  assert.equal(typeof sandbox.__AB_EXT_MOUNT__, 'function');
  const firstHook = sandbox.__AB_EXT_MOUNT__;
  vm.runInContext(runtimeJs, ctx, { filename: 'runtime.js' });
  assert.equal(sandbox.__AB_EXT_MOUNT__, firstHook);
});

test('built popup has no remote code, eval or inline scripts and generates all 30 localized themes without hardcoding', async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'ab-ext-catalog-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const out = join(tmp, 'dist-extension');
  const { files } = await buildExtension({ out });

  // Audit popup HTML, CSS and JS for unsafe patterns, layout discipline, preserved IDs or remote loads.
  const popupHtml = readFileSync(join(out, 'popup/popup.html'), 'utf8');
  assert.doesNotMatch(popupHtml, /<script(?![^>]*\bsrc="popup\.mjs")/i);
  assert.doesNotMatch(popupHtml, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(popupHtml, /\sstyle\s*=/i);
  assert.doesNotMatch(popupHtml, /https?:\/\//i);
  for (const id of [
    'apply-btn', 'remove-btn', 'import-btn', 'import-file', 'theme-grid',
    'hero-card', 'hero-scene', 'hero-mascot', 'hero-pin-btn',
    'preview-wcag-badge', 'host-compat-badge', 'finetune-quick-reset',
    'theme-search', 'search-clear', 'filter-bar', 'pinned-count', 'custom-count', 'mode-switch',
    'finetune-toggle-btn', 'finetune-panel', 'finetune-opacity', 'finetune-blur',
    'finetune-zen', 'finetune-mascot-off', 'finetune-reset',
    'seed-toggle', 'seed-drawer', 'seed-color-picker', 'seed-hex-input', 'seed-random',
    'seed-harmony-group', 'seed-vibe-group', 'seed-contrast-group',
    'seed-save-apply', 'seed-copy-link',
  ]) {
    assert.ok(popupHtml.includes(`id="${id}"`), 'Missing expected popup element id: ' + id);
  }

  const popupCss = readFileSync(join(out, 'popup/popup.css'), 'utf8');
  assert.doesNotMatch(popupCss, /https?:\/\/|@import/i);
  // A 100vw/100vh constraint on the root collapses native Chrome popups during first measurement.
  const rootRule = popupCss.match(/html\s*\{([^}]*)\}/)?.[1] ?? '';
  assert.match(rootRule, /width:\s*380px;/);
  assert.doesNotMatch(rootRule, /max-(?:width|height):\s*100v[wh]/);
  assert.match(popupCss, /body\s*\{[^}]*max-height:\s*100vh;[^}]*overflow:\s*hidden;/s);
  assert.match(popupCss, /\.theme-grid\s*\{[^}]*flex:\s*1 1 0;[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto;/s);

  for (const file of files) {
    if (!file.startsWith('popup/') || !file.endsWith('.mjs')) continue;
    const source = stripBlockComments(readFileSync(join(out, file), 'utf8'));
    assert.doesNotMatch(source, /\beval\s*\(|\bnew\s+Function\b/, 'Found dynamic code execution in ' + file);
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/, 'Found network call in ' + file);
    assert.doesNotMatch(source, /\binnerHTML\b|\bouterHTML\b|\binsertAdjacentHTML\b/, 'Found unsafe HTML sink in ' + file);
  }

  // Verify every exported scene and SVG avatar is clean local SVG without scripts or remote URLs.
  for (const file of files) {
    if (!file.startsWith('assets/') || !file.endsWith('.svg')) continue;
    const svg = readFileSync(join(out, file), 'utf8');
    assert.match(svg, /^<svg\b[^>]*xmlns=['"]http:\/\/www\.w3\.org\/2000\/svg['"]/);
    const body = svg.replace(/xmlns=['"]http:\/\/www\.w3\.org\/2000\/svg['"]/, '');
    assert.doesNotMatch(body, /<script|\son[a-z]+\s*=|https?:\/\//i, 'Unsafe content in ' + file);
  }

  // Ensure extension/ source files do not hardcode the 20-theme catalog.
  for (const srcFile of ['popup.mjs', 'popup.html', 'controller.mjs', 'i18n.mjs', 'recipe-import.mjs']) {
    const content = readFileSync(join(root, 'extension', srcFile), 'utf8');
    for (const id of ['obsidian-starlight-cyber', 'night-sakura-velvet', 'arctic-frost-whale', 'retro-arcade-pop', 'kyoto-autumn']) {
      assert.ok(!content.includes(id), `Found hardcoded theme ID ${id} in extension/${srcFile}`);
    }
  }

  // Import generated catalog from the isolated build directory and verify all 30 themes match source recipes.
  const { THEMES } = await import(pathToFileURL(join(out, 'popup/catalog.mjs')).href);
  assert.equal(THEMES.length, 31);
  assert.deepEqual(THEMES.map(item => item.id), THEME_PAGES.map(page => page.id));
  for (const classicId of [
    'catppuccin-mocha', 'tokyo-night-storm', 'rose-pine-moon', 'nord-aurora', 'gruvbox-warm',
    'dracula-prism', 'one-dark-pro', 'solarized-dusk', 'monokai-pro', 'everforest-moss',
  ]) {
    assert.ok(THEMES.some(item => item.id === classicId), `Extension catalog missing developer classic: ${classicId}`);
  }

  const fileSet = new Set(files);
  let themedScenesCount = 0;
  for (let i = 0; i < THEME_PAGES.length; i++) {
    const page = THEME_PAGES[i];
    const item = THEMES[i];
    assert.equal(item.title, page.title);
    assert.equal(item.titleZh, page.titleZh);
    assert.equal(item.previewPersona, page.previewPersona);
    assert.ok(typeof item.avatar === 'string' && item.avatar.startsWith('../assets/avatars/'), page.id);
    assert.ok(fileSet.has(item.avatar.replace(/^\.\.\//, '')), 'Missing avatar file for ' + page.id);
    if (item.scene) {
      themedScenesCount++;
      assert.ok(item.scene.startsWith('../assets/scenes/'), page.id);
      assert.ok(fileSet.has(item.scene.replace(/^\.\.\//, '')), 'Missing scene file for ' + page.id);
    }
    const input = page.preset
      ? { basePreset: page.id, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(readFileSync(join(root, 'examples/recipes', page.id + '.json'), 'utf8'));
    const expected = normalizeRecipe(input, { strict: true });
    assert.deepEqual(item.recipe, expected, page.id);
    assert.deepEqual(item.swatches, swatchColors(page.id, expected.basePreset), page.id);
  }
  assert.ok(themedScenesCount >= 14, 'Expected local scene artwork for flagship and scenic themes');

  // Verify built controller & i18n export all 12 supported origins cleanly.
  const builtController = await import(pathToFileURL(join(out, 'popup/controller.mjs')).href);
  assert.deepEqual(builtController.SUPPORTED_ORIGINS, [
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
  assert.equal(builtController.classifyTabUrl('https://grok.com/chat/1').hostLabel, 'Grok');
  assert.equal(builtController.classifyTabUrl('https://chat.qwen.ai/c/1').hostLabel, 'Qwen');
  assert.equal(builtController.classifyTabUrl('https://chat.mistral.ai/chat/1').hostLabel, 'Mistral');
  assert.equal(builtController.classifyTabUrl('https://poe.com/chat/1').hostLabel, 'Poe');
  assert.equal(builtController.classifyTabUrl('https://www.kimi.com/chat/1').hostLabel, 'Kimi');
  assert.equal(builtController.classifyTabUrl('https://copilot.microsoft.com/chats/1').hostLabel, 'Copilot');
  assert.equal(builtController.classifyTabUrl('https://www.meta.ai/prompt/1').hostLabel, 'Meta AI');
  assert.equal(builtController.classifyTabUrl('https://www.grok.com/').supported, false);
  assert.equal(builtController.classifyTabUrl('https://qwen.ai/').supported, false);
  assert.equal(builtController.classifyTabUrl('https://mistral.ai/').supported, false);
  assert.equal(builtController.classifyTabUrl('https://www.poe.com/').supported, false);
  assert.equal(builtController.classifyTabUrl('https://kimi.com/').supported, false);
  assert.equal(builtController.classifyTabUrl('https://microsoft.com/').supported, false);
  assert.equal(builtController.classifyTabUrl('https://meta.ai/').supported, false);

  const builtI18n = await import(pathToFileURL(join(out, 'popup/i18n.mjs')).href);
  for (const lang of ['zh', 'en']) {
    for (const host of [
      'chatgpt.com', 'gemini.google.com', 'claude.ai', 'chat.deepseek.com',
      'www.perplexity.ai', 'grok.com', 'chat.qwen.ai', 'chat.mistral.ai',
      'poe.com', 'www.kimi.com', 'copilot.microsoft.com', 'www.meta.ai',
    ]) {
      assert.ok(builtI18n.getCopy(lang).statusUnsupported.includes(host), `Built ${lang} i18n missing ${host}`);
    }
  }

  // Verify built recipe-import.mjs resolves its self-contained ../src/core/recipe.mjs cleanly.
  const { parseImportedRecipe } = await import(pathToFileURL(join(out, 'popup/recipe-import.mjs')).href);
  const imported = parseImportedRecipe(JSON.stringify(THEMES[0].recipe));
  assert.deepEqual(imported, THEMES[0].recipe);
});

test('buildExtension refuses unsafe output paths and npm package remains isolated from extension files', async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'ab-ext-guard-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  await assert.rejects(() => buildExtension({ out: '../escape' }), /Invalid extension output path/);
  await assert.rejects(() => buildExtension({ out: join(root, 'src') }), /Refusing to replace a repository directory/);
  await assert.rejects(() => buildExtension({ out: join(root, 'extension') }), /Refusing to replace a repository directory/);

  await assert.rejects(async () => {
    writeFileSync(join(tmp, 'not-a-dir'), 'hi');
    await buildExtension({ out: join(tmp, 'not-a-dir') });
  }, /must be a directory/);

  const populated = join(tmp, 'populated');
  execFileSync(process.execPath, ['-e', `import('node:fs').then(fs => { fs.mkdirSync(${JSON.stringify(populated)}); fs.writeFileSync(${JSON.stringify(join(populated, 'keep.txt'))}, 'x'); })`]);
  await assert.rejects(() => buildExtension({ out: populated }), /outside a previous extension build/);

  // Verify npm pack --dry-run keeps extension sources and built dist-extension isolated from npm tarball.
  const cache = mkdtempSync(join(tmpdir(), 'ab-pack-ext-'));
  t.after(() => rmSync(cache, { recursive: true, force: true }));
  const [pack] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, npm_config_cache: cache },
  }));
  const packedPaths = pack.files.map(file => file.path);
  assert.ok(packedPaths.includes('docs/extension.md'), 'The install guide linked from README should ship with npm');
  for (const path of packedPaths) {
    assert.doesNotMatch(path, /^(?:extension|dist-extension|dist)\//);
    assert.notEqual(path, 'scripts/build-extension.mjs');
    assert.notEqual(path, 'scripts/package-extension.mjs');
    assert.doesNotMatch(path, /^tests\/extension/);
  }
});

test('packageExtension builds a deterministic verified zip without wiping sibling files or leaking into npm pack', async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-zip-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  const outDir = join(tmp, 'dist');
  execFileSync(process.execPath, ['-e', `import('node:fs').then(fs => { fs.mkdirSync(${JSON.stringify(outDir)}, { recursive: true }); fs.writeFileSync(${JSON.stringify(join(outDir, 'theme.css'))}, '/* sibling build */'); })`]);

  const zipPath = join(outDir, 'agent-bubbles-extension.zip');
  const first = await packageExtension({ out: zipPath });
  assert.equal(first.out, zipPath);
  assert.ok(first.bytes > 10000);
  assert.ok(first.files.includes('manifest.json'));
  assert.ok(first.files.includes('runtime/runtime.js'));
  assert.ok(first.files.includes('popup/catalog.mjs'));

  // Sibling file in output dir must survive untouched.
  assert.equal(readFileSync(join(outDir, 'theme.css'), 'utf8'), '/* sibling build */');

  // Verify zip contents in-process via central directory & CRC-32.
  const zipBuf = readFileSync(zipPath);
  const archived = verifyZipBuffer(zipBuf, first.files);
  assert.ok(archived.includes('manifest.json'));
  assert.ok(archived.includes('runtime/runtime.js'));
  assert.ok(archived.includes('popup/catalog.mjs'));

  // Re-packaging from the same built extension directory produces byte-for-byte deterministic output.
  const extDir = join(tmp, 'built-ext');
  await buildExtension({ out: extDir });
  const det1 = await packageExtension({ out: zipPath, extensionDir: extDir });
  const det1Buf = readFileSync(zipPath);
  const det2 = await packageExtension({ out: zipPath, extensionDir: extDir });
  assert.equal(det2.sha256, det1.sha256);
  assert.deepEqual(readFileSync(zipPath), det1Buf);

  // Unsafe output path guards.
  await assert.rejects(() => packageExtension({ out: '../escape.zip' }), /Invalid extension zip output path/);
  await assert.rejects(() => packageExtension({ out: join(tmp, 'not-a-zip.tar') }), /must end with \.zip/);
  await assert.rejects(() => packageExtension({ out: join(root, 'src/bad.zip') }), /repository directory/);
  await assert.rejects(() => packageExtension({ out: 'evil.zip' }), /repository directory/);
  assert.equal(existsSync(join(root, 'evil.zip')), false);
  assert.throws(() => createZipBuffer([{ name: '../escape.txt', data: Buffer.from('x') }]), /Invalid zip entry name/);
  assert.throws(() => createZipBuffer([{ name: 'bad\0name.txt', data: Buffer.from('x') }]), /Invalid zip entry name/);
});

test('built extension popup renders cleanly in Chromium with search, category filters, pins, Quick Mode override and keyboard nav', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-popup-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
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
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    const filePath = resolve(out, pathname.replace(/^\/+/, ''));
    if (!filePath.startsWith(out + '/') || !existsSync(filePath)) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'",
    });
    res.end(readFileSync(filePath));
  });
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => new Promise(resolveClose => { server.close(resolveClose); server.closeAllConnections(); }));
  const { port } = server.address();

  const { evaluate, waitFor, errors } = await openTestPage(t, `http://127.0.0.1:${port}/popup/popup.html`, { monitor: true });
  await waitFor('document.querySelectorAll(".theme-item").length === 31');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const tick = () => new Promise(r => setTimeout(r, 20));

    // Layout & no horizontal overflow.
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Popup has horizontal scroll overflow');
    const filterBar = document.getElementById('filter-bar');
    check(filterBar.scrollWidth <= filterBar.clientWidth + 1, 'Filter bar overflows horizontally');

    // Mock chrome storage + tabs + scripting for interactive persistence & mode-override verification.
    const store = {};
    const appliedRecipes = [];
    const activeTab = { id: 99, url: 'https://www.perplexity.ai/search/demo', status: 'complete' };
    window.chrome = {
      tabs: {
        async query() { return [activeTab]; },
      },
      storage: {
        local: {
          async get(key) { return key in store ? { [key]: structuredClone(store[key]) } : {}; },
          async set(obj) { Object.assign(store, structuredClone(obj)); },
        },
      },
      scripting: {
        async insertCSS() {},
        async removeCSS() {},
        async executeScript({ func, args = [] }) {
          if (!func) return [{ result: undefined }];
          if (func.name === 'probePageRuntime') return [{ result: { active: false, hasMount: true, activePreset: null } }];
          if (func.name === 'mountPageRecipe') {
            appliedRecipes.push(structuredClone(args[0]));
            return [{ result: { ok: true, missingMount: false, active: true } }];
          }
          if (func.name === 'unmountPageRuntime') return [{ result: { hadRuntime: true, active: false } }];
          return [{ result: undefined }];
        },
      },
    };

    // Live search by EN title, ZH title, mood, and ID; '/' focuses and 'Esc' clears.
    const search = document.getElementById('theme-search');
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    check(document.activeElement === search, 'Pressing / should focus search input');

    search.value = '京都';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    check(document.querySelectorAll('.theme-item').length === 1, 'ZH title search should match 1 theme');
    check(document.querySelector('.theme-item').dataset.themeId === 'kyoto-autumn', 'ZH search should match kyoto-autumn');
    check(document.getElementById('theme-count').textContent === '1 / 31', 'Count should show 1 / 31');
    check(document.getElementById('search-clear').hidden === false, 'Search clear button should be visible');

    search.value = 'catppuccin';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    check(document.querySelectorAll('.theme-item').length === 1 && document.querySelector('.theme-item').dataset.themeId === 'catppuccin-mocha', 'Search should match Catppuccin Mocha');

    search.value = 'everforest';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    check(document.querySelectorAll('.theme-item').length === 1 && document.querySelector('.theme-item').dataset.themeId === 'everforest-moss', 'Search should match Everforest Moss');

    search.value = 'whale-fall';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    check(document.querySelectorAll('.theme-item').length === 1, 'ID search should match whale-fall');

    search.value = 'neon';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    check(document.querySelectorAll('.theme-item').length >= 6, 'Mood search for neon should match neon themes');

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    check(search.value === '' && document.querySelectorAll('.theme-item').length === 31, 'Esc should clear search and restore all 31 themes');

    // Category filter pills.
    const clickFilter = id => document.querySelector('.filter-pill[data-filter="' + id + '"]').click();
    clickFilter('pinned');
    check(document.querySelectorAll('.theme-item').length === 0 && Boolean(document.querySelector('.empty-reset-btn')), 'Empty pinned filter should render empty state');
    document.querySelector('.empty-reset-btn').click();
    check(document.querySelectorAll('.theme-item').length === 31, 'Empty reset button should restore All');

    clickFilter('dark');
    const darkCount = document.querySelectorAll('.theme-item').length;
    clickFilter('light');
    const lightCount = document.querySelectorAll('.theme-item').length;
    check(darkCount === 25 && lightCount === 6 && darkCount + lightCount === 31, 'Dark (25) + Light (6) should partition all 31 themes');

    clickFilter('atmospheric');
    const atmoCount = document.querySelectorAll('.theme-item').length;
    check(atmoCount >= 14, 'Atmospheric filter should return scenic themes');

    clickFilter('minimal');
    const minimalCount = document.querySelectorAll('.theme-item').length;
    check(minimalCount >= 3 && minimalCount < 10, 'Minimal filter should return calm minimal themes');

    clickFilter('all');

    // Pinning floats themes to the top and persists in chrome.storage.local.
    document.querySelector('.theme-pin[data-pin-id="kyoto-autumn"]').click();
    await tick();
    document.querySelector('.theme-pin[data-pin-id="retro-arcade-pop"]').click();
    await tick();
    const orderedIds = [...document.querySelectorAll('.theme-item')].map(el => el.dataset.themeId);
    check(orderedIds[0] === 'kyoto-autumn' && orderedIds[1] === 'retro-arcade-pop', 'Pinned themes should float to top, got ' + orderedIds.slice(0, 3).join(','));
    check(document.getElementById('pinned-count').textContent === '2', 'Pinned badge should show 2');
    check(JSON.stringify(store.agentBubblesExtensionState.pinnedThemes) === JSON.stringify(['kyoto-autumn', 'retro-arcade-pop']), 'Pinned themes should persist in chrome.storage.local');

    clickFilter('pinned');
    check(document.querySelectorAll('.theme-item').length === 2, 'Pinned tab should list exactly 2 themes');
    clickFilter('all');

    // Keyboard navigation from search into grid + ArrowRight / ArrowDown / ArrowUp / Enter + aria-activedescendant.
    search.focus();
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    check(document.activeElement?.classList.contains('theme-item'), 'ArrowDown from search should focus first theme item');
    const grid = document.getElementById('theme-grid');
    check(grid.getAttribute('aria-activedescendant') === document.activeElement.id, 'theme-grid aria-activedescendant should track focused item');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    check(document.activeElement?.dataset.themeId === 'retro-arcade-pop', 'ArrowRight should move selection to second visible card');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    check(document.activeElement?.dataset.themeId === orderedIds[2], 'ArrowDown should move highlight to third visible card');
    check(grid.getAttribute('aria-activedescendant') === document.activeElement.id, 'aria-activedescendant should update on ArrowDown');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    check(document.activeElement?.dataset.themeId === 'retro-arcade-pop', 'ArrowUp should move highlight back to second visible card');

    // Live WCAG 2.1 contrast badge renders valid grade + ratio and updates across Dark/Light.
    const wcagBadge = document.getElementById('preview-wcag-badge');
    check(Boolean(wcagBadge) && /^(AAA|AA|WARN|FAIL) · \\d+\\.\\d:1$/.test(wcagBadge.textContent), 'Invalid WCAG badge format: ' + wcagBadge?.textContent);
    const beforeModeWcag = wcagBadge.textContent;

    // Quick Mode override: persists and passes overridden mode on Apply, plus live-reapplies while active.
    document.querySelector('.mode-btn[data-mode="light"]').click();
    await tick();
    check(store.agentBubblesExtensionState.modeOverride === 'light', 'modeOverride should persist as light');
    check(wcagBadge.dataset.mode === 'light', 'WCAG badge should reflect light preview mode');

    // Enable apply button as if on supported Perplexity tab and apply.
    const applyBtn = document.getElementById('apply-btn');
    applyBtn.disabled = false;
    applyBtn.click();
    await tick();
    check(appliedRecipes.length === 1 && appliedRecipes[0].mode === 'light', 'Apply should forward modeOverride=light');
    check(document.getElementById('host-compat-badge').textContent === 'Perplexity · Active', 'Host compat badge should reflect Perplexity · Active');

    // Pressing Enter on a highlighted theme item applies it immediately on a supported tab.
    const nextItem = document.querySelector('.theme-item[data-theme-id="kyoto-autumn"]');
    nextItem.focus();
    nextItem.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick();
    check(appliedRecipes.length === 2, 'Enter on highlighted theme item should apply theme to supported tab');

    // Switching Quick Mode while active should immediately live-reapply with dark mode.
    document.querySelector('.mode-btn[data-mode="dark"]').click();
    await tick();
    check(appliedRecipes.length === 3 && appliedRecipes[2].mode === 'dark', 'Toggling Quick Mode while active should live-reapply mode=dark');
    check(wcagBadge.dataset.mode === 'dark', 'WCAG badge should update back to dark mode');

    // Fine-Tune mini-studio collapsible panel: sliders, toggles, live reapply, Escape close, quick reset, ZH layout, and Reset.
    const ftToggle = document.getElementById('finetune-toggle-btn');
    const ftPanel = document.getElementById('finetune-panel');
    const ftOpacity = document.getElementById('finetune-opacity');
    const ftBlur = document.getElementById('finetune-blur');
    const ftZen = document.getElementById('finetune-zen');
    const ftMascot = document.getElementById('finetune-mascot-off');
    const ftReset = document.getElementById('finetune-reset');
    const ftQuickReset = document.getElementById('finetune-quick-reset');
    check(ftPanel.hidden === true && ftToggle.getAttribute('aria-expanded') === 'false', 'Fine-tune panel should start collapsed');
    check(ftReset.disabled === true && ftQuickReset.hidden === true, 'Reset controls should start inactive');

    ftToggle.click();
    await tick();
    check(ftPanel.hidden === false && ftToggle.getAttribute('aria-expanded') === 'true', 'Fine-tune toggle should expand panel');
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'EN popup overflow with Fine-tune panel open');

    ftOpacity.value = '52';
    ftOpacity.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    check(store.agentBubblesExtensionState.quickOverrides.opacity === 0.52, 'Opacity slider should persist 0.52');
    check(document.getElementById('finetune-opacity-value').textContent === '52%', 'Opacity readout should show 52%');
    check(ftQuickReset.hidden === false, 'Quick Fine-Tune Reset button should appear once an override is active');
    check(appliedRecipes.length === 4 && appliedRecipes[3].surface.opacity === 0.52, 'Active tab should live-reapply opacity=0.52');

    ftBlur.value = '18';
    ftBlur.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    check(store.agentBubblesExtensionState.quickOverrides.blur === 18, 'Blur slider should persist 18');
    check(document.getElementById('finetune-blur-value').textContent === '18 px', 'Blur readout should show 18 px');
    check(appliedRecipes.length === 5 && appliedRecipes[4].surface.blur === 18, 'Active tab should live-reapply blur=18');

    ftZen.click();
    await tick();
    check(store.agentBubblesExtensionState.quickOverrides.zen === true, 'Zen toggle should persist true');
    check(appliedRecipes.length === 6 && appliedRecipes[5].backdrop.effect === 'none' && appliedRecipes[5].typingFx.effect === 'none', 'Active tab should live-reapply zen recipe');

    ftMascot.click();
    await tick();
    check(store.agentBubblesExtensionState.quickOverrides.mascotOff === true, 'Hide companion should persist true');
    check(document.getElementById('finetune-badge').textContent === '4', 'Fine-tune badge should show 4 active overrides');
    check(appliedRecipes.length === 7 && appliedRecipes[6].mascot.enabled === false, 'Active tab should live-reapply mascot.enabled=false');
    check(ftReset.disabled === false, 'Reset should be enabled when overrides active');

    // Escape closes Fine-Tune drawer even when focus is on body, while Quick Reset stays accessible.
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
    check(ftPanel.hidden === true, 'Global Escape should close open Fine-tune drawer');
    check(ftQuickReset.hidden === false, 'Quick Reset should remain visible while overrides are active');

    // Reopen and switch to ZH with Fine-tune panel + Quick Reset visible and verify zero horizontal overflow.
    ftToggle.click();
    await tick();
    document.querySelector('.lang-btn[data-lang="zh"]').click();
    await tick();
    check(document.getElementById('finetune-toggle-label').textContent === '微调', 'ZH Fine-tune label mismatch');
    check(ftReset.textContent === '恢复默认', 'ZH Reset label mismatch');
    check(ftQuickReset.textContent === '重置', 'ZH Quick Reset label mismatch');
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'ZH popup overflow with Fine-tune panel open');
    document.querySelector('.lang-btn[data-lang="en"]').click();
    await tick();

    // 1-click Quick Reset restores Auto defaults and live-reapplies cleanly.
    ftQuickReset.click();
    await tick();
    check(store.agentBubblesExtensionState.quickOverrides.opacity === null && store.agentBubblesExtensionState.quickOverrides.blur === null
      && store.agentBubblesExtensionState.quickOverrides.zen === null && store.agentBubblesExtensionState.quickOverrides.mascotOff === null,
      'Quick Reset should clear all quickOverrides to null');
    check(ftReset.disabled === true && ftQuickReset.hidden === true && document.getElementById('finetune-badge').hidden === true, 'Reset should disable itself and hide badge/quick-reset');
    check(appliedRecipes.length === 8 && appliedRecipes[7].mascot.enabled === true, 'Reset should live-reapply natural recipe');

    return { ok: true, darkCount, lightCount, atmoCount, minimalCount, beforeModeWcag };
  })()`);

  assert.equal(result.ok, true);
  assert.deepEqual(errors, []);
});

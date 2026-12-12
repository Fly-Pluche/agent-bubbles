import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { STUDIO_BASE_URL } from '../extension/controller.mjs';
import {
  MAX_DECOMPRESSED_BYTES,
  MAX_IMPORT_BYTES,
  MAX_SHARE_TOKEN_CHARS,
  MAX_SHARE_URL_CHARS,
  RecipeImportError,
  buildStudioShareUrl,
  parseRecipeOrShareInput,
} from '../extension/recipe-import.mjs';
import { buildExtension } from '../scripts/build-extension.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const STRICT_MV3_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'";

function encodeRawSharePayload(payload) {
  const bytes = Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload), 'utf8');
  const compressed = deflateRawSync(bytes);
  const b64 = compressed.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `v1.${b64}`;
}

test('parseRecipeOrShareInput accepts valid Studio URLs, bare #r=v1 tokens, and raw JSON recipes', async () => {
  const tokyoRaw = JSON.parse(readFileSync(join(root, 'examples/recipes/tokyo-rain.json'), 'utf8'));
  const tokyoExpected = normalizeRecipe(tokyoRaw, { strict: true });
  const encodedTokyo = await encodeShareRecipe(tokyoRaw);

  // Full Studio root URL
  const fromRootUrl = await parseRecipeOrShareInput(`${STUDIO_BASE_URL}${encodedTokyo.hash}`);
  assert.equal(fromRootUrl.source, 'share');
  assert.deepEqual(fromRootUrl.recipe, tokyoExpected);
  assert.deepEqual(fromRootUrl.omitted, []);
  assert.equal(fromRootUrl.name, 'tokyo-rain');

  // Studio theme URL with query params & slug hint
  const fromThemeUrl = await parseRecipeOrShareInput(`  ${STUDIO_BASE_URL}themes/tokyo-rain/?lang=zh${encodedTokyo.hash}  `);
  assert.equal(fromThemeUrl.source, 'share');
  assert.deepEqual(fromThemeUrl.recipe, tokyoExpected);
  assert.equal(fromThemeUrl.name, 'tokyo-rain');

  // Self-hosted HTTPS Studio URL
  const fromCustomHttps = await parseRecipeOrShareInput(`https://studio.example.org/agent-bubbles/${encodedTokyo.hash}`);
  assert.equal(fromCustomHttps.source, 'share');
  assert.deepEqual(fromCustomHttps.recipe, tokyoExpected);

  // Bare #r=v1.… hash, r=v1.… param, and v1.… token
  for (const bare of [encodedTokyo.hash, `r=${encodedTokyo.token}`, encodedTokyo.token]) {
    const res = await parseRecipeOrShareInput(bare);
    assert.equal(res.source, 'share');
    assert.deepEqual(res.recipe, tokyoExpected);
  }

  // Share link with omitted wallpaper / custom avatars preserves omission tags
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const withAssets = {
    basePreset: 'paper-journal',
    backdrop: { ambient: 'wallpaper', wallpaper: tinyPng },
    mascot: { customAvatars: { gemini: { idle: tinyPng } } },
  };
  const builtShare = await buildStudioShareUrl(withAssets, STUDIO_BASE_URL);
  assert.ok(builtShare.url.startsWith(`${STUDIO_BASE_URL}#r=v1.`));
  assert.deepEqual(builtShare.omitted, ['custom-avatars', 'wallpaper']);
  const decodedOmitted = await parseRecipeOrShareInput(builtShare.url);
  assert.equal(decodedOmitted.source, 'share');
  assert.deepEqual(decodedOmitted.omitted, ['custom-avatars', 'wallpaper']);
  assert.equal(decodedOmitted.recipe.backdrop.wallpaper, '');
  assert.deepEqual(decodedOmitted.recipe.mascot.customAvatars, {});

  // Raw Studio JSON recipe
  const fromJson = await parseRecipeOrShareInput(JSON.stringify(tokyoExpected, null, 2));
  assert.equal(fromJson.source, 'json');
  assert.deepEqual(fromJson.recipe, tokyoExpected);
  assert.deepEqual(fromJson.omitted, []);

  // Official example JSON with $schema and meta.name
  const catppuccinText = readFileSync(join(root, 'examples/recipes/catppuccin-mocha.json'), 'utf8');
  const fromExample = await parseRecipeOrShareInput(catppuccinText);
  assert.equal(fromExample.source, 'json');
  assert.equal(fromExample.name, 'Catppuccin Mocha');
  assert.deepEqual(fromExample.recipe, normalizeRecipe(JSON.parse(catppuccinText), { strict: true }));
});

test('parseRecipeOrShareInput rejects oversized inputs, malformed base64/JSON, prototype pollution, unsafe URLs, and invalid recipes', async () => {
  const validEncoded = await encodeShareRecipe({ basePreset: 'imessage' });

  // Empty / non-string inputs
  for (const empty of ['', '   \n\t  ', null, undefined, 123]) {
    await assert.rejects(
      () => parseRecipeOrShareInput(empty),
      err => err instanceof RecipeImportError && err.code === 'empty-input'
    );
  }

  // Oversized raw JSON (> 512 KiB)
  await assert.rejects(
    () => parseRecipeOrShareInput('{' + ' '.repeat(MAX_IMPORT_BYTES) + '}'),
    err => err instanceof RecipeImportError && err.code === 'too-large'
  );

  // Oversized share token (> 16,384 chars) and URL (> MAX_SHARE_URL_CHARS)
  await assert.rejects(
    () => parseRecipeOrShareInput('#r=v1.' + 'A'.repeat(MAX_SHARE_TOKEN_CHARS)),
    err => err instanceof RecipeImportError && err.code === 'too-large'
  );
  await assert.rejects(
    () => parseRecipeOrShareInput(`${STUDIO_BASE_URL}#r=v1.${'A'.repeat(MAX_SHARE_URL_CHARS)}`),
    err => err instanceof RecipeImportError && err.code === 'too-large'
  );

  // Deflate bomb (> 64 KiB decompressed)
  const bombToken = encodeRawSharePayload('{"v":1,"r":{"basePreset":"imessage","pad":"' + 'x'.repeat(MAX_DECOMPRESSED_BYTES + 2048) + '"}}');
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${bombToken}`),
    err => err instanceof RecipeImportError && err.code === 'too-large'
  );

  // Malformed base64url / corrupt deflate / invalid JSON
  for (const badShare of [
    '#r=v1.',
    '#r=v1.a',
    '#r=v1.not+valid/base64!',
    '#r=v2.AAAA',
    '#r=v1.AAAA',
    `#r=${encodeRawSharePayload('{not valid json')}`,
    `#r=${encodeRawSharePayload({ v: 2, r: { basePreset: 'imessage' } })}`,
    `#r=${encodeRawSharePayload({ v: 1, r: 'not-object' })}`,
    `#r=${encodeRawSharePayload({ v: 1, r: { basePreset: 'imessage' }, o: ['INVALID SPACE!'] })}`,
    '#other=123',
    'not a link or json',
    `${STUDIO_BASE_URL}`,
    `${STUDIO_BASE_URL}#r=v1.abc def`,
  ]) {
    await assert.rejects(
      () => parseRecipeOrShareInput(badShare),
      err => err instanceof RecipeImportError && ['invalid-share', 'invalid-structure'].includes(err.code),
      `Should reject malformed share: ${badShare}`
    );
  }

  await assert.rejects(
    () => parseRecipeOrShareInput('{bad json'),
    err => err instanceof RecipeImportError && err.code === 'invalid-json'
  );

  // Unsafe URLs (javascript:, data:, http:, file:, vbscript:, blob:, protocol-relative, embedded credentials)
  for (const unsafeUrl of [
    `javascript:alert(1)${validEncoded.hash}`,
    `data:text/html,<script>alert(1)</script>${validEncoded.hash}`,
    `http://fly-pluche.github.io/agent-bubbles/${validEncoded.hash}`,
    `http://evil.example/${validEncoded.hash}`,
    `file:///etc/passwd${validEncoded.hash}`,
    `vbscript:msgbox(1)${validEncoded.hash}`,
    `blob:https://chatgpt.com/uuid${validEncoded.hash}`,
    `ftp://example.com/theme${validEncoded.hash}`,
    `//evil.example/agent-bubbles/${validEncoded.hash}`,
    `https://user:pass@fly-pluche.github.io/agent-bubbles/${validEncoded.hash}`,
  ]) {
    await assert.rejects(
      () => parseRecipeOrShareInput(unsafeUrl),
      err => err instanceof RecipeImportError && err.code === 'unsafe-url',
      `Should reject unsafe URL: ${unsafeUrl}`
    );
  }

  // Prototype pollution in raw JSON and inside compressed #r=v1.… share payloads
  const pollutedRaw = '{"basePreset":"imessage","__proto__":{"polluted":true}}';
  await assert.rejects(
    () => parseRecipeOrShareInput(pollutedRaw),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  const pollutedShareInner = encodeRawSharePayload('{"v":1,"r":{"basePreset":"imessage","__proto__":{"polluted":true}}}');
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${pollutedShareInner}`),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  const pollutedShareCtor = encodeRawSharePayload('{"v":1,"r":{"basePreset":"imessage","surface":{"constructor":{"polluted":true}}}}');
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${pollutedShareCtor}`),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  const pollutedEnvelope = encodeRawSharePayload('{"v":1,"r":{"basePreset":"imessage"},"__proto__":{"polluted":true}}');
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${pollutedEnvelope}`),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  assert.equal(({}).polluted, undefined);

  // Excessive nesting depth inside share payload
  let deep = { a: 1 };
  for (let i = 0; i < 12; i++) deep = { nested: deep };
  const deepShare = encodeRawSharePayload({ v: 1, r: { basePreset: 'imessage', surface: deep } });
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${deepShare}`),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );

  // Unexpected envelope keys or metadata-only JSON
  const extraEnvelope = encodeRawSharePayload({ v: 1, r: { basePreset: 'imessage' }, evil: true });
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${extraEnvelope}`),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );
  await assert.rejects(
    () => parseRecipeOrShareInput(JSON.stringify({ $schema: 'https://example.com/schema.json', meta: { name: 'empty' } })),
    err => err instanceof RecipeImportError && err.code === 'invalid-structure'
  );

  // Smuggled images inside #r=v1.… share links (both remote and inline data URIs)
  const smuggledWallpaper = encodeRawSharePayload({
    v: 1,
    r: { basePreset: 'imessage', backdrop: { ambient: 'wallpaper', wallpaper: 'https://evil.example/bg.png' } },
  });
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${smuggledWallpaper}`),
    err => err instanceof RecipeImportError && err.code === 'remote-image'
  );
  const smuggledAvatar = encodeRawSharePayload({
    v: 1,
    r: {
      basePreset: 'imessage',
      mascot: {
        customAvatars: {
          gemini: { idle: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' },
        },
      },
    },
  });
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${smuggledAvatar}`),
    err => err instanceof RecipeImportError && err.code === 'remote-image'
  );

  // Invalid recipe fields inside #r=v1.… share payloads (bad preset, bad enum, ReDoS regex)
  const badPresetShare = encodeRawSharePayload({ v: 1, r: { basePreset: 'does-not-exist' } });
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${badPresetShare}`),
    err => err instanceof RecipeImportError && err.code === 'invalid-recipe'
  );
  const badRedosShare = encodeRawSharePayload({
    v: 1,
    r: { basePreset: 'imessage', mascot: { modelBindings: [{ id: 'evil', match: ['/(a+)+$/'] }] } },
  });
  await assert.rejects(
    () => parseRecipeOrShareInput(`#r=${badRedosShare}`),
    err => err instanceof RecipeImportError && err.code === 'invalid-recipe'
  );

  // buildStudioShareUrl rejects non-HTTPS base URLs
  await assert.rejects(
    () => buildStudioShareUrl({ basePreset: 'imessage' }, 'http://evil.example/'),
    err => err instanceof RecipeImportError && err.code === 'unsafe-url'
  );
});

test('built extension popup updates live mini-chat preview across themes & modes, imports #r= links, and copies #r= links with clipboard fallback under strict CSP', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-share-popup-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const out = join(tmp, 'dist-extension');
  await buildExtension({ out });

  const customRecipe = normalizeRecipe({
    basePreset: 'paper-journal',
    mode: 'light',
    surface: {
      shape: 'pill',
      border: 'glow-thin',
      colorSource: 'custom',
      accent: '#ff3366',
      opacity: 0.85,
      blur: 14,
    },
  }, { strict: true });
  const encodedShare = await encodeShareRecipe(customRecipe);
  const shareUrl = `${STUDIO_BASE_URL}themes/rose-remix/${encodedShare.hash}`;
  const rawJsonRecipe = JSON.stringify({
    meta: { name: 'Pasted Midnight' },
    basePreset: 'cyber-neon',
    surface: { shape: 'sharp', border: 'glow-thin', colorSource: 'custom', accent: '#00e5ff', opacity: 0.9 },
  });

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
      'Content-Security-Policy': STRICT_MV3_CSP,
    });
    res.end(readFileSync(filePath));
  });
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => new Promise(resolveClose => server.close(resolveClose)));
  const { port } = server.address();

  const { evaluate, waitFor, errors } = await openTestPage(t, `http://127.0.0.1:${port}/popup/popup.html`, { monitor: true });
  await waitFor('document.querySelectorAll(".theme-item").length === 30');

  const result = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
    const parseRgb = css => {
      const m = String(css).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
    };
    const luma = css => {
      const [r, g, b] = parseRgb(css);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    // Mock chrome.storage.local for persistence verification.
    const store = {};
    window.chrome = {
      tabs: { async query() { return [{ id: 1, url: 'https://chatgpt.com/c/demo', status: 'complete' }]; } },
      storage: {
        local: {
          async get(key) { return key in store ? { [key]: structuredClone(store[key]) } : {}; },
          async set(obj) { Object.assign(store, structuredClone(obj)); },
        },
      },
      scripting: {
        async insertCSS() {},
        async removeCSS() {},
        async executeScript() { return [{ result: { active: false, hasMount: true, activePreset: null } }]; },
      },
    };

    const miniPreview = document.getElementById('theme-mini-preview');
    const previewUser = document.getElementById('preview-user');
    const previewAssistant = document.getElementById('preview-assistant');
    const previewComposer = document.getElementById('preview-composer');
    check(Boolean(miniPreview && previewUser && previewAssistant && previewComposer), 'Missing mini-chat preview elements');

    const snapshotPreview = () => ({
      mode: miniPreview.dataset.previewMode,
      shape: miniPreview.dataset.surfaceShape,
      border: miniPreview.dataset.surfaceBorder,
      userBg: getComputedStyle(previewUser).backgroundColor,
      userRadius: getComputedStyle(previewUser).borderRadius,
      assistantBg: getComputedStyle(previewAssistant).backgroundColor,
      assistantColor: getComputedStyle(previewAssistant).color,
      composerBg: getComputedStyle(previewComposer).backgroundColor,
      composerBorder: getComputedStyle(previewComposer).borderColor,
    });

    // 1. Live mini-chat preview updates across tokyo-rain -> catppuccin-mocha -> one-dark-pro.
    document.querySelector('.theme-item[data-theme-id="tokyo-rain"]').click();
    await tick();
    const tokyo = snapshotPreview();
    check(tokyo.mode === 'dark', 'tokyo-rain should preview in dark mode');
    check(tokyo.border === 'glow-thin', 'tokyo-rain should reflect glow-thin border');

    document.querySelector('.theme-item[data-theme-id="catppuccin-mocha"]').click();
    await tick();
    const mocha = snapshotPreview();
    check(mocha.mode === 'dark', 'catppuccin-mocha should preview in dark mode');
    check(mocha.userBg !== tokyo.userBg, 'User bubble color must update from tokyo-rain to catppuccin-mocha');
    check(mocha.assistantBg !== tokyo.assistantBg, 'Assistant bubble color must update from tokyo-rain to catppuccin-mocha');

    document.querySelector('.theme-item[data-theme-id="one-dark-pro"]').click();
    await tick();
    const oneDark = snapshotPreview();
    check(oneDark.userBg !== mocha.userBg && oneDark.userBg !== tokyo.userBg, 'one-dark-pro user bubble color must be distinct');
    check(oneDark.assistantBg !== mocha.assistantBg, 'one-dark-pro assistant bubble color must be distinct');

    // Pixel shape verification on retro-arcade-pop.
    document.querySelector('.theme-item[data-theme-id="retro-arcade-pop"]').click();
    await tick();
    const pixel = snapshotPreview();
    check(pixel.shape === 'pixel' && pixel.userRadius === '0px', 'Pixel theme should render 0px bubble radius, got ' + pixel.userRadius);

    // 2. Quick Mode override live-updates mini-chat preview (Dark <-> Light).
    document.querySelector('.theme-item[data-theme-id="tokyo-rain"]').click();
    await tick();
    document.querySelector('.mode-btn[data-mode="dark"]').click();
    await tick();
    const darkSnap = snapshotPreview();
    check(darkSnap.mode === 'dark', 'Quick Mode dark should set preview mode=dark');

    document.querySelector('.mode-btn[data-mode="light"]').click();
    await tick();
    const lightSnap = snapshotPreview();
    check(lightSnap.mode === 'light', 'Quick Mode light should set preview mode=light');
    check(lightSnap.assistantBg !== darkSnap.assistantBg, 'Assistant bubble bg must update between Dark and Light');
    check(lightSnap.composerBg !== darkSnap.composerBg, 'Composer pill bg must update between Dark and Light');
    check(luma(lightSnap.assistantBg) > luma(darkSnap.assistantBg) + 80, 'Light mode assistant bubble must be significantly brighter than dark mode');
    check(luma(lightSnap.composerBg) > luma(darkSnap.composerBg) + 80, 'Light mode composer pill must be significantly brighter than dark mode');

    // 3. Fine-Tune overrides live-update mini-chat preview AND flow into Copy #r= Link.
    document.getElementById('finetune-toggle-btn').click();
    await tick();
    const ftPanel = document.getElementById('finetune-panel');
    const ftOpacity = document.getElementById('finetune-opacity');
    const ftBlur = document.getElementById('finetune-blur');
    const ftMascot = document.getElementById('finetune-mascot-off');
    const ftReset = document.getElementById('finetune-reset');
    check(ftPanel.hidden === false, 'Fine-tune panel should open');
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Popup overflow with Fine-tune panel open');

    const beforeFineTuneBg = getComputedStyle(previewUser).backgroundColor;
    ftOpacity.value = '40';
    ftOpacity.dispatchEvent(new Event('input', { bubbles: true }));
    ftBlur.value = '20';
    ftBlur.dispatchEvent(new Event('input', { bubbles: true }));
    ftMascot.click();
    await tick();

    const afterFineTuneBg = getComputedStyle(previewUser).backgroundColor;
    const afterFineTuneBlur = getComputedStyle(previewUser).backdropFilter;
    check(afterFineTuneBg !== beforeFineTuneBg, 'Bubble opacity override must live-update mini preview background');
    check(miniPreview.style.getPropertyValue('--preview-surface-opacity') === '0.4', 'Mini preview opacity CSS var should be 0.4');
    check(miniPreview.style.getPropertyValue('--preview-surface-blur') === '20px' && afterFineTuneBlur.includes('blur(20px)'), 'Mini preview glass blur should reflect 20px, got ' + afterFineTuneBlur);
    check(document.getElementById('hero-companion').hidden === true, 'Hide companion toggle must immediately hide hero mascot');

    // Copy #r= Link via navigator.clipboard.writeText and verify round-trip payload preserves modeOverride=light + quickOverrides.
    const copiedTexts = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText(text) {
          copiedTexts.push(text);
        },
      },
    });
    const copyBtn = document.getElementById('copy-share-btn');
    copyBtn.click();
    await tick(50);
    check(copiedTexts.length === 1, 'Expected clipboard.writeText to be called once');
    check(copiedTexts[0].startsWith(${JSON.stringify(`${STUDIO_BASE_URL}#r=v1.`)}), 'Copied link should start with Studio #r=v1., got ' + copiedTexts[0]);
    check(copyBtn.dataset.copied === 'true', 'Copy button should reflect copied confirmation state');

    // Reset Fine-Tune overrides and verify mini-chat preview & hero companion restore cleanly.
    ftReset.click();
    await tick();
    check(document.getElementById('hero-companion').hidden === false, 'Reset should restore hero companion');
    check(miniPreview.style.getPropertyValue('--preview-surface-blur') === '16px', 'Reset should restore tokyo-rain natural 16px blur');
    document.getElementById('finetune-toggle-btn').click();
    await tick();
    check(ftPanel.hidden === true, 'Fine-tune toggle should collapse panel');

    // 4. Copy #r= Link fallback via document.execCommand("copy") when navigator.clipboard.writeText rejects.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText() {
          throw new DOMException('Denied', 'NotAllowedError');
        },
      },
    });
    let fallbackCopiedText = '';
    const origExecCommand = document.execCommand?.bind(document);
    document.execCommand = cmd => {
      if (cmd !== 'copy') return false;
      const active = document.activeElement;
      if (active && active.classList.contains('sr-copy-buffer')) {
        fallbackCopiedText = active.value;
        return true;
      }
      return false;
    };
    copyBtn.click();
    await tick(50);
    check(fallbackCopiedText.startsWith(${JSON.stringify(`${STUDIO_BASE_URL}#r=v1.`)}), 'execCommand fallback should copy #r=v1. link');
    check(document.querySelectorAll('.sr-copy-buffer').length === 0, 'Temporary copy textarea must be removed from DOM');

    // Restore execCommand to failing mode to verify manual paste-box fallback when both APIs fail.
    document.execCommand = () => false;
    copyBtn.click();
    await tick(50);
    const pastePanel = document.getElementById('paste-panel');
    const pasteInput = document.getElementById('paste-input');
    check(pastePanel.hidden === false, 'Manual fallback should open paste panel');
    check(pasteInput.value.startsWith(${JSON.stringify(`${STUDIO_BASE_URL}#r=v1.`)}), 'Manual fallback should populate share link in paste input');
    if (origExecCommand) document.execCommand = origExecCommand;

    // 5. Layout check with paste drawer OPEN in both EN and ZH (zero horizontal overflow).
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'EN popup overflow with paste drawer open');
    document.querySelector('.lang-btn[data-lang="zh"]').click();
    await tick();
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'ZH popup overflow with paste drawer open');
    document.querySelector('.lang-btn[data-lang="en"]').click();
    await tick();

    // 6. Reject unsafe URL inside paste drawer without mutating selection.
    pasteInput.value = 'javascript:alert(1)#r=v1.abc';
    document.getElementById('paste-apply-btn').click();
    await tick(40);
    const feedback = document.getElementById('import-feedback');
    check(feedback.hidden === false && feedback.dataset.tone === 'error', 'Unsafe URL must show error feedback');
    check(pastePanel.hidden === false, 'Paste panel should stay open on error');

    // 7. Paste real encodeShareRecipe() #r=v1.… link -> loads custom recipe cleanly and updates mini preview.
    document.querySelector('.mode-btn[data-mode="auto"]').click();
    await tick();
    pasteInput.value = ${JSON.stringify(shareUrl)};
    document.getElementById('paste-apply-btn').click();
    await tick(50);
    check(pastePanel.hidden === true, 'Paste panel should collapse after successful import');
    check(feedback.hidden === false && feedback.dataset.tone === 'ok', 'Valid #r= share import should show ok feedback');
    check(document.getElementById('custom-slot').hidden === false, 'Custom slot should appear for imported share recipe');
    check(document.getElementById('custom-card').getAttribute('aria-pressed') === 'true', 'Imported custom recipe should be selected');
    check(document.getElementById('selected-name').textContent === 'rose-remix', 'Slug hint should name imported recipe rose-remix, got ' + document.getElementById('selected-name').textContent);
    const sharedSnap = snapshotPreview();
    check(sharedSnap.mode === 'light', 'Imported light recipe should preview in light mode');
    check(sharedSnap.shape === 'pill', 'Imported pill recipe should set surfaceShape=pill');
    check(store.agentBubblesExtensionState?.selectedThemeId === '__custom__', 'Imported share selection should persist in storage');
    check(store.agentBubblesExtensionState?.customRecipe?.recipe?.surface?.accent === '#ff3366', 'Persisted custom recipe accent should match');

    // 8. Paste raw JSON recipe and submit with Enter key.
    document.getElementById('paste-toggle-btn').click();
    await tick();
    check(pastePanel.hidden === false, 'Paste toggle should reopen paste panel');
    pasteInput.value = ${JSON.stringify(rawJsonRecipe)};
    pasteInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick(50);
    check(pastePanel.hidden === true, 'Enter should submit and collapse paste panel');
    check(document.getElementById('selected-name').textContent === 'Pasted Midnight', 'Raw JSON meta.name should be used as title');
    check(miniPreview.dataset.surfaceShape === 'sharp', 'Raw JSON sharp shape should update mini preview');

    // Final overflow check.
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Final popup horizontal overflow check failed');

    return {
      ok: true,
      copiedUrl: copiedTexts[0],
      fallbackCopiedText,
      tokyoUserBg: tokyo.userBg,
      mochaUserBg: mocha.userBg,
      oneDarkUserBg: oneDark.userBg,
      darkAssistantBg: darkSnap.assistantBg,
      lightAssistantBg: lightSnap.assistantBg,
    };
  })()`);

  assert.equal(result.ok, true);
  assert.deepEqual(errors, []);

  // Verify the URL copied from the popup with Quick Mode = light + Fine-Tune overrides decodes back cleanly.
  const decodedCopied = await parseRecipeOrShareInput(result.copiedUrl);
  assert.equal(decodedCopied.source, 'share');
  assert.equal(decodedCopied.recipe.surface.palette, 'tokyo-rain');
  assert.equal(decodedCopied.recipe.mode, 'light');
  assert.equal(decodedCopied.recipe.surface.opacity, 0.4);
  assert.equal(decodedCopied.recipe.surface.blur, 20);
  assert.equal(decodedCopied.recipe.mascot.enabled, false);
});

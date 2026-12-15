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
  t.after(() => new Promise(resolveClose => { server.close(resolveClose); server.closeAllConnections(); }));
  const { port } = server.address();

  const { evaluate, waitFor, errors } = await openTestPage(t, `http://127.0.0.1:${port}/popup/popup.html`, { monitor: true });
  await waitFor('document.querySelectorAll(".theme-item").length === 31');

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
    const wcagBadge = document.getElementById('preview-wcag-badge');
    check(Boolean(miniPreview && previewUser && previewAssistant && previewComposer && wcagBadge), 'Missing mini-chat preview or WCAG badge elements');

    const snapshotPreview = () => ({
      mode: miniPreview.dataset.previewMode,
      shape: miniPreview.dataset.surfaceShape,
      border: miniPreview.dataset.surfaceBorder,
      wcagText: wcagBadge.textContent,
      wcagGrade: wcagBadge.dataset.grade,
      wcagRatio: Number(wcagBadge.dataset.ratio),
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

    // 2. Quick Mode override live-updates mini-chat preview AND WCAG 2.1 contrast badge (Dark <-> Light).
    document.querySelector('.theme-item[data-theme-id="tokyo-rain"]').click();
    await tick();
    document.querySelector('.mode-btn[data-mode="dark"]').click();
    await tick();
    const darkSnap = snapshotPreview();
    check(darkSnap.mode === 'dark', 'Quick Mode dark should set preview mode=dark');
    check(/^(AAA|AA) · \\d+\\.\\d:1$/.test(darkSnap.wcagText), 'Dark mode WCAG badge should pass AA+, got ' + darkSnap.wcagText);

    document.querySelector('.mode-btn[data-mode="light"]').click();
    await tick();
    const lightSnap = snapshotPreview();
    check(lightSnap.mode === 'light', 'Quick Mode light should set preview mode=light');
    check(/^(AAA|AA) · \\d+\\.\\d:1$/.test(lightSnap.wcagText), 'Light mode WCAG badge should pass AA+, got ' + lightSnap.wcagText);
    check(lightSnap.wcagRatio !== darkSnap.wcagRatio || lightSnap.wcagText !== darkSnap.wcagText, 'WCAG badge ratio should update between Dark and Light');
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
    ftMascot.click();
    await tick();
    const beforeOpacityWcagRatio = Number(wcagBadge.dataset.ratio);
    ftOpacity.value = '40';
    ftOpacity.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    const afterOpacityWcagRatio = Number(wcagBadge.dataset.ratio);
    check(afterOpacityWcagRatio !== beforeOpacityWcagRatio, 'Adjusting Fine-Tune opacity must live-update WCAG contrast badge ratio');
    ftBlur.value = '20';
    ftBlur.dispatchEvent(new Event('input', { bubbles: true }));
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

    // 7. Paste real encodeShareRecipe() #r=v1.… link -> adds to Multi-Theme Saved Custom Library cleanly.
    document.querySelector('.mode-btn[data-mode="auto"]').click();
    await tick();
    pasteInput.value = ${JSON.stringify(shareUrl)};
    document.getElementById('paste-apply-btn').click();
    await tick(50);
    check(pastePanel.hidden === true, 'Paste panel should collapse after successful import');
    check(feedback.hidden === false && feedback.dataset.tone === 'ok', 'Valid #r= share import should show ok feedback');
    const customCardsAfterFirst = [...document.querySelectorAll('.custom-recipe-card')];
    check(customCardsAfterFirst.length === 1, 'Expected 1 saved custom recipe card, got ' + customCardsAfterFirst.length);
    const roseId = customCardsAfterFirst[0].dataset.themeId;
    check(roseId.startsWith('custom-'), 'Custom recipe ID should start with custom-, got ' + roseId);
    check(customCardsAfterFirst[0].querySelector('.theme-item').getAttribute('aria-checked') === 'true', 'Imported custom recipe should be selected');
    check(document.getElementById('custom-count').textContent === '1', 'Custom filter badge should show 1');
    check(document.getElementById('selected-name').textContent === 'rose-remix', 'Slug hint should name imported recipe rose-remix, got ' + document.getElementById('selected-name').textContent);
    const sharedSnap = snapshotPreview();
    check(sharedSnap.mode === 'light', 'Imported light recipe should preview in light mode');
    check(sharedSnap.shape === 'pill', 'Imported pill recipe should set surfaceShape=pill');
    check(/^(AAA|AA|WARN|FAIL) · \\d+\\.\\d:1$/.test(sharedSnap.wcagText), 'Imported custom recipe should update live WCAG badge');
    check(store.agentBubblesExtensionState?.selectedThemeId === roseId, 'Imported share selection should persist in storage');
    check(store.agentBubblesExtensionState?.customRecipes?.length === 1, 'Persisted customRecipes array should have 1 entry');
    check(store.agentBubblesExtensionState?.customRecipe?.recipe?.surface?.accent === '#ff3366', 'Backwards-compat customRecipe mirror accent should match');

    // 8. Paste raw JSON recipe and submit with Enter key -> saves as 2nd custom recipe without overwriting 1st.
    document.getElementById('paste-toggle-btn').click();
    await tick();
    check(pastePanel.hidden === false, 'Paste toggle should reopen paste panel');
    pasteInput.value = ${JSON.stringify(rawJsonRecipe)};
    pasteInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick(50);
    check(pastePanel.hidden === true, 'Enter should submit and collapse paste panel');
    check(document.getElementById('selected-name').textContent === 'Pasted Midnight', 'Raw JSON meta.name should be used as title');
    check(miniPreview.dataset.surfaceShape === 'sharp', 'Raw JSON sharp shape should update mini preview');
    const customCardsAfterSecond = [...document.querySelectorAll('.custom-recipe-card')];
    check(customCardsAfterSecond.length === 2, 'Expected 2 saved custom recipes, got ' + customCardsAfterSecond.length);
    check(document.getElementById('custom-count').textContent === '2', 'Custom filter badge should show 2');
    const midnightId = customCardsAfterSecond[0].dataset.themeId;

    // 9. Switch between saved custom recipes + filter via Custom pill + search bar.
    document.querySelector('.custom-recipe-item[data-theme-id="' + roseId + '"]').click();
    await tick();
    check(document.getElementById('selected-name').textContent === 'rose-remix', 'Clicking first saved custom recipe should switch selection back');
    check(miniPreview.dataset.surfaceShape === 'pill', 'Switching custom recipe should update live mini preview');

    document.querySelector('.filter-pill[data-filter="custom"]').click();
    await tick();
    check(document.querySelectorAll('.theme-item').length === 2, 'Custom filter pill should show only the 2 saved custom recipes');

    const searchInput = document.getElementById('theme-search');
    searchInput.value = 'midnight';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    check(document.querySelectorAll('.custom-recipe-card').length === 1 && document.querySelector('.custom-recipe-card').dataset.themeId === midnightId, 'Search should filter custom recipes by name');
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();

    // 10. Inline Rename (bounded length, XSS-safe textContent, keyboard non-interference in rename input).
    document.querySelector('.custom-rename-btn[data-rename-id="' + midnightId + '"]').click();
    await tick();
    const renameInput = document.querySelector('.custom-rename-input[data-rename-id="' + midnightId + '"]');
    check(Boolean(renameInput) && document.activeElement === renameInput, 'Rename button should open and focus inline rename input');
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'EN popup overflow during inline rename');
    // Typing '/' or 'ArrowDown' inside rename input must NOT hijack focus to search or theme items.
    renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    check(document.activeElement === renameInput, 'Pressing / inside rename input must not move focus to search');
    renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    check(document.activeElement === renameInput, 'Pressing ArrowDown inside rename input must not move focus out');
    const xssLongName = '<b>Neon</b> Cyber ' + 'X'.repeat(60);
    renameInput.value = xssLongName;
    renameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick();
    const renamedCard = document.querySelector('.custom-recipe-card[data-theme-id="' + midnightId + '"]');
    const renamedLabel = renamedCard.querySelector('.theme-label');
    check(renamedLabel.textContent.length === 48, 'Renamed title should be capped at 48 chars, got ' + renamedLabel.textContent.length);
    check(renamedLabel.textContent.startsWith('<b>Neon</b> Cyber '), 'Renamed title should render literally via textContent');
    check(renamedLabel.querySelector('b') === null, 'Rename must never parse HTML tags');
    check(store.agentBubblesExtensionState.customRecipes.find(r => r.id === midnightId).name === renamedLabel.textContent, 'Renamed title should persist in storage');

    // 11. 1-click Copy #r= button on custom recipe card.
    const customCopied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText(text) {
          customCopied.push(text);
        },
      },
    });
    document.querySelector('.custom-copy-btn[data-copy-id="' + midnightId + '"]').click();
    await tick(50);
    check(customCopied.length === 1 && customCopied[0].startsWith(${JSON.stringify(`${STUDIO_BASE_URL}#r=v1.`)}), 'Per-card Copy #r= button should copy valid share link');
    check(document.querySelector('.custom-copy-btn[data-copy-id="' + midnightId + '"]').dataset.copied === 'true', 'Per-card copy button should flash copied state');

    // 12. 12-item cap enforcement in UI (import up to 12, 13th rejected with error notice).
    for (let idx = 3; idx <= 12; idx++) {
      document.getElementById('paste-toggle-btn').click();
      await tick();
      pasteInput.value = JSON.stringify({ meta: { name: 'Library Slot ' + idx }, basePreset: 'imessage' });
      document.getElementById('paste-apply-btn').click();
      await tick(30);
    }
    check(document.querySelectorAll('.custom-recipe-card').length === 12, 'Library should hold up to 12 saved custom recipes');
    check(document.getElementById('custom-count').textContent === '12', 'Custom badge should show 12');
    check(document.getElementById('custom-library-head').textContent.includes('12/12'), 'Custom section header should show 12/12');

    // Attempt 13th recipe -> error notice, count remains 12.
    document.getElementById('paste-toggle-btn').click();
    await tick();
    pasteInput.value = JSON.stringify({ meta: { name: 'Overflow Thirteen' }, basePreset: 'imessage' });
    document.getElementById('paste-apply-btn').click();
    await tick(40);
    check(feedback.hidden === false && feedback.dataset.tone === 'error', '13th custom recipe should trigger limit-reached error notice');
    check(document.querySelectorAll('.custom-recipe-card').length === 12, '13th import must not exceed 12 saved recipes');
    // Global Escape closes open paste drawer cleanly.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
    check(pastePanel.hidden === true, 'Escape should close open paste drawer');

    // Overflow check with 12 custom recipes in both EN and ZH.
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'EN popup overflow with 12 custom recipes');
    document.querySelector('.lang-btn[data-lang="zh"]').click();
    await tick();
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'ZH popup overflow with 12 custom recipes');
    document.querySelector('.lang-btn[data-lang="en"]').click();
    await tick();

    // 13. Delete active custom recipe -> clean fallback to remaining custom recipe.
    const activeBeforeDelete = store.agentBubblesExtensionState.selectedThemeId;
    document.querySelector('.custom-delete-btn[data-delete-id="' + activeBeforeDelete + '"]').click();
    await tick();
    check(document.querySelectorAll('.custom-recipe-card').length === 11, 'Delete should reduce custom count from 12 to 11');
    check(store.agentBubblesExtensionState.selectedThemeId !== activeBeforeDelete, 'Deleting active custom recipe should fall back cleanly');

    // Final overflow check.
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Final popup horizontal overflow check failed');

    return {
      ok: true,
      copiedUrl: copiedTexts[0],
      customCopiedUrl: customCopied[0],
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

  // Verify per-card copied custom recipe URL decodes cleanly back to the sharp cyan recipe.
  const decodedCustom = await parseRecipeOrShareInput(result.customCopiedUrl);
  assert.equal(decodedCustom.source, 'share');
  assert.equal(decodedCustom.recipe.surface.shape, 'sharp');
  assert.equal(decodedCustom.recipe.surface.accent, '#00e5ff');
});

test('built extension popup OKLCH Seed Color generator updates live preview & AAA WCAG badge, persists Save & Apply across reload, copies #r= link, and has zero EN/ZH overflow', {
  ...browserRequired,
  timeout: 60_000,
}, async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'ab-ext-seed-popup-')));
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

  // External mock script (strict CSP script-src 'self') persisting chrome.storage.local in window.localStorage
  // so reopening popup.html simulates a real Chrome/Firefox popup reload from storage.
  const mockChromeScript = `
(() => {
  const PERSIST_KEY = '__ab_test_ext_store__';
  const readStore = () => {
    try {
      return JSON.parse(localStorage.getItem(PERSIST_KEY) || '{}');
    } catch {
      return {};
    }
  };
  const writeStore = next => {
    localStorage.setItem(PERSIST_KEY, JSON.stringify(next));
  };
  const activeTab = { id: 77, url: 'https://chatgpt.com/c/seed-demo', status: 'complete' };
  const appliedRecipes = [];
  globalThis.__TEST_APPLIED__ = appliedRecipes;
  globalThis.__TEST_READ_STORE__ = readStore;
  globalThis.__TEST_WRITE_STORE__ = writeStore;
  window.chrome = {
    tabs: {
      async query() {
        return [activeTab];
      },
    },
    storage: {
      local: {
        async get(key) {
          const bag = readStore();
          return key in bag ? { [key]: structuredClone(bag[key]) } : {};
        },
        async set(obj) {
          const bag = readStore();
          Object.assign(bag, structuredClone(obj));
          writeStore(bag);
        },
      },
    },
    scripting: {
      async insertCSS() {},
      async removeCSS() {},
      async executeScript({ func, args = [] }) {
        if (!func) return [{ result: undefined }];
        if (func.name === 'probePageRuntime') {
          return [{ result: { active: false, hasMount: true, activePreset: null } }];
        }
        if (func.name === 'mountPageRecipe') {
          appliedRecipes.push(structuredClone(args[0]));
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
    '<script src="test-mock-chrome.js"></script>\n  <script type="module" src="popup.mjs"></script>'
  );

  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    if (pathname === '/popup/test-seed-boot.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': STRICT_MV3_CSP,
      });
      res.end(testBootHtml);
      return;
    }
    if (pathname === '/popup/test-mock-chrome.js') {
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Security-Policy': STRICT_MV3_CSP,
      });
      res.end(mockChromeScript);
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
  const bootUrl = `http://127.0.0.1:${port}/popup/test-seed-boot.html`;

  // Session 1: Interactive OKLCH Seed Color synthesis, live preview, AAA badge, Escape, EN/ZH layout, Copy #r=, and Save & Apply.
  const { evaluate, waitFor, errors } = await openTestPage(t, bootUrl, { monitor: true });
  await waitFor('document.getElementById("host-compat-badge")?.dataset.compat === "supported"');

  const firstRun = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
    window.__SEED_SESSION_1__ = true;

    const seedToggle = document.getElementById('seed-toggle');
    const seedDrawer = document.getElementById('seed-drawer');
    const picker = document.getElementById('seed-color-picker');
    const hexInput = document.getElementById('seed-hex-input');
    const randomBtn = document.getElementById('seed-random');
    const saveApplyBtn = document.getElementById('seed-save-apply');
    const copySeedBtn = document.getElementById('seed-copy-link');
    const miniPreview = document.getElementById('theme-mini-preview');
    const previewUser = document.getElementById('preview-user');
    const previewSend = document.getElementById('preview-composer-send');
    const wcagBadge = document.getElementById('preview-wcag-badge');
    const selectedName = document.getElementById('selected-name');
    const ftToggle = document.getElementById('finetune-toggle-btn');
    const ftPanel = document.getElementById('finetune-panel');
    const pasteToggle = document.getElementById('paste-toggle-btn');
    const pastePanel = document.getElementById('paste-panel');

    check(seedDrawer.hidden === true && seedToggle.getAttribute('aria-expanded') === 'false', 'Seed drawer should start hidden');
    const initialTitle = selectedName.textContent;

    // Opening Fine-tune then Seed Color closes Fine-tune cleanly; opening Paste closes Seed Color cleanly.
    ftToggle.click();
    await tick();
    check(ftPanel.hidden === false, 'Fine-tune panel should open');
    seedToggle.click();
    await tick();
    check(seedDrawer.hidden === false && seedToggle.getAttribute('aria-expanded') === 'true', 'Seed drawer should open');
    check(ftPanel.hidden === true, 'Opening Seed drawer must close Fine-tune panel');

    pasteToggle.click();
    await tick();
    check(pastePanel.hidden === false && seedDrawer.hidden === true, 'Opening Paste drawer must close Seed drawer');
    check(selectedName.textContent === initialTitle, 'Closing Seed drawer must restore hero theme title');

    // Reopen Seed Color drawer -> closes Paste panel and previews OKLCH theme live.
    seedToggle.click();
    await tick();
    check(seedDrawer.hidden === false && pastePanel.hidden === true, 'Opening Seed drawer must close Paste panel');
    check(selectedName.textContent.includes('#7C3AED'), 'Live seed preview should show default #7C3AED title, got ' + selectedName.textContent);

    // Layout check in EN and ZH with Seed drawer open (zero horizontal overflow & fits within 600px popup height).
    const checkViewport = label => {
      check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, label + ': horizontal overflow');
      check(seedDrawer.scrollWidth <= seedDrawer.clientWidth + 1, label + ': seed drawer horizontal overflow');
      check(seedDrawer.scrollHeight <= 225, label + ': seed drawer natural height exceeds 600px popup budget (' + seedDrawer.scrollHeight + 'px)');
      const footerBottom = document.querySelector('.footer').getBoundingClientRect().bottom;
      const rootBottom = document.documentElement.getBoundingClientRect().bottom;
      check(footerBottom <= rootBottom + 1, label + ': footer clipped below popup height (' + footerBottom + ' > ' + rootBottom + ')');
    };
    checkViewport('EN seed drawer');

    document.querySelector('.lang-btn[data-lang="zh"]').click();
    await tick();
    check(document.getElementById('seed-toggle-label').textContent === '种子配色', 'ZH seed toggle label mismatch');
    check(saveApplyBtn.textContent === '保存并应用', 'ZH Save & Apply label mismatch');
    check(copySeedBtn.textContent === '复制 #r=', 'ZH Copy #r= label mismatch');
    checkViewport('ZH seed drawer');

    document.querySelector('.lang-btn[data-lang="en"]').click();
    await tick();

    // Bidirectional hex input <-> color picker sync, plus invalid hex resilience.
    const beforeHexUserBg = getComputedStyle(previewUser).backgroundColor;
    hexInput.value = 'not-a-color';
    hexInput.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    check(hexInput.dataset.invalid === 'true', 'Invalid hex should set data-invalid=true');

    hexInput.value = '#0ea5e9';
    hexInput.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    check(hexInput.dataset.invalid === 'false' && picker.value === '#0ea5e9', 'Valid hex input must sync color picker');
    const oceanUserBg = getComputedStyle(previewUser).backgroundColor;
    check(oceanUserBg !== beforeHexUserBg, 'Changing seed hex must live-update mini-chat preview');

    // Native color picker change syncs back to hex input.
    picker.value = '#f59e0b';
    picker.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    check(hexInput.value === '#f59e0b', 'Color picker input must sync hex text input');

    // Brand seed dots: verify all 6 presets exist and clicking emerald updates picker, hex, and preview.
    const dots = [...document.querySelectorAll('.seed-dot')];
    check(dots.length === 6, 'Expected 6 brand seed dots, got ' + dots.length);
    document.querySelector('.seed-dot[data-seed="#10b981"]').click();
    await tick();
    check(picker.value === '#10b981' && hexInput.value === '#10b981', 'Clicking emerald dot must set #10b981');
    check(document.querySelector('.seed-dot[data-seed="#10b981"]').getAttribute('aria-pressed') === 'true', 'Active brand dot should set aria-pressed=true');

    // Random Seed button generates a distinct valid 6-digit hex and updates preview.
    const beforeRandomHex = hexInput.value;
    randomBtn.click();
    await tick();
    check(/^#[0-9a-f]{6}$/.test(hexInput.value) && hexInput.value !== beforeRandomHex, 'Random Seed should generate a new valid hex');
    check(picker.value === hexInput.value, 'Random Seed must sync color picker and hex input');

    // Switch back to rose dot, then test Harmony rules & Vibes & AA -> AAA contrast upgrade!
    document.querySelector('.seed-dot[data-seed="#f43f5e"]').click();
    await tick();
    const sendBeforeHarmony = getComputedStyle(previewSend).backgroundColor;
    document.querySelector('.seed-pill[data-harmony="complementary"]').click();
    await tick();
    const sendAfterHarmony = getComputedStyle(previewSend).backgroundColor;
    check(sendAfterHarmony !== sendBeforeHarmony, 'Switching Harmony rule must live-update preview secondary accent');

    document.querySelector('.seed-pill[data-vibe="nordic"]').click();
    await tick();
    const aaGrade = wcagBadge.dataset.grade;
    const aaRatio = Number(wcagBadge.dataset.ratio);
    check(aaRatio >= 4.5, 'AA contrast should be >= 4.5:1, got ' + aaRatio);

    // Switch AA -> AAA: live WCAG badge must upgrade to AAA with ratio >= 7.0:1!
    document.querySelector('.seed-contrast-btn[data-contrast="AAA"]').click();
    await tick();
    const aaaGrade = wcagBadge.dataset.grade;
    const aaaRatio = Number(wcagBadge.dataset.ratio);
    check(aaaGrade === 'AAA' && aaaRatio >= 7.0, 'AAA contrast must show AAA >= 7.0:1, got ' + wcagBadge.textContent);

    // Switch to Light mode while Seed drawer is open -> AAA contrast stays >= 7.0:1!
    document.querySelector('.mode-btn[data-mode="light"]').click();
    await tick();
    check(miniPreview.dataset.previewMode === 'light', 'Mode switch should live-update Seed preview to light');
    check(wcagBadge.dataset.grade === 'AAA' && Number(wcagBadge.dataset.ratio) >= 7.0, 'Light AAA contrast must stay >= 7.0:1, got ' + wcagBadge.textContent);
    document.querySelector('.mode-btn[data-mode="dark"]').click();
    await tick();

    // Switch vibe to cyber -> sharp bubble shape in live preview.
    document.querySelector('.seed-pill[data-vibe="cyber"]').click();
    await tick();
    check(miniPreview.dataset.surfaceShape === 'sharp', 'Cyber vibe should set surfaceShape=sharp');
    check(wcagBadge.dataset.grade === 'AAA' && Number(wcagBadge.dataset.ratio) >= 7.0, 'Cyber AAA contrast must be >= 7.0:1, got ' + wcagBadge.textContent);

    // Copy #r= link directly from Seed drawer.
    const copiedLinks = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { async writeText(text) { copiedLinks.push(text); } },
    });
    copySeedBtn.click();
    await tick(40);
    check(copiedLinks.length === 1 && copiedLinks[0].startsWith(${JSON.stringify(`${STUDIO_BASE_URL}#r=v1.`)}), 'Seed Copy #r= must copy valid Studio share URL');
    check(copySeedBtn.dataset.copied === 'true', 'Seed Copy #r= should show copied confirmation');

    // Pressing Escape closes #seed-drawer cleanly and restores focus to #seed-toggle.
    hexInput.focus();
    hexInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
    check(seedDrawer.hidden === true && seedToggle.getAttribute('aria-expanded') === 'false', 'Escape inside seed drawer should close it');
    check(document.activeElement === seedToggle, 'Escape should restore focus to #seed-toggle');

    // Reopen, pick Emerald + Triadic + Cyber + AAA, and click Save & Apply!
    seedToggle.click();
    await tick();
    document.querySelector('.seed-dot[data-seed="#10b981"]').click();
    document.querySelector('.seed-pill[data-harmony="triadic"]').click();
    document.querySelector('.seed-pill[data-vibe="cyber"]').click();
    document.querySelector('.seed-contrast-btn[data-contrast="AAA"]').click();
    await tick();
    check(wcagBadge.dataset.grade === 'AAA' && Number(wcagBadge.dataset.ratio) >= 7.0, 'Emerald Triadic Cyber AAA should be >= 7.0:1');

    saveApplyBtn.click();
    await tick(60);
    check(seedDrawer.hidden === true, 'Save & Apply should close seed drawer');
    const customCards = [...document.querySelectorAll('.custom-recipe-card')];
    check(customCards.length === 1, 'Save & Apply should add 1 custom recipe card, got ' + customCards.length);
    const savedId = customCards[0].dataset.themeId;
    check(document.getElementById('custom-count').textContent === '1', 'Custom count badge should show 1');
    check(selectedName.textContent === 'Cyber Triadic #10B981', 'Saved custom recipe title mismatch: ' + selectedName.textContent);
    check(globalThis.__TEST_APPLIED__.length === 1, 'Save & Apply should apply theme on supported ChatGPT tab');
    const storedAfterSave = globalThis.__TEST_READ_STORE__().agentBubblesExtensionState;
    check(storedAfterSave.selectedThemeId === savedId, 'Saved custom recipe ID should persist as selectedThemeId');
    check(storedAfterSave.siteThemes['https://chatgpt.com'] === savedId, 'Saved custom recipe should be remembered per-site for ChatGPT');
    check(storedAfterSave.customRecipes.length === 1, 'Persisted customRecipes should contain 1 entry');

    // Re-saving same seed+harmony+vibe updates active custom recipe in place without creating duplicates.
    seedToggle.click();
    await tick();
    saveApplyBtn.click();
    await tick(60);
    check(document.querySelectorAll('.custom-recipe-card').length === 1, 'Re-saving identical seed should update active custom recipe cleanly');

    return {
      ok: true,
      savedId,
      aaGrade,
      aaRatio,
      aaaGrade,
      aaaRatio,
      copiedSeedUrl: copiedLinks[0],
    };
  })()`);

  assert.equal(firstRun.ok, true);
  assert.deepEqual(errors, []);

  // Verify copied Seed Color #r= URL round-trip decodes cleanly as a valid recipe.
  const decodedSeedShare = await parseRecipeOrShareInput(firstRun.copiedSeedUrl);
  assert.equal(decodedSeedShare.source, 'share');
  assert.equal(decodedSeedShare.recipe.basePreset, 'cyber-neon');
  assert.equal(decodedSeedShare.recipe.surface.shape, 'sharp');

  // Session 2: Real popup reload (cold restart of popup.mjs reading persisted storage) -> verify survival & 12-slot cap feedback.
  await evaluate(`(() => { location.assign(${JSON.stringify(`${bootUrl}?reload=1`)}); return true; })()`);
  await waitFor('window.__SEED_SESSION_1__ === undefined && document.querySelectorAll(".custom-recipe-card").length === 1 && document.getElementById("host-compat-badge")?.dataset.compat === "supported"');

  const reloadRes = await evaluate(`(async () => {
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));

    const card = document.querySelector('.custom-recipe-card');
    check(card?.dataset.themeId === ${JSON.stringify(firstRun.savedId)}, 'Reloaded custom recipe ID mismatch: ' + card?.dataset.themeId);
    check(card.querySelector('.theme-item').getAttribute('aria-checked') === 'true', 'Reloaded custom recipe must remain selected');
    check(document.getElementById('selected-name').textContent === 'Cyber Triadic #10B981', 'Reloaded hero title mismatch');
    check(document.getElementById('custom-count').textContent === '1', 'Reloaded custom count should remain 1');
    check(document.getElementById('site-theme-hint').hidden === false && document.getElementById('site-theme-hint').textContent === 'Last used on ChatGPT', 'Per-site hint should persist after reload');
    const wcagBadge = document.getElementById('preview-wcag-badge');
    check(wcagBadge.dataset.grade === 'AAA' && Number(wcagBadge.dataset.ratio) >= 7.0, 'Reloaded saved AAA recipe must maintain AAA >= 7.0:1, got ' + wcagBadge.textContent);
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'Popup overflow after reload');

    // Fill remaining 11 custom slots via Paste JSON, then verify Seed Save & Apply shows clean limit-reached feedback.
    const pasteToggle = document.getElementById('paste-toggle-btn');
    const pasteInput = document.getElementById('paste-input');
    const pasteApply = document.getElementById('paste-apply-btn');
    for (let idx = 2; idx <= 12; idx++) {
      pasteToggle.click();
      await tick(15);
      pasteInput.value = JSON.stringify({ meta: { name: 'Fill Slot ' + idx }, basePreset: 'imessage' });
      pasteApply.click();
      await tick(25);
    }
    check(document.querySelectorAll('.custom-recipe-card').length === 12, 'Library should now have 12 custom recipes');

    document.getElementById('seed-toggle').click();
    await tick();
    document.querySelector('.seed-dot[data-seed="#f59e0b"]').click();
    await tick();
    document.getElementById('seed-save-apply').click();
    await tick(40);
    const feedback = document.getElementById('import-feedback');
    check(feedback.hidden === false && feedback.dataset.tone === 'error' && feedback.textContent.includes('12/12'), 'Full 12-slot library must show clean limit-reached error feedback, got ' + feedback.textContent);
    check(document.getElementById('seed-drawer').hidden === false, 'Seed drawer should stay open when library is full so user keeps their color');
    check(document.querySelectorAll('.custom-recipe-card').length === 12, 'Library must remain capped at 12 slots');

    // Global Escape from document.body closes seed drawer cleanly.
    document.body.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
    check(document.getElementById('seed-drawer').hidden === true, 'Global Escape should close seed drawer');

    return { ok: true, reloadedWcag: wcagBadge.textContent };
  })()`);

  assert.equal(reloadRes.ok, true);
  assert.deepEqual(errors, []);
});

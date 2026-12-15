import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { preview } from '../bin/preview.mjs';
import {
  CARD_MODES,
  resolveCardCliCommand,
  resolveCardMode,
} from '../playground/card-painter.mjs';
import {
  buildMarkdownEmbed,
  cardDownloadFilename,
  cardLink,
} from '../playground/share-card.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const privateRecipe = {
  basePreset: 'winter-snow',
  backdrop: { ambient: 'wallpaper', wallpaper: 'https://private.invalid/wallpaper.png' },
  mascot: {
    customAvatars: { gemini: 'https://private.invalid/avatar.png' },
    modelBindings: [{ id: 'studio-internal', name: 'Confidential', match: ['Internal pattern'],
      avatars: { idle: 'https://private.invalid/binding.png' } }],
  },
};

test('card links target the deployed theme or an image-free, versioned mix', async () => {
  const page = { slug: 'sakura' };
  const base = 'https://example.org/team/studio/';
  assert.equal((await cardLink({}, page, false)).href, 'https://fly-pluche.github.io/agent-bubbles/themes/sakura/');
  assert.equal((await cardLink({}, page, true, base)).href, base + 'themes/sakura/');
  await assert.rejects(cardLink({}, page, true, 'javascript:alert(1)'), TypeError);
  const custom = await cardLink(privateRecipe, { slug: '../redirect' }, false, base);
  assert.ok(custom.href.startsWith(base + '#r=v1.'));
  assert.deepEqual(custom.omitted, ['custom-avatars', 'model-avatars', 'wallpaper']);
  const { recipe } = await decodeShareRecipe(new URL(custom.href).hash);
  assert.doesNotMatch(JSON.stringify(recipe), /private\.invalid/);
  assert.equal(recipe.mascot.modelBindings[0].name, 'Confidential');
  assert.ok(privateRecipe.mascot.modelBindings[0].avatars.idle);
});

test('dual mode helpers, CLI footer resolution, Markdown embed, and static security/a11y invariants hold', async () => {
  assert.deepEqual(CARD_MODES, ['single', 'dual']);
  assert.equal(resolveCardMode(), 'single');
  assert.equal(resolveCardMode('single'), 'single');
  assert.equal(resolveCardMode('dual'), 'dual');
  assert.equal(resolveCardMode('unknown'), 'single');

  assert.equal(resolveCardCliCommand({ slug: 'catppuccin-mocha' }), 'npx agent-bubbles apply catppuccin-mocha --dry-run');
  assert.equal(resolveCardCliCommand({ slug: '../evil' }), 'npx agent-bubbles preview');
  assert.equal(resolveCardCliCommand(null), 'npx agent-bubbles preview');
  assert.equal(
    resolveCardCliCommand({ slug: 'sakura' }, { cliCommand: 'npx agent-bubbles apply sakura --mode dark --dry-run' }),
    'npx agent-bubbles apply sakura --mode dark --dry-run',
  );

  assert.equal(
    cardDownloadFilename({ page: { slug: 'catppuccin-mocha' }, format: '16:9', cardMode: 'single' }),
    'agent-bubbles-catppuccin-mocha-16x9.png',
  );
  assert.equal(
    cardDownloadFilename({ page: { slug: 'catppuccin-mocha' }, format: '16:9', cardMode: 'dual' }),
    'agent-bubbles-catppuccin-mocha-16x9-dual.png',
  );
  assert.equal(
    cardDownloadFilename({ page: null, format: 'tall', cardMode: 'dual' }),
    'agent-bubbles-custom-tall-dual.png',
  );

  const mdEn = buildMarkdownEmbed({
    page: { slug: 'catppuccin-mocha' },
    href: 'https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/',
    format: '16:9',
    cardMode: 'dual',
    zh: false,
  });
  assert.match(mdEn, /\[!\[Agent Bubbles — Catppuccin Mocha \(Dark \+ Light\)\]\(\.\/agent-bubbles-catppuccin-mocha-16x9-dual\.png\)\]\(https:\/\/fly-pluche\.github\.io\/agent-bubbles\/themes\/catppuccin-mocha\/\)/);
  assert.match(mdEn, /Try & Remix Catppuccin Mocha/);
  assert.match(mdEn, /```bash\nnpx agent-bubbles apply catppuccin-mocha --dry-run\n```/);

  const mdZh = buildMarkdownEmbed({
    page: { slug: 'catppuccin-mocha' },
    href: 'https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/',
    format: '16:9',
    cardMode: 'dual',
    zh: true,
  });
  assert.match(mdZh, /卡布奇诺摩卡（深浅双拼）/);
  assert.match(mdZh, /在线试玩与二次创作：卡布奇诺摩卡/);
  assert.match(mdZh, /npx agent-bubbles apply catppuccin-mocha --dry-run/);

  const mdCustom = buildMarkdownEmbed({
    page: null,
    href: 'https://example.org/studio/#r=v1.abc',
    format: 'wide',
    cardMode: 'single',
    zh: false,
  });
  assert.match(mdCustom, /\.\/agent-bubbles-custom-wide\.png/);
  assert.match(mdCustom, /npx agent-bubbles preview/);
  assert.doesNotMatch(mdCustom, /npx agent-bubbles studio/);

  // Critical invariants: ZERO innerHTML / node:* in share-card & card-painter; full a11y media queries in CSS
  for (const rel of ['playground/share-card.mjs', 'playground/card-painter.mjs']) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /\binnerHTML\b|\bouterHTML\b|\binsertAdjacentHTML\b/, `Forbidden HTML sink in ${rel}`);
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
  }
  const css = await readFile(resolve('playground/share-card.css'), 'utf8');
  assert.match(css, /@media\s*\(\s*forced-colors\s*:\s*active\s*\)/);
  assert.match(css, /@media\s*\(\s*prefers-contrast\s*:\s*more\s*\)/);
  assert.match(css, /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/);
  assert.match(css, /\bCanvas\b/);
  assert.match(css, /\bCanvasText\b/);
  assert.match(css, /\bButtonText\b/);
  assert.match(css, /\bHighlight\b/);
  assert.match(css, /forced-color-adjust\s*:\s*none/);
});

test('card preview downloads both sizes and keeps user content and assets out of the canvas', browserRequired, async t => {
  const userDir = await mkdtemp(join(tmpdir(), 'ab-card-'));
  const base = 'https://example.org/recipes/';
  const server = await preview(0, { userDir, shareBase: base });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(userDir, { recursive: true, force: true });
  });
  const page = await openTestPage(t, 'http://127.0.0.1:' + server.address().port + '/themes/sakura/?secret=local', { monitor: true });
  await page.waitFor('document.querySelector("#try-card:enabled") !== null');
  await page.evaluate(`
    window.$card = name => document.getElementById('card-' + name);
    // Inspect the actual download blob without relaxing connect-src for blob URLs.
    const create = URL.createObjectURL;
    const objects = new Map();
    URL.createObjectURL = blob => {
      const href = create(blob);
      objects.set(href, blob);
      return href;
    };
    window.dimensions = async () => {
      const blob = objects.get($card('download').href);
      const bytes = new DataView(await blob.arrayBuffer());
      return [blob.type, bytes.getUint32(16), bytes.getUint32(20), $card('download').download];
    };
    window.texts = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text,...args) {
      texts.push(text); return fill.call(this,text,...args);
    };
    Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText:async text=>{window.copied=text;}}});
    document.querySelector('#try-input').textContent = 'Private message';
    document.querySelector('#try-card').click();
  `);
  const ready = `document.querySelector('#share-card[open] #card-download[href]') && !$card('copy').disabled`;
  await page.waitFor(ready);
  assert.deepEqual(await page.evaluate('dimensions()'), ['image/png', 1200, 630, 'agent-bubbles-sakura-wide.png']);
  await page.evaluate("$card('copy').click()");
  assert.equal(await page.waitFor('window.copied'), base + 'themes/sakura/');
  await page.evaluate(`
    for (const size of ['tall', 'wide', 'tall']) {
      $card('format').value = size;
      $card('format').dispatchEvent(new Event('change'));
    }
  `);
  await page.waitFor(ready);
  assert.deepEqual(await page.evaluate('dimensions()'), ['image/png', 1080, 1350, 'agent-bubbles-sakura-tall.png']);
  await page.evaluate("document.querySelector('#share-card').close()");
  await page.waitFor('!document.querySelector("#share-card")');
  await page.evaluate(`(async () => {
    Object.defineProperty(navigator, 'clipboard', {value:undefined});
    const { openShareCard } = await import('/playground/share-card.mjs');
    openShareCard({recipe:${JSON.stringify(privateRecipe)},lang:'zh',mode:'light',persona:'studio-internal',online:false});
  })()`);
  await page.waitFor(ready);
  const warning = await page.evaluate("$card('warning').textContent");
  assert.match(warning, /匹配规则/);
  assert.match(warning, /壁纸/);
  await page.evaluate("$card('copy').click()");
  const fallback = await page.waitFor("!$card('url').hidden && $card('url').value");
  assert.ok(fallback.startsWith(base + '#r=v1.'));
  assert.doesNotMatch(await page.evaluate('texts.join(" ")'), /Private|Confidential|studio-internal|private\.invalid|Internal pattern/);
  assert.equal(await page.evaluate('document.querySelectorAll("[data-ab-runtime=mounted]").length'), 1);
  assert.equal(await page.evaluate('performance.getEntriesByType("resource").some(item => item.name.includes("private.invalid"))'), false);
  assert.deepEqual(page.errors, []);
});

test('Dual Dark+Light Split posters render distinct dark/light luminance in 16:9 and tall, with CLI badge and 1-click Copy Markdown', browserRequired, async t => {
  const userDir = await mkdtemp(join(tmpdir(), 'ab-card-dual-'));
  const base = 'https://fly-pluche.github.io/agent-bubbles/';
  const server = await preview(0, { userDir, shareBase: base });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(userDir, { recursive: true, force: true });
  });

  const page = await openTestPage(t, 'http://127.0.0.1:' + server.address().port + '/themes/catppuccin-mocha/', { monitor: true });
  await page.waitFor('document.querySelector("#try-card:enabled") !== null');

  await page.evaluate(`
    if (document.documentElement.lang !== 'en') document.getElementById('try-lang').click();
    window.$card = name => document.getElementById('card-' + name);
    window._texts = [];
    const origFill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
      window._texts.push(String(text));
      return origFill.call(this, text, ...args);
    };
    window._copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async value => { window._copied.push(value); } },
    });
    window.regionStats = (x, y, w, h) => {
      const ctx = $card('preview').getContext('2d');
      const { data } = ctx.getImageData(x, y, w, h);
      let sum = 0, sumSq = 0, count = 0;
      for (let i = 0; i < data.length; i += 16) {
        const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        sum += lum;
        sumSq += lum * lum;
        count++;
      }
      const mean = sum / count;
      const std = Math.sqrt(Math.max(0, sumSq / count - mean * mean));
      return { mean, std };
    };
    document.getElementById('try-card').click();
  `);

  const ready = `document.querySelector('#share-card[open] #card-download[href]') && !$card('copy-markdown').disabled`;
  await page.waitFor(ready);

  // Switch to 16:9 Dual Dark+Light mode
  await page.evaluate(`
    window._texts = [];
    document.querySelector('[data-card-aspect="16:9"]').click();
    document.querySelector('[data-card-mode="dual"]').click();
  `);
  await page.waitFor(`${ready} && $card('download').download === 'agent-bubbles-catppuccin-mocha-16x9-dual.png'`);

  const dual16x9 = await page.evaluate(`(() => {
    const canvas = $card('preview');
    return {
      width: canvas.width,
      height: canvas.height,
      cardMode: canvas.dataset.abCardMode,
      cli: canvas.dataset.abCli,
      download: $card('download').download,
      dualPressed: document.querySelector('[data-card-mode="dual"]').getAttribute('aria-pressed'),
      singlePressed: document.querySelector('[data-card-mode="single"]').getAttribute('aria-pressed'),
      wcagDark: $card('wcag').textContent,
      wcagLight: $card('wcag-light').textContent,
      wcagLightHidden: $card('wcag-light').hidden,
      swatchCount: $card('swatches').querySelectorAll('.card-swatch-pill').length,
      dims: $card('dims').textContent,
      leftHalf: regionStats(20, 140, 560, 400),
      rightHalf: regionStats(620, 140, 560, 400),
      texts: window._texts.join(' | '),
    };
  })()`);

  assert.equal(dual16x9.width, 1200);
  assert.equal(dual16x9.height, 675);
  assert.equal(dual16x9.cardMode, 'dual');
  assert.equal(dual16x9.cli, 'npx agent-bubbles apply catppuccin-mocha --dry-run');
  assert.equal(dual16x9.download, 'agent-bubbles-catppuccin-mocha-16x9-dual.png');
  assert.equal(dual16x9.dualPressed, 'true');
  assert.equal(dual16x9.singlePressed, 'false');
  assert.match(dual16x9.wcagDark, /^Dark (AAA|AA) · \d+\.\d:1$/);
  assert.match(dual16x9.wcagLight, /^Light (AAA|AA) · \d+\.\d:1$/);
  assert.equal(dual16x9.wcagLightHidden, false);
  assert.equal(dual16x9.swatchCount, 8);
  assert.equal(dual16x9.dims, '1200 × 675 · Dual');
  assert.ok(dual16x9.leftHalf.mean < 75, `Expected dark left half mean < 75, got ${dual16x9.leftHalf.mean}`);
  assert.ok(dual16x9.rightHalf.mean > 185, `Expected light right half mean > 185, got ${dual16x9.rightHalf.mean}`);
  assert.ok(dual16x9.leftHalf.std > 8, `Expected non-blank dark half variance, got std=${dual16x9.leftHalf.std}`);
  assert.ok(dual16x9.rightHalf.std > 8, `Expected non-blank light half variance, got std=${dual16x9.rightHalf.std}`);
  assert.match(dual16x9.texts, /\bDARK\b/);
  assert.match(dual16x9.texts, /\bLIGHT\b/);
  assert.match(dual16x9.texts, /Dark (AAA|AA) · \d+\.\d:1/);
  assert.match(dual16x9.texts, /Light (AAA|AA) · \d+\.\d:1/);
  assert.match(dual16x9.texts, /npx agent-bubbles apply catppuccin-mocha --dry-run/);

  // 1-Click Copy Markdown button: clipboard success + Copied! visual feedback
  const mdCopyOk = await page.evaluate(`(async () => {
    const btn = document.querySelector('[data-action="copy-markdown"]');
    btn.click();
    await new Promise(r => setTimeout(r, 30));
    return {
      copiedText: window._copied.at(-1),
      btnLabel: btn.textContent,
      btnCopiedAttr: btn.dataset.copied,
      status: $card('status').textContent,
      fallbackHidden: $card('markdown-fallback').hidden,
    };
  })()`);
  assert.match(mdCopyOk.copiedText, /agent-bubbles-catppuccin-mocha-16x9-dual\.png/);
  assert.match(mdCopyOk.copiedText, /https:\/\/fly-pluche\.github\.io\/agent-bubbles\/themes\/catppuccin-mocha\//);
  assert.match(mdCopyOk.copiedText, /npx agent-bubbles apply catppuccin-mocha --dry-run/);
  assert.equal(mdCopyOk.btnLabel, 'Copied!');
  assert.equal(mdCopyOk.btnCopiedAttr, 'true');
  assert.match(mdCopyOk.status, /Markdown/i);
  assert.equal(mdCopyOk.fallbackHidden, true);

  // Switch to Portrait tall Dual mode -> Top half Dark, Bottom half Light
  await page.evaluate(`
    window._texts = [];
    document.querySelector('[data-card-aspect="tall"]').click();
  `);
  await page.waitFor(`${ready} && $card('download').download === 'agent-bubbles-catppuccin-mocha-tall-dual.png'`);

  const dualTall = await page.evaluate(`(() => {
    const canvas = $card('preview');
    return {
      width: canvas.width,
      height: canvas.height,
      download: $card('download').download,
      topHalf: regionStats(40, 140, 1000, 480),
      bottomHalf: regionStats(40, 720, 1000, 480),
      texts: window._texts.join(' | '),
    };
  })()`);
  assert.equal(dualTall.width, 1080);
  assert.equal(dualTall.height, 1350);
  assert.equal(dualTall.download, 'agent-bubbles-catppuccin-mocha-tall-dual.png');
  assert.ok(dualTall.topHalf.mean < 75, `Expected dark top half mean < 75, got ${dualTall.topHalf.mean}`);
  assert.ok(dualTall.bottomHalf.mean > 185, `Expected light bottom half mean > 185, got ${dualTall.bottomHalf.mean}`);
  assert.ok(dualTall.topHalf.std > 8);
  assert.ok(dualTall.bottomHalf.std > 8);
  assert.match(dualTall.texts, /npx agent-bubbles apply catppuccin-mocha --dry-run/);

  // Test Copy Markdown accessible fallback when clipboard writeText rejects
  const mdFallback = await page.evaluate(`(async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new Error('Denied'); } },
    });
    document.querySelector('[data-action="copy-markdown"]').click();
    await new Promise(r => setTimeout(r, 30));
    return {
      fallbackHidden: $card('markdown-fallback').hidden,
      fallbackValue: $card('markdown-fallback').value,
      status: $card('status').textContent,
    };
  })()`);
  assert.equal(mdFallback.fallbackHidden, false);
  assert.match(mdFallback.fallbackValue, /agent-bubbles-catppuccin-mocha-tall-dual\.png/);
  assert.match(mdFallback.fallbackValue, /npx agent-bubbles apply catppuccin-mocha --dry-run/);
  assert.match(mdFallback.status, /Markdown/i);

  // Test unnamed custom remix in Dual mode -> shows npx agent-bubbles preview and zero leaked private text
  await page.evaluate(`(async () => {
    document.getElementById('share-card').close();
    window._texts = [];
    const { openShareCard } = await import('/playground/share-card.mjs');
    openShareCard({
      recipe: ${JSON.stringify(privateRecipe)},
      lang: 'en',
      mode: 'dark',
      persona: 'studio-internal',
      online: false,
      initialFormat: '16:9',
      initialCardMode: 'dual',
    });
  })()`);
  await page.waitFor(`${ready} && $card('download').download === 'agent-bubbles-custom-16x9-dual.png'`);
  const customDual = await page.evaluate(`({
    cli: $card('preview').dataset.abCli,
    texts: window._texts.join(' | '),
  })`);
  assert.equal(customDual.cli, 'npx agent-bubbles preview');
  assert.match(customDual.texts, /npx agent-bubbles preview/);
  assert.doesNotMatch(customDual.texts, /npx agent-bubbles studio/);
  assert.doesNotMatch(customDual.texts, /Confidential|studio-internal|private\.invalid/);

  assert.deepEqual(page.errors, []);
});

test('Share Card dialog (Single & Dual) has zero horizontal overflow in EN & ZH across 320–1280px and stays legible in forced-colors', browserRequired, async t => {
  const userDir = await mkdtemp(join(tmpdir(), 'ab-card-layout-'));
  const server = await preview(0, { userDir, shareBase: 'https://fly-pluche.github.io/agent-bubbles/' });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(userDir, { recursive: true, force: true });
  });

  const targetUrl = 'http://127.0.0.1:' + server.address().port + '/themes/tokyo-night-storm/';
  const host = await openTestPage(t, targetUrl, { monitor: true });
  await host.waitFor('document.querySelector("#try-card:enabled") !== null');

  async function connectEmulation(debuggingPort) {
    const targets = await (await fetch(`http://127.0.0.1:${debuggingPort}/json/list`)).json();
    const target = targets.find(item => item.type === 'page' && item.webSocketDebuggerUrl);
    assert.ok(target, 'No page target on debugging port');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await once(ws, 'open');
    t.after(() => ws.close());
    let seq = 0;
    return (method, params = {}) => new Promise((resolveFn, rejectFn) => {
      const id = ++seq;
      const onMsg = ev => {
        const msg = JSON.parse(ev.data);
        if (msg.id !== id) return;
        ws.removeEventListener('message', onMsg);
        if (msg.error) rejectFn(new Error(msg.error.message));
        else resolveFn(msg.result);
      };
      ws.addEventListener('message', onMsg);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  const cdpSend = await connectEmulation(host.debuggingPort);
  const matrix = [];
  for (const width of [320, 390, 768, 1280]) {
    await cdpSend('Emulation.setDeviceMetricsOverride', {
      width,
      height: 820,
      deviceScaleFactor: 2,
      mobile: width <= 420,
    });
    for (const lang of ['en', 'zh']) {
      await host.evaluate(`(() => {
        document.getElementById('share-card')?.close();
        if (document.documentElement.lang !== ${JSON.stringify(lang)}) document.getElementById('try-lang').click();
        document.getElementById('try-card').click();
      })()`);
      await host.waitFor(`document.querySelector('#share-card[open] #card-download[href]') !== null`);
      await host.evaluate(`document.querySelector('[data-card-mode="dual"]').click()`);
      await host.waitFor(`document.getElementById('card-download')?.download.endsWith('-dual.png') && document.getElementById('card-download')?.hasAttribute('href')`);
      const row = await host.evaluate(`(() => {
        const dlg = document.getElementById('share-card');
        const rect = dlg.getBoundingClientRect();
        return {
          width: ${width},
          lang: ${JSON.stringify(lang)},
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          dlgOverflow: dlg.scrollWidth - dlg.clientWidth,
          fitsViewport: rect.width <= ${width} + 1 && rect.left >= -1 && rect.right <= ${width} + 1,
          dualModeLabel: dlg.querySelector('[data-card-mode="dual"]').textContent.trim(),
          mdBtnLabel: dlg.querySelector('[data-action="copy-markdown"]').textContent.trim(),
        };
      })()`);
      matrix.push(row);
    }
  }
  await cdpSend('Emulation.clearDeviceMetricsOverride');

  for (const row of matrix) {
    assert.ok(row.docOverflow <= 1, `Document overflow at ${row.width}px ${row.lang}: +${row.docOverflow}px`);
    assert.ok(row.dlgOverflow <= 1, `Dialog horizontal overflow at ${row.width}px ${row.lang}: +${row.dlgOverflow}px`);
    assert.equal(row.fitsViewport, true, `Share Card dialog exceeded viewport at ${row.width}px ${row.lang}`);
    if (row.lang === 'zh') {
      assert.equal(row.dualModeLabel, '深浅双拼');
      assert.equal(row.mdBtnLabel, '复制 Markdown');
    } else {
      assert.equal(row.dualModeLabel, 'Dual Dark+Light');
      assert.equal(row.mdBtnLabel, 'Copy Markdown');
    }
  }

  // Real Chromium CDP forced-colors: active check on Share Card dialog
  await cdpSend('Emulation.setEmulatedMedia', {
    features: [{ name: 'forced-colors', value: 'active' }],
  });
  await host.evaluate(`document.getElementById('share-card')?.close(); document.getElementById('try-card').click()`);
  await host.waitFor(`document.querySelector('#share-card[open] #card-download[href]') !== null`);
  const hc = await host.evaluate(`(() => {
    const dlg = document.getElementById('share-card');
    const activeMode = dlg.querySelector('.card-mode-btn[aria-pressed="true"]');
    const swatchDot = dlg.querySelector('.card-swatch-pill i');
    const swatchPill = dlg.querySelector('.card-swatch-pill');
    const download = document.getElementById('card-download');
    return {
      forcedMatches: matchMedia('(forced-colors: active)').matches,
      dialogBorder: parseFloat(getComputedStyle(dlg).borderTopWidth) || 0,
      activeBorder: parseFloat(getComputedStyle(activeMode).borderTopWidth) || 0,
      downloadBorder: parseFloat(getComputedStyle(download).borderTopWidth) || 0,
      swatchDotAdjust: getComputedStyle(swatchDot).forcedColorAdjust,
      swatchPillAdjust: getComputedStyle(swatchPill).forcedColorAdjust,
    };
  })()`);
  assert.equal(hc.forcedMatches, true);
  assert.ok(hc.dialogBorder >= 2, `Expected >= 2px forced-colors dialog border, got ${hc.dialogBorder}`);
  assert.ok(hc.activeBorder >= 2, `Expected >= 2px forced-colors active mode border, got ${hc.activeBorder}`);
  assert.ok(hc.downloadBorder >= 2, `Expected >= 2px forced-colors download border, got ${hc.downloadBorder}`);
  assert.equal(hc.swatchDotAdjust, 'none', 'Swatch color dot must preserve true color in forced-colors');
  assert.equal(hc.swatchPillAdjust, 'auto', 'Swatch pill container must not opt out of forced-colors');

  await cdpSend('Emulation.setEmulatedMedia', { features: [] });
  assert.deepEqual(host.errors, []);
});

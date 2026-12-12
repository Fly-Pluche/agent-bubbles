import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { preview } from '../bin/preview.mjs';
import { cardLink } from '../playground/share-card.mjs';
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

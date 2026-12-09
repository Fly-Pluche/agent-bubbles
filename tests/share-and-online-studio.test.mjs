import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import {
  decodeShareRecipe, encodeShareRecipe, MAX_DECOMPRESSED_BYTES, MAX_JSON_DEPTH, MAX_SHARE_TOKEN_CHARS,
} from 'agent-bubbles/share';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { compileThemeCss } from '../src/core/compile.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { preview } from '../bin/preview.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const examples = new URL('../examples/recipes/', import.meta.url);
const readExample = async name => JSON.parse(await readFile(new URL(name, examples), 'utf8'));
const tokenFor = payload => 'v1.' + deflateRawSync(JSON.stringify(payload)).toString('base64url');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6ioAAAAASUVORK5CYII=';
const withImages = {
  backdrop: { ambient: 'wallpaper', wallpaper: png },
  mascot: {
    customAvatars: { claude: { default: png } },
    modelBindings: ['guest', 'other'].map(id => ({ id, avatars: { idle: png } })),
  },
};
const omittedImages = ['custom-avatars', 'model-avatars', 'wallpaper'];

test('all seven gallery recipes round-trip exactly as compact versioned share links', async () => {
  const files = (await readdir(examples)).filter(name => name.endsWith('.json'));
  assert.equal(files.length, 7);
  for (const file of files) {
    const input = await readExample(file);
    const recipe = normalizeRecipe(input, { strict: true });
    const encoded = await encodeShareRecipe(input);
    assert.match(encoded.token, /^v1\.[A-Za-z0-9_-]+$/);
    assert.ok(encoded.token.length < 1200, file);
    assert.deepEqual(encoded, { recipe, version: 1, token: encoded.token, hash: '#r=' + encoded.token, omitted: [] });
    for (const input of [encoded.token, encoded.hash, ' r=' + encoded.token + '\n']) {
      assert.deepEqual(await decodeShareRecipe(input), { recipe, version: 1, omitted: [] });
    }
  }
});

test('sharing removes only custom images and reports them once, without editing the original', async () => {
  const original = structuredClone(withImages);
  const { recipe, omitted, hash } = await encodeShareRecipe(original);
  assert.deepEqual(original, withImages);
  assert.deepEqual(omitted, omittedImages);
  assert.equal(recipe.backdrop.ambient, 'none');
  assert.equal(recipe.backdrop.wallpaper, '');
  assert.deepEqual(recipe.mascot.customAvatars, {});
  assert.deepEqual(recipe.mascot.modelBindings, [{ id: 'guest' }, { id: 'other' }]);
  assert.deepEqual(await decodeShareRecipe(hash), { version: 1, recipe, omitted });
});

test('share readers bound token characters and inflated UTF-8 bytes', async () => {
  await assert.rejects(decodeShareRecipe('v1.' + '%'.repeat(MAX_SHARE_TOKEN_CHARS)), RangeError);
  const bomb = tokenFor({ v: 1, r: {}, extra: 'a'.repeat(81 * 1024) });
  assert.ok(bomb.length < 300);
  await assert.rejects(decodeShareRecipe(bomb), { name: 'RangeError', message: /64 KiB/ });
  const payload = { v: 1, r: {}, extra: '' };
  payload.extra = 'a'.repeat(MAX_DECOMPRESSED_BYTES - JSON.stringify(payload).length);
  await decodeShareRecipe(tokenFor(payload));
  payload.extra += 'é';
  await assert.rejects(decodeShareRecipe(tokenFor(payload)), RangeError);
});

test('share JSON enforces the nesting limit even in unused fields', async () => {
  let nested = {};
  for (let i = 1; i < MAX_JSON_DEPTH - 1; i++) nested = [nested];
  await decodeShareRecipe(tokenFor({ v: 1, r: {}, extra: nested }));
  await assert.rejects(decodeShareRecipe(tokenFor({ v: 1, r: {}, extra: [nested] })), /depth/);
});

test('share writer refuses oversized tokens and cannot emit an unreadable oversized payload', async () => {
  const binding = name => ({ mascot: { modelBindings: [{ id: 'guest', name }] } });
  await assert.rejects(encodeShareRecipe(binding(randomBytes(18000).toString('base64'))), /16384/);
  await assert.rejects(encodeShareRecipe(binding('界'.repeat(24000))), /64 KiB/);
});

test('untrusted share recipes reject image fields in current, legacy, nested and keyed binding formats', async () => {
  for (const image of ['https://evil.example/pixel.png', 'data:image/svg+xml,<svg/>']) {
    const binding = { id: 'guest', avatars: { default: image } };
    for (const r of [
      { backdrop: { wallpaper: image } },
      { mascot: { customAvatars: { guest: image } } },
      { mascot: { modelBindings: [binding] } },
      { mascot: { modelBindings: { guest: binding } } },
      { modelBindings: [binding] },
      { recipe: { customAvatars: { guest: image } } },
    ]) await assert.rejects(decodeShareRecipe(tokenFor({ v: 1, r })), { name: 'TypeError', message: /images/ });
  }
});

test('share reader requires a supported version, valid framing, recipe enums and safe omission labels', async () => {
  for (const token of [null, '', 'v2.abc', 'v1.+abc', 'v1.a', 'v1.YQ==']) {
    await assert.rejects(decodeShareRecipe(token), TypeError);
  }
  for (const payload of [[], null, { v: 2, r: {} }, { v: 1, r: [] }, { v: 1, r: { mode: 'infrared' } }]) {
    await assert.rejects(decodeShareRecipe(tokenFor(payload)), TypeError);
  }
  for (const o of [null, 'wallpaper', Array(9).fill('x'), [1], [''], ['UPPER'], ['a'.repeat(41)], ['<tag>']]) {
    await assert.rejects(decodeShareRecipe(tokenFor({ v: 1, r: {}, o })), TypeError);
  }
  const o = ['future:asset-v2'];
  assert.deepEqual((await decodeShareRecipe(tokenFor({ v: 1, r: {}, o }))).omitted, o);
  await assert.rejects(encodeShareRecipe({ basePreset: 'unknown' }), TypeError);
});

async function tempDir(t) {
  const path = await mkdtemp(join(tmpdir(), 'ab-share-studio-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

test('static build cleans previous output and protects source and unrelated directories', async t => {
  const temp = await tempDir(t);
  const out = join(temp, 'site');
  const { files } = await buildStudio({ out });
  for (const name of ['index.html', 'playground/boot.mjs', 'assets/chibi/gemini-idle.webp']) assert.ok(files.includes(name));
  await writeFile(join(out, 'stale.txt'), 'stale');
  await buildStudio({ out });
  await assert.rejects(readFile(join(out, 'stale.txt')), { code: 'ENOENT' });
  await symlink(resolve('src'), join(temp, 'source'), 'dir');
  for (const unsafe of ['.', '..', '../new-site', 'src/new-site', join(temp, 'source', 'out'), temp]) {
    await assert.rejects(buildStudio({ out: unsafe }), /output|repository/);
  }
});

const strictCsp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

function closeAfter(t, server) {
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
}

async function serveBuild(t, out, prefix) {
  const errors = [];
  const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' };
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (!path.startsWith(prefix)) throw new Error('Outside mount');
      const file = resolve(out, decodeURIComponent(path.slice(prefix.length)) || 'index.html');
      if (!file.startsWith(out + sep)) throw new Error('Outside directory');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' }).end(data);
    } catch {
      errors.push(req.url);
      res.writeHead(404).end();
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  closeAfter(t, server);
  return { errors, url: 'http://127.0.0.1:' + server.address().port + prefix };
}

const studioReady = 'document.querySelectorAll("#featured-strip .swatch").length === 9 && document.querySelector("#command").textContent';
async function displayedRecipe(page) {
  await page.evaluate('document.querySelector("#recipe-source").open = true');
  return JSON.parse(await page.waitFor('document.querySelector("#json").textContent'));
}

test('static Online Studio shares and restores editable recipes under a strict Pages subpath', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out });
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /<html lang="en" data-studio-mode="online">/);
  assert.ok(html.includes('<meta http-equiv="Content-Security-Policy" content="' + strictCsp + '">'));
  assert.deepEqual(html.match(/<script\b[^>]*>/g), ['<script type="module" src="./playground/boot.mjs">']);
  assert.doesNotMatch(html, /["']\/(?:playground|src)\//);
  assert.equal(await readFile(join(out, '.nojekyll'), 'utf8'), '');
  assert.equal(await readFile(join(out, 'playground/theme.css'), 'utf8'), compileThemeCss({ target: 'generic', bundleAllModules: true }));

  const { url, errors } = await serveBuild(t, out, '/agent-bubbles/');
  const page = await openTestPage(t, url + '?lang=test', { monitor: true });
  await page.waitFor(studioReady);
  assert.equal(await page.evaluate('document.querySelector("#online-badge").checkVisibility()'), true);
  await page.evaluate(`document.querySelector('[name=lang][value=zh]').click();
    const target = document.querySelector('#target-host-top');
    target.value = 'codex'; target.dispatchEvent(new Event('change'));`);
  assert.equal(await page.evaluate('document.querySelector("#online-badge").textContent'), '在线试玩 · 可分享与导出');
  assert.equal(await page.evaluate('document.querySelector("#share-link").textContent'), '复制分享链接');
  assert.equal(await page.evaluate(`[...document.querySelectorAll('[data-apply-live], #save-recipe, #uninstall-live, .port-field, .host-probe')].every(el => !el.checkVisibility())`), true);
  for (const [id, label] of [['undo-recipe', '撤销主题编辑'], ['redo-recipe', '重做主题编辑']]) {
    assert.deepEqual(await page.evaluate(`(() => {
      const button = document.getElementById('${id}');
      return [button.checkVisibility(), button.title, button.getAttribute('aria-label')];
    })()`), [true, label, label]);
  }
  assert.match(await page.evaluate('document.querySelector("#launch-command").textContent'), /remote-debugging-port=9223/);
  assert.match(await page.evaluate('document.querySelector("#command").textContent'), /^node bin\/cli.mjs/);
  assert.equal(await page.evaluate('document.querySelectorAll("#featured-strip button").length'), 9);
  assert.equal(await page.evaluate('document.querySelector("#preset-strip")'), null);
  await page.evaluate(`document.querySelector('[name=lang][value=en]').click();
    document.querySelector('[data-featured="night-sakura-velvet"]').click();
    const blur = document.querySelector('#surface-blur');
    blur.value = '19'; blur.dispatchEvent(new Event('input'));
    Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText: async text => { window.copied = text; }}});
    document.querySelector('#share-link').click();`);
  const hash = await page.waitFor('window.copied && location.hash');
  assert.match(hash, /^#r=v1\./);
  assert.equal(await page.evaluate('window.copied'), url + '?lang=test' + hash);
  assert.match(await page.evaluate('document.querySelector("#notice").textContent'), /Share link copied/);

  const recipient = await openTestPage(t, url + hash, { monitor: true });
  await recipient.waitFor(studioReady);
  await recipient.waitFor('document.querySelector("#notice").textContent.includes("Loaded shared recipe")');
  const expected = await readExample('night-sakura-velvet.json');
  expected.surface.blur = 19;
  assert.deepEqual(await displayedRecipe(recipient), expected);
  assert.equal(await recipient.evaluate('document.querySelector("#surface-blur").value'), '19');

  // An import keeps its images locally. The sender and recipient both see exactly what was omitted.
  await page.evaluate(`const file = new DataTransfer();
    file.items.add(new File([${JSON.stringify(JSON.stringify(withImages))}], 'images.json', {type:'application/json'}));
    const input = document.querySelector('#recipe-file');
    input.files = file.files; input.dispatchEvent(new Event('change'));
    Object.defineProperty(navigator, 'clipboard', {value:undefined});`);
  await page.waitFor('document.querySelector("#notice").textContent.includes("images.json")');
  await page.evaluate('document.querySelector("#share-link").click()');
  await page.waitFor('document.querySelector("#notice").textContent.includes("address bar")');
  const imageNotice = await page.evaluate('document.querySelector("#notice").textContent');
  for (const term of ['wallpaper', 'custom avatars', 'model avatars', 'recipe.json']) assert.ok(imageNotice.includes(term));
  assert.equal((await displayedRecipe(page)).backdrop.wallpaper, png);
  const imageHash = await page.evaluate('location.hash');
  await recipient.evaluate('location.hash = ' + JSON.stringify(imageHash));
  await recipient.waitFor('document.querySelector("#notice").textContent.includes("author")');
  assert.equal((await displayedRecipe(recipient)).backdrop.wallpaper, '');

  const invalid = await openTestPage(t, url + '#r=v1.not-valid', { monitor: true });
  await invalid.waitFor(studioReady);
  await invalid.waitFor('document.querySelector("#notice").dataset.tone === "warning"');
  assert.match(await invalid.evaluate('document.querySelector("#notice").textContent'), /invalid or unsafe/);
  await invalid.evaluate(`document.querySelector('[data-featured="retro-arcade-pop"]').click()`);
  assert.equal((await displayedRecipe(invalid)).basePreset, 'pixel-retro');
  assert.deepEqual([...errors, ...page.errors, ...recipient.errors, ...invalid.errors], []);
});

test('static Studio also boots at the domain root and sends a live preview message', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out });
  const { errors, url } = await serveBuild(t, out, '/');
  const page = await openTestPage(t, url, { monitor: true });
  await page.waitFor(studioReady);
  await page.evaluate(`document.querySelector('[name=mode][value=dark]').click();
    const input = document.querySelector('#message');
    input.textContent = 'Hello from Online Studio';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#composer').requestSubmit();`);
  assert.equal(await page.evaluate('document.documentElement.dataset.uiMode'), 'dark');
  assert.equal(await page.evaluate('document.querySelector("#transcript").lastElementChild.textContent'), 'Hello from Online Studio');
  assert.deepEqual([...errors, ...page.errors], []);
});

test('local Studio keeps a shared recipe when saved host metadata arrives later', browserRequired, async t => {
  const userDir = await tempDir(t);
  const saved = JSON.stringify({ basePreset: 'winter-snow' });
  const file = join(userDir, 'agent-bubbles.recipe.json');
  await writeFile(file, saved);
  const server = await preview(0, { userDir });
  closeAfter(t, server);
  const release = Promise.withResolvers();
  server.prependListener('request', (req, res) => {
    if (req.url !== '/api/studio-info') return;
    const end = res.end.bind(res);
    res.end = (...args) => { release.promise.then(() => end(...args)); return res; };
  });
  const { hash, recipe } = await encodeShareRecipe({ basePreset: 'paper-journal', surface: { blur: 13 } });
  const url = 'http://127.0.0.1:' + server.address().port;
  const page = await openTestPage(t, url + '/' + hash, { monitor: true });
  try {
    await page.waitFor('document.querySelector("#notice")?.textContent.includes("Loaded shared recipe")');
  } finally {
    release.resolve();
  }
  await page.waitFor('document.querySelector("#my-theme-strip .my-theme-card")');
  assert.deepEqual(await displayedRecipe(page), recipe);
  assert.equal(await readFile(file, 'utf8'), saved);
  await page.evaluate('location.href = ' + JSON.stringify(url + '/playground/index.html'));
  await page.waitFor('document.querySelector("#notice")?.textContent.includes("saved")');
  assert.deepEqual(await displayedRecipe(page), normalizeRecipe(JSON.parse(saved)));
  assert.deepEqual(page.errors, []);
});

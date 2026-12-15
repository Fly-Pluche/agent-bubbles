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
import { exportNativeTheme } from 'agent-bubbles/native-theme';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { compileThemeCss } from '../src/core/compile.mjs';
import { normalizeShareBase, shareLinkFor } from '../playground/share-link.mjs';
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

test('Studio share links separate the local editor and the recipient address', () => {
  const currentUrl = 'http://127.0.0.1:4123/playground/index.html?private=value#old';
  const hash = '#r=v1.abc';
  for (const shareBase of [undefined, '', '   ']) {
    assert.equal(shareLinkFor(hash, { currentUrl, shareBase, online: false }),
      'https://fly-pluche.github.io/agent-bubbles/' + hash);
  }
  assert.equal(shareLinkFor(hash, { currentUrl, online: true }),
    'http://127.0.0.1:4123/playground/index.html?private=value' + hash);
  for (const online of [true, false]) {
    const shareBase = 'https://themes.example.org/private/studio/';
    assert.equal(shareLinkFor(hash, { currentUrl, online, shareBase }), shareBase + hash);
  }
  assert.equal(normalizeShareBase('http://intranet:4173/chat/index.html'), 'http://intranet:4173/chat/index.html');
  for (const shareBase of ['//themes.example.com/', '/studio', 'file:///tmp', 'javascript:alert(1)',
    'http:example.org', 'https:///no-host', 'https://user:pass@example.org/', 'https://example.org/?key=secret',
    'https://example.org/#r=v1.abc', 'https://example.org/?', 'https://example.org/#',
    'https://example.org/\nhello', 'https://example.org/\\path']) {
    assert.throws(() => shareLinkFor(hash, { currentUrl, online: false, shareBase }), TypeError);
  }
});

test('all gallery recipes round-trip exactly as compact versioned share links', async () => {
  const files = (await readdir(examples)).filter(name => name.endsWith('.json'));
  for (const name of ['arctic-frost-whale', 'cyber-frosted-snow', 'minimal-focus-composer', 'night-sakura-velvet',
    'obsidian-starlight-cyber', 'retro-arcade-pop', 'sakura-glass-caret']) {
    assert.ok(files.includes(name + '.json'), 'Missing gallery recipe: ' + name);
  }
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
  for (const name of ['index.html', 'playground/boot.mjs', 'assets/chibi/ATTRIBUTION.md']) assert.ok(files.includes(name));
  assert.deepEqual(files.filter(name => /\.webp$/i.test(name)), [], 'buildStudio output must contain 0 .webp files');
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
  const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (!path.startsWith(prefix)) throw new Error('Outside mount');
      const file = resolve(out, decodeURIComponent(path.slice(prefix.length)) + (path.endsWith('/') ? 'index.html' : ''));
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

const studioReady = 'document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent';
async function displayedRecipe(page) {
  await page.evaluate('document.querySelector("#recipe-source").open = true');
  return JSON.parse(await page.waitFor('document.querySelector("#json").textContent'));
}

test('local sharing copies a portable URL and shows the correct link when clipboard access fails', browserRequired, async t => {
  const server = await preview(0, { userDir: await tempDir(t) });
  closeAfter(t, server);
  const localUrl = 'http://127.0.0.1:' + server.address().port + '/?private=local';
  const page = await openTestPage(t, localUrl, { monitor: true });
  await page.waitFor(studioReady);
  await page.evaluate(`document.querySelector('[name=lang][value=en]').click();
    document.querySelector('[data-featured="night-sakura-velvet"]').click();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { window.copied = text; }
    } });
    document.querySelector('#share-link').click()`);
  const copied = await page.waitFor('window.copied');
  const hash = new URL(copied).hash;
  assert.equal(copied, 'https://fly-pluche.github.io/agent-bubbles/' + hash);
  assert.equal(await page.evaluate('location.href'), localUrl + hash);
  assert.deepEqual((await decodeShareRecipe(hash)).recipe, normalizeRecipe(await readExample('night-sakura-velvet.json'), { strict: true }));
  assert.equal(await page.evaluate('document.querySelector("#share-url")'), null);

  await page.evaluate(`Object.defineProperty(navigator, 'clipboard', {value: undefined});
    document.querySelector('#share-link').click()`);
  assert.equal(await page.waitFor('document.querySelector("#share-url")?.value'), copied);
  assert.equal(await page.evaluate(`(() => {
    const field = document.querySelector('#share-url');
    return field.readOnly && field.checkVisibility() && field.selectionStart === 0 && field.selectionEnd === field.value.length;
  })()`), true);
  assert.doesNotMatch(await page.evaluate('document.querySelector("#notice").textContent'), /address bar/);

  await page.evaluate(`const blur = document.querySelector('#surface-blur');
    blur.value = '18'; blur.dispatchEvent(new Event('input'));`);
  assert.equal(await page.evaluate('document.querySelector("#share-url")'), null);
  await page.evaluate(`const base = document.querySelector('meta[name=ab-share-base]') || document.createElement('meta');
    base.name = 'ab-share-base'; base.content = 'https://studio.example.org/team/';
    document.head.append(base);
    document.querySelector('[name=lang][value=zh]').click();
    Object.defineProperty(navigator, 'clipboard', { value: {writeText: async () => { throw Error('denied'); }} });
    document.querySelector('#share-link').click()`);
  const custom = await page.waitFor('document.querySelector("#share-url")?.value');
  assert.equal(custom, 'https://studio.example.org/team/' + await page.evaluate('location.hash'));
  assert.match(await page.evaluate('document.querySelector("#notice").textContent'), /下方/);
  assert.equal((await decodeShareRecipe(new URL(custom).hash)).recipe.surface.blur, 18);

  // Copy from a local editor into an independently hosted Studio with its own origin.
  const out = await tempDir(t);
  await buildStudio({ out });
  const hosted = await serveBuild(t, out, '/team/studio/');
  await page.evaluate(`document.querySelector('meta[name=ab-share-base]').content = ${JSON.stringify(hosted.url)};
    window.copied = '';
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => { window.copied = text; }}});
    document.querySelector('#share-link').click()`);
  const portable = await page.waitFor('window.copied');
  assert.equal(portable, hosted.url + new URL(custom).hash);
  assert.equal(await page.evaluate('document.querySelector("#share-url")'), null);
  const recipient = await openTestPage(t, portable, { monitor: true });
  await recipient.waitFor(studioReady);
  await recipient.waitFor('document.querySelector("#surface-blur").value === "18"');
  assert.deepEqual(await displayedRecipe(recipient), await displayedRecipe(page));
  assert.deepEqual([...page.errors, ...recipient.errors, ...hosted.errors], []);
});

test('static Online Studio shares and restores editable recipes under a strict Pages subpath', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out });
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /<html lang="en" data-studio-mode="online">/);
  assert.ok(html.includes('<meta http-equiv="Content-Security-Policy" content="' + strictCsp + '">'));
  assert.deepEqual(html.match(/<script\b[^>]*>/g), ['<script type="module" src="./playground/boot.mjs">']);
  assert.doesNotMatch(html, /["']\/(?:playground|src)\//);
  assert.equal(await readFile(join(out, '.nojekyll'), 'utf8'), '');
  const studioThemeCss = await readFile(join(out, 'playground/theme.css'), 'utf8');
  assert.equal(studioThemeCss, compileThemeCss({ target: 'generic', bundleAllModules: true, characterPack: false }));
  assert.equal(studioThemeCss.includes('data:image/webp'), false, 'Studio theme.css must contain 0 data:image/webp');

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
  assert.deepEqual(await page.evaluate('[...document.querySelectorAll("#featured-strip button")].map(el => el.dataset.featured)'),
    THEME_PAGES.map(item => item.id));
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
  const expected = normalizeRecipe(await readExample('night-sakura-velvet.json'), { strict: true });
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

test('all 30 theme pages ship with working social covers and a configurable public base', async t => {
  const out = await tempDir(t);
  const shareBase = 'https://example.org/lab/studio';
  const { files } = await buildStudio({ out, shareBase });
  assert.equal(THEME_PAGES.length, 31);
  for (const { slug, id, preset, classic, cover } of THEME_PAGES) {
    const path = 'themes/' + slug + '/';
    const html = await readFile(join(out, path, 'index.html'), 'utf8');
    assert.ok(files.includes(preset ? 'src/presets/' + id + '.mjs' : 'examples/recipes/' + id + '.json'));
    assert.ok(html.includes('data-theme-slug="' + slug + '"'));
    assert.ok(html.includes(strictCsp));
    assert.ok(html.includes('<meta property="og:url" content="' + shareBase + '/' + path + '">'));
    if (classic) {
      assert.equal(cover, 'playground/covers/' + slug + '.svg');
      assert.ok(files.includes(cover), 'Missing built SVG cover: ' + cover);
      const svg = await readFile(join(out, cover), 'utf8');
      assert.match(svg, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      assert.match(svg, /viewBox="0 0 1200 630"/);
      const body = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
      assert.doesNotMatch(body, /<script|<foreignObject|\son[a-z]+\s*=|javascript:|https?:\/\//i);
    } else {
      const image = 'playground/covers/' + slug + '.png';
      assert.ok(html.includes('<meta property="og:image" content="' + shareBase + '/' + image + '">'));
      const bytes = await readFile(join(out, image));
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630]);
    }
    assert.doesNotMatch(html, /ab-studio-token|__SLUG__|PAGE_META/);
  }
  for (const file of ['index.html', 'playground/index.html']) {
    const html = await readFile(join(out, file), 'utf8');
    assert.ok(html.includes('<meta name="ab-share-base" content="' + shareBase + '/">'));
    const href = html.match(/href="([^"]+)" data-i18n="tryThemes"/)[1];
    assert.equal(new URL(href, shareBase + '/' + file).href, shareBase + '/themes/harness-focus/');
  }
  await assert.rejects(buildStudio({ out, shareBase: 'https://example.org/?private=value' }), TypeError);
});

test('a subpath visitor can type, switch mode, copy a clean URL and remix the unmodified recipe', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { errors, url } = await serveBuild(t, out, '/studio/dev/');
  const page = await openTestPage(t, url + 'themes/sakura/?source=test', { monitor: true });
  await page.waitFor('document.querySelector("#try-remix")?.hash.startsWith("#r=v1.")');
  const result = await page.evaluate(`(() => {
    const input = document.getElementById('try-input');
    input.textContent = 'Private text!';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const layer = document.querySelector('[data-ab-typing="sakura-burst"]');
    const burst = layer?.hidden || layer?.childElementCount > 0;
    document.getElementById('try-send').click();
    document.getElementById('try-zen').click();
    document.getElementById('try-mode').click();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {writeText: async value => {window.copied = value;}} });
    document.getElementById('try-share').click();
    return [burst, document.getElementById('try-question').textContent,
      document.getElementById('try-chat').dataset.abZen, document.documentElement.dataset.mode];
  })()`);
  assert.deepEqual(result, [true, 'Private text!', 'true', 'light']);
  assert.equal(await page.waitFor('window.copied'), url + 'themes/sakura/');
  await page.evaluate(`Object.defineProperty(navigator, 'clipboard', {value:undefined});
    document.getElementById('try-share').click()`);
  assert.equal(await page.waitFor('document.getElementById("try-copy-url").value'), url + 'themes/sakura/');
  const remix = await page.evaluate('document.getElementById("try-remix").href');
  const expected = normalizeRecipe(await readExample('night-sakura-velvet.json'), { strict: true });
  assert.deepEqual((await decodeShareRecipe(new URL(remix).hash)).recipe, expected);
  const studio = await openTestPage(t, remix, { monitor: true });
  await studio.waitFor(studioReady);
  await studio.waitFor('document.querySelector("[data-featured=night-sakura-velvet]").getAttribute("aria-pressed")==="true"');
  assert.deepEqual(await studio.evaluate('[document.documentElement.dataset.uiMode, document.getElementById("active-model").value, location.search]'),
    ['light', 'chatgpt', '']);
  assert.deepEqual(await displayedRecipe(studio), expected);
  await studio.evaluate('document.getElementById("export-colors").click()');
  await studio.waitFor('document.getElementById("color-dialog").open');
  for (const [target, mode] of [['codex', 'light'], ['opencode', 'dark']]) {
    const text = await studio.evaluate(`(() => {
      document.getElementById('color-app').value = '${target}';
      const mode = document.getElementById('color-mode');
      mode.value = '${mode}';
      mode.dispatchEvent(new Event('change'));
      return document.getElementById('color-text').value;
    })()`);
    assert.equal(text, exportNativeTheme(expected, { target, mode }).text);
  }
  await studio.evaluate(`Object.defineProperty(navigator, 'clipboard', {value:undefined});
    document.getElementById('color-copy').click()`);
  await studio.waitFor('document.getElementById("color-notice").textContent');
  assert.equal(await studio.evaluate('document.getElementById("color-text").selectionEnd === document.getElementById("color-text").value.length'), true);
  await studio.evaluate('document.getElementById("color-dialog").close()');
  assert.deepEqual(await displayedRecipe(studio), expected);
  assert.deepEqual([...errors, ...page.errors, ...studio.errors], []);
});

test('live theme switching preserves drafts and real companion assets, all scenes and preset routing', browserRequired, async t => {
  const out = await tempDir(t);
  await buildStudio({ out, shareBase: '' });
  const { errors, url } = await serveBuild(t, out, '/themes-test/');
  const page = await openTestPage(t, url + 'themes/sakura/', { monitor: true });
  const run = expr => page.evaluate(expr);
  await page.waitFor('document.querySelector("#try-remix")?.hash.startsWith("#r=v1.")');
  await run(`window.el = id => document.getElementById('try-' + id);
    window.pick = slug => document.querySelector('[data-try-theme="' + slug + '"]').click();
    window.set = (id, value) => {el(id).value = value; el(id).dispatchEvent(new Event('change'));};
    window.companion = () => {
      const img = el('form').querySelector('[data-ab-badge] img');
      if (!img?.src?.startsWith('data:image/svg+xml')) return null;
      return decodeURIComponent(img.src).match(/aria-label="([^"]+)"/)?.[1] ?? null;
    };
    el('input').focus();`);
  assert.equal(await run('el("groups")'), null);
  assert.equal(await run('el("count").textContent'), String(THEME_PAGES.length));
  assert.deepEqual(await run('[...el("themes").children].map(el => el.dataset.tryTheme)'), THEME_PAGES.map(item => item.slug));
  assert.equal(await run('companion()'), 'chatgpt · idle');
  assert.deepEqual(await run('[el("scene-body").querySelectorAll("article").length, !!el("scene-body").querySelector("table"), !!el("scene-body").querySelector("pre")]'), [2, true, true]);
  await run('el("play").click()');
  if (!await run('matchMedia("(prefers-reduced-motion: reduce)").matches')) {
    await page.waitFor('el("echo").textContent && el("form").querySelector("[data-ab-typing] i") !== null');
  }
  await run(`el('input').textContent='Local draft'; el('input').dispatchEvent(new Event('input', {bubbles:true})); pick('frost')`);
  await page.waitFor('location.pathname.endsWith("/themes/frost/") && companion()==="deepseek · idle"');
  assert.deepEqual(await run(`[el('echo').textContent,el('input').textContent,el('chat').querySelector('[data-ab-particles]').dataset.abParticles,
    el('form').querySelector('[data-ab-typing]').dataset.abTyping,!!el('form').querySelector('[data-ab-ornament="snow-drift"]')]`),
    ['', 'Local draft', 'snowfall', 'frost-melt', true]);
  await run(`set('model','claude'); set('status','thinking');set('scene','review')`);
  assert.equal(await run('companion()'), 'claude · thinking');
  assert.equal(await run('el("scene-body").querySelectorAll("article").length'), 3);
  assert.ok(await run('el("scene-body").querySelector("ins").textContent.includes("??")'));
  await run(`set('scene','code')`);
  assert.equal(await run('el("scene-body").querySelectorAll("pre").length'), 2);
  await run(`set('scene','table')`);
  assert.equal(await run('el("scene-body").querySelectorAll("table").length'), 2);
  assert.equal(await run('el("themes").childElementCount'), THEME_PAGES.length);
  await run('pick("winter-snow")');
  await page.waitFor('location.pathname.endsWith("/winter-snow/")');
  await run('history.back()');
  await page.waitFor('document.documentElement.dataset.themeSlug === "frost"');
  await run('pick("retro-arcade-pop")');
  await page.waitFor('el("model").value === "qwen"');
  assert.equal(await run('el("input").textContent'), 'Local draft');
  const target = await run('el("remix").href');
  const studio = await openTestPage(t, target, { monitor: true });
  await studio.waitFor(studioReady);
  await studio.waitFor('document.getElementById("active-model").value === "qwen"');
  await studio.waitFor(`(() => {
    const strip = document.getElementById('featured-strip');
    const item = strip.querySelector('[data-featured=retro-arcade-pop][aria-pressed=true]');
    const rect = item?.getBoundingClientRect(), bounds = strip.getBoundingClientRect();
    return rect && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
  })()`);
  assert.equal(await studio.evaluate('window.scrollY'), 0);
  assert.deepEqual(await displayedRecipe(studio), normalizeRecipe(await readExample('retro-arcade-pop.json')));
  assert.deepEqual([...errors, ...page.errors, ...studio.errors], []);
});

test('three simultaneous previews mirror input and submit with independent effects, then release the chat roots', browserRequired, async t => {
  const server = await preview(0, { userDir: await tempDir(t) });
  closeAfter(t, server);
  const page = await openTestPage(t, 'http://127.0.0.1:' + server.address().port + '/themes/frost/?compare=1', { monitor: true });
  await page.waitFor('document.querySelectorAll("dialog[open] [data-compare-input]").length === 3');
  const effects = await page.evaluate(`(() => {
    const inputs = [...document.querySelectorAll('[data-compare-input]')];
    inputs[0].textContent = 'Preview text';
    inputs[0].dispatchEvent(new Event('input', {bubbles:true}));
    return [...document.querySelectorAll('[data-compare-theme]')].map(root => [
      root.dataset.abPersona, root.querySelector('[data-compare-input]').textContent,
      root.querySelector('[data-ab-typing]').dataset.abTyping, root.querySelector('[data-ab-particles]').dataset.abParticles,
      (() => {
        const src = root.querySelector('[data-ab-badge] img')?.src ?? '';
        return src.startsWith('data:image/svg+xml') ? (decodeURIComponent(src).match(/aria-label="([^"]+)"/)?.[1] ?? '') : src;
      })(),
    ]);
  })()`);
  assert.deepEqual(effects, [
    ['gemini','Preview text','sparkles','starlight','gemini · idle'],
    ['chatgpt','Preview text','sakura-burst','sakura-rain','chatgpt · idle'],
    ['deepseek','Preview text','frost-melt','snowfall','deepseek · idle'],
  ]);
  for (const [group, slugs] of [
    ['night', ['starship', 'tokyo-rain', 'whale-fall']],
    ['light', ['firefly-forest', 'liquid-glass', 'kyoto-autumn']],
  ]) {
    await page.evaluate(`document.querySelector('#try-collection').value='${group}';
      document.querySelector('#try-collection').dispatchEvent(new Event('change'))`);
    await page.waitFor('!document.querySelector("#try-collection").disabled');
    assert.deepEqual(await page.evaluate('[...document.querySelectorAll("[data-compare-theme]")].map(el=>el.dataset.compareTheme)'), slugs);
    assert.deepEqual(await page.evaluate('[...document.querySelectorAll("[data-compare-input]")].map(el=>el.textContent)'), Array(3).fill('Preview text'));
    assert.equal(await page.evaluate('document.querySelectorAll("[data-ab-runtime=mounted]").length'), 4);
  }
  await page.evaluate('document.querySelector("[data-compare-input]").closest("form").requestSubmit()');
  await page.waitFor('document.querySelectorAll("[data-compare-theme][data-ab-status=done]").length === 3');
  await page.evaluate('document.querySelector("dialog").close()');
  await page.waitFor('document.querySelectorAll("[data-compare-theme]").length === 0');
  assert.equal(await page.evaluate('document.querySelectorAll("[data-ab-runtime=mounted]").length'), 1);
  assert.deepEqual(page.errors, []);
});

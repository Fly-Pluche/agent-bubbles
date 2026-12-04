import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { once } from 'node:events';
import fs, { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from '../bin/preview.mjs';

const applyRoute = '/api/apply-codex-theme';
const uninstallRoute = '/api/uninstall-codex-theme';
const infoRoute = '/api/studio-info';
const tokenTag = /<meta name="ab-studio-token" content="([a-f0-9]{48})">/;

async function studio(t) {
  const dir = await mkdtemp(join(tmpdir(), 'agent-bubbles-preview-'));
  const userDir = join(dir, 'user');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await preview(0, { userDir });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  async function http(path, { method = 'GET', headers = {}, body, setHost = true } = {}) {
    const req = request(origin + path, { method, headers, setHost, agent: false });
    const response = once(req, 'response');
    req.end(body);
    const [res] = await response;
    const chunks = [];
    for await (const chunk of res) chunks.push(chunk);
    return { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') };
  }
  const index = await http('/');
  assert.equal(index.status, 200);
  const token = index.body.match(tokenTag)?.[1];
  assert.ok(token, 'Studio HTML must carry a per-launch token');
  function post(path, overrides = {}, body = '{}') {
    const headers = { origin, 'x-ab-studio-token': token, 'content-type': 'application/json; charset=utf-8', ...overrides };
    for (const key of Object.keys(headers)) if (headers[key] === null) delete headers[key];
    return http(path, { method: 'POST', headers, body });
  }
  return { dir, userDir, http, post, token, port, origin };
}

test('Studio checks the bound Host on every route and protects its token-bearing HTML', async t => {
  const s = await studio(t);
  for (const path of ['/', '/playground/index.html']) {
    const page = await s.http(path, { headers: { host: `LOCALHOST:${s.port}` } });
    assert.equal(page.status, 200);
    assert.equal(page.headers['x-frame-options'], 'DENY');
    assert.equal(page.headers['content-security-policy'], "frame-ancestors 'none'");
    assert.equal(page.body.match(tokenTag)[1], s.token);
  }
  for (const path of ['/', '/playground/index.html', infoRoute, '/playground/theme.css', '/assets/chibi/character-pack.json', '/missing']) {
    for (const host of ['foreign.invalid', 'localhost:0', '127.0.0.1', `localhost.:${s.port}`]) {
      const res = await s.http(path, { headers: { host } });
      assert.equal(res.status, 403);
      assert.ok(!res.body.includes(s.token));
    }
  }
  assert.equal((await s.http('/', { setHost: false })).status, 403);
  assert.equal((await s.http(infoRoute)).body.includes(s.token), false);
  assert.notEqual((await studio(t)).token, s.token);
});

test('both Studio mutations require the current origin, token and JSON media type before writing', async t => {
  const s = await studio(t);
  for (const route of [applyRoute, uninstallRoute]) {
    for (const headers of [
      { host: 'foreign.invalid' }, { origin: null }, { origin: 'null' },
      { origin: 'http://localhost:0' }, { origin: s.origin + '/' },
      { origin: `https://localhost:${s.port}` }, { origin: 'http://foreign.invalid' },
      { 'x-ab-studio-token': null }, { 'x-ab-studio-token': 'wrong' },
    ]) {
      assert.equal((await s.post(route, headers)).status, 403);
    }
    for (const type of [null, 'text/plain', 'application/jsonp']) {
      assert.equal((await s.post(route, { 'content-type': type })).status, 415);
    }
    assert.equal((await s.post(route, {}, '{')).status, 400);
  }
  assert.equal(existsSync(s.userDir), false);
});

test('both Studio mutations return 413 on streamed bodies over 10 MiB before changing files', async t => {
  const s = await studio(t);
  const css = join(s.userDir, 'custom.css');
  assert.equal((await s.post(applyRoute)).status, 200);
  const before = await readFile(css, 'utf8');
  const oversized = Buffer.alloc(10 * 1024 * 1024 + 1, 32);
  for (const route of [applyRoute, uninstallRoute]) {
    const res = await s.post(route, { 'transfer-encoding': 'chunked' }, oversized);
    assert.equal(res.status, 413);
    assert.equal(await readFile(css, 'utf8'), before);
  }
});

test('Studio reports actual host availability before and after saving local files', async t => {
  const s = await studio(t);
  const checkInfo = async () => JSON.parse((await s.http(infoRoute)).body);
  assert.equal((await checkInfo()).codexThemeInstalled, false);
  const applied = await s.post(applyRoute, { origin: `http://localhost:${s.port}` }, '{"recipe":{"basePreset":"winter-snow"}}');
  assert.equal(applied.status, 200);
  const data = JSON.parse(applied.body);
  assert.equal(data.codexThemeInstalled, false);
  assert.equal(JSON.parse(await readFile(data.recipePath, 'utf8')).basePreset, 'winter-snow');
  assert.equal((await checkInfo()).codexThemeInstalled, false);
  await mkdir(join(s.dir, 'core'));
  assert.equal((await checkInfo()).codexThemeInstalled, true);
  assert.equal(JSON.parse((await s.post(applyRoute)).body).codexThemeInstalled, true);
  assert.equal((await s.post(uninstallRoute)).status, 200);
  assert.equal(existsSync(join(s.userDir, 'custom.css')), false);
  assert.equal(existsSync(join(s.userDir, 'custom.js')), false);
});

test('failed Apply preserves the saved recipe and both host files on a marker or lock error', async t => {
  const s = await studio(t);
  await mkdir(s.userDir);
  const recipePath = join(s.userDir, 'agent-bubbles.recipe.json');
  const css = join(s.userDir, 'custom.css');
  const js = join(s.userDir, 'custom.js');
  await writeFile(recipePath, 'previous recipe\n');
  await writeFile(css, '/* existing customization */');
  await writeFile(js, '// >>> agent-bubbles:start >>>\n');
  async function checkFailedApply(expected) {
    const res = await s.post(applyRoute);
    assert.equal(res.status, 400);
    assert.match(JSON.parse(res.body).error, expected);
    assert.equal(await readFile(recipePath, 'utf8'), 'previous recipe\n');
    assert.equal(await readFile(css, 'utf8'), '/* existing customization */');
    assert.equal(await readFile(js, 'utf8'), '// >>> agent-bubbles:start >>>\n');
  }
  await checkFailedApply(/Ambiguous/);
  await mkdir(join(s.userDir, '.agent-bubbles.lock'));
  await checkFailedApply(/locked/);
});

test('an error committing the recipe rolls both installed host files back to the previous theme', async t => {
  const s = await studio(t);
  assert.equal((await s.post(applyRoute)).status, 200);
  const files = ['custom.css', 'custom.js', 'agent-bubbles.recipe.json'].map(name => join(s.userDir, name));
  const originals = await Promise.all(files.map(path => readFile(path)));
  const rename = fs.renameSync;
  const attempts = [];
  t.mock.method(fs, 'renameSync', (source, destination) => {
    attempts.push(destination);
    if (destination === files[2]) throw new Error('Simulated recipe write error');
    return rename(source, destination);
  });
  const res = await s.post(applyRoute, {}, '{"recipe":{"basePreset":"winter-snow"}}');
  assert.equal(res.status, 400);
  assert.deepEqual(attempts, [files[0], files[1], files[2], files[1], files[0]]);
  assert.deepEqual(await Promise.all(files.map(path => readFile(path))), originals);
  assert.equal(existsSync(join(s.userDir, '.agent-bubbles.lock')), false);
});

test('Studio refuses symbolic links for a saved recipe or a host customization file', async t => {
  const s = await studio(t);
  await mkdir(s.userDir);
  const target = join(s.dir, 'linked-file');
  await writeFile(target, 'original');
  for (const name of ['agent-bubbles.recipe.json', 'custom.css', 'custom.js']) {
    const link = join(s.userDir, name);
    await symlink(target, link);
    const res = await s.post(applyRoute);
    assert.equal(res.status, 400);
    assert.match(JSON.parse(res.body).error, /symbolic link/);
    assert.equal(await readFile(target, 'utf8'), 'original');
    await rm(link);
  }
  assert.equal(existsSync(join(s.userDir, 'custom.css')), false);
});

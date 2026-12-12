import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import fs, { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probeHost } from '../src/adapters/cdp.mjs';
import { exportDesktopBundle } from '../src/adapters/export-bundle.mjs';
import { preview } from '../bin/preview.mjs';
import { featuredMixes } from '../playground/featured.mjs';

const applyRoute = '/api/apply-codex-theme';
const uninstallRoute = '/api/uninstall-codex-theme';
const infoRoute = '/api/studio-info';
const tokenTag = /<meta name="ab-studio-token" content="([a-f0-9]{48})">/;

async function studio(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'agent-bubbles-preview-'));
  const userDir = join(dir, 'user');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await preview(0, { userDir, ...options });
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
  for (const path of ['/', '/playground/index.html', infoRoute, '/api/doctor-hints', '/playground/theme.css', '/assets/chibi/character-pack.json', '/missing']) {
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

test('Studio mutations require the current origin, token and JSON media type before writing', async t => {
  const s = await studio(t);
  for (const route of [applyRoute, uninstallRoute, '/api/temporary-host', '/api/backup-host', '/api/restore-host', '/api/export-bundle', '/api/import-bundle']) {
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

test('Studio mutations return 413 on streamed bodies over 10 MiB before changing files', async t => {
  const s = await studio(t);
  const css = join(s.userDir, 'custom.css');
  assert.equal((await s.post(applyRoute)).status, 200);
  const before = await readFile(css, 'utf8');
  const oversized = Buffer.alloc(10 * 1024 * 1024 + 1, 32);
  for (const route of [applyRoute, uninstallRoute, '/api/temporary-host', '/api/backup-host', '/api/restore-host', '/api/export-bundle', '/api/import-bundle']) {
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

test('Studio serves featured and contributed recipes with GET and HEAD', async t => {
  const s = await studio(t);
  const directory = new URL('../examples/recipes/', import.meta.url);
  const files = fs.readdirSync(directory).filter(name => name.endsWith('.json'));
  for (const mix of featuredMixes) if (!mix.preset) assert.ok(files.includes(mix.id + '.json'), mix.id);
  for (const file of files) {
    const path = '/examples/recipes/' + file;
    const response = await s.http(path);
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /application\/json/);
    assert.equal(response.body, await readFile(new URL(file, directory), 'utf8'));
    const head = await s.http(path, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal((await s.post(path)).status, 405);
  }
  assert.equal((await s.http('/examples/custom-character-pack.json')).status, 404);
});

test('host-status probes discovery only and Apply reports each window on the selected port', async t => {
  const s = await studio(t);
  const port = 54329;
  const status = target => s.http('/api/host-status?target=' + target + '&port=' + port);
  const post = (target, route = 'apply-host', selectedPort = port) => s.post('/api/' + route, {},
    JSON.stringify({ target, port: selectedPort, recipe: { basePreset: 'winter-snow' } }));
  const info = body => JSON.parse(body.body);
  for (const invalid of ['generic', 'unknown']) assert.equal((await status(invalid)).status, 400);
  for (const invalid of ['', '-1', '65536', '0', '22.2', 'abc']) {
    assert.equal((await s.http('/api/host-status?target=dsh&port=' + invalid)).status, 400);
    if (invalid) {
      assert.equal((await post('dsh', 'apply-host', invalid)).status, 400);
      assert.equal((await post('dsh', 'uninstall-host', invalid)).status, 400);
    }
  }
  assert.equal((await s.http('/api/host-status?target=codex', { headers: { host: 'foreign.invalid' } })).status, 403);
  let pages = [];
  let offline = false;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:' + port + '/json/list');
    assert.equal(options.redirect, 'error');
    if (offline) throw new Error('Offline fixture');
    return Response.json(pages);
  });
  const sockets = [];
  const previous = globalThis.WebSocket;
  globalThis.WebSocket = class {
    constructor(endpoint) {
      this.id = endpoint.pathname.split('/').at(-1);
      sockets.push(this.id);
      queueMicrotask(() => this.onopen());
    }
    send() {
      const reply = this.id === 'closed' ? { error: { message: 'Fixture window closed' } } : { result: { result: { value: true } } };
      this.onmessage({ data: JSON.stringify({ id: 1, ...reply }) });
    }
    close() {}
  };
  t.after(() => { globalThis.WebSocket = previous; });
  const ag = info(await status('antigravity'));
  assert.equal(ag.codexThemeInstalled, false);
  assert.equal(ag.cdp.status, 'no-chat-window');
  const temporary = async (target, clean = false) => info(await s.post('/api/temporary-host', {},
    JSON.stringify({ target, port, clean, ...(!clean && { recipe: { basePreset: 'imessage' } }) })));
  assert.equal((await temporary('antigravity')).ok, false);
  assert.equal(existsSync(s.userDir), false);
  for (const [target, url, defaultPort] of [['dsh', 'dsh-app://app/', 9224], ['codex', 'app://-/', 9223]]) {
    const page = id => ({ id, url, type: 'page', webSocketDebuggerUrl: 'ws://localhost:' + port + '/devtools/page/' + id });
    pages = [{ ...page('helper'), type: 'worker' }];
    assert.deepEqual(info(await status(target)), { ok: true, target, defaultPort, port, reachable: true,
      windowCount: 0, totalTargets: 1, status: 'no-chat-window', error: null });
    const zero = await post(target);
    assert.equal(zero.status, 200);
    const saved = info(zero);
    assert.equal(saved.ok, false);
    assert.equal(saved.applied, false);
    assert.equal(saved.saved, true);
    assert.deepEqual(saved.skipped, ['helper']);
    assert.deepEqual(saved.updated, []);
    assert.deepEqual(JSON.parse(await readFile(saved.recipePath)), saved.recipe);

    pages.push(page('closed'));
    const failed = info(await post(target));
    assert.equal(failed.ok, false);
    assert.deepEqual(failed.failed, [{ id: 'closed', error: 'Fixture window closed' }]);
    pages.push(page('chat'));
    const before = sockets.length;
    const ready = info(await status(target));
    assert.equal(ready.status, 'ready');
    assert.equal(ready.windowCount, 2);
    assert.equal(ready.totalTargets, 3);
    assert.equal(sockets.length, before, 'probe opened a WebSocket');
    const partial = info(await post(target));
    assert.ok(partial.applied && partial.ok && partial.partial && partial.saved);
    assert.deepEqual(partial.updated, ['chat']);
    assert.deepEqual(partial.failed, failed.failed);
    assert.equal(partial.port, port);
    const previewResult = await temporary(target);
    assert.equal(previewResult.ok, false);
    assert.equal(previewResult.partial, true);
    assert.deepEqual(previewResult.updated, ['chat']);
    assert.deepEqual(previewResult.failed, failed.failed);
    assert.deepEqual(JSON.parse(await readFile(saved.recipePath)), saved.recipe);

    pages = [page('chat')];
    assert.equal((await temporary(target)).ok, true);
    assert.equal((await temporary(target, true)).clean, true);
    assert.deepEqual(JSON.parse(await readFile(saved.recipePath)), saved.recipe);
    const full = info(await post(target));
    assert.ok(full.applied && full.ok && full.saved);
    assert.equal(full.partial, false);
    assert.deepEqual(full.updated, ['chat']);
    assert.deepEqual(full.failed, []);
    const clean = info(await post(target, 'uninstall-host'));
    assert.equal(clean.clean, true);
    assert.equal(clean.port, port);
    assert.deepEqual(clean.updated, ['chat']);
  }
  offline = true;
  const unreachable = info(await status('codex'));
  assert.equal(unreachable.status, 'unreachable');
  assert.equal(unreachable.reachable, false);
  assert.match(unreachable.error, /Offline fixture/);
  const failure = await post('codex');
  assert.equal(failure.status, 400);
  assert.equal(info(failure).ok, false);
});

test('probeHost times out when a loopback discovery endpoint leaves the response open', { timeout: 4500 }, async t => {
  const calls = [];
  const server = createServer(req => calls.push([req.method, req.url]));
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const port = server.address().port;
  const result = await probeHost({ target: 'dsh', port });
  assert.deepEqual(calls, [['GET', '/json/list']]);
  assert.equal(result.status, 'unreachable');
  assert.equal(result.reachable, false);
  assert.equal(result.port, port);
  assert.match(result.error, /timeout/i);
});

test('local theme links serve previews without the Studio write token and reject invalid paths', async t => {
  const s = await studio(t);
  for (const slug of ['sakura', 'starlight', 'focus']) {
    const path = '/themes/' + slug;
    const redirect = await s.http(path + '?lang=zh');
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.location, path + '/?lang=zh');
    const page = await s.http(path + '/');
    assert.equal(page.status, 200);
    assert.equal(page.headers['x-frame-options'], 'DENY');
    assert.ok(page.body.includes('data-theme-slug="' + slug + '"'));
    assert.ok(!page.body.includes(s.token));
    assert.equal((await s.http(path + '/index.html')).body, page.body);
    assert.equal((await s.http(path + '/', { method: 'HEAD' })).body, '');
    assert.equal((await s.post(path + '/')).status, 405);
  }
  assert.equal((await s.http('/themes/missing/')).status, 404);
  assert.equal((await s.http('/playground/try.html')).status, 404);
  await assert.rejects(preview(0, { userDir: s.userDir, shareBase: 'file:///tmp' }), TypeError);
});

test('only an explicit, validated launch may start a default desktop app from local Studio', async t => {
  const calls = [];
  for (const [platform, target, supported] of [
    ['darwin', 'codex', true], ['darwin', 'dsh', true], ['win32', 'antigravity', true],
    ['win32', 'codex', false], ['linux', 'antigravity', false],
  ]) {
    const s = await studio(t, { platform, launch: async options => {
      calls.push(options);
      return { injection: { updated: ['test'], skipped: [], failed: [], port: options.port, clean: false } };
    } });
    const post = body => s.post('/api/temporary-host', {}, JSON.stringify(body));
    const valid = { target, port: 42345, recipe: { basePreset: 'cyber-neon' }, launch: true };
    const before = calls.length;
    for (const extra of [
      { target: 'generic' }, { target: undefined }, { recipe: null }, { recipe: { basePreset: 'unknown' } },
      { launch: 'true' }, { port: -1 }, { clean: true }, { appPath: '/tmp/foo' }, { platform: 'darwin' },
      { clean: 1 }, { noInject: true }, { userDir: '/tmp/foo' },
    ]) assert.equal((await post({ ...valid, ...extra })).status, 400);
    assert.equal(calls.length, before);
    const response = await post(valid);
    assert.equal(response.status, supported ? 200 : 400);
    assert.equal(calls.length, before + Number(supported));
    if (supported) {
      const last = calls.at(-1);
      assert.deepEqual(Object.keys(last).sort(), ['platform', 'port', 'recipe', 'target']);
      assert.equal(last.recipe.basePreset, 'cyber-neon');
      assert.equal(last.target, target);
      assert.equal(last.platform, platform);
      assert.equal(JSON.parse(response.body).ok, true);
    }
    assert.equal(existsSync(s.userDir), false);
  }
});

test('studio-info reports injected app detection and backup-host/restore-host round-trip safely', async t => {
  const s = await studio(t, {
    platform: 'darwin',
    detectApp: target => target === 'codex'
      ? { installed: true, appPath: '/Applications/ChatGPT.app' }
      : { installed: false, appPath: null },
  });

  const initialInfo = JSON.parse((await s.http(infoRoute)).body);
  assert.equal(initialInfo.platform, 'darwin');
  assert.deepEqual(initialInfo.installedApps, {
    antigravity: { installed: false, appPath: null },
    codex: { installed: true, appPath: '/Applications/ChatGPT.app' },
    dsh: { installed: false, appPath: null },
  });
  assert.deepEqual(initialInfo.backups, []);

  assert.equal((await s.post('/api/restore-host')).status, 404);
  for (const badBackup of ['{"out":"/tmp/evil"}', '{"userDir":"/tmp/evil"}', '{"target":"codex"}', '[]', 'null']) {
    assert.equal((await s.post('/api/backup-host', {}, badBackup)).status, 400);
  }

  await mkdir(s.userDir, { recursive: true });
  const cssPath = join(s.userDir, 'custom.css');
  const recipePath = join(s.userDir, 'agent-bubbles.recipe.json');
  await writeFile(cssPath, '/* state v1 */\n', 'utf8');
  await writeFile(recipePath, '{"basePreset":"winter-snow"}\n', 'utf8');

  const firstRes = await s.post('/api/backup-host', {}, '{}');
  assert.equal(firstRes.status, 200);
  const firstBackup = JSON.parse(firstRes.body);
  assert.equal(firstBackup.ok, true);
  assert.equal(firstBackup.count, 2);
  assert.equal(firstBackup.backups.length, 1);
  assert.equal(firstBackup.backupPath, firstBackup.backups[0].path);

  await writeFile(cssPath, '/* state v2 */\n', 'utf8');
  await writeFile(recipePath, '{"basePreset":"cyber-neon"}\n', 'utf8');
  await new Promise(resolve => setTimeout(resolve, 15));

  const secondRes = await s.post('/api/backup-host', {}, '{}');
  assert.equal(secondRes.status, 200);
  const secondBackup = JSON.parse(secondRes.body);
  assert.equal(secondBackup.backups.length, 2);
  assert.equal(secondBackup.backups[0].id, secondBackup.id);

  const infoAfterBackup = JSON.parse((await s.http(infoRoute)).body);
  assert.deepEqual(infoAfterBackup.backups, secondBackup.backups);

  for (const badRestore of [
    '{"from":"/tmp/evil"}', '{"userDir":"/tmp/evil"}', '{"dryRun":true}', '[]', 'null',
    '{"id":"../escape"}', '{"id":".."}', '{"id":"."}', '{"id":"a/b"}', '{"id":"bad id"}', '{"id":""}', '{"id":null}', '{"id":123}',
  ]) {
    assert.equal((await s.post('/api/restore-host', {}, badRestore)).status, 400);
  }
  assert.equal((await s.post('/api/restore-host', {}, '{"id":"missing-snapshot-id"}')).status, 404);

  await writeFile(cssPath, '/* mutated */\n', 'utf8');
  const restoreFirstRes = await s.post('/api/restore-host', {}, JSON.stringify({ id: firstBackup.id }));
  assert.equal(restoreFirstRes.status, 200);
  const restoreFirst = JSON.parse(restoreFirstRes.body);
  assert.equal(restoreFirst.ok, true);
  assert.equal(restoreFirst.id, firstBackup.id);
  assert.equal(restoreFirst.restoredCount, 2);
  assert.equal(restoreFirst.from, firstBackup.backupPath);
  assert.equal(await readFile(cssPath, 'utf8'), '/* state v1 */\n');
  assert.equal(await readFile(recipePath, 'utf8'), '{"basePreset":"winter-snow"}\n');

  await writeFile(cssPath, '/* mutated again */\n', 'utf8');
  const restoreLatestRes = await s.post('/api/restore-host', {}, '{}');
  assert.equal(restoreLatestRes.status, 200);
  const restoreLatest = JSON.parse(restoreLatestRes.body);
  assert.equal(restoreLatest.ok, true);
  assert.equal(restoreLatest.id, secondBackup.id);
  assert.equal(restoreLatest.restoredCount, 2);
  assert.equal(await readFile(cssPath, 'utf8'), '/* state v2 */\n');
  assert.equal(await readFile(recipePath, 'utf8'), '{"basePreset":"cyber-neon"}\n');
});

test('doctor-hints validates targets, enforces Host protection, and returns concise deterministic diagnostics', async t => {
  const doctorCalls = [];
  const autostartCalls = [];
  const sampleAutostart = {
    antigravity: {
      target: 'antigravity',
      platform: 'darwin',
      installed: true,
      running: true,
      healthy: true,
      label: 'com.agent-bubbles.watch',
      servicePath: '/Users/test/Library/LaunchAgents/com.agent-bubbles.watch.plist',
      recipeExists: true,
      recipeValid: true,
      recipeError: null,
      matchesTarget: true,
      matchesUserDir: true,
      targets: ['antigravity'],
      error: null,
      summary: 'Autostart for antigravity on darwin (com.agent-bubbles.watch) is installed and running; saved recipe is valid.',
    },
    codex: {
      target: 'codex',
      platform: 'darwin',
      installed: true,
      running: false,
      healthy: false,
      label: 'com.agent-bubbles.watch',
      servicePath: '/Users/test/Library/LaunchAgents/com.agent-bubbles.watch.plist',
      recipeExists: true,
      recipeValid: true,
      recipeError: null,
      matchesTarget: true,
      matchesUserDir: true,
      targets: ['codex'],
      error: null,
      summary: 'Autostart for codex on darwin (com.agent-bubbles.watch) is installed but stopped; saved recipe is valid.',
    },
    dsh: {
      target: 'dsh',
      platform: 'darwin',
      installed: false,
      running: false,
      healthy: false,
      label: 'com.agent-bubbles.watch',
      servicePath: '/Users/test/Library/LaunchAgents/com.agent-bubbles.watch.plist',
      recipeExists: false,
      recipeValid: false,
      recipeError: null,
      matchesTarget: true,
      matchesUserDir: true,
      targets: [],
      error: null,
      summary: 'Autostart for dsh on darwin (com.agent-bubbles.watch) is not installed; saved recipe is missing.',
    },
  };
  const sampleHosts = {
    antigravity: {
      target: 'antigravity',
      installed: true,
      appPath: '/Applications/Antigravity.app',
      savedRecipe: { path: '/tmp/user/agent-bubbles.recipe.json', exists: true, valid: true, error: null },
      cdp: { target: 'antigravity', port: 9222, reachable: true, windowCount: 1, totalTargets: 2, status: 'ready', error: null },
      status: 'ready',
      fixHints: [
        {
          category: 'cdp',
          severity: 'info',
          title: 'Antigravity CDP is reachable on port 9222',
          reason: 'Detected 1 chat window(s); you can inject a theme immediately.',
          commands: ['agent-bubbles inject --target antigravity --port 9222 --recipe /tmp/user/agent-bubbles.recipe.json'],
        },
      ],
    },
    codex: {
      target: 'codex',
      installed: true,
      appPath: '/Applications/ChatGPT.app',
      savedRecipe: { path: '/tmp/user/agent-bubbles.codex.recipe.json', exists: true, valid: true, error: null },
      cdp: { target: 'codex', port: null, reachable: false, windowCount: 0, totalTargets: 0, status: 'unreachable', error: 'Connection refused' },
      status: 'not-connected',
      fixHints: [
        {
          category: 'cdp',
          severity: 'warn',
          title: 'Codex Desktop is running without remote debugging',
          reason: 'Quit Codex Desktop completely, then relaunch with --remote-debugging-port=9223.',
          commands: [
            'osascript -e \'quit app "ChatGPT"\'',
            'agent-bubbles launch --target codex',
          ],
        },
      ],
    },
    dsh: {
      target: 'dsh',
      installed: false,
      appPath: null,
      savedRecipe: { path: '/tmp/user/agent-bubbles.dsh.recipe.json', exists: false, valid: false, error: null },
      cdp: { target: 'dsh', port: null, reachable: false, windowCount: 0, totalTargets: 0, status: 'unreachable', error: 'Connection refused' },
      status: 'not-connected',
      fixHints: [
        {
          category: 'install',
          severity: 'warn',
          title: 'DSH Harness Desktop not detected in standard macOS locations',
          reason: 'Install DSH Harness Desktop or pass its executable with --app-path on macOS.',
          commands: ['agent-bubbles launch --target dsh --app-path "/Applications/DSH Desktop.app"'],
        },
      ],
    },
  };

  let failNext = false;
  let failAutostart = false;
  const s = await studio(t, {
    platform: 'darwin',
    doctor: async options => {
      doctorCalls.push(options);
      if (failNext) {
        failNext = false;
        throw new Error('Simulated doctor failure');
      }
      const ids = options.target ? [options.target] : ['antigravity', 'codex', 'dsh'];
      return {
        ok: true,
        platform: options.platform,
        node: { ok: true, current: '22.14.0', required: '22.13.0' },
        fixHints: [],
        hosts: ids.map(id => sampleHosts[id]),
      };
    },
    autostartStatus: options => {
      autostartCalls.push(options);
      if (failAutostart) {
        failAutostart = false;
        throw new Error('Simulated autostart probe failure');
      }
      return sampleAutostart[options.target];
    },
  });

  // Strict Host header protection & method restriction
  for (const host of ['foreign.invalid', 'localhost:0', '127.0.0.1']) {
    assert.equal((await s.http('/api/doctor-hints?target=codex', { headers: { host } })).status, 403);
  }
  assert.equal((await s.http('/api/doctor-hints', { setHost: false })).status, 403);
  assert.equal((await s.post('/api/doctor-hints')).status, 405);

  // Invalid target allowlist rejection
  for (const query of ['?target=', '?target=generic', '?target=unknown', '?target=../etc', '?target=codex&target=dsh']) {
    const bad = await s.http('/api/doctor-hints' + query);
    assert.equal(bad.status, 400);
    assert.equal(JSON.parse(bad.body).ok, false);
  }
  assert.equal(doctorCalls.length, 0);

  // All hosts when target is omitted (and query parameters like userDir are never forwarded)
  const allRes = await s.http('/api/doctor-hints?userDir=/tmp/evil&platform=win32');
  assert.equal(allRes.status, 200);
  assert.equal(allRes.headers['cache-control'], 'no-store');
  assert.equal(allRes.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual(doctorCalls.at(-1), {
    target: undefined,
    userDir: s.userDir,
    platform: 'darwin',
    fixHints: true,
  });
  const allData = JSON.parse(allRes.body);
  assert.equal(allData.ok, true);
  assert.equal(allData.platform, 'darwin');
  assert.deepEqual(allData.node, { ok: true, current: '22.14.0', required: '22.13.0' });
  assert.deepEqual(allData.hosts.map(h => h.id), ['antigravity', 'codex', 'dsh']);
  assert.deepEqual(Object.keys(allData.hosts[0]).sort(), [
    'appPath', 'autostart', 'hints', 'id', 'installed', 'name', 'port', 'reachable', 'savedRecipe',
  ]);
  assert.equal(allData.hosts[0].reachable, true);
  assert.equal(allData.hosts[0].port, 9222);
  assert.deepEqual(allData.hosts[0].autostart, sampleAutostart.antigravity);
  assert.deepEqual(allData.hosts[1].autostart, sampleAutostart.codex);
  assert.deepEqual(allData.hosts[2].autostart, sampleAutostart.dsh);
  assert.equal(allData.hosts[2].installed, false);
  assert.equal(allData.hosts[2].appPath, null);
  assert.deepEqual(autostartCalls, [
    { target: 'antigravity', userDir: s.userDir, platform: 'darwin' },
    { target: 'codex', userDir: s.userDir, platform: 'darwin' },
    { target: 'dsh', userDir: s.userDir, platform: 'darwin' },
  ]);

  // Single valid target
  const codexRes = await s.http('/api/doctor-hints?target=codex');
  assert.equal(codexRes.status, 200);
  assert.deepEqual(doctorCalls.at(-1), {
    target: 'codex',
    userDir: s.userDir,
    platform: 'darwin',
    fixHints: true,
  });
  const codexData = JSON.parse(codexRes.body);
  assert.equal(codexData.hosts.length, 1);
  assert.deepEqual(codexData.hosts[0], {
    id: 'codex',
    name: 'Codex Desktop',
    installed: true,
    appPath: '/Applications/ChatGPT.app',
    reachable: false,
    port: null,
    savedRecipe: { path: '/tmp/user/agent-bubbles.codex.recipe.json', exists: true, valid: true, error: null },
    autostart: sampleAutostart.codex,
    hints: sampleHosts.codex.fixHints,
  });

  // Autostart probe errors degrade gracefully without failing diagnostics
  failAutostart = true;
  const degradedRes = await s.http('/api/doctor-hints?target=antigravity');
  assert.equal(degradedRes.status, 200);
  const degradedData = JSON.parse(degradedRes.body);
  assert.equal(degradedData.hosts[0].autostart.installed, false);
  assert.equal(degradedData.hosts[0].autostart.running, false);
  assert.match(degradedData.hosts[0].autostart.error, /Simulated autostart probe failure/);

  // Error propagation
  failNext = true;
  const errRes = await s.http('/api/doctor-hints?target=dsh');
  assert.equal(errRes.status, 400);
  assert.match(JSON.parse(errRes.body).error, /Simulated doctor failure/);
  assert.equal(existsSync(s.userDir), false);
});

test('export-bundle and import-bundle enforce strict validation, 512 KiB cap, SHA-256 verification, dry-run diff, and auto-backup', async t => {
  const s = await studio(t, { platform: 'darwin' });
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6ioAAAAASUVORK5CYII=';

  // Empty userDir exports cleanly without creating disk directories
  const emptyExportRes = await s.post('/api/export-bundle', {}, '{}');
  assert.equal(emptyExportRes.status, 200);
  const emptyExport = JSON.parse(emptyExportRes.body);
  assert.equal(emptyExport.ok, true);
  assert.equal(emptyExport.filename, 'agent-bubbles-desktop.ab-bundle.json');
  assert.equal(emptyExport.hostCount, 0);
  assert.deepEqual(emptyExport.omittedAssets, []);
  assert.deepEqual(emptyExport.bundle.hosts, {});
  assert.equal(existsSync(s.userDir), false);

  // Strict body validation on /api/export-bundle
  for (const bad of [
    '{"userDir":"/tmp/evil"}',
    '{"out":"/tmp/evil.json"}',
    '{"platform":"linux"}',
    '{"targets":["codex"]}',
    '{"includeInlineAssets":"false"}',
    '{"includeInlineAssets":1}',
    '{"__proto__":{}}',
    '[]',
    'null',
  ]) {
    const res = await s.post('/api/export-bundle', {}, bad);
    assert.equal(res.status, 400, 'Expected 400 for export body: ' + bad);
  }

  // Save recipes (one with inline data-URI wallpaper) and export stripped vs inline
  await mkdir(s.userDir, { recursive: true });
  const agRecipePath = join(s.userDir, 'agent-bubbles.recipe.json');
  const codexRecipePath = join(s.userDir, 'agent-bubbles.codex.recipe.json');
  await writeFile(agRecipePath, JSON.stringify({
    basePreset: 'winter-snow',
    surface: { opacity: 0.9, blur: 12 },
    backdrop: { ambient: 'wallpaper', wallpaper: png },
  }, null, 2) + '\n', 'utf8');
  await writeFile(codexRecipePath, JSON.stringify({
    basePreset: 'cyber-neon',
    typingFx: { effect: 'sparkles' },
  }, null, 2) + '\n', 'utf8');

  const strippedRes = await s.post('/api/export-bundle', {}, '{}');
  assert.equal(strippedRes.status, 200);
  const stripped = JSON.parse(strippedRes.body);
  assert.equal(stripped.ok, true);
  assert.equal(stripped.filename, 'agent-bubbles-desktop.ab-bundle.json');
  assert.equal(stripped.hostCount, 2);
  assert.equal(stripped.omittedAssets.length, 1);
  assert.equal(stripped.omittedAssets[0].path, 'backdrop.wallpaper');
  assert.equal(stripped.bundle.hosts.antigravity.backdrop.wallpaper, '');
  assert.equal(stripped.bundle.hosts.antigravity.backdrop.ambient, 'none');

  const inlineRes = await s.post('/api/export-bundle', {}, JSON.stringify({ includeInlineAssets: true }));
  assert.equal(inlineRes.status, 200);
  const withInline = JSON.parse(inlineRes.body);
  assert.equal(withInline.hostCount, 2);
  assert.deepEqual(withInline.omittedAssets, []);
  assert.equal(withInline.bundle.hosts.antigravity.backdrop.wallpaper, png);

  // Build an incoming bundle from a separate source userDir (updates antigravity, creates dsh)
  const srcDir = join(s.dir, 'source-machine');
  await mkdir(srcDir, { recursive: true });
  await writeFile(join(srcDir, 'agent-bubbles.recipe.json'), JSON.stringify({
    basePreset: 'winter-snow',
    surface: { opacity: 0.78, blur: 18 },
    typingFx: { effect: 'sakura-burst' },
  }, null, 2) + '\n', 'utf8');
  await writeFile(join(srcDir, 'agent-bubbles.dsh.recipe.json'), JSON.stringify({
    basePreset: 'paper-journal',
    mode: 'dark',
  }, null, 2) + '\n', 'utf8');
  const incomingBundle = exportDesktopBundle({ userDir: srcDir, platform: 'darwin' }).bundle;
  const externalBundleFile = join(s.dir, 'external.ab-bundle.json');
  await writeFile(externalBundleFile, JSON.stringify(incomingBundle), 'utf8');

  const beforeAg = await readFile(agRecipePath, 'utf8');
  const beforeCodex = await readFile(codexRecipePath, 'utf8');

  // Strict validation on /api/import-bundle (unknown keys, bad types, file-path oracle)
  for (const bad of [
    JSON.stringify({ bundle: incomingBundle, userDir: '/tmp/evil' }),
    JSON.stringify({ bundle: incomingBundle, backup: false }),
    JSON.stringify({ bundle: incomingBundle, platform: 'linux' }),
    JSON.stringify({ bundle: incomingBundle, targets: ['antigravity'] }),
    JSON.stringify({ bundle: incomingBundle, dryRun: 'true' }),
    JSON.stringify({ dryRun: true }),
    JSON.stringify({ bundle: null }),
    JSON.stringify({ bundle: [] }),
    JSON.stringify({ bundle: externalBundleFile, dryRun: true }),
    JSON.stringify({ bundle: '/etc/passwd', dryRun: true }),
    '{"__proto__":{},"bundle":{}}',
    '[]',
    'null',
  ]) {
    const res = await s.post('/api/import-bundle', {}, bad);
    assert.equal(res.status, 400, 'Expected 400 for import body: ' + bad);
  }

  // Oversized payload > 512 KiB returns 413 without touching disk
  const over512k = Buffer.alloc(512 * 1024 + 1, 32);
  const oversizedRes = await s.post('/api/import-bundle', { 'transfer-encoding': 'chunked' }, over512k);
  assert.equal(oversizedRes.status, 413);

  // Tampered SHA-256 returns 400 with zero disk mutation
  const tampered = structuredClone(incomingBundle);
  tampered.hosts.antigravity.surface.blur = 24;
  const tamperRes = await s.post('/api/import-bundle', {}, JSON.stringify({ bundle: tampered, dryRun: false }));
  assert.equal(tamperRes.status, 400);
  assert.match(JSON.parse(tamperRes.body).error, /SHA-256|digest/i);

  // Invalid recipe inside bundle returns 400 with zero disk mutation
  const invalidBundle = structuredClone(incomingBundle);
  invalidBundle.hosts.antigravity.basePreset = 'not-a-real-preset';
  const invalidRes = await s.post('/api/import-bundle', {}, JSON.stringify({ bundle: invalidBundle, dryRun: false }));
  assert.equal(invalidRes.status, 400);

  // Dry-run returns accurate diffs and leaves disk & backups untouched
  const dryRes = await s.post('/api/import-bundle', {}, JSON.stringify({ bundle: incomingBundle, dryRun: true }));
  assert.equal(dryRes.status, 200);
  const dryData = JSON.parse(dryRes.body);
  assert.equal(dryData.ok, true);
  assert.equal(dryData.dryRun, true);
  assert.deepEqual(dryData.importedHosts, ['antigravity', 'dsh']);
  assert.equal(dryData.backup, null);
  assert.deepEqual(dryData.backups, []);
  assert.equal(dryData.actions.antigravity, 'update');
  assert.equal(dryData.actions.dsh, 'create');
  assert.equal(dryData.diffs.antigravity.equal, false);
  assert.ok(dryData.diffs.antigravity.layersChanged.includes('surface'));
  assert.ok(dryData.diffs.antigravity.layersChanged.includes('typingFx'));
  assert.equal(dryData.diffs.dsh.equal, false);
  assert.equal(dryData.savedRecipes.antigravity.surface.blur, 12);
  assert.equal(dryData.savedRecipes.dsh, undefined);
  assert.equal(await readFile(agRecipePath, 'utf8'), beforeAg);
  assert.equal(await readFile(codexRecipePath, 'utf8'), beforeCodex);
  assert.equal(existsSync(join(s.userDir, 'agent-bubbles.dsh.recipe.json')), false);
  assert.equal(existsSync(join(s.userDir, 'backups')), false);

  // Live import writes recipes, creates automatic pre-import backup, and returns updated savedRecipes
  const liveRes = await s.post('/api/import-bundle', {}, JSON.stringify({ bundle: incomingBundle, dryRun: false }));
  assert.equal(liveRes.status, 200);
  const liveData = JSON.parse(liveRes.body);
  assert.equal(liveData.ok, true);
  assert.equal(liveData.dryRun, false);
  assert.deepEqual(liveData.importedHosts, ['antigravity', 'dsh']);
  assert.ok(liveData.backup && typeof liveData.backup.id === 'string');
  assert.equal(liveData.backup.fileCount, 2);
  assert.equal(liveData.backups.length, 1);
  assert.equal(liveData.backups[0].id, liveData.backup.id);
  assert.equal(liveData.savedRecipes.antigravity.surface.blur, 18);
  assert.equal(liveData.savedRecipes.antigravity.typingFx.effect, 'sakura-burst');
  assert.equal(liveData.savedRecipes.codex.basePreset, 'cyber-neon');
  assert.equal(liveData.savedRecipes.dsh.basePreset, 'paper-journal');
  assert.equal(JSON.parse(await readFile(agRecipePath, 'utf8')).surface.blur, 18);
  assert.equal(JSON.parse(await readFile(join(s.userDir, 'agent-bubbles.dsh.recipe.json'), 'utf8')).basePreset, 'paper-journal');

  // Restoring the auto-created backup rolls antigravity back to its pre-import recipe
  const restoreRes = await s.post('/api/restore-host', {}, JSON.stringify({ id: liveData.backup.id }));
  assert.equal(restoreRes.status, 200);
  assert.equal(await readFile(agRecipePath, 'utf8'), beforeAg);
});

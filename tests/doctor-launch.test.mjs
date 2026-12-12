import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { execFile, spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchHost, runDoctor } from 'agent-bubbles';
import { getPortFileCandidates } from 'agent-bubbles/adapters/cdp';
import { formatDoctorReport, detectInstalledApp } from 'agent-bubbles/adapters/doctor';
import { resolveLaunchCommand } from 'agent-bubbles/adapters/launch';

const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const unreachable = { status: 'unreachable', reachable: false };
const ready = { status: 'ready', reachable: true, port: 41326 };
const noChat = { ...ready, status: 'no-chat-window' };
const unexpected = () => assert.fail('Unexpected side effect');
const cssStart = '/* >>> agent-bubbles:start >>> */';
const cssEnd = '/* <<< agent-bubbles:end <<< */';
const jsBlock = '// >>> agent-bubbles:start >>>\r\n// <<< agent-bubbles:end <<<\r\n';

async function directory(t) {
  const temp = await mkdtemp(join(tmpdir(), 'ab-doctor-launch-'));
  t.after(() => rm(temp, { force: true, recursive: true }));
  return temp;
}

test('doctor checks the Node minimum and desktop targets without creating a user directory', async t => {
  const dir = await directory(t);
  const userDir = join(dir, 'absent');
  const options = { userDir, probe: ({ target }) => ({ antigravity: unreachable, codex: ready, dsh: noChat })[target] };
  const report = await runDoctor({ ...options, nodeVersion: '22.13.0' });
  assert.deepEqual(report.node, { current: '22.13.0', required: '22.13.0', ok: true });
  assert.equal(report.ok, true);
  assert.deepEqual(report.hosts.map(h => h.status), ['not-connected', 'ready', 'no-chat-window']);
  assert.match(report.hosts[0].nextSteps.join(' '), /agent-bubbles launch --target antigravity/);
  assert.match(formatDoctorReport(report), /✔ Node[\s\S]*· Antigravity[\s\S]*✔ Codex Desktop/);
  for (const host of report.hosts) {
    assert.ok(host.portFiles.some(f => f.path.endsWith('DevToolsActivePort') && typeof f.exists === 'boolean'));
    assert.equal(host.savedRecipe.exists, false);
    assert.equal(host.savedRecipe.valid, false);
  }
  for (const [nodeVersion, ok] of [['22.12.99', false], ['22.13.0-rc.1', false], ['23.0.0', true]]) {
    assert.equal((await runDoctor({ ...options, nodeVersion })).ok, ok);
  }
  assert.deepEqual(await readdir(dir), []);
  for (const invalid of [{ port: 9223 }, { portFile: 'port' }, { target: 'generic' }, { target: 'missing' }]) {
    await assert.rejects(runDoctor({ ...options, ...invalid, probe: unexpected }), TypeError);
  }
});

test('doctor uses the installer marker grammar and leaves both files intact', async t => {
  const dir = await directory(t);
  const userDir = join(dir, 'user');
  await mkdir(userDir);
  await mkdir(join(dir, 'core'));
  const css = join(userDir, 'custom.css');
  const js = join(userDir, 'custom.js');
  const options = { target: 'antigravity', userDir, probe: () => unreachable };
  const inspect = async () => (await runDoctor(options)).hosts[0];
  const absent = await inspect();
  assert.equal(absent.codexThemeInstalled, true);
  assert.equal(absent.status, 'not-connected');
  assert.match(absent.nextSteps.join(' '), /agent-bubbles install-codex-theme/);
  await writeFile(js, jsBlock);
  const good = [cssStart, 'body {}', cssEnd, ' /* >>> agent-bubbles:start >>> */', ''].join('\r\n');
  await writeFile(css, good);
  const healthy = await inspect();
  assert.equal(healthy.status, 'ready');
  assert.ok(healthy.markersOk && healthy.installedInFiles);
  assert.equal(await readFile(css, 'utf8'), good);
  for (const broken of [[cssStart], [cssEnd, cssStart], [cssStart, cssEnd, cssStart, cssEnd]]) {
    await writeFile(css, broken.join('\n'));
    const report = await runDoctor({ ...options, probe: () => ready });
    assert.equal(report.ok, false);
    assert.equal(report.hosts[0].status, 'corrupt');
    assert.match(formatDoctorReport(report), /Ambiguous.*custom.css/);
    assert.equal(await readFile(css, 'utf8'), broken.join('\n'));
  }
  await rm(css);
  await symlink(join(dir, 'missing'), css);
  assert.match(formatDoctorReport(await runDoctor(options)), /Broken symlink/);
  await rm(css);
  await mkdir(css);
  assert.match(formatDoctorReport(await runDoctor(options)), /Expected a regular file/);
  assert.equal(await readFile(js, 'utf8'), jsBlock);
});

test('doctor reports host-specific saved recipes, explicit port files and malformed JSON', async t => {
  const userDir = await directory(t);
  const portFile = join(userDir, 'port');
  await writeFile(portFile, '41326\n');
  for (const target of ['codex', 'dsh']) {
    const path = join(userDir, `agent-bubbles.${target}.recipe.json`);
    await writeFile(path, '{}');
    const options = { target, userDir, portFile, probe: request => {
      assert.deepEqual(request, { target, port: undefined, portFile });
      return target === 'codex' ? noChat : ready;
    } };
    const [host] = (await runDoctor(options)).hosts;
    assert.deepEqual(host.savedRecipe, { path, exists: true, valid: true, error: null });
    assert.equal(host.status, target === 'codex' ? 'no-chat-window' : 'ready');
    assert.deepEqual(host.portFiles.at(-1), { path: portFile, exists: true });
    await writeFile(path, '{');
    const [invalid] = (await runDoctor({ ...options, probe: () => unreachable })).hosts;
    assert.equal(invalid.status, 'not-connected');
    assert.equal(invalid.savedRecipe.valid, false);
    assert.ok(invalid.savedRecipe.error);
  }
});

test('doctor CLI prints JSON and signals corrupt files and unsupported Node', async t => {
  const userDir = await directory(t);
  const args = [cli, 'doctor', '--target', 'antigravity', '--port-file', join(userDir, 'absent'), '--user-dir', userDir, '--json'];
  function run(status, preload = []) {
    const child = spawnSync(process.execPath, [...preload, ...args], { encoding: 'utf8' });
    assert.equal(child.status, status, child.stderr);
    assert.match(child.stdout, /^\{\n  "/);
    return JSON.parse(child.stdout);
  }
  assert.ok(run(0).ok);
  assert.equal(run(1, ['--import', 'data:text/javascript,Object.defineProperty(process.versions,"node",{value:"20.0.0"})']).node.ok, false);
  await writeFile(join(userDir, 'custom.js'), '// >>> agent-bubbles:start >>>');
  assert.equal(run(1).hosts[0].status, 'corrupt');
});

test('launch dry-run resolves platform-specific arguments without contacting a desktop', async () => {
  for (const [target, name, port] of [['antigravity', 'Antigravity', 0], ['codex', 'ChatGPT', 9223], ['dsh', 'DSH Desktop', 9224]]) {
    const result = await launchHost({ target, platform: 'darwin', dryRun: true, exists: unexpected,
      probe: unexpected, spawnProcess: unexpected, inject: unexpected });
    assert.equal(result.action, 'dry-run');
    assert.equal(result.port, port);
    assert.equal(result.command, 'open');
    assert.deepEqual(result.args, ['-a', '/Applications/' + name + '.app', '--args', '--remote-debugging-port=' + port]);
  }
  for (const platform of ['linux', 'win32']) {
    const appPath = platform === 'linux' ? '/opt/DSH Desktop/dsh-desktop' : 'C:\\Apps\\DSH Desktop.exe';
    const spec = resolveLaunchCommand('dsh', { platform, appPath, port: 1234 });
    assert.equal(spec.command, appPath);
    assert.deepEqual(spec.args, ['--remote-debugging-port=1234']);
    assert.ok(spec.displayCommand.includes(appPath));
    assert.throws(() => resolveLaunchCommand('dsh', { platform }), /--app-path/);
  }
  for (const invalid of [{ wait: '499' }, { waitMs: 120001 }, { wait: '500.1' }, { port: 'bad' }, { target: 'generic' }]) {
    await assert.rejects(launchHost({ ...invalid, probe: unexpected }), TypeError);
  }
  const result = spawnSync(process.execPath, [cli, 'launch', '--target', 'codex', '--port', '1999', '--dry-run', '--app-path', '/fixture/Codex'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\/fixture\/Codex.*--remote-debugging-port=1999/);
});

test('launch reuses a ready desktop before resolving the app path, and honors explicit theme options', async t => {
  const userDir = await directory(t);
  await writeFile(join(userDir, 'agent-bubbles.codex.recipe.json'), '{}');
  const options = { target: 'codex', platform: 'linux', userDir, isRunning: unexpected, exists: unexpected,
    spawnProcess: unexpected, probe: ({ port }) => { assert.equal(port, 9223); return ready; } };
  const result = await launchHost({ ...options, basePreset: 'winter-snow', inject: opts => {
    assert.deepEqual(opts, { target: 'codex', port: ready.port, basePreset: 'winter-snow' });
    return 'receipt';
  } });
  assert.equal(result.action, 'reused');
  assert.equal(result.injected, true);
  assert.equal(result.injection, 'receipt');
  assert.deepEqual(await launchHost({ ...options, noInject: true, inject: unexpected }),
    { target: 'codex', port: ready.port, action: 'reused', probe: ready, injected: false });
});

test('launch refuses a second Electron instance when remote debugging is unavailable', async () => {
  await assert.rejects(launchHost({ target: 'dsh', probe: () => unreachable, isRunning: id => id === 'dsh',
    exists: unexpected, spawnProcess: unexpected, inject: unexpected }), /already running.*single-instance.*Save your work.*quit.*agent-bubbles launch --target dsh/i);
});

test('launch spawns detached, polls the requested host and uses its saved recipe only when valid', async t => {
  const userDir = await directory(t);
  const path = join(userDir, 'agent-bubbles.recipe.json');
  await writeFile(path, '{"basePreset":"cyber-neon"}');
  for (const mode of ['saved', 'invalid', 'no-inject']) {
    if (mode === 'invalid') await writeFile(path, '{"basePreset":"absent"}');
    const calls = [];
    const probes = [unreachable, unreachable, noChat, ready];
    const result = await launchHost({ platform: 'darwin', userDir, lean: true, pollIntervalMs: 1, waitMs: 500,
      noInject: mode === 'no-inject', exists: path => path === '/Applications/Antigravity.app',
      probe: options => { assert.deepEqual(options, { target: 'antigravity', port: undefined }); return probes.shift(); },
      isRunning: () => false,
      spawnProcess(command, args, options) {
        assert.equal(command, 'open');
        assert.deepEqual(args, ['-a', '/Applications/Antigravity.app', '--args', '--remote-debugging-port=0']);
        assert.deepEqual(options, { detached: true, stdio: 'ignore' });
        calls.push('spawn');
        return { unref() { calls.push('unref'); } };
      },
      inject(options) {
        calls.push('inject');
        assert.deepEqual(options, { target: 'antigravity', port: ready.port, lean: true, ...(mode === 'saved' && { recipe: path }) });
        return 'receipt';
      },
    });
    assert.deepEqual(calls, mode === 'no-inject' ? ['spawn', 'unref'] : ['spawn', 'unref', 'inject']);
    assert.equal(result.action, 'launched');
    assert.equal(result.port, ready.port);
    assert.equal(result.injected, mode !== 'no-inject');
    assert.equal(result.recipeSource, mode === 'saved' ? path : undefined);
    assert.deepEqual(probes, []);
  }
});

test('launch distinguishes missing executables, unreachable CDP and reachable CDP without chat', async () => {
  const options = { target: 'codex', platform: 'linux', appPath: '/fake-app', probe: () => unreachable,
    isRunning: () => false, inject: unexpected, waitMs: 500, pollIntervalMs: 10 };
  await assert.rejects(launchHost({ ...options, exists: () => false, spawnProcess: unexpected }), /--app-path <executable>/);
  for (const state of [unreachable, noChat]) {
    await assert.rejects(launchHost({ ...options, exists: () => true, probe: () => state,
      spawnProcess: () => ({ unref() {} }) }), state.reachable
      ? /port 41326.*open a chat window.*inject --target codex --port 41326/i : /unreachable after 500 ms/);
  }
});

test('doctor and launch CLI reuse an isolated CDP list without requesting a websocket', async t => {
  const userDir = await directory(t);
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify([{ id: 'fixture', type: 'page', url: 'app://-/chat',
      webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/devtools/page/fixture` }]));
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const port = String(server.address().port);
  const file = join(userDir, 'DevToolsActivePort');
  await writeFile(file, port + '\n');
  const run = (...args) => promisify(execFile)(process.execPath, [cli, ...args, '--target', 'codex', '--user-dir', userDir]);
  const { stdout } = await run('doctor', '--json', '--port-file', file);
  assert.equal(JSON.parse(stdout).hosts[0].status, 'ready');
  assert.match((await run('launch', '--no-inject', '--wait', '500', '--port', port)).stdout, /reused on port/);
  assert.deepEqual(requests, ['/json/list', '/json/list']);
});

test('single-instance detection matches desktop processes, excluding helpers and the macOS Codex CLI', async t => {
  let output;
  const command = t.mock.method(childProcess, 'execFileSync', () => output);
  syncBuiltinESMExports();
  t.after(() => { command.mock.restore(); syncBuiltinESMExports(); });
  for (const [platform, target, listing, running] of [
    ['darwin', 'codex', '/Applications/ChatGPT.app/Contents/MacOS/Electron', true],
    ['darwin', 'codex', '/usr/local/bin/codex\n/Applications/Codex Helper.app/Contents/MacOS/Codex Helper', false],
    ['linux', 'antigravity', 'antigravity-helper\nmy-antigravity', false],
    ['linux', 'antigravity', '/opt/Antigravity/antigravity', true],
    ['win32', 'dsh', '"DSH Desktop.exe","57","Console"', true],
    ['win32', 'dsh', '"DSH Desktop Helper.exe","58","Console"', false],
  ]) {
    output = listing;
    const options = { platform, target, probe: () => unreachable, appPath: '/fixture/app',
      exists: () => false, spawnProcess: unexpected, inject: unexpected };
    await assert.rejects(launchHost(options), running ? /single-instance/ : /--app-path/);
    assert.deepEqual(command.mock.calls.at(-1).arguments.slice(0, 2), platform === 'win32'
      ? ['tasklist', ['/FO', 'CSV', '/NH']] : ['ps', ['-axo', 'comm=']]);
  }
});

test('detectInstalledApp and runDoctor detect desktop clients across mocked darwin, win32 and linux', async t => {
  const dir = await directory(t);
  const userDir = join(dir, 'user');

  // darwin bundle detection + explicit appPath override
  assert.deepEqual(
    detectInstalledApp('antigravity', { platform: 'darwin', exists: p => p === '/Applications/Antigravity.app' }),
    { installed: true, appPath: '/Applications/Antigravity.app' },
  );
  assert.deepEqual(
    detectInstalledApp('codex', { platform: 'darwin', exists: p => p === '/Applications/ChatGPT.app' }),
    { installed: true, appPath: '/Applications/ChatGPT.app' },
  );
  assert.deepEqual(
    detectInstalledApp('dsh', { platform: 'darwin', exists: () => false }),
    { installed: false, appPath: null },
  );
  assert.deepEqual(
    detectInstalledApp('dsh', { platform: 'darwin', appPath: '/Custom/DSH.app', exists: p => p === '/Custom/DSH.app' }),
    { installed: true, appPath: '/Custom/DSH.app' },
  );

  // win32 LOCALAPPDATA + case-insensitive Path/PATHEXT with ';' delimiter
  assert.deepEqual(
    detectInstalledApp('codex', {
      platform: 'win32',
      env: { LocalAppData: 'C:\\Users\\Ada\\AppData\\Local' },
      exists: p => p === 'C:\\Users\\Ada\\AppData\\Local\\Programs\\OpenAI\\ChatGPT\\ChatGPT.exe',
    }),
    { installed: true, appPath: 'C:\\Users\\Ada\\AppData\\Local\\Programs\\OpenAI\\ChatGPT\\ChatGPT.exe' },
  );
  assert.deepEqual(
    detectInstalledApp('dsh', {
      platform: 'win32',
      env: { LOCALAPPDATA: 'D:\\Local' },
      exists: p => p === 'D:\\Local\\Programs\\dsh-desktop\\DSH Desktop.exe',
    }),
    { installed: true, appPath: 'D:\\Local\\Programs\\dsh-desktop\\DSH Desktop.exe' },
  );
  assert.deepEqual(
    detectInstalledApp('antigravity', {
      platform: 'win32',
      env: {
        LOCALAPPDATA: 'C:\\Users\\Ada\\AppData\\Local',
        Path: 'C:\\Windows\\System32;D:\\Tools\\bin',
        Pathext: '.COM;.CMD;.EXE',
      },
      exists: p => p === 'D:\\Tools\\bin\\antigravity.cmd',
    }),
    { installed: true, appPath: 'D:\\Tools\\bin\\antigravity.cmd' },
  );
  assert.deepEqual(
    detectInstalledApp('codex', { platform: 'win32', env: {}, exists: () => false }),
    { installed: false, appPath: null },
  );

  // linux ':' PATH lookup and standard fallback paths
  assert.deepEqual(
    detectInstalledApp('codex', {
      platform: 'linux',
      env: { PATH: '/usr/local/bin:/opt/bin' },
      exists: p => p === '/opt/bin/codex-desktop',
    }),
    { installed: true, appPath: '/opt/bin/codex-desktop' },
  );
  assert.deepEqual(
    detectInstalledApp('antigravity', {
      platform: 'linux',
      env: { PATH: '' },
      exists: p => p === '/opt/Antigravity/antigravity',
    }),
    { installed: true, appPath: '/opt/Antigravity/antigravity' },
  );
  assert.deepEqual(
    detectInstalledApp('dsh', { platform: 'linux', env: { PATH: '/usr/bin' }, exists: () => false }),
    { installed: false, appPath: null },
  );

  // runDoctor integrates installed/appPath deterministically and formats report cleanly
  const report = await runDoctor({
    userDir,
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\Ada\\AppData\\Local', Path: '' },
    exists: p => p === 'C:\\Users\\Ada\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe',
    probe: () => unreachable,
  });
  assert.equal(report.ok, true);
  assert.deepEqual(
    report.hosts.map(h => ({ target: h.target, installed: h.installed, appPath: h.appPath, status: h.status })),
    [
      { target: 'antigravity', installed: true, appPath: 'C:\\Users\\Ada\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe', status: 'not-connected' },
      { target: 'codex', installed: false, appPath: null, status: 'not-connected' },
      { target: 'dsh', installed: false, appPath: null, status: 'not-connected' },
    ],
  );
  const formatted = formatDoctorReport(report);
  assert.match(formatted, /App: detected \(C:\\Users\\Ada\\AppData\\Local\\Programs\\Antigravity\\Antigravity\.exe\)/);
  assert.match(formatted, /App: not detected/);
});

test('launch forwards resolved and Insiders appPath to probes, inject, and single-instance checks', async t => {
  const userDir = await directory(t);
  const rawAppPath = '  ./Antigravity - Insiders.app  ';
  const expectedAppPath = resolve('./Antigravity - Insiders.app');

  // Polling launch path forwards resolved appPath to initial probe, polling probes, isRunning, and inject.
  const probes = [unreachable, noChat, ready];
  const probeCalls = [];
  const runningCalls = [];
  const injectCalls = [];
  const launched = await launchHost({
    target: 'antigravity',
    platform: 'darwin',
    userDir,
    appPath: rawAppPath,
    pollIntervalMs: 1,
    waitMs: 500,
    exists: p => p === expectedAppPath,
    probe: opts => { probeCalls.push(opts); return probes.shift(); },
    isRunning: (...args) => { runningCalls.push(args); return false; },
    spawnProcess: () => ({ unref() {} }),
    inject: opts => { injectCalls.push(opts); return 'ok'; },
  });
  assert.equal(launched.action, 'launched');
  assert.equal(launched.appPath, expectedAppPath);
  assert.equal(probeCalls.length, 3);
  for (const call of probeCalls) {
    assert.deepEqual(call, { target: 'antigravity', port: undefined, appPath: expectedAppPath });
  }
  assert.deepEqual(runningCalls, [['antigravity', 'darwin', expectedAppPath]]);
  assert.deepEqual(injectCalls, [{ target: 'antigravity', port: ready.port, appPath: expectedAppPath }]);

  // Reused path also forwards resolved appPath to initial probe and inject.
  const reuseProbe = [];
  const reuseInject = [];
  const reused = await launchHost({
    target: 'antigravity',
    platform: 'darwin',
    userDir,
    appPath: rawAppPath,
    exists: unexpected,
    isRunning: unexpected,
    spawnProcess: unexpected,
    probe: opts => { reuseProbe.push(opts); return ready; },
    inject: opts => { reuseInject.push(opts); return 'reused-ok'; },
  });
  assert.equal(reused.action, 'reused');
  assert.equal(reused.appPath, expectedAppPath);
  assert.deepEqual(reuseProbe, [{ target: 'antigravity', port: undefined, appPath: expectedAppPath }]);
  assert.deepEqual(reuseInject, [{ target: 'antigravity', port: ready.port, appPath: expectedAppPath }]);

  // Non-string appPath is rejected.
  await assert.rejects(launchHost({ target: 'antigravity', appPath: 123, probe: unexpected }), TypeError);

  // Insiders single-instance check matches Insiders processes without false positives from Stable.
  let output = '';
  const execMock = t.mock.method(childProcess, 'execFileSync', () => output);
  syncBuiltinESMExports();
  t.after(() => { execMock.mock.restore(); syncBuiltinESMExports(); });
  for (const [platform, insidersPath, listing, shouldBlock] of [
    ['darwin', '/Applications/Antigravity - Insiders.app', '/Applications/Antigravity.app/Contents/MacOS/Electron', false],
    ['darwin', '/Applications/Antigravity - Insiders.app', '/Applications/Antigravity - Insiders.app/Contents/MacOS/Electron', true],
    ['linux', '/opt/Antigravity/antigravity-insiders', '/opt/Antigravity/antigravity', false],
    ['linux', '/opt/Antigravity/antigravity-insiders', '/opt/Antigravity/antigravity-insiders', true],
    ['win32', 'C:\\Programs\\Antigravity - Insiders\\Antigravity - Insiders.exe', '"Antigravity.exe","57","Console"', false],
    ['win32', 'C:\\Programs\\Antigravity - Insiders\\Antigravity - Insiders.exe', '"Antigravity - Insiders.exe","58","Console"', true],
  ]) {
    output = listing;
    await assert.rejects(
      launchHost({
        target: 'antigravity',
        platform,
        appPath: insidersPath,
        probe: () => unreachable,
        exists: () => false,
        spawnProcess: unexpected,
        inject: unexpected,
      }),
      shouldBlock ? /single-instance/ : /--app-path/,
    );
  }
});

test('launch with real probeHost selects the Insiders DevToolsActivePort when Insiders appPath is given', async t => {
  const dir = await directory(t);
  for (const key of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME', 'APPDATA']) {
    const previous = process.env[key];
    process.env[key] = dir;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }

  const startMockCdp = async id => {
    const server = createServer((_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify([{
        id,
        type: 'page',
        title: 'Antigravity',
        url: 'http://127.0.0.1/chat',
        webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/devtools/page/${id}`,
      }]));
    });
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
    return server.address().port;
  };

  const stablePort = await startMockCdp('stable-page');
  const insidersPort = await startMockCdp('insiders-page');
  const insidersAppPath = '/Applications/Antigravity - Insiders.app';
  const [stablePortFile] = getPortFileCandidates('antigravity');
  const [insidersPortFile] = getPortFileCandidates('antigravity', insidersAppPath);
  assert.notEqual(insidersPortFile, stablePortFile);
  await mkdir(dirname(stablePortFile), { recursive: true });
  await mkdir(dirname(insidersPortFile), { recursive: true });
  await writeFile(stablePortFile, `${stablePort}\n`);
  await writeFile(insidersPortFile, `${insidersPort}\n`);

  const insidersResult = await launchHost({
    target: 'antigravity',
    appPath: insidersAppPath,
    noInject: true,
    waitMs: 500,
    isRunning: unexpected,
    spawnProcess: unexpected,
  });
  assert.equal(insidersResult.action, 'reused');
  assert.equal(insidersResult.port, insidersPort);
  assert.equal(insidersResult.appPath, resolve(insidersAppPath));

  const stableResult = await launchHost({
    target: 'antigravity',
    noInject: true,
    waitMs: 500,
    isRunning: unexpected,
    spawnProcess: unexpected,
  });
  assert.equal(stableResult.action, 'reused');
  assert.equal(stableResult.port, stablePort);
  assert.equal('appPath' in stableResult, false);
});

test('doctor fixHints mode inspects real host states and emits OS-specific copy-paste commands without side effects', async t => {
  const dir = await directory(t);
  const absentDir = join(dir, 'no-touch');

  // Default runDoctor keeps backward-compatible JSON schema (no fixHints/diagnostics)
  const baseline = await runDoctor({
    userDir: absentDir,
    platform: 'darwin',
    exists: () => false,
    probe: () => unreachable,
  });
  assert.equal('fixHints' in baseline, false);
  assert.equal('diagnostics' in baseline.hosts[0], false);
  assert.equal('fixHints' in baseline.hosts[0], false);
  assert.doesNotMatch(formatDoctorReport(baseline), /Fix hints/);

  // Cross-platform fixHints checks (darwin, win32, linux) remain strictly read-only
  for (const [platform, appPath, expectedCmdPattern] of [
    ['darwin', '/Applications/ChatGPT.app', /open -a \/Applications\/ChatGPT\.app --args --remote-debugging-port=9223/],
    ['win32', 'C:\\Users\\Ada\\AppData\\Local\\Programs\\OpenAI\\ChatGPT\\ChatGPT.exe', /& "C:\\Users\\Ada\\AppData\\Local\\Programs\\OpenAI\\ChatGPT\\ChatGPT\.exe" --remote-debugging-port=9223/],
    ['linux', '/opt/ChatGPT/chatgpt', /\/opt\/ChatGPT\/chatgpt --remote-debugging-port=9223/],
  ]) {
    const report = await runDoctor({
      target: 'codex',
      userDir: absentDir,
      platform,
      fixHints: true,
      env: platform === 'win32'
        ? { LOCALAPPDATA: 'C:\\Users\\Ada\\AppData\\Local' }
        : { PATH: '/usr/local/bin' },
      exists: p => p === appPath,
      probe: () => unreachable,
      isRunning: () => false,
      inspectAutostart: () => ({
        installed: false,
        running: false,
        matchesUserDir: false,
        targets: [],
        servicePath: '',
        error: null,
      }),
    });
    assert.equal(report.platform, platform);
    const [host] = report.hosts;
    assert.equal(host.diagnostics.appInstalled, true);
    assert.equal(host.diagnostics.cdpStatus, 'not-running');
    assert.equal(host.diagnostics.savedRecipeStatus, 'missing');
    assert.equal(host.diagnostics.autostartStatus, 'not-installed');
    const allCommands = host.fixHints.flatMap(h => h.commands).join('\n');
    assert.match(allCommands, expectedCmdPattern);
    assert.match(allCommands, /agent-bubbles launch --target codex/);
    assert.match(allCommands, /agent-bubbles install-autostart --target codex/);
    assert.match(formatDoctorReport(report), /Fix hints \(/);
  }

  // Must not have created absentDir
  assert.deepEqual(await readdir(dir), []);
});

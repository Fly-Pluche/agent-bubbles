import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAntigravityRelaunchController, evaluateColdStartDecision as decide,
  hasActiveConversationWal as activeWal, isCodexThemeDaemonRunning, parsePosixEtimeSeconds as etime,
  probeAntigravityProcesses as probe } from 'agent-bubbles/adapters/relaunch';

test('POSIX elapsed time accepts four ps formats and fails closed on malformed input', () => {
  for (const [raw, expected] of [[' 09 ', 9], ['01:59', 119], ['12:34:56', 45296], ['2-01:02:03', 176523]]) {
    assert.equal(etime(raw), expected);
  }
  for (const raw of [null, '', '00:60', '1:2', '1-25:00:00', '01:60:03', ':10', '-5', '12.0', '1:00 trailing']) {
    assert.equal(etime(raw), Infinity);
  }
});

test('WAL protection ignores flushes and detects a recent substantive conversation write', () => {
  const nowMs = 100000;
  function check(procElapsedSec, size, ageMs) {
    return activeWal(['missing', 'db'], { nowMs, procElapsedSec, fsImpl: {
      readdirSync: dir => { if (dir === 'missing') throw Error(); return ['empty.db', 'removed.db-wal', 'chat.db-wal']; },
      statSync: path => { if (path.includes('removed')) throw Error(); return { size, mtimeMs: nowMs - ageMs }; },
    } });
  }
  assert.equal(check(3.9, 9000, 10), false);
  assert.equal(check(56, 4096, 10), false);
  assert.equal(check(56, 8000, 15000), false);
  assert.equal(check(8, 8000, 5500), false);
  assert.equal(check(8, 8000, 5499), true);
  assert.equal(check(56, 8000, 14999), true);
  assert.equal(activeWal(['missing'], { fsImpl: { readdirSync() { throw Error(); } } }), false);
});

const proc = { pid: 234, elapsedSec: 12, channel: 'stable', appPath: '/Applications/Antigravity.app',
  exePath: '/Applications/Antigravity.app/Contents/MacOS/Electron' };
const boot = { proc: { ...proc, elapsedSec: 56 }, systemUptimeSec: 127, daemonUptimeSec: 19 };
test('cold-start, update and boot race use bounded windows and honor WAL protection', () => {
  for (const params of [{}, { proc: { ...proc, hasCdpFlag: true } }, { proc, hasActivePort: true }, { proc, isIgnored: true }]) {
    assert.deepEqual(decide(params), { action: 'skip', reason: 'already-ready-or-ignored' });
  }
  assert.deepEqual(decide({ proc: { ...proc, elapsedSec: 15 } }), { action: 'relaunch', reason: 'cold-start-unflagged' });
  assert.deepEqual(decide({ proc: { ...proc, elapsedSec: 25, hasUpdatedFlag: true } }), { action: 'relaunch', reason: 'cold-start-post-update' });
  assert.deepEqual(decide(boot), { action: 'relaunch', reason: 'boot-race-unflagged' });
  for (const params of [{ proc: { ...proc, elapsedSec: 16 } }, { ...boot, systemUptimeSec: 301 }, { ...boot, daemonUptimeSec: 61 },
    { ...boot, proc: { ...proc, elapsedSec: 181 } }, { ...boot, proc: { ...proc, elapsedSec: Infinity } }]) {
    assert.deepEqual(decide(params), { action: 'exempt', reason: 'uptime-exceeded', maxWindowSec: 15 });
  }
  for (const params of [boot, { proc }]) {
    assert.deepEqual(decide({ ...params, hasActiveWal: true }), { action: 'exempt', reason: 'active-wal-write' });
  }
});

test('guard cooldowns and coexistence waits respect priority and strict expiry boundaries', () => {
  const nowMs = 100000;
  for (const [guard, action, cooldownMs] of [
    [{ handledPids: [234] }, 'exempt', 60000], [{ lastRelaunchAtMs: 40001 }, 'exempt', 60000],
    [{ lastRelaunchAtMs: 40000 }, 'relaunch'], [{ lastRelaunchAtMs: 97001, lastAttachedAtMs: 98000 }, 'exempt', 3000],
    [{ lastRelaunchAtMs: 97000, lastAttachedAtMs: 97001 }, 'relaunch'],
  ]) {
    const result = decide({ proc, nowMs, guard });
    assert.equal(result.action, action);
    if (cooldownMs) assert.deepEqual(result, { action, reason: 'cooldown-active', cooldownMs, deltaMs: nowMs - (guard.lastRelaunchAtMs ?? 0) });
  }
  for (const [pid, lastRelaunchAtMs, action] of [[234, 85001, 'wait'], [234, 85000, 'relaunch'], [123, 99999, 'relaunch']]) {
    assert.equal(decide({ proc, nowMs, externalGuard: { handledPids: [pid], lastRelaunchAtMs } }).action, action);
  }
  assert.deepEqual(decide({ proc: { ...proc, elapsedSec: 4 }, codexDaemonRunning: true }),
    { action: 'wait', reason: 'yield-to-codex-daemon', waitUntilSec: 5 });
  assert.equal(decide({ proc: { ...proc, elapsedSec: 5 }, codexDaemonRunning: true }).action, 'relaunch');
});

test('POSIX probes select main stable, insiders and custom executables, excluding helpers and watchers', () => {
  for (const [platform, stable, insiders, custom, override] of [
    ['darwin', proc.exePath, '/Applications/Antigravity - Insiders.app/Contents/MacOS/Antigravity - Insiders',
      '/Users/test/Tools/My Chat.app/Contents/MacOS/Electron', '/Users/test/Tools/My Chat.app'],
    ['linux', '/opt/antigravity/antigravity', '/opt/antigravity-insiders', '/opt/My Chat/agy', '/opt/My Chat/agy'],
  ]) {
    const lines = [stable + ' --updated', insiders + ' --remote-debugging-port=0', stable + ' --type=renderer',
      stable + ' --utility-sub-type=network', stable + ' --ms-enable-electron-run-as-node',
      stable + ' --crashpad-handler', stable + ' agent-bubbles', stable + ' daemon.mjs',
      'node ' + stable, custom, 'Antigravity Helper', stable + '-other', stable + ' --updatedness --remote-debugging-portal'];
    const execFileSyncImpl = (cmd, args) => {
      assert.deepEqual([cmd, ...args], ['ps', '-axo', 'pid=,etime=,command=']);
      return lines.map((line, i) => ' ' + (20 + i) + '  00:05 ' + line).join('\n');
    };
    const found = probe({ platform, execFileSyncImpl });
    assert.deepEqual(found.map(p => [p.pid, p.channel, p.elapsedSec, p.hasCdpFlag, p.hasUpdatedFlag]),
      [[20, 'stable', 5, false, true], [21, 'insiders', 5, true, false], [32, 'stable', 5, false, false]]);
    assert.equal(found[0].exePath, stable);
    assert.deepEqual(probe({ platform, execFileSyncImpl, appPath: override }).map(p => p.exePath), [custom]);
  }
});

test('Windows CIM probe filters by executable, helper flags and known process age', () => {
  const exe = 'C:\\Program Files\\Antigravity.exe', insiders = 'C:\\Apps\\Antigravity - Insiders.exe';
  const row = (ProcessId, ExecutablePath, args, ElapsedSec) => ({ ProcessId, ExecutablePath, CommandLine: '"' + ExecutablePath + '" ' + args, ElapsedSec });
  const found = probe({ platform: 'win32', execFileSyncImpl(cmd, args, opts) {
    assert.equal(cmd, 'powershell.exe');
    assert.match(args.at(-1), /Get-CimInstance Win32_Process/);
    assert.equal(opts.windowsHide, true);
    return JSON.stringify([row(9, exe, '--updated', 13), row(10, insiders, '--remote-debugging-port 0', 4),
      row(11, exe, '--type=gpu-process', 2), row(12, 'C:\\node.exe', exe, 3), row(13, exe, 'agent-bubbles', 1),
      row(14, exe, '', null)]);
  } });
  assert.deepEqual(found.map(p => [p.pid, p.channel, p.elapsedSec, p.hasCdpFlag, p.hasUpdatedFlag]),
    [[9, 'stable', 13, false, true], [10, 'insiders', 4, true, false], [14, 'stable', Infinity, false, false]]);
  for (const output of ['node /home/user/codex-theme/core/daemon.mjs', '/opt/antigravity-codex-daemon --watch']) {
    assert.ok(isCodexThemeDaemonRunning({ platform: 'linux', execFileSyncImpl: () => output }));
  }
  assert.equal(isCodexThemeDaemonRunning({ execFileSyncImpl: () => { throw Error(); } }), false);
});

test('POSIX daemon detection recognizes the installed Codex theme wrapper', () => {
  const command = '/Users/test/.nvm/versions/node/v22.22.1/bin/node --disable-warning=ExperimentalWarning /Users/test/.gemini/antigravity/scripts/antigravity-codex-daemon.mjs';
  for (const platform of ['darwin', 'linux']) {
    assert.equal(isCodexThemeDaemonRunning({ platform, execFileSyncImpl: () => command }), true);
  }
});

function fixture(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-relay-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const guardFile = join(dir, 'guard'), externalGuardFile = join(dir, 'external');
  const state = { clock: 1000000, alive: true, process: { ...proc }, wal: false, codex: false };
  const signals = [], launches = [], sleeps = [];
  const ctrl = createAntigravityRelaunchController({ platform: 'darwin', homeDir: dir, guardFile, externalGuardFile,
    now: () => state.clock, getSystemUptimeSec: () => 127, probeProcesses: () => state.process ? [state.process] : [],
    checkActiveWal: () => state.wal, checkCodexDaemon: () => state.codex, isPidAlive: () => state.alive,
    killProcess(pid, signal) {
      assert.deepEqual(JSON.parse(readFileSync(guardFile)).handledPids, [pid]);
      signals.push(signal); state.alive = false;
    }, sleep: async ms => { sleeps.push(ms); state.clock += ms; },
    spawnSyncImpl(cmd, args, opts) { launches.push([cmd, args, opts]); return { status: 0 }; },
    spawnImpl(cmd, args, opts) { launches.push([cmd, args, opts]); return { unref() { launches.push('unref'); } }; },
    ...options });
  return { ctrl, state, signals, launches, sleeps, guardFile, externalGuardFile };
}

test('boot relay persists before signalling, records attachment once and respects the external guard', async t => {
  const { ctrl, state, signals, launches, guardFile, externalGuardFile } = fixture(t);
  state.clock += 19000;
  state.process.elapsedSec = 56;
  const external = JSON.stringify({ lastRelaunchAtMs: state.clock, handledPids: [proc.pid] });
  writeFileSync(externalGuardFile, external);
  assert.equal((await ctrl.maybeAutoRelaunch()).reason, 'external-relaunch-in-progress');
  assert.equal(existsSync(guardFile), false);
  state.clock += 15000;
  assert.deepEqual(await ctrl.maybeAutoRelaunch(), { action: 'relaunched', pid: proc.pid, elapsedSec: 56, reason: 'boot-race-unflagged' });
  assert.deepEqual(signals, ['SIGTERM']);
  assert.deepEqual(launches, [['/usr/bin/open', ['-a', proc.appPath, '--args', '--remote-debugging-port=0'], { stdio: 'ignore', timeout: 5000 }]]);
  ctrl.markCdpAttached();
  const saved = readFileSync(guardFile, 'utf8');
  assert.equal(JSON.parse(saved).lastAttachedAtMs, state.clock);
  state.clock += 1000;
  ctrl.markCdpAttached();
  assert.equal(readFileSync(guardFile, 'utf8'), saved);
  assert.equal(readFileSync(externalGuardFile, 'utf8'), external);
});

test('a BOM-prefixed external guard coordinates relaunch and a partial write does not block it', async t => {
  const { ctrl, state, signals, launches, guardFile, externalGuardFile } = fixture(t);
  writeFileSync(externalGuardFile, '\uFEFF' + JSON.stringify({ lastRelaunchAtMs: state.clock, handledPids: [proc.pid] }));
  assert.deepEqual(await ctrl.maybeAutoRelaunch(), {
    action: 'wait', pid: proc.pid, elapsedSec: proc.elapsedSec, reason: 'external-relaunch-in-progress',
  });
  assert.equal(existsSync(guardFile), false);
  assert.deepEqual(signals, []);

  writeFileSync(externalGuardFile, '{"handledPids": [');
  assert.equal((await ctrl.maybeAutoRelaunch()).action, 'relaunched');
  assert.deepEqual(signals, ['SIGTERM']);
  assert.equal(launches.length, 1);
});

test('controller yields and retries, announces exemptions once and prunes exited PIDs', async t => {
  const { ctrl, state, guardFile, launches } = fixture(t);
  state.process.elapsedSec = 3;
  state.codex = true;
  assert.equal((await ctrl.maybeAutoRelaunch()).action, 'wait');
  state.process.elapsedSec = 5;
  state.wal = true;
  assert.deepEqual(await ctrl.maybeAutoRelaunch(), { action: 'exempt', pid: proc.pid, elapsedSec: 5, reason: 'active-wal-write', firstNotice: true });
  state.wal = false;
  assert.equal((await ctrl.maybeAutoRelaunch()).action, 'idle');
  assert.equal(existsSync(guardFile), false);
  state.alive = false;
  state.process = null;
  await ctrl.maybeAutoRelaunch();
  state.alive = true;
  state.process = { ...proc, elapsedSec: 5 };
  assert.equal((await ctrl.maybeAutoRelaunch()).action, 'relaunched');
  assert.equal(launches.length, 1);
});

test('Linux relay escalates only after waiting and relaunches detached', async t => {
  let alive = true;
  const signals = [];
  const { ctrl, launches, sleeps } = fixture(t, { platform: 'linux', isPidAlive: () => alive,
    killProcess(pid, signal) { assert.equal(pid, proc.pid); signals.push(signal); if (signal === 'SIGKILL') alive = false; } });
  assert.equal((await ctrl.maybeAutoRelaunch()).action, 'relaunched');
  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
  assert.equal(sleeps.reduce((sum, n) => sum + n, 0), 4580);
  assert.deepEqual(launches, [[proc.exePath, ['--remote-debugging-port=0'], { detached: true, stdio: 'ignore', windowsHide: false }], 'unref']);
});

test('Windows relay uses a bounded close, then relaunches the same executable', async t => {
  const { ctrl, launches } = fixture(t, { platform: 'win32', isPidAlive: () => false });
  assert.equal((await ctrl.maybeAutoRelaunch()).action, 'relaunched');
  assert.match(launches[0][1].at(-1), /CloseMainWindow\(\).*WaitForExit\(1800\).*Stop-Process/);
  assert.deepEqual(launches[1][1], ['--remote-debugging-port=0']);
  assert.equal(launches[2], 'unref');
});

test('guard persistence failure and an unsuccessful stop both prevent a second launch', async t => {
  const bad = fixture(t, { guardFile: join(tmpdir(), 'nonexistent-relay-dir', 'guard') });
  assert.equal((await bad.ctrl.maybeAutoRelaunch()).action, 'error');
  assert.deepEqual(bad.signals, []);
  const stuck = fixture(t, { killProcess() {}, isPidAlive: () => true });
  assert.match((await stuck.ctrl.maybeAutoRelaunch()).error, /did not exit/);
  assert.deepEqual(stuck.launches, []);
});

test('a new WAL write during the final pre-signal check exempts the process without recording a relaunch', async t => {
  let checks = 0;
  const { ctrl, signals, guardFile } = fixture(t, { checkActiveWal: () => ++checks === 2 });
  assert.equal((await ctrl.maybeAutoRelaunch()).reason, 'active-wal-write');
  assert.deepEqual(signals, []);
  assert.equal(existsSync(guardFile), false);
});

test('overlapping calls cannot enter a second termination while the first relaunch settles', async t => {
  const settling = Promise.withResolvers();
  const started = Promise.withResolvers();
  const { ctrl, signals, launches } = fixture(t, { sleep: async () => { started.resolve(); await settling.promise; } });
  const first = ctrl.maybeAutoRelaunch();
  await started.promise;
  assert.deepEqual(await ctrl.maybeAutoRelaunch(), { action: 'idle' });
  settling.resolve();
  assert.equal((await first).action, 'relaunched');
  assert.deepEqual(signals, ['SIGTERM']);
  assert.equal(launches.length, 1);
});

test('the default relay leaves insiders alone and the explicit path only selects that installation', async t => {
  const custom = '/Applications/Antigravity - Insiders.app';
  const insiders = { ...proc, channel: 'insiders', appPath: custom };
  const stable = fixture(t, { probeProcesses: () => [insiders] });
  assert.deepEqual(await stable.ctrl.maybeAutoRelaunch(), { action: 'idle' });
  const paths = [];
  const selected = fixture(t, { appPath: custom, probeProcesses: () => [proc, insiders],
    checkActiveWal: dirs => { paths.push(...dirs); return false; } });
  assert.deepEqual(await selected.ctrl.maybeAutoRelaunch({ hasActivePort: true }), { action: 'idle' });
  assert.equal((await selected.ctrl.maybeAutoRelaunch()).action, 'relaunched');
  assert.equal(selected.launches[0][1][1], custom);
  assert.ok(paths.length && paths.every(path => path.endsWith(join('.gemini', 'antigravity-insiders', 'conversations'))));
});

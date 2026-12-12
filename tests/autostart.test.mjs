import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUTOSTART_IDS, buildWatchServiceArgs, getAutostartPaths, getAutostartStatus, renderLaunchAgentPlist, renderSystemdUnit,
  renderWindowsVbs, inspectAutostart, installAutostart, uninstallAutostart } from 'agent-bubbles/adapters/autostart';
import { formatDoctorReport, runDoctor } from 'agent-bubbles/adapters/doctor';

function fixture(t, platform) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-service-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const userDir = join(dir, 'user $money %TEMP% & files');
  const calls = [];
  function execFileSyncImpl(command, args) {
    calls.push([command, ...args]);
    if (args.includes('print')) return '  state = running\n';
    if (args.includes('is-active')) return 'active\n';
    if (args.includes('/XML')) return '<Arguments>&quot;' + join(userDir, AUTOSTART_IDS.winVbsName).replaceAll('&', '&amp;') + '&quot;</Arguments>';
    if (command === 'powershell.exe') return 'running\r\n';
    return '';
  }
  return { dir, userDir, calls, options: { uid: 501, platform, userDir, homeDir: dir, tmpDir: dir, execFileSyncImpl } };
}
test('service argv validates target lists and intervals and keeps recipe selection dynamic', () => {
  assert.deepEqual(buildWatchServiceArgs({ cliPath: '/bin/cli', target: 'codex, dsh,codex', userDir: 'dir' }),
    ['/bin/cli', 'watch', '--target', 'codex,dsh', '--user-dir', resolve('dir'), '--auto-relaunch', '--defer-codex-theme']);
  assert.deepEqual(buildWatchServiceArgs({ cliPath: '/x', userDir: 'recipes', autoRelaunch: false, deferToHostIntegration: false,
    interval: 250, appPath: 'desktop', lean: true, bundleAllModules: true }),
    ['/x', 'watch', '--target', 'antigravity', '--user-dir', resolve('recipes'), '--interval', '250', '--app-path',
      resolve('desktop'), '--lean', '--bundle-all-modules']);
  for (const interval of [0, 249, 60001, '3e3', 250.5]) assert.throws(() => buildWatchServiceArgs({ interval }), /--interval/);
  for (const target of ['generic', 'codex,', 'unknown']) assert.throws(() => buildWatchServiceArgs({ target }));
});

test('service renderers preserve paths containing XML, systemd, VBS and Windows command-line syntax', () => {
  const args = ['arg with spaces', 'a&<>"\'', 'trailing\\', '$HOME', '%TEMP%'];
  const nodeExecPath = '/my node/bin/node';
  const xml = renderLaunchAgentPlist({ nodeExecPath, args, stdoutPath: 'a&b', stderrPath: 'e' });
  for (const text of ['a&amp;&lt;&gt;&quot;&apos;', 'RunAtLoad</key><true/>', 'KeepAlive</key><true/>',
    'ThrottleInterval</key><integer>3', 'ProcessType</key><string>Interactive', '/my node/bin:/opt/homebrew/bin', 'a&amp;b']) assert.ok(xml.includes(text), text);
  const unit = renderSystemdUnit({ nodeExecPath, args });
  for (const text of ['[Install]', 'Restart=always', 'RestartSec=3', 'ExecStart="/my node/bin/node" "arg with spaces"',
    '"$$HOME"', '"%%TEMP%%"']) assert.ok(unit.includes(text), text);
  const vbs = renderWindowsVbs({ nodeExecPath, args });
  assert.match(vbs, /shell\.Run .*""arg with spaces"".*, 0, False/);
  assert.ok(vbs.includes('""trailing\\\\""'));
});

for (const platform of ['darwin', 'linux', 'win32']) {
  test(platform + ' service installs, inspects and removes its registration, preserving saved recipes', t => {
    const { dir, userDir, options, calls } = fixture(t, platform);
    const plan = installAutostart({ ...options, basePreset: 'winter-snow', dryRun: true });
    assert.equal(plan.action, 'dry-run');
    assert.deepEqual(plan.savedRecipePaths, [join(userDir, 'agent-bubbles.recipe.json')]);
    assert.equal(inspectAutostart(options).installed, false);
    assert.deepEqual(readdirSync(dir), []);
    assert.deepEqual(calls, []);
    const result = installAutostart({ ...options, target: 'antigravity,codex', basePreset: 'winter-snow' });
    assert.equal(result.action, 'installed');
    assert.equal(result.started, true);
    assert.deepEqual(result.targets, ['antigravity', 'codex']);
    for (const path of result.savedRecipePaths) assert.equal(JSON.parse(readFileSync(path)).basePreset, 'winter-snow');
    const commands = calls.map(c => c.slice(0, 2).join(' '));
    if (platform === 'darwin') assert.deepEqual(commands, ['launchctl bootout', 'launchctl bootstrap', 'launchctl kickstart']);
    if (platform === 'linux') assert.deepEqual(calls.map(c => c[2]), ['daemon-reload', 'enable']);
    if (platform === 'win32') assert.ok(commands.includes('schtasks /Create') && commands.includes('schtasks /Run'));
    const status = inspectAutostart(options);
    assert.deepEqual(status, { installed: true, running: true, matchesUserDir: true, targets: result.targets,
      autoRelaunch: true, userDir, servicePath: result.servicePath, error: null });
    const other = inspectAutostart({ ...options, userDir: join(dir, 'different') });
    assert.equal(other.matchesUserDir, false);
    const path = result.savedRecipePaths[0];
    const existing = '{ "basePreset": "imessage" }';
    writeFileSync(path, existing);
    const count = calls.length;
    const again = installAutostart({ ...options, start: false, autoRelaunch: false });
    assert.deepEqual(again.savedRecipePaths, []);
    assert.equal(again.started, false);
    assert.equal(calls.length, count);
    assert.equal(readFileSync(path, 'utf8'), existing);
    assert.equal(inspectAutostart(options).autoRelaunch, false);
    assert.deepEqual(uninstallAutostart(options), { ok: true, action: 'uninstalled', platform, removed: true, servicePath: plan.servicePath });
    assert.equal(uninstallAutostart(options).action, 'not-installed');
    assert.equal(readFileSync(path, 'utf8'), existing);
  });
}

for (const [platform, status, query] of [
  ['darwin', 113, ['launchctl', 'print', 'gui/501/' + AUTOSTART_IDS.macLabel]],
  ['linux', 3, ['systemctl', '--user', 'is-active', AUTOSTART_IDS.linuxUnit]],
]) {
  test(platform + ' reports an installed but stopped service without a file error', t => {
    const { options, userDir } = fixture(t, platform);
    const { servicePath } = installAutostart({ ...options, start: false });
    const queries = [];
    const result = inspectAutostart({ ...options, execFileSyncImpl(command, args) {
      queries.push([command, ...args]);
      throw Object.assign(new Error('Service is not running'), { status });
    } });
    assert.deepEqual(queries, [query]);
    assert.deepEqual(result, { installed: true, running: false, matchesUserDir: true, targets: ['antigravity'],
      autoRelaunch: true, userDir, servicePath, error: null });
  });
}

test('a service file parse failure is reported before probing the service manager', t => {
  const { options, calls } = fixture(t, 'linux');
  const { servicePath } = installAutostart({ ...options, start: false, target: 'codex' });
  writeFileSync(servicePath, readFileSync(servicePath, 'utf8').replace('"codex"', '"unknown-target"'));
  const result = inspectAutostart(options);
  assert.equal(result.installed, true);
  assert.equal(result.running, false);
  assert.match(result.error, /unknown-target/);
  assert.deepEqual(calls, []);
});

test('macOS waits for the old launchd job to unload before retrying bootstrap', t => {
  const { options } = fixture(t, 'darwin');
  const calls = [];
  let bootstrapAttempts = 0, printAttempts = 0;
  const service = 'gui/501/' + AUTOSTART_IDS.macLabel;
  const { servicePath } = installAutostart({ ...options, execFileSyncImpl(command, args) {
    calls.push([command, ...args]);
    if (args[0] === 'bootstrap' && ++bootstrapAttempts === 1) {
      throw Object.assign(new Error('Bootstrap failed: 5: Input/output error'), { status: 5 });
    }
    if (args[0] === 'print' && ++printAttempts === 2) {
      throw Object.assign(new Error('Could not find service'), { status: 113 });
    }
    return '  state = stopping\n';
  } });
  assert.deepEqual(calls, [
    ['launchctl', 'bootout', service],
    ['launchctl', 'bootstrap', 'gui/501', servicePath],
    ['launchctl', 'print', service],
    ['launchctl', 'print', service],
    ['launchctl', 'bootstrap', 'gui/501', servicePath],
    ['launchctl', 'kickstart', '-k', service],
  ]);
});

test('macOS falls back to launchctl load and installs all targets only after checking recipe symlinks', t => {
  const { dir, userDir, options } = fixture(t, 'darwin');
  const calls = [];
  installAutostart({ ...options, basePreset: 'imessage', execFileSyncImpl(cmd, args) {
    calls.push(args[0]);
    if (args[0] === 'bootstrap') throw Error();
  } });
  assert.deepEqual(calls, ['bootout', 'bootstrap', 'load', 'kickstart']);
  const path = join(userDir, 'agent-bubbles.recipe.json');
  const original = readFileSync(path, 'utf8');
  const linked = join(dir, 'outside-recipe');
  writeFileSync(linked, 'sentinel');
  symlinkSync(linked, join(userDir, 'agent-bubbles.codex.recipe.json'));
  for (const dryRun of [true, false]) {
    assert.throws(() => installAutostart({ ...options, dryRun, basePreset: 'winter-snow', target: 'antigravity,codex' }), /symlink/);
  }
  assert.equal(readFileSync(path, 'utf8'), original);
  assert.equal(readFileSync(linked, 'utf8'), 'sentinel');
  assert.equal(getAutostartPaths(options).servicePath, join(dir, 'Library', 'LaunchAgents', AUTOSTART_IDS.macLabel + '.plist'));
});

test('doctor only credits the running registration for its configured directory and targets', async t => {
  const { userDir, options } = fixture(t, 'darwin');
  for (const [installed, running, matchesUserDir, targets, expected] of [
    [true, true, true, ['antigravity'], 'ready'], [true, false, true, ['antigravity'], 'not-connected'],
    [true, true, false, ['antigravity'], 'not-connected'], [true, true, true, ['codex'], 'not-connected'],
    [false, true, true, ['antigravity'], 'not-connected'],
  ]) {
    const status = { installed, running, matchesUserDir, targets, autoRelaunch: true, servicePath: '/example' };
    const report = await runDoctor({ ...options, target: 'antigravity', probe: () => ({ status: 'unreachable' }),
      inspectAutostart: request => { assert.equal(request.userDir, userDir); return status; } });
    assert.equal(report.hosts[0].status, expected);
    if (expected === 'ready') assert.match(formatDoctorReport(report), /Autostart running/);
    else assert.match(report.hosts[0].nextSteps.join(' '), /install-autostart/);
  }
});

test('CLI plans and documents autostart without invoking the service manager or creating recipes', t => {
  const { dir, userDir } = fixture(t, 'darwin');
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  function run(...args) {
    const child = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, HOME: dir, USERPROFILE: dir } });
    assert.equal(child.status, 0, child.stderr);
    return child.stdout;
  }
  const plan = JSON.parse(run('install-autostart', '--user-dir', userDir, '--dry-run', '--json', '--no-start', '--no-auto-relaunch'));
  assert.equal(plan.action, 'dry-run');
  assert.deepEqual(plan.savedRecipePaths, []);
  assert.ok(!plan.args.includes('--auto-relaunch') && plan.args.includes('--defer-codex-theme'));
  assert.deepEqual(JSON.parse(run('install-autostart', '--user-dir', userDir, '--dry-run', '--json', '--preset', 'winter-snow')).savedRecipePaths,
    [join(userDir, 'agent-bubbles.recipe.json')]);
  assert.match(run('uninstall-autostart', '--help'), /uninstall-autostart/);
  assert.match(run('watch', '--auto-relaunch', '--help'), /--auto-relaunch/);
  assert.equal(JSON.parse(run('uninstall-autostart', '--user-dir', userDir, '--json')).action, 'not-installed');
  assert.deepEqual(readdirSync(dir), []);
});

test('removing an old Windows VBS does not stop or delete the task for a different installation', t => {
  const { options } = fixture(t, 'win32');
  installAutostart({ ...options, start: false });
  const calls = [];
  const removed = uninstallAutostart({ ...options, execFileSyncImpl(command, args) {
    calls.push([command, ...args]);
    return Buffer.from('\ufeff<Arguments>&quot;C:\\other\\AgentBubblesWatch.vbs&quot;</Arguments>', 'utf16le');
  } });
  assert.equal(removed.removed, true);
  assert.deepEqual(calls, [['schtasks', '/Query', '/TN', 'AgentBubblesWatch', '/XML']]);
});

test('an explicit recipe destination cannot write through a directory symlink into a macOS app bundle', t => {
  const { options, dir, calls } = fixture(t, 'darwin');
  const bundle = mkdtempSync(join(dir, 'Fake-'));
  const app = join(bundle, 'Antigravity.app');
  mkdirSync(app);
  const alias = join(dir, 'profile');
  symlinkSync(app, alias, 'dir');
  assert.throws(() => installAutostart({ ...options, userDir: join(alias, 'user'), skin: 'imessage' }), /application bundle/);
  assert.deepEqual(readdirSync(app), []);
  assert.deepEqual(calls, []);
});

test('getAutostartStatus is exported from agent-bubbles/adapters/autostart and reports read-only health', t => {
  const { options, userDir, dir } = fixture(t, 'darwin');
  const before = getAutostartStatus({ target: 'antigravity', userDir, platform: 'darwin', homeDir: dir, uid: 501, run: options.execFileSyncImpl });
  assert.equal(before.installed, false);
  assert.equal(before.running, false);
  assert.equal(before.recipeExists, false);
  assert.equal(before.label, AUTOSTART_IDS.macLabel);
  installAutostart({ ...options, target: 'antigravity', basePreset: 'imessage', start: false });
  const after = getAutostartStatus({ target: 'antigravity', userDir, platform: 'darwin', homeDir: dir, uid: 501, run: options.execFileSyncImpl });
  assert.equal(after.installed, true);
  assert.equal(after.running, true);
  assert.equal(after.recipeExists, true);
  assert.equal(after.healthy, true);
});

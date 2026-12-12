import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveCompileRecipe } from '../core/compile-options.mjs';
import { validateRecipe } from '../core/validate.mjs';
import { assertOutsideAppBundle, atomicWrite } from './atomic-write.mjs';
import { defaultUserDir, desktopHost, inspectSavedRecipe, recipePathForTarget } from './desktop-files.mjs';

export const AUTOSTART_IDS = Object.freeze({ macLabel: 'com.agent-bubbles.watch', linuxUnit: 'agent-bubbles-watch.service',
  winTaskName: 'AgentBubblesWatch', winVbsName: 'AgentBubblesWatch.vbs' });
const { macLabel, linuxUnit, winTaskName, winVbsName } = AUTOSTART_IDS;
const defaultCliPath = fileURLToPath(new URL('../../bin/cli.mjs', import.meta.url));
const standardPath = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
const targetsFor = target => [...new Set(target.split(',').map(id => desktopHost(id.trim()).id))];

export function getAutostartPaths({ platform = process.platform, homeDir = homedir(), userDir = defaultUserDir(),
  tmpDir = tmpdir() } = {}) {
  if (platform === 'darwin') return { servicePath: join(homeDir, 'Library', 'LaunchAgents', macLabel + '.plist'),
    stdoutPath: join(tmpDir, 'agent-bubbles-watch.log'), stderrPath: join(tmpDir, 'agent-bubbles-watch.err') };
  if (platform === 'linux') return { servicePath: join(homeDir, '.config', 'systemd', 'user', linuxUnit) };
  if (platform === 'win32') return { servicePath: join(userDir, winVbsName), taskName: winTaskName };
  throw new Error('Unsupported autostart platform: ' + platform);
}

export function buildWatchServiceArgs({ cliPath = defaultCliPath, target = 'antigravity', userDir = defaultUserDir(),
  interval, appPath, autoRelaunch = true, deferToHostIntegration = true, lean = false, bundleAllModules = false } = {}) {
  if (interval != null && (!/^\d+$/.test(interval) || +interval < 250 || +interval > 60000)) {
    throw new TypeError('--interval must be 250..60000 milliseconds.');
  }
  return [cliPath, 'watch', '--target', targetsFor(target).join(','), '--user-dir', resolve(userDir),
    ...(autoRelaunch ? ['--auto-relaunch'] : []), ...(deferToHostIntegration ? ['--defer-codex-theme'] : []),
    ...(interval != null ? ['--interval', String(interval)] : []), ...(appPath ? ['--app-path', resolve(appPath)] : []),
    ...(lean ? ['--lean'] : []), ...(bundleAllModules ? ['--bundle-all-modules'] : [])];
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const xml = value => value.replace(/[&<>"']/g, c => entities[c]);
const unxml = value => value.replace(/&(amp|lt|gt|quot|apos);/g, entity => Object.keys(entities).find(c => entities[c] === entity));
const servicePathEnv = (node, pathEnv) => [...new Set([dirname(node), ...(pathEnv || '').split(':'), ...standardPath.split(':')].filter(Boolean))].join(':');

export function renderLaunchAgentPlist({ label = macLabel, nodeExecPath, args, pathEnv, stdoutPath, stderrPath }) {
  const str = value => '<string>' + xml(value) + '</string>';
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${str(label)}
  <key>ProgramArguments</key>
  <array>
    ${[nodeExecPath, ...args].map(str).join('\n    ')}
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>3</integer>
  <key>ProcessType</key><string>Interactive</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key>${str(servicePathEnv(nodeExecPath, pathEnv))}</dict>
  <key>StandardOutPath</key>${str(stdoutPath)}
  <key>StandardErrorPath</key>${str(stderrPath)}
</dict>
</plist>
`;
}

const unitString = value => JSON.stringify(value.replaceAll('%', '%%'));
export function renderSystemdUnit({ nodeExecPath, args, pathEnv }) {
  // ExecStart expands both $variables and %specifiers, even inside quotes.
  const command = [nodeExecPath, ...args].map(v => unitString(v.replaceAll('$', () => '$$'))).join(' ');
  return `[Unit]
Description=Agent Bubbles desktop theme watcher

[Service]
Type=simple
Environment=${unitString('PATH=' + servicePathEnv(nodeExecPath, pathEnv))}
ExecStart=${command}
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
`;
}

// Quote for CommandLineToArgvW first, then quote the entire command as a VBScript string.
const winArg = v => '"' + v.replace(/(\\*)"/g, (_, slashes) => slashes + slashes + '\\"').replace(/\\+$/, s => s + s) + '"';
const percentVar = 'AgentBubblesLiteralPercent';
// Run(..., False) detaches Node from wscript. Give that process a stable service identity.
const winTitle = '--title=' + winTaskName;
export function renderWindowsVbs({ nodeExecPath, args }) {
  const command = [nodeExecPath, winTitle, ...args].map(winArg).join(' ');
  if (/[\r\n\0]/.test(command)) throw new TypeError('Invalid Windows service argument.');
  // WScript.Shell.Run expands environment variables even inside double quotes.
  const value = command.replaceAll('%', '%' + percentVar + '%').replaceAll('"', '""');
  return 'Set shell = CreateObject("WScript.Shell")\r\n' +
    'shell.Environment("Process")("' + percentVar + '") = "%"\r\n' +
    'shell.Run "' + value + '", 0, False\r\n';
}

function readServiceArgs(platform, content) {
  if (platform === 'darwin') {
    const array = /<key>ProgramArguments<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(content);
    return [...(array?.[1] ?? '').matchAll(/<string>([\s\S]*?)<\/string>/g)].map(m => unxml(m[1]));
  }
  if (platform === 'linux') {
    const line = /^ExecStart=(.*)$/m.exec(content)?.[1] ?? '';
    return [...line.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(m => JSON.parse(m[0]).replaceAll('%%', '%').replaceAll('$$', '$'));
  }
  const run = /^shell\.Run "(.*)", 0, False\r?$/im.exec(content)?.[1] ?? '';
  const command = run.replaceAll('""', '"').replaceAll('%' + percentVar + '%', '%');
  const argv = [];
  // Our launcher always double-quotes each argument, including empty strings.
  let arg = '', quoted = false;
  for (const [token] of command.matchAll(/\\*"|\s+|[^\s"\\]+|\\+/g)) {
    if (token.endsWith('"')) {
      const slashes = token.length - 1;
      arg += '\\'.repeat(Math.floor(slashes / 2));
      if (slashes % 2) arg += '"';
      else quoted = !quoted;
    } else if (!quoted && /^\s/.test(token)) {
      argv.push(arg);
      arg = '';
    } else arg += token;
  }
  return [...argv, arg];
}

function serviceCommands(options, timeout = 15000) {
  const exec = options.execFileSyncImpl ?? execFileSync;
  return (command, ...args) => exec(command, args, { encoding: args.includes('/XML') ? 'buffer' : 'utf8', windowsHide: true, timeout,
    stdio: ['ignore', 'pipe', 'pipe'] });
}
const domainFor = uid => 'gui/' + (uid ?? (typeof process.getuid === 'function' ? process.getuid() : 0));
function bestEffort(fn) { try { fn(); } catch { /* Service may already be stopped. */ } }

function waitForLaunchdUnload(probe, service) {
  const deadline = performance.now() + 1000;
  let wasLoaded = false;
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  while (performance.now() < deadline) {
    try { probe('launchctl', 'print', service); }
    catch { break; }
    wasLoaded = true;
    const remaining = deadline - performance.now();
    if (remaining > 0) Atomics.wait(sleeper, 0, 0, Math.min(100, remaining));
  }
  return wasLoaded;
}

function bootstrapLaunchAgent(run, options, domain, service, servicePath) {
  try {
    run('launchctl', 'bootstrap', domain, servicePath);
    return;
  } catch (error) {
    const ioError = error.status === 5 || /input\/output error/i.test(`${error.stderr} ${error.message}`);
    if (ioError && waitForLaunchdUnload(serviceCommands(options, 100), service)) {
      try {
        run('launchctl', 'bootstrap', domain, servicePath);
        return;
      } catch { /* Fall back to the legacy launchctl command. */ }
    }
  }
  run('launchctl', 'load', '-w', servicePath);
}

export function installAutostart(options = {}) {
  const { platform = process.platform, userDir = defaultUserDir(), target = 'antigravity', interval, appPath,
    autoRelaunch = true, deferToHostIntegration = true, lean, bundleAllModules, start = true, dryRun = false,
    nodeExecPath = process.execPath, cliPath = defaultCliPath, homeDir, tmpDir, uid, execFileSyncImpl, pathEnv,
    ...theme } = options;
  const targets = targetsFor(target);
  const args = buildWatchServiceArgs({ cliPath, target, userDir, interval, appPath, autoRelaunch, deferToHostIntegration, lean, bundleAllModules });
  const paths = getAutostartPaths({ platform, userDir, homeDir, tmpDir });
  const { servicePath, stdoutPath, stderrPath } = paths;
  const settings = { nodeExecPath, args, pathEnv, stdoutPath, stderrPath };
  const content = platform === 'darwin' ? renderLaunchAgentPlist(settings)
    : platform === 'linux' ? renderSystemdUnit(settings) : renderWindowsVbs(settings);
  const savedRecipePaths = Object.values(theme).some(v => v !== undefined)
    ? targets.map(id => recipePathForTarget(resolve(userDir), id)) : [];
  if (platform === 'darwin') {
    for (const path of [servicePath, stdoutPath, stderrPath, ...savedRecipePaths]) assertOutsideAppBundle(path);
  }
  for (const path of savedRecipePaths) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw new Error('Refusing to replace a symlink or non-regular recipe: ' + path);
  }
  const recipe = savedRecipePaths.length && JSON.stringify(resolveCompileRecipe(theme), null, 2) + '\n';
  if (dryRun) return { action: 'dry-run', platform, target, servicePath, content, args, savedRecipePaths };

  if (recipe) {
    mkdirSync(userDir, { recursive: true });
    for (const path of savedRecipePaths) atomicWrite(path, recipe, 0o600);
  }
  const replacing = existsSync(servicePath);
  mkdirSync(dirname(servicePath), { recursive: true });
  atomicWrite(servicePath, platform === 'win32' ? Buffer.from('\ufeff' + content, 'utf16le') : content, 0o600);
  const run = serviceCommands({ execFileSyncImpl });
  if (start && platform === 'darwin') {
    const domain = domainFor(uid), service = domain + '/' + macLabel;
    bestEffort(() => run('launchctl', 'bootout', service));
    bootstrapLaunchAgent(run, { execFileSyncImpl }, domain, service, servicePath);
    bestEffort(() => run('launchctl', 'kickstart', '-k', service));
  } else if (start && platform === 'linux') {
    run('systemctl', '--user', 'daemon-reload');
    run('systemctl', '--user', 'enable', '--now', linuxUnit);
    if (replacing) run('systemctl', '--user', 'restart', linuxUnit);
  } else if (start) {
    bestEffort(() => run('schtasks', '/End', '/TN', winTaskName));
    windowsWatcher('stop', run);
    run('schtasks', '/Create', '/F', '/SC', 'ONLOGON', '/IT', '/TN', winTaskName, '/TR', 'wscript.exe ' + winArg(servicePath));
    run('schtasks', '/Run', '/TN', winTaskName);
  }
  return { ok: true, action: 'installed', platform, targets, userDir: resolve(userDir), servicePath,
    autoRelaunch, deferToHostIntegration, started: start, savedRecipePaths, logs: stdoutPath ? { stdoutPath, stderrPath } : null };
}

export function inspectAutostart(options = {}) {
  const { platform = process.platform, userDir = defaultUserDir(), uid } = options;
  const { servicePath } = getAutostartPaths(options);
  const result = { installed: existsSync(servicePath), running: false, matchesUserDir: false, targets: [],
    autoRelaunch: false, userDir: null, servicePath, error: null };
  if (!result.installed) return result;
  let argv;
  try {
    const bytes = readFileSync(servicePath);
    const content = bytes[0] === 255 && bytes[1] === 254 ? bytes.subarray(2).toString('utf16le') : bytes.toString('utf8');
    argv = readServiceArgs(platform, content);
    const args = argv.slice(platform === 'win32' && argv[1] === winTitle ? 4 : 3);
    const value = flag => args.includes(flag) && args[args.indexOf(flag) + 1];
    result.userDir = value('--user-dir') || null;
    result.matchesUserDir = Boolean(result.userDir && resolve(result.userDir) === resolve(userDir));
    result.targets = value('--target') ? targetsFor(value('--target')) : [];
    result.autoRelaunch = args.includes('--auto-relaunch');
  } catch (error) {
    result.error = error.message;
    return result;
  }

  const run = serviceCommands(options);
  try {
    if (platform === 'darwin') result.running = /^\s*(?:state = running\b|pid = \d+)/m.test(run('launchctl', 'print', domainFor(uid) + '/' + macLabel));
    else if (platform === 'linux') result.running = run('systemctl', '--user', 'is-active', linuxUnit).trim() === 'active';
    else {
      // The hidden VBS launcher exits after starting Node. Check its actual watcher.
      result.running = windowsTaskMatches(servicePath, run) && windowsWatcher('inspect', run, argv);
    }
  } catch { result.running = false; }
  return result;
}

function windowsTaskMatches(servicePath, run) {
  const output = run('schtasks', '/Query', '/TN', winTaskName, '/XML');
  // schtasks may write UTF-16 XML when stdout is redirected.
  const xml = Buffer.isBuffer(output) && (output[0] === 255 || output[1] === 0)
    ? output.toString('utf16le') : String(output);
  const args = /<Arguments>(.*?)<\/Arguments>/i.exec(xml)?.[1];
  const path = args && unxml(args).trim().replace(/^"(.*)"$/, '$1');
  return path?.toLowerCase() === servicePath.toLowerCase();
}

function windowsWatcher(action, run, argv) {
  // Match our Node startup flag, including its position. Manual CLI watchers have no such flag.
  const selector = action === 'stop'
    ? `$_.CommandLine -match '^(?:"[^"]+"|[^"]+?) "${winTitle}" "[^"]+" "watch" '`
    : "$_.CommandLine.EndsWith(' " + argv.slice(1).map(winArg).join(' ').replaceAll("'", "''") + "')";
  const script = "$ErrorActionPreference='Stop'; $session=(Get-Process -Id $PID).SessionId; " +
    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { " +
    '$_.SessionId -eq $session -and $_.CommandLine -and ' + selector + ' } | ForEach-Object { ' +
    (action === 'stop' ? 'Stop-Process -Id $_.ProcessId -Force' : '"running"') + ' }';
  const output = run('powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script);
  return String(output).trim() === 'running';
}

export function uninstallAutostart(options = {}) {
  const { platform = process.platform, uid } = options;
  const { servicePath } = getAutostartPaths(options);
  const removed = existsSync(servicePath);
  const run = serviceCommands(options);
  if (removed) {
    if (platform === 'darwin') {
      assertOutsideAppBundle(servicePath);
      const service = domainFor(uid) + '/' + macLabel;
      try { run('launchctl', 'bootout', service); }
      catch (error) {
        let loaded = false;
        bestEffort(() => { run('launchctl', 'print', service); loaded = true; });
        if (loaded) throw error;
      }
    } else if (platform === 'linux') run('systemctl', '--user', 'disable', '--now', linuxUnit);
    else {
      // A different --user-dir may have replaced this per-user task.
      let registered = false;
      try { registered = windowsTaskMatches(servicePath, run); }
      catch (error) { if (error.status !== 1) throw error; }
      if (registered) {
        bestEffort(() => run('schtasks', '/End', '/TN', winTaskName));
        run('schtasks', '/Delete', '/TN', winTaskName, '/F');
        windowsWatcher('stop', run);
      }
    }
    rmSync(servicePath);
    if (platform === 'linux') run('systemctl', '--user', 'daemon-reload');
  }
  return { ok: true, action: removed ? 'uninstalled' : 'not-installed', platform, servicePath, removed };
}

function labelForPlatform(platform) {
  if (platform === 'darwin') return macLabel;
  if (platform === 'linux') return linuxUnit;
  if (platform === 'win32') return winTaskName;
  throw new Error('Unsupported autostart platform: ' + platform);
}

function normalizeRunResult(output) {
  if (output == null) return { ok: false, stdout: '' };
  if (typeof output === 'string' || Buffer.isBuffer(output)) return { ok: true, stdout: output };
  if (typeof output === 'object' && ('stdout' in output || 'status' in output)) {
    const ok = output.status == null ? !output.error : output.status === 0;
    return { ok, stdout: output.stdout ?? '' };
  }
  return { ok: true, stdout: String(output) };
}

function decodeOutputText(output) {
  if (Buffer.isBuffer(output)) {
    return (output[0] === 255 || output[1] === 0) ? output.toString('utf16le') : output.toString('utf8');
  }
  return String(output ?? '');
}

function buildAutostartSummary({
  target, platform, label, installed, running, error,
  matchesTarget, matchesUserDir, targets, recipeExists, recipeValid, recipeError,
}) {
  const recipeNote = !recipeExists
    ? 'saved recipe is missing'
    : !recipeValid
      ? `saved recipe is invalid (${recipeError})`
      : 'saved recipe is valid';

  if (error) {
    return `Autostart for ${target} on ${platform} (${label}) has a service error: ${error}; ${recipeNote}.`;
  }
  if (!installed) {
    return `Autostart for ${target} on ${platform} (${label}) is not installed; ${recipeNote}.`;
  }
  if (!matchesTarget) {
    return `Autostart on ${platform} (${label}) is installed for ${targets.join(', ')}, not ${target}; ${recipeNote}.`;
  }
  if (!matchesUserDir) {
    return `Autostart for ${target} on ${platform} (${label}) is installed for a different user directory; ${recipeNote}.`;
  }
  const state = running ? 'installed and running' : 'installed but stopped';
  if (!recipeExists || !recipeValid) {
    return `Autostart for ${target} on ${platform} (${label}) is ${state}, but ${recipeNote}.`;
  }
  return `Autostart for ${target} on ${platform} (${label}) is ${state}; ${recipeNote}.`;
}

/**
 * Strictly read-only cross-platform autostart health check.
 * Never installs, modifies, or starts any service or creates any directory/file.
 */
export function getAutostartStatus({
  target = 'antigravity',
  userDir,
  platform = process.platform,
  homeDir,
  appData,
  uid,
  run,
  execFileSyncImpl,
} = {}) {
  const host = desktopHost(typeof target === 'string' ? target.trim() : target);
  const resolvedHomeDir = homeDir != null ? resolve(homeDir) : homedir();
  const resolvedUserDir = userDir != null
    ? resolve(userDir)
    : homeDir != null
      ? join(resolvedHomeDir, '.gemini', 'antigravity', 'codex-theme', 'user')
      : resolve(defaultUserDir());
  const label = labelForPlatform(platform);
  const primaryPath = getAutostartPaths({ platform, homeDir: resolvedHomeDir, userDir: resolvedUserDir }).servicePath;
  let servicePath = primaryPath;
  let isStartupArtifact = false;

  if (platform === 'win32') {
    const primaryStat = lstatSync(primaryPath, { throwIfNoEntry: false });
    if (!primaryStat) {
      const roaming = appData != null
        ? resolve(appData)
        : homeDir != null
          ? join(resolvedHomeDir, 'AppData', 'Roaming')
          : (process.env.APPDATA || join(resolvedHomeDir, 'AppData', 'Roaming'));
      const startupCandidate = join(roaming, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', winVbsName);
      if (lstatSync(startupCandidate, { throwIfNoEntry: false })) {
        servicePath = startupCandidate;
        isStartupArtifact = true;
      }
    }
  }

  const recipePath = recipePathForTarget(resolvedUserDir, host.id);
  const savedRecipe = inspectSavedRecipe(resolvedUserDir, host.id);
  const recipeExists = savedRecipe.exists;
  let recipeValid = savedRecipe.valid;
  let recipeError = savedRecipe.error;
  if (recipeExists && recipeValid) {
    try {
      const parsed = JSON.parse(readFileSync(recipePath, 'utf8'));
      const check = validateRecipe(parsed);
      if (!check.valid) {
        recipeValid = false;
        recipeError = check.errors.map(e => `${e.path}: ${e.message}`).join('; ');
      }
    } catch (err) {
      recipeValid = false;
      recipeError = err.message;
    }
  }

  let installed = false;
  let serviceRunning = false;
  let error = null;
  let configuredUserDir = null;
  let targets = [];
  let matchesUserDir = true;
  let matchesTarget = true;
  let argv = [];

  const serviceStat = lstatSync(servicePath, { throwIfNoEntry: false });
  if (serviceStat) {
    if (serviceStat.isSymbolicLink()) {
      error = 'Refusing to follow symbolic link at service artifact: ' + servicePath;
    } else if (!serviceStat.isFile()) {
      error = 'Expected a regular service file at: ' + servicePath;
    } else {
      installed = true;
      try {
        const bytes = readFileSync(servicePath);
        const content = bytes[0] === 255 && bytes[1] === 254 ? bytes.subarray(2).toString('utf16le') : bytes.toString('utf8');
        argv = readServiceArgs(platform, content);
        const args = argv.slice(platform === 'win32' && argv[1] === winTitle ? 4 : 3);
        const value = flag => args.includes(flag) && args[args.indexOf(flag) + 1];
        configuredUserDir = value('--user-dir') || null;
        if (configuredUserDir) matchesUserDir = resolve(configuredUserDir) === resolvedUserDir;
        targets = value('--target') ? targetsFor(value('--target')) : [];
        if (targets.length > 0) matchesTarget = targets.includes(host.id);
      } catch (err) {
        error = err.message;
      }
    }
  }

  const runner = run ?? execFileSyncImpl ?? (platform === process.platform ? execFileSync : null);
  if (installed && !error && typeof runner === 'function') {
    const execReadOnly = (command, args) => {
      const raw = runner(command, args, {
        encoding: args.includes('/XML') ? 'buffer' : 'utf8',
        windowsHide: true,
        timeout: 15000,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return normalizeRunResult(raw);
    };
    try {
      if (platform === 'darwin') {
        const res = execReadOnly('launchctl', ['print', domainFor(uid) + '/' + macLabel]);
        serviceRunning = res.ok && /^\s*(?:state = running\b|pid = \d+)/m.test(decodeOutputText(res.stdout));
      } else if (platform === 'linux') {
        const res = execReadOnly('systemctl', ['--user', 'is-active', linuxUnit]);
        serviceRunning = res.ok && decodeOutputText(res.stdout).trim() === 'active';
      } else if (platform === 'win32') {
        let taskOk = false;
        try {
          const taskRes = execReadOnly('schtasks', ['/Query', '/TN', winTaskName, '/XML']);
          if (taskRes.ok) {
            const xmlText = decodeOutputText(taskRes.stdout);
            const match = /<Arguments>(.*?)<\/Arguments>/i.exec(xmlText)?.[1];
            const configured = match && unxml(match).trim().replace(/^"(.*)"$/, '$1');
            taskOk = configured?.toLowerCase() === servicePath.toLowerCase();
          }
        } catch { taskOk = false; }

        if (taskOk || isStartupArtifact) {
          const selector = argv.length > 1
            ? "$_.CommandLine.EndsWith(' " + argv.slice(1).map(winArg).join(' ').replaceAll("'", "''") + "')"
            : `$_.CommandLine -match '^(?:"[^"]+"|[^"]+?) "${winTitle}" "[^"]+" "watch" '`;
          const script = "$ErrorActionPreference='Stop'; $session=(Get-Process -Id $PID).SessionId; " +
            "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { " +
            '$_.SessionId -eq $session -and $_.CommandLine -and ' + selector + ' } | ForEach-Object { "running" }';
          const psRes = execReadOnly('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
          serviceRunning = psRes.ok && decodeOutputText(psRes.stdout).trim() === 'running';
        }
      }
    } catch {
      serviceRunning = false;
    }
  }

  const running = Boolean(installed && !error && matchesTarget && matchesUserDir && serviceRunning);
  const healthy = Boolean(installed && running && !error && matchesTarget && matchesUserDir && recipeExists && recipeValid);
  const summary = buildAutostartSummary({
    target: host.id, platform, label, installed, running, error,
    matchesTarget, matchesUserDir, targets, recipeExists, recipeValid, recipeError,
  });

  return {
    target: host.id,
    platform,
    installed,
    running,
    servicePath,
    recipePath,
    recipeExists,
    recipeValid,
    recipeError,
    label,
    healthy,
    error,
    targets,
    matchesUserDir,
    matchesTarget,
    summary,
  };
}

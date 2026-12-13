import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { accessSync, constants as fsConstants, existsSync, lstatSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, resolve, win32 } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { shellQuote } from '../core/cli-flags.mjs';
import { injectIntoHost, parsePort, probeHost } from './cdp.mjs';
import { defaultUserDir, desktopHost, inspectSavedRecipe } from './desktop-files.mjs';

const CONTROL_CHARS = /[\x00-\x1f\x7f]/;
const bundles = { antigravity: 'Antigravity', codex: 'ChatGPT', dsh: 'DSH Desktop' };
const processNames = {
  antigravity: ['antigravity'],
  codex: ['chatgpt', 'codex', 'codex-desktop'],
  dsh: ['dsh desktop', 'dsh-desktop'],
};
const insidersProcessNames = ['antigravity - insiders', 'antigravity-insiders'];

function isAntigravityInsiders(target, appPath) {
  return target === 'antigravity' && /antigravity\s*-\s*insiders\b/i.test(appPath ?? '');
}

function readEnvInsensitive(env, name) {
  if (!env || typeof env !== 'object') return undefined;
  const target = name.toLowerCase();
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === target) return env[key];
  }
  return undefined;
}

function validateLaunchPort(port, fallbackPort) {
  if (port === undefined) return fallbackPort ?? 0;
  return parsePort(port);
}

function normalizeAppPath(appPath, platform) {
  if (appPath === undefined || appPath === null || appPath === '') return undefined;
  if (typeof appPath !== 'string') throw new TypeError('--app-path must be a non-empty path string.');
  if (CONTROL_CHARS.test(appPath)) throw new TypeError('--app-path contains invalid control characters.');
  const trimmed = appPath.trim();
  if (!trimmed) throw new TypeError('--app-path must be a non-empty path string.');
  if (platform === 'win32') return win32.resolve(trimmed);
  return process.platform === 'win32' ? posix.resolve(trimmed) : resolve(trimmed);
}

function assertExecutableAppPath(appPath, platform, exists) {
  let found = false;
  try {
    found = Boolean(exists(appPath));
  } catch (error) {
    throw new Error(`Cannot access ${appPath} (${error?.code ?? 'error'}): ${error?.message ?? String(error)}. Pass --app-path <executable>.`, { cause: error });
  }
  if (!found) {
    if (exists === existsSync) {
      let lst;
      try {
        lst = lstatSync(appPath, { throwIfNoEntry: false });
      } catch (error) {
        if (error?.code === 'EACCES' || error?.code === 'EPERM') {
          throw new Error(`Cannot access ${appPath} (${error.code}): permission denied. Check permissions or pass --app-path <executable>.`, { cause: error });
        }
      }
      if (lst?.isSymbolicLink()) {
        throw new Error(`Cannot find ${appPath} (broken symlink). Pass --app-path <executable>.`);
      }
    }
    throw new Error('Cannot find ' + appPath + '. Pass --app-path <executable>.');
  }
  if (exists !== existsSync) return;

  let stat;
  try {
    stat = statSync(appPath);
  } catch (error) {
    if (error?.code === 'EACCES' || error?.code === 'EPERM') {
      throw new Error(`Cannot access ${appPath} (${error.code}): permission denied. Check permissions or pass --app-path <executable>.`, { cause: error });
    }
    throw new Error('Cannot find ' + appPath + '. Pass --app-path <executable>.', { cause: error });
  }

  if (platform === 'darwin') {
    if (stat.isDirectory()) {
      if (!/\.app$/i.test(appPath)) {
        throw new Error(`Expected a macOS .app bundle or executable file at ${appPath}. Pass --app-path <executable>.`);
      }
      return;
    }
    if (!stat.isFile()) {
      throw new Error(`Expected an executable file or .app bundle at ${appPath}. Pass --app-path <executable>.`);
    }
    try {
      accessSync(appPath, fsConstants.X_OK);
    } catch (error) {
      throw new Error(`Executable at ${appPath} is not executable (${error?.code ?? 'EACCES'}). Run chmod +x or pass --app-path <executable>.`, { cause: error });
    }
    return;
  }

  if (stat.isDirectory()) {
    throw new Error(`Expected an executable file at ${appPath}, found a directory. Pass --app-path <executable>.`);
  }
  if (platform === 'linux') {
    try {
      accessSync(appPath, fsConstants.X_OK);
    } catch (error) {
      throw new Error(`Executable at ${appPath} is not executable (${error?.code ?? 'EACCES'}). Run chmod +x or pass --app-path <executable>.`, { cause: error });
    }
  }
}

export function resolveLaunchCommand(target, options = {}) {
  const host = desktopHost(target);
  const { platform = process.platform, exists = existsSync, env = process.env, homeDir = homedir() } = options;
  const resolvedPort = validateLaunchPort(options.port, host.defaultPort);
  const flag = '--remote-debugging-port=' + resolvedPort;
  if (!['darwin', 'linux', 'win32'].includes(platform)) throw new Error('Unsupported launch platform: ' + platform);
  let appPath = normalizeAppPath(options.appPath, platform);
  if (appPath) {
    // Already resolved for the target platform.
  } else if (platform === 'darwin') {
    appPath = '/Applications/' + bundles[target] + '.app';
  } else if (target === 'antigravity' && platform === 'win32') {
    const local = readEnvInsensitive(env, 'LOCALAPPDATA') || win32.join(homeDir, 'AppData', 'Local');
    appPath = win32.join(local, 'Programs', 'Antigravity', 'Antigravity.exe');
  } else if (target === 'antigravity') {
    const pathVar = (env && typeof env === 'object' ? env.PATH : '') || '';
    appPath = options.dryRun ? 'antigravity' : pathVar.split(':').filter(Boolean)
      .map(dir => posix.resolve(dir, 'antigravity')).find(path => {
        try { return Boolean(exists(path)); } catch { return false; }
      });
  }
  if (!appPath) throw new Error('Pass --app-path <executable> for ' + host.name + '.');
  const command = platform === 'darwin' ? 'open' : appPath;
  const args = platform === 'darwin' ? ['-a', appPath, '--args', flag] : [flag];
  const windows = platform === 'win32';
  const displayCommand = (windows ? '& ' : '') + [command, ...args].map(arg => shellQuote(arg, windows)).join(' ');
  return { command, args, appPath, displayCommand };
}

function hostRunning(target, platform, appPath) {
  const windows = platform === 'win32';
  const names = isAntigravityInsiders(target, appPath) ? insidersProcessNames : processNames[target];
  const stdout = windows
    ? execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 2000 })
    : execFileSync('ps', ['-axo', 'comm='], { encoding: 'utf8', timeout: 2000 });
  return stdout.split(/\r?\n/).some(line => {
    // The macOS Codex CLI can be running even when the desktop app is closed.
    if (platform === 'darwin' && line.includes('/')) {
      const bundle = /\/([^/]+)\.app\/Contents\/MacOS\/[^/]+$/.exec(line.trim());
      return Boolean(bundle && names.includes(bundle[1].toLowerCase()));
    }
    const executable = windows ? /^"([^"]+)"/.exec(line)?.[1] : line.trim().split('/').pop();
    return executable && names.includes(executable.replace(/\.exe$/i, '').toLowerCase());
  });
}

async function spawnDetached(command, args, options) {
  // Never shell-interpolate argv — always invoke directly with shell: false.
  const child = spawn(command, args, { ...options, shell: false });
  try {
    await once(child, 'spawn'); // Surface ENOENT/EACCES before polling.
  } catch (error) {
    if (error?.code === 'ENOENT') {
      const wrapped = new Error(`Failed to launch ${command}: executable not found (ENOENT). Pass --app-path <executable>.`, { cause: error });
      wrapped.code = error.code;
      throw wrapped;
    }
    if (error?.code === 'EACCES' || error?.code === 'EPERM') {
      const wrapped = new Error(`Failed to launch ${command}: permission denied (${error.code}). Ensure the binary is executable.`, { cause: error });
      wrapped.code = error.code;
      throw wrapped;
    }
    throw error;
  }
  return child;
}

export async function launchHost(options = {}) {
  const { target = 'antigravity', platform = process.platform, exists = existsSync, env, appPath, dryRun, noInject,
    probe = probeHost, inject = injectIntoHost, isRunning = hostRunning, spawnProcess = spawnDetached,
    userDir = defaultUserDir(), wait = 15000, waitMs = wait, pollIntervalMs = 250,
    port: requestedPort, ...injectOptions } = options;
  const host = desktopHost(target);
  const port = validateLaunchPort(requestedPort, host.defaultPort);
  if (!/^\d+$/.test(waitMs) || +waitMs < 500 || +waitMs > 120000) throw new TypeError('--wait must be 500..120000 milliseconds.');
  const intervalMs = Number.isFinite(pollIntervalMs) && pollIntervalMs > 0 ? pollIntervalMs : 250;
  const resolvedAppPath = normalizeAppPath(appPath, platform);
  const spec = () => resolveLaunchCommand(target, {
    platform,
    ...(requestedPort !== undefined && { port }),
    appPath: resolvedAppPath,
    exists,
    dryRun,
    ...(env !== undefined && { env }),
  });
  if (dryRun) return { action: 'dry-run', target, port, ...spec() };

  async function finish(action, ready) {
    const result = {
      action,
      target,
      port: ready.port,
      probe: ready,
      injected: false,
      ...(resolvedAppPath && { appPath: resolvedAppPath }),
    };
    if (noInject) return result;
    const explicitTheme = Object.keys(injectOptions).some(key => !['lean', 'bundleAllModules'].includes(key));
    if (!explicitTheme) {
      const saved = inspectSavedRecipe(userDir, target);
      if (saved.valid) injectOptions.recipe = result.recipeSource = saved.path;
    }
    const injection = await inject({
      ...injectOptions,
      target,
      port: ready.port,
      ...(resolvedAppPath && { appPath: resolvedAppPath }),
    });
    return { ...result, injected: true, injection };
  }

  const probeOptions = {
    target,
    port: port || undefined,
    ...(resolvedAppPath && { appPath: resolvedAppPath }),
  };
  const initial = await probe(probeOptions);
  if (initial.status === 'ready') return finish('reused', initial);
  const alreadyRunning = await (resolvedAppPath ? isRunning(target, platform, resolvedAppPath) : isRunning(target, platform));
  if (!initial.reachable && alreadyRunning) {
    throw new Error(`${host.name} is already running without remote debugging. Electron’s single-instance lock ignores --remote-debugging-port on a second launch. Save your work, quit the app completely, then re-run agent-bubbles launch --target ${target}.`);
  }
  const launch = spec();
  assertExecutableAppPath(launch.appPath, platform, exists);
  const child = await spawnProcess(launch.command, launch.args, { detached: true, stdio: 'ignore' });
  child?.unref?.();

  let reachable = initial.reachable ? initial : null;
  const deadline = Date.now() + Number(waitMs);
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), Number(waitMs)); });
  try {
    while (Date.now() < deadline) {
      const next = await Promise.race([probe(probeOptions), timeout]);
      if (!next) break;
      if (next.status === 'ready') {
        clearTimeout(timer);
        return finish('launched', next);
      }
      if (next.reachable) reachable = next;
      await delay(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
    }
  } finally {
    clearTimeout(timer);
  }
  if (reachable) throw new Error(`App launched on port ${reachable.port}. Open a chat window, then run agent-bubbles inject --target ${target} --port ${reachable.port}.`);
  throw new Error(`${host.name} debugging endpoint stayed unreachable after ${waitMs} ms. Run agent-bubbles doctor --target ${target}.`);
}

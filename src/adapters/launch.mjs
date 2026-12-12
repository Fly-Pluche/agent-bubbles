import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, win32 } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { shellQuote } from '../core/cli-flags.mjs';
import { injectIntoHost, parsePort, probeHost } from './cdp.mjs';
import { defaultUserDir, desktopHost, inspectSavedRecipe } from './desktop-files.mjs';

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

function normalizeAppPath(appPath, platform) {
  if (appPath == null || appPath === '') return undefined;
  if (typeof appPath !== 'string') throw new TypeError('--app-path must be a non-empty path string.');
  const trimmed = appPath.trim();
  if (!trimmed) return undefined;
  return platform === 'win32' ? win32.resolve(trimmed) : resolve(trimmed);
}

export function resolveLaunchCommand(target, options = {}) {
  const host = desktopHost(target);
  const { platform = process.platform, port = host.defaultPort ?? 0, exists = existsSync } = options;
  const flag = '--remote-debugging-port=' + (port === 0 ? 0 : parsePort(port));
  if (!['darwin', 'linux', 'win32'].includes(platform)) throw new Error('Unsupported launch platform: ' + platform);
  let appPath = normalizeAppPath(options.appPath, platform);
  if (appPath) {
    // Already resolved for the target platform.
  } else if (platform === 'darwin') {
    appPath = '/Applications/' + bundles[target] + '.app';
  } else if (target === 'antigravity' && platform === 'win32') {
    const local = process.env.LOCALAPPDATA || win32.join(homedir(), 'AppData', 'Local');
    appPath = win32.join(local, 'Programs', 'Antigravity', 'Antigravity.exe');
  } else if (target === 'antigravity') {
    appPath = options.dryRun ? 'antigravity' : (process.env.PATH || '').split(':').filter(Boolean)
      .map(dir => resolve(dir, 'antigravity')).find(path => exists(path));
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
    ? execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8' })
    : execFileSync('ps', ['-axo', 'comm='], { encoding: 'utf8' });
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
  const child = spawn(command, args, options);
  await once(child, 'spawn'); // Surface ENOENT/EACCES before polling.
  return child;
}

export async function launchHost(options = {}) {
  const { target = 'antigravity', platform = process.platform, exists = existsSync, appPath, dryRun, noInject,
    probe = probeHost, inject = injectIntoHost, isRunning = hostRunning, spawnProcess = spawnDetached,
    userDir = defaultUserDir(), wait = 15000, waitMs = wait, pollIntervalMs = 250,
    port: requestedPort, ...injectOptions } = options;
  const host = desktopHost(target);
  const port = requestedPort != null ? parsePort(requestedPort) : host.defaultPort ?? 0;
  if (!/^\d+$/.test(waitMs) || +waitMs < 500 || +waitMs > 120000) throw new TypeError('--wait must be 500..120000 milliseconds.');
  const resolvedAppPath = normalizeAppPath(appPath, platform);
  const spec = () => resolveLaunchCommand(target, { platform, port, appPath: resolvedAppPath, exists, dryRun });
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
  if (!exists(launch.appPath)) throw new Error('Cannot find ' + launch.appPath + '. Pass --app-path <executable>.');
  const child = await spawnProcess(launch.command, launch.args, { detached: true, stdio: 'ignore' });
  child.unref();

  let reachable = initial.reachable ? initial : null;
  const deadline = Date.now() + Number(waitMs);
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), Number(waitMs)); });
  try {
    while (Date.now() < deadline) {
      const next = await Promise.race([probe(probeOptions), timeout]);
      if (!next) break;
      if (next.status === 'ready') return finish('launched', next);
      if (next.reachable) reachable = next;
      await delay(Math.min(pollIntervalMs, Math.max(0, deadline - Date.now())));
    }
  } finally {
    clearTimeout(timer);
  }
  if (reachable) throw new Error(`App launched on port ${reachable.port}. Open a chat window, then run agent-bubbles inject --target ${target} --port ${reachable.port}.`);
  throw new Error(`${host.name} debugging endpoint stayed unreachable after ${waitMs} ms. Run agent-bubbles doctor --target ${target}.`);
}

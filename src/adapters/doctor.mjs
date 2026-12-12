import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';
import { shellQuote } from '../core/cli-flags.mjs';
import { inspectIntegrationFile } from './antigravity/codex-theme.mjs';
import { inspectAutostart } from './autostart.mjs';
import { getPortFileCandidates, parsePort, probeHost } from './cdp.mjs';
import { codexThemeInstalled, defaultUserDir, desktopHost, inspectSavedRecipe } from './desktop-files.mjs';

const DARWIN_BUNDLES = Object.freeze({
  antigravity: 'Antigravity',
  codex: 'ChatGPT',
  dsh: 'DSH Desktop',
});

const LINUX_EXECUTABLES = Object.freeze({
  antigravity: ['antigravity'],
  codex: ['chatgpt', 'codex-desktop'],
  dsh: ['dsh-desktop'],
});

const LINUX_STANDARD_PATHS = Object.freeze({
  antigravity: ['/opt/Antigravity/antigravity', '/usr/share/antigravity/antigravity', '/usr/bin/antigravity'],
  codex: ['/opt/ChatGPT/chatgpt', '/opt/codex-desktop/codex-desktop'],
  dsh: ['/opt/DSH Desktop/dsh-desktop', '/opt/dsh-desktop/dsh-desktop'],
});

function readEnvInsensitive(env, name) {
  if (!env || typeof env !== 'object') return undefined;
  const target = name.toLowerCase();
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === target) return env[key];
  }
  return undefined;
}

export function detectInstalledApp(target, options = {}) {
  desktopHost(target);
  const {
    platform = process.platform,
    exists = existsSync,
    env = process.env,
    appPath,
    homeDir = homedir(),
  } = options;

  if (appPath != null && appPath !== '') {
    const resolved = platform === 'win32' ? win32.resolve(appPath) : posix.resolve(appPath);
    return exists(resolved) ? { installed: true, appPath: resolved } : { installed: false, appPath: null };
  }

  const candidates = [];
  if (platform === 'darwin') {
    const bundle = `${DARWIN_BUNDLES[target]}.app`;
    candidates.push(posix.join('/Applications', bundle), posix.join(homeDir, 'Applications', bundle));
  } else if (platform === 'win32') {
    const localAppData = readEnvInsensitive(env, 'LOCALAPPDATA') || win32.join(homeDir, 'AppData', 'Local');
    if (target === 'antigravity') {
      candidates.push(win32.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'));
      const pathVar = readEnvInsensitive(env, 'PATH') || '';
      const pathExtVar = readEnvInsensitive(env, 'PATHEXT') || '.EXE;.CMD;.BAT';
      const exts = [...new Set(
        pathExtVar.split(win32.delimiter)
          .map(ext => ext.trim())
          .filter(Boolean)
          .flatMap(ext => [ext, ext.toLowerCase()]),
      )];
      for (const dir of pathVar.split(win32.delimiter).map(s => s.trim()).filter(Boolean)) {
        for (const ext of exts) candidates.push(win32.join(dir, `antigravity${ext}`));
      }
    } else if (target === 'codex') {
      candidates.push(
        win32.join(localAppData, 'Programs', 'OpenAI', 'ChatGPT', 'ChatGPT.exe'),
        win32.join(localAppData, 'Programs', 'ChatGPT', 'ChatGPT.exe'),
      );
    } else if (target === 'dsh') {
      candidates.push(
        win32.join(localAppData, 'Programs', 'DSH Desktop', 'DSH Desktop.exe'),
        win32.join(localAppData, 'Programs', 'dsh-desktop', 'DSH Desktop.exe'),
      );
    }
  } else if (platform === 'linux') {
    const pathVar = env?.PATH || '';
    const names = LINUX_EXECUTABLES[target];
    for (const dir of pathVar.split(posix.delimiter).filter(Boolean)) {
      for (const name of names) candidates.push(posix.join(dir, name));
    }
    candidates.push(...LINUX_STANDARD_PATHS[target]);
  }

  for (const candidate of candidates) {
    if (exists(candidate)) return { installed: true, appPath: candidate };
  }
  return { installed: false, appPath: null };
}

function nodeCheck(current) {
  const version = /^v?(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?(?:\+[\w.-]+)?$/.exec(current);
  const [major, minor, patch] = version ? version.slice(1, 4).map(Number) : [];
  const stableMinimum = major === 22 && minor === 13 && (patch > 0 || !version[4]);
  const ok = major > 22 || (major === 22 && minor > 13) || stableMinimum;
  return { ok, current, required: '22.13.0' };
}

export async function runDoctor(options = {}) {
  const {
    target,
    port,
    portFile,
    userDir = defaultUserDir(),
    probe = probeHost,
    detectApp = detectInstalledApp,
    platform,
    exists,
    env,
    appPath,
  } = options;
  if (target == null && (port != null || portFile != null)) throw new TypeError('--port and --port-file require --target.');
  if (port != null && portFile != null) throw new TypeError('Choose either --port or --port-file.');
  if (port != null) parsePort(port);

  const node = nodeCheck(options.nodeVersion ?? process.versions.node);
  const hosts = [];
  const activePlatform = platform ?? process.platform;
  const dirFlag = options.userDir == null ? '' : ' --user-dir ' + shellQuote(userDir, activePlatform === 'win32');
  const installCommand = 'agent-bubbles install-codex-theme' + dirFlag;
  const autostart = await (options.inspectAutostart ?? inspectAutostart)({ ...options, userDir });
  const detectOpts = {
    ...(platform !== undefined && { platform }),
    ...(exists !== undefined && { exists }),
    ...(env !== undefined && { env }),
    ...(target != null && appPath !== undefined && { appPath }),
  };
  for (const id of target == null ? ['antigravity', 'codex', 'dsh'] : [target]) {
    desktopHost(id);
    const savedRecipe = inspectSavedRecipe(userDir, id);
    const candidates = new Set(getPortFileCandidates(id));
    if (portFile != null) candidates.add(portFile);
    const portFiles = [...candidates].map(path => ({ path, exists: existsSync(path) }));
    const cdp = await probe({ target: id, port, portFile });
    const detected = await detectApp(id, detectOpts);
    const host = {
      target: id,
      installed: Boolean(detected?.installed),
      appPath: detected?.appPath ?? null,
      savedRecipe,
      portFiles,
      cdp,
      status: 'not-connected',
      nextSteps: [],
    };
    if (autostart.installed && autostart.matchesUserDir && autostart.targets.includes(id)) host.autostart = autostart;
    if (id === 'antigravity') {
      host.codexThemeInstalled = codexThemeInstalled(userDir);
      host.markers = ['css', 'js'].map(type => inspectIntegrationFile(userDir, type));
      host.markersOk = host.markers.every(file => !file.error);
      host.installedInFiles = host.markers.every(file => file.installed);
    }
    const launch = 'agent-bubbles launch --target ' + id + dirFlag;
    const portFlag = (cdp.port || port) ? ' --port ' + (cdp.port || port) : '';
    if (host.markersOk === false) {
      host.status = 'corrupt';
      host.nextSteps.push('Repair the indicated files, then run ' + installCommand + '.');
    } else if (cdp.status === 'ready' || host.autostart?.running || (host.codexThemeInstalled && host.installedInFiles)) {
      host.status = 'ready';
    } else if (cdp.status === 'no-chat-window') {
      host.status = 'no-chat-window';
      host.nextSteps.push('Open a chat window, then run ' + launch + portFlag + '.');
    } else {
      host.nextSteps.push('Run ' + launch + (port != null ? portFlag : '') + '.');
      if (id === 'antigravity' && !host.autostart?.running) {
        host.nextSteps.push('For automatic startup with Antigravity, run agent-bubbles install-autostart' + dirFlag + '.');
      }
      if (host.codexThemeInstalled) host.nextSteps.push('For file integration, run ' + installCommand + '.');
    }
    hosts.push(host);
  }
  return { ok: node.ok && hosts.every(host => host.status !== 'corrupt'), node, hosts };
}

export function formatDoctorReport({ node, hosts }) {
  const lines = [`${node.ok ? '✔' : '!'} Node ${node.current} (requires >=${node.required})`];
  for (const host of hosts) {
    const icon = host.status === 'ready' ? '✔' : host.status === 'corrupt' ? '!' : '·';
    lines.push(`${icon} ${desktopHost(host.target).name} — ${host.status}`);
    if (typeof host.installed === 'boolean') {
      lines.push('  App: ' + (host.installed ? `detected (${host.appPath})` : 'not detected'));
    }
    if (host.autostart) lines.push('  Autostart ' + (host.autostart.running ? 'running' : 'installed, stopped') + ' (' + host.autostart.servicePath + ')');
    for (const file of host.markers || []) if (file.error) lines.push('  ! ' + file.error);
    if (host.savedRecipe.error) lines.push('  ! ' + host.savedRecipe.path + ': ' + host.savedRecipe.error);
    for (const step of host.nextSteps) lines.push('  ' + step);
  }
  return lines.join('\n');
}

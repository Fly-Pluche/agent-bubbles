import { execFileSync } from 'node:child_process';
import { accessSync, constants as fsConstants, existsSync, lstatSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';
import { shellQuote } from '../core/cli-flags.mjs';
import { inspectIntegrationFile } from './antigravity/codex-theme.mjs';
import { AUTOSTART_IDS, inspectAutostart } from './autostart.mjs';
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

const LINUX_FLATPAK_IDS = Object.freeze({
  antigravity: ['com.google.Antigravity', 'dev.antigravity.Antigravity', 'antigravity'],
  codex: ['com.openai.ChatGPT', 'com.openai.Codex', 'chatgpt', 'codex-desktop'],
  dsh: ['app.dsh.Desktop', 'dev.dsh.Desktop', 'dsh-desktop'],
});

const LINUX_STANDARD_PATHS = Object.freeze({
  antigravity: ['/opt/Antigravity/antigravity', '/usr/share/antigravity/antigravity', '/usr/local/bin/antigravity', '/usr/bin/antigravity', '/snap/bin/antigravity'],
  codex: ['/opt/ChatGPT/chatgpt', '/opt/codex-desktop/codex-desktop', '/usr/local/bin/chatgpt', '/usr/local/bin/codex-desktop', '/usr/bin/chatgpt', '/usr/bin/codex-desktop', '/snap/bin/chatgpt'],
  dsh: ['/opt/DSH Desktop/dsh-desktop', '/opt/dsh-desktop/dsh-desktop', '/usr/local/bin/dsh-desktop', '/usr/bin/dsh-desktop'],
});

const LINUX_XDG_APP_DIRS = Object.freeze({
  antigravity: ['Antigravity', 'antigravity'],
  codex: ['ChatGPT', 'codex-desktop'],
  dsh: ['DSH Desktop', 'dsh-desktop'],
});

const WIN32_EXECUTABLES = Object.freeze({
  antigravity: ['antigravity'],
  codex: ['chatgpt', 'codex-desktop'],
  dsh: ['dsh-desktop'],
});

const PROCESS_NAMES = Object.freeze({
  antigravity: ['antigravity'],
  codex: ['chatgpt', 'codex', 'codex-desktop'],
  dsh: ['dsh desktop', 'dsh-desktop'],
});

const INSIDERS_PROCESS_NAMES = Object.freeze(['antigravity - insiders', 'antigravity-insiders']);

const PLATFORM_LABELS = Object.freeze({
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux',
});

const DEFAULT_APP_PATH_EXAMPLES = Object.freeze({
  darwin: Object.freeze({
    antigravity: '/Applications/Antigravity.app',
    codex: '/Applications/ChatGPT.app',
    dsh: '/Applications/DSH Desktop.app',
  }),
  win32: Object.freeze({
    antigravity: 'C:\\Users\\<you>\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe',
    codex: 'C:\\Users\\<you>\\AppData\\Local\\Programs\\OpenAI\\ChatGPT\\ChatGPT.exe',
    dsh: 'C:\\Users\\<you>\\AppData\\Local\\Programs\\DSH Desktop\\DSH Desktop.exe',
  }),
  linux: Object.freeze({
    antigravity: '/opt/Antigravity/antigravity',
    codex: '/opt/ChatGPT/chatgpt',
    dsh: '/opt/DSH Desktop/dsh-desktop',
  }),
});

function readEnvInsensitive(env, name) {
  if (!env || typeof env !== 'object') return undefined;
  const target = name.toLowerCase();
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === target) return env[key];
  }
  return undefined;
}

function isPermissionError(errorOrMessage) {
  const code = errorOrMessage && typeof errorOrMessage === 'object' ? errorOrMessage.code : null;
  if (code === 'EACCES' || code === 'EPERM') return true;
  const msg = errorOrMessage && typeof errorOrMessage === 'object' ? errorOrMessage.message : String(errorOrMessage ?? '');
  return /\b(?:EACCES|EPERM)\b|permission denied|operation not permitted/i.test(msg);
}

function isBrokenSymlinkMessage(message) {
  return /broken symlink/i.test(String(message ?? ''));
}

function safeExists(existsFn, candidate) {
  try {
    return Boolean(existsFn(candidate));
  } catch {
    return false;
  }
}

function inspectFsPath(targetPath) {
  let lst;
  try {
    lst = lstatSync(targetPath, { throwIfNoEntry: false });
  } catch (error) {
    return {
      ok: false,
      exists: false,
      kind: isPermissionError(error) ? 'permission' : 'fs-error',
      code: error?.code ?? null,
      error: error?.message ?? String(error),
    };
  }
  if (!lst) return { ok: true, exists: false, kind: 'missing', code: null, error: null };
  let effectiveStat = lst;
  const isSymlink = lst.isSymbolicLink();
  if (isSymlink) {
    try {
      effectiveStat = statSync(targetPath, { throwIfNoEntry: false });
    } catch (error) {
      return {
        ok: false,
        exists: true,
        kind: isPermissionError(error) ? 'permission' : 'fs-error',
        code: error?.code ?? null,
        error: error?.message ?? String(error),
      };
    }
    if (!effectiveStat) {
      return {
        ok: false,
        exists: true,
        kind: 'broken-symlink',
        code: 'ENOENT',
        error: `Broken symlink at ${targetPath}`,
      };
    }
  }
  const mode = effectiveStat.isDirectory()
    ? (fsConstants.R_OK | fsConstants.X_OK)
    : fsConstants.R_OK;
  try {
    accessSync(targetPath, mode);
  } catch (error) {
    return {
      ok: false,
      exists: true,
      kind: isPermissionError(error) ? 'permission' : 'fs-error',
      code: error?.code ?? null,
      error: error?.message ?? String(error),
    };
  }
  return {
    ok: true,
    exists: true,
    kind: effectiveStat.isDirectory() ? 'directory' : (effectiveStat.isFile() ? 'file' : 'other'),
    isSymlink,
    code: null,
    error: null,
  };
}

function resolveHomeDir(platform, env, explicitHomeDir) {
  if (explicitHomeDir !== undefined && explicitHomeDir !== null && explicitHomeDir !== '') {
    return explicitHomeDir;
  }
  if (platform === 'win32') {
    return readEnvInsensitive(env, 'USERPROFILE') || homedir();
  }
  return (env && typeof env === 'object' && typeof env.HOME === 'string' && env.HOME) ? env.HOME : homedir();
}

export function detectInstalledApp(target, options = {}) {
  desktopHost(target);
  const {
    platform = process.platform,
    exists = existsSync,
    env = process.env,
    appPath,
    homeDir,
  } = options;

  if (appPath != null && appPath !== '') {
    if (typeof appPath !== 'string') return { installed: false, appPath: null };
    const trimmed = appPath.trim();
    if (!trimmed) return { installed: false, appPath: null };
    const resolved = platform === 'win32' ? win32.resolve(trimmed) : posix.resolve(trimmed);
    return safeExists(exists, resolved) ? { installed: true, appPath: resolved } : { installed: false, appPath: null };
  }

  const resolvedHome = resolveHomeDir(platform, env, homeDir);
  const candidates = [];
  if (platform === 'darwin') {
    const bundle = `${DARWIN_BUNDLES[target]}.app`;
    candidates.push(posix.join('/Applications', bundle), posix.join(resolvedHome, 'Applications', bundle));
  } else if (platform === 'win32') {
    const localAppData = readEnvInsensitive(env, 'LOCALAPPDATA') || win32.join(resolvedHome, 'AppData', 'Local');
    const programFiles = readEnvInsensitive(env, 'PROGRAMFILES');
    const programFilesX86 = readEnvInsensitive(env, 'PROGRAMFILES(X86)');
    const pathVar = readEnvInsensitive(env, 'PATH') || '';
    const pathExtVar = readEnvInsensitive(env, 'PATHEXT') || '.EXE;.CMD;.BAT';
    const exts = [...new Set(
      pathExtVar.split(win32.delimiter)
        .map(ext => ext.trim())
        .filter(Boolean)
        .flatMap(ext => [ext, ext.toLowerCase()]),
    )];
    const addWinPathLookups = names => {
      for (const rawDir of pathVar.split(win32.delimiter)) {
        const dir = rawDir.trim().replace(/^"(.*)"$/, '$1');
        if (!dir) continue;
        for (const name of names) {
          for (const ext of exts) candidates.push(win32.join(dir, `${name}${ext}`));
        }
      }
    };
    if (target === 'antigravity') {
      candidates.push(win32.join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'));
      if (programFiles) candidates.push(win32.join(programFiles, 'Antigravity', 'Antigravity.exe'));
      if (programFilesX86) candidates.push(win32.join(programFilesX86, 'Antigravity', 'Antigravity.exe'));
      addWinPathLookups(WIN32_EXECUTABLES.antigravity);
    } else if (target === 'codex') {
      candidates.push(
        win32.join(localAppData, 'Programs', 'OpenAI', 'ChatGPT', 'ChatGPT.exe'),
        win32.join(localAppData, 'Programs', 'ChatGPT', 'ChatGPT.exe'),
        win32.join(localAppData, 'Programs', 'Codex', 'Codex.exe'),
      );
      if (programFiles) {
        candidates.push(
          win32.join(programFiles, 'OpenAI', 'ChatGPT', 'ChatGPT.exe'),
          win32.join(programFiles, 'ChatGPT', 'ChatGPT.exe'),
          win32.join(programFiles, 'Codex', 'Codex.exe'),
        );
      }
      if (programFilesX86) {
        candidates.push(
          win32.join(programFilesX86, 'OpenAI', 'ChatGPT', 'ChatGPT.exe'),
          win32.join(programFilesX86, 'ChatGPT', 'ChatGPT.exe'),
        );
      }
      addWinPathLookups(WIN32_EXECUTABLES.codex);
    } else if (target === 'dsh') {
      candidates.push(
        win32.join(localAppData, 'Programs', 'DSH Desktop', 'DSH Desktop.exe'),
        win32.join(localAppData, 'Programs', 'dsh-desktop', 'DSH Desktop.exe'),
      );
      if (programFiles) {
        candidates.push(
          win32.join(programFiles, 'DSH Desktop', 'DSH Desktop.exe'),
          win32.join(programFiles, 'dsh-desktop', 'DSH Desktop.exe'),
        );
      }
      if (programFilesX86) {
        candidates.push(win32.join(programFilesX86, 'DSH Desktop', 'DSH Desktop.exe'));
      }
      addWinPathLookups(WIN32_EXECUTABLES.dsh);
    }
  } else if (platform === 'linux') {
    const pathVar = env?.PATH || '';
    const xdgDataHome = env?.XDG_DATA_HOME || posix.join(resolvedHome, '.local', 'share');
    const xdgDataDirs = env?.XDG_DATA_DIRS || '';
    const names = LINUX_EXECUTABLES[target];
    const flatpakIds = LINUX_FLATPAK_IDS[target];
    for (const dir of pathVar.split(posix.delimiter).map(s => s.trim()).filter(Boolean)) {
      for (const name of names) candidates.push(posix.join(dir, name));
    }
    for (const name of names) {
      candidates.push(posix.join(resolvedHome, '.local', 'bin', name));
    }
    candidates.push(...LINUX_STANDARD_PATHS[target]);
    for (const appDir of LINUX_XDG_APP_DIRS[target]) {
      for (const name of names) candidates.push(posix.join(xdgDataHome, appDir, name));
    }
    for (const id of flatpakIds) {
      candidates.push(posix.join(xdgDataHome, 'flatpak', 'exports', 'bin', id));
    }
    for (const id of flatpakIds) {
      candidates.push(posix.join('/var/lib/flatpak/exports/bin', id));
    }
    for (const rawDir of xdgDataDirs.split(posix.delimiter).map(s => s.trim()).filter(Boolean)) {
      if (/(?:^|\/)flatpak\/exports\/share\/?$/.test(rawDir)) {
        const binDir = posix.join(posix.dirname(rawDir.replace(/\/+$/, '')), 'bin');
        for (const id of flatpakIds) candidates.push(posix.join(binDir, id));
      }
    }
  }

  const seen = new Set();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (safeExists(exists, candidate)) return { installed: true, appPath: candidate };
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

function detectRunningApp(target, platform, appPath) {
  if (platform !== process.platform || !['darwin', 'linux', 'win32'].includes(platform)) return null;
  try {
    const windows = platform === 'win32';
    const isInsiders = target === 'antigravity' && /antigravity\s*-\s*insiders\b/i.test(appPath ?? '');
    const names = isInsiders ? INSIDERS_PROCESS_NAMES : PROCESS_NAMES[target];
    const stdout = windows
      ? execFileSync('tasklist', ['/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 2000 })
      : execFileSync('ps', ['-axo', 'comm='], { encoding: 'utf8', timeout: 2000 });
    return stdout.split(/\r?\n/).some(line => {
      if (platform === 'darwin' && line.includes('/')) {
        const bundle = /\/([^/]+)\.app\/Contents\/MacOS\/[^/]+$/.exec(line.trim());
        return Boolean(bundle && names.includes(bundle[1].toLowerCase()));
      }
      const executable = windows ? /^"([^"]+)"/.exec(line)?.[1] : line.trim().split('/').pop();
      return Boolean(executable && names.includes(executable.replace(/\.exe$/i, '').toLowerCase()));
    });
  } catch {
    return null;
  }
}

function platformLabel(platform) {
  return PLATFORM_LABELS[platform] ?? platform;
}

function directLaunchCommand(target, platform, appPath, port) {
  const debugPort = port ?? desktopHost(target).defaultPort ?? 0;
  const effectivePath = appPath || DEFAULT_APP_PATH_EXAMPLES[platform]?.[target] || target;
  const flag = '--remote-debugging-port=' + debugPort;
  if (platform === 'darwin') {
    return `open -a ${shellQuote(effectivePath, false)} --args ${flag}`;
  }
  if (platform === 'win32') {
    return `& ${shellQuote(effectivePath, true)} ${flag}`;
  }
  return `${shellQuote(effectivePath, false)} ${flag}`;
}

function appPathFlagForLaunch(target, platform, appPath, explicitAppPath) {
  if (!appPath) return '';
  const win = platform === 'win32';
  const defaultDarwin = `/Applications/${DARWIN_BUNDLES[target]}.app`;
  const needsFlag = Boolean(explicitAppPath)
    || (platform === 'darwin' ? appPath !== defaultDarwin : target !== 'antigravity' || platform === 'linux');
  return needsFlag ? ' --app-path ' + shellQuote(appPath, win) : '';
}

function buildNodeFixHints(node, platform) {
  if (node.ok) return [];
  const commands = platform === 'darwin'
    ? ['brew install node@22', 'nvm install 22 && nvm use 22']
    : platform === 'win32'
      ? ['winget install OpenJS.NodeJS.LTS', 'nvm install 22 && nvm use 22']
      : ['nvm install 22 && nvm use 22'];
  return [{
    category: 'node',
    severity: 'error',
    title: `Node.js ${node.current} is below required >=${node.required}`,
    reason: `Upgrade Node.js to >=${node.required} on ${platformLabel(platform)} for full CLI and desktop adapter support.`,
    commands,
  }];
}

function buildHostFixHints({ host, platform, userDir, dirFlag, port, explicitAppPath, autostart, appRunning }) {
  const win = platform === 'win32';
  const hostInfo = desktopHost(host.target);
  const hostName = hostInfo.name;
  const osName = platformLabel(platform);
  const savedRecipeStatus = host.savedRecipe.valid
    ? 'valid'
    : (host.savedRecipe.error && isPermissionError(host.savedRecipe.error))
      ? 'unreadable'
      : (host.savedRecipe.exists || host.savedRecipe.error)
        ? 'invalid'
        : 'missing';
  const cdpStatus = host.cdp.status === 'ready'
    ? 'ready'
    : host.cdp.status === 'no-chat-window'
      ? 'no-chat-window'
      : appRunning === true
        ? 'running-without-cdp'
        : appRunning === false
          ? 'not-running'
          : 'unreachable';
  const autostartStatus = host.autostart
    ? (host.autostart.error ? 'error' : (host.autostart.running ? 'running' : 'stopped'))
    : (autostart?.error ? 'error' : 'not-installed');

  const portFileErrors = (host.portFiles || []).filter(f => f.error).map(f => `${f.path}: ${f.error}`);
  const diagnostics = {
    platform,
    appInstalled: host.installed,
    appRunning,
    savedRecipeStatus,
    cdpStatus,
    autostartStatus,
    ...(host.userDirError && { userDirError: host.userDirError }),
    ...(host.detectError && { detectError: host.detectError }),
    ...(portFileErrors.length && { portFileErrors }),
  };

  const hints = [];
  const appPathOpt = appPathFlagForLaunch(host.target, platform, host.appPath, explicitAppPath);
  const portOpt = port != null ? ' --port ' + port : '';
  const debugPort = port ?? hostInfo.defaultPort ?? 0;

  if (host.userDirError) {
    const isPerm = isPermissionError(host.userDirError);
    const isBroken = isBrokenSymlinkMessage(host.userDirError);
    const commands = isPerm
      ? (win
        ? [`icacls ${shellQuote(userDir, true)}`, `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`]
        : [`chmod u+rwX ${shellQuote(userDir, false)}`, `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`])
      : isBroken
        ? (win
          ? [`Remove-Item ${shellQuote(userDir, true)}`, `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`]
          : [`rm ${shellQuote(userDir, false)}`, `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`])
        : [`agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`];
    hints.push({
      category: isPerm ? 'permissions' : 'filesystem',
      severity: 'error',
      title: isPerm
        ? `User directory is not readable on ${osName}`
        : isBroken
          ? `User directory is a broken symlink on ${osName}`
          : `User directory path is invalid on ${osName}`,
      reason: host.userDirError,
      commands,
    });
  }

  if (host.detectError) {
    hints.push({
      category: 'install',
      severity: 'warn',
      title: `Failed to inspect ${hostName} installation path on ${osName}`,
      reason: host.detectError,
      commands: [
        `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`,
      ],
    });
  }

  if (portFileErrors.length) {
    hints.push({
      category: 'cdp',
      severity: 'warn',
      title: `Unable to read DevToolsActivePort path for ${hostName}`,
      reason: portFileErrors.join('; '),
      commands: [
        `agent-bubbles launch --target ${host.target}${appPathOpt}${portOpt}${dirFlag}`,
      ],
    });
  }

  if (host.target === 'antigravity' && host.markersOk === false) {
    const errors = (host.markers || []).filter(m => m.error).map(m => m.error).join('; ');
    hints.push({
      category: 'markers',
      severity: 'error',
      title: 'Antigravity codex-theme integration files need repair',
      reason: errors || 'Managed CSS/JS integration markers are damaged or unreadable.',
      commands: [
        'agent-bubbles backup' + dirFlag,
        'agent-bubbles uninstall-codex-theme' + dirFlag,
        'agent-bubbles install-codex-theme' + dirFlag,
      ],
    });
  }

  if (!host.installed) {
    const examplePath = DEFAULT_APP_PATH_EXAMPLES[platform]?.[host.target] ?? host.target;
    const commands = [
      `agent-bubbles launch --target ${host.target} --app-path ${shellQuote(examplePath, win)}${portOpt}${dirFlag}`,
      `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`,
    ];
    if (host.target === 'codex') {
      commands.push('agent-bubbles export-native --format codex --preset cyber-neon');
    }
    hints.push({
      category: 'install',
      severity: cdpStatus === 'ready' ? 'info' : 'warn',
      title: `${hostName} not detected in standard ${osName} locations`,
      reason: cdpStatus === 'ready'
        ? `${hostName} responded on CDP port ${host.cdp.port}, though its executable is outside default ${osName} paths.`
        : `Install ${hostName} or pass its executable with --app-path on ${osName}.`,
      commands,
    });
  }

  if (cdpStatus === 'ready') {
    const injectCmd = host.savedRecipe.valid
      ? `agent-bubbles inject --target ${host.target} --port ${host.cdp.port} --recipe ${shellQuote(host.savedRecipe.path, win)}`
      : `agent-bubbles inject --target ${host.target} --port ${host.cdp.port} --preset cyber-neon`;
    hints.push({
      category: 'cdp',
      severity: 'info',
      title: `${hostName} CDP is reachable on port ${host.cdp.port}`,
      reason: `Detected ${host.cdp.windowCount || 1} chat window(s); you can inject a theme immediately.`,
      commands: [injectCmd],
    });
  } else if (cdpStatus === 'no-chat-window') {
    hints.push({
      category: 'cdp',
      severity: 'warn',
      title: `${hostName} CDP is reachable on port ${host.cdp.port}, but no chat window is open`,
      reason: `Open a conversation window in ${hostName}, then run inject or launch to style it.`,
      commands: [
        `agent-bubbles inject --target ${host.target} --port ${host.cdp.port} --preset cyber-neon`,
        `agent-bubbles launch --target ${host.target} --port ${host.cdp.port}${dirFlag}`,
      ],
    });
  } else if (cdpStatus === 'running-without-cdp') {
    const commands = [];
    if (platform === 'darwin') {
      commands.push(`osascript -e 'quit app "${DARWIN_BUNDLES[host.target]}"'`);
    }
    commands.push(
      `agent-bubbles launch --target ${host.target}${appPathOpt}${portOpt}${dirFlag}`,
      directLaunchCommand(host.target, platform, host.appPath, debugPort),
    );
    hints.push({
      category: 'cdp',
      severity: 'warn',
      title: `${hostName} is running without remote debugging`,
      reason: `Electron's single-instance lock ignores --remote-debugging-port on a second launch. Save your work, quit ${hostName} completely, then relaunch with debugging enabled.`,
      commands,
    });
  } else if (cdpStatus === 'not-running' && host.installed) {
    hints.push({
      category: 'cdp',
      severity: 'info',
      title: `${hostName} is installed but not running`,
      reason: `Start ${hostName} with remote debugging enabled on ${osName} so Agent Bubbles can attach.`,
      commands: [
        `agent-bubbles launch --target ${host.target}${appPathOpt}${portOpt}${dirFlag}`,
        directLaunchCommand(host.target, platform, host.appPath, debugPort),
      ],
    });
  } else if (cdpStatus === 'unreachable' && host.installed) {
    const hasPortFile = host.portFiles.some(f => f.exists);
    hints.push({
      category: 'cdp',
      severity: 'warn',
      title: `${hostName} CDP endpoint is unreachable${hasPortFile ? ' (stale DevToolsActivePort found)' : ''}`,
      reason: hasPortFile
        ? `A DevToolsActivePort file exists, but ${hostName} did not answer on CDP. Quit any existing instance without debugging and relaunch.`
        : `${hostName} did not respond on a debugging port. Launch it with --remote-debugging-port on ${osName} (quit any non-debugging instance first).`,
      commands: [
        `agent-bubbles launch --target ${host.target}${appPathOpt}${portOpt}${dirFlag}`,
        directLaunchCommand(host.target, platform, host.appPath, debugPort),
      ],
    });
  }

  if (savedRecipeStatus === 'unreadable') {
    const commands = win
      ? [
          `icacls ${shellQuote(host.savedRecipe.path, true)}`,
          `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`,
        ]
      : [
          `chmod u+rw ${shellQuote(host.savedRecipe.path, false)}`,
          `chmod u+rwX ${shellQuote(userDir, false)}`,
          `agent-bubbles doctor --target ${host.target} --fix-hint${dirFlag}`,
        ];
    hints.push({
      category: 'permissions',
      severity: 'error',
      title: `Saved recipe for ${hostName} is unreadable`,
      reason: `${host.savedRecipe.path}: ${host.savedRecipe.error}`,
      commands,
    });
  } else if (savedRecipeStatus === 'invalid') {
    const broken = isBrokenSymlinkMessage(host.savedRecipe.error);
    hints.push({
      category: 'recipe',
      severity: 'warn',
      title: broken
        ? `Saved recipe for ${hostName} is a broken symlink`
        : `Saved recipe for ${hostName} is invalid`,
      reason: `${host.savedRecipe.path}: ${host.savedRecipe.error}`,
      commands: broken
        ? [
            win ? `Remove-Item ${shellQuote(host.savedRecipe.path, true)}` : `rm ${shellQuote(host.savedRecipe.path, false)}`,
            `agent-bubbles export-recipe --preset cyber-neon --out ${shellQuote(host.savedRecipe.path, win)}`,
          ]
        : [
            `agent-bubbles validate ${shellQuote(host.savedRecipe.path, win)} --strict`,
            `agent-bubbles export-recipe --preset cyber-neon --out ${shellQuote(host.savedRecipe.path, win)}`,
          ],
    });
  } else if (savedRecipeStatus === 'missing') {
    const commands = [
      `agent-bubbles export-recipe --preset cyber-neon --out ${shellQuote(host.savedRecipe.path, win)}`,
    ];
    if (host.installed) {
      commands.push(`agent-bubbles setup --target ${host.target} --preset cyber-neon --backup${dirFlag}`);
    }
    hints.push({
      category: 'recipe',
      severity: 'info',
      title: `No saved recipe for ${hostName}`,
      reason: `Save a theme recipe at ${host.savedRecipe.path} so launch, setup, and watchers restore it automatically.`,
      commands,
    });
  }

  if (host.target === 'antigravity' && host.codexThemeInstalled && !host.installedInFiles && host.markersOk !== false) {
    hints.push({
      category: 'markers',
      severity: 'info',
      title: 'Antigravity codex-theme directory is available for persistent file integration',
      reason: 'Install managed CSS/JS blocks into codex-theme to keep Agent Bubbles active without CDP.',
      commands: ['agent-bubbles install-codex-theme' + dirFlag],
    });
  }

  if (autostartStatus === 'stopped') {
    const restartCmd = platform === 'darwin'
      ? `launchctl kickstart -k "gui/$(id -u)/${AUTOSTART_IDS.macLabel}"`
      : platform === 'linux'
        ? `systemctl --user restart ${AUTOSTART_IDS.linuxUnit}`
        : `schtasks /Run /TN ${AUTOSTART_IDS.winTaskName}`;
    hints.push({
      category: 'autostart',
      severity: 'warn',
      title: `Autostart watcher is installed but stopped on ${osName}`,
      reason: `Service definition exists at ${host.autostart.servicePath}, but the background watcher is not active.`,
      commands: [
        restartCmd,
        `agent-bubbles install-autostart --target ${host.target}${appPathOpt}${dirFlag}`,
      ],
    });
  } else if (autostartStatus === 'error') {
    const autostartErr = host.autostart?.error ?? autostart?.error ?? 'Unknown autostart error.';
    const autostartPath = host.autostart?.servicePath || autostart?.servicePath || 'autostart service';
    hints.push({
      category: 'autostart',
      severity: 'warn',
      title: `Autostart configuration has an error on ${osName}`,
      reason: `${autostartPath}: ${autostartErr}`,
      commands: [`agent-bubbles install-autostart --target ${host.target}${appPathOpt}${dirFlag}`],
    });
  } else if (
    autostartStatus === 'not-installed'
    && host.installed
    && !(host.target === 'antigravity' && host.codexThemeInstalled && host.installedInFiles)
  ) {
    const serviceKind = platform === 'darwin'
      ? 'macOS LaunchAgent'
      : platform === 'win32'
        ? 'Windows Scheduled Task'
        : 'systemd user service';
    hints.push({
      category: 'autostart',
      severity: 'info',
      title: `Background autostart is not installed (${serviceKind})`,
      reason: `Install a ${serviceKind} watcher so ${hostName} stays themed across app restarts.`,
      commands: [`agent-bubbles install-autostart --target ${host.target}${appPathOpt}${dirFlag}`],
    });
  }

  return { diagnostics, fixHints: hints };
}

export async function runDoctor(options = {}) {
  const {
    target,
    port,
    portFile,
    userDir = defaultUserDir(),
    probe = probeHost,
    detectApp = detectInstalledApp,
    isRunning,
    platform,
    exists,
    env,
    appPath,
    fixHints,
    fixHint,
  } = options;
  if (target == null && (port != null || portFile != null)) throw new TypeError('--port and --port-file require --target.');
  if (port != null && portFile != null) throw new TypeError('Choose either --port or --port-file.');
  if (port != null) parsePort(port);

  const includeFixHints = Boolean(fixHints ?? fixHint);
  const node = nodeCheck(options.nodeVersion ?? process.versions.node);
  const hosts = [];
  const activePlatform = platform ?? process.platform;
  const dirFlag = options.userDir == null ? '' : ' --user-dir ' + shellQuote(userDir, activePlatform === 'win32');
  const installCommand = 'agent-bubbles install-codex-theme' + dirFlag;
  let autostart;
  try {
    autostart = await (options.inspectAutostart ?? inspectAutostart)({ ...options, userDir });
  } catch (error) {
    autostart = {
      installed: false,
      running: false,
      matchesUserDir: false,
      targets: [],
      servicePath: '',
      error: error?.message ?? String(error),
    };
  }
  const userDirInfo = inspectFsPath(userDir);
  const userDirError = !userDirInfo.ok
    ? userDirInfo.error
    : (userDirInfo.exists && userDirInfo.kind !== 'directory'
      ? `Expected a directory at ${userDir}`
      : null);
  const detectOpts = {
    ...(platform !== undefined && { platform }),
    ...(exists !== undefined && { exists }),
    ...(env !== undefined && { env }),
    ...(options.homeDir !== undefined && { homeDir: options.homeDir }),
    ...(target != null && appPath !== undefined && { appPath }),
  };
  for (const id of target == null ? ['antigravity', 'codex', 'dsh'] : [target]) {
    desktopHost(id);
    let savedRecipe;
    try {
      savedRecipe = inspectSavedRecipe(userDir, id);
    } catch (error) {
      savedRecipe = {
        path: posix.join(userDir, id === 'antigravity' ? 'agent-bubbles.recipe.json' : `agent-bubbles.${id}.recipe.json`),
        exists: false,
        valid: false,
        error: error?.message ?? String(error),
      };
    }
    if (!savedRecipe.valid && savedRecipe.path) {
      const recipePathInfo = inspectFsPath(savedRecipe.path);
      if (!recipePathInfo.ok) {
        savedRecipe = { ...savedRecipe, exists: recipePathInfo.exists, valid: false, error: recipePathInfo.error };
      } else if (userDirError && !savedRecipe.error) {
        savedRecipe = { ...savedRecipe, valid: false, error: userDirError };
      }
    }
    const candidates = new Set(getPortFileCandidates(id));
    if (portFile != null) candidates.add(portFile);
    const portFiles = [...candidates].map(path => {
      const info = inspectFsPath(path);
      if (!info.ok) return { path, exists: false, error: info.error };
      return { path, exists: info.exists };
    });
    let cdp;
    try {
      cdp = await probe({ target: id, port, portFile });
    } catch (error) {
      cdp = {
        target: id,
        reachable: false,
        port: port != null ? Number(port) : desktopHost(id).defaultPort,
        windowCount: 0,
        totalTargets: 0,
        status: 'unreachable',
        error: error?.message ?? String(error),
      };
    }
    let detected = { installed: false, appPath: null };
    let detectError = null;
    try {
      detected = await detectApp(id, detectOpts);
    } catch (error) {
      detectError = error?.message ?? String(error);
    }
    if (!detectError && !detected?.installed && target != null && typeof appPath === 'string' && appPath.trim() && exists === undefined) {
      const resolvedExplicit = activePlatform === 'win32' ? win32.resolve(appPath.trim()) : posix.resolve(appPath.trim());
      const appPathInfo = inspectFsPath(resolvedExplicit);
      if (!appPathInfo.ok) detectError = appPathInfo.error;
    }
    const host = {
      target: id,
      installed: Boolean(detected?.installed),
      appPath: detected?.appPath ?? null,
      savedRecipe,
      portFiles,
      cdp,
      status: 'not-connected',
      nextSteps: [],
      ...(userDirError && { userDirError }),
      ...(detectError && { detectError }),
    };
    if (autostart?.installed && autostart.matchesUserDir && Array.isArray(autostart.targets) && autostart.targets.includes(id)) {
      host.autostart = autostart;
    }
    if (id === 'antigravity') {
      try {
        host.codexThemeInstalled = codexThemeInstalled(userDir);
      } catch (error) {
        host.codexThemeInstalled = false;
        if (!host.userDirError) host.userDirError = error?.message ?? String(error);
      }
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
    if (host.savedRecipe.error) {
      const win = activePlatform === 'win32';
      if (isPermissionError(host.savedRecipe.error)) {
        host.nextSteps.push(`Fix file permissions on ${host.savedRecipe.path}, then re-run agent-bubbles doctor --target ${id}${dirFlag}.`);
      } else if (isBrokenSymlinkMessage(host.savedRecipe.error)) {
        host.nextSteps.push(`Remove broken symlink ${host.savedRecipe.path} and regenerate it with agent-bubbles export-recipe --preset cyber-neon --out ${shellQuote(host.savedRecipe.path, win)}.`);
      } else {
        host.nextSteps.push(`Repair or replace ${host.savedRecipe.path} (run agent-bubbles validate ${shellQuote(host.savedRecipe.path, win)} --strict).`);
      }
    }
    if (includeFixHints) {
      let appRunning = null;
      if (typeof isRunning === 'function') {
        try {
          const result = await isRunning(id, activePlatform, host.appPath);
          appRunning = typeof result === 'boolean' ? result : null;
        } catch {
          appRunning = null;
        }
      } else if (cdp.status === 'ready' || cdp.status === 'no-chat-window') {
        appRunning = true;
      } else {
        appRunning = detectRunningApp(id, activePlatform, host.appPath);
      }
      const { diagnostics, fixHints: hostFixHints } = buildHostFixHints({
        host,
        platform: activePlatform,
        userDir,
        dirFlag,
        port,
        explicitAppPath: target != null && appPath != null && appPath !== '',
        autostart,
        appRunning,
      });
      host.diagnostics = diagnostics;
      host.fixHints = hostFixHints;
    }
    hosts.push(host);
  }
  const report = { ok: node.ok && hosts.every(host => host.status !== 'corrupt'), node, hosts };
  if (includeFixHints) {
    report.platform = activePlatform;
    report.fixHints = buildNodeFixHints(node, activePlatform);
  }
  return report;
}

export function formatDoctorReport(report, options = {}) {
  const { node, hosts, platform, fixHints: globalHints } = report;
  const showFixHints = Boolean(
    options.fixHints
    ?? options.fixHint
    ?? (Array.isArray(globalHints) || hosts.some(host => Array.isArray(host.fixHints))),
  );
  const lines = [`${node.ok ? '✔' : '!'} Node ${node.current} (requires >=${node.required})`];
  if (showFixHints && Array.isArray(globalHints) && globalHints.length) {
    lines.push(`  Fix hints (${platformLabel(platform ?? process.platform)}):`);
    for (const hint of globalHints) {
      lines.push(`    • [${hint.category}] ${hint.title}`);
      lines.push(`      ${hint.reason}`);
      for (const cmd of hint.commands) lines.push(`      ${cmd}`);
    }
  }
  for (const host of hosts) {
    const icon = host.status === 'ready' ? '✔' : host.status === 'corrupt' ? '!' : '·';
    lines.push(`${icon} ${desktopHost(host.target).name} — ${host.status}`);
    if (typeof host.installed === 'boolean') {
      lines.push('  App: ' + (host.installed ? `detected (${host.appPath})` : 'not detected'));
    }
    if (host.detectError) lines.push('  ! App detection: ' + host.detectError);
    if (host.userDirError) lines.push('  ! User directory: ' + host.userDirError);
    if (host.autostart) {
      if (host.autostart.error) {
        lines.push(`  ! Autostart error${host.autostart.servicePath ? ' (' + host.autostart.servicePath + ')' : ''}: ${host.autostart.error}`);
      } else {
        lines.push('  Autostart ' + (host.autostart.running ? 'running' : 'installed, stopped') + ' (' + host.autostart.servicePath + ')');
      }
    }
    for (const file of host.portFiles || []) if (file.error) lines.push('  ! Port file ' + file.path + ': ' + file.error);
    for (const file of host.markers || []) if (file.error) lines.push('  ! ' + file.error);
    if (host.savedRecipe?.error) lines.push('  ! ' + host.savedRecipe.path + ': ' + host.savedRecipe.error);
    for (const step of host.nextSteps || []) lines.push('  ' + step);
    if (showFixHints && Array.isArray(host.fixHints) && host.fixHints.length) {
      const osName = platformLabel(host.diagnostics?.platform ?? platform ?? process.platform);
      lines.push(`  Fix hints (${osName}):`);
      for (const hint of host.fixHints) {
        lines.push(`    • [${hint.category}] ${hint.title}`);
        lines.push(`      ${hint.reason}`);
        for (const cmd of hint.commands || []) lines.push(`      ${cmd}`);
      }
    }
  }
  return lines.join('\n');
}

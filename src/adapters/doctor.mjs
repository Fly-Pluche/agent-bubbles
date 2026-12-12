import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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

const LINUX_STANDARD_PATHS = Object.freeze({
  antigravity: ['/opt/Antigravity/antigravity', '/usr/share/antigravity/antigravity', '/usr/bin/antigravity'],
  codex: ['/opt/ChatGPT/chatgpt', '/opt/codex-desktop/codex-desktop'],
  dsh: ['/opt/DSH Desktop/dsh-desktop', '/opt/dsh-desktop/dsh-desktop'],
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

function buildHostFixHints({ host, platform, dirFlag, port, explicitAppPath, autostart, appRunning }) {
  const win = platform === 'win32';
  const hostInfo = desktopHost(host.target);
  const hostName = hostInfo.name;
  const osName = platformLabel(platform);
  const savedRecipeStatus = host.savedRecipe.valid ? 'valid' : (host.savedRecipe.exists ? 'invalid' : 'missing');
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
    ? (host.autostart.running ? 'running' : 'stopped')
    : (autostart?.installed && autostart?.error ? 'error' : 'not-installed');

  const diagnostics = {
    platform,
    appInstalled: host.installed,
    appRunning,
    savedRecipeStatus,
    cdpStatus,
    autostartStatus,
  };

  const hints = [];
  const appPathOpt = appPathFlagForLaunch(host.target, platform, host.appPath, explicitAppPath);
  const portOpt = port != null ? ' --port ' + port : '';
  const debugPort = port ?? hostInfo.defaultPort ?? 0;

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

  if (savedRecipeStatus === 'invalid') {
    hints.push({
      category: 'recipe',
      severity: 'warn',
      title: `Saved recipe for ${hostName} is invalid`,
      reason: `${host.savedRecipe.path}: ${host.savedRecipe.error}`,
      commands: [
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
    hints.push({
      category: 'autostart',
      severity: 'warn',
      title: `Autostart configuration has an error on ${osName}`,
      reason: `${autostart.servicePath}: ${autostart.error}`,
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
    if (includeFixHints) {
      let appRunning = null;
      if (typeof isRunning === 'function') {
        const result = await isRunning(id, activePlatform, host.appPath);
        appRunning = typeof result === 'boolean' ? result : null;
      } else if (cdp.status === 'ready' || cdp.status === 'no-chat-window') {
        appRunning = true;
      } else {
        appRunning = detectRunningApp(id, activePlatform, host.appPath);
      }
      const { diagnostics, fixHints: hostFixHints } = buildHostFixHints({
        host,
        platform: activePlatform,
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
    if (host.autostart) lines.push('  Autostart ' + (host.autostart.running ? 'running' : 'installed, stopped') + ' (' + host.autostart.servicePath + ')');
    for (const file of host.markers || []) if (file.error) lines.push('  ! ' + file.error);
    if (host.savedRecipe.error) lines.push('  ! ' + host.savedRecipe.path + ': ' + host.savedRecipe.error);
    for (const step of host.nextSteps) lines.push('  ' + step);
    if (showFixHints && Array.isArray(host.fixHints) && host.fixHints.length) {
      const osName = platformLabel(host.diagnostics?.platform ?? platform ?? process.platform);
      lines.push(`  Fix hints (${osName}):`);
      for (const hint of host.fixHints) {
        lines.push(`    • [${hint.category}] ${hint.title}`);
        lines.push(`      ${hint.reason}`);
        for (const cmd of hint.commands) lines.push(`      ${cmd}`);
      }
    }
  }
  return lines.join('\n');
}

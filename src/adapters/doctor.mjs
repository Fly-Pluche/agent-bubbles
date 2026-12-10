import { existsSync } from 'node:fs';
import { shellQuote } from '../core/cli-flags.mjs';
import { inspectIntegrationFile } from './antigravity/codex-theme.mjs';
import { inspectAutostart } from './autostart.mjs';
import { getPortFileCandidates, parsePort, probeHost } from './cdp.mjs';
import { codexThemeInstalled, defaultUserDir, desktopHost, inspectSavedRecipe } from './desktop-files.mjs';

function nodeCheck(current) {
  const version = /^v?(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?(?:\+[\w.-]+)?$/.exec(current);
  const [major, minor, patch] = version ? version.slice(1, 4).map(Number) : [];
  const stableMinimum = major === 22 && minor === 13 && (patch > 0 || !version[4]);
  const ok = major > 22 || (major === 22 && minor > 13) || stableMinimum;
  return { ok, current, required: '22.13.0' };
}

export async function runDoctor(options = {}) {
  const { target, port, portFile, userDir = defaultUserDir(), probe = probeHost } = options;
  if (target == null && (port != null || portFile != null)) throw new TypeError('--port and --port-file require --target.');
  if (port != null && portFile != null) throw new TypeError('Choose either --port or --port-file.');
  if (port != null) parsePort(port);

  const node = nodeCheck(options.nodeVersion ?? process.versions.node);
  const hosts = [];
  const dirFlag = options.userDir == null ? '' : ' --user-dir ' + shellQuote(userDir, process.platform === 'win32');
  const installCommand = 'agent-bubbles install-codex-theme' + dirFlag;
  const autostart = await (options.inspectAutostart ?? inspectAutostart)({ ...options, userDir });
  for (const id of target == null ? ['antigravity', 'codex', 'dsh'] : [target]) {
    desktopHost(id);
    const savedRecipe = inspectSavedRecipe(userDir, id);
    const candidates = new Set(getPortFileCandidates(id));
    if (portFile != null) candidates.add(portFile);
    const portFiles = [...candidates].map(path => ({ path, exists: existsSync(path) }));
    const cdp = await probe({ target: id, port, portFile });
    const host = { target: id, savedRecipe, portFiles, cdp, status: 'not-connected', nextSteps: [] };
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
    if (host.autostart) lines.push('  Autostart ' + (host.autostart.running ? 'running' : 'installed, stopped') + ' (' + host.autostart.servicePath + ')');
    for (const file of host.markers || []) if (file.error) lines.push('  ! ' + file.error);
    if (host.savedRecipe.error) lines.push('  ! ' + host.savedRecipe.path + ': ' + host.savedRecipe.error);
    for (const step of host.nextSteps) lines.push('  ' + step);
  }
  return lines.join('\n');
}

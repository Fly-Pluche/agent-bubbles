import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { getCodexThemeIntegrationPayload } from './codex-theme.mjs';

export function getDefaultPortFile() {
  let base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  if (process.platform === 'darwin') base = join(homedir(), 'Library', 'Application Support');
  if (process.platform === 'win32') base = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  return join(base, 'Antigravity', 'DevToolsActivePort');
}

const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isWorkbenchCandidate(target) {
  if (!target?.webSocketDebuggerUrl || /Launchpad/i.test(target.title)) return false;
  const url = URL.parse(target.url);
  if (!url) return false;
  if (url.protocol === 'plugin:' && url.hostname.startsWith('swarm--')) return ['page', 'iframe'].includes(target.type);
  if (target.type !== 'page') return false;
  return url.protocol === 'vscode-file:' || (['http:', 'https:'].includes(url.protocol) && loopback.has(url.hostname));
}

function evaluate(endpoint, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(endpoint);
    let settled = false;
    const timer = setTimeout(() => finish(new Error('Antigravity did not answer within 5 seconds.')), 5000);
    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ws.readyState !== WebSocket.CLOSED) ws.close();
      if (err) reject(err);
      else resolve(value);
    }
    ws.onclose = () => finish(new Error('Antigravity closed its debugging connection.'));
    ws.onerror = () => finish(new Error('Could not connect to the Antigravity window.'));
    ws.onopen = () => {
      try {
        ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
      } catch (error) { finish(error); }
    };
    ws.onmessage = event => {
      try {
        const reply = JSON.parse(event.data);
        if (reply.id !== 1) return;
        const failure = reply.error?.message || reply.result?.exceptionDetails?.exception?.description || reply.result?.exceptionDetails?.text;
        if (failure) throw new Error(failure);
        finish(null, reply.result?.result?.value);
      } catch (err) {
        finish(err);
      }
    };
  });
}

function themeExpression(payload) {
  // Confirm the live document again inside the same evaluation that modifies it.
  const hostCheck = `
    const owned = window.__AGENT_BUBBLES_STANDALONE__;
    const local = ['http:', 'https:'].includes(location.protocol)
      && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const desktop = location.protocol === 'vscode-file:';
    const swarm = location.protocol === 'plugin:' && location.hostname.startsWith('swarm--');
    if (!local && !desktop && !swarm) return false;
    const host = desktop && /antigravity/i.test(location.pathname) || swarm
      || window.__APP_CONFIG__?.productName?.toLowerCase() === 'antigravity'
      || document.querySelector('body[data-agy-theme], body[data-newux-theme], [id="antigravity.agentSidePanelInputBox"]');
    if (!host && !owned) return false;
    const styleId = 'agent-bubbles-style';
  `;
  if (!payload) return `(() => {
    ${hostCheck}
    if (!owned) return false;
    const hadHandle = Boolean(owned.handle && owned.handle === window.__AGENT_BUBBLES__);
    const hadStyle = Boolean(owned.style?.isConnected);
    if (hadHandle) owned.handle.destroy();
    owned.style?.remove();
    delete window.__AGENT_BUBBLES_STANDALONE__;
    return hadHandle || hadStyle;
  })()`;
  return `(() => {
    ${hostCheck}
    if ((window.__AGENT_BUBBLES__ && window.__AGENT_BUBBLES__ !== owned?.handle)
        || (document.getElementById(styleId) && document.getElementById(styleId) !== owned?.style)) {
      throw new Error('An existing Agent Bubbles integration already owns this window.');
    }
    const style = owned?.style ?? document.createElement('style');
    style.id = styleId;
    style.textContent = ${JSON.stringify(payload.css)};
    document.head.append(style);
    try {
      ${payload.js}
      window.__AGENT_BUBBLES_STANDALONE__ = { style, handle: window.__AGENT_BUBBLES__ };
    } catch (error) {
      style.remove();
      throw error;
    }
    return true;
  })()`;
}

export async function injectIntoAntigravity(options = {}) {
  const portFile = options.portFile ?? getDefaultPortFile();
  let port, targets;
  try {
    const firstLine = (await readFile(portFile, 'utf8')).split(/\r?\n/, 1)[0].trim();
    port = Number(firstLine);
    if (!/^\d+$/.test(firstLine) || port < 1 || port > 65535) throw new Error('Invalid debugging port');
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
      redirect: 'error', signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    targets = await response.json();
    if (!Array.isArray(targets)) throw new Error('Invalid debugging target list');
  } catch (err) {
    throw new Error(`Cannot reach Antigravity using ${portFile}. Start Antigravity with --remote-debugging-port=0. (${err.message})`, { cause: err });
  }
  const expression = themeExpression(options.clean ? null : getCodexThemeIntegrationPayload(options));
  const updated = [];
  const skipped = [];
  const failed = [];
  for (const target of targets) {
    if (!isWorkbenchCandidate(target)) {
      if (target?.id) skipped.push(target.id);
      continue;
    }
    const endpoint = URL.parse(target.webSocketDebuggerUrl);
    if (endpoint?.protocol !== 'ws:' || !loopback.has(endpoint.hostname) || Number(endpoint.port || 80) !== port
        || endpoint.username || endpoint.password || !endpoint.pathname.startsWith('/devtools/page/')) {
      skipped.push(target.id);
      continue;
    }
    try {
      const changed = await evaluate(endpoint, expression);
      if (changed) updated.push(target.id);
      else skipped.push(target.id);
    } catch (error) {
      failed.push({ id: target.id, error: error.message });
    }
  }
  return { targets: updated, clean: Boolean(options.clean), updated, skipped, failed };
}

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { compileRuntimeScript, compileThemeCss } from '../core/compile.mjs';
import { getHost } from './hosts.mjs';

export function getPortFileCandidates(target = 'antigravity') {
  let base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  if (process.platform === 'darwin') base = join(homedir(), 'Library', 'Application Support');
  if (process.platform === 'win32') base = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  return getHost(target).profileNames.map(name => join(base, name, 'DevToolsActivePort'));
}

export function getDefaultPortFile(target = 'antigravity') {
  return getPortFileCandidates(target)[0];
}

function parsePort(value) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(value) || +value < 1 || +value > 65535) {
    throw new TypeError('Invalid debugging port (expected 1–65535)');
  }
  return Number(value);
}

async function portFromFile(file) {
  return parsePort((await readFile(file, 'utf8')).split(/\r?\n/, 1)[0].trim());
}

async function listTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const targets = await response.json();
  if (!Array.isArray(targets)) throw new Error('Invalid debugging target list');
  return { port, targets };
}

async function discover(host, options) {
  if (options.port != null && options.portFile != null) throw new TypeError('Choose either --port or --port-file.');
  const automatic = options.port == null && options.portFile == null;
  let sources;
  if (options.port != null) sources = [{ port: options.port }];
  else if (options.portFile != null) sources = [{ file: options.portFile }];
  else {
    sources = getPortFileCandidates(host.id).map(file => ({ file }));
    if (host.defaultPort) sources.push({ port: host.defaultPort });
  }
  const errors = [];
  const tried = new Set();
  let firstReachable;
  for (const { file, port } of sources) {
    try {
      const candidate = file !== undefined ? await portFromFile(file) : parsePort(port);
      if (tried.has(candidate)) continue;
      tried.add(candidate);
      const result = await listTargets(candidate);
      if (!automatic || result.targets.some(page => pageEndpoint(page, host, candidate))) return result;
      // Electron can leave a port file behind; its port may now belong to another browser.
      firstReachable ??= result;
    } catch (error) {
      errors.push(`${file ?? port}: ${error.message}`);
    }
  }
  if (firstReachable) return firstReachable;
  throw new Error(`Cannot reach ${host.name} using ${errors.join(', ')}. Start ${host.name} with --remote-debugging-port=${host.defaultPort ?? 0}.`);
}

function evaluate(endpoint, expression, hostName) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(endpoint);
    let settled = false;
    const timer = setTimeout(() => finish(new Error(`${hostName} did not answer within 5 seconds.`)), 5000);
    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ws.readyState !== WebSocket.CLOSED) ws.close();
      if (err) reject(err);
      else resolve(value);
    }
    ws.onclose = () => finish(new Error(`${hostName} closed its debugging connection.`));
    ws.onerror = () => finish(new Error(`Could not connect to the ${hostName} window.`));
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

function themeExpression(host, payload, type) {
  const hostCheck = `
    if (!(${host.matchesUrl})(location, ${JSON.stringify(type)}, globalThis.document?.title)) return false;
    const target = ${JSON.stringify(host.id)};
    const owned = window.__AGENT_BUBBLES_STANDALONE__;
    if (owned && (owned.target ?? 'antigravity') !== target) return false;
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
    if (!(${host.matchesDocument})() && !(owned && target === 'antigravity')) return false;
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
      window.__AGENT_BUBBLES_STANDALONE__ = { style, handle: window.__AGENT_BUBBLES__, target };
    } catch (error) {
      style.remove();
      throw error;
    }
    return true;
  })()`;
}

const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);

function pageEndpoint(page, host, port) {
  const url = URL.parse(page?.url);
  if (!url || !host.matchesUrl(url, page.type, page.title)) return null;
  const endpoint = URL.parse(page.webSocketDebuggerUrl);
  if (endpoint?.protocol !== 'ws:' || !loopback.has(endpoint.hostname) || Number(endpoint.port || 80) !== port
      || endpoint.username || endpoint.password || !endpoint.pathname.startsWith('/devtools/page/')) return null;
  return endpoint;
}

export async function injectIntoHost(options = {}) {
  const host = getHost(options.target ?? 'antigravity');
  if (!host.matchesUrl) throw new TypeError(`CDP injection requires a desktop target, received ${host.id}.`);
  const { port, targets } = await discover(host, options);
  const settings = { ...options, target: host.id };
  const payload = options.clean ? null : { css: compileThemeCss(settings), js: compileRuntimeScript(settings) };
  const expressions = new Map();
  const updated = [];
  const skipped = [];
  const failed = [];
  for (const page of targets) {
    const endpoint = pageEndpoint(page, host, port);
    if (!endpoint) {
      if (page?.id) skipped.push(page.id);
      continue;
    }
    try {
      if (!expressions.has(page.type)) expressions.set(page.type, themeExpression(host, payload, page.type));
      const changed = await evaluate(endpoint, expressions.get(page.type), host.name);
      if (changed) updated.push(page.id);
      else skipped.push(page.id);
    } catch (error) {
      failed.push({ id: page.id, error: error.message });
    }
  }
  return { targets: updated, clean: Boolean(options.clean), updated, skipped, failed };
}

export const injectIntoAntigravity = (options = {}) => injectIntoHost({ ...options, target: 'antigravity' });
export const injectIntoCodex = (options = {}) => injectIntoHost({ ...options, target: 'codex' });
export const injectIntoDsh = (options = {}) => injectIntoHost({ ...options, target: 'dsh' });

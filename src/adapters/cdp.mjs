import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { compileRuntimeScript, compileThemeCss } from '../core/compile.mjs';
import { getHost } from './hosts.mjs';

export function getPortFileCandidates(target = 'antigravity', appPath) {
  let base = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  if (process.platform === 'darwin') base = join(homedir(), 'Library', 'Application Support');
  if (process.platform === 'win32') base = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  const profiles = target === 'antigravity' && /antigravity\s*-\s*insiders\b/i.test(appPath ?? '')
    ? ['Antigravity - Insiders', 'antigravity-insiders'] : getHost(target).profileNames;
  return profiles.map(name => join(base, name, 'DevToolsActivePort'));
}

export function getDefaultPortFile(target = 'antigravity') {
  return getPortFileCandidates(target)[0];
}

export function parsePort(value) {
  if (!['number', 'string'].includes(typeof value) || !/^\d+$/.test(value) || +value < 1 || +value > 65535) {
    throw new TypeError('Invalid debugging port (expected 1–65535)');
  }
  return Number(value);
}

async function portFromFile(file) {
  return parsePort((await readFile(file, 'utf8')).split(/\r?\n/, 1)[0].trim());
}

async function listTargets(port, signal = AbortSignal.timeout(5000)) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    redirect: 'error', signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const targets = await response.json();
  if (!Array.isArray(targets)) throw new Error('Invalid debugging target list');
  return { port, targets };
}

async function discover(host, options, signal) {
  if (options.port != null && options.portFile != null) throw new TypeError('Choose either --port or --port-file.');
  const automatic = options.port == null && options.portFile == null;
  let sources;
  if (options.port != null) sources = [{ port: options.port }];
  else if (options.portFile != null) sources = [{ file: options.portFile }];
  else {
    sources = getPortFileCandidates(host.id, options.appPath).map(file => ({ file }));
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
      const result = await listTargets(candidate, signal);
      if (!automatic || result.targets.some(page => pageEndpoint(page, host, candidate))) return result;
      // Electron can leave a port file behind; its port may now belong to another browser.
      firstReachable ??= result;
    } catch (error) {
      options.signal?.throwIfAborted();
      errors.push(`${file ?? port}: ${error.message}`);
    }
  }
  if (firstReachable) return firstReachable;
  const error = new Error(`Cannot reach ${host.name} using ${errors.join(', ')}. Start ${host.name} with --remote-debugging-port=${host.defaultPort ?? 0}.`);
  error.code = 'HOST_UNREACHABLE';
  throw error;
}

function evaluate(endpoint, expression, hostName, signal, probe = false) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const ws = new WebSocket(endpoint);
    const abort = () => finish(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    let settled = false;
    const timer = setTimeout(() => finish(new Error(`${hostName} did not answer within 5 seconds.`)), 5000);
    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (ws.readyState !== WebSocket.CLOSED) ws.close();
      if (err) reject(err);
      else resolve(value);
    }
    ws.onclose = () => finish(new Error(`${hostName} closed its debugging connection.`));
    ws.onerror = () => finish(new Error(`Could not connect to the ${hostName} window.`));
    ws.onopen = () => {
      try {
        if (settled) return;
        signal?.throwIfAborted();
        // A dispatched mutation must settle before stop can clean this window.
        if (!probe) signal?.removeEventListener('abort', abort);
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

function themeExpression(host, payload, type, digest, probe = false, deferToHostIntegration = false) {
  const hostCheck = `
    if (!(${host.matchesUrl})(location, ${JSON.stringify(type)}, globalThis.document?.title)) return false;
    const target = ${JSON.stringify(host.id)};
    const owned = window.__AGENT_BUBBLES_STANDALONE__;
    if (owned && (owned.target ?? 'antigravity') !== target) return false;
    const styleId = 'agent-bubbles-style';
  `;
  if (!payload && !probe) return `(() => {
    ${hostCheck}
    if (!owned) return false;
    const hadHandle = Boolean(owned.handle && owned.handle === window.__AGENT_BUBBLES__);
    const hadStyle = Boolean(owned.style?.isConnected);
    if (hadHandle) owned.handle.destroy();
    owned.style?.remove();
    delete window.__AGENT_BUBBLES_STANDALONE__;
    return hadHandle || hadStyle;
  })()`;
  const legacyOwner = digest ? '' : " && !(owned && target === 'antigravity')";
  const currentCheck = digest ? `if (owned && owned.digest === ${JSON.stringify(digest)} && owned.style?.isConnected &&
      owned.handle && owned.handle === window.__AGENT_BUBBLES__) return 'unchanged';` : '';
  const hostOwner = deferToHostIntegration ? `
      if (window.__AGENT_BUBBLES__ && window.__AGENT_BUBBLES__ !== owned?.handle &&
          (document.getElementById('ag-user-custom-style') || window.__AG_CODEX_CTX__)) {
        if (owned) {
          if (owned.style?.isConnected) owned.style.remove();
          delete window.__AGENT_BUBBLES_STANDALONE__;
        }
        return 'host-managed';
      }` : '';
  const verified = `
    ${hostCheck}
    if (!(${host.matchesDocument})()${legacyOwner}) return false;
    ${currentCheck}
    if ((window.__AGENT_BUBBLES__ && window.__AGENT_BUBBLES__ !== owned?.handle)
        || (document.getElementById(styleId) && document.getElementById(styleId) !== owned?.style)) {${hostOwner}
      throw new Error('An existing Agent Bubbles integration already owns this window.');
    }`;
  if (probe) return `(() => { ${verified} return 'stale'; })()`;
  return `(() => {
    ${verified}
    const style = owned?.style ?? document.createElement('style');
    style.id = styleId;
    style.textContent = ${JSON.stringify(payload.css)};
    document.head.append(style);
    try {
      ${digest ? 'const zen = owned?.handle?.isZen?.();' : ''}
      ${payload.js}
      ${digest ? 'if (zen) window.__AGENT_BUBBLES__.setZen(true);' : ''}
      window.__AGENT_BUBBLES_STANDALONE__ = { style, handle: window.__AGENT_BUBBLES__, target${digest ? ', digest: ' + JSON.stringify(digest) : ''} };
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

export async function probeHost(options = {}) {
  const host = getHost(options.target ?? 'antigravity');
  if (!host.matchesUrl) throw new TypeError('Choose a desktop host to probe.');
  try {
    const { port, targets } = await discover(host, options, AbortSignal.timeout(1200));
    const windowCount = targets.filter(page => pageEndpoint(page, host, port)).length;
    return { target: host.id, reachable: true, port, windowCount, totalTargets: targets.length,
      status: windowCount ? 'ready' : 'no-chat-window', error: null };
  } catch (error) {
    return { target: host.id, reachable: false, port: options.port == null ? host.defaultPort : Number(options.port),
      windowCount: 0, totalTargets: 0, status: 'unreachable', error: error.message };
  }
}

export async function injectIntoHost(options = {}) {
  const host = getHost(options.target ?? 'antigravity');
  if (!host.matchesUrl) throw new TypeError(`CDP injection requires a desktop target, received ${host.id}.`);
  const { signal, deferToHostIntegration = false } = options;
  const digest = options.clean ? undefined : options.watchDigest;
  if (digest !== undefined && (typeof digest !== 'string' || !digest.length)) {
    throw new TypeError('watchDigest must be a non-empty string.');
  }
  const { port, targets } = await discover(host, options, signal && AbortSignal.any([signal, AbortSignal.timeout(5000)]));
  const settings = { ...options, target: host.id };
  const compile = () => ({ css: compileThemeCss(settings), js: compileRuntimeScript(settings) });
  // Ordinary injection keeps its eager validation. Watch compiles only on a stale page.
  const probeFirst = !options.clean && (digest || deferToHostIntegration);
  let payload = options.clean || probeFirst ? null : compile();
  const unchanged = [];
  const hostManaged = [];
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
      if (probeFirst) {
        const probe = themeExpression(host, null, page.type, digest, true, deferToHostIntegration);
        const state = await evaluate(endpoint, probe, host.name, signal, !deferToHostIntegration);
        signal?.throwIfAborted();
        if (state !== 'stale') {
          if (deferToHostIntegration && state === 'host-managed') {
            hostManaged.push(page.id);
            unchanged.push(page.id);
          } else (state === 'unchanged' ? unchanged : skipped).push(page.id);
          continue;
        }
        payload ??= compile();
      }
      if (!expressions.has(page.type)) {
        expressions.set(page.type, themeExpression(host, payload, page.type, digest, false, deferToHostIntegration));
      }
      const changed = await evaluate(endpoint, expressions.get(page.type), host.name, signal);
      if (deferToHostIntegration && changed === 'host-managed') {
        hostManaged.push(page.id);
        unchanged.push(page.id);
      } else if (changed === 'unchanged') unchanged.push(page.id);
      else if (changed) updated.push(page.id);
      else skipped.push(page.id);
    } catch (error) {
      signal?.throwIfAborted();
      failed.push({ id: page.id, error: error.message });
    }
  }
  return { port, targets: updated, clean: Boolean(options.clean), updated,
    ...((digest || deferToHostIntegration) && { unchanged }), ...(deferToHostIntegration && { hostManaged }), skipped, failed };
}

export const injectIntoAntigravity = (options = {}) => injectIntoHost({ ...options, target: 'antigravity' });
export const injectIntoCodex = (options = {}) => injectIntoHost({ ...options, target: 'codex' });
export const injectIntoDsh = (options = {}) => injectIntoHost({ ...options, target: 'dsh' });

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

function detectBrowser() {
  if (process.env.SKIP_BROWSER_TESTS === '1') return undefined;
  const paths = [
    process.env.CHROME_BINARY,
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Microsoft/Edge/Application/msedge.exe'),
    process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Microsoft/Edge/Application/msedge.exe'),
  ];
  return paths.find(path => path && existsSync(path));
}

export const browser = detectBrowser();
export const browserRequired = { skip: !browser && 'Set CHROME_BINARY to run the Chromium integration test.' };

// Chromium's crash reporter and platform caches can live outside --user-data-dir.
// On macOS, overriding HOME/CFFIXED_USER_HOME hides ~/Library/Keychains/login.keychain-db
// and causes Edge's native Security.framework calls to pop up "Keychain Not Found" alerts.
// On Windows, overriding USERPROFILE/APPDATA/LOCALAPPDATA breaks Chrome DPAPI/Crashpad startup
// while --user-data-dir and --disk-cache-dir already isolate the test profile cleanly.
function browserEnv(directory) {
  if (process.platform === 'darwin' || process.platform === 'win32') {
    return {
      ...process.env,
      XDG_CONFIG_HOME: directory, XDG_CACHE_HOME: directory, XDG_DATA_HOME: directory,
    };
  }
  return {
    ...process.env,
    HOME: directory, CFFIXED_USER_HOME: directory, USERPROFILE: directory,
    APPDATA: directory, LOCALAPPDATA: directory,
    XDG_CONFIG_HOME: directory, XDG_CACHE_HOME: directory, XDG_DATA_HOME: directory,
  };
}

// Each test owns a loopback endpoint, an ephemeral profile and the browser process.
export async function openTestPage(t, url, { monitor = false } = {}) {
  const startUrl = monitor ? 'about:blank' : url;
  const dir = await mkdtemp(join(tmpdir(), 'ab-renderer-'));
  const profile = join(dir, 'profile');
  const cache = join(dir, 'cache');
  await mkdir(profile, { recursive: true });
  await mkdir(cache, { recursive: true });
  const flags = url.startsWith('file:') ? ['--allow-file-access-from-files'] : [];
  const child = spawn(browser, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--disable-background-networking', '--disable-component-update', '--no-default-browser-check',
    '--disable-crash-reporter', '--disable-sync', '--disable-extensions', '--password-store=basic', '--use-mock-keychain',
    '--remote-allow-origins=*',
    '--user-data-dir=' + profile, '--disk-cache-dir=' + cache, '--remote-debugging-port=0', ...flags, startUrl], {
    env: browserEnv(dir), stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
  });
  let stderr = '';
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', chunk => {
    if (stderr.length < 4096) stderr += chunk;
  });
  const exited = once(child, 'exit');
  let ws;
  t.after(async () => {
    ws?.close();
    child.stderr?.destroy();
    if (child.exitCode === null && !child.signalCode) child.kill();
    const timeout = setTimeout(() => {
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
    }, 4000).unref();
    try {
      if (child.exitCode === null && !child.signalCode) await exited;
    } finally {
      clearTimeout(timeout);
      child.stderr?.destroy();
      await rm(dir, { recursive: true, force: true, maxRetries: 4 });
    }
  });
  let port, page;
  let targets = [];
  const deadline = Date.now() + 30_000;
  while (!page && Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Headless Chromium exited with ' + child.exitCode + (stderr.trim() ? ': ' + stderr.trim().slice(0, 600) : ''));
    try {
      const stderrPort = stderr.match(/DevTools listening on ws:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d+)\//)?.[1];
      port = stderrPort || (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)[0].trim();
      if (port) {
        targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        // A fresh browser may substitute its own new-tab URL for about:blank.
        // Monitored tests navigate explicitly after attaching to this isolated profile.
        page = targets.find(item => item.url === startUrl) || (monitor && targets.find(item => item.type === 'page'));
      }
    } catch (error) {
      if (!['ENOENT', 'ECONNREFUSED'].includes(error.code ?? error.cause?.code)) throw error;
    }
    if (!page) await delay(100);
  }
  assert.ok(page, 'Chromium did not open the fixture (debugging port ' + (port || 'unavailable') +
    ', targets: ' + JSON.stringify(targets.map(item => [item.type, item.url])) +
    (stderr.trim() ? ', stderr: ' + stderr.trim().slice(0, 600) : '') + ')');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await once(ws, 'open');
  const pending = new Map();
  let id = 0;
  const errors = [];
  ws.addEventListener('message', event => {
    const reply = JSON.parse(event.data);
    if (reply.method === 'Runtime.exceptionThrown') {
      const details = reply.params.exceptionDetails;
      errors.push(details.exception?.description || details.text);
    }
    if (reply.method === 'Network.responseReceived' && reply.params.response.status >= 400) {
      const { status, url } = reply.params.response;
      errors.push(status + ' ' + url);
    }
    if (reply.method === 'Log.entryAdded' && reply.params.entry.source === 'security') errors.push(reply.params.entry.text);
    if (!pending.has(reply.id)) return;
    const { resolve, reject, timeout } = pending.get(reply.id);
    clearTimeout(timeout);
    pending.delete(reply.id);
    const error = reply.error?.message ?? reply.result?.exceptionDetails?.exception?.description;
    if (error) reject(new Error(error));
    else resolve(reply.result?.result?.value);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const request = ++id;
      const timeout = setTimeout(() => {
        pending.delete(request);
        reject(new Error('Chromium did not answer ' + method));
      }, 10_000);
      pending.set(request, { resolve, reject, timeout });
      ws.send(JSON.stringify({ id: request, method, params }));
    });
  }
  const evaluate = expression => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  async function waitFor(expression) {
    for (let n = 0; n < 200; n++) {
      try {
        const result = await evaluate(expression);
        if (result) return result;
      } catch (error) {
        if (!/Execution context was destroyed|Cannot find context with specified id/i.test(error?.message || '')) {
          throw error;
        }
      }
      await delay(50);
    }
    throw new Error('Timed out waiting for ' + expression);
  }
  if (monitor) {
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Log.enable');
    await send('Page.navigate', { url });
  }
  return { evaluate, waitFor, errors, debuggingPort: Number(port) };
}

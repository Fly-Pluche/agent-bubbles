import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

function detectBrowser() {
  const paths = [
    process.env.CHROME_BINARY,
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
  ];
  return paths.find(path => path && existsSync(path));
}

export const browser = detectBrowser();
export const browserRequired = { skip: !browser && 'Set CHROME_BINARY to run the Chromium integration test.' };

// Chromium's crash reporter and platform caches can live outside --user-data-dir.
// On macOS, overriding HOME/CFFIXED_USER_HOME hides ~/Library/Keychains/login.keychain-db
// and causes Edge's native Security.framework calls to pop up "Keychain Not Found" alerts.
function browserEnv(directory) {
  if (process.platform === 'darwin') {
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
  const flags = url.startsWith('file:') ? ['--allow-file-access-from-files'] : [];
  const child = spawn(browser, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
    '--disable-background-networking', '--disable-component-update', '--no-default-browser-check',
    '--disable-crash-reporter', '--disable-sync', '--password-store=basic', '--use-mock-keychain',
    '--user-data-dir=' + profile, '--disk-cache-dir=' + cache, '--remote-debugging-port=0', ...flags, startUrl], {
    env: browserEnv(dir), stdio: 'ignore',
  });
  const closed = once(child, 'close');
  let ws;
  t.after(async () => {
    ws?.close();
    if (child.exitCode === null && !child.signalCode) child.kill();
    const timeout = setTimeout(() => child.kill('SIGKILL'), 4000).unref();
    try { await closed; } finally {
      clearTimeout(timeout);
      await rm(dir, { recursive: true, force: true, maxRetries: 4 });
    }
  });
  let port, page;
  let targets = [];
  const deadline = Date.now() + 30_000;
  while (!page && Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Headless Chromium exited with ' + child.exitCode);
    try {
      port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      // A fresh browser may substitute its own new-tab URL for about:blank.
      // Monitored tests navigate explicitly after attaching to this isolated profile.
      page = targets.find(item => item.url === startUrl) || (monitor && targets.find(item => item.type === 'page'));
    } catch (error) {
      if (!['ENOENT', 'ECONNREFUSED'].includes(error.code ?? error.cause?.code)) throw error;
    }
    if (!page) await delay(100);
  }
  assert.ok(page, 'Chromium did not open the fixture (debugging port ' + (port || 'unavailable') +
    ', targets: ' + JSON.stringify(targets.map(item => [item.type, item.url])) + ')');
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
      const result = await evaluate(expression);
      if (result) return result;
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

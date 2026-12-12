import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { preview } from '../bin/preview.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

function track(t, server) {
  t.after(() => new Promise(done => {
    server.close(done);
    server.closeAllConnections();
  }));
  return 'http://127.0.0.1:' + server.address().port;
}

test('local Studio applies and removes the selected recipe on an isolated Chromium window without writing a theme', browserRequired, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ab-setup-window-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const fixture = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Isolated chat</title><body data-agy-theme="light">' +
      '<div class="agy-user-bubble">Keep this message</div><div class="surface-composer"><textarea></textarea></div>');
  });
  await new Promise(done => fixture.listen(0, '127.0.0.1', done));
  const chat = await openTestPage(t, track(t, fixture) + '/');
  const port = chat.debuggingPort;
  const server = await preview(0, { userDir: join(dir, 'user') });
  // Studio probes on page load. Route even that read-only request to our own temporary browser.
  server.prependListener('request', req => {
    if (req.url.startsWith('/api/host-status?')) req.url = '/api/host-status?target=antigravity&port=' + port;
  });
  const studio = await openTestPage(t, track(t, server) + '/', { monitor: true });
  await studio.waitFor('document.querySelector("#command")?.textContent && document.querySelector("[data-featured=night-sakura-velvet] .swatch")');
  await studio.evaluate('document.querySelector("[data-featured=night-sakura-velvet]").click()');
  await studio.waitFor('document.querySelector("[data-featured=night-sakura-velvet]").getAttribute("aria-pressed")==="true"');
  await studio.evaluate('document.getElementById("desktop-setup").click()');
  await studio.waitFor('document.querySelector("#ab-setup[open] #setup-apply")');
  await studio.evaluate(`window.setupField = name => document.getElementById('setup-' + name);
    setupField('port').value = '${port}';
    setupField('port').dispatchEvent(new Event('input'));
    setupField('apply').click()`);
  await studio.waitFor('setupField("receipt").dataset.state==="success"');
  assert.equal(await chat.evaluate('document.documentElement.dataset.abSkin'), 'sakura-breeze');
  assert.equal(await chat.evaluate('document.querySelector(".agy-user-bubble").dataset.abRole'), 'user');
  assert.equal(await chat.evaluate('document.querySelector(".surface-composer [data-ab-typing]").dataset.abTyping'), 'sakura-burst');
  assert.equal(await chat.evaluate('window.__AGENT_BUBBLES__.getRecipe().surface.blur'), 16);
  assert.deepEqual(await readdir(dir), []);
  await studio.evaluate('setupField("clean").click()');
  await studio.waitFor('setupField("receipt").dataset.state==="success"');
  assert.equal(await chat.evaluate('Boolean(window.__AGENT_BUBBLES__ || window.__AGENT_BUBBLES_STANDALONE__ || document.querySelector("#agent-bubbles-style, [data-ab-managed], [data-ab-runtime], [data-ab-role]"))'), false);
  assert.equal(await chat.evaluate('document.querySelector(".agy-user-bubble").textContent'), 'Keep this message');
  assert.deepEqual(await readdir(dir), []);
  assert.deepEqual(studio.errors, []);
});

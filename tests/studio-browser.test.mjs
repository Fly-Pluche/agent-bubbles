import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { preview } from '../bin/preview.mjs';
import { browser, browserRequired } from './chromium.mjs';

// This function runs inside the actual Studio page on its ephemeral loopback port.
async function useStudio() {
  const el = id => document.getElementById(id);
  const wait = async predicate => {
    for (let i = 0; i < 200; i++) {
      if (predicate()) return;
      await new Promise(done => setTimeout(done, 25));
    }
    throw new Error('Timed out waiting for ' + predicate);
  };
  const apply = document.querySelector('[data-apply-live]');
  await wait(() => el('command').textContent.includes('install-codex-theme'));
  const language = document.querySelector('[name=lang][value=zh]');
  language.checked = true;
  language.dispatchEvent(new Event('change'));

  // Custom bindings require a recipe file, which makes its path observable.
  const transfer = new DataTransfer();
  transfer.items.add(new File([JSON.stringify({
    mascot: { modelBindings: [{ id: 'test-model' }] },
  })], 'custom.json', { type: 'application/json' }));
  el('recipe-file').files = transfer.files;
  el('recipe-file').dispatchEvent(new Event('change'));
  const command = () => el('command').textContent;
  await wait(() => command().endsWith('--recipe recipe.json'));
  const blur = el('surface-blur');
  function editBlur(n) {
    blur.value = n;
    blur.dispatchEvent(new Event('input'));
  }
  apply.click();
  editBlur(7); // Same task, before the Apply response can arrive.
  await wait(() => !apply.disabled);
  if (!command().endsWith('--recipe recipe.json')) throw new Error('Pending Apply replaced the current recipe');
  if (!el('notice').textContent.includes('CDP inject')) throw new Error('Missing host-free install instructions');

  apply.click();
  await wait(() => !apply.disabled);
  if (!command().includes('agent-bubbles.recipe.json')) throw new Error('Saved recipe path missing');
  editBlur(8);
  if (!command().endsWith('--recipe recipe.json')) throw new Error('Edit reused the old saved recipe');
  el('uninstall-live').click();
  await wait(() => !el('uninstall-live').disabled);
  if (!el('notice').textContent.includes('已清除本地')) throw new Error('Missing uninstall receipt');
}

test('Studio applies and removes through browser controls and invalidates stale copied recipes', browserRequired, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ab-studio-browser-'));
  const userDir = join(dir, 'user');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await preview(0, { userDir });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  // Append the test driver to the normal HTML response. All modules, requests
  // and button handlers run unmodified, including the browser's Origin handling.
  server.prependListener('request', (req, res) => {
    if (req.url !== '/') return;
    const end = res.end.bind(res);
    res.end = function (html) {
      const probe = '<output id="probe"></output><script>(' + useStudio.toString() + ')()' +
        '.then(() => "passed", e => e.message).then(s => document.getElementById("probe").textContent = s)</script>';
      return end(String(html).replace('</body>', probe + '</body>'));
    };
  });
  const { stdout } = await promisify(execFile)(browser, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update', '--user-data-dir=' + join(dir, 'profile'),
    '--virtual-time-budget=20000', '--dump-dom', 'http://127.0.0.1:' + server.address().port + '/',
  ], { encoding: 'utf8', timeout: 45_000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(stdout.match(/<output id="probe">([^<]*)<\/output>/)?.[1], 'passed');
  const saved = JSON.parse(await readFile(join(userDir, 'agent-bubbles.recipe.json')));
  assert.equal(saved.surface.blur, 7);
  for (const name of ['custom.css', 'custom.js']) await assert.rejects(readFile(join(userDir, name)), { code: 'ENOENT' });
});

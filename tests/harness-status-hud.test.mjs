import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeRecipe, DEFAULT_RECIPE } from '../src/core/recipe.mjs';
import { REGISTRY } from '../src/core/registry.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { compileThemeCss, compileRuntimeScript } from '../src/core/compile.mjs';
import { resolveBuiltinTheme } from '../src/web-component.mjs';
import { THEME_PAGES, DEVELOPER_CLASSICS } from '../playground/theme-pages.mjs';
import { preview } from '../bin/preview.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

test('policy.statusSignal defaults cleanly to off for legacy recipes and validates off/subtle/rail', () => {
  assert.deepEqual(REGISTRY.statusSignals, ['off', 'subtle', 'rail']);
  assert.equal(DEFAULT_RECIPE.policy.statusSignal, 'off');

  const legacy = normalizeRecipe({ basePreset: 'imessage' }, { strict: true });
  assert.equal(legacy.policy.statusSignal, 'off');

  for (const signal of ['off', 'subtle', 'rail']) {
    const normalized = normalizeRecipe({ basePreset: 'imessage', policy: { statusSignal: signal } }, { strict: true });
    assert.equal(normalized.policy.statusSignal, signal);
    const checked = validateRecipe({ basePreset: 'imessage', policy: { statusSignal: signal } }, { strict: true });
    assert.equal(checked.valid, true, `Expected statusSignal=${signal} to be valid`);
  }

  const bad = validateRecipe({ basePreset: 'imessage', policy: { statusSignal: 'blink' } }, { strict: true });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some(err => err.path === 'policy.statusSignal'));
});

test('examples/recipes/harness-focus.json is strict-valid, WCAG AAA in dark & light, zero-WebP, and ranked #1', async () => {
  const raw = JSON.parse(await readFile(join(repoRoot, 'examples/recipes/harness-focus.json'), 'utf8'));
  const validated = validateRecipe(raw, { strict: true });
  assert.equal(validated.valid, true, JSON.stringify(validated.errors));
  assert.deepEqual(validated.warnings, []);
  assert.equal(validated.normalized.mascot.enabled, false);
  assert.equal(validated.normalized.mascot.assetPack, 'builtin-svg');
  assert.equal(validated.normalized.backdrop.effect, 'none');
  assert.equal(validated.normalized.backdrop.ambient, 'none');
  assert.equal(validated.normalized.typingFx.effect, 'none');
  assert.equal(validated.normalized.policy.scope, 'bubbles+composer');
  assert.equal(validated.normalized.policy.statusSignal, 'rail');

  const darkAudit = auditRecipeContrast(raw, { mode: 'dark' });
  const lightAudit = auditRecipeContrast(raw, { mode: 'light' });
  assert.equal(darkAudit.ok, true);
  assert.equal(lightAudit.ok, true);
  assert.equal(darkAudit.grade, 'AAA', `Expected dark AAA, got ${darkAudit.grade} (${darkAudit.minRatio})`);
  assert.equal(lightAudit.grade, 'AAA', `Expected light AAA, got ${lightAudit.grade} (${lightAudit.minRatio})`);

  const css = compileThemeCss({ recipe: raw, target: 'generic', lean: true });
  const js = compileRuntimeScript({ recipe: raw, target: 'generic', lean: true });
  assert.ok(!css.includes('data:image/webp'), 'harness-focus CSS must contain 0 WebP assets');
  assert.ok(!js.includes('data:image/webp'), 'harness-focus JS must contain 0 WebP assets');
  assert.ok(css.includes('data-ab-status-signal="rail"'), 'Compiled CSS must include Harness Status HUD rules');
  assert.ok(css.includes('prefers-reduced-motion'), 'Status HUD CSS must respect prefers-reduced-motion');
  assert.ok(css.includes('forced-colors: active'), 'Status HUD CSS must support forced-colors: active');

  assert.equal(DEVELOPER_CLASSICS[0].id, 'harness-focus');
  assert.equal(THEME_PAGES[0].slug, 'harness-focus');
  assert.equal(THEME_PAGES[0].cover, 'playground/covers/harness-focus.svg');

  const resolvedWc = resolveBuiltinTheme('harness-focus');
  assert.equal(resolvedWc.mascot.enabled, false);
  assert.equal(resolvedWc.policy.statusSignal, 'rail');
});

test('Chromium E2E: data-ab-attention priority state machine, pure-text status-hud pill, and zero-leak destroy()', browserRequired, async t => {
  const fixtureHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Harness Status HUD Test</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="/src/modules/theme.css">
  <style>
    body { margin: 24px; background: #131722; color: #e5eaf4; font: 14px/1.5 system-ui, sans-serif; }
    #root { display: grid; gap: 18px; max-width: 640px; }
    [data-ab-role] { padding: 14px 16px; }
  </style>
</head>
<body>
  <div id="root">
    <div id="user" data-ab-role="user">Run full test suite and report regressions.</div>
    <article id="assistant" data-ab-role="assistant" data-ab-live-turn="true" data-ab-turn-persona="claude">Running checks…</article>
    <div id="composer" data-ab-role="composer"><textarea aria-label="Prompt">Check CI</textarea></div>
  </div>
  <script type="module">
    import { createBubbleEngine } from '/src/core/engine.mjs';
    const raw = await (await fetch('/examples/recipes/harness-focus.json')).json();
    window.__engine = createBubbleEngine(document.getElementById('root'), {
      ...raw,
      mode: 'dark',
      persona: 'claude',
      status: 'idle',
    }).mount();
    window.__ready = true;
  </script>
</body>
</html>`;

  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/hud-test.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fixtureHtml);
      return;
    }
    const full = resolve(repoRoot, '.' + pathname);
    if (!full.startsWith(repoRoot + sep) && full !== repoRoot) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const body = await readFile(full);
      res.writeHead(200, { 'Content-Type': MIME[extname(full)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => server.close(done)));

  const page = await openTestPage(t, `http://127.0.0.1:${server.address().port}/hud-test.html`, { monitor: true });
  await page.waitFor('window.__ready === true');

  const transitions = await page.evaluate(`(async () => {
    const root = document.getElementById('root');
    const composer = document.getElementById('composer');
    const assistant = document.getElementById('assistant');
    const snap = () => {
      const cHud = composer.querySelector('[data-ab-slot="status-hud"]');
      const aHud = assistant.querySelector('[data-ab-slot="status-hud"]');
      return {
        attention: root.getAttribute('data-ab-attention'),
        signal: root.getAttribute('data-ab-status-signal'),
        status: root.getAttribute('data-ab-status'),
        composerAttention: composer.getAttribute('data-ab-turn-attention'),
        assistantAttention: assistant.getAttribute('data-ab-turn-attention'),
        composerHud: cHud?.textContent || null,
        composerHudPointer: cHud ? getComputedStyle(cHud).pointerEvents : null,
        assistantHud: aHud?.textContent || null,
        mascotCount: root.querySelectorAll('[data-ab-slot="mascot"], img, svg').length,
      };
    };

    const out = {};
    out.idle = snap();

    window.__engine.setStatus('thinking');
    out.thinking = snap();

    // Approval priority MUST override both thinking and error!
    composer.setAttribute('data-ab-composer-quiet', 'true');
    window.__engine.refresh();
    out.approvalOverThinking = snap();

    window.__engine.setStatus('error');
    out.approvalOverError = snap();

    // Clearing composer quiet reveals error
    composer.removeAttribute('data-ab-composer-quiet');
    window.__engine.refresh();
    out.error = snap();

    window.__engine.setStatus('done');
    out.done = snap();

    // Turning statusSignal off removes all status-hud slots
    window.__engine.setPolicy({ statusSignal: 'off' });
    out.signalOffHudCount = root.querySelectorAll('[data-ab-slot="status-hud"]').length;

    // Re-enabling rail, then enabling mascot suppresses status-hud in favor of mascot
    window.__engine.setPolicy({ statusSignal: 'rail' });
    out.signalRestoredCount = root.querySelectorAll('[data-ab-slot="status-hud"]').length;
    window.__engine.setMascot({ enabled: true, assetPack: 'builtin-svg', composerPlacement: 'top-right' });
    out.mascotOnHudCount = root.querySelectorAll('[data-ab-slot="status-hud"]').length;

    // Destroy leaves zero managed nodes and removes all data-ab-attention / status-signal attrs
    window.__engine.destroy();
    out.afterDestroy = {
      managedNodes: root.querySelectorAll('[data-ab-managed="true"]').length,
      attention: root.getAttribute('data-ab-attention'),
      signal: root.getAttribute('data-ab-status-signal'),
      composerTurnAttention: composer.getAttribute('data-ab-turn-attention'),
      assistantTurnAttention: assistant.getAttribute('data-ab-turn-attention'),
    };
    return out;
  })()`);

  assert.equal(transitions.idle.attention, 'idle');
  assert.equal(transitions.idle.signal, 'rail');
  assert.equal(transitions.idle.composerHud, 'Claude · Ready');
  assert.equal(transitions.idle.composerHudPointer, 'none');
  assert.equal(transitions.idle.assistantHud, null);
  assert.equal(transitions.idle.mascotCount, 0);

  assert.equal(transitions.thinking.attention, 'thinking');
  assert.equal(transitions.thinking.composerHud, 'Claude · Thinking');
  assert.equal(transitions.thinking.assistantHud, 'Claude · Thinking');

  assert.equal(transitions.approvalOverThinking.attention, 'approval');
  assert.equal(transitions.approvalOverThinking.composerAttention, 'approval');
  assert.equal(transitions.approvalOverThinking.composerHud, 'Claude · Approval Needed');

  assert.equal(transitions.approvalOverError.attention, 'approval');
  assert.equal(transitions.approvalOverError.composerHud, 'Claude · Approval Needed');

  assert.equal(transitions.error.attention, 'error');
  assert.equal(transitions.error.composerHud, 'Claude · Error');
  assert.equal(transitions.error.assistantHud, 'Claude · Error');

  assert.equal(transitions.done.attention, 'done');
  assert.equal(transitions.done.composerHud, 'Claude · Done');
  assert.equal(transitions.done.assistantHud, 'Claude · Done');

  assert.equal(transitions.signalOffHudCount, 0);
  assert.equal(transitions.signalRestoredCount, 2);
  assert.equal(transitions.mascotOnHudCount, 0);

  assert.deepEqual(transitions.afterDestroy, {
    managedNodes: 0,
    attention: null,
    signal: null,
    composerTurnAttention: null,
    assistantTurnAttention: null,
  });
  assert.deepEqual(page.errors, []);
});

test('Studio defaults to Harness Focus HUD and keeps /themes/sakura/ accessible', browserRequired, async t => {
  const userDir = await mkdtemp(join(tmpdir(), 'ab-hud-studio-'));
  t.after(() => rm(userDir, { recursive: true, force: true }));
  const server = await preview(0, { userDir });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;

  const page = await openTestPage(t, base + '/', { monitor: true });
  await page.waitFor('document.querySelector("#featured-strip .swatch") && document.getElementById("chat")?.getAttribute("data-ab-status-signal") === "rail"');

  const initial = await page.evaluate(`({
    statusSignal: document.getElementById('chat').getAttribute('data-ab-status-signal'),
    skin: document.getElementById('chat').getAttribute('data-ab-skin'),
    focusPressed: document.getElementById('toggle-focus-hud')?.getAttribute('aria-pressed'),
    firstFeatured: document.querySelector('#featured-strip [data-featured]')?.dataset.featured,
    tryHref: document.querySelector('nav.studio-links a[data-i18n="tryThemes"]')?.getAttribute('href'),
    mascotNodes: document.querySelectorAll('#chat [data-ab-slot="mascot"]').length,
    hudNodes: document.querySelectorAll('#chat [data-ab-slot="status-hud"]').length,
  })`);
  assert.equal(initial.statusSignal, 'rail');
  assert.equal(initial.skin, 'imessage');
  assert.equal(initial.focusPressed, 'true');
  assert.equal(initial.firstFeatured, 'harness-focus');
  assert.equal(initial.tryHref, '/themes/harness-focus/');
  assert.equal(initial.mascotNodes, 0);
  assert.ok(initial.hudNodes >= 1);

  const sakuraRes = await fetch(base + '/themes/sakura/');
  assert.equal(sakuraRes.status, 200);
  const focusRes = await fetch(base + '/themes/harness-focus/');
  assert.equal(focusRes.status, 200);
  assert.deepEqual(page.errors, []);
});

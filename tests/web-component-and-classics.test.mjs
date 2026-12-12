import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { normalizeRecipe } from '../src/core/recipe.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { encodeShareRecipe, decodeShareRecipe } from '../src/core/share.mjs';
import {
  AgentBubblesChatElement,
  BUILTIN_THEMES,
  DEFAULT_ELEMENT_NAME,
  THEME_CSS_SPECIFIER,
  createChatElementStyles,
  listBuiltinThemes,
  registerAgentBubblesElement,
  registerTheme,
  resolveBuiltinTheme,
} from '../src/web-component.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const recipesDir = new URL('../examples/recipes/', import.meta.url);
const classicIds = [
  'catppuccin-mocha',
  'tokyo-night-storm',
  'rose-pine-moon',
  'nord-aurora',
  'gruvbox-warm',
  'dracula-prism',
  'one-dark-pro',
  'solarized-dusk',
  'monokai-pro',
  'everforest-moss',
];

const flagshipIds = [
  'starship',
  'whale-fall',
  'tokyo-rain',
  'kyoto-autumn',
  'firefly-forest',
  'liquid-glass',
];

// ---------------------------------------------------------------------------
// 1. 10 Developer-Classic Flagship Recipes Validation, Schema & Contrast Audit
// ---------------------------------------------------------------------------

test('all 10 developer-classic recipes include $schema, pass strict validateRecipe (0 errors/warnings), and pass AA/AAA contrast in both dark and light modes', async () => {
  for (const id of classicIds) {
    const fileUrl = new URL(`${id}.json`, recipesDir);
    assert.ok(existsSync(fileUrl), `Missing classic recipe: examples/recipes/${id}.json`);
    const raw = JSON.parse(readFileSync(fileUrl, 'utf8'));

    // Schema link + metadata
    assert.equal(raw.$schema, '../../schemas/recipe.schema.json', `${id} must declare $schema`);
    const resolvedSchema = resolve(fileURLToPath(recipesDir), raw.$schema);
    assert.ok(existsSync(resolvedSchema), `${id} $schema must resolve to existing schema file`);
    assert.equal(raw.meta?.id, id, `${id} meta.id must match filename`);
    assert.ok(raw.meta?.name && raw.meta?.nameZh && raw.meta?.description, `${id} should include readable meta`);

    // Strict validation: 0 errors, 0 warnings
    const checked = validateRecipe(raw, { strict: true });
    assert.equal(checked.valid, true, `${id} failed strict validation: ${JSON.stringify(checked.errors)}`);
    assert.deepEqual(checked.errors, [], `${id} strict errors`);
    assert.deepEqual(checked.warnings, [], `${id} strict warnings`);

    // WCAG 2.1 contrast audit in BOTH dark and light modes (and default combined audit)
    for (const mode of [undefined, 'dark', 'light', 'both']) {
      const report = auditRecipeContrast(raw, mode ? { mode } : undefined);
      assert.equal(report.ok, true, `${id} contrast failed (${mode || 'default'}): minRatio=${report.minRatio}`);
      assert.ok(['AA', 'AAA'].includes(report.grade), `${id} expected AA/AAA (${mode || 'default'}), got ${report.grade}`);
      assert.ok(report.minRatio >= 4.5, `${id} minRatio=${report.minRatio} < 4.5`);
      assert.deepEqual(report.suggestions, [], `${id} should have 0 contrast suggestions`);
    }

    // Share round-trip parity
    const { hash, omitted } = await encodeShareRecipe(raw);
    assert.deepEqual(omitted, [], `${id} should share with zero omitted fields`);
    assert.deepEqual((await decodeShareRecipe(hash)).recipe, checked.normalized, `${id} share round-trip`);

    // Parity with web-component BUILTIN_THEMES catalog
    assert.ok(Object.hasOwn(BUILTIN_THEMES, id), `BUILTIN_THEMES missing ${id}`);
    assert.deepEqual(BUILTIN_THEMES[id], normalizeRecipe(raw, { strict: true }), `BUILTIN_THEMES.${id} drifted from examples/recipes/${id}.json`);
  }

  // Flagship built-in themes in web-component.mjs stay aligned with examples/recipes/*.json too.
  for (const id of flagshipIds) {
    const raw = JSON.parse(readFileSync(new URL(`${id}.json`, recipesDir), 'utf8'));
    assert.deepEqual(BUILTIN_THEMES[id], normalizeRecipe(raw, { strict: true }), `BUILTIN_THEMES.${id} drifted from examples/recipes/${id}.json`);
  }
});

// ---------------------------------------------------------------------------
// 2. Browser-Safe ESM Import Graph & Node SSR Safety for src/web-component.mjs
// ---------------------------------------------------------------------------

test('src/web-component.mjs and its full ESM import graph have zero node:* imports and import safely in Node without HTMLElement', async () => {
  const visited = new Set();
  const queue = [new URL('../src/web-component.mjs', import.meta.url)];
  while (queue.length) {
    const url = queue.shift();
    if (visited.has(url.href)) continue;
    visited.add(url.href);
    const source = await readFile(url, 'utf8');
    const imports = [...source.matchAll(/\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map(m => m[1]);
    for (const specifier of imports) {
      assert.ok(!specifier.startsWith('node:'), `${url.pathname} must not import ${specifier}`);
      if (specifier.startsWith('.')) queue.push(new URL(specifier, url));
    }
  }
  assert.ok(visited.size >= 10, 'Expected to inspect web-component.mjs and its engine/recipe/contrast dependencies');

  assert.equal(typeof globalThis.HTMLElement, 'undefined');
  assert.equal(DEFAULT_ELEMENT_NAME, 'agent-bubbles-chat');
  assert.equal(typeof AgentBubblesChatElement, 'function');
  assert.equal(registerAgentBubblesElement(), null);
  assert.throws(() => registerAgentBubblesElement('invalidtag'), TypeError);

  const themes = listBuiltinThemes();
  for (const id of [...classicIds, ...flagshipIds, 'imessage', 'winter-snow', 'cyber-neon']) {
    assert.ok(themes.includes(id), `listBuiltinThemes() missing ${id}`);
    const resolved = resolveBuiltinTheme(id);
    assert.ok(resolved && resolved.schemaVersion === 2, `resolveBuiltinTheme(${id}) failed`);
  }
  assert.equal(resolveBuiltinTheme('constructor'), null);
  assert.equal(resolveBuiltinTheme('__proto__'), null);

  // Host style helper includes theme.css guidance and does not leak local filesystem paths.
  const styles = createChatElementStyles();
  assert.match(styles, /agent-bubbles-chat\s*\{/);
  assert.ok(styles.includes(THEME_CSS_SPECIFIER));
  assert.doesNotMatch(styles, /file:\/\/|\/Users\/|C:\\/i);

  // registerTheme validates input and rejects prototype pollution keys.
  const custom = registerTheme('aurora-test-theme', {
    basePreset: 'cyber-neon',
    surface: { palette: 'cyber', opacity: 0.9, blur: 10 },
    policy: { scope: 'bubbles+composer' },
  });
  assert.equal(custom.basePreset, 'cyber-neon');
  assert.deepEqual(resolveBuiltinTheme('aurora-test-theme'), custom);
  assert.throws(() => registerTheme('__proto__', { basePreset: 'imessage' }), TypeError);
  assert.throws(() => registerTheme('Bad Name!', { basePreset: 'imessage' }), TypeError);
});

// ---------------------------------------------------------------------------
// 3. Web Component Demo Static Verification
// ---------------------------------------------------------------------------

test('examples/web-component-demo is zero-CDN, standalone, and documents a <10-line HTML quick start', () => {
  const htmlPath = new URL('../examples/web-component-demo/index.html', import.meta.url);
  const readmePath = new URL('../examples/web-component-demo/README.md', import.meta.url);
  assert.ok(existsSync(htmlPath));
  assert.ok(existsSync(readmePath));

  const html = readFileSync(htmlPath, 'utf8');
  const readme = readFileSync(readmePath, 'utf8');

  assert.match(html, /href="\.\.\/\.\.\/src\/modules\/theme\.css"/);
  assert.match(html, /import\s+['"]\.\.\/\.\.\/src\/web-component\.mjs['"]/);
  assert.match(html, /<agent-bubbles-chat\b/);
  assert.match(html, /data-ab-role="user"/);
  assert.match(html, /data-ab-role="assistant"/);
  assert.match(html, /data-ab-role="composer"/);
  for (const id of classicIds) {
    assert.ok(html.includes(`value="${id}"`), `Demo dropdown missing developer classic: ${id}`);
  }
  assert.doesNotMatch(html, /https?:\/\/(?:cdn\.|unpkg\.|esm\.sh|fonts\.googleapis)/i, 'Demo must not rely on external CDNs');

  const htmlFence = /```html\n([\s\S]*?)```/.exec(readme);
  assert.ok(htmlFence, 'README must include a ```html quick-start snippet');
  const snippetLines = htmlFence[1].trim().split('\n');
  assert.ok(snippetLines.length < 10, `Quick-start HTML snippet should be <10 lines, got ${snippetLines.length}`);
});

// ---------------------------------------------------------------------------
// 4. Headless Chromium End-to-End Test on examples/web-component-demo/index.html
// ---------------------------------------------------------------------------

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

test('<agent-bubbles-chat> mounts on web-component-demo, reacts to attributes & API, emits typing FX, and cleans up cleanly on disconnect', browserRequired, async t => {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const rel = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
    const full = resolve(repoRoot, '.' + rel);
    if (!full.startsWith(repoRoot + sep) && full !== repoRoot) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const body = await readFile(full);
      res.writeHead(200, { 'Content-Type': mimeTypes[extname(full)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });

  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => server.close(done)));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/examples/web-component-demo/index.html`;

  const { evaluate, waitFor, errors } = await openTestPage(t, url, { monitor: true });
  await waitFor(`document.getElementById('chat')?.getAttribute('data-ab-runtime') === 'mounted'`);

  // 1. Initial declarative mount state
  const initial = await evaluate(`(() => {
    const chat = document.getElementById('chat');
    const audit = chat.auditContrast();
    return {
      registered: Boolean(customElements.get('agent-bubbles-chat')),
      theme: chat.theme,
      skin: chat.getAttribute('data-ab-skin'),
      palette: chat.getAttribute('data-ab-palette'),
      mode: chat.getAttribute('data-ab-mode'),
      backdrop: chat.getAttribute('data-ab-backdrop'),
      zen: chat.isZen(),
      mascotAssetPack: chat.getRecipe().mascot.assetPack,
      hasMascotSlot: Boolean(chat.querySelector('[data-ab-role="assistant"] [data-ab-slot="mascot"]')),
      hasTypingSlot: Boolean(chat.querySelector('[data-ab-role="composer"] [data-ab-slot="typing-fx"]')),
      hasHostStyle: Boolean(document.querySelector('style[data-ab-element-styles="agent-bubbles-chat"]')),
      contrastOk: audit.ok,
      contrastGrade: audit.grade,
      badgeOk: document.getElementById('contrast-badge').dataset.ok,
    };
  })()`);
  assert.equal(initial.registered, true);
  assert.equal(initial.theme, 'tokyo-rain');
  assert.equal(initial.skin, 'cyber-neon');
  assert.equal(initial.palette, 'tokyo-rain');
  assert.equal(initial.mode, 'dark');
  assert.equal(initial.backdrop, 'active');
  assert.equal(initial.zen, false);
  assert.equal(initial.mascotAssetPack, 'builtin-svg');
  assert.equal(initial.hasMascotSlot, true);
  assert.equal(initial.hasTypingSlot, true);
  assert.equal(initial.hasHostStyle, true);
  assert.equal(initial.contrastOk, true);
  assert.ok(['AA', 'AAA'].includes(initial.contrastGrade));
  assert.equal(initial.badgeOk, 'true');

  // 2. Reactive HTML attribute changes across all 10 developer classics + mode + typing-fx + zen
  const attrFlow = await evaluate(`(() => {
    const chat = document.getElementById('chat');
    const events = [];
    const onChange = e => events.push({ reason: e.detail.reason, attr: e.detail.attribute || null, theme: e.detail.theme, zen: e.detail.zen });
    chat.addEventListener('ab-change', onChange);

    const classicSnapshots = [];
    for (const id of ${JSON.stringify(classicIds)}) {
      chat.setAttribute('theme', id);
      const audit = chat.auditContrast();
      classicSnapshots.push({
        id,
        theme: chat.theme,
        palette: chat.getAttribute('data-ab-palette'),
        typing: chat.getRecipe().typingFx.effect,
        contrastOk: audit.ok,
        grade: audit.grade,
      });
    }

    chat.setAttribute('mode', 'light');
    const lightMode = chat.getAttribute('data-ab-mode');

    chat.setAttribute('typing-fx', 'frost-melt');
    const fxSlotEffect = chat.querySelector('[data-ab-slot="typing-fx"]')?.getAttribute('data-ab-typing');

    chat.setAttribute('zen', 'true');
    const zenOn = {
      attr: chat.getAttribute('data-ab-zen'),
      isZen: chat.isZen(),
      typingHidden: Boolean(chat.querySelector('[data-ab-slot="typing-fx"]')?.hidden),
    };
    chat.setAttribute('zen', 'false');
    const zenOff = {
      attr: chat.getAttribute('data-ab-zen'),
      isZen: chat.isZen(),
      typingHidden: Boolean(chat.querySelector('[data-ab-slot="typing-fx"]')?.hidden),
    };

    chat.removeEventListener('ab-change', onChange);
    return { classicSnapshots, lightMode, fxSlotEffect, zenOn, zenOff, eventCount: events.length, lastEvent: events.at(-1) };
  })()`);

  assert.equal(attrFlow.classicSnapshots.length, 10);
  for (const snap of attrFlow.classicSnapshots) {
    assert.equal(snap.theme, snap.id);
    assert.equal(snap.contrastOk, true, `Classic ${snap.id} failed live auditContrast()`);
    assert.ok(['AA', 'AAA'].includes(snap.grade));
  }
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'catppuccin-mocha').palette, 'pastel-velvet');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'tokyo-night-storm').palette, 'cyber');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'rose-pine-moon').palette, 'sakura');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'nord-aurora').palette, 'frost');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'gruvbox-warm').palette, 'kyoto-autumn');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'dracula-prism').palette, 'liquid-glass');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'one-dark-pro').palette, 'default');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'one-dark-pro').typing, 'aurora-ribbon');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'solarized-dusk').palette, 'whale-fall');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'solarized-dusk').typing, 'aurora-ribbon');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'monokai-pro').palette, 'tokyo-rain');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'monokai-pro').typing, 'matrix-glyph');
  assert.equal(attrFlow.classicSnapshots.find(s => s.id === 'everforest-moss').palette, 'firefly-forest');

  assert.equal(attrFlow.lightMode, 'light');
  assert.equal(attrFlow.fxSlotEffect, 'frost-melt');
  assert.equal(attrFlow.zenOn.attr, 'true');
  assert.equal(attrFlow.zenOn.isZen, true);
  assert.equal(attrFlow.zenOn.typingHidden, true);
  assert.equal(attrFlow.zenOff.attr, null);
  assert.equal(attrFlow.zenOff.isZen, false);
  assert.equal(attrFlow.zenOff.typingHidden, false);
  assert.ok(attrFlow.eventCount >= 10, `Expected >=10 ab-change events, got ${attrFlow.eventCount}`);

  // 3. Programmatic API (setTheme, applyRecipe, setStatus, setModel, auditContrast)
  const progApi = await evaluate(`(() => {
    const chat = document.getElementById('chat');
    chat.setTheme('dracula-prism');
    chat.setMode('dark');
    chat.applyRecipe({ surface: { blur: 20 } });
    chat.setStatus('thinking');
    chat.setModel('Claude 3.7 Sonnet');
    const recipe = chat.getRecipe();
    const audit = chat.auditContrast();
    return {
      theme: chat.theme,
      themeAttr: chat.getAttribute('theme'),
      blur: recipe.surface.blur,
      status: recipe.status,
      statusAttr: chat.getAttribute('data-ab-status'),
      persona: recipe.persona,
      personaAttr: chat.getAttribute('data-ab-persona'),
      mode: chat.getAttribute('data-ab-mode'),
      auditOk: audit.ok,
      auditGrade: audit.grade,
    };
  })()`);
  assert.equal(progApi.theme, 'dracula-prism');
  assert.equal(progApi.themeAttr, 'dracula-prism');
  assert.equal(progApi.blur, 20);
  assert.equal(progApi.status, 'thinking');
  assert.equal(progApi.statusAttr, 'thinking');
  assert.equal(progApi.persona, 'claude');
  assert.equal(progApi.personaAttr, 'claude');
  assert.equal(progApi.mode, 'dark');
  assert.equal(progApi.auditOk, true);
  assert.ok(['AA', 'AAA'].includes(progApi.auditGrade));

  // 4. Typing FX emission & live message send inside <agent-bubbles-chat>
  const typingAndSend = await evaluate(`(() => {
    const chat = document.getElementById('chat');
    const msg = document.getElementById('message');
    const fxLayer = chat.querySelector('[data-ab-slot="typing-fx"]');
    msg.focus();
    msg.textContent = 'Testing Dracula Prism!';
    msg.dispatchEvent(new InputEvent('input', { bubbles: true, data: '!' }));
    const emittedMotes = fxLayer ? fxLayer.childElementCount : 0;
    document.getElementById('composer').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    return { emittedMotes };
  })()`);
  assert.ok(typingAndSend.emittedMotes > 0, `Expected typing FX particles on input, got ${typingAndSend.emittedMotes}`);

  await waitFor(`document.querySelectorAll('#chat [data-ab-role="user"]').length === 3 && document.getElementById('chat').getAttribute('data-ab-status') === 'done'`);

  // 5. Custom alias registration, preset attr, multi-instance style ref-counting & clean disconnectedCallback() teardown
  const lifecycle = await evaluate(`(async () => {
    const { registerAgentBubblesElement } = await import('/src/web-component.mjs');
    const CustomCtor = registerAgentBubblesElement('custom-ab-chat');
    const extra = document.createElement('custom-ab-chat');
    extra.setAttribute('preset', 'winter-snow');
    extra.innerHTML = '<div data-ab-role="user">Hi</div><form data-ab-role="composer"><textarea></textarea></form>';
    document.body.append(extra);
    const extraMounted = extra.getAttribute('data-ab-runtime') === 'mounted' && extra.getAttribute('data-ab-palette') === 'frost';
    extra.remove();
    const extraCleaned = extra.engine === null &&
      extra.querySelectorAll('[data-ab-managed]').length === 0 &&
      !document.querySelector('style[data-ab-element-styles="custom-ab-chat"]');

    // Second <agent-bubbles-chat> shares the single host <style> tag; removing it keeps #chat's style intact.
    const sibling = document.createElement('agent-bubbles-chat');
    sibling.setAttribute('theme', 'gruvbox-warm');
    sibling.innerHTML = '<div data-ab-role="user">Sibling</div>';
    document.body.append(sibling);
    const sharedStyleCount = document.querySelectorAll('style[data-ab-element-styles="agent-bubbles-chat"]').length;
    sibling.remove();
    const styleKeptForFirst = Boolean(document.querySelector('style[data-ab-element-styles="agent-bubbles-chat"]'));

    const chat = document.getElementById('chat');
    let unknownThrew = false;
    try { chat.setTheme('does-not-exist'); } catch (err) { unknownThrew = err instanceof RangeError; }

    const parent = chat.parentElement;
    chat.remove();

    // Dispatching input after disconnect must not resurrect managed slots or throw.
    const msg = chat.querySelector('#message');
    msg.textContent = 'After disconnect';
    msg.dispatchEvent(new InputEvent('input', { bubbles: true, data: 't' }));

    const afterDisconnect = {
      engineNull: chat.engine === null,
      runtimeAttr: chat.getAttribute('data-ab-runtime'),
      skinAttr: chat.getAttribute('data-ab-skin'),
      managedCount: chat.querySelectorAll('[data-ab-managed]').length,
      surfaceAttrCount: chat.querySelectorAll('[data-ab-surface]').length,
      hostStylePresent: Boolean(document.querySelector('style[data-ab-element-styles="agent-bubbles-chat"]')),
    };

    // Re-attaching must cleanly re-mount with preserved state.
    parent.append(chat);
    const afterReconnect = {
      mounted: chat.getAttribute('data-ab-runtime') === 'mounted',
      theme: chat.theme,
      palette: chat.getAttribute('data-ab-palette'),
      hostStyleRestored: Boolean(document.querySelector('style[data-ab-element-styles="agent-bubbles-chat"]')),
    };

    return {
      customRegistered: Boolean(CustomCtor),
      extraMounted,
      extraCleaned,
      sharedStyleCount,
      styleKeptForFirst,
      unknownThrew,
      afterDisconnect,
      afterReconnect,
    };
  })()`);

  assert.equal(lifecycle.customRegistered, true);
  assert.equal(lifecycle.extraMounted, true);
  assert.equal(lifecycle.extraCleaned, true);
  assert.equal(lifecycle.sharedStyleCount, 1);
  assert.equal(lifecycle.styleKeptForFirst, true);
  assert.equal(lifecycle.unknownThrew, true);
  assert.equal(lifecycle.afterDisconnect.engineNull, true);
  assert.equal(lifecycle.afterDisconnect.runtimeAttr, null);
  assert.equal(lifecycle.afterDisconnect.skinAttr, null);
  assert.equal(lifecycle.afterDisconnect.managedCount, 0);
  assert.equal(lifecycle.afterDisconnect.surfaceAttrCount, 0);
  assert.equal(lifecycle.afterDisconnect.hostStylePresent, false);
  assert.equal(lifecycle.afterReconnect.mounted, true);
  assert.equal(lifecycle.afterReconnect.theme, 'dracula-prism');
  assert.equal(lifecycle.afterReconnect.palette, 'liquid-glass');
  assert.equal(lifecycle.afterReconnect.hostStyleRestored, true);

  assert.deepEqual(errors, [], `Expected zero console/page/HTTP errors, got: ${errors.join('; ')}`);
});

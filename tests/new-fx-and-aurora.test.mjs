import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Script } from 'node:vm';

import {
  buildArtifacts,
  compileRuntimeScript,
  compileThemeCss,
  getThemePackManifest,
  normalizeRecipe,
  REGISTRY,
} from '../src/index.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { encodeShareRecipe, decodeShareRecipe } from '../src/core/share.mjs';
import { I18N } from '../playground/i18n.mjs';
import { auroraRibbon } from '../src/modules/typing-fx/aurora-ribbon.mjs';
import { matrixGlyph } from '../src/modules/typing-fx/matrix-glyph.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const NEW_TYPING_FX = ['aurora-ribbon', 'matrix-glyph'];
const NEW_AMBIENT = 'aurora';
const ALLOWED_MATRIX_GLYPHS = new Set(['0', '1', '✦', '◈']);

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-new-fx-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ---------------------------------------------------------------------------
// 1. Registry, Schema, TypeScript, Manifest & Bilingual i18n Parity
// ---------------------------------------------------------------------------

test('registry, manifest, schema, types, and bilingual Studio i18n stay in sync for aurora-ribbon, matrix-glyph, and aurora', () => {
  for (const fx of NEW_TYPING_FX) {
    assert.ok(REGISTRY.typingFx.includes(fx), `REGISTRY.typingFx missing ${fx}`);
  }
  assert.ok(REGISTRY.ambient.includes(NEW_AMBIENT), `REGISTRY.ambient missing ${NEW_AMBIENT}`);

  const manifest = getThemePackManifest();
  assert.deepEqual(manifest.typingFx.effects, REGISTRY.typingFx);
  assert.deepEqual(manifest.backdrops.ambient, REGISTRY.ambient);

  const schema = JSON.parse(readFileSync(new URL('../schemas/recipe.schema.json', import.meta.url), 'utf8'));
  assert.deepEqual(schema.$defs.TypingFxConfig.properties.effect.enum, [...REGISTRY.typingFx]);
  assert.deepEqual(schema.$defs.BackdropConfig.properties.ambient.enum, [...REGISTRY.ambient]);

  const dts = readFileSync(new URL('../types/index.d.ts', import.meta.url), 'utf8');
  for (const id of [...NEW_TYPING_FX, NEW_AMBIENT]) {
    assert.ok(dts.includes(`'${id}'`), `types/index.d.ts missing '${id}'`);
  }

  for (const lang of ['en', 'zh']) {
    for (const id of [...NEW_TYPING_FX, NEW_AMBIENT]) {
      const label = I18N[lang].options[id];
      assert.equal(typeof label, 'string', `I18N.${lang}.options.${id} missing`);
      assert.ok(label.trim().length > 0, `I18N.${lang}.options.${id} empty`);
    }
  }
});

test('new typing-fx and backdrop sources are 100% browser-safe with zero node:* imports, innerHTML, or leaked timers', () => {
  const files = [
    '../src/modules/typing-fx/aurora-ribbon.mjs',
    '../src/modules/typing-fx/matrix-glyph.mjs',
    '../src/modules/typing-fx/typing-fx.mjs',
    '../src/modules/backdrop/backdrop.mjs',
    '../src/core/registry.mjs',
  ];
  for (const rel of files) {
    const source = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\b(?:from|import\s*\()\s*['"]node:/, `${rel} must not import node:*`);
    assert.doesNotMatch(source, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|eval|new\s+Function)\b/, `${rel} must not use unsafe HTML/eval APIs`);
    assert.doesNotMatch(source, /\b(?:setInterval|setTimeout)\b/, `${rel} must not allocate timers`);
  }

  // Verify leaf specs directly in dark and light modes.
  for (const mode of ['dark', 'light']) {
    const ribbon = auroraRibbon({ mode });
    assert.match(ribbon.color, /^#[0-9a-f]{6}$/i);
    assert.ok(ribbon.spread > 0 && ribbon.lift > 0);

    for (let i = 0; i < 24; i++) {
      const glyph = matrixGlyph({ mode });
      assert.ok(ALLOWED_MATRIX_GLYPHS.has(glyph.glyph), `Unexpected matrix glyph: ${glyph.glyph}`);
      assert.match(glyph.color, /^#[0-9a-f]{6}$/i);
      assert.equal(glyph.turn, 0);
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Normalization, Strict Validation & Share Link Round-Trip
// ---------------------------------------------------------------------------

test('normalizeRecipe, validateRecipe (strict), and share links accept aurora-ribbon, matrix-glyph, and aurora', async () => {
  const cases = [
    {
      basePreset: 'cyber-neon',
      mode: 'dark',
      backdrop: { ambient: 'aurora', effect: 'none', intensity: 0.5 },
      typingFx: { effect: 'aurora-ribbon', anchor: 'composer-rim', intensity: 0.8, palette: 'native' },
      policy: { scope: 'bubbles+composer', quietOnDialog: true },
    },
    {
      basePreset: 'imessage',
      mode: 'light',
      backdrop: { ambient: 'aurora', effect: 'starlight', intensity: 0.35 },
      typingFx: { effect: 'matrix-glyph', anchor: 'caret', intensity: 0.75, palette: 'custom', accent: '#047857' },
      policy: { scope: 'bubbles+composer', quietOnDialog: true },
    },
    {
      basePreset: 'winter-snow',
      mode: 'dark',
      backdrop: { ambient: 'aurora', effect: 'none' },
      typingFx: { effect: 'matrix-glyph', anchor: 'caret', intensity: 0.9, palette: 'follow-model' },
      policy: { scope: 'composer-only' },
    },
  ];

  for (const input of cases) {
    const normalized = normalizeRecipe(input, { strict: true });
    assert.equal(normalized.backdrop.ambient, 'aurora');
    assert.equal(normalized.typingFx.effect, input.typingFx.effect);
    assert.equal(normalized.typingFx.anchor, input.typingFx.anchor);

    const validation = validateRecipe(input, { strict: true });
    assert.equal(validation.valid, true, JSON.stringify(validation.errors));
    assert.deepEqual(validation.errors, []);
    assert.deepEqual(validation.warnings, []);
    assert.deepEqual(validation.normalized, normalized);

    const { hash, omitted } = await encodeShareRecipe(normalized);
    assert.deepEqual(omitted, []);
    const decoded = await decodeShareRecipe(hash);
    assert.deepEqual(decoded.recipe, normalized);
  }
});

// ---------------------------------------------------------------------------
// 3. Compilation, Lean Tree-Shaking & Distribution Artifacts Across Targets
// ---------------------------------------------------------------------------

test('compileThemeCss, compileRuntimeScript (lean & full), and buildArtifacts support new FX and aurora across all targets', async t => {
  const targets = getThemePackManifest().targets;
  for (const target of targets) {
    for (const effect of NEW_TYPING_FX) {
      const recipe = {
        basePreset: 'cyber-neon',
        mode: 'dark',
        backdrop: { ambient: 'aurora', effect: 'none' },
        typingFx: { effect, anchor: 'caret', intensity: 0.85, palette: 'native' },
        mascot: { enabled: false },
        policy: { scope: 'bubbles+composer' },
      };

      const css = compileThemeCss({ target, recipe });
      assert.ok(css.includes('[data-ab-ambient="aurora"]'), `${target}: missing aurora ambient CSS`);
      assert.ok(css.includes('@keyframes ab-aurora-wave-a'), `${target}: missing aurora wave-a keyframes`);
      assert.ok(css.includes('@keyframes ab-aurora-wave-b'), `${target}: missing aurora wave-b keyframes`);
      assert.ok(css.includes('[data-ab-typing="aurora-ribbon"]'), `${target}: missing aurora-ribbon CSS`);
      assert.ok(css.includes('[data-ab-typing="matrix-glyph"]'), `${target}: missing matrix-glyph CSS`);
      assert.ok(css.includes('prefers-reduced-motion: reduce'), `${target}: missing reduced-motion CSS guard`);
      assert.doesNotMatch(css, /@import\s/, `${target}: uninlined @import in compiled CSS`);
      assert.doesNotMatch(css, /\bundefined\b/, `${target}: undefined token in compiled CSS`);

      const leanJs = compileRuntimeScript({ target, recipe, lean: true });
      assert.doesNotThrow(() => new Script(leanJs), `${target}/${effect}: lean JS syntax error`);
      assert.doesNotMatch(leanJs, /(?:from\s*|['"])node:/m);

      // Lean bundle includes active leaf and tree-shakes the other new leaf.
      if (effect === 'aurora-ribbon') {
        assert.match(leanJs, /function auroraRibbon\b/, `${target}: lean bundle missing auroraRibbon`);
        assert.doesNotMatch(leanJs, /function matrixGlyph\b/, `${target}: lean bundle leaked unused matrixGlyph`);
      } else {
        assert.match(leanJs, /function matrixGlyph\b/, `${target}: lean bundle missing matrixGlyph`);
        assert.doesNotMatch(leanJs, /function auroraRibbon\b/, `${target}: lean bundle leaked unused auroraRibbon`);
      }

      const fullJs = compileRuntimeScript({ target, recipe, bundleAllModules: true });
      assert.doesNotThrow(() => new Script(fullJs), `${target}/${effect}: full JS syntax error`);
      assert.match(fullJs, /function auroraRibbon\b/);
      assert.match(fullJs, /function matrixGlyph\b/);
    }
  }

  // Verify buildArtifacts writes all 3 files cleanly with resolved fields.
  const out = temporary(t);
  const written = await buildArtifacts({
    target: 'generic',
    out,
    recipe: {
      basePreset: 'imessage',
      backdrop: { ambient: 'aurora', effect: 'none' },
      typingFx: { effect: 'aurora-ribbon', anchor: 'composer-rim', intensity: 0.75, palette: 'native' },
      policy: { scope: 'bubbles+composer' },
    },
  });
  assert.equal(written.length, 3);
  assert.deepEqual(readdirSync(out).sort(), ['agent-bubbles.css', 'agent-bubbles.js', 'theme-pack.resolved.json']);
  const resolved = JSON.parse(readFileSync(join(out, 'theme-pack.resolved.json'), 'utf8')).resolved;
  assert.equal(resolved.backdrop.ambient, 'aurora');
  assert.equal(resolved.typingFx.effect, 'aurora-ribbon');
  const builtCss = readFileSync(join(out, 'agent-bubbles.css'), 'utf8');
  assert.ok(builtCss.includes('[data-ab-ambient="aurora"]'));
  assert.ok(builtCss.includes('[data-ab-typing="aurora-ribbon"]'));
  assert.ok(builtCss.includes('[data-ab-typing="matrix-glyph"]'));
  const builtJs = readFileSync(join(out, 'agent-bubbles.js'), 'utf8');
  assert.doesNotThrow(() => new Script(builtJs));
});

// ---------------------------------------------------------------------------
// 4. Headless Chromium Integration Tests
// ---------------------------------------------------------------------------

async function runBrowserSuite(createBubbleEngine) {
  const check = (cond, msg) => { if (!cond) throw new Error(msg); };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

  // Controllable prefers-reduced-motion media query matching browser event behavior.
  const nativeMatchMedia = window.matchMedia.bind(window);
  const reduceMotion = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? reduceMotion : nativeMatchMedia(query);

  const root = document.querySelector('#chat');
  const composer = document.querySelector('[data-ab-role="composer"]');
  const editor = composer.querySelector('[contenteditable]');

  function placeCaret() {
    editor.focus();
    const textNode = editor.firstChild || editor.appendChild(document.createTextNode('hello'));
    const range = document.createRange();
    range.setStart(textNode, textNode.length);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function luminance(color, mode) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = mode === 'dark' ? '#141421' : '#ffffff';
    ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data.slice(0, 3);
    const lin = v => v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
    return lin(r) * 0.2126 + lin(g) * 0.7152 + lin(b) * 0.0722;
  }

  function contrastRatio(fg, bg, mode) {
    const l1 = luminance(fg, mode);
    const l2 = luminance(bg, mode);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  const engine = createBubbleEngine(root, {
    basePreset: 'cyber-neon',
    mode: 'dark',
    effectRoot: document.body,
    backdrop: { ambient: 'aurora', effect: 'none', intensity: 0.4 },
    typingFx: { effect: 'aurora-ribbon', anchor: 'composer-rim', intensity: 1, palette: 'native' },
    mascot: { enabled: false },
    policy: { scope: 'bubbles+composer', quietOnDialog: true },
  }).mount();

  try {
    // 1. Aurora ambient backdrop mounts cleanly with pure CSS waves (zero <canvas>).
    const backdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="aurora"]');
    check(backdrop && backdrop.checkVisibility(), 'aurora backdrop did not mount visibly');
    check(backdrop.querySelectorAll('canvas').length === 0, 'aurora backdrop must not create canvas elements');
    check(backdrop.getAttribute('data-ab-backdrop-mode') === 'dark', 'aurora backdrop missing dark mode attribute');
    check(backdrop.getAttribute('data-ab-ambient-paused') === 'false', 'aurora backdrop should start unpaused');
    const beforeDark = getComputedStyle(backdrop, '::before');
    const afterDark = getComputedStyle(backdrop, '::after');
    check(beforeDark.backgroundImage.includes('gradient'), 'aurora ::before missing CSS gradient');
    check(afterDark.backgroundImage.includes('gradient'), 'aurora ::after missing CSS gradient');
    check(beforeDark.animationName.includes('ab-aurora-wave-a'), 'aurora ::before missing wave-a animation: ' + beforeDark.animationName);
    check(afterDark.animationName.includes('ab-aurora-wave-b'), 'aurora ::after missing wave-b animation: ' + afterDark.animationName);
    check(beforeDark.animationPlayState === 'running' && afterDark.animationPlayState === 'running', 'aurora waves should be running');

    // 2. aurora-ribbon emits ribbon wisps/sparks AND a flowing rim shimmer on input.
    let typingLayer = composer.querySelector('[data-ab-slot="typing-fx"]');
    check(typingLayer?.getAttribute('data-ab-typing') === 'aurora-ribbon', 'aurora-ribbon slot did not mount');
    editor.textContent = 'Northern lights';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    check(typingLayer.querySelectorAll(':scope > i').length > 0, 'aurora-ribbon did not emit spark motes on input');
    const rimEl = typingLayer.querySelector(':scope > b');
    check(rimEl != null, 'aurora-ribbon did not emit composer rim shimmer');
    check(rimEl.style.getPropertyValue('--ab-rim-x').endsWith('%'), 'aurora-ribbon rim missing --ab-rim-x');

    // Rapid send bursts stay capped (no runaway DOM growth).
    for (let k = 0; k < 14; k++) {
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }
    check(typingLayer.childElementCount <= 32, 'aurora-ribbon exceeded DOM cap: ' + typingLayer.childElementCount);
    check(typingLayer.querySelectorAll(':scope > b').length <= 2, 'aurora-ribbon rim elements leaked: ' + typingLayer.querySelectorAll(':scope > b').length);

    // Wait for CSS animationend self-cleanup and verify 0 leaked particle or rim nodes.
    await delay(1050);
    check(typingLayer.childElementCount === 0, 'aurora-ribbon leaked nodes after animationend: ' + typingLayer.childElementCount);

    // 3. Switch to matrix-glyph with caret anchor in dark mode, then light mode.
    const allowedGlyphs = new Set(['0', '1', '✦', '◈']);
    for (const mode of ['dark', 'light']) {
      engine.update({
        mode,
        typingFx: { effect: 'matrix-glyph', anchor: 'caret', intensity: 1, palette: 'native' },
      });
      const currentBackdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="aurora"]');
      check(currentBackdrop?.getAttribute('data-ab-backdrop-mode') === mode, `aurora backdrop did not switch to ${mode}`);
      typingLayer = composer.querySelector('[data-ab-slot="typing-fx"]');
      check(typingLayer?.getAttribute('data-ab-typing') === 'matrix-glyph', `matrix-glyph did not mount in ${mode}`);

      editor.textContent = '01 matrix ' + mode;
      placeCaret();
      await delay(150);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      const motes = [...typingLayer.querySelectorAll(':scope > i')];
      check(motes.length > 0, `matrix-glyph emitted 0 motes in ${mode}`);
      for (const mote of motes) {
        check(mote.children.length === 0, 'matrix-glyph must render via textContent only, never nested HTML');
        check(allowedGlyphs.has(mote.textContent), `unexpected matrix-glyph text: ${JSON.stringify(mote.textContent)}`);
        const cs = getComputedStyle(mote);
        check(cs.fontFamily.toLowerCase().includes('mono'), `matrix-glyph should use monospace font, got ${cs.fontFamily}`);
        const bg = mode === 'dark' ? '#141421' : '#ffffff';
        const ratio = contrastRatio(cs.color, bg, mode);
        check(ratio >= 4.5, `matrix-glyph contrast too low in ${mode}: ${ratio.toFixed(2)} (${cs.color} on ${bg})`);
      }
      if (mode === 'dark') {
        await delay(980);
        check(typingLayer.childElementCount === 0, 'matrix-glyph leaked motes after animationend: ' + typingLayer.childElementCount);
      }
    }

    // 4. prefers-reduced-motion: pauses aurora waves and suppresses typing FX particles.
    const activeBackdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="aurora"]');
    reduceMotion.matches = true;
    reduceMotion.dispatchEvent(new Event('change'));
    check(typingLayer.hidden && typingLayer.childElementCount === 0, 'reduced-motion did not hide & clear matrix-glyph');
    check(activeBackdrop.checkVisibility(), 'reduced-motion should keep aurora backdrop visible as a static ambient layer');
    check(activeBackdrop.getAttribute('data-ab-ambient-paused') === 'true', 'reduced-motion did not pause aurora attribute');
    check(getComputedStyle(activeBackdrop, '::before').animationPlayState === 'paused', 'reduced-motion did not pause aurora ::before');
    check(getComputedStyle(activeBackdrop, '::after').animationPlayState === 'paused', 'reduced-motion did not pause aurora ::after');

    await delay(150);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    check(typingLayer.childElementCount === 0, 'reduced-motion emitted particles on input/send');

    // Resume from reduced-motion and verify aurora-ribbon also respects reduced-motion cleanly.
    reduceMotion.matches = false;
    reduceMotion.dispatchEvent(new Event('change'));
    check(!typingLayer.hidden, 'typing layer did not resume after reduced-motion off');
    check(activeBackdrop.getAttribute('data-ab-ambient-paused') === 'false', 'aurora did not resume after reduced-motion off');
    check(getComputedStyle(activeBackdrop, '::before').animationPlayState === 'running', 'aurora ::before did not resume');

    // 5. policy.quietOnDialog / composer quiet state pauses aurora & suppresses typing FX.
    engine.setTypingFx({ effect: 'aurora-ribbon', anchor: 'caret', intensity: 1, palette: 'native' });
    typingLayer = composer.querySelector('[data-ab-slot="typing-fx"]');
    await delay(150);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    check(typingLayer.childElementCount > 0, 'aurora-ribbon did not emit before quiet test');

    composer.setAttribute('data-ab-composer-quiet', 'true');
    await delay(150);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    const layerAfterQuiet = composer.querySelector('[data-ab-slot="typing-fx"]');
    check(!layerAfterQuiet || (layerAfterQuiet.hidden && layerAfterQuiet.childElementCount === 0),
      'quiet composer still showed or emitted aurora-ribbon particles');
    const backdropAfterQuiet = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="aurora"]');
    check(backdropAfterQuiet?.getAttribute('data-ab-ambient-paused') === 'true', 'quiet composer did not pause aurora waves');
    check(getComputedStyle(backdropAfterQuiet, '::before').animationPlayState === 'paused', 'quiet composer left aurora ::before running');

    composer.removeAttribute('data-ab-composer-quiet');
    await delay(150);

    // 6. Zen mode pauses aurora waves and clears typing FX.
    engine.setZen(true);
    const backdropZen = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="aurora"]');
    check(backdropZen?.getAttribute('data-ab-ambient-paused') === 'true', 'Zen mode did not pause aurora waves');
    const typingZen = composer.querySelector('[data-ab-slot="typing-fx"]');
    check(!typingZen || (typingZen.hidden && typingZen.childElementCount === 0), 'Zen mode did not quiet typing FX');
    engine.setZen(false);
  } finally {
    // 7. Teardown leaves 0 managed DOM nodes behind and ignores subsequent input.
    engine.destroy();
    window.matchMedia = nativeMatchMedia;
  }

  check(document.querySelectorAll('[data-ab-managed="true"]').length === 0,
    'engine.destroy() leaked managed DOM nodes: ' + document.querySelectorAll('[data-ab-managed="true"]').length);
  check(!root.hasAttribute('data-ab-skin') && !root.hasAttribute('data-ab-runtime'),
    'engine.destroy() left owned root attributes');
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  check(document.querySelectorAll('[data-ab-managed="true"]').length === 0,
    'input after destroy() created managed DOM nodes');
  return true;
}

test('headless Chromium: aurora-ribbon, matrix-glyph, and aurora backdrop animate, respect reduced-motion/quiet, and tear down cleanly', browserRequired, async t => {
  const dir = temporary(t);
  writeFileSync(join(dir, 'theme.css'), compileThemeCss({ target: 'generic' }));
  const engineUrl = new URL('../src/core/engine.mjs', import.meta.url).href;
  writeFileSync(join(dir, 'probe.mjs'), `
    import { createBubbleEngine } from ${JSON.stringify(engineUrl)};
    window.__RUN_NEW_FX_SUITE__ = () => (${runBrowserSuite})(createBubbleEngine);
  `);
  writeFileSync(join(dir, 'fixture.html'), `<!doctype html>
    <meta charset="utf-8">
    <link rel="stylesheet" href="theme.css">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      #chat { position: relative; max-width: 640px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
      [data-ab-role="composer"] { position: relative; padding: 14px 16px; border-radius: 16px; }
      [contenteditable] { min-height: 24px; outline: none; }
    </style>
    <main id="chat">
      <div data-ab-role="user">Show me the northern lights!</div>
      <article data-ab-role="assistant">Aurora curtain waves and tasteful typing micro-sparks are active.</article>
      <form data-ab-role="composer"><div contenteditable="true"></div></form>
    </main>
    <script type="module" src="probe.mjs"></script>
  `);

  const page = await openTestPage(t, pathToFileURL(join(dir, 'fixture.html')).href, { monitor: true });
  await page.waitFor('typeof window.__RUN_NEW_FX_SUITE__ === "function"');
  const passed = await page.evaluate('window.__RUN_NEW_FX_SUITE__()');
  assert.equal(passed, true);
  assert.deepEqual(page.errors, [], `Unexpected browser errors: ${page.errors.join('; ')}`);
});

test('headless Chromium: compiled lean standalone IIFE mounts aurora + matrix-glyph and guards omitted leaves', browserRequired, async t => {
  const dir = temporary(t);
  const recipe = {
    basePreset: 'cyber-neon',
    mode: 'dark',
    backdrop: { ambient: 'aurora', effect: 'none' },
    typingFx: { effect: 'matrix-glyph', anchor: 'composer-rim', intensity: 0.9, palette: 'native' },
    mascot: { enabled: false },
    policy: { scope: 'bubbles+composer' },
  };
  writeFileSync(join(dir, 'theme.css'), compileThemeCss({ target: 'generic', recipe }));
  writeFileSync(join(dir, 'runtime.js'), compileRuntimeScript({ target: 'generic', recipe, lean: true, characterPack: false }));
  writeFileSync(join(dir, 'fixture.html'), `<!doctype html>
    <meta charset="utf-8">
    <link rel="stylesheet" href="theme.css">
    <div data-ab-role="user">Hello</div>
    <article data-ab-role="assistant">World</article>
    <form data-ab-role="composer"><textarea></textarea></form>
    <script src="runtime.js"></script>
  `);

  const page = await openTestPage(t, pathToFileURL(join(dir, 'fixture.html')).href, { monitor: true });
  await page.waitFor('window.__AGENT_BUBBLES__ != null');
  const result = await page.evaluate(`(() => {
    const api = window.__AGENT_BUBBLES__;
    const backdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="aurora"]');
    const typing = document.querySelector('[data-ab-slot="typing-fx"][data-ab-typing="matrix-glyph"]');
    const ta = document.querySelector('textarea');
    ta.value = '01';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const emitted = typing ? typing.querySelectorAll(':scope > i').length : 0;
    let leanRejected = false;
    try { api.setTypingFx({ effect: 'aurora-ribbon' }); } catch (e) { leanRejected = e instanceof RangeError; }
    api.destroy();
    return {
      hasBackdrop: Boolean(backdrop),
      hasTyping: Boolean(typing),
      emitted,
      leanRejected,
      leakedNodes: document.querySelectorAll('[data-ab-managed="true"]').length,
    };
  })()`);

  assert.equal(result.hasBackdrop, true);
  assert.equal(result.hasTyping, true);
  assert.ok(result.emitted > 0, 'Expected lean compiled matrix-glyph to emit particles');
  assert.equal(result.leanRejected, true, 'Expected lean bundle to reject omitted aurora-ribbon with RangeError');
  assert.equal(result.leakedNodes, 0);
  assert.deepEqual(page.errors, [], `Unexpected browser errors: ${page.errors.join('; ')}`);
});

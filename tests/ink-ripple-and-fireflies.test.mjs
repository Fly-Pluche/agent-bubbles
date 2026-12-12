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
import { BUILTIN_THEMES } from '../src/web-component.mjs';
import { I18N } from '../playground/i18n.mjs';
import { REMIX_MOODS, evaluateRecipeContrast, generateHarmoniousRemix } from '../playground/remix.mjs';
import { inkRipple } from '../src/modules/typing-fx/ink-ripple.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const NEW_TYPING_FX = 'ink-ripple';
const NEW_AMBIENT = 'fireflies';
const EXPECTED_DEVELOPER_CLASSICS = [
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

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-ink-fireflies-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ---------------------------------------------------------------------------
// 1. Registry, Manifest, Schema, TypeScript, i18n, and Remix Parity
// ---------------------------------------------------------------------------

test('registry, manifest, schema, types (incl. 10 Developer Classics), i18n, and remix moods stay in sync for ink-ripple and fireflies', () => {
  assert.ok(REGISTRY.typingFx.includes(NEW_TYPING_FX), 'REGISTRY.typingFx missing ink-ripple');
  assert.ok(REGISTRY.ambient.includes(NEW_AMBIENT), 'REGISTRY.ambient missing fireflies');

  const manifest = getThemePackManifest();
  assert.deepEqual(manifest.typingFx.effects, REGISTRY.typingFx);
  assert.deepEqual(manifest.backdrops.ambient, REGISTRY.ambient);

  const schema = JSON.parse(readFileSync(new URL('../schemas/recipe.schema.json', import.meta.url), 'utf8'));
  assert.deepEqual(schema.$defs.TypingFxConfig.properties.effect.enum, [...REGISTRY.typingFx]);
  assert.deepEqual(schema.$defs.BackdropConfig.properties.ambient.enum, [...REGISTRY.ambient]);

  const dts = readFileSync(new URL('../types/index.d.ts', import.meta.url), 'utf8');
  const typingUnion = /export\s+type\s+TypingFxEffect\s*=([\s\S]*?);/.exec(dts)?.[1] || '';
  const ambientUnion = /export\s+type\s+BackdropAmbient\s*=([\s\S]*?);/.exec(dts)?.[1] || '';
  const classicUnion = /export\s+type\s+DeveloperClassicThemeId\s*=([\s\S]*?);/.exec(dts)?.[1] || '';
  assert.ok(typingUnion.includes(`'${NEW_TYPING_FX}'`), 'TypingFxEffect missing ink-ripple');
  assert.ok(ambientUnion.includes(`'${NEW_AMBIENT}'`), 'BackdropAmbient missing fireflies');
  for (const classicId of EXPECTED_DEVELOPER_CLASSICS) {
    assert.ok(Object.hasOwn(BUILTIN_THEMES, classicId), `BUILTIN_THEMES missing classic ${classicId}`);
    assert.ok(classicUnion.includes(`'${classicId}'`), `DeveloperClassicThemeId missing '${classicId}'`);
  }

  assert.equal(I18N.en.options[NEW_TYPING_FX], 'Ink ripple');
  assert.equal(I18N.zh.options[NEW_TYPING_FX], '墨韵涟漪');
  assert.equal(I18N.en.options[NEW_AMBIENT], 'Summer fireflies');
  assert.equal(I18N.zh.options[NEW_AMBIENT], '萤火夏夜');

  // Remix moods include ink-ripple and fireflies cleanly and pass strict validation + WCAG AA.
  const inkMoods = REMIX_MOODS.filter(mood => mood.typingFx.includes(NEW_TYPING_FX));
  const fireflyMoods = REMIX_MOODS.filter(mood => mood.ambient.includes(NEW_AMBIENT));
  assert.ok(inkMoods.length >= 2, 'Expected ink-ripple in curated remix moods');
  assert.ok(fireflyMoods.length >= 2, 'Expected fireflies in curated remix moods');
  for (const mood of [...new Set([...inkMoods, ...fireflyMoods])]) {
    const idx = REMIX_MOODS.indexOf(mood);
    const { recipe } = generateHarmoniousRemix({}, {
      random: () => (idx + 0.01) / REMIX_MOODS.length,
    });
    assert.equal(validateRecipe(recipe, { strict: true }).valid, true, `Remix mood ${mood.id} failed strict validation`);
    assert.equal(evaluateRecipeContrast(recipe, { mode: mood.previewMode }).pass, true, `Remix mood ${mood.id} failed WCAG AA`);
  }
});

test('ink-ripple and fireflies sources are 100% browser-safe with zero node:* imports, innerHTML, or timers', () => {
  const files = [
    '../src/modules/typing-fx/ink-ripple.mjs',
    '../src/modules/typing-fx/typing-fx.mjs',
    '../src/modules/backdrop/backdrop.mjs',
    '../src/core/registry.mjs',
    '../playground/i18n.mjs',
    '../playground/remix.mjs',
  ];
  for (const rel of files) {
    const source = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /\b(?:from|import\s*\()\s*['"]node:/, `${rel} must not import node:*`);
    assert.doesNotMatch(source, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|eval|new\s+Function)\b/, `${rel} must not use unsafe HTML/eval APIs`);
    assert.doesNotMatch(source, /\b(?:setInterval|setTimeout)\b/, `${rel} must not allocate timers`);
  }

  // Verify ink-ripple spec directly in dark and light modes.
  for (const mode of ['dark', 'light']) {
    const seenKinds = new Set();
    for (let i = 0; i < 16; i++) {
      const spec = inkRipple({ mode });
      seenKinds.add(spec.kind);
      assert.match(spec.color, /^#[0-9a-f]{6}$/i);
      assert.ok(spec.spread > 0 && spec.lift > 0);
      assert.equal(spec.glyph, undefined);
      assert.equal(typeof spec.easing, 'string');
    }
    assert.deepEqual([...seenKinds].sort(), ['droplet', 'outer', 'ring']);
  }
});

// ---------------------------------------------------------------------------
// 2. Normalization, Strict Validation & Share Link Round-Trip
// ---------------------------------------------------------------------------

test('normalizeRecipe, strict validateRecipe, and share links round-trip ink-ripple and fireflies', async () => {
  const cases = [
    {
      basePreset: 'paper-journal',
      mode: 'light',
      backdrop: { ambient: 'fireflies', effect: 'none', intensity: 0.4 },
      typingFx: { effect: 'ink-ripple', anchor: 'caret', intensity: 0.85, palette: 'native' },
      policy: { scope: 'bubbles+composer', quietOnDialog: true },
    },
    {
      basePreset: 'imessage',
      mode: 'dark',
      backdrop: { ambient: 'fireflies', effect: 'starlight', intensity: 0.35 },
      typingFx: { effect: 'ink-ripple', anchor: 'composer-rim', intensity: 0.75, palette: 'custom', accent: '#c7d2fe' },
      policy: { scope: 'bubbles+composer', quietOnDialog: true },
    },
    {
      basePreset: 'cyber-neon',
      mode: 'dark',
      backdrop: { ambient: 'fireflies', effect: 'none' },
      typingFx: { effect: 'ink-ripple', anchor: 'caret', intensity: 0.9, palette: 'follow-model' },
      policy: { scope: 'composer-only' },
    },
  ];

  for (const input of cases) {
    const normalized = normalizeRecipe(input, { strict: true });
    assert.equal(normalized.backdrop.ambient, 'fireflies');
    assert.equal(normalized.typingFx.effect, 'ink-ripple');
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
// 3. Compilation, Lean Tree-Shaking & Distribution Artifacts Across All 4 Targets
// ---------------------------------------------------------------------------

test('compileThemeCss, lean/full compileRuntimeScript, and buildArtifacts support ink-ripple and fireflies across all 4 targets', async t => {
  const targets = getThemePackManifest().targets;
  assert.deepEqual(targets, ['generic', 'antigravity', 'codex', 'dsh']);

  for (const target of targets) {
    const inkRecipe = {
      basePreset: 'paper-journal',
      mode: 'dark',
      backdrop: { ambient: 'fireflies', effect: 'none' },
      typingFx: { effect: 'ink-ripple', anchor: 'caret', intensity: 0.85, palette: 'native' },
      mascot: { enabled: false },
      policy: { scope: 'bubbles+composer' },
    };

    const css = compileThemeCss({ target, recipe: inkRecipe });
    assert.ok(css.includes('[data-ab-ambient="fireflies"]'), `${target}: missing fireflies ambient CSS`);
    assert.ok(css.includes('@keyframes ab-firefly-drift-a'), `${target}: missing firefly drift-a keyframes`);
    assert.ok(css.includes('@keyframes ab-firefly-drift-b'), `${target}: missing firefly drift-b keyframes`);
    assert.ok(css.includes('@keyframes ab-firefly-drift-c'), `${target}: missing firefly drift-c keyframes`);
    assert.ok(css.includes('[data-ab-typing="ink-ripple"]'), `${target}: missing ink-ripple CSS`);
    assert.ok(css.includes('@keyframes ab-ink-ring'), `${target}: missing ab-ink-ring keyframes`);
    assert.ok(css.includes('@keyframes ab-ink-ring-outer'), `${target}: missing ab-ink-ring-outer keyframes`);
    assert.ok(css.includes('prefers-reduced-motion: reduce'), `${target}: missing reduced-motion CSS guard`);
    assert.doesNotMatch(css, /@import\s/, `${target}: uninlined @import in compiled CSS`);
    assert.doesNotMatch(css, /\bundefined\b/, `${target}: undefined token in compiled CSS`);

    // Lean bundle for ink-ripple includes inkRipple and tree-shakes unused typing FX leaves.
    const leanInkJs = compileRuntimeScript({ target, recipe: inkRecipe, lean: true });
    assert.doesNotThrow(() => new Script(leanInkJs), `${target}: lean ink-ripple JS syntax error`);
    assert.doesNotMatch(leanInkJs, /(?:from\s*|['"])node:/m);
    assert.match(leanInkJs, /function inkRipple\b/, `${target}: lean bundle missing inkRipple`);
    assert.doesNotMatch(leanInkJs, /function auroraRibbon\b/, `${target}: lean bundle leaked unused auroraRibbon`);
    assert.doesNotMatch(leanInkJs, /function matrixGlyph\b/, `${target}: lean bundle leaked unused matrixGlyph`);
    assert.doesNotMatch(leanInkJs, /function sakuraBurst\b/, `${target}: lean bundle leaked unused sakuraBurst`);

    // Lean bundle for a different typing FX tree-shakes inkRipple cleanly.
    const leanOtherJs = compileRuntimeScript({
      target,
      recipe: {
        ...inkRecipe,
        typingFx: { effect: 'aurora-ribbon', anchor: 'composer-rim', intensity: 0.7, palette: 'native' },
      },
      lean: true,
    });
    assert.doesNotThrow(() => new Script(leanOtherJs), `${target}: lean aurora-ribbon JS syntax error`);
    assert.match(leanOtherJs, /function auroraRibbon\b/, `${target}: lean bundle missing auroraRibbon`);
    assert.doesNotMatch(leanOtherJs, /function inkRipple\b/, `${target}: lean bundle leaked unused inkRipple`);

    // Full bundle includes all typing FX leaves including inkRipple.
    const fullJs = compileRuntimeScript({ target, recipe: inkRecipe, bundleAllModules: true });
    assert.doesNotThrow(() => new Script(fullJs), `${target}: full JS syntax error`);
    assert.match(fullJs, /function inkRipple\b/);
    assert.match(fullJs, /function auroraRibbon\b/);
    assert.match(fullJs, /function matrixGlyph\b/);
  }

  const out = temporary(t);
  const written = await buildArtifacts({
    target: 'generic',
    out,
    recipe: {
      basePreset: 'paper-journal',
      backdrop: { ambient: 'fireflies', effect: 'none' },
      typingFx: { effect: 'ink-ripple', anchor: 'caret', intensity: 0.8, palette: 'native' },
      policy: { scope: 'bubbles+composer' },
    },
  });
  assert.equal(written.length, 3);
  assert.deepEqual(readdirSync(out).sort(), ['agent-bubbles.css', 'agent-bubbles.js', 'theme-pack.resolved.json']);
  const resolved = JSON.parse(readFileSync(join(out, 'theme-pack.resolved.json'), 'utf8')).resolved;
  assert.equal(resolved.backdrop.ambient, 'fireflies');
  assert.equal(resolved.typingFx.effect, 'ink-ripple');
  assert.doesNotThrow(() => new Script(readFileSync(join(out, 'agent-bubbles.js'), 'utf8')));
});

// ---------------------------------------------------------------------------
// 4. Headless Chromium Integration Tests
// ---------------------------------------------------------------------------

async function runBrowserSuite(createBubbleEngine) {
  const check = (cond, msg) => { if (!cond) throw new Error(msg); };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

  // Controllable prefers-reduced-motion media query.
  const nativeMatchMedia = window.matchMedia.bind(window);
  const reduceMotion = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? reduceMotion : nativeMatchMedia(query);

  // Controllable document.hidden for !pageVisible verification.
  let simulatedHidden = false;
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => simulatedHidden,
  });

  const root = document.querySelector('#chat');
  const composer = document.querySelector('[data-ab-role="composer"]');
  const editor = composer.querySelector('[contenteditable]');

  function placeCaret() {
    editor.focus();
    const textNode = editor.firstChild || editor.appendChild(document.createTextNode('calligraphy'));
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
    basePreset: 'paper-journal',
    mode: 'dark',
    effectRoot: document.body,
    backdrop: { ambient: 'fireflies', effect: 'none', intensity: 0.4 },
    typingFx: { effect: 'ink-ripple', anchor: 'caret', intensity: 1, palette: 'native' },
    mascot: { enabled: false },
    policy: { scope: 'bubbles+composer', quietOnDialog: true },
  }).mount();

  try {
    // 1. Fireflies ambient backdrop mounts cleanly in pure CSS with zero <canvas> and fixed-count motes.
    const backdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="fireflies"]');
    check(backdrop && backdrop.checkVisibility(), 'fireflies backdrop did not mount visibly');
    check(backdrop.querySelectorAll('canvas').length === 0, 'fireflies backdrop must not create canvas elements');
    check(backdrop.getAttribute('data-ab-backdrop-mode') === 'dark', 'fireflies backdrop missing dark mode attribute');
    check(backdrop.getAttribute('data-ab-ambient-paused') === 'false', 'fireflies backdrop should start unpaused');

    const fireflyWrapper = backdrop.querySelector('[data-ab-managed="true"][data-ab-fireflies="ambient"]');
    check(fireflyWrapper != null, 'fireflies ambient wrapper missing');
    const flies = [...fireflyWrapper.querySelectorAll(':scope > i')];
    check(flies.length === 14, 'Expected fixed 14 firefly motes, got ' + flies.length);
    check(flies.some(f => f.dataset.abTone === 'gold') && flies.some(f => f.dataset.abTone === 'emerald'),
      'Expected both warm-gold and emerald firefly tones');

    const hazeBefore = getComputedStyle(backdrop, '::before');
    const hazeAfter = getComputedStyle(backdrop, '::after');
    check(hazeBefore.animationName.includes('ab-fireflies-haze-a'), 'fireflies ::before missing haze-a animation');
    check(hazeAfter.animationName.includes('ab-fireflies-haze-b'), 'fireflies ::after missing haze-b animation');
    check(hazeBefore.animationPlayState === 'running' && hazeAfter.animationPlayState === 'running', 'fireflies haze should be running');
    for (const fly of flies) {
      const cs = getComputedStyle(fly);
      check(cs.animationName.includes('ab-firefly-drift-'), 'firefly mote missing drift animation: ' + cs.animationName);
      check(cs.animationPlayState === 'running', 'firefly mote should be running');
    }

    // 2. ink-ripple emits concentric rings + rim ripple in dark and light modes, enforces cap, and self-cleans on animationend.
    for (const mode of ['dark', 'light']) {
      engine.update({
        mode,
        typingFx: { effect: 'ink-ripple', anchor: mode === 'dark' ? 'caret' : 'composer-rim', intensity: 1, palette: 'native' },
      });
      const currentBackdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="fireflies"]');
      check(currentBackdrop?.getAttribute('data-ab-backdrop-mode') === mode, `fireflies backdrop did not switch to ${mode}`);
      const typingLayer = composer.querySelector('[data-ab-slot="typing-fx"]');
      check(typingLayer?.getAttribute('data-ab-typing') === 'ink-ripple', `ink-ripple did not mount in ${mode}`);

      editor.textContent = 'Sumi ink ripple ' + mode;
      placeCaret();
      await delay(150);
      editor.dispatchEvent(new Event('input', { bubbles: true }));

      const motes = [...typingLayer.querySelectorAll(':scope > i')];
      check(motes.length > 0, `ink-ripple emitted 0 motes in ${mode}`);
      const rimEl = typingLayer.querySelector(':scope > b');
      check(rimEl != null, `ink-ripple missing rim ripple in ${mode}`);
      check(rimEl.style.getPropertyValue('--ab-rim-x').endsWith('%'), `ink-ripple rim missing --ab-rim-x in ${mode}`);

      const bg = mode === 'dark' ? '#141421' : '#ffffff';
      for (const mote of motes) {
        check(mote.children.length === 0, 'ink-ripple must never inject nested HTML');
        const cs = getComputedStyle(mote);
        check(cs.animationName.includes('ab-ink-'), `ink-ripple mote missing ab-ink-* animation in ${mode}: ${cs.animationName}`);
        const ratio = contrastRatio(cs.color, bg, mode);
        check(ratio >= 4.5, `ink-ripple native contrast too low in ${mode}: ${ratio.toFixed(2)} (${cs.color} on ${bg})`);
      }

      if (mode === 'dark') {
        // Rapid send bursts stay capped (zero runaway DOM growth).
        for (let k = 0; k < 14; k++) {
          editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        }
        check(typingLayer.childElementCount <= 32, 'ink-ripple exceeded DOM cap: ' + typingLayer.childElementCount);
        check(typingLayer.querySelectorAll(':scope > b').length <= 2, 'ink-ripple rim elements leaked');
      }

      // Wait for CSS animationend self-cleanup (max duration 880ms + 70ms delay = 950ms).
      await delay(1120);
      check(typingLayer.childElementCount === 0, `ink-ripple leaked nodes after animationend in ${mode}: ${typingLayer.childElementCount}`);
    }

    // 3. prefers-reduced-motion pauses fireflies (still visible statically) and suppresses ink-ripple.
    const activeBackdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="fireflies"]');
    const activeFly = activeBackdrop.querySelector('[data-ab-fireflies="ambient"] > i');
    const typingLayer = composer.querySelector('[data-ab-slot="typing-fx"]');

    reduceMotion.matches = true;
    reduceMotion.dispatchEvent(new Event('change'));
    check(typingLayer.hidden && typingLayer.childElementCount === 0, 'reduced-motion did not hide & clear ink-ripple');
    check(activeBackdrop.checkVisibility(), 'reduced-motion should keep fireflies backdrop statically visible');
    check(activeBackdrop.getAttribute('data-ab-ambient-paused') === 'true', 'reduced-motion did not pause fireflies attribute');
    check(getComputedStyle(activeBackdrop, '::before').animationPlayState === 'paused', 'reduced-motion did not pause fireflies ::before');
    check(getComputedStyle(activeFly).animationPlayState === 'paused', 'reduced-motion did not pause firefly motes');

    await delay(150);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    check(typingLayer.childElementCount === 0, 'reduced-motion emitted ink-ripple motes');

    reduceMotion.matches = false;
    reduceMotion.dispatchEvent(new Event('change'));
    check(!typingLayer.hidden, 'ink-ripple did not resume after reduced-motion off');
    check(activeBackdrop.getAttribute('data-ab-ambient-paused') === 'false', 'fireflies did not resume after reduced-motion off');
    check(getComputedStyle(activeFly).animationPlayState === 'running', 'firefly motes did not resume running');

    // 4. composerQuiet pauses fireflies and suppresses ink-ripple.
    await delay(150);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    check(typingLayer.childElementCount > 0, 'ink-ripple did not emit before quiet test');

    composer.setAttribute('data-ab-composer-quiet', 'true');
    await delay(150);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    const layerAfterQuiet = composer.querySelector('[data-ab-slot="typing-fx"]');
    check(!layerAfterQuiet || (layerAfterQuiet.hidden && layerAfterQuiet.childElementCount === 0),
      'composerQuiet still showed or emitted ink-ripple particles');
    const backdropAfterQuiet = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="fireflies"]');
    check(backdropAfterQuiet?.getAttribute('data-ab-ambient-paused') === 'true', 'composerQuiet did not pause fireflies');
    check(getComputedStyle(backdropAfterQuiet.querySelector('[data-ab-fireflies="ambient"] > i')).animationPlayState === 'paused',
      'composerQuiet left firefly motes running');

    composer.removeAttribute('data-ab-composer-quiet');
    await delay(150);

    // 5. Zen mode pauses fireflies and clears ink-ripple.
    engine.setZen(true);
    const backdropZen = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="fireflies"]');
    check(backdropZen?.getAttribute('data-ab-ambient-paused') === 'true', 'Zen mode did not pause fireflies');
    check(getComputedStyle(backdropZen.querySelector('[data-ab-fireflies="ambient"] > i')).animationPlayState === 'paused',
      'Zen mode left firefly motes running');
    const typingZen = composer.querySelector('[data-ab-slot="typing-fx"]');
    check(!typingZen || (typingZen.hidden && typingZen.childElementCount === 0), 'Zen mode did not quiet ink-ripple');
    engine.setZen(false);
    check(backdropZen?.getAttribute('data-ab-ambient-paused') === 'false', 'fireflies did not resume after Zen off');

    // 6. !pageVisible (document.hidden + visibilitychange) pauses/hides fireflies & ink-ripple cleanly.
    simulatedHidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    const backdropHidden = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="fireflies"]');
    check(backdropHidden?.hidden === true, '!pageVisible did not hide fireflies backdrop');
    check(backdropHidden?.getAttribute('data-ab-ambient-paused') === 'true', '!pageVisible did not pause fireflies');
    const typingHidden = composer.querySelector('[data-ab-slot="typing-fx"]');
    check(!typingHidden || (typingHidden.hidden && typingHidden.childElementCount === 0), '!pageVisible did not quiet ink-ripple');

    simulatedHidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    check(backdropHidden?.hidden === false, 'pageVisible did not unhide fireflies backdrop');
    check(backdropHidden?.getAttribute('data-ab-ambient-paused') === 'false', 'pageVisible did not resume fireflies');
  } finally {
    // 7. Teardown leaves 0 managed DOM nodes behind and ignores subsequent input.
    engine.destroy();
    window.matchMedia = nativeMatchMedia;
    delete document.hidden;
  }

  check(document.querySelectorAll('[data-ab-managed="true"]').length === 0,
    'engine.destroy() leaked managed DOM nodes: ' + document.querySelectorAll('[data-ab-managed="true"]').length);
  check(document.querySelectorAll('[data-ab-fireflies]').length === 0,
    'engine.destroy() leaked fireflies nodes');
  check(!root.hasAttribute('data-ab-skin') && !root.hasAttribute('data-ab-runtime'),
    'engine.destroy() left owned root attributes');
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  check(document.querySelectorAll('[data-ab-managed="true"]').length === 0,
    'input after destroy() created managed DOM nodes');
  return true;
}

test('headless Chromium: ink-ripple and fireflies animate, respect reduced-motion/quiet/zen/!pageVisible, and tear down cleanly', browserRequired, async t => {
  const dir = temporary(t);
  writeFileSync(join(dir, 'theme.css'), compileThemeCss({ target: 'generic' }));
  const engineUrl = new URL('../src/core/engine.mjs', import.meta.url).href;
  writeFileSync(join(dir, 'probe.mjs'), `
    import { createBubbleEngine } from ${JSON.stringify(engineUrl)};
    window.__RUN_INK_FIREFLIES_SUITE__ = () => (${runBrowserSuite})(createBubbleEngine);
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
      <div data-ab-role="user">Show me ink ripples under summer fireflies.</div>
      <article data-ab-role="assistant">Sumi-ink concentric rings and serene bioluminescent fireflies are active.</article>
      <form data-ab-role="composer"><div contenteditable="true"></div></form>
    </main>
    <script type="module" src="probe.mjs"></script>
  `);

  const page = await openTestPage(t, pathToFileURL(join(dir, 'fixture.html')).href, { monitor: true });
  await page.waitFor('typeof window.__RUN_INK_FIREFLIES_SUITE__ === "function"');
  const passed = await page.evaluate('window.__RUN_INK_FIREFLIES_SUITE__()');
  assert.equal(passed, true);
  assert.deepEqual(page.errors, [], `Unexpected browser errors: ${page.errors.join('; ')}`);
});

test('headless Chromium: compiled lean standalone IIFE mounts fireflies + ink-ripple and guards omitted leaves', browserRequired, async t => {
  const dir = temporary(t);
  const recipe = {
    basePreset: 'paper-journal',
    mode: 'dark',
    backdrop: { ambient: 'fireflies', effect: 'none' },
    typingFx: { effect: 'ink-ripple', anchor: 'composer-rim', intensity: 0.9, palette: 'native' },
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
    const backdrop = document.querySelector('[data-ab-layer="backdrop"][data-ab-ambient="fireflies"]');
    const fireflyCount = backdrop ? backdrop.querySelectorAll('[data-ab-fireflies="ambient"] > i').length : 0;
    const typing = document.querySelector('[data-ab-slot="typing-fx"][data-ab-typing="ink-ripple"]');
    const ta = document.querySelector('textarea');
    ta.value = 'ink';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const emitted = typing ? typing.querySelectorAll(':scope > i').length : 0;
    const hasRim = typing ? typing.querySelectorAll(':scope > b').length > 0 : false;
    let leanRejected = false;
    try { api.setTypingFx({ effect: 'aurora-ribbon' }); } catch (e) { leanRejected = e instanceof RangeError; }
    api.destroy();
    return {
      hasBackdrop: Boolean(backdrop),
      fireflyCount,
      hasTyping: Boolean(typing),
      emitted,
      hasRim,
      leanRejected,
      leakedNodes: document.querySelectorAll('[data-ab-managed="true"]').length,
    };
  })()`);

  assert.equal(result.hasBackdrop, true);
  assert.equal(result.fireflyCount, 14);
  assert.equal(result.hasTyping, true);
  assert.ok(result.emitted > 0, 'Expected lean compiled ink-ripple to emit concentric rings');
  assert.equal(result.hasRim, true, 'Expected lean compiled ink-ripple to emit rim ripple');
  assert.equal(result.leanRejected, true, 'Expected lean bundle to reject omitted aurora-ribbon with RangeError');
  assert.equal(result.leakedNodes, 0);
  assert.deepEqual(page.errors, [], `Unexpected browser errors: ${page.errors.join('; ')}`);
});

import test from 'node:test';
import { browser, openTestPage, browserRequired } from './chromium.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Script } from 'node:vm';
import { compileRuntimeScript, compileThemeCss } from '../src/index.mjs';
import { BUILTIN_PRESETS, DEFAULT_RECIPE, normalizeRecipe, recipeToCssVars } from '../src/core/recipe.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';

const pkgVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const presetIds = ['imessage', 'winter-snow', 'qq-chibi', 'sakura-breeze', 'pixel-retro', 'cyber-neon', 'paper-journal'];
const recipe = {
  basePreset: 'cyber-neon',
  surface: { opacity: 0.55, blur: 12 },
  backdrop: { effect: 'snowfall', respectHostNative: false, intensity: 0.5 },
  typingFx: { effect: 'sparkles', anchor: 'caret' },
  ornaments: { tail: 'persona-chibi', innerFx: 'corner-frost', cornerCharm: 'washi-tape', composerTop: 'persona-ears' },
  mascot: { enabled: true, assetPack: 'builtin-svg', assistantPlacement: 'pop-out', composerPlacement: 'top-left' },
  policy: { scope: 'bubbles+composer' },
};

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-modular-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('each of the seven v2 presets normalizes strictly and round-trips through JSON', () => {
  assert.deepEqual(Object.keys(BUILTIN_PRESETS).sort(), [...presetIds].sort());
  for (const basePreset of presetIds) {
    const normalized = normalizeRecipe({ basePreset }, { strict: true });
    assert.equal(normalized.basePreset, basePreset);
    assert.deepEqual(normalizeRecipe(JSON.parse(JSON.stringify(normalized)), { strict: true }), normalized);
  }
});

test('legacy options and role overrides merge onto preset defaults without changing other recipes', () => {
  const old = normalizeRecipe({
    skin: 'winter-snow', persona: 'claude', mode: 'dark', status: 'thinking',
    scope: 'bubbles+composer', snowfall: 'off', showComposerMascot: false,
    customAvatars: { claude: { thinking: './untitled.webp' } },
  });
  assert.equal(old.basePreset, 'winter-snow');
  assert.deepEqual([old.persona, old.mode, old.status], ['claude', 'dark', 'thinking']);
  assert.equal(old.policy.scope, 'bubbles+composer');
  assert.equal(old.backdrop.effect, 'none');
  assert.equal(old.mascot.composerPlacement, 'off');
  assert.equal(old.mascot.customAvatars.claude.thinking, './untitled.webp');

  const mix = normalizeRecipe({ ...recipe, surface: { ...recipe.surface, user: { opacity: 0 } } }, { strict: true });
  assert.equal(mix.surface.shape, normalizeRecipe({ basePreset: 'cyber-neon' }).surface.shape);
  const vars = recipeToCssVars(mix);
  assert.equal(Number(vars['--ab-user-opacity']), 0);
  assert.equal(Number(vars['--ab-assistant-opacity']), 0.55);
  assert.equal(Number(vars['--ab-composer-opacity']), 0.55);
  assert.equal(DEFAULT_RECIPE.surface.user?.opacity === 0, false);
});

test('numeric bounds, strict enum rejection and browser fallback', () => {
  const clamped = normalizeRecipe({
    surface: { opacity: -4, blur: 90, borderOpacity: 3, assistant: { blur: -1 } },
    backdrop: { dim: 9, intensity: -1 }, typingFx: { intensity: 7 }, mascot: { scale: 0 },
  });
  assert.deepEqual([clamped.surface.opacity, clamped.surface.blur, clamped.surface.borderOpacity], [0, 24, 1]);
  assert.deepEqual([clamped.backdrop.dim, clamped.backdrop.intensity, clamped.typingFx.intensity], [0.9, 0, 1]);
  assert.equal(clamped.surface.assistant.blur, 0);
  assert.equal(clamped.mascot.scale, 0.6);
  assert.equal(normalizeRecipe({ mascot: { scale: 3 } }).mascot.scale, 1.5);
  for (const invalid of [
    { basePreset: 'missing' }, { surface: { shape: 'hexagon' } },
    { ornaments: { composerTop: 'missing' } }, { policy: { scope: 'everywhere' } },
    { backdrop: { effect: 'fog' } }, { typingFx: { anchor: 'pointer' } },
  ]) {
    assert.throws(() => normalizeRecipe(invalid, { strict: true }), TypeError);
    assert.doesNotThrow(() => normalizeRecipe(invalid));
  }
});

test('user model rules match keyword and regex aliases alongside original model routing', () => {
  const bindings = [
    { id: 'qwen', name: 'Qwen', match: ['qwen', '/^qw-[0-9]+$/i'], character: 'qwen', accent: '#7649ce' },
    { id: 'lab', name: 'Lab Model', match: ['lighthouse'], character: 'claude', accent: '#664433' },
  ];
  assert.equal(matchModel('Qwen 3.8', bindings).id, 'qwen');
  assert.equal(matchModel('QW-17', bindings).id, 'qwen');
  assert.equal(matchModel('Host Lighthouse 5', bindings).id, 'lab');
  assert.equal(matchModel('Gemini 4', bindings).id, 'gemini');
  assert.equal(matchModel('Unknown', bindings, null), null);
});

for (const target of ['generic', 'antigravity']) {
  test('mixed modules compile into standalone browser CSS and JS for ' + target, () => {
    const options = { recipe, target };
    const js = compileRuntimeScript(options);
    assert.ok(js.startsWith(`/*! agent-bubbles v${pkgVersion} | MIT License */`));
    assert.doesNotMatch(js, /data:image\/webp|Bundled WebP portraits: AI Gijinka/);
    assert.doesNotThrow(() => new Script(js));
    assert.doesNotMatch(js, /^\s*(?:export\s|import\s)|\b(?:require|import)\s*\(|(?:from\s*|['"])node:/m);
    const css = compileThemeCss(options);
    assert.ok(css.startsWith(`/*! agent-bubbles v${pkgVersion} | MIT License */`));
    assert.doesNotMatch(compileThemeCss({ target }), /:\s*(?:null|undefined)\s*;/);
    for (const role of ['user', 'assistant', 'composer']) {
      assert.ok(css.includes('--ab-' + role + '-opacity'), role);
      assert.ok(css.includes('--ab-' + role + '-border-opacity'), role);
    }
    assert.ok(css.includes('color-mix('));
  });
}

test('WebP assets and their attribution follow the selected mascot pack', () => {
  for (const [enabled, assetPack, bundleAllModules, expected] of [
    [false, 'builtin-chibi', false, false], [true, 'builtin-svg', false, false],
    [true, 'builtin-chibi', false, true], [false, 'builtin-svg', true, true],
  ]) {
    const js = compileRuntimeScript({ recipe: { mascot: { enabled, assetPack } }, bundleAllModules });
    assert.equal(js.includes('data:image/webp'), expected);
    assert.equal(js.includes('Bundled WebP portraits: AI Gijinka'), expected);
  }
});

test('export-recipe loads a JSON base, applies flags and accepts the exported recipe again', t => {
  const dir = temporary(t);
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
  writeFileSync(join(dir, 'input.json'), JSON.stringify(recipe));
  run('export-recipe', '--recipe', 'input.json', '--user-opacity', '0', '--opacity', '0.65',
    '--blur', '10', '--backdrop', 'sakura-rain', '--typing-fx', 'pixel-pop',
    '--inner-fx', 'hud-reticle', '--restraint', 'full', '--out', 'output.json');
  const mix = JSON.parse(readFileSync(join(dir, 'output.json'), 'utf8'));
  assert.equal(mix.basePreset, 'cyber-neon');
  assert.equal(mix.surface.user.opacity, 0);
  assert.equal(mix.surface.opacity, 0.65);
  assert.equal(mix.surface.blur, 10);
  assert.equal(mix.backdrop.effect, 'sakura-rain');
  assert.equal(mix.typingFx.effect, 'pixel-pop');
  assert.equal(mix.ornaments.innerFx, 'hud-reticle');
  assert.equal(mix.ornaments.cornerCharm, 'washi-tape');
  assert.equal(mix.policy.assistantRestraint, 'full');
  assert.deepEqual(JSON.parse(run('export-recipe', '--recipe', 'output.json')), mix);
});

if (process.env.CI === 'true') assert.ok(browser, 'CI requires Chromium. Install it or set CHROME_BINARY.');

async function runBrowserProbe(t, dir) {
  const page = await openTestPage(t, pathToFileURL(join(dir, 'fixture.html')).href);
  const result = await page.waitFor('document.querySelector("output")?.dataset.result');
  assert.deepEqual(JSON.parse(decodeURIComponent(result)), []);
}

// This probe runs in a disposable real browser, so selectors, painting, events and
// MutationObservers exercise the exact standalone file that would be installed.
async function browserChecks() {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const waitForObserver = () => new Promise(resolve => setTimeout(resolve, 180));
  const all = selector => [...document.querySelectorAll(selector)];
  const composer = document.querySelector('.surface-composer');
  const assistant = document.querySelector('#final');
  const user = document.querySelector('.agy-user-bubble');
  const root = document.documentElement;
  const api = window.__AGENT_BUBBLES__;
  check(api, 'IIFE did not install a runtime');
  const slot = (host, name) => host.querySelector(':scope > [data-ab-managed="true"][data-ab-slot="' + name + '"]');
  const hasBadge = host => host.querySelector(':scope > [data-ab-managed="true"][data-ab-badge]');
  check(root.dataset.abSkin === 'cyber-neon', 'base preset');
  check(assistant.dataset.abRole === 'assistant' && composer.dataset.abRole === 'composer', 'real host detection');
  check(assistant.dataset.abTurnPersona === 'claude', 'historical turn lost its model metadata');
  check(getComputedStyle(assistant).getPropertyValue('--ab-assistant-accent').trim() !==
    getComputedStyle(composer).getPropertyValue('--ab-composer-accent').trim(), 'historical turn inherited the active model color');
  check(user.dataset.abRole === 'user', 'user selector');
  check(!all('[data-testid="ask-question-card"] [data-ab-role]').length, 'ask_question exclusion');
  check(!document.querySelector('#progress').hasAttribute('data-ab-role'), 'balanced restraint ignores tiny step');
  check(getComputedStyle(user).opacity === '1', 'background opacity faded all content');
  check(getComputedStyle(user).backdropFilter.includes('12px'), 'positive surface blur');
  check(getComputedStyle(composer).overflow === 'visible', 'composer rim clipping');
  check(getComputedStyle(user).overflowWrap === 'break-word' && getComputedStyle(user).wordBreak === 'normal', 'user wrapping');
  check(composer.querySelector('[data-ab-managed="true"]') && hasBadge(composer), 'managed composer mascot');
  check(slot(user, 'tail') || slot(assistant, 'tail'), 'tail');
  check(slot(assistant, 'inner-fx') && slot(composer, 'inner-fx'), 'inner frost slots');
  check(document.querySelector('[data-ab-slot="corner-charm"]'), 'washi tape');
  check(slot(composer, 'composer-top'), 'composer rim');
  check(document.querySelector('[data-ab-layer="backdrop"][data-ab-managed="true"]'), 'independent snowfall layer');
  const input = composer.querySelector('textarea');
  input.focus();
  const appearance = () => {
    const style = getComputedStyle(composer);
    return [style.borderRadius, style.minHeight, style.boxShadow];
  };
  const defaults = appearance();
  check(defaults[0] === '7px 7px 2px' && ['auto', '0px'].includes(defaults[1]), 'default composer sizing: ' + defaults);
  api.setSurface({ composer: { radius: 27, minHeight: 116, focusGlow: 0.9 } });
  const custom = appearance();
  check(custom[0] === '27px' && custom[1] === '116px' && custom[2] !== defaults[2], 'custom composer paint: ' + custom);
  api.setSurface({ composer: { radius: null, minHeight: null, focusGlow: null } });
  check(JSON.stringify(appearance()) === JSON.stringify(defaults), 'reset did not restore composer paint');
  check(!root.style.getPropertyValue('--ab-composer-custom-radius') && !root.style.getPropertyValue('--ab-composer-min-height'),
    'reset left inline sizing overrides');

  const conversation = document.querySelector('[data-testid="conversation-view"]');
  conversation.removeAttribute('data-testid');
  await waitForObserver();
  check(slot(document.body, 'backdrop'), 'host fallback did not mount the body backdrop');
  document.body.dataset.hasBrowserHole = 'true';
  await waitForObserver();
  check(!slot(document.body, 'backdrop'), 'split screen left the body backdrop mounted');
  for (const host of [composer, assistant, user]) {
    check(host.dataset.abSurface === 'active' && host.checkVisibility(), 'split screen hid a chat surface');
  }
  for (const effect of [slot(composer, 'composer-top'), slot(assistant, 'inner-fx'), hasBadge(composer), hasBadge(assistant)]) {
    check(effect?.checkVisibility(), 'split screen removed a chat ornament or mascot');
  }
  delete document.body.dataset.hasBrowserHole;
  await waitForObserver();
  check(slot(document.body, 'backdrop')?.checkVisibility(), 'closing split screen did not restore the backdrop');
  conversation.dataset.testid = 'conversation-view';
  input.value = 'Typing';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  check(slot(composer, 'typing-fx'), 'kinetic layer');
  for (const host of [composer, assistant, user]) {
    const slots = [...host.children].map(el => el.dataset.abSlot).filter(Boolean);
    check(slots.length === new Set(slots).size, 'duplicate managed siblings: ' + slots.join(','));
  }

  api.applyRecipe({ surface: { opacity: 0, blur: 0 }, policy: { assistantRestraint: 'full' } });
  await waitForObserver();
  check(getComputedStyle(user).backdropFilter === 'none', 'zero blur still creates a stacking context');
  check(getComputedStyle(user).opacity === '1', 'zero surface alpha also hides text');
  const transparent = color => /(?:,|\/)\s*0(?:\.0+)?%?\s*\)$/.test(color);
  for (const role of [user, assistant, composer]) {
    const style = getComputedStyle(role);
    const paint = (style.backgroundColor + ' ' + style.backgroundImage).match(/(?:rgba?|color)\([^()]+\)/g);
    check(paint?.every(transparent), 'zero surface opacity left a painted fill: ' + paint);
    check(!transparent(style.color), 'zero surface opacity erased foreground text');
  }
  check(document.querySelector('#progress').dataset.abRole === 'assistant', 'full restraint');
  api.setPolicy({ assistantRestraint: 'strict' });
  await waitForObserver();
  check(!document.querySelector('#progress').hasAttribute('data-ab-role'), 'strict tagged an intermediate');
  check(document.querySelector('#brief').dataset.abRole === 'assistant', 'strict missed a short final');
  check(!hasBadge(document.querySelector('#brief')), 'multiple mascots on one turn');
  api.setPolicy({ dedupeTurnMascot: false });
  check(hasBadge(document.querySelector('#brief')), 'disabling turn deduplication did not restore the second mascot');
  check(!all('[data-testid="ask-question-card"] [data-ab-role]').length, 'strict tagged an interactive card');

  for (const effect of ['sakura-burst', 'pixel-pop', 'frost-melt', 'neon-pulse', 'sparkles']) {
    api.setTypingFx({ effect });
    input.dispatchEvent(new Event('input', { bubbles: true }));
    check(slot(composer, 'typing-fx'), 'live switch failed: ' + effect);
  }
  for (const id of ['paper-journal', 'sakura-breeze', 'pixel-retro', 'winter-snow', 'qq-chibi', 'imessage']) {
    api.setPreset(id);
    check(api.getRecipe().basePreset === id, 'live preset switch failed: ' + id);
    if (id === 'winter-snow') {
      check(!document.querySelector('[data-ab-particles="snowfall"]'), 'host-native snowfall was duplicated');
      api.setBackdrop({ effect: 'snowfall' });
      check(document.querySelector('[data-ab-particles="snowfall"]'), 'explicit host snowfall was suppressed');
    }
  }
  api.setScope('bubbles+composer');
  api.setMascot({ enabled: true, composerPlacement: 'top-right' });
  const question = document.querySelector('[data-testid="ask-question-card"]');
  question.hidden = false;
  await waitForObserver();
  check(composer.dataset.abComposerQuiet === 'true', 'visible interactive card did not quiet composer');
  question.hidden = true;
  await waitForObserver();
  check(composer.dataset.abComposerQuiet !== 'true', 'composer did not resume');

  // Count actual rescans. Inserting and removing text inside a managed node must
  // not schedule reconciliation, even when the removed node has lost its parent.
  const badge = hasBadge(composer);
  check(badge, 'missing composer mascot after resuming');
  const query = root.querySelectorAll;
  let sweeps = 0;
  root.querySelectorAll = function(...args) { sweeps++; return query.apply(this, args); };
  const decoration = document.createElement('i');
  badge.append(decoration);
  decoration.textContent = 'spark';
  decoration.remove();
  await waitForObserver();
  check(sweeps === 0, 'managed-only mutations caused ' + sweeps + ' reconciliation queries');
  input.textContent = 'editing';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await waitForObserver();
  delete root.querySelectorAll;
  check(sweeps === 0, 'Antigravity editor input caused ' + sweeps + ' reconciliation queries');
  api.destroy();
  await waitForObserver();
  check(!document.querySelector('[data-ab-managed="true"]'), 'destroy left managed nodes');
  check(!assistant.hasAttribute('data-ab-role') && !root.hasAttribute('data-ab-skin'), 'destroy left owned host attributes');
  check(root.style.getPropertyValue('--ab-composer-custom-radius') === '13px' &&
    root.style.getPropertyPriority('--ab-composer-custom-radius') === 'important', 'destroy lost original inline radius');
}

test('mounted inline runtime isolates layers, retags Antigravity turns, switches live and cleans up', browserRequired, async t => {
  const dir = temporary(t);
  const options = { target: 'antigravity', recipe };
  // A reset also needs to work when a previously compiled stylesheet supplied a custom radius.
  writeFileSync(join(dir, 'compiled.css'), compileThemeCss({ ...options, surface: { composer: { radius: 31 } } }));
  writeFileSync(join(dir, 'runtime.js'), compileRuntimeScript(options));
  writeFileSync(join(dir, 'probe.js'), `const errors = [];
    addEventListener('error', event => errors.push(event.message));
    (${browserChecks})().catch(error => errors.push(error.stack)).finally(() => {
      document.querySelector('output').dataset.result = encodeURIComponent(JSON.stringify(errors));
    });`);
  writeFileSync(join(dir, 'fixture.html'), `<!doctype html><html style="--ab-composer-custom-radius:13px !important">
    <meta charset="utf-8"><link rel="stylesheet" href="compiled.css">
    <main data-testid="conversation-view">
      <div class="agy-user-bubble-frame"><div class="agy-user-bubble">Hello!</div></div>
      <section><div class="ag-turn-metrics">Claude</div><div data-testid="agent-response">
        <div data-step-list="true"><div data-step-index="1"><div data-markdown-root id="progress">Working.</div></div></div>
        <div data-testid="planner-response-text"><div data-markdown-root id="final"><pre>code</pre></div></div>
        <div data-testid="planner-response-text"><div data-markdown-root id="brief">Done.</div></div>
        <div data-testid="ask-question-card" hidden><div role="radiogroup"><div data-testid="planner-response-text">
          <div data-markdown-root>Must remain a question</div></div><button data-testid="ask-question-option">Submit</button></div></div>
      </div></section>
      <div data-testid="agent-input-box"><div class="surface-composer" style="transition:none !important"><textarea></textarea></div></div>
    </main><output></output><script src="runtime.js"></script><script src="probe.js"></script>`);
  await runBrowserProbe(t, dir);
});

test('lean bundles omit disabled feature code while bundleAllModules retains it', () => {
  const options = { characterPack: false, recipe: { basePreset: 'imessage', mascot: { enabled: false } } };
  const lean = compileRuntimeScript({ ...options, lean: true });
  const full = compileRuntimeScript({ ...options, bundleAllModules: true });
  assert.ok(lean.length < full.length);
  assert.doesNotMatch(lean, /function mountCornerFrost\b/);
  assert.match(full, /function mountCornerFrost\b/);
  assert.doesNotThrow(() => new Script(lean));
});

async function genericChecks(createBubbleEngine, createSignalHub) {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const api = window.__AGENT_BUBBLES__;
  const before = JSON.stringify(api.getRecipe());
  let rejection;
  try { api.setTypingFx({ effect: 'sakura-burst' }); } catch (e) { rejection = e; }
  check(rejection instanceof RangeError, 'lean runtime accepted an unavailable module');
  check(JSON.stringify(api.getRecipe()) === before, 'failed lean patch partially changed the recipe');
  api.setSurface({ opacity: 0.2 });
  check(api.getRecipe().surface.opacity === 0.2, 'failed lean patch broke subsequent valid patches');
  api.destroy();

  // Drive the OS preference through the same media-query event the browser emits.
  const nativeMedia = window.matchMedia.bind(window);
  const reduceMotion = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? reduceMotion : nativeMedia(query);
  const root = document.querySelector('main');
  const hosts = [...document.querySelectorAll('form')];
  const inputs = hosts.map(host => host.querySelector('[contenteditable]'));
  const signals = createSignalHub(root);
  const events = [];
  signals.on('composer:input', event => events.push(['input', event]));
  signals.on('composer:send', event => events.push(['send', event]));
  const engine = createBubbleEngine(root, {
    basePreset: 'imessage', policy: { scope: 'composer-only' }, effectRoot: document.body,
    backdrop: { ambient: 'aurora-glow', effect: 'snowfall', intensity: 0.4 },
    mascot: { enabled: false }, typingFx: { effect: 'pixel-pop', intensity: 1, anchor: 'caret' },
  }).mount();
  const layers = hosts.map(host => host.querySelector('[data-ab-slot="typing-fx"]'));
  check(layers.every(Boolean), 'ESM engine failed to attach to both composers');
  const edit = index => inputs[index].dispatchEvent(new Event('input', { bubbles: true }));
  const key = properties => inputs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...properties }));

  inputs[0].textContent = 'first';
  edit(0);
  check(events[0][1].caretRect === null, 'missing selection should use composer rim');
  const initialBurst = layers[0].childElementCount;
  check(initialBurst > 0 && layers[1].childElementCount === 0, 'input did not stay in the active composer');
  engine.mount().update({}).setSurface({ blur: 1 }).setSurface({ blur: 0 });
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  // Mimic a delegated Lexical editor which consumes bubbling events after capture.
  for (const type of ['keydown', 'beforeinput', 'input']) inputs[1].addEventListener(type, event => event.stopPropagation());
  key({ key: 's' });
  inputs[1].dispatchEvent(new InputEvent('beforeinput', { bubbles: true, data: 's' }));
  await delay(1);
  inputs[1].textContent = 'second';
  inputs[1].focus();
  const range = document.createRange();
  range.setStart(inputs[1].firstChild, inputs[1].firstChild.length);
  range.collapse(true);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  edit(1);
  const second = events.at(-1)[1];
  check(signals.state.composerTextLength === 6 && events.length === 2, 'post-edit input did not sync exactly once');
  check(second.composerEl === hosts[1] && second.textLength === 6, 'input event was routed to wrong composer');
  const rect = range.getBoundingClientRect(), box = hosts[1].getBoundingClientRect();
  check(second.caretRect && Math.abs(second.caretRect.left - (rect.left - box.left)) < 1, 'caret anchor is not relative to composer');
  check(layers[1].childElementCount === initialBurst, 'single composer gained duplicate listeners after updates');
  inputs[1].firstChild.appendData('!');
  edit(1);
  check(signals.state.composerTextLength === 7, 'two fast real input events lost the second text length');
  await delay(145);
  check(events.length === 3, 'fallback duplicated a real input');
  const previousParticles = layers[1].childElementCount;
  key({ key: '!' });
  await delay(45);
  check(events.length === 4 && layers[1].childElementCount > previousParticles, 'keydown-only editor lost its typing burst');
  key({ shiftKey: true });
  key({ isComposing: true });
  check(events.every(([name]) => name === 'input'), 'Shift+Enter or IME emitted a send event');
  key({});
  hosts[1].dispatchEvent(new Event('submit', { bubbles: true }));
  check(events.filter(([name]) => name === 'send').length === 1, 'keydown+submit emitted duplicate sends');
  check(layers[1].childElementCount > initialBurst, 'send burst missing');

  const ambient = document.querySelector('[data-ab-layer="backdrop"]');
  const particles = ambient.querySelector('[data-ab-particles="snowfall"]');
  check(ambient.checkVisibility() && particles?.firstChild?.checkVisibility(), 'backdrop or snowfall missing');
  reduceMotion.matches = true;
  reduceMotion.dispatchEvent(new Event('change'));
  check(layers.every(layer => layer.hidden && !layer.childElementCount), 'reduced motion left active particles');
  check(ambient.checkVisibility() && !particles.checkVisibility(), 'reduced motion must hide only particles');
  reduceMotion.matches = false;
  reduceMotion.dispatchEvent(new Event('change'));
  check(layers.every(layer => !layer.hidden), 'effects did not resume');
  hosts[0].setAttribute('data-ab-composer-quiet', 'true');
  // The active composer became quiet. Its own event synchronously pauses effects.
  const frozen = layers[0].childElementCount;
  edit(0);
  check(layers[0].hidden || layers[0].childElementCount <= frozen, 'quiet composer still emits particles');
  check(ambient.checkVisibility() && particles.checkVisibility(), 'quiet composer hid the backdrop');
  document.body.dataset.hasBrowserHole = 'true';
  engine.refresh();
  check(!ambient.isConnected, 'body backdrop remained in a browser hole');
  delete document.body.dataset.hasBrowserHole;
  signals.destroy();
  engine.destroy();
  window.matchMedia = nativeMedia;
  const after = events.length;
  edit(1);
  key({});
  check(events.length === after, 'destroyed signal hub still receives events');
  check(root.querySelectorAll('[data-ab-managed="true"]').length === 0, 'ESM engine destroy leaked managed nodes');
}

test('generic ESM and lean IIFE handle isolated composers, IME, caret, send deduplication and teardown', browserRequired, async t => {
  const dir = temporary(t);
  const recipe = { basePreset: 'imessage', mascot: { enabled: false }, policy: { scope: 'composer-only' } };
  writeFileSync(join(dir, 'lean.js'), compileRuntimeScript({ recipe, target: 'generic', lean: true, characterPack: false }));
  const engine = new URL('../src/core/engine.mjs', import.meta.url).href;
  const signals = new URL('../src/core/signals.mjs', import.meta.url).href;
  writeFileSync(join(dir, 'probe.mjs'), `import { createBubbleEngine } from ${JSON.stringify(engine)};
    import { createSignalHub } from ${JSON.stringify(signals)};
    const errors = [];
    try { await (${genericChecks})(createBubbleEngine, createSignalHub); }
    catch (error) { errors.push(error.stack || error.message); }
    document.querySelector('output').dataset.result = encodeURIComponent(JSON.stringify(errors));`);
  writeFileSync(join(dir, 'fixture.html'), `<!doctype html><style>main{padding:20px}form{padding:12px}</style>
    <main><form data-ab-role="composer"><div contenteditable="true"></div></form>
      <form data-ab-role="composer"><div contenteditable="true"></div></form></main>
    <output></output><script src="lean.js"></script><script type="module" src="probe.mjs"></script>`);
  await runBrowserProbe(t, dir);
});

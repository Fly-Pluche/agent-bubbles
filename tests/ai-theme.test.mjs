import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { encodeShareRecipe, decodeShareRecipe } from '../src/core/share.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';
import {
  AI_THEME_LIMITS,
  AI_THEME_ALLOWLIST,
  buildAiThemePrompt,
  parseAiThemeReply,
  applyAiThemePatch,
  summarizeRecipeDiff,
  checkLocalAiAvailability,
  generateWithLocalAi,
  synthesizeOfflinePromptTheme,
  applyOfflineSynthesizedTheme,
  resolvePreviewColors,
  openAiThemeDesigner,
} from '../playground/ai-theme.mjs';

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6ioAAAAASUVORK5CYII=';

const DEEP_SEA_JSON = JSON.stringify({
  name: '静谧深海',
  summary: '深海薄玻璃气泡配轻柔上浮打字气泡，克制低干扰。',
  basePreset: 'winter-snow',
  mode: 'dark',
  surface: {
    palette: 'whale-fall',
    shape: 'rounded',
    border: 'hairline',
    colorSource: 'custom',
    accent: '#2a7b9b',
    opacity: 0.58,
    blur: 14,
    borderOpacity: 0.55,
    composer: { radius: 20, minHeight: 64, focusGlow: 0.3 },
  },
  backdrop: {
    ambient: 'aurora-glow',
    effect: 'whale-fall',
    intensity: 0.35,
  },
  typingFx: {
    effect: 'bubble-rise',
    anchor: 'composer-rim',
    intensity: 0.5,
    palette: 'native',
  },
  ornaments: {
    tail: 'none',
    innerFx: 'none',
    cornerCharm: 'none',
    composerTop: 'none',
  },
  mascot: {
    enabled: true,
    assistantPlacement: 'inline',
    composerPlacement: 'top-right',
    scale: 0.9,
    nameplate: 'minimal',
    motion: 'static',
  },
  policy: {
    scope: 'bubbles+composer',
    assistantRestraint: 'strict',
  },
});

test('buildAiThemePrompt produces a concise constrained prompt with only description and valid choices', () => {
  const zhPrompt = buildAiThemePrompt('安静的深海，薄玻璃，打字冒气泡', { lang: 'zh' });
  assert.ok(zhPrompt.includes('安静的深海，薄玻璃，打字冒气泡'));
  assert.ok(zhPrompt.includes('whale-fall'));
  assert.ok(zhPrompt.includes('bubble-rise'));
  assert.ok(zhPrompt.includes('Chinese'));
  assert.ok(zhPrompt.length < 2400, `Expected concise prompt, got ${zhPrompt.length} chars`);
  // Must not advertise wallpaper or private mascot fields in schema choices.
  assert.doesNotMatch(zhPrompt, /ambient:[^\n]*wallpaper/);
  assert.doesNotMatch(zhPrompt, /customAvatars|modelBindings|assetPack|apiKey/i);

  const enPrompt = buildAiThemePrompt('quiet reading, no motion', { lang: 'en' });
  assert.ok(enPrompt.includes('quiet reading, no motion'));
  assert.ok(enPrompt.includes('paper-journal'));
  assert.ok(enPrompt.includes('English'));

  assert.throws(() => buildAiThemePrompt(''), TypeError);
  assert.throws(() => buildAiThemePrompt('   \n\t '), TypeError);
  assert.throws(() => buildAiThemePrompt(null), TypeError);
  assert.throws(() => buildAiThemePrompt('a'.repeat(AI_THEME_LIMITS.maxDescriptionChars + 1)), RangeError);
});

test('parseAiThemeReply parses valid raw JSON and single fenced json blocks', () => {
  const fromRaw = parseAiThemeReply(DEEP_SEA_JSON);
  assert.equal(fromRaw.name, '静谧深海');
  assert.equal(fromRaw.patch.basePreset, 'winter-snow');
  assert.equal(fromRaw.patch.surface.palette, 'whale-fall');
  assert.equal(fromRaw.patch.surface.blur, 14);
  assert.equal(fromRaw.patch.surface.composer.radius, 20);
  assert.equal(fromRaw.patch.typingFx.effect, 'bubble-rise');

  const fenced = 'Here is your theme:\n```json\n' + DEEP_SEA_JSON + '\n```\nEnjoy!';
  const fromFenced = parseAiThemeReply(fenced);
  assert.deepEqual(fromFenced, fromRaw);

  const untaggedFence = '```\n{"basePreset":"paper-journal","mode":"light","backdrop":{"effect":"none"},"typingFx":{"effect":"none"},"mascot":{"motion":"static"}}\n```';
  const quiet = parseAiThemeReply(untaggedFence);
  assert.equal(quiet.name, '');
  assert.equal(quiet.patch.basePreset, 'paper-journal');
  assert.equal(quiet.patch.mascot.motion, 'static');
});

test('parseAiThemeReply rejects malformed, oversized, risky, and malicious replies', () => {
  // Structural and framing errors
  assert.throws(() => parseAiThemeReply(''), TypeError);
  assert.throws(() => parseAiThemeReply(123), TypeError);
  assert.throws(() => parseAiThemeReply('[]'), TypeError);
  assert.throws(() => parseAiThemeReply('{"name":"Only a name"}'), TypeError);
  assert.throws(() => parseAiThemeReply('```json\n{"basePreset":"imessage"}\n```\n```json\n{"mode":"dark"}\n```'), TypeError);
  assert.throws(() => parseAiThemeReply('```json\n{"basePreset":"imessage"}'), TypeError);
  assert.throws(() => parseAiThemeReply('```css\nbody { color: red; }\n```'), TypeError);
  assert.throws(() => parseAiThemeReply('```html\n<script>alert(1)</script>\n```'), TypeError);
  assert.throws(() => parseAiThemeReply('<script>alert(1)</script>\n```json\n{"basePreset":"imessage"}\n```'), TypeError);
  assert.throws(() => parseAiThemeReply('{"extra":1}\n```json\n{"basePreset":"imessage"}\n```'), TypeError);

  // Oversize chars and UTF-8 bytes
  assert.throws(() => parseAiThemeReply(' '.repeat(AI_THEME_LIMITS.maxReplyChars + 1)), RangeError);
  const wideChars = '中'.repeat(Math.ceil(AI_THEME_LIMITS.maxReplyBytes / 3) + 10);
  assert.throws(() => parseAiThemeReply(wideChars), RangeError);

  // Prototype pollution and forbidden keys
  for (const malicious of [
    '{"__proto__":{"polluted":true},"basePreset":"imessage"}',
    '{"constructor":{"prototype":{"polluted":true}},"basePreset":"imessage"}',
    '{"prototype":{},"basePreset":"imessage"}',
    '{"surface":{"__proto__":{"x":1},"blur":8}}',
  ]) {
    assert.throws(() => parseAiThemeReply(malicious), TypeError, malicious);
  }
  assert.equal(({}).polluted, undefined);

  // Disallowed / private / external asset / arbitrary CSS or script keys
  for (const rejected of [
    '{"basePreset":"imessage","css":"body{display:none}"}',
    '{"basePreset":"imessage","script":"alert(1)"}',
    '{"recipe":{"basePreset":"imessage"}}',
    '{"skin":"winter-snow"}',
    '{"backdrop":{"ambient":"wallpaper","effect":"none"}}',
    '{"backdrop":{"wallpaper":"https://evil.example/bg.png"}}',
    '{"backdrop":{"wallpaper":"data:image/png;base64,AAAA"}}',
    '{"mascot":{"customAvatars":{"gemini":"https://evil.example/a.png"}}}',
    '{"mascot":{"modelBindings":[{"id":"evil"}]}}',
    '{"mascot":{"assetPack":"custom"}}',
    '{"mascot":{"singlePersona":"gemini"}}',
    '{"persona":"claude"}',
    '{"status":"thinking"}',
  ]) {
    assert.throws(() => parseAiThemeReply(rejected), TypeError, rejected);
  }

  // Unsafe text in name / summary (HTML, scripts, URLs, CSS, paths)
  for (const unsafeText of [
    '<script>alert(1)</script>',
    'javascript:alert(1)',
    'https://evil.example/theme.png',
    'data:image/svg+xml,<svg/>',
    'url(https://evil.example/x)',
    '@import "evil.css"',
    '../../../etc/passwd',
    '/etc/passwd',
    'C:\\Windows\\System32\\cmd.exe',
  ]) {
    assert.throws(
      () => parseAiThemeReply(JSON.stringify({ name: unsafeText, basePreset: 'imessage' })),
      TypeError,
      'name should reject: ' + unsafeText
    );
    assert.throws(
      () => parseAiThemeReply(JSON.stringify({ summary: unsafeText, basePreset: 'imessage' })),
      TypeError,
      'summary should reject: ' + unsafeText
    );
  }

  // Bounds and schema validation
  assert.throws(() => parseAiThemeReply('{"basePreset":"unknown-preset"}'), TypeError);
  assert.throws(() => parseAiThemeReply('{"surface":{"opacity":1.5}}'), RangeError);
  assert.throws(() => parseAiThemeReply('{"surface":{"blur":99}}'), RangeError);
  assert.throws(() => parseAiThemeReply('{"surface":{"blur":-1}}'), RangeError);
  assert.throws(() => parseAiThemeReply('{"surface":{"opacity":"0.5"}}'), RangeError);
  assert.throws(() => parseAiThemeReply('{"surface":{"accent":"red"}}'), TypeError);
  assert.throws(() => parseAiThemeReply('{"surface":{"composer":{"radius":100}}}'), RangeError);
  assert.throws(() => parseAiThemeReply('{"surface":{"composer":{"minHeight":10}}}'), RangeError);
  assert.throws(() => parseAiThemeReply('{"mascot":{"scale":3}}'), RangeError);
  assert.throws(() => parseAiThemeReply('{"mascot":{"enabled":"yes"}}'), TypeError);

  // Depth limit
  assert.throws(() => parseAiThemeReply('{"a":{"b":{"c":{"d":{"e":{"f":{"g":1}}}}}}}'), RangeError);
});

test('applyAiThemePatch is reversible, preserves user customization/private fields, and integrates with share/export', async () => {
  const userCustomized = normalizeRecipe({
    basePreset: 'qq-chibi',
    mode: 'auto',
    persona: 'team-internal',
    status: 'thinking',
    backdrop: {
      ambient: 'wallpaper',
      wallpaper: TINY_PNG,
      dim: 0.45,
      blur: 6,
      respectHostNative: false,
    },
    mascot: {
      assetPack: 'custom',
      bindMode: 'single',
      singlePersona: 'team-internal',
      customAvatars: { gemini: { default: TINY_PNG } },
      modelBindings: [{
        id: 'team-internal',
        name: 'Team Model',
        match: ['internal-llm'],
        avatars: { idle: TINY_PNG },
      }],
    },
    policy: {
      scope: 'bubbles+composer',
      dedupeTurnMascot: false,
      quietOnDialog: false,
    },
  }, { strict: true });

  const originalCopy = structuredClone(userCustomized);
  const parsed = parseAiThemeReply(DEEP_SEA_JSON);
  const applied = applyAiThemePatch(userCustomized, parsed);

  // Input recipe is never mutated.
  assert.deepEqual(userCustomized, originalCopy);
  // Previous snapshot equals original for clean undo.
  assert.deepEqual(applied.previous, originalCopy);

  // AI visual changes applied cleanly.
  assert.equal(applied.recipe.basePreset, 'winter-snow');
  assert.equal(applied.recipe.mode, 'dark');
  assert.equal(applied.recipe.surface.palette, 'whale-fall');
  assert.equal(applied.recipe.surface.blur, 14);
  assert.equal(applied.recipe.surface.opacity, 0.58);
  assert.equal(applied.recipe.backdrop.effect, 'whale-fall');
  assert.equal(applied.recipe.backdrop.forceEffect, true);
  assert.equal(applied.recipe.typingFx.effect, 'bubble-rise');
  assert.equal(applied.recipe.policy.assistantRestraint, 'strict');
  assert.ok(applied.changes.some(c => c.path === 'surface.palette' && c.after === 'whale-fall'));
  assert.ok(applied.changes.some(c => c.path === 'typingFx.effect' && c.after === 'bubble-rise'));

  // User customization & private fields are preserved verbatim.
  assert.equal(applied.recipe.persona, 'team-internal');
  assert.equal(applied.recipe.status, 'thinking');
  assert.equal(applied.recipe.backdrop.wallpaper, TINY_PNG);
  assert.equal(applied.recipe.backdrop.dim, 0.45);
  assert.equal(applied.recipe.backdrop.blur, 6);
  assert.equal(applied.recipe.backdrop.respectHostNative, false);
  assert.equal(applied.recipe.mascot.assetPack, 'custom');
  assert.equal(applied.recipe.mascot.bindMode, 'single');
  assert.equal(applied.recipe.mascot.singlePersona, 'team-internal');
  assert.deepEqual(applied.recipe.mascot.customAvatars, { gemini: { default: TINY_PNG } });
  assert.deepEqual(applied.recipe.mascot.modelBindings, userCustomized.mascot.modelBindings);
  assert.equal(applied.recipe.policy.dedupeTurnMascot, false);
  assert.equal(applied.recipe.policy.quietOnDialog, false);

  // If AI does not specify backdrop.ambient, existing wallpaper ambient mode stays intact.
  const quietNoAmbient = applyAiThemePatch(userCustomized, {
    basePreset: 'paper-journal',
    backdrop: { effect: 'none' },
    typingFx: { effect: 'none' },
    mascot: { motion: 'static' },
  });
  assert.equal(quietNoAmbient.recipe.backdrop.ambient, 'wallpaper');
  assert.equal(quietNoAmbient.recipe.backdrop.wallpaper, TINY_PNG);
  assert.equal(quietNoAmbient.recipe.backdrop.forceEffect, false);

  // Integrates cleanly with existing share encoder/decoder.
  const shared = await encodeShareRecipe(applied.recipe);
  const decoded = await decodeShareRecipe(shared.hash);
  assert.equal(decoded.recipe.surface.palette, 'whale-fall');
  assert.equal(decoded.recipe.typingFx.effect, 'bubble-rise');

  // Direct malicious patch bypass is rejected.
  assert.throws(() => applyAiThemePatch(userCustomized, { backdrop: { wallpaper: 'https://evil.example/x.png' } }), TypeError);
  assert.deepEqual(summarizeRecipeDiff(applied.previous, originalCopy), []);
});

test('local browser AI checks availability without downloading and handles stub, failure, and delayed abort paths', async () => {
  // Missing API
  assert.deepEqual(await checkLocalAiAvailability({}), { available: false, status: 'unsupported' });

  // Downloadable / downloading / unavailable MUST NEVER call create()
  for (const status of ['downloadable', 'downloading', 'unavailable']) {
    let created = false;
    const host = {
      LanguageModel: {
        async availability() { return status; },
        async create() { created = true; throw new Error('must not create'); },
      },
    };
    const check = await checkLocalAiAvailability(host);
    assert.deepEqual(check, { available: false, status });
    await assert.rejects(
      generateWithLocalAi('quiet reading, no motion', { host }),
      error => error.code === 'LOCAL_AI_UNAVAILABLE' && error.status === status
    );
    assert.equal(created, false, `create() must not be called for status=${status}`);
  }

  // Happy path with available stub: availability -> create -> prompt -> destroy
  const calls = [];
  const goodHost = {
    LanguageModel: {
      async availability() { calls.push('availability'); return 'available'; },
      async create() {
        calls.push('create');
        return {
          async prompt(text) {
            calls.push('prompt');
            assert.ok(text.includes('quiet reading'));
            return '```json\n{"name":"Quiet Paper","basePreset":"paper-journal","backdrop":{"effect":"none"},"typingFx":{"effect":"none"},"mascot":{"motion":"static"}}\n```';
          },
          destroy() { calls.push('destroy'); },
        };
      },
    },
  };
  const result = await generateWithLocalAi('quiet reading, no motion', { host: goodHost, lang: 'en' });
  assert.equal(result.parsed.name, 'Quiet Paper');
  assert.equal(result.parsed.patch.basePreset, 'paper-journal');
  assert.deepEqual(calls, ['availability', 'create', 'prompt', 'destroy']);

  // Failure path: malicious reply still destroys session
  let destroyedOnBadReply = false;
  const maliciousHost = {
    LanguageModel: {
      async availability() { return 'available'; },
      async create() {
        return {
          async prompt() { return '{"backdrop":{"wallpaper":"https://evil.example/a.png"}}'; },
          destroy() { destroyedOnBadReply = true; },
        };
      },
    },
  };
  await assert.rejects(generateWithLocalAi('ocean', { host: maliciousHost }), TypeError);
  assert.equal(destroyedOnBadReply, true);

  // Delayed create() aborted mid-flight: rejects immediately AND destroys late session!
  let resolveLateSession;
  let lateDestroyed = false;
  const delayedCreateHost = {
    LanguageModel: {
      async availability() { return 'available'; },
      create() {
        return new Promise(resolve => { resolveLateSession = resolve; });
      },
    },
  };
  const controller = new AbortController();
  const pending = generateWithLocalAi('ocean', { host: delayedCreateHost, signal: controller.signal });
  // Wait a microtask so create() is invoked.
  await new Promise(resolve => setTimeout(resolve, 10));
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  resolveLateSession({
    async prompt() { throw new Error('should not run'); },
    destroy() { lateDestroyed = true; },
  });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(lateDestroyed, true);

  // Delayed prompt() aborted via timeout (even when stub ignores signal) destroys session!
  let timedOutDestroyed = false;
  const hungPromptHost = {
    LanguageModel: {
      async availability() { return 'available'; },
      async create() {
        return {
          prompt() { return new Promise(() => {}); },
          destroy() { timedOutDestroyed = true; },
        };
      },
    },
  };
  await assert.rejects(
    generateWithLocalAi('ocean', { host: hungPromptHost, timeoutMs: 25 }),
    { name: 'AbortError' }
  );
  assert.equal(timedOutDestroyed, true);
});

test('build:studio bundles AI Theme Designer cleanly for both root and standalone /playground/ URLs', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ab-ai-studio-'));
  const out = join(dir, 'dist');
  t.after(() => rm(dir, { recursive: true, force: true }));

  const built = await buildStudio({ out });
  assert.ok(built.files.includes('playground/ai-theme.mjs'));
  assert.ok(built.files.includes('playground/ai-theme-core.mjs'));
  assert.ok(built.files.includes('playground/ai-theme.css'));

  const rootHtml = await readFile(join(out, 'index.html'), 'utf8');
  const standaloneHtml = await readFile(join(out, 'playground/index.html'), 'utf8');
  assert.ok(rootHtml.includes('href="./playground/ai-theme.css"'));
  assert.ok(rootHtml.includes('id="ai-theme-open"'));
  assert.ok(standaloneHtml.includes('href="./ai-theme.css"'));
  assert.ok(standaloneHtml.includes('id="ai-theme-open"'));
  assert.ok(AI_THEME_ALLOWLIST.basePreset.length >= 7);
});

test('AI theme modules contain no unsafe HTML sinks, dynamic eval, or cloud network calls', async () => {
  for (const rel of ['../playground/ai-theme.mjs', '../playground/ai-theme-core.mjs']) {
    const src = await readFile(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/, rel);
    assert.doesNotMatch(src, /\b(?:eval|Function)\s*\(/, rel);
    assert.doesNotMatch(src, /\b(?:fetch|XMLHttpRequest|WebSocket)\b/, rel);
  }
});

test('openAiThemeDesigner guards delayed responses, reopen, cancel, clipboard fallback, and explicit apply', async t => {
  class MockElement {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.id = '';
      this.className = '';
      this.textContent = '';
      this.value = '';
      this.hidden = false;
      this.disabled = false;
      this.open = false;
      this.children = [];
      this.parentNode = null;
      this.attributes = new Map();
      this.dataset = {};
      this.listeners = new Map();
      this.selected = false;
      this.focused = false;
      this.style = {
        props: new Map(),
        setProperty(k, v) { this.props.set(k, v); },
      };
    }
    append(...nodes) {
      for (const n of nodes) {
        n.parentNode = this;
        this.children.push(n);
      }
    }
    replaceChildren(...nodes) {
      this.children = [];
      this.append(...nodes);
    }
    remove() {
      if (!this.parentNode) return;
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode = null;
    }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.get(k) ?? null; }
    removeAttribute(k) { this.attributes.delete(k); }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type, event = {}) {
      for (const fn of [...(this.listeners.get(type) || [])]) fn(event);
    }
    click() {
      if (this.disabled) return;
      this.dispatch('click', { preventDefault() {} });
    }
    focus() { this.focused = true; }
    select() { this.selected = true; }
    scrollIntoView(opts) { this.scrollCalls = (this.scrollCalls || 0) + 1; this.lastScrollOpts = opts; }
    showModal() { this.open = true; }
    close() {
      if (!this.open) return;
      this.open = false;
      this.dispatch('close');
    }
    findById(id) {
      if (this.id === id) return this;
      for (const c of this.children) {
        const hit = c.findById(id);
        if (hit) return hit;
      }
      return null;
    }
  }

  const body = new MockElement('body');
  const prevDoc = globalThis.document;
  const prevLM = globalThis.LanguageModel;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  globalThis.document = {
    body,
    createElement: tag => new MockElement(tag),
    getElementById: id => body.findById(id),
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { clipboard: undefined },
  });

  t.after(() => {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevLM === undefined) delete globalThis.LanguageModel;
    else globalThis.LanguageModel = prevLM;
    if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    else delete globalThis.navigator;
  });

  // Scenario 1: delayed local AI response ignored when dialog is reopened; session is destroyed.
  let resolvePrompt;
  let destroyedCount = 0;
  globalThis.LanguageModel = {
    async availability() { return 'available'; },
    async create() {
      return {
        prompt() { return new Promise(resolve => { resolvePrompt = resolve; }); },
        destroy() { destroyedCount++; },
      };
    },
  };

  let appliedPayload = null;
  const baseRecipe = normalizeRecipe({
    basePreset: 'qq-chibi',
    mascot: { customAvatars: { gemini: { default: TINY_PNG } } },
  });

  const firstDialog = openAiThemeDesigner({
    recipe: baseRecipe,
    lang: 'zh',
    mode: 'dark',
    onApply(next, meta) { appliedPayload = { next, meta }; },
  });
  await new Promise(resolve => setTimeout(resolve, 10));
  const localBtn1 = firstDialog.findById('ai-local-generate');
  assert.equal(localBtn1.hidden, false);
  assert.equal(localBtn1.disabled, false);

  // Trigger clipboard fallback on Copy prompt
  firstDialog.findById('ai-desc').value = '安静的深海，薄玻璃，打字冒气泡';
  firstDialog.findById('ai-copy-prompt').click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(firstDialog.findById('ai-prompt-details').open, true);
  assert.equal(firstDialog.findById('ai-prompt-text').selected, true);

  // Start local AI generation, then reopen dialog before it resolves
  localBtn1.click();
  await new Promise(resolve => setTimeout(resolve, 10));

  const secondDialog = openAiThemeDesigner({
    recipe: baseRecipe,
    lang: 'zh',
    mode: 'dark',
    onApply(next, meta) { appliedPayload = { next, meta }; },
  });
  assert.equal(firstDialog.open, false);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(destroyedCount, 1);

  // Resolve the stale prompt from the closed first dialog — must NOT touch secondDialog or call onApply!
  resolvePrompt(DEEP_SEA_JSON);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(secondDialog.findById('ai-reply').value, '');
  assert.equal(secondDialog.findById('ai-apply').disabled, true);
  assert.equal(appliedPayload, null);

  // Paste valid reply, preview, and test Cancel does NOT apply
  const preview2 = secondDialog.findById('ai-preview');
  assert.equal(preview2.scrollCalls || 0, 0);
  // Failed parse must NOT scroll preview into view
  secondDialog.findById('ai-reply').value = '{bad json';
  secondDialog.findById('ai-parse-reply').click();
  assert.equal(preview2.scrollCalls || 0, 0);

  secondDialog.findById('ai-reply').value = '```json\n' + DEEP_SEA_JSON + '\n```';
  secondDialog.findById('ai-parse-reply').click();
  assert.equal(preview2.hidden, false);
  assert.equal(preview2.scrollCalls, 1);
  const details2 = secondDialog.findById('ai-changes-details');
  assert.equal(details2.tagName, 'DETAILS');
  assert.equal(details2.open, false);
  const summary2 = secondDialog.findById('ai-changes-summary');
  assert.equal(summary2.tagName, 'SUMMARY');
  const expectedCount = applyAiThemePatch(baseRecipe, parseAiThemeReply(DEEP_SEA_JSON)).changes.length;
  assert.ok(summary2.textContent.includes(String(expectedCount)));
  assert.equal(secondDialog.findById('ai-apply').disabled, false);
  secondDialog.findById('ai-clear-reply').click();
  assert.equal(preview2.scrollCalls, 1);

  secondDialog.findById('ai-reply').value = '```json\n' + DEEP_SEA_JSON + '\n```';
  secondDialog.findById('ai-parse-reply').click();
  assert.equal(preview2.scrollCalls, 2);
  secondDialog.findById('ai-cancel').click();
  assert.equal(secondDialog.open, false);
  assert.equal(appliedPayload, null);

  // Reopen, paste, preview, and explicitly Apply
  const thirdDialog = openAiThemeDesigner({
    recipe: baseRecipe,
    lang: 'zh',
    mode: 'dark',
    onApply(next, meta) { appliedPayload = { next, meta }; },
  });
  thirdDialog.findById('ai-reply').value = DEEP_SEA_JSON;
  thirdDialog.findById('ai-parse-reply').click();
  thirdDialog.findById('ai-apply').click();
  assert.equal(thirdDialog.open, false);
  assert.ok(appliedPayload);
  assert.equal(appliedPayload.next.surface.palette, 'whale-fall');
  assert.deepEqual(appliedPayload.next.mascot.customAvatars, { gemini: { default: TINY_PNG } });
  assert.equal(appliedPayload.meta.name, '静谧深海');
});

test('preview mini bubbles keep text opaque and maintain >= 4.5:1 WCAG contrast across accents, presets, and extreme opacities', async () => {
  const css = await readFile(new URL('../playground/ai-theme.css', import.meta.url), 'utf8');
  const bubbleBlock = /\.ai-mini-bubble\s*\{([^}]*)\}/.exec(css)?.[1] || '';
  assert.doesNotMatch(bubbleBlock, /\bopacity\s*:/, '.ai-mini-bubble must not fade text with element opacity');

  const parseRgb = value => {
    const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/.exec(value);
    if (rgba) return { rgb: [+rgba[1], +rgba[2], +rgba[3]], a: +rgba[4] };
    const hex = value.slice(1);
    const full = hex.length === 3 ? hex.replace(/./g, c => c + c) : hex;
    return { rgb: [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)], a: 1 };
  };
  const lum = ([r, g, b]) => {
    const lin = c => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const ratio = (bgCss, groundHex, inkHex) => {
    const { rgb: fg, a } = parseRgb(bgCss);
    const { rgb: bg } = parseRgb(groundHex);
    const comp = [0, 1, 2].map(i => Math.round(a * fg[i] + (1 - a) * bg[i]));
    const l1 = lum(comp);
    const l2 = lum(parseRgb(inkHex).rgb);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  // Explicit regression cases from automated audit:
  // 1) Dark whale theme accent #4ca8c4, opacity 0.64
  const whale = normalizeRecipe({
    basePreset: 'winter-snow',
    mode: 'dark',
    surface: { palette: 'whale-fall', colorSource: 'custom', accent: '#4ca8c4', opacity: 0.64 },
  });
  const whaleColors = resolvePreviewColors(whale, 'dark');
  assert.match(whaleColors.userBg, /^rgba\(/);
  assert.ok(ratio(whaleColors.userBg, whaleColors.ground, whaleColors.userInk) >= 4.5);
  assert.ok(ratio(whaleColors.assistantBg, whaleColors.ground, whaleColors.assistantInk) >= 4.5);

  // 2) Paper journal in both light and dark
  for (const mode of ['light', 'dark']) {
    for (const opacity of [0, 0.3, 0.64, 1]) {
      const journal = normalizeRecipe({
        basePreset: 'paper-journal',
        mode,
        surface: { palette: 'journal', opacity },
      });
      const jc = resolvePreviewColors(journal, mode);
      assert.ok(ratio(jc.userBg, jc.ground, jc.userInk) >= 4.5, `journal user ${mode} op=${opacity}`);
      assert.ok(ratio(jc.assistantBg, jc.ground, jc.assistantInk) >= 4.5, `journal assistant ${mode} op=${opacity}`);
    }
  }

  // 3) Sweep #rgb, boundary mid-tones, all presets & palettes, neutral, custom, and extreme opacities
  const accents = ['#000', '#fff', '#4ac', '#777', '#888', '#f80', '#0a5', '#4ca8c4', '#757575', '#767676', '#e4d3b2', '#ab9bea'];
  const opacities = [0, 0.01, 0.25, 0.5, 0.64, 0.99, 1];
  for (const palette of AI_THEME_ALLOWLIST.surface.palette) {
    for (const opacity of opacities) {
      for (const accent of accents) {
        const r = normalizeRecipe({
          basePreset: 'imessage',
          surface: {
            palette,
            colorSource: 'custom',
            accent,
            opacity,
            assistant: { colorSource: 'custom', accent, opacity },
          },
        });
        const c = resolvePreviewColors(r, 'dark');
        const uRatio = ratio(c.userBg, c.ground, c.userInk);
        const aRatio = ratio(c.assistantBg, c.ground, c.assistantInk);
        assert.ok(uRatio >= 4.5, `user contrast ${uRatio.toFixed(2)} < 4.5 for palette=${palette} accent=${accent} opacity=${opacity}`);
        assert.ok(aRatio >= 4.5, `assistant contrast ${aRatio.toFixed(2)} < 4.5 for palette=${palette} accent=${accent} opacity=${opacity}`);
      }
    }
  }
  for (const basePreset of AI_THEME_ALLOWLIST.basePreset) {
    for (const colorSource of ['follow-model', 'neutral']) {
      for (const mode of ['light', 'dark']) {
        const r = normalizeRecipe({ basePreset, surface: { colorSource, opacity: 0.4 } });
        const c = resolvePreviewColors(r, mode);
        assert.ok(ratio(c.userBg, c.ground, c.userInk) >= 4.5, `${basePreset} ${colorSource} ${mode}`);
        assert.ok(ratio(c.assistantBg, c.ground, c.assistantInk) >= 4.5, `${basePreset} assistant ${mode}`);
      }
    }
  }
});

test('Studio scrollable pre regions are keyboard focusable without making aria-hidden sample focusable', async () => {
  const html = await readFile(new URL('../playground/index.html', import.meta.url), 'utf8');
  assert.match(html, /<pre id="json" tabindex="0"><\/pre>/);
  assert.match(html, /<pre tabindex="0"><code><span id="sample-surface">engine\./);
  assert.doesNotMatch(html, /<pre id="color-sample"[^>]*tabindex=/);
});

test('synthesizeOfflinePromptTheme deterministically maps 24+ EN & ZH prompts (hex, moods, AAA, creative, XSS/long) to strict-valid WCAG themes', () => {
  assert.throws(() => synthesizeOfflinePromptTheme(''), TypeError);
  assert.throws(() => synthesizeOfflinePromptTheme('   \t\n '), TypeError);
  assert.throws(() => synthesizeOfflinePromptTheme(null), TypeError);
  assert.throws(() => synthesizeOfflinePromptTheme(42), TypeError);

  const cases = [
    { prompt: 'warm autumn coffee shop', vibe: 'editorial', mode: 'light', target: 'AA' },
    { prompt: '赛博霓虹', vibe: 'cyber', mode: 'dark', target: 'AA' },
    { prompt: 'deep ocean glass', vibe: 'glass', mode: 'dark', target: 'AA' },
    { prompt: 'forest emerald nordic', vibe: 'nordic', target: 'AA' },
    { prompt: 'sakura pastel', vibe: 'pastel', mode: 'light', target: 'AA' },
    { prompt: 'editorial paper', vibe: 'editorial', harmony: 'monochrome', mode: 'light', target: 'AA' },
    { prompt: '#7c3aed midnight', seed: '#7c3aed', vibe: 'midnight', mode: 'dark', target: 'AA' },
    { prompt: '#f0a 樱花轻薄玻璃', seed: '#ff00aa', vibe: 'glass', target: 'AA' },
    { prompt: '#0ea5e9 deep ocean AAA high contrast', seed: '#0ea5e9', vibe: 'glass', mode: 'dark', target: 'AAA' },
    { prompt: '高对比深海玻璃 AAA', vibe: 'glass', mode: 'dark', target: 'AAA' },
    { prompt: 'accessible nordic frost a11y', vibe: 'nordic', target: 'AAA' },
    { prompt: 'Quiet deep ocean, thin glass, rising bubbles on typing', vibe: 'glass', mode: 'dark', typingFx: 'bubble-rise', target: 'AA' },
    { prompt: 'Quiet reading, warm paper, no motion', vibe: 'editorial', mode: 'light', noMotion: true, target: 'AA' },
    { prompt: '安静的深海，薄玻璃，打字冒气泡', vibe: 'glass', mode: 'dark', typingFx: 'bubble-rise', target: 'AA' },
    { prompt: '安静阅读，暖纸质感，不要动效', vibe: 'editorial', mode: 'light', noMotion: true, target: 'AA' },
    { prompt: '雨夜霓虹，微光细边框，回复区克制一点', vibe: 'cyber', mode: 'dark', target: 'AA' },
    { prompt: '薰衣草紫梦幻粉彩', vibe: 'pastel', target: 'AA' },
    { prompt: '翡翠竹林极简单色', harmony: 'monochrome', target: 'AA' },
    { prompt: '北欧冰川霜雪浅色', vibe: 'nordic', mode: 'light', target: 'AA' },
    { prompt: 'crimson ember triadic dark', harmony: 'triadic', mode: 'dark', target: 'AA' },
    { prompt: 'velvet cello at dusk on Saturn', target: 'AA' },
    { prompt: 'whispering porcelain tea house', target: 'AA' },
    { prompt: '量子猫咪的下午茶', target: 'AA' },
    { prompt: '<script>alert(1)</script> https://evil.example/x.png ocean', vibe: 'glass', target: 'AA', adversarial: true },
    { prompt: 'javascript:alert(1) ../../../etc/passwd <img src=x onerror=alert(1)> sakura', vibe: 'pastel', target: 'AA', adversarial: true },
    { prompt: 'midnight starlight obsidian galaxy '.repeat(60), vibe: 'midnight', mode: 'dark', target: 'AA' },
  ];

  for (const spec of cases) {
    const first = synthesizeOfflinePromptTheme(spec.prompt);
    const second = synthesizeOfflinePromptTheme(spec.prompt);
    assert.deepEqual(second, first, `Must be deterministic for "${spec.prompt.slice(0, 40)}"`);

    assert.match(first.seed, /^#[0-9a-f]{6}$/);
    assert.ok(Array.isArray(first.matchedKeywords));
    if (spec.seed) assert.equal(first.seed, spec.seed, spec.prompt);
    if (spec.vibe) assert.equal(first.vibe, spec.vibe, spec.prompt);
    if (spec.harmony) assert.equal(first.harmony, spec.harmony, spec.prompt);
    if (spec.mode) assert.equal(first.mode, spec.mode, spec.prompt);
    assert.equal(first.contrastTarget, spec.target, spec.prompt);

    if (spec.noMotion) {
      assert.equal(first.recipe.backdrop.effect, 'none');
      assert.equal(first.recipe.typingFx.effect, 'none');
      assert.equal(first.recipe.mascot.motion, 'static');
      assert.equal(first.recipe.policy.assistantRestraint, 'strict');
    }
    if (spec.typingFx) {
      assert.equal(first.recipe.typingFx.effect, spec.typingFx);
    }

    const validation = validateRecipe(first.recipe, { strict: true });
    assert.equal(validation.valid, true, `Strict validation failed for "${spec.prompt.slice(0, 40)}": ${JSON.stringify(validation.errors)}`);

    const minRatio = spec.target === 'AAA' ? 7.0 : 4.5;
    assert.equal(first.contrast.dark.ok, true, `Dark contrast failed for "${spec.prompt.slice(0, 40)}"`);
    assert.equal(first.contrast.light.ok, true, `Light contrast failed for "${spec.prompt.slice(0, 40)}"`);
    assert.ok(first.contrast.dark.minRatio >= minRatio, `Dark ratio ${first.contrast.dark.minRatio} < ${minRatio} for "${spec.prompt.slice(0, 40)}"`);
    assert.ok(first.contrast.light.minRatio >= minRatio, `Light ratio ${first.contrast.light.minRatio} < ${minRatio} for "${spec.prompt.slice(0, 40)}"`);

    const darkAudit = auditRecipeContrast(first.recipe, { mode: 'dark', minRatio });
    const lightAudit = auditRecipeContrast(first.recipe, { mode: 'light', minRatio });
    assert.equal(darkAudit.ok, true, `Real dark recipe audit failed for "${spec.prompt.slice(0, 40)}"`);
    assert.equal(lightAudit.ok, true, `Real light recipe audit failed for "${spec.prompt.slice(0, 40)}"`);

    if (spec.adversarial) {
      for (const text of [first.name, first.summary, first.recipe.meta.name, first.recipe.meta.description]) {
        assert.doesNotMatch(text, /<|>|script|onerror|javascript:|https?:|etc\/passwd/i, `Adversarial payload leaked into: ${text}`);
      }
    }
  }

  // Distinct creative/arbitrary prompts produce distinct deterministic seeds
  const creativeSeeds = new Set([
    synthesizeOfflinePromptTheme('velvet cello at dusk on Saturn').seed,
    synthesizeOfflinePromptTheme('whispering porcelain tea house').seed,
    synthesizeOfflinePromptTheme('量子猫咪的下午茶').seed,
    synthesizeOfflinePromptTheme('brass trumpet after summer rain').seed,
  ]);
  assert.ok(creativeSeeds.size >= 3, `Expected distinct fallback seeds, got: ${[...creativeSeeds].join(', ')}`);

  // applyOfflineSynthesizedTheme preserves user wallpaper, avatars, custom model rules, and persona
  const customized = normalizeRecipe({
    basePreset: 'qq-chibi',
    persona: 'team-internal',
    status: 'thinking',
    backdrop: { ambient: 'wallpaper', wallpaper: TINY_PNG, dim: 0.4, blur: 5, respectHostNative: false },
    mascot: {
      assetPack: 'custom',
      customAvatars: { gemini: { default: TINY_PNG } },
      modelBindings: [{ id: 'team-internal', name: 'Team Bot', character: 'claude', match: ['team-bot'], accent: '#10b981' }],
    },
  });
  const synth = synthesizeOfflinePromptTheme('#7c3aed midnight AAA');
  const applied = applyOfflineSynthesizedTheme(customized, synth);
  assert.deepEqual(applied.previous, customized);
  assert.equal(applied.recipe.persona, 'team-internal');
  assert.equal(applied.recipe.status, 'thinking');
  assert.equal(applied.recipe.backdrop.ambient, 'wallpaper');
  assert.equal(applied.recipe.backdrop.wallpaper, TINY_PNG);
  assert.deepEqual(applied.recipe.mascot.customAvatars, { gemini: { default: TINY_PNG } });
  assert.ok(applied.recipe.mascot.modelBindings.some(b => b.id === 'team-internal'));
  assert.ok(applied.recipe.mascot.modelBindings.some(b => b.id === 'gemini'));
});

test('Studio Offline Zero-API-Key AI Theme Synthesizer E2E: generate locally in EN & ZH, verify WCAG pills, apply to Studio, sync Quick Edit, and Undo', browserRequired, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ab-ai-offline-e2e-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await preview(0, { userDir: join(dir, 'user') });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const baseUrl = 'http://127.0.0.1:' + server.address().port;

  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.getElementById("ai-theme-open") && document.querySelector("#command").textContent');

  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=en]').click();
    window.readRecipe = () => {
      const d = document.getElementById('recipe-source');
      const was = d.open;
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
      const parsed = JSON.parse(document.getElementById('json').textContent);
      if (!was) { d.open = false; d.dispatchEvent(new Event('toggle')); }
      return parsed;
    };
  })()`);

  const initialRecipe = await page.evaluate('readRecipe()');

  // Open Quick Edit first so we also verify Quick Edit live contrast readout updates cleanly after Apply
  await page.evaluate('document.querySelector("[data-qe-target=user]").click()');
  await page.waitFor('document.getElementById("qe-contrast")?.textContent');

  // 1. Open AI Theme Designer and synthesize an explicit-hex AAA theme locally (Zero API Key)
  await page.evaluate('document.getElementById("ai-theme-open").click()');
  await page.waitFor('document.getElementById("ai-theme-dialog")?.open && document.getElementById("ai-offline-generate")');

  const synthPreview = await page.evaluate(`(() => {
    const desc = document.getElementById('ai-desc');
    desc.value = '#7c3aed midnight high contrast AAA';
    desc.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('ai-offline-generate').click();
    return {
      previewHidden: document.getElementById('ai-preview').hidden,
      applyDisabled: document.getElementById('ai-apply').disabled,
      seed: document.getElementById('ai-synth-seed')?.dataset?.seed,
      vibe: document.getElementById('ai-synth-vibe')?.dataset?.vibe,
      darkGrade: document.getElementById('ai-wcag-dark')?.dataset?.grade,
      lightGrade: document.getElementById('ai-wcag-light')?.dataset?.grade,
      darkRatio: Number(document.getElementById('ai-wcag-dark')?.dataset?.ratio),
      lightRatio: Number(document.getElementById('ai-wcag-light')?.dataset?.ratio),
      status: document.getElementById('ai-status')?.textContent,
    };
  })()`);

  assert.equal(synthPreview.previewHidden, false);
  assert.equal(synthPreview.applyDisabled, false);
  assert.equal(synthPreview.seed, '#7c3aed');
  assert.equal(synthPreview.vibe, 'midnight');
  assert.equal(synthPreview.darkGrade, 'AAA');
  assert.equal(synthPreview.lightGrade, 'AAA');
  assert.ok(synthPreview.darkRatio >= 7.0);
  assert.ok(synthPreview.lightRatio >= 7.0);
  assert.match(synthPreview.status, /offline|zero api key/i);

  // 2. Apply to Studio and verify live recipe, Quick Edit contrast readout, and Undo!
  await page.evaluate('document.getElementById("ai-apply").click()');
  await page.waitFor('!document.getElementById("ai-theme-dialog")');

  const afterApply = await page.evaluate(`(() => ({
    recipe: readRecipe(),
    qeContrastText: document.getElementById('qe-contrast').textContent,
    qeContrastGrade: document.getElementById('qe-contrast').dataset.grade,
    undoExists: Boolean(document.getElementById('ai-undo')),
  }))()`);

  assert.equal(afterApply.recipe.surface.palette, 'starship');
  assert.equal(afterApply.recipe.mode, 'dark');
  assert.equal(afterApply.undoExists, true);
  assert.equal(afterApply.qeContrastGrade, 'AAA');
  assert.match(afterApply.qeContrastText, /AAA \d+\.\d:1/);

  // Undo restores exact initial recipe
  await page.evaluate('document.getElementById("ai-undo").click()');
  assert.deepEqual(await page.evaluate('readRecipe()'), initialRecipe);

  // 3. Switch to ZH and synthesize a Chinese prompt ("赛博霓虹，高对比度 AAA")
  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=zh]').click();
    document.getElementById('ai-theme-open').click();
  })()`);
  await page.waitFor('document.getElementById("ai-theme-dialog")?.open');

  const zhSynth = await page.evaluate(`(() => {
    const btnText = document.getElementById('ai-offline-generate').textContent;
    const desc = document.getElementById('ai-desc');
    desc.value = '赛博霓虹，高对比度 AAA';
    desc.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('ai-offline-generate').click();
    return {
      btnText,
      vibe: document.getElementById('ai-synth-vibe')?.dataset?.vibe,
      darkGrade: document.getElementById('ai-wcag-dark')?.dataset?.grade,
      lightGrade: document.getElementById('ai-wcag-light')?.dataset?.grade,
      darkText: document.getElementById('ai-wcag-dark')?.textContent,
      lightText: document.getElementById('ai-wcag-light')?.textContent,
    };
  })()`);
  assert.match(zhSynth.btnText, /本地秒生成/);
  assert.equal(zhSynth.vibe, 'cyber');
  assert.equal(zhSynth.darkGrade, 'AAA');
  assert.equal(zhSynth.lightGrade, 'AAA');
  assert.match(zhSynth.darkText, /深色 AAA/);
  assert.match(zhSynth.lightText, /浅色 AAA/);

  await page.evaluate('document.getElementById("ai-cancel").click()');
  assert.deepEqual(page.errors, []);
});

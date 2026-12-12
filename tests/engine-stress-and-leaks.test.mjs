import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  BUILTIN_PRESETS,
  compileThemeCss,
  normalizeRecipe,
  patchRecipe,
  REGISTRY,
} from '../src/index.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { applyRecipeDiff, diffRecipes, formatRecipeDiffText, summarizeRecipeDiff } from '../src/core/diff.mjs';
import { DEFAULT_RECIPE } from '../src/core/recipe.mjs';
import { decodeShareRecipe, encodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const examplesDir = join(repoRoot, 'examples', 'recipes');

// Tiny 1x1 transparent PNG data URL for valid inline wallpaper / avatar testing.
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const BUILTIN_PERSONAS = ['gemini', 'claude', 'chatgpt', 'deepseek'];
const MODES = ['auto', 'light', 'dark'];
const STATUSES = ['auto', 'idle', 'thinking', 'done', 'error'];
const VALID_GRADES = new Set(['AAA', 'AA', 'WARN', 'FAIL']);

function mulberry32(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rand, list) {
  return list[Math.floor(rand() * list.length)];
}

function randomHexColor(rand, allowShort = true) {
  if (allowShort && rand() < 0.25) {
    const digits = '0123456789abcdef';
    return '#' + digits[Math.floor(rand() * 16)] + digits[Math.floor(rand() * 16)] + digits[Math.floor(rand() * 16)];
  }
  const n = Math.floor(rand() * 0xffffff);
  return '#' + n.toString(16).padStart(6, '0');
}

function randomNumber(rand, min, max, decimals = 2) {
  const roll = rand();
  if (roll < 0.1) return min;
  if (roll < 0.2) return max;
  const val = min + rand() * (max - min);
  return Number(val.toFixed(decimals));
}

function loadAllCatalogThemes() {
  assert.equal(THEME_PAGES.length, 30, `Expected 30 catalog themes, found ${THEME_PAGES.length}`);
  return THEME_PAGES.map(page => {
    const raw = page.preset
      ? { basePreset: page.id, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(readFileSync(join(examplesDir, `${page.id}.json`), 'utf8'));
    const normalized = normalizeRecipe(raw, { strict: true });
    return { id: page.id, slug: page.slug, preset: page.preset, raw, normalized };
  });
}

function assertNoPrototypePollution(contextLabel) {
  assert.equal(Object.prototype.polluted, undefined, `Prototype polluted (${contextLabel})`);
  assert.equal(({}).polluted, undefined, `Object literal polluted (${contextLabel})`);
  assert.equal(Object.getOwnPropertyDescriptor(Object.prototype, 'polluted'), undefined, `Descriptor polluted (${contextLabel})`);
  assert.equal(Object.keys(Object.prototype).length, 0, `Enumerable keys added to Object.prototype (${contextLabel})`);
  assert.equal(Object.isFrozen(DEFAULT_RECIPE), true);
  assert.equal(Object.isFrozen(REGISTRY), true);
  assert.equal(Object.isFrozen(BUILTIN_PRESETS), true);
}

function makeTempDir(t, prefix = 'ab-stress-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// ---------------------------------------------------------------------------
// 1. Node Stress & Fuzz Suite: 500 Randomized Valid & Edge-Case Mutations
// ---------------------------------------------------------------------------

test('Node stress: 500 randomized valid & edge-case recipe mutations across all 30 themes, all typing FX, and all ambient backdrops', async () => {
  const themes = loadAllCatalogThemes();
  assert.equal(themes.length, 30);

  // Ensure the newest FX and ambients are present in the live registry.
  for (const fx of ['aurora-ribbon', 'matrix-glyph', 'ink-ripple']) {
    assert.ok(REGISTRY.typingFx.includes(fx), `REGISTRY.typingFx missing ${fx}`);
  }
  for (const amb of ['aurora', 'fireflies']) {
    assert.ok(REGISTRY.ambient.includes(amb), `REGISTRY.ambient missing ${amb}`);
  }

  const rand = mulberry32(0xab10c0de);
  const seenThemes = new Set();
  const seenTypingFx = new Set();
  const seenAmbients = new Set();
  const seenBackdrops = new Set();

  let validMutations = 0;
  let edgeMutations = 0;

  // 360 randomized valid mutations covering every theme, typing FX, ambient, ornament, surface, mascot, policy, and boundary value.
  for (let i = 0; i < 360; i++) {
    const theme = themes[i % themes.length];
    const base = structuredClone(theme.normalized);
    seenThemes.add(theme.id);

    const typingEffect = REGISTRY.typingFx[i % REGISTRY.typingFx.length];
    const ambient = REGISTRY.ambient[i % REGISTRY.ambient.length];
    const backdropEffect = REGISTRY.backdrops[i % REGISTRY.backdrops.length];
    seenTypingFx.add(typingEffect);
    seenAmbients.add(ambient);
    seenBackdrops.add(backdropEffect);

    const useInlineAssets = i % 15 === 0;
    const useCustomBinding = i % 7 === 0;
    const customBindings = useCustomBinding
      ? [
          {
            id: 'qwen',
            name: 'Qwen',
            character: 'qwen',
            accent: randomHexColor(rand),
            accentDark: randomHexColor(rand),
            match: ['qwen', '/qwen\\d+/i'],
          },
          ...(i % 14 === 0
            ? [{
                id: `synth-model-${i}`,
                name: `Synth ${i}`,
                character: 'gemini',
                accent: randomHexColor(rand),
                accentDark: randomHexColor(rand),
                match: [`synth-${i}`, { regex: `synth_${i}`, flags: 'i' }],
                ...(useInlineAssets ? { avatars: { default: TINY_PNG_DATA_URL } } : {}),
              }]
            : []),
        ]
      : base.mascot.modelBindings;

    const bindingIds = customBindings.map(b => b.id);
    const availablePersonas = [...BUILTIN_PERSONAS, ...bindingIds];

    const mutated = {
      schemaVersion: 2,
      basePreset: i % 5 === 0 ? pick(rand, Object.keys(BUILTIN_PRESETS)) : base.basePreset,
      mode: pick(rand, MODES),
      persona: rand() < 0.35 ? 'auto' : pick(rand, availablePersonas),
      status: pick(rand, STATUSES),
      surface: {
        shape: pick(rand, REGISTRY.surfaces.shape),
        border: pick(rand, REGISTRY.surfaces.border),
        palette: pick(rand, REGISTRY.surfaces.palette),
        colorSource: pick(rand, REGISTRY.surfaces.colorSource),
        accent: randomHexColor(rand),
        opacity: randomNumber(rand, 0, 1, 2),
        blur: randomNumber(rand, 0, 24, 0),
        borderOpacity: randomNumber(rand, 0, 1, 2),
        user: rand() < 0.5
          ? {
              opacity: randomNumber(rand, 0, 1, 2),
              accent: randomHexColor(rand),
              colorSource: pick(rand, REGISTRY.surfaces.colorSource),
            }
          : {},
        assistant: rand() < 0.4
          ? {
              border: pick(rand, REGISTRY.surfaces.border),
              blur: randomNumber(rand, 0, 24, 0),
            }
          : {},
        composer: {
          ...(rand() < 0.6 ? { radius: randomNumber(rand, 0, 36, 0) } : {}),
          ...(rand() < 0.6 ? { minHeight: randomNumber(rand, 40, 180, 0) } : {}),
          ...(rand() < 0.6 ? { focusGlow: randomNumber(rand, 0, 1, 2) } : {}),
        },
      },
      backdrop: {
        ambient,
        effect: backdropEffect,
        intensity: randomNumber(rand, 0, 1, 2),
        wallpaper: ambient === 'wallpaper' || useInlineAssets ? TINY_PNG_DATA_URL : '',
        dim: randomNumber(rand, 0, 0.9, 2),
        blur: randomNumber(rand, 0, 24, 0),
        respectHostNative: rand() < 0.5,
        forceEffect: rand() < 0.5,
      },
      typingFx: {
        effect: typingEffect,
        anchor: pick(rand, REGISTRY.anchors),
        intensity: randomNumber(rand, 0, 1, 2),
        palette: pick(rand, REGISTRY.palettes),
        accent: randomHexColor(rand),
      },
      ornaments: {
        tail: pick(rand, REGISTRY.ornaments.tail),
        innerFx: pick(rand, REGISTRY.ornaments.innerFx),
        cornerCharm: pick(rand, REGISTRY.ornaments.cornerCharm),
        composerTop: pick(rand, REGISTRY.ornaments.composerTop),
      },
      mascot: {
        enabled: rand() < 0.85,
        bindMode: pick(rand, REGISTRY.mascot.bindMode),
        singlePersona: pick(rand, availablePersonas),
        assetPack: pick(rand, REGISTRY.mascot.assetPack),
        modelBindings: customBindings,
        customAvatars: useInlineAssets ? { gemini: { idle: TINY_PNG_DATA_URL } } : {},
        assistantPlacement: pick(rand, REGISTRY.mascot.assistantPlacement),
        composerPlacement: pick(rand, REGISTRY.mascot.composerPlacement),
        scale: randomNumber(rand, 0.6, 1.5, 2),
        nameplate: pick(rand, REGISTRY.mascot.nameplate),
        motion: pick(rand, REGISTRY.mascot.motion),
      },
      policy: {
        scope: pick(rand, REGISTRY.scopes),
        assistantRestraint: pick(rand, REGISTRY.restraints),
        dedupeTurnMascot: rand() < 0.5,
        quietOnDialog: rand() < 0.5,
      },
    };

    // 1. Deterministic strict normalization & idempotence
    const norm1 = normalizeRecipe(mutated, { strict: true });
    const norm2 = normalizeRecipe(mutated, { strict: true });
    const normIdempotent = normalizeRecipe(norm1, { strict: true });
    assert.deepEqual(norm1, norm2, `Non-deterministic normalizeRecipe at mutation #${i}`);
    assert.deepEqual(normIdempotent, norm1, `Non-idempotent normalizeRecipe at mutation #${i}`);

    // Also verify patchRecipe determinism on a subset
    if (i % 10 === 0) {
      const patched = patchRecipe(base, {
        typingFx: { effect: typingEffect },
        backdrop: { ambient },
      }, { strict: true });
      assert.equal(patched.typingFx.effect, typingEffect);
      assert.equal(patched.backdrop.ambient, ambient);
    }

    // 2. Strict validation
    const validation = validateRecipe(mutated, { strict: true });
    assert.equal(validation.valid, true, `Valid mutation #${i} (${theme.id}) failed strict validate: ${JSON.stringify(validation.errors)}`);
    assert.deepEqual(validation.errors, []);
    assert.deepEqual(validation.normalized, norm1, `validateRecipe.normalized diverged at #${i}`);

    // 3. WCAG contrast audit
    const contrast = auditRecipeContrast(norm1);
    assert.equal(typeof contrast.ok, 'boolean');
    assert.ok(VALID_GRADES.has(contrast.grade), `Unexpected grade ${contrast.grade}`);
    assert.ok(Number.isFinite(contrast.minRatio) && contrast.minRatio >= 1 && contrast.minRatio <= 21.01);
    assert.ok(contrast.checks.length >= 3, `Expected >= 3 contrast checks at #${i}`);
    assert.ok(Array.isArray(contrast.suggestions));

    // 4. Deterministic structural diff, summary, formatting, and applyRecipeDiff round-trip
    const selfDiff = diffRecipes(norm1, norm1, { strict: true });
    assert.equal(selfDiff.equal, true);
    assert.equal(selfDiff.count, 0);

    const diff = diffRecipes(base, norm1, { strict: true });
    const summary = summarizeRecipeDiff(base, norm1, { strict: true });
    assert.equal(summary.count, diff.count);
    assert.deepEqual(summary.changes, diff.changes);

    const applied = applyRecipeDiff(base, diff, { strict: true });
    const residual = diffRecipes(applied, norm1, { strict: true });
    assert.equal(residual.equal, true, `applyRecipeDiff residual at #${i}: ${JSON.stringify(residual.changes)}`);

    if (i % 6 === 0) {
      const md = formatRecipeDiffText(diff, { format: 'markdown', title: `${theme.id} -> #${i}` });
      const plain = formatRecipeDiffText(diff, { format: 'terminal', title: `${theme.id} -> #${i}` });
      assert.equal(typeof md, 'string');
      assert.equal(typeof plain, 'string');
    }

    // 5. Share-link round-trip (deflate-raw + base64url + asset omission verification)
    const encoded = await encodeShareRecipe(norm1);
    const decoded = await decodeShareRecipe(encoded.hash);
    assert.deepEqual(decoded.recipe, encoded.recipe, `Share round-trip mismatch at #${i}`);
    assert.deepEqual(decoded.omitted, encoded.omitted);
    if (!norm1.backdrop.wallpaper && Object.keys(norm1.mascot.customAvatars).length === 0 && !norm1.mascot.modelBindings.some(b => b.avatars)) {
      assert.deepEqual(decoded.recipe, norm1, `Asset-free share link mutated recipe at #${i}`);
      assert.deepEqual(encoded.omitted, []);
    } else {
      assert.ok(encoded.omitted.length >= 1, `Expected omitted tags when inline assets present at #${i}`);
      assert.equal(decoded.recipe.backdrop.wallpaper, '');
      assert.deepEqual(decoded.recipe.mascot.customAvatars, {});
    }

    validMutations++;
  }

  // 140 edge-case & adversarial fuzz mutations (total = 500 mutations!)
  const adversarialGenerators = [
    // 0: JSON.parse prototype pollution at root and nested layers
    idx => {
      const base = themes[idx % themes.length].id;
      return {
        kind: 'proto-pollution',
        strictMustFail: true,
        expectedCode: 'FORBIDDEN_KEY',
        payload: JSON.parse(
          `{"__proto__":{"polluted":"root-${idx}"},"constructor":{"prototype":{"polluted":"ctor-${idx}"}},"basePreset":${JSON.stringify(BUILTIN_PRESETS[base] ? base : 'cyber-neon')},"surface":{"__proto__":{"polluted":"surface-${idx}"},"opacity":0.85},"typingFx":{"effect":"ink-ripple","prototype":{"polluted":"fx"}}}`,
        ),
      };
    },
    // 1: Out-of-range & non-finite numbers
    idx => ({
      kind: 'bad-numbers',
      strictMustFail: true,
      payload: {
        basePreset: pick(rand, Object.keys(BUILTIN_PRESETS)),
        surface: { opacity: idx % 2 ? -42 : 999, blur: NaN, borderOpacity: Infinity, composer: { radius: -5, minHeight: 9999, focusGlow: 4.2 } },
        backdrop: { ambient: 'fireflies', intensity: -1, dim: 5, blur: 100 },
        typingFx: { effect: 'aurora-ribbon', intensity: 12 },
        mascot: { scale: 0.01 },
      },
    }),
    // 2: Invalid enums & wrong types
    idx => ({
      kind: 'bad-enums',
      strictMustFail: true,
      payload: {
        schemaVersion: 99,
        basePreset: `nonexistent-preset-${idx}`,
        mode: 'ultraviolet',
        status: 'teleporting',
        persona: 'unknown-alien-model',
        surface: { shape: 'octagon', border: 'laser', palette: 'plaid', colorSource: 'rainbow', accent: 'not-a-hex' },
        backdrop: { ambient: 'lava', effect: 'meteors', respectHostNative: 'yes', forceEffect: 1 },
        typingFx: { effect: 'fireworks', anchor: 'floating', palette: 'neon', accent: '#12345' },
        ornaments: { tail: 'dragon', innerFx: 'glitch', cornerCharm: 'crown', composerTop: 'hat' },
        mascot: { enabled: 'true', bindMode: 'multi', assetPack: '3d-mesh', nameplate: 'banner', motion: 'turbo' },
        policy: { scope: 'everywhere', assistantRestraint: 'chaos', dedupeTurnMascot: 0, quietOnDialog: 'no' },
      },
    }),
    // 3: Dangerous URLs & XSS SVG data URLs
    idx => {
      const dangerousUrls = [
        'javascript:alert(1)',
        'vbscript:msgbox(1)',
        'file:///etc/passwd',
        'data:text/html,<script>alert(1)</script>',
        'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
        'data:image/svg+xml;utf8,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%3E%3Cscript%3Ealert(1)%3C/script%3E%3C/svg%3E',
        'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)">x</a></svg>'),
        '../../../etc/shadow',
      ];
      const badUrl = dangerousUrls[idx % dangerousUrls.length];
      return {
        kind: 'unsafe-url',
        strictMustFail: true,
        payload: {
          basePreset: 'imessage',
          backdrop: { ambient: 'wallpaper', wallpaper: badUrl },
          mascot: { customAvatars: { gemini: { idle: badUrl } } },
        },
      };
    },
    // 4: ReDoS / unsafe regex in modelBindings
    idx => ({
      kind: 'unsafe-regex',
      strictMustFail: true,
      payload: {
        basePreset: 'cyber-neon',
        mascot: {
          modelBindings: [
            { id: `evil-${idx}`, match: ['/(a+)+$/i', '/(a|aa)+b/i', 'x'.repeat(200)] },
          ],
        },
      },
    }),
    // 5: Legacy v1 aliases & messy coercible input (valid in non-strict normalize, warning/error in strict)
    idx => {
      const preset = Object.keys(BUILTIN_PRESETS)[idx % Object.keys(BUILTIN_PRESETS).length];
      return {
        kind: 'legacy-v1-unknown-keys',
        strictMustFail: true,
        payload: {
          schemaVersion: 1,
          skin: preset,
          scope: pick(rand, REGISTRY.scopes),
          snowfall: pick(rand, ['off', 'gentle', 'blizzard']),
          showComposerMascot: idx % 2 === 0,
          characterPack: idx % 2 === 1,
          unknownExtraField: { nested: idx },
        },
      };
    },
    // 6: Deeply nested & circular structures (tested safely via validateRecipe + non-cyclic deep fallback)
    idx => {
      if (idx % 2 === 0) {
        const circular = { basePreset: 'imessage', surface: {} };
        circular.surface.self = circular;
        return { kind: 'circular', cyclic: true, strictMustFail: true, expectedCode: 'CIRCULAR_REFERENCE', payload: circular };
      }
      let deep = { leaf: true };
      for (let d = 0; d < 16; d++) deep = { nested: deep };
      return {
        kind: 'max-depth',
        strictMustFail: true,
        expectedCode: 'MAX_DEPTH_EXCEEDED',
        payload: { basePreset: 'imessage', extra: deep },
      };
    },
    // 7: Primitive / null / array / sparse weird inputs
    idx => {
      const weird = [null, undefined, 42, 'cyber-neon', [], [1, 2, 3], true, { surface: null, backdrop: [], typingFx: 'ink-ripple', mascot: 7, policy: false }];
      return {
        kind: 'non-object-or-null-sections',
        strictMustFail: true,
        payload: weird[idx % weird.length],
      };
    },
  ];

  for (let j = 0; j < 140; j++) {
    const scenario = adversarialGenerators[j % adversarialGenerators.length](j);

    // validateRecipe must NEVER throw on any adversarial input
    const strictRes = validateRecipe(scenario.payload, { strict: true });
    assert.equal(typeof strictRes.valid, 'boolean');
    if (scenario.strictMustFail) {
      assert.equal(strictRes.valid, false, `Adversarial case #${j} (${scenario.kind}) unexpectedly passed strict validation`);
      assert.ok(strictRes.errors.length > 0);
      if (scenario.expectedCode) {
        assert.ok(
          strictRes.errors.some(e => e.code === scenario.expectedCode),
          `Expected ${scenario.expectedCode} for ${scenario.kind}, got ${JSON.stringify(strictRes.errors)}`,
        );
      }
    }

    // For non-cyclic payloads, non-strict normalize + contrast + diff + share must never crash and must remain idempotent
    if (!scenario.cyclic) {
      const fallbackNorm1 = normalizeRecipe(scenario.payload);
      const fallbackNorm2 = normalizeRecipe(scenario.payload);
      const fallbackIdempotent = normalizeRecipe(fallbackNorm1, { strict: true });
      assert.deepEqual(fallbackNorm1, fallbackNorm2, `Non-deterministic fallback normalize on ${scenario.kind} #${j}`);
      assert.deepEqual(fallbackIdempotent, fallbackNorm1, `Fallback normalize output not strictly clean on ${scenario.kind} #${j}`);

      const contrast = auditRecipeContrast(fallbackNorm1);
      assert.ok(Number.isFinite(contrast.minRatio) && contrast.minRatio >= 1 && contrast.minRatio <= 21.01);

      const diff = diffRecipes(DEFAULT_RECIPE, fallbackNorm1);
      const applied = applyRecipeDiff(DEFAULT_RECIPE, diff);
      assert.equal(diffRecipes(applied, fallbackNorm1).equal, true);

      const encoded = await encodeShareRecipe(fallbackNorm1);
      const decoded = await decodeShareRecipe(encoded.hash);
      assert.deepEqual(decoded.recipe, encoded.recipe);
    }

    edgeMutations++;
  }

  // Fuzz malformed share tokens as well
  const badShareTokens = [
    '',
    'v2.abc',
    '#r=v1.!!!not-base64!!!',
    '#r=v1.a',
    '#r=v1.' + 'A'.repeat(20000),
    '#r=v1.AAAA',
    12345,
    null,
  ];
  for (const badToken of badShareTokens) {
    await assert.rejects(() => decodeShareRecipe(badToken), /TypeError|RangeError|SyntaxError|Error/);
  }

  // Verify applyRecipeDiff rejects prototype-pollution diff entries cleanly
  assert.throws(
    () => applyRecipeDiff(DEFAULT_RECIPE, [{ path: '__proto__.polluted', kind: 'changed', after: 'boom' }]),
    /Forbidden prototype-pollution key/i,
  );
  assert.throws(
    () => applyRecipeDiff(DEFAULT_RECIPE, [{ path: 'surface.accent', kind: 'changed', after: JSON.parse('{"__proto__":{"polluted":"diff"}}') }]),
    /Forbidden prototype-pollution key/i,
  );

  // Final assertions: exact 500 mutations, 100% coverage of themes/FX/ambients, zero prototype pollution
  assert.equal(validMutations + edgeMutations, 500, 'Expected exactly 500 stress & fuzz mutations');
  assert.equal(seenThemes.size, 30, `Expected all 30 themes covered, got ${seenThemes.size}`);
  assert.equal(seenTypingFx.size, REGISTRY.typingFx.length, 'Expected 100% typing FX coverage');
  assert.equal(seenAmbients.size, REGISTRY.ambient.length, 'Expected 100% ambient backdrop coverage');
  assert.equal(seenBackdrops.size, REGISTRY.backdrops.length, 'Expected 100% particle backdrop coverage');
  assertNoPrototypePollution('after 500 Node stress/fuzz mutations');
});

// ---------------------------------------------------------------------------
// 2. Headless Chromium Zero-Leak Lifecycle & Hot-Swap Stress Suite
// ---------------------------------------------------------------------------

async function runChromiumZeroLeakSuite(createBubbleEngine, payload) {
  const { themes, typingFxList, ambientList, backdropList, tinyPng } = payload;
  const check = (cond, msg) => { if (!cond) throw new Error(msg); };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  const consoleErrors = [];
  const uncaughtErrors = [];
  const origConsoleError = console.error;
  console.error = (...args) => {
    consoleErrors.push(args.map(String).join(' '));
    origConsoleError.apply(console, args);
  };
  const onError = event => uncaughtErrors.push(event.message || String(event.error || 'error'));
  const onRejection = event => uncaughtErrors.push(String(event.reason || 'unhandledrejection'));
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  // Controllable prefers-reduced-motion & document.hidden for quiet/pause stress toggles
  const nativeMatchMedia = window.matchMedia.bind(window);
  const reduceMotion = Object.assign(new EventTarget(), { matches: false });
  window.matchMedia = query => query.includes('prefers-reduced-motion') ? reduceMotion : nativeMatchMedia(query);

  let simulatedHidden = false;
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => simulatedHidden,
  });

  const root = document.querySelector('#chat');
  const composer = document.querySelector('[data-ab-role="composer"]');
  const editor = composer.querySelector('[contenteditable]');
  const roleHosts = Array.from(root.querySelectorAll('[data-ab-role]'));

  function countAllNodes(doc) {
    const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_ALL);
    let count = 1; // document itself
    while (walker.nextNode()) count++;
    return count;
  }

  function snapshotAttributes(el) {
    const map = {};
    for (const attr of Array.from(el.attributes)) {
      if (attr.name === 'style') continue;
      map[attr.name] = attr.value;
    }
    return JSON.stringify(map);
  }

  function placeCaretAndType(text) {
    editor.focus();
    // Mutate the existing text node in place so the fixture's own DOM node count stays invariant.
    if (!editor.firstChild || editor.firstChild.nodeType !== Node.TEXT_NODE) {
      editor.textContent = text;
    } else {
      editor.firstChild.nodeValue = text;
    }
    const textNode = editor.firstChild;
    const range = document.createRange();
    range.setStart(textNode, textNode.nodeValue.length);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    editor.dispatchEvent(new Event('beforeinput', { bubbles: true }));
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function sendKeyburst(rounds = 3) {
    for (let r = 0; r < rounds; r++) {
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }
  }

  // Capture pristine DOM baseline BEFORE any engine mounts
  const baselineElementCount = document.querySelectorAll('*').length;
  const baselineNodeCount = countAllNodes(document);
  const baselineRootAttrs = snapshotAttributes(root);
  const baselineBodyAttrs = snapshotAttributes(document.body);
  const baselineHostAttrs = roleHosts.map(h => snapshotAttributes(h));

  function assertZeroLeaks(label) {
    const managed = document.querySelectorAll('[data-ab-managed]').length;
    const slots = document.querySelectorAll('[data-ab-slot]').length;
    const runtimes = document.querySelectorAll('[data-ab-runtime]').length;
    const strayLayers = document.querySelectorAll(
      '[data-ab-layer], [data-ab-typing], [data-ab-ambient], [data-ab-badge], [data-ab-fireflies], [data-ab-particles], [data-ab-ornament]',
    ).length;
    const currentElements = document.querySelectorAll('*').length;
    const currentNodes = countAllNodes(document);

    check(managed === 0, `[${label}] Leaked [data-ab-managed] elements: ${managed}`);
    check(slots === 0, `[${label}] Leaked [data-ab-slot] elements: ${slots}`);
    check(runtimes === 0, `[${label}] Leaked [data-ab-runtime] attributes: ${runtimes}`);
    check(strayLayers === 0, `[${label}] Leaked stray AB layer nodes: ${strayLayers}`);
    check(
      currentElements === baselineElementCount,
      `[${label}] Element count drift: expected ${baselineElementCount}, got ${currentElements}`,
    );
    check(
      currentNodes === baselineNodeCount,
      `[${label}] Total DOM node count drift: expected ${baselineNodeCount}, got ${currentNodes}`,
    );
    check(root.style.length === 0, `[${label}] Root inline CSS variables leaked (${root.style.length})`);
    check(snapshotAttributes(root) === baselineRootAttrs, `[${label}] Root attributes drifted: ${snapshotAttributes(root)}`);
    check(snapshotAttributes(document.body) === baselineBodyAttrs, `[${label}] Body attributes drifted`);
    for (let idx = 0; idx < roleHosts.length; idx++) {
      const host = roleHosts[idx];
      check(host.style.length === 0, `[${label}] Host #${idx} inline styles leaked (${host.style.length})`);
      check(snapshotAttributes(host) === baselineHostAttrs[idx], `[${label}] Host #${idx} attributes drifted: ${snapshotAttributes(host)}`);
    }
  }

  assertZeroLeaks('pre-mount-baseline');

  try {
    // -----------------------------------------------------------------------
    // Phase A: Live hot-swap sweep across ALL 30 themes, ALL typing FX,
    // ALL ambient backdrops, and dark/light/zen/quiet/reduced-motion toggles.
    // -----------------------------------------------------------------------
    const engine = createBubbleEngine(root, {
      ...themes[0].recipe,
      effectRoot: document.body,
    }).mount();

    try {
      check(root.getAttribute('data-ab-runtime') === 'mounted', 'Phase A engine did not mount');

      // A1. Cycle rapidly through ALL 30 themes
      for (let i = 0; i < themes.length; i++) {
        const theme = themes[i];
        engine.update({ recipe: theme.recipe });
        check(
          root.getAttribute('data-ab-skin') === theme.recipe.basePreset,
          `Theme ${theme.id}: expected skin ${theme.recipe.basePreset}, got ${root.getAttribute('data-ab-skin')}`,
        );
        placeCaretAndType(`theme-${i}-${theme.id}`);
        if (i % 3 === 0) sendKeyburst(1);
      }

      // A2. Cycle rapidly through ALL typing FX (including aurora-ribbon, matrix-glyph, ink-ripple)
      // firing real input + send events on EVERY single one!
      for (let i = 0; i < typingFxList.length; i++) {
        const effect = typingFxList[i];
        const anchor = i % 2 === 0 ? 'caret' : 'composer-rim';
        engine.update({
          basePreset: 'cyber-neon',
          mode: i % 2 === 0 ? 'dark' : 'light',
          policy: { scope: 'bubbles+composer', quietOnDialog: true },
          typingFx: { effect, anchor, intensity: 1, palette: 'native' },
        });
        const typingSlot = composer.querySelector('[data-ab-slot="typing-fx"]');
        if (effect === 'none') {
          check(typingSlot === null, 'typingFx=none should not mount typing-fx slot');
        } else {
          check(
            typingSlot?.getAttribute('data-ab-typing') === effect,
            `typingFx=${effect} failed to mount`,
          );
          placeCaretAndType(`fx-${effect}-typing-burst`);
          sendKeyburst(3);
          check(
            typingSlot.querySelectorAll(':scope > i').length > 0,
            `typingFx=${effect} emitted 0 motes on input/send`,
          );
          check(
            typingSlot.childElementCount <= 34,
            `typingFx=${effect} exceeded bounded DOM cap: ${typingSlot.childElementCount}`,
          );
        }
      }

      // A3. Cycle rapidly through ALL ambient backdrops (incl. aurora & fireflies) + particle scenes
      for (let i = 0; i < ambientList.length; i++) {
        const ambient = ambientList[i];
        const effect = backdropList[i % backdropList.length];
        engine.update({
          backdrop: {
            ambient,
            effect,
            intensity: 0.45,
            wallpaper: ambient === 'wallpaper' ? tinyPng : '',
            dim: 0.25,
            blur: 0,
            respectHostNative: false,
            forceEffect: true,
          },
        });
        const backdrops = document.querySelectorAll('[data-ab-slot="backdrop"]');
        if (ambient === 'none' && effect === 'none') {
          check(backdrops.length === 0, 'none/none backdrop should not leave backdrop slot');
        } else {
          check(backdrops.length === 1, `Ambient ${ambient} expected 1 backdrop slot, found ${backdrops.length}`);
          check(
            backdrops[0].getAttribute('data-ab-ambient') === ambient,
            `Ambient mismatch: expected ${ambient}, got ${backdrops[0].getAttribute('data-ab-ambient')}`,
          );
          if (ambient === 'fireflies') {
            check(
              backdrops[0].querySelectorAll('[data-ab-fireflies="ambient"] > i').length === 14,
              'fireflies ambient did not mount 14 firefly nodes',
            );
          }
        }
      }

      // A4. Dark / Light / Zen / Quiet / Reduced-Motion / Visibility toggles
      engine.setBackdrop({ ambient: 'fireflies', effect: 'starlight', intensity: 0.4, forceEffect: true });
      engine.setTypingFx({ effect: 'ink-ripple', anchor: 'caret', intensity: 1, palette: 'native' });

      for (const mode of ['dark', 'light', 'dark', 'auto', 'light', 'dark']) {
        engine.setMode(mode);
      }

      engine.setZen(true);
      check(root.getAttribute('data-ab-zen') === 'true', 'Zen mode failed to activate');
      engine.toggleZen();
      check(root.getAttribute('data-ab-zen') === null, 'Zen mode failed to deactivate');
      engine.setZen(true);
      engine.setZen(false);

      composer.setAttribute('data-ab-composer-quiet', 'true');
      engine.refresh();
      check(composer.querySelector('[data-ab-slot="typing-fx"]') === null, 'Quiet composer should suppress typing-fx slot');
      placeCaretAndType('quiet-input-ignored');
      composer.removeAttribute('data-ab-composer-quiet');
      engine.refresh();
      check(composer.querySelector('[data-ab-slot="typing-fx"]') !== null, 'Clearing quiet did not restore typing-fx slot');

      reduceMotion.matches = true;
      reduceMotion.dispatchEvent(new Event('change'));
      check(root.getAttribute('data-ab-effects-paused') === 'true', 'Reduced motion did not pause effects');
      reduceMotion.matches = false;
      reduceMotion.dispatchEvent(new Event('change'));

      simulatedHidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
      check(root.getAttribute('data-ab-effects-paused') === 'true', 'Hidden page did not pause effects');
      simulatedHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
      check(root.getAttribute('data-ab-effects-paused') === 'false', 'Visible page did not resume effects');
    } finally {
      engine.destroy();
    }

    assertZeroLeaks('after-phase-a-hot-swap');

    // -----------------------------------------------------------------------
    // Phase B: 20 Consecutive Mount -> Rapid-Typing -> Destroy Cycles
    // -----------------------------------------------------------------------
    const nonNoneTyping = typingFxList.filter(fx => fx !== 'none');
    const nonNoneAmbients = ambientList.filter(amb => amb !== 'none');
    const nonNoneBackdrops = backdropList.filter(b => b !== 'none');
    const ornamentPresets = [
      { tail: 'imessage', innerFx: 'corner-frost', cornerCharm: 'sakura-blossom', composerTop: 'snow-drift' },
      { tail: 'persona-chibi', innerFx: 'paper-stitch', cornerCharm: 'washi-tape', composerTop: 'sakura-twig' },
      { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'pixel-cursor', composerTop: 'persona-ears' },
      { tail: 'imessage', innerFx: 'corner-frost', cornerCharm: 'persona-charm', composerTop: 'snow-drift' },
    ];

    const LIFECYCLE_CYCLES = 20;
    for (let cycle = 0; cycle < LIFECYCLE_CYCLES; cycle++) {
      const baseTheme = themes[cycle % themes.length];
      const fx = nonNoneTyping[cycle % nonNoneTyping.length];
      const ambient = nonNoneAmbients[cycle % nonNoneAmbients.length];
      const backdropEffect = nonNoneBackdrops[cycle % nonNoneBackdrops.length];
      const ornaments = ornamentPresets[cycle % ornamentPresets.length];

      const cycleEngine = createBubbleEngine(root, {
        ...baseTheme.recipe,
        mode: cycle % 2 === 0 ? 'dark' : 'light',
        effectRoot: document.body,
        backdrop: {
          ambient,
          effect: backdropEffect,
          intensity: 0.5,
          wallpaper: ambient === 'wallpaper' ? tinyPng : '',
          dim: 0.25,
          blur: 0,
          respectHostNative: false,
          forceEffect: true,
        },
        typingFx: {
          effect: fx,
          anchor: cycle % 2 === 0 ? 'caret' : 'composer-rim',
          intensity: 1,
          palette: 'native',
        },
        ornaments,
        mascot: {
          ...baseTheme.recipe.mascot,
          enabled: true,
          assetPack: cycle % 2 === 0 ? 'builtin-svg' : 'builtin-chibi',
          assistantPlacement: 'inline',
          composerPlacement: 'top-right',
        },
        policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
      }).mount();

      try {
        check(root.getAttribute('data-ab-runtime') === 'mounted', `Cycle ${cycle}: missing mounted attr`);
        check(document.querySelectorAll('[data-ab-managed]').length > 0, `Cycle ${cycle}: expected managed nodes while mounted`);
        check(document.querySelectorAll('[data-ab-slot]').length > 0, `Cycle ${cycle}: expected slots while mounted`);

        // Rapid typing & send bursts
        for (let k = 0; k < 6; k++) {
          placeCaretAndType(`cycle-${cycle}-fx-${fx}-stroke-${k}`);
        }
        sendKeyburst(5);

        const typingSlot = composer.querySelector('[data-ab-slot="typing-fx"]');
        check(typingSlot !== null, `Cycle ${cycle}: typing slot missing`);
        check(typingSlot.childElementCount <= 34, `Cycle ${cycle}: typing slot overflow (${typingSlot.childElementCount})`);

        // Toggle zen and quiet mid-cycle on alternating iterations
        if (cycle % 2 === 1) {
          cycleEngine.setZen(true);
          composer.setAttribute('data-ab-composer-quiet', 'true');
          cycleEngine.refresh();
          composer.removeAttribute('data-ab-composer-quiet');
          cycleEngine.setZen(false);
        }

        // Arm pending 35ms beforeinput/keydown fallback timer & MutationObserver schedule() timer right before destroy()
        editor.dispatchEvent(new Event('beforeinput', { bubbles: true }));
        editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
        composer.setAttribute('data-ab-composer-quiet', 'true');
        composer.removeAttribute('data-ab-composer-quiet');
      } finally {
        cycleEngine.destroy();
        // Verify destroy() is safely idempotent
        cycleEngine.destroy();
      }

      // Assert exact 0 leaks and +/- 0 DOM node count after EVERY destroy()!
      assertZeroLeaks(`cycle-${cycle + 1}-post-destroy`);

      // Fire post-destroy input/send/shortcut events to ensure no leaked listeners resurrect nodes
      placeCaretAndType(`post-destroy-${cycle}`);
      sendKeyburst(2);
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', altKey: true, shiftKey: true, bubbles: true }));
      composer.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      if (cycle % 5 === 4 || cycle === LIFECYCLE_CYCLES - 1) {
        // Wait beyond the 35ms beforeinput fallback timer & 32ms engine schedule timer
        await sleep(45);
      }
      assertZeroLeaks(`cycle-${cycle + 1}-post-destroy-events`);
    }

    return {
      themesTested: themes.length,
      typingFxTested: typingFxList.length,
      ambientsTested: ambientList.length,
      lifecycleCycles: LIFECYCLE_CYCLES,
      baselineElementCount,
      finalElementCount: document.querySelectorAll('*').length,
      baselineNodeCount,
      finalNodeCount: countAllNodes(document),
      consoleErrors,
      uncaughtErrors,
    };
  } finally {
    console.error = origConsoleError;
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    window.matchMedia = nativeMatchMedia;
    delete document.hidden;
  }
}

test(
  'headless Chromium zero-leak stress: 30 themes, all typing FX, all ambients, toggles, and 20 mount-type-destroy cycles',
  browserRequired,
  async t => {
    const themes = loadAllCatalogThemes().map(t => ({ id: t.id, recipe: t.normalized }));
    const dir = makeTempDir(t, 'ab-chromium-stress-');

    writeFileSync(join(dir, 'theme.css'), compileThemeCss({ target: 'generic' }));
    const engineUrl = new URL('../src/core/engine.mjs', import.meta.url).href;
    const payload = {
      themes,
      typingFxList: [...REGISTRY.typingFx],
      ambientList: [...REGISTRY.ambient],
      backdropList: [...REGISTRY.backdrops],
      tinyPng: TINY_PNG_DATA_URL,
    };

    writeFileSync(
      join(dir, 'stress-runner.mjs'),
      `
        import { createBubbleEngine } from ${JSON.stringify(engineUrl)};
        const PAYLOAD = ${JSON.stringify(payload)};
        window.__RUN_ZERO_LEAK_STRESS__ = () => (${runChromiumZeroLeakSuite})(createBubbleEngine, PAYLOAD);
      `,
    );

    writeFileSync(
      join(dir, 'fixture.html'),
      `<!doctype html>
      <meta charset="utf-8">
      <link rel="stylesheet" href="theme.css">
      <style>
        body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
        #chat { position: relative; max-width: 680px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
        [data-ab-role="user"], [data-ab-role="assistant"], [data-ab-role="composer"] {
          position: relative; padding: 14px 16px; border-radius: 16px; min-height: 44px;
        }
        [contenteditable] { min-height: 24px; outline: none; }
      </style>
      <main id="chat">
        <div data-ab-role="user">Stress test user turn with ornaments and surface paint.</div>
        <article data-ab-role="assistant" data-ab-live-turn="true">Live assistant bubble receiving streaming tokens.</article>
        <article data-ab-role="assistant" data-ab-turn-persona="claude">Historical assistant bubble with persona binding.</article>
        <form data-ab-role="composer"><div contenteditable="true">Seed composer text</div></form>
      </main>
      <script type="module" src="stress-runner.mjs"></script>`,
    );

    const page = await openTestPage(t, pathToFileURL(join(dir, 'fixture.html')).href, { monitor: true });
    await page.waitFor('typeof window.__RUN_ZERO_LEAK_STRESS__ === "function"');
    const summary = await page.evaluate('window.__RUN_ZERO_LEAK_STRESS__()');

    assert.equal(summary.themesTested, 30);
    assert.equal(summary.typingFxTested, REGISTRY.typingFx.length);
    assert.equal(summary.ambientsTested, REGISTRY.ambient.length);
    assert.equal(summary.lifecycleCycles, 20);
    assert.equal(summary.finalElementCount, summary.baselineElementCount);
    assert.equal(summary.finalNodeCount, summary.baselineNodeCount);
    assert.deepEqual(summary.consoleErrors, [], `Unexpected console.error calls: ${summary.consoleErrors.join('; ')}`);
    assert.deepEqual(summary.uncaughtErrors, [], `Unexpected window errors: ${summary.uncaughtErrors.join('; ')}`);
    assert.deepEqual(page.errors, [], `Unexpected CDP browser errors: ${page.errors.join('; ')}`);
  },
);

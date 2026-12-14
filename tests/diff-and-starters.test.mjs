import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  RECIPE_DIFF_LAYERS,
  applyRecipeDiff,
  diffRecipes,
  formatRecipeDiffText,
  summarizeRecipeDiff,
} from '../src/core/diff.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  createUseAgentBubbles as createReactHook,
  resolveReactBubbleOptions,
  setReactHooks,
  useAgentBubbles as useReactAgentBubbles,
} from '../examples/react-starter/useAgentBubbles.mjs';
import {
  createUseAgentBubbles as createVueComposable,
  resolveVueBubbleOptions,
  setVueApi,
  useAgentBubbles as useVueAgentBubbles,
} from '../examples/vue-starter/useAgentBubbles.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const GENERATOR_SCRIPT = join(REPO_ROOT, 'examples', 'open-webui-theme', 'generate.mjs');

function makeTempDir(t, prefix = 'ab-wave5-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function trySymlinkSync(target, linkPath, type) {
  try {
    symlinkSync(target, linkPath, type);
    return true;
  } catch (err) {
    if (process.platform === 'win32' && (err?.code === 'EPERM' || err?.code === 'EACCES')) {
      return false;
    }
    throw err;
  }
}

function loadAllCatalogRecipes() {
  return THEME_PAGES.map(page => ({
    id: page.id,
    slug: page.slug,
    recipe: page.preset
      ? { basePreset: page.id, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(readFileSync(join(REPO_ROOT, 'examples', 'recipes', `${page.id}.json`), 'utf8')),
  }));
}

function extractSpecifiers(code) {
  const specs = [];
  const staticRe = /(?:^|[;\n}])\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?(['"])([^'"]+)\1/g;
  const dynamicRe = /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  for (const re of [staticRe, dynamicRe]) {
    let m;
    while ((m = re.exec(code))) specs.push(m[2]);
  }
  return specs;
}

function createMockEngineFactory() {
  const instances = [];
  function createBubbleEngine(root, initial = {}) {
    let recipe = normalizeRecipe(initial);
    let mounted = false;
    let zen = false;
    const calls = {
      mount: 0,
      destroy: 0,
      applyRecipe: [],
      refresh: [],
      setZen: [],
      setMode: [],
      setStatus: [],
      setPersona: [],
      setPreset: [],
    };
    const api = {
      root,
      calls,
      mount() {
        mounted = true;
        calls.mount += 1;
        return api;
      },
      destroy() {
        mounted = false;
        calls.destroy += 1;
      },
      isMounted: () => mounted,
      applyRecipe(patch = {}) {
        recipe = patch.recipe ? normalizeRecipe(patch) : normalizeRecipe({ recipe, ...patch });
        calls.applyRecipe.push(structuredClone(patch));
        return api;
      },
      getRecipe: () => structuredClone(recipe),
      refresh(state = {}) {
        calls.refresh.push(structuredClone(state));
        return api;
      },
      setPreset(basePreset) {
        recipe = normalizeRecipe({ ...recipe, basePreset });
        calls.setPreset.push(basePreset);
        return api;
      },
      setMode(mode) {
        recipe = normalizeRecipe({ ...recipe, mode });
        calls.setMode.push(mode);
        return api;
      },
      setStatus(status) {
        recipe = normalizeRecipe({ ...recipe, status });
        calls.setStatus.push(status);
        return api;
      },
      setPersona(persona) {
        recipe = normalizeRecipe({ ...recipe, persona });
        calls.setPersona.push(persona);
        return api;
      },
      setZen(enabled) {
        zen = Boolean(enabled);
        calls.setZen.push(zen);
        return zen;
      },
      toggleZen() {
        return api.setZen(!zen);
      },
      isZen: () => zen,
    };
    instances.push(api);
    return api;
  }
  return { createBubbleEngine, instances };
}

function createFakeDomRoot() {
  return {
    ownerDocument: { defaultView: {} },
    querySelectorAll: () => [],
  };
}

// ---------------------------------------------------------------------------
// 1. Browser-Safety & Zero-CDN Verification
// ---------------------------------------------------------------------------

test('src/core/diff.mjs and framework starter hooks contain zero transitive node:* imports', () => {
  const entrypoints = [
    'src/core/diff.mjs',
    'examples/react-starter/useAgentBubbles.mjs',
    'examples/vue-starter/useAgentBubbles.mjs',
  ];
  const visited = new Set();
  const nodeViolations = [];

  function walk(relPath) {
    const norm = normalize(relPath).replaceAll('\\', '/');
    if (visited.has(norm)) return;
    visited.add(norm);
    const abs = join(REPO_ROOT, norm);
    const code = readFileSync(abs, 'utf8');
    for (const spec of extractSpecifiers(code)) {
      if (spec.startsWith('node:')) {
        nodeViolations.push({ file: norm, spec });
      } else if (spec.startsWith('.')) {
        const nextRel = relative(REPO_ROOT, resolve(dirname(abs), spec)).replaceAll('\\', '/');
        walk(nextRel);
      }
    }
  }

  for (const entry of entrypoints) walk(entry);
  assert.ok(visited.has('src/core/diff.mjs'));
  assert.ok(visited.has('src/core/recipe.mjs'));
  assert.deepEqual(nodeViolations, [], `Expected zero node:* imports, found: ${JSON.stringify(nodeViolations)}`);

  const reactHtml = readFileSync(join(REPO_ROOT, 'examples/react-starter/index.html'), 'utf8');
  assert.doesNotMatch(
    reactHtml,
    /(?:src|href)\s*=\s*["'](?:https?:)?\/\/|from\s+["']https?:\/\//i,
    'React smoke demo must be 100% zero-CDN',
  );
  assert.doesNotMatch(reactHtml, /\.innerHTML\s*=/, 'React smoke demo must not assign innerHTML');
  assert.match(reactHtml, /<html\b[^>]*lang="en"/i);
  assert.match(reactHtml, /<main\b/i);
});

// ---------------------------------------------------------------------------
// 2. Recipe Diff & Merge Engine (src/core/diff.mjs)
// ---------------------------------------------------------------------------

test('diffRecipes normalizes equivalent inputs (v1 aliases, $schema, meta) as equal', () => {
  const raw = {
    $schema: '../../schemas/recipe.schema.json',
    meta: { id: 'demo', name: 'Demo Theme' },
    schemaVersion: 2,
    basePreset: 'imessage',
    scope: 'bubbles+composer',
  };
  const canonical = normalizeRecipe({
    basePreset: 'imessage',
    policy: { scope: 'bubbles+composer' },
  });

  const diff = diffRecipes(raw, canonical);
  assert.equal(diff.equal, true);
  assert.equal(diff.count, 0);
  assert.deepEqual(diff.layersChanged, []);
  assert.deepEqual(diff.changes, []);

  const summary = summarizeRecipeDiff(raw, canonical);
  assert.equal(summary.equal, true);
  assert.equal(summary.summary, 'No changes');
  assert.deepEqual(summary.countsByKind, { added: 0, removed: 0, changed: 0 });
});

test('diffRecipes tracks nested surface roles, models (incl. dotted IDs), customAvatars, additions, and removals', () => {
  const before = {
    basePreset: 'imessage',
    mode: 'light',
    surface: {
      opacity: 0.95,
      user: { opacity: 0.9, blur: 6 },
      assistant: { opacity: 0.92 },
      composer: { radius: 18, minHeight: 56, focusGlow: 0.35 },
    },
    mascot: {
      customAvatars: {
        claude: { default: 'https://example.com/claude-a.png', thinking: 'https://example.com/claude-think.png' },
        'gpt-4.1': { default: 'https://example.com/gpt.png' },
      },
      modelBindings: [
        {
          id: 'qwen',
          character: 'qwen',
          accent: '#7953b8',
          match: ['qwq', 'qwen'],
          avatars: { default: 'https://example.com/qwen.png' },
        },
        {
          id: 'grok',
          character: 'grok',
          accent: '#35699a',
          match: ['xai'],
        },
      ],
    },
    policy: { scope: 'bubbles+composer' },
  };

  const after = {
    basePreset: 'cyber-neon',
    mode: 'dark',
    persona: 'gpt-4.1',
    surface: {
      opacity: 0.88,
      blur: 14,
      user: { opacity: 0.94 }, // blur removed
      assistant: { opacity: 0.85, blur: 10 }, // blur added
      composer: { radius: 24, focusGlow: 0.45 }, // minHeight removed
    },
    backdrop: { ambient: 'aurora-glow', effect: 'starlight', intensity: 0.35 },
    typingFx: { effect: 'neon-pulse', anchor: 'caret', intensity: 0.85 },
    ornaments: { tail: 'none', innerFx: 'hud-reticle' },
    mascot: {
      scale: 1.15,
      customAvatars: {
        claude: { default: 'https://example.com/claude-b.png' }, // thinking removed
        gemini: { done: 'https://example.com/gemini-done.png' }, // gemini added, gpt-4.1 removed
      },
    },
    // Top-level `models` shorthand maps into the `models` layer
    models: [
      {
        id: 'qwen',
        character: 'qwen',
        accent: '#a855f7', // changed
        accentDark: '#c084fc', // added
        match: ['qwq', 'qwen3'], // changed
        avatars: { thinking: 'https://example.com/qwen-think.png' }, // default removed, thinking added
      },
      {
        id: 'gpt-4.1',
        name: 'GPT-4.1',
        accent: '#10a37f',
        match: ['gpt-4.1', { regex: 'gpt[- ]?4\\.1', flags: 'i' }],
      },
    ],
    policy: { scope: 'bubbles+composer', dedupeTurnMascot: false },
  };

  const beforeSnapshot = structuredClone(before);
  const afterSnapshot = structuredClone(after);
  const diff = diffRecipes(before, after);

  assert.equal(diff.equal, false);
  assert.equal(diff.count, diff.changes.length);
  assert.deepEqual(diff.layersChanged, RECIPE_DIFF_LAYERS);

  const byPath = new Map(diff.changes.map(c => [c.path, c]));
  assert.deepEqual(byPath.get('surface.user.blur'), {
    path: 'surface.user.blur',
    layer: 'surface',
    kind: 'removed',
    before: 6,
    after: undefined,
  });
  assert.deepEqual(byPath.get('surface.assistant.blur'), {
    path: 'surface.assistant.blur',
    layer: 'surface',
    kind: 'added',
    before: undefined,
    after: 10,
  });
  assert.deepEqual(byPath.get('surface.composer.minHeight'), {
    path: 'surface.composer.minHeight',
    layer: 'surface',
    kind: 'removed',
    before: 56,
    after: undefined,
  });
  assert.equal(byPath.get('mascot.customAvatars.claude.default')?.kind, 'changed');
  assert.equal(byPath.get('mascot.customAvatars.claude.thinking')?.kind, 'removed');
  assert.equal(byPath.get('mascot.customAvatars["gpt-4.1"].default')?.kind, 'removed');
  assert.equal(byPath.get('mascot.customAvatars.gemini.done')?.kind, 'added');

  assert.equal(byPath.get('models.grok')?.kind, 'removed');
  assert.equal(byPath.get('models["gpt-4.1"]')?.kind, 'added');
  assert.equal(byPath.get('models.qwen.accent')?.kind, 'changed');
  assert.equal(byPath.get('models.qwen.accentDark')?.kind, 'added');
  assert.equal(byPath.get('models.qwen.match')?.kind, 'changed');
  assert.equal(byPath.get('models.qwen.avatars.default')?.kind, 'removed');
  assert.equal(byPath.get('models.qwen.avatars.thinking')?.kind, 'added');

  // Round-trip forward and backward
  const reconstructed = applyRecipeDiff(before, diff.changes);
  assert.equal(diffRecipes(reconstructed, after).equal, true);
  assert.equal(reconstructed.persona, 'gpt-4.1');

  const reverseDiff = diffRecipes(after, before);
  assert.equal(reverseDiff.count, diff.count);
  const reversedBack = applyRecipeDiff(after, reverseDiff);
  assert.equal(diffRecipes(reversedBack, before).equal, true);

  // Layer filtering
  const surfaceOnly = diffRecipes(before, after, { layers: ['surface', 'models'] });
  assert.deepEqual(surfaceOnly.layersChanged, ['surface', 'models']);
  assert.ok(surfaceOnly.changes.every(c => c.layer === 'surface' || c.layer === 'models'));

  // Immutability check
  assert.deepEqual(before, beforeSnapshot);
  assert.deepEqual(after, afterSnapshot);
});

test('diffRecipes and applyRecipeDiff satisfy round-trip identity across all 7 presets and all 31 catalog themes', () => {
  const presets = Object.values(BUILTIN_PRESETS);
  assert.equal(presets.length, 7);
  for (const a of presets) {
    for (const b of presets) {
      const diff = diffRecipes(a, b);
      const applied = applyRecipeDiff(a, diff.changes);
      assert.equal(diffRecipes(applied, b).equal, true, `Preset roundtrip failed: ${a.basePreset} -> ${b.basePreset}`);
    }
  }

  const catalog = loadAllCatalogRecipes();
  assert.equal(catalog.length, THEME_PAGES.length);
  assert.equal(catalog.length, 31);

  // Verify every ordered pair across all 31 themes (961 pairs) for symmetry and exact round-trip identity.
  let checkedPairs = 0;
  for (const a of catalog) {
    for (const b of catalog) {
      const forward = diffRecipes(a.recipe, b.recipe);
      const backward = diffRecipes(b.recipe, a.recipe);
      assert.equal(forward.count, backward.count, `Asymmetric diff count: ${a.id} vs ${b.id}`);
      const rebuilt = applyRecipeDiff(a.recipe, forward.changes);
      const residual = diffRecipes(rebuilt, b.recipe);
      assert.equal(
        residual.equal,
        true,
        `Round-trip mismatch ${a.id} -> ${b.id}: ${JSON.stringify(residual.changes)}`,
      );
      checkedPairs += 1;
    }
  }
  assert.equal(checkedPairs, THEME_PAGES.length * THEME_PAGES.length);
});

test('applyRecipeDiff and diffRecipes strictly reject prototype-pollution keys and malformed inputs', () => {
  const base = { basePreset: 'imessage' };
  const maliciousPaths = [
    '__proto__.polluted',
    'constructor.prototype.polluted',
    'prototype.polluted',
    'surface.__proto__.polluted',
    'surface["__proto__"].polluted',
    'mascot.customAvatars["constructor"].default',
    'models["prototype"].accent',
    'models.qwen.__proto__',
  ];

  for (const path of maliciousPaths) {
    assert.throws(
      () => applyRecipeDiff(base, [{ path, layer: 'surface', kind: 'changed', before: null, after: true }]),
      TypeError,
      `Expected TypeError for malicious path "${path}"`,
    );
  }

  const poisonedValue = JSON.parse('{"__proto__":{"polluted":true},"id":"qwen","accent":"#7953b8"}');
  assert.throws(
    () => applyRecipeDiff(base, [{ path: 'models.qwen', layer: 'models', kind: 'added', before: undefined, after: poisonedValue }]),
    TypeError,
    'Expected TypeError for prototype-pollution key inside after payload',
  );

  assert.throws(
    () => applyRecipeDiff(base, [{ path: 'models.qwen', layer: 'models', kind: 'added', before: undefined, after: { id: '__proto__', accent: '#ffffff' } }]),
    TypeError,
    'Expected TypeError for __proto__ model id inside after payload',
  );

  assert.throws(
    () => applyRecipeDiff(base, [{ path: 'unknownLayer.foo', layer: 'surface', kind: 'changed', before: 1, after: 2 }]),
    TypeError,
  );
  assert.throws(
    () => applyRecipeDiff(base, [{ path: 'surface.opacity', layer: 'surface', kind: 'bogus', before: 1, after: 0.5 }]),
    TypeError,
  );
  assert.throws(() => applyRecipeDiff(base, 'not-an-array'), TypeError);

  // diffRecipes must also ignore prototype-pollution keys safely
  const poisonedRecipe = JSON.parse('{"__proto__":{"polluted":true},"basePreset":"imessage","surface":{"__proto__":{"x":1},"opacity":0.9}}');
  const diff = diffRecipes(base, poisonedRecipe);
  assert.equal(diff.equal, false);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(({}).polluted, undefined);
});

test('formatRecipeDiffText produces deterministic Markdown and plain-text output', () => {
  const catalog = loadAllCatalogRecipes();
  const catppuccin = catalog.find(t => t.id === 'catppuccin-mocha').recipe;
  const tokyo = catalog.find(t => t.id === 'tokyo-night-storm').recipe;

  const equalDiff = diffRecipes(catppuccin, catppuccin);
  assert.equal(formatRecipeDiffText(equalDiff), 'No recipe differences (0 changes).');
  assert.equal(
    formatRecipeDiffText(equalDiff, { title: 'Catppuccin Check' }),
    'Catppuccin Check: No recipe differences (0 changes).',
  );

  const diff = diffRecipes(catppuccin, tokyo);
  const md1 = formatRecipeDiffText(diff);
  const md2 = formatRecipeDiffText(diff);
  assert.equal(md1, md2, 'Markdown formatting must be byte-for-byte deterministic');
  assert.match(md1, /^### Recipe Diff — \d+ changes across \d+ layers/);
  assert.match(md1, /#### surface \(\d+\)/);
  assert.match(md1, /`surface\.palette`: `"pastel-velvet"` -> `"cyber"`/);

  const plain = formatRecipeDiffText(diff, { format: 'plain', title: 'Migration' });
  assert.match(plain, /^Migration: Recipe Diff — \d+ changes across \d+ layers/);
  assert.match(plain, /\[surface\] \(\d+\)/);
  assert.match(plain, /~ surface\.palette: "pastel-velvet" -> "cyber"/);

  // Truncates long wallpaper URLs cleanly
  const longUrl = 'https://example.com/' + 'a'.repeat(200) + '.png';
  const wpDiff = diffRecipes(
    { basePreset: 'imessage' },
    { basePreset: 'imessage', backdrop: { ambient: 'wallpaper', wallpaper: longUrl } },
  );
  const truncated = formatRecipeDiffText(wpDiff, { maxValueLength: 40 });
  assert.match(truncated, /\.\.\.`$/m);
});

// ---------------------------------------------------------------------------
// 3. React Starter Hook Lifecycle (examples/react-starter/useAgentBubbles.mjs)
// ---------------------------------------------------------------------------

test('React useAgentBubbles lifecycle: SSR safety, mount, reactive updates, imperative controls, and destroy cleanup', () => {
  // Pure SSR option resolution works without DOM
  const ssrResolved = resolveReactBubbleOptions({
    theme: 'catppuccin-mocha',
    mode: 'dark',
    model: 'Claude 3.7 Sonnet',
    status: 'thinking',
    zen: true,
  });
  assert.equal(ssrResolved.recipe.surface.palette, 'pastel-velvet');
  assert.equal(ssrResolved.recipe.mode, 'dark');
  assert.equal(ssrResolved.recipe.persona, 'claude');
  assert.equal(ssrResolved.recipe.status, 'thinking');
  assert.equal(ssrResolved.zen, true);

  // Lightweight mock React hook harness
  function createMockReactHarness(hookFactory) {
    let slots = [];
    let cleanups = [];
    let latestResult = null;
    let mountedRoot = null;

    function render(props, attachRoot = mountedRoot) {
      mountedRoot = attachRoot;
      let idx = 0;
      const pending = [];

      const mockHooks = {
        useRef(initial) {
          const s = idx++;
          if (!(s in slots)) slots[s] = { current: initial };
          return slots[s];
        },
        useState(initial) {
          const s = idx++;
          if (!(s in slots)) slots[s] = typeof initial === 'function' ? initial() : initial;
          const setState = next => {
            slots[s] = typeof next === 'function' ? next(slots[s]) : next;
          };
          return [slots[s], setState];
        },
        useEffect(effect, deps) {
          const s = idx++;
          const prev = slots[s];
          const changed = !prev || !deps || !prev.deps ||
            deps.length !== prev.deps.length ||
            deps.some((v, i) => !Object.is(v, prev.deps[i]));
          slots[s] = { deps };
          if (changed) pending.push({ s, effect });
        },
      };

      const useHook = hookFactory(mockHooks);
      latestResult = useHook(props);
      latestResult.containerRef.current = mountedRoot;

      for (const { s, effect } of pending) {
        if (typeof cleanups[s] === 'function') cleanups[s]();
        const teardown = effect();
        cleanups[s] = typeof teardown === 'function' ? teardown : null;
      }
      return latestResult;
    }

    function unmount() {
      for (let i = cleanups.length - 1; i >= 0; i -= 1) {
        if (typeof cleanups[i] === 'function') cleanups[i]();
      }
      slots = [];
      cleanups = [];
      latestResult = null;
    }

    return { render, unmount };
  }

  const factory = createMockEngineFactory();
  const harness = createMockReactHarness(hooks => createReactHook(hooks, { createBubbleEngine: factory.createBubbleEngine }));

  // SSR / null ref render must not mount engine
  const ssrResult = harness.render({ theme: 'catppuccin-mocha', mode: 'dark' }, null);
  assert.equal(factory.instances.length, 0);
  assert.equal(ssrResult.recipe.surface.palette, 'pastel-velvet');
  harness.unmount();

  // Mount with DOM root
  const fakeRoot = createFakeDomRoot();
  const mounted = harness.render({ theme: 'catppuccin-mocha', mode: 'dark', status: 'idle', model: 'claude' }, fakeRoot);
  assert.equal(factory.instances.length, 1);
  const eng = factory.instances[0];
  assert.equal(eng.calls.mount, 1);
  assert.equal(eng.isMounted(), true);
  assert.equal(eng.getRecipe().surface.palette, 'pastel-velvet');
  assert.equal(eng.calls.applyRecipe.length, 0, 'Initial mount should not double-apply recipe');

  // Re-render with identical props should NOT trigger redundant applyRecipe
  harness.render({ theme: 'catppuccin-mocha', mode: 'dark', status: 'idle', model: 'claude' }, fakeRoot);
  assert.equal(eng.calls.applyRecipe.length, 0);

  // Reactive update: switch theme, mode, status, zen
  harness.render({ theme: 'tokyo-night-storm', mode: 'light', status: 'thinking', model: 'Gemini 2.5', zen: true }, fakeRoot);
  assert.equal(eng.calls.applyRecipe.length, 1);
  assert.equal(eng.getRecipe().surface.palette, 'cyber');
  assert.equal(eng.getRecipe().mode, 'light');
  assert.equal(eng.getRecipe().status, 'thinking');
  assert.equal(eng.getRecipe().persona, 'gemini');
  assert.equal(eng.isZen(), true);

  // Imperative methods
  mounted.setTheme('dracula-prism');
  assert.equal(eng.getRecipe().surface.palette, 'liquid-glass');
  mounted.setStatus('done');
  assert.equal(eng.getRecipe().status, 'done');
  mounted.toggleZen();
  assert.equal(eng.isZen(), false);

  // Unmount destroys engine and clears ref
  harness.unmount();
  assert.equal(eng.calls.destroy, 1);
  assert.equal(eng.isMounted(), false);
  assert.equal(mounted.engineRef.current, null);

  // Default export throws helpful error when unconfigured, then works with setReactHooks
  assert.throws(() => useReactAgentBubbles({ theme: 'imessage' }), TypeError);
  let refSlot;
  setReactHooks({
    useRef: initial => (refSlot ??= { current: initial }),
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
  });
  const direct = useReactAgentBubbles({ theme: 'nord-aurora', mode: 'dark' });
  assert.equal(direct.recipe.surface.palette, 'frost');
});

// ---------------------------------------------------------------------------
// 4. Vue 3 Starter Composable Lifecycle (examples/vue-starter/useAgentBubbles.mjs)
// ---------------------------------------------------------------------------

test('Vue 3 useAgentBubbles lifecycle: ref/getter reactivity, mount, watch updates, and onBeforeUnmount cleanup', () => {
  const ssrResolved = resolveVueBubbleOptions({
    theme: { value: 'rose-pine-moon' },
    mode: { value: 'dark' },
    model: () => 'DeepSeek R1',
    status: { value: 'done' },
  });
  assert.equal(ssrResolved.recipe.surface.palette, 'sakura');
  assert.equal(ssrResolved.recipe.persona, 'deepseek');
  assert.equal(ssrResolved.recipe.status, 'done');

  function createMockVueRuntime() {
    const mountedCbs = [];
    const unmountCbs = [];
    const watchers = [];
    let stoppedCount = 0;

    const api = {
      ref(initial) {
        return { value: initial };
      },
      onMounted(cb) {
        mountedCbs.push(cb);
      },
      onBeforeUnmount(cb) {
        unmountCbs.push(cb);
      },
      watch(getter, cb) {
        const entry = { getter, cb, prev: getter(), active: true };
        watchers.push(entry);
        return () => {
          if (entry.active) {
            entry.active = false;
            stoppedCount += 1;
          }
        };
      },
    };

    return {
      api,
      mount() {
        for (const cb of mountedCbs) cb();
      },
      flushWatchers() {
        for (const entry of watchers) {
          if (!entry.active) continue;
          const next = entry.getter();
          if (!Object.is(next, entry.prev)) {
            const oldVal = entry.prev;
            entry.prev = next;
            entry.cb(next, oldVal);
          }
        }
      },
      unmount() {
        for (const cb of unmountCbs) cb();
      },
      getStoppedCount: () => stoppedCount,
    };
  }

  const vue = createMockVueRuntime();
  const factory = createMockEngineFactory();
  const useVue = createVueComposable(vue.api, { createBubbleEngine: factory.createBubbleEngine });

  const themeRef = vue.api.ref('nord-aurora');
  const modeRef = vue.api.ref('dark');
  const statusRef = vue.api.ref('idle');
  const zenRef = vue.api.ref(false);
  const changeEvents = [];

  const composable = useVue({
    theme: themeRef,
    mode: modeRef,
    status: statusRef,
    zen: zenRef,
    onChange: next => changeEvents.push(next),
  });

  // Pre-mount SSR check: mounting without containerRef does nothing
  vue.mount();
  assert.equal(factory.instances.length, 0);

  // Attach DOM container and mount
  composable.containerRef.value = createFakeDomRoot();
  vue.mount();
  assert.equal(factory.instances.length, 1);
  const eng = factory.instances[0];
  assert.equal(eng.calls.mount, 1);
  assert.equal(composable.recipe.value.surface.palette, 'frost');
  assert.equal(changeEvents.length, 1);

  // Mutate refs and flush Vue watchers
  themeRef.value = 'gruvbox-warm';
  modeRef.value = 'light';
  statusRef.value = 'thinking';
  zenRef.value = true;
  vue.flushWatchers();

  assert.equal(eng.calls.applyRecipe.length, 1);
  assert.equal(composable.recipe.value.surface.palette, 'kyoto-autumn');
  assert.equal(composable.recipe.value.mode, 'light');
  assert.equal(composable.recipe.value.status, 'thinking');
  assert.equal(composable.zen.value, true);
  assert.equal(changeEvents.length, 2);

  // Imperative methods
  composable.setTheme('dracula-prism');
  assert.equal(composable.recipe.value.surface.palette, 'liquid-glass');
  composable.setModel('Claude 3.7');
  assert.equal(composable.recipe.value.persona, 'claude');
  composable.toggleZen();
  assert.equal(composable.zen.value, false);

  // Unmount stops watcher and destroys engine
  vue.unmount();
  assert.equal(vue.getStoppedCount(), 1);
  assert.equal(eng.calls.destroy, 1);
  assert.equal(composable.engine.value, null);

  // Standard useAgentBubbles export rejects unconfigured call, then succeeds via setVueApi
  assert.throws(() => useVueAgentBubbles({ theme: 'imessage' }), TypeError);
  setVueApi(createMockVueRuntime().api);
  const direct = useVueAgentBubbles({ theme: 'catppuccin-mocha', mode: 'dark' });
  assert.equal(direct.recipe.value.surface.palette, 'pastel-velvet');
});

// ---------------------------------------------------------------------------
// 5. Open WebUI / LibreChat / LobeChat Theme Generator CLI
// ---------------------------------------------------------------------------

test('examples/open-webui-theme/generate.mjs emits valid CSS across flagship & Developer Classic themes via execFileSync', t => {
  const listOut = execFileSync(process.execPath, [GENERATOR_SCRIPT, '--list'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.match(listOut, new RegExp(`Available Agent Bubbles themes \\(${THEME_PAGES.length}\\)`));
  assert.match(listOut, /catppuccin-mocha/);
  assert.match(listOut, /tokyo-night-storm/);
  assert.match(listOut, /one-dark-pro/);
  assert.match(listOut, /everforest-moss/);
  assert.match(listOut, /starship/);

  const targets = [
    { theme: 'catppuccin-mocha', mode: 'dark' },
    { theme: 'tokyo-night-storm', mode: 'dark' },
    { theme: 'rose-pine-moon', mode: 'dark' },
    { theme: 'nord-aurora', mode: 'dark' },
    { theme: 'gruvbox-warm', mode: 'light' },
    { theme: 'dracula-prism', mode: 'dark' },
    { theme: 'one-dark-pro', mode: 'dark' },
    { theme: 'solarized-dusk', mode: 'dark' },
    { theme: 'monokai-pro', mode: 'dark' },
    { theme: 'everforest-moss', mode: 'dark' },
    { theme: 'starship', mode: 'dark' },
    { theme: 'tokyo-rain', mode: 'dark' },
    { theme: 'kyoto-autumn', mode: 'light' },
  ];

  for (const { theme, mode } of targets) {
    const css = execFileSync(
      process.execPath,
      [GENERATOR_SCRIPT, '--theme', theme, '--mode', mode],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    assert.ok(css.length > 5000, `${theme}: expected full compiled CSS output`);
    assert.match(css, new RegExp(`Theme ID: ${theme}`));
    assert.match(css, new RegExp(`color-scheme:\\s*${mode};`));
    assert.match(css, /--ab-canvas:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--ab-user-bg:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--ab-assistant-bg:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--ab-composer-bg:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--ab-accent:\s*#[0-9a-f]{6};/i);
    assert.match(css, /#chat-container/);
    assert.match(css, /--surface-primary:\s*var\(--ab-canvas\);/);
    assert.match(css, /--lobe-color-bg-layout:\s*var\(--ab-canvas\);/);
    assert.match(css, /\[data-ab-skin=/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.equal(css.includes('data:image/webp'), false, `${theme}: must emit pure-SVG CSS with 0 WebP blobs`);

    // Balanced CSS braces check
    const openBraces = (css.match(/\{/g) || []).length;
    const closeBraces = (css.match(/\}/g) || []).length;
    assert.equal(openBraces, closeBraces, `${theme}: CSS braces must be balanced`);
  }

  // Test --out file output, --tokens-only, --platform open-webui, and --recipe
  const tempDir = makeTempDir(t, 'ab-openwebui-');
  const outFile = join(tempDir, 'catppuccin-open-webui.css');
  execFileSync(
    process.execPath,
    [GENERATOR_SCRIPT, '--theme', 'catppuccin-mocha', '--mode', 'dark', '--platform', 'open-webui', '--tokens-only', '--out', outFile],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  assert.equal(existsSync(outFile), true);
  const written = readFileSync(outFile, 'utf8');
  assert.match(written, /#chat-container/);
  assert.doesNotMatch(written, /--surface-primary:/, 'open-webui platform should omit LibreChat bridge');
  assert.doesNotMatch(written, /--lobe-color-bg-layout:/, 'open-webui platform should omit LobeChat bridge');
  assert.doesNotMatch(written, /\[data-ab-skin="/, '--tokens-only should omit compiled core stylesheet');

  // Custom --recipe file support
  const customRecipePath = join(tempDir, 'custom.json');
  writeFileSync(
    customRecipePath,
    JSON.stringify({
      schemaVersion: 2,
      meta: { id: 'custom-night', name: 'Custom Night' },
      basePreset: 'cyber-neon',
      surface: { palette: 'starship', blur: 10 },
      policy: { scope: 'bubbles+composer' },
    }),
  );
  const customCss = execFileSync(
    process.execPath,
    [GENERATOR_SCRIPT, '--recipe', customRecipePath, '--mode', 'dark', '--tokens-only'],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  assert.match(customCss, /Custom Night \(dark\)/);

  // Security: reject path traversal theme ID and symlink --out targets
  assert.throws(
    () => execFileSync(process.execPath, [GENERATOR_SCRIPT, '--theme', '../../etc/passwd'], { cwd: REPO_ROOT, stdio: 'pipe' }),
    'Path-traversal theme id must exit non-zero',
  );

  const realTarget = join(tempDir, 'real.css');
  writeFileSync(realTarget, '/* keep */');
  const linkPath = join(tempDir, 'link.css');
  if (trySymlinkSync(realTarget, linkPath)) {
    assert.throws(
      () => execFileSync(process.execPath, [GENERATOR_SCRIPT, '--theme', 'catppuccin-mocha', '--out', linkPath], { cwd: REPO_ROOT, stdio: 'pipe' }),
      'Symlink --out target must be refused',
    );
    assert.equal(readFileSync(realTarget, 'utf8'), '/* keep */');
  }
});

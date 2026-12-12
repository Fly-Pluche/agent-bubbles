// Agent Bubbles — SSR-safe Vue 3 Composition API Composable
// When copying into a standalone app using npm `agent-bubbles`, replace the
// relative imports below with:
//   import { createBubbleEngine } from 'agent-bubbles/engine';
//   import { normalizeRecipe, patchRecipe } from 'agent-bubbles/recipe';
//   import { matchModel } from 'agent-bubbles/matcher';
//   import { resolveBuiltinTheme } from 'agent-bubbles/web-component';

import { createBubbleEngine } from '../../src/core/engine.mjs';
import { normalizeRecipe, patchRecipe } from '../../src/core/recipe.mjs';
import { matchModel } from '../../src/modules/mascot/matcher.mjs';
import { resolveBuiltinTheme } from '../../src/web-component.mjs';

let configuredVueApi = null;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isRefLike(value) {
  return value !== null && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'value');
}

function toRawValue(source) {
  if (typeof source === 'function') return source();
  if (isRefLike(source)) return source.value;
  return source;
}

function normalizeTypingFxInput(value, current) {
  if (value === undefined || value === null) return undefined;
  if (isPlainObject(value)) return value;
  const text = String(value).trim().toLowerCase();
  if (!text || text === 'none' || text === 'off' || text === 'false') return { effect: 'none' };
  return {
    effect: text,
    anchor: current?.typingFx?.anchor || 'caret',
    intensity: current?.typingFx?.intensity > 0 ? current.typingFx.intensity : 0.85,
  };
}

function normalizeMascotInput(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return { enabled: value };
  if (isPlainObject(value)) return value;
  const text = String(value).trim().toLowerCase();
  if (text === 'off' || text === 'none' || text === 'false') return { enabled: false };
  if (text === 'on' || text === 'true') return { enabled: true };
  return { enabled: true, assetPack: text };
}

function normalizeBackdropInput(value) {
  if (value === undefined || value === null) return undefined;
  if (isPlainObject(value)) return value;
  const text = String(value).trim().toLowerCase();
  if (!text || text === 'none' || text === 'off') return { effect: 'none', forceEffect: false };
  return { effect: text, forceEffect: true };
}

function unwrapOptions(input) {
  const raw = toRawValue(input);
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const key of Object.keys(raw)) {
    if (key === 'onChange' || key === 'vue') {
      out[key] = raw[key];
    } else {
      out[key] = toRawValue(raw[key]);
    }
  }
  return out;
}

/**
 * Pure, SSR-safe option resolver for Vue 3 / Nuxt composables.
 * Unwraps refs/getters and resolves `theme`/`preset`, `recipe`, `mode`,
 * `status`, `model`/`persona`, `typingFx`, `mascot`, `scope`, `backdrop`, and `zen`.
 */
export function resolveVueBubbleOptions(options = {}, resolveTheme = resolveBuiltinTheme) {
  const input = unwrapOptions(options);
  const themeId = input.theme ?? input.preset;

  let base;
  if (typeof themeId === 'string' && themeId.trim()) {
    const builtin = resolveTheme(themeId.trim());
    base = builtin || normalizeRecipe({ basePreset: themeId.trim(), policy: { scope: 'bubbles+composer' } });
  } else if (isPlainObject(input.recipe)) {
    base = normalizeRecipe(input.recipe);
  } else {
    base = normalizeRecipe({ basePreset: 'imessage', policy: { scope: 'bubbles+composer' } });
  }

  if (typeof themeId === 'string' && themeId.trim() && isPlainObject(input.recipe)) {
    base = patchRecipe(base, input.recipe);
  }

  const patch = {};
  if (input.mode != null) patch.mode = input.mode;
  if (input.status != null) patch.status = input.status;
  if (input.scope != null) patch.policy = { scope: input.scope };

  const typingFx = normalizeTypingFxInput(input.typingFx, base);
  if (typingFx) patch.typingFx = typingFx;

  const mascot = normalizeMascotInput(input.mascot);
  if (mascot) patch.mascot = mascot;

  const backdrop = normalizeBackdropInput(input.backdrop);
  if (backdrop) patch.backdrop = backdrop;

  let modelHint = null;
  const rawModel = input.model !== undefined ? input.model : input.persona;
  if (rawModel !== undefined && rawModel !== null) {
    const label = String(rawModel).trim();
    if (!label || label.toLowerCase() === 'auto') {
      patch.persona = 'auto';
    } else {
      const matched = matchModel(label, base.mascot?.modelBindings || [], null);
      if (matched?.id) {
        patch.persona = matched.id;
      } else {
        patch.persona = 'auto';
        modelHint = label;
      }
    }
  }

  const recipe = Object.keys(patch).length ? patchRecipe(base, patch) : base;
  const zen = input.zen !== undefined ? Boolean(input.zen) : undefined;
  return {
    recipe,
    modelHint,
    zen,
    onChange: typeof input.onChange === 'function' ? input.onChange : null,
    syncKey: JSON.stringify({ recipe, modelHint, zen: zen ?? null }),
    engineOptions: {
      ...(input.observe !== undefined ? { observe: input.observe } : {}),
      ...(input.effectRoot !== undefined ? { effectRoot: input.effectRoot } : {}),
      ...(input.builtinAvatars !== undefined ? { builtinAvatars: input.builtinAvatars } : {}),
      ...(input.editorSelector !== undefined ? { editorSelector: input.editorSelector } : {}),
      ...(input.target !== undefined ? { target: input.target } : {}),
    },
  };
}

function assertVueApi(api) {
  if (
    !api ||
    typeof api.onMounted !== 'function' ||
    typeof api.onBeforeUnmount !== 'function' ||
    typeof api.watch !== 'function' ||
    typeof api.ref !== 'function'
  ) {
    throw new TypeError(
      'createUseAgentBubbles requires { onMounted, onBeforeUnmount, watch, ref } from Vue 3.',
    );
  }
}

/**
 * Configure default Vue 3 Composition API primitives once so
 * `useAgentBubbles(...)` can be called directly.
 */
export function setVueApi(api) {
  assertVueApi(api);
  configuredVueApi = {
    onMounted: api.onMounted,
    onBeforeUnmount: api.onBeforeUnmount,
    watch: api.watch,
    ref: api.ref,
  };
}

/**
 * Factory producing an SSR-safe Vue 3 composable bound to
 * `{ onMounted, onBeforeUnmount, watch, ref }` (or lightweight mocks in tests).
 */
export function createUseAgentBubbles(vueApi, deps = {}) {
  assertVueApi(vueApi);
  const { onMounted, onBeforeUnmount, watch, ref } = vueApi;
  const createEngine = deps.createBubbleEngine || createBubbleEngine;
  const resolveTheme = deps.resolveBuiltinTheme || resolveBuiltinTheme;

  return function useAgentBubbles(options = {}) {
    const initial = resolveVueBubbleOptions(options, resolveTheme);
    const containerRef = ref(null);
    const engine = ref(null);
    const recipe = ref(structuredClone(initial.recipe));
    const zen = ref(Boolean(initial.zen));
    let lastSyncKey = null;

    function notify(nextRecipe, onChange) {
      recipe.value = nextRecipe;
      if (typeof onChange === 'function') onChange(nextRecipe);
    }

    onMounted(() => {
      const root = containerRef.value;
      if (!root) return;
      if (typeof document === 'undefined' && !root.ownerDocument) return;

      const snapshot = resolveVueBubbleOptions(options, resolveTheme);
      const instance = createEngine(root, {
        ...snapshot.recipe,
        ...snapshot.engineOptions,
      }).mount();

      if (snapshot.modelHint) {
        instance.refresh({ persona: snapshot.modelHint });
      }
      if (snapshot.zen !== undefined) {
        instance.setZen(snapshot.zen);
      }

      engine.value = instance;
      lastSyncKey = snapshot.syncKey;
      zen.value = instance.isZen();
      notify(instance.getRecipe(), snapshot.onChange);
    });

    const stopWatch = watch(
      () => resolveVueBubbleOptions(options, resolveTheme).syncKey,
      () => {
        const snapshot = resolveVueBubbleOptions(options, resolveTheme);
        if (!engine.value) {
          recipe.value = structuredClone(snapshot.recipe);
          if (snapshot.zen !== undefined) zen.value = snapshot.zen;
          return;
        }
        if (snapshot.syncKey === lastSyncKey) return;

        engine.value.applyRecipe({ recipe: snapshot.recipe });
        if (snapshot.modelHint) {
          engine.value.refresh({ persona: snapshot.modelHint });
        }
        if (snapshot.zen !== undefined && engine.value.isZen() !== snapshot.zen) {
          engine.value.setZen(snapshot.zen);
        }

        lastSyncKey = snapshot.syncKey;
        zen.value = engine.value.isZen();
        notify(engine.value.getRecipe(), snapshot.onChange);
      },
    );

    onBeforeUnmount(() => {
      if (typeof stopWatch === 'function') stopWatch();
      if (engine.value) {
        engine.value.destroy();
        engine.value = null;
        lastSyncKey = null;
      }
    });

    function applyRecipe(patch) {
      if (!engine.value) return null;
      engine.value.applyRecipe(patch);
      const next = engine.value.getRecipe();
      notify(next, resolveVueBubbleOptions(options, resolveTheme).onChange);
      return next;
    }

    function setTheme(id) {
      const resolvedTheme = resolveTheme(id);
      if (!engine.value) return resolvedTheme;
      if (resolvedTheme) {
        engine.value.applyRecipe({ recipe: resolvedTheme });
      } else {
        engine.value.setPreset(id);
      }
      const next = engine.value.getRecipe();
      notify(next, resolveVueBubbleOptions(options, resolveTheme).onChange);
      return next;
    }

    function setMode(nextMode) {
      if (!engine.value) return null;
      engine.value.setMode(nextMode);
      const next = engine.value.getRecipe();
      notify(next, resolveVueBubbleOptions(options, resolveTheme).onChange);
      return next;
    }

    function setStatus(nextStatus) {
      if (!engine.value) return null;
      engine.value.setStatus(nextStatus);
      const next = engine.value.getRecipe();
      notify(next, resolveVueBubbleOptions(options, resolveTheme).onChange);
      return next;
    }

    function setModel(nextModel) {
      if (!engine.value) return null;
      const label = nextModel == null ? 'auto' : String(nextModel).trim() || 'auto';
      const current = engine.value.getRecipe();
      const matched = label.toLowerCase() === 'auto'
        ? { id: 'auto' }
        : matchModel(label, current.mascot?.modelBindings || [], null);
      if (matched?.id) {
        engine.value.setPersona(matched.id);
      } else {
        engine.value.setPersona('auto');
        engine.value.refresh({ persona: label });
      }
      const next = engine.value.getRecipe();
      notify(next, resolveVueBubbleOptions(options, resolveTheme).onChange);
      return next;
    }

    function setZen(enabled) {
      const nextZen = engine.value ? engine.value.setZen(Boolean(enabled)) : Boolean(enabled);
      zen.value = nextZen;
      return nextZen;
    }

    function toggleZen() {
      const nextZen = engine.value ? engine.value.toggleZen() : !zen.value;
      zen.value = nextZen;
      return nextZen;
    }

    return {
      containerRef,
      engine,
      recipe,
      zen,
      applyRecipe,
      setTheme,
      setPreset: setTheme,
      setMode,
      setStatus,
      setModel,
      setZen,
      toggleZen,
    };
  };
}

/**
 * Standard Vue 3 composable export. Resolves Vue primitives from `options.vue`,
 * `setVueApi(Vue)`, or `globalThis.Vue`. In SFCs, binding once via
 * `createUseAgentBubbles({ onMounted, onBeforeUnmount, watch, ref })` is
 * recommended for zero global state and clean unit testing.
 */
export function useAgentBubbles(options = {}) {
  const raw = isPlainObject(options) ? options : null;
  const vueApi = raw?.vue || configuredVueApi || globalThis.Vue;
  if (!vueApi) {
    throw new TypeError(
      'useAgentBubbles requires Vue 3 APIs. Bind once with createUseAgentBubbles({ onMounted, onBeforeUnmount, watch, ref }) or call setVueApi(Vue).',
    );
  }
  return createUseAgentBubbles(vueApi)(options);
}

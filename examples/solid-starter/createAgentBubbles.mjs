// Agent Bubbles — SSR-safe SolidJS Reactive Primitive & `use:agentBubbles` Directive
// When copying into a standalone SolidJS / SolidStart app using npm `agent-bubbles`,
// replace the relative imports below with:
//   import { createBubbleEngine } from 'agent-bubbles/engine';
//   import { normalizeRecipe, patchRecipe } from 'agent-bubbles/recipe';
//   import { auditRecipeContrast } from 'agent-bubbles/contrast';
//   import { matchModel } from 'agent-bubbles/matcher';
//   import { resolveBuiltinTheme } from 'agent-bubbles/web-component';

import { createBubbleEngine } from '../../src/core/engine.mjs';
import { normalizeRecipe, patchRecipe } from '../../src/core/recipe.mjs';
import { auditRecipeContrast } from '../../src/core/contrast.mjs';
import { matchModel } from '../../src/modules/mascot/matcher.mjs';
import { resolveBuiltinTheme } from '../../src/web-component.mjs';

let configuredSolidApi = null;

const CALLBACK_KEYS = new Set(['onMount', 'onChange', 'onContrast', 'solid']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function unwrapAccessor(value) {
  return typeof value === 'function' ? value() : value;
}

function unwrapSolidOptions(input) {
  const raw = unwrapAccessor(input);
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const key of Object.keys(raw)) {
    if (CALLBACK_KEYS.has(key)) {
      out[key] = raw[key];
    } else {
      out[key] = unwrapAccessor(raw[key]);
    }
  }
  return out;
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
  if (text === 'off' || text === 'none' || text === 'false' || text === '0') return { enabled: false };
  if (text === 'on' || text === 'true' || text === '1') return { enabled: true };
  return { enabled: true, assetPack: text };
}

function normalizeBackdropInput(value) {
  if (value === undefined || value === null) return undefined;
  if (isPlainObject(value)) return value;
  const text = String(value).trim().toLowerCase();
  if (!text || text === 'none' || text === 'off') return { effect: 'none', forceEffect: false };
  return { effect: text, forceEffect: true };
}

function isBrowserMountable(node) {
  return Boolean(node && (typeof document !== 'undefined' || node.ownerDocument));
}

function assertSolidApi(api, callerName) {
  if (
    !api ||
    typeof api.createEffect !== 'function' ||
    typeof api.onCleanup !== 'function'
  ) {
    throw new TypeError(
      `${callerName} requires { createEffect, onCleanup } from 'solid-js'.`,
    );
  }
}

/**
 * Configure default SolidJS reactive primitives once so `createAgentBubbles`
 * or `agentBubbles` can be called without passing `{ createEffect, onCleanup }`
 * on every call.
 */
export function setSolidApi(api) {
  assertSolidApi(api, 'setSolidApi');
  configuredSolidApi = {
    createEffect: api.createEffect,
    onCleanup: api.onCleanup,
  };
}

/**
 * Pure, SSR-safe option resolver for SolidJS directives and primitives.
 * Unwraps Solid signal accessors, resolves built-in themes (presets, flagships,
 * and Developer Classics), merges partial recipes, and applies shorthands.
 */
export function resolveSolidBubbleOptions(options = {}, resolveTheme = resolveBuiltinTheme) {
  const input = unwrapSolidOptions(options);
  const rawTheme = input.theme ?? input.preset;
  const themeId = typeof rawTheme === 'string' && rawTheme.trim() ? rawTheme.trim() : null;

  let base;
  if (themeId) {
    const builtin = resolveTheme(themeId);
    base = builtin || normalizeRecipe({ basePreset: themeId, policy: { scope: 'bubbles+composer' } });
  } else if (isPlainObject(input.recipe)) {
    base = normalizeRecipe(input.recipe);
  } else {
    base = normalizeRecipe({ basePreset: 'imessage', policy: { scope: 'bubbles+composer' } });
  }

  if (themeId && isPlainObject(input.recipe)) {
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
  const container = input.container ?? input.element ?? null;
  const engineOptions = {
    ...(input.observe !== undefined ? { observe: input.observe } : {}),
    ...(input.effectRoot !== undefined ? { effectRoot: input.effectRoot } : {}),
    ...(input.builtinAvatars !== undefined ? { builtinAvatars: input.builtinAvatars } : {}),
    ...(input.editorSelector !== undefined ? { editorSelector: input.editorSelector } : {}),
    ...(input.target !== undefined ? { target: input.target } : {}),
  };

  return {
    themeId: themeId || recipe.basePreset,
    recipe,
    modelHint,
    zen,
    container,
    onMount: typeof input.onMount === 'function' ? input.onMount : null,
    onChange: typeof input.onChange === 'function' ? input.onChange : null,
    onContrast: typeof input.onContrast === 'function' ? input.onContrast : null,
    syncKey: JSON.stringify({
      recipe,
      modelHint,
      zen: zen ?? null,
      builtinAvatars: input.builtinAvatars ?? null,
    }),
    engineOptions,
  };
}

function createEngineController(deps = {}) {
  const createEngine = deps.createBubbleEngine || createBubbleEngine;
  const resolveTheme = deps.resolveBuiltinTheme || resolveBuiltinTheme;
  const auditContrast = deps.auditRecipeContrast || auditRecipeContrast;

  let rootNode = null;
  let engine = null;
  let lastSyncKey = null;
  let lastModelHint = null;
  let lastEffectRoot = undefined;
  let lastSnapshot = null;
  let lastContrast = null;
  let destroyed = false;

  function notify(snapshot, reason) {
    if (!engine) return;
    const activeRecipe = engine.getRecipe();
    lastContrast = auditContrast(activeRecipe);
    if (reason === 'mount' && snapshot?.onMount) {
      snapshot.onMount(engine, activeRecipe);
    }
    if (snapshot?.onChange) {
      snapshot.onChange(activeRecipe, {
        engine,
        theme: snapshot.themeId,
        zen: engine.isZen(),
        reason,
      });
    }
    if (snapshot?.onContrast) {
      snapshot.onContrast(lastContrast, activeRecipe);
    }
  }

  function teardownEngine() {
    if (engine) {
      engine.destroy();
      engine = null;
    }
    rootNode = null;
    lastSyncKey = null;
    lastModelHint = null;
    lastEffectRoot = undefined;
  }

  function mountOn(node, snapshot) {
    if (destroyed || !isBrowserMountable(node)) return null;
    if (engine && rootNode === node) {
      applySnapshot(snapshot);
      return engine;
    }
    if (engine) teardownEngine();

    rootNode = node;
    lastSnapshot = snapshot;
    engine = createEngine(node, {
      ...snapshot.recipe,
      ...snapshot.engineOptions,
    }).mount();

    if (snapshot.modelHint) {
      engine.refresh({ persona: snapshot.modelHint });
    }
    if (snapshot.zen !== undefined) {
      engine.setZen(snapshot.zen);
    }

    lastSyncKey = snapshot.syncKey;
    lastModelHint = snapshot.modelHint;
    lastEffectRoot = snapshot.engineOptions.effectRoot;
    notify(snapshot, 'mount');
    return engine;
  }

  function applySnapshot(snapshot) {
    if (destroyed) return;
    lastSnapshot = snapshot;
    if (!engine) return;

    const effectRootChanged = snapshot.engineOptions.effectRoot !== lastEffectRoot;
    if (snapshot.syncKey === lastSyncKey && !effectRootChanged) {
      return;
    }

    const patch = { recipe: snapshot.recipe };
    if ('builtinAvatars' in snapshot.engineOptions) {
      patch.builtinAvatars = snapshot.engineOptions.builtinAvatars;
    }
    if (effectRootChanged) {
      patch.effectRoot = snapshot.engineOptions.effectRoot;
      lastEffectRoot = snapshot.engineOptions.effectRoot;
    }

    engine.applyRecipe(patch);

    if (snapshot.modelHint) {
      engine.refresh({ persona: snapshot.modelHint });
    } else if (lastModelHint) {
      engine.refresh({ persona: undefined });
    }
    lastModelHint = snapshot.modelHint;

    if (snapshot.zen !== undefined && engine.isZen() !== snapshot.zen) {
      engine.setZen(snapshot.zen);
    }

    lastSyncKey = snapshot.syncKey;
    notify(snapshot, 'update');
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    teardownEngine();
  }

  return {
    resolveTheme,
    auditContrast,
    mountOn,
    applySnapshot,
    teardownEngine,
    destroy,
    notifyImperative(themeOverride) {
      if (!engine) return null;
      const snapshot = lastSnapshot
        ? { ...lastSnapshot, themeId: themeOverride || lastSnapshot.themeId }
        : { themeId: themeOverride || engine.getRecipe().basePreset };
      notify(snapshot, 'imperative');
      return engine.getRecipe();
    },
    getEngine: () => engine,
    getRoot: () => rootNode,
    getSnapshot: () => lastSnapshot,
    getContrast: () => {
      if (engine) {
        lastContrast = auditContrast(engine.getRecipe());
        return lastContrast;
      }
      if (lastContrast) return lastContrast;
      return lastSnapshot ? auditContrast(lastSnapshot.recipe) : null;
    },
    isDestroyed: () => destroyed,
  };
}

/**
 * Factory producing an idiomatic SolidJS `use:agentBubbles` directive bound to
 * `{ createEffect, onCleanup }` (either from `'solid-js'` or lightweight mocks
 * in unit tests).
 */
export function createAgentBubblesDirective(solidApi = configuredSolidApi, deps = {}) {
  assertSolidApi(solidApi, 'createAgentBubblesDirective');
  const { createEffect, onCleanup } = solidApi;
  const resolveTheme = deps.resolveBuiltinTheme || resolveBuiltinTheme;

  return function agentBubbles(element, accessor) {
    if (!isBrowserMountable(element)) return;

    const controller = createEngineController(deps);

    createEffect(() => {
      if (controller.isDestroyed()) return;
      const raw = typeof accessor === 'function' ? accessor() : accessor;
      const snapshot = resolveSolidBubbleOptions(raw, resolveTheme);
      if (!controller.getEngine()) {
        controller.mountOn(element, snapshot);
      } else {
        controller.applySnapshot(snapshot);
      }
    });

    onCleanup(() => {
      controller.destroy();
    });
  };
}

/**
 * SolidJS reactive primitive for mounting, updating, and cleaning up Agent Bubbles.
 *
 * Accepts an options object or reactive accessor `() => options` (optionally with
 * `container`/`element`), plus `{ createEffect, onCleanup }` from `'solid-js'`
 * (or mockable primitives in unit tests). Attach the returned `ref` to any JSX
 * container (`<div ref={bubbles.ref}>`) or pass `container` inside options.
 */
export function createAgentBubbles(optionsOrAccessor = {}, solidApi = configuredSolidApi, deps = {}) {
  const resolvedSolid = solidApi || (isPlainObject(optionsOrAccessor) ? optionsOrAccessor.solid : null) || configuredSolidApi;
  assertSolidApi(resolvedSolid, 'createAgentBubbles');
  const { createEffect, onCleanup } = resolvedSolid;
  const controller = createEngineController(deps);

  let attachedElement = null;

  createEffect(() => {
    if (controller.isDestroyed()) return;
    const snapshot = resolveSolidBubbleOptions(optionsOrAccessor, controller.resolveTheme);
    const targetNode = snapshot.container || attachedElement;

    if (targetNode && isBrowserMountable(targetNode)) {
      if (!controller.getEngine() || controller.getRoot() !== targetNode) {
        controller.mountOn(targetNode, snapshot);
      } else {
        controller.applySnapshot(snapshot);
      }
    } else {
      controller.applySnapshot(snapshot);
    }
  });

  onCleanup(() => {
    attachedElement = null;
    controller.destroy();
  });

  function ref(node) {
    attachedElement = node || null;
    if (controller.isDestroyed()) return;
    if (!node) {
      controller.teardownEngine();
      return;
    }
    const snapshot = controller.getSnapshot() || resolveSolidBubbleOptions(optionsOrAccessor, controller.resolveTheme);
    controller.mountOn(node, snapshot);
  }

  function applyRecipe(patch) {
    const eng = controller.getEngine();
    if (!eng) return null;
    eng.applyRecipe(patch);
    return controller.notifyImperative();
  }

  function setTheme(id) {
    const eng = controller.getEngine();
    const resolvedTheme = controller.resolveTheme(id);
    if (!eng) return resolvedTheme;
    if (resolvedTheme) {
      eng.applyRecipe({ recipe: resolvedTheme });
    } else {
      eng.setPreset(id);
    }
    return controller.notifyImperative(id);
  }

  function setMode(nextMode) {
    const eng = controller.getEngine();
    if (!eng) return null;
    eng.setMode(nextMode);
    return controller.notifyImperative();
  }

  function setStatus(nextStatus) {
    const eng = controller.getEngine();
    if (!eng) return null;
    eng.setStatus(nextStatus);
    return controller.notifyImperative();
  }

  function setModel(nextModel) {
    const eng = controller.getEngine();
    if (!eng) return null;
    const label = nextModel == null ? 'auto' : String(nextModel).trim() || 'auto';
    const current = eng.getRecipe();
    const matched = label.toLowerCase() === 'auto'
      ? { id: 'auto' }
      : matchModel(label, current.mascot?.modelBindings || [], null);
    if (matched?.id) {
      eng.setPersona(matched.id);
      eng.refresh({ persona: undefined });
    } else {
      eng.setPersona('auto');
      eng.refresh({ persona: label });
    }
    return controller.notifyImperative();
  }

  function setZen(enabled) {
    const eng = controller.getEngine();
    return eng ? eng.setZen(Boolean(enabled)) : Boolean(enabled);
  }

  function toggleZen() {
    const eng = controller.getEngine();
    return eng ? eng.toggleZen() : false;
  }

  return {
    ref,
    mount: ref,
    destroy: () => {
      attachedElement = null;
      controller.destroy();
    },
    getEngine: controller.getEngine,
    getRecipe: () => {
      const eng = controller.getEngine();
      if (eng) return eng.getRecipe();
      return controller.getSnapshot()?.recipe || null;
    },
    getContrast: controller.getContrast,
    isZen: () => {
      const eng = controller.getEngine();
      return eng ? eng.isZen() : Boolean(controller.getSnapshot()?.zen);
    },
    applyRecipe,
    setTheme,
    setPreset: setTheme,
    setMode,
    setStatus,
    setModel,
    setZen,
    toggleZen,
  };
}

/**
 * Convenience directive export once `setSolidApi({ createEffect, onCleanup })` has been called.
 * Inside components, `createAgentBubblesDirective({ createEffect, onCleanup })` is recommended
 * for zero global state and clean unit testing.
 */
export function agentBubbles(element, accessor) {
  if (!configuredSolidApi) {
    throw new TypeError(
      'agentBubbles directive requires Solid primitives. Bind once via createAgentBubblesDirective({ createEffect, onCleanup }) or call setSolidApi({ createEffect, onCleanup }).',
    );
  }
  return createAgentBubblesDirective(configuredSolidApi)(element, accessor);
}

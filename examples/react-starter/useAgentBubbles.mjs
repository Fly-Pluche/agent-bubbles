// Agent Bubbles — SSR-safe React Hook Starter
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

let configuredReactHooks = null;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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

/**
 * Pure, SSR-safe option resolver shared by React and test harnesses.
 * Resolves `theme`/`preset` (including all 19 built-in presets, flagships, and
 * Developer Classics), merges optional `recipe` overrides, and applies
 * reactive prop shorthands (`mode`, `status`, `model`, `typingFx`, `mascot`,
 * `scope`, `backdrop`).
 */
export function resolveReactBubbleOptions(options = {}, resolveTheme = resolveBuiltinTheme) {
  const input = isPlainObject(options) ? options : {};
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
  return {
    recipe,
    modelHint,
    zen: input.zen !== undefined ? Boolean(input.zen) : undefined,
    engineOptions: {
      ...(input.observe !== undefined ? { observe: input.observe } : {}),
      ...(input.effectRoot !== undefined ? { effectRoot: input.effectRoot } : {}),
      ...(input.builtinAvatars !== undefined ? { builtinAvatars: input.builtinAvatars } : {}),
      ...(input.editorSelector !== undefined ? { editorSelector: input.editorSelector } : {}),
      ...(input.target !== undefined ? { target: input.target } : {}),
    },
  };
}

function assertReactHooks(hooks) {
  if (
    !hooks ||
    typeof hooks.useEffect !== 'function' ||
    typeof hooks.useRef !== 'function' ||
    typeof hooks.useState !== 'function'
  ) {
    throw new TypeError(
      'createUseAgentBubbles requires { useEffect, useRef, useState } from React.',
    );
  }
}

/**
 * Configure default React hooks once at app startup so `useAgentBubbles(...)`
 * can be called directly without passing hooks on every call.
 */
export function setReactHooks(hooks) {
  assertReactHooks(hooks);
  configuredReactHooks = {
    useEffect: hooks.useEffect,
    useRef: hooks.useRef,
    useState: hooks.useState,
  };
}

/**
 * Factory producing an SSR-safe `useAgentBubbles(options)` React hook bound to
 * your project's React hook primitives (or lightweight mocks in unit tests).
 */
export function createUseAgentBubbles(hooks, deps = {}) {
  assertReactHooks(hooks);
  const { useEffect, useRef, useState } = hooks;
  const createEngine = deps.createBubbleEngine || createBubbleEngine;
  const resolveTheme = deps.resolveBuiltinTheme || resolveBuiltinTheme;

  return function useAgentBubbles(options = {}) {
    const resolved = resolveReactBubbleOptions(options, resolveTheme);
    const { recipe, modelHint, zen, engineOptions } = resolved;
    const syncKey = JSON.stringify({ recipe, modelHint, zen: zen ?? null });

    const containerRef = useRef(null);
    const engineRef = useRef(null);
    const appliedKeyRef = useRef(null);
    const latestResolvedRef = useRef(resolved);
    latestResolvedRef.current = resolved;

    const [activeRecipe, setActiveRecipe] = useState(() => structuredClone(recipe));
    const [isZen, setIsZen] = useState(() => Boolean(zen));

    // Mount once per container element (SSR-safe: skips when no DOM exists).
    useEffect(() => {
      const root = containerRef.current;
      if (!root) return undefined;
      if (typeof document === 'undefined' && !root.ownerDocument) return undefined;

      const current = latestResolvedRef.current;
      const engine = createEngine(root, {
        ...current.recipe,
        ...current.engineOptions,
      }).mount();

      if (current.modelHint) {
        engine.refresh({ persona: current.modelHint });
      }
      if (current.zen !== undefined) {
        engine.setZen(current.zen);
      }

      engineRef.current = engine;
      appliedKeyRef.current = JSON.stringify({
        recipe: current.recipe,
        modelHint: current.modelHint,
        zen: current.zen ?? null,
      });
      setActiveRecipe(engine.getRecipe());
      setIsZen(engine.isZen());

      return () => {
        engine.destroy();
        if (engineRef.current === engine) {
          engineRef.current = null;
          appliedKeyRef.current = null;
        }
      };
    }, []);

    // Reactively reconcile recipe/prop updates without tearing down the engine.
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine || appliedKeyRef.current === syncKey) return;

      engine.applyRecipe({ recipe });
      if (modelHint) {
        engine.refresh({ persona: modelHint });
      }
      if (zen !== undefined && engine.isZen() !== zen) {
        engine.setZen(zen);
      }

      appliedKeyRef.current = syncKey;
      setActiveRecipe(engine.getRecipe());
      setIsZen(engine.isZen());
    }, [syncKey]);

    function applyRecipe(patch) {
      const engine = engineRef.current;
      if (!engine) return null;
      engine.applyRecipe(patch);
      const next = engine.getRecipe();
      setActiveRecipe(next);
      return next;
    }

    function setTheme(id) {
      const engine = engineRef.current;
      const resolvedTheme = resolveTheme(id);
      if (!engine) return resolvedTheme;
      if (resolvedTheme) {
        engine.applyRecipe({ recipe: resolvedTheme });
      } else {
        engine.setPreset(id);
      }
      const next = engine.getRecipe();
      setActiveRecipe(next);
      return next;
    }

    function setMode(nextMode) {
      const engine = engineRef.current;
      if (!engine) return null;
      engine.setMode(nextMode);
      const next = engine.getRecipe();
      setActiveRecipe(next);
      return next;
    }

    function setStatus(nextStatus) {
      const engine = engineRef.current;
      if (!engine) return null;
      engine.setStatus(nextStatus);
      const next = engine.getRecipe();
      setActiveRecipe(next);
      return next;
    }

    function setModel(nextModel) {
      const engine = engineRef.current;
      if (!engine) return null;
      const label = nextModel == null ? 'auto' : String(nextModel).trim() || 'auto';
      const current = engine.getRecipe();
      const matched = label.toLowerCase() === 'auto'
        ? { id: 'auto' }
        : matchModel(label, current.mascot?.modelBindings || [], null);
      if (matched?.id) {
        engine.setPersona(matched.id);
      } else {
        engine.setPersona('auto');
        engine.refresh({ persona: label });
      }
      const next = engine.getRecipe();
      setActiveRecipe(next);
      return next;
    }

    function setZen(enabled) {
      const engine = engineRef.current;
      const nextZen = engine ? engine.setZen(Boolean(enabled)) : Boolean(enabled);
      setIsZen(nextZen);
      return nextZen;
    }

    function toggleZen() {
      const engine = engineRef.current;
      const nextZen = engine ? engine.toggleZen() : !isZen;
      setIsZen(nextZen);
      return nextZen;
    }

    return {
      containerRef,
      engineRef,
      recipe: activeRecipe,
      zen: isZen,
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
 * Standard React hook export. Resolves React hooks from `options.hooks`,
 * `setReactHooks(React)`, or `globalThis.React`. For bundlers (Vite / Next.js),
 * binding via `createUseAgentBubbles({ useEffect, useRef, useState })` is
 * recommended for zero global state and effortless unit testing.
 */
export function useAgentBubbles(options = {}) {
  const hooks = options?.hooks || configuredReactHooks || globalThis.React;
  if (!hooks) {
    throw new TypeError(
      'useAgentBubbles requires React hooks. Bind once with createUseAgentBubbles({ useEffect, useRef, useState }) or call setReactHooks(React).',
    );
  }
  return createUseAgentBubbles(hooks)(options);
}

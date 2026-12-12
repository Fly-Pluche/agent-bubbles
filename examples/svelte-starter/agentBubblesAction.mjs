// Agent Bubbles — SSR-safe Svelte 5 Action (`use:agentBubbles={params}`)
// When copying into a standalone SvelteKit / Vite app using npm `agent-bubbles`,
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
 * Pure, SSR-safe option resolver for Svelte 5 actions and components.
 * Resolves `theme`/`preset` (including built-in presets, flagships, and
 * Developer Classics), merges optional `recipe` overrides, and applies
 * reactive shorthands (`mode`, `status`, `model`/`persona`, `typingFx`,
 * `mascot`, `scope`, `backdrop`, and `zen`).
 */
export function resolveSvelteBubbleOptions(params = {}, resolveTheme = resolveBuiltinTheme) {
  const input = isPlainObject(params) ? params : {};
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
    onChange: typeof input.onChange === 'function' ? input.onChange : null,
    onContrast: typeof input.onContrast === 'function' ? input.onContrast : null,
    onMount: typeof input.onMount === 'function' ? input.onMount : null,
    syncKey: JSON.stringify({
      recipe,
      modelHint,
      zen: zen ?? null,
      builtinAvatars: input.builtinAvatars ?? null,
    }),
    engineOptions,
  };
}

/**
 * Factory producing an SSR-safe Svelte `use:` action with injectable engine/theme
 * dependencies for deterministic unit tests or custom theme registries.
 */
export function createAgentBubblesAction(deps = {}) {
  const createEngine = deps.createBubbleEngine || createBubbleEngine;
  const resolveTheme = deps.resolveBuiltinTheme || resolveBuiltinTheme;
  const auditContrast = deps.auditRecipeContrast || auditRecipeContrast;

  return function agentBubblesAction(node, params = {}) {
    if (!node || (typeof document === 'undefined' && !node.ownerDocument)) {
      return {
        update() {},
        destroy() {},
      };
    }

    let snapshot = resolveSvelteBubbleOptions(params, resolveTheme);
    let engine = createEngine(node, {
      ...snapshot.recipe,
      ...snapshot.engineOptions,
    }).mount();

    if (snapshot.modelHint) {
      engine.refresh({ persona: snapshot.modelHint });
    }
    if (snapshot.zen !== undefined) {
      engine.setZen(snapshot.zen);
    }

    let lastSyncKey = snapshot.syncKey;
    let lastModelHint = snapshot.modelHint;
    let lastEffectRoot = snapshot.engineOptions.effectRoot;
    let destroyed = false;

    function notify(current, reason) {
      if (!engine) return;
      const activeRecipe = engine.getRecipe();
      if (reason === 'mount' && current.onMount) {
        current.onMount(engine, activeRecipe);
      }
      if (current.onChange) {
        current.onChange(activeRecipe, {
          engine,
          theme: current.themeId,
          zen: engine.isZen(),
          reason,
        });
      }
      if (current.onContrast) {
        const report = auditContrast(activeRecipe);
        current.onContrast(report, activeRecipe);
      }
    }

    notify(snapshot, 'mount');

    return {
      update(nextParams = {}) {
        if (destroyed || !engine) return;
        const next = resolveSvelteBubbleOptions(nextParams, resolveTheme);
        snapshot = next;

        const effectRootChanged = next.engineOptions.effectRoot !== lastEffectRoot;
        if (next.syncKey === lastSyncKey && !effectRootChanged) {
          return;
        }

        const patch = { recipe: next.recipe };
        if ('builtinAvatars' in next.engineOptions) {
          patch.builtinAvatars = next.engineOptions.builtinAvatars;
        }
        if (effectRootChanged) {
          patch.effectRoot = next.engineOptions.effectRoot;
          lastEffectRoot = next.engineOptions.effectRoot;
        }

        engine.applyRecipe(patch);

        if (next.modelHint) {
          engine.refresh({ persona: next.modelHint });
        } else if (lastModelHint) {
          engine.refresh({ persona: undefined });
        }
        lastModelHint = next.modelHint;

        if (next.zen !== undefined && engine.isZen() !== next.zen) {
          engine.setZen(next.zen);
        }

        lastSyncKey = next.syncKey;
        notify(next, 'update');
      },

      destroy() {
        if (destroyed) return;
        destroyed = true;
        if (engine) {
          engine.destroy();
          engine = null;
        }
        lastSyncKey = null;
        lastModelHint = null;
      },
    };
  };
}

const defaultAgentBubblesAction = createAgentBubblesAction();

/**
 * Idiomatic Svelte 5 action: `<div use:agentBubbles={{ theme, mode, status, model }}>`.
 * Mounts the Agent Bubbles engine on `node`, reactively reconciles `update(nextParams)`,
 * emits optional `onChange` / `onContrast` callbacks, and removes all managed slots
 * and inline attributes cleanly on `destroy()`.
 */
export function agentBubbles(node, params = {}) {
  return defaultAgentBubblesAction(node, params);
}

// Agent Bubbles — Zero-Dependency Vercel AI SDK (`useChat`) Streaming Bridge
// When copying into a standalone app using npm `agent-bubbles`, replace the
// relative imports below with:
//   import { createBubbleEngine } from 'agent-bubbles/engine';
//   import { normalizeRecipe, patchRecipe } from 'agent-bubbles/recipe';
//   import { auditRecipeContrast } from 'agent-bubbles/contrast';
//   import { matchModel, EXTRA_MODEL_BINDINGS } from 'agent-bubbles/matcher';
//   import { resolveBuiltinTheme } from 'agent-bubbles/web-component';

import { createBubbleEngine } from '../../src/core/engine.mjs';
import { normalizeRecipe, patchRecipe } from '../../src/core/recipe.mjs';
import { auditRecipeContrast } from '../../src/core/contrast.mjs';
import { EXTRA_MODEL_BINDINGS, matchModel } from '../../src/modules/mascot/matcher.mjs';
import { resolveBuiltinTheme } from '../../src/web-component.mjs';

export const AI_SDK_STATUSES = Object.freeze(['submitted', 'streaming', 'ready', 'error']);

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

function extractModelLabel(modelId) {
  if (typeof modelId === 'string') return modelId.trim();
  if (isPlainObject(modelId)) {
    const candidate = modelId.modelId ?? modelId.id ?? modelId.model ?? modelId.name;
    if (typeof candidate === 'string') return candidate.trim();
  }
  return '';
}

/**
 * Normalize a raw Vercel AI SDK v4/v5 status (or legacy alias) into the
 * canonical 4-state AI SDK lifecycle (`'submitted' | 'streaming' | 'ready' | 'error'`).
 */
export function normalizeAiSdkStatus(status) {
  if (typeof status === 'boolean') {
    return status ? 'streaming' : 'ready';
  }
  const value = String(status ?? '').trim().toLowerCase();
  if (!value) return 'ready';
  if (value === 'submitted' || value === 'loading' || value === 'in_progress' || value === 'in-progress' || value === 'pending') {
    return 'submitted';
  }
  if (value === 'streaming' || value === 'generating' || value === 'responding' || value === 'running' || value === 'thinking') {
    return 'streaming';
  }
  if (value === 'error' || value === 'failed' || value === 'failure' || value === 'errored') {
    return 'error';
  }
  if (value === 'ready' || value === 'idle' || value === 'done' || value === 'complete' || value === 'completed' || value === 'success') {
    return 'ready';
  }
  return 'ready';
}

/**
 * Map a Vercel AI SDK v4/v5 `useChat()` status (`'submitted' | 'streaming' | 'ready' | 'error'`)
 * to a canonical Agent Bubbles engine `AgentStatus` (`'idle' | 'thinking' | 'done' | 'error'`).
 *
 * Agent Bubbles' engine (`agent-bubbles/detect`) normalizes `'streaming'` to `'thinking'`
 * so the mascot stays actively animated while tokens stream in. Pair with `attachAiSdkChat`
 * to also reflect the granular `data-ab-ai-sdk-status` phase (`submitted` vs `streaming`).
 */
export function mapAiSdkStatus(status, options = {}) {
  const opts = isPlainObject(options) ? options : {};
  if (typeof status === 'boolean') {
    return status ? 'thinking' : (opts.justFinished ? 'done' : 'idle');
  }

  const value = String(status ?? '').trim().toLowerCase();
  if (!value) return 'idle';

  if (value === 'error' || value === 'failed' || value === 'failure' || value === 'errored') {
    return 'error';
  }
  if (
    value === 'submitted' ||
    value === 'streaming' ||
    value === 'thinking' ||
    value === 'responding' ||
    value === 'generating' ||
    value === 'running' ||
    value === 'loading' ||
    value === 'in_progress' ||
    value === 'in-progress' ||
    value === 'pending'
  ) {
    return 'thinking';
  }
  if (value === 'done' || value === 'complete' || value === 'completed' || value === 'finished' || value === 'success') {
    return 'done';
  }
  if (value === 'ready') {
    return opts.justFinished ? 'done' : 'idle';
  }
  return 'idle';
}

/**
 * Infer an Agent Bubbles persona ID (`claude`, `chatgpt`, `gemini`, `deepseek`,
 * `qwen`, `grok`, `kimi`, or a custom model binding ID) from any Vercel AI SDK
 * model identifier (e.g. `'anthropic/claude-sonnet-4-5'`, `'openai:gpt-4o'`,
 * `'google/gemini-2.5-pro'`, `'deepseek/deepseek-reasoner'`, or `{ modelId }`).
 */
export function inferModelPersona(modelId, options = {}) {
  const opts = isPlainObject(options) ? options : {};
  const fallback = opts.fallback !== undefined ? opts.fallback : 'gemini';
  const label = extractModelLabel(modelId);
  if (!label) return fallback;

  const lower = label.toLowerCase();
  if (DANGEROUS_KEYS.has(lower)) return fallback;

  const extraBindings = Array.isArray(opts.modelBindings)
    ? opts.modelBindings
    : isPlainObject(opts.modelBindings)
      ? Object.entries(opts.modelBindings).map(([id, rule]) => ({ ...(isPlainObject(rule) ? rule : {}), id }))
      : [];

  const bindings = [...EXTRA_MODEL_BINDINGS, ...extraBindings];

  // For gateway / provider-qualified IDs like `openrouter/anthropic/claude-sonnet-4-5`
  // or `openai:gpt-4o-mini`, try the trailing model slug first, then the full string.
  const segments = label.split(/[:/]+/).map(part => part.trim()).filter(Boolean);
  if (segments.length > 1) {
    const tail = segments[segments.length - 1];
    if (tail && !DANGEROUS_KEYS.has(tail.toLowerCase())) {
      const tailMatch = matchModel(tail, bindings, null);
      if (tailMatch?.id) return tailMatch.id;
    }
  }

  const fullMatch = matchModel(label, bindings, null);
  return fullMatch?.id ?? fallback;
}

/**
 * Pure, SSR-safe option resolver for `attachAiSdkChat`.
 */
export function resolveAiSdkChatOptions(options = {}, resolveTheme = resolveBuiltinTheme) {
  const input = isPlainObject(options) ? options : {};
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
  if (input.scope != null) patch.policy = { scope: input.scope };

  const typingFx = normalizeTypingFxInput(input.typingFx, base);
  if (typingFx) patch.typingFx = typingFx;

  const mascot = normalizeMascotInput(input.mascot);
  if (mascot) patch.mascot = mascot;

  const backdrop = normalizeBackdropInput(input.backdrop);
  if (backdrop) patch.backdrop = backdrop;

  const customBindings = input.modelBindings ?? base.mascot?.modelBindings ?? [];
  const mergedBindings = [...EXTRA_MODEL_BINDINGS, ...(Array.isArray(customBindings) ? customBindings : [])];
  if (mergedBindings.length) {
    patch.mascot = { ...(patch.mascot || {}), modelBindings: mergedBindings };
  }

  const sdkStatus = normalizeAiSdkStatus(input.status ?? 'ready');
  const engineStatus = mapAiSdkStatus(input.status ?? 'ready', { justFinished: Boolean(input.justFinished) });
  patch.status = engineStatus;

  const rawModel = input.model !== undefined ? input.model : input.persona;
  let persona = base.persona;
  if (rawModel !== undefined && rawModel !== null) {
    const label = extractModelLabel(rawModel);
    if (!label || label.toLowerCase() === 'auto') {
      persona = 'auto';
    } else {
      persona = inferModelPersona(label, { modelBindings: customBindings, fallback: 'gemini' });
    }
    patch.persona = persona;
  }

  const recipe = Object.keys(patch).length ? patchRecipe(base, patch) : base;
  const zen = input.zen !== undefined ? Boolean(input.zen) : undefined;

  return {
    themeId: themeId || recipe.basePreset,
    recipe,
    sdkStatus,
    engineStatus,
    persona,
    modelBindings: customBindings,
    zen,
    manageLiveTurn: input.manageLiveTurn !== false,
    liveTurnId: input.liveTurnId ?? null,
    onChange: typeof input.onChange === 'function' ? input.onChange : null,
    onStatusChange: typeof input.onStatusChange === 'function' ? input.onStatusChange : null,
    onContrast: typeof input.onContrast === 'function' ? input.onContrast : null,
    engineOptions: {
      ...(input.observe !== undefined ? { observe: input.observe } : {}),
      ...(input.effectRoot !== undefined ? { effectRoot: input.effectRoot } : {}),
      ...(input.builtinAvatars !== undefined ? { builtinAvatars: input.builtinAvatars } : {}),
      ...(input.editorSelector !== undefined ? { editorSelector: input.editorSelector } : {}),
      ...(input.target !== undefined ? { target: input.target } : {}),
    },
  };
}

function syncLiveTurnAttributes(container, sdkStatus, { liveTurnId = null, justFinished = false } = {}) {
  if (!container || typeof container.querySelectorAll !== 'function') return null;
  const turns = Array.from(container.querySelectorAll('[data-ab-role="assistant"]'));
  if (!turns.length) return null;

  const isActive = sdkStatus === 'submitted' || sdkStatus === 'streaming' || sdkStatus === 'error' || justFinished;
  let target = null;
  if (isActive) {
    if (liveTurnId != null && liveTurnId !== '') {
      target = turns.find(el => el.getAttribute?.('data-ab-message-id') === String(liveTurnId)) || null;
    }
    if (!target) {
      target = turns[turns.length - 1];
    }
  }

  for (const el of turns) {
    if (el === target) {
      if (el.getAttribute?.('data-ab-live-turn') !== 'true') {
        el.setAttribute?.('data-ab-live-turn', 'true');
      }
    } else if (el.getAttribute?.('data-ab-live-turn') !== null) {
      el.removeAttribute?.('data-ab-live-turn');
    }
  }
  return target;
}

/**
 * Attach Agent Bubbles to a Vercel AI SDK (`useChat`) chat container.
 *
 * Mounts `createBubbleEngine`, synchronizes `useChat()` streaming statuses
 * (`submitted` -> `streaming` -> `ready` / `error`) and model IDs, updates live
 * assistant turn markers (`data-ab-live-turn`), exposes granular
 * `data-ab-ai-sdk-status` / `data-ab-streaming` host attributes, runs WCAG 2.1
 * contrast audits, and restores every attribute cleanly on `destroy()`.
 */
export function attachAiSdkChat(container, options = {}, deps = {}) {
  const createEngine = deps.createBubbleEngine || createBubbleEngine;
  const resolveTheme = deps.resolveBuiltinTheme || resolveBuiltinTheme;
  const auditContrast = deps.auditRecipeContrast || auditRecipeContrast;

  if (!isBrowserMountable(container)) {
    const fallbackResolved = resolveAiSdkChatOptions(options, resolveTheme);
    return {
      engine: null,
      sync: () => fallbackResolved.recipe,
      setSdkStatus: () => fallbackResolved.engineStatus,
      setModel: () => fallbackResolved.persona,
      setTheme: () => fallbackResolved.recipe,
      setMode: () => fallbackResolved.recipe,
      setZen: enabled => Boolean(enabled),
      toggleZen: () => false,
      getStatus: () => ({ sdkStatus: fallbackResolved.sdkStatus, engineStatus: fallbackResolved.engineStatus }),
      getRecipe: () => structuredClone(fallbackResolved.recipe),
      auditContrast: () => auditContrast(fallbackResolved.recipe),
      destroy() {},
    };
  }

  const initial = resolveAiSdkChatOptions(options, resolveTheme);
  const savedAttrs = new Map();

  function writeHostAttr(name, value) {
    if (typeof container.getAttribute !== 'function') return;
    if (!savedAttrs.has(name)) {
      savedAttrs.set(name, container.getAttribute(name));
    }
    if (value == null) {
      container.removeAttribute?.(name);
    } else if (container.getAttribute(name) !== String(value)) {
      container.setAttribute?.(name, String(value));
    }
  }

  function restoreHostAttrs() {
    for (const [name, original] of savedAttrs) {
      if (original === null || original === undefined) {
        container.removeAttribute?.(name);
      } else {
        container.setAttribute?.(name, original);
      }
    }
    savedAttrs.clear();
  }

  let currentTheme = initial.themeId;
  let currentSdkStatus = initial.sdkStatus;
  let currentEngineStatus = initial.engineStatus;
  let currentPersona = initial.persona;
  let currentModelBindings = initial.modelBindings;
  let manageLiveTurn = initial.manageLiveTurn;
  let onChange = initial.onChange;
  let onStatusChange = initial.onStatusChange;
  let onContrast = initial.onContrast;
  let destroyed = false;

  if (manageLiveTurn) {
    syncLiveTurnAttributes(container, currentSdkStatus, {
      liveTurnId: initial.liveTurnId,
      justFinished: Boolean(options?.justFinished),
    });
  }

  let engine = createEngine(container, {
    ...initial.recipe,
    ...initial.engineOptions,
  }).mount();

  if (initial.zen !== undefined) {
    engine.setZen(initial.zen);
  }

  function syncHostStatusAttrs(sdkStatus) {
    writeHostAttr('data-ab-ai-sdk-status', sdkStatus);
    const streaming = sdkStatus === 'submitted' || sdkStatus === 'streaming';
    writeHostAttr('data-ab-streaming', streaming ? 'true' : null);
  }

  function emitAuditAndChange(reason) {
    if (!engine) return null;
    const activeRecipe = engine.getRecipe();
    if (onChange) {
      onChange(activeRecipe, {
        engine,
        theme: currentTheme,
        sdkStatus: currentSdkStatus,
        engineStatus: currentEngineStatus,
        persona: currentPersona,
        zen: engine.isZen(),
        reason,
      });
    }
    if (onContrast) {
      onContrast(auditContrast(activeRecipe), activeRecipe);
    }
    return activeRecipe;
  }

  syncHostStatusAttrs(currentSdkStatus);
  emitAuditAndChange('mount');

  function setSdkStatus(nextStatus, statusOpts = {}) {
    if (destroyed || !engine) return currentEngineStatus;
    const opts = isPlainObject(statusOpts) ? statusOpts : {};
    const nextSdkStatus = normalizeAiSdkStatus(nextStatus);
    const justFinished = Boolean(opts.justFinished);
    const nextEngineStatus = mapAiSdkStatus(nextStatus, { justFinished });
    const prevSdkStatus = currentSdkStatus;
    const prevEngineStatus = currentEngineStatus;

    currentSdkStatus = nextSdkStatus;
    currentEngineStatus = nextEngineStatus;
    syncHostStatusAttrs(nextSdkStatus);

    if (manageLiveTurn && opts.manageLiveTurn !== false) {
      syncLiveTurnAttributes(container, nextSdkStatus, {
        liveTurnId: opts.liveTurnId ?? null,
        justFinished,
      });
    }

    if (engine.getRecipe().status !== nextEngineStatus) {
      engine.setStatus(nextEngineStatus);
    } else {
      engine.refresh();
    }

    if (prevSdkStatus !== nextSdkStatus || prevEngineStatus !== nextEngineStatus) {
      onStatusChange?.({
        sdkStatus: nextSdkStatus,
        engineStatus: nextEngineStatus,
        previousSdkStatus: prevSdkStatus,
        previousEngineStatus: prevEngineStatus,
      });
    }
    return nextEngineStatus;
  }

  function setModel(modelId) {
    if (destroyed || !engine) return currentPersona;
    const label = extractModelLabel(modelId);
    const nextPersona = !label || label.toLowerCase() === 'auto'
      ? 'auto'
      : inferModelPersona(label, { modelBindings: currentModelBindings, fallback: 'gemini' });
    currentPersona = nextPersona;
    engine.setPersona(nextPersona);
    emitAuditAndChange('model');
    return nextPersona;
  }

  function setTheme(themeId) {
    if (destroyed || !engine) return null;
    const resolvedTheme = resolveTheme(themeId);
    const prev = engine.getRecipe();
    if (resolvedTheme) {
      const merged = patchRecipe(resolvedTheme, {
        mode: prev.mode,
        status: currentEngineStatus,
        persona: currentPersona,
        mascot: { modelBindings: [...EXTRA_MODEL_BINDINGS, ...(Array.isArray(currentModelBindings) ? currentModelBindings : [])] },
      });
      engine.applyRecipe({ recipe: merged });
    } else {
      engine.setPreset(themeId);
    }
    currentTheme = String(themeId);
    return emitAuditAndChange('theme');
  }

  function setMode(mode) {
    if (destroyed || !engine) return null;
    engine.setMode(mode);
    return emitAuditAndChange('mode');
  }

  function setZen(enabled) {
    if (destroyed || !engine) return false;
    return engine.setZen(Boolean(enabled));
  }

  function toggleZen() {
    if (destroyed || !engine) return false;
    return engine.toggleZen();
  }

  function sync(next = {}) {
    if (destroyed || !engine || !isPlainObject(next)) return engine ? engine.getRecipe() : null;
    if (typeof next.onChange === 'function') onChange = next.onChange;
    if (typeof next.onStatusChange === 'function') onStatusChange = next.onStatusChange;
    if (typeof next.onContrast === 'function') onContrast = next.onContrast;
    if (next.manageLiveTurn !== undefined) manageLiveTurn = Boolean(next.manageLiveTurn);
    if (next.modelBindings !== undefined) currentModelBindings = next.modelBindings;

    const nextTheme = next.theme ?? next.preset;
    if (typeof nextTheme === 'string' && nextTheme.trim() && nextTheme.trim() !== currentTheme) {
      setTheme(nextTheme.trim());
    }
    if (next.mode != null && engine.getRecipe().mode !== next.mode) {
      engine.setMode(next.mode);
    }
    if (next.typingFx !== undefined) {
      const fx = normalizeTypingFxInput(next.typingFx, engine.getRecipe());
      if (fx) engine.setTypingFx(fx);
    }
    if (next.mascot !== undefined) {
      const m = normalizeMascotInput(next.mascot);
      if (m) engine.setMascot(m);
    }
    if (next.backdrop !== undefined) {
      const b = normalizeBackdropInput(next.backdrop);
      if (b) engine.setBackdrop(b);
    }
    if (next.model !== undefined || next.persona !== undefined) {
      const rawModel = next.model !== undefined ? next.model : next.persona;
      const label = extractModelLabel(rawModel);
      const nextPersona = !label || label.toLowerCase() === 'auto'
        ? 'auto'
        : inferModelPersona(label, { modelBindings: currentModelBindings, fallback: 'gemini' });
      if (nextPersona !== currentPersona || engine.getRecipe().persona !== nextPersona) {
        currentPersona = nextPersona;
        engine.setPersona(nextPersona);
      }
    }
    if (next.zen !== undefined && engine.isZen() !== Boolean(next.zen)) {
      engine.setZen(Boolean(next.zen));
    }
    if (next.status !== undefined) {
      setSdkStatus(next.status, {
        liveTurnId: next.liveTurnId ?? null,
        justFinished: Boolean(next.justFinished),
      });
    } else if (manageLiveTurn && next.liveTurnId !== undefined) {
      syncLiveTurnAttributes(container, currentSdkStatus, { liveTurnId: next.liveTurnId });
      engine.refresh();
    }

    return emitAuditAndChange('sync');
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (engine) {
      engine.destroy();
      engine = null;
    }
    restoreHostAttrs();
  }

  return {
    get engine() {
      return engine;
    },
    sync,
    setSdkStatus,
    setModel,
    setTheme,
    setMode,
    setZen,
    toggleZen,
    getStatus: () => ({ sdkStatus: currentSdkStatus, engineStatus: currentEngineStatus }),
    getRecipe: () => (engine ? engine.getRecipe() : null),
    auditContrast: () => (engine ? auditContrast(engine.getRecipe()) : null),
    destroy,
  };
}

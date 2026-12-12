'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type {
  AgentStatus,
  BackdropEffect,
  BuiltinThemeId,
  ChatElementMascotInput,
  ChatElementTypingFxInput,
  ColorMode,
  ContrastAuditReport,
  CustomAvatars,
  HostTarget,
  PartialBackdropConfig,
  PartialRecipe,
  PersonaSetting,
  PolicyScope,
  Recipe,
  StatusSetting,
  ThemeEngine,
} from 'agent-bubbles';
import { auditRecipeContrast } from 'agent-bubbles/contrast';
import { createBubbleEngine } from 'agent-bubbles/engine';
import { matchModel } from 'agent-bubbles/matcher';
import { normalizeRecipe, patchRecipe } from 'agent-bubbles/recipe';
import { resolveBuiltinTheme } from 'agent-bubbles/web-component';

/** Convenient alias for `ColorMode` (`'auto' | 'light' | 'dark'`). */
export type ThemeMode = ColorMode;

export type BackdropInput = BackdropEffect | PartialBackdropConfig | 'off' | '';

export interface AgentBubblesChangeMeta {
  engine: ThemeEngine;
  theme: string;
  zen: boolean;
  reason: 'mount' | 'update' | 'imperative';
}

export interface AgentBubblesProviderProps {
  /** Built-in theme slug (preset, flagship, or Developer Classic such as `'catppuccin-mocha'`). */
  theme?: BuiltinThemeId | (string & {});
  /** Alias for `theme`. */
  preset?: BuiltinThemeId | (string & {});
  /** Full v2 recipe or partial override merged on top of `theme`. */
  recipe?: PartialRecipe;
  /** Appearance mode (`'auto' | 'dark' | 'light'`). */
  mode?: ThemeMode;
  /** Agent activity state (`'auto' | 'idle' | 'thinking' | 'done' | 'error'`). */
  status?: StatusSetting | AgentStatus;
  /** Active model ID or persona label (e.g. `'Claude 3.7 Sonnet'`, `'gpt-4o'`, `'gemini'`). */
  model?: PersonaSetting | (string & {});
  /** Alias for `model`. */
  persona?: PersonaSetting | (string & {});
  /** Caret / composer typing FX shorthand or config object. */
  typingFx?: ChatElementTypingFxInput;
  /** Mascot toggle, asset pack (`'builtin-svg'` | `'builtin-chibi'`), or config object. */
  mascot?: ChatElementMascotInput;
  /** Region scope (`'bubbles+composer' | 'bubbles-only' | 'composer-only'`). */
  scope?: PolicyScope;
  /** Ambient or particle backdrop shorthand or config object. */
  backdrop?: BackdropInput;
  /** Quiet mode hiding particles, ornaments, and mascot badges. */
  zen?: boolean;
  /** Enable MutationObserver tracking for dynamically streamed turns. */
  observe?: boolean;
  /** Custom DOM host for backdrop canvas/particles. */
  effectRoot?: Element | null;
  /** Optional custom built-in avatar map. */
  builtinAvatars?: CustomAvatars;
  /** Optional custom CSS selector for the composer editor element. */
  editorSelector?: string;
  /** Host target hint (`'generic'` for web apps). */
  target?: HostTarget;
  /** Wrapper element tag (defaults to `'div'`). */
  as?: 'div' | 'section' | 'main' | 'article';
  className?: string;
  style?: CSSProperties;
  /** Called once after client hydration mounts the engine. */
  onMount?: (engine: ThemeEngine, recipe: Recipe) => void;
  /** Called after mount and every recipe change. */
  onRecipeChange?: (recipe: Recipe, meta: AgentBubblesChangeMeta) => void;
  /** Called with a live WCAG 2.1 contrast audit report on mount and every recipe change. */
  onContrast?: (report: ContrastAuditReport, recipe: Recipe) => void;
  children?: ReactNode;
}

export interface AgentBubblesContextValue {
  mounted: boolean;
  recipe: Recipe;
  contrast: ContrastAuditReport;
  zen: boolean;
  applyRecipe: (patch: PartialRecipe) => Recipe | null;
  setTheme: (id: BuiltinThemeId | (string & {})) => Recipe | null;
  setMode: (mode: ThemeMode) => Recipe | null;
  setStatus: (status: StatusSetting | AgentStatus) => Recipe | null;
  setModel: (model: PersonaSetting | (string & {}) | null) => Recipe | null;
  setZen: (enabled: boolean) => boolean;
  toggleZen: () => boolean;
}

interface ResolvedOptions {
  themeId: string;
  recipe: Recipe;
  modelHint: string | null;
  zen: boolean | undefined;
  syncKey: string;
  engineOptions: {
    observe?: boolean;
    effectRoot?: Element | null;
    builtinAvatars?: CustomAvatars;
    editorSelector?: string;
    target?: HostTarget;
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeTypingFxInput(
  value: ChatElementTypingFxInput | undefined,
  current: Recipe,
): PartialRecipe['typingFx'] | undefined {
  if (value === undefined || value === null) return undefined;
  if (isPlainObject(value)) return value as PartialRecipe['typingFx'];
  const text = String(value).trim().toLowerCase();
  if (!text || text === 'none' || text === 'off' || text === 'false') {
    return { effect: 'none' };
  }
  return {
    effect: text as NonNullable<PartialRecipe['typingFx']>['effect'],
    anchor: current.typingFx.anchor || 'caret',
    intensity: current.typingFx.intensity > 0 ? current.typingFx.intensity : 0.85,
  };
}

function normalizeMascotInput(
  value: ChatElementMascotInput | undefined,
): PartialRecipe['mascot'] | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return { enabled: value };
  if (isPlainObject(value)) return value as PartialRecipe['mascot'];
  const text = String(value).trim().toLowerCase();
  if (text === 'off' || text === 'none' || text === 'false' || text === '0') {
    return { enabled: false };
  }
  if (text === 'on' || text === 'true' || text === '1') {
    return { enabled: true };
  }
  return {
    enabled: true,
    assetPack: text as NonNullable<PartialRecipe['mascot']>['assetPack'],
  };
}

function normalizeBackdropInput(
  value: BackdropInput | undefined,
): PartialRecipe['backdrop'] | undefined {
  if (value === undefined || value === null) return undefined;
  if (isPlainObject(value)) return value as PartialRecipe['backdrop'];
  const text = String(value).trim().toLowerCase();
  if (!text || text === 'none' || text === 'off') {
    return { effect: 'none', forceEffect: false };
  }
  return {
    effect: text as BackdropEffect,
    forceEffect: true,
  };
}

/**
 * Pure, hydration-safe option resolver used on both the server (initial state)
 * and client (`useEffect` mount & updates).
 */
export function resolveNextBubbleOptions(props: AgentBubblesProviderProps): ResolvedOptions {
  const rawTheme = props.theme ?? props.preset;
  const themeId = typeof rawTheme === 'string' && rawTheme.trim() ? rawTheme.trim() : null;

  let base: Recipe;
  if (themeId) {
    const builtin = resolveBuiltinTheme(themeId);
    base =
      builtin ||
      normalizeRecipe({
        basePreset: themeId as Recipe['basePreset'],
        policy: { scope: 'bubbles+composer' },
      });
  } else if (isPlainObject(props.recipe)) {
    base = normalizeRecipe(props.recipe);
  } else {
    base = normalizeRecipe({ basePreset: 'imessage', policy: { scope: 'bubbles+composer' } });
  }

  if (themeId && isPlainObject(props.recipe)) {
    base = patchRecipe(base, props.recipe);
  }

  const patch: PartialRecipe = {};
  if (props.mode != null) patch.mode = props.mode;
  if (props.status != null) patch.status = props.status;
  if (props.scope != null) patch.policy = { scope: props.scope };

  const typingFx = normalizeTypingFxInput(props.typingFx, base);
  if (typingFx) patch.typingFx = typingFx;

  const mascot = normalizeMascotInput(props.mascot);
  if (mascot) patch.mascot = mascot;

  const backdrop = normalizeBackdropInput(props.backdrop);
  if (backdrop) patch.backdrop = backdrop;

  let modelHint: string | null = null;
  const rawModel = props.model !== undefined ? props.model : props.persona;
  if (rawModel !== undefined && rawModel !== null) {
    const label = String(rawModel).trim();
    if (!label || label.toLowerCase() === 'auto') {
      patch.persona = 'auto';
    } else {
      const matched = matchModel(label, base.mascot.modelBindings, null);
      if (matched?.id) {
        patch.persona = matched.id;
      } else {
        patch.persona = 'auto';
        modelHint = label;
      }
    }
  }

  const recipe = Object.keys(patch).length > 0 ? patchRecipe(base, patch) : base;
  const zen = props.zen !== undefined ? Boolean(props.zen) : undefined;
  const engineOptions: ResolvedOptions['engineOptions'] = {
    ...(props.observe !== undefined ? { observe: props.observe } : {}),
    ...(props.effectRoot !== undefined ? { effectRoot: props.effectRoot } : {}),
    ...(props.builtinAvatars !== undefined ? { builtinAvatars: props.builtinAvatars } : {}),
    ...(props.editorSelector !== undefined ? { editorSelector: props.editorSelector } : {}),
    ...(props.target !== undefined ? { target: props.target } : {}),
  };

  return {
    themeId: themeId || recipe.basePreset,
    recipe,
    modelHint,
    zen,
    syncKey: JSON.stringify({
      recipe,
      modelHint,
      zen: zen ?? null,
      builtinAvatars: props.builtinAvatars ?? null,
    }),
    engineOptions,
  };
}

const AgentBubblesContext = createContext<AgentBubblesContextValue | null>(null);

/** Read active Agent Bubbles recipe, WCAG contrast report, and controls from any nested Client Component. */
export function useAgentBubblesContext(): AgentBubblesContextValue {
  const ctx = useContext(AgentBubblesContext);
  if (!ctx) {
    throw new Error('useAgentBubblesContext must be used inside <AgentBubblesProvider>.');
  }
  return ctx;
}

/**
 * Hydration-safe Next.js 15 App Router Client Provider for Agent Bubbles.
 *
 * Mounts `createBubbleEngine` exclusively inside `useEffect` (never mutating DOM
 * attributes during SSR), synchronizes theme/mode/status/model updates without
 * teardown, runs live WCAG 2.1 contrast audits, and destroys all managed slots
 * and inline CSS variables cleanly on unmount.
 */
export function AgentBubblesProvider(props: AgentBubblesProviderProps) {
  const {
    as = 'div',
    className,
    style,
    onMount,
    onRecipeChange,
    onContrast,
    children,
  } = props;

  const resolved = resolveNextBubbleOptions(props);
  const { recipe, modelHint, zen, syncKey, themeId, engineOptions } = resolved;

  const containerRef = useRef<HTMLElement | null>(null);
  const engineRef = useRef<ThemeEngine | null>(null);
  const appliedKeyRef = useRef<string | null>(null);
  const lastModelHintRef = useRef<string | null>(null);
  const lastEffectRootRef = useRef<Element | null | undefined>(engineOptions.effectRoot);
  const latestResolvedRef = useRef<ResolvedOptions>(resolved);
  latestResolvedRef.current = resolved;

  const callbacksRef = useRef({ onMount, onRecipeChange, onContrast });
  callbacksRef.current = { onMount, onRecipeChange, onContrast };

  const [mounted, setMounted] = useState<boolean>(false);
  const [activeRecipe, setActiveRecipe] = useState<Recipe>(() => structuredClone(recipe));
  const [contrast, setContrast] = useState<ContrastAuditReport>(() => auditRecipeContrast(recipe));
  const [isZen, setIsZen] = useState<boolean>(() => Boolean(zen));

  const publish = useCallback(
    (engine: ThemeEngine, currentTheme: string, reason: AgentBubblesChangeMeta['reason']) => {
      const nextRecipe = engine.getRecipe();
      const nextZen = engine.isZen();
      const report = auditRecipeContrast(nextRecipe);

      setActiveRecipe(nextRecipe);
      setContrast(report);
      setIsZen(nextZen);

      if (reason === 'mount') {
        callbacksRef.current.onMount?.(engine, nextRecipe);
      }
      callbacksRef.current.onRecipeChange?.(nextRecipe, {
        engine,
        theme: currentTheme,
        zen: nextZen,
        reason,
      });
      callbacksRef.current.onContrast?.(report, nextRecipe);
    },
    [],
  );

  // Hydration-safe mount: runs strictly on the client after initial DOM hydration.
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return undefined;

    const initial = latestResolvedRef.current;
    const engine = createBubbleEngine(root, {
      ...initial.recipe,
      ...initial.engineOptions,
    }).mount();

    if (initial.modelHint) {
      engine.refresh({ persona: initial.modelHint });
    }
    if (initial.zen !== undefined) {
      engine.setZen(initial.zen);
    }

    engineRef.current = engine;
    appliedKeyRef.current = initial.syncKey;
    lastModelHintRef.current = initial.modelHint;
    lastEffectRootRef.current = initial.engineOptions.effectRoot;
    setMounted(true);
    publish(engine, initial.themeId, 'mount');

    return () => {
      engine.destroy();
      if (engineRef.current === engine) {
        engineRef.current = null;
        appliedKeyRef.current = null;
        lastModelHintRef.current = null;
      }
      setMounted(false);
    };
  }, [publish]);

  // Reconcile reactive prop updates without unmounting or re-creating the engine.
  useEffect(() => {
    const engine = engineRef.current;
    const effectRootChanged = engineOptions.effectRoot !== lastEffectRootRef.current;
    if (!engine || (appliedKeyRef.current === syncKey && !effectRootChanged)) {
      return;
    }

    const patch: PartialRecipe & {
      recipe: Recipe;
      builtinAvatars?: CustomAvatars;
      effectRoot?: Element | null;
    } = { recipe };

    if ('builtinAvatars' in engineOptions) {
      patch.builtinAvatars = engineOptions.builtinAvatars;
    }
    if (effectRootChanged) {
      patch.effectRoot = engineOptions.effectRoot;
      lastEffectRootRef.current = engineOptions.effectRoot;
    }

    engine.applyRecipe(patch);

    if (modelHint) {
      engine.refresh({ persona: modelHint });
    } else if (lastModelHintRef.current) {
      engine.refresh({ persona: undefined });
    }
    lastModelHintRef.current = modelHint;

    if (zen !== undefined && engine.isZen() !== zen) {
      engine.setZen(zen);
    }

    appliedKeyRef.current = syncKey;
    publish(engine, themeId, 'update');
  }, [engineOptions, modelHint, publish, recipe, syncKey, themeId, zen]);

  const applyRecipe = useCallback(
    (patch: PartialRecipe): Recipe | null => {
      const engine = engineRef.current;
      if (!engine) return null;
      engine.applyRecipe(patch);
      publish(engine, latestResolvedRef.current.themeId, 'imperative');
      return engine.getRecipe();
    },
    [publish],
  );

  const setTheme = useCallback(
    (id: BuiltinThemeId | (string & {})): Recipe | null => {
      const engine = engineRef.current;
      const nextTheme = resolveBuiltinTheme(id);
      if (!engine) return nextTheme;
      if (nextTheme) {
        engine.applyRecipe({ recipe: nextTheme });
      } else {
        engine.setPreset(id as Recipe['basePreset']);
      }
      publish(engine, id, 'imperative');
      return engine.getRecipe();
    },
    [publish],
  );

  const setMode = useCallback(
    (nextMode: ThemeMode): Recipe | null => {
      const engine = engineRef.current;
      if (!engine) return null;
      engine.setMode(nextMode);
      publish(engine, latestResolvedRef.current.themeId, 'imperative');
      return engine.getRecipe();
    },
    [publish],
  );

  const setStatus = useCallback(
    (nextStatus: StatusSetting | AgentStatus): Recipe | null => {
      const engine = engineRef.current;
      if (!engine) return null;
      engine.setStatus(nextStatus);
      publish(engine, latestResolvedRef.current.themeId, 'imperative');
      return engine.getRecipe();
    },
    [publish],
  );

  const setModel = useCallback(
    (nextModel: PersonaSetting | (string & {}) | null): Recipe | null => {
      const engine = engineRef.current;
      if (!engine) return null;
      const label = nextModel == null ? 'auto' : String(nextModel).trim() || 'auto';
      const current = engine.getRecipe();
      const matched =
        label.toLowerCase() === 'auto'
          ? { id: 'auto' as const }
          : matchModel(label, current.mascot.modelBindings, null);
      if (matched?.id) {
        engine.setPersona(matched.id);
        engine.refresh({ persona: undefined });
      } else {
        engine.setPersona('auto');
        engine.refresh({ persona: label });
      }
      publish(engine, latestResolvedRef.current.themeId, 'imperative');
      return engine.getRecipe();
    },
    [publish],
  );

  const setZen = useCallback(
    (enabled: boolean): boolean => {
      const engine = engineRef.current;
      const next = engine ? engine.setZen(Boolean(enabled)) : Boolean(enabled);
      setIsZen(next);
      return next;
    },
    [],
  );

  const toggleZen = useCallback((): boolean => {
    const engine = engineRef.current;
    const next = engine ? engine.toggleZen() : !isZen;
    setIsZen(next);
    return next;
  }, [isZen]);

  const contextValue = useMemo<AgentBubblesContextValue>(
    () => ({
      mounted,
      recipe: activeRecipe,
      contrast,
      zen: isZen,
      applyRecipe,
      setTheme,
      setMode,
      setStatus,
      setModel,
      setZen,
      toggleZen,
    }),
    [
      mounted,
      activeRecipe,
      contrast,
      isZen,
      applyRecipe,
      setTheme,
      setMode,
      setStatus,
      setModel,
      setZen,
      toggleZen,
    ],
  );

  const mergedStyle = useMemo<CSSProperties>(
    () => ({
      position: 'relative',
      isolation: 'isolate',
      boxSizing: 'border-box',
      ...style,
    }),
    [style],
  );

  const Wrapper = as;

  return (
    <AgentBubblesContext.Provider value={contextValue}>
      <Wrapper
        ref={(node: HTMLElement | null) => {
          containerRef.current = node;
        }}
        className={className}
        style={mergedStyle}
      >
        {children}
      </Wrapper>
    </AgentBubblesContext.Provider>
  );
}

export default AgentBubblesProvider;

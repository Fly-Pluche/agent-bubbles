export const SUPPORTED_ORIGINS = Object.freeze([
  'https://chatgpt.com',
  'https://gemini.google.com',
  'https://claude.ai',
  'https://chat.deepseek.com',
  'https://www.perplexity.ai',
  'https://grok.com',
  'https://chat.qwen.ai',
]);

export const HOST_LABELS = Object.freeze({
  'https://chatgpt.com': 'ChatGPT',
  'https://gemini.google.com': 'Gemini',
  'https://claude.ai': 'Claude',
  'https://chat.deepseek.com': 'DeepSeek',
  'https://www.perplexity.ai': 'Perplexity',
  'https://grok.com': 'Grok',
  'https://chat.qwen.ai': 'Qwen',
});

export const VALID_MODES = Object.freeze(['auto', 'dark', 'light']);
export const RUNTIME_CSS_FILE = 'runtime/theme.css';
export const RUNTIME_JS_FILE = 'runtime/runtime.js';
export const STORAGE_KEY = 'agentBubblesExtensionState';
const MAX_TRACKED_TABS = 20;
const MAX_PINNED_THEMES = 40;

export function sanitizePinnedThemes(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 80 || seen.has(trimmed)) continue;
    if (trimmed === '__proto__' || trimmed === 'constructor' || trimmed === 'prototype') continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_PINNED_THEMES) break;
  }
  return out;
}

export function sanitizeModeOverride(mode) {
  return VALID_MODES.includes(mode) ? mode : 'auto';
}

export function applyModeOverride(recipe, modeOverride = 'auto') {
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) return recipe;
  const mode = sanitizeModeOverride(modeOverride);
  if (mode === 'dark' || mode === 'light') {
    return { ...recipe, mode };
  }
  return recipe;
}

export function classifyTabUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { supported: false, origin: null, hostLabel: null };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { supported: false, origin: null, hostLabel: null };
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !SUPPORTED_ORIGINS.includes(parsed.origin)) {
    return { supported: false, origin: parsed.origin, hostLabel: null };
  }
  return {
    supported: true,
    origin: parsed.origin,
    hostLabel: HOST_LABELS[parsed.origin],
  };
}

function formatError(error) {
  const raw = error && typeof error === 'object' && 'message' in error
    ? String(error.message)
    : String(error || 'Unknown error');
  return raw.replace(/\s+/g, ' ').trim().slice(0, 160) || 'Unknown error';
}

// Executed inside the target tab's top-frame ISOLATED world; must stay self-contained.
function probePageRuntime() {
  const handle = window.__AGENT_BUBBLES__;
  const hasMount = typeof globalThis.__AB_EXT_MOUNT__ === 'function';
  let activePreset = null;
  if (handle && typeof handle.getRecipe === 'function') {
    try {
      activePreset = handle.getRecipe()?.basePreset ?? null;
    } catch {
      activePreset = null;
    }
  }
  return { active: Boolean(handle), hasMount, activePreset };
}

// Executed inside the target tab's top-frame ISOLATED world; must stay self-contained.
function mountPageRecipe(recipe) {
  if (typeof globalThis.__AB_EXT_MOUNT__ !== 'function') {
    return { ok: false, missingMount: true, active: Boolean(window.__AGENT_BUBBLES__) };
  }
  const mounted = Boolean(globalThis.__AB_EXT_MOUNT__(recipe));
  if (!mounted) {
    try {
      window.__AGENT_BUBBLES__?.destroy?.();
    } catch {}
  }
  return { ok: mounted, missingMount: false, active: Boolean(window.__AGENT_BUBBLES__) };
}

// Executed inside the target tab's top-frame ISOLATED world; must stay self-contained.
function unmountPageRuntime() {
  const hadRuntime = Boolean(window.__AGENT_BUBBLES__);
  if (hadRuntime) {
    window.__AGENT_BUBBLES__?.destroy?.();
  }
  return { hadRuntime, active: Boolean(window.__AGENT_BUBBLES__) };
}

export async function getActiveTab(chromeApi) {
  if (!chromeApi?.tabs?.query) return null;
  try {
    const tabs = await chromeApi.tabs.query({ active: true, currentWindow: true });
    return Array.isArray(tabs) && tabs.length ? tabs[0] : null;
  } catch {
    return null;
  }
}

export async function loadState(chromeApi) {
  const defaults = {
    lang: null,
    selectedThemeId: null,
    customRecipe: null,
    appliedTabs: {},
    pinnedThemes: [],
    modeOverride: 'auto',
  };
  if (!chromeApi?.storage?.local?.get) return defaults;
  try {
    const bag = await chromeApi.storage.local.get(STORAGE_KEY);
    const saved = bag?.[STORAGE_KEY];
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return defaults;
    return {
      lang: saved.lang === 'zh' || saved.lang === 'en' ? saved.lang : null,
      selectedThemeId: typeof saved.selectedThemeId === 'string' ? saved.selectedThemeId : null,
      customRecipe: saved.customRecipe && typeof saved.customRecipe === 'object' && !Array.isArray(saved.customRecipe)
        ? saved.customRecipe
        : null,
      appliedTabs: saved.appliedTabs && typeof saved.appliedTabs === 'object' && !Array.isArray(saved.appliedTabs)
        ? { ...saved.appliedTabs }
        : {},
      pinnedThemes: sanitizePinnedThemes(saved.pinnedThemes),
      modeOverride: sanitizeModeOverride(saved.modeOverride),
    };
  } catch {
    return defaults;
  }
}

function pruneAppliedTabs(appliedTabs) {
  const entries = Object.entries(appliedTabs || {})
    .filter(([, entry]) => entry && typeof entry === 'object' && typeof entry.origin === 'string')
    .sort((a, b) => (Number(b[1].updatedAt) || 0) - (Number(a[1].updatedAt) || 0))
    .slice(0, MAX_TRACKED_TABS);
  return Object.fromEntries(entries);
}

export async function saveState(chromeApi, patch = {}) {
  const current = await loadState(chromeApi);
  const next = {
    ...current,
    ...patch,
    appliedTabs: pruneAppliedTabs(patch.appliedTabs ?? current.appliedTabs),
    pinnedThemes: sanitizePinnedThemes(patch.pinnedThemes ?? current.pinnedThemes),
    modeOverride: sanitizeModeOverride(patch.modeOverride ?? current.modeOverride),
  };
  if (chromeApi?.storage?.local?.set) {
    try {
      await chromeApi.storage.local.set({ [STORAGE_KEY]: next });
    } catch {
      // Non-fatal: popup still functions for the active session even if local storage quota fails.
    }
  }
  return next;
}

async function safeRemoveCss(chromeApi, tabId) {
  if (!chromeApi?.scripting?.removeCSS) return;
  try {
    await chromeApi.scripting.removeCSS({
      target: { tabId },
      files: [RUNTIME_CSS_FILE],
    });
  } catch {
    // Removing CSS that was never inserted or already cleared on reload is harmless.
  }
}

export async function probeTabState(chromeApi, tab, state = null) {
  const tabInfo = classifyTabUrl(tab?.url);
  if (!tab || typeof tab.id !== 'number' || !tabInfo.supported) {
    return { ok: true, status: 'unsupported', active: false, hasMount: false, tabInfo };
  }
  if (tab.status === 'loading') {
    return { ok: true, status: 'loading', active: false, hasMount: false, tabInfo };
  }
  if (!chromeApi?.scripting?.executeScript) {
    return { ok: false, status: 'error', active: false, hasMount: false, tabInfo, error: 'Scripting API unavailable' };
  }
  try {
    const results = await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: probePageRuntime,
    });
    const probe = results?.[0]?.result ?? { active: false, hasMount: false, activePreset: null };
    const prevRecord = state?.appliedTabs?.[String(tab.id)];
    if (probe.active) {
      return {
        ok: true,
        status: 'active',
        active: true,
        hasMount: Boolean(probe.hasMount),
        activePreset: probe.activePreset ?? null,
        tabInfo,
      };
    }
    if (prevRecord && prevRecord.origin === tabInfo.origin) {
      return {
        ok: true,
        status: 'reloaded',
        active: false,
        hasMount: Boolean(probe.hasMount),
        tabInfo,
      };
    }
    return {
      ok: true,
      status: 'ready',
      active: false,
      hasMount: Boolean(probe.hasMount),
      tabInfo,
    };
  } catch (error) {
    return {
      ok: false,
      status: 'error',
      active: false,
      hasMount: false,
      tabInfo,
      error: formatError(error),
    };
  }
}

export async function applyThemeToTab(chromeApi, tab, recipe, meta = {}) {
  const tabInfo = classifyTabUrl(tab?.url);
  if (!tab || typeof tab.id !== 'number' || !tabInfo.supported) {
    return { ok: false, status: 'unsupported', tabInfo };
  }
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) {
    return { ok: false, status: 'error', error: 'Missing theme recipe', tabInfo };
  }
  if (!chromeApi?.scripting?.executeScript || !chromeApi?.scripting?.insertCSS) {
    return { ok: false, status: 'error', error: 'Scripting API unavailable', tabInfo };
  }

  let cssInserted = false;
  try {
    const probeResults = await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: probePageRuntime,
    });
    const hasMount = Boolean(probeResults?.[0]?.result?.hasMount);

    if (!hasMount) {
      await chromeApi.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'ISOLATED',
        files: [RUNTIME_JS_FILE],
      });
    }

    // Remove any previously injected stylesheet copy before inserting so reapplying never duplicates CSS.
    await safeRemoveCss(chromeApi, tab.id);
    await chromeApi.scripting.insertCSS({
      target: { tabId: tab.id },
      files: [RUNTIME_CSS_FILE],
    });
    cssInserted = true;

    const effectiveRecipe = applyModeOverride(recipe, meta.modeOverride);
    const mountResults = await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: mountPageRecipe,
      args: [effectiveRecipe],
    });
    const outcome = mountResults?.[0]?.result;

    if (!outcome || outcome.missingMount) {
      await safeRemoveCss(chromeApi, tab.id);
      return { ok: false, status: 'error', error: 'Runtime mount hook unavailable', tabInfo };
    }

    if (!outcome.ok) {
      await safeRemoveCss(chromeApi, tab.id);
      const current = await loadState(chromeApi);
      const nextTabs = { ...current.appliedTabs };
      delete nextTabs[String(tab.id)];
      await saveState(chromeApi, { appliedTabs: nextTabs });
      return { ok: false, status: 'no-chat', tabInfo };
    }

    const current = await loadState(chromeApi);
    const nextTabs = {
      ...current.appliedTabs,
      [String(tab.id)]: {
        origin: tabInfo.origin,
        themeId: typeof meta.themeId === 'string' ? meta.themeId : null,
        updatedAt: Date.now(),
      },
    };
    await saveState(chromeApi, { appliedTabs: nextTabs });
    return { ok: true, status: 'active', tabInfo };
  } catch (error) {
    if (cssInserted) {
      await safeRemoveCss(chromeApi, tab.id);
    }
    return { ok: false, status: 'error', error: formatError(error), tabInfo };
  }
}

export async function removeThemeFromTab(chromeApi, tab) {
  const tabInfo = classifyTabUrl(tab?.url);
  if (!tab || typeof tab.id !== 'number' || !tabInfo.supported) {
    return { ok: false, status: 'unsupported', tabInfo };
  }
  if (!chromeApi?.scripting?.executeScript) {
    return { ok: false, status: 'error', error: 'Scripting API unavailable', tabInfo };
  }

  let hadRuntime = false;
  let scriptError = null;
  try {
    const results = await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: unmountPageRuntime,
    });
    hadRuntime = Boolean(results?.[0]?.result?.hadRuntime);
  } catch (error) {
    scriptError = error;
  }

  await safeRemoveCss(chromeApi, tab.id);

  const current = await loadState(chromeApi);
  const hadRecorded = Boolean(current.appliedTabs?.[String(tab.id)]);
  if (hadRecorded) {
    const nextTabs = { ...current.appliedTabs };
    delete nextTabs[String(tab.id)];
    await saveState(chromeApi, { appliedTabs: nextTabs });
  }

  if (scriptError) {
    return { ok: false, status: 'error', error: formatError(scriptError), tabInfo };
  }
  return {
    ok: true,
    status: hadRuntime || hadRecorded ? 'removed' : 'already-clean',
    hadRuntime,
    tabInfo,
  };
}

export const SUPPORTED_ORIGINS = Object.freeze([
  'https://chatgpt.com',
  'https://gemini.google.com',
  'https://claude.ai',
  'https://chat.deepseek.com',
  'https://www.perplexity.ai',
  'https://grok.com',
  'https://chat.qwen.ai',
  'https://chat.mistral.ai',
  'https://poe.com',
  'https://www.kimi.com',
  'https://copilot.microsoft.com',
  'https://www.meta.ai',
]);

export const HOST_LABELS = Object.freeze({
  'https://chatgpt.com': 'ChatGPT',
  'https://gemini.google.com': 'Gemini',
  'https://claude.ai': 'Claude',
  'https://chat.deepseek.com': 'DeepSeek',
  'https://www.perplexity.ai': 'Perplexity',
  'https://grok.com': 'Grok',
  'https://chat.qwen.ai': 'Qwen',
  'https://chat.mistral.ai': 'Mistral',
  'https://poe.com': 'Poe',
  'https://www.kimi.com': 'Kimi',
  'https://copilot.microsoft.com': 'Copilot',
  'https://www.meta.ai': 'Meta AI',
});

export const VALID_MODES = Object.freeze(['auto', 'dark', 'light']);
export const DEFAULT_QUICK_OVERRIDES = Object.freeze({
  opacity: null,
  blur: null,
  zen: null,
  mascotOff: null,
});
export const RUNTIME_CSS_FILE = 'runtime/theme.css';
export const RUNTIME_JS_FILE = 'runtime/runtime.js';
export const AUTO_APPLY_JS_FILE = 'runtime/auto-apply.js';
export const PERSIST_SCRIPT_ID_PREFIX = 'ab-persist-';
export const OPTIONAL_HOST_PERMISSIONS = Object.freeze(SUPPORTED_ORIGINS.map(origin => `${origin}/*`));
export const STORAGE_KEY = 'agentBubblesExtensionState';
export const STUDIO_BASE_URL = 'https://fly-pluche.github.io/agent-bubbles/';
export const MAX_SITE_THEMES = SUPPORTED_ORIGINS.length;
export const MAX_CUSTOM_RECIPES = 12;
export const MAX_CUSTOM_NAME_LENGTH = 48;
export const CUSTOM_ID_PREFIX = 'custom-';
export const LEGACY_CUSTOM_THEME_ID = '__custom__';
const LEGACY_CUSTOM_STORAGE_KEY = 'customRecipe';
const MAX_TRACKED_TABS = 20;
const MAX_PINNED_THEMES = 40;
const DANGEROUS_KEYS = Object.freeze(new Set(['__proto__', 'constructor', 'prototype']));
const SAFE_THEME_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/g;
const RESTRICTED_PROTOCOLS = Object.freeze(new Set([
  'chrome:',
  'chrome-extension:',
  'edge:',
  'about:',
  'moz-extension:',
  'file:',
  'view-source:',
  'devtools:',
  'data:',
  'javascript:',
]));

export function resolveExtensionApi(api) {
  if (api !== undefined) return api;
  return globalThis.browser ?? globalThis.chrome ?? null;
}

export async function copyTextWithFallback(
  text,
  { clipboard = globalThis.navigator?.clipboard, doc = globalThis.document } = {}
) {
  if (typeof text !== 'string' || !text) {
    return { ok: false, method: 'none' };
  }
  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text);
      return { ok: true, method: 'clipboard' };
    } catch {
      // Fall through to execCommand copy fallback when clipboard permission is unavailable.
    }
  }
  if (doc && typeof doc.createElement === 'function' && doc.body && typeof doc.execCommand === 'function') {
    const buffer = doc.createElement('textarea');
    buffer.className = 'sr-copy-buffer';
    buffer.value = text;
    buffer.setAttribute('readonly', '');
    buffer.setAttribute('aria-hidden', 'true');
    buffer.tabIndex = -1;
    const prevFocus = doc.activeElement;
    doc.body.append(buffer);
    try {
      buffer.focus();
      buffer.select();
      if (typeof buffer.setSelectionRange === 'function') {
        buffer.setSelectionRange(0, text.length);
      }
      const copied = Boolean(doc.execCommand('copy'));
      return { ok: copied, method: copied ? 'execCommand' : 'none' };
    } catch {
      return { ok: false, method: 'none' };
    } finally {
      buffer.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        prevFocus.focus();
      }
    }
  }
  return { ok: false, method: 'none' };
}

function normalizeValidThemeIds(validThemeIds) {
  if (!validThemeIds) return null;
  if (validThemeIds instanceof Set || validThemeIds instanceof Map) return validThemeIds;
  if (Array.isArray(validThemeIds)) return new Set(validThemeIds);
  return null;
}

function combineValidThemeIds(validThemeIds, customRecipes = []) {
  const base = normalizeValidThemeIds(validThemeIds);
  if (!base) return null;
  if (!Array.isArray(customRecipes) || !customRecipes.length) return base;
  const combined = new Set(base instanceof Map ? base.keys() : base);
  for (const item of customRecipes) {
    if (item && typeof item.id === 'string' && isCustomThemeId(item.id)) {
      combined.add(item.id);
    }
  }
  return combined;
}

export function isCustomThemeId(id) {
  return typeof id === 'string'
    && id.startsWith(CUSTOM_ID_PREFIX)
    && id.length > CUSTOM_ID_PREFIX.length
    && id.length <= 80
    && !DANGEROUS_KEYS.has(id)
    && SAFE_THEME_ID_RE.test(id);
}

export function sanitizeCustomRecipeName(name, fallback = 'Custom Recipe') {
  const clean = String(name ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(CONTROL_CHARS_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CUSTOM_NAME_LENGTH)
    .trim();
  return clean || fallback;
}

export function createCustomRecipeId(name = '', existingIds = []) {
  const taken = existingIds instanceof Set
    ? existingIds
    : new Set(Array.isArray(existingIds) ? existingIds : []);
  const slug = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '') || 'recipe';
  const baseId = `${CUSTOM_ID_PREFIX}${slug}`;
  if (!taken.has(baseId) && isCustomThemeId(baseId)) return baseId;
  for (let n = 2; n < 10_000; n++) {
    const candidate = `${baseId}-${n}`;
    if (!taken.has(candidate) && isCustomThemeId(candidate)) return candidate;
  }
  return `${CUSTOM_ID_PREFIX}${Date.now().toString(36)}`;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeTimestamp(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : fallback;
}

function normalizeCustomEntry(raw, seenIds, { validateRecipe = null, fallbackId = null, now = Date.now() } = {}) {
  if (!isPlainObject(raw)) return null;
  const rawRecipe = Object.hasOwn(raw, 'recipe') ? raw.recipe : null;
  if (!isPlainObject(rawRecipe)) return null;
  let recipe = rawRecipe;
  if (typeof validateRecipe === 'function') {
    try {
      recipe = validateRecipe(rawRecipe);
    } catch {
      return null;
    }
    if (!isPlainObject(recipe)) return null;
  }
  const name = sanitizeCustomRecipeName(Object.hasOwn(raw, 'name') ? raw.name : '', 'Custom Recipe');
  let id = Object.hasOwn(raw, 'id') && isCustomThemeId(raw.id) ? raw.id : null;
  if (!id && fallbackId && isCustomThemeId(fallbackId) && !seenIds.has(fallbackId)) {
    id = fallbackId;
  }
  if (!id || seenIds.has(id)) {
    id = createCustomRecipeId(name, seenIds);
  }
  seenIds.add(id);
  const createdAt = sanitizeTimestamp(Object.hasOwn(raw, 'createdAt') ? raw.createdAt : null, now);
  const updatedAt = sanitizeTimestamp(Object.hasOwn(raw, 'updatedAt') ? raw.updatedAt : null, createdAt);
  return { id, name, recipe, createdAt, updatedAt };
}

export function sanitizeCustomRecipes(rawList, { validateRecipe = null, now = Date.now() } = {}) {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set();
  const out = [];
  for (const raw of rawList) {
    if (out.length >= MAX_CUSTOM_RECIPES) break;
    const entry = normalizeCustomEntry(raw, seenIds, { validateRecipe, now });
    if (entry) out.push(entry);
  }
  return out;
}

export function addCustomRecipe(
  list,
  { name, recipe, id = null, now = Date.now() } = {},
  { max = MAX_CUSTOM_RECIPES, validateRecipe = null } = {}
) {
  const clean = sanitizeCustomRecipes(list, { validateRecipe, now });
  if (!isPlainObject(recipe)) {
    return { ok: false, reason: 'invalid-recipe', max, list: clean, entry: null };
  }
  let validRecipe = recipe;
  if (typeof validateRecipe === 'function') {
    try {
      validRecipe = validateRecipe(recipe);
    } catch {
      return { ok: false, reason: 'invalid-recipe', max, list: clean, entry: null };
    }
  }
  const cleanName = sanitizeCustomRecipeName(name, 'Custom Recipe');
  const ts = sanitizeTimestamp(now, Date.now());
  if (id && isCustomThemeId(id)) {
    const existingIndex = clean.findIndex(item => item.id === id);
    if (existingIndex >= 0) {
      const existing = clean[existingIndex];
      const updated = {
        ...existing,
        name: cleanName,
        recipe: validRecipe,
        updatedAt: ts,
      };
      const rest = clean.filter(item => item.id !== id);
      return { ok: true, updated: true, max, entry: updated, list: [updated, ...rest].slice(0, max) };
    }
  }
  if (clean.length >= max) {
    return { ok: false, reason: 'limit-reached', max, list: clean, entry: null };
  }
  const existingIds = new Set(clean.map(item => item.id));
  const nextId = id && isCustomThemeId(id) && !existingIds.has(id)
    ? id
    : createCustomRecipeId(cleanName, existingIds);
  const entry = {
    id: nextId,
    name: cleanName,
    recipe: validRecipe,
    createdAt: ts,
    updatedAt: ts,
  };
  return { ok: true, updated: false, max, entry, list: [entry, ...clean].slice(0, max) };
}

export function renameCustomRecipe(list, id, nextName, { now = Date.now() } = {}) {
  const clean = sanitizeCustomRecipes(list, { now });
  if (!isCustomThemeId(id)) {
    return { ok: false, reason: 'not-found', list: clean, entry: null };
  }
  const cleanName = sanitizeCustomRecipeName(nextName, '');
  if (!cleanName) {
    return { ok: false, reason: 'empty-name', list: clean, entry: null };
  }
  const index = clean.findIndex(item => item.id === id);
  if (index < 0) {
    return { ok: false, reason: 'not-found', list: clean, entry: null };
  }
  const ts = sanitizeTimestamp(now, Date.now());
  const updated = { ...clean[index], name: cleanName, updatedAt: ts };
  const nextList = clean.map((item, i) => (i === index ? updated : item));
  return { ok: true, entry: updated, list: nextList };
}

export function deleteCustomRecipe(list, id) {
  const clean = sanitizeCustomRecipes(list);
  const removed = clean.find(item => item.id === id) ?? null;
  if (!removed) {
    return { ok: false, removed: null, list: clean };
  }
  return {
    ok: true,
    removed,
    list: clean.filter(item => item.id !== id),
  };
}

export function sanitizeSiteThemes(siteThemes, validThemeIds = null) {
  if (!siteThemes || typeof siteThemes !== 'object' || Array.isArray(siteThemes)) return {};
  const allowedIds = normalizeValidThemeIds(validThemeIds);
  const out = {};
  let count = 0;
  for (const origin of SUPPORTED_ORIGINS) {
    if (!Object.hasOwn(siteThemes, origin)) continue;
    const rawId = siteThemes[origin];
    if (typeof rawId !== 'string') continue;
    const trimmed = rawId.trim();
    if (!trimmed || trimmed.length > 80 || DANGEROUS_KEYS.has(trimmed) || !SAFE_THEME_ID_RE.test(trimmed)) {
      continue;
    }
    if (allowedIds && !allowedIds.has(trimmed)) continue;
    out[origin] = trimmed;
    count++;
    if (count >= MAX_SITE_THEMES) break;
  }
  return out;
}

export function getSiteTheme(siteThemes, origin, validThemeIds = null) {
  if (typeof origin !== 'string' || !SUPPORTED_ORIGINS.includes(origin)) return null;
  const sanitized = sanitizeSiteThemes(siteThemes, validThemeIds);
  return Object.hasOwn(sanitized, origin) ? sanitized[origin] : null;
}

export function originToHostSlug(origin) {
  if (typeof origin !== 'string' || !SUPPORTED_ORIGINS.includes(origin)) return null;
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    const slug = hostname.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return slug || null;
  } catch {
    return null;
  }
}

export function persistScriptIdForOrigin(origin) {
  const slug = originToHostSlug(origin);
  return slug ? `${PERSIST_SCRIPT_ID_PREFIX}${slug}` : null;
}

export function originToMatchPattern(origin) {
  if (typeof origin !== 'string' || !SUPPORTED_ORIGINS.includes(origin)) return null;
  return `${origin}/*`;
}

export function sanitizePersistedOrigins(raw) {
  if (!isPlainObject(raw)) return {};
  const out = {};
  for (const origin of SUPPORTED_ORIGINS) {
    if (Object.hasOwn(raw, origin) && raw[origin] === true) {
      out[origin] = true;
    }
  }
  return out;
}

export function sanitizePersistedRecipes(raw, persistedOrigins = null, { validateRecipe = null } = {}) {
  if (!isPlainObject(raw)) return {};
  const allowedOrigins = isPlainObject(persistedOrigins) ? persistedOrigins : null;
  const out = {};
  for (const origin of SUPPORTED_ORIGINS) {
    if (allowedOrigins && allowedOrigins[origin] !== true) continue;
    if (!Object.hasOwn(raw, origin)) continue;
    const entry = raw[origin];
    if (!isPlainObject(entry) || !isPlainObject(entry.recipe)) continue;
    let recipe = entry.recipe;
    if (typeof validateRecipe === 'function') {
      try {
        recipe = validateRecipe(entry.recipe);
      } catch {
        continue;
      }
      if (!isPlainObject(recipe)) continue;
    }
    const themeId = typeof entry.themeId === 'string' && SAFE_THEME_ID_RE.test(entry.themeId) && !DANGEROUS_KEYS.has(entry.themeId)
      ? entry.themeId
      : null;
    out[origin] = {
      recipe,
      zen: Boolean(entry.zen),
      themeId,
      updatedAt: sanitizeTimestamp(entry.updatedAt, Date.now()),
    };
  }
  return out;
}

export function buildStudioThemeUrl(theme) {
  if (theme && typeof theme === 'object' && !theme.isCustom) {
    const rawSlug = typeof theme.slug === 'string' && theme.slug.trim()
      ? theme.slug.trim()
      : (typeof theme.id === 'string' ? theme.id.trim() : '');
    if (rawSlug && rawSlug.length <= 80 && !DANGEROUS_KEYS.has(rawSlug) && SAFE_THEME_ID_RE.test(rawSlug)) {
      return `${STUDIO_BASE_URL}themes/${rawSlug}/`;
    }
  } else if (typeof theme === 'string') {
    const trimmed = theme.trim();
    if (trimmed && trimmed.length <= 80 && !DANGEROUS_KEYS.has(trimmed) && !isCustomThemeId(trimmed) && SAFE_THEME_ID_RE.test(trimmed)) {
      return `${STUDIO_BASE_URL}themes/${trimmed}/`;
    }
  }
  return STUDIO_BASE_URL;
}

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

export function sanitizeQuickOverrides(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_QUICK_OVERRIDES };
  }
  let opacity = null;
  if (Object.hasOwn(raw, 'opacity') && typeof raw.opacity === 'number' && Number.isFinite(raw.opacity)) {
    opacity = Math.round(Math.max(0, Math.min(1, raw.opacity)) * 100) / 100;
  }
  let blur = null;
  if (Object.hasOwn(raw, 'blur') && typeof raw.blur === 'number' && Number.isFinite(raw.blur)) {
    blur = Math.round(Math.max(0, Math.min(24, raw.blur)));
  }
  const zen = Object.hasOwn(raw, 'zen') && typeof raw.zen === 'boolean' ? raw.zen : null;
  const mascotOff = Object.hasOwn(raw, 'mascotOff') && typeof raw.mascotOff === 'boolean' ? raw.mascotOff : null;
  return { opacity, blur, zen, mascotOff };
}

export function countActiveQuickOverrides(overrides) {
  const clean = sanitizeQuickOverrides(overrides);
  let count = 0;
  if (clean.opacity !== null) count++;
  if (clean.blur !== null) count++;
  if (clean.zen === true) count++;
  if (clean.mascotOff === true) count++;
  return count;
}

export function hasActiveQuickOverrides(overrides) {
  return countActiveQuickOverrides(overrides) > 0;
}

export function applyModeOverride(recipe, modeOverride = 'auto') {
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) return recipe;
  const mode = sanitizeModeOverride(modeOverride);
  if (mode === 'dark' || mode === 'light') {
    return { ...recipe, mode };
  }
  return recipe;
}

export function applyPopupOverrides(recipe, { modeOverride = 'auto', quickOverrides = null } = {}) {
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) return recipe;
  const mode = sanitizeModeOverride(modeOverride);
  const overrides = sanitizeQuickOverrides(quickOverrides);
  const hasMode = mode === 'dark' || mode === 'light';
  const hasSurface = overrides.opacity !== null || overrides.blur !== null;
  const hasZen = overrides.zen === true;
  const hasMascotOff = overrides.mascotOff === true;

  if (!hasMode && !hasSurface && !hasZen && !hasMascotOff) {
    return recipe;
  }

  const next = { ...recipe };
  if (hasMode) {
    next.mode = mode;
  }
  if (hasSurface) {
    const baseSurface = recipe.surface && typeof recipe.surface === 'object' && !Array.isArray(recipe.surface)
      ? recipe.surface
      : {};
    const nextSurface = { ...baseSurface };
    if (overrides.opacity !== null) nextSurface.opacity = overrides.opacity;
    if (overrides.blur !== null) nextSurface.blur = overrides.blur;
    for (const role of ['user', 'assistant', 'composer']) {
      const baseRole = baseSurface[role];
      if (baseRole && typeof baseRole === 'object' && !Array.isArray(baseRole)) {
        const nextRole = { ...baseRole };
        if (overrides.opacity !== null) delete nextRole.opacity;
        if (overrides.blur !== null) delete nextRole.blur;
        nextSurface[role] = nextRole;
      }
    }
    next.surface = nextSurface;
  }
  if (hasZen) {
    const baseBackdrop = recipe.backdrop && typeof recipe.backdrop === 'object' && !Array.isArray(recipe.backdrop)
      ? recipe.backdrop
      : {};
    const baseTypingFx = recipe.typingFx && typeof recipe.typingFx === 'object' && !Array.isArray(recipe.typingFx)
      ? recipe.typingFx
      : {};
    const baseOrnaments = recipe.ornaments && typeof recipe.ornaments === 'object' && !Array.isArray(recipe.ornaments)
      ? recipe.ornaments
      : {};
    next.backdrop = { ...baseBackdrop, ambient: 'none', effect: 'none', forceEffect: false };
    next.typingFx = { ...baseTypingFx, effect: 'none' };
    next.ornaments = {
      ...baseOrnaments,
      tail: 'none',
      innerFx: 'none',
      cornerCharm: 'none',
      composerTop: 'none',
    };
  }
  if (hasMascotOff) {
    const baseMascot = recipe.mascot && typeof recipe.mascot === 'object' && !Array.isArray(recipe.mascot)
      ? recipe.mascot
      : {};
    next.mascot = { ...baseMascot, enabled: false };
  }
  return next;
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

export function classifyTabCompatibility(rawUrl) {
  const base = classifyTabUrl(rawUrl);
  if (base.supported) {
    return { ...base, kind: 'supported', hostname: new URL(base.origin).hostname };
  }
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ...base, kind: 'restricted', hostname: null };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ...base, kind: 'restricted', hostname: null };
  }
  if (RESTRICTED_PROTOCOLS.has(parsed.protocol)) {
    return { ...base, kind: 'restricted', hostname: null };
  }
  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
    return { ...base, kind: 'generic', hostname: parsed.hostname || null };
  }
  return { ...base, kind: 'restricted', hostname: null };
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
function mountPageRecipe(recipe, options) {
  if (typeof globalThis.__AB_EXT_MOUNT__ !== 'function') {
    return { ok: false, missingMount: true, active: Boolean(window.__AGENT_BUBBLES__) };
  }
  const mounted = Boolean(globalThis.__AB_EXT_MOUNT__(recipe));
  if (!mounted) {
    try {
      window.__AGENT_BUBBLES__?.destroy?.();
    } catch {}
  } else if (typeof window.__AGENT_BUBBLES__?.setZen === 'function') {
    try {
      window.__AGENT_BUBBLES__.setZen(Boolean(options?.zen));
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

export async function getActiveTab(chromeApi = resolveExtensionApi()) {
  if (!chromeApi?.tabs?.query) return null;
  try {
    const tabs = await chromeApi.tabs.query({ active: true, currentWindow: true });
    return Array.isArray(tabs) && tabs.length ? tabs[0] : null;
  } catch {
    return null;
  }
}

function migrateLegacyCustomEntry(rawLegacy, { validateRecipe = null } = {}) {
  if (!isPlainObject(rawLegacy)) return [];
  const wrapped = isPlainObject(rawLegacy.recipe)
    ? rawLegacy
    : (typeof rawLegacy.basePreset === 'string' || typeof rawLegacy.preset === 'string' || isPlainObject(rawLegacy.surface))
      ? { name: typeof rawLegacy.name === 'string' ? rawLegacy.name : 'Custom Recipe', recipe: rawLegacy }
      : null;
  if (!wrapped) return [];
  const seenIds = new Set();
  const entry = normalizeCustomEntry(wrapped, seenIds, {
    validateRecipe,
    fallbackId: `${CUSTOM_ID_PREFIX}legacy`,
  });
  return entry ? [entry] : [];
}

function deriveLegacyCustomMirror(customRecipes, selectedThemeId) {
  if (!Array.isArray(customRecipes) || !customRecipes.length) return null;
  const active = customRecipes.find(item => item.id === selectedThemeId) ?? customRecipes[0];
  return { id: active.id, name: active.name, recipe: active.recipe };
}

export async function loadState(chromeApi = resolveExtensionApi(), options = {}) {
  const validThemeIds = options?.validThemeIds ?? null;
  const validateRecipe = typeof options?.validateRecipe === 'function' ? options.validateRecipe : null;
  const defaults = {
    lang: null,
    selectedThemeId: null,
    customRecipe: null,
    customRecipes: [],
    appliedTabs: {},
    pinnedThemes: [],
    modeOverride: 'auto',
    siteThemes: {},
    quickOverrides: { ...DEFAULT_QUICK_OVERRIDES },
    persistedOrigins: {},
    persistedRecipes: {},
  };
  if (!chromeApi?.storage?.local?.get) return defaults;
  try {
    const bag = await chromeApi.storage.local.get(STORAGE_KEY);
    const saved = bag?.[STORAGE_KEY];
    const hasSavedObject = isPlainObject(saved);

    let customRecipes = [];
    if (hasSavedObject && Array.isArray(saved.customRecipes)) {
      customRecipes = sanitizeCustomRecipes(saved.customRecipes, { validateRecipe });
    } else if (hasSavedObject && isPlainObject(saved.customRecipe)) {
      customRecipes = migrateLegacyCustomEntry(saved.customRecipe, { validateRecipe });
    } else {
      try {
        const legacyBag = await chromeApi.storage.local.get(LEGACY_CUSTOM_STORAGE_KEY);
        if (isPlainObject(legacyBag?.[LEGACY_CUSTOM_STORAGE_KEY])) {
          customRecipes = migrateLegacyCustomEntry(legacyBag[LEGACY_CUSTOM_STORAGE_KEY], { validateRecipe });
        }
      } catch {
        // Fallback legacy lookup is best-effort.
      }
    }

    if (!hasSavedObject && !customRecipes.length) return defaults;

    const rawSelectedId = hasSavedObject && typeof saved.selectedThemeId === 'string'
      ? saved.selectedThemeId
      : null;
    const selectedThemeId = rawSelectedId === LEGACY_CUSTOM_THEME_ID
      ? (customRecipes[0]?.id ?? null)
      : rawSelectedId;

    const effectiveValidThemeIds = combineValidThemeIds(validThemeIds, customRecipes);
    const persistedOrigins = hasSavedObject ? sanitizePersistedOrigins(saved.persistedOrigins) : {};
    const persistedRecipes = hasSavedObject
      ? sanitizePersistedRecipes(saved.persistedRecipes, persistedOrigins, { validateRecipe })
      : {};
    return {
      lang: hasSavedObject && (saved.lang === 'zh' || saved.lang === 'en') ? saved.lang : null,
      selectedThemeId,
      customRecipes,
      customRecipe: deriveLegacyCustomMirror(customRecipes, selectedThemeId),
      appliedTabs: hasSavedObject && isPlainObject(saved.appliedTabs)
        ? { ...saved.appliedTabs }
        : {},
      pinnedThemes: hasSavedObject ? sanitizePinnedThemes(saved.pinnedThemes) : [],
      modeOverride: hasSavedObject ? sanitizeModeOverride(saved.modeOverride) : 'auto',
      siteThemes: hasSavedObject ? sanitizeSiteThemes(saved.siteThemes, effectiveValidThemeIds) : {},
      quickOverrides: hasSavedObject ? sanitizeQuickOverrides(saved.quickOverrides) : { ...DEFAULT_QUICK_OVERRIDES },
      persistedOrigins,
      persistedRecipes,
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

export async function saveState(chromeApi = resolveExtensionApi(), patch = {}, options = {}) {
  const validThemeIds = options?.validThemeIds ?? null;
  const validateRecipe = typeof options?.validateRecipe === 'function' ? options.validateRecipe : null;
  const current = await loadState(chromeApi, { validThemeIds, validateRecipe });

  let nextCustomRecipes;
  if (Object.hasOwn(patch, 'customRecipes')) {
    nextCustomRecipes = sanitizeCustomRecipes(patch.customRecipes, { validateRecipe });
  } else if (Object.hasOwn(patch, 'customRecipe')) {
    nextCustomRecipes = patch.customRecipe === null
      ? []
      : migrateLegacyCustomEntry(patch.customRecipe, { validateRecipe });
  } else {
    nextCustomRecipes = current.customRecipes;
  }

  let nextSelectedThemeId = Object.hasOwn(patch, 'selectedThemeId')
    ? patch.selectedThemeId
    : current.selectedThemeId;
  if (nextSelectedThemeId === LEGACY_CUSTOM_THEME_ID) {
    nextSelectedThemeId = nextCustomRecipes[0]?.id ?? null;
  }

  const effectiveValidThemeIds = combineValidThemeIds(validThemeIds, nextCustomRecipes);
  const nextPersistedOrigins = sanitizePersistedOrigins(
    Object.hasOwn(patch, 'persistedOrigins') ? patch.persistedOrigins : current.persistedOrigins,
  );
  const nextPersistedRecipes = sanitizePersistedRecipes(
    Object.hasOwn(patch, 'persistedRecipes') ? patch.persistedRecipes : current.persistedRecipes,
    nextPersistedOrigins,
    { validateRecipe },
  );
  const next = {
    ...current,
    ...patch,
    selectedThemeId: nextSelectedThemeId,
    customRecipes: nextCustomRecipes,
    customRecipe: deriveLegacyCustomMirror(nextCustomRecipes, nextSelectedThemeId),
    appliedTabs: pruneAppliedTabs(patch.appliedTabs ?? current.appliedTabs),
    pinnedThemes: sanitizePinnedThemes(patch.pinnedThemes ?? current.pinnedThemes),
    modeOverride: sanitizeModeOverride(patch.modeOverride ?? current.modeOverride),
    siteThemes: sanitizeSiteThemes(patch.siteThemes ?? current.siteThemes, effectiveValidThemeIds),
    quickOverrides: sanitizeQuickOverrides(patch.quickOverrides ?? current.quickOverrides),
    persistedOrigins: nextPersistedOrigins,
    persistedRecipes: nextPersistedRecipes,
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

export async function probeTabState(chromeApi = resolveExtensionApi(), tab, state = null) {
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

export async function applyThemeToTab(chromeApi = resolveExtensionApi(), tab, recipe, meta = {}) {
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

    const sanitizedQuick = sanitizeQuickOverrides(meta.quickOverrides);
    const effectiveRecipe = applyPopupOverrides(recipe, {
      modeOverride: meta.modeOverride,
      quickOverrides: sanitizedQuick,
    });
    const mountResults = await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: mountPageRecipe,
      args: [effectiveRecipe, { zen: sanitizedQuick.zen === true }],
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

    const validThemeIds = meta?.validThemeIds ?? null;
    const current = await loadState(chromeApi, { validThemeIds });
    const effectiveValidThemeIds = combineValidThemeIds(validThemeIds, current.customRecipes);
    const nextTabs = {
      ...current.appliedTabs,
      [String(tab.id)]: {
        origin: tabInfo.origin,
        themeId: typeof meta.themeId === 'string' ? meta.themeId : null,
        updatedAt: Date.now(),
      },
    };
    const nextSiteThemes = { ...current.siteThemes };
    if (typeof meta.themeId === 'string') {
      const candidate = sanitizeSiteThemes({ [tabInfo.origin]: meta.themeId }, effectiveValidThemeIds);
      if (Object.hasOwn(candidate, tabInfo.origin)) {
        nextSiteThemes[tabInfo.origin] = candidate[tabInfo.origin];
      }
    }
    const saved = await saveState(
      chromeApi,
      { appliedTabs: nextTabs, siteThemes: nextSiteThemes },
      { validThemeIds }
    );
    return { ok: true, status: 'active', tabInfo, siteThemes: saved.siteThemes };
  } catch (error) {
    if (cssInserted) {
      await safeRemoveCss(chromeApi, tab.id);
    }
    return { ok: false, status: 'error', error: formatError(error), tabInfo };
  }
}

export async function removeThemeFromTab(chromeApi = resolveExtensionApi(), tab) {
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

export async function syncPersistedSiteRecipe(
  chromeApi = resolveExtensionApi(),
  origin,
  recipe,
  meta = {},
) {
  if (!SUPPORTED_ORIGINS.includes(origin) || !isPlainObject(recipe)) {
    return { ok: false, updated: false };
  }
  const current = await loadState(chromeApi, { validThemeIds: meta?.validThemeIds ?? null });
  if (current.persistedOrigins[origin] !== true) {
    return { ok: true, updated: false, persistedRecipes: current.persistedRecipes };
  }
  const sanitizedQuick = sanitizeQuickOverrides(meta.quickOverrides);
  const effectiveRecipe = applyPopupOverrides(recipe, {
    modeOverride: meta.modeOverride,
    quickOverrides: sanitizedQuick,
  });
  const nextPersistedRecipes = {
    ...current.persistedRecipes,
    [origin]: {
      recipe: effectiveRecipe,
      zen: sanitizedQuick.zen === true,
      themeId: typeof meta.themeId === 'string' ? meta.themeId : null,
      updatedAt: Date.now(),
    },
  };
  const saved = await saveState(
    chromeApi,
    { persistedRecipes: nextPersistedRecipes },
    { validThemeIds: meta?.validThemeIds ?? null },
  );
  return { ok: true, updated: true, persistedRecipes: saved.persistedRecipes };
}

export async function reconcilePersistedOrigins(chromeApi = resolveExtensionApi(), state = null) {
  const current = state ?? await loadState(chromeApi);
  const origins = Object.keys(current.persistedOrigins || {});
  if (!origins.length || typeof chromeApi?.permissions?.contains !== 'function') {
    return {
      persistedOrigins: sanitizePersistedOrigins(current.persistedOrigins),
      persistedRecipes: sanitizePersistedRecipes(current.persistedRecipes, current.persistedOrigins),
      changed: false,
    };
  }
  const nextOrigins = { ...current.persistedOrigins };
  const nextRecipes = { ...current.persistedRecipes };
  let changed = false;
  for (const origin of origins) {
    const pattern = originToMatchPattern(origin);
    if (!pattern) {
      delete nextOrigins[origin];
      delete nextRecipes[origin];
      changed = true;
      continue;
    }
    let hasPerm = false;
    try {
      hasPerm = Boolean(await chromeApi.permissions.contains({ origins: [pattern] }));
    } catch {
      hasPerm = true;
    }
    if (!hasPerm) {
      delete nextOrigins[origin];
      delete nextRecipes[origin];
      changed = true;
      const scriptId = persistScriptIdForOrigin(origin);
      if (scriptId && typeof chromeApi?.scripting?.unregisterContentScripts === 'function') {
        try {
          await chromeApi.scripting.unregisterContentScripts({ ids: [scriptId] });
        } catch {}
      }
    }
  }
  if (changed) {
    const saved = await saveState(chromeApi, {
      persistedOrigins: nextOrigins,
      persistedRecipes: nextRecipes,
    });
    return {
      persistedOrigins: saved.persistedOrigins,
      persistedRecipes: saved.persistedRecipes,
      changed: true,
    };
  }
  return {
    persistedOrigins: current.persistedOrigins,
    persistedRecipes: current.persistedRecipes,
    changed: false,
  };
}

export async function enableSitePersistence(
  chromeApi = resolveExtensionApi(),
  origin,
  recipe,
  meta = {},
) {
  const pattern = originToMatchPattern(origin);
  const scriptId = persistScriptIdForOrigin(origin);
  if (!pattern || !scriptId) {
    return { ok: false, status: 'unsupported', origin };
  }
  if (!isPlainObject(recipe)) {
    return { ok: false, status: 'error', error: 'Missing theme recipe', origin };
  }
  if (
    typeof chromeApi?.permissions?.request !== 'function'
    || typeof chromeApi?.scripting?.registerContentScripts !== 'function'
  ) {
    return { ok: false, status: 'unavailable', origin };
  }

  let granted = false;
  try {
    granted = Boolean(await chromeApi.permissions.request({ origins: [pattern] }));
  } catch (error) {
    return { ok: false, status: 'error', error: formatError(error), origin };
  }
  if (!granted) {
    return { ok: false, status: 'denied', origin };
  }

  const sanitizedQuick = sanitizeQuickOverrides(meta.quickOverrides);
  const effectiveRecipe = applyPopupOverrides(recipe, {
    modeOverride: meta.modeOverride,
    quickOverrides: sanitizedQuick,
  });
  const current = await loadState(chromeApi, { validThemeIds: meta?.validThemeIds ?? null });
  const nextOrigins = { ...current.persistedOrigins, [origin]: true };
  const nextRecipes = {
    ...current.persistedRecipes,
    [origin]: {
      recipe: effectiveRecipe,
      zen: sanitizedQuick.zen === true,
      themeId: typeof meta.themeId === 'string' ? meta.themeId : null,
      updatedAt: Date.now(),
    },
  };

  await saveState(
    chromeApi,
    { persistedOrigins: nextOrigins, persistedRecipes: nextRecipes },
    { validThemeIds: meta?.validThemeIds ?? null },
  );

  try {
    if (typeof chromeApi.scripting.unregisterContentScripts === 'function') {
      try {
        await chromeApi.scripting.unregisterContentScripts({ ids: [scriptId] });
      } catch {
        // Script may not exist yet; unregistering first keeps registration idempotent.
      }
    }
    await chromeApi.scripting.registerContentScripts([{
      id: scriptId,
      matches: [pattern],
      css: [RUNTIME_CSS_FILE],
      js: [RUNTIME_JS_FILE, AUTO_APPLY_JS_FILE],
      runAt: 'document_idle',
      world: 'ISOLATED',
      persistAcrossSessions: true,
    }]);
  } catch (error) {
    await saveState(
      chromeApi,
      { persistedOrigins: current.persistedOrigins, persistedRecipes: current.persistedRecipes },
      { validThemeIds: meta?.validThemeIds ?? null },
    );
    return { ok: false, status: 'error', error: formatError(error), origin };
  }

  const saved = await loadState(chromeApi, { validThemeIds: meta?.validThemeIds ?? null });
  return {
    ok: true,
    status: 'enabled',
    origin,
    scriptId,
    persistedOrigins: saved.persistedOrigins,
    persistedRecipes: saved.persistedRecipes,
  };
}

export async function disableSitePersistence(
  chromeApi = resolveExtensionApi(),
  origin,
  { removePermission = true, validThemeIds = null } = {},
) {
  const pattern = originToMatchPattern(origin);
  const scriptId = persistScriptIdForOrigin(origin);
  if (!pattern || !scriptId) {
    return { ok: false, status: 'unsupported', origin };
  }
  if (typeof chromeApi?.scripting?.unregisterContentScripts === 'function') {
    try {
      await chromeApi.scripting.unregisterContentScripts({ ids: [scriptId] });
    } catch {
      // Unregistering an absent script is harmless.
    }
  }
  if (removePermission && typeof chromeApi?.permissions?.remove === 'function') {
    try {
      await chromeApi.permissions.remove({ origins: [pattern] });
    } catch {
      // Permission may already be revoked by the browser UI.
    }
  }
  const current = await loadState(chromeApi, { validThemeIds });
  const nextOrigins = { ...current.persistedOrigins };
  const nextRecipes = { ...current.persistedRecipes };
  delete nextOrigins[origin];
  delete nextRecipes[origin];
  const saved = await saveState(
    chromeApi,
    { persistedOrigins: nextOrigins, persistedRecipes: nextRecipes },
    { validThemeIds },
  );
  return {
    ok: true,
    status: 'disabled',
    origin,
    scriptId,
    persistedOrigins: saved.persistedOrigins,
    persistedRecipes: saved.persistedRecipes,
  };
}

export async function revokeAllSitePersistence(chromeApi = resolveExtensionApi(), { validThemeIds = null } = {}) {
  const current = await loadState(chromeApi, { validThemeIds });
  const trackedOrigins = Object.keys(current.persistedOrigins || {});
  const scriptIds = new Set(trackedOrigins.map(persistScriptIdForOrigin).filter(Boolean));
  if (typeof chromeApi?.scripting?.getRegisteredContentScripts === 'function') {
    try {
      const existing = await chromeApi.scripting.getRegisteredContentScripts();
      for (const item of existing || []) {
        if (typeof item?.id === 'string' && item.id.startsWith(PERSIST_SCRIPT_ID_PREFIX)) {
          scriptIds.add(item.id);
        }
      }
    } catch {}
  }
  if (scriptIds.size > 0 && typeof chromeApi?.scripting?.unregisterContentScripts === 'function') {
    try {
      await chromeApi.scripting.unregisterContentScripts({ ids: [...scriptIds] });
    } catch {
      for (const id of scriptIds) {
        try {
          await chromeApi.scripting.unregisterContentScripts({ ids: [id] });
        } catch {}
      }
    }
  }
  if (typeof chromeApi?.permissions?.remove === 'function') {
    const patterns = trackedOrigins.length
      ? trackedOrigins.map(originToMatchPattern).filter(Boolean)
      : [...OPTIONAL_HOST_PERMISSIONS];
    try {
      await chromeApi.permissions.remove({ origins: patterns });
    } catch {
      for (const pattern of patterns) {
        try {
          await chromeApi.permissions.remove({ origins: [pattern] });
        } catch {}
      }
    }
  }
  const saved = await saveState(
    chromeApi,
    { persistedOrigins: {}, persistedRecipes: {} },
    { validThemeIds },
  );
  return {
    ok: true,
    revokedCount: Math.max(trackedOrigins.length, scriptIds.size),
    persistedOrigins: saved.persistedOrigins,
    persistedRecipes: saved.persistedRecipes,
  };
}

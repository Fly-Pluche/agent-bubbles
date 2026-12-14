import { swatchColors } from './swatches.mjs';
import { createBubbleEngine } from '../src/core/engine.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe, decodeShareRecipe } from '../src/core/share.mjs';
import { REGISTRY } from '../src/core/registry.mjs';
import { BUILTIN_MODEL_BINDINGS, EXTRA_MODEL_BINDINGS, matchModel, validModelId, modelPattern } from '../src/modules/mascot/matcher.mjs';
import { browserBuiltinAvatars } from '../src/modules/mascot/builtin-assets.mjs';
import { renderChibiSvg } from '../src/personas/chibi-svg.mjs';
import { resolveAvatarAsset } from '../src/personas/assets.mjs';
import { commandFor, sameValues } from './command.mjs';
import { shareLinkFor } from './share-link.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';
import { getHost } from '../src/adapters/hosts.mjs';
import { I18N } from './i18n.mjs';
import { mountQuickEdit } from './quick-edit.mjs';
import { mountDualPreview } from './dual-preview.mjs';
import { mountVisionSimulator } from './vision-sim.mjs';
import { mountHarmonyLab } from './harmony-lab.mjs';
import {
  mountCommandPalette,
  isApplePlatform,
  buildNativeExportPaletteItems,
  buildMixerPaletteItems,
  buildImportIdePaletteItems,
  buildShortcutsPaletteItems,
  buildReadmeBadgePaletteItems,
  buildDualPreviewPaletteItems,
  buildVisionSimPaletteItems,
  buildHarmonyLabPaletteItems,
} from './command-palette.mjs';
import {
  mountShortcutsHelp,
  serializeThemePack,
  parseThemePack,
  buildReadmeBadgeMarkdown,
  resolveReadmeBadgeMeta,
  recipeSignature,
  MAX_THEME_PACK_BYTES,
  MAX_THEME_PACK_ITEMS,
} from './shortcuts-help.mjs';
import {
  evaluateRecipeContrast,
  fixRecipeContrast,
  generateHarmoniousRemix,
  buildWebEmbedSnippet,
} from './remix.mjs';

const isOnlineStudio = document.documentElement.dataset.studioMode === 'online';
const $ = id => document.getElementById(id);
const states = ['idle', 'thinking', 'done', 'error'];
const controls = [];
const panelRefs = [];
const nestedRefs = [];
const roleLegends = [];
const formLabels = [];
const LANG_KEY = 'agent-bubbles.studio.lang';
let lang = (() => {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {}
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
})();
const dict = () => I18N[lang] || I18N.en;
function human(value) {
  return dict().options[value] || (value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' '));
}
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, handler) {
  const node = el('button', text);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}
function fillSelect(node, entries) {
  const prev = node.value;
  node.replaceChildren(...entries.map(item => {
    const [id, name] = Array.isArray(item) ? item : [item, human(item)];
    return new Option(name, id);
  }));
  if (prev) node.value = prev;
}
function notify(text, tone = '') {
  $('share-url')?.remove();
  $('ai-undo')?.remove();
  $('notice').textContent = text;
  $('notice').dataset.tone = tone;
}
function patchAt(path, value) {
  return path.split('.').reverse().reduce((child, key) => ({ [key]: child }), value);
}
function at(object, path) {
  return path.split('.').reduce((v, key) => v?.[key], object);
}
function panel(id) {
  const node = el('details', undefined, 'panel');
  node.id = 'panel-' + id;
  node.open = id === 'surface';
  const heading = el('summary');
  const caption = el('span');
  const titleEl = el('b', dict().panels[id][0]);
  const subEl = el('small', dict().panels[id][1]);
  caption.append(titleEl, subEl);
  heading.append(caption);
  const fields = el('div', undefined, 'panel-fields');
  node.append(heading, fields);
  $('sections').append(node);
  panelRefs.push({ id, titleEl, subEl });
  return fields;
}
function nested(parent, key) {
  const wrapper = el('details', undefined, 'nested');
  const summaryEl = el('summary', dict().nested[key]);
  const fields = el('div', undefined, 'nested-fields');
  wrapper.append(summaryEl, fields);
  parent.append(wrapper);
  nestedRefs.push({ key, summaryEl });
  return fields;
}

const builtinAvatars = browserBuiltinAvatars();

const colorScheme = matchMedia('(prefers-color-scheme: dark)');
const previewState = { mode: colorScheme.matches ? 'dark' : 'light', persona: 'gemini', status: 'idle' };

function studioPreset(basePreset) {
  return normalizeRecipe({ basePreset, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } });
}
const HARNESS_FOCUS_DEFAULT = normalizeRecipe({
  basePreset: 'imessage',
  mode: 'auto',
  persona: 'auto',
  status: 'auto',
  surface: {
    shape: 'sharp',
    border: 'hairline',
    palette: 'default',
    colorSource: 'follow-model',
    accent: '#2563eb',
    opacity: 0.98,
    blur: 0,
    borderOpacity: 0.92,
    user: { colorSource: 'neutral', opacity: 0.98 },
    assistant: { opacity: 0.96 },
    composer: { opacity: 0.98, blur: 0, radius: 10, minHeight: 54, focusGlow: 0.24 },
  },
  backdrop: { ambient: 'none', effect: 'none', intensity: 0, wallpaper: '', dim: 0.2, blur: 0, respectHostNative: true, forceEffect: false },
  typingFx: { effect: 'none', anchor: 'composer-rim', intensity: 0, palette: 'follow-model', accent: '#2563eb' },
  ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
  mascot: { enabled: false, bindMode: 'per-model', singlePersona: 'claude', assetPack: 'builtin-svg', modelBindings: [], customAvatars: {}, assistantPlacement: 'off', composerPlacement: 'off', scale: 1, nameplate: 'none', motion: 'static' },
  policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true, statusSignal: 'rail' },
});
let dualPreview = null;
let visionSim = null;
const engine = createBubbleEngine($('chat'), HARNESS_FOCUS_DEFAULT).mount();
const zenButton = $('toggle-zen');
const focusHudButton = $('toggle-focus-hud');
zenButton.addEventListener('click', () => {
  engine.toggleZen();
  dualPreview?.setZen(engine.isZen());
});
focusHudButton?.addEventListener('click', () => {
  const isFocus = !recipe.mascot.enabled && recipe.policy.statusSignal !== 'off';
  if (isFocus) {
    commit({ policy: { statusSignal: 'off' } });
    notify(dict().focusHudDisabled);
  } else {
    commit({
      backdrop: { ambient: 'none', effect: 'none', intensity: 0, forceEffect: false },
      typingFx: { effect: 'none', intensity: 0 },
      ornaments: { tail: 'none', innerFx: 'none', cornerCharm: 'none', composerTop: 'none' },
      mascot: { enabled: false, assetPack: 'builtin-svg', assistantPlacement: 'off', composerPlacement: 'off', nameplate: 'none', motion: 'static' },
      policy: { scope: 'bubbles+composer', statusSignal: 'rail' },
    });
    notify(dict().focusHudEnabled, 'success');
  }
});
new MutationObserver(() => {
  const isZen = engine.isZen();
  zenButton.setAttribute('aria-pressed', String(isZen));
  dualPreview?.setZen(isZen);
  dualPreview?.setMaterialReference($('chat').hasAttribute('data-material-reference'));
}).observe($('chat'), { attributes: true, attributeFilter: ['data-ab-zen', 'data-material-reference'] });
let recipe = engine.getRecipe();
let editingModel = 'gemini';
// Theme pages pass only built-in preview settings. Keep them out of any subsequent share.
let arrivalModel;
const arrival = new URL(location.href);
const arrivalSource = THEME_PAGES.find(item => item.slug === arrival.searchParams.get('abSource'));
arrival.searchParams.delete('abSource');
if (arrival.hash.startsWith('#r=') && (arrivalSource || arrival.searchParams.has('abPreview'))) {
  const hint = /^(dark|light)\.(gemini|claude|chatgpt|deepseek|qwen|grok)$/.exec(arrival.searchParams.get('abPreview'));
  if (hint) {
    previewState.mode = hint[1];
    arrivalModel = hint[2];
  }
  arrival.searchParams.delete('abPreview');
  history.replaceState(null, '', arrival);
}
let modelSignature = '';
let avatarState = 'default';
let generation = 0;
const hostDrafts = new Map();
const freshDraft = () => ({ recipe, hasSavedFile: false, undo: [], redo: [], dirty: false });
let draft = freshDraft();
let selectedTarget = 'antigravity';
let pendingUndoBase = null;
let pendingControl = null;
const MAX_UPLOAD_IMAGE_BYTES = 6 * 1024 * 1024;
const TARGET_KEY = 'agent-bubbles.studio.target';
const HISTORY_KEY = 'agent-bubbles.studio.history';
const HOST_NAMES = { antigravity: 'Antigravity', codex: 'Codex Desktop', dsh: 'DSH Harness' };
let studioInfo = {
  cliPath: 'bin/cli.mjs',
  savedRecipePath: null,
  savedRecipePaths: {},
  savedRecipes: {},
  installedApps: null,
  backups: [],
};
if (isOnlineStudio) {
  const platform = navigator.userAgentData?.platform || navigator.platform;
  studioInfo.platform = /mac/i.test(platform) ? 'darwin' : /win/i.test(platform) ? 'win32' : 'linux';
}
let themeHistory = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(item => item?.recipe).slice(0, MAX_THEME_PACK_ITEMS) : [];
  } catch { return []; }
})();
function persistHistory() {
  for (;;) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(themeHistory));
      return;
    } catch (error) {
      if (error.name !== 'QuotaExceededError' || !themeHistory.length) return;
      // Keep a large wallpaper in the host file if it would crowd out the history.
      const oversized = themeHistory.findLastIndex(item => item.recipe.backdrop?.wallpaper?.startsWith('data:')
        && item.recipe.backdrop.wallpaper.length > 512 * 1024);
      themeHistory.splice(oversized, 1); // -1 trims the oldest entry.
    }
  }
}
if (themeHistory.some(item => !/^[0-9a-f]{8}$/.test(item.sig))) {
  for (const item of themeHistory) item.sig = recipeSignature(item.recipe);
  persistHistory();
}
function recordThemeHistory(target, savedRecipe) {
  const sig = recipeSignature(savedRecipe);
  const now = new Date();
  const stamp = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const name = `${hostLabel(target)} · ${stamp}`;
  themeHistory = [
    { id: String(Date.now()), target, name, savedAt: now.toISOString(), sig, recipe: structuredClone(savedRecipe) },
    ...themeHistory.filter(item => item.sig !== sig || !sameValues(item.recipe, savedRecipe)),
  ].slice(0, MAX_THEME_PACK_ITEMS);
  persistHistory();
}
function collectMyThemeEntries() {
  const entries = [];
  const target = activeTarget();
  const hostSaved = studioInfo.savedRecipes?.[target];
  const normalizedHost = hostSaved && normalizeRecipe(hostSaved, { strict: false });
  if (normalizedHost) {
    entries.push({
      id: `host-${target}`,
      name: dict().currentHostTheme(hostLabel(target)),
      savedAt: new Date().toISOString(),
      recipe: normalizedHost,
    });
  }
  for (const entry of themeHistory) {
    if (!entry?.recipe) continue;
    if (normalizedHost && sameValues(normalizedHost, entry.recipe)) continue;
    entries.push({
      id: entry.id,
      name: entry.name,
      savedAt: entry.savedAt,
      recipe: entry.recipe,
    });
  }
  return entries;
}
function swatchNodeFor(id, fallbackPreset = id) {
  const palette = swatchColors(id, fallbackPreset);
  const swatch = el('span', undefined, 'swatch');
  swatch.setAttribute('aria-hidden', 'true');
  for (const [i, prop] of ['--ground', '--swatch', '--edge', '--reply'].entries()) swatch.style.setProperty(prop, palette[i]);
  if (fallbackPreset === 'pixel-retro' || fallbackPreset === 'cyber-neon') swatch.style.setProperty('--curve', '0');
  if (fallbackPreset === 'paper-journal') swatch.style.setProperty('--stroke', 'dashed');
  return swatch;
}
function renderMyThemes() {
  const strip = $('my-theme-strip');
  if (!strip) return;
  const target = activeTarget();
  const items = [];
  const hostSaved = studioInfo.savedRecipes?.[target];
  const normalized = hostSaved && normalizeRecipe(hostSaved, { strict: false });
  if (normalized) {
    const card = button('', () => loadSavedForTarget(target));
    card.className = 'my-theme-card';
    card.setAttribute('aria-pressed', String(sameValues(recipe, normalized)));
    const meta = el('span');
    meta.append(
      el('b', dict().currentHostTheme(hostLabel(target))),
      el('small', dict().savedThemeSub(human(normalized.basePreset), normalized.surface.opacity, human(normalized.typingFx.effect)))
    );
    card.append(swatchNodeFor(normalized.basePreset), meta);
    items.push(card);
  }
  for (const entry of themeHistory) {
    if (sameValues(normalized, entry.recipe)) continue;
    const wrap = el('span', undefined, 'my-theme-item');
    const norm = normalizeRecipe(entry.recipe, { strict: false });
    const card = button('', () => {
      commit({ recipe: norm });
      notify(dict().loadedHistoryTheme(entry.name));
    });
    card.className = 'my-theme-card';
    card.setAttribute('aria-pressed', String(sameValues(recipe, norm)));
    const meta = el('span');
    meta.append(
      el('b', entry.name),
      el('small', dict().savedThemeSub(human(norm.basePreset), norm.surface.opacity, human(norm.typingFx.effect)))
    );
    card.append(swatchNodeFor(norm.basePreset), meta);
    const del = button('×', () => {
      themeHistory = themeHistory.filter(item => item.id !== entry.id);
      persistHistory();
      renderMyThemes();
    });
    del.className = 'my-theme-del';
    del.title = dict().deleteSavedTitle;
    del.setAttribute('aria-label', dict().deleteSavedTitle);
    wrap.append(card, del);
    items.push(wrap);
  }
  if (!items.length) {
    strip.replaceChildren(el('span', isOnlineStudio ? dict().myThemesEmptyOnline : dict().myThemesEmpty, 'my-theme-empty'));
  } else {
    strip.replaceChildren(...items);
  }
  const exportBtn = $('export-pack');
  if (exportBtn) {
    const hasExportable = items.length > 0;
    exportBtn.disabled = !hasExportable;
    exportBtn.title = hasExportable ? dict().exportPackTitle : dict().exportPackEmptyTitle;
  }
  const importBtn = $('import-pack');
  if (importBtn) importBtn.title = dict().importPackTitle;
}
const fileRequests = new Map();
const svgCache = new Map();

function activeTarget() {
  return selectedTarget;
}
function hostLabel(target = activeTarget()) {
  return HOST_NAMES[target] || target;
}
function syncTargetSelectors(target) {
  selectedTarget = target;
  if ($('target-host')) $('target-host').value = target;
  if ($('target-host-top')) $('target-host-top').value = target;
  try { localStorage.setItem(TARGET_KEY, target); } catch {}
}
function loadSavedForTarget(target, recordEdit = true) {
  const saved = studioInfo.savedRecipes?.[target];
  if (!saved) return false;
  const normalized = normalizeRecipe(saved, { strict: false });
  if (normalized.persona !== 'auto') previewState.persona = editingModel = normalized.persona;
  if (recordEdit) {
    commit({ recipe: normalized });
  } else {
    applyPatch({ recipe: normalized });
    draft.hasSavedFile = true;
    draft.dirty = false;
    refresh();
  }
  notify(dict().loadedSavedHost(hostLabel(target)));
  return true;
}

function applyPatch(patch) {
  endCompare();
  const origin = recipeOrigins.get(patch.recipe || recipe);
  engine.applyRecipe(patch);
  recipe = draft.recipe = engine.getRecipe();
  if (origin) recipeOrigins.set(recipe, origin);
  if ($('share-url') || $('ai-undo')) notify('');
}

function pushSnapshot(stack, snapshot) {
  stack.push(snapshot);
  if (stack.length > 40) stack.shift();
}

function rememberEdit(before) {
  if (sameValues(before, recipe)) return;
  pushSnapshot(draft.undo, before);
  draft.redo.length = 0;
}

function updateHistoryButtons() {
  const changed = pendingUndoBase !== null && !sameValues(pendingUndoBase, recipe);
  $('undo-recipe').disabled = !changed && !draft.undo.length;
  compareButton.disabled = $('undo-recipe').disabled;
  $('redo-recipe').disabled = changed || !draft.redo.length;
}

// Only the preview engine borrows the previous snapshot. Exports, editor controls
// and the host's undo/redo stacks continue to point at the current draft.
const compareButton = $('compare-before');
let comparing = false;
function startCompare() {
  if (comparing || compareButton.disabled) return;
  flushGesture();
  const previous = draft.undo.at(-1);
  if (!previous) return;
  comparing = true;
  compareButton.setAttribute('aria-pressed', 'true');
  $('preview').dataset.comparing = '';
  engine.refresh(previewState, { recipe: previous });
  syncSample(previous);
  dualPreview?.sync({ overrideRecipe: previous, comparing: true });
  visionSim?.sync(previous);
}
function endCompare() {
  if (!comparing) return;
  comparing = false;
  compareButton.setAttribute('aria-pressed', 'false');
  delete $('preview').dataset.comparing;
  engine.refresh(previewState, { recipe });
  syncSample(recipe);
  dualPreview?.sync({ overrideRecipe: null, comparing: false });
  visionSim?.sync();
}
compareButton.addEventListener('pointerdown', event => {
  if (event.button !== 0 || comparing) return;
  if (event.isTrusted) compareButton.setPointerCapture(event.pointerId);
  startCompare();
});
compareButton.addEventListener('keydown', event => {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  event.preventDefault();
  if (!event.repeat) startCompare();
});
compareButton.addEventListener('keyup', event => {
  if (event.key === ' ' || event.key === 'Enter') endCompare();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
  compareButton.addEventListener(type, endCompare);
}
window.addEventListener('blur', endCompare);
document.addEventListener('visibilitychange', endCompare);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && comparing) {
    event.preventDefault();
    endCompare();
  }
});

function flushGesture() {
  if (pendingUndoBase === null) return;
  rememberEdit(pendingUndoBase);
  pendingUndoBase = pendingControl = null;
  updateHistoryButtons();
}

function updateSavedState(state, saved) {
  state.hasSavedFile = sameValues(state.recipe, saved);
  state.dirty = !state.hasSavedFile;
}

function commit(patch, control = null) {
  if (control !== pendingControl) flushGesture();
  if (control && pendingUndoBase === null) {
    pendingUndoBase = recipe;
    pendingControl = control;
  }
  const before = recipe;
  applyPatch(patch);
  draft.userEdited = true;
  if (!control) rememberEdit(before);
  updateSavedState(draft, studioInfo.savedRecipes[activeTarget()]);
  refresh();
}

function moveHistory(redo) {
  flushGesture();
  const from = redo ? draft.redo : draft.undo;
  if (!from.length) return;
  generation++;
  pushSnapshot(redo ? draft.undo : draft.redo, recipe);
  applyPatch({ recipe: from.pop() });
  updateSavedState(draft, studioInfo.savedRecipes[activeTarget()]);
  refresh();
}
$('undo-recipe').addEventListener('click', () => moveHistory(false));
$('redo-recipe').addEventListener('click', () => moveHistory(true));
document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented || event.isComposing) return;
  if (document.querySelector('dialog[open]')) return;
  if (document.activeElement?.closest('#message, textarea, input[type=text], input:not([type]), [contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && !(key === 'y' && event.ctrlKey && !event.shiftKey)) return;
  event.preventDefault();
  moveHistory(key === 'y' || event.shiftKey);
});

function pickPreset(id) {
  generation++;
  commit({ recipe: studioPreset(id) });
  notify('');
}

const strip = $('featured-strip');
// Keep attribution with in-memory snapshots only. Neither an imported JSON file
// nor a share link can supply an arbitrary URL or submit the user's recipe.
const recipeOrigins = new WeakMap();
const submission = $('submit-theme');
const submissionURL = submission.href;
$('theme-count').textContent = THEME_PAGES.length;
function scrollThemes(direction) {
  strip.scrollBy({ left: direction * strip.clientWidth * .8,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
$('themes-prev').onclick = () => scrollThemes(-1);
$('themes-next').onclick = () => scrollThemes(1);
function refreshArrows() {
  $('themes-prev').disabled = strip.scrollLeft <= 1;
  $('themes-next').disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
}
strip.addEventListener('scroll', refreshArrows);
new ResizeObserver(refreshArrows).observe(strip);

// A shared recipe can select a card far beyond the initial viewport. Only move
// the horizontal strip, leaving the page and the user's editing position intact.
function markThemeCard(card, active) {
  if (card.getAttribute('aria-pressed') === String(active)) return;
  card.setAttribute('aria-pressed', String(active));
  if (!active) return;
  requestAnimationFrame(() => {
    if (card.getAttribute('aria-pressed') !== 'true') return;
    const bounds = strip.getBoundingClientRect();
    const item = card.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) strip.scrollLeft += item.left - bounds.left - 4;
  });
}

// Load the small catalog once so imported and saved mixes can also be highlighted.
const themeCards = THEME_PAGES.map(mix => {
  const name = el('b');
  const tag = el('small');
  const meta = el('span');
  meta.append(name, tag);
  async function selectTheme() {
    const ticket = ++generation;
    const previous = recipe;
    draft.userEdited = true;
    try {
      const selected = item.recipe ?? await fetchRecipe();
      if (generation !== ticket || recipe !== previous) return;
      previewState.mode = mix.previewMode;
      previewState.persona = editingModel = mix.previewPersona;
      commit({ recipe: selected });
      notify('');
    } catch (error) {
      if (generation === ticket) notify(dict().importFailed(error.message), 'warning');
    }
  }
  const card = button('', selectTheme);
  card.className = 'my-theme-card';
  card.dataset.featured = mix.id;
  card.append(meta);
  $('featured-strip').append(card);
  const item = { mix, name, tag, card, recipe: null, select: selectTheme };
  async function fetchRecipe() {
    const loaded = await loadThemePage(mix);
    recipeOrigins.set(loaded, mix.slug);
    if (!item.recipe) card.prepend(swatchNodeFor(mix.id, loaded.basePreset));
    item.recipe = loaded;
    markThemeCard(card, sameValues(recipe, loaded));
    return loaded;
  }
  fetchRecipe().catch(() => {}); // A click retries an unavailable file.
  return item;
});

function control(parent, labelKey, path, type, spec = {}) {
  const row = el('label', undefined, 'control' + (type === 'range' ? ' range' : ''));
  const node = el(type === 'select' ? 'select' : 'input');
  node.id = path.replaceAll('.', '-');
  const output = el('output');
  const labelEl = el('span', dict().labels[labelKey] || labelKey);
  row.append(labelEl);
  if (type === 'select') fillSelect(node, spec.options || []);
  else node.type = type;
  if (type === 'range') {
    Object.assign(node, { min: spec.min ?? 0, max: spec.max ?? 1, step: spec.step ?? .01 });
    output.htmlFor = node.id;
    row.append(output);
  }
  row.append(node);
  parent.append(row);
  const continuous = type === 'range' || type === 'color';
  node.addEventListener(continuous ? 'input' : 'change', () => {
    const value = type === 'range' ? Number(node.value) : type === 'checkbox' ? node.checked : node.value;
    commit(spec.patch ? spec.patch(value) : patchAt(path, value), continuous ? node : null);
  });
  if (continuous) {
    for (const event of ['change', 'pointerup', 'blur']) node.addEventListener(event, () => {
      if (node === pendingControl) flushGesture();
    });
  }
  controls.push({ path, type, node, row, output, labelEl, labelKey, ...spec });
  return node;
}
const select = (parent, name, path, options, spec) => control(parent, name, path, 'select', { options, ...spec });
const range = (parent, name, path, spec) => control(parent, name, path, 'range', spec);
const percent = value => Math.round(value * 100) + '%';
const px = value => value + ' px';
const formatScale = value => Number(value).toFixed(2) + '×';
const surface = panel('surface');
select(surface, 'shape', 'surface.shape', REGISTRY.surfaces.shape);
select(surface, 'border', 'surface.border', REGISTRY.surfaces.border);
select(surface, 'palette', 'surface.palette', REGISTRY.surfaces.palette);
select(surface, 'colorSource', 'surface.colorSource', REGISTRY.surfaces.colorSource);
control(surface, 'customColor', 'surface.accent', 'color', { visible: r => r.surface.colorSource === 'custom' });
range(surface, 'surfaceOpacity', 'surface.opacity', { format: percent });
range(surface, 'glassBlur', 'surface.blur', { max: 24, step: 1, format: px });
range(surface, 'borderOpacity', 'surface.borderOpacity', { format: percent });

const overrides = nested(surface, 'overrides');
for (const role of ['user', 'assistant']) {
  const fields = el('fieldset', undefined, 'role-group');
  const legend = el('legend', human(role));
  roleLegends.push({ role, legend });
  fields.append(legend);
  overrides.append(fields);
  select(fields, 'colorSource', 'surface.' + role + '.colorSource', ['inherit', ...REGISTRY.surfaces.colorSource], {
    get: r => r.surface[role].colorSource ?? 'inherit',
    patch: value => ({ surface: { [role]: { colorSource: value === 'inherit' ? null : value,
      accent: value === 'custom' ? recipe.surface[role].accent ?? recipe.surface.accent : null } } }),
  });
  control(fields, 'customColor', 'surface.' + role + '.accent', 'color', {
    get: r => r.surface[role].accent ?? r.surface.accent,
    visible: r => r.surface[role].colorSource === 'custom',
  });
  for (const [field, labelKey, format] of [['opacity', 'overrideOpacity', percent], ['blur', 'overrideBlur', px]]) {
    const path = 'surface.' + role + '.' + field;
    const applied = r => r.surface[role]?.[field] != null;
    control(fields, labelKey, path + 'Enabled', 'checkbox', {
      get: applied, patch: enabled => patchAt(path, enabled ? recipe.surface[field] : null),
    });
    range(fields, field, path, {
      visible: applied, format, ...(field === 'blur' ? { max: 24, step: 1 } : {}),
    });
  }
}

const composerPanel = panel('composer');
control(composerPanel, 'styleComposer', 'composerEnabled', 'checkbox', {
  get: r => r.policy.scope !== 'bubbles-only',
  patch: enabled => ({ policy: { scope: enabled ? 'bubbles+composer' : 'bubbles-only' } }),
});
select(composerPanel, 'shape', 'surface.composer.shape', ['inherit', ...REGISTRY.surfaces.shape], {
  get: r => r.surface.composer.shape ?? 'inherit',
  patch: value => ({ surface: { composer: { shape: value === 'inherit' ? null : value } } }),
});
select(composerPanel, 'border', 'surface.composer.border', ['inherit', ...REGISTRY.surfaces.border], {
  get: r => r.surface.composer.border ?? 'inherit',
  patch: value => ({ surface: { composer: { border: value === 'inherit' ? null : value } } }),
});
select(composerPanel, 'palette', 'surface.composer.palette', ['inherit', ...REGISTRY.surfaces.palette], {
  get: r => r.surface.composer.palette ?? 'inherit',
  patch: value => ({ surface: { composer: { palette: value === 'inherit' ? null : value } } }),
});
select(composerPanel, 'colorSource', 'surface.composer.colorSource', ['inherit', ...REGISTRY.surfaces.colorSource], {
  get: r => r.surface.composer.colorSource ?? 'inherit',
  patch: value => ({ surface: { composer: { colorSource: value === 'inherit' ? null : value,
    accent: value === 'custom' ? recipe.surface.composer.accent ?? recipe.surface.accent : null } } }),
});
control(composerPanel, 'customColor', 'surface.composer.accent', 'color', {
  get: r => r.surface.composer.accent ?? r.surface.accent,
  visible: r => r.surface.composer.colorSource === 'custom',
});
range(composerPanel, 'opacity', 'surface.composer.opacity', {
  get: r => r.surface.composer.opacity ?? r.surface.opacity,
  format: percent,
});
range(composerPanel, 'blur', 'surface.composer.blur', {
  get: r => r.surface.composer.blur ?? r.surface.blur,
  max: 24, step: 1, format: px,
});
range(composerPanel, 'borderOpacity', 'surface.composer.borderOpacity', {
  get: r => r.surface.composer.borderOpacity ?? r.surface.borderOpacity,
  format: percent,
});
range(composerPanel, 'focusGlow', 'surface.composer.focusGlow', {
  get: r => r.surface.composer.focusGlow ?? 0.25,
  format: percent,
});
control(composerPanel, 'overrideRadius', 'surface.composer.radiusEnabled', 'checkbox', {
  get: r => r.surface.composer.radius != null,
  patch: enabled => ({ surface: { composer: { radius: enabled ? 18 : null } } }),
});
range(composerPanel, 'radius', 'surface.composer.radius', {
  visible: r => r.surface.composer.radius != null,
  min: 0, max: 36, step: 1, format: px,
});
control(composerPanel, 'overrideMinHeight', 'surface.composer.minHeightEnabled', 'checkbox', {
  get: r => r.surface.composer.minHeight != null,
  patch: enabled => ({ surface: { composer: { minHeight: enabled ? 72 : null } } }),
});
range(composerPanel, 'minHeight', 'surface.composer.minHeight', {
  visible: r => r.surface.composer.minHeight != null,
  min: 40, max: 180, step: 1, format: px,
});
select(composerPanel, 'composerTop', 'ornaments.composerTop', REGISTRY.ornaments.composerTop);
select(composerPanel, 'composerPlacement', 'mascot.composerPlacement', REGISTRY.mascot.composerPlacement);
const resetComposerBtn = button(dict().labels.resetComposer, () => {
  commit({ surface: { composer: { shape: null, border: null, palette: null, colorSource: null, accent: null,
    opacity: null, blur: null, borderOpacity: null, radius: null, minHeight: null, focusGlow: null } } });
});
composerPanel.append(resetComposerBtn);

const backdrop = panel('backdrop');
select(backdrop, 'particles', 'backdrop.effect', REGISTRY.backdrops, {
  patch: effect => ({ backdrop: { effect, forceEffect: effect !== 'none' } }),
});
range(backdrop, 'intensity', 'backdrop.intensity', { format: percent });
select(backdrop, 'ambientLayer', 'backdrop.ambient', REGISTRY.ambient);
const wallpaperShown = r => r.backdrop.ambient === 'wallpaper';
const imageTypes = ['image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
const wallpaperTypes = [...imageTypes, 'image/jpeg', 'image/avif'];
function acceptDrop(node, action) {
  node.addEventListener('dragover', event => { event.preventDefault(); node.classList.add('over'); });
  node.addEventListener('dragleave', () => node.classList.remove('over'));
  node.addEventListener('drop', event => {
    event.preventDefault();
    node.classList.remove('over');
    if (event.dataTransfer.files[0]) action(event.dataTransfer.files[0]);
  });
}
function upload(parent, caption, action, allowed) {
  const label = el('label', caption, 'drop');
  const input = el('input', undefined, 'sr');
  input.type = 'file';
  input.accept = allowed.join(',');
  input.addEventListener('change', () => {
    if (input.files[0]) action(input.files[0]);
    input.value = '';
  });
  acceptDrop(label, action);
  label.append(input);
  parent.append(label);
  return label;
}
async function readImage(file, key, allowed, onload) {
  const ticket = Symbol();
  const started = generation;
  fileRequests.set(key, ticket);
  try {
    if (file.size > MAX_UPLOAD_IMAGE_BYTES) throw new Error(dict().oversizedImage((file.size / 1024 ** 2).toFixed(2)));
    if (!allowed.includes(file.type)) throw new Error(dict().unsupportedFormat);
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error(dict().fileReadError));
      reader.readAsDataURL(file);
    });
    const image = new Image();
    image.src = data;
    await image.decode();
    if (started !== generation || fileRequests.get(key) !== ticket) return;
    onload(data);
    notify(dict().loadedFile(file.name));
  } catch (error) {
    if (started === generation && fileRequests.get(key) === ticket) notify(dict().uploadFailed(error.message), 'warning');
  } finally {
    if (fileRequests.get(key) === ticket) fileRequests.delete(key);
  }
}
const wallpaper = upload(backdrop, '', file => {
  readImage(file, 'wallpaper', wallpaperTypes, data => commit({ backdrop: { ambient: 'wallpaper', wallpaper: data } }));
}, wallpaperTypes);
const wallpaperCaption = el('span', dict().labels.chooseWallpaper);
wallpaper.append(wallpaperCaption);
range(backdrop, 'wallpaperDim', 'backdrop.dim', { max: .9, format: percent, visible: wallpaperShown });
range(backdrop, 'wallpaperBlur', 'backdrop.blur', { max: 24, step: 1, format: px, visible: wallpaperShown });
control(backdrop, 'respectHostSnow', 'backdrop.respectHostNative', 'checkbox');

const typing = panel('typing');
select(typing, 'effect', 'typingFx.effect', REGISTRY.typingFx);
select(typing, 'anchor', 'typingFx.anchor', REGISTRY.anchors);
range(typing, 'intensity', 'typingFx.intensity', { format: percent });
select(typing, 'fxPalette', 'typingFx.palette', REGISTRY.palettes);
control(typing, 'customFxColor', 'typingFx.accent', 'color', { visible: r => r.typingFx.palette === 'custom' });

const ornaments = panel('ornaments');
for (const id of ['tail', 'innerFx', 'cornerCharm', 'composerTop']) {
  select(ornaments, id, 'ornaments.' + id, REGISTRY.ornaments[id]);
}

const mascot = panel('mascot');
control(mascot, 'showMascots', 'mascot.enabled', 'checkbox');
select(mascot, 'binding', 'mascot.bindMode', REGISTRY.mascot.bindMode);
const singleChoice = select(mascot, 'singleMascot', 'mascot.singlePersona', [], { visible: r => r.mascot.bindMode === 'single' });
select(mascot, 'characterPack', 'mascot.assetPack', REGISTRY.mascot.assetPack);
select(mascot, 'assistantPlacement', 'mascot.assistantPlacement', REGISTRY.mascot.assistantPlacement);
select(mascot, 'composerPlacement', 'mascot.composerPlacement', REGISTRY.mascot.composerPlacement);
range(mascot, 'mascotScale', 'mascot.scale', { min: .6, max: 1.5, step: .05, format: formatScale });
select(mascot, 'nameplate', 'mascot.nameplate', REGISTRY.mascot.nameplate);
select(mascot, 'motion', 'mascot.motion', REGISTRY.mascot.motion);

const modelGrid = el('div', undefined, 'model-grid');
modelGrid.setAttribute('role', 'group');
modelGrid.setAttribute('aria-label', 'Model portraits');
mascot.append(modelGrid);
const slotLabel = el('label', undefined, 'asset-state');
const slotLabelText = el('span', dict().labels.portraitSlot);
const slotSelect = el('select');
fillSelect(slotSelect, [['default', dict().options.allStates], ...states]);
slotSelect.addEventListener('change', () => { avatarState = slotSelect.value; refresh(); });
slotLabel.append(slotLabelText, slotSelect);
mascot.append(slotLabel);
function modelList() {
  const ids = new Set([...BUILTIN_MODEL_BINDINGS, ...recipe.mascot.modelBindings].map(m => m.id));
  return [...ids].map(id => matchModel(id, recipe.mascot.modelBindings));
}
function uploadAvatar(file, id = editingModel) {
  const state = avatarState;
  readImage(file, id + '/' + state, imageTypes, source => {
    commit({ mascot: { customAvatars: { [id]: { [state]: source } } } });
  });
}
const avatarDrop = upload(mascot, '', file => uploadAvatar(file), imageTypes);
const dropCaption = el('span');
avatarDrop.append(dropCaption);
const resetImage = button(dict().labels.resetPortraitSlot, () => {
  fileRequests.delete(editingModel + '/' + avatarState);
  const { customAvatars, modelBindings } = structuredClone(recipe.mascot);
  if (customAvatars[editingModel]) {
    delete customAvatars[editingModel][avatarState];
    if (!Object.keys(customAvatars[editingModel]).length) delete customAvatars[editingModel];
  }
  const binding = modelBindings.find(m => m.id === editingModel);
  if (binding?.avatars) delete binding.avatars[avatarState];
  commit({ customAvatars, mascot: { modelBindings } });
  notify(dict().portraitRestored);
});
mascot.append(resetImage);
const ruleFields = nested(mascot, 'addModelRule');
const ruleForm = el('form', undefined, 'nested-fields');
ruleFields.append(ruleForm);
function formField(labelKey, node) {
  const row = el('label', undefined, 'control');
  const span = el('span', dict().labels[labelKey]);
  formLabels.push({ key: labelKey, span });
  row.append(span, node);
  ruleForm.append(row);
  return node;
}
const ruleTemplate = formField('startFrom', el('select'));
fillSelect(ruleTemplate, [['', dict().options.customModel], ...EXTRA_MODEL_BINDINGS.map(m => [m.id, m.name])]);
const ruleId = formField('modelId', el('input'));
ruleId.placeholder = dict().labels.modelIdPlaceholder;
const ruleName = formField('displayName', el('input'));
const ruleMatch = formField('keywordsOrRegex', el('textarea'));
ruleMatch.placeholder = dict().labels.keywordsPlaceholder;
ruleMatch.rows = 2;
const ruleCharacter = formField('character', el('select'));
fillSelect(ruleCharacter, [...BUILTIN_MODEL_BINDINGS, ...EXTRA_MODEL_BINDINGS].map(m => [m.character, m.name]));
const ruleAccent = formField('lightAccent', el('input'));
const ruleDark = formField('darkAccent', el('input'));
ruleAccent.type = ruleDark.type = 'color';
ruleAccent.value = '#7764cf';
ruleDark.value = '#b9a9ff';
ruleTemplate.addEventListener('change', () => {
  const rule = EXTRA_MODEL_BINDINGS.find(m => m.id === ruleTemplate.value);
  ruleId.value = rule?.id ?? '';
  ruleName.value = rule?.name ?? '';
  ruleMatch.value = rule?.match.join('\n') ?? '';
  ruleCharacter.value = rule?.character || 'gemini';
  ruleAccent.value = rule?.accent || '#7764cf';
  ruleDark.value = rule?.accentDark || '#b9a9ff';
});
const add = el('button', dict().labels.addModelRuleBtn);
add.type = 'submit';
ruleForm.append(add);
const ruleError = el('p', '', 'rule-error');
ruleError.setAttribute('role', 'status');
ruleForm.append(ruleError);
ruleForm.addEventListener('submit', event => {
  event.preventDefault();
  const id = ruleId.value.trim();
  try {
    if (!validModelId(id)) throw new Error(dict().invalidModelId);
    if (modelList().some(m => m.id.toLowerCase() === id.toLowerCase())) throw new Error(dict().duplicateModelId);
    const match = ruleMatch.value.split('\n').map(value => value.trim()).filter(Boolean);
    match.forEach(modelPattern);
    const rule = { id, name: ruleName.value.trim() || id, character: ruleCharacter.value,
      match: match.length ? match : [id], accent: ruleAccent.value, accentDark: ruleDark.value };
    previewState.persona = editingModel = id;
    commit({ mascot: { modelBindings: [...recipe.mascot.modelBindings, rule] } });
    ruleError.textContent = dict().addedModel(rule.name);
  } catch (error) { ruleError.textContent = error.message; }
});
function imageFor(model) {
  const state = avatarState === 'default' ? 'idle' : avatarState;
  const source = resolveAvatarAsset(model.id, state, recipe.mascot.customAvatars)
    || resolveAvatarAsset(model.id, state, { [model.id]: model.avatars })
    || (recipe.mascot.assetPack === 'builtin-chibi' && resolveAvatarAsset(model.character, state, builtinAvatars));
  if (source) return source;
  const key = model.character + '/' + state;
  if (!svgCache.has(key)) svgCache.set(key, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderChibiSvg(model.character, state)));
  return svgCache.get(key);
}
function syncModels() {
  const models = modelList();
  const choices = models.map(m => [m.id, m.name]);
  const signature = JSON.stringify(choices);
  if (modelSignature !== signature) {
    modelSignature = signature;
    fillSelect($('active-model'), choices);
    fillSelect(singleChoice, choices);
    modelGrid.replaceChildren(...models.map(m => {
      const choice = button('', () => {
        previewState.persona = editingModel = m.id;
        refresh();
      });
      choice.className = 'model-choice';
      choice.dataset.model = m.id;
      choice.title = dict().chooseOrDropTitle(m.name);
      choice.append(el('img'), el('span', m.name));
      choice.firstChild.alt = '';
      acceptDrop(choice, file => uploadAvatar(file, m.id));
      return choice;
    }));
  }
  const active = models.find(m => m.id === editingModel) || models[0];
  editingModel = active.id;
  dropCaption.textContent = dict().dropPortrait(active.name);
  resetImage.disabled = !fileRequests.has(editingModel + '/' + avatarState)
    && !recipe.mascot.customAvatars[editingModel]?.[avatarState] && !active.avatars?.[avatarState];
  if (!models.some(m => m.id === previewState.persona)) previewState.persona = editingModel;
  $('active-model').value = previewState.persona;
  for (const [index, choice] of [...modelGrid.children].entries()) {
    choice.setAttribute('aria-pressed', String(models[index].id === editingModel));
    const src = imageFor(models[index]);
    if (choice.firstChild.getAttribute('src') !== src) choice.firstChild.src = src;
  }
}

const policy = panel('policy');
select(policy, 'styleScope', 'policy.scope', REGISTRY.scopes);
select(policy, 'statusSignal', 'policy.statusSignal', REGISTRY.statusSignals);
select(policy, 'assistantRestraint', 'policy.assistantRestraint', REGISTRY.restraints);
control(policy, 'oneMascotPerTurn', 'policy.dedupeTurnMascot', 'checkbox');
control(policy, 'quietOnDialogs', 'policy.quietOnDialog', 'checkbox');
select(policy, 'colorMode', 'mode', ['auto', 'light', 'dark']);
select(policy, 'liveStatus', 'status', ['auto', ...states]);

function applyLocale() {
  const t = dict();
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t.pageTitle;
  for (const radio of document.querySelectorAll('[name=lang]')) radio.checked = radio.value === lang;
  for (const node of document.querySelectorAll('[data-i18n]')) {
    const key = node.dataset.i18n;
    if (typeof t[key] === 'string') node.textContent = t[key];
  }
  for (const { mix, name, tag } of themeCards) {
    name.textContent = lang === 'zh' ? mix.titleZh : mix.title;
    tag.textContent = mix.host ? hostLabel(mix.host) : human(mix.previewMode) + ' · ' + matchModel(mix.previewPersona, EXTRA_MODEL_BINDINGS).name;
  }
  $('themes-prev').setAttribute('aria-label', lang === 'zh' ? '上一组主题' : 'Previous themes');
  $('themes-next').setAttribute('aria-label', lang === 'zh' ? '下一组主题' : 'More themes');
  requestAnimationFrame(refreshArrows);
  $('refresh-host-status').setAttribute('aria-label', t.refreshHost);
  $('refresh-host-status').title = t.refreshHost;
  fillSelect($('preview-status'), states);
  compareButton.title = dict().compareHint;
  $('chat').dataset.comparisonLabel = dict().comparing;
  $('reset').title = t.resetTitle;
  for (const [id, label] of [['undo-recipe', t.undoRecipe], ['redo-recipe', t.redoRecipe]]) {
    $(id).title = label;
    $(id).setAttribute('aria-label', label);
  }
  if ($('ai-theme-open')) {
    $('ai-theme-open').textContent = lang === 'zh' ? 'AI 设计主题' : 'AI theme';
    $('ai-theme-open').title = lang === 'zh' ? '用自然语言让 AI 设计主题配方' : 'Design a theme recipe from a plain-language description';
  }
  if ($('ai-undo')) {
    $('ai-undo').textContent = lang === 'zh' ? '撤销刚应用的 AI 主题' : 'Undo AI theme';
  }
  if ($('open-harmony-lab')) $('open-harmony-lab').title = t.harmonyLabTitle;
  if ($('open-mixer')) $('open-mixer').title = t.mixAndDiffTitle;
  if ($('open-import-ide')) $('open-import-ide').title = t.importIdeTitle;
  if ($('surprise-remix')) $('surprise-remix').title = t.surpriseTitle;
  if ($('copy-readme-badge')) $('copy-readme-badge').title = t.copyReadmeBadgeTitle;
  if ($('copy-badge-code')) $('copy-badge-code').title = t.copyReadmeBadgeTitle;
  if ($('install-tabs')) $('install-tabs').setAttribute('aria-label', t.installTabsLabel);
  if ($('color-format-tabs')) $('color-format-tabs').setAttribute('aria-label', t.colorFormatsLabel);
  if (colorDialog?.open && colorExporter) renderPalette();
  $('message').dataset.placeholder = t.composerPlaceholder;
  for (const { id, titleEl, subEl } of panelRefs) {
    titleEl.textContent = t.panels[id][0];
    subEl.textContent = t.panels[id][1];
  }
  for (const { key, summaryEl } of nestedRefs) summaryEl.textContent = t.nested[key];
  for (const { role, legend } of roleLegends) legend.textContent = human(role);
  for (const field of controls) {
    if (field.labelEl) field.labelEl.textContent = t.labels[field.labelKey] || field.labelKey;
    if (field.type === 'select' && field.options?.length) fillSelect(field.node, field.options);
  }
  wallpaperCaption.textContent = t.labels.chooseWallpaper;
  slotLabelText.textContent = t.labels.portraitSlot;
  fillSelect(slotSelect, [['default', t.options.allStates], ...states]);
  slotSelect.value = avatarState;
  resetImage.textContent = t.labels.resetPortraitSlot;
  resetComposerBtn.textContent = t.labels.resetComposer;
  for (const { key, span } of formLabels) span.textContent = t.labels[key];
  fillSelect(ruleTemplate, [['', t.options.customModel], ...EXTRA_MODEL_BINDINGS.map(m => [m.id, m.name])]);
  ruleId.placeholder = t.labels.modelIdPlaceholder;
  ruleMatch.placeholder = t.labels.keywordsPlaceholder;
  add.textContent = t.labels.addModelRuleBtn;
  modelSignature = '';
  quickEdit?.setLang(lang);
  dualPreview?.setLang(lang);
  visionSim?.setLang(lang);
  commandPalette?.setLang(lang);
  shortcutsHelp?.setLang(lang);
  activeMixer?.setLang(lang);
  activeImportIde?.setLang(lang);
  harmonyLab?.setLang(lang);
  refresh();
}
for (const radio of document.querySelectorAll('[name=lang]')) {
  radio.addEventListener('change', () => {
    lang = radio.value === 'zh' ? 'zh' : 'en';
    try { localStorage.setItem(LANG_KEY, lang); } catch {}
    applyLocale();
    refreshHostStatus();
  });
}

function colorInput(value) {
  return value?.length === 4 ? '#' + [...value.slice(1)].map(c => c + c).join('') : value;
}
function hasInlineImage(value) {
  if (typeof value === 'string') return /^data:image\//i.test(value);
  return value && typeof value === 'object' && Object.values(value).some(hasInlineImage);
}
function syncSample(current, role = quickEdit.activeRole()) {
  const base = current.surface;
  // Keep displaying a reply override after the quick-edit panel closes.
  if (!role && (base.assistant.opacity != null || base.assistant.blur != null)) role = 'assistant';
  const local = base[role];
  $('sample-role').textContent = role ? role + ': { ' : '';
  $('sample-end').textContent = role ? ' }' : '';
  $('sample-opacity').textContent = String(local?.opacity ?? base.opacity);
  $('sample-blur').textContent = String(local?.blur ?? base.blur);
  $('sample-typing').textContent = "'" + current.typingFx.effect + "'";
  $('progress').textContent = dict().sampleProgress + ' · ' + human($('chat').dataset.abStatus);
}

function refresh() {
  endCompare();
  updateHistoryButtons();
  focusHudButton?.setAttribute('aria-pressed', String(!recipe.mascot.enabled && recipe.policy.statusSignal !== 'off'));
  const size = $('recipe-size');
  size.hidden = !hasInlineImage(recipe);
  size.textContent = size.hidden ? '' : '~' + Math.ceil(new Blob([JSON.stringify(recipe)]).size / 1024) + ' KB / 10 MB';
  const mode = previewState.mode;
  document.documentElement.dataset.uiMode = mode;
  for (const radio of document.querySelectorAll('[name=mode]')) radio.checked = radio.value === mode;
  const matchesBuiltin = sameValues(recipe, studioPreset(recipe.basePreset));
  let matchesTheme = false;
  for (const { card, recipe: loaded, mix } of themeCards) {
    const active = Boolean(loaded && sameValues(recipe, loaded));
    if (active) {
      matchesTheme = true;
      recipeOrigins.set(recipe, mix.slug);
    }
    markThemeCard(card, active);
  }
  $('custom').hidden = matchesBuiltin || matchesTheme;
  const origin = recipeOrigins.get(recipe);
  submission.href = origin ? submissionURL + '&sourceSlug=' + encodeURIComponent(origin) : submissionURL;
  renderMyThemes();
  if (recipe.policy.assistantRestraint === 'full') $('progress').dataset.abRole = 'assistant';
  else $('progress').removeAttribute('data-ab-role');
  syncModels();
  $('preview-status').value = previewState.status;
  engine.refresh(previewState);
  // Earlier turns keep their model. The live turn follows the effective preview state.
  syncSample(recipe);
  wallpaper.hidden = !wallpaperShown(recipe);
  for (const field of controls) {
    field.row.hidden = field.visible ? !field.visible(recipe) : false;
    if (field.row.hidden) continue;
    const value = field.get ? field.get(recipe) : at(recipe, field.path);
    if (field.type === 'checkbox') field.node.checked = value;
    else {
      if (field.type === 'range' && Number(value) > Number(field.node.max)) field.node.max = value;
      field.node.value = field.type === 'color' ? colorInput(value) : value;
      if (field.format) field.output.value = field.format(value);
    }
  }
  quickEdit?.sync();
  updateContrastBadge();
  dualPreview?.sync();
  visionSim?.sync();
  refreshCommands();
  if ($('embed-code')) $('embed-code').textContent = buildWebEmbedSnippet(recipe, { lang });
  if ($('panel-badge') && !$('panel-badge').hidden) refreshReadmeBadge();
  else syncBadgePreviewPill();
  if ($('recipe-source').open) $('json').textContent = JSON.stringify(recipe, null, 2);
}
const customPorts = new Map();
const targetPort = () => customPorts.get(activeTarget()) || undefined;
const validPort = port => !port || (/^\d+$/.test(port) && +port >= 1 && +port <= 65535);
let probeRequest = 0;

async function refreshHostStatus() {
  if (isOnlineStudio) return;
  const request = ++probeRequest;
  const target = activeTarget();
  const port = targetPort();
  const badge = $('host-status');
  badge.title = '';
  if (!validPort(port)) {
    badge.textContent = dict().invalidPort;
    return;
  }
  badge.textContent = dict().checking;
  try {
    const query = new URLSearchParams({ target });
    if (port) query.set('port', port);
    const response = await fetch('/api/host-status?' + query);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (request !== probeRequest) return;
    const cdp = data.cdp || data;
    const status = cdp.status === 'ready' ? dict().ready(cdp.windowCount) : dict()[cdp.status];
    badge.textContent = [data.codexThemeInstalled && dict().themeInstalled, status, cdp.port].filter(Boolean).join(' · ');
    badge.title = cdp.error || '';
  } catch (error) {
    if (request === probeRequest) {
      badge.textContent = dict().probeUnavailable;
      badge.title = error.message;
    }
  }
}
$('refresh-host-status').addEventListener('click', refreshHostStatus);
function changePort() {
  customPorts.set(activeTarget(), $('target-port').value);
  refreshCommands();
  refreshHostStatus();
}
$('target-port').addEventListener('input', changePort);
$('target-port').addEventListener('change', () => {
  if ($('target-port').value !== (targetPort() || '')) changePort();
});
function refreshCommands() {
  const target = activeTarget();
  const antigravity = target === 'antigravity';
  const savedRecipePath = studioInfo.savedRecipePaths[target] || (antigravity && studioInfo.savedRecipePath);
  const port = targetPort();
  $('target-port').parentElement.hidden = antigravity;
  $('target-port').placeholder = String(getHost(target).defaultPort ?? '');
  $('target-port').value = port || '';
  const { command, needsRecipeFile, launchCommand, standaloneCommand } = validPort(port)
    ? commandFor(recipe, { ...studioInfo, savedRecipePath, hasSavedFile: draft.hasSavedFile }, target, { port })
    : { command: '', launchCommand: '', standaloneCommand: '' };
  for (const button of document.querySelectorAll('[data-apply-live]')) {
    button.hidden = false;
    if (!button.disabled) button.textContent = dict().applyLiveFor(hostLabel(target));
  }
  if ($('uninstall-live')) $('uninstall-live').hidden = false;
  $('launch-instructions').hidden = antigravity || !launchCommand;
  $('launch-command').textContent = launchCommand;
  $('launch-hint').textContent = studioInfo.platform === 'darwin' ? dict().launchHint : dict().launchPathHint;
  $('standalone-instructions').hidden = !antigravity;
  $('standalone-command').textContent = standaloneCommand;
  $('command').textContent = command;
  const exportRequired = needsRecipeFile && !draft.hasSavedFile;
  const hint = antigravity
    ? (exportRequired ? dict().cliHintWithFile : dict().cliHint)
    : (exportRequired ? dict().injectFileHint : dict().injectHint);
  $('cli-hint').textContent = validPort(port) ? hint : dict().invalidPort;
}
function onTargetChange(target) {
  if (target === activeTarget()) return;
  flushGesture();
  generation++;
  hostDrafts.set(activeTarget(), draft);
  syncTargetSelectors(target);
  const previous = hostDrafts.get(target);
  draft = previous || freshDraft();
  refreshHostStatus();
  if (!draft.dirty && !draft.userEdited && !draft.hasSavedFile && loadSavedForTarget(target, false)) return;
  if (previous) applyPatch({ recipe: previous.recipe });
  refresh();
  notify('');
}
$('target-host').addEventListener('change', event => onTargetChange(event.target.value));
$('target-host-top')?.addEventListener('change', event => onTargetChange(event.target.value));
$('recipe-source').addEventListener('toggle', () => {
  $('json').textContent = $('recipe-source').open ? JSON.stringify(recipe, null, 2) : '';
});
$('active-model').addEventListener('change', event => {
  previewState.persona = editingModel = event.target.value;
  refresh();
});
$('preview-status').addEventListener('change', event => {
  previewState.status = event.target.value;
  refresh();
});
for (const radio of document.querySelectorAll('[name=mode]')) radio.addEventListener('change', () => {
  previewState.mode = radio.value;
  refresh();
});
colorScheme.addEventListener('change', () => {
  previewState.mode = colorScheme.matches ? 'dark' : 'light';
  refresh();
});
$('reset').addEventListener('click', () => {
  const target = activeTarget();
  const saved = studioInfo.savedRecipes?.[target];
  if (saved && !sameValues(recipe, normalizeRecipe(saved, { strict: false }))) {
    loadSavedForTarget(target);
  } else {
    pickPreset(recipe.basePreset);
  }
});
$('import').addEventListener('click', () => $('recipe-file').click());
$('recipe-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const ticket = ++generation;
  try {
    const imported = normalizeRecipe(JSON.parse(await file.text()), { strict: true });
    if (generation !== ticket) return;
    if (imported.persona !== 'auto') previewState.persona = editingModel = imported.persona;
    commit({ recipe: imported });
    notify(dict().importedFile(file.name));
  } catch (error) { if (generation === ticket) notify(dict().importFailed(error.message)); }
});
function shareNotice(message, omitted, recipient = false) {
  const t = dict();
  if (!omitted.length) return notify(message, 'success');
  const labels = omitted.map(tag => Object.hasOwn(t.shareAssets, tag) ? t.shareAssets[tag] : tag);
  const images = new Intl.ListFormat(lang).format(labels);
  notify(message + ' ' + (recipient ? t.shareReceivedOmitted(images) : t.shareOmitted(images)), 'warning');
}

function showShareField(link, omitted) {
  shareNotice(dict().shareCopyField, omitted);
  const field = el('input');
  field.id = 'share-url';
  field.readOnly = true;
  field.dir = 'ltr';
  field.setAttribute('aria-label', dict().shareUrlLabel);
  field.setAttribute('aria-describedby', 'notice');
  field.value = link;
  $('notice').after(field);
  field.select();
}

let shareRequest = 0;
$('share-link').addEventListener('click', async () => {
  draft.userEdited = true;
  const ticket = ++shareRequest;
  const current = recipe;
  const stillCurrent = () => recipe === current && ticket === shareRequest;
  try {
    const { hash, omitted } = await encodeShareRecipe(current);
    if (!stillCurrent()) return;
    const link = shareLinkFor(hash, {
      currentUrl: location.href, online: isOnlineStudio,
      shareBase: document.querySelector('meta[name="ab-share-base"]')?.content,
    });
    // Preserve the editor's local origin and query even when sharing a hosted URL.
    history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(link);
      if (stillCurrent()) shareNotice(dict().shareCopied, omitted);
    } catch {
      if (!stillCurrent()) return;
      if (link === location.href) shareNotice(dict().shareCopyFallback, omitted);
      else showShareField(link, omitted);
    }
  } catch {
    if (stillCurrent()) notify(dict().shareFailed, 'warning');
  }
});

async function loadShareHash() {
  const hash = location.hash;
  if (!hash.startsWith('#r=')) return;
  // Reserve startup precedence before decoding yields to local Studio metadata.
  draft.userEdited = true;
  const ticket = ++generation;
  const previous = recipe;
  const stillCurrent = () => location.hash === hash && generation === ticket && recipe === previous;
  try {
    const shared = await decodeShareRecipe(hash);
    if (!stillCurrent()) return;
    if (arrivalSource && hash === arrival.hash) recipeOrigins.set(shared.recipe, arrivalSource.slug);
    const selected = shared.recipe.persona === 'auto' ? arrivalModel : shared.recipe.persona;
    if (selected && matchModel(selected, shared.recipe.mascot.modelBindings, null)) previewState.persona = editingModel = selected;
    arrivalModel = undefined;
    commit({ recipe: shared.recipe });
    shareNotice(dict().shareLoaded, shared.omitted, true);
  } catch {
    if (stillCurrent()) notify(dict().shareInvalid, 'warning');
  }
}
window.addEventListener('hashchange', loadShareHash);

$('desktop-setup').addEventListener('click', async () => {
  try {
    const { openSetup } = await import('./setup.mjs');
    openSetup({
      recipe,
      lang,
      target: activeTarget(),
      online: isOnlineStudio,
      port: targetPort() || '',
      ...(!isOnlineStudio && { studioInfo }),
    });
  } catch { notify(dict().dialogError, 'warning'); }
});
$('share-card-open').addEventListener('click', async () => {
  try {
    const { openShareCard } = await import('./share-card.mjs');
    const page = themeCards.find(item => item.recipe && sameValues(item.recipe, recipe))?.mix;
    const mode = recipe.mode === 'auto' ? previewState.mode : recipe.mode;
    const persona = recipe.persona === 'auto' ? previewState.persona : recipe.persona;
    openShareCard({ recipe, lang, page, mode, persona, online: isOnlineStudio });
  } catch { notify(dict().dialogError, 'warning'); }
});
let activeMixer = null;
async function openThemeMixer(initialTab = 'blend') {
  try {
    const { openThemeMixerDialog } = await import('./theme-mixer.mjs');
    activeMixer = openThemeMixerDialog({
      initialTab,
      getRecipe: () => recipe,
      getMode: () => effectivePreviewMode(),
      getLang: () => lang,
      getCatalog: () => themeCards.map(item => ({ page: item.mix, recipe: item.recipe })),
      loadPageRecipe: async id => {
        const card = themeCards.find(item => item.mix.id === id);
        if (card?.recipe) return card.recipe;
        const page = THEME_PAGES.find(item => item.id === id);
        if (!page) throw new RangeError('Unknown theme: ' + id);
        const loaded = await loadThemePage(page);
        if (card && !card.recipe) card.recipe = loaded;
        return loaded;
      },
      getBasePresetRecipe: basePreset => studioPreset(basePreset),
      onApply(nextRecipe, meta) {
        generation++;
        commit({ recipe: nextRecipe });
        if (meta?.action === 'blend') {
          notify(dict().mixerApplied(meta.labelA, meta.labelB), 'success');
        } else if (meta?.action === 'revert-layer') {
          notify(dict().mixerRevertedLayer(meta.layerLabel || meta.layer), 'success');
        }
      },
    });
  } catch { notify(dict().dialogError, 'warning'); }
}

$('open-mixer')?.addEventListener('click', () => openThemeMixer('blend'));

let activeImportIde = null;
async function openImportIde() {
  try {
    const { openImportIdeDialog } = await import('./import-ide.mjs');
    activeImportIde = openImportIdeDialog({
      getLang: () => lang,
      getMode: () => effectivePreviewMode(),
      onApply(nextRecipe, meta) {
        generation++;
        if (meta?.mode === 'dark' || meta?.mode === 'light') {
          previewState.mode = meta.mode;
        }
        commit({ recipe: nextRecipe });
        notify(
          dict().importIdeApplied(
            meta?.name || (lang === 'zh' ? '外部主题' : 'Imported Theme'),
            meta?.formatLabel || meta?.format || 'IDE',
            meta?.contrast?.grade || 'AA',
            (meta?.contrast?.minRatio ?? 4.5).toFixed(1),
          ),
          'success',
        );
      },
    });
  } catch { notify(dict().dialogError, 'warning'); }
}

$('open-import-ide')?.addEventListener('click', () => openImportIde());

$('ai-theme-open')?.addEventListener('click', async () => {
  try {
    const { openAiThemeDesigner } = await import('./ai-theme.mjs');
    const mode = recipe.mode === 'auto' ? previewState.mode : recipe.mode;
    openAiThemeDesigner({
      recipe,
      lang,
      mode,
      onApply(nextRecipe, meta) {
        const before = recipe;
        generation++;
        commit({ recipe: nextRecipe });
        const name = meta?.name || (lang === 'zh' ? 'AI 主题方案' : 'AI Theme');
        const changed = !sameValues(before, recipe);
        notify(
          lang === 'zh'
            ? (changed ? `已应用 AI 主题「${name}」，可随时点击撤销恢复原主题。` : `AI 主题「${name}」与当前设置一致，未产生改动。`)
            : (changed ? `Applied AI theme "${name}". Use Undo to restore your previous theme.` : `AI theme "${name}" matches your current settings.`),
          'success'
        );
        if (changed) {
          const undoBtn = button(lang === 'zh' ? '撤销刚应用的 AI 主题' : 'Undo AI theme', () => {
            moveHistory(false);
            notify(lang === 'zh' ? '已撤销刚应用的 AI 主题。' : 'Reverted AI theme.');
          });
          undoBtn.id = 'ai-undo';
          $('notice').after(undoBtn);
        }
      },
    });
  } catch { notify(dict().dialogError, 'warning'); }
});

function downloadText(text, filename, mime) {
  const type = mime
    || (filename.endsWith('.json')
      ? 'application/json; charset=utf-8'
      : filename.endsWith('.css')
        ? 'text/css; charset=utf-8'
        : filename.endsWith('.toml')
          ? 'application/toml; charset=utf-8'
          : (filename.endsWith('.yaml') || filename.endsWith('.yml'))
            ? 'application/yaml; charset=utf-8'
            : 'text/plain; charset=utf-8');
  const url = URL.createObjectURL(new Blob([text], { type }));
  const download = el('a');
  download.href = url;
  download.download = filename;
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
for (const trigger of document.querySelectorAll('[data-export]')) trigger.addEventListener('click', () => {
  downloadText(JSON.stringify(recipe, null, 2) + '\n', 'recipe.json');
});

// A palette export is a snapshot. It never changes the recipe, host, or undo stack.
const COLOR_FORMATS = Object.freeze({
  vscode: { hintKey: 'vscodeHint', badge: 'JSON', rows: 9 },
  zed: { hintKey: 'zedHint', badge: 'JSON', rows: 9 },
  tailwind: { hintKey: 'tailwindHint', badge: 'CSS', rows: 9 },
  'css-vars': { hintKey: 'cssVarsHint', badge: 'CSS', rows: 9 },
  codex: { hintKey: 'codexHint', badge: 'TXT', rows: 5 },
  opencode: { hintKey: 'opencodeHint', badge: 'JSON', rows: 9 },
  ghostty: { hintKey: 'ghosttyHint', badge: 'CONF', rows: 9 },
  alacritty: { hintKey: 'alacrittyHint', badge: 'TOML', rows: 9 },
  wezterm: { hintKey: 'weztermHint', badge: 'TOML', rows: 9 },
  kitty: { hintKey: 'kittyHint', badge: 'CONF', rows: 9 },
  warp: { hintKey: 'warpHint', badge: 'YAML', rows: 9 },
  base16: { hintKey: 'base16Hint', badge: 'YAML', rows: 9 },
});
const COLOR_SWATCH_KEYS = Object.freeze(['paper', 'ink', 'accent', 'added', 'removed', 'warning', 'info', 'skill']);
const colorDialog = $('color-dialog');
const colorText = $('color-text');
const colorFormatTabs = [...document.querySelectorAll('#color-format-tabs [role="tab"]')];
const colorModeButtons = [...document.querySelectorAll('#color-mode-switch [data-color-mode]')];
let palette, colorExporter;

function setColorNotice(text, tone = '') {
  const node = $('color-notice');
  node.textContent = text;
  if (tone) node.dataset.tone = tone;
  else delete node.dataset.tone;
}

function syncColorControls(target, mode) {
  for (const tab of colorFormatTabs) {
    const selected = tab.dataset.colorFormat === target;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  $('color-panel')?.setAttribute('aria-labelledby', 'color-tab-' + target);
  for (const btn of colorModeButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.colorMode === mode));
  }
}

function renderPalette() {
  const rawTarget = $('color-app').value;
  const target = Object.hasOwn(COLOR_FORMATS, rawTarget) ? rawTarget : 'vscode';
  if ($('color-app').value !== target) $('color-app').value = target;
  const mode = $('color-mode').value === 'light' ? 'light' : 'dark';
  if ($('color-mode').value !== mode) $('color-mode').value = mode;
  const meta = COLOR_FORMATS[target];
  syncColorControls(target, mode);
  $('color-hint').textContent = dict()[meta.hintKey];
  setColorNotice('');
  try {
    palette = colorExporter(recipe, { target, mode });
  } catch {
    palette = null;
    setColorNotice(dict().colorError, 'warning');
  }
  colorText.value = palette?.text ?? '';
  colorText.dataset.format = target;
  colorText.rows = meta.rows;
  if ($('color-filename')) $('color-filename').textContent = palette?.filename ?? '';
  if ($('color-format-badge')) $('color-format-badge').textContent = palette ? meta.badge : '';
  const sample = $('color-sample');
  sample.hidden = !palette;
  const swatches = $('color-swatches');
  if (palette) {
    const { paper, ink, accent, added, removed } = palette.colors;
    Object.assign(sample.style, { background: paper, color: ink });
    sample.querySelector('b').style.color = accent;
    sample.querySelector('del').style.color = removed;
    sample.querySelector('ins').style.color = added;
    if (swatches) {
      swatches.replaceChildren(...COLOR_SWATCH_KEYS.map(key => {
        const dot = el('span', undefined, 'color-swatch-dot');
        const hex = palette.colors[key];
        dot.style.background = hex;
        dot.title = `${key}: ${hex}`;
        return dot;
      }));
    }
  } else if (swatches) {
    swatches.replaceChildren();
  }
  $('color-copy').disabled = $('color-download').disabled = !palette;
  const syncCmdNode = $('color-sync-cmd');
  if (syncCmdNode) {
    const activeCard = document.querySelector('#featured-strip [aria-pressed="true"]');
    const activeId = activeCard?.dataset?.featured;
    const activePage = activeId ? THEME_PAGES.find(page => page.id === activeId) : null;
    const targetArg = activePage?.slug
      ? activePage.slug
      : (recipe.surface?.colorSource === 'custom' && /^#[0-9a-f]{6}$/i.test(recipe.surface?.accent || '')
        ? `--seed "${recipe.surface.accent}"`
        : (recipe.basePreset || 'harness-focus'));
    syncCmdNode.textContent = `npx agent-bubbles sync ${targetArg} --mode ${mode} --dry-run`;
  }
}

function setColorFormat(format, focusTab = false) {
  if (!Object.hasOwn(COLOR_FORMATS, format)) return;
  $('color-app').value = format;
  renderPalette();
  if (focusTab) $('color-tab-' + format)?.focus({ preventScroll: true });
}

function setColorMode(mode) {
  $('color-mode').value = mode === 'light' ? 'light' : 'dark';
  renderPalette();
}

async function openColorExport(initialFormat = null) {
  try {
    colorExporter ??= (await import('../src/core/native-theme.mjs')).exportNativeTheme;
  } catch {
    notify(dict().colorError, 'warning');
    return;
  }
  if (initialFormat && Object.hasOwn(COLOR_FORMATS, initialFormat)) {
    $('color-app').value = initialFormat;
  }
  $('color-mode').value = recipe.mode === 'auto' ? previewState.mode : recipe.mode;
  renderPalette();
  if (!colorDialog.open) colorDialog.showModal();
  const activeTab = document.querySelector('#color-format-tabs [aria-selected="true"]');
  activeTab?.focus({ preventScroll: true });
}

$('export-colors').addEventListener('click', () => openColorExport());
for (const tab of colorFormatTabs) {
  tab.addEventListener('click', () => setColorFormat(tab.dataset.colorFormat));
}
$('color-format-tabs')?.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  const current = colorFormatTabs.indexOf(document.activeElement);
  if (current < 0) return;
  event.preventDefault();
  const delta = (event.key === 'ArrowRight' || event.key === 'ArrowDown') ? 1 : -1;
  const next = event.key === 'Home' ? 0
    : event.key === 'End' ? colorFormatTabs.length - 1
      : (current + delta + colorFormatTabs.length) % colorFormatTabs.length;
  setColorFormat(colorFormatTabs[next].dataset.colorFormat, true);
});
for (const btn of colorModeButtons) {
  btn.addEventListener('click', () => setColorMode(btn.dataset.colorMode));
}
colorDialog.addEventListener('click', event => {
  if (event.target === colorDialog) colorDialog.close();
});
$('color-app').addEventListener('change', renderPalette);
$('color-mode').addEventListener('change', renderPalette);
$('color-copy').addEventListener('click', async () => {
  const current = palette;
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.text);
    if (current === palette) setColorNotice(dict().colorCopied, 'success');
  } catch {
    if (current !== palette || !colorDialog.open) return;
    colorText.select();
    setColorNotice(dict().colorCopyManual);
  }
});
$('color-download').addEventListener('click', () => {
  if (!palette) return;
  downloadText(palette.text, palette.filename, palette.mime);
  setColorNotice(dict().colorDownloaded(palette.filename), 'success');
});
$('color-sync-copy')?.addEventListener('click', async () => {
  const cmd = $('color-sync-cmd')?.textContent?.trim();
  if (!cmd) return;
  try {
    await navigator.clipboard.writeText(cmd);
    setColorNotice(dict().colorSyncCopied, 'success');
  } catch {
    setColorNotice(dict().colorSyncCopyManual, 'warning');
  }
});
for (const copyBtn of document.querySelectorAll('[data-copy]')) copyBtn.addEventListener('click', async () => {
  const code = $(copyBtn.dataset.copy);
  const restoreKey = copyBtn.dataset.i18n || 'copyCommand';
  try {
    await navigator.clipboard.writeText(code.textContent);
    copyBtn.textContent = dict().copied;
    setTimeout(() => { copyBtn.textContent = dict()[restoreKey] || dict().copyCommand; }, 1300);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    notify(copyBtn.id === 'copy-embed' ? dict().embedCopyFallback : dict().copyFallback);
  }
});
// Handle editing after the hub has captured the caret and emitted its send signal.
$('chat').addEventListener('keydown', event => {
  if (event.target !== $('message') || event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  $('composer').requestSubmit();
});
$('chat').addEventListener('submit', event => {
  if (event.target !== $('composer')) return;
  event.preventDefault();
  const text = $('message').textContent.trim();
  if (!text) return;
  const turn = el('div', text);
  turn.dataset.abRole = 'user';
  $('transcript').append(turn);
  $('message').replaceChildren();
  $('message').dispatchEvent(new Event('input', { bubbles: true }));
  $('message').focus();
});

try {
  const rememberedTarget = localStorage.getItem(TARGET_KEY);
  if (rememberedTarget && Object.hasOwn(HOST_NAMES, rememberedTarget)) syncTargetSelectors(rememberedTarget);
} catch {}

if (!isOnlineStudio) fetch('/api/studio-info')
  .then(r => (r.ok ? r.json() : null))
  .then(info => {
    if (!info?.cliPath) return;
    studioInfo = {
      ...studioInfo,
      cliPath: info.cliPath,
      platform: info.platform,
      savedRecipePath: info.savedRecipePath,
      savedRecipePaths: { ...info.savedRecipePaths, ...studioInfo.savedRecipePaths },
      savedRecipes: { ...info.savedRecipes, ...studioInfo.savedRecipes },
      codexThemeInstalled: info.codexThemeInstalled,
      installedApps: info.installedApps ?? null,
      backups: Array.isArray(info.backups) ? info.backups : [],
    };
    const target = activeTarget();
    if (!draft.userEdited && studioInfo.savedRecipes?.[target]) {
      loadSavedForTarget(target, false);
    } else {
      refresh();
    }
  })
  .catch(() => {});

const studioHeaders = {
  'Content-Type': 'application/json',
  'X-AB-Studio-Token': document.querySelector('meta[name="ab-studio-token"]')?.content ?? '',
};

function rememberSavedRecipe(target, submittedDraft, submittedRecipe, path) {
  studioInfo.savedRecipes[target] = submittedRecipe;
  if (path) studioInfo.savedRecipePaths[target] = path;
  updateSavedState(submittedDraft, submittedRecipe);
}

for (const trigger of document.querySelectorAll('[data-apply-live]')) {
  trigger.addEventListener('click', async () => {
    const target = activeTarget();
    const buttons = [...document.querySelectorAll('[data-apply-live]')];
    for (const b of buttons) { b.disabled = true; b.textContent = dict().applyingLive; }
    try {
      flushGesture();
      const submittedDraft = draft;
      const submittedRecipe = recipe;
      const endpoint = target === 'antigravity' ? '/api/apply-codex-theme' : '/api/apply-host';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: studioHeaders,
        body: JSON.stringify({ target, port: targetPort(), recipe: submittedRecipe }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || (!data.ok && !data.saved)) throw new Error(data.error || `HTTP ${res.status}`);
      rememberSavedRecipe(target, submittedDraft, submittedRecipe, data.recipePath);
      recordThemeHistory(target, submittedRecipe);
      if (target === 'antigravity') {
        studioInfo.codexThemeInstalled = data.codexThemeInstalled;
        notify(studioInfo.codexThemeInstalled ? dict().appliedLive : dict().savedForHost);
      } else {
        const host = hostLabel(target);
        const { port, updated, skipped, failed } = data;
        if (data.applied && !data.partial) {
          notify(dict().appliedHost(host, port, updated.length), 'success');
        } else {
          const message = data.partial ? dict().partialHost(host, port, updated.length)
            : dict().zeroHost(host, port, skipped.length, failed.length);
          notify([message, ...failed.map(window => window.id + ': ' + window.error)].join(' '), 'warning');
        }
      }
      refresh();
    } catch (error) {
      notify(dict().applyFailed(error.message));
    } finally {
      refreshHostStatus();
      for (const b of buttons) { b.disabled = false; b.textContent = dict().applyLiveFor(hostLabel(activeTarget())); }
    }
  });
}

$('save-recipe')?.addEventListener('click', async () => {
  const target = activeTarget();
  const btn = $('save-recipe');
  btn.disabled = true;
  btn.textContent = dict().savingRecipe;
  try {
    flushGesture();
    const submittedDraft = draft;
    const submittedRecipe = recipe;
    const res = await fetch('/api/save-recipe', {
      method: 'POST',
      headers: studioHeaders,
      body: JSON.stringify({ target, recipe: submittedRecipe }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    rememberSavedRecipe(target, submittedDraft, submittedRecipe, data.recipePath);
    recordThemeHistory(target, submittedRecipe);
    notify(dict().savedRecipeOk(hostLabel(target)));
    refresh();
  } catch (error) {
    notify(dict().applyFailed(error.message));
  } finally {
    btn.disabled = false;
    btn.textContent = dict().saveRecipe;
  }
});

$('uninstall-live')?.addEventListener('click', async () => {
  const target = activeTarget();
  const btn = $('uninstall-live');
  btn.disabled = true;
  btn.textContent = dict().uninstallingLive;
  try {
    const endpoint = target === 'antigravity' ? '/api/uninstall-codex-theme' : '/api/uninstall-host';
    const res = await fetch(endpoint, { method: 'POST', headers: studioHeaders, body: JSON.stringify({ target, port: targetPort() }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    if (target === 'antigravity') {
      notify(data.codexThemeInstalled ? dict().uninstalledLive : dict().removedLocal);
    } else {
      notify(dict().uninstalledHost(hostLabel(target)));
    }
  } catch (error) {
    notify(dict().applyFailed(error.message));
  } finally {
    btn.disabled = false;
    btn.textContent = dict().uninstallLive;
    refreshHostStatus();
  }
});

const quickEdit = mountQuickEdit({
  mount: $('quick-edit-mount'),
  preview: $('preview'),
  chat: $('chat'),
  getRecipe: () => recipe,
  commit,
  flushGesture,
  finishGesture: control => { if (control === pendingControl) flushGesture(); },
  getLang: () => lang,
  compareButton,
  onActiveChange: role => {
    syncSample(recipe, role);
    dualPreview?.syncSample(recipe, role);
  },
});

dualPreview = mountDualPreview({
  preview: $('preview'),
  stage: $('preview-stage'),
  primaryBar: $('primary-pane-bar'),
  toggleButton: $('toggle-dual-preview'),
  getRecipe: () => recipe,
  getPrimaryMode: () => effectivePreviewMode(),
  getPersona: () => effectivePreviewPersona(),
  getStatus: () => previewState.status,
  getActiveQuickEditRole: () => quickEdit.activeRole(),
  getZen: () => engine.isZen(),
  getLang: () => lang,
  getDict: () => dict(),
  humanize: human,
});

visionSim = mountVisionSimulator({
  select: $('vision-mode'),
  previewStage: $('preview-stage'),
  badge: $('vision-pill'),
  getRecipe: () => recipe,
  getMode: () => effectivePreviewMode(),
  getPersona: () => effectivePreviewPersona(),
  getLang: () => lang,
  getDict: () => dict(),
});

let lastRemixMood = null;
let latestContrast = null;

function effectivePreviewMode() {
  return recipe.mode === 'light' || recipe.mode === 'dark' ? recipe.mode : previewState.mode;
}

function effectivePreviewPersona() {
  return recipe.persona !== 'auto' ? recipe.persona : previewState.persona;
}

function updateContrastBadge() {
  const pill = $('contrast-pill');
  const label = $('contrast-label');
  const fixBtn = $('contrast-fix');
  if (!pill || !label || !fixBtn) return;
  const result = evaluateRecipeContrast(recipe, {
    mode: effectivePreviewMode(),
    persona: effectivePreviewPersona(),
  });
  latestContrast = result;
  const ratioText = result.ratio.toFixed(1);
  const weakestRole = human(result.weakest?.role || 'user');
  if (result.pass) {
    const grade = result.grade === 'AAA' ? 'AAA' : 'AA';
    pill.dataset.grade = grade;
    label.textContent = `${grade} · ${ratioText}:1`;
    pill.title = dict().contrastPassTitle(grade, ratioText, weakestRole);
    fixBtn.hidden = true;
  } else {
    pill.dataset.grade = 'low';
    label.textContent = dict().contrastLowLabel(ratioText);
    pill.title = dict().contrastLowTitle(ratioText, weakestRole);
    fixBtn.hidden = false;
  }
}

function runFixContrast() {
  const fixed = fixRecipeContrast(recipe, {
    mode: effectivePreviewMode(),
    persona: effectivePreviewPersona(),
  });
  if (!fixed.changed) return;
  generation++;
  commit({ recipe: fixed.recipe });
  notify(dict().contrastFixed(fixed.before.ratio.toFixed(1), fixed.after.ratio.toFixed(1), fixed.after.grade), 'success');
}

function runSurpriseRemix() {
  const { recipe: remixed, mood } = generateHarmoniousRemix(recipe, { avoidMood: lastRemixMood });
  lastRemixMood = mood.id;
  previewState.mode = mood.previewMode;
  generation++;
  commit({ recipe: remixed });
  notify(dict().remixedNotice(lang === 'zh' ? mood.nameZh : mood.nameEn), 'success');
}

$('surprise-remix')?.addEventListener('click', runSurpriseRemix);
$('contrast-fix')?.addEventListener('click', runFixContrast);

const installTabs = [...document.querySelectorAll('#install-tabs [role="tab"]')];
const installPanels = {
  cli: $('panel-cli'),
  embed: $('panel-embed'),
  badge: $('panel-badge'),
  json: $('panel-json'),
};

function resolveCurrentThemeBadgeInputs() {
  const matched = themeCards.find(item => item.recipe && sameValues(item.recipe, recipe))?.mix;
  const themeName = recipe.meta?.name
    || (matched ? (lang === 'zh' ? matched.titleZh : matched.title) : human(recipe.basePreset));
  const palette = swatchColors(matched?.id || recipe.basePreset, recipe.basePreset);
  const accentHex = recipe.surface.colorSource === 'custom' && recipe.surface.accent
    ? recipe.surface.accent
    : (palette[2] || palette[1] || '#6355c4');
  return { themeName, accentHex };
}

function syncBadgePreviewPill() {
  const left = $('badge-preview-left');
  const right = $('badge-preview-right');
  if (!left || !right) return;
  const meta = resolveReadmeBadgeMeta(resolveCurrentThemeBadgeInputs());
  left.textContent = meta.label;
  right.textContent = meta.message;
  right.style.background = meta.hex;
  right.style.color = meta.ink;
}

let badgeRequest = 0;
async function generateCurrentBadgeMarkdown() {
  const current = recipe;
  const { themeName, accentHex } = resolveCurrentThemeBadgeInputs();
  const { hash, omitted } = await encodeShareRecipe(current);
  const shareUrl = shareLinkFor(hash, {
    currentUrl: location.href,
    online: isOnlineStudio,
    shareBase: document.querySelector('meta[name="ab-share-base"]')?.content,
  });
  const markdown = buildReadmeBadgeMarkdown({ themeName, shareUrl, accentHex });
  return { current, markdown, omitted };
}

async function refreshReadmeBadge() {
  syncBadgePreviewPill();
  const codeNode = $('badge-code');
  if (!codeNode) return;
  const ticket = ++badgeRequest;
  const current = recipe;
  try {
    const { markdown } = await generateCurrentBadgeMarkdown();
    if (ticket !== badgeRequest || recipe !== current) return;
    codeNode.textContent = markdown;
  } catch {
    if (ticket === badgeRequest && recipe === current) codeNode.textContent = '';
  }
}

async function copyReadmeBadge(triggerBtn = null) {
  const ticket = ++badgeRequest;
  const current = recipe;
  const stillCurrent = () => ticket === badgeRequest && recipe === current;
  try {
    const { markdown, omitted } = await generateCurrentBadgeMarkdown();
    if (!stillCurrent()) return;
    if ($('badge-code')) $('badge-code').textContent = markdown;
    syncBadgePreviewPill();
    try {
      await navigator.clipboard.writeText(markdown);
      if (!stillCurrent()) return;
      if (triggerBtn) {
        triggerBtn.textContent = dict().copied;
        setTimeout(() => { triggerBtn.textContent = dict().copyReadmeBadge; }, 1300);
      }
      shareNotice(dict().badgeCopied, omitted);
    } catch {
      if (!stillCurrent()) return;
      setInstallTab('badge');
      const code = $('badge-code');
      if (code) {
        code.textContent = markdown;
        const range = document.createRange();
        range.selectNodeContents(code);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        code.scrollIntoView({ block: 'nearest' });
      }
      shareNotice(dict().badgeCopyFallback, omitted);
    }
  } catch {
    if (stillCurrent()) notify(dict().badgeFailed, 'warning');
  }
}

$('copy-readme-badge')?.addEventListener('click', event => copyReadmeBadge(event.currentTarget));
$('copy-badge-code')?.addEventListener('click', event => copyReadmeBadge(event.currentTarget));

$('export-pack')?.addEventListener('click', () => {
  const entries = collectMyThemeEntries();
  if (!entries.length) {
    notify(dict().exportPackEmpty, 'warning');
    return;
  }
  const result = serializeThemePack(entries);
  if (!result.pack.items.length) {
    notify(dict().exportPackEmpty, 'warning');
    return;
  }
  downloadText(result.json, 'agent-bubbles-themes.ab-pack.json', 'application/json; charset=utf-8');
  if (result.strippedMediaCount || result.skippedCount) {
    notify(dict().exportedPackWarn(result.pack.items.length, result.strippedMediaCount, result.skippedCount), 'warning');
  } else {
    notify(dict().exportedPack(result.pack.items.length), 'success');
  }
});

$('import-pack')?.addEventListener('click', () => $('pack-file')?.click());
$('pack-file')?.addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_THEME_PACK_BYTES) {
      notify(dict().importPackFailed(`File (${(file.size / 1024).toFixed(1)} KiB) exceeds 512 KiB limit.`), 'warning');
      return;
    }
    const text = await file.text();
    const parsed = parseThemePack(text, { existing: themeHistory });
    if (!parsed.ok) {
      notify(dict().importPackFailed(parsed.error), 'warning');
      return;
    }
    themeHistory = parsed.merged;
    persistHistory();
    renderMyThemes();
    if (parsed.importedCount === 0 && parsed.duplicateCount > 0) {
      notify(dict().importedPackAllDup(parsed.duplicateCount));
    } else if (parsed.duplicateCount || parsed.rejectedCount) {
      notify(
        dict().importedPackDetails(parsed.importedCount, parsed.duplicateCount, parsed.rejectedCount),
        parsed.rejectedCount ? 'warning' : 'success',
      );
    } else {
      notify(dict().importedPack(parsed.importedCount, file.name), 'success');
    }
  } catch (error) {
    notify(dict().importPackFailed(error.message), 'warning');
  }
});

function setInstallTab(tabName, focusTab = false) {
  for (const tab of installTabs) {
    const selected = tab.dataset.installTab === tabName;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focusTab) tab.focus();
  }
  for (const [key, panelNode] of Object.entries(installPanels)) {
    if (panelNode) panelNode.hidden = key !== tabName;
  }
  if (tabName === 'embed' && $('embed-code')) {
    $('embed-code').textContent = buildWebEmbedSnippet(recipe, { lang });
  } else if (tabName === 'badge') {
    refreshReadmeBadge();
  } else if (tabName === 'json' && $('recipe-source')) {
    $('recipe-source').open = true;
    $('json').textContent = JSON.stringify(recipe, null, 2);
  }
}

for (const tab of installTabs) {
  tab.addEventListener('click', () => setInstallTab(tab.dataset.installTab));
}
$('install-tabs')?.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const current = installTabs.indexOf(document.activeElement);
  if (current < 0) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0
    : event.key === 'End' ? installTabs.length - 1
      : (current + (event.key === 'ArrowRight' ? 1 : -1) + installTabs.length) % installTabs.length;
  setInstallTab(installTabs[next].dataset.installTab, true);
});

async function copyEmbedFromPalette() {
  const snippet = buildWebEmbedSnippet(recipe, { lang });
  if ($('embed-code')) $('embed-code').textContent = snippet;
  try {
    await navigator.clipboard.writeText(snippet);
    notify(dict().embedCopied, 'success');
  } catch {
    setInstallTab('embed');
    const code = $('embed-code');
    if (code) {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      code.scrollIntoView({ block: 'nearest' });
    }
    notify(dict().embedCopyFallback);
  }
}

const TAG_COPY = {
  space: ['Space', '星空'], nature: ['Nature', '自然'], glass: ['Glass', '玻璃'],
  neon: ['Neon', '霓虹'], cozy: ['Cozy', '治愈'], minimal: ['Minimal', '极简'],
  pixel: ['Pixel', '像素'], typing: ['Typing', '打字特效'],
};

function buildStudioPaletteItems() {
  const zh = lang === 'zh';
  const apple = isApplePlatform();
  const nextMode = previewState.mode === 'dark' ? 'light' : 'dark';
  const nextLang = zh ? 'en' : 'zh';
  const marketHref = document.querySelector('.studio-links a[data-i18n="market"]')?.href || '/market/';
  const canUndo = !$('undo-recipe').disabled;
  const canRedo = !$('redo-recipe').disabled;

  const actions = [];
  if (latestContrast && !latestContrast.pass) {
    actions.push({
      id: 'action-fix-contrast',
      group: 'actions',
      priority: 40,
      icon: 'contrast',
      title: zh ? '自动提升对比度 (WCAG AA)' : 'Fix Low Contrast (WCAG AA)',
      subtitle: zh
        ? `当前 ${latestContrast.ratio.toFixed(1)}:1，点击自动调整至 ≥ 4.5:1`
        : `Currently ${latestContrast.ratio.toFixed(1)}:1 — auto-adjust to ≥ 4.5:1`,
      keywords: ['contrast', 'wcag', 'aa', 'aaa', 'fix', 'a11y', '对比度', '提对比', '无障碍'],
      badge: zh ? '建议优化' : 'Low contrast',
      badgeTone: 'warning',
      run: () => runFixContrast(),
    });
  }

  actions.push(
    ...buildHarmonyLabPaletteItems({
      lang,
      onOpen: () => harmonyLab.open(),
    }),
    ...buildMixerPaletteItems({
      lang,
      onOpen: tab => openThemeMixer(tab),
    }),
    {
      id: 'action-surprise-remix',
      group: 'actions',
      icon: 'sparkle',
      title: zh ? '随机灵感混搭 (Surprise Me)' : 'Surprise Me · Harmonious Remix',
      subtitle: zh ? '生成和谐配色、背景与打字特效组合（支持撤销）' : 'Generate a cohesive palette, backdrop & typing FX mix',
      keywords: ['surprise', 'remix', 'random', 'inspire', '随机', '灵感', '混搭'],
      run: () => runSurpriseRemix(),
    },
    {
      id: 'action-toggle-mode',
      group: 'actions',
      icon: nextMode === 'dark' ? 'moon' : 'sun',
      title: zh
        ? (nextMode === 'dark' ? '切换到深色模式' : '切换到浅色模式')
        : (nextMode === 'dark' ? 'Switch to Dark Mode' : 'Switch to Light Mode'),
      subtitle: zh ? '切换工作台与实时预览的明暗外观' : 'Toggle light and dark appearance in Studio preview',
      keywords: ['dark', 'light', 'theme', 'mode', 'appearance', 'toggle', '深色', '浅色', '暗黑', '明暗', '切换'],
      shortcut: nextMode === 'dark' ? 'Dark' : 'Light',
      run: () => {
        previewState.mode = nextMode;
        refresh();
      },
    },
    ...buildDualPreviewPaletteItems({
      lang,
      active: Boolean(dualPreview?.isActive()),
      onToggle: () => dualPreview?.toggle(),
    }),
    ...buildVisionSimPaletteItems({
      lang,
      activeMode: visionSim?.getMode() || 'none',
      onSelect: mode => visionSim?.setMode(mode),
    }),
    {
      id: 'action-undo',
      group: 'actions',
      icon: 'undo',
      title: zh ? '撤销主题编辑' : 'Undo Theme Edit',
      subtitle: zh ? '恢复上一次主题修改' : 'Revert the previous recipe change',
      keywords: ['undo', 'revert', 'back', 'history', '撤销', '回退'],
      shortcut: apple ? '⌘Z' : 'Ctrl Z',
      disabled: !canUndo,
      run: () => moveHistory(false),
    },
    {
      id: 'action-redo',
      group: 'actions',
      icon: 'redo',
      title: zh ? '重做主题编辑' : 'Redo Theme Edit',
      subtitle: zh ? '重新应用已撤销的修改' : 'Re-apply the last undone edit',
      keywords: ['redo', 'forward', 'history', '重做', '恢复'],
      shortcut: apple ? '⇧⌘Z' : 'Ctrl Y',
      disabled: !canRedo,
      run: () => moveHistory(true),
    },
    {
      id: 'action-ai-theme',
      group: 'actions',
      icon: 'wand',
      title: zh ? '打开 AI 设计主题' : 'Open AI Theme Designer',
      subtitle: zh ? '用自然语言描述生成主题配方' : 'Design a theme recipe from a plain-language prompt',
      keywords: ['ai', 'prompt', 'generate', 'designer', '设计', '生成'],
      keepFocusAfter: true,
      run: () => $('ai-theme-open')?.click(),
    },
    {
      id: 'action-desktop-setup',
      group: 'actions',
      icon: 'desktop',
      title: zh ? '打开桌面端安装向导' : 'Open Desktop Setup',
      subtitle: zh ? '一键应用到 Antigravity、Codex 或 DSH Harness' : 'Apply to Antigravity, Codex Desktop, or DSH Harness',
      keywords: ['desktop', 'setup', 'install', 'antigravity', 'codex', 'dsh', '桌面', '安装'],
      keepFocusAfter: true,
      run: () => $('desktop-setup')?.click(),
    },
    {
      id: 'action-share-card',
      group: 'actions',
      icon: 'card',
      title: zh ? '打开分享展示卡' : 'Open Share Card',
      subtitle: zh ? '生成高清 PNG 主题海报卡片' : 'Generate a shareable PNG theme showcase card',
      keywords: ['share', 'card', 'poster', 'png', 'image', '展示卡', '海报', '分享'],
      keepFocusAfter: true,
      run: () => $('share-card-open')?.click(),
    },
    {
      id: 'action-share-link',
      group: 'actions',
      icon: 'link',
      title: zh ? '复制主题分享链接' : 'Copy Shareable Theme Link',
      subtitle: zh ? '生成紧凑短链接分享给他人试玩' : 'Encode the current recipe into a shareable URL',
      keywords: ['share', 'link', 'url', 'copy', '分享', '链接'],
      run: () => $('share-link')?.click(),
    },
    {
      id: 'action-copy-embed',
      group: 'actions',
      icon: 'code',
      title: zh ? '复制 Web 嵌入代码 (ESM / CSS)' : 'Copy Web Embed Code (ESM / CSS)',
      subtitle: zh ? '零依赖 ESM + CSS 片段，直接粘贴进你的 Web 应用' : 'Zero-dependency ESM + CSS snippet for your web app',
      keywords: ['embed', 'code', 'esm', 'css', 'sdk', 'web', 'snippet', 'copy', '嵌入', '代码', '复制'],
      run: () => copyEmbedFromPalette(),
    },
    ...buildReadmeBadgePaletteItems({
      lang,
      onCopy: () => copyReadmeBadge(),
    }),
    ...buildNativeExportPaletteItems({
      lang,
      onSelect: format => openColorExport(format),
    }),
    ...buildImportIdePaletteItems({
      lang,
      onOpen: () => openImportIde(),
    }),
    ...buildShortcutsPaletteItems({
      lang,
      onOpen: () => shortcutsHelp.open(),
    }),
    {
      id: 'action-export-json',
      group: 'actions',
      icon: 'download',
      title: zh ? '导出 Recipe JSON' : 'Export Recipe JSON',
      subtitle: zh ? '下载当前主题的完整 recipe.json 文件' : 'Download the current theme as recipe.json',
      keywords: ['export', 'json', 'recipe', 'download', 'file', '导出', '配方', '下载'],
      run: () => downloadText(JSON.stringify(recipe, null, 2) + '\n', 'recipe.json'),
    },
    {
      id: 'action-toggle-zen',
      group: 'actions',
      icon: 'zen',
      title: zh ? '切换专注模式 (Zen)' : 'Toggle Zen Mode',
      subtitle: zh ? '临时隐藏装饰与粒子，专注阅读对话' : 'Temporarily quiet ornaments and particles in preview',
      keywords: ['zen', 'focus', 'quiet', '专注', '静音'],
      run: () => {
        engine.toggleZen();
        dualPreview?.setZen(engine.isZen());
      },
    },
    {
      id: 'action-switch-lang',
      group: 'actions',
      icon: 'globe',
      title: zh ? '切换界面语言为 English' : 'Switch Language to 中文',
      subtitle: zh ? 'Switch Studio language to English' : '将工作台界面切换为简体中文',
      keywords: ['language', 'lang', 'chinese', 'english', 'zh', 'en', 'i18n', '语言', '中文', '英文'],
      shortcut: nextLang === 'zh' ? '中文' : 'EN',
      run: () => {
        lang = nextLang;
        try { localStorage.setItem(LANG_KEY, lang); } catch {}
        applyLocale();
        refreshHostStatus();
      },
    },
    {
      id: 'action-open-market',
      group: 'actions',
      icon: 'market',
      title: zh ? '打开主题市场' : 'Open Theme Market',
      subtitle: zh
        ? `浏览全部 ${THEME_PAGES.length} 套主题、收藏并分享合集`
        : `Browse all ${THEME_PAGES.length} themes, save favorites, and share collections`,
      keywords: ['market', 'gallery', 'browse', 'themes', 'store', '主题市场', '市场', '浏览'],
      keepFocusAfter: true,
      run: () => { location.assign(marketHref); },
    },
  );

  const themes = themeCards.map(item => {
    const { mix, recipe: loaded } = item;
    const active = Boolean(loaded && sameValues(recipe, loaded));
    const tagList = mix.tags.map(tag => (TAG_COPY[tag] ? TAG_COPY[tag][zh ? 1 : 0] : tag)).join(' · ');
    const altTitle = zh ? mix.title : mix.titleZh;
    return {
      id: 'theme-' + mix.slug,
      group: 'themes',
      title: zh ? mix.titleZh : mix.title,
      subtitle: `${altTitle} · ${tagList}`,
      keywords: [
        mix.title, mix.titleZh, mix.id, mix.slug, mix.previewMode, mix.previewPersona,
        mix.description, ...mix.tags.flatMap(tag => [tag, ...(TAG_COPY[tag] || [])]),
      ],
      swatch: swatchColors(mix.id, loaded?.basePreset || mix.sourceSlug || mix.id),
      active,
      badge: active ? undefined : (mix.previewMode === 'dark' ? (zh ? '深色' : 'Dark') : (zh ? '浅色' : 'Light')),
      badgeTone: 'muted',
      run: () => item.select(),
    };
  });

  return [...actions, ...themes];
}

const harmonyLab = mountHarmonyLab({
  trigger: $('open-harmony-lab'),
  getLang: () => lang,
  getMode: () => effectivePreviewMode(),
  isOnline: isOnlineStudio,
  getShareBase: () => document.querySelector('meta[name="ab-share-base"]')?.content || '',
  onApply(nextRecipe, meta) {
    generation++;
    if (meta?.mode === 'dark' || meta?.mode === 'light') {
      previewState.mode = meta.mode;
    }
    previewState.persona = editingModel = 'gemini';
    commit({ recipe: nextRecipe });
    notify(
      dict().harmonyLabApplied(
        meta?.ruleLabel || meta?.harmony || '',
        meta?.vibeLabel || meta?.vibe || '',
        meta?.seed || '',
        meta?.contrastTarget || 'AA',
        (meta?.darkRatio ?? 4.5).toFixed(1),
        (meta?.lightRatio ?? 4.5).toFixed(1),
      ),
      'success',
    );
    const appliedRecipe = recipe;
    encodeShareRecipe(appliedRecipe)
      .then(({ hash }) => {
        if (recipe === appliedRecipe) history.replaceState(null, '', hash);
      })
      .catch(() => {});
  },
  onDownload: (jsonText, filename) => downloadText(jsonText, filename, 'application/json; charset=utf-8'),
});

const toolbarMenus = [...document.querySelectorAll('details.ab-toolbar-menu')];
function closeToolbarMenus(except = null) {
  for (const menu of toolbarMenus) {
    if (menu !== except && menu.open) menu.open = false;
  }
}
for (const menu of toolbarMenus) {
  menu.querySelector(':scope > summary')?.addEventListener('click', () => {
    if (!menu.open) closeToolbarMenus(menu);
  });
  menu.addEventListener('toggle', () => {
    if (menu.open) closeToolbarMenus(menu);
  });
  menu.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('.ab-toolbar-menu-panel button')) {
      menu.open = false;
    }
  });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      event.preventDefault();
      event.stopPropagation();
      menu.open = false;
      menu.querySelector(':scope > summary')?.focus({ preventScroll: true });
    }
  });
}
document.addEventListener('pointerdown', event => {
  if (!(event.target instanceof Node)) return;
  for (const menu of toolbarMenus) {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  }
});

const commandPalette = mountCommandPalette({
  trigger: $('cmdk-trigger'),
  getLang: () => lang,
  getItems: buildStudioPaletteItems,
});

const shortcutsHelp = mountShortcutsHelp({
  trigger: $('open-shortcuts'),
  getLang: () => lang,
  onOpenCommandPalette: () => commandPalette.open(),
  onAction: action => {
    if (action === 'mixer') openThemeMixer('blend');
    else if (action === 'import-ide') openImportIde();
    else if (action === 'export-colors') openColorExport();
    else if (action === 'share-card') $('share-card-open')?.click();
    else if (action === 'dual-preview') dualPreview?.toggle();
    else if (action === 'vision-sim') {
      if (visionSim?.getMode() === 'none') visionSim.setMode('deuteranopia');
      $('vision-mode')?.focus({ preventScroll: true });
    }
  },
});

applyLocale();
loadShareHash();
refreshHostStatus();

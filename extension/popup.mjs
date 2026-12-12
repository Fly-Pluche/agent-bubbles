import { THEMES } from './catalog.mjs';
import {
  applyThemeToTab,
  buildStudioThemeUrl,
  getActiveTab,
  getSiteTheme,
  loadState,
  probeTabState,
  removeThemeFromTab,
  resolveExtensionApi,
  saveState,
} from './controller.mjs';
import { detectLang, getCopy } from './i18n.mjs';
import {
  RecipeImportError,
  deriveRecipeSwatches,
  parseImportedRecipe,
  readImportedRecipeFile,
  sanitizeImportLabel,
} from './recipe-import.mjs';

const CUSTOM_THEME_ID = '__custom__';
const FILTER_IDS = Object.freeze(['all', 'pinned', 'dark', 'light', 'atmospheric', 'minimal']);
const MODE_IDS = Object.freeze(['auto', 'dark', 'light']);
const CATALOG_BY_ID = new Map(THEMES.map(theme => [theme.id, theme]));
const AVATAR_BY_PERSONA = new Map();
for (const theme of THEMES) {
  if (theme.previewPersona && theme.avatar && !AVATAR_BY_PERSONA.has(theme.previewPersona)) {
    AVATAR_BY_PERSONA.set(theme.previewPersona, theme.avatar);
  }
}

const SEARCH_INDEX = new Map(THEMES.map(theme => {
  const enTags = (theme.tags || []).map(tag => getCopy('en').tags[tag] || tag);
  const zhTags = (theme.tags || []).map(tag => getCopy('zh').tags[tag] || tag);
  const modeTerms = theme.previewMode === 'light'
    ? ['light', '浅色', 'bright', 'day']
    : ['dark', '深色', 'night'];
  const tokens = [
    theme.id,
    theme.slug,
    theme.title,
    theme.titleZh,
    theme.previewPersona,
    theme.recipe?.basePreset,
    theme.recipe?.backdrop?.effect,
    theme.recipe?.typingFx?.effect,
    ...(theme.tags || []),
    ...enTags,
    ...zhTags,
    ...modeTerms,
  ].filter(Boolean).join(' ').toLowerCase();
  return [theme.id, tokens];
}));

const dom = {
  appTitle: document.getElementById('app-title'),
  localBadge: document.getElementById('local-badge'),
  langSwitch: document.getElementById('lang-switch'),
  langButtons: [...document.querySelectorAll('.lang-btn')],
  statusBar: document.getElementById('status-bar'),
  statusText: document.getElementById('status-text'),
  heroCard: document.getElementById('hero-card'),
  heroScene: document.getElementById('hero-scene'),
  heroCompanion: document.getElementById('hero-companion'),
  heroMascot: document.getElementById('hero-mascot'),
  heroPinBtn: document.getElementById('hero-pin-btn'),
  selectedLabel: document.getElementById('selected-label'),
  siteThemeHint: document.getElementById('site-theme-hint'),
  selectedName: document.getElementById('selected-name'),
  previewUser: document.getElementById('preview-user'),
  previewAssistant: document.getElementById('preview-assistant'),
  heroTags: document.getElementById('hero-tags'),
  applyBtn: document.getElementById('apply-btn'),
  removeBtn: document.getElementById('remove-btn'),
  modeLabel: document.getElementById('mode-label'),
  modeSwitch: document.getElementById('mode-switch'),
  modeButtons: [...document.querySelectorAll('.mode-btn')],
  customSlot: document.getElementById('custom-slot'),
  customCard: document.getElementById('custom-card'),
  customChip: document.getElementById('custom-chip'),
  customName: document.getElementById('custom-name'),
  customBadge: document.getElementById('custom-badge'),
  customClear: document.getElementById('custom-clear'),
  themeListTitle: document.getElementById('theme-list-title'),
  themeCount: document.getElementById('theme-count'),
  searchInput: document.getElementById('theme-search'),
  searchKbd: document.getElementById('search-kbd'),
  searchClear: document.getElementById('search-clear'),
  filterBar: document.getElementById('filter-bar'),
  filterButtons: [...document.querySelectorAll('.filter-pill')],
  pinnedCount: document.getElementById('pinned-count'),
  themeGrid: document.getElementById('theme-grid'),
  importFeedback: document.getElementById('import-feedback'),
  importBtn: document.getElementById('import-btn'),
  studioLink: document.getElementById('studio-link'),
  studioLinkLabel: document.getElementById('studio-link-label'),
  importFile: document.getElementById('import-file'),
  refreshNote: document.getElementById('refresh-note'),
};

const ui = {
  lang: detectLang(globalThis.navigator?.language),
  selectedId: THEMES[0]?.id ?? '',
  customEntry: null,
  pinnedThemes: [],
  siteThemes: {},
  modeOverride: 'auto',
  activeFilter: 'all',
  searchQuery: '',
  tab: null,
  tabState: { status: 'checking', active: false, tabInfo: { supported: false, origin: null, hostLabel: null } },
  userChangedSelection: false,
  busy: null,
  importNotice: null,
};

function hexToRgb(hex) {
  if (typeof hex !== 'string') return [20, 25, 40];
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? raw.replace(/./g, c => c + c) : raw;
  if (!/^[0-9a-f]{6}$/i.test(full)) return [20, 25, 40];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(channel => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.722 * b;
}

function contrastInk(bgHex) {
  const lum = relativeLuminance(bgHex);
  const darkContrast = (lum + 0.05) / (0.012 + 0.05);
  const lightContrast = (1.0 + 0.05) / (lum + 0.05);
  return darkContrast >= lightContrast ? '#111622' : '#f7f9ff';
}

function mutedInk(bgHex) {
  return contrastInk(bgHex) === '#111622' ? 'rgba(17, 22, 34, 0.76)' : 'rgba(247, 249, 255, 0.82)';
}

function isPinned(id) {
  return ui.pinnedThemes.includes(id);
}

function isAtmosphericTheme(theme) {
  return Boolean(theme.scene) || Boolean(theme.recipe?.backdrop?.effect && theme.recipe.backdrop.effect !== 'none');
}

function isMinimalTheme(theme) {
  return Boolean(theme.tags?.includes('minimal'))
    || (theme.recipe?.backdrop?.effect === 'none' && theme.recipe?.typingFx?.effect === 'none');
}

function matchesFilter(theme, filterId, pinnedSet) {
  switch (filterId) {
    case 'pinned':
      return pinnedSet.has(theme.id);
    case 'dark':
      return theme.previewMode === 'dark';
    case 'light':
      return theme.previewMode === 'light';
    case 'atmospheric':
      return isAtmosphericTheme(theme);
    case 'minimal':
      return isMinimalTheme(theme);
    default:
      return true;
  }
}

function matchesSearch(theme, terms) {
  if (!terms.length) return true;
  const haystack = SEARCH_INDEX.get(theme.id) || '';
  return terms.every(term => haystack.includes(term));
}

function getVisibleThemes() {
  const pinnedSet = new Set(ui.pinnedThemes);
  const terms = ui.searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matched = THEMES.filter(theme => matchesFilter(theme, ui.activeFilter, pinnedSet) && matchesSearch(theme, terms));
  if (ui.activeFilter === 'pinned' || !pinnedSet.size) return matched;
  const pinnedFirst = [];
  const rest = [];
  for (const theme of matched) {
    if (pinnedSet.has(theme.id)) pinnedFirst.push(theme);
    else rest.push(theme);
  }
  return [...pinnedFirst, ...rest];
}

function resolveCustomVisuals(recipe) {
  const baseTheme = CATALOG_BY_ID.get(recipe?.basePreset) ?? THEMES[0];
  let scene = null;
  let sceneStyle = baseTheme?.sceneStyle ?? 'clean';

  if (recipe?.backdrop?.ambient === 'wallpaper' && recipe.backdrop.wallpaper) {
    scene = recipe.backdrop.wallpaper;
    sceneStyle = 'wallpaper';
  } else {
    const effect = recipe?.backdrop?.effect;
    if (effect && effect !== 'none') {
      const exactMatch = THEMES.find(
        t => t.recipe.backdrop.effect === effect && t.recipe.basePreset === recipe.basePreset
      ) ?? THEMES.find(t => t.recipe.backdrop.effect === effect);
      if (exactMatch) {
        scene = exactMatch.scene;
        sceneStyle = exactMatch.sceneStyle;
      }
    } else if (baseTheme) {
      scene = baseTheme.scene;
      sceneStyle = baseTheme.sceneStyle;
    }
  }

  let avatar = null;
  let previewPersona = baseTheme?.previewPersona ?? 'gemini';
  if (recipe?.mascot?.enabled !== false) {
    if (recipe?.persona && recipe.persona !== 'auto') {
      previewPersona = recipe.persona;
    } else if (recipe?.mascot?.bindMode === 'single' && recipe.mascot.singlePersona) {
      previewPersona = recipe.mascot.singlePersona;
    }
    const customSlots = recipe?.mascot?.customAvatars?.[previewPersona];
    const inlineAvatar = typeof customSlots === 'string'
      ? customSlots
      : (customSlots?.idle || customSlots?.default || null);
    if (inlineAvatar) {
      avatar = inlineAvatar;
    } else if (AVATAR_BY_PERSONA.has(previewPersona)) {
      avatar = AVATAR_BY_PERSONA.get(previewPersona);
    } else if (previewPersona === 'grok' || previewPersona === 'kimi') {
      avatar = `../assets/avatars/${previewPersona}-idle.svg`;
    } else {
      avatar = baseTheme?.avatar ?? AVATAR_BY_PERSONA.get('gemini') ?? null;
    }
  }

  return { scene, sceneStyle, avatar, previewPersona };
}

function currentSelection() {
  if (ui.selectedId === CUSTOM_THEME_ID && ui.customEntry?.recipe) {
    const visuals = resolveCustomVisuals(ui.customEntry.recipe);
    return {
      id: CUSTOM_THEME_ID,
      title: ui.customEntry.name || getCopy(ui.lang).customThemeTitle,
      titleZh: ui.customEntry.name || getCopy(ui.lang).customThemeTitle,
      swatches: deriveRecipeSwatches(ui.customEntry.recipe, CATALOG_BY_ID),
      tags: [],
      recipe: ui.customEntry.recipe,
      ...visuals,
      isCustom: true,
    };
  }
  const theme = CATALOG_BY_ID.get(ui.selectedId) ?? THEMES[0];
  return { ...theme, isCustom: false };
}

function themeDisplayName(theme) {
  return ui.lang === 'zh' ? theme.titleZh : theme.title;
}

function currentSiteThemeHint() {
  const tabInfo = ui.tabState.tabInfo;
  if (!tabInfo?.supported || !tabInfo.origin || !tabInfo.hostLabel) return null;
  const rememberedId = getSiteTheme(ui.siteThemes, tabInfo.origin, CATALOG_BY_ID);
  if (!rememberedId || rememberedId !== ui.selectedId) return null;
  return { origin: tabInfo.origin, hostLabel: tabInfo.hostLabel, themeId: rememberedId };
}

function renderStudioLink() {
  const copy = getCopy(ui.lang);
  const item = currentSelection();
  const href = buildStudioThemeUrl(item);
  const ariaLabel = item.isCustom
    ? copy.customizeCustomInStudioAria
    : copy.customizeInStudioAria(themeDisplayName(item));
  dom.studioLink.href = href;
  dom.studioLink.setAttribute('aria-label', ariaLabel);
  dom.studioLink.title = ariaLabel;
  dom.studioLinkLabel.textContent = copy.customizeInStudio;
}

function statusMeta() {
  const copy = getCopy(ui.lang);
  const host = ui.tabState.tabInfo?.hostLabel ?? 'Chat';
  switch (ui.tabState.status) {
    case 'active':
      return { tone: 'ok', text: copy.statusActive(host) };
    case 'removed':
      return { tone: 'ok', text: copy.statusRemoved(host) };
    case 'already-clean':
      return { tone: 'neutral', text: copy.statusAlreadyClean };
    case 'reloaded':
      return { tone: 'warn', text: copy.statusReloaded(host) };
    case 'no-chat':
      return { tone: 'warn', text: copy.statusNoChat(host) };
    case 'loading':
      return { tone: 'warn', text: copy.statusLoading(host) };
    case 'unsupported':
      return { tone: 'warn', text: copy.statusUnsupported };
    case 'error':
      return { tone: 'error', text: copy.statusError(ui.tabState.error || 'Unknown error') };
    case 'ready':
      return { tone: 'neutral', text: copy.statusReady(host) };
    default:
      return { tone: 'neutral', text: copy.statusChecking };
  }
}

function renderStatus() {
  const { tone, text } = statusMeta();
  dom.statusBar.dataset.tone = tone;
  dom.statusText.textContent = text;
}

function renderHero() {
  const copy = getCopy(ui.lang);
  const item = currentSelection();
  const [sw0, sw1, sw2, sw3] = item.swatches;
  const ink = contrastInk(sw0);
  const isLightCanvas = ink === '#111622';

  dom.heroCard.dataset.sceneStyle = item.sceneStyle || 'clean';
  dom.heroCard.style.setProperty('--sw-0', sw0);
  dom.heroCard.style.setProperty('--sw-1', sw1);
  dom.heroCard.style.setProperty('--sw-2', sw2);
  dom.heroCard.style.setProperty('--sw-3', sw3);
  dom.heroCard.style.setProperty('--hero-ink', ink);
  dom.heroCard.style.setProperty('--hero-muted', mutedInk(sw0));
  dom.heroCard.style.setProperty('--hero-accent-ink', contrastInk(sw2));
  dom.heroCard.style.setProperty('--hero-card-ink', contrastInk(sw3));
  dom.heroCard.style.setProperty('--hero-scrim', rgba(sw0, item.scene ? (isLightCanvas ? 0.78 : 0.72) : 0.08));
  dom.heroCard.style.setProperty('--hero-scrim-soft', rgba(sw0, item.scene ? (isLightCanvas ? 0.28 : 0.22) : 0));
  dom.heroCard.style.setProperty('--hero-pill-bg', rgba(sw0, isLightCanvas ? 0.76 : 0.56));
  dom.heroCard.style.setProperty('--hero-pill-border', isLightCanvas ? 'rgba(17, 22, 34, 0.18)' : 'rgba(255, 255, 255, 0.22)');

  if (item.scene) {
    dom.heroScene.src = item.scene;
    dom.heroScene.hidden = false;
  } else {
    dom.heroScene.removeAttribute('src');
    dom.heroScene.hidden = true;
  }

  if (item.avatar) {
    dom.heroMascot.src = item.avatar;
    dom.heroCompanion.hidden = false;
  } else {
    dom.heroMascot.removeAttribute('src');
    dom.heroCompanion.hidden = true;
  }

  if (item.isCustom) {
    dom.heroPinBtn.hidden = true;
  } else {
    const pinned = isPinned(item.id);
    const label = themeDisplayName(item);
    dom.heroPinBtn.hidden = false;
    dom.heroPinBtn.setAttribute('aria-pressed', String(pinned));
    dom.heroPinBtn.setAttribute('aria-label', pinned ? copy.unpinTheme(label) : copy.pinTheme(label));
    dom.heroPinBtn.title = pinned ? copy.unpinTheme(label) : copy.pinTheme(label);
    dom.heroPinBtn.textContent = pinned ? '★' : '☆';
  }

  // Style primary Apply button with the selected theme's real accent while guaranteeing readable ink.
  dom.applyBtn.style.setProperty('--btn-bg', sw2);
  dom.applyBtn.style.setProperty('--btn-ink', contrastInk(sw2));

  dom.selectedLabel.textContent = copy.selectedLabel;
  const siteHint = currentSiteThemeHint();
  if (siteHint) {
    const hintText = copy.siteThemeHint(siteHint.hostLabel);
    dom.siteThemeHint.textContent = hintText;
    dom.siteThemeHint.title = hintText;
    dom.siteThemeHint.hidden = false;
  } else {
    dom.siteThemeHint.textContent = '';
    dom.siteThemeHint.removeAttribute('title');
    dom.siteThemeHint.hidden = true;
  }
  dom.selectedName.textContent = themeDisplayName(item);
  dom.previewUser.textContent = copy.previewUser;
  dom.previewAssistant.textContent = copy.previewAssistant;

  dom.heroTags.replaceChildren();
  const tagList = item.isCustom
    ? [copy.customBadge, item.recipe.basePreset]
    : (item.tags || []).map(tag => copy.tags[tag] || tag);
  for (const label of tagList) {
    const pill = document.createElement('span');
    pill.className = 'hero-tag';
    pill.textContent = label;
    dom.heroTags.append(pill);
  }
}

function renderActions() {
  const copy = getCopy(ui.lang);
  const supported = Boolean(ui.tabState.tabInfo?.supported);
  const isBusy = Boolean(ui.busy);

  dom.applyBtn.disabled = !supported || isBusy;
  dom.removeBtn.disabled = !supported || isBusy;

  if (ui.busy === 'apply') {
    dom.applyBtn.textContent = copy.applying;
  } else {
    dom.applyBtn.textContent = ui.tabState.active ? copy.reapply : copy.apply;
  }
  dom.removeBtn.textContent = ui.busy === 'remove' ? copy.removing : copy.remove;
}

function renderModeSwitch() {
  const copy = getCopy(ui.lang);
  dom.modeLabel.textContent = copy.modeLabel;
  dom.modeSwitch.setAttribute('aria-label', copy.modeGroupAria);
  for (const btn of dom.modeButtons) {
    const mode = btn.dataset.mode;
    const checked = mode === ui.modeOverride;
    btn.textContent = copy.modes[mode] || mode;
    btn.setAttribute('aria-checked', String(checked));
    btn.tabIndex = checked ? 0 : -1;
  }
}

function renderSearchControls() {
  const copy = getCopy(ui.lang);
  dom.searchInput.placeholder = copy.searchPlaceholder;
  dom.searchInput.setAttribute('aria-label', copy.searchAria);
  dom.searchClear.setAttribute('aria-label', copy.searchClearAria);
  const hasQuery = ui.searchQuery.length > 0;
  dom.searchClear.hidden = !hasQuery;
  dom.searchKbd.hidden = hasQuery;
}

function renderFilters() {
  const copy = getCopy(ui.lang);
  dom.filterBar.setAttribute('aria-label', copy.filterBarAria);
  const pinnedTotal = ui.pinnedThemes.filter(id => CATALOG_BY_ID.has(id)).length;
  for (const btn of dom.filterButtons) {
    const id = btn.dataset.filter;
    const checked = id === ui.activeFilter;
    btn.setAttribute('aria-checked', String(checked));
    btn.tabIndex = checked ? 0 : -1;
    if (id === 'pinned') {
      const labelSpan = btn.querySelector('.filter-label');
      if (labelSpan) labelSpan.textContent = copy.filters.pinned;
      dom.pinnedCount.textContent = String(pinnedTotal);
      dom.pinnedCount.hidden = pinnedTotal === 0;
    } else {
      btn.textContent = copy.filters[id] || id;
    }
  }
}

function renderCustomSlot() {
  const copy = getCopy(ui.lang);
  if (!ui.customEntry?.recipe) {
    dom.customSlot.hidden = true;
    return;
  }
  dom.customSlot.hidden = false;
  const swatches = deriveRecipeSwatches(ui.customEntry.recipe, CATALOG_BY_ID);
  dom.customChip.style.setProperty('--item-sw-0', swatches[0]);
  dom.customChip.style.setProperty('--item-sw-1', swatches[1]);
  dom.customChip.style.setProperty('--item-sw-2', swatches[2]);
  dom.customName.textContent = ui.customEntry.name || copy.customThemeTitle;
  dom.customBadge.textContent = copy.customBadge;
  dom.customClear.setAttribute('aria-label', copy.clearCustomAria);
  dom.customClear.title = copy.clearCustom;
  dom.customCard.setAttribute('aria-pressed', String(ui.selectedId === CUSTOM_THEME_ID));
}

function renderCatalog() {
  const copy = getCopy(ui.lang);
  const visible = getVisibleThemes();
  const isFiltered = ui.activeFilter !== 'all' || ui.searchQuery.trim().length > 0;

  dom.themeListTitle.textContent = copy.themeListTitle;
  dom.themeCount.textContent = isFiltered
    ? copy.themeCountFiltered(visible.length, THEMES.length)
    : String(THEMES.length);
  dom.themeGrid.setAttribute('aria-label', copy.themeListAria);

  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const text = document.createElement('p');
    text.className = 'empty-text';
    text.textContent = ui.activeFilter === 'pinned' && !ui.searchQuery.trim()
      ? copy.emptyPinned
      : copy.emptySearch;
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'empty-reset-btn';
    resetBtn.textContent = ui.activeFilter === 'pinned' && !ui.searchQuery.trim()
      ? copy.showAllThemes
      : copy.resetFilters;
    empty.append(text, resetBtn);
    dom.themeGrid.replaceChildren(empty);
    return;
  }

  const selectedVisible = visible.some(theme => theme.id === ui.selectedId);
  const fragment = document.createDocumentFragment();
  visible.forEach((theme, index) => {
    const selected = ui.selectedId === theme.id;
    const pinned = isPinned(theme.id);
    const displayName = themeDisplayName(theme);

    const card = document.createElement('div');
    card.className = 'theme-card';
    card.dataset.themeId = theme.id;
    card.dataset.selected = String(selected);
    card.dataset.pinned = String(pinned);
    card.style.setProperty('--item-sw-0', theme.swatches[0]);
    card.style.setProperty('--item-sw-1', theme.swatches[1]);
    card.style.setProperty('--item-sw-2', theme.swatches[2]);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-item';
    btn.role = 'radio';
    btn.dataset.themeId = theme.id;
    btn.setAttribute('aria-checked', String(selected));
    btn.tabIndex = selected || (!selectedVisible && index === 0) ? 0 : -1;

    const chip = document.createElement('span');
    chip.className = 'theme-chip';
    chip.setAttribute('aria-hidden', 'true');
    for (let seg = 0; seg < 3; seg++) {
      const part = document.createElement('span');
      part.className = 'chip-seg';
      part.dataset.seg = String(seg);
      chip.append(part);
    }

    const label = document.createElement('span');
    label.className = 'theme-label';
    label.textContent = displayName;

    const check = document.createElement('span');
    check.className = 'theme-check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = '✓';

    btn.append(chip, label, check);

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'theme-pin';
    pinBtn.dataset.pinId = theme.id;
    pinBtn.setAttribute('aria-pressed', String(pinned));
    pinBtn.setAttribute('aria-label', pinned ? copy.unpinTheme(displayName) : copy.pinTheme(displayName));
    pinBtn.title = pinned ? copy.unpinTheme(displayName) : copy.pinTheme(displayName);
    pinBtn.textContent = pinned ? '★' : '☆';

    card.append(btn, pinBtn);
    fragment.append(card);
  });
  dom.themeGrid.replaceChildren(fragment);
}

function renderImportFeedback() {
  if (!ui.importNotice) {
    dom.importFeedback.hidden = true;
    dom.importFeedback.textContent = '';
    return;
  }
  dom.importFeedback.hidden = false;
  dom.importFeedback.dataset.tone = ui.importNotice.tone;
  dom.importFeedback.textContent = ui.importNotice.text;
}

function renderChrome() {
  const copy = getCopy(ui.lang);
  document.documentElement.lang = ui.lang === 'zh' ? 'zh-CN' : 'en';
  dom.appTitle.textContent = copy.appTitle;
  dom.localBadge.textContent = copy.localBadge;
  dom.langSwitch.setAttribute('aria-label', copy.langSwitchLabel);
  for (const btn of dom.langButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === ui.lang));
  }
  dom.importBtn.textContent = copy.importRecipe;
  dom.refreshNote.textContent = copy.refreshNote;
  renderStudioLink();
}

function renderAll() {
  renderChrome();
  renderStatus();
  renderHero();
  renderActions();
  renderModeSwitch();
  renderCustomSlot();
  renderSearchControls();
  renderFilters();
  renderCatalog();
  renderImportFeedback();
}

async function selectTheme(id) {
  if (id !== CUSTOM_THEME_ID && !CATALOG_BY_ID.has(id)) return;
  ui.userChangedSelection = true;
  ui.selectedId = id;
  ui.importNotice = null;
  renderHero();
  renderStudioLink();
  renderCustomSlot();
  renderCatalog();
  renderImportFeedback();
  await saveState(resolveExtensionApi(), { selectedThemeId: id }, { validThemeIds: CATALOG_BY_ID });
}

async function togglePin(id, restoreFocusSelector = null) {
  if (!CATALOG_BY_ID.has(id)) return;
  const exists = ui.pinnedThemes.includes(id);
  ui.pinnedThemes = exists
    ? ui.pinnedThemes.filter(item => item !== id)
    : [...ui.pinnedThemes, id];
  renderHero();
  renderFilters();
  renderCatalog();
  if (restoreFocusSelector) {
    const target = dom.themeGrid.querySelector(restoreFocusSelector)
      || dom.themeGrid.querySelector('.theme-item, .empty-reset-btn');
    target?.focus();
  }
  await saveState(resolveExtensionApi(), { pinnedThemes: ui.pinnedThemes }, { validThemeIds: CATALOG_BY_ID });
}

function setFilter(nextFilter) {
  if (!FILTER_IDS.includes(nextFilter) || nextFilter === ui.activeFilter) return;
  ui.activeFilter = nextFilter;
  renderFilters();
  renderCatalog();
}

function resetFiltersAndSearch({ focusSearch = false } = {}) {
  ui.searchQuery = '';
  ui.activeFilter = 'all';
  dom.searchInput.value = '';
  renderSearchControls();
  renderFilters();
  renderCatalog();
  if (focusSearch) dom.searchInput.focus();
}

async function runApply() {
  if (ui.busy) return;
  const api = resolveExtensionApi();
  const selection = currentSelection();
  ui.busy = 'apply';
  ui.importNotice = null;
  renderActions();
  renderImportFeedback();
  try {
    const tab = await getActiveTab(api) ?? ui.tab;
    ui.tab = tab;
    const result = await applyThemeToTab(api, tab, selection.recipe, {
      themeId: selection.id,
      modeOverride: ui.modeOverride,
      validThemeIds: CATALOG_BY_ID,
    });
    if (result.ok && result.siteThemes) {
      ui.siteThemes = result.siteThemes;
    }
    ui.tabState = {
      status: result.status,
      active: result.ok && result.status === 'active',
      tabInfo: result.tabInfo,
      error: result.error,
    };
  } finally {
    ui.busy = null;
    renderStatus();
    renderHero();
    renderActions();
  }
}

async function setModeOverride(nextMode) {
  if (!MODE_IDS.includes(nextMode) || nextMode === ui.modeOverride) return;
  ui.modeOverride = nextMode;
  renderModeSwitch();
  await saveState(resolveExtensionApi(), { modeOverride: nextMode }, { validThemeIds: CATALOG_BY_ID });
  if (ui.tabState.active && ui.tabState.tabInfo?.supported && !ui.busy) {
    await runApply();
  }
}

function handleHorizontalRadioKeydown(event, buttons, onSelect) {
  const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const current = buttons.indexOf(document.activeElement);
  if (current < 0) return;
  event.preventDefault();
  let next = current;
  if (event.key === 'ArrowRight') next = (current + 1) % buttons.length;
  else if (event.key === 'ArrowLeft') next = (current - 1 + buttons.length) % buttons.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = buttons.length - 1;
  onSelect(buttons[next]);
  buttons[next].focus();
}

dom.langSwitch.addEventListener('click', async event => {
  const btn = event.target.closest('.lang-btn');
  if (!btn) return;
  const next = btn.dataset.lang === 'zh' ? 'zh' : 'en';
  if (next === ui.lang) return;
  ui.lang = next;
  ui.importNotice = null;
  renderAll();
  await saveState(resolveExtensionApi(), { lang: next }, { validThemeIds: CATALOG_BY_ID });
});

dom.heroPinBtn.addEventListener('click', () => {
  if (ui.selectedId !== CUSTOM_THEME_ID && CATALOG_BY_ID.has(ui.selectedId)) {
    togglePin(ui.selectedId);
  }
});

dom.modeSwitch.addEventListener('click', event => {
  const btn = event.target.closest('.mode-btn');
  if (!btn) return;
  setModeOverride(btn.dataset.mode);
});

dom.modeSwitch.addEventListener('keydown', event => {
  handleHorizontalRadioKeydown(event, dom.modeButtons, btn => setModeOverride(btn.dataset.mode));
});

dom.searchInput.addEventListener('input', () => {
  ui.searchQuery = dom.searchInput.value;
  renderSearchControls();
  renderCatalog();
});

dom.searchInput.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (ui.searchQuery.length > 0) {
      event.preventDefault();
      ui.searchQuery = '';
      dom.searchInput.value = '';
      renderSearchControls();
      renderCatalog();
    } else if (ui.activeFilter !== 'all') {
      event.preventDefault();
      setFilter('all');
    } else {
      dom.searchInput.blur();
    }
    return;
  }
  if (event.key === 'ArrowDown') {
    const first = dom.themeGrid.querySelector('.theme-item');
    if (first) {
      event.preventDefault();
      first.focus();
    }
    return;
  }
  if (event.key === 'Enter') {
    const first = dom.themeGrid.querySelector('.theme-item');
    if (first) {
      event.preventDefault();
      const targetId = first.dataset.themeId;
      selectTheme(targetId);
      dom.themeGrid.querySelector(`.theme-item[data-theme-id="${CSS.escape(targetId)}"]`)?.focus();
    }
  }
});

dom.searchClear.addEventListener('click', () => {
  ui.searchQuery = '';
  dom.searchInput.value = '';
  renderSearchControls();
  renderCatalog();
  dom.searchInput.focus();
});

dom.filterBar.addEventListener('click', event => {
  const pill = event.target.closest('.filter-pill');
  if (!pill) return;
  setFilter(pill.dataset.filter);
});

dom.filterBar.addEventListener('keydown', event => {
  handleHorizontalRadioKeydown(event, dom.filterButtons, btn => setFilter(btn.dataset.filter));
});

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  const inTextField = target instanceof HTMLElement && (
    target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
  );
  if (event.key === '/' && !inTextField) {
    event.preventDefault();
    dom.searchInput.focus();
    dom.searchInput.select();
    return;
  }
  if (event.key === 'Escape' && !inTextField && ui.searchQuery.length > 0) {
    event.preventDefault();
    ui.searchQuery = '';
    dom.searchInput.value = '';
    renderSearchControls();
    renderCatalog();
  }
});

dom.themeGrid.addEventListener('click', event => {
  const resetBtn = event.target.closest('.empty-reset-btn');
  if (resetBtn) {
    resetFiltersAndSearch();
    return;
  }
  const pinBtn = event.target.closest('.theme-pin');
  if (pinBtn) {
    const id = pinBtn.dataset.pinId;
    const restoreSelector = event.detail === 0 ? `.theme-pin[data-pin-id="${CSS.escape(id)}"]` : null;
    togglePin(id, restoreSelector);
    return;
  }
  const item = event.target.closest('.theme-item');
  if (!item) return;
  selectTheme(item.dataset.themeId);
});

dom.themeGrid.addEventListener('keydown', event => {
  const activeItem = document.activeElement?.closest?.('.theme-item');
  if (!activeItem || !dom.themeGrid.contains(activeItem)) return;

  if ((event.key === 'p' || event.key === 'P') && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    const id = activeItem.dataset.themeId;
    togglePin(id, `.theme-item[data-theme-id="${CSS.escape(id)}"]`);
    return;
  }

  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const items = [...dom.themeGrid.querySelectorAll('.theme-item')];
  if (!items.length) return;
  const current = items.indexOf(activeItem);
  if (current < 0) return;
  event.preventDefault();
  let next = current;
  if (event.key === 'ArrowRight') next = Math.min(items.length - 1, current + 1);
  else if (event.key === 'ArrowLeft') next = Math.max(0, current - 1);
  else if (event.key === 'ArrowDown') next = Math.min(items.length - 1, current + 2);
  else if (event.key === 'ArrowUp') next = Math.max(0, current - 2);
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = items.length - 1;
  const targetId = items[next].dataset.themeId;
  selectTheme(targetId);
  dom.themeGrid.querySelector(`.theme-item[data-theme-id="${CSS.escape(targetId)}"]`)?.focus();
});

dom.customCard.addEventListener('click', () => {
  if (ui.customEntry?.recipe) selectTheme(CUSTOM_THEME_ID);
});

dom.customClear.addEventListener('click', async () => {
  const copy = getCopy(ui.lang);
  ui.userChangedSelection = true;
  ui.customEntry = null;
  if (ui.selectedId === CUSTOM_THEME_ID) {
    ui.selectedId = THEMES[0]?.id ?? '';
  }
  ui.importNotice = { tone: 'ok', text: copy.importCleared };
  renderAll();
  await saveState(resolveExtensionApi(), {
    customRecipe: null,
    selectedThemeId: ui.selectedId,
  }, { validThemeIds: CATALOG_BY_ID });
});

dom.applyBtn.addEventListener('click', () => {
  runApply();
});

dom.removeBtn.addEventListener('click', async () => {
  if (ui.busy) return;
  const api = resolveExtensionApi();
  ui.busy = 'remove';
  ui.importNotice = null;
  renderActions();
  renderImportFeedback();
  try {
    const tab = await getActiveTab(api) ?? ui.tab;
    ui.tab = tab;
    const result = await removeThemeFromTab(api, tab);
    ui.tabState = {
      status: result.status,
      active: false,
      tabInfo: result.tabInfo,
      error: result.error,
    };
  } finally {
    ui.busy = null;
    renderStatus();
    renderHero();
    renderActions();
  }
});

dom.importBtn.addEventListener('click', () => {
  dom.importFile.value = '';
  dom.importFile.click();
});

dom.importFile.addEventListener('change', async () => {
  const file = dom.importFile.files?.[0];
  if (!file) return;
  const copy = getCopy(ui.lang);
  try {
    const recipe = await readImportedRecipeFile(file);
    const name = sanitizeImportLabel(file.name);
    ui.userChangedSelection = true;
    ui.customEntry = { name, recipe };
    ui.selectedId = CUSTOM_THEME_ID;
    ui.importNotice = { tone: 'ok', text: copy.importSuccess(name) };
    renderAll();
    await saveState(resolveExtensionApi(), {
      customRecipe: ui.customEntry,
      selectedThemeId: CUSTOM_THEME_ID,
    }, { validThemeIds: CATALOG_BY_ID });
  } catch (error) {
    let message = copy.importErrors['read-failed'];
    if (error instanceof RecipeImportError) {
      const formatter = copy.importErrors[error.code];
      message = typeof formatter === 'function' ? formatter(error.message) : (formatter || message);
    }
    ui.importNotice = { tone: 'error', text: message };
    renderImportFeedback();
  }
});

async function init() {
  const api = resolveExtensionApi();
  const saved = await loadState(api, { validThemeIds: CATALOG_BY_ID });
  if (saved.lang) ui.lang = saved.lang;
  if (Array.isArray(saved.pinnedThemes)) {
    ui.pinnedThemes = saved.pinnedThemes.filter(id => CATALOG_BY_ID.has(id));
  }
  if (MODE_IDS.includes(saved.modeOverride)) {
    ui.modeOverride = saved.modeOverride;
  }
  ui.siteThemes = saved.siteThemes || {};
  if (saved.customRecipe?.recipe) {
    // Re-validate persisted custom recipe in case storage was edited externally.
    try {
      const verified = parseImportedRecipe(JSON.stringify(saved.customRecipe.recipe));
      ui.customEntry = { name: sanitizeImportLabel(saved.customRecipe.name), recipe: verified };
    } catch {
      ui.customEntry = null;
    }
  }
  if (saved.selectedThemeId === CUSTOM_THEME_ID && ui.customEntry) {
    ui.selectedId = CUSTOM_THEME_ID;
  } else if (saved.selectedThemeId && CATALOG_BY_ID.has(saved.selectedThemeId)) {
    ui.selectedId = saved.selectedThemeId;
  }
  renderAll();

  ui.tab = await getActiveTab(api);
  ui.tabState = await probeTabState(api, ui.tab, saved);
  const rememberedSiteTheme = getSiteTheme(ui.siteThemes, ui.tabState.tabInfo?.origin, CATALOG_BY_ID);
  if (rememberedSiteTheme && !ui.userChangedSelection) {
    ui.selectedId = rememberedSiteTheme;
    renderHero();
    renderStudioLink();
    renderCustomSlot();
    renderCatalog();
  } else {
    renderHero();
  }
  renderStatus();
  renderActions();
}

init();

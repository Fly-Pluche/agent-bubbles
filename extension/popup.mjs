import { THEMES } from './catalog.mjs';
import {
  applyThemeToTab,
  getActiveTab,
  loadState,
  probeTabState,
  removeThemeFromTab,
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
const CATALOG_BY_ID = new Map(THEMES.map(theme => [theme.id, theme]));
const AVATAR_BY_PERSONA = new Map();
for (const theme of THEMES) {
  if (theme.previewPersona && theme.avatar && !AVATAR_BY_PERSONA.has(theme.previewPersona)) {
    AVATAR_BY_PERSONA.set(theme.previewPersona, theme.avatar);
  }
}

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
  selectedLabel: document.getElementById('selected-label'),
  selectedName: document.getElementById('selected-name'),
  previewUser: document.getElementById('preview-user'),
  previewAssistant: document.getElementById('preview-assistant'),
  heroTags: document.getElementById('hero-tags'),
  applyBtn: document.getElementById('apply-btn'),
  removeBtn: document.getElementById('remove-btn'),
  customSlot: document.getElementById('custom-slot'),
  customCard: document.getElementById('custom-card'),
  customChip: document.getElementById('custom-chip'),
  customName: document.getElementById('custom-name'),
  customBadge: document.getElementById('custom-badge'),
  customClear: document.getElementById('custom-clear'),
  themeListTitle: document.getElementById('theme-list-title'),
  themeCount: document.getElementById('theme-count'),
  themeGrid: document.getElementById('theme-grid'),
  importFeedback: document.getElementById('import-feedback'),
  importBtn: document.getElementById('import-btn'),
  importFile: document.getElementById('import-file'),
  refreshNote: document.getElementById('refresh-note'),
};

const ui = {
  lang: detectLang(globalThis.navigator?.language),
  selectedId: THEMES[0]?.id ?? '',
  customEntry: null,
  tab: null,
  tabState: { status: 'checking', active: false, tabInfo: { supported: false, hostLabel: null } },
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

  // Style primary Apply button with the selected theme's real accent while guaranteeing readable ink.
  dom.applyBtn.style.setProperty('--btn-bg', sw2);
  dom.applyBtn.style.setProperty('--btn-ink', contrastInk(sw2));

  dom.selectedLabel.textContent = copy.selectedLabel;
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
  dom.themeListTitle.textContent = copy.themeListTitle;
  dom.themeCount.textContent = String(THEMES.length);
  dom.themeGrid.setAttribute('aria-label', copy.themeListAria);

  const selectedInCatalog = CATALOG_BY_ID.has(ui.selectedId);
  const fragment = document.createDocumentFragment();
  THEMES.forEach((theme, index) => {
    const selected = ui.selectedId === theme.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-item';
    btn.role = 'radio';
    btn.dataset.themeId = theme.id;
    btn.setAttribute('aria-checked', String(selected));
    btn.tabIndex = selected || (!selectedInCatalog && index === 0) ? 0 : -1;
    btn.style.setProperty('--item-sw-0', theme.swatches[0]);
    btn.style.setProperty('--item-sw-1', theme.swatches[1]);
    btn.style.setProperty('--item-sw-2', theme.swatches[2]);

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
    label.textContent = themeDisplayName(theme);

    const check = document.createElement('span');
    check.className = 'theme-check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = '✓';

    btn.append(chip, label, check);
    fragment.append(btn);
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
}

function renderAll() {
  renderChrome();
  renderStatus();
  renderHero();
  renderActions();
  renderCustomSlot();
  renderCatalog();
  renderImportFeedback();
}

async function selectTheme(id) {
  if (id !== CUSTOM_THEME_ID && !CATALOG_BY_ID.has(id)) return;
  ui.selectedId = id;
  ui.importNotice = null;
  renderHero();
  renderCustomSlot();
  renderCatalog();
  renderImportFeedback();
  await saveState(globalThis.chrome, { selectedThemeId: id });
}

dom.langSwitch.addEventListener('click', async event => {
  const btn = event.target.closest('.lang-btn');
  if (!btn) return;
  const next = btn.dataset.lang === 'zh' ? 'zh' : 'en';
  if (next === ui.lang) return;
  ui.lang = next;
  ui.importNotice = null;
  renderAll();
  await saveState(globalThis.chrome, { lang: next });
});

dom.themeGrid.addEventListener('click', event => {
  const item = event.target.closest('.theme-item');
  if (!item) return;
  selectTheme(item.dataset.themeId);
});

dom.themeGrid.addEventListener('keydown', event => {
  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const items = [...dom.themeGrid.querySelectorAll('.theme-item')];
  if (!items.length) return;
  const current = items.indexOf(document.activeElement);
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
  dom.themeGrid.querySelector(`[data-theme-id="${CSS.escape(targetId)}"]`)?.focus();
});

dom.customCard.addEventListener('click', () => {
  if (ui.customEntry?.recipe) selectTheme(CUSTOM_THEME_ID);
});

dom.customClear.addEventListener('click', async () => {
  const copy = getCopy(ui.lang);
  ui.customEntry = null;
  if (ui.selectedId === CUSTOM_THEME_ID) {
    ui.selectedId = THEMES[0]?.id ?? '';
  }
  ui.importNotice = { tone: 'ok', text: copy.importCleared };
  renderAll();
  await saveState(globalThis.chrome, {
    customRecipe: null,
    selectedThemeId: ui.selectedId,
  });
});

dom.applyBtn.addEventListener('click', async () => {
  if (ui.busy) return;
  const selection = currentSelection();
  ui.busy = 'apply';
  ui.importNotice = null;
  renderActions();
  renderImportFeedback();
  try {
    const tab = await getActiveTab(globalThis.chrome) ?? ui.tab;
    ui.tab = tab;
    const result = await applyThemeToTab(globalThis.chrome, tab, selection.recipe, {
      themeId: selection.id,
    });
    ui.tabState = {
      status: result.status,
      active: result.ok && result.status === 'active',
      tabInfo: result.tabInfo,
      error: result.error,
    };
  } finally {
    ui.busy = null;
    renderStatus();
    renderActions();
  }
});

dom.removeBtn.addEventListener('click', async () => {
  if (ui.busy) return;
  ui.busy = 'remove';
  ui.importNotice = null;
  renderActions();
  renderImportFeedback();
  try {
    const tab = await getActiveTab(globalThis.chrome) ?? ui.tab;
    ui.tab = tab;
    const result = await removeThemeFromTab(globalThis.chrome, tab);
    ui.tabState = {
      status: result.status,
      active: false,
      tabInfo: result.tabInfo,
      error: result.error,
    };
  } finally {
    ui.busy = null;
    renderStatus();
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
    ui.customEntry = { name, recipe };
    ui.selectedId = CUSTOM_THEME_ID;
    ui.importNotice = { tone: 'ok', text: copy.importSuccess(name) };
    renderAll();
    await saveState(globalThis.chrome, {
      customRecipe: ui.customEntry,
      selectedThemeId: CUSTOM_THEME_ID,
    });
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
  const saved = await loadState(globalThis.chrome);
  if (saved.lang) ui.lang = saved.lang;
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

  ui.tab = await getActiveTab(globalThis.chrome);
  ui.tabState = await probeTabState(globalThis.chrome, ui.tab, saved);
  renderStatus();
  renderActions();
}

init();

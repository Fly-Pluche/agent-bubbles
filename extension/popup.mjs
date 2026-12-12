import { THEMES } from './catalog.mjs';
import {
  DEFAULT_QUICK_OVERRIDES,
  STUDIO_BASE_URL,
  applyPopupOverrides,
  applyThemeToTab,
  buildStudioThemeUrl,
  copyTextWithFallback,
  countActiveQuickOverrides,
  getActiveTab,
  getSiteTheme,
  hasActiveQuickOverrides,
  loadState,
  probeTabState,
  removeThemeFromTab,
  resolveExtensionApi,
  sanitizeQuickOverrides,
  saveState,
} from './controller.mjs';
import { detectLang, getCopy } from './i18n.mjs';
import {
  RecipeImportError,
  buildStudioShareUrl,
  deriveRecipeSwatches,
  parseImportedRecipe,
  parseRecipeOrShareInput,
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
  popup: document.querySelector('.popup'),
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
  miniPreview: document.getElementById('theme-mini-preview'),
  previewUser: document.getElementById('preview-user'),
  previewAssistant: document.getElementById('preview-assistant'),
  previewComposer: document.getElementById('preview-composer'),
  previewComposerText: document.getElementById('preview-composer-text'),
  heroTags: document.getElementById('hero-tags'),
  applyBtn: document.getElementById('apply-btn'),
  removeBtn: document.getElementById('remove-btn'),
  modeLabel: document.getElementById('mode-label'),
  modeSwitch: document.getElementById('mode-switch'),
  modeButtons: [...document.querySelectorAll('.mode-btn')],
  finetuneToggleBtn: document.getElementById('finetune-toggle-btn'),
  finetuneToggleLabel: document.getElementById('finetune-toggle-label'),
  finetuneBadge: document.getElementById('finetune-badge'),
  finetunePanel: document.getElementById('finetune-panel'),
  finetuneOpacityLabel: document.getElementById('finetune-opacity-label'),
  finetuneOpacityValue: document.getElementById('finetune-opacity-value'),
  finetuneOpacity: document.getElementById('finetune-opacity'),
  finetuneBlurLabel: document.getElementById('finetune-blur-label'),
  finetuneBlurValue: document.getElementById('finetune-blur-value'),
  finetuneBlur: document.getElementById('finetune-blur'),
  finetuneZen: document.getElementById('finetune-zen'),
  finetuneMascotOff: document.getElementById('finetune-mascot-off'),
  finetuneReset: document.getElementById('finetune-reset'),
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
  pastePanel: document.getElementById('paste-panel'),
  pasteInput: document.getElementById('paste-input'),
  pasteApplyBtn: document.getElementById('paste-apply-btn'),
  pasteCloseBtn: document.getElementById('paste-close-btn'),
  importFeedback: document.getElementById('import-feedback'),
  importBtn: document.getElementById('import-btn'),
  pasteToggleBtn: document.getElementById('paste-toggle-btn'),
  copyShareBtn: document.getElementById('copy-share-btn'),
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
  quickOverrides: { ...DEFAULT_QUICK_OVERRIDES },
  finetuneOpen: false,
  reapplyPending: false,
  activeFilter: 'all',
  searchQuery: '',
  tab: null,
  tabState: { status: 'checking', active: false, tabInfo: { supported: false, origin: null, hostLabel: null } },
  userChangedSelection: false,
  busy: null,
  importNotice: null,
  pasteOpen: false,
  shareCopied: false,
  shareCopiedTimer: null,
};

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b]
    .map(ch => clamp(Math.round(ch), 0, 255).toString(16).padStart(2, '0'))
    .join('');
}

function mixHex(firstHex, secondHex, weight) {
  const [r1, g1, b1] = hexToRgb(firstHex);
  const [r2, g2, b2] = hexToRgb(secondHex);
  const w = clamp(weight, 0, 1);
  const inv = 1 - w;
  return rgbToHex(r1 * w + r2 * inv, g1 * w + g2 * inv, b1 * w + b2 * inv);
}

function compositeHex(fgHex, bgHex, alpha) {
  return mixHex(fgHex, bgHex, clamp(alpha, 0, 1));
}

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
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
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

function resolveEffectiveMode(item, modeOverride) {
  if (modeOverride === 'dark' || modeOverride === 'light') return modeOverride;
  if (item.recipe?.mode === 'dark' || item.recipe?.mode === 'light') return item.recipe.mode;
  if (item.previewMode === 'dark' || item.previewMode === 'light') return item.previewMode;
  return relativeLuminance(item.swatches?.[0] ?? '#141932') > 0.45 ? 'light' : 'dark';
}

function resolveShapeRadii(shape, composerRadius) {
  switch (shape) {
    case 'pixel':
      return { user: '0px', assistant: '0px', composer: '0px' };
    case 'sharp':
      return { user: '5px 5px 1.5px 5px', assistant: '5px 5px 5px 1.5px', composer: '5px' };
    case 'pill':
      return { user: '999px', assistant: '999px', composer: '999px' };
    case 'paper':
      return { user: '8px 5px 8px 5px', assistant: '8px 5px 8px 5px', composer: '7px' };
    default: {
      const compRadius = typeof composerRadius === 'number' && Number.isFinite(composerRadius)
        ? `${Math.round(clamp(composerRadius * 0.6, 5, 16))}px`
        : '999px';
      return { user: '10px 10px 3px 10px', assistant: '10px 10px 10px 3px', composer: compRadius };
    }
  }
}

function resolvePreviewTokens(item, modeOverride, quickOverrides = null) {
  const [sw0, sw1, sw2, sw3] = item.swatches;
  const overrides = sanitizeQuickOverrides(quickOverrides);
  const effectiveRecipe = applyPopupOverrides(item.recipe, { modeOverride, quickOverrides: overrides });
  const effectiveMode = resolveEffectiveMode({ ...item, recipe: effectiveRecipe }, modeOverride);
  const isDark = effectiveMode === 'dark';
  const naturalLight = relativeLuminance(sw0) > 0.45;
  const surf = effectiveRecipe?.surface ?? {};
  const userCfg = { ...surf, ...(surf.user || {}) };
  const assistantCfg = { ...surf, ...(surf.assistant || {}) };
  const composerCfg = { ...surf, ...(surf.composer || {}) };

  const accentFor = cfg => {
    if (cfg.colorSource === 'custom' && typeof cfg.accent === 'string') return cfg.accent;
    if (cfg.colorSource === 'neutral') return isDark ? '#adb3be' : '#737b89';
    if (surf.colorSource === 'custom' && typeof surf.accent === 'string') return surf.accent;
    return sw2;
  };

  const userAccent = accentFor(userCfg);
  const assistantAccent = accentFor(assistantCfg);
  const composerAccent = accentFor(composerCfg);
  const minPreviewOpacity = overrides.opacity !== null ? 0 : 0.34;
  const userOpacity = clamp(Number(userCfg.opacity ?? 0.94), minPreviewOpacity, 1);
  const assistantOpacity = clamp(Number(assistantCfg.opacity ?? 0.92), minPreviewOpacity, 1);
  const composerOpacity = clamp(Number(composerCfg.opacity ?? 0.92), minPreviewOpacity, 1);
  const borderOpacity = clamp(Number(surf.borderOpacity ?? 0.85), 0.14, 1);
  const surfaceBlur = clamp(Math.round(Number(userCfg.blur ?? surf.blur ?? 0)), 0, 24);
  const stageBlur = overrides.blur !== null
    ? Math.round(surfaceBlur * 0.5)
    : Math.max(4, Math.round(surfaceBlur * 0.4));
  const isZen = overrides.zen === true;
  const mascotHidden = effectiveRecipe?.mascot?.enabled === false;

  const heroBg0 = isDark
    ? (!naturalLight ? sw0 : mixHex(userAccent, '#111524', 0.18))
    : (naturalLight ? sw0 : mixHex(userAccent, '#f6f8fd', 0.16));
  const heroBg1 = isDark
    ? (!naturalLight ? sw3 : mixHex(assistantAccent, '#1a2033', 0.22))
    : (naturalLight ? sw3 : mixHex(assistantAccent, '#ffffff', 0.08));
  const heroBorder = isDark
    ? (!naturalLight ? sw1 : mixHex(userAccent, '#3a425c', 0.48))
    : (naturalLight ? sw1 : mixHex(userAccent, '#c6cfe0', 0.42));

  const stageBgSolid = isDark
    ? mixHex(heroBg0, '#090b14', 0.72)
    : mixHex(heroBg0, '#ffffff', 0.64);
  const stageBg = rgba(stageBgSolid, isDark ? 0.68 : 0.82);
  const stageBorder = isDark
    ? rgba(userAccent, 0.28)
    : rgba(mixHex(userAccent, '#64748b', 0.42), 0.26);

  let userSolid;
  if (userCfg.colorSource === 'custom') {
    userSolid = userAccent;
  } else if (userCfg.colorSource === 'neutral') {
    userSolid = isDark ? mixHex(userAccent, '#222738', 0.24) : mixHex(userAccent, '#ffffff', 0.18);
  } else if (isDark) {
    userSolid = mixHex(userAccent, heroBg1, 0.54);
  } else if (['pastel-velvet', 'sakura', 'journal', 'pixel'].includes(surf.palette)) {
    userSolid = mixHex(userAccent, '#ffffff', 0.34);
  } else if (surf.palette === 'default') {
    userSolid = mixHex(userAccent, '#1d2547', 0.82);
  } else {
    userSolid = mixHex(userAccent, '#ffffff', 0.64);
  }
  const userEffective = compositeHex(userSolid, stageBgSolid, userOpacity);
  const userInk = contrastInk(userEffective);
  const userBorder = rgba(
    isDark ? mixHex(userAccent, '#ffffff', 0.68) : mixHex(userAccent, '#22283a', 0.7),
    borderOpacity * (isDark ? 0.56 : 0.36)
  );

  let assistantSolid;
  if (assistantCfg.colorSource === 'custom') {
    assistantSolid = assistantAccent;
  } else if (isDark) {
    assistantSolid = !naturalLight ? sw3 : mixHex(assistantAccent, '#1e2334', 0.16);
  } else {
    assistantSolid = naturalLight ? sw3 : mixHex(assistantAccent, '#ffffff', 0.1);
  }
  const assistantEffective = compositeHex(assistantSolid, stageBgSolid, assistantOpacity);
  const assistantInk = contrastInk(assistantEffective);
  const assistantBorder = rgba(
    isDark ? mixHex(assistantAccent, heroBorder, 0.55) : mixHex(assistantAccent, '#b5bfd4', 0.45),
    borderOpacity * (isDark ? 0.72 : 0.62)
  );

  let composerSolid;
  if (composerCfg.colorSource === 'custom') {
    composerSolid = composerAccent;
  } else if (isDark) {
    composerSolid = mixHex(heroBg0, assistantSolid, 0.45);
  } else {
    composerSolid = mixHex('#ffffff', assistantSolid, 0.68);
  }
  const composerEffective = compositeHex(composerSolid, stageBgSolid, composerOpacity);
  const composerInk = mutedInk(composerEffective);
  const composerBorder = rgba(
    composerAccent,
    clamp(borderOpacity * (isDark ? 0.62 : 0.54), 0.24, 0.9)
  );

  const shape = surf.shape || 'rounded';
  const border = surf.border || 'hairline';
  const radii = resolveShapeRadii(shape, composerCfg.radius);
  const flippedPolarity = isDark === naturalLight;

  return {
    effectiveMode,
    isDark,
    shape,
    border,
    heroBg0,
    heroBg1,
    heroBorder,
    sceneOpacity: flippedPolarity ? (isDark ? 0.58 : 0.26) : 0.84,
    stageBg,
    stageBorder,
    userBg: rgba(userSolid, userOpacity),
    userInk,
    userBorder,
    assistantBg: rgba(assistantSolid, assistantOpacity),
    assistantInk,
    assistantBorder,
    composerBg: rgba(composerSolid, composerOpacity),
    composerInk,
    composerBorder,
    sendBg: composerAccent,
    sendInk: contrastInk(composerAccent),
    glowColor: rgba(userAccent, isDark ? 0.4 : 0.28),
    radii,
    userOpacity,
    borderOpacity,
    blur: surfaceBlur,
    stageBlur,
    isZen,
    mascotHidden,
  };
}

function renderShareAction() {
  const copy = getCopy(ui.lang);
  const item = currentSelection();
  const label = themeDisplayName(item);
  dom.copyShareBtn.dataset.copied = String(ui.shareCopied);
  dom.copyShareBtn.textContent = ui.shareCopied ? copy.copyShareCopied : copy.copyShare;
  dom.copyShareBtn.setAttribute('aria-label', copy.copyShareAria(label));
  dom.copyShareBtn.title = copy.copyShareAria(label);
}

function renderPastePanel() {
  const copy = getCopy(ui.lang);
  dom.pastePanel.hidden = !ui.pasteOpen;
  dom.pasteToggleBtn.setAttribute('aria-expanded', String(ui.pasteOpen));
  dom.pasteToggleBtn.setAttribute('aria-label', copy.pasteToggleAria);
  dom.pasteToggleBtn.textContent = copy.pasteToggle;
  dom.pasteInput.placeholder = copy.pastePlaceholder;
  dom.pasteInput.setAttribute('aria-label', copy.pasteInputAria);
  dom.pasteApplyBtn.textContent = copy.pasteApply;
  dom.pasteCloseBtn.setAttribute('aria-label', copy.pasteCancelAria);
  dom.pasteCloseBtn.title = copy.pasteCancelAria;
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
  renderShareAction();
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
  const preview = resolvePreviewTokens(item, ui.modeOverride, ui.quickOverrides);
  const ink = contrastInk(preview.heroBg0);
  const isLightCanvas = ink === '#111622';
  const showScene = Boolean(item.scene) && !preview.isZen;
  const showCompanion = Boolean(item.avatar) && !preview.mascotHidden && !preview.isZen;

  dom.heroCard.dataset.sceneStyle = preview.isZen ? 'clean' : (item.sceneStyle || 'clean');
  dom.heroCard.dataset.previewMode = preview.effectiveMode;
  dom.heroCard.dataset.zen = String(preview.isZen);
  dom.heroCard.style.setProperty('--sw-0', sw0);
  dom.heroCard.style.setProperty('--sw-1', sw1);
  dom.heroCard.style.setProperty('--sw-2', sw2);
  dom.heroCard.style.setProperty('--sw-3', sw3);
  dom.heroCard.style.setProperty('--hero-bg-0', preview.heroBg0);
  dom.heroCard.style.setProperty('--hero-bg-1', preview.heroBg1);
  dom.heroCard.style.setProperty('--hero-border', preview.heroBorder);
  dom.heroCard.style.setProperty('--hero-scene-opacity', String(preview.sceneOpacity));
  dom.heroCard.style.setProperty('--hero-ink', ink);
  dom.heroCard.style.setProperty('--hero-muted', mutedInk(preview.heroBg0));
  dom.heroCard.style.setProperty('--hero-accent-ink', contrastInk(sw2));
  dom.heroCard.style.setProperty('--hero-card-ink', contrastInk(sw3));
  dom.heroCard.style.setProperty('--hero-scrim', rgba(preview.heroBg0, showScene ? (isLightCanvas ? 0.8 : 0.72) : 0.08));
  dom.heroCard.style.setProperty('--hero-scrim-soft', rgba(preview.heroBg0, showScene ? (isLightCanvas ? 0.34 : 0.22) : 0));
  dom.heroCard.style.setProperty('--hero-pill-bg', rgba(preview.heroBg0, isLightCanvas ? 0.78 : 0.56));
  dom.heroCard.style.setProperty('--hero-pill-border', isLightCanvas ? 'rgba(17, 22, 34, 0.18)' : 'rgba(255, 255, 255, 0.22)');

  dom.miniPreview.dataset.previewMode = preview.effectiveMode;
  dom.miniPreview.dataset.surfaceShape = preview.shape;
  dom.miniPreview.dataset.surfaceBorder = preview.border;
  dom.miniPreview.dataset.surfaceBlur = String(preview.blur);
  dom.miniPreview.dataset.zen = String(preview.isZen);
  dom.miniPreview.style.setProperty('--preview-stage-bg', preview.stageBg);
  dom.miniPreview.style.setProperty('--preview-stage-border', preview.stageBorder);
  dom.miniPreview.style.setProperty('--preview-stage-blur', `${preview.stageBlur}px`);
  dom.miniPreview.style.setProperty('--preview-user-bg', preview.userBg);
  dom.miniPreview.style.setProperty('--preview-user-ink', preview.userInk);
  dom.miniPreview.style.setProperty('--preview-user-border', preview.userBorder);
  dom.miniPreview.style.setProperty('--preview-user-radius', preview.radii.user);
  dom.miniPreview.style.setProperty('--preview-assistant-bg', preview.assistantBg);
  dom.miniPreview.style.setProperty('--preview-assistant-ink', preview.assistantInk);
  dom.miniPreview.style.setProperty('--preview-assistant-border', preview.assistantBorder);
  dom.miniPreview.style.setProperty('--preview-assistant-radius', preview.radii.assistant);
  dom.miniPreview.style.setProperty('--preview-composer-bg', preview.composerBg);
  dom.miniPreview.style.setProperty('--preview-composer-ink', preview.composerInk);
  dom.miniPreview.style.setProperty('--preview-composer-border', preview.composerBorder);
  dom.miniPreview.style.setProperty('--preview-composer-radius', preview.radii.composer);
  dom.miniPreview.style.setProperty('--preview-send-bg', preview.sendBg);
  dom.miniPreview.style.setProperty('--preview-send-ink', preview.sendInk);
  dom.miniPreview.style.setProperty('--preview-glow-color', preview.glowColor);
  dom.miniPreview.style.setProperty('--preview-surface-opacity', String(preview.userOpacity));
  dom.miniPreview.style.setProperty('--preview-surface-blur', `${preview.blur}px`);
  dom.miniPreview.style.setProperty('--preview-border-opacity', String(preview.borderOpacity));

  if (showScene) {
    dom.heroScene.src = item.scene;
    dom.heroScene.hidden = false;
  } else {
    dom.heroScene.removeAttribute('src');
    dom.heroScene.hidden = true;
  }

  if (showCompanion) {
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
  dom.previewComposerText.textContent = copy.previewComposer;

  dom.heroTags.replaceChildren();
  const tagList = item.isCustom
    ? [copy.customBadge, item.recipe.basePreset]
    : (item.tags || []).map(tag => copy.tags[tag] || tag);
  if (preview.isZen) tagList.push(copy.finetuneZenTag);
  if (preview.mascotHidden && !preview.isZen) tagList.push(copy.finetuneMascotHiddenTag);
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

function renderFineTune() {
  const copy = getCopy(ui.lang);
  const item = currentSelection();
  const surf = item.recipe?.surface ?? {};
  const overrides = sanitizeQuickOverrides(ui.quickOverrides);
  const activeCount = countActiveQuickOverrides(overrides);

  dom.finetuneToggleLabel.textContent = copy.finetuneToggle;
  dom.finetuneToggleBtn.setAttribute('aria-expanded', String(ui.finetuneOpen));
  dom.finetuneToggleBtn.setAttribute('aria-label', copy.finetuneToggleAria);
  dom.finetuneToggleBtn.title = copy.finetuneToggleAria;
  dom.finetuneToggleBtn.dataset.active = String(activeCount > 0);
  dom.finetuneBadge.textContent = String(activeCount);
  dom.finetuneBadge.hidden = activeCount === 0;

  dom.popup.dataset.finetuneOpen = String(ui.finetuneOpen);
  dom.finetunePanel.hidden = !ui.finetuneOpen;
  dom.finetunePanel.setAttribute('aria-label', copy.finetunePanelAria);

  const defaultOpacityPct = Math.round(clamp(Number(surf.opacity ?? 0.94), 0, 1) * 100);
  const opacityAuto = overrides.opacity === null;
  const opacityPct = opacityAuto ? defaultOpacityPct : Math.round(overrides.opacity * 100);
  const opacityText = opacityAuto ? copy.finetuneAuto : copy.finetunePercent(opacityPct);
  dom.finetuneOpacityLabel.textContent = copy.finetuneOpacity;
  dom.finetuneOpacityValue.textContent = opacityText;
  dom.finetuneOpacityValue.dataset.auto = String(opacityAuto);
  dom.finetuneOpacity.value = String(opacityPct);
  dom.finetuneOpacity.dataset.auto = String(opacityAuto);
  dom.finetuneOpacity.setAttribute('aria-valuetext', opacityText);

  const defaultBlurPx = Math.round(clamp(Number(surf.blur ?? 0), 0, 24));
  const blurAuto = overrides.blur === null;
  const blurPx = blurAuto ? defaultBlurPx : overrides.blur;
  const blurText = blurAuto ? copy.finetuneAuto : copy.finetunePx(blurPx);
  dom.finetuneBlurLabel.textContent = copy.finetuneBlur;
  dom.finetuneBlurValue.textContent = blurText;
  dom.finetuneBlurValue.dataset.auto = String(blurAuto);
  dom.finetuneBlur.value = String(blurPx);
  dom.finetuneBlur.dataset.auto = String(blurAuto);
  dom.finetuneBlur.setAttribute('aria-valuetext', blurText);

  const zenOn = overrides.zen === true;
  dom.finetuneZen.setAttribute('aria-pressed', String(zenOn));
  dom.finetuneZen.textContent = zenOn ? copy.finetuneZenOn : copy.finetuneZenAuto;
  dom.finetuneZen.title = copy.finetuneZenLabel;

  const mascotHide = overrides.mascotOff === true;
  dom.finetuneMascotOff.setAttribute('aria-pressed', String(mascotHide));
  dom.finetuneMascotOff.textContent = mascotHide ? copy.finetuneMascotHide : copy.finetuneMascotAuto;
  dom.finetuneMascotOff.title = copy.finetuneMascotLabel;

  dom.finetuneReset.textContent = copy.finetuneReset;
  dom.finetuneReset.setAttribute('aria-label', copy.finetuneResetAria);
  dom.finetuneReset.title = copy.finetuneResetAria;
  dom.finetuneReset.disabled = activeCount === 0;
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
  renderPastePanel();
  renderStudioLink();
}

function renderAll() {
  renderChrome();
  renderStatus();
  renderHero();
  renderActions();
  renderModeSwitch();
  renderFineTune();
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
  renderFineTune();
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
      quickOverrides: ui.quickOverrides,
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
  renderHero();
  await saveState(resolveExtensionApi(), { modeOverride: nextMode }, { validThemeIds: CATALOG_BY_ID });
  if (ui.tabState.active && ui.tabState.tabInfo?.supported && !ui.busy) {
    await runApply();
  }
}

function setFineTuneOpen(nextOpen, { restoreToggleFocus = false } = {}) {
  ui.finetuneOpen = Boolean(nextOpen);
  if (ui.finetuneOpen && ui.pasteOpen) {
    ui.pasteOpen = false;
    renderPastePanel();
  }
  renderFineTune();
  if (!ui.finetuneOpen && restoreToggleFocus) {
    dom.finetuneToggleBtn.focus();
  }
}

async function updateQuickOverrides(patch) {
  const next = sanitizeQuickOverrides({ ...ui.quickOverrides, ...patch });
  ui.quickOverrides = next;
  renderHero();
  renderFineTune();
  renderStudioLink();
  await saveState(resolveExtensionApi(), { quickOverrides: next }, { validThemeIds: CATALOG_BY_ID });
  if (!ui.tabState.active || !ui.tabState.tabInfo?.supported) return;
  if (ui.busy) {
    ui.reapplyPending = true;
    return;
  }
  await runApply();
  while (ui.reapplyPending && ui.tabState.active && ui.tabState.tabInfo?.supported && !ui.busy) {
    ui.reapplyPending = false;
    await runApply();
  }
}

async function resetQuickOverrides() {
  if (!hasActiveQuickOverrides(ui.quickOverrides)) return;
  await updateQuickOverrides({ ...DEFAULT_QUICK_OVERRIDES });
}

function formatImportError(error, copy) {
  let message = copy.importErrors['read-failed'];
  if (error instanceof RecipeImportError) {
    const formatter = copy.importErrors[error.code];
    message = typeof formatter === 'function' ? formatter(error.message) : (formatter || message);
  }
  return message;
}

function setPasteOpen(nextOpen, { focusInput = false, restoreToggleFocus = false } = {}) {
  ui.pasteOpen = Boolean(nextOpen);
  if (ui.pasteOpen && ui.finetuneOpen) {
    ui.finetuneOpen = false;
    renderFineTune();
  }
  renderPastePanel();
  if (ui.pasteOpen && focusInput) {
    dom.pasteInput.focus();
    dom.pasteInput.select();
  } else if (!ui.pasteOpen && restoreToggleFocus) {
    dom.pasteToggleBtn.focus();
  }
}

async function runPasteImport() {
  const copy = getCopy(ui.lang);
  try {
    const parsed = await parseRecipeOrShareInput(dom.pasteInput.value);
    ui.userChangedSelection = true;
    ui.customEntry = { name: parsed.name, recipe: parsed.recipe };
    ui.selectedId = CUSTOM_THEME_ID;
    ui.pasteOpen = false;
    dom.pasteInput.value = '';
    const noticeText = parsed.source === 'share'
      ? (parsed.omitted.length ? copy.shareImportSuccessOmitted(parsed.name) : copy.shareImportSuccess(parsed.name))
      : copy.importSuccess(parsed.name);
    ui.importNotice = { tone: 'ok', text: noticeText };
    renderAll();
    await saveState(resolveExtensionApi(), {
      customRecipe: ui.customEntry,
      selectedThemeId: CUSTOM_THEME_ID,
    }, { validThemeIds: CATALOG_BY_ID });
  } catch (error) {
    ui.importNotice = { tone: 'error', text: formatImportError(error, copy) };
    renderImportFeedback();
  }
}

async function runCopyShareLink() {
  const copy = getCopy(ui.lang);
  const selection = currentSelection();
  const label = themeDisplayName(selection);
  try {
    const effectiveRecipe = applyPopupOverrides(selection.recipe, {
      modeOverride: ui.modeOverride,
      quickOverrides: ui.quickOverrides,
    });
    const shared = await buildStudioShareUrl(effectiveRecipe, STUDIO_BASE_URL);
    const copied = await copyTextWithFallback(shared.url);
    if (copied.ok) {
      if (ui.shareCopiedTimer) clearTimeout(ui.shareCopiedTimer);
      ui.shareCopied = true;
      renderShareAction();
      ui.shareCopiedTimer = setTimeout(() => {
        ui.shareCopied = false;
        ui.shareCopiedTimer = null;
        renderShareAction();
      }, 1800);
      ui.importNotice = {
        tone: 'ok',
        text: shared.omitted.length ? copy.shareCopiedOmitted(label) : copy.shareCopied(label),
      };
      renderImportFeedback();
      return;
    }
    dom.pasteInput.value = shared.url;
    setPasteOpen(true, { focusInput: true });
    ui.importNotice = { tone: 'ok', text: copy.shareCopyManual };
    renderImportFeedback();
  } catch {
    ui.importNotice = { tone: 'error', text: copy.shareCopyFailed };
    renderImportFeedback();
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

dom.finetuneToggleBtn.addEventListener('click', () => {
  setFineTuneOpen(!ui.finetuneOpen);
});

dom.finetunePanel.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    setFineTuneOpen(false, { restoreToggleFocus: true });
  }
});

function handleOpacityInput() {
  const pct = clamp(Math.round(Number(dom.finetuneOpacity.value)), 0, 100);
  const next = pct / 100;
  if (ui.quickOverrides.opacity === next) return;
  updateQuickOverrides({ opacity: next });
}

function handleBlurInput() {
  const px = clamp(Math.round(Number(dom.finetuneBlur.value)), 0, 24);
  if (ui.quickOverrides.blur === px) return;
  updateQuickOverrides({ blur: px });
}

dom.finetuneOpacity.addEventListener('input', handleOpacityInput);
dom.finetuneOpacity.addEventListener('change', handleOpacityInput);

dom.finetuneBlur.addEventListener('input', handleBlurInput);
dom.finetuneBlur.addEventListener('change', handleBlurInput);

dom.finetuneZen.addEventListener('click', () => {
  updateQuickOverrides({ zen: ui.quickOverrides.zen === true ? null : true });
});

dom.finetuneMascotOff.addEventListener('click', () => {
  updateQuickOverrides({ mascotOff: ui.quickOverrides.mascotOff === true ? null : true });
});

dom.finetuneReset.addEventListener('click', () => {
  resetQuickOverrides();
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

dom.pasteToggleBtn.addEventListener('click', () => {
  setPasteOpen(!ui.pasteOpen, { focusInput: !ui.pasteOpen });
});

dom.pasteCloseBtn.addEventListener('click', () => {
  setPasteOpen(false, { restoreToggleFocus: true });
});

dom.pasteApplyBtn.addEventListener('click', () => {
  runPasteImport();
});

dom.pasteInput.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    setPasteOpen(false, { restoreToggleFocus: true });
    return;
  }
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    runPasteImport();
  }
});

dom.copyShareBtn.addEventListener('click', () => {
  runCopyShareLink();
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
    ui.importNotice = { tone: 'error', text: formatImportError(error, copy) };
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
  ui.quickOverrides = sanitizeQuickOverrides(saved.quickOverrides);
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
    renderFineTune();
    renderStudioLink();
    renderCustomSlot();
    renderCatalog();
  } else {
    renderHero();
    renderFineTune();
  }
  renderStatus();
  renderActions();
}

init();

import { auditRecipeContrast } from '../src/core/contrast.mjs';
import {
  HARMONY_RULES,
  HARMONY_VIBES,
  generateHarmonyTheme,
  oklchToHex,
  srgbToOklch,
} from '../src/core/harmony.mjs';
import { THEMES } from './catalog.mjs';
import {
  DEFAULT_QUICK_OVERRIDES,
  HOST_LABELS,
  MAX_CUSTOM_NAME_LENGTH,
  MAX_CUSTOM_RECIPES,
  STUDIO_BASE_URL,
  addCustomRecipe,
  applyPopupOverrides,
  applyThemeToTab,
  buildStudioThemeUrl,
  classifyTabCompatibility,
  copyTextWithFallback,
  countActiveQuickOverrides,
  createCustomRecipeId,
  deleteCustomRecipe,
  disableSitePersistence,
  enableSitePersistence,
  getActiveTab,
  getSiteTheme,
  hasActiveQuickOverrides,
  isCustomThemeId,
  loadState,
  probeTabState,
  reconcilePersistedOrigins,
  removeThemeFromTab,
  renameCustomRecipe,
  resolveExtensionApi,
  revokeAllSitePersistence,
  sanitizeQuickOverrides,
  saveState,
  syncPersistedSiteRecipe,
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

const FILTER_IDS = Object.freeze(['all', 'pinned', 'custom', 'dark', 'light', 'atmospheric', 'minimal']);
const MODE_IDS = Object.freeze(['auto', 'dark', 'light']);
const SEED_CONTRAST_TARGETS = Object.freeze(['AA', 'AAA']);
const SEED_HEX_RE = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const SEED_PRESETS = Object.freeze([
  Object.freeze({ hex: '#7c3aed', nameEn: 'Violet', nameZh: '紫罗兰' }),
  Object.freeze({ hex: '#0ea5e9', nameEn: 'Ocean', nameZh: '海天蓝' }),
  Object.freeze({ hex: '#10b981', nameEn: 'Emerald', nameZh: '翡翠绿' }),
  Object.freeze({ hex: '#f43f5e', nameEn: 'Rose', nameZh: '玫瑰红' }),
  Object.freeze({ hex: '#f59e0b', nameEn: 'Amber', nameZh: '琥珀金' }),
  Object.freeze({ hex: '#ec4899', nameEn: 'Sakura', nameZh: '樱花粉' }),
]);
const SEED_PRESET_BY_HEX = new Map(SEED_PRESETS.map(preset => [preset.hex, preset]));
const SVG_NS = 'http://www.w3.org/2000/svg';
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
  hostCompatBadge: document.getElementById('host-compat-badge'),
  persistBar: document.getElementById('persist-bar'),
  persistLabel: document.getElementById('persist-label'),
  persistToggle: document.getElementById('persist-toggle'),
  persistState: document.getElementById('persist-state'),
  persistSitesDetails: document.getElementById('persist-sites-details'),
  persistSitesSummary: document.getElementById('persist-sites-summary'),
  persistSitesList: document.getElementById('persist-sites-list'),
  revokeAllPersistBtn: document.getElementById('revoke-all-persist-btn'),
  heroCard: document.getElementById('hero-card'),
  heroScene: document.getElementById('hero-scene'),
  heroCompanion: document.getElementById('hero-companion'),
  heroMascot: document.getElementById('hero-mascot'),
  heroPinBtn: document.getElementById('hero-pin-btn'),
  selectedLabel: document.getElementById('selected-label'),
  siteThemeHint: document.getElementById('site-theme-hint'),
  selectedName: document.getElementById('selected-name'),
  miniPreview: document.getElementById('theme-mini-preview'),
  previewModeLabel: document.getElementById('preview-mode-label'),
  previewWcagBadge: document.getElementById('preview-wcag-badge'),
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
  finetuneQuickReset: document.getElementById('finetune-quick-reset'),
  seedToggle: document.getElementById('seed-toggle'),
  seedToggleLabel: document.getElementById('seed-toggle-label'),
  seedDrawer: document.getElementById('seed-drawer'),
  seedDrawerTitle: document.getElementById('seed-drawer-title'),
  seedHarmonySwatches: document.getElementById('seed-harmony-swatches'),
  seedClose: document.getElementById('seed-close'),
  seedContrastGroup: document.getElementById('seed-contrast-group'),
  seedContrastButtons: [...document.querySelectorAll('.seed-contrast-btn')],
  seedColorPicker: document.getElementById('seed-color-picker'),
  seedHexInput: document.getElementById('seed-hex-input'),
  seedDotsGroup: document.getElementById('seed-dots'),
  seedDotButtons: [...document.querySelectorAll('.seed-dot')],
  seedRandom: document.getElementById('seed-random'),
  seedRandomLabel: document.getElementById('seed-random-label'),
  seedHarmonyLabel: document.getElementById('seed-harmony-label'),
  seedHarmonyGroup: document.getElementById('seed-harmony-group'),
  seedHarmonyButtons: [...document.querySelectorAll('.seed-pill[data-harmony]')],
  seedVibeLabel: document.getElementById('seed-vibe-label'),
  seedVibeGroup: document.getElementById('seed-vibe-group'),
  seedVibeButtons: [...document.querySelectorAll('.seed-pill[data-vibe]')],
  seedSaveApply: document.getElementById('seed-save-apply'),
  seedCopyLink: document.getElementById('seed-copy-link'),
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
  themeListTitle: document.getElementById('theme-list-title'),
  themeCount: document.getElementById('theme-count'),
  searchInput: document.getElementById('theme-search'),
  searchKbd: document.getElementById('search-kbd'),
  searchClear: document.getElementById('search-clear'),
  filterBar: document.getElementById('filter-bar'),
  filterButtons: [...document.querySelectorAll('.filter-pill')],
  pinnedCount: document.getElementById('pinned-count'),
  customCount: document.getElementById('custom-count'),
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
  highlightedId: THEMES[0]?.id ?? '',
  customRecipes: [],
  renamingCustomId: null,
  copiedCustomId: null,
  copiedCustomTimer: null,
  pinnedThemes: [],
  siteThemes: {},
  persistedOrigins: {},
  modeOverride: 'auto',
  quickOverrides: { ...DEFAULT_QUICK_OVERRIDES },
  finetuneOpen: false,
  seedOpen: false,
  seedHex: '#7c3aed',
  seedHexText: '#7c3aed',
  seedHexInvalid: false,
  seedHarmony: 'analogous',
  seedVibe: 'midnight',
  seedContrast: 'AA',
  seedSynth: null,
  seedCopied: false,
  seedCopiedTimer: null,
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

function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function validateStoredRecipe(raw) {
  return parseImportedRecipe(JSON.stringify(raw));
}

function normalizeSeedHexInput(raw) {
  if (typeof raw !== 'string') return { ok: false, hex: '' };
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64 || !SEED_HEX_RE.test(trimmed)) {
    return { ok: false, hex: '' };
  }
  const digits = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  const full = digits.length === 3
    ? digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2]
    : digits;
  return { ok: true, hex: '#' + full.toLowerCase() };
}

function pickRandomSeedHex(currentHex) {
  let currentHue = null;
  const parsed = normalizeSeedHexInput(currentHex);
  if (parsed.ok) {
    const cur = srgbToOklch(parsed.hex);
    if (cur.c > 0.02) currentHue = cur.h;
  }
  let hue = Math.random() * 360;
  if (currentHue !== null) {
    hue = (currentHue + 45 + Math.random() * 270) % 360;
  }
  const lightness = 0.48 + Math.random() * 0.18;
  const chroma = 0.16 + Math.random() * 0.08;
  const candidate = oklchToHex({ l: lightness, c: chroma, h: hue });
  if (parsed.ok && candidate === parsed.hex) {
    return oklchToHex({ l: 0.56, c: 0.21, h: (hue + 90) % 360 });
  }
  return candidate;
}

function extractModelBindingAccents(recipe, isDark) {
  const bindings = recipe?.mascot?.modelBindings;
  if (!Array.isArray(bindings) || bindings.length < 2) return null;
  const pick = entry => {
    if (!entry || typeof entry !== 'object') return null;
    const candidate = isDark ? (entry.accentDark || entry.accent) : entry.accent;
    return typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate) ? candidate : null;
  };
  const primary = pick(bindings[0]);
  const secondary = pick(bindings[1]);
  if (!primary) return null;
  return { primary, secondary: secondary || primary };
}

function synthesizeSeedPreview() {
  const mode = MODE_IDS.includes(ui.modeOverride) ? ui.modeOverride : 'auto';
  ui.seedSynth = generateHarmonyTheme({
    seed: ui.seedHex,
    harmony: ui.seedHarmony,
    vibe: ui.seedVibe,
    mode,
    contrastTarget: ui.seedContrast,
  });
  return ui.seedSynth;
}

function buildSeedPreviewItem(synth) {
  const effectiveMode = ui.modeOverride === 'light' || ui.modeOverride === 'dark'
    ? ui.modeOverride
    : (synth.recipe.mode === 'light' ? 'light' : 'dark');
  const pal = synth.palette[effectiveMode] || synth.palette.dark;
  const visuals = resolveCustomVisuals(synth.recipe);
  const copy = getCopy(ui.lang);
  const title = ui.lang === 'zh'
    ? `${copy.seedVibes[synth.vibe] || synth.vibe} · ${copy.seedHarmonies[synth.harmony] || synth.harmony} ${synth.seed.toUpperCase()}`
    : synth.recipe.meta.name;
  return {
    id: '__seed_preview__',
    title,
    titleZh: title,
    swatches: [pal.background, pal.secondary, pal.accent, pal.surface],
    tags: [],
    recipe: synth.recipe,
    previewMode: effectiveMode,
    harmonyPalette: pal,
    ...visuals,
    isCustom: true,
    isSeedPreview: true,
  };
}

function getValidThemeIds() {
  const valid = new Set(CATALOG_BY_ID.keys());
  for (const entry of ui.customRecipes) {
    valid.add(entry.id);
  }
  return valid;
}

function findCustomRecipe(id) {
  if (!isCustomThemeId(id)) return null;
  return ui.customRecipes.find(entry => entry.id === id) ?? null;
}

function hasThemeId(id) {
  return CATALOG_BY_ID.has(id) || Boolean(findCustomRecipe(id));
}

function optionDomId(themeId) {
  return `theme-opt-${themeId}`;
}

function createSvgIcon(paths, size = 12) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.5');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  }
  return svg;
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

function resolveEffectiveMode(item, modeOverride) {
  if (modeOverride === 'dark' || modeOverride === 'light') return modeOverride;
  if (item.recipe?.mode === 'dark' || item.recipe?.mode === 'light') return item.recipe.mode;
  if (item.previewMode === 'dark' || item.previewMode === 'light') return item.previewMode;
  return relativeLuminance(item.swatches?.[0] ?? '#141932') > 0.45 ? 'light' : 'dark';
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

function toCustomThemeItem(entry) {
  const baseSwatches = deriveRecipeSwatches(entry.recipe, CATALOG_BY_ID);
  const visuals = resolveCustomVisuals(entry.recipe);
  const previewMode = resolveEffectiveMode({ swatches: baseSwatches, recipe: entry.recipe }, 'auto');
  const swatches = [...baseSwatches];
  if (entry.recipe?.surface?.colorSource === 'follow-model') {
    const accents = extractModelBindingAccents(entry.recipe, previewMode === 'dark');
    if (accents) {
      swatches[1] = accents.secondary;
      swatches[2] = accents.primary;
    }
  }
  const title = entry.name || getCopy(ui.lang).customThemeTitle;
  return {
    id: entry.id,
    title,
    titleZh: title,
    swatches,
    tags: [],
    recipe: entry.recipe,
    previewMode,
    ...visuals,
    isCustom: true,
  };
}

function matchesFilter(theme, filterId, pinnedSet) {
  switch (filterId) {
    case 'pinned':
      return !theme.isCustom && pinnedSet.has(theme.id);
    case 'custom':
      return Boolean(theme.isCustom);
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
  if (theme.isCustom) {
    const modeTerms = theme.previewMode === 'light'
      ? ['light', '浅色', 'bright', 'day']
      : ['dark', '深色', 'night'];
    const haystack = [
      theme.id,
      theme.title,
      theme.recipe?.basePreset,
      theme.recipe?.surface?.palette,
      theme.recipe?.backdrop?.effect,
      theme.recipe?.typingFx?.effect,
      'custom',
      'imported',
      '自定义',
      '已导入',
      ...modeTerms,
    ].filter(Boolean).join(' ').toLowerCase();
    return terms.every(term => haystack.includes(term));
  }
  const haystack = SEARCH_INDEX.get(theme.id) || '';
  return terms.every(term => haystack.includes(term));
}

function getVisibleCatalog() {
  const pinnedSet = new Set(ui.pinnedThemes);
  const terms = ui.searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const customItems = ui.customRecipes
    .map(toCustomThemeItem)
    .filter(item => matchesFilter(item, ui.activeFilter, pinnedSet) && matchesSearch(item, terms));

  let catalogItems = [];
  if (ui.activeFilter !== 'custom') {
    const matched = THEMES.filter(
      theme => matchesFilter(theme, ui.activeFilter, pinnedSet) && matchesSearch(theme, terms)
    );
    if (ui.activeFilter === 'pinned' || !pinnedSet.size) {
      catalogItems = matched;
    } else {
      const pinnedFirst = [];
      const rest = [];
      for (const theme of matched) {
        if (pinnedSet.has(theme.id)) pinnedFirst.push(theme);
        else rest.push(theme);
      }
      catalogItems = [...pinnedFirst, ...rest];
    }
  }

  return {
    customItems,
    catalogItems,
    allItems: [...customItems, ...catalogItems],
  };
}

function currentSelection() {
  const custom = findCustomRecipe(ui.selectedId);
  if (custom?.recipe) {
    return toCustomThemeItem(custom);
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
  const rememberedId = getSiteTheme(ui.siteThemes, tabInfo.origin, getValidThemeIds());
  if (!rememberedId || rememberedId !== ui.selectedId) return null;
  return { origin: tabInfo.origin, hostLabel: tabInfo.hostLabel, themeId: rememberedId };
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

  const bindingAccents = item.isCustom && !item.isSeedPreview && surf.colorSource === 'follow-model'
    ? extractModelBindingAccents(effectiveRecipe, isDark)
    : null;

  const accentFor = (cfg, fallbackAccent = sw2) => {
    if (cfg.colorSource === 'custom' && typeof cfg.accent === 'string') return cfg.accent;
    if (cfg.colorSource === 'neutral') return isDark ? '#adb3be' : '#737b89';
    if (surf.colorSource === 'custom' && typeof surf.accent === 'string') return surf.accent;
    return fallbackAccent;
  };

  const pal = item.isSeedPreview && item.harmonyPalette ? item.harmonyPalette : null;
  const userAccent = pal ? pal.accent : accentFor(userCfg, bindingAccents?.primary ?? sw2);
  const assistantAccent = pal ? pal.secondary : accentFor(assistantCfg, bindingAccents?.secondary ?? sw2);
  const composerAccent = pal ? pal.secondary : accentFor(composerCfg, bindingAccents?.secondary ?? sw2);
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

  const heroBg0 = pal
    ? pal.background
    : isDark
      ? (!naturalLight ? sw0 : mixHex(userAccent, '#111524', 0.18))
      : (naturalLight ? sw0 : mixHex(userAccent, '#f6f8fd', 0.16));
  const heroBg1 = pal
    ? pal.surface
    : isDark
      ? (!naturalLight ? sw3 : mixHex(assistantAccent, '#1a2033', 0.22))
      : (naturalLight ? sw3 : mixHex(assistantAccent, '#ffffff', 0.08));
  const heroBorder = pal
    ? pal.border
    : isDark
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
  if (pal) {
    userSolid = pal.userBubble;
  } else if (userCfg.colorSource === 'custom') {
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
  if (pal) {
    assistantSolid = pal.assistantBubble;
  } else if (assistantCfg.colorSource === 'custom') {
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
  if (pal) {
    composerSolid = pal.composer;
  } else if (composerCfg.colorSource === 'custom') {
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
    effectiveRecipe,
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

function hostCompatMeta() {
  const copy = getCopy(ui.lang);
  const status = ui.tabState.status;
  if (status === 'checking') {
    return {
      compat: 'checking',
      state: 'checking',
      host: '',
      text: copy.hostCompatChecking,
      title: copy.statusChecking,
    };
  }
  const compat = classifyTabCompatibility(ui.tab?.url ?? ui.tabState.tabInfo?.origin ?? '');
  if (ui.tabState.tabInfo?.supported || compat.kind === 'supported') {
    const host = ui.tabState.tabInfo?.hostLabel || compat.hostLabel || 'Chat';
    switch (status) {
      case 'active':
        return { compat: 'supported', state: 'active', host, text: copy.hostCompatActive(host), title: copy.statusActive(host) };
      case 'reloaded':
        return { compat: 'supported', state: 'reloaded', host, text: copy.hostCompatReloaded(host), title: copy.statusReloaded(host) };
      case 'loading':
        return { compat: 'supported', state: 'loading', host, text: copy.hostCompatLoading(host), title: copy.statusLoading(host) };
      case 'no-chat':
        return { compat: 'supported', state: 'no-chat', host, text: copy.hostCompatNoChat(host), title: copy.statusNoChat(host) };
      default:
        return { compat: 'supported', state: 'ready', host, text: copy.hostCompatReady(host), title: copy.statusReady(host) };
    }
  }
  if (compat.kind === 'generic') {
    return {
      compat: 'generic',
      state: 'generic',
      host: compat.hostname || '',
      text: copy.hostCompatGeneric,
      title: copy.hostCompatGenericTitle(compat.hostname),
    };
  }
  return {
    compat: 'restricted',
    state: 'restricted',
    host: '',
    text: copy.hostCompatRestricted,
    title: copy.hostCompatRestrictedTitle,
  };
}

function renderStatus() {
  const { tone, text } = statusMeta();
  dom.statusBar.dataset.tone = tone;
  dom.statusText.textContent = text;

  const badge = hostCompatMeta();
  dom.hostCompatBadge.dataset.compat = badge.compat;
  dom.hostCompatBadge.dataset.state = badge.state;
  dom.hostCompatBadge.dataset.host = badge.host;
  dom.hostCompatBadge.textContent = badge.text;
  dom.hostCompatBadge.title = badge.title;
  dom.hostCompatBadge.setAttribute('aria-label', badge.title);
  renderPersistence();
}

function renderPersistence() {
  const copy = getCopy(ui.lang);
  const tabInfo = ui.tabState.tabInfo;
  const origin = tabInfo?.supported ? tabInfo.origin : null;
  const hostLabel = tabInfo?.supported ? tabInfo.hostLabel : null;
  const isPersisted = Boolean(origin && ui.persistedOrigins?.[origin] === true);

  if (dom.persistBar) {
    dom.persistBar.hidden = !origin;
    if (origin) {
      dom.persistLabel.textContent = isPersisted && hostLabel ? copy.persistLabelOn(hostLabel) : copy.persistLabel;
      dom.persistToggle.setAttribute('aria-checked', String(isPersisted));
      dom.persistToggle.disabled = Boolean(ui.busy);
      dom.persistState.textContent = isPersisted ? copy.persistOn : copy.persistOff;
    }
  }

  const persistedEntries = Object.keys(ui.persistedOrigins || {}).filter(key => ui.persistedOrigins[key] === true);
  if (dom.persistSitesDetails) {
    dom.persistSitesDetails.hidden = persistedEntries.length === 0;
    dom.persistSitesSummary.textContent = copy.persistSitesSummary(persistedEntries.length);
    dom.revokeAllPersistBtn.textContent = copy.persistRevokeAll;
    dom.revokeAllPersistBtn.disabled = Boolean(ui.busy);
    const fragment = document.createDocumentFragment();
    for (const siteOrigin of persistedEntries) {
      const chip = document.createElement('span');
      chip.className = 'persist-site-chip';
      const label = HOST_LABELS[siteOrigin] || siteOrigin;
      const text = document.createElement('span');
      text.textContent = label;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'persist-site-revoke';
      btn.dataset.revokeOrigin = siteOrigin;
      btn.setAttribute('aria-label', copy.persistRevokeOneAria(label));
      btn.textContent = '×';
      chip.append(text, btn);
      fragment.append(chip);
    }
    dom.persistSitesList.replaceChildren(fragment);
  }

  if (dom.refreshNote) {
    dom.refreshNote.textContent = isPersisted && hostLabel
      ? copy.refreshNotePersisted(hostLabel)
      : copy.refreshNote;
  }
}

function renderHero() {
  const copy = getCopy(ui.lang);
  const item = ui.seedOpen && ui.seedSynth ? buildSeedPreviewItem(ui.seedSynth) : currentSelection();
  const [sw0, sw1, sw2, sw3] = item.swatches;
  const preview = resolvePreviewTokens(item, ui.modeOverride, item.isSeedPreview ? null : ui.quickOverrides);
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

  const audit = auditRecipeContrast(preview.effectiveRecipe, { mode: preview.effectiveMode });
  const ratioText = `${audit.minRatio.toFixed(1)}:1`;
  const modeLabel = preview.effectiveMode === 'dark' ? copy.previewModeDark : copy.previewModeLight;
  dom.previewModeLabel.textContent = modeLabel;
  dom.previewWcagBadge.dataset.grade = audit.grade;
  dom.previewWcagBadge.dataset.ok = String(audit.ok);
  dom.previewWcagBadge.dataset.ratio = audit.minRatio.toFixed(2);
  dom.previewWcagBadge.dataset.mode = preview.effectiveMode;
  dom.previewWcagBadge.textContent = `${audit.grade} · ${ratioText}`;
  const wcagSummary = copy.wcagAria(audit.grade, ratioText, modeLabel);
  dom.previewWcagBadge.title = wcagSummary;
  dom.previewWcagBadge.setAttribute('aria-label', wcagSummary);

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

  dom.selectedLabel.textContent = item.isSeedPreview ? copy.seedPreviewLabel : copy.selectedLabel;
  const siteHint = item.isSeedPreview ? null : currentSiteThemeHint();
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
  const tagList = item.isSeedPreview
    ? ['OKLCH', copy.seedHarmonies[ui.seedHarmony] || ui.seedHarmony, copy.seedVibes[ui.seedVibe] || ui.seedVibe, ui.seedContrast]
    : item.isCustom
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
  dom.seedSaveApply.disabled = isBusy;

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

  dom.finetuneQuickReset.textContent = copy.finetuneQuickReset;
  dom.finetuneQuickReset.setAttribute('aria-label', copy.finetuneQuickResetAria);
  dom.finetuneQuickReset.title = copy.finetuneQuickResetAria;
  dom.finetuneQuickReset.hidden = activeCount === 0;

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

function renderSeedDrawer() {
  const copy = getCopy(ui.lang);
  dom.seedToggleLabel.textContent = copy.seedToggle;
  dom.seedToggle.setAttribute('aria-expanded', String(ui.seedOpen));
  dom.seedToggle.setAttribute('aria-label', copy.seedToggleAria);
  dom.seedToggle.title = copy.seedToggleAria;

  dom.popup.dataset.seedOpen = String(ui.seedOpen);
  dom.seedDrawer.hidden = !ui.seedOpen;
  dom.seedDrawer.setAttribute('aria-label', copy.seedDrawerAria);
  dom.seedDrawerTitle.textContent = copy.seedDrawerTitle;
  dom.seedClose.setAttribute('aria-label', copy.seedCloseAria);
  dom.seedClose.title = copy.seedCloseAria;

  dom.seedColorPicker.value = ui.seedHex;
  dom.seedColorPicker.setAttribute('aria-label', copy.seedPickerAria);
  dom.seedColorPicker.title = copy.seedPickerAria;
  if (document.activeElement !== dom.seedHexInput) {
    dom.seedHexInput.value = ui.seedHexText;
  }
  dom.seedHexInput.dataset.invalid = String(ui.seedHexInvalid);
  dom.seedHexInput.setAttribute('aria-invalid', String(ui.seedHexInvalid));
  dom.seedHexInput.setAttribute('aria-label', copy.seedHexAria);

  dom.seedDotsGroup.setAttribute('aria-label', copy.seedPresetsAria);
  for (const btn of dom.seedDotButtons) {
    const hex = (btn.dataset.seed || '').toLowerCase();
    const preset = SEED_PRESET_BY_HEX.get(hex);
    const name = preset ? (ui.lang === 'zh' ? preset.nameZh : preset.nameEn) : hex;
    const active = !ui.seedHexInvalid && hex === ui.seedHex;
    const label = copy.seedPresetAria(name, hex);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }

  dom.seedRandomLabel.textContent = copy.seedRandom;
  dom.seedRandom.setAttribute('aria-label', copy.seedRandomAria);
  dom.seedRandom.title = copy.seedRandomAria;

  dom.seedContrastGroup.setAttribute('aria-label', copy.seedContrastAria);
  for (const btn of dom.seedContrastButtons) {
    const target = btn.dataset.contrast;
    const checked = target === ui.seedContrast;
    btn.setAttribute('aria-checked', String(checked));
    btn.tabIndex = checked ? 0 : -1;
    btn.setAttribute('aria-label', copy.seedContrastOptionAria(target));
    btn.title = copy.seedContrastOptionAria(target);
  }

  dom.seedHarmonyLabel.textContent = copy.seedHarmonyLabel;
  dom.seedHarmonyGroup.setAttribute('aria-label', copy.seedHarmonyAria);
  for (const btn of dom.seedHarmonyButtons) {
    const rule = btn.dataset.harmony;
    const checked = rule === ui.seedHarmony;
    btn.textContent = copy.seedHarmonies[rule] || rule;
    btn.setAttribute('aria-checked', String(checked));
    btn.tabIndex = checked ? 0 : -1;
    btn.title = copy.seedHarmonyFull[rule] || btn.textContent;
  }

  dom.seedVibeLabel.textContent = copy.seedVibeLabel;
  dom.seedVibeGroup.setAttribute('aria-label', copy.seedVibeAria);
  for (const btn of dom.seedVibeButtons) {
    const vibe = btn.dataset.vibe;
    const checked = vibe === ui.seedVibe;
    btn.textContent = copy.seedVibes[vibe] || vibe;
    btn.setAttribute('aria-checked', String(checked));
    btn.tabIndex = checked ? 0 : -1;
  }

  const synth = ui.seedSynth;
  const effectiveMode = ui.modeOverride === 'light' || ui.modeOverride === 'dark'
    ? ui.modeOverride
    : (synth?.recipe?.mode === 'light' ? 'light' : 'dark');
  const pal = synth?.palette?.[effectiveMode] || synth?.palette?.dark || null;

  dom.seedHarmonySwatches.setAttribute('aria-label', copy.seedSwatchesAria);
  if (pal) {
    dom.seedHarmonySwatches.style.setProperty('--seed-sw-accent', pal.accent);
    dom.seedHarmonySwatches.style.setProperty('--seed-sw-secondary', pal.secondary);
    dom.seedHarmonySwatches.style.setProperty('--seed-sw-tertiary', pal.tertiary);
    dom.seedHarmonySwatches.style.setProperty('--seed-sw-companion', pal.companion);
    dom.seedHarmonySwatches.title = `${pal.accent} · ${pal.secondary} · ${pal.tertiary} · ${pal.companion}`;
    dom.seedSaveApply.style.setProperty('--btn-bg', pal.accent);
    dom.seedSaveApply.style.setProperty('--btn-ink', contrastInk(pal.accent));
  }

  dom.seedSaveApply.textContent = copy.seedSaveApply;
  dom.seedSaveApply.disabled = Boolean(ui.busy);

  const seedName = synth?.recipe?.meta?.name || ui.seedHex.toUpperCase();
  dom.seedCopyLink.dataset.copied = String(ui.seedCopied);
  dom.seedCopyLink.textContent = ui.seedCopied ? copy.seedCopyCopied : copy.seedCopyLink;
  dom.seedCopyLink.setAttribute('aria-label', copy.seedCopyAria(seedName));
  dom.seedCopyLink.title = copy.seedCopyAria(seedName);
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
  const customTotal = ui.customRecipes.length;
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
    } else if (id === 'custom') {
      const labelSpan = btn.querySelector('.filter-label');
      if (labelSpan) labelSpan.textContent = copy.filters.custom;
      dom.customCount.textContent = String(customTotal);
      dom.customCount.hidden = customTotal === 0;
    } else {
      btn.textContent = copy.filters[id] || id;
    }
  }
}

function createThemeChip(swatches) {
  const chip = document.createElement('span');
  chip.className = 'theme-chip';
  chip.setAttribute('aria-hidden', 'true');
  for (let seg = 0; seg < 3; seg++) {
    const part = document.createElement('span');
    part.className = 'chip-seg';
    part.dataset.seg = String(seg);
    chip.append(part);
  }
  return chip;
}

function buildCustomRecipeCard(item, { selected, highlighted, tabbable, copy }) {
  const isRenaming = ui.renamingCustomId === item.id;
  const isCopied = ui.copiedCustomId === item.id;

  const card = document.createElement('div');
  card.className = 'custom-recipe-card';
  card.dataset.themeId = item.id;
  card.dataset.selected = String(selected);
  card.dataset.highlighted = String(highlighted);
  card.dataset.renaming = String(isRenaming);
  card.style.setProperty('--item-sw-0', item.swatches[0]);
  card.style.setProperty('--item-sw-1', item.swatches[1]);
  card.style.setProperty('--item-sw-2', item.swatches[2]);

  if (isRenaming) {
    const chip = createThemeChip(item.swatches);

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'custom-rename-input';
    input.dataset.renameId = item.id;
    input.value = item.title;
    input.maxLength = MAX_CUSTOM_NAME_LENGTH;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = copy.customRenamePlaceholder;
    input.setAttribute('aria-label', copy.customRenameAria(item.title));

    const actions = document.createElement('div');
    actions.className = 'custom-actions';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'custom-action-btn custom-rename-save';
    saveBtn.dataset.renameSaveId = item.id;
    saveBtn.setAttribute('aria-label', copy.customRenameSaveAria);
    saveBtn.title = copy.customRenameSaveAria;
    saveBtn.append(createSvgIcon(['M3 8.5l3.2 3.2L13 4.8']));

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'custom-action-btn custom-rename-cancel';
    cancelBtn.dataset.renameCancelId = item.id;
    cancelBtn.setAttribute('aria-label', copy.customRenameCancelAria);
    cancelBtn.title = copy.customRenameCancelAria;
    cancelBtn.append(createSvgIcon(['M4 4l8 8', 'M12 4l-8 8']));

    actions.append(saveBtn, cancelBtn);
    card.append(chip, input, actions);
    return card;
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'theme-item custom-recipe-item';
  btn.id = optionDomId(item.id);
  btn.setAttribute('role', 'radio');
  btn.dataset.themeId = item.id;
  btn.dataset.custom = 'true';
  btn.dataset.highlighted = String(highlighted);
  btn.setAttribute('aria-checked', String(selected));
  btn.tabIndex = tabbable ? 0 : -1;

  const chip = createThemeChip(item.swatches);

  const label = document.createElement('span');
  label.className = 'theme-label';
  label.textContent = item.title;

  const meta = document.createElement('span');
  meta.className = 'custom-meta-pill';
  meta.textContent = item.recipe.basePreset;

  const check = document.createElement('span');
  check.className = 'theme-check';
  check.setAttribute('aria-hidden', 'true');
  check.textContent = '✓';

  btn.append(chip, label, meta, check);

  const actions = document.createElement('div');
  actions.className = 'custom-actions';

  const renameBtn = document.createElement('button');
  renameBtn.type = 'button';
  renameBtn.className = 'custom-action-btn custom-rename-btn';
  renameBtn.dataset.renameId = item.id;
  renameBtn.setAttribute('aria-label', copy.customRenameAria(item.title));
  renameBtn.title = copy.customRenameAria(item.title);
  renameBtn.append(createSvgIcon(['M11.3 2.7l2 2-7.5 7.5-2.6.6.6-2.6 7.5-7.5z']));

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'custom-action-btn custom-copy-btn';
  copyBtn.dataset.copyId = item.id;
  copyBtn.dataset.copied = String(isCopied);
  copyBtn.setAttribute('aria-label', copy.customCopyAria(item.title));
  copyBtn.title = isCopied ? copy.copyShareCopied : copy.customCopyAria(item.title);
  copyBtn.append(
    isCopied
      ? createSvgIcon(['M3 8.5l3.2 3.2L13 4.8'])
      : createSvgIcon(['M6.4 9.6l3.2-3.2', 'M5.2 6.8L3.8 8.2a2.5 2.5 0 003.5 3.5l1.4-1.4', 'M10.8 9.2l1.4-1.4a2.5 2.5 0 00-3.5-3.5L7.3 5.7'])
  );

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'custom-action-btn custom-delete-btn';
  deleteBtn.dataset.deleteId = item.id;
  deleteBtn.setAttribute('aria-label', copy.customDeleteAria(item.title));
  deleteBtn.title = copy.customDeleteAria(item.title);
  deleteBtn.append(createSvgIcon(['M4.2 4.2l7.6 7.6', 'M11.8 4.2l-7.6 7.6']));

  actions.append(renameBtn, copyBtn, deleteBtn);
  card.append(btn, actions);
  return card;
}

function renderCatalog() {
  const copy = getCopy(ui.lang);
  const { customItems, catalogItems, allItems } = getVisibleCatalog();
  const totalCount = THEMES.length + ui.customRecipes.length;
  const isFiltered = ui.activeFilter !== 'all' || ui.searchQuery.trim().length > 0;

  dom.themeListTitle.textContent = copy.themeListTitle;
  dom.themeCount.textContent = isFiltered
    ? copy.themeCountFiltered(allItems.length, totalCount)
    : String(totalCount);
  dom.themeGrid.setAttribute('aria-label', copy.themeListAria);

  if (!allItems.length) {
    dom.themeGrid.removeAttribute('aria-activedescendant');
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const text = document.createElement('p');
    text.className = 'empty-text';
    const isEmptyCustom = ui.activeFilter === 'custom' && !ui.searchQuery.trim();
    const isEmptyPinned = ui.activeFilter === 'pinned' && !ui.searchQuery.trim();
    text.textContent = isEmptyCustom
      ? copy.emptyCustom
      : (isEmptyPinned ? copy.emptyPinned : copy.emptySearch);

    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = isEmptyCustom ? 'empty-paste-btn' : 'empty-reset-btn';
    actionBtn.textContent = isEmptyCustom
      ? copy.openPasteImport
      : (isEmptyPinned ? copy.showAllThemes : copy.resetFilters);
    empty.append(text, actionBtn);
    dom.themeGrid.replaceChildren(empty);
    return;
  }

  const visibleIds = new Set(allItems.map(item => item.id));
  if (!visibleIds.has(ui.highlightedId)) {
    ui.highlightedId = visibleIds.has(ui.selectedId) ? ui.selectedId : allItems[0].id;
  }
  const activeDescendantId = ui.highlightedId && ui.renamingCustomId !== ui.highlightedId
    ? optionDomId(ui.highlightedId)
    : null;
  if (activeDescendantId) {
    dom.themeGrid.setAttribute('aria-activedescendant', activeDescendantId);
  } else {
    dom.themeGrid.removeAttribute('aria-activedescendant');
  }

  const tabTargetId = visibleIds.has(ui.highlightedId)
    ? ui.highlightedId
    : (visibleIds.has(ui.selectedId) ? ui.selectedId : allItems[0].id);

  const fragment = document.createDocumentFragment();

  if (customItems.length > 0) {
    const subhead = document.createElement('div');
    subhead.className = 'catalog-subhead';
    subhead.id = 'custom-library-head';
    const subTitle = document.createElement('span');
    subTitle.className = 'catalog-subhead-label';
    subTitle.textContent = copy.customSectionTitle(ui.customRecipes.length, MAX_CUSTOM_RECIPES);
    subhead.append(subTitle);
    fragment.append(subhead);

    for (const item of customItems) {
      fragment.append(buildCustomRecipeCard(item, {
        selected: ui.selectedId === item.id,
        highlighted: ui.highlightedId === item.id,
        tabbable: tabTargetId === item.id,
        copy,
      }));
    }
  }

  for (const theme of catalogItems) {
    const selected = ui.selectedId === theme.id;
    const highlighted = ui.highlightedId === theme.id;
    const pinned = isPinned(theme.id);
    const displayName = themeDisplayName(theme);

    const card = document.createElement('div');
    card.className = 'theme-card';
    card.dataset.themeId = theme.id;
    card.dataset.selected = String(selected);
    card.dataset.highlighted = String(highlighted);
    card.dataset.pinned = String(pinned);
    card.style.setProperty('--item-sw-0', theme.swatches[0]);
    card.style.setProperty('--item-sw-1', theme.swatches[1]);
    card.style.setProperty('--item-sw-2', theme.swatches[2]);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-item';
    btn.id = optionDomId(theme.id);
    btn.setAttribute('role', 'radio');
    btn.dataset.themeId = theme.id;
    btn.dataset.highlighted = String(highlighted);
    btn.setAttribute('aria-checked', String(selected));
    btn.tabIndex = tabTargetId === theme.id ? 0 : -1;

    const chip = createThemeChip(theme.swatches);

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
  }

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
  renderPersistence();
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
  renderSeedDrawer();
  renderSearchControls();
  renderFilters();
  renderCatalog();
  renderImportFeedback();
}

async function syncActivePersistedRecipe() {
  const origin = ui.tabState.tabInfo?.supported ? ui.tabState.tabInfo.origin : null;
  if (!origin || ui.persistedOrigins?.[origin] !== true) return;
  const selection = currentSelection();
  await syncPersistedSiteRecipe(resolveExtensionApi(), origin, selection.recipe, {
    themeId: selection.id,
    modeOverride: ui.modeOverride,
    quickOverrides: ui.quickOverrides,
    validThemeIds: getValidThemeIds(),
  });
}

async function selectTheme(id) {
  if (!hasThemeId(id)) return;
  ui.userChangedSelection = true;
  ui.selectedId = id;
  ui.highlightedId = id;
  ui.importNotice = null;
  renderHero();
  renderFineTune();
  renderStudioLink();
  renderCatalog();
  renderImportFeedback();
  await saveState(resolveExtensionApi(), { selectedThemeId: id }, { validThemeIds: CATALOG_BY_ID });
  await syncActivePersistedRecipe();
}

function highlightAndSelectItem(targetId, { focus = true, scroll = true } = {}) {
  if (!hasThemeId(targetId)) return;
  selectTheme(targetId);
  const el = dom.themeGrid.querySelector(`.theme-item[data-theme-id="${CSS.escape(targetId)}"]`);
  if (!el) return;
  dom.themeGrid.setAttribute('aria-activedescendant', el.id);
  if (scroll && typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }
  if (focus) {
    el.focus({ preventScroll: true });
  }
}

function moveHighlightBy(delta, { fromSearch = false } = {}) {
  const items = [...dom.themeGrid.querySelectorAll('.theme-item')];
  if (!items.length) return false;
  let nextIndex;
  if (fromSearch) {
    nextIndex = delta > 0 ? 0 : items.length - 1;
  } else {
    const activeItem = document.activeElement?.closest?.('.theme-item');
    let currentIndex = activeItem && dom.themeGrid.contains(activeItem)
      ? items.indexOf(activeItem)
      : items.findIndex(el => el.dataset.themeId === ui.highlightedId);
    if (currentIndex < 0) {
      currentIndex = items.findIndex(el => el.dataset.themeId === ui.selectedId);
    }
    if (currentIndex < 0) {
      nextIndex = delta > 0 ? 0 : items.length - 1;
    } else {
      nextIndex = clamp(currentIndex + delta, 0, items.length - 1);
    }
  }
  highlightAndSelectItem(items[nextIndex].dataset.themeId, { focus: true, scroll: true });
  return true;
}

async function applyHighlightedItem(targetId) {
  if (!hasThemeId(targetId)) return;
  if (ui.selectedId !== targetId) {
    await selectTheme(targetId);
  }
  if (ui.tabState.tabInfo?.supported && !ui.busy) {
    await runApply();
  }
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
  ui.renamingCustomId = null;
  renderFilters();
  renderCatalog();
}

function resetFiltersAndSearch({ focusSearch = false } = {}) {
  ui.searchQuery = '';
  ui.activeFilter = 'all';
  ui.renamingCustomId = null;
  dom.searchInput.value = '';
  renderSearchControls();
  renderFilters();
  renderCatalog();
  if (focusSearch) dom.searchInput.focus();
}

async function runApply({ preserveNotice = false } = {}) {
  if (ui.busy) return;
  const api = resolveExtensionApi();
  const selection = currentSelection();
  ui.busy = 'apply';
  if (!preserveNotice) ui.importNotice = null;
  renderActions();
  renderImportFeedback();
  try {
    const tab = await getActiveTab(api) ?? ui.tab;
    ui.tab = tab;
    const result = await applyThemeToTab(api, tab, selection.recipe, {
      themeId: selection.id,
      modeOverride: ui.modeOverride,
      quickOverrides: ui.quickOverrides,
      validThemeIds: getValidThemeIds(),
    });
    if (result.ok && result.siteThemes) {
      ui.siteThemes = result.siteThemes;
    }
    if (result.ok) {
      await syncActivePersistedRecipe();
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
  if (ui.seedOpen) {
    synthesizeSeedPreview();
    renderSeedDrawer();
  }
  renderModeSwitch();
  renderHero();
  await saveState(resolveExtensionApi(), { modeOverride: nextMode }, { validThemeIds: CATALOG_BY_ID });
  await syncActivePersistedRecipe();
  if (!ui.seedOpen && ui.tabState.active && ui.tabState.tabInfo?.supported && !ui.busy) {
    await runApply();
  }
}

function setSeedOpen(nextOpen, { restoreToggleFocus = false } = {}) {
  ui.seedOpen = Boolean(nextOpen);
  if (ui.seedOpen) {
    if (ui.finetuneOpen) {
      ui.finetuneOpen = false;
      renderFineTune();
    }
    if (ui.pasteOpen) {
      ui.pasteOpen = false;
      renderPastePanel();
    }
    if (ui.seedHexInvalid) {
      ui.seedHexText = ui.seedHex;
      ui.seedHexInvalid = false;
    }
    synthesizeSeedPreview();
  }
  renderSeedDrawer();
  renderHero();
  renderStudioLink();
  if (!ui.seedOpen && restoreToggleFocus) {
    dom.seedToggle.focus();
  }
}

function applySeedHex(hex, { syncInput = true } = {}) {
  ui.seedHex = hex;
  ui.seedHexInvalid = false;
  if (syncInput) {
    ui.seedHexText = hex;
    dom.seedHexInput.value = hex;
  }
  dom.seedColorPicker.value = hex;
  if (ui.importNotice?.source === 'seed-hex') {
    ui.importNotice = null;
    renderImportFeedback();
  }
  synthesizeSeedPreview();
  renderSeedDrawer();
  renderHero();
}

function setSeedHarmony(nextHarmony) {
  if (!HARMONY_RULES.includes(nextHarmony) || nextHarmony === ui.seedHarmony) return;
  ui.seedHarmony = nextHarmony;
  synthesizeSeedPreview();
  renderSeedDrawer();
  renderHero();
}

function setSeedVibe(nextVibe) {
  if (!HARMONY_VIBES.includes(nextVibe) || nextVibe === ui.seedVibe) return;
  ui.seedVibe = nextVibe;
  synthesizeSeedPreview();
  renderSeedDrawer();
  renderHero();
}

function setSeedContrast(nextContrast) {
  if (!SEED_CONTRAST_TARGETS.includes(nextContrast) || nextContrast === ui.seedContrast) return;
  ui.seedContrast = nextContrast;
  synthesizeSeedPreview();
  renderSeedDrawer();
  renderHero();
}

async function runSeedSaveAndApply() {
  if (ui.busy) return;
  const copy = getCopy(ui.lang);
  if (ui.seedHexInvalid) {
    ui.importNotice = { tone: 'error', text: copy.seedHexInvalid, source: 'seed-hex' };
    renderImportFeedback();
    dom.seedHexInput.focus();
    return;
  }
  const synth = synthesizeSeedPreview();
  const normalized = validateStoredRecipe(synth.recipe);
  const name = synth.recipe.meta.name;
  const candidateId = createCustomRecipeId(name, []);
  const existing = ui.customRecipes.find(entry => entry.id === candidateId) ?? null;

  const added = addCustomRecipe(ui.customRecipes, {
    name,
    recipe: normalized,
    ...(existing ? { id: existing.id } : {}),
  });
  if (!added.ok) {
    ui.importNotice = {
      tone: 'error',
      text: added.reason === 'limit-reached'
        ? copy.customLimitReached(MAX_CUSTOM_RECIPES)
        : copy.importErrors['read-failed'],
    };
    renderImportFeedback();
    return;
  }

  ui.userChangedSelection = true;
  ui.customRecipes = added.list;
  ui.selectedId = added.entry.id;
  ui.highlightedId = added.entry.id;
  ui.renamingCustomId = null;
  if (ui.activeFilter === 'pinned') {
    ui.activeFilter = 'all';
  }
  ui.seedOpen = false;
  ui.importNotice = {
    tone: 'ok',
    text: added.updated ? copy.seedUpdated(added.entry.name) : copy.seedSaved(added.entry.name),
  };
  renderAll();
  await saveState(resolveExtensionApi(), {
    customRecipes: ui.customRecipes,
    selectedThemeId: added.entry.id,
  }, { validThemeIds: CATALOG_BY_ID });

  if (ui.tabState.tabInfo?.supported && !ui.busy) {
    await runApply();
    ui.importNotice = {
      tone: 'ok',
      text: ui.tabState.active
        ? (added.updated ? copy.seedUpdatedAndApplied(added.entry.name) : copy.seedSavedAndApplied(added.entry.name))
        : (added.updated ? copy.seedUpdated(added.entry.name) : copy.seedSaved(added.entry.name)),
    };
    renderImportFeedback();
  }
}

async function runSeedCopyShareLink() {
  const copy = getCopy(ui.lang);
  if (ui.seedHexInvalid) {
    ui.importNotice = { tone: 'error', text: copy.seedHexInvalid, source: 'seed-hex' };
    renderImportFeedback();
    dom.seedHexInput.focus();
    return;
  }
  const synth = ui.seedSynth || synthesizeSeedPreview();
  await copyRecipeShareUrl({
    recipe: synth.recipe,
    label: synth.recipe.meta.name,
    seedCopy: true,
  });
}

function setFineTuneOpen(nextOpen, { restoreToggleFocus = false } = {}) {
  ui.finetuneOpen = Boolean(nextOpen);
  if (ui.finetuneOpen) {
    if (ui.pasteOpen) {
      ui.pasteOpen = false;
      renderPastePanel();
    }
    if (ui.seedOpen) {
      ui.seedOpen = false;
      renderSeedDrawer();
      renderHero();
      renderStudioLink();
    }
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
  await syncActivePersistedRecipe();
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
  if (ui.pasteOpen) {
    if (ui.finetuneOpen) {
      ui.finetuneOpen = false;
      renderFineTune();
    }
    if (ui.seedOpen) {
      ui.seedOpen = false;
      renderSeedDrawer();
      renderHero();
      renderStudioLink();
    }
  }
  renderPastePanel();
  if (ui.pasteOpen && focusInput) {
    dom.pasteInput.focus();
    dom.pasteInput.select();
  } else if (!ui.pasteOpen && restoreToggleFocus) {
    dom.pasteToggleBtn.focus();
  }
}

async function saveImportedCustomRecipe({ name, recipe, noticeText }) {
  const copy = getCopy(ui.lang);
  const added = addCustomRecipe(ui.customRecipes, { name, recipe });
  if (!added.ok) {
    ui.importNotice = {
      tone: 'error',
      text: added.reason === 'limit-reached'
        ? copy.customLimitReached(MAX_CUSTOM_RECIPES)
        : copy.importErrors['read-failed'],
    };
    renderImportFeedback();
    return false;
  }
  ui.userChangedSelection = true;
  ui.customRecipes = added.list;
  ui.selectedId = added.entry.id;
  ui.highlightedId = added.entry.id;
  ui.renamingCustomId = null;
  if (ui.activeFilter === 'pinned') {
    ui.activeFilter = 'all';
  }
  ui.importNotice = { tone: 'ok', text: noticeText };
  renderAll();
  await saveState(resolveExtensionApi(), {
    customRecipes: ui.customRecipes,
    selectedThemeId: added.entry.id,
  }, { validThemeIds: CATALOG_BY_ID });
  return true;
}

async function runPasteImport() {
  const copy = getCopy(ui.lang);
  try {
    const parsed = await parseRecipeOrShareInput(dom.pasteInput.value);
    const noticeText = parsed.source === 'share'
      ? (parsed.omitted.length ? copy.shareImportSuccessOmitted(parsed.name) : copy.shareImportSuccess(parsed.name))
      : copy.importSuccess(parsed.name);
    const saved = await saveImportedCustomRecipe({
      name: parsed.name,
      recipe: parsed.recipe,
      noticeText,
    });
    if (saved) {
      ui.pasteOpen = false;
      dom.pasteInput.value = '';
      renderPastePanel();
    }
  } catch (error) {
    ui.importNotice = { tone: 'error', text: formatImportError(error, copy) };
    renderImportFeedback();
  }
}

function startRenameCustomRecipe(id) {
  if (!findCustomRecipe(id)) return;
  ui.renamingCustomId = id;
  renderCatalog();
  const input = dom.themeGrid.querySelector(`.custom-rename-input[data-rename-id="${CSS.escape(id)}"]`);
  if (input) {
    input.focus();
    input.select();
  }
}

function cancelRenameCustomRecipe({ restoreFocus = true } = {}) {
  const id = ui.renamingCustomId;
  if (!id) return;
  ui.renamingCustomId = null;
  renderCatalog();
  if (restoreFocus) {
    const target = dom.themeGrid.querySelector(`.custom-rename-btn[data-rename-id="${CSS.escape(id)}"]`)
      || dom.themeGrid.querySelector(`.theme-item[data-theme-id="${CSS.escape(id)}"]`);
    target?.focus();
  }
}

async function commitRenameCustomRecipe(id, rawValue, { restoreFocus = true } = {}) {
  const copy = getCopy(ui.lang);
  const existing = findCustomRecipe(id);
  if (!existing) {
    ui.renamingCustomId = null;
    renderCatalog();
    return;
  }
  const renamed = renameCustomRecipe(ui.customRecipes, id, rawValue);
  ui.renamingCustomId = null;
  if (!renamed.ok) {
    renderCatalog();
    if (restoreFocus) {
      dom.themeGrid.querySelector(`.custom-rename-btn[data-rename-id="${CSS.escape(id)}"]`)?.focus();
    }
    return;
  }
  ui.customRecipes = renamed.list;
  ui.importNotice = { tone: 'ok', text: copy.customRenamed(renamed.entry.name) };
  renderHero();
  renderStudioLink();
  renderCatalog();
  renderImportFeedback();
  if (restoreFocus) {
    dom.themeGrid.querySelector(`.theme-item[data-theme-id="${CSS.escape(id)}"]`)?.focus();
  }
  await saveState(resolveExtensionApi(), {
    customRecipes: ui.customRecipes,
  }, { validThemeIds: CATALOG_BY_ID });
}

async function runDeleteCustomRecipe(id) {
  const copy = getCopy(ui.lang);
  const result = deleteCustomRecipe(ui.customRecipes, id);
  if (!result.ok) return;

  ui.userChangedSelection = true;
  ui.customRecipes = result.list;
  if (ui.renamingCustomId === id) {
    ui.renamingCustomId = null;
  }
  if (ui.copiedCustomId === id) {
    if (ui.copiedCustomTimer) clearTimeout(ui.copiedCustomTimer);
    ui.copiedCustomId = null;
    ui.copiedCustomTimer = null;
  }

  const nextSiteThemes = { ...ui.siteThemes };
  for (const [origin, rememberedId] of Object.entries(nextSiteThemes)) {
    if (rememberedId === id) {
      delete nextSiteThemes[origin];
    }
  }
  ui.siteThemes = nextSiteThemes;

  if (ui.selectedId === id) {
    ui.selectedId = ui.customRecipes[0]?.id ?? THEMES[0]?.id ?? '';
  }
  if (ui.highlightedId === id) {
    ui.highlightedId = ui.selectedId;
  }

  ui.importNotice = { tone: 'ok', text: copy.customDeleted(result.removed.name) };
  renderAll();
  await saveState(resolveExtensionApi(), {
    customRecipes: ui.customRecipes,
    selectedThemeId: ui.selectedId,
    siteThemes: ui.siteThemes,
  }, { validThemeIds: CATALOG_BY_ID });
}

async function copyRecipeShareUrl({ recipe, label, customId = null, seedCopy = false }) {
  const copy = getCopy(ui.lang);
  try {
    const shared = await buildStudioShareUrl(recipe, STUDIO_BASE_URL);
    const copied = await copyTextWithFallback(shared.url);
    if (copied.ok) {
      if (customId) {
        if (ui.copiedCustomTimer) clearTimeout(ui.copiedCustomTimer);
        ui.copiedCustomId = customId;
        renderCatalog();
        ui.copiedCustomTimer = setTimeout(() => {
          ui.copiedCustomId = null;
          ui.copiedCustomTimer = null;
          renderCatalog();
        }, 1800);
      } else if (seedCopy) {
        if (ui.seedCopiedTimer) clearTimeout(ui.seedCopiedTimer);
        ui.seedCopied = true;
        renderSeedDrawer();
        ui.seedCopiedTimer = setTimeout(() => {
          ui.seedCopied = false;
          ui.seedCopiedTimer = null;
          renderSeedDrawer();
        }, 1800);
      } else {
        if (ui.shareCopiedTimer) clearTimeout(ui.shareCopiedTimer);
        ui.shareCopied = true;
        renderShareAction();
        ui.shareCopiedTimer = setTimeout(() => {
          ui.shareCopied = false;
          ui.shareCopiedTimer = null;
          renderShareAction();
        }, 1800);
      }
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

async function runCopyShareLink() {
  if (ui.seedOpen && ui.seedSynth) {
    await copyRecipeShareUrl({ recipe: ui.seedSynth.recipe, label: ui.seedSynth.recipe.meta.name });
    return;
  }
  const selection = currentSelection();
  const label = themeDisplayName(selection);
  const effectiveRecipe = applyPopupOverrides(selection.recipe, {
    modeOverride: ui.modeOverride,
    quickOverrides: ui.quickOverrides,
  });
  await copyRecipeShareUrl({ recipe: effectiveRecipe, label });
}

async function runCopyCustomRecipeShareLink(id) {
  const entry = findCustomRecipe(id);
  if (!entry) return;
  const recipe = ui.selectedId === id
    ? applyPopupOverrides(entry.recipe, {
      modeOverride: ui.modeOverride,
      quickOverrides: ui.quickOverrides,
    })
    : entry.recipe;
  await copyRecipeShareUrl({ recipe, label: entry.name, customId: id });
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
  if (CATALOG_BY_ID.has(ui.selectedId)) {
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

dom.finetuneQuickReset.addEventListener('click', () => {
  resetQuickOverrides();
});

dom.seedToggle.addEventListener('click', () => {
  setSeedOpen(!ui.seedOpen);
});

dom.seedClose.addEventListener('click', () => {
  setSeedOpen(false, { restoreToggleFocus: true });
});

dom.seedDrawer.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    setSeedOpen(false, { restoreToggleFocus: true });
  }
});

function handleSeedColorPicker() {
  const parsed = normalizeSeedHexInput(dom.seedColorPicker.value);
  if (!parsed.ok) return;
  applySeedHex(parsed.hex, { syncInput: true });
}

dom.seedColorPicker.addEventListener('input', handleSeedColorPicker);
dom.seedColorPicker.addEventListener('change', handleSeedColorPicker);

dom.seedHexInput.addEventListener('input', () => {
  ui.seedHexText = dom.seedHexInput.value;
  const parsed = normalizeSeedHexInput(ui.seedHexText);
  if (parsed.ok) {
    applySeedHex(parsed.hex, { syncInput: false });
  } else {
    ui.seedHexInvalid = true;
    dom.seedHexInput.dataset.invalid = 'true';
    dom.seedHexInput.setAttribute('aria-invalid', 'true');
  }
});

dom.seedHexInput.addEventListener('blur', () => {
  if (!ui.seedHexInvalid) {
    ui.seedHexText = ui.seedHex;
    dom.seedHexInput.value = ui.seedHex;
  }
});

dom.seedHexInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    const parsed = normalizeSeedHexInput(dom.seedHexInput.value);
    if (parsed.ok) {
      applySeedHex(parsed.hex, { syncInput: true });
    } else {
      ui.seedHexInvalid = true;
      dom.seedHexInput.dataset.invalid = 'true';
      dom.seedHexInput.setAttribute('aria-invalid', 'true');
      ui.importNotice = { tone: 'error', text: getCopy(ui.lang).seedHexInvalid, source: 'seed-hex' };
      renderImportFeedback();
    }
  }
});

dom.seedDotsGroup.addEventListener('click', event => {
  const dot = event.target.closest('.seed-dot');
  if (!dot) return;
  const parsed = normalizeSeedHexInput(dot.dataset.seed);
  if (parsed.ok) {
    applySeedHex(parsed.hex, { syncInput: true });
  }
});

dom.seedRandom.addEventListener('click', () => {
  applySeedHex(pickRandomSeedHex(ui.seedHex), { syncInput: true });
});

dom.seedContrastGroup.addEventListener('click', event => {
  const btn = event.target.closest('.seed-contrast-btn');
  if (!btn) return;
  setSeedContrast(btn.dataset.contrast);
});

dom.seedContrastGroup.addEventListener('keydown', event => {
  handleHorizontalRadioKeydown(event, dom.seedContrastButtons, btn => setSeedContrast(btn.dataset.contrast));
});

dom.seedHarmonyGroup.addEventListener('click', event => {
  const btn = event.target.closest('.seed-pill[data-harmony]');
  if (!btn) return;
  setSeedHarmony(btn.dataset.harmony);
});

dom.seedHarmonyGroup.addEventListener('keydown', event => {
  handleHorizontalRadioKeydown(event, dom.seedHarmonyButtons, btn => setSeedHarmony(btn.dataset.harmony));
});

dom.seedVibeGroup.addEventListener('click', event => {
  const btn = event.target.closest('.seed-pill[data-vibe]');
  if (!btn) return;
  setSeedVibe(btn.dataset.vibe);
});

dom.seedVibeGroup.addEventListener('keydown', event => {
  handleHorizontalRadioKeydown(event, dom.seedVibeButtons, btn => setSeedVibe(btn.dataset.vibe));
});

dom.seedSaveApply.addEventListener('click', () => {
  runSeedSaveAndApply();
});

dom.seedCopyLink.addEventListener('click', () => {
  runSeedCopyShareLink();
});

dom.finetuneToggleBtn.addEventListener('click', () => {
  setFineTuneOpen(!ui.finetuneOpen);
});

dom.finetunePanel.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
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
    event.stopPropagation();
    if (ui.seedOpen) {
      event.preventDefault();
      setSeedOpen(false);
    } else if (ui.pasteOpen) {
      event.preventDefault();
      setPasteOpen(false);
    } else if (ui.finetuneOpen) {
      event.preventDefault();
      setFineTuneOpen(false);
    } else if (ui.searchQuery.length > 0) {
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
    event.preventDefault();
    event.stopPropagation();
    moveHighlightBy(+1, { fromSearch: true });
    return;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    event.stopPropagation();
    moveHighlightBy(-1, { fromSearch: true });
    return;
  }
  if (event.key === 'Enter') {
    const first = dom.themeGrid.querySelector('.theme-item');
    if (first) {
      event.preventDefault();
      event.stopPropagation();
      const targetId = first.dataset.themeId;
      highlightAndSelectItem(targetId, { focus: true, scroll: true });
      applyHighlightedItem(targetId);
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
  const isRenameInput = target instanceof HTMLElement && target.classList.contains('custom-rename-input');
  if (isRenameInput) return;

  const inEditable = target instanceof HTMLElement && (
    target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable
  );

  if (event.key === '/' && !inEditable && !ui.seedOpen) {
    event.preventDefault();
    dom.searchInput.focus();
    dom.searchInput.select();
    return;
  }

  if (event.key === 'Escape') {
    if (ui.renamingCustomId) {
      event.preventDefault();
      cancelRenameCustomRecipe({ restoreFocus: true });
      return;
    }
    if (ui.seedOpen) {
      event.preventDefault();
      setSeedOpen(false, { restoreToggleFocus: true });
      return;
    }
    if (ui.pasteOpen) {
      event.preventDefault();
      setPasteOpen(false, { restoreToggleFocus: true });
      return;
    }
    if (ui.finetuneOpen) {
      event.preventDefault();
      setFineTuneOpen(false, { restoreToggleFocus: true });
      return;
    }
    if (!inEditable && ui.searchQuery.length > 0) {
      event.preventDefault();
      ui.searchQuery = '';
      dom.searchInput.value = '';
      renderSearchControls();
      renderCatalog();
    }
    return;
  }

  if (inEditable || ui.seedOpen) return;

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (target instanceof HTMLElement && !target.isConnected) return;
    const insideComposite = target instanceof HTMLElement && (
      dom.themeGrid.contains(target) || dom.modeSwitch.contains(target) || dom.filterBar.contains(target)
    );
    if (!insideComposite) {
      event.preventDefault();
      moveHighlightBy(event.key === 'ArrowDown' ? +1 : -1);
    }
    return;
  }

  if (event.key === 'Enter' && target === document.body && ui.highlightedId) {
    const highlighted = dom.themeGrid.querySelector(`.theme-item[data-theme-id="${CSS.escape(ui.highlightedId)}"]`);
    if (highlighted) {
      event.preventDefault();
      applyHighlightedItem(ui.highlightedId);
    }
  }
});

dom.themeGrid.addEventListener('click', event => {
  const resetBtn = event.target.closest('.empty-reset-btn');
  if (resetBtn) {
    resetFiltersAndSearch();
    return;
  }
  const emptyPasteBtn = event.target.closest('.empty-paste-btn');
  if (emptyPasteBtn) {
    setPasteOpen(true, { focusInput: true });
    return;
  }
  const renameSaveBtn = event.target.closest('.custom-rename-save');
  if (renameSaveBtn) {
    const id = renameSaveBtn.dataset.renameSaveId;
    const input = dom.themeGrid.querySelector(`.custom-rename-input[data-rename-id="${CSS.escape(id)}"]`);
    commitRenameCustomRecipe(id, input?.value ?? '', { restoreFocus: true });
    return;
  }
  const renameCancelBtn = event.target.closest('.custom-rename-cancel');
  if (renameCancelBtn) {
    cancelRenameCustomRecipe({ restoreFocus: true });
    return;
  }
  const renameBtn = event.target.closest('.custom-rename-btn');
  if (renameBtn) {
    startRenameCustomRecipe(renameBtn.dataset.renameId);
    return;
  }
  const copyBtn = event.target.closest('.custom-copy-btn');
  if (copyBtn) {
    runCopyCustomRecipeShareLink(copyBtn.dataset.copyId);
    return;
  }
  const deleteBtn = event.target.closest('.custom-delete-btn');
  if (deleteBtn) {
    runDeleteCustomRecipe(deleteBtn.dataset.deleteId);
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
  const renameInput = event.target instanceof HTMLElement && event.target.classList.contains('custom-rename-input')
    ? event.target
    : null;
  if (renameInput) {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitRenameCustomRecipe(renameInput.dataset.renameId, renameInput.value, { restoreFocus: true });
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelRenameCustomRecipe({ restoreFocus: true });
    }
    return;
  }

  const activeItem = document.activeElement?.closest?.('.theme-item');
  if (!activeItem || !dom.themeGrid.contains(activeItem)) return;

  if ((event.key === 'p' || event.key === 'P') && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const id = activeItem.dataset.themeId;
    if (CATALOG_BY_ID.has(id)) {
      event.preventDefault();
      event.stopPropagation();
      togglePin(id, `.theme-item[data-theme-id="${CSS.escape(id)}"]`);
    }
    return;
  }

  if (event.key === 'Enter') {
    event.preventDefault();
    event.stopPropagation();
    applyHighlightedItem(activeItem.dataset.themeId);
    return;
  }

  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const items = [...dom.themeGrid.querySelectorAll('.theme-item')];
  if (!items.length) return;
  const current = items.indexOf(activeItem);
  if (current < 0) return;
  event.preventDefault();
  event.stopPropagation();
  let next = current;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = Math.min(items.length - 1, current + 1);
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = Math.max(0, current - 1);
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = items.length - 1;
  highlightAndSelectItem(items[next].dataset.themeId, { focus: true, scroll: true });
});

async function handleToggleSitePersistence() {
  if (ui.busy) return;
  const tabInfo = ui.tabState.tabInfo;
  if (!tabInfo?.supported || !tabInfo.origin) return;
  const api = resolveExtensionApi();
  const copy = getCopy(ui.lang);
  const origin = tabInfo.origin;
  const hostLabel = tabInfo.hostLabel || origin;
  const currentlyOn = ui.persistedOrigins?.[origin] === true;

  ui.busy = 'persist';
  renderActions();
  renderPersistence();
  let shouldMountTab = false;
  try {
    if (currentlyOn) {
      const res = await disableSitePersistence(api, origin, { validThemeIds: getValidThemeIds() });
      if (res.ok) {
        ui.persistedOrigins = res.persistedOrigins;
        ui.importNotice = { tone: 'ok', text: copy.persistDisabledNotice(hostLabel) };
      }
    } else {
      const selection = currentSelection();
      const res = await enableSitePersistence(api, origin, selection.recipe, {
        themeId: selection.id,
        modeOverride: ui.modeOverride,
        quickOverrides: ui.quickOverrides,
        validThemeIds: getValidThemeIds(),
      });
      if (res.ok) {
        ui.persistedOrigins = res.persistedOrigins;
        ui.importNotice = { tone: 'ok', text: copy.persistEnabledNotice(hostLabel) };
        shouldMountTab = !ui.tabState.active;
      } else if (res.status === 'denied') {
        ui.importNotice = { tone: 'ok', text: copy.persistDeniedNotice };
      } else if (res.status === 'unavailable') {
        ui.importNotice = { tone: 'error', text: copy.persistUnavailableNotice };
      } else {
        ui.importNotice = { tone: 'error', text: copy.statusError(res.error || 'Unknown error') };
      }
    }
  } finally {
    ui.busy = null;
    renderPersistence();
    renderActions();
    renderImportFeedback();
  }
  if (shouldMountTab) {
    await runApply({ preserveNotice: true });
  }
}

async function handleRevokeSingleOrigin(origin) {
  if (ui.busy || !origin) return;
  const api = resolveExtensionApi();
  const copy = getCopy(ui.lang);
  ui.busy = 'persist';
  renderPersistence();
  try {
    const res = await disableSitePersistence(api, origin, { validThemeIds: getValidThemeIds() });
    if (res.ok) {
      ui.persistedOrigins = res.persistedOrigins;
      ui.importNotice = { tone: 'ok', text: copy.persistDisabledNotice(HOST_LABELS[origin] || origin) };
    }
  } finally {
    ui.busy = null;
    renderPersistence();
    renderImportFeedback();
  }
}

async function handleRevokeAllPersistence() {
  if (ui.busy) return;
  const api = resolveExtensionApi();
  const copy = getCopy(ui.lang);
  ui.busy = 'persist';
  renderPersistence();
  try {
    const res = await revokeAllSitePersistence(api, { validThemeIds: getValidThemeIds() });
    if (res.ok) {
      ui.persistedOrigins = res.persistedOrigins;
      ui.importNotice = { tone: 'ok', text: copy.persistRevokedAllNotice(res.revokedCount) };
    }
  } finally {
    ui.busy = null;
    renderPersistence();
    renderImportFeedback();
  }
}

dom.persistToggle?.addEventListener('click', () => {
  handleToggleSitePersistence();
});

dom.persistSitesList?.addEventListener('click', event => {
  const btn = event.target.closest('.persist-site-revoke');
  if (!btn) return;
  handleRevokeSingleOrigin(btn.dataset.revokeOrigin);
});

dom.revokeAllPersistBtn?.addEventListener('click', () => {
  handleRevokeAllPersistence();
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
    event.stopPropagation();
    setPasteOpen(false, { restoreToggleFocus: true });
    return;
  }
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    event.stopPropagation();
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
    await saveImportedCustomRecipe({
      name,
      recipe,
      noticeText: copy.importSuccess(name),
    });
  } catch (error) {
    ui.importNotice = { tone: 'error', text: formatImportError(error, copy) };
    renderImportFeedback();
  }
});

async function init() {
  const api = resolveExtensionApi();
  const saved = await loadState(api, {
    validThemeIds: CATALOG_BY_ID,
    validateRecipe: validateStoredRecipe,
  });
  if (saved.lang) ui.lang = saved.lang;
  if (Array.isArray(saved.pinnedThemes)) {
    ui.pinnedThemes = saved.pinnedThemes.filter(id => CATALOG_BY_ID.has(id));
  }
  if (MODE_IDS.includes(saved.modeOverride)) {
    ui.modeOverride = saved.modeOverride;
  }
  ui.quickOverrides = sanitizeQuickOverrides(saved.quickOverrides);
  ui.customRecipes = Array.isArray(saved.customRecipes) ? saved.customRecipes : [];
  ui.siteThemes = saved.siteThemes || {};
  ui.persistedOrigins = saved.persistedOrigins || {};

  if (saved.selectedThemeId && hasThemeId(saved.selectedThemeId)) {
    ui.selectedId = saved.selectedThemeId;
  }
  ui.highlightedId = ui.selectedId;
  renderAll();

  const reconciled = await reconcilePersistedOrigins(api, saved);
  if (reconciled.changed) {
    ui.persistedOrigins = reconciled.persistedOrigins;
  }

  ui.tab = await getActiveTab(api);
  ui.tabState = await probeTabState(api, ui.tab, saved);
  const rememberedSiteTheme = getSiteTheme(ui.siteThemes, ui.tabState.tabInfo?.origin, getValidThemeIds());
  if (rememberedSiteTheme && !ui.userChangedSelection && hasThemeId(rememberedSiteTheme)) {
    ui.selectedId = rememberedSiteTheme;
    ui.highlightedId = rememberedSiteTheme;
    renderHero();
    renderFineTune();
    renderStudioLink();
    renderCatalog();
  } else {
    renderHero();
    renderFineTune();
  }
  renderStatus();
  renderActions();
}

init();

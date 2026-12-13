import { normalizeRecipe } from '../src/core/recipe.mjs';
import { auditRecipeContrast, suggestReadableAccent, parseHexColor } from '../src/core/contrast.mjs';
import { BUILTIN_MODEL_BINDINGS, matchModel } from '../src/modules/mascot/matcher.mjs';
import {
  RECIPE_DIFF_LAYERS,
  diffRecipes,
  summarizeRecipeDiff,
  applyRecipeDiff,
  formatRecipeDiffText,
} from '../src/core/diff.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';
import { swatchColors } from './swatches.mjs';
import { I18N } from './i18n.mjs';

export const CURRENT_DRAFT_ID = '__current__';
export const BASE_PRESET_REF_ID = '__base__';
export const MIXER_LAYERS = Object.freeze(['surface', 'backdrop', 'typingFx', 'ornaments', 'mascot']);

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const DEFAULT_PICKS = Object.freeze({
  surface: 'A',
  backdrop: 'B',
  typingFx: 'B',
  ornaments: 'A',
  mascot: 'A',
});

const COPY = Object.freeze({
  en: {
    dialogTitle: 'Theme Mixer & Visual Diff',
    dialogSubtitle: 'Blend layers across themes or inspect and selectively revert changes.',
    close: 'Close',
    tabsLabel: 'Theme Mixer views',
    tabBlend: 'Theme Blender',
    tabDiff: 'Visual Recipe Diff',
    themeALabel: 'Theme A',
    themeBLabel: 'Theme B',
    currentDraft: 'Current Draft',
    swapLabel: 'Swap A ↔ B',
    quickSplit: '50/50 Split',
    quickAllA: 'All A',
    quickAllB: 'All B',
    layerMatrixHeading: 'Layer Matrix',
    layerMatrixHint: 'Pick A or B independently for each visual layer.',
    previewHeading: 'Live Blended Preview',
    sampleUser: 'Blended surface colors with live contrast check.',
    sampleAssistant: 'Every layer swaps cleanly and records a single Undo step.',
    loadingTheme: 'Loading theme recipe…',
    loadError: msg => `Could not load theme recipe: ${msg}`,
    applyBlend: 'Apply Blended Theme',
    cancel: 'Cancel',
    done: 'Done',
    blendedChanges: n => (n === 0 ? 'Matches current draft' : `${n} change${n === 1 ? '' : 's'} vs current draft`),
    contrastBadge: (grade, ratio) => `WCAG ${grade} · ${ratio}:1`,
    contrastDarkBadge: (grade, ratio) => `Dark ${grade} · ${ratio}:1`,
    contrastLightBadge: (grade, ratio) => `Light ${grade} · ${ratio}:1`,
    contrastPassTip: (grade, ratio) => `Blended theme passes WCAG 2.1 ${grade} (minimum ${ratio}:1).`,
    contrastWarnTip: (grade, ratio) => `Blended theme contrast is ${grade} (${ratio}:1, below 4.5:1 AA).`,
    boostAaa: 'Boost Contrast (AAA)',
    boostAaaDone: 'AAA Contrast ✓',
    boostAaaTip: 'Adjust blended accent & surface contrast toward WCAG AAA (>= 7.0:1) while preserving hues',
    boostAaaStatus: (before, after, dark, light) => `Boosted contrast to WCAG AAA: ${before}:1 → ${after}:1 (Dark ${dark}:1 · Light ${light}:1).`,
    boostAaaAlready: (dark, light) => `Already meets WCAG AAA (Dark ${dark}:1 · Light ${light}:1).`,
    boostAaaInline: (before, after) => `AAA Boost ${before}:1 → ${after}:1`,
    appliedStatus: (a, b) => `Applied blend (${a} × ${b}).`,
    refLabel: 'Compare against',
    basePresetOption: name => `Base Preset (${name})`,
    catalogGroupLabel: 'Catalog Themes',
    copyMarkdown: 'Copy Markdown Diff',
    copiedMarkdown: 'Markdown diff copied to clipboard.',
    copyFallback: 'Clipboard unavailable — Markdown diff selected below for manual copy.',
    fallbackLabel: 'Markdown diff',
    allLayersChip: n => `All (${n})`,
    directionLabel: (ref, draft) => `${ref} → ${draft}`,
    diffSummary: (count, layers) => `${count} ${count === 1 ? 'change' : 'changes'} across ${layers} ${layers === 1 ? 'layer' : 'layers'}`,
    noDiffTitle: 'No recipe differences',
    noDiffDesc: 'Your current draft matches the selected reference theme identically.',
    revertLayer: 'Revert Layer',
    revertLayerAria: layer => `Revert ${layer} layer to reference`,
    revertedStatus: layer => `Reverted ${layer} layer. Use Studio Undo to restore.`,
    kindLabels: { added: 'Added', removed: 'Removed', changed: 'Changed' },
    layerNames: {
      core: 'Core',
      surface: 'Surface',
      backdrop: 'Backdrop',
      typingFx: 'Typing FX',
      ornaments: 'Ornaments',
      mascot: 'Mascot',
      models: 'Models',
      policy: 'Policy',
    },
    layerHints: {
      surface: 'Bubble material, palette, colors, opacity & blur',
      backdrop: 'Ambient background layer, wallpaper & particles',
      typingFx: 'Keystroke particles, anchor & accent palette',
      ornaments: 'Bubble tails, inner FX, charms & composer top',
      mascot: 'Companions, placement, scale, nameplate & motion',
    },
    bool: { true: 'On', false: 'Off' },
    imagePlaceholder: '[inline image]',
    swatchLabels: {
      ground: 'Canvas',
      user: 'User bubble',
      assistant: 'Assistant bubble',
      composer: 'Composer',
      accent: 'Accent',
    },
  },
  zh: {
    dialogTitle: '主题混搭与配方对比',
    dialogSubtitle: '按图层自由混搭两套主题，或可视化对比配方差异并按图层还原。',
    close: '关闭',
    tabsLabel: '主题混搭视图切换',
    tabBlend: '主题混搭',
    tabDiff: '配方变更对比',
    themeALabel: '主题 A',
    themeBLabel: '主题 B',
    currentDraft: '当前草稿',
    swapLabel: '交换 A ↔ B',
    quickSplit: '经典混搭',
    quickAllA: '全选 A',
    quickAllB: '全选 B',
    layerMatrixHeading: '图层矩阵',
    layerMatrixHint: '为每个视觉图层独立选择来自 A 或 B。',
    previewHeading: '实时混搭预览',
    sampleUser: '气泡材质、色彩与对比度实时同步计算。',
    sampleAssistant: '每个图层均可独立切换，应用后支持工作台一键撤销。',
    loadingTheme: '正在加载主题配方…',
    loadError: msg => `加载主题配方失败：${msg}`,
    applyBlend: '应用混搭',
    cancel: '取消',
    done: '完成',
    blendedChanges: n => (n === 0 ? '与当前草稿一致' : `相对当前草稿有 ${n} 项变更`),
    contrastBadge: (grade, ratio) => `WCAG ${grade} · ${ratio}:1`,
    contrastDarkBadge: (grade, ratio) => `深色 ${grade} · ${ratio}:1`,
    contrastLightBadge: (grade, ratio) => `浅色 ${grade} · ${ratio}:1`,
    contrastPassTip: (grade, ratio) => `混搭结果满足 WCAG 2.1 ${grade} 标准（最低 ${ratio}:1）。`,
    contrastWarnTip: (grade, ratio) => `混搭结果对比度为 ${grade}（${ratio}:1，低于 4.5:1 AA 标准）。`,
    boostAaa: '提升至 AAA 对比度',
    boostAaaDone: '已达 AAA 对比度 ✓',
    boostAaaTip: '保留混搭色相，一键优化强调色与表面对比度至 WCAG AAA（>= 7.0:1）',
    boostAaaStatus: (before, after, dark, light) => `已提升至 WCAG AAA 对比度：${before}:1 → ${after}:1（深色 ${dark}:1 · 浅色 ${light}:1）。`,
    boostAaaAlready: (dark, light) => `当前混搭已满足双模式 WCAG AAA（深色 ${dark}:1 · 浅色 ${light}:1）。`,
    boostAaaInline: (before, after) => `AAA 提升 ${before}:1 → ${after}:1`,
    appliedStatus: (a, b) => `已应用混搭（${a} × ${b}）。`,
    refLabel: '对比基准',
    basePresetOption: name => `基础预设（${name}）`,
    catalogGroupLabel: '主题库',
    copyMarkdown: '复制 Markdown',
    copiedMarkdown: '已复制 Markdown 对比报告。',
    copyFallback: '剪贴板不可用，已在下方选中 Markdown 对比报告供手动复制。',
    fallbackLabel: 'Markdown 对比报告',
    allLayersChip: n => `全部 (${n})`,
    directionLabel: (ref, draft) => `${ref} → ${draft}`,
    diffSummary: (count, layers) => `共 ${count} 项变更 · 涉及 ${layers} 个图层`,
    noDiffTitle: '无配方变更',
    noDiffDesc: '当前草稿与所选基准配方完全一致。',
    revertLayer: '还原此层',
    revertLayerAria: layer => `将「${layer}」图层还原为基准设置`,
    revertedStatus: layer => `已还原「${layer}」图层，可通过工作台撤销恢复。`,
    kindLabels: { added: '新增', removed: '移除', changed: '修改' },
    layerNames: {
      core: '基础核心',
      surface: '材质',
      backdrop: '背景',
      typingFx: '打字特效',
      ornaments: '装饰',
      mascot: '看板娘',
      models: '模型路由',
      policy: '作用域策略',
    },
    layerHints: {
      surface: '气泡形状、边框、材质色板、透明度与毛玻璃',
      backdrop: '静态氛围底纹、壁纸与背景粒子特效',
      typingFx: '敲键动效、发射锚点与粒子配色',
      ornaments: '气泡尾巴、内表装饰、角落贴纸与顶饰',
      mascot: '看板娘人偶、位置、缩放、名牌与动效',
    },
    bool: { true: '开启', false: '关闭' },
    imagePlaceholder: '[内联图片]',
    swatchLabels: {
      ground: '画布背景',
      user: '用户气泡',
      assistant: 'AI 回复气泡',
      composer: '输入框',
      accent: '主强调色',
    },
  },
});

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function getCopy(lang) {
  return COPY[lang === 'zh' ? 'zh' : 'en'];
}

function humanOption(value, lang) {
  const dict = I18N[lang === 'zh' ? 'zh' : 'en'] || I18N.en;
  if (typeof value !== 'string') return String(value);
  return dict.options?.[value] || (value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' '));
}

export function isHexColorValue(value) {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim());
}

/**
 * Pure layer blender: merges `recipeA` and `recipeB` independently per layer
 * (`surface`, `backdrop`, `typingFx`, `ornaments`, `mascot`).
 * `basePreset` travels with `surface` so skin-specific surface CSS aligns cleanly.
 */
export function blendRecipes(recipeA, recipeB, picks = {}) {
  const a = normalizeRecipe(recipeA);
  const b = normalizeRecipe(recipeB);
  const pick = layer => (picks[layer] === 'B' ? b : a);
  const surfaceSource = pick('surface');

  return normalizeRecipe({
    schemaVersion: 2,
    basePreset: surfaceSource.basePreset,
    mode: a.mode,
    persona: a.persona,
    status: a.status,
    surface: structuredClone(surfaceSource.surface),
    backdrop: structuredClone(pick('backdrop').backdrop),
    typingFx: structuredClone(pick('typingFx').typingFx),
    ornaments: structuredClone(pick('ornaments').ornaments),
    mascot: structuredClone(pick('mascot').mascot),
    policy: structuredClone(a.policy),
  });
}

/**
 * Pure per-layer revert: returns a new normalized recipe with ONLY `layer`
 * restored to match `referenceRecipe`, leaving all other layers untouched.
 */
export function revertDiffLayer(currentRecipe, referenceRecipe, layer) {
  if (!RECIPE_DIFF_LAYERS.includes(layer)) {
    throw new TypeError(`Unsupported recipe diff layer: ${String(layer)}`);
  }
  const current = normalizeRecipe(currentRecipe);
  const reference = normalizeRecipe(referenceRecipe);
  const reverse = diffRecipes(current, reference, { layers: [layer] });
  if (reverse.equal) return current;
  return applyRecipeDiff(current, reverse);
}

/**
 * Pure 1-click WCAG AAA contrast upgrade (`>= 7.0:1`) powered by `auditRecipeContrast`
 * and `suggestReadableAccent`. Preserves blended hues across model bindings, custom
 * accents, and translucent surfaces while returning live before -> after audit metrics.
 */
export function boostRecipeContrastAAA(recipe, { mode = 'dark', minRatio = 7.0 } = {}) {
  const original = normalizeRecipe(recipe);
  const effectiveMode = original.mode === 'light' || original.mode === 'dark'
    ? original.mode
    : (mode === 'light' ? 'light' : 'dark');

  const auditSnapshot = target => ({
    active: auditRecipeContrast(target, { mode: effectiveMode, minRatio }),
    dark: auditRecipeContrast(target, { mode: 'dark', minRatio }),
    light: auditRecipeContrast(target, { mode: 'light', minRatio }),
  });

  const before = auditSnapshot(original);
  if (before.dark.ok && before.light.ok && before.active.ok) {
    return { recipe: original, changed: false, mode: effectiveMode, before, after: before };
  }

  const next = structuredClone(original);
  const stockByMode = { dark: '#262937', light: '#ffffff' };

  // 1. Upgrade custom accents (top-level and per-role) via hue-preserving suggestReadableAccent
  const activeStock = stockByMode[effectiveMode];
  const upgradeCustomHex = (hex, roleTestFn) => {
    let best = suggestReadableAccent(hex, activeStock, { minRatio: Math.min(21, minRatio + 0.3) });
    for (const target of [minRatio + 0.3, minRatio + 1.2, minRatio + 2.5, minRatio + 4.0]) {
      const candidate = suggestReadableAccent(hex, activeStock, { minRatio: Math.min(21, target) });
      best = candidate;
      if (roleTestFn(candidate)) return candidate;
    }
    return best;
  };

  if (next.surface.colorSource === 'custom' || next.surface.palette === 'custom') {
    next.surface.accent = upgradeCustomHex(next.surface.accent, cand => {
      const trial = structuredClone(next);
      trial.surface.accent = cand;
      trial.surface.opacity = Math.max(trial.surface.opacity, 0.94);
      const a = auditRecipeContrast(trial, { mode: effectiveMode, minRatio });
      return a.checks.filter(c => c.role === 'accent' || c.role === 'user').every(c => c.pass);
    });
    if (next.surface.opacity < 0.94) next.surface.opacity = 0.94;
  }

  for (const role of ['user', 'assistant', 'composer']) {
    const over = next.surface[role];
    if (!over) continue;
    if (over.colorSource === 'custom' || over.palette === 'custom') {
      const baseHex = over.accent || next.surface.accent;
      over.accent = upgradeCustomHex(baseHex, cand => {
        const trial = structuredClone(next);
        trial.surface[role] = { ...trial.surface[role], accent: cand, opacity: Math.max(over.opacity ?? next.surface.opacity, 0.94) };
        const a = auditRecipeContrast(trial, { mode: effectiveMode, minRatio });
        return a.checks.filter(c => c.role === role || c.id.endsWith(`${role}-accent`)).every(c => c.pass);
      });
      if ((over.opacity ?? next.surface.opacity) < 0.94) over.opacity = 0.94;
    }
  }

  // 2. Tune model bindings (accent for light, accentDark for dark) via suggestReadableAccent
  const existing = Array.isArray(next.mascot.modelBindings) ? next.mascot.modelBindings : [];
  const byId = new Map(existing.map(b => [b.id, { ...b }]));
  for (const builtin of BUILTIN_MODEL_BINDINGS) {
    if (!byId.has(builtin.id)) byId.set(builtin.id, { ...builtin });
  }
  const bindings = [...byId.values()];
  next.mascot.modelBindings = bindings;

  const activePersona = next.persona === 'auto' ? 'gemini' : next.persona;
  const matched = matchModel(activePersona, bindings);
  const activeIdx = bindings.findIndex(b => b.id === matched.id);

  for (const auditMode of ['dark', 'light']) {
    const key = auditMode === 'dark' ? 'accentDark' : 'accent';
    const stock = stockByMode[auditMode];
    const activeBase = matched[key] || matched.accent || (auditMode === 'dark' ? '#8fa3ff' : '#5b6cff');
    let chosenActive = suggestReadableAccent(activeBase, stock, { minRatio: 9.5 });

    for (const target of [7.2, 8.0, 9.0, 10.5, 12.0, 14.0]) {
      const cand = suggestReadableAccent(activeBase, stock, { minRatio: target });
      const trial = structuredClone(next);
      trial.mascot.modelBindings = trial.mascot.modelBindings.map((b, i) =>
        i === activeIdx ? { ...b, [key]: cand } : b,
      );
      if (auditRecipeContrast(trial, { mode: auditMode, minRatio }).ok) {
        chosenActive = cand;
        break;
      }
    }

    for (const b of next.mascot.modelBindings) {
      const base = b[key] || b.accent || activeBase;
      b[key] = b.id === matched.id
        ? chosenActive
        : suggestReadableAccent(base, stock, { minRatio: 9.5 });
    }
  }

  // 3. Raise opacity or upgrade hardcoded mid-contrast user gradient palette if any role still sits below AAA
  for (const auditMode of ['dark', 'light']) {
    let modeAudit = auditRecipeContrast(next, { mode: auditMode, minRatio });
    if (!modeAudit.ok) {
      for (const check of modeAudit.checks) {
        if (check.pass) continue;
        if (check.role === 'user' || check.role === 'assistant' || check.role === 'composer') {
          next.surface[check.role] = { ...next.surface[check.role], opacity: 1 };
        }
      }
      modeAudit = auditRecipeContrast(next, { mode: auditMode, minRatio });
    }
    if (!modeAudit.ok) {
      const userFail = modeAudit.checks.some(c => !c.pass && c.role === 'user');
      const userIsCustom = (next.surface.user?.colorSource || next.surface.colorSource) === 'custom';
      if (userFail && !userIsCustom) {
        for (const palette of ['pastel-velvet', 'cyber', 'journal', 'liquid-glass']) {
          const trial = structuredClone(next);
          trial.surface.user = { ...trial.surface.user, palette, opacity: 0.96 };
          const td = auditRecipeContrast(trial, { mode: 'dark', minRatio });
          const tl = auditRecipeContrast(trial, { mode: 'light', minRatio });
          if (td.ok && tl.ok) {
            next.surface.user = trial.surface.user;
            break;
          }
        }
      }
    }
  }

  const normalized = normalizeRecipe(next, { strict: true });
  const after = auditSnapshot(normalized);
  const changed = JSON.stringify(original) !== JSON.stringify(normalized);
  return { recipe: normalized, changed, mode: effectiveMode, before, after };
}

/**
 * Compute live swatches, mini-stage paint, and real WCAG 2.1 contrast audit
 * for any blended recipe via `src/core/contrast.mjs`.
 */
export function previewBlendedRecipe(recipe, { mode = 'dark', surfaceThemeId = null } = {}) {
  const normalized = normalizeRecipe(recipe);
  const effectiveMode = normalized.mode === 'light' || normalized.mode === 'dark'
    ? normalized.mode
    : (mode === 'light' ? 'light' : 'dark');
  const darkAudit = auditRecipeContrast(normalized, { mode: 'dark' });
  const lightAudit = auditRecipeContrast(normalized, { mode: 'light' });
  const audit = effectiveMode === 'dark' ? darkAudit : lightAudit;
  const checkByRole = Object.fromEntries(audit.checks.map(check => [check.role, check]));

  const fallback = swatchColors(surfaceThemeId || normalized.surface.palette, normalized.basePreset);
  const ground = effectiveMode === 'dark' ? '#1c1f2e' : '#f1f3f9';
  const userBg = checkByRole.user?.background || fallback[1];
  const userInk = checkByRole.user?.foreground || (effectiveMode === 'dark' ? '#f3f5fb' : '#14171c');
  const assistantBg = checkByRole.assistant?.background || fallback[3];
  const assistantInk = checkByRole.assistant?.foreground || (effectiveMode === 'dark' ? '#eceef4' : '#1f2330');
  const composerBg = checkByRole.composer?.background || assistantBg;
  const accent = normalized.surface.user?.colorSource === 'custom' && normalized.surface.user?.accent
    ? normalized.surface.user.accent
    : normalized.surface.colorSource === 'custom'
      ? normalized.surface.accent
      : (fallback[2] || userBg);

  const radius = {
    rounded: '14px',
    pill: '20px',
    sharp: '5px',
    pixel: '2px',
    paper: '6px',
  }[normalized.surface.shape] || '14px';

  const borderStyle = {
    none: '1px solid transparent',
    hairline: '1px solid',
    double: '3px double',
    'glow-thin': '1.5px solid',
    pixel: '2px solid',
  }[normalized.surface.border] || '1px solid';

  return {
    recipe: normalized,
    mode: effectiveMode,
    audit,
    dualContrast: {
      dark: darkAudit,
      light: lightAudit,
    },
    grade: audit.grade,
    minRatio: audit.minRatio,
    ok: audit.ok,
    paint: {
      ground,
      userBg,
      userInk,
      assistantBg,
      assistantInk,
      composerBg,
      accent,
      edge: parseHexColor(accent) ? accent : fallback[2],
      radius,
      borderStyle,
    },
    swatches: [
      { key: 'ground', hex: ground },
      { key: 'user', hex: userBg },
      { key: 'assistant', hex: assistantBg },
      { key: 'composer', hex: composerBg },
      { key: 'accent', hex: parseHexColor(accent) ? accent : userBg },
    ],
  };
}

/**
 * Choose a visually contrasting default Theme B from `THEME_PAGES` that differs
 * from the active recipe so users immediately see an engaging A × B mix.
 */
export function pickDefaultThemeB(currentRecipe, pages = THEME_PAGES) {
  const norm = normalizeRecipe(currentRecipe);
  const preferred = pages.find(
    page => page.id !== norm.basePreset && page.sourceSlug !== norm.basePreset && !page.preset,
  );
  if (preferred) return preferred.id;
  const fallback = pages.find(page => page.id !== norm.basePreset);
  return fallback?.id || pages[0]?.id || CURRENT_DRAFT_ID;
}

function summarizeLayer(recipe, layer, lang) {
  const t = getCopy(lang);
  if (layer === 'surface') {
    const s = recipe.surface;
    const parts = [
      humanOption(s.palette, lang),
      humanOption(s.shape, lang),
      `${Math.round(s.opacity * 100)}%`,
    ];
    if (s.blur > 0) parts.push(`${s.blur}px`);
    return parts.join(' · ');
  }
  if (layer === 'backdrop') {
    const b = recipe.backdrop;
    const parts = [
      b.effect !== 'none' ? humanOption(b.effect, lang) : null,
      b.ambient !== 'none' ? humanOption(b.ambient, lang) : null,
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : humanOption('none', lang);
  }
  if (layer === 'typingFx') {
    const fx = recipe.typingFx;
    if (fx.effect === 'none') return humanOption('none', lang);
    return `${humanOption(fx.effect, lang)} · ${humanOption(fx.anchor, lang)}`;
  }
  if (layer === 'ornaments') {
    const o = recipe.ornaments;
    const parts = ['tail', 'innerFx', 'cornerCharm', 'composerTop']
      .map(key => (o[key] && o[key] !== 'none' ? humanOption(o[key], lang) : null))
      .filter(Boolean);
    return parts.length ? parts.slice(0, 2).join(' · ') : humanOption('none', lang);
  }
  if (layer === 'mascot') {
    const m = recipe.mascot;
    if (!m.enabled) return t.bool.false;
    return [
      humanOption(m.bindMode, lang),
      humanOption(m.assistantPlacement, lang),
      `${Number(m.scale).toFixed(2)}×`,
    ].join(' · ');
  }
  return '';
}

function formatDiffLeafValue(value, lang) {
  const t = getCopy(lang);
  if (value === undefined) return '—';
  if (typeof value === 'boolean') return t.bool[String(value)];
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    if (/^data:image\//i.test(value)) return t.imagePlaceholder;
    if (isHexColorValue(value)) return value.trim().toLowerCase();
    return value.length > 48 ? value.slice(0, 45) + '…' : value;
  }
  try {
    const json = JSON.stringify(value);
    return json.length > 52 ? json.slice(0, 49) + '…' : json;
  } catch {
    return String(value);
  }
}

function createValuePill(value, lang, cls = 'mx-val-chip') {
  const wrap = el('span', undefined, cls);
  if (isHexColorValue(value)) {
    const hex = value.trim().toLowerCase();
    const swatch = el('span', undefined, 'mx-hex-swatch');
    swatch.dataset.hex = hex;
    swatch.setAttribute('aria-hidden', 'true');
    swatch.style.backgroundColor = hex;
    wrap.append(swatch);
  }
  const text = el('code', formatDiffLeafValue(value, lang), 'mx-val-code');
  wrap.append(text);
  return wrap;
}

function buildMiniSwatchNode(colors) {
  const swatch = el('span', undefined, 'mx-theme-swatch');
  swatch.setAttribute('aria-hidden', 'true');
  const props = ['--mx-sw-ground', '--mx-sw-user', '--mx-sw-edge', '--mx-sw-reply'];
  for (let i = 0; i < props.length; i++) {
    if (colors[i]) swatch.style.setProperty(props[i], colors[i]);
  }
  return swatch;
}

let activeController = null;

/**
 * Mount (once) and open the accessible Studio Theme Mixer & Visual Diff modal (`#mixer-dialog`).
 */
export function openThemeMixerDialog(options = {}) {
  const opts = {
    initialTab: options.initialTab === 'diff' ? 'diff' : 'blend',
    getRecipe: options.getRecipe || (() => normalizeRecipe({})),
    getMode: options.getMode || (() => 'dark'),
    getLang: options.getLang || (() => 'en'),
    getCatalog: options.getCatalog || (() => THEME_PAGES.map(page => ({ page, recipe: null }))),
    loadPageRecipe: options.loadPageRecipe || (async id => {
      const page = THEME_PAGES.find(p => p.id === id);
      if (!page) throw new RangeError(`Unknown theme: ${id}`);
      return loadThemePage(page);
    }),
    getBasePresetRecipe: options.getBasePresetRecipe || (basePreset =>
      normalizeRecipe({ basePreset, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } })),
    onApply: options.onApply || (() => {}),
  };

  if (activeController && activeController.dialog.isConnected) {
    activeController.reopen(opts);
    return activeController;
  }

  let currentOpts = opts;
  let activeTab = opts.initialTab;
  let themeAId = CURRENT_DRAFT_ID;
  let themeBId = pickDefaultThemeB(opts.getRecipe());
  let diffRefId = BASE_PRESET_REF_ID;
  let diffLayerFilter = 'all';
  let picks = { ...DEFAULT_PICKS };
  let recipeA = null;
  let recipeB = null;
  let diffRefRecipe = null;
  let latestDiff = null;
  let latestBlended = null;
  let aaaBoostState = null;
  let renderTicket = 0;
  let previousFocus = null;
  const recipeCache = new Map();

  // Build modal dialog strictly via DOM APIs (zero innerHTML for strict CSP/security compliance)
  const dialog = document.createElement('dialog');
  dialog.id = 'mixer-dialog';
  dialog.className = 'mx-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'mixer-title');
  dialog.setAttribute('aria-describedby', 'mixer-subtitle');

  const shell = el('div', undefined, 'mx-shell');

  // Header
  const header = el('header', undefined, 'mx-header');
  const titleGroup = el('div', undefined, 'mx-title-group');
  const titleEl = el('h2', '', 'mx-title');
  titleEl.id = 'mixer-title';
  const subtitleEl = el('p', '', 'mx-subtitle');
  subtitleEl.id = 'mixer-subtitle';
  titleGroup.append(titleEl, subtitleEl);

  const closeBtn = el('button', '', 'mx-close');
  closeBtn.id = 'mixer-close';
  closeBtn.type = 'button';
  header.append(titleGroup, closeBtn);

  // Tablist
  const tabList = el('div', undefined, 'mx-tabs');
  tabList.id = 'mixer-tabs';
  tabList.setAttribute('role', 'tablist');

  const blendTab = el('button', '', 'mx-tab');
  blendTab.id = 'mixer-tab-blend';
  blendTab.type = 'button';
  blendTab.setAttribute('role', 'tab');
  blendTab.setAttribute('aria-controls', 'mixer-panel-blend');
  blendTab.dataset.mixerTab = 'blend';
  const blendTabLabel = el('span', '', 'mx-tab-label');
  blendTab.append(blendTabLabel);

  const diffTab = el('button', '', 'mx-tab');
  diffTab.id = 'mixer-tab-diff';
  diffTab.type = 'button';
  diffTab.setAttribute('role', 'tab');
  diffTab.setAttribute('aria-controls', 'mixer-panel-diff');
  diffTab.dataset.mixerTab = 'diff';
  const diffTabLabel = el('span', '', 'mx-tab-label');
  const diffTabBadge = el('span', '0', 'mx-tab-badge');
  diffTabBadge.id = 'mixer-diff-count-badge';
  diffTab.append(diffTabLabel, diffTabBadge);

  tabList.append(blendTab, diffTab);
  const tabs = [blendTab, diffTab];

  // Scrollable body
  const body = el('div', undefined, 'mx-body');

  // --- Panel 1: Theme Blender ---
  const blendPanel = el('section', undefined, 'mx-panel');
  blendPanel.id = 'mixer-panel-blend';
  blendPanel.setAttribute('role', 'tabpanel');
  blendPanel.setAttribute('aria-labelledby', 'mixer-tab-blend');

  // Source Pickers (Theme A <-> Swap <-> Theme B)
  const pickerGrid = el('div', undefined, 'mx-pickers');

  const buildPickerCard = (side) => {
    const card = el('div', undefined, `mx-picker-card mx-picker-${side.toLowerCase()}`);
    const top = el('div', undefined, 'mx-picker-top');
    const tag = el('span', side, `mx-side-pill mx-side-${side.toLowerCase()}`);
    const label = el('label', '', 'mx-picker-label');
    label.htmlFor = `mixer-theme-${side.toLowerCase()}`;
    const swatchSlot = el('span', undefined, 'mx-picker-swatch-slot');
    top.append(tag, label, swatchSlot);
    const select = el('select', undefined, 'mx-select');
    select.id = `mixer-theme-${side.toLowerCase()}`;
    card.append(top, select);
    return { card, label, swatchSlot, select };
  };

  const pickerA = buildPickerCard('A');
  const pickerB = buildPickerCard('B');

  const swapBtn = el('button', '⇄', 'mx-swap-btn');
  swapBtn.id = 'mixer-swap';
  swapBtn.type = 'button';

  pickerGrid.append(pickerA.card, swapBtn, pickerB.card);

  // Layer Matrix
  const matrixSection = el('div', undefined, 'mx-matrix-section');
  const matrixHead = el('div', undefined, 'mx-matrix-head');
  const matrixTitles = el('div', undefined, 'mx-matrix-titles');
  const matrixHeading = el('h3', '', 'mx-section-title');
  const matrixHint = el('p', '', 'mx-section-hint');
  matrixTitles.append(matrixHeading, matrixHint);

  const quickBar = el('div', undefined, 'mx-quick-bar');
  const quickAllABtn = el('button', '', 'mx-quick-btn');
  quickAllABtn.id = 'mixer-all-a';
  quickAllABtn.type = 'button';
  const quickSplitBtn = el('button', '', 'mx-quick-btn');
  quickSplitBtn.id = 'mixer-split';
  quickSplitBtn.type = 'button';
  const quickAllBBtn = el('button', '', 'mx-quick-btn');
  quickAllBBtn.id = 'mixer-all-b';
  quickAllBBtn.type = 'button';
  quickBar.append(quickAllABtn, quickSplitBtn, quickAllBBtn);

  matrixHead.append(matrixTitles, quickBar);

  const layerMatrix = el('div', undefined, 'mx-layer-matrix');
  layerMatrix.id = 'mixer-layer-matrix';

  const layerRows = new Map();
  for (const layer of MIXER_LAYERS) {
    const row = el('div', undefined, 'mx-layer-row');
    row.dataset.layer = layer;

    const info = el('div', undefined, 'mx-layer-info');
    const nameLine = el('div', undefined, 'mx-layer-name-line');
    const dot = el('span', undefined, 'mx-layer-dot');
    dot.dataset.layer = layer;
    dot.setAttribute('aria-hidden', 'true');
    const nameEl = el('span', '', 'mx-layer-name');
    const activeValEl = el('span', '', 'mx-layer-summary');
    nameLine.append(dot, nameEl);
    info.append(nameLine, activeValEl);

    const toggleGroup = el('div', undefined, 'mx-layer-toggle');
    toggleGroup.setAttribute('role', 'group');

    const btnA = el('button', 'A', 'mx-pick-btn mx-pick-a');
    btnA.type = 'button';
    btnA.dataset.mixerLayer = layer;
    btnA.dataset.mixerSource = 'A';

    const btnB = el('button', 'B', 'mx-pick-btn mx-pick-b');
    btnB.type = 'button';
    btnB.dataset.mixerLayer = layer;
    btnB.dataset.mixerSource = 'B';

    toggleGroup.append(btnA, btnB);
    row.append(info, toggleGroup);
    layerMatrix.append(row);
    layerRows.set(layer, { row, nameEl, activeValEl, toggleGroup, btnA, btnB });
  }
  matrixSection.append(matrixHead, layerMatrix);

  // Live Blended Preview Card
  const previewCard = el('div', undefined, 'mx-preview-card');
  previewCard.id = 'mixer-preview';

  const previewTop = el('div', undefined, 'mx-preview-top');
  const previewTitle = el('h3', '', 'mx-section-title');
  const previewMetaRight = el('div', undefined, 'mx-preview-badges');
  const swatchesEl = el('div', undefined, 'mx-swatches');
  swatchesEl.id = 'mixer-swatches';
  const contrastBadge = el('span', '', 'mx-contrast-badge');
  contrastBadge.id = 'mixer-contrast-badge';
  const contrastDot = el('span', undefined, 'mx-contrast-dot');
  contrastDot.setAttribute('aria-hidden', 'true');
  const contrastText = el('span', '', 'mx-contrast-text');
  contrastBadge.append(contrastDot, contrastText);

  const contrastDarkBadge = el('span', '', 'mx-contrast-badge');
  contrastDarkBadge.id = 'mixer-contrast-dark';
  contrastDarkBadge.dataset.mode = 'dark';
  const contrastDarkDot = el('span', undefined, 'mx-contrast-dot');
  contrastDarkDot.setAttribute('aria-hidden', 'true');
  const contrastDarkText = el('span', '', 'mx-contrast-text');
  contrastDarkBadge.append(contrastDarkDot, contrastDarkText);

  const contrastLightBadge = el('span', '', 'mx-contrast-badge');
  contrastLightBadge.id = 'mixer-contrast-light';
  contrastLightBadge.dataset.mode = 'light';
  const contrastLightDot = el('span', undefined, 'mx-contrast-dot');
  contrastLightDot.setAttribute('aria-hidden', 'true');
  const contrastLightText = el('span', '', 'mx-contrast-text');
  contrastLightBadge.append(contrastLightDot, contrastLightText);

  previewMetaRight.append(swatchesEl, contrastBadge, contrastDarkBadge, contrastLightBadge);
  previewTop.append(previewTitle, previewMetaRight);

  const miniStage = el('div', undefined, 'mx-mini-stage');
  miniStage.id = 'mixer-mini-stage';
  const miniUser = el('div', '', 'mx-mini-bubble mx-mini-user');
  const miniAssistant = el('div', '', 'mx-mini-bubble mx-mini-assistant');
  const miniChips = el('div', undefined, 'mx-mini-chips');
  miniChips.id = 'mixer-mini-chips';
  miniStage.append(miniUser, miniAssistant, miniChips);

  const previewFooterRow = el('div', undefined, 'mx-preview-top');
  const blendMetaBar = el('p', '', 'mx-blend-meta');
  blendMetaBar.id = 'mixer-blend-meta';

  const boostAaaBtn = el('button', '', 'mx-copy-md-btn');
  boostAaaBtn.id = 'mixer-boost-aaa';
  boostAaaBtn.type = 'button';
  previewFooterRow.append(blendMetaBar, boostAaaBtn);

  previewCard.append(previewTop, miniStage, previewFooterRow);
  blendPanel.append(pickerGrid, matrixSection, previewCard);

  // --- Panel 2: Visual Recipe Diff ---
  const diffPanel = el('section', undefined, 'mx-panel');
  diffPanel.id = 'mixer-panel-diff';
  diffPanel.setAttribute('role', 'tabpanel');
  diffPanel.setAttribute('aria-labelledby', 'mixer-tab-diff');
  diffPanel.hidden = true;

  const diffToolbar = el('div', undefined, 'mx-diff-toolbar');
  const refControl = el('label', undefined, 'mx-ref-control');
  const refLabelEl = el('span', '', 'mx-ref-label');
  const refSelect = el('select', undefined, 'mx-select');
  refSelect.id = 'mixer-diff-ref';
  refControl.append(refLabelEl, refSelect);

  const copyMdBtn = el('button', '', 'mx-copy-md-btn');
  copyMdBtn.id = 'mixer-diff-copy';
  copyMdBtn.type = 'button';
  diffToolbar.append(refControl, copyMdBtn);

  const diffSummaryBar = el('div', undefined, 'mx-diff-summary-bar');
  const diffSummaryText = el('span', '', 'mx-diff-summary-text');
  diffSummaryText.id = 'mixer-diff-summary';
  const diffDirectionText = el('span', '', 'mx-diff-direction');
  diffDirectionText.id = 'mixer-diff-direction';
  diffSummaryBar.append(diffSummaryText, diffDirectionText);

  const diffChips = el('div', undefined, 'mx-diff-chips');
  diffChips.id = 'mixer-diff-chips';

  const diffEmpty = el('div', undefined, 'mx-diff-empty');
  diffEmpty.id = 'mixer-diff-empty';
  diffEmpty.hidden = true;
  const diffEmptyTitle = el('p', '', 'mx-diff-empty-title');
  const diffEmptyDesc = el('p', '', 'mx-diff-empty-desc');
  diffEmpty.append(diffEmptyTitle, diffEmptyDesc);

  const diffList = el('div', undefined, 'mx-diff-list');
  diffList.id = 'mixer-diff-list';

  const fallbackWrap = el('div', undefined, 'mx-fallback-wrap');
  fallbackWrap.id = 'mixer-diff-fallback-wrap';
  fallbackWrap.hidden = true;
  const fallbackBox = el('textarea', '', 'mx-fallback-box');
  fallbackBox.id = 'mixer-diff-fallback';
  fallbackBox.dir = 'ltr';
  fallbackBox.readOnly = true;
  fallbackBox.rows = 6;
  fallbackBox.spellcheck = false;
  fallbackWrap.append(fallbackBox);

  diffPanel.append(diffToolbar, diffSummaryBar, diffChips, diffEmpty, diffList, fallbackWrap);
  body.append(blendPanel, diffPanel);

  // Footer
  const footer = el('footer', undefined, 'mx-footer');
  const statusEl = el('p', '', 'mx-status');
  statusEl.id = 'mixer-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');

  const footerActions = el('div', undefined, 'mx-footer-actions');
  const cancelBtn = el('button', '', 'mx-cancel-btn');
  cancelBtn.id = 'mixer-cancel';
  cancelBtn.type = 'button';
  const applyBtn = el('button', '', 'mx-primary-btn');
  applyBtn.id = 'mixer-apply';
  applyBtn.type = 'button';
  footerActions.append(cancelBtn, applyBtn);
  footer.append(statusEl, footerActions);

  shell.append(header, tabList, body, footer);
  dialog.append(shell);
  document.body.append(dialog);

  function setStatus(text, tone = '') {
    statusEl.textContent = text;
    if (tone) statusEl.dataset.tone = tone;
    else delete statusEl.dataset.tone;
  }

  function themeLabelFor(id, lang) {
    const t = getCopy(lang);
    if (id === CURRENT_DRAFT_ID) return t.currentDraft;
    if (id === BASE_PRESET_REF_ID) {
      const current = currentOpts.getRecipe();
      return t.basePresetOption(humanOption(current.basePreset, lang));
    }
    const page = THEME_PAGES.find(p => p.id === id);
    if (!page) return id;
    return lang === 'zh' ? page.titleZh : page.title;
  }

  function populateThemeSelect(selectNode, selectedId, includeCurrent = true, includeBase = false) {
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    const fragment = document.createDocumentFragment();
    if (includeCurrent) {
      fragment.append(new Option(t.currentDraft, CURRENT_DRAFT_ID));
    }
    if (includeBase) {
      const current = currentOpts.getRecipe();
      fragment.append(new Option(t.basePresetOption(humanOption(current.basePreset, lang)), BASE_PRESET_REF_ID));
    }
    const group = document.createElement('optgroup');
    group.label = t.catalogGroupLabel;
    for (const page of THEME_PAGES) {
      const label = lang === 'zh' ? `${page.titleZh} (${page.title})` : page.title;
      group.append(new Option(label, page.id));
    }
    fragment.append(group);
    selectNode.replaceChildren(fragment);
    selectNode.value = selectedId;
  }

  async function resolveThemeRecipe(id) {
    if (id === CURRENT_DRAFT_ID) return normalizeRecipe(currentOpts.getRecipe());
    if (id === BASE_PRESET_REF_ID) {
      const current = currentOpts.getRecipe();
      return normalizeRecipe(currentOpts.getBasePresetRecipe(current.basePreset));
    }
    const catalog = currentOpts.getCatalog();
    const loaded = catalog.find(entry => entry.page?.id === id && entry.recipe)?.recipe;
    if (loaded) {
      recipeCache.set(id, loaded);
      return normalizeRecipe(loaded);
    }
    if (recipeCache.has(id)) return normalizeRecipe(recipeCache.get(id));
    const fetched = await currentOpts.loadPageRecipe(id);
    const norm = normalizeRecipe(fetched);
    recipeCache.set(id, norm);
    return norm;
  }

  function swatchForThemeId(id, resolvedRecipe) {
    if (id === CURRENT_DRAFT_ID || id === BASE_PRESET_REF_ID) {
      const base = resolvedRecipe?.basePreset || currentOpts.getRecipe().basePreset;
      return swatchColors(base, base);
    }
    const page = THEME_PAGES.find(p => p.id === id);
    return swatchColors(id, resolvedRecipe?.basePreset || page?.sourceSlug || id);
  }

  function applyStaticCopy() {
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    titleEl.textContent = t.dialogTitle;
    subtitleEl.textContent = t.dialogSubtitle;
    closeBtn.textContent = t.close;
    closeBtn.setAttribute('aria-label', t.close);
    tabList.setAttribute('aria-label', t.tabsLabel);
    blendTabLabel.textContent = t.tabBlend;
    diffTabLabel.textContent = t.tabDiff;

    pickerA.label.textContent = t.themeALabel;
    pickerB.label.textContent = t.themeBLabel;
    swapBtn.title = t.swapLabel;
    swapBtn.setAttribute('aria-label', t.swapLabel);

    matrixHeading.textContent = t.layerMatrixHeading;
    matrixHint.textContent = t.layerMatrixHint;
    quickAllABtn.textContent = t.quickAllA;
    quickSplitBtn.textContent = t.quickSplit;
    quickAllBBtn.textContent = t.quickAllB;

    for (const [layer, row] of layerRows) {
      row.nameEl.textContent = t.layerNames[layer];
      row.row.title = t.layerHints[layer];
      row.toggleGroup.setAttribute('aria-label', t.layerNames[layer]);
      row.btnA.setAttribute('aria-label', `${t.layerNames[layer]}: ${t.themeALabel}`);
      row.btnB.setAttribute('aria-label', `${t.layerNames[layer]}: ${t.themeBLabel}`);
    }

    previewTitle.textContent = t.previewHeading;
    miniUser.textContent = t.sampleUser;
    miniAssistant.textContent = t.sampleAssistant;
    boostAaaBtn.title = t.boostAaaTip;

    refLabelEl.textContent = t.refLabel;
    copyMdBtn.textContent = t.copyMarkdown;
    diffEmptyTitle.textContent = t.noDiffTitle;
    diffEmptyDesc.textContent = t.noDiffDesc;
    fallbackBox.setAttribute('aria-label', t.fallbackLabel);

    cancelBtn.textContent = activeTab === 'diff' ? t.done : t.cancel;
    applyBtn.textContent = t.applyBlend;

    populateThemeSelect(pickerA.select, themeAId, true, false);
    populateThemeSelect(pickerB.select, themeBId, true, false);
    populateThemeSelect(refSelect, diffRefId, false, true);
  }

  function setTab(nextTab, focusTab = false) {
    activeTab = nextTab === 'diff' ? 'diff' : 'blend';
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    for (const tab of tabs) {
      const selected = tab.dataset.mixerTab === activeTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && (focusTab || tabs.includes(document.activeElement))) {
        tab.focus({ preventScroll: true });
      }
    }
    blendPanel.hidden = activeTab !== 'blend';
    diffPanel.hidden = activeTab !== 'diff';
    applyBtn.hidden = activeTab !== 'blend';
    cancelBtn.textContent = activeTab === 'diff' ? t.done : t.cancel;
    fallbackWrap.hidden = true;
    setStatus('');
    renderAll();
  }

  function renderBlenderUi() {
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    if (!recipeA || !recipeB) return;

    pickerA.swatchSlot.replaceChildren(buildMiniSwatchNode(swatchForThemeId(themeAId, recipeA)));
    pickerB.swatchSlot.replaceChildren(buildMiniSwatchNode(swatchForThemeId(themeBId, recipeB)));

    const baseBlended = blendRecipes(recipeA, recipeB, picks);
    const blended = aaaBoostState?.recipe || baseBlended;
    latestBlended = blended;

    for (const layer of MIXER_LAYERS) {
      const row = layerRows.get(layer);
      const chosen = picks[layer] === 'B' ? 'B' : 'A';
      const sourceRecipe = chosen === 'B' ? recipeB : recipeA;
      row.row.dataset.selected = chosen;
      row.btnA.setAttribute('aria-pressed', String(chosen === 'A'));
      row.btnB.setAttribute('aria-pressed', String(chosen === 'B'));
      row.activeValEl.textContent = summarizeLayer(sourceRecipe, layer, lang);
    }

    const surfaceThemeId = picks.surface === 'B' ? themeBId : themeAId;
    const preview = previewBlendedRecipe(blended, {
      mode: currentOpts.getMode(),
      surfaceThemeId: surfaceThemeId === CURRENT_DRAFT_ID ? null : surfaceThemeId,
    });

    miniStage.dataset.mode = preview.mode;
    miniStage.style.setProperty('--mx-stage-ground', preview.paint.ground);
    miniStage.style.setProperty('--mx-stage-user-bg', preview.paint.userBg);
    miniStage.style.setProperty('--mx-stage-user-ink', preview.paint.userInk);
    miniStage.style.setProperty('--mx-stage-assistant-bg', preview.paint.assistantBg);
    miniStage.style.setProperty('--mx-stage-assistant-ink', preview.paint.assistantInk);
    miniStage.style.setProperty('--mx-stage-edge', preview.paint.edge);
    miniStage.style.setProperty('--mx-stage-radius', preview.paint.radius);
    miniStage.style.setProperty('--mx-stage-border', preview.paint.borderStyle);

    swatchesEl.replaceChildren(...preview.swatches.map(sw => {
      const dot = el('span', undefined, 'mx-swatch-dot');
      dot.style.backgroundColor = sw.hex;
      dot.dataset.swatchKey = sw.key;
      dot.dataset.hex = sw.hex;
      dot.title = `${t.swatchLabels[sw.key] || sw.key}: ${sw.hex}`;
      return dot;
    }));

    const ratioText = preview.minRatio.toFixed(1);
    contrastBadge.dataset.grade = preview.grade;
    contrastBadge.dataset.ok = String(preview.ok);
    contrastBadge.dataset.ratio = preview.minRatio.toFixed(2);
    contrastText.textContent = t.contrastBadge(preview.grade, ratioText);
    contrastBadge.title = preview.ok
      ? t.contrastPassTip(preview.grade, ratioText)
      : t.contrastWarnTip(preview.grade, ratioText);

    const darkAudit = preview.dualContrast.dark;
    const darkRatioText = darkAudit.minRatio.toFixed(1);
    contrastDarkBadge.dataset.grade = darkAudit.grade;
    contrastDarkBadge.dataset.ok = String(darkAudit.ok);
    contrastDarkBadge.dataset.ratio = darkAudit.minRatio.toFixed(2);
    contrastDarkText.textContent = t.contrastDarkBadge(darkAudit.grade, darkRatioText);
    contrastDarkBadge.title = darkAudit.ok
      ? t.contrastPassTip(darkAudit.grade, darkRatioText)
      : t.contrastWarnTip(darkAudit.grade, darkRatioText);

    const lightAudit = preview.dualContrast.light;
    const lightRatioText = lightAudit.minRatio.toFixed(1);
    contrastLightBadge.dataset.grade = lightAudit.grade;
    contrastLightBadge.dataset.ok = String(lightAudit.ok);
    contrastLightBadge.dataset.ratio = lightAudit.minRatio.toFixed(2);
    contrastLightText.textContent = t.contrastLightBadge(lightAudit.grade, lightRatioText);
    contrastLightBadge.title = lightAudit.ok
      ? t.contrastPassTip(lightAudit.grade, lightRatioText)
      : t.contrastWarnTip(lightAudit.grade, lightRatioText);

    const alreadyAaa = preview.minRatio >= 7 && darkAudit.minRatio >= 7 && lightAudit.minRatio >= 7;
    const isBoosted = Boolean(aaaBoostState?.changed);
    boostAaaBtn.textContent = (isBoosted || alreadyAaa) ? t.boostAaaDone : t.boostAaa;
    boostAaaBtn.dataset.boosted = String(isBoosted || alreadyAaa);
    boostAaaBtn.setAttribute('aria-pressed', String(isBoosted));
    boostAaaBtn.disabled = isBoosted || alreadyAaa;

    miniChips.replaceChildren(...MIXER_LAYERS.map(layer => {
      const side = picks[layer] === 'B' ? 'B' : 'A';
      const chip = el('span', `${t.layerNames[layer]}: ${side}`, `mx-mini-chip mx-mini-chip-${side.toLowerCase()}`);
      chip.dataset.layer = layer;
      chip.dataset.side = side;
      return chip;
    }));

    const deltaFromDraft = diffRecipes(currentOpts.getRecipe(), blended);
    const baseDeltaText = t.blendedChanges(deltaFromDraft.count);
    blendMetaBar.textContent = aaaBoostState?.changed
      ? `${baseDeltaText} · ${t.boostAaaInline(aaaBoostState.beforeRatio, aaaBoostState.afterRatio)}`
      : baseDeltaText;
    applyBtn.disabled = false;
  }

  function renderDiffUi() {
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    const current = normalizeRecipe(currentOpts.getRecipe());
    if (!diffRefRecipe) return;

    const summary = summarizeRecipeDiff(diffRefRecipe, current);
    latestDiff = summary;
    diffTabBadge.textContent = String(summary.count);
    diffTabBadge.dataset.hasChanges = String(summary.count > 0);

    const refName = themeLabelFor(diffRefId, lang);
    diffDirectionText.textContent = t.directionLabel(refName, t.currentDraft);

    if (summary.equal) {
      diffLayerFilter = 'all';
      diffSummaryText.textContent = t.noDiffTitle;
      diffChips.replaceChildren();
      diffChips.hidden = true;
      diffEmpty.hidden = false;
      diffList.hidden = true;
      diffList.replaceChildren();
      copyMdBtn.disabled = false;
      return;
    }

    if (diffLayerFilter !== 'all' && !summary.layersChanged.includes(diffLayerFilter)) {
      diffLayerFilter = 'all';
    }

    diffSummaryText.textContent = t.diffSummary(summary.count, summary.layersChanged.length);
    diffEmpty.hidden = true;
    diffList.hidden = false;
    diffChips.hidden = false;
    copyMdBtn.disabled = false;

    // Layer filter chips
    const chipNodes = [];
    const allChip = el('button', t.allLayersChip(summary.count), 'mx-diff-chip');
    allChip.type = 'button';
    allChip.dataset.diffFilter = 'all';
    allChip.setAttribute('aria-pressed', String(diffLayerFilter === 'all'));
    allChip.addEventListener('click', () => {
      diffLayerFilter = 'all';
      renderDiffUi();
    });
    chipNodes.push(allChip);

    for (const layer of summary.layersChanged) {
      const chip = el('button', undefined, 'mx-diff-chip');
      chip.type = 'button';
      chip.dataset.diffFilter = layer;
      chip.dataset.layer = layer;
      chip.setAttribute('aria-pressed', String(diffLayerFilter === layer));
      const dot = el('span', undefined, 'mx-layer-dot');
      dot.dataset.layer = layer;
      dot.setAttribute('aria-hidden', 'true');
      const label = el('span', `${t.layerNames[layer] || layer} · ${summary.countsByLayer[layer]}`);
      chip.append(dot, label);
      chip.addEventListener('click', () => {
        diffLayerFilter = diffLayerFilter === layer ? 'all' : layer;
        renderDiffUi();
      });
      chipNodes.push(chip);
    }
    diffChips.replaceChildren(...chipNodes);

    // Grouped layer sections
    const visibleLayers = diffLayerFilter === 'all'
      ? summary.layersChanged
      : summary.layersChanged.filter(layer => layer === diffLayerFilter);

    const groupNodes = visibleLayers.map(layer => {
      const entries = summary.byLayer[layer] || [];
      const card = el('section', undefined, 'mx-diff-group');
      card.dataset.diffLayer = layer;

      const cardHead = el('div', undefined, 'mx-diff-group-head');
      const cardTitle = el('div', undefined, 'mx-diff-group-title');
      const dot = el('span', undefined, 'mx-layer-dot');
      dot.dataset.layer = layer;
      dot.setAttribute('aria-hidden', 'true');
      const layerLabel = t.layerNames[layer] || layer;
      const nameEl = el('h3', layerLabel, 'mx-diff-layer-name');
      const countPill = el('span', String(entries.length), 'mx-diff-count');
      cardTitle.append(dot, nameEl, countPill);

      const revertBtn = el('button', t.revertLayer, 'mx-revert-btn');
      revertBtn.type = 'button';
      revertBtn.dataset.revertLayer = layer;
      revertBtn.setAttribute('aria-label', t.revertLayerAria(layerLabel));
      revertBtn.addEventListener('click', () => {
        const latestCurrent = normalizeRecipe(currentOpts.getRecipe());
        const nextRecipe = revertDiffLayer(latestCurrent, diffRefRecipe, layer);
        currentOpts.onApply(nextRecipe, {
          action: 'revert-layer',
          layer,
          layerLabel,
          refLabel: refName,
        });
        // Refresh diff and themeA if Theme A is Current Draft
        if (themeAId === CURRENT_DRAFT_ID) recipeA = nextRecipe;
        if (themeBId === CURRENT_DRAFT_ID) recipeB = nextRecipe;
        if (diffRefId === BASE_PRESET_REF_ID) {
          diffRefRecipe = normalizeRecipe(currentOpts.getBasePresetRecipe(nextRecipe.basePreset));
          populateThemeSelect(refSelect, diffRefId, false, true);
        }
        renderDiffUi();
        renderBlenderUi();
        setStatus(t.revertedStatus(layerLabel), 'success');
      });

      cardHead.append(cardTitle, revertBtn);

      const rowsWrap = el('div', undefined, 'mx-diff-rows');
      for (const change of entries) {
        const row = el('div', undefined, 'mx-diff-row');
        row.dataset.diffPath = change.path;
        row.dataset.diffKind = change.kind;

        const kindSym = change.kind === 'added' ? '+' : change.kind === 'removed' ? '−' : '~';
        const kindBadge = el('span', kindSym, `mx-kind-badge mx-kind-${change.kind}`);
        kindBadge.title = t.kindLabels[change.kind];
        kindBadge.setAttribute('aria-label', t.kindLabels[change.kind]);

        const pathCode = el('code', change.path, 'mx-diff-path');

        const valuesWrap = el('div', undefined, 'mx-diff-values');
        if (change.kind === 'changed') {
          const arrow = el('span', '→', 'mx-diff-arrow');
          arrow.setAttribute('aria-hidden', 'true');
          valuesWrap.append(
            createValuePill(change.before, lang, 'mx-val-chip mx-val-before'),
            arrow,
            createValuePill(change.after, lang, 'mx-val-chip mx-val-after'),
          );
        } else if (change.kind === 'added') {
          valuesWrap.append(createValuePill(change.after, lang, 'mx-val-chip mx-val-added'));
        } else {
          valuesWrap.append(createValuePill(change.before, lang, 'mx-val-chip mx-val-removed'));
        }

        row.append(kindBadge, pathCode, valuesWrap);
        rowsWrap.append(row);
      }

      card.append(cardHead, rowsWrap);
      return card;
    });

    diffList.replaceChildren(...groupNodes);
  }

  async function renderAll() {
    const ticket = ++renderTicket;
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    applyBtn.disabled = true;
    try {
      const [a, b, ref] = await Promise.all([
        resolveThemeRecipe(themeAId),
        resolveThemeRecipe(themeBId),
        resolveThemeRecipe(diffRefId),
      ]);
      if (ticket !== renderTicket) return;
      recipeA = a;
      recipeB = b;
      diffRefRecipe = ref;
      renderBlenderUi();
      renderDiffUi();
    } catch (error) {
      if (ticket === renderTicket) {
        setStatus(t.loadError(error.message), 'warning');
      }
    }
  }

  function close({ restoreFocus = true } = {}) {
    if (!dialog.open) return;
    dialog.close();
    const target = previousFocus;
    previousFocus = null;
    if (restoreFocus && target?.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function reopen(nextOpts) {
    currentOpts = { ...currentOpts, ...nextOpts };
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const current = normalizeRecipe(currentOpts.getRecipe());
    // Ensure Theme B still contrasts cleanly if user picked Theme B in Studio before reopening
    if (themeAId === CURRENT_DRAFT_ID && themeBId === current.basePreset) {
      themeBId = pickDefaultThemeB(current);
    }
    diffLayerFilter = 'all';
    aaaBoostState = null;
    fallbackWrap.hidden = true;
    applyStaticCopy();
    setTab(nextOpts.initialTab || 'blend');
    if (!dialog.open) dialog.showModal();
    const selectedTabNode = activeTab === 'diff' ? diffTab : blendTab;
    selectedTabNode.focus({ preventScroll: true });
  }

  // Event wiring
  closeBtn.addEventListener('click', () => close());
  cancelBtn.addEventListener('click', () => close());

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });

  for (const tab of tabs) {
    tab.addEventListener('click', () => setTab(tab.dataset.mixerTab));
  }
  tabList.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;
    event.preventDefault();
    const nextIdx = event.key === 'Home' ? 0
      : event.key === 'End' ? tabs.length - 1
        : (idx + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    setTab(tabs[nextIdx].dataset.mixerTab, true);
  });

  function clearAaaBoost() {
    aaaBoostState = null;
  }

  pickerA.select.addEventListener('change', () => {
    themeAId = pickerA.select.value;
    clearAaaBoost();
    setStatus('');
    renderAll();
  });
  pickerB.select.addEventListener('change', () => {
    themeBId = pickerB.select.value;
    clearAaaBoost();
    setStatus('');
    renderAll();
  });
  swapBtn.addEventListener('click', () => {
    const prevA = themeAId;
    themeAId = themeBId;
    themeBId = prevA;
    pickerA.select.value = themeAId;
    pickerB.select.value = themeBId;
    const prevRecipeA = recipeA;
    recipeA = recipeB;
    recipeB = prevRecipeA;
    clearAaaBoost();
    setStatus('');
    if (recipeA && recipeB) renderBlenderUi();
    else renderAll();
  });

  quickAllABtn.addEventListener('click', () => {
    for (const layer of MIXER_LAYERS) picks[layer] = 'A';
    clearAaaBoost();
    setStatus('');
    renderBlenderUi();
  });
  quickSplitBtn.addEventListener('click', () => {
    picks = { ...DEFAULT_PICKS };
    clearAaaBoost();
    setStatus('');
    renderBlenderUi();
  });
  quickAllBBtn.addEventListener('click', () => {
    for (const layer of MIXER_LAYERS) picks[layer] = 'B';
    clearAaaBoost();
    setStatus('');
    renderBlenderUi();
  });

  for (const [layer, row] of layerRows) {
    row.btnA.addEventListener('click', () => {
      picks[layer] = 'A';
      clearAaaBoost();
      setStatus('');
      renderBlenderUi();
    });
    row.btnB.addEventListener('click', () => {
      picks[layer] = 'B';
      clearAaaBoost();
      setStatus('');
      renderBlenderUi();
    });
  }

  boostAaaBtn.addEventListener('click', () => {
    if (!recipeA || !recipeB) return;
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    const currentBlended = latestBlended || blendRecipes(recipeA, recipeB, picks);
    const boosted = boostRecipeContrastAAA(currentBlended, { mode: currentOpts.getMode() });
    const beforeRatio = boosted.before.active.minRatio.toFixed(1);
    const afterRatio = boosted.after.active.minRatio.toFixed(1);
    const darkRatio = boosted.after.dark.minRatio.toFixed(1);
    const lightRatio = boosted.after.light.minRatio.toFixed(1);
    aaaBoostState = {
      recipe: boosted.recipe,
      changed: boosted.changed,
      beforeRatio,
      afterRatio,
      darkRatio,
      lightRatio,
    };
    renderBlenderUi();
    setStatus(
      boosted.changed
        ? t.boostAaaStatus(beforeRatio, afterRatio, darkRatio, lightRatio)
        : t.boostAaaAlready(darkRatio, lightRatio),
      'success',
    );
  });

  applyBtn.addEventListener('click', () => {
    if (!latestBlended) return;
    const lang = currentOpts.getLang();
    const labelA = themeLabelFor(themeAId, lang);
    const labelB = themeLabelFor(themeBId, lang);
    const applied = structuredClone(latestBlended);
    currentOpts.onApply(applied, {
      action: 'blend',
      themeAId,
      themeBId,
      labelA,
      labelB,
      picks: { ...picks },
    });
    close();
  });

  refSelect.addEventListener('change', () => {
    diffRefId = refSelect.value;
    diffLayerFilter = 'all';
    aaaBoostState = null;
    fallbackWrap.hidden = true;
    setStatus('');
    renderAll();
  });

  copyMdBtn.addEventListener('click', async () => {
    if (!latestDiff) return;
    const lang = currentOpts.getLang();
    const t = getCopy(lang);
    const refName = themeLabelFor(diffRefId, lang);
    const markdown = formatRecipeDiffText(latestDiff, {
      format: 'markdown',
      title: `${refName} → ${t.currentDraft}`,
    });
    try {
      if (!globalThis.navigator?.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await globalThis.navigator.clipboard.writeText(markdown);
      fallbackWrap.hidden = true;
      setStatus(t.copiedMarkdown, 'success');
    } catch {
      fallbackBox.value = markdown;
      fallbackWrap.hidden = false;
      fallbackBox.focus({ preventScroll: true });
      fallbackBox.select();
      setStatus(t.copyFallback, 'warning');
    }
  });

  activeController = {
    dialog,
    reopen,
    close,
    setLang: () => {
      applyStaticCopy();
      if (dialog.open) {
        renderBlenderUi();
        renderDiffUi();
      }
    },
  };

  reopen(opts);
  return activeController;
}

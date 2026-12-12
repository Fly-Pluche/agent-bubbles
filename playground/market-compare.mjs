import { createBubbleEngine } from '../src/core/engine.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { getPersona } from '../src/personas/assets.mjs';
import { canonicalMarketBase } from './market-share.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';
import { swatchColors } from './swatches.mjs';

export const MIN_COMPARE_THEMES = 2;
export const MAX_COMPARE_THEMES = 3;
export const COMPARE_SCOPE_PREFIX = 'ab-cmp-';

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FORBIDDEN_SLUGS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);
const DEFAULT_VALID_SLUGS = new Set(THEME_PAGES.map(page => page.slug));

const COPY = {
  en: {
    compare: 'Compare',
    comparing: 'Selected',
    compareCardLabel: name => `Add ${name} to compare`,
    compareCardRemoveLabel: name => `Remove ${name} from compare`,
    dockLabel: 'Theme comparison dock',
    dockCount: (n, max) => `${n} / ${max} selected`,
    dockHintOne: 'Pick 1 more theme to compare side-by-side.',
    dockHintReady: n => `${n} themes ready for live comparison.`,
    dockMaxReached: 'Up to 3 themes can be compared at once. Remove one to add another.',
    compareBtn: n => (n >= MIN_COMPARE_THEMES ? `Compare ${n} Themes` : 'Compare Themes'),
    copyLink: 'Copy Compare Link',
    clear: 'Clear',
    removePill: name => `Remove ${name} from compare`,
    dialogTitle: 'Theme Compare Arena',
    dialogSubtitle: n => `${n} live themes side-by-side · type in any composer to mirror effects`,
    modeGroupLabel: 'Synchronized comparison appearance',
    dark: 'Dark',
    light: 'Light',
    close: 'Close',
    loading: 'Loading live theme previews…',
    loadError: 'Could not load one or more themes. Try again.',
    paletteLabel: 'Palette',
    ambientLabel: 'Ambient',
    typingLabel: 'Typing FX',
    none: 'None',
    classicBadge: 'Classic',
    openStudio: 'Open in Studio',
    openingStudio: 'Opening…',
    tryFull: 'Try Full Page',
    studioError: 'Could not open this theme in Studio. Try again.',
    copied: 'Compare link copied.',
    manualCopy: 'Copy the compare link manually.',
    linkLabel: 'Shareable compare link',
    badCompareUrl: 'Unknown or invalid compare themes in URL were ignored.',
    needOneMoreUrl: 'Selected 1 theme from link. Pick 1 more to compare.',
    inputPlaceholder: 'Type here to test typing FX across all themes…',
    inputLabel: name => `Simulated chat input for ${name}`,
    sendLabel: name => `Send simulated message to ${name}`,
    previewing: 'Previewing reply…',
    wcagTitle: (grade, ratio, role) => `WCAG 2.1 ${grade} · ${ratio}:1 min contrast (${role})`,
    wcagLow: ratio => `Low · ${ratio}:1`,
    wcagLowTitle: (ratio, role, mode) => `Low WCAG 2.1 contrast in ${mode} mode (${ratio}:1 on ${role}, below 4.5:1 AA)`,
  },
  zh: {
    compare: '对比',
    comparing: '已选',
    compareCardLabel: name => `加入对比 · ${name}`,
    compareCardRemoveLabel: name => `移出对比 · ${name}`,
    dockLabel: '主题对比栏',
    dockCount: (n, max) => `已选 ${n} / ${max}`,
    dockHintOne: '再选 1 套主题即可开启同屏对比。',
    dockHintReady: n => `已选 ${n} 套主题，可立即同屏实时对比。`,
    dockMaxReached: '最多同时对比 3 套主题，请先移出 1 套再添加。',
    compareBtn: n => (n >= MIN_COMPARE_THEMES ? `同屏对比 (${n})` : '同屏对比'),
    copyLink: '复制对比链接',
    clear: '清空',
    removePill: name => `移出对比 · ${name}`,
    dialogTitle: '主题同屏对比台',
    dialogSubtitle: n => `${n} 套主题实时同屏渲染 · 在任意输入框打字可同步触发特效`,
    modeGroupLabel: '同步切换对比明暗模式',
    dark: '深色',
    light: '浅色',
    close: '关闭',
    loading: '正在加载实时主题预览…',
    loadError: '部分主题加载失败，请重试。',
    paletteLabel: '配色材质',
    ambientLabel: '氛围背景',
    typingLabel: '打字特效',
    none: '无',
    classicBadge: '经典',
    openStudio: '在 Studio 打开',
    openingStudio: '打开中…',
    tryFull: '试玩',
    studioError: '暂时无法在 Studio 打开该主题，请重试。',
    copied: '已复制对比链接。',
    manualCopy: '无法自动复制，请手动复制对比链接。',
    linkLabel: '可分享对比链接',
    badCompareUrl: '已忽略地址中无效的对比主题参数。',
    needOneMoreUrl: '已从链接预选 1 套主题，再选 1 套即可对比。',
    inputPlaceholder: '在这里打字，同步体验多套主题打字特效…',
    inputLabel: name => `${name} 模拟输入框`,
    sendLabel: name => `向 ${name} 发送模拟消息`,
    previewing: '正在预览回复…',
    wcagTitle: (grade, ratio, role) => `WCAG 2.1 ${grade} · 最低对比度 ${ratio}:1（${role}）`,
    wcagLow: ratio => `偏低 · ${ratio}:1`,
    wcagLowTitle: (ratio, role, mode) => `${mode === 'dark' ? '深色' : '浅色'}模式下对比度偏低（${role} ${ratio}:1，低于 4.5:1 AA）`,
  },
};

function toSlugSet(validSlugs) {
  if (validSlugs == null) return DEFAULT_VALID_SLUGS;
  const out = new Set();
  if (validSlugs instanceof Set || Array.isArray(validSlugs) || typeof validSlugs[Symbol.iterator] === 'function') {
    for (const item of validSlugs) {
      const slug = typeof item === 'string' ? item : item && typeof item === 'object' ? item.slug : null;
      if (typeof slug === 'string' && SAFE_SLUG_RE.test(slug) && !FORBIDDEN_SLUGS.has(slug)) {
        out.add(slug);
      }
    }
  }
  return out;
}

function extractRawCompareEntries(input) {
  if (input instanceof URLSearchParams) {
    const present = input.has('compare');
    const raw = input.get('compare') ?? '';
    return { present, entries: raw ? raw.split(',') : [] };
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return { present: false, entries: [] };
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        const present = parsed.searchParams.has('compare');
        const raw = parsed.searchParams.get('compare') ?? '';
        return { present, entries: raw ? raw.split(',') : [] };
      } catch {
        return { present: false, entries: [] };
      }
    }
    if (trimmed.startsWith('?') || /(?:^|&)compare=/.test(trimmed)) {
      const params = new URLSearchParams(trimmed.startsWith('?') ? trimmed.slice(1) : trimmed);
      const present = params.has('compare');
      const raw = params.get('compare') ?? '';
      return { present, entries: raw ? raw.split(',') : [] };
    }
    return { present: true, entries: trimmed.split(',') };
  }
  if (Array.isArray(input) || (input && typeof input === 'object' && typeof input[Symbol.iterator] === 'function')) {
    const entries = [...input];
    return { present: entries.length > 0, entries };
  }
  return { present: false, entries: [] };
}

/**
 * Inspect a compare query/list and return validated, deduped, capped slugs
 * along with diagnostics for UI notices.
 */
export function inspectCompareSearch(input, validSlugs = DEFAULT_VALID_SLUGS) {
  const allowed = toSlugSet(validSlugs);
  const { present, entries } = extractRawCompareEntries(input);
  const seen = new Set();
  let dropped = 0;
  let duplicates = 0;
  let capped = 0;

  for (const entry of entries) {
    if (typeof entry !== 'string') {
      dropped++;
      continue;
    }
    const slug = entry.trim();
    if (!slug) continue;
    if (!SAFE_SLUG_RE.test(slug) || FORBIDDEN_SLUGS.has(slug) || !allowed.has(slug)) {
      dropped++;
      continue;
    }
    if (seen.has(slug)) {
      duplicates++;
      continue;
    }
    if (seen.size >= MAX_COMPARE_THEMES) {
      capped++;
      continue;
    }
    seen.add(slug);
  }

  const slugs = [...seen];
  return {
    present,
    slugs,
    dropped,
    duplicates,
    capped,
    compareReady: slugs.length >= MIN_COMPARE_THEMES,
  };
}

/**
 * Parse and strictly validate `?compare=slug1,slug2[,slug3]` (or raw list)
 * against known catalog slugs, deduped and capped at 3. Returns `[]` when
 * fewer than 2 valid distinct themes remain.
 */
export function parseCompareSlugs(input, validSlugs = DEFAULT_VALID_SLUGS) {
  const { slugs, compareReady } = inspectCompareSearch(input, validSlugs);
  return compareReady ? slugs : [];
}

/**
 * Build a relative `?compare=slug1,slug2[,slug3]` query string for 2-3 valid themes.
 * Returns `''` when fewer than 2 valid themes are supplied.
 */
export function buildCompareQuery(slugs, validSlugs = DEFAULT_VALID_SLUGS) {
  const clean = parseCompareSlugs(Array.isArray(slugs) || slugs instanceof Set ? [...slugs] : slugs, validSlugs);
  return clean.length >= MIN_COMPARE_THEMES ? '?compare=' + clean.map(encodeURIComponent).join(',') : '';
}

/**
 * Build a canonical shareable Market Compare URL (banning localhost/private params),
 * or a relative `?compare=...` string when `options.relative` is true.
 * Returns `''` when fewer than 2 valid themes are supplied.
 */
export function buildCompareSearchUrl(slugs, validOrOptions = {}, maybeOptions = {}) {
  let validSlugs = DEFAULT_VALID_SLUGS;
  let options = validOrOptions || {};
  if (validOrOptions instanceof Set || Array.isArray(validOrOptions)) {
    validSlugs = validOrOptions;
    options = maybeOptions || {};
  } else if (options.validSlugs != null) {
    validSlugs = options.validSlugs;
  }
  const query = buildCompareQuery(slugs, validSlugs);
  if (!query) return '';
  if (options.relative) return query;
  return canonicalMarketBase(options) + query;
}

/**
 * Evaluate WCAG 2.1 contrast for a theme recipe in the requested appearance mode
 * via the shared core `auditRecipeContrast` engine.
 */
export function evaluateCompareContrast(recipe, { mode = 'dark', persona = 'auto' } = {}) {
  const activeMode = mode === 'light' ? 'light' : 'dark';
  const normalized = normalizeRecipe(recipe || {}, { strict: false });
  const targetRecipe = persona && persona !== 'auto'
    ? normalizeRecipe({ ...normalized, persona }, { strict: false })
    : normalized;
  const audit = auditRecipeContrast(targetRecipe, { mode: activeMode });
  const weakest = audit.checks.reduce(
    (lowest, check) => (!lowest || check.ratio < lowest.ratio ? check : lowest),
    null,
  );
  const ratio = Number(audit.minRatio.toFixed(2));
  const ratioText = audit.minRatio.toFixed(1);
  const badgeGrade = audit.ok ? (audit.grade === 'AAA' ? 'AAA' : 'AA') : 'low';
  return {
    mode: activeMode,
    ok: audit.ok,
    grade: audit.grade,
    badgeGrade,
    ratio,
    ratioText,
    weakest,
    checks: audit.checks,
  };
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function humanizeToken(value, noneLabel = 'None') {
  if (!value || value === 'none') return noneLabel;
  return String(value)
    .split('-')
    .filter(Boolean)
    .map(part => part[0].toUpperCase() + part.slice(1))
    .join(' ');
}

function formatAmbientSummary(recipe, noneLabel) {
  const effect = recipe?.backdrop?.effect;
  const ambient = recipe?.backdrop?.ambient;
  const compact = token => {
    const label = humanizeToken(token, noneLabel);
    return label === 'Aurora Glow' ? 'Aurora' : label;
  };
  const parts = [];
  if (effect && effect !== 'none') parts.push(compact(effect));
  if (ambient && ambient !== 'none') parts.push(compact(ambient));
  return parts.length ? parts.join(' · ') : noneLabel;
}

function preferredCompareMode(pages, fallbackMode) {
  let darkCount = 0;
  let lightCount = 0;
  for (const page of pages) {
    if (page.previewMode === 'light') lightCount++;
    else darkCount++;
  }
  if (darkCount > lightCount) return 'dark';
  if (lightCount > darkCount) return 'light';
  return fallbackMode === 'light' ? 'light' : 'dark';
}

function swatchesForPage(page) {
  if (Array.isArray(page.swatches) && page.swatches.length) return page.swatches;
  return swatchColors(page.id, page.sourceSlug || page.id);
}

/**
 * Mount the Theme Market Side-by-Side Compare Arena controller (floating dock +
 * full-width live comparison modal powered by real `createBubbleEngine` instances).
 */
export function mountMarketCompare({
  dock,
  dialog,
  catalog = THEME_PAGES,
  samples = {},
  loadRecipe = loadThemePage,
  getLang = () => 'en',
  getPageMode = () => 'dark',
  getShareOptions = () => ({ currentUrl: location.href, shareBase: '' }),
  copyText,
  onDockNotice = null,
  onSelectionChange = null,
} = {}) {
  const pageMap = new Map(catalog.map(page => [page.slug, page]));
  const validSlugs = new Set(pageMap.keys());

  let selected = [];
  let compareMode = getPageMode() === 'light' ? 'light' : 'dark';
  let userPickedMode = false;
  let mountedColumns = [];
  let renderToken = 0;
  let replyTimer = 0;
  let openerEl = null;

  const langOf = () => (getLang() === 'zh' ? 'zh' : 'en');
  const dict = () => COPY[langOf()];
  const titleOf = page => (langOf() === 'zh' ? page.titleZh : page.title);

  // Query dock & dialog elements
  const dockCount = dock?.querySelector('#market-compare-count');
  const dockHint = dock?.querySelector('#market-compare-hint');
  const dockPills = dock?.querySelector('#market-compare-pills');
  const dockOpenBtn = dock?.querySelector('#market-compare-open');
  const dockCopyBtn = dock?.querySelector('#market-compare-copy');
  const dockClearBtn = dock?.querySelector('#market-compare-clear');
  const dockStatus = dock?.querySelector('#market-compare-dock-status');

  const dialogTitle = dialog?.querySelector('#market-compare-title');
  const dialogSubtitle = dialog?.querySelector('#market-compare-subtitle');
  const modeGroup = dialog?.querySelector('#market-compare-mode-group');
  const modeDarkBtn = dialog?.querySelector('#market-compare-mode-dark');
  const modeLightBtn = dialog?.querySelector('#market-compare-mode-light');
  const dialogCopyBtn = dialog?.querySelector('#market-compare-dialog-copy');
  const dialogCloseBtn = dialog?.querySelector('#market-compare-close');
  const dialogStatus = dialog?.querySelector('#market-compare-status');
  const dialogCopyBar = dialog?.querySelector('#market-compare-copy-bar');
  const dialogCopyField = dialog?.querySelector('#market-compare-copy-url');
  const dialogCopyClose = dialog?.querySelector('#market-compare-copy-close');
  const columnsRoot = dialog?.querySelector('#market-compare-columns');

  function setDockStatus(message) {
    if (dockStatus) dockStatus.textContent = message || '';
  }

  function setDialogStatus(message) {
    if (dialogStatus) dialogStatus.textContent = message || '';
  }

  function hideDialogCopyBar() {
    if (dialogCopyBar) dialogCopyBar.hidden = true;
    if (dialogCopyField) dialogCopyField.value = '';
  }

  async function doCopy(text) {
    if (typeof copyText === 'function') return copyText(text);
    if (!navigator.clipboard?.writeText) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  function destroyArenaEngines() {
    renderToken++;
    clearTimeout(replyTimer);
    replyTimer = 0;
    for (const entry of mountedColumns) {
      try {
        entry.engine?.destroy();
      } catch { /* Guarantee teardown completes for all remaining engines. */ }
    }
    mountedColumns = [];
    if (columnsRoot) {
      columnsRoot.replaceChildren();
      delete columnsRoot.dataset.compareCount;
    }
  }

  function syncCardToggle(button, page) {
    if (!button || !page) return;
    const t = dict();
    const active = selected.includes(page.slug);
    const full = !active && selected.length >= MAX_COMPARE_THEMES;
    button.dataset.compareToggle = page.slug;
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', active ? t.compareCardRemoveLabel(titleOf(page)) : t.compareCardLabel(titleOf(page)));
    if (full) {
      button.setAttribute('aria-disabled', 'true');
      button.dataset.compareFull = 'true';
    } else {
      button.removeAttribute('aria-disabled');
      delete button.dataset.compareFull;
    }
    const labelSpan = button.querySelector('.compare-toggle-label');
    if (labelSpan) labelSpan.textContent = active ? t.comparing : t.compare;
    else button.textContent = active ? t.comparing : t.compare;
  }

  function syncAllCardToggles() {
    for (const button of document.querySelectorAll('[data-compare-toggle]')) {
      const slug = button.dataset.compareToggle || button.closest('article')?.dataset.marketTheme;
      const page = pageMap.get(slug);
      if (page) syncCardToggle(button, page);
    }
  }

  function renderDock() {
    if (!dock) return;
    const t = dict();
    const count = selected.length;
    const hasSelection = count > 0;
    const canCompare = count >= MIN_COMPARE_THEMES;

    dock.hidden = !hasSelection;
    dock.setAttribute('aria-label', t.dockLabel);
    document.body.toggleAttribute('data-compare-dock-open', hasSelection);

    if (!hasSelection) {
      setDockStatus('');
      if (dockPills) dockPills.replaceChildren();
      syncAllCardToggles();
      return;
    }

    if (dockCount) dockCount.textContent = t.dockCount(count, MAX_COMPARE_THEMES);
    if (dockHint) dockHint.textContent = canCompare ? t.dockHintReady(count) : t.dockHintOne;

    if (dockPills) {
      dockPills.replaceChildren(...selected.map(slug => {
        const page = pageMap.get(slug);
        const pill = el('span', undefined, 'ab-cmp-pill');
        pill.dataset.comparePill = slug;

        const swatch = el('i', undefined, 'ab-cmp-pill-dot');
        swatch.setAttribute('aria-hidden', 'true');
        const colors = swatchesForPage(page);
        swatch.style.background = colors[2] || colors[1] || '#7aa2f7';

        const label = el('span', titleOf(page), 'ab-cmp-pill-name');
        const removeBtn = el('button', '×', 'ab-cmp-pill-remove');
        removeBtn.type = 'button';
        removeBtn.dataset.compareRemove = slug;
        removeBtn.setAttribute('aria-label', t.removePill(titleOf(page)));
        removeBtn.onclick = () => removeSlug(slug);

        pill.append(swatch, label, removeBtn);
        return pill;
      }));
    }

    if (dockOpenBtn) {
      dockOpenBtn.textContent = t.compareBtn(count);
      dockOpenBtn.disabled = !canCompare;
    }
    if (dockCopyBtn) {
      dockCopyBtn.textContent = t.copyLink;
      dockCopyBtn.disabled = !canCompare;
    }
    if (dockClearBtn) {
      dockClearBtn.textContent = t.clear;
    }

    syncAllCardToggles();
  }

  function updateModeButtons() {
    const t = dict();
    if (dialog) dialog.dataset.compareMode = compareMode;
    if (modeGroup) modeGroup.setAttribute('aria-label', t.modeGroupLabel);
    if (modeDarkBtn) {
      modeDarkBtn.setAttribute('aria-pressed', String(compareMode === 'dark'));
      const span = modeDarkBtn.querySelector('span');
      if (span) span.textContent = t.dark;
      else modeDarkBtn.textContent = t.dark;
    }
    if (modeLightBtn) {
      modeLightBtn.setAttribute('aria-pressed', String(compareMode === 'light'));
      const span = modeLightBtn.querySelector('span');
      if (span) span.textContent = t.light;
      else modeLightBtn.textContent = t.light;
    }
  }

  function syncDialogChrome() {
    const t = dict();
    if (dialogTitle) dialogTitle.textContent = t.dialogTitle;
    if (dialogSubtitle) dialogSubtitle.textContent = t.dialogSubtitle(selected.length);
    if (dialogCopyBtn) dialogCopyBtn.textContent = t.copyLink;
    if (dialogCloseBtn) dialogCloseBtn.textContent = t.close;
    if (dialogCopyField) dialogCopyField.setAttribute('aria-label', t.linkLabel);
    if (dialogCopyClose) dialogCopyClose.textContent = t.close;
    updateModeButtons();
  }

  function updateColumnWcag(entry) {
    const t = dict();
    const res = evaluateCompareContrast(entry.normalizedRecipe, {
      mode: compareMode,
      persona: entry.page.previewPersona,
    });
    entry.contrast = res;
    const { wcagPill, wcagLabel } = entry;
    wcagPill.dataset.grade = res.badgeGrade;
    wcagPill.dataset.wcagGrade = res.grade;
    wcagPill.dataset.ratio = res.ratioText;
    const weakestRole = res.weakest?.role || 'user';
    if (res.ok) {
      wcagLabel.textContent = `${res.badgeGrade} · ${res.ratioText}:1`;
      wcagPill.title = t.wcagTitle(res.badgeGrade, res.ratioText, weakestRole);
    } else {
      wcagLabel.textContent = t.wcagLow(res.ratioText);
      wcagPill.title = t.wcagLowTitle(res.ratioText, weakestRole, compareMode);
    }
  }

  function samplePairFor(page) {
    const zh = langOf() === 'zh';
    const pair = samples[page.slug] || [
      'How does this theme feel in action?',
      'Balanced glass, crisp contrast, and live typing effects.',
      '这套主题的实际对话观感如何？',
      '通透层次、清晰对比度与实时打字特效一应俱全。',
    ];
    return zh ? [pair[2], pair[3]] : [pair[0], pair[1]];
  }

  function mirrorInputs(sourceInput) {
    const text = sourceInput.textContent;
    const hasText = Boolean(text.trim());
    for (const entry of mountedColumns) {
      entry.sendBtn.disabled = !hasText;
      if (entry.input === sourceInput) continue;
      entry.input.textContent = text;
      entry.input.dispatchEvent(new Event('input'));
    }
  }

  function submitSimulatedPrompt(sourceInput) {
    const message = sourceInput.textContent.trim();
    if (!message) return;
    const t = dict();
    sourceInput.replaceChildren();
    sourceInput.dispatchEvent(new Event('input', { bubbles: true }));
    sourceInput.focus();
    clearTimeout(replyTimer);
    for (const entry of mountedColumns) {
      entry.promptEl.textContent = message;
      entry.replyEl.textContent = t.previewing;
      entry.engine.refresh({ status: 'thinking' });
    }
    replyTimer = setTimeout(() => {
      for (const entry of mountedColumns) {
        const [, answer] = samplePairFor(entry.page);
        entry.replyEl.textContent = answer;
        entry.engine.refresh({ status: 'done' });
      }
    }, 700);
  }

  async function openInStudio(button, entry) {
    const t = dict();
    button.disabled = true;
    button.textContent = t.openingStudio;
    try {
      const { hash } = await encodeShareRecipe(entry.rawRecipe);
      if (!button.isConnected) return;
      const url = new URL('../', location.href);
      url.searchParams.set('abPreview', compareMode + '.' + entry.page.previewPersona);
      url.searchParams.set('abSource', entry.page.slug);
      url.hash = hash;
      location.assign(url);
    } catch {
      setDialogStatus(t.studioError);
    } finally {
      if (button.isConnected) {
        button.textContent = dict().openStudio;
        button.disabled = false;
      }
    }
  }

  function buildColumn(page, rawRecipe, index) {
    const t = dict();
    const zh = langOf() === 'zh';
    const scope = COMPARE_SCOPE_PREFIX + index;
    const normalizedRecipe = normalizeRecipe(rawRecipe, { strict: false });
    const colRecipe = { ...normalizedRecipe, mode: compareMode };
    const colors = swatchesForPage(page);
    const persona = getPersona(page.previewPersona);
    const [question, answer] = samplePairFor(page);

    const col = el('section', undefined, 'ab-cmp-col');
    col.dataset.compareCol = page.slug;
    col.dataset.compareScope = scope;
    col.setAttribute('aria-label', titleOf(page));

    // 1. Column header: title + classic badge + WCAG contrast pill + persona/author
    const head = el('div', undefined, 'ab-cmp-col-head');
    const headTop = el('div', undefined, 'ab-cmp-col-top');
    const titleWrap = el('div', undefined, 'ab-cmp-col-title-wrap');
    const titleEl = el('h3', titleOf(page), 'ab-cmp-col-title');
    titleWrap.append(titleEl);
    if (page.classic) {
      titleWrap.append(el('span', t.classicBadge, 'ab-cmp-classic-badge'));
    }

    const wcagPill = el('span', undefined, 'ab-cmp-wcag');
    wcagPill.dataset.compareWcag = page.slug;
    wcagPill.setAttribute('role', 'status');
    const wcagDot = el('i', undefined, 'ab-cmp-wcag-dot');
    wcagDot.setAttribute('aria-hidden', 'true');
    const wcagLabel = el('span', undefined, 'ab-cmp-wcag-label');
    wcagPill.append(wcagDot, wcagLabel);
    headTop.append(titleWrap, wcagPill);

    const headSub = el('div', undefined, 'ab-cmp-col-sub');
    const personaLabel = persona ? (zh ? persona.labelZh : persona.label) : page.previewPersona;
    const subMeta = el('span', `${page.author} · ${personaLabel}`, 'ab-cmp-col-author');
    headSub.append(subMeta);

    if (selected.length > MIN_COMPARE_THEMES) {
      const removeColBtn = el('button', '×', 'ab-cmp-col-remove');
      removeColBtn.type = 'button';
      removeColBtn.dataset.compareColRemove = page.slug;
      removeColBtn.setAttribute('aria-label', t.removePill(titleOf(page)));
      removeColBtn.onclick = () => {
        removeSlug(page.slug);
        if (dialog?.open && selected.length >= MIN_COMPARE_THEMES) {
          renderArenaColumns();
        }
      };
      headSub.append(removeColBtn);
    }

    head.append(headTop, headSub);

    // 2. Live chat stage powered by a real createBubbleEngine instance
    const stage = el('div', undefined, 'ab-cmp-stage');
    stage.dataset.compareTheme = page.slug;
    stage.dataset.compareScope = scope;
    stage.dataset.abCompareScope = scope;
    stage.dataset.previewMode = compareMode;
    stage.style.setProperty('--ab-cmp-dark-canvas', colors[0] || '#141624');
    stage.style.setProperty('--ab-cmp-accent', colors[2] || '#7aa2f7');

    const transcript = el('div', undefined, 'ab-cmp-transcript');

    const userTurn = el('div', undefined, 'ab-cmp-user');
    userTurn.dataset.abRole = 'user';
    const promptEl = el('span', question, 'ab-cmp-prompt');
    userTurn.append(promptEl);

    const assistantTurn = el('article', undefined, 'ab-cmp-assistant');
    assistantTurn.dataset.abRole = 'assistant';
    assistantTurn.dataset.abLiveTurn = 'true';
    assistantTurn.dataset.abBadgeHost = 'true';
    const replyEl = el('p', answer, 'ab-cmp-reply');

    const snippet = el('div', undefined, 'ab-cmp-snippet');
    const snippetHead = el('div', 'recipe.mjs', 'ab-cmp-snippet-head');
    const pre = el('pre');
    const code = el('code', `palette: '${normalizedRecipe.surface.palette}'\ntypingFx: '${normalizedRecipe.typingFx.effect}'`);
    pre.append(code);
    snippet.append(snippetHead, pre);

    assistantTurn.append(replyEl, snippet);
    transcript.append(userTurn, assistantTurn);

    const composer = el('form', undefined, 'ab-cmp-composer');
    composer.dataset.abRole = 'composer';
    const input = el('div', '', 'ab-cmp-input');
    input.dataset.compareInput = page.slug;
    input.setAttribute('contenteditable', 'plaintext-only');
    input.setAttribute('role', 'textbox');
    input.setAttribute('aria-multiline', 'true');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('aria-label', t.inputLabel(titleOf(page)));
    input.dataset.placeholder = t.inputPlaceholder;

    const sendBtn = el('button', '↑', 'ab-cmp-send');
    sendBtn.type = 'submit';
    sendBtn.disabled = true;
    sendBtn.setAttribute('aria-label', t.sendLabel(titleOf(page)));

    composer.append(input, sendBtn);
    stage.append(transcript, composer);

    // 3. Live metadata strip: swatches + mood + palette + ambient + typing FX
    const metaStrip = el('div', undefined, 'ab-cmp-meta');

    const metaTop = el('div', undefined, 'ab-cmp-meta-top');
    const swatchRow = el('div', undefined, 'ab-cmp-swatches');
    swatchRow.setAttribute('aria-label', 'Color swatches');
    for (const hex of colors.slice(0, 4)) {
      const chip = el('span', undefined, 'ab-cmp-swatch');
      chip.style.background = hex;
      chip.title = hex;
      swatchRow.append(chip);
    }
    metaTop.append(swatchRow);
    const moodText = zh ? page.moodZh : page.mood;
    if (moodText) {
      metaTop.append(el('span', moodText, 'ab-cmp-mood'));
    }

    const metaList = el('dl', undefined, 'ab-cmp-meta-list');
    const metaEntries = [
      ['palette', t.paletteLabel, humanizeToken(normalizedRecipe.surface.palette, t.none)],
      ['ambient', t.ambientLabel, formatAmbientSummary(normalizedRecipe, t.none)],
      ['typing', t.typingLabel, humanizeToken(normalizedRecipe.typingFx.effect, t.none)],
    ];
    for (const [key, labelText, valueText] of metaEntries) {
      const item = el('div', undefined, 'ab-cmp-meta-item');
      item.dataset.compareMeta = key;
      const dt = el('dt', labelText);
      const dd = el('dd', valueText);
      dd.title = valueText;
      item.append(dt, dd);
      metaList.append(item);
    }
    metaStrip.append(metaTop, metaList);

    // 4. Column actions: Open in Studio + Try Full Page
    const actions = el('div', undefined, 'ab-cmp-col-actions');
    const studioBtn = el('button', t.openStudio, 'ab-cmp-btn-studio primary');
    studioBtn.type = 'button';
    studioBtn.dataset.compareStudio = page.slug;

    const tryLink = el('a', t.tryFull, 'ab-cmp-btn-try');
    tryLink.href = '../themes/' + page.slug + '/';
    tryLink.dataset.compareTry = page.slug;

    actions.append(studioBtn, tryLink);

    col.append(head, stage, metaStrip, actions);

    // Prepare real bubble engine (observe: false, unique scope); mounted once attached to DOM.
    const engine = createBubbleEngine(stage, {
      recipe: colRecipe,
      observe: false,
      target: scope,
    });

    const entry = {
      page,
      rawRecipe,
      normalizedRecipe,
      scope,
      col,
      stage,
      engine,
      wcagPill,
      wcagLabel,
      promptEl,
      replyEl,
      input,
      sendBtn,
      studioBtn,
      tryLink,
      contrast: null,
    };

    updateColumnWcag(entry);

    studioBtn.onclick = () => openInStudio(studioBtn, entry);
    composer.addEventListener('input', () => mirrorInputs(input));
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      composer.requestSubmit();
    });
    composer.addEventListener('submit', event => {
      event.preventDefault();
      submitSimulatedPrompt(input);
    });

    return entry;
  }

  async function renderArenaColumns() {
    if (!dialog || !columnsRoot) return;
    destroyArenaEngines();
    const token = ++renderToken;
    const t = dict();
    const targetPages = selected.map(slug => pageMap.get(slug)).filter(Boolean);
    if (targetPages.length < MIN_COMPARE_THEMES) {
      close();
      return;
    }

    if (!userPickedMode) {
      compareMode = preferredCompareMode(targetPages, getPageMode());
    }
    syncDialogChrome();
    setDialogStatus('');
    hideDialogCopyBar();

    columnsRoot.dataset.compareCount = String(targetPages.length);
    const loadingEl = el('p', t.loading, 'ab-cmp-loading');
    loadingEl.setAttribute('role', 'status');
    columnsRoot.replaceChildren(loadingEl);

    let loadedRecipes;
    try {
      loadedRecipes = await Promise.all(targetPages.map(page => loadRecipe(page)));
    } catch {
      if (token !== renderToken || !dialog.open) return;
      columnsRoot.replaceChildren(el('p', dict().loadError, 'ab-cmp-error'));
      return;
    }

    if (token !== renderToken || !dialog.open) return;

    const fragment = document.createDocumentFragment();
    const entries = [];
    try {
      for (let i = 0; i < targetPages.length; i++) {
        const entry = buildColumn(targetPages[i], loadedRecipes[i], i);
        entries.push(entry);
        fragment.append(entry.col);
      }
      columnsRoot.replaceChildren(fragment);
      mountedColumns = entries;
      for (const entry of entries) {
        entry.engine.refresh({ mode: compareMode, persona: entry.page.previewPersona, status: 'idle' }).mount();
      }
    } catch {
      for (const entry of entries) {
        try { entry.engine?.destroy(); } catch { /* ignore */ }
      }
      mountedColumns = [];
      columnsRoot.replaceChildren(el('p', dict().loadError, 'ab-cmp-error'));
    }
  }

  function setCompareMode(nextMode) {
    const resolved = nextMode === 'light' ? 'light' : 'dark';
    userPickedMode = true;
    compareMode = resolved;
    updateModeButtons();
    for (const entry of mountedColumns) {
      entry.stage.dataset.previewMode = resolved;
      const nextRecipe = { ...entry.normalizedRecipe, mode: resolved };
      entry.engine.refresh(
        { mode: resolved, persona: entry.page.previewPersona },
        { recipe: nextRecipe },
      );
      updateColumnWcag(entry);
    }
  }

  async function copyCompareLink({ fromDialog = false } = {}) {
    const t = dict();
    const url = buildCompareSearchUrl(selected, validSlugs, getShareOptions());
    if (!url) return false;
    if (await doCopy(url)) {
      if (fromDialog) {
        hideDialogCopyBar();
        setDialogStatus(t.copied);
      } else {
        setDockStatus(t.copied);
        onDockNotice?.(t.copied);
      }
      return true;
    }
    if (fromDialog && dialogCopyBar && dialogCopyField) {
      dialogCopyField.value = url;
      dialogCopyBar.hidden = false;
      setDialogStatus(t.manualCopy);
      dialogCopyField.focus();
      dialogCopyField.select();
    } else {
      setDockStatus(t.manualCopy);
      onDockNotice?.(t.manualCopy, url);
    }
    return false;
  }

  function toggleSlug(slug) {
    if (!validSlugs.has(slug)) return { ok: false, reason: 'unknown' };
    const idx = selected.indexOf(slug);
    if (idx !== -1) {
      selected.splice(idx, 1);
      setDockStatus('');
      renderDock();
      onSelectionChange?.([...selected]);
      return { ok: true, selected: false, count: selected.length };
    }
    if (selected.length >= MAX_COMPARE_THEMES) {
      const msg = dict().dockMaxReached;
      setDockStatus(msg);
      onDockNotice?.(msg);
      syncAllCardToggles();
      return { ok: false, reason: 'max', count: selected.length };
    }
    selected.push(slug);
    setDockStatus('');
    renderDock();
    onSelectionChange?.([...selected]);
    return { ok: true, selected: true, count: selected.length };
  }

  function removeSlug(slug) {
    const idx = selected.indexOf(slug);
    if (idx === -1) return false;
    selected.splice(idx, 1);
    setDockStatus('');
    renderDock();
    onSelectionChange?.([...selected]);
    return true;
  }

  function setSelected(slugs) {
    const { slugs: clean } = inspectCompareSearch(slugs, validSlugs);
    selected = clean;
    setDockStatus('');
    renderDock();
    onSelectionChange?.([...selected]);
    return [...selected];
  }

  function clear() {
    selected = [];
    userPickedMode = false;
    setDockStatus('');
    if (dialog?.open) close();
    renderDock();
    onSelectionChange?.([]);
  }

  async function open(triggerEl = null) {
    if (!dialog || selected.length < MIN_COMPARE_THEMES) return false;
    openerEl = triggerEl || document.activeElement;
    userPickedMode = false;
    if (!dialog.open) {
      dialog.showModal();
    }
    await renderArenaColumns();
    return true;
  }

  function close() {
    if (!dialog) return;
    destroyArenaEngines();
    hideDialogCopyBar();
    setDialogStatus('');
    if (dialog.open) dialog.close();
  }

  async function applyUrlSearch(search) {
    const parsed = inspectCompareSearch(search, validSlugs);
    if (!parsed.present) {
      if (dialog?.open) close();
      return parsed;
    }
    if (parsed.compareReady) {
      selected = [...parsed.slugs];
      renderDock();
      onSelectionChange?.([...selected]);
      await open();
      if (parsed.dropped > 0) {
        setDialogStatus(dict().badCompareUrl);
      }
      return parsed;
    }
    if (parsed.slugs.length === 1) {
      selected = [...parsed.slugs];
      renderDock();
      onSelectionChange?.([...selected]);
      const msg = dict().needOneMoreUrl;
      setDockStatus(msg);
      onDockNotice?.(msg);
      return parsed;
    }
    onDockNotice?.(dict().badCompareUrl);
    return parsed;
  }

  function setLang() {
    renderDock();
    if (dialog?.open && selected.length >= MIN_COMPARE_THEMES) {
      renderArenaColumns();
    } else {
      syncDialogChrome();
    }
  }

  // Wire dock events
  if (dockOpenBtn) dockOpenBtn.onclick = () => open(dockOpenBtn);
  if (dockCopyBtn) dockCopyBtn.onclick = () => copyCompareLink({ fromDialog: false });
  if (dockClearBtn) dockClearBtn.onclick = () => clear();

  // Wire dialog events
  if (modeDarkBtn) modeDarkBtn.onclick = () => setCompareMode('dark');
  if (modeLightBtn) modeLightBtn.onclick = () => setCompareMode('light');
  if (dialogCopyBtn) dialogCopyBtn.onclick = () => copyCompareLink({ fromDialog: true });
  if (dialogCloseBtn) dialogCloseBtn.onclick = () => close();
  if (dialogCopyClose) {
    dialogCopyClose.onclick = () => {
      hideDialogCopyBar();
      dialogCopyBtn?.focus();
    };
  }
  if (dialogCopyField) {
    dialogCopyField.onclick = event => event.currentTarget.select();
  }
  if (dialog) {
    dialog.addEventListener('close', () => {
      destroyArenaEngines();
      hideDialogCopyBar();
      setDialogStatus('');
      if (openerEl && openerEl.isConnected && typeof openerEl.focus === 'function') {
        try { openerEl.focus(); } catch { /* ignore */ }
      }
      openerEl = null;
    });
    dialog.addEventListener('click', event => {
      if (event.target === dialog) close();
    });
  }

  renderDock();
  syncDialogChrome();

  return {
    getSelected: () => [...selected],
    isSelected: slug => selected.includes(slug),
    isOpen: () => Boolean(dialog?.open),
    getMode: () => compareMode,
    getActiveCount: () => mountedColumns.length,
    toggleSlug,
    removeSlug,
    setSelected,
    clear,
    open,
    close,
    setCompareMode,
    syncCardToggle,
    syncAllCardToggles,
    applyUrlSearch,
    setLang,
    destroy() {
      close();
      selected = [];
      renderDock();
    },
  };
}

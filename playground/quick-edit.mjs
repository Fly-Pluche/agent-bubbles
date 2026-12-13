import { REGISTRY } from '../src/core/registry.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { I18N } from './i18n.mjs';

const ROLES = ['user', 'assistant', 'composer'];
const SHAPES = REGISTRY.surfaces.shape;
const ROLE_FIELDS = ['opacity', 'blur', 'colorSource', 'accent', 'shape'];
const SWATCHES = [
  ['#5b6cff', 'Indigo', '靛蓝'], ['#ec6fa0', 'Sakura', '樱粉'], ['#38bdf8', 'Sky', '晴空'],
  ['#22c55e', 'Mint', '薄荷'], ['#f59e0b', 'Amber', '琥珀'], ['#a855f7', 'Violet', '星紫'],
];
const INTERACTIVE = '#message, [contenteditable], a, button, input, select, textarea, summary, label, pre, code, [role="button"], [role="textbox"], [data-copy]';
const ADJUST_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);

const COPY = {
  en: {
    barLabel: 'Quick edit', hint: 'Click a bubble or composer shell',
    roles: { user: 'User', assistant: 'Reply', composer: 'Composer' },
    roleTitles: {
      user: 'Edit only user bubbles',
      assistant: 'Override all assistant replies across every model',
      composer: 'Edit only the composer',
    },
    titles: { user: 'User bubble', assistant: 'All assistant replies', composer: 'Composer' },
    custom: 'Local override', inherited: 'Follows global', opacity: 'Fill opacity', blur: 'Blur',
    globalTag: 'global',
    reference: 'Show reference',
    referenceTitle: 'Temporarily show a high-contrast pattern behind chat to inspect opacity and blur',
    accent: 'Accent color', autoColor: 'Auto', customPicker: 'Custom accent color',
    shape: 'Shape', restore: 'Restore base',
    restoreTitle: 'Restore this role to inherited base values', close: 'Close quick edit',
    contrastTitle: (roleTitle, grade, ratio) => `Live WCAG contrast for ${roleTitle}: ${grade} (${ratio}:1)`,
  },
  zh: {
    barLabel: '快速调节', hint: '点预览中的气泡或输入框外框',
    roles: { user: '用户', assistant: '回复', composer: '输入框' },
    roleTitles: {
      user: '仅覆盖用户气泡（优先于全局参数）',
      assistant: '同时覆盖所有模型的助手回复（优先于全局参数）',
      composer: '仅调节输入框样式',
    },
    titles: { user: '用户气泡', assistant: '所有助手回复', composer: '输入框' },
    custom: '局部覆盖', inherited: '跟随全局', opacity: '底色不透明度', blur: '毛玻璃模糊',
    globalTag: '全局',
    reference: '透底参照',
    referenceTitle: '在气泡后显示棋盘格，方便检查透明度和模糊效果。不会保存到主题。',
    accent: '主题配色', autoColor: '跟随模型', customPicker: '自定义颜色',
    shape: '边角形状', restore: '恢复继承',
    restoreTitle: '将该区域恢复为继承基础值', close: '关闭快速调节',
    contrastTitle: (roleTitle, grade, ratio) => `${roleTitle}实时 WCAG 对比度：${grade}（${ratio}:1）`,
  },
};

function mk(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (k === 'cls') node.className = v;
      else if (k === 'data') Object.assign(node.dataset, v);
      else if (k === 'aria') for (const [ak, av] of Object.entries(v)) node.setAttribute('aria-' + ak, av);
      else if (k === 'on') for (const [ek, fn] of Object.entries(v)) node.addEventListener(ek, fn);
      else node[k] = v;
    }
  }
  if (children.length) node.append(...children);
  return node;
}

function hex6(value) {
  if (typeof value !== 'string') return '#5b6cff';
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  if (/^#[0-9a-f]{8}$/.test(v)) return v.slice(0, 7);
  if (/^#[0-9a-f]{4}$/.test(v)) return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  return '#5b6cff';
}

function hasRoleOverride(recipe, role) {
  const over = recipe?.surface?.[role];
  return Boolean(over && ROLE_FIELDS.some(key => over[key] != null));
}

export function mountQuickEdit({ mount, preview, chat, getRecipe, commit, flushGesture, finishGesture, getLang, compareButton, onActiveChange }) {
  if (!mount || !preview || !chat) return { sync() {}, setLang() {}, open() {}, close() {}, activeRole: () => null };
  let lang = getLang() === 'zh' ? 'zh' : 'en';
  let active = null;
  let refPinned = false;
  let adjusting = null;
  const copy = () => COPY[lang] || COPY.en;
  const shapeName = id => (I18N[lang] || I18N.en).options[id] || id;
  const patchRole = (patch, control = null) => { if (active && !panel.hidden) commit({ surface: { [active]: patch } }, control); };
  function updateReference() {
    refBtn.setAttribute('aria-pressed', String(refPinned));
    chat.toggleAttribute('data-material-reference', refPinned || Boolean(adjusting));
  }
  function clearTransientReference() {
    if (!adjusting) return;
    adjusting = null;
    updateReference();
  }
  // Use a single reference layer for quick edits and all inspector fill sliders.
  function beginAdjustment(event) {
    if (!event.target.matches?.('#qe-opacity, #qe-blur, #inspector input[type=range][id^="surface-"][id$="-opacity"], #inspector input[type=range][id^="surface-"][id$="-blur"]')) return;
    adjusting = event.target;
    updateReference();
  }
  document.addEventListener('pointerdown', beginAdjustment);
  document.addEventListener('keydown', event => {
    if (ADJUST_KEYS.has(event.key)) beginAdjustment(event);
    if (event.key === 'Escape') clearTransientReference();
  });
  document.addEventListener('keyup', event => {
    if (ADJUST_KEYS.has(event.key)) clearTransientReference();
  });
  for (const type of ['pointerup', 'pointercancel', 'focusout']) {
    document.addEventListener(type, event => {
      if (type !== 'focusout' || event.target === adjusting) clearTransientReference();
    });
  }
  const bindContinuous = (input, toPatch) => {
    input.addEventListener('input', () => patchRole(toPatch(input.value), input));
    for (const evt of ['change', 'pointerup', 'pointercancel', 'blur']) input.addEventListener(evt, () => finishGesture(input));
  };

  // Accessible preview toolbar
  const barLabel = mk('span', { cls: 'qe-label' });
  const roleButtons = new Map();
  const roleGroup = mk('div', { cls: 'qe-roles' }, ...ROLES.map(role => {
    const btn = mk('button', {
      type: 'button', cls: 'qe-role', data: { qeTarget: role },
      aria: { pressed: 'false', controls: 'qe-panel' },
      on: { click: () => (active === role ? close() : open(role)) },
    });
    roleButtons.set(role, btn);
    return btn;
  }));
  const hint = mk('span', { cls: 'qe-hint' });
  const bar = mk('div', { id: 'qe-bar', cls: 'qe-bar', role: 'toolbar' }, barLabel, roleGroup, hint);
  if (compareButton) bar.append(compareButton);

  // Nonmodal contextual panel
  const titleEl = mk('h3', { id: 'qe-title' });
  const stateChip = mk('span', { cls: 'qe-state' });
  const contrastChip = mk('span', { id: 'qe-contrast', cls: 'qe-state', aria: { live: 'polite' } });
  const refBtn = mk('button', {
    id: 'qe-reference', type: 'button', cls: 'qe-reference', aria: { pressed: 'false' },
    on: {
      click: () => {
        if (!active) return;
        refPinned = !refPinned;
        updateReference();
      },
    },
  });
  const restoreBtn = mk('button', {
    id: 'qe-restore', type: 'button',
    on: {
      click: () => {
        if (!active) return;
        flushGesture();
        const patch = { opacity: null, blur: null, colorSource: null, accent: null, shape: null };
        if (active === 'composer' && getRecipe().surface.composer.shape != null) patch.radius = null;
        patchRole(patch);
      },
    },
  });
  const closeBtn = mk('button', {
    id: 'qe-close', type: 'button', textContent: '×',
    on: { click: () => { const prev = active; close(); if (prev) roleButtons.get(prev)?.focus(); } },
  });
  const head = mk('div', { cls: 'qe-head' },
    mk('div', { cls: 'qe-title-wrap' }, titleEl, stateChip, contrastChip),
    mk('div', { cls: 'qe-head-actions' }, refBtn, restoreBtn, closeBtn));

  function sliderField(id, min, max, step, field, sampleId) {
    const label = mk('label', { htmlFor: id });
    const out = mk('output', { id: id + '-out', htmlFor: id });
    const input = mk('input', { id, type: 'range', min, max, step });
    const sampleFill = mk('span', { cls: 'qe-sample-fill' });
    const sample = mk('span', { id: sampleId, cls: 'qe-sample qe-sample-' + field, aria: { hidden: 'true' } }, sampleFill);
    bindContinuous(input, value => ({ [field]: Number(value) }));
    return {
      wrap: mk('div', { cls: 'qe-field' },
        mk('div', { cls: 'qe-field-top' }, label, out),
        mk('div', { cls: 'qe-slider-row' }, input, sample)),
      label, out, input, sample, sampleFill,
    };
  }
  const opacityCtrl = sliderField('qe-opacity', 0, 1, 0.01, 'opacity', 'qe-opacity-sample');
  const blurCtrl = sliderField('qe-blur', 0, 24, 1, 'blur', 'qe-blur-sample');

  const colorLabel = mk('span');
  const autoBtn = mk('button', {
    type: 'button', cls: 'qe-auto', data: { qeAuto: 'true' }, aria: { pressed: 'false' },
    on: {
      click: () => {
        if (!active) return;
        const base = getRecipe().surface;
        const over = base[active] || {};
        const nextSource = base.colorSource === 'follow-model' ? null : 'follow-model';
        if ((over.colorSource ?? null) === nextSource && over.accent == null) return;
        patchRole({ colorSource: nextSource, accent: null });
      },
    },
  });
  const swatchBtns = SWATCHES.map(([hex, en, zh]) => {
    const btn = mk('button', {
      type: 'button', cls: 'qe-swatch', data: { qeSwatch: hex }, aria: { pressed: 'false' },
      on: {
        click: () => {
          if (!active) return;
          const over = getRecipe().surface[active] || {};
          if (over.colorSource === 'custom' && over.accent != null && hex6(over.accent) === hex) return;
          patchRole({ colorSource: 'custom', accent: hex });
        },
      },
    });
    return { hex, en, zh, btn };
  });
  const colorInput = mk('input', { id: 'qe-color', type: 'color' });
  // A native color picker can deliver a late event after a role switch.
  let pickerRole;
  for (const event of ['pointerdown', 'click', 'keydown']) {
    colorInput.addEventListener(event, () => { pickerRole = active; });
  }
  colorInput.addEventListener('input', () => {
    if (pickerRole && pickerRole !== active) return;
    patchRole({ colorSource: 'custom', accent: hex6(colorInput.value) }, colorInput);
  });
  for (const event of ['change', 'blur']) colorInput.addEventListener(event, () => finishGesture(colorInput));
  const colorWrap = mk('div', { cls: 'qe-field' },
    mk('div', { cls: 'qe-field-top' }, colorLabel),
    mk('div', { cls: 'qe-swatches' }, autoBtn, ...swatchBtns.map(s => s.btn), colorInput));

  const shapeLabel = mk('span');
  const shapeBtns = SHAPES.map(shape => {
    const btn = mk('button', {
      type: 'button', cls: 'qe-shape', data: { qeShape: shape }, aria: { pressed: 'false' },
      on: { click: () => patchRole(active === 'composer' ? { shape, radius: null } : { shape }) },
    });
    return { shape, btn };
  });
  const shapeWrap = mk('div', { cls: 'qe-field' },
    mk('div', { cls: 'qe-field-top' }, shapeLabel),
    mk('div', { cls: 'qe-shapes' }, ...shapeBtns.map(s => s.btn)));

  const grid = mk('div', { cls: 'qe-grid' }, opacityCtrl.wrap, blurCtrl.wrap, colorWrap, shapeWrap);
  const panel = mk('section', { id: 'qe-panel', cls: 'qe-panel', role: 'region', hidden: true, aria: { labelledby: 'qe-title' } }, head, grid);
  mount.replaceChildren(bar, panel);

  function syncMaterialSamples(role, blur) {
    const target = chat.querySelector(`[data-ab-role="${role}"][data-ab-surface="active"]`);
    const cs = target && typeof getComputedStyle === 'function' ? getComputedStyle(target) : null;
    const bgColor = cs ? cs.backgroundColor : 'transparent';
    const bgImage = cs ? cs.backgroundImage : 'none';
    opacityCtrl.sampleFill.style.backgroundColor = bgColor;
    opacityCtrl.sampleFill.style.backgroundImage = bgImage;
    opacityCtrl.sampleFill.style.backgroundSize = cs?.backgroundSize ?? '';
    blurCtrl.sampleFill.style.backgroundColor = bgColor;
    blurCtrl.sampleFill.style.backgroundImage = bgImage;
    blurCtrl.sampleFill.style.backgroundSize = cs?.backgroundSize ?? '';
    const backdrop = cs && cs.backdropFilter && cs.backdropFilter !== 'none'
      ? cs.backdropFilter
      : (blur > 0 ? `blur(${blur}px)` : 'none');
    blurCtrl.sampleFill.style.backdropFilter = backdrop;
    blurCtrl.sampleFill.style.webkitBackdropFilter = backdrop;
  }

  function formatMetric(localText, globalText, overridden, distinct) {
    if (!overridden || !distinct) return localText;
    const g = copy().globalTag;
    return lang === 'zh' ? `${localText}（${g} ${globalText}）` : `${localText} (${g} ${globalText})`;
  }

  function open(role) {
    if (!ROLES.includes(role) || active === role) return;
    if (active) flushGesture();
    // Reserve the visible space below the toolbar without recentering on edits.
    if (!active) preview.style.setProperty('--qe-offset', preview.getBoundingClientRect().top + 'px');
    active = role;
    preview.dataset.qeRole = role;
    panel.hidden = false;
    sync();
    updateReference();
    const rect = panel.getBoundingClientRect();
    const nav = document.querySelector('.mobile-nav');
    if (nav?.offsetHeight && bar.getBoundingClientRect().top < nav.offsetHeight) {
      bar.scrollIntoView({ block: 'start', behavior: 'instant' });
    } else if (rect.top < 0 || rect.bottom > window.innerHeight) {
      panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
    onActiveChange?.(active);
    // A narrow transcript can otherwise show only the user message while editing replies.
    const transcript = chat.querySelector('#transcript');
    const bubble = transcript.querySelector(`[data-ab-role="${role}"]`);
    if (bubble && transcript.scrollHeight > transcript.clientHeight) {
      const y = bubble.getBoundingClientRect().top - transcript.getBoundingClientRect().top;
      if (y < 0 || y + Math.min(100, bubble.offsetHeight) > transcript.clientHeight) {
        transcript.scrollTop += y - 20;
      }
    }
  }

  function close() {
    if (!active) return;
    flushGesture();
    active = null;
    refPinned = false;
    adjusting = null;
    updateReference();
    delete preview.dataset.qeRole;
    preview.style.removeProperty('--qe-offset');
    panel.hidden = true;
    sync();
    onActiveChange?.(null);
  }

  function sync() {
    const recipe = getRecipe();
    const t = copy();
    for (const [role, btn] of roleButtons) {
      btn.setAttribute('aria-pressed', String(active === role));
      btn.dataset.qeCustom = String(hasRoleOverride(recipe, role));
    }
    if (!active) return;
    const base = recipe.surface;
    const over = base[active] || {};
    const custom = hasRoleOverride(recipe, active);
    const opacity = over.opacity ?? base.opacity;
    const blur = over.blur ?? base.blur;
    const colorSource = over.colorSource ?? base.colorSource;
    const accent = hex6(over.accent ?? base.accent);
    const shape = over.shape ?? base.shape;
    const localOpacityPct = Math.round(opacity * 100);
    const globalOpacityPct = Math.round(base.opacity * 100);

    titleEl.textContent = t.titles[active];
    stateChip.textContent = custom ? t.custom : t.inherited;
    stateChip.dataset.qeCustom = String(custom);
    restoreBtn.disabled = !custom;

    const activeMode = recipe.mode === 'light' || recipe.mode === 'dark'
      ? recipe.mode
      : (chat.dataset?.abMode === 'light' || document.documentElement?.dataset?.uiMode === 'light' ? 'light' : 'dark');
    const audit = auditRecipeContrast(recipe, { mode: activeMode });
    const roleCheck = audit.checks.find(c => c.role === active);
    const ratio = roleCheck ? roleCheck.ratio : audit.minRatio;
    const grade = roleCheck ? roleCheck.grade : audit.grade;
    const ratioText = ratio.toFixed(1);
    contrastChip.textContent = `${grade} ${ratioText}:1`;
    contrastChip.dataset.grade = grade;
    contrastChip.dataset.ratio = ratio.toFixed(2);
    contrastChip.dataset.qeCustom = String(grade === 'AAA' || grade === 'AA');
    const contrastTip = t.contrastTitle(t.titles[active], grade, ratioText);
    contrastChip.title = contrastTip;
    contrastChip.setAttribute('aria-label', contrastTip);

    opacityCtrl.input.value = String(opacity);
    opacityCtrl.out.value = formatMetric(localOpacityPct + '%', globalOpacityPct + '%', over.opacity != null, localOpacityPct !== globalOpacityPct);
    opacityCtrl.out.dataset.qeOverride = String(over.opacity != null);
    opacityCtrl.input.setAttribute('aria-valuetext', opacityCtrl.out.value);
    blurCtrl.input.value = String(blur);
    blurCtrl.out.value = formatMetric(blur + ' px', base.blur + ' px', over.blur != null, blur !== base.blur);
    blurCtrl.out.dataset.qeOverride = String(over.blur != null);
    blurCtrl.input.setAttribute('aria-valuetext', blurCtrl.out.value);
    syncMaterialSamples(active, blur);
    autoBtn.setAttribute('aria-pressed', String(colorSource === 'follow-model'));
    for (const { hex, btn } of swatchBtns) btn.setAttribute('aria-pressed', String(colorSource === 'custom' && accent === hex));
    if (colorInput.value !== accent) colorInput.value = accent;
    for (const { shape: id, btn } of shapeBtns) btn.setAttribute('aria-pressed', String(shape === id));
  }

  function setLang(nextLang) {
    lang = nextLang === 'zh' ? 'zh' : 'en';
    const t = copy();
    bar.setAttribute('aria-label', t.barLabel);
    barLabel.textContent = t.barLabel;
    hint.textContent = t.hint;
    for (const [role, btn] of roleButtons) {
      btn.textContent = t.roles[role];
      btn.title = t.roleTitles[role];
    }
    refBtn.textContent = t.reference;
    refBtn.title = t.referenceTitle;
    restoreBtn.textContent = t.restore;
    restoreBtn.title = t.restoreTitle;
    closeBtn.setAttribute('aria-label', t.close);
    closeBtn.title = t.close;
    opacityCtrl.label.textContent = t.opacity;
    blurCtrl.label.textContent = t.blur;
    colorLabel.textContent = t.accent;
    autoBtn.textContent = t.autoColor;
    colorInput.setAttribute('aria-label', t.customPicker);
    colorInput.title = t.customPicker;
    for (const { en, zh, btn } of swatchBtns) {
      const label = lang === 'zh' ? zh : en;
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    shapeLabel.textContent = t.shape;
    for (const { shape, btn } of shapeBtns) btn.textContent = shapeName(shape);
    sync();
  }

  window.addEventListener('blur', clearTransientReference);

  chat.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return;
    if (!(event.target instanceof Element) || event.target.closest(INTERACTIVE)) return;
    const host = event.target.closest('[data-ab-role]');
    const role = host && chat.contains(host) ? host.dataset.abRole : null;
    if (role && ROLES.includes(role)) open(role);
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !active) return;
    if (document.querySelector('dialog[open]')) return;
    const returnFocus = panel.contains(document.activeElement);
    const prev = active;
    event.preventDefault();
    close();
    if (returnFocus) roleButtons.get(prev)?.focus();
  });

  if (typeof MutationObserver === 'function') {
    new MutationObserver(() => {
      if (active && !panel.hidden) sync();
    }).observe(chat, { attributes: true, attributeFilter: ['data-ab-mode', 'data-ab-palette', 'data-ab-skin'] });
  }

  setLang(lang);
  return { sync, setLang, open, close, activeRole: () => active };
}

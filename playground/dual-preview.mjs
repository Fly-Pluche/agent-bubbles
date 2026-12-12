import { createBubbleEngine } from '../src/core/engine.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';

export const DUAL_PREVIEW_SCOPE = 'ab-dual-pane';

/**
 * Return the companion opposite appearance mode ('light' <-> 'dark').
 */
export function oppositeMode(mode) {
  return mode === 'dark' ? 'light' : 'dark';
}

/**
 * Clone and normalize a recipe for the companion pane forced into `companionMode`
 * without mutating the primary Studio draft or altering policy.scope.
 */
export function buildCompanionRecipe(recipe, companionMode) {
  const mode = companionMode === 'light' ? 'light' : 'dark';
  const normalized = normalizeRecipe(recipe || {}, { strict: false });
  return { ...normalized, mode };
}

/**
 * Evaluate WCAG 2.1 contrast for a recipe in the target appearance mode using
 * the shared core `auditRecipeContrast` auditor.
 */
export function evaluateDualContrast(recipe, { mode = 'light', persona = 'auto' } = {}) {
  const activeMode = mode === 'dark' ? 'dark' : 'light';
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
    suggestions: audit.suggestions,
  };
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

/**
 * Mount the live Side-by-Side Dark & Light Dual-Mode Preview controller inside Studio.
 *
 * When Dual Mode is OFF, zero companion DOM nodes or secondary engines exist,
 * preserving all single-primary-preview invariants and element IDs.
 */
export function mountDualPreview({
  preview,
  stage,
  primaryBar = null,
  toggleButton = null,
  getRecipe,
  getPrimaryMode,
  getPersona,
  getStatus,
  getActiveQuickEditRole = () => null,
  getZen = () => false,
  getLang = () => 'en',
  getDict,
  humanize = value => String(value || ''),
  onToggle = null,
} = {}) {
  if (!preview || !stage || typeof getRecipe !== 'function') {
    return {
      isActive: () => false,
      enable: () => false,
      disable: () => false,
      toggle: () => false,
      sync() {},
      syncSample() {},
      setLang() {},
      setZen() {},
      setMaterialReference() {},
      getCompanionMode: () => 'light',
      getLatestContrast: () => null,
      destroy() {},
    };
  }

  let active = false;
  let lang = getLang() === 'zh' ? 'zh' : 'en';
  let companionEngine = null;
  let paneRefs = null;
  let lastRecipe = null;
  let lastMode = null;
  let lastPersona = null;
  let lastStatus = null;
  let latestContrast = null;
  let materialRef = false;

  const dict = () => getDict?.() || {};

  function currentPrimaryMode() {
    return getPrimaryMode?.() === 'dark' ? 'dark' : 'light';
  }

  function currentCompanionMode() {
    return oppositeMode(currentPrimaryMode());
  }

  function modeTitle(mode) {
    const t = dict();
    if (mode === 'dark') return t.dualDarkPreview || (lang === 'zh' ? '☾ 深色预览' : '☾ Dark Preview');
    return t.dualLightPreview || (lang === 'zh' ? '☼ 浅色预览' : '☼ Light Preview');
  }

  function buildCompanionDom(companionMode) {
    const pane = el('section', undefined, 'dual-pane');
    pane.id = 'dual-preview-pane';
    pane.dataset.dualMode = companionMode;
    pane.dataset.dualScope = DUAL_PREVIEW_SCOPE;
    pane.setAttribute('aria-labelledby', 'dual-preview-title');

    const bar = el('div', undefined, 'dual-pane-bar dual-pane-bar--companion');
    const title = el('span', modeTitle(companionMode), 'dual-pane-title');
    title.id = 'dual-preview-title';

    const contrastPill = el('div', undefined, 'contrast-pill dual-contrast-pill');
    contrastPill.id = 'dual-contrast-pill';
    contrastPill.dataset.grade = 'AAA';
    contrastPill.setAttribute('role', 'status');
    contrastPill.setAttribute('aria-live', 'polite');

    const contrastDot = el('span', undefined, 'contrast-dot');
    contrastDot.setAttribute('aria-hidden', 'true');
    const contrastLabel = el('span');
    contrastLabel.id = 'dual-contrast-label';
    contrastPill.append(contrastDot, contrastLabel);

    bar.append(title, contrastPill);

    const chat = el('div', undefined, 'chat ab-dual-chat');
    chat.id = 'dual-chat';
    chat.dataset.abDualScope = DUAL_PREVIEW_SCOPE;
    chat.dataset.dualScope = DUAL_PREVIEW_SCOPE;
    chat.toggleAttribute('data-material-reference', materialRef);

    const transcript = el('div', undefined, 'transcript ab-dual-transcript');
    transcript.tabIndex = 0;

    const user1 = el('div');
    user1.dataset.abRole = 'user';

    const assistant1 = el('article');
    assistant1.dataset.abRole = 'assistant';
    assistant1.dataset.abTurnPersona = 'gemini';
    assistant1.dataset.abBadgeHost = 'true';
    const assistant1Text = el('p');
    const pre = el('pre');
    pre.tabIndex = 0;
    const code = el('code');
    const sampleSurface = el('span');
    const sampleRole = el('span');
    const sampleOpacity = el('em');
    const sampleBlur = el('em');
    const sampleEnd = el('span');
    const setSurfaceBold = el('b', 'setSurface');
    sampleSurface.append(
      'engine.',
      setSurfaceBold,
      '({ ',
      sampleRole,
      'opacity: ',
      sampleOpacity,
      ', blur: ',
      sampleBlur,
      sampleEnd,
      ' })',
    );
    const setTypingBold = el('b', 'setTypingFx');
    const sampleTyping = el('em');
    code.append(sampleSurface, '\nengine.', setTypingBold, '({ effect: ', sampleTyping, ' })');
    pre.append(code);
    assistant1.append(assistant1Text, pre);

    const progress = el('div', '', 'progress-turn');
    progress.dataset.abBadgeHost = 'false';

    const assistant2 = el('article');
    assistant2.dataset.abRole = 'assistant';
    assistant2.dataset.abBadgeHost = 'true';
    assistant2.dataset.abLiveTurn = 'true';
    const assistant2Text = el('p');

    const table = el('table');
    const caption = el('caption', '', 'sr');
    const thead = el('thead');
    const headRow = el('tr');
    const col1 = el('th');
    const col2 = el('th');
    headRow.append(col1, col2);
    thead.append(headRow);
    const tbody = el('tbody');
    const row1 = el('tr');
    const row1A = el('td');
    const row1B = el('td');
    row1.append(row1A, row1B);
    const row2 = el('tr');
    const row2A = el('td');
    const row2B = el('td');
    row2.append(row2A, row2B);
    tbody.append(row1, row2);
    table.append(caption, thead, tbody);
    assistant2.append(assistant2Text, table);

    transcript.append(user1, assistant1, progress, assistant2);

    const composer = el('form', undefined, 'composer ab-dual-composer');
    composer.dataset.abRole = 'composer';
    const message = el('div', '', 'ab-dual-message');
    message.setAttribute('role', 'textbox');
    message.setAttribute('aria-multiline', 'true');
    message.setAttribute('contenteditable', 'plaintext-only');
    message.setAttribute('spellcheck', 'false');
    const sendBtn = el('button', '↑');
    sendBtn.type = 'submit';
    composer.append(message, sendBtn);

    chat.append(transcript, composer);
    pane.append(bar, chat);

    // Allow interactive typing & sending inside the companion pane without touching primary DOM.
    message.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      composer.requestSubmit();
    });
    composer.addEventListener('submit', event => {
      event.preventDefault();
      const text = message.textContent.trim();
      if (!text) return;
      const turn = el('div', text);
      turn.dataset.abRole = 'user';
      transcript.append(turn);
      message.replaceChildren();
      message.dispatchEvent(new Event('input', { bubbles: true }));
      message.focus();
    });

    return {
      pane,
      title,
      contrastPill,
      contrastLabel,
      chat,
      transcript,
      user1,
      assistant1Text,
      sampleRole,
      sampleOpacity,
      sampleBlur,
      sampleEnd,
      sampleTyping,
      progress,
      assistant2Text,
      caption,
      col1,
      col2,
      row1A,
      row1B,
      row2A,
      row2B,
      message,
      sendBtn,
    };
  }

  function syncPrimaryHeader() {
    if (!primaryBar) return;
    primaryBar.hidden = !active;
    if (!active) return;
    const primaryMode = currentPrimaryMode();
    primaryBar.dataset.dualMode = primaryMode;
    const titleNode = primaryBar.querySelector('#primary-pane-title');
    const badgeNode = primaryBar.querySelector('#primary-pane-badge');
    const t = dict();
    if (titleNode) titleNode.textContent = modeTitle(primaryMode);
    if (badgeNode) badgeNode.textContent = t.dualPrimaryBadge || (lang === 'zh' ? '主预览' : 'Primary');
  }

  function applyCompanionCopy() {
    if (!paneRefs) return;
    const t = dict();
    paneRefs.title.textContent = modeTitle(currentCompanionMode());
    paneRefs.chat.dataset.comparisonLabel = t.comparing || (lang === 'zh' ? '修改前' : 'Before edit');
    paneRefs.user1.textContent = t.sampleUser1 || '';
    paneRefs.assistant1Text.textContent = t.sampleAssistant1 || '';
    paneRefs.assistant2Text.textContent = t.sampleAssistant2 || '';
    paneRefs.caption.textContent = t.tableCaption || '';
    paneRefs.col1.textContent = t.tableCol1 || '';
    paneRefs.col2.textContent = t.tableCol2 || '';
    paneRefs.row1A.textContent = t.tableRow1A || '';
    paneRefs.row1B.textContent = t.tableRow1B || '';
    paneRefs.row2A.textContent = t.tableRow2A || '';
    paneRefs.row2B.textContent = t.tableRow2B || '';
    paneRefs.message.dataset.placeholder = t.composerPlaceholder || '';
    const msgLabel = t.dualComposerLabel || (lang === 'zh' ? '对照预览输入框' : 'Companion preview message');
    const sendLabel = t.dualSendLabel || (lang === 'zh' ? '发送对照预览消息' : 'Send companion preview message');
    paneRefs.message.setAttribute('aria-label', msgLabel);
    paneRefs.sendBtn.setAttribute('aria-label', sendLabel);
    paneRefs.sendBtn.title = sendLabel;
  }

  function syncCompanionSample(currentRecipe, role = getActiveQuickEditRole()) {
    if (!paneRefs || !currentRecipe) return;
    const base = currentRecipe.surface;
    let activeRole = role;
    if (!activeRole && (base.assistant?.opacity != null || base.assistant?.blur != null)) {
      activeRole = 'assistant';
    }
    const local = activeRole ? base[activeRole] : null;
    paneRefs.sampleRole.textContent = activeRole ? activeRole + ': { ' : '';
    paneRefs.sampleEnd.textContent = activeRole ? ' }' : '';
    paneRefs.sampleOpacity.textContent = String(local?.opacity ?? base.opacity);
    paneRefs.sampleBlur.textContent = String(local?.blur ?? base.blur);
    paneRefs.sampleTyping.textContent = "'" + currentRecipe.typingFx.effect + "'";
    const currentStatus = paneRefs.chat.dataset.abStatus || getStatus?.() || 'idle';
    const progressLabel = dict().sampleProgress || (lang === 'zh' ? '当前回复' : 'Current reply');
    paneRefs.progress.textContent = progressLabel + ' · ' + humanize(currentStatus);
  }

  function syncCompanionContrast(currentRecipe, companionMode, persona) {
    if (!paneRefs) return;
    const result = evaluateDualContrast(currentRecipe, { mode: companionMode, persona });
    latestContrast = result;
    const t = dict();
    const pill = paneRefs.contrastPill;
    const label = paneRefs.contrastLabel;
    pill.dataset.grade = result.badgeGrade;
    pill.dataset.wcagGrade = result.grade;
    pill.dataset.ratio = result.ratioText;
    const weakestRoleKey = result.weakest?.role || 'user';
    const weakestRoleLabel = humanize(weakestRoleKey);
    if (result.ok) {
      label.textContent = `${result.badgeGrade} · ${result.ratioText}:1`;
      pill.title = typeof t.contrastPassTitle === 'function'
        ? t.contrastPassTitle(result.badgeGrade, result.ratioText, weakestRoleLabel)
        : `WCAG 2.1 ${result.badgeGrade} (${result.ratioText}:1 on ${weakestRoleLabel})`;
    } else {
      label.textContent = typeof t.contrastLowLabel === 'function'
        ? t.contrastLowLabel(result.ratioText)
        : `Low · ${result.ratioText}:1`;
      pill.title = typeof t.dualContrastLowTitle === 'function'
        ? t.dualContrastLowTitle(result.ratioText, weakestRoleLabel, companionMode)
        : `Low WCAG 2.1 contrast in ${companionMode} mode (${result.ratioText}:1 on ${weakestRoleLabel}, below 4.5:1 AA).`;
    }
  }

  function updateToggleUI() {
    const t = dict();
    if (toggleButton) {
      toggleButton.setAttribute('aria-pressed', String(active));
      toggleButton.title = active
        ? (t.dualPreviewOnTitle || (lang === 'zh' ? '关闭深浅同屏预览' : 'Close Dark + Light side-by-side preview'))
        : (t.dualPreviewTitle || (lang === 'zh' ? '同时并排预览深色与浅色外观，实时检查双模式对比度' : 'Preview Dark & Light modes side-by-side with live WCAG contrast audit'));
    }
    if (active) preview.dataset.dualPreview = 'true';
    else delete preview.dataset.dualPreview;
    syncPrimaryHeader();
  }

  function sync({ overrideRecipe = null, comparing = false } = {}) {
    syncPrimaryHeader();
    if (!active || !paneRefs || !companionEngine) return;
    const sourceRecipe = overrideRecipe || getRecipe();
    const companionMode = currentCompanionMode();
    const persona = getPersona?.() || 'gemini';
    const status = getStatus?.() || 'idle';

    paneRefs.pane.dataset.dualMode = companionMode;
    paneRefs.title.textContent = modeTitle(companionMode);
    if (sourceRecipe.policy?.assistantRestraint === 'full') {
      paneRefs.progress.dataset.abRole = 'assistant';
    } else {
      paneRefs.progress.removeAttribute('data-ab-role');
    }

    const recipeChanged = sourceRecipe !== lastRecipe || companionMode !== lastMode || comparing;
    const stateChanged = persona !== lastPersona || status !== lastStatus;
    if (recipeChanged || stateChanged) {
      const companionRecipe = buildCompanionRecipe(sourceRecipe, companionMode);
      companionEngine.refresh(
        { mode: companionMode, persona, status },
        recipeChanged ? { recipe: companionRecipe } : undefined,
      );
      lastRecipe = comparing ? null : sourceRecipe;
      lastMode = companionMode;
      lastPersona = persona;
      lastStatus = status;
    }

    syncCompanionSample(sourceRecipe);
    syncCompanionContrast(sourceRecipe, companionMode, persona);
  }

  function enable() {
    if (active) return false;
    active = true;
    const companionMode = currentCompanionMode();
    const currentRecipe = getRecipe();
    const persona = getPersona?.() || 'gemini';
    const status = getStatus?.() || 'idle';

    paneRefs = buildCompanionDom(companionMode);
    applyCompanionCopy();
    stage.append(paneRefs.pane);

    if (currentRecipe.policy?.assistantRestraint === 'full') {
      paneRefs.progress.dataset.abRole = 'assistant';
    }
    const companionRecipe = buildCompanionRecipe(currentRecipe, companionMode);
    companionEngine = createBubbleEngine(paneRefs.chat, {
      recipe: companionRecipe,
      observe: false,
      target: DUAL_PREVIEW_SCOPE,
    });
    companionEngine.refresh({ mode: companionMode, persona, status }).mount();
    if (getZen()) companionEngine.setZen(true);

    lastRecipe = currentRecipe;
    lastMode = companionMode;
    lastPersona = persona;
    lastStatus = status;

    updateToggleUI();
    syncCompanionSample(currentRecipe);
    syncCompanionContrast(currentRecipe, companionMode, persona);
    onToggle?.(true);
    return true;
  }

  function disable() {
    if (!active) return false;
    active = false;
    if (companionEngine) {
      companionEngine.destroy();
      companionEngine = null;
    }
    if (paneRefs?.pane) {
      paneRefs.pane.remove();
    }
    paneRefs = null;
    lastRecipe = null;
    lastMode = null;
    lastPersona = null;
    lastStatus = null;
    latestContrast = null;
    updateToggleUI();
    onToggle?.(false);
    return true;
  }

  function toggle(force) {
    const next = typeof force === 'boolean' ? force : !active;
    if (next) enable();
    else disable();
    return active;
  }

  function setLang(nextLang) {
    lang = nextLang === 'zh' ? 'zh' : 'en';
    updateToggleUI();
    if (!active || !paneRefs) return;
    applyCompanionCopy();
    const currentRecipe = getRecipe();
    syncCompanionSample(currentRecipe);
    syncCompanionContrast(currentRecipe, currentCompanionMode(), getPersona?.() || 'gemini');
  }

  function setZen(enabled) {
    if (active && companionEngine) {
      companionEngine.setZen(Boolean(enabled));
    }
  }

  function setMaterialReference(enabled) {
    materialRef = Boolean(enabled);
    if (active && paneRefs?.chat) {
      paneRefs.chat.toggleAttribute('data-material-reference', materialRef);
    }
  }

  const handleToggleClick = () => {
    toggle();
  };
  toggleButton?.addEventListener('click', handleToggleClick);

  updateToggleUI();

  return {
    isActive: () => active,
    enable,
    disable,
    toggle,
    sync,
    syncSample: syncCompanionSample,
    setLang,
    setZen,
    setMaterialReference,
    getCompanionMode: currentCompanionMode,
    getLatestContrast: () => latestContrast,
    destroy() {
      toggleButton?.removeEventListener('click', handleToggleClick);
      disable();
    },
  };
}

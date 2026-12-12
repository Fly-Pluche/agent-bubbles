import { createBubbleEngine } from '../src/core/engine.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { browserBuiltinAvatars } from '../src/modules/mascot/builtin-assets.mjs';
import { BUILTIN_MODEL_BINDINGS, matchModel } from '../src/modules/mascot/matcher.mjs';
import { renderChibiSvg } from '../src/personas/chibi-svg.mjs';
import { I18N } from './i18n.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';
import { normalizeShareBase } from './share-link.mjs';
import { swatchColors } from './swatches.mjs';
import { SCENES, renderScene } from './try-scenes.mjs';
import { mountComparison, comparisonFor } from './try-compare.mjs';
import { mountCommandPalette } from './command-palette.mjs';

const copy = {
  en: {
    themes: 'Themes', compare: 'Compare', market: 'Theme market', card: 'Create card', commands: 'Commands',
    split: 'Before / After', splitTitle: 'Toggle Before / After split curtain',
    splitHandle: 'Before and after split position',
    beforeLabel: 'Plain Native', afterLabel: 'Agent Bubbles',
    classic: 'Original trio', night: 'Night voyage', lightSeries: 'Light and nature',
    model: 'Preview model', status: 'Task status', scene: 'Sample conversation', cast: 'Companions',
    effects: 'Theme details', typing: 'Typing', backdrop: 'Backdrop', detail: 'Ornaments', shape: 'Shape',
    zen: 'Zen', light: 'Use light mode', dark: 'Use dark mode', share: 'Copy link', close: 'Close',
    placeholder: 'Type a message to try this theme…', send: 'Send a preview message',
    local: 'Simulated chat · Your text stays here', install: 'Use on desktop',
    remix: 'Remix in Studio', contribute: 'Contribute a theme ↗', play: 'Play demo', stop: 'Stop demo',
    copied: 'Theme link copied.', manual: 'Copy this theme link manually.',
    failed: 'Could not load this preview. Try another theme or open Studio.', open: 'Open Studio',
    noRemix: 'Could not make a remix link. Pick this theme in Studio.',
    waiting: 'Preparing a sample reply…', tip: 'Try switching the model or the theme. Your conversation will stay here.',
    demo: 'Make this chat my own', resume: 'Exit Zen to play the demo.',
    draft: 'Finish your draft before playing the demo.', reduced: 'Your system is set to reduce motion.',
    pinned: 'This recipe uses a single companion.',
  },
  zh: {
    themes: '主题库', compare: '三端同屏', market: '主题市场', card: '生成展示卡', commands: '命令面板',
    split: '原版对比', splitTitle: '切换原版与主题对比滑杆',
    splitHandle: '原版与主题对比滑杆位置',
    beforeLabel: '原版界面', afterLabel: 'Agent Bubbles 主题',
    classic: '经典三款', night: '深夜航行', lightSeries: '自然与光',
    model: '预览模型', status: '任务状态', scene: '对话示例', cast: '模型人偶',
    effects: '主题细节', typing: '打字', backdrop: '背景', detail: '装饰', shape: '形状',
    zen: '专注', light: '切换到浅色', dark: '切换到深色', share: '复制链接', close: '关闭',
    placeholder: '输入一段文字，试试这套主题…', send: '发送预览消息',
    local: '模拟对话 · 内容仅保留在本页', install: '用在电脑上',
    remix: '编辑同款', contribute: '投稿主题 ↗', play: '播放演示', stop: '停止演示',
    copied: '已复制主题链接。', manual: '请手动复制下方的主题链接。',
    failed: '预览加载失败。请试试其他主题或打开 Studio。', open: '打开 Studio',
    noRemix: '无法生成编辑链接。请在 Studio 中选择这套主题。',
    waiting: '正在准备示例回复…', tip: '现在可以切换模型或主题，这段对话会保留在这里。',
    demo: '看看打字时，光标旁的变化。', resume: '请先退出专注模式再播放演示。',
    draft: '请先发出或清空草稿再播放演示。', reduced: '系统已启用减少动态效果。',
    pinned: '这套配方固定使用一个人偶。',
  },
};

const $ = id => document.getElementById('try-' + id);
const html = document.documentElement;
const input = $('input'), model = $('model'), status = $('status'), scene = $('scene');
const portraits = browserBuiltinAvatars();
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const languageKey = 'agent-bubbles.studio.lang';
const site = new URL('../../', location.href);
const shareBase = normalizeShareBase(document.querySelector('meta[name=ab-share-base]')?.content) || site;
let lang = navigator.language.startsWith('zh') ? 'zh' : 'en';
try {
  const saved = localStorage.getItem(languageKey);
  if (saved === 'zh' || saved === 'en') lang = saved;
} catch { /* Local storage is optional. */ }
let page = THEME_PAGES.find(p => p.slug === html.dataset.themeSlug);
let mode = page.previewMode;
let engine, recipe, recipeHash, replyTimer, noteTimer, demoTimer, demoStatus;
let generation = 0;
let splitActive = false;
let splitPos = 50;
let commandPalette;
const t = key => copy[lang][key] ?? I18N[lang].options[key] ?? key;
const nameOf = item => lang === 'zh' ? item.titleZh : item.title;
const themeUrl = (item, root = site) => new URL('themes/' + item.slug + '/', root).href;
const choice = (node, selected) => node.setAttribute('aria-pressed', String(selected));
const node = (tag, text) => {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  return result;
};

function notice(key, link) {
  clearTimeout(noteTimer);
  $('note').parentElement.hidden = !key;
  $('note').textContent = key ? t(key) : '';
  const field = $('copy-url');
  field.hidden = !link;
  if (link) {
    field.value = link;
    field.select();
  } else if (key && key !== 'failed') noteTimer = setTimeout(() => notice(), 3500);
}
$('dismiss').onclick = () => notice();

function portrait(id, state = 'idle') {
  return portraits[id]?.[state] ?? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderChibiSvg(id, state));
}

function showLibrary() {
  $('count').textContent = THEME_PAGES.length;
  const library = $('themes');
  library.replaceChildren();
  for (const item of THEME_PAGES) {
    const link = node('a');
    link.href = themeUrl(item);
    link.dataset.tryTheme = item.slug;
    const tile = node('span');
    tile.className = 'tile';
    tile.setAttribute('aria-hidden', 'true');
    swatchColors(item.id).forEach((color, i) => tile.style.setProperty('--c' + i, color));
    const avatar = node('img');
    avatar.alt = '';
    avatar.src = portrait(item.previewPersona);
    tile.append(avatar);
    link.append(tile, node('span', nameOf(item)));
    library.append(link);
  }
  markCurrent();
}

function markCurrent() {
  for (const link of $('themes').children) {
    if (link.dataset.tryTheme === page.slug) {
      link.setAttribute('aria-current', 'page');
      link.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else link.removeAttribute('aria-current');
  }
}
$('themes').onclick = event => {
  const link = event.target.closest('a');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  const item = THEME_PAGES.find(p => p.slug === link.dataset.tryTheme);
  if (item !== page || !engine) selectTheme(item, true);
  else generation++;
};
window.addEventListener('popstate', () => {
  const item = THEME_PAGES.find(p => location.pathname === new URL(themeUrl(p)).pathname ||
    location.pathname === new URL(themeUrl(p)).pathname + 'index.html');
  if (item) selectTheme(item, false);
});

function showCast() {
  const bindings = recipe.mascot.modelBindings;
  const locked = recipe.mascot.bindMode === 'single';
  const ids = locked ? [recipe.mascot.singlePersona] :
    [...new Set([...BUILTIN_MODEL_BINDINGS, ...bindings].map(m => m.id))];
  const current = ids.includes(model.value) ? model.value : ids[0];
  model.replaceChildren();
  $('cast').replaceChildren();
  for (const id of ids) {
    const binding = matchModel(id, bindings);
    const label = { qwen: 'Qwen', grok: 'Grok' }[id] || binding.name;
    model.add(new Option(label, id));
    const button = node('button');
    button.dataset.model = id;
    const img = node('img');
    img.alt = '';
    button.append(img, node('span', label));
    button.onclick = () => { model.value = id; model.onchange(); };
    button.disabled = locked;
    $('cast').append(button);
  }
  if (locked) $('cast').append(node('small', t('pinned')));
  model.disabled = locked;
  model.value = current;
  $('states').replaceChildren(...Array.from(status.options, option => {
    const button = node('button', t(option.value));
    button.dataset.state = option.value;
    button.onclick = () => { status.value = option.value; status.onchange(); };
    return button;
  }));
  const { backdrop, typingFx, ornaments, surface } = recipe;
  const pairs = [['backdrop', backdrop.effect === 'none' ? backdrop.ambient : backdrop.effect],
    ['typing', typingFx.effect], ['shape', surface.composer.shape || surface.shape]];
  const details = Object.values(ornaments).filter(id => id !== 'none');
  if (details.length) pairs.push(['detail', details.join(',')]);
  $('details').replaceChildren(...pairs.flatMap(([key, value]) => [
    node('dt', t(key)), node('dd', value.split(',').map(t).join(' · ')),
  ]));
}

function refresh() {
  engine?.refresh({ mode, persona: model.value, status: status.value });
  html.dataset.mode = mode;
  const label = t(mode === 'dark' ? 'light' : 'dark');
  $('mode').setAttribute('aria-label', label);
  $('mode').title = label;
  for (const button of $('cast').querySelectorAll('button')) {
    const active = model.value === button.dataset.model;
    choice(button, active);
    const state = active ? status.value : 'idle';
    if (button.dataset.expression !== state) {
      button.dataset.expression = state;
      button.firstChild.src = portrait(button.dataset.model, state);
    }
  }
  for (const button of $('states').children) choice(button, status.value === button.dataset.state);
  if (recipeHash) $('remix').href = '../../?abPreview=' + mode + '.' + model.value + '&abSource=' + page.slug + recipeHash;
  if (splitActive) syncBeforeLayer();
}

function mirrorPlainNodes(source, target) {
  const fragment = document.createDocumentFragment();
  for (const child of source.children) {
    const role = child.dataset?.abRole;
    if (!role) continue;
    const clone = child.cloneNode(true);
    for (const managed of clone.querySelectorAll('[data-ab-managed="true"], [data-ab-badge], [data-ab-ornament], [data-ab-slot]')) {
      managed.remove();
    }
    const elements = [clone, ...clone.querySelectorAll('*')];
    for (const el of elements) {
      el.removeAttribute('id');
      for (const attr of [...el.attributes]) {
        if (attr.name.startsWith('data-ab-')) el.removeAttribute(attr.name);
      }
      if (el.localName === 'button') {
        el.tabIndex = -1;
        el.disabled = true;
      }
    }
    clone.dataset.plainRole = role;
    fragment.append(clone);
  }
  target.replaceChildren(fragment);
}

function syncBeforeComposer() {
  const plainInput = $('before-input');
  const text = input.textContent;
  plainInput.textContent = text || input.dataset.placeholder || '';
  plainInput.dataset.empty = String(!text);
  const tools = $('before-tools');
  const modelLabel = model.selectedOptions[0]?.textContent || model.value || '';
  const statusLabel = status.selectedOptions[0]?.textContent || status.value || '';
  const chips = [modelLabel, statusLabel].filter(Boolean).map(label => {
    const chip = node('span', label);
    chip.className = 'split-before-chip';
    return chip;
  });
  tools.replaceChildren(...chips);
  $('before-local').textContent = $('local').textContent;
  $('before-install').textContent = $('install').textContent;
}

function syncBeforeScroll() {
  if (!splitActive) return;
  $('before-transcript').scrollTop = $('transcript').scrollTop;
}

function alignBeforePair(liveContainer, plainContainer) {
  const liveTurns = [...liveContainer.children].filter(el => el.dataset?.abRole);
  const plainTurns = [...plainContainer.children];
  const count = Math.min(liveTurns.length, plainTurns.length);
  for (let i = 0; i < count; i++) {
    const live = liveTurns[i];
    const plain = plainTurns[i];
    const liveStyle = getComputedStyle(live);
    const liveRect = live.getBoundingClientRect();
    plain.style.marginTop = liveStyle.marginTop;
    plain.style.marginBottom = liveStyle.marginBottom;
    plain.style.paddingLeft = liveStyle.paddingLeft;
    plain.style.paddingRight = liveStyle.paddingRight;
    plain.style.paddingBottom = liveStyle.paddingBottom;
    plain.style.minHeight = liveRect.height > 0 ? Math.round(liveRect.height) + 'px' : '';
    const liveFirst = [...live.children].find(el => !el.hasAttribute('data-ab-managed'));
    if (liveFirst && liveRect.height > 0) {
      const contentOffset = Math.max(0, Math.round(liveFirst.getBoundingClientRect().top - liveRect.top));
      plain.style.paddingTop = contentOffset + 'px';
      plain.dataset.plainHasHeader = String(contentOffset >= 28);
    } else {
      plain.style.paddingTop = liveStyle.paddingTop;
      plain.removeAttribute('data-plain-has-header');
    }
  }
}

function alignBeforeLayer() {
  if (!splitActive) return;
  alignBeforePair($('scene-body'), $('before-scene'));
  alignBeforePair($('messages'), $('before-messages'));
  syncBeforeScroll();
}

function syncBeforeLayer() {
  if (!splitActive) return;
  mirrorPlainNodes($('scene-body'), $('before-scene'));
  mirrorPlainNodes($('messages'), $('before-messages'));
  syncBeforeComposer();
  alignBeforeLayer();
  requestAnimationFrame(alignBeforeLayer);
}

function setSplitPosition(nextPercent) {
  splitPos = Math.max(0, Math.min(100, Math.round(nextPercent)));
  $('stage').style.setProperty('--split-pos', splitPos + '%');
  const handle = $('split-handle');
  handle.setAttribute('aria-valuenow', String(splitPos));
  handle.setAttribute('aria-valuetext', `${splitPos}% ${t('beforeLabel')} / ${100 - splitPos}% ${t('afterLabel')}`);
  $('split-before-badge').toggleAttribute('data-hide', splitPos < 14);
  $('split-after-badge').toggleAttribute('data-hide', splitPos > 86);
}

function setSplitActive(next) {
  splitActive = Boolean(next);
  choice($('split'), splitActive);
  $('stage').toggleAttribute('data-split', splitActive);
  $('before-layer').hidden = !splitActive;
  $('split-ui').hidden = !splitActive;
  if (splitActive) {
    setSplitPosition(splitPos);
    syncBeforeLayer();
  }
}

function displayScene() {
  if (!recipe) return;
  renderScene($('scene-body'), scene.value, lang, recipe, model.value);
  if ($('messages').childElementCount) {
    const last = $('scene-body').lastElementChild;
    last.removeAttribute('data-ab-live-turn');
    last.dataset.abTurnPersona = page.previewPersona;
  }
  $('transcript').scrollTop = 0;
  refresh();
}

function translate() {
  html.lang = lang;
  $('lang').textContent = lang === 'en' ? '中文' : 'EN';
  $('lang').lang = lang === 'en' ? 'zh' : 'en';
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = t(element.dataset.text);
  for (const key of ['themes', 'status', 'model', 'share', 'scene', 'send', 'card', 'market', 'compare', 'split', 'cmdk']) {
    const target = $(key);
    if (target) target.setAttribute('aria-label', t(key === 'cmdk' ? 'commands' : key));
  }
  $('dismiss').setAttribute('aria-label', t('close'));
  $('transcript').setAttribute('aria-label', t('scene'));
  $('card').title = t('card');
  $('market').title = t('market');
  $('split').title = t('splitTitle');
  $('split-handle').setAttribute('aria-label', t('splitHandle'));
  setSplitPosition(splitPos);
  input.dataset.placeholder = t(motion.matches ? 'reduced' : 'placeholder');
  $('title').textContent = nameOf(page);
  document.title = nameOf(page) + ' · Agent Bubbles';
  const current = scene.value || 'showcase';
  scene.replaceChildren(...SCENES.map(s => new Option(lang === 'zh' ? s.labelZh : s.label, s.id)));
  scene.value = current;
  showLibrary();
  if (recipe) {
    showCast();
    displayScene();
  }
  commandPalette?.setLang();
}

async function selectTheme(item, navigate) {
  const ticket = ++generation;
  stopDemo();
  notice();
  try {
    const next = await loadThemePage(item);
    const hash = await encodeShareRecipe(next).then(result => result.hash, () => null);
    if (ticket !== generation) return;
    if (navigate) history.pushState(null, '', themeUrl(item));
    page = item;
    html.dataset.themeSlug = item.slug;
    mode = page.previewMode;
    recipe = next;
    recipeHash = hash;
    markCurrent();
    $('title').textContent = nameOf(page);
    document.title = nameOf(page) + ' · Agent Bubbles';
    $('remix').querySelector('span').textContent = t(hash ? 'remix' : 'open');
    if (!hash) { $('remix').href = '../../'; notice('noRemix'); }
    if (engine) engine.applyRecipe({ recipe });
    else engine = createBubbleEngine($('chat'), { recipe });
    showCast();
    model.value = item.previewPersona;
    displayScene();
    engine.mount();
    $('card').disabled = $('install').disabled = false;
  } catch {
    if (ticket !== generation) return;
    notice('failed');
    if (!engine) $('remix').querySelector('span').textContent = t('open');
  } finally {
    if (ticket === generation) document.body.dataset.ready = 'true';
  }
}

$('lang').onclick = () => {
  stopDemo();
  lang = lang === 'en' ? 'zh' : 'en';
  try { localStorage.setItem(languageKey, lang); } catch { /* Optional preference. */ }
  translate();
};
$('mode').onclick = () => { mode = mode === 'dark' ? 'light' : 'dark'; refresh(); };
$('split').onclick = () => {
  stopDemo();
  setSplitActive(!splitActive);
};
$('transcript').addEventListener('scroll', syncBeforeScroll, { passive: true });
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => alignBeforeLayer()).observe($('stage'));
}
{
  const handle = $('split-handle');
  const updateFromClientX = clientX => {
    const rect = $('stage').getBoundingClientRect();
    if (!rect.width) return;
    setSplitPosition(((clientX - rect.left) / rect.width) * 100);
  };
  let dragging = false;
  let activePointerId = null;
  const finishDrag = event => {
    if (!dragging) return;
    if (event && activePointerId != null && event.pointerId != null && event.pointerId !== activePointerId) return;
    dragging = false;
    $('stage').removeAttribute('data-dragging');
    if (activePointerId != null) {
      try { handle.releasePointerCapture(activePointerId); } catch { /* Optional capture. */ }
    }
    activePointerId = null;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', finishDrag);
    window.removeEventListener('pointercancel', finishDrag);
  };
  const onPointerMove = event => {
    if (!dragging) return;
    if (activePointerId != null && event.pointerId != null && event.pointerId !== activePointerId) return;
    updateFromClientX(event.clientX);
  };
  handle.addEventListener('pointerdown', event => {
    if (event.button && event.button !== 0) return;
    event.preventDefault();
    dragging = true;
    activePointerId = event.pointerId ?? null;
    $('stage').setAttribute('data-dragging', 'true');
    handle.focus({ preventScroll: true });
    if (activePointerId != null) {
      try { handle.setPointerCapture(activePointerId); } catch { /* Synthetic events may omit capture. */ }
    }
    updateFromClientX(event.clientX);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
  });
  handle.addEventListener('keydown', event => {
    const step = event.shiftKey ? 10 : 5;
    let next = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = splitPos - step;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = splitPos + step;
    else if (event.key === 'PageDown') next = splitPos - 15;
    else if (event.key === 'PageUp') next = splitPos + 15;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 100;
    if (next === null) return;
    event.preventDefault();
    setSplitPosition(next);
  });
}
$('zen').onclick = () => engine?.toggleZen();
new MutationObserver(() => {
  choice($('zen'), engine.isZen());
  if (engine.isZen()) stopDemo();
}).observe($('chat'), { attributeFilter: ['data-ab-zen'] });
model.onchange = () => { stopDemo(); refresh(); };
status.onchange = () => {
  stopDemo(false);
  if (replyTimer) finishReply();
  refresh();
};
scene.onchange = displayScene;

$('share').onclick = async () => {
  const url = themeUrl(page, shareBase);
  try { await navigator.clipboard.writeText(url); notice('copied'); }
  catch { notice('manual', url); }
};

// A public preview never has a Studio write token, even when served on localhost.
$('install').onclick = async () => {
  stopDemo();
  try {
    const { openSetup } = await import('./setup.mjs');
    openSetup({ recipe, lang, target: page.host, online: true });
  } catch { notice('failed'); }
};
$('card').onclick = async () => {
  stopDemo();
  try {
    const { openShareCard } = await import('./share-card.mjs');
    openShareCard({ recipe, page, lang, mode, persona: model.value, online: true });
  } catch { notice('failed'); }
};

const comparison = $('comparison');
let comparisonHandle;
async function renderComparison() {
  const draft = comparison.querySelector('[data-compare-input]')?.textContent || '';
  comparisonHandle?.destroy();
  comparisonHandle = null;
  $('collection').disabled = true;
  const grid = node('div');
  grid.className = 'compare-grid';
  comparison.querySelector('.compare-grid').replaceWith(grid);
  try {
    const handle = await mountComparison(grid, { lang, mode, group: $('collection').value, draft });
    if (!comparison.open || !grid.isConnected) handle.destroy();
    else comparisonHandle = handle;
  } catch { grid.textContent = t('failed'); }
  finally { if (grid.isConnected) $('collection').disabled = false; }
}
$('collection').onchange = renderComparison;
$('compare').onclick = () => {
  stopDemo();
  $('collection').value = comparisonFor(page.slug);
  comparison.showModal();
  renderComparison();
};
comparison.onclose = () => { comparisonHandle?.destroy(); comparisonHandle = null; };

// Demonstrate typing in a separate, non-focusable layer. Never write into a visitor's draft.
const ghost = node('span');
ghost.id = 'try-echo';
ghost.setAttribute('aria-hidden', 'true');
ghost.setAttribute('contenteditable', 'plaintext-only');
ghost.inert = true;
input.before(ghost);
function stopDemo(restore = true) {
  if (!demoTimer) return;
  clearTimeout(demoTimer);
  demoTimer = undefined;
  ghost.textContent = '';
  ghost.dispatchEvent(new Event('input', { bubbles: true }));
  $('play').lastChild.textContent = t('play');
  if (restore) status.value = demoStatus;
  refresh();
}
function demo(automatic = false) {
  if (demoTimer) return stopDemo();
  if (input.textContent.trim()) return notice('draft');
  if (motion.matches) return notice('reduced');
  if (engine?.isZen()) return notice('resume');
  if (!engine || replyTimer) return;
  demoStatus = status.value;
  $('play').lastChild.textContent = t('stop');
  const letters = Array.from(t('demo'));
  function type() {
    if (!letters.length) {
      if (automatic) return stopDemo();
      ghost.textContent = '';
      ghost.dispatchEvent(new Event('input', { bubbles: true }));
      status.value = 'thinking';
      refresh();
      demoTimer = setTimeout(() => {
        status.value = 'done';
        refresh();
        demoTimer = setTimeout(stopDemo, 1150);
      }, 1400);
      return;
    }
    ghost.textContent += letters.shift();
    const layer = $('form').querySelector('[data-ab-typing]');
    const previous = layer?.lastChild;
    ghost.dispatchEvent(new Event('input', { bubbles: true }));
    // A simulated caret has no DOM selection. Anchor only its new particles at the end of the sample.
    if (layer && recipe.typingFx.anchor === 'caret') {
      const end = ghost.getBoundingClientRect(), box = $('form').getBoundingClientRect();
      for (let mote = layer.lastChild; mote && mote !== previous; mote = mote.previousSibling) {
        if (mote.localName !== 'i') continue;
        mote.style.left = end.right - box.left + 'px';
        mote.style.top = end.top - box.top + 6 + 'px';
      }
    }
    demoTimer = setTimeout(type, lang === 'zh' ? 205 : 145);
  }
  type();
}
$('play').onclick = () => demo();
motion.addEventListener('change', () => { stopDemo(); input.dataset.placeholder = t(motion.matches ? 'reduced' : 'placeholder'); });

function finishReply() {
  clearTimeout(replyTimer);
  replyTimer = null;
  if ($('reply')) $('reply').textContent = t('tip');
  if (splitActive) syncBeforeLayer();
}
input.onfocus = () => stopDemo();
input.oninput = event => {
  stopDemo();
  if (!event.isComposing && input.childNodes.length === 1 && input.firstChild.nodeName === 'BR') input.replaceChildren();
  $('send').disabled = !input.textContent.trim();
  if (splitActive) syncBeforeComposer();
};
input.onkeydown = event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  $('form').requestSubmit();
};
$('form').onsubmit = event => {
  event.preventDefault();
  const value = input.textContent.trim();
  if (!value || !engine) return;
  finishReply();
  for (const old of $('transcript').querySelectorAll('[data-ab-live-turn]')) {
    old.removeAttribute('data-ab-live-turn');
    old.dataset.abTurnPersona = model.value;
  }
  $('question')?.removeAttribute('id');
  $('reply')?.removeAttribute('id');
  const prompt = node('div', value);
  prompt.id = 'try-question';
  prompt.dataset.abRole = 'user';
  const assistant = node('article');
  assistant.dataset.abRole = 'assistant';
  assistant.dataset.abLiveTurn = 'true';
  const reply = node('span', t('waiting'));
  reply.id = 'try-reply';
  assistant.append(reply);
  const messages = $('messages');
  messages.append(prompt, assistant);
  while (messages.childElementCount > 16) messages.firstChild.remove();
  input.replaceChildren();
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  status.value = 'thinking';
  refresh();
  $('transcript').scrollTop = $('transcript').scrollHeight;
  replyTimer = setTimeout(() => {
    finishReply();
    status.value = 'done';
    refresh();
    $('transcript').scrollTop = $('transcript').scrollHeight;
  }, 1300);
};

function buildTryPaletteItems() {
  const zh = lang === 'zh';
  const nextMode = mode === 'dark' ? 'light' : 'dark';
  const nextLang = zh ? 'en' : 'zh';
  const actions = [
    {
      id: 'try-action-split',
      group: 'actions',
      icon: 'contrast',
      title: zh
        ? (splitActive ? '关闭原版对比滑杆' : '开启原版对比滑杆 (Before / After)')
        : (splitActive ? 'Exit Before / After Split Curtain' : 'Before / After Split Curtain'),
      subtitle: zh ? '在同一段对话上左右拖动对比原版与主题效果' : 'Drag a live curtain comparing Plain Native vs Agent Bubbles',
      keywords: ['split', 'before', 'after', 'curtain', 'slider', 'diff', 'compare', '原版', '对比', '滑杆', '卷帘'],
      badge: splitActive ? (zh ? '已开启' : 'On') : undefined,
      badgeTone: splitActive ? 'active' : 'muted',
      run: () => $('split').click(),
    },
    {
      id: 'try-action-mode',
      group: 'actions',
      icon: nextMode === 'dark' ? 'moon' : 'sun',
      title: zh
        ? (nextMode === 'dark' ? '切换到深色外观' : '切换到浅色外观')
        : (nextMode === 'dark' ? 'Switch to Dark Mode' : 'Switch to Light Mode'),
      subtitle: zh ? '切换当前主题试玩页的深色 / 浅色模式' : 'Toggle dark and light appearance for this preview',
      keywords: ['dark', 'light', 'mode', 'appearance', 'theme', '深色', '浅色', '暗黑', '明暗'],
      shortcut: nextMode === 'dark' ? 'Dark' : 'Light',
      run: () => $('mode').click(),
    },
    {
      id: 'try-action-card',
      group: 'actions',
      icon: 'card',
      title: zh ? '生成分享展示卡 (PNG)' : 'Create Share Card (PNG)',
      subtitle: zh ? '导出 16:9 / 4:3 / 1:1 多比例主题海报并一键复制图片' : 'Export 16:9 / 4:3 / 1:1 theme posters and copy PNG image',
      keywords: ['card', 'share', 'png', 'poster', 'export', 'image', '卡片', '展示卡', '海报', '图片'],
      disabled: $('card').disabled,
      keepFocusAfter: true,
      run: () => $('card').click(),
    },
    {
      id: 'try-action-compare',
      group: 'actions',
      icon: 'desktop',
      title: zh ? '打开三端同屏对比' : 'Open Side-by-Side 3-App Compare',
      subtitle: zh ? '同时预览 Antigravity、Codex Desktop 与 DSH Harness' : 'Compare Antigravity, Codex Desktop and DSH Harness live',
      keywords: ['compare', 'side by side', 'trio', 'desktop', '三端', '同屏', '对比'],
      keepFocusAfter: true,
      run: () => $('compare').click(),
    },
    {
      id: 'try-action-zen',
      group: 'actions',
      icon: 'zen',
      title: zh
        ? (engine?.isZen() ? '退出专注模式' : '开启专注模式 (Zen)')
        : (engine?.isZen() ? 'Exit Zen Mode' : 'Enable Zen Mode'),
      subtitle: zh ? '保留气泡样式，暂时隐藏动态粒子与装饰层' : 'Keep bubble styling while hiding motion particles and ornaments',
      keywords: ['zen', 'focus', 'quiet', 'motion', '专注', '静音', '动效'],
      badge: engine?.isZen() ? (zh ? '已开启' : 'On') : undefined,
      badgeTone: engine?.isZen() ? 'active' : 'muted',
      run: () => $('zen').click(),
    },
    {
      id: 'try-action-remix',
      group: 'actions',
      icon: 'wand',
      title: zh ? '在 Studio 工作台编辑同款' : 'Remix Theme in Studio',
      subtitle: zh ? '打开客制化工作台，微调配色、材质、人偶与导出' : 'Open Customizer Studio with this theme loaded for editing',
      keywords: ['remix', 'studio', 'edit', 'customize', '编辑', '同款', '工作台'],
      keepFocusAfter: true,
      run: () => { location.assign($('remix').href); },
    },
    {
      id: 'try-action-share',
      group: 'actions',
      icon: 'link',
      title: zh ? '复制主题试玩链接' : 'Copy Theme Link',
      subtitle: zh ? '复制当前主题的公开试玩页面地址' : 'Copy the shareable permalink for this theme page',
      keywords: ['copy', 'link', 'url', 'share', '复制', '链接', '分享'],
      run: () => $('share').click(),
    },
    {
      id: 'try-action-market',
      group: 'actions',
      icon: 'market',
      title: zh ? '打开主题市场' : 'Browse Theme Market',
      subtitle: zh ? '浏览、搜索和收藏全部社区与内置主题' : 'Explore, filter, and bookmark all themes in Theme Market',
      keywords: ['market', 'gallery', 'browse', 'catalog', '市场', '目录', '浏览'],
      keepFocusAfter: true,
      run: () => { location.assign($('market').href); },
    },
    {
      id: 'try-action-play',
      group: 'actions',
      icon: 'sparkle',
      title: zh ? (demoTimer ? '停止打字特效演示' : '播放打字特效演示') : (demoTimer ? 'Stop Typing Demo' : 'Play Typing FX Demo'),
      subtitle: zh ? '自动演示当前主题的光标打字特效与模型状态反应' : 'Preview cursor typing effects and companion status reactions',
      keywords: ['play', 'demo', 'typing', 'fx', '播放', '演示', '打字'],
      run: () => $('play').click(),
    },
    {
      id: 'try-action-lang',
      group: 'actions',
      icon: 'globe',
      title: zh ? '切换界面语言为 English' : 'Switch Language to 中文',
      subtitle: zh ? 'Switch theme preview page to English' : '将主题试玩页面切换为简体中文',
      keywords: ['language', 'lang', 'english', 'chinese', 'zh', 'en', '语言', '中文', '英文'],
      shortcut: nextLang === 'zh' ? '中文' : 'EN',
      run: () => $('lang').click(),
    },
  ];

  const themes = THEME_PAGES.map(item => {
    const altTitle = zh ? item.title : item.titleZh;
    return {
      id: 'try-theme-' + item.slug,
      group: 'themes',
      title: nameOf(item),
      subtitle: `${altTitle} · ${item.description}`,
      keywords: [
        item.title, item.titleZh, item.id, item.slug, item.author, item.previewMode, item.previewPersona,
        item.description, ...item.tags,
      ],
      swatch: swatchColors(item.id, item.sourceSlug || item.id),
      active: item.slug === page.slug,
      badge: item.previewMode === 'dark' ? (zh ? '深色' : 'Dark') : (zh ? '浅色' : 'Light'),
      badgeTone: 'muted',
      run: () => {
        if (item !== page || !engine) selectTheme(item, true);
      },
    };
  });

  return [...actions, ...themes];
}

commandPalette = mountCommandPalette({
  trigger: $('cmdk'),
  getLang: () => lang,
  getItems: buildTryPaletteItems,
});

translate();
await selectTheme(page, false);
const initParams = new URL(location.href).searchParams;
if (initParams.get('split') === '1') {
  setSplitActive(true);
}
if (initParams.get('compare') === '1') {
  $('compare').click();
} else if (recipe && recipe.typingFx.effect !== 'none' && !motion.matches) {
  // One short sample makes the effect discoverable without focusing the editor or opening a mobile keyboard.
  const cancel = () => clearTimeout(firstRun);
  const firstRun = setTimeout(() => {
    if (!document.hidden && !motion.matches && !input.textContent && document.activeElement === document.body) demo(true);
  }, 750);
  for (const type of ['pointerdown', 'keydown', 'input']) document.addEventListener(type, cancel, { once: true, capture: true });
}

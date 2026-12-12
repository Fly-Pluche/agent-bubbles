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

const copy = {
  en: {
    themes: 'Themes', compare: 'Compare', market: 'Theme market', card: 'Create card',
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
    themes: '主题库', compare: '三端同屏', market: '主题市场', card: '生成展示卡',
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
  for (const key of ['themes', 'status', 'model', 'share', 'scene', 'send', 'card', 'market', 'compare']) {
    $(key).setAttribute('aria-label', t(key));
  }
  $('dismiss').setAttribute('aria-label', t('close'));
  $('transcript').setAttribute('aria-label', t('scene'));
  $('card').title = t('card');
  $('market').title = t('market');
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
}
input.onfocus = () => stopDemo();
input.oninput = event => {
  stopDemo();
  if (!event.isComposing && input.childNodes.length === 1 && input.firstChild.nodeName === 'BR') input.replaceChildren();
  $('send').disabled = !input.textContent.trim();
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

translate();
await selectTheme(page, false);
if (new URL(location.href).searchParams.get('compare') === '1') {
  $('compare').click();
} else if (recipe && recipe.typingFx.effect !== 'none' && !motion.matches) {
  // One short sample makes the effect discoverable without focusing the editor or opening a mobile keyboard.
  const cancel = () => clearTimeout(firstRun);
  const firstRun = setTimeout(() => {
    if (!document.hidden && !motion.matches && !input.textContent && document.activeElement === document.body) demo(true);
  }, 750);
  for (const type of ['pointerdown', 'keydown', 'input']) document.addEventListener(type, cancel, { once: true, capture: true });
}

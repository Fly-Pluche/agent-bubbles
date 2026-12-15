import { createBubbleEngine } from '../src/core/engine.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { REGISTRY } from '../src/core/registry.mjs';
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
    fx: 'Typing FX', fxDefault: 'Theme FX', fxNone: 'No typing FX',
    quickUse: 'Quick Use', quickUseTitle: 'Get 1-click CLI, Web Component & Extension snippets',
    snippetTitle: 'Use this theme', snippetTabs: 'Integration methods',
    tabCli: 'CLI', tabWc: 'Web Component', tabExt: 'Browser Extension',
    snippetCliDesc: 'Preview this chat theme with --dry-run first (zero .app mutation). Remove --dry-run to apply, add --target codex|dsh for other desktop clients, or use Studio Export Colors to sync editor/terminal palettes:',
    snippetWcDesc: 'Drop into any web app after import "agent-bubbles/web-component":',
    snippetExtDesc: 'Paste this live #r= recipe string into the Chrome or Firefox extension popup:',
    copySnippet: 'Copy', copiedSnippet: 'Copied',
    snippetCopiedStatus: 'Snippet copied to clipboard.',
    snippetManualStatus: 'Copy the selected snippet manually.',
    snippetHashPending: 'Generating live share recipe…',
    snippetDesktop: 'Full desktop setup →',
    navHint: 'Prev / Next', navHintTitle: 'Press [ / ] or J / K to browse all 30 themes',
    wcagDark: 'dark mode', wcagLight: 'light mode',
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
    fx: '打字特效', fxDefault: '默认特效', fxNone: '关闭特效',
    quickUse: '快速使用', quickUseTitle: '一键复制 CLI、Web 组件与浏览器扩展代码片段',
    snippetTitle: '使用这套主题', snippetTabs: '接入方式',
    tabCli: '命令行 CLI', tabWc: 'Web 组件', tabExt: '浏览器扩展',
    snippetCliDesc: '默认带 --dry-run 预演此对话主题（绝不修改 .app 安装包）。确认后去掉 --dry-run 即可应用，或加 --target codex|dsh 切换桌面客户端；同步编辑器/终端配色请打开工作台「导出配色」：',
    snippetWcDesc: '引入 import "agent-bubbles/web-component" 后直接嵌入页面：',
    snippetExtDesc: '将下方实时 #r= 配方字符串粘贴到 Chrome / Firefox 扩展弹窗中导入：',
    copySnippet: '复制', copiedSnippet: '已复制',
    snippetCopiedStatus: '已复制到剪贴板。',
    snippetManualStatus: '请手动复制下方选中的代码片段。',
    snippetHashPending: '正在生成实时分享配方…',
    snippetDesktop: '桌面端完整安装指南 →',
    navHint: '切换主题', navHintTitle: '按 [ / ] 或 J / K 键快速切换全部 30 套主题',
    wcagDark: '深色模式', wcagLight: '浅色模式',
  },
};

const $ = id => document.getElementById('try-' + id);
const html = document.documentElement;
const input = $('input'), model = $('model'), status = $('status'), scene = $('scene'), fxSelect = $('fx');
const FX_ORDER = [
  'aurora-ribbon', 'matrix-glyph', 'ink-ripple', 'sparkles', 'neon-pulse', 'prism',
  'sakura-burst', 'frost-melt', 'pixel-pop', 'bubble-rise', 'maple-fall', 'none',
].filter(id => REGISTRY.typingFx.includes(id));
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
let engine, baseRecipe, baseRecipeHash, recipe, recipeHash, replyTimer, noteTimer, demoTimer, demoStatus;
let fxOverride = 'default';
let fxEncodeTicket = 0;
let pendingHashPromise = null;
let generation = 0;
let splitActive = false;
let splitPos = 50;
let activeSnippetTab = 'cli';
let snippetCopyTimer = null;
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
  renderDetails();
}

function renderDetails() {
  if (!recipe) return;
  const { backdrop, typingFx, ornaments, surface } = recipe;
  const pairs = [['backdrop', backdrop.effect === 'none' ? backdrop.ambient : backdrop.effect],
    ['typing', typingFx.effect], ['shape', surface.composer.shape || surface.shape]];
  const details = Object.values(ornaments).filter(id => id !== 'none');
  if (details.length) pairs.push(['detail', details.join(',')]);
  $('details').replaceChildren(...pairs.flatMap(([key, value]) => [
    node('dt', t(key)), node('dd', value.split(',').map(t).join(' · ')),
  ]));
}

function populateFxOptions() {
  if (!fxSelect) return;
  const themeFx = baseRecipe?.typingFx?.effect;
  const defaultLabel = themeFx
    ? `✦ ${t('fxDefault')} · ${themeFx === 'none' ? t('none') : t(themeFx)}`
    : `✦ ${t('fxDefault')}`;
  const options = [new Option(defaultLabel, 'default')];
  for (const id of FX_ORDER) {
    options.push(new Option(id === 'none' ? t('fxNone') : t(id), id));
  }
  fxSelect.replaceChildren(...options);
  fxSelect.value = fxOverride;
  fxSelect.dataset.fxCustom = String(fxOverride !== 'default');
}

function shareLinkUrl() {
  const base = themeUrl(page, shareBase);
  if (fxOverride !== 'default' && recipeHash) {
    return base + '?fx=' + encodeURIComponent(fxOverride) + recipeHash;
  }
  return base;
}

function syncLinks() {
  if (recipeHash) {
    $('remix').href = '../../?abPreview=' + mode + '.' + model.value + '&abSource=' + page.slug + recipeHash;
    $('remix').querySelector('span').textContent = t('remix');
  } else {
    $('remix').href = '../../';
    $('remix').querySelector('span').textContent = t('open');
  }
  $('share').dataset.shareUrl = shareLinkUrl();
}

function updateWcagBadge() {
  const badge = $('wcag');
  if (!badge) return;
  if (!recipe) {
    badge.hidden = true;
    return;
  }
  const audit = auditRecipeContrast(recipe, { mode });
  const ratioText = audit.minRatio.toFixed(1) + ':1';
  const grade = audit.grade;
  badge.hidden = false;
  badge.dataset.grade = grade;
  badge.dataset.ok = String(audit.ok);
  badge.dataset.ratio = audit.minRatio.toFixed(2);
  badge.textContent = `${grade} · ${ratioText}`;
  const modeLabel = t(mode === 'dark' ? 'wcagDark' : 'wcagLight');
  const summary = lang === 'zh'
    ? `WCAG 2.1 ${grade} 对比度校验（${modeLabel} · 最低 ${ratioText}）`
    : `WCAG 2.1 ${grade} verified (${modeLabel} · min ${ratioText} contrast)`;
  badge.title = summary;
  badge.setAttribute('aria-label', summary);
}

function buildSnippets() {
  const cliParts = ['npx agent-bubbles apply', page.slug];
  if (mode === 'light') cliParts.push('--mode light');
  if (fxOverride !== 'default') cliParts.push('--typing-fx ' + fxOverride);
  cliParts.push('--dry-run');
  const activeFx = recipe?.typingFx?.effect || 'none';
  return {
    cli: cliParts.join(' '),
    wc: `<agent-bubbles-chat preset="${page.slug}" mode="${mode}" typing-fx="${activeFx}"></agent-bubbles-chat>`,
    ext: recipeHash || '',
  };
}

function syncSnippetDialog() {
  const snippets = buildSnippets();
  const modeLabel = lang === 'zh' ? (mode === 'dark' ? '深色' : '浅色') : (mode === 'dark' ? 'Dark' : 'Light');
  const metaParts = [nameOf(page), modeLabel];
  if (fxOverride !== 'default') metaParts.push(fxOverride === 'none' ? t('fxNone') : t(fxOverride));
  $('snippet-meta').textContent = metaParts.join(' · ');
  $('code-cli').textContent = snippets.cli;
  $('code-wc').textContent = snippets.wc;
  $('code-ext').textContent = snippets.ext || t('snippetHashPending');
  const extBtn = document.querySelector('[data-snippet-copy="ext"]');
  if (extBtn) extBtn.disabled = !snippets.ext;
}

function setSnippetTab(tabId, { focus = false } = {}) {
  if (!['cli', 'wc', 'ext'].includes(tabId)) return;
  activeSnippetTab = tabId;
  for (const tab of $('snippet-tabs').querySelectorAll('[role="tab"]')) {
    const selected = tab.dataset.snippetTab === tabId;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  for (const panel of $('snippet-dialog').querySelectorAll('[role="tabpanel"]')) {
    panel.hidden = panel.dataset.snippetPanel !== tabId;
  }
}

function applyTypingFxOverride(nextValue) {
  const normalized = nextValue === 'default' || FX_ORDER.includes(nextValue) ? nextValue : 'default';
  fxOverride = normalized;
  if (fxSelect) {
    fxSelect.value = fxOverride;
    fxSelect.dataset.fxCustom = String(fxOverride !== 'default');
  }
  if (!baseRecipe) return;
  stopDemo();
  const ticket = ++fxEncodeTicket;
  const ticketGen = generation;
  if (fxOverride === 'default') {
    recipe = baseRecipe;
    recipeHash = baseRecipeHash;
    pendingHashPromise = null;
  } else {
    recipe = {
      ...baseRecipe,
      typingFx: {
        ...baseRecipe.typingFx,
        effect: fxOverride,
        intensity: fxOverride === 'none'
          ? baseRecipe.typingFx.intensity
          : Math.max(baseRecipe.typingFx.intensity || 0, 0.8),
      },
    };
  }
  engine?.applyRecipe({ recipe });
  renderDetails();
  refresh();
  if (fxOverride !== 'default') {
    const task = encodeShareRecipe(recipe).then(result => result.hash, () => null);
    pendingHashPromise = task;
    task.then(hash => {
      if (ticket !== fxEncodeTicket || ticketGen !== generation) return;
      recipeHash = hash;
      pendingHashPromise = null;
      syncLinks();
      syncSnippetDialog();
    });
  }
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
  updateWcagBadge();
  syncLinks();
  syncSnippetDialog();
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
  for (const key of ['themes', 'status', 'model', 'share', 'scene', 'send', 'card', 'market', 'compare', 'split', 'cmdk', 'fx']) {
    const target = $(key);
    if (target) target.setAttribute('aria-label', t(key === 'cmdk' ? 'commands' : key));
  }
  $('quick-use').setAttribute('aria-label', t('quickUse'));
  $('quick-use').title = t('quickUseTitle');
  $('snippet-tabs').setAttribute('aria-label', t('snippetTabs'));
  $('nav-hint').title = t('navHintTitle');
  $('themes').title = t('navHintTitle');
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
  populateFxOptions();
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
    fxOverride = 'default';
    fxEncodeTicket++;
    pendingHashPromise = null;
    baseRecipe = next;
    baseRecipeHash = hash;
    recipe = next;
    recipeHash = hash;
    markCurrent();
    $('title').textContent = nameOf(page);
    document.title = nameOf(page) + ' · Agent Bubbles';
    if (!hash) notice('noRemix');
    populateFxOptions();
    if (engine) engine.applyRecipe({ recipe });
    else engine = createBubbleEngine($('chat'), { recipe });
    showCast();
    model.value = item.previewPersona;
    displayScene();
    engine.mount();
    $('card').disabled = $('install').disabled = $('quick-use').disabled = false;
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
fxSelect.onchange = () => applyTypingFxOverride(fxSelect.value);

$('share').onclick = async () => {
  if (pendingHashPromise) {
    try { await pendingHashPromise; } catch { /* Best effort. */ }
  }
  const url = shareLinkUrl();
  try { await navigator.clipboard.writeText(url); notice('copied'); }
  catch { notice('manual', url); }
};

const snippetDialog = $('snippet-dialog');
function resetSnippetFeedback() {
  clearTimeout(snippetCopyTimer);
  snippetCopyTimer = null;
  $('snippet-status').textContent = '';
  $('snippet-fallback').hidden = true;
  for (const btn of snippetDialog.querySelectorAll('[data-snippet-copy]')) {
    btn.removeAttribute('data-copied');
    btn.textContent = t('copySnippet');
  }
}
$('quick-use').onclick = () => {
  stopDemo();
  resetSnippetFeedback();
  syncSnippetDialog();
  setSnippetTab(activeSnippetTab);
  snippetDialog.showModal();
};
snippetDialog.addEventListener('click', event => {
  if (event.target === snippetDialog) snippetDialog.close();
});
snippetDialog.onclose = () => resetSnippetFeedback();
$('snippet-tabs').addEventListener('click', event => {
  const tab = event.target.closest('[data-snippet-tab]');
  if (!tab) return;
  resetSnippetFeedback();
  setSnippetTab(tab.dataset.snippetTab);
});
$('snippet-tabs').addEventListener('keydown', event => {
  const tabs = [...$('snippet-tabs').querySelectorAll('[role="tab"]')];
  const idx = tabs.indexOf(document.activeElement);
  if (idx < 0) return;
  let next = null;
  if (event.key === 'ArrowRight') next = (idx + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  if (next === null) return;
  event.preventDefault();
  resetSnippetFeedback();
  setSnippetTab(tabs[next].dataset.snippetTab, { focus: true });
});
snippetDialog.addEventListener('click', async event => {
  const btn = event.target.closest('[data-snippet-copy]');
  if (!btn || btn.disabled) return;
  const kind = btn.dataset.snippetCopy;
  if (kind === 'ext' && pendingHashPromise) {
    try { await pendingHashPromise; } catch { /* Best effort. */ }
  }
  const value = buildSnippets()[kind];
  if (!value) return;
  resetSnippetFeedback();
  try {
    await navigator.clipboard.writeText(value);
    btn.dataset.copied = 'true';
    btn.textContent = '✓ ' + t('copiedSnippet');
    $('snippet-status').textContent = t('snippetCopiedStatus');
    snippetCopyTimer = setTimeout(() => {
      btn.removeAttribute('data-copied');
      btn.textContent = t('copySnippet');
    }, 1800);
  } catch {
    const field = $('snippet-fallback');
    field.value = value;
    field.hidden = false;
    field.select();
    $('snippet-status').textContent = t('snippetManualStatus');
  }
});
$('snippet-desktop').onclick = () => {
  snippetDialog.close();
  $('install').click();
};

function isEditableTarget(target) {
  if (!target || target.nodeType !== 1) return false;
  if (target.isContentEditable) return true;
  if (target.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) return true;
  return Boolean(target.closest('input, textarea, select'));
}
function stepTheme(delta) {
  const idx = THEME_PAGES.findIndex(item => item.slug === page.slug);
  if (idx < 0) return;
  const next = THEME_PAGES[(idx + delta + THEME_PAGES.length) % THEME_PAGES.length];
  if (next && next !== page) selectTheme(next, true);
}
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const delta = (event.key === ']' || event.key === 'j') ? 1 : (event.key === '[' || event.key === 'k') ? -1 : 0;
  if (!delta) return;
  if (document.querySelector('dialog[open]')) return;
  if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;
  event.preventDefault();
  stepTheme(delta);
});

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
      id: 'try-action-quick-use',
      group: 'actions',
      icon: 'code',
      title: zh ? '快速使用代码片段 (CLI / Web 组件 / 扩展)' : 'Quick Use Snippets (CLI / Web Component / Extension)',
      subtitle: zh ? '一键复制终端命令、Web Component 标签或扩展实时 #r= 配方' : 'Copy 1-click CLI command, Web Component tag, or Extension #r= recipe',
      keywords: ['quick', 'use', 'snippet', 'cli', 'npx', 'web component', 'extension', 'code', '快速', '代码', '片段', '终端', '扩展', '组件'],
      disabled: $('quick-use').disabled,
      keepFocusAfter: true,
      run: () => $('quick-use').click(),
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
const initFx = initParams.get('fx');
if (initFx && FX_ORDER.includes(initFx)) {
  applyTypingFxOverride(initFx);
}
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

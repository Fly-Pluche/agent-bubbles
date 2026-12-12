import { createBubbleEngine } from '../src/core/engine.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import {
  authorQuery, authorShareUrl, authorSummary, collectionQuery, collectionShareUrl, parseMarketRoute,
} from './market-share.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';

const copy = {
  en: {
    title: 'Theme market', intro: 'Try a conversation, save your favorites or remix a theme in Studio.',
    studio: 'Studio', submit: 'Submit a theme', search: 'Search themes, authors or models',
    saved: 'Saved', either: 'All modes', dark: 'Dark', light: 'Light', mode: 'Preview mode',
    sort: 'Sort themes', curated: 'Recommended', latest: 'Newest', style: 'Style',
    all: 'All themes', space: 'Space', nature: 'Nature', glass: 'Glass', neon: 'Neon',
    cozy: 'Cozy', minimal: 'Minimal', pixel: 'Pixel', typing: 'Typing',
    local: 'Saved themes stay in this browser.', guide: 'Contributor guide ↗',
    remix: 'Remix', try: 'Try theme', save: 'Save', remove: 'Unsave', pending: 'Opening…',
    profile: 'GitHub profile ↗', source: 'Remixed from', remixes: 'Remixes of',
    children: 'Remixes', by: 'Themes by', original: 'Try original ↗',
    clear: 'Clear filters', reset: 'View all themes', count: n => n === 1 ? '1 theme' : n + ' themes',
    empty: 'No matches', hint: 'Try another search or clear your filters.',
    none: 'No saved themes yet', bookmark: 'Use the bookmark beside a theme to keep it here.',
    temporary: 'Browser storage unavailable. Favorites will last until you leave this page.',
    retry: 'This recipe could not be opened. Try again or open its preview.',
    close: 'Close', make: 'Create or remix a theme in Studio and export its JSON.',
    review: 'Remove private model names, URLs, images and local paths. Check your file by importing it again.',
    publish: 'Include the theme name, author, source, license and preview instructions in the GitHub form.',
    privacy: 'Submissions are public. Our maintainers review them before listing. No files are sent when you open the form.',
    form: 'Open GitHub form ↗',
    shareCollection: 'Share collection', shareAuthor: 'Share author',
    browseRemixes: n => 'Browse remixes (' + n + ')', authoredThemes: n => 'Authored (' + n + ')',
    authorStats: (a, r) => (a === 1 ? '1 authored theme' : a + ' authored themes') + (r ? ' · ' + (r === 1 ? '1 remix' : r + ' remixes') : ''),
    authorRemixesMeta: (who, n) => (n === 1 ? '1 remix' : n + ' remixes') + ' based on themes by ' + who,
    sourceMeta: n => n === 1 ? '1 remix in catalog' : n + ' remixes in catalog',
    sharedTitle: 'Shared collection',
    sharedMeta: 'Previewing a shared selection. Your saved themes stay separate.',
    sharedEmpty: 'No valid themes in this link',
    sharedEmptyHint: 'This link is empty or only contains unknown theme IDs. Return to browse all themes.',
    skippedItems: 'Some unknown items in this link were ignored.',
    badFilter: 'Unknown filter in URL was ignored.',
    includedThemes: n => n === 1 ? 'Included theme (1):' : 'Included themes (' + n + '):',
    shareEmpty: 'Bookmark one or more themes first. Only their public catalog IDs go into the link.',
    sharePrivacy: 'Only public theme IDs are included. Opening this link will not change anyone’s bookmarks.',
    copyLink: 'Copy link', previewList: 'Preview list', linkLabel: 'Shareable link',
    copiedCollection: 'Collection link copied.', copiedAuthor: 'Author link copied.',
    manualCopy: 'Copy the link manually.', returnAll: 'View all themes',
  },
  zh: {
    title: '主题市场', intro: '点开对话试玩，收藏喜欢的主题，或在工作台里改出自己的版本。',
    studio: '工作台', submit: '投稿主题', search: '搜索主题、作者或模型',
    saved: '收藏', either: '全部明暗', dark: '深色', light: '浅色', mode: '预览明暗',
    sort: '主题排序', curated: '编辑推荐', latest: '最新收录', style: '主题风格',
    all: '全部主题', space: '星空', nature: '自然', glass: '玻璃', neon: '霓虹',
    cozy: '治愈', minimal: '极简', pixel: '像素', typing: '打字特效',
    local: '收藏只保存在此浏览器中。', guide: '投稿说明 ↗',
    remix: '改同款', try: '试玩主题', save: '收藏', remove: '取消收藏', pending: '打开中…',
    profile: 'GitHub 主页 ↗', source: '改编自', remixes: '改编作品', children: '衍生', by: '作者',
    original: '试玩原作 ↗', clear: '清除筛选', reset: '浏览全部主题', count: n => '共 ' + n + ' 套',
    empty: '没有找到匹配的主题', hint: '换个关键词，或清除当前筛选条件。',
    none: '还没有收藏', bookmark: '点主题旁边的书签，就能在这里找到它。',
    temporary: '浏览器无法保存收藏。离开当前页面后，收藏将失效。',
    retry: '暂时无法打开配方，请重试或先进入试玩页。',
    close: '关闭', make: '在工作台创建或改编一套主题，导出 JSON 配方。',
    review: '移除私有模型名称、链接、图片和本地路径，重新导入文件确认效果。',
    publish: '在 GitHub 表单中写明主题名称、作者、来源、许可和试玩方法。',
    privacy: '投稿将公开展示，由维护者审核后收录。打开表单不会自动上传任何文件。',
    form: '打开 GitHub 投稿表单 ↗',
    shareCollection: '分享合集', shareAuthor: '分享作者合集',
    browseRemixes: n => '浏览衍生 (' + n + ')', authoredThemes: n => '全部作品 (' + n + ')',
    authorStats: (a, r) => '收录 ' + a + ' 套作品' + (r ? ' · ' + r + ' 套衍生' : ''),
    authorRemixesMeta: (who, n) => '基于 ' + who + ' 作品的 ' + n + ' 套衍生改编',
    sourceMeta: n => '目录中共 ' + n + ' 套衍生作品',
    sharedTitle: '分享合集',
    sharedMeta: '正在预览他人分享的主题合集，不会同步或改动你的收藏。',
    sharedEmpty: '该分享合集链接没有有效主题',
    sharedEmptyHint: '链接为空或仅包含未知主题编号，可返回浏览全部公开主题。',
    skippedItems: '已忽略链接中无效的主题编号。',
    badFilter: '已忽略地址中无效的筛选参数。',
    includedThemes: n => '本次将分享以下 ' + n + ' 套主题：',
    shareEmpty: '请先收藏至少一套主题。分享链接只包含公开主题编号，不含个人数据。',
    sharePrivacy: '链接仅包含公开主题编号；对方打开后可单独试玩、改同款或收藏，不会覆盖其原有收藏。',
    copyLink: '复制链接', previewList: '预览合集', linkLabel: '可分享链接',
    copiedCollection: '已复制合集链接。', copiedAuthor: '已复制作者合集链接。',
    manualCopy: '无法自动复制，请手动复制链接。', returnAll: '返回全部主题',
  },
};

// These are sample messages, never pulled from the visitor’s own conversation.
const samples = {
  starship: ['Ready for launch?', 'Next stop, the stars.', '准备起航了吗？', '下一站，星辰大海。'],
  'whale-fall': ['How deep are we?', 'Deep enough to hear the whales.', '我们潜到哪儿了？', '听，鲸群正在远处唱歌。'],
  'tokyo-rain': ['Is Tokyo still awake?', 'Neon lights are dancing in the rain.', '东京睡了吗？', '雨还在下，霓虹还在闪。'],
  'kyoto-autumn': ['What color is Kyoto?', 'Maple red, edged with gold.', '京都是什么颜色？', '一抹枫红，镶着秋日的金边。'],
  'firefly-forest': ['Where’s the trail?', 'Follow the fireflies.', '小路在哪儿？', '跟着萤火虫走吧。'],
  'liquid-glass': ['Can we let the light in?', 'A little glass, a softer glow.', '能再透亮些吗？', '让光穿过玻璃，柔和一点。'],
  starlight: ['Find me a planet.', 'Look for the violet rings.', '帮我找一颗行星。', '看，那颗带着紫色星环。'],
  sakura: ['When will it bloom?', 'With the first keystroke.', '什么时候开花？', '敲下第一个字的时候。'],
  frost: ['How cold is it?', 'Cold enough to frost the corners.', '外面有多冷？', '看，连边角都结霜了。'],
  'qq-chibi': ['Are you there?', 'I’m right above the message box!', '你在哪儿？', '我就在输入框上面呀！'],
  'paper-journal': ['Save a little note.', 'Filed between the pages.', '记一件小事吧。', '已夹在今天的手账里。'],
  'cyber-frosted-snow': ['Snow in the city?', 'A flurry of blue and neon.', '城里下雪了？', '漫天飞雪，映着蓝色霓虹。'],
  'sakura-glass-caret': ['Make spring last.', 'One petal at a time.', '把春天留下吧。', '一片一片，落在字里行间。'],
  focus: ['Time to focus.', 'Only the words you need.', '安静一会儿吧。', '好，只留下重要的文字。'],
  'retro-arcade-pop': ['One more round?', 'Player two is ready.', '再来一局吗？', '二号玩家已就位。'],
};
const $ = id => document.getElementById('market-' + id);
const keys = { lang: 'agent-bubbles.studio.lang', mode: 'agent-bubbles.market.appearance', saved: 'agent-bubbles.market.saved' };
function read(key) {
  try { return localStorage.getItem(keys[key]); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(keys[key], value); return true; } catch { return false; }
}
const pages = new Map(THEME_PAGES.map(page => [page.slug, page]));
let lang = read('lang') || (navigator.language.startsWith('zh') ? 'zh' : 'en');
if (lang !== 'zh') lang = 'en';
let mode = read('mode') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
let saved = new Set();
try {
  const ids = JSON.parse(read('saved'));
  if (Array.isArray(ids)) saved = new Set(ids.filter(id => pages.has(id)));
} catch { /* A broken preference should not hide the gallery. */ }
let tag = '', savedOnly = false;
const t = key => copy[lang][key];
const name = page => lang === 'zh' ? page.titleZh : page.title;
const previewUrl = page => '../themes/' + page.slug + '/';
const facetUrl = (key, value) => '?' + new URLSearchParams({ [key]: value });
const shareOptions = () => ({
  currentUrl: location.href,
  shareBase: document.querySelector('meta[name=ab-share-base]')?.content || '',
});
function handleRouteLink(event, href, before) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  before?.();
  navigate(href);
}
async function copyText(text) {
  if (!navigator.clipboard?.writeText) return false;
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

// Only the visible cards own a live engine. Ignore late fetches for cards
// that have gone offscreen or been replaced by a filter change.
const recipes = new Map();
function load(page) {
  if (!recipes.has(page.slug)) recipes.set(page.slug, loadThemePage(page).catch(error => {
    recipes.delete(page.slug);
    throw error;
  }));
  return recipes.get(page.slug);
}
const active = new Map();
function unmount(root) {
  active.get(root)?.engine?.destroy();
  active.delete(root);
}
async function mount(root) {
  if (active.has(root) || !root.isConnected) return;
  const page = pages.get(root.closest('article').dataset.marketTheme);
  const entry = {};
  active.set(root, entry);
  try {
    const recipe = await load(page);
    if (active.get(root) !== entry) return;
    entry.engine = createBubbleEngine(root, { recipe, observe: false });
    entry.engine.refresh({ mode: page.previewMode, persona: page.previewPersona }).mount();
    root.style.removeProperty('background-image');
  } catch {
    if (active.get(root) !== entry) return;
    unmount(root);
    root.style.backgroundImage = 'url("../playground/covers/' + page.slug + '.png")';
    root.style.backgroundSize = 'cover';
    root.style.backgroundPosition = 'center';
  }
}
const observer = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) mount(target);
    else unmount(target);
  }
}, { rootMargin: '80px' });

function mark(button, page) {
  const on = saved.has(page.slug);
  button.setAttribute('aria-pressed', String(on));
  button.setAttribute('aria-label', (on ? t('remove') : t('save')) + ' · ' + name(page));
}
function toggle(button, page) {
  if (saved.has(page.slug)) saved.delete(page.slug);
  else saved.add(page.slug);
  const ok = write('saved', JSON.stringify([...saved]));
  $('total').textContent = saved.size;
  if (savedOnly) {
    const index = [...$('grid').querySelectorAll('.bookmark')].indexOf(button);
    render();
    const buttons = $('grid').querySelectorAll('.bookmark');
    (buttons[Math.min(index, buttons.length - 1)] ?? $('saved')).focus();
  } else mark(button, page);
  $('notice').textContent = ok ? '' : t('temporary');
}
async function remix(button, page) {
  button.disabled = true;
  button.textContent = t('pending');
  try {
    const { hash } = await encodeShareRecipe(await load(page));
    if (!button.isConnected) return;
    const url = new URL('../', location.href);
    url.searchParams.set('abPreview', page.previewMode + '.' + page.previewPersona);
    url.searchParams.set('abSource', page.slug);
    url.hash = hash;
    location.assign(url);
  } catch {
    $('notice').textContent = t('retry');
  } finally {
    button.textContent = t('remix');
    button.disabled = false;
  }
}

function card(page) {
  const row = $('item').content.firstElementChild.cloneNode(true);
  row.dataset.marketTheme = page.slug;
  const preview = row.querySelector('.preview');
  preview.href = previewUrl(page);
  preview.setAttribute('aria-label', t('try') + ' · ' + name(page));
  preview.querySelector('.action span').textContent = t('try');
  const root = preview.querySelector('.sample');
  root.dataset.mode = page.previewMode;
  const sample = samples[page.slug] || ['What’s new?', 'Try this look in your chat.', '换个风格？', '试试这套聊天气泡。'];
  root.querySelector('[data-ab-role=user]').textContent = sample[lang === 'zh' ? 2 : 0];
  root.querySelector('[data-ab-role=assistant] span').textContent = sample[lang === 'zh' ? 3 : 1];
  const title = row.querySelector('h2 a');
  title.href = preview.href;
  title.textContent = name(page);
  const author = row.querySelector('.creator');
  author.href = authorQuery(page.author);
  author.textContent = page.author;
  author.onclick = event => handleRouteLink(event, author.getAttribute('href'));
  if ($('sort').value === 'latest') {
    const date = document.createElement('time');
    date.dateTime = page.published;
    date.textContent = page.published;
    author.after(' · ', date);
  }
  const bookmark = row.querySelector('.bookmark');
  mark(bookmark, page);
  bookmark.onclick = () => toggle(bookmark, page);
  const edit = row.querySelector('.remix');
  edit.dataset.remix = page.slug;
  edit.textContent = t('remix');
  edit.setAttribute('aria-label', t('remix') + ' · ' + name(page));
  edit.onclick = () => remix(edit, page);
  const parent = pages.get(page.sourceSlug);
  const children = THEME_PAGES.filter(item => item.sourceSlug === page.slug);
  const origin = row.querySelector('.origin');
  if (parent) {
    const link = document.createElement('a');
    link.href = previewUrl(parent);
    link.textContent = t('source') + ' ' + name(parent);
    origin.append(link);
  }
  if (children.length) {
    const link = document.createElement('a');
    link.href = facetUrl('source', page.slug);
    link.textContent = t('children') + ' (' + children.length + ')';
    link.onclick = event => handleRouteLink(event, link.getAttribute('href'));
    origin.append(link);
  }
  observer.observe(root);
  return row;
}

let route = parseMarketRoute(location.search, THEME_PAGES);
const hideCopyBar = () => { $('copy-bar').hidden = true; $('copy-url').value = ''; };
function resetLocalFilters() {
  tag = ''; savedOnly = false;
  $('search').value = $('mode').value = '';
  $('sort').value = 'curated';
}
function syncRoute(reset = true) {
  route = parseMarketRoute(location.search, THEME_PAGES);
  if (reset) resetLocalFilters();
  hideCopyBar();
  showContext();
  render();
}
function navigate(url) { history.pushState(null, '', url); syncRoute(true); }

function showContext() {
  const [box, avatar, meta, anchor, remixes, shareAuthor] = ['context', 'avatar', 'meta', 'origin', 'remixes', 'share-author'].map($);
  avatar.hidden = meta.hidden = anchor.hidden = remixes.hidden = shareAuthor.hidden = true;
  box.removeAttribute('data-kind');
  if (route.kind === 'all') {
    box.hidden = true;
    document.title = t('title') + ' · Agent Bubbles';
    return;
  }
  box.hidden = false;
  box.dataset.kind = route.kind;
  $('clear').textContent = t('returnAll');
  meta.hidden = false;
  if (route.kind === 'author') {
    const info = authorSummary(route.author, THEME_PAGES);
    avatar.textContent = [...info.author][0]?.toUpperCase() || '?';
    avatar.hidden = false;
    $('facet').textContent = info.author;
    meta.textContent = route.remixes
      ? t('authorRemixesMeta')(info.author, info.remixes.length)
      : t('authorStats')(info.authored.length, info.remixes.length);
    if (info.profileUrl) { anchor.href = info.profileUrl; anchor.textContent = t('profile'); anchor.hidden = false; }
    if (info.remixes.length || route.remixes) {
      remixes.href = authorQuery(info.author, !route.remixes);
      remixes.textContent = route.remixes ? t('authoredThemes')(info.authored.length) : t('browseRemixes')(info.remixes.length);
      remixes.hidden = false;
    }
    shareAuthor.textContent = t('shareAuthor');
    shareAuthor.hidden = false;
    document.title = info.author + ' · ' + t('title') + ' · Agent Bubbles';
  } else if (route.kind === 'source') {
    const count = THEME_PAGES.filter(item => item.sourceSlug === route.source.slug).length;
    $('facet').textContent = t('remixes') + ' · ' + name(route.source);
    meta.textContent = t('sourceMeta')(count);
    anchor.href = previewUrl(route.source);
    anchor.textContent = t('original');
    anchor.hidden = false;
    document.title = name(route.source) + ' · ' + t('title') + ' · Agent Bubbles';
  } else {
    $('facet').textContent = route.invalid ? t('sharedTitle') : t('sharedTitle') + ' · ' + t('count')(route.slugs.length);
    meta.textContent = t(route.invalid ? 'sharedEmpty' : 'sharedMeta');
    document.title = t('sharedTitle') + ' · ' + t('title') + ' · Agent Bubbles';
  }
}

function renderShareDialog() {
  const validSlugs = new Set(pages.keys());
  const list = [...saved].filter(slug => validSlugs.has(slug));
  const hasItems = list.length > 0;
  $('share-empty').hidden = hasItems;
  $('share-body').hidden = !hasItems;
  $('share-status').textContent = '';
  if (!hasItems) {
    $('share-empty-text').textContent = t('shareEmpty');
    return;
  }
  $('share-label').textContent = t('includedThemes')(list.length);
  $('share-list').replaceChildren(...list.map(slug => {
    const item = document.createElement('li');
    item.textContent = name(pages.get(slug));
    return item;
  }));
  $('share-url').value = collectionShareUrl(list, validSlugs, shareOptions());
  $('open-collection').href = collectionQuery(list, validSlugs);
}

function matches(page) {
  if (route.kind === 'collection') {
    if (!route.slugSet.has(page.slug)) return false;
  } else if (route.kind === 'author') {
    if (route.remixes) {
      if (!page.sourceSlug || pages.get(page.sourceSlug)?.author !== route.author) return false;
    } else if (page.author !== route.author) return false;
  } else if (route.kind === 'source' && page.sourceSlug !== route.source.slug) {
    return false;
  }
  if (savedOnly && !saved.has(page.slug)) return false;
  if (tag && !page.tags.includes(tag)) return false;
  if ($('mode').value && $('mode').value !== page.previewMode) return false;
  const query = $('search').value.trim().toLowerCase();
  const text = [page.title, page.titleZh, page.id, page.slug, page.author, page.previewPersona, page.host,
    page.description, ...page.tags.flatMap(value => [value, copy.en[value], copy.zh[value]])].join(' ').toLowerCase();
  return query.split(/\s+/).every(word => text.includes(word));
}

function render() {
  const items = THEME_PAGES.filter(matches);
  if ($('sort').value === 'latest') items.sort((a, b) => b.published.localeCompare(a.published));
  observer.disconnect();
  for (const root of active.keys()) unmount(root);
  $('notice').textContent = route.kind === 'collection' && !route.invalid && route.dropped > 0
    ? t('skippedItems')
    : route.badParam ? t('badFilter') : '';
  $('grid').replaceChildren(...items.map(card));
  $('saved').setAttribute('aria-pressed', String(savedOnly));
  $('total').textContent = saved.size;
  $('count').textContent = t('count')(items.length);
  for (const button of $('style').children) button.setAttribute('aria-pressed', String(tag === button.dataset.tag));
  $('empty').hidden = items.length !== 0;
  const invalidList = route.kind === 'collection' && route.invalid;
  const noneSaved = !invalidList && savedOnly && saved.size === 0;
  $('empty').querySelector('h2').textContent = t(invalidList ? 'sharedEmpty' : noneSaved ? 'none' : 'empty');
  $('empty').querySelector('p').textContent = t(invalidList ? 'sharedEmptyHint' : noneSaved ? 'bookmark' : 'hint');
}

function translate() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
  for (const item of document.querySelectorAll('[data-label]')) item.textContent = t(item.dataset.label);
  $('language').textContent = lang === 'zh' ? 'EN' : '中文';
  $('language').lang = lang === 'zh' ? 'en' : 'zh';
  $('search').placeholder = t('search');
  for (const id of ['search', 'style', 'sort', 'mode']) $(id).setAttribute('aria-label', t(id));
  $('share-url').setAttribute('aria-label', t('linkLabel'));
  $('copy-url').setAttribute('aria-label', t('linkLabel'));
  document.documentElement.dataset.mode = mode;
  $('appearance').setAttribute('aria-label', t(mode === 'dark' ? 'light' : 'dark'));
  $('style').replaceChildren(...['', ...new Set(THEME_PAGES.flatMap(page => page.tags))].map(value => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tag = value;
    button.textContent = t(value || 'all');
    button.onclick = () => { tag = value; render(); };
    return button;
  }));
  showContext();
  if ($('share-dialog').open) renderShareDialog();
  render();
}
$('language').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; write('lang', lang); translate(); };
$('appearance').onclick = () => {
  mode = mode === 'dark' ? 'light' : 'dark';
  write('mode', mode);
  document.documentElement.dataset.mode = mode;
  $('appearance').setAttribute('aria-label', t(mode === 'dark' ? 'light' : 'dark'));
};
$('submit').onclick = () => $('dialog').showModal();
$('share').onclick = () => { renderShareDialog(); $('share-dialog').showModal(); };
$('copy-collection').onclick = async () => {
  const field = $('share-url');
  if (!field.value) return;
  if (await copyText(field.value)) { $('share-status').textContent = t('copiedCollection'); return; }
  field.focus(); field.select();
  $('share-status').textContent = t('manualCopy');
};
$('open-collection').onclick = event => handleRouteLink(event, $('open-collection').getAttribute('href'), () => $('share-dialog').close());
$('remixes').onclick = event => handleRouteLink(event, $('remixes').getAttribute('href'));
$('share-author').onclick = async () => {
  if (route.kind !== 'author') return;
  const url = authorShareUrl(route.author, THEME_PAGES, shareOptions());
  if (!url) return;
  if (await copyText(url)) { hideCopyBar(); $('notice').textContent = t('copiedAuthor'); return; }
  $('copy-url').value = url; $('copy-bar').hidden = false;
  $('notice').textContent = t('manualCopy');
  $('copy-url').focus(); $('copy-url').select();
};
$('copy-close').onclick = () => { hideCopyBar(); $('share-author').focus(); };
$('share-url').onclick = $('copy-url').onclick = event => event.currentTarget.select();
$('search').oninput = render;
$('sort').onchange = $('mode').onchange = render;
$('saved').onclick = () => { savedOnly = !savedOnly; render(); };
$('reset').onclick = $('clear').onclick = () => {
  if (route.kind !== 'all' || location.search) { navigate('./'); return; }
  resetLocalFilters();
  render();
  $('search').focus();
};
window.addEventListener('popstate', () => syncRoute(true));
translate();

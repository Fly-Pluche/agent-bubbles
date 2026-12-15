import { createBubbleEngine } from '../src/core/engine.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import {
  authorQuery, authorShareUrl, authorSummary, collectionQuery, collectionShareUrl, parseMarketRoute,
} from './market-share.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';
import { swatchColors } from './swatches.mjs';
import { mountCommandPalette } from './command-palette.mjs';
import { mountMarketCompare } from './market-compare.mjs';

const CLASSIC_COUNT = THEME_PAGES.filter(page => page.classic).length;

const copy = {
  en: {
    title: 'Theme market', intro: 'Try a conversation, save your favorites or remix a theme in Studio.',
    studio: 'Studio', commands: 'Commands', submit: 'Submit a theme', search: 'Search themes, authors or models',
    saved: 'Saved', either: 'All modes', dark: 'Dark', light: 'Light', mode: 'Preview mode',
    sort: 'Sort themes', curated: 'Recommended', latest: 'Newest', contrast: 'Highest Contrast (WCAG)', alpha: 'A → Z', style: 'Style',
    copyCli: 'Copy CLI', copiedCli: 'Copied!',
    copyCliAria: (title, cmd) => 'Copy preview CLI command for ' + title + ': ' + cmd,
    copiedCliStatus: (title, cmd) => 'Copied preview CLI command for ' + title + ': ' + cmd + ' — remove --dry-run or add --target codex|dsh to apply to desktop chat, or open Studio Export Colors for editor/terminal sync.',
    manualCopyCli: 'Copy the CLI command manually.',
    wcagLoading: 'Computing WCAG 2.1 contrast',
    wcagUnavailable: 'WCAG 2.1 contrast unavailable',
    wcagLow: ratio => 'Low · ' + ratio + ':1',
    wcagTitle: (grade, ratio, m, role) => 'WCAG 2.1 ' + grade + ' · ' + ratio + ':1 min contrast in ' + m + ' mode (' + role + ')',
    all: 'All themes', classics: 'Classics', classicBadge: 'Classic',
    classicsBannerTitle: 'Developer Classics',
    classicsBannerDesc: `${CLASSIC_COUNT} iconic developer color schemes crafted for AI chat with bespoke cover art and WCAG AA/AAA contrast.`,
    space: 'Space', nature: 'Nature', glass: 'Glass', neon: 'Neon',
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
    studio: '工作台', commands: '命令面板', submit: '投稿主题', search: '搜索主题、作者或模型',
    saved: '收藏', either: '全部明暗', dark: '深色', light: '浅色', mode: '预览明暗',
    sort: '主题排序', curated: '编辑推荐', latest: '最新收录', contrast: '最高对比度 (WCAG)', alpha: '名称 A → Z', style: '主题风格',
    copyCli: '复制 CLI', copiedCli: '已复制',
    copyCliAria: (title, cmd) => '复制 ' + title + ' 的预览 CLI 命令：' + cmd,
    copiedCliStatus: (title, cmd) => '已复制 ' + title + ' 的预览 CLI 命令：' + cmd + '（去掉 --dry-run 或加 --target codex|dsh 应用到桌面端对话，编辑器/终端配色同步请打开工作台「导出配色」）。',
    manualCopyCli: '无法自动复制，请手动复制 CLI 命令。',
    wcagLoading: '正在计算 WCAG 2.1 对比度',
    wcagUnavailable: '暂时无法计算 WCAG 2.1 对比度',
    wcagLow: ratio => '偏低 · ' + ratio + ':1',
    wcagTitle: (grade, ratio, m, role) => 'WCAG 2.1 ' + grade + ' · ' + (m === 'dark' ? '深色' : '浅色') + '模式最低对比度 ' + ratio + ':1（' + role + '）',
    all: '全部主题', classics: '经典配色', classicBadge: '经典',
    classicsBannerTitle: '开发者经典配色合集',
    classicsBannerDesc: `${CLASSIC_COUNT} 套源自经典编辑器与终端的标志性配色，配备定制矢量封面并通过 WCAG AA/AAA 对比度校验。`,
    space: '星空', nature: '自然', glass: '玻璃', neon: '霓虹',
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
  'harness-focus': ['Run full suite and flag blockers.', '581 checks passed · zero regressions.', '跑一下全量测试并标注阻塞项。', '581 项全部通过 · 零回归，可合并。'],
  starship: ['Ready for launch?', 'Next stop, the stars.', '准备起航了吗？', '下一站，星辰大海。'],
  'whale-fall': ['How deep are we?', 'Deep enough to hear the whales.', '我们潜到哪儿了？', '听，鲸群正在远处唱歌。'],
  'tokyo-rain': ['Is Tokyo still awake?', 'Neon lights are dancing in the rain.', '东京睡了吗？', '雨还在下，霓虹还在闪。'],
  'kyoto-autumn': ['What color is Kyoto?', 'Maple red, edged with gold.', '京都是什么颜色？', '一抹枫红，镶着秋日的金边。'],
  'firefly-forest': ['Where’s the trail?', 'Follow the fireflies.', '小路在哪儿？', '跟着萤火虫走吧。'],
  'liquid-glass': ['Can we let the light in?', 'A little glass, a softer glow.', '能再透亮些吗？', '让光穿过玻璃，柔和一点。'],
  'catppuccin-mocha': ['Espresso or matcha?', 'Velvety Mocha with soft mauve stars.', '来杯摩卡吗？', '天鹅绒摩卡，佐一缕淡紫星光。'],
  'tokyo-night-storm': ['Storm rolling in?', 'Indigo rims, night rain, and cyan pulse.', '风暴要来了吗？', '东京夜蓝微光，细雨轻落。'],
  'rose-pine-moon': ['Dusk already?', 'Muted iris, rose petals, and warm gold.', '暮色降临了吗？', '鸢尾紫、玫瑰粉与柔金月光。'],
  'nord-aurora': ['Clear Arctic sky?', 'Polar frost slate lit by northern lights.', '今晚有极光吗？', '极地石板灰映出北欧极光。'],
  'gruvbox-warm': ['Write on warm paper?', 'Retro amber tones on a quiet dot grid.', '换一张暖纸吗？', '复古琥珀暖棕，落在静谧点阵上。'],
  'dracula-prism': ['Refract the night?', 'Orchid glass with crisp prism keystrokes.', '折射今夜的光吗？', '德古拉紫罗兰玻璃与棱镜键入。'],
  'one-dark-pro': ['Shipping a late commit?', 'Obsidian slate with sky-blue aurora trails.', '深夜提交代码吗？', '黑曜石板底色，伴随天蓝极光丝带。'],
  'solarized-dusk': ['Calibrated for dusk?', 'Deep petrol slate and warm solarized balance.', '校准暮色对比度？', '精密深海蓝绿，日夜皆宜的视觉平衡。'],
  'monokai-pro': ['Ready for a sprint?', 'Warm charcoal lit by gold and matrix glyphs.', '准备好冲刺了吗？', '暖炭灰剧场，明金高光与矩阵字符。'],
  'everforest-moss': ['Rest your eyes?', 'Soft moss green with quiet forest fireflies.', '让眼睛歇会儿吧？', '护眼常青苔绿，林间萤火轻舞。'],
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
const VALID_TAGS = new Set([
  ...(CLASSIC_COUNT ? ['classics'] : []),
  ...THEME_PAGES.flatMap(page => page.tags),
]);
const VALID_SORTS = new Set(['curated', 'latest', 'contrast', 'alpha']);
const VALID_MODES = new Set(['dark', 'light']);
const MANAGED_FILTER_KEYS = new Set(['q', 'cat', 'sort', 'mode']);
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
const activePreviewMode = () => {
  const filterMode = $('mode')?.value;
  if (filterMode === 'dark' || filterMode === 'light') return filterMode;
  return mode === 'light' ? 'light' : 'dark';
};
const cliCommandFor = page => 'npx agent-bubbles apply ' + page.slug + (activePreviewMode() === 'light' ? ' --mode light' : '') + ' --dry-run';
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
const contrastCache = new Map();
const contrastPending = new Map();
const contrastFailed = new Set();
function summarizeContrastAudit(audit) {
  const weakest = audit.checks.reduce(
    (lowest, check) => (!lowest || check.ratio < lowest.ratio ? check : lowest),
    null,
  );
  const badgeGrade = audit.ok ? (audit.grade === 'AAA' ? 'AAA' : 'AA') : 'low';
  return {
    ok: audit.ok,
    grade: audit.grade,
    badgeGrade,
    minRatio: audit.minRatio,
    ratioText: audit.minRatio.toFixed(1),
    weakestRole: weakest?.role || 'user',
  };
}
function ensureContrast(page) {
  if (contrastCache.has(page.slug)) return Promise.resolve(contrastCache.get(page.slug));
  if (!contrastPending.has(page.slug)) {
    const task = load(page)
      .then(recipe => {
        const entry = {
          dark: summarizeContrastAudit(auditRecipeContrast(recipe, { mode: 'dark' })),
          light: summarizeContrastAudit(auditRecipeContrast(recipe, { mode: 'light' })),
        };
        contrastFailed.delete(page.slug);
        contrastCache.set(page.slug, entry);
        return entry;
      })
      .catch(() => {
        contrastFailed.add(page.slug);
        return null;
      })
      .finally(() => {
        contrastPending.delete(page.slug);
      });
    contrastPending.set(page.slug, task);
  }
  return contrastPending.get(page.slug);
}
function applyWcagPill(pill, page, entry, failed = false) {
  if (!pill) return;
  const activeMode = activePreviewMode();
  const labelEl = pill.querySelector('.wcag-label');
  pill.dataset.wcagPill = page.slug;
  pill.dataset.mode = activeMode;
  if (!entry) {
    pill.dataset.state = failed ? 'unavailable' : 'loading';
    delete pill.dataset.grade;
    delete pill.dataset.wcagGrade;
    delete pill.dataset.ratio;
    delete pill.dataset.minRatio;
    if (labelEl) labelEl.textContent = failed ? 'WCAG —' : 'WCAG …';
    pill.removeAttribute('title');
    pill.setAttribute('aria-label', t(failed ? 'wcagUnavailable' : 'wcagLoading'));
    return;
  }
  const info = entry[activeMode] || entry.dark;
  pill.dataset.state = 'ready';
  pill.dataset.grade = info.badgeGrade;
  pill.dataset.wcagGrade = info.grade;
  pill.dataset.ratio = info.ratioText;
  pill.dataset.minRatio = String(info.minRatio);
  const text = info.ok ? `${info.badgeGrade} · ${info.ratioText}:1` : t('wcagLow')(info.ratioText);
  if (labelEl) labelEl.textContent = text;
  const tooltip = t('wcagTitle')(info.badgeGrade, info.ratioText, activeMode, info.weakestRole);
  pill.title = tooltip;
  pill.setAttribute('aria-label', tooltip);
}
const cliResetTimers = new WeakMap();
let copyBarOpener = null;
function syncCopyCliButton(button, page, copied = false) {
  if (!button || !page) return;
  const cmd = cliCommandFor(page);
  button.dataset.copyCli = page.slug;
  button.dataset.cliCommand = cmd;
  button.dataset.copied = copied ? 'true' : 'false';
  button.title = cmd;
  button.setAttribute('aria-label', t('copyCliAria')(name(page), cmd));
  const labelEl = button.querySelector('.copy-cli-label');
  if (labelEl) labelEl.textContent = t(copied ? 'copiedCli' : 'copyCli');
}
async function copyCliForCard(button, page) {
  const cmd = cliCommandFor(page);
  const srStatus = $('sr-status');
  if (await copyText(cmd)) {
    hideCopyBar();
    const prevTimer = cliResetTimers.get(button);
    if (prevTimer) clearTimeout(prevTimer);
    syncCopyCliButton(button, page, true);
    if (srStatus) srStatus.textContent = t('copiedCliStatus')(name(page), cmd);
    const timer = setTimeout(() => {
      cliResetTimers.delete(button);
      if (button.isConnected) syncCopyCliButton(button, page, false);
    }, 1800);
    cliResetTimers.set(button, timer);
    return;
  }
  copyBarOpener = button;
  $('copy-url').value = cmd;
  $('copy-bar').hidden = false;
  $('notice').textContent = t('manualCopyCli');
  if (srStatus) srStatus.textContent = t('manualCopyCli');
  $('copy-url').focus();
  $('copy-url').select();
}
function refreshActiveModeUi() {
  if ($('sort').value === 'contrast' && !$('mode').value) {
    render();
    return;
  }
  for (const row of $('grid').children) {
    const page = pages.get(row.dataset.marketTheme);
    if (!page) continue;
    applyWcagPill(row.querySelector('.wcag-pill'), page, contrastCache.get(page.slug), contrastFailed.has(page.slug));
    const cliBtn = row.querySelector('.copy-cli-btn');
    if (cliBtn) {
      const prevTimer = cliResetTimers.get(cliBtn);
      if (prevTimer) {
        clearTimeout(prevTimer);
        cliResetTimers.delete(cliBtn);
      }
      syncCopyCliButton(cliBtn, page, false);
    }
  }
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
    root.style.backgroundImage = 'url("../' + (page.cover || ('playground/covers/' + page.slug + '.png')) + '")';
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
  const coverArt = preview.querySelector('.cover-art');
  if (page.cover?.endsWith('.svg')) {
    coverArt.src = '../' + page.cover;
    coverArt.hidden = false;
    root.dataset.hasCover = 'true';
  }
  const sample = samples[page.slug] || ['What’s new?', 'Try this look in your chat.', '换个风格？', '试试这套聊天气泡。'];
  root.querySelector('[data-ab-role=user]').textContent = sample[lang === 'zh' ? 2 : 0];
  root.querySelector('[data-ab-role=assistant] span').textContent = sample[lang === 'zh' ? 3 : 1];
  const title = row.querySelector('h2 a');
  title.href = preview.href;
  title.textContent = name(page);
  const classicBadge = row.querySelector('.classic-badge');
  if (page.classic && classicBadge) {
    classicBadge.textContent = t('classicBadge');
    classicBadge.hidden = false;
  }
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
  const wcagPill = row.querySelector('.wcag-pill');
  applyWcagPill(wcagPill, page, contrastCache.get(page.slug), contrastFailed.has(page.slug));
  const bookmark = row.querySelector('.bookmark');
  mark(bookmark, page);
  bookmark.onclick = () => toggle(bookmark, page);
  const copyCliBtn = row.querySelector('.copy-cli-btn');
  if (copyCliBtn) {
    syncCopyCliButton(copyCliBtn, page, false);
    copyCliBtn.onclick = () => copyCliForCard(copyCliBtn, page);
  }
  const compareBtn = row.querySelector('[data-compare-toggle]');
  if (compareBtn) {
    compareArena?.syncCardToggle(compareBtn, page);
    compareBtn.onclick = () => compareArena?.toggleSlug(page.slug);
  }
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
let renderToken = 0;
const hideCopyBar = () => { $('copy-bar').hidden = true; $('copy-url').value = ''; };
function resetLocalFilters() {
  tag = ''; savedOnly = false;
  $('search').value = $('mode').value = '';
  $('sort').value = 'curated';
}
function applyFilterParamsFromUrl(search) {
  const params = new URLSearchParams(search);
  const rawQ = params.get('q');
  $('search').value = rawQ ? rawQ.slice(0, 100) : '';
  const rawCat = (params.get('cat') || '').trim().toLowerCase();
  tag = VALID_TAGS.has(rawCat) ? rawCat : '';
  const rawSort = (params.get('sort') || '').trim().toLowerCase();
  $('sort').value = VALID_SORTS.has(rawSort) ? rawSort : 'curated';
  const rawMode = (params.get('mode') || '').trim().toLowerCase();
  $('mode').value = VALID_MODES.has(rawMode) ? rawMode : '';
}
function buildFilteredSearch(currentSearch) {
  const kept = [];
  const raw = currentSearch.startsWith('?') ? currentSearch.slice(1) : currentSearch;
  if (raw) {
    for (const pair of raw.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      const rawKey = eq === -1 ? pair : pair.slice(0, eq);
      let key;
      try {
        key = decodeURIComponent(rawKey.replaceAll('+', ' '));
      } catch {
        key = rawKey;
      }
      if (!MANAGED_FILTER_KEYS.has(key)) kept.push(pair);
    }
  }
  const q = $('search').value.trim();
  const sortVal = $('sort').value;
  const modeVal = $('mode').value;
  if (q) kept.push('q=' + encodeURIComponent(q));
  if (tag) kept.push('cat=' + encodeURIComponent(tag));
  if (sortVal && sortVal !== 'curated') kept.push('sort=' + encodeURIComponent(sortVal));
  if (modeVal) kept.push('mode=' + encodeURIComponent(modeVal));
  return kept.length ? '?' + kept.join('&') : '';
}
function syncFilterUrl() {
  const nextSearch = buildFilteredSearch(location.search);
  if (nextSearch === location.search) return;
  const nextUrl = location.pathname + nextSearch + location.hash;
  history.replaceState(history.state, '', nextUrl);
}
function syncRoute(reset = true) {
  route = parseMarketRoute(location.search, THEME_PAGES);
  if (reset) {
    resetLocalFilters();
    applyFilterParamsFromUrl(location.search);
  }
  hideCopyBar();
  showContext();
  render();
  compareArena?.applyUrlSearch(location.search);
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
  if (tag === 'classics') {
    if (!page.classic && page.collection !== 'classics') return false;
  } else if (tag && !page.tags.includes(tag)) return false;
  if ($('mode').value && $('mode').value !== page.previewMode) return false;
  const query = $('search').value.trim().toLowerCase();
  const classicTerms = page.classic ? ['classics', 'classic', 'developer', '经典', '经典配色'] : [];
  const text = [page.title, page.titleZh, page.id, page.slug, page.author, page.previewPersona, page.host,
    page.description, page.descriptionZh, page.mood, page.moodZh, ...classicTerms,
    ...page.tags.flatMap(value => [value, copy.en[value], copy.zh[value]])].join(' ').toLowerCase();
  return query.split(/\s+/).every(word => text.includes(word));
}

function sortItems(items) {
  const sortMode = $('sort').value;
  const locale = lang === 'zh' ? 'zh-CN' : 'en';
  if (sortMode === 'latest') {
    items.sort((a, b) => b.published.localeCompare(a.published));
  } else if (sortMode === 'alpha') {
    items.sort((a, b) => name(a).localeCompare(name(b), locale, { sensitivity: 'base' }) || a.slug.localeCompare(b.slug));
  } else if (sortMode === 'contrast') {
    const activeMode = activePreviewMode();
    items.sort((a, b) => {
      const ra = contrastCache.get(a.slug)?.[activeMode]?.minRatio ?? -1;
      const rb = contrastCache.get(b.slug)?.[activeMode]?.minRatio ?? -1;
      if (rb !== ra) return rb - ra;
      return name(a).localeCompare(name(b), locale, { sensitivity: 'base' }) || a.slug.localeCompare(b.slug);
    });
  }
}

async function hydrateContrasts(items, token, shouldResort) {
  const missing = items.filter(page => !contrastCache.has(page.slug));
  if (!missing.length) {
    $('grid').dataset.sortState = 'ready';
    return;
  }
  const concurrency = 6;
  let cursor = 0;
  let resolvedCount = 0;
  async function worker() {
    while (cursor < missing.length) {
      if (token !== renderToken) return;
      const page = missing[cursor++];
      const entry = await ensureContrast(page);
      if (token !== renderToken) return;
      if (entry) resolvedCount++;
      const pill = $('grid').querySelector(`.wcag-pill[data-wcag-pill="${page.slug}"]`);
      if (pill) applyWcagPill(pill, page, entry, !entry);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, missing.length) }, worker));
  if (token !== renderToken) return;
  if (shouldResort && $('sort').value === 'contrast' && resolvedCount > 0) {
    render({ hydrate: false });
    return;
  }
  $('grid').dataset.sortState = 'ready';
}

function render({ hydrate = true } = {}) {
  const token = ++renderToken;
  const items = THEME_PAGES.filter(matches);
  const sortMode = $('sort').value;
  const allCached = items.every(page => contrastCache.has(page.slug));
  const needsHydration = hydrate && !allCached;
  sortItems(items);
  observer.disconnect();
  for (const root of active.keys()) unmount(root);
  $('notice').textContent = route.kind === 'collection' && !route.invalid && route.dropped > 0
    ? t('skippedItems')
    : route.badParam ? t('badFilter') : '';
  $('grid').dataset.sortState = sortMode === 'contrast' && needsHydration ? 'sorting' : 'ready';
  $('grid').replaceChildren(...items.map(card));
  $('saved').setAttribute('aria-pressed', String(savedOnly));
  $('total').textContent = saved.size;
  $('count').textContent = t('count')(items.length);
  for (const button of $('style').children) button.setAttribute('aria-pressed', String(tag === button.dataset.tag));
  const classicsBanner = $('classics-banner');
  if (classicsBanner) classicsBanner.hidden = !(route.kind === 'all' && tag === 'classics');
  $('empty').hidden = items.length !== 0;
  const invalidList = route.kind === 'collection' && route.invalid;
  const noneSaved = !invalidList && savedOnly && saved.size === 0;
  $('empty').querySelector('h2').textContent = t(invalidList ? 'sharedEmpty' : noneSaved ? 'none' : 'empty');
  $('empty').querySelector('p').textContent = t(invalidList ? 'sharedEmptyHint' : noneSaved ? 'bookmark' : 'hint');
  if (needsHydration) {
    hydrateContrasts(items, token, sortMode === 'contrast');
  }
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
  const classicPages = THEME_PAGES.filter(page => page.classic);
  const styleValues = ['', ...(classicPages.length ? ['classics'] : []), ...new Set(THEME_PAGES.flatMap(page => page.tags))];
  $('style').replaceChildren(...styleValues.map(value => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tag = value;
    if (value === 'classics') {
      button.className = 'pill-classics';
      const label = document.createElement('span');
      label.textContent = t('classics');
      const pillCount = document.createElement('span');
      pillCount.className = 'pill-count';
      pillCount.textContent = String(classicPages.length);
      button.append(label, pillCount);
    } else {
      button.textContent = t(value || 'all');
    }
    button.onclick = () => { tag = value; syncFilterUrl(); render(); };
    return button;
  }));
  const swatchStrip = $('classics-swatches');
  if (swatchStrip) {
    swatchStrip.replaceChildren(...classicPages.map(page => {
      const dot = document.createElement('i');
      dot.style.background = page.swatches?.[2] || '#bd93f9';
      return dot;
    }));
  }
  showContext();
  if ($('share-dialog').open) renderShareDialog();
  render();
  compareArena?.setLang(lang);
  commandPalette?.setLang(lang);
}
$('language').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; write('lang', lang); translate(); };
$('appearance').onclick = () => {
  mode = mode === 'dark' ? 'light' : 'dark';
  write('mode', mode);
  document.documentElement.dataset.mode = mode;
  $('appearance').setAttribute('aria-label', t(mode === 'dark' ? 'light' : 'dark'));
  refreshActiveModeUi();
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
$('copy-close').onclick = () => {
  hideCopyBar();
  const target = copyBarOpener;
  copyBarOpener = null;
  if (target?.isConnected) target.focus();
  else if (!$('share-author').hidden) $('share-author').focus();
  else if (!$('compare-bar').hidden) $('compare-copy').focus();
};
$('share-url').onclick = $('copy-url').onclick = event => event.currentTarget.select();
$('search').oninput = () => { syncFilterUrl(); render(); };
$('search').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing) return;
  if (!$('search').value) return;
  event.preventDefault();
  $('search').value = '';
  syncFilterUrl();
  render();
});
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
  if (document.querySelector('dialog[open]')) return;
  const target = event.target instanceof Element ? event.target : document.activeElement;
  if (target instanceof Element) {
    if (target.closest('input, textarea, select, dialog, [role="textbox"], [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    if (target.isContentEditable) return;
  }
  event.preventDefault();
  const input = $('search');
  input.focus();
  input.select();
});
$('sort').onchange = $('mode').onchange = () => { syncFilterUrl(); render(); };
$('saved').onclick = () => { savedOnly = !savedOnly; render(); };
$('reset').onclick = $('clear').onclick = () => {
  if (route.kind !== 'all' || route.badParam) { navigate('./'); return; }
  resetLocalFilters();
  syncFilterUrl();
  render();
  $('search').focus();
};
$('classics-all').onclick = () => {
  tag = '';
  syncFilterUrl();
  render();
};
window.addEventListener('popstate', () => syncRoute(true));

function buildMarketPaletteItems() {
  const zh = lang === 'zh';
  const nextMode = mode === 'dark' ? 'light' : 'dark';
  const nextLang = zh ? 'en' : 'zh';
  const actions = [
    {
      id: 'market-action-toggle-mode',
      group: 'actions',
      icon: nextMode === 'dark' ? 'moon' : 'sun',
      title: zh
        ? (nextMode === 'dark' ? '切换到深色外观' : '切换到浅色外观')
        : (nextMode === 'dark' ? 'Switch to Dark Appearance' : 'Switch to Light Appearance'),
      subtitle: zh ? '切换主题市场页面的明暗配色' : 'Toggle dark and light theme for Theme Market',
      keywords: ['dark', 'light', 'mode', 'appearance', 'toggle', '深色', '浅色', '暗黑', '明暗'],
      shortcut: nextMode === 'dark' ? 'Dark' : 'Light',
      run: () => $('appearance').click(),
    },
    {
      id: 'market-action-open-studio',
      group: 'actions',
      icon: 'studio',
      title: zh ? '打开客制化工作台 (Studio)' : 'Open Customizer Studio',
      subtitle: zh ? '进入工作台自定义材质、动效与导出配方' : 'Customize materials, effects, and export recipes in Studio',
      keywords: ['studio', 'editor', 'customizer', 'workbench', '工作台', '客制化', '编辑'],
      keepFocusAfter: true,
      run: () => { location.assign('../'); },
    },
    {
      id: 'market-action-filter-classics',
      group: 'actions',
      icon: 'sparkle',
      title: zh
        ? (tag === 'classics' ? '显示全部主题' : `筛选开发者经典配色 (${CLASSIC_COUNT})`)
        : (tag === 'classics' ? 'Show All Themes' : `Filter Developer Classics (${CLASSIC_COUNT})`),
      subtitle: zh ? `只看 ${CLASSIC_COUNT} 套标志性开发者经典配色主题` : `Show the ${CLASSIC_COUNT} iconic developer color scheme themes`,
      keywords: ['classics', 'classic', 'developer', 'collection', 'filter', '经典', '经典配色', '合集', '筛选'],
      run: () => {
        tag = tag === 'classics' ? '' : 'classics';
        syncFilterUrl();
        render();
      },
    },
    {
      id: 'market-action-toggle-saved',
      group: 'actions',
      icon: 'bookmark',
      title: zh
        ? (savedOnly ? '显示全部主题' : `只看收藏主题 (${saved.size})`)
        : (savedOnly ? 'Show All Themes' : `Filter Saved Favorites (${saved.size})`),
      subtitle: zh ? '切换仅浏览已收藏的主题' : 'Toggle filtering by your saved favorites',
      keywords: ['saved', 'favorites', 'bookmarks', 'filter', '收藏', '书签', '筛选'],
      run: () => $('saved').click(),
    },
    {
      id: 'market-action-share-collection',
      group: 'actions',
      icon: 'link',
      title: zh ? '分享收藏合集' : 'Share Saved Collection',
      subtitle: zh ? '生成只包含公开主题编号的合集分享链接' : 'Create a public shareable link for your bookmarked themes',
      keywords: ['share', 'collection', 'link', 'favorites', '分享', '合集', '链接'],
      keepFocusAfter: true,
      run: () => $('share').click(),
    },
    {
      id: 'market-action-submit',
      group: 'actions',
      icon: 'plus',
      title: zh ? '投稿社区主题' : 'Submit a Community Theme',
      subtitle: zh ? '查看投稿步骤并打开 GitHub 投稿表单' : 'View submission checklist and open the GitHub form',
      keywords: ['submit', 'contribute', 'publish', 'github', '投稿', '提交', '社区'],
      keepFocusAfter: true,
      run: () => $('submit').click(),
    },
    {
      id: 'market-action-sort-contrast',
      group: 'actions',
      icon: 'contrast',
      title: zh ? '按最高对比度 (WCAG) 排序' : 'Sort by Highest Contrast (WCAG)',
      subtitle: zh ? '依据当前模式的实时 WCAG 2.1 最低对比度从高到低排序' : 'Rank themes by live WCAG 2.1 minimum contrast ratio in the active mode',
      keywords: ['wcag', 'contrast', 'a11y', 'accessibility', 'sort', 'aaa', 'aa', '对比度', '排序', '无障碍'],
      run: () => {
        $('sort').value = 'contrast';
        syncFilterUrl();
        render();
      },
    },
    {
      id: 'market-action-clear-filters',
      group: 'actions',
      icon: 'reset',
      title: zh ? '清除全部筛选条件' : 'Clear All Filters',
      subtitle: zh ? '重置搜索词、风格标签和明暗筛选' : 'Reset search query, style tags, and appearance filter',
      keywords: ['clear', 'reset', 'all', 'filters', '清除', '重置', '筛选'],
      run: () => $('clear').click(),
    },
    {
      id: 'market-action-switch-lang',
      group: 'actions',
      icon: 'globe',
      title: zh ? '切换界面语言为 English' : 'Switch Language to 中文',
      subtitle: zh ? 'Switch Theme Market language to English' : '将主题市场切换为简体中文',
      keywords: ['language', 'lang', 'english', 'chinese', 'zh', 'en', '语言', '中文', '英文'],
      shortcut: nextLang === 'zh' ? '中文' : 'EN',
      run: () => $('language').click(),
    },
  ];

  const themes = THEME_PAGES.map(page => {
    const tagList = page.tags.map(value => copy[lang][value] || value).join(' · ');
    const altTitle = zh ? page.title : page.titleZh;
    const classicKeywords = page.classic ? ['classics', 'classic', 'developer', '经典', '经典配色'] : [];
    return {
      id: 'market-theme-' + page.slug,
      group: 'themes',
      title: name(page),
      subtitle: `${altTitle} · ${page.classic ? (zh ? '经典配色 · ' : 'Classic · ') : ''}${tagList}`,
      keywords: [
        page.title, page.titleZh, page.id, page.slug, page.author, page.previewMode, page.previewPersona,
        page.description, page.descriptionZh, page.mood, page.moodZh, ...classicKeywords,
        ...page.tags.flatMap(value => [value, copy.en[value], copy.zh[value]]),
      ].filter(Boolean),
      swatch: page.swatches || swatchColors(page.id, page.sourceSlug || page.id),
      badge: page.previewMode === 'dark' ? (zh ? '深色' : 'Dark') : (zh ? '浅色' : 'Light'),
      badgeTone: 'muted',
      keepFocusAfter: true,
      run: event => {
        if (event?.shiftKey) {
          const btn = document.querySelector(`[data-remix="${page.slug}"]`);
          if (btn) { btn.click(); return; }
        }
        location.assign(previewUrl(page));
      },
    };
  });

  return [...actions, ...themes];
}

const compareArena = mountMarketCompare({
  dock: $('compare-bar'),
  dialog: $('compare-dialog'),
  catalog: THEME_PAGES,
  samples,
  loadRecipe: load,
  getLang: () => lang,
  getPageMode: () => mode,
  getShareOptions: shareOptions,
  copyText,
  onDockNotice(message, fallbackUrl) {
    $('notice').textContent = message || '';
    if (fallbackUrl) {
      $('copy-url').value = fallbackUrl;
      $('copy-bar').hidden = false;
      $('copy-url').focus();
      $('copy-url').select();
    } else {
      hideCopyBar();
    }
  },
});

const commandPalette = mountCommandPalette({
  trigger: $('cmdk'),
  getLang: () => lang,
  getItems: buildMarketPaletteItems,
});

applyFilterParamsFromUrl(location.search);
translate();
compareArena.applyUrlSearch(location.search);

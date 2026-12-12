import { createBubbleEngine } from '../src/core/engine.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { featuredMixes, loadFeatured } from './featured.mjs';
import { THEME_PAGES } from './theme-pages.mjs';
import { normalizeShareBase } from './share-link.mjs';

const copy = {
  en: {
    themes: 'Themes', series: 'Chat themes', sakura: 'Sakura', starlight: 'Starlight', focus: 'Focus',
    preview: 'Live preview', status: 'Preview status', model: 'Preview model', zen: 'Zen',
    idle: 'Idle', thinking: 'Thinking', done: 'Done', error: 'Error',
    light: 'Switch to light mode', dark: 'Switch to dark mode',
    placeholder: 'Try typing here…', send: 'Send a preview message',
    local: 'Simulated chat. Your text stays in this tab.',
    remix: 'Remix in Studio', share: 'Copy link', install: 'Use on my desktop ↗',
    contribute: 'Contribute a theme ↗', credit: 'SVG portraits in this preview · Original recipe in Studio',
    copied: 'Theme link copied.', manual: 'Select and copy this theme link.',
    failed: 'Preview unavailable. Try reloading or open Studio.', open: 'Open Studio',
    noRemix: 'Could not make a remix link. Pick this theme in Studio.',
    waiting: 'Preparing a sample reply…', sent: 'That’s how your message looks in this theme.',
    paused: 'Motion is off in your system settings. Try the light and dark modes.',
    still: 'Switch models to see your companion change, or try a different task status.',
    lead: {
      sakura: 'Type a few words to scatter petals at your cursor. Try Zen for a quieter view.',
      starlight: 'Switch models and change the task status to see your companion react.',
      focus: 'Try a simple, rounded input with no typing effects. Turn on Zen to hide the companion.',
    },
    question: {
      sakura: 'Can we make the cursor bloom?',
      starlight: 'What happens when the task is done?',
      focus: 'Can we keep things quiet?',
    },
    reply: {
      sakura: 'Start typing below. Each little burst of petals follows your keystrokes.',
      starlight: 'Pick “Done” above and watch my expression change.',
      focus: 'Of course. Just the conversation and a little more room to write.',
    },
  },
  zh: {
    themes: '主题', series: '对话主题', sakura: '夜樱', starlight: '星夜', focus: '专注',
    titles: { sakura: '夜樱物语', starlight: '星夜黑曜石', focus: '专注输入框' },
    preview: '实时预览', status: '预览状态', model: '预览模型', zen: '专注',
    idle: '空闲', thinking: '思考中', done: '已完成', error: '出错',
    light: '切换到浅色模式', dark: '切换到深色模式',
    placeholder: '打几个字试试…', send: '发送预览消息',
    local: '模拟对话，输入内容仅保留在当前页面。',
    remix: '编辑同款', share: '复制链接', install: '用在我的电脑上 ↗',
    contribute: '投稿主题 ↗', credit: '试玩使用 SVG 头像，Studio 打开原版配方。',
    copied: '已复制主题链接。', manual: '请手动复制下方的主题链接。',
    failed: '预览暂时不可用，请刷新或打开 Studio。', open: '打开 Studio',
    noRemix: '无法生成编辑链接，请在 Studio 中选择这套主题。',
    waiting: '正在准备示例回复…', sent: '这就是你的消息在这套主题里的样子。',
    paused: '系统已设置减少动态效果。试试切换深浅色模式。',
    still: '切换模型或任务状态，看看小人有什么变化。',
    lead: {
      sakura: '敲几个字，看花瓣从光标旁散开。想静下来时，打开专注模式。',
      starlight: '切换模型，再改变任务状态，看看小人有什么反应。',
      focus: '圆润的输入框，打字时没有动效。打开专注模式，还可以收起陪伴人偶。',
    },
    question: {
      sakura: '光标也能开花吗？',
      starlight: '任务完成时，你会有什么反应？',
      focus: '想安安静静写点东西。',
    },
    reply: {
      sakura: '在下面的输入框里打几个字，看看指尖落下的樱花。',
      starlight: '把上方的状态切到「已完成」，看看我的表情。',
      focus: '好呀。留一方清净，慢慢写。',
    },
  },
};

const $ = id => document.getElementById('try-' + id);
const html = document.documentElement;
const slug = html.dataset.themeSlug;
const page = THEME_PAGES.find(item => item.slug === slug);
const mix = featuredMixes.find(item => item.id === page.id);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const key = 'agent-bubbles.studio.lang';
let lang = navigator.language.startsWith('zh') ? 'zh' : 'en';
try {
  const saved = localStorage.getItem(key);
  if (saved === 'zh' || saved === 'en') lang = saved;
} catch { /* Language switching still works with storage disabled. */ }
let mode = mix.previewMode;
let engine, replyTimer, note, recipeHash;
let question = '';
const input = $('input');
const status = $('status');
const model = $('model');
model.value = mix.previewPersona;
model.hidden = slug === 'focus';
document.querySelector('[data-try-theme="' + slug + '"]').setAttribute('aria-current', 'page');

function updateNote(id) {
  note = id;
  $('note').textContent = copy[lang][id] || '';
}

function updateMode() {
  html.dataset.mode = mode;
  const next = copy[lang][mode === 'dark' ? 'light' : 'dark'];
  $('mode').setAttribute('aria-label', next);
  $('mode').title = next;
}

function updateConversation() {
  const t = copy[lang];
  $('question').textContent = question || t.question[slug];
  const hint = motion.matches && slug === 'sakura' ? t.still : t.reply[slug];
  $('reply').textContent = replyTimer ? t.waiting : question ? t.sent : hint;
}

function translate() {
  const t = copy[lang];
  html.lang = lang;
  $('lang').textContent = lang === 'en' ? '中文' : 'EN';
  $('lang').lang = lang === 'en' ? 'zh' : 'en';
  $('themes').setAttribute('aria-label', t.themes);
  $('title').textContent = t.titles?.[slug] || page.title;
  $('lead').textContent = motion.matches && slug === 'sakura' ? t.paused : t.lead[slug];
  $('install').href = 'https://github.com/Fly-Pluche/agent-bubbles' +
    (lang === 'en' ? '/blob/main/README.en.md' : '') + '#quick-start';
  input.dataset.placeholder = t.placeholder;
  input.setAttribute('aria-label', t.placeholder);
  for (const id of ['status', 'model', 'send']) $(id).setAttribute('aria-label', t[id]);
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = t[node.dataset.text];
  updateMode();
  updateConversation();
  updateNote(note);
}

function refresh() {
  engine?.refresh({ mode, persona: model.value, status: status.value });
  // Keep preview controls separate from the portable recipe and the public permalink.
  if (recipeHash) $('remix').href = '../../?abPreview=' + mode + '.' + model.value + recipeHash;
}

$('lang').onclick = () => {
  lang = lang === 'en' ? 'zh' : 'en';
  try { localStorage.setItem(key, lang); } catch { /* Optional preference. */ }
  translate();
};
motion.addEventListener('change', translate);
$('mode').onclick = () => {
  mode = mode === 'dark' ? 'light' : 'dark';
  updateMode();
  refresh();
};
model.onchange = refresh;
status.onchange = () => {
  clearTimeout(replyTimer);
  replyTimer = undefined;
  updateConversation();
  refresh();
};
$('zen').onclick = () => engine?.toggleZen();
new MutationObserver(() => $('zen').setAttribute('aria-pressed', String(engine.isZen())))
  .observe($('chat'), { attributeFilter: ['data-ab-zen'] });

$('share').onclick = async () => {
  const base = normalizeShareBase(document.querySelector('meta[name="ab-share-base"]')?.content);
  const url = new URL('themes/' + slug + '/', base || new URL('../../', location.href));
  const field = $('copy-url');
  field.hidden = true;
  try {
    await navigator.clipboard.writeText(url.href);
    updateNote('copied');
  } catch {
    updateNote('manual');
    field.value = url.href;
    field.hidden = false;
    field.select();
  }
};

input.oninput = event => {
  // Some editors leave a filler break on backspace, which hides the placeholder.
  if (!event.isComposing && input.childNodes.length === 1 && input.firstChild.nodeName === 'BR') {
    input.replaceChildren();
  }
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
  if (!value) return;
  question = value;
  input.replaceChildren();
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  clearTimeout(replyTimer);
  status.value = 'thinking';
  replyTimer = setTimeout(() => {
    replyTimer = undefined;
    status.value = 'done';
    updateConversation();
    refresh();
  }, 1100);
  updateConversation();
  refresh();
};

function openStudioInstead(message) {
  const label = $('remix').querySelector('span');
  label.dataset.text = 'open';
  label.textContent = copy[lang].open;
  updateNote(message);
}

translate();
async function start() {
  const recipe = await loadFeatured(mix);
  // Use the original vector portraits here. Remix always opens the unmodified featured recipe.
  const preview = { ...recipe, mascot: { ...recipe.mascot, assetPack: 'builtin-svg' } };
  engine = createBubbleEngine($('chat'), { recipe: preview });
  refresh();
  engine.mount();
  try {
    recipeHash = (await encodeShareRecipe(recipe)).hash;
    refresh();
  } catch {
    openStudioInstead('noRemix');
  }
}
start().catch(() => {
  $('zen').disabled = true;
  model.disabled = true;
  status.disabled = true;
  openStudioInstead('failed');
}).finally(() => { document.body.dataset.ready = 'true'; });

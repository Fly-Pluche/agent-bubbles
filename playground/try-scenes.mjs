import { I18N } from './i18n.mjs';
import { DEFAULT_RECIPE } from '../src/core/recipe.mjs';

export const SCENES = [
  { id: 'showcase', label: 'Showcase', labelZh: '综合' },
  { id: 'review', label: 'Code review', labelZh: '代码审查' },
  { id: 'code', label: 'Code', labelZh: '代码' },
  { id: 'table', label: 'Tables', labelZh: '表格' },
];

function element(tag, ...children) {
  const node = document.createElement(tag);
  node.append(...children);
  return node;
}

function codeBlock(source, zh) {
  const code = element('code');
  // Only the short JS examples below need highlighting. Always insert literal text.
  for (const token of source.split(/('[^']*'|\b(?:const|import|from|true|false|\d+(?:\.\d+)?)\b|\w+(?=\())/g)) {
    if (!token) continue;
    if (token.startsWith("'")) code.append(element('samp', token));
    else if (/^\d/.test(token)) code.append(element('em', token));
    else if (/^\w+$/.test(token)) code.append(element('b', token));
    else code.append(token);
  }
  const label = zh ? '复制代码' : 'Copy code';
  const copy = element('button', label);
  copy.type = 'button';
  copy.className = 'scene-copy';
  copy.setAttribute('aria-live', 'polite');
  let timer;
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(source);
      copy.textContent = zh ? '已复制' : 'Copied';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = zh ? '已选中，请复制' : 'Selected · copy manually';
    }
    clearTimeout(timer);
    timer = setTimeout(() => { copy.textContent = label; }, 2200);
  };
  const block = element('div', element('div', 'JavaScript', copy), element('pre', code));
  block.className = 'scene-code';
  return block;
}

function table(headers, rows) {
  const headings = headers.map(label => {
    const th = element('th', label);
    th.scope = 'col';
    return th;
  });
  const body = rows.map(row => element('tr', ...row.map(value => element('td', value))));
  const grid = element('table', element('thead', element('tr', ...headings)), element('tbody', ...body));
  grid.className = 'scene-table';
  return grid;
}

// The transcript describes the active recipe. Selecting a scene never runs the snippets.
export function renderScene(container, sceneId, lang, recipe = DEFAULT_RECIPE, previewPersona = 'gemini') {
  const zh = lang === 'zh';
  const t = (en, cn) => zh ? cn : en;
  const names = I18N[zh ? 'zh' : 'en'].options;
  const { surface, backdrop, typingFx, ornaments, mascot } = recipe;
  const bold = text => element('strong', text);
  const inline = text => element('code', text);
  const js = lines => codeBlock(lines.join('\n'), zh);
  const messages = [];
  function turn(prompt, ...content) {
    const user = element('div', prompt);
    user.dataset.abRole = 'user';
    const assistant = element('article', ...content);
    assistant.dataset.abRole = 'assistant';
    messages.push(user, assistant);
  }

  if (sceneId === 'review') {
    const diff = element('pre',
      element('del', '− const limit = options.limit || 10;\n'),
      element('ins', '+ const limit = options.limit ?? 10;'));
    diff.className = 'scene-diff';
    turn(t('The API returns 10 rows when I ask for 0. Why?', '我传了 limit=0，为什么接口还返回 10 条？'),
      element('p', t('The default value replaces ', '这里的默认值把 '), inline('0'),
        t(' because ', ' 覆盖了。'), inline('||'),
        t(' treats it as false. Use ', ' 会把它当成假值。换成 '), inline('??'),
        t(' to keep an explicit zero.', ' 就能保留明确传入的零。')), diff);
    turn(t('How would you check that change?', '那怎么验证修改没有影响其他调用？'),
      element('p', bold(t('Cover three cases.', '覆盖三种情况。')),
        t(' Test the default, the boundary and an ordinary page size.', '分别检查默认值、边界值和常规分页。')),
      table([t('Input', '输入'), t('Before', '修改前'), t('After', '修改后')], [
        [inline('undefined'), '10', '10'], [inline('0'), '10', bold('0')], [inline('25'), '25', '25'],
      ]));
    turn(t('Add a regression test.', '帮我补个回归测试。'),
      element('p', t('This assertion catches the old behavior.', '用这个断言就能捕获原来的问题。')),
      js(["const rows = await list({ limit: 0 })", 'assert.equal(rows.length, 0)']));
  } else if (sceneId === 'code') {
    turn(t('How do I use this theme in my app?', '这套主题怎么接入我的聊天页面？'),
      element('p', t('Tag each message with ', '给消息标上 '), inline('data-ab-role'),
        t(' and pass the exported recipe to the engine.', '，再把导出的配方传给引擎。')),
      js(["import 'agent-bubbles/theme.css'", "import { createBubbleEngine } from 'agent-bubbles/engine'", '',
        "const root = document.querySelector('#chat')", 'const chat = createBubbleEngine(root, { recipe }).mount()']));
    turn(t('Can I pause the effects without losing my settings?', '读代码时想关掉动效，还能保留配方吗？'),
      element('p', bold(t('Zen mode', '专注模式')), t(' keeps the bubble styles. Toggle it again to restore motion.', '会保留气泡样式，再切换一次就能恢复动效。')),
      js(["const button = document.querySelector('#zen')", "button.addEventListener('click', () => chat.toggleZen())"]));
  } else if (sceneId === 'table') {
    turn(t('Which theme would you pick for late-night coding?', '深夜写代码，哪套主题比较适合？'),
      element('p', t('For a long code review I’d pick ', '长时间看代码，我会选 '),
        bold(t('Minimal Focus', '专注输入框')), t('. Here are two livelier alternatives.', '。想多一点动感，可以试试另外两套。')),
      table([t('Theme', '主题'), t('Backdrop', '背景'), t('Typing', '打字效果')], [
        [t('Minimal Focus', '专注输入框'), names.none, names.none],
        [t('Night Sakura', '夜樱物语'), names['sakura-rain'], names['sakura-burst']],
        [t('Arctic Frost', '极地鲸霜'), names.snowfall, names['frost-melt']],
      ]));
    turn(t('What if I want to share my changes?', '调整之后，怎么分享给朋友？'),
      element('p', t('In Studio, choose the format that fits.', '在 Studio 里，按需要选择导出方式。')),
      table([t('Format', '方式'), t('What your friend gets', '朋友能拿到什么')], [
        [t('Share link', '分享链接'), t('An editable theme without custom images', '可继续编辑的主题，不含自定义图片')],
        [inline('recipe.json'), t('The complete recipe with image settings', '完整配方和图片设置')],
        [t('Native colors', '原生配色'), t('A palette for Codex Desktop or OpenCode', '适用于 Codex Desktop 或 OpenCode 的配色')],
      ]));
  } else {
    const layers = [
      [t('Backdrop', '背景'), backdrop.effect, t('Behind the chat', '对话背后')],
      [t('Typing', '打字'), typingFx.effect, names[typingFx.anchor]],
      [t('Accent', '点缀'), ornaments.cornerCharm, t('Bubble edge', '气泡边缘')],
      [t('Details', '装饰'), ornaments.innerFx, t('Inside the bubble', '气泡内侧')],
      [t('Tail', '尾饰'), ornaments.tail, t('Bubble edge', '气泡边缘')],
      [t('Composer', '输入框'), ornaments.composerTop, t('Above the input', '输入框上方')],
      [t('Shape', '轮廓'), surface.composer?.shape || surface.shape, t('Message input', '输入区域')],
      [t('Companion', '人偶'), mascot.composerPlacement, t('Message input', '输入区域')],
    ].filter(([, id]) => id && id !== 'none' && id !== 'off').slice(0, 3);
    const theme = names[surface.palette] && surface.palette === backdrop.effect ? names[surface.palette] : names[recipe.basePreset];
    turn(t('How do I style my chat like this?', '怎么做出这样的聊天气泡？'),
      element('p', t('Start with ', '选「'), bold(theme), t(' and tune ', '」，调整 '),
        inline('surface'), t(' and the typing effect.', ' 和打字特效。')),
      js([`chat.setSurface({ opacity: ${surface.opacity}, blur: ${surface.blur} })`,
        `chat.setTypingFx({ effect: '${typingFx.effect}' })`]));
    turn(t('What details should I look for?', '还有哪些细节值得试试？'),
      table([t('Layer', '图层'), t('Effect', '当前效果'), t('Where to look', '观察位置')],
        layers.map(([layer, effect, hint]) => [layer, names[effect], hint])));
  }
  const history = ['claude', 'gemini', 'chatgpt'].filter(id => id !== previewPersona);
  for (let i = 1; i < messages.length - 1; i += 2) messages[i].dataset.abTurnPersona = history[(i - 1) / 2];
  messages.at(-1).dataset.abLiveTurn = 'true';
  container.replaceChildren(...messages);
}

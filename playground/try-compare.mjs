import { createBubbleEngine } from '../src/core/engine.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { getPersona } from '../src/personas/assets.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';

const classic = [
  { slug: 'starlight', app: 'Antigravity',
    en: ['Give my chat a night sky.', 'Frosted glass, violet outlines and a little starlight. Type to scatter sparks.'],
    zh: ['给对话框添一片星空。', '深色毛玻璃配上细细的紫色描边。敲几个字，看看星光从光标旁散开。'] },
  { slug: 'sakura', app: 'Codex Desktop',
    en: ['Can the cursor bloom?', 'A flowering branch frames the input. Each keystroke sends petals into the air.'],
    zh: ['让光标开出樱花吧。', '夜樱色的代码块和输入框上方的花枝都准备好了，试试打字时的花瓣。'] },
  { slug: 'frost', app: 'DSH Harness',
    en: ['Add snow and a whale tail.', 'Snow settles on the composer. As you type, the frost in the corners melts away.'],
    zh: ['想要积雪和一条小鲸鱼尾巴。', '雪落在输入框上沿，打字时积雪会轻轻晃动，角落里的冰霜也会融化。'] },
];

const sets = {
  classic,
  night: [
    { slug: 'starship', en: ['Plot a course for us.', 'The engines are ready. Type to leave a trail of starlight.'],
      zh: ['下一站飞去哪儿？', '星舰已就位。试试打字，让光标划出一条星轨。'] },
    { slug: 'tokyo-rain', en: ['Is it still raining?', 'Rain slides down the window. Type to light up the neon rim.'],
      zh: ['东京还在下雨吗？', '窗上挂着雨丝。敲几个字，看看窗沿的霓虹光晕。'] },
    { slug: 'whale-fall', en: ['Can you hear the whales?', 'Follow the shoal. Watch the bubbles rise as you type.'],
      zh: ['听见深海里的鲸鸣了吗？', '跟着鱼群往前游。敲下一个字，气泡就会慢慢升起。'] },
  ],
  light: [
    { slug: 'firefly-forest', en: ['Where is the path?', 'Through the trees, where the fireflies glow.'],
      zh: ['林间小路在哪里？', '沿着月光走，树丛间亮起的萤火会为你带路。'] },
    { slug: 'liquid-glass', en: ['What happens to the light?', 'The glass bends it into colorful shards around your cursor.'],
      zh: ['光穿过玻璃会变成什么？', '一点彩色的折光，落在你写下的每一个字旁。'] },
    { slug: 'kyoto-autumn', en: ['What is on the page?', 'A few lines of ink and a maple leaf from Kyoto.'],
      zh: ['翻开手账，里面有什么？', '几行墨迹，还有一片从京都带回来的红叶。'] },
  ],
};

export function comparisonFor(slug) {
  return Object.keys(sets).find(key => sets[key].some(item => item.slug === slug)) ?? 'classic';
}

export async function mountComparison(container, { lang = 'en', mode = 'dark', group = 'classic', draft = '' } = {}) {
  const zh = lang.startsWith('zh');
  const clients = sets[group];
  const entries = clients.map(client => THEME_PAGES.find(page => page.slug === client.slug));
  const recipes = await Promise.all(entries.map(loadThemePage));
  const panes = [];
  let timer;

  function destroy() {
    clearTimeout(timer);
    for (const pane of panes) pane.engine.destroy();
    container.replaceChildren();
  }

  function mirror(source) {
    const text = source.textContent;
    for (const { input, send } of panes) {
      send.disabled = !text.trim();
      if (input === source) continue;
      input.textContent = text;
      // Trigger the engine's capture listener without feeding back into the other editors.
      input.dispatchEvent(new Event('input'));
    }
  }

  function sendMessage(source) {
    const message = source.textContent.trim();
    if (!message) return;
    source.replaceChildren();
    source.dispatchEvent(new Event('input', { bubbles: true }));
    source.focus();
    clearTimeout(timer);
    for (const pane of panes) {
      pane.prompt.textContent = message;
      pane.reply.textContent = zh ? '正在预览回复…' : 'Previewing the reply…';
      pane.engine.refresh({ status: 'thinking' });
    }
    timer = setTimeout(() => {
      for (const pane of panes) {
        pane.reply.textContent = pane.answer;
        pane.engine.refresh({ status: 'done' });
      }
    }, 1000);
  }

  try {
    const tabs = document.createElement('div');
    tabs.className = 'compare-tabs';
    const columns = document.createElement('div');
    columns.className = 'compare-columns';
    const note = document.createElement('p');
    note.className = 'compare-note';
    note.textContent = zh ? '三端模拟预览 · 在任意输入框打字，三个窗口会同步显示。内容仅留在本页。'
      : 'Simulated chats. Type in any window to compare all three. Your text stays on this page.';
    container.replaceChildren(note, tabs, columns);

    for (const [index, page] of entries.entries()) {
      const { slug, en, zh: cn } = clients[index];
      const app = classic[index].app;
      const persona = getPersona(page.previewPersona);
      const [question, answer] = zh ? cn : en;
      const recipe = recipes[index];
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.dataset.compareTab = slug;
      tab.textContent = app;
      tabs.append(tab);
      const card = document.createElement('section');
      card.className = 'compare-card';
      card.setAttribute('aria-label', app);

      const previewMode = group === 'classic' ? mode : page.previewMode;
      const audit = auditRecipeContrast(recipe, { mode: previewMode });
      const ratioText = `${audit.minRatio.toFixed(1)}:1`;
      const modeLabel = zh
        ? (previewMode === 'dark' ? '深色模式' : '浅色模式')
        : (previewMode === 'dark' ? 'dark mode' : 'light mode');
      const wcagSummary = zh
        ? `WCAG 2.1 ${audit.grade} 对比度校验（${modeLabel} · 最低 ${ratioText}）`
        : `WCAG 2.1 ${audit.grade} verified (${modeLabel} · min ${ratioText} contrast)`;

      const titleBar = document.createElement('div');
      titleBar.className = 'compare-title';
      const dots = document.createElement('i');
      dots.setAttribute('aria-hidden', 'true');
      const appLabel = document.createElement('strong');
      appLabel.textContent = app;
      const wcagBadge = document.createElement('span');
      wcagBadge.className = 'compare-wcag';
      wcagBadge.dataset.compareWcag = slug;
      wcagBadge.dataset.grade = audit.grade;
      wcagBadge.dataset.ok = String(audit.ok);
      wcagBadge.dataset.ratio = audit.minRatio.toFixed(2);
      wcagBadge.textContent = `${audit.grade} · ${ratioText}`;
      wcagBadge.title = wcagSummary;
      wcagBadge.setAttribute('aria-label', wcagSummary);
      const themeLink = document.createElement('a');
      themeLink.href = `../${slug}/`;
      themeLink.textContent = `${zh ? page.titleZh : page.title} ↗`;
      titleBar.append(dots, appLabel, wcagBadge, themeLink);

      const root = document.createElement('div');
      root.dataset.compareTheme = slug;

      const userTurn = document.createElement('div');
      userTurn.dataset.abRole = 'user';
      const prompt = document.createElement('span');
      prompt.className = 'compare-prompt';
      prompt.textContent = question;
      userTurn.append(prompt);

      const assistantTurn = document.createElement('div');
      assistantTurn.dataset.abRole = 'assistant';
      assistantTurn.dataset.abLiveTurn = 'true';
      const reply = document.createElement('span');
      reply.className = 'compare-reply';
      reply.textContent = answer;

      const snippet = document.createElement('div');
      snippet.className = 'compare-snippet';
      const snippetHead = document.createElement('div');
      snippetHead.textContent = '</> JavaScript';
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = `chat.setBackdrop({\n  effect: '${recipe.backdrop.effect}'\n})`;
      pre.append(code);
      snippet.append(snippetHead, pre);
      assistantTurn.append(reply, snippet);

      const form = document.createElement('form');
      form.dataset.abRole = 'composer';
      const input = document.createElement('div');
      input.setAttribute('data-compare-input', '');
      input.setAttribute('contenteditable', 'plaintext-only');
      input.setAttribute('role', 'textbox');
      input.setAttribute('aria-multiline', 'true');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('aria-label', `${app} ${zh ? '模拟输入' : 'preview message'}`);
      input.dataset.placeholder = zh ? '在这里试打几个字…' : 'Try typing here…';

      const controls = document.createElement('div');
      controls.className = 'compare-controls';
      const personaTag = document.createElement('span');
      personaTag.textContent = `✦ ${zh ? persona.labelZh : persona.label}`;
      const send = document.createElement('button');
      send.type = 'submit';
      send.setAttribute('aria-label', zh ? '发送模拟消息' : 'Send preview message');
      send.disabled = true;
      send.textContent = '↑';
      controls.append(personaTag, send);
      form.append(input, controls);

      root.append(userTurn, assistantTurn, form);
      card.replaceChildren(titleBar, root);
      columns.append(card);

      const engine = createBubbleEngine(root, { recipe, observe: false });
      panes.push({ engine, card, tab, input, send, prompt, reply, answer });
      tab.onclick = () => {
        for (const pane of panes) {
          pane.tab.setAttribute('aria-pressed', String(pane.tab === tab));
          pane.card.toggleAttribute('data-selected', pane.tab === tab);
        }
      };
      if (!index) tab.onclick();
      else tab.setAttribute('aria-pressed', 'false');
      root.dataset.previewMode = previewMode;
      engine.refresh({ persona: page.previewPersona, mode: previewMode }).mount();
      input.textContent = draft;
      send.disabled = !draft.trim();
      form.oninput = () => mirror(input);
      input.onkeydown = event => {
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        form.requestSubmit();
      };
      form.onsubmit = event => { event.preventDefault(); sendMessage(input); };
    }
    return { destroy };
  } catch (error) {
    destroy();
    throw error;
  }
}

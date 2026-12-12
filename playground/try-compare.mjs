import { createBubbleEngine } from '../src/core/engine.mjs';
import { getPersona } from '../src/personas/assets.mjs';
import { THEME_PAGES, loadThemePage } from './theme-pages.mjs';

const clients = [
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

export async function mountComparison(container, { lang = 'en', mode = 'dark' } = {}) {
  const zh = lang.startsWith('zh');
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
      const { app, slug, en, zh: cn } = clients[index];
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
      card.innerHTML = `
        <div class="compare-title">
          <i aria-hidden="true"></i><strong>${app}</strong>
          <a href="../${slug}/">${zh ? page.titleZh : page.title} ↗</a>
        </div>
        <div data-compare-theme="${slug}">
          <div data-ab-role="user"><span class="compare-prompt"></span></div>
          <div data-ab-role="assistant" data-ab-live-turn="true">
            <span class="compare-reply"></span>
            <div class="compare-snippet">
              <div>&lt;/&gt; JavaScript</div>
              <pre><code>chat.setBackdrop({\n  effect: '${recipe.backdrop.effect}'\n})</code></pre>
            </div>
          </div>
          <form data-ab-role="composer">
            <div data-compare-input contenteditable="plaintext-only" role="textbox" aria-multiline="true" spellcheck="false"
              aria-label="${app} ${zh ? '模拟输入' : 'preview message'}" data-placeholder="${zh ? '在这里试打几个字…' : 'Try typing here…'}"></div>
            <div class="compare-controls">
              <span>✦ ${zh ? persona.labelZh : persona.label}</span>
              <button type="submit" aria-label="${zh ? '发送模拟消息' : 'Send preview message'}" disabled>↑</button>
            </div>
          </form>
        </div>`;
      columns.append(card);
      const root = card.querySelector('[data-compare-theme]');
      const input = card.querySelector('[data-compare-input]');
      const prompt = card.querySelector('.compare-prompt');
      const reply = card.querySelector('.compare-reply');
      const form = card.querySelector('form');
      const send = form.querySelector('button');
      prompt.textContent = question;
      reply.textContent = answer;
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
      engine.refresh({ persona: page.previewPersona, mode }).mount();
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

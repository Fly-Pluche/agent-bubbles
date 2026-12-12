import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { DEFAULT_SHARE_BASE, normalizeShareBase } from './share-link.mjs';
import { THEME_PAGES } from './theme-pages.mjs';
import { paintCard } from './card-painter.mjs';

const labels = {
  en: {
    title: 'Share a theme card', close: 'Close', format: 'Image size',
    wide: 'Landscape · 1200 × 630', tall: 'Portrait · 1080 × 1350',
    download: 'Download PNG', copy: 'Copy theme link', copied: 'Theme link copied.',
    alt: 'Theme card with sample messages', manual: 'Copy the selected link.',
    private: 'The PNG uses sample messages and built-in artwork. It leaves out your text, custom images and model rules.',
    rules: 'Anyone with the custom link can read model names and matching rules. Check these before sharing.',
    omitted: 'The link omits wallpapers and custom avatars. Export recipe.json to keep them.',
    linkError: 'This theme cannot be linked. You can still download a PNG.',
    error: 'Could not draw this card. Reopen it to try again.',
  },
  zh: {
    title: '分享主题卡片', close: '关闭', format: '图片尺寸',
    wide: '横版 · 1200 × 630', tall: '竖版 · 1080 × 1350',
    download: '下载 PNG', copy: '复制同款链接', copied: '已复制同款链接。',
    alt: '带有示例对话的主题卡片', manual: '请复制下方选中的链接。',
    private: 'PNG 使用示例对话和内置素材，不含你的输入、自定义图片或模型规则。',
    rules: '拿到自定义链接的人能看到模型名称和匹配规则，分享前请先核对。',
    omitted: '链接省略壁纸和自定义头像。如需保留图片，请导出 recipe.json。',
    linkError: '无法为此配方生成链接，仍可下载 PNG。',
    error: '卡片生成失败，请重新打开后再试。',
  },
};

export async function cardLink(recipe, page, online, shareBase) {
  const base = normalizeShareBase(shareBase) || (online ? new URL('../', import.meta.url).href : DEFAULT_SHARE_BASE);
  const catalog = THEME_PAGES.find(item => item.slug === page?.slug);
  if (catalog) return { href: new URL('themes/' + catalog.slug + '/', base).href, omitted: [] };
  const { hash, omitted } = await encodeShareRecipe(recipe);
  const url = new URL(base);
  url.hash = hash;
  return { href: url.href, omitted };
}

// Each dialog owns its temporary canvas and asynchronously prepared URL.
// A late render may not overwrite another format or a newly opened dialog.
export function openShareCard({ recipe, lang, page, mode, persona, online }) {
  document.getElementById('share-card')?.close();
  const snapshot = normalizeRecipe(recipe, { strict: true });
  const zh = lang?.startsWith('zh');
  const t = labels[zh ? 'zh' : 'en'];
  const catalog = THEME_PAGES.find(item => item.slug === page?.slug);
  const dialog = document.createElement('dialog');
  dialog.id = 'share-card';
  dialog.setAttribute('aria-labelledby', 'card-title');
  dialog.innerHTML = `
    <header><h2 id="card-title">${t.title}</h2><form method="dialog"><button>${t.close}</button></form></header>
    <canvas id="card-preview" role="img" aria-label="${t.alt}"></canvas>
    <div class="card-tools">
      <select id="card-format" aria-label="${t.format}">
        <option value="wide">${t.wide}</option>
        <option value="tall">${t.tall}</option>
      </select>
      <button id="card-copy" disabled>${t.copy}</button>
      <a id="card-download" aria-disabled="true">${t.download}</a>
    </div>
    <p>${t.private}</p>
    <p id="card-warning" hidden></p>
    <p id="card-status" role="status"></p>
    <input id="card-url" readonly hidden aria-label="${t.copy}" dir="ltr">
  `;
  document.body.append(dialog);
  const find = id => dialog.querySelector('#card-' + id);
  const format = find('format'), canvas = find('preview'), save = find('download');
  const copy = find('copy'), status = find('status'), field = find('url');
  let ticket = 0, objectUrl;
  async function update() {
    const request = ++ticket;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    save.removeAttribute('href');
    save.setAttribute('aria-disabled', 'true');
    canvas.setAttribute('aria-busy', 'true');
    try {
      const frame = await paintCard(snapshot, { mode, persona, page: catalog, zh, tall: format.value === 'tall' });
      if (request !== ticket || !dialog.open) return;
      canvas.width = frame.width;
      canvas.height = frame.height;
      canvas.getContext('2d').drawImage(frame, 0, 0);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG unavailable');
      if (request !== ticket || !dialog.open) return;
      objectUrl = URL.createObjectURL(blob);
      save.href = objectUrl;
      save.download = 'agent-bubbles-' + (catalog?.slug || 'custom') + '-' + format.value + '.png';
      save.removeAttribute('aria-disabled');
    } catch {
      if (request === ticket) status.textContent = t.error;
    } finally {
      if (request === ticket) canvas.removeAttribute('aria-busy');
    }
  }

  format.onchange = update;
  dialog.onclose = () => {
    ticket++;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    dialog.remove();
  };
  dialog.showModal();
  update();

  const shareBase = document.querySelector('meta[name=ab-share-base]')?.content;
  cardLink(snapshot, catalog, online, shareBase).then(({ href, omitted }) => {
    if (!dialog.open) return;
    const warning = [!catalog && snapshot.mascot.modelBindings.length > 0 && t.rules, omitted.length > 0 && t.omitted]
      .filter(Boolean).join(' ');
    find('warning').textContent = warning;
    find('warning').hidden = !warning;
    copy.disabled = false;
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(href);
        status.textContent = t.copied;
        field.hidden = true;
      } catch {
        status.textContent = t.manual;
        field.value = href;
        field.hidden = false;
        field.select();
      }
    };
  }).catch(() => { status.textContent = t.linkError; });
  return dialog;
}

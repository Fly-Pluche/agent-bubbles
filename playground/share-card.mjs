import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { DEFAULT_SHARE_BASE, normalizeShareBase } from './share-link.mjs';
import { THEME_PAGES } from './theme-pages.mjs';
import { CARD_FORMATS, paintCard, resolveCardFormat } from './card-painter.mjs';

const FORMAT_ORDER = ['wide', '16:9', '4:3', '1:1', 'tall'];

const labels = {
  en: {
    title: 'Share a theme card', close: 'Close', format: 'Image size', aspectGroup: 'Aspect ratio',
    download: 'Download PNG', copyImage: 'Copy PNG', copy: 'Copy theme link',
    copied: 'Theme link copied.', imageCopied: 'PNG image copied to clipboard.',
    copyImageUnsupported: 'Image clipboard copy is not supported in this browser. Use Download PNG instead.',
    copyImageFailed: 'Could not copy PNG image. Use Download PNG instead.',
    alt: 'Theme card with sample messages', manual: 'Copy the selected link.',
    private: 'The PNG uses sample messages and built-in artwork. It leaves out your text, custom images and model rules.',
    rules: 'Anyone with the custom link can read model names and matching rules. Check these before sharing.',
    omitted: 'The link omits wallpapers and custom avatars. Export recipe.json to keep them.',
    linkError: 'This theme cannot be linked. You can still download a PNG.',
    error: 'Could not draw this card. Reopen it to try again.',
  },
  zh: {
    title: '分享主题卡片', close: '关闭', format: '图片尺寸', aspectGroup: '画幅比例',
    download: '下载 PNG', copyImage: '复制图片', copy: '复制同款链接',
    copied: '已复制同款链接。', imageCopied: '已复制 PNG 图片到剪贴板。',
    copyImageUnsupported: '当前浏览器不支持直接复制图片，请点击「下载 PNG」保存。',
    copyImageFailed: '复制图片失败，请点击「下载 PNG」保存。',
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
export function openShareCard({ recipe, lang, page, mode, persona, online, initialFormat = 'wide' }) {
  document.getElementById('share-card')?.close();
  const snapshot = normalizeRecipe(recipe, { strict: true });
  const zh = lang?.startsWith('zh');
  const t = labels[zh ? 'zh' : 'en'];
  const catalog = THEME_PAGES.find(item => item.slug === page?.slug);
  const initialSpec = resolveCardFormat({ format: initialFormat });

  const dialog = document.createElement('dialog');
  dialog.id = 'share-card';
  dialog.setAttribute('aria-labelledby', 'card-title');

  const optionsMarkup = FORMAT_ORDER.map(id => {
    const spec = CARD_FORMATS[id];
    const label = zh ? spec.labelZh : spec.labelEn;
    return `<option value="${spec.id}">${label}</option>`;
  }).join('');

  const aspectPillsMarkup = FORMAT_ORDER.map(id => {
    const spec = CARD_FORMATS[id];
    const pressed = spec.id === initialSpec.id ? 'true' : 'false';
    return `<button type="button" class="card-aspect-btn" data-card-aspect="${spec.id}" aria-pressed="${pressed}"><span>${spec.pill}</span><small>${spec.width}×${spec.height}</small></button>`;
  }).join('');

  dialog.innerHTML = `
    <header>
      <h2 id="card-title">${t.title}</h2>
      <form method="dialog"><button type="submit">${t.close}</button></form>
    </header>
    <div class="card-aspects" role="group" aria-label="${t.aspectGroup}">${aspectPillsMarkup}</div>
    <canvas id="card-preview" role="img" aria-label="${t.alt}"></canvas>
    <div id="card-meta" class="card-meta" hidden>
      <div id="card-swatches" class="card-swatches"></div>
      <div class="card-badges">
        <span id="card-wcag" class="card-wcag"></span>
        <span id="card-dims" class="card-dims"></span>
      </div>
    </div>
    <div class="card-tools">
      <select id="card-format" aria-label="${t.format}">${optionsMarkup}</select>
      <button type="button" id="card-copy" disabled>${t.copy}</button>
      <button type="button" id="card-copy-image" disabled>${t.copyImage}</button>
      <a id="card-download" aria-disabled="true">${t.download}</a>
    </div>
    <p>${t.private}</p>
    <p id="card-warning" hidden></p>
    <p id="card-status" role="status" aria-live="polite"></p>
    <input id="card-url" readonly hidden aria-label="${t.copy}" dir="ltr">
  `;
  document.body.append(dialog);

  const find = id => dialog.querySelector('#card-' + id);
  const format = find('format'), canvas = find('preview'), save = find('download');
  const copy = find('copy'), copyImage = find('copy-image'), status = find('status'), field = find('url');
  const metaBar = find('meta'), swatchesEl = find('swatches'), wcagEl = find('wcag'), dimsEl = find('dims');
  const aspectButtons = [...dialog.querySelectorAll('[data-card-aspect]')];
  format.value = initialSpec.id;

  let ticket = 0, objectUrl, currentBlob = null;

  function syncAspectButtons() {
    for (const btn of aspectButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.cardAspect === format.value));
    }
  }

  function renderMeta(meta) {
    if (!meta) return;
    swatchesEl.replaceChildren(...meta.swatches.map(item => {
      const chip = document.createElement('span');
      chip.className = 'card-swatch-pill';
      const dot = document.createElement('i');
      dot.style.background = item.color;
      dot.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = item.label;
      chip.append(dot, label);
      return chip;
    }));
    const { grade, ratio } = meta.contrast;
    wcagEl.textContent = `WCAG ${grade} · ${ratio.toFixed(1)}:1`;
    wcagEl.dataset.grade = (grade === 'AAA' || grade === 'AA') ? grade : 'low';
    dimsEl.textContent = `${meta.format.width} × ${meta.format.height}`;
    metaBar.hidden = false;
  }

  async function update() {
    const request = ++ticket;
    syncAspectButtons();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    currentBlob = null;
    save.removeAttribute('href');
    save.setAttribute('aria-disabled', 'true');
    copyImage.disabled = true;
    canvas.setAttribute('aria-busy', 'true');
    try {
      const spec = resolveCardFormat({ format: format.value });
      const frame = await paintCard(snapshot, { mode, persona, page: catalog, zh, format: spec.id });
      if (request !== ticket || !dialog.open) return;
      canvas.width = frame.width;
      canvas.height = frame.height;
      canvas.getContext('2d').drawImage(frame, 0, 0);
      renderMeta(frame.cardMeta);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG unavailable');
      if (request !== ticket || !dialog.open) return;
      currentBlob = blob;
      objectUrl = URL.createObjectURL(blob);
      save.href = objectUrl;
      save.download = 'agent-bubbles-' + (catalog?.slug || 'custom') + '-' + spec.fileTag + '.png';
      save.removeAttribute('aria-disabled');
      copyImage.disabled = false;
    } catch {
      if (request === ticket) status.textContent = t.error;
    } finally {
      if (request === ticket) canvas.removeAttribute('aria-busy');
    }
  }

  format.onchange = update;
  for (const btn of aspectButtons) {
    btn.onclick = () => {
      if (format.value === btn.dataset.cardAspect) return;
      format.value = btn.dataset.cardAspect;
      update();
    };
  }

  copyImage.onclick = async () => {
    if (!currentBlob) return;
    const ClipboardItemCtor = globalThis.ClipboardItem;
    if (!navigator.clipboard?.write || typeof ClipboardItemCtor !== 'function') {
      status.textContent = t.copyImageUnsupported;
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItemCtor({ 'image/png': currentBlob })]);
      status.textContent = t.imageCopied;
      field.hidden = true;
    } catch {
      status.textContent = t.copyImageFailed;
    }
  };

  dialog.onclose = () => {
    ticket++;
    currentBlob = null;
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

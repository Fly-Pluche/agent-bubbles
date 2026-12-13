import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe } from '../src/core/share.mjs';
import { DEFAULT_SHARE_BASE, normalizeShareBase } from './share-link.mjs';
import { THEME_PAGES } from './theme-pages.mjs';
import {
  CARD_FORMATS,
  paintCard,
  resolveCardCliCommand,
  resolveCardFormat,
  resolveCardMode,
} from './card-painter.mjs';

const FORMAT_ORDER = ['wide', '16:9', '4:3', '1:1', 'tall'];

const labels = {
  en: {
    title: 'Share a theme card', close: 'Close', format: 'Image size', aspectGroup: 'Aspect ratio',
    modeGroup: 'Poster layout', modeSingle: 'Single', modeDual: 'Dual Dark+Light',
    download: 'Download PNG', copyImage: 'Copy PNG', copy: 'Copy theme link',
    copyMarkdown: 'Copy Markdown', copiedShort: 'Copied!',
    copied: 'Theme link copied.', imageCopied: 'PNG image copied to clipboard.',
    markdownCopied: 'Markdown embed copied.',
    copyImageUnsupported: 'Image clipboard copy is not supported in this browser. Use Download PNG instead.',
    copyImageFailed: 'Could not copy PNG image. Use Download PNG instead.',
    alt: 'Theme card with sample messages', manual: 'Copy the selected link.',
    manualMarkdown: 'Copy the selected Markdown snippet.',
    markdownFallbackLabel: 'Markdown embed snippet',
    private: 'The PNG uses sample messages and built-in artwork. It leaves out your text, custom images and model rules.',
    rules: 'Anyone with the custom link can read model names and matching rules. Check these before sharing.',
    omitted: 'The link omits wallpapers and custom avatars. Export recipe.json to keep them.',
    linkError: 'This theme cannot be linked. You can still download a PNG.',
    error: 'Could not draw this card. Reopen it to try again.',
    swatchDarkTag: 'Dark', swatchLightTag: 'Light', dualTag: 'Dual',
  },
  zh: {
    title: '分享主题卡片', close: '关闭', format: '图片尺寸', aspectGroup: '画幅比例',
    modeGroup: '海报模式', modeSingle: '单模式', modeDual: '深浅双拼',
    download: '下载 PNG', copyImage: '复制图片', copy: '复制同款链接',
    copyMarkdown: '复制 Markdown', copiedShort: '已复制!',
    copied: '已复制同款链接。', imageCopied: '已复制 PNG 图片到剪贴板。',
    markdownCopied: '已复制 Markdown 嵌入代码。',
    copyImageUnsupported: '当前浏览器不支持直接复制图片，请点击「下载 PNG」保存。',
    copyImageFailed: '复制图片失败，请点击「下载 PNG」保存。',
    alt: '带有示例对话的主题卡片', manual: '请复制下方选中的链接。',
    manualMarkdown: '请复制下方选中的 Markdown 代码。',
    markdownFallbackLabel: 'Markdown 嵌入代码',
    private: 'PNG 使用示例对话和内置素材，不含你的输入、自定义图片或模型规则。',
    rules: '拿到自定义链接的人能看到模型名称和匹配规则，分享前请先核对。',
    omitted: '链接省略壁纸和自定义头像。如需保留图片，请导出 recipe.json。',
    linkError: '无法为此配方生成链接，仍可下载 PNG。',
    error: '卡片生成失败，请重新打开后再试。',
    swatchDarkTag: '深色', swatchLightTag: '浅色', dualTag: '双拼',
  },
};

function sanitizeMarkdownText(text) {
  return String(text || '').replace(/[\r\n\[\]()<>]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function cardDownloadFilename({ page, format, cardMode } = {}) {
  const spec = resolveCardFormat({ format });
  const resolvedMode = resolveCardMode(cardMode);
  const catalog = THEME_PAGES.find(item => item.slug === page?.slug);
  const slug = catalog?.slug || 'custom';
  const suffix = resolvedMode === 'dual' ? '-dual' : '';
  return `agent-bubbles-${slug}-${spec.fileTag}${suffix}.png`;
}

export function buildMarkdownEmbed({ page, href, format, cardMode, cliCommand, zh = false } = {}) {
  const catalog = THEME_PAGES.find(item => item.slug === page?.slug);
  const resolvedMode = resolveCardMode(cardMode);
  const filename = cardDownloadFilename({ page: catalog, format, cardMode: resolvedMode });
  const cli = resolveCardCliCommand(catalog, { cliCommand });
  const safeHref = typeof href === 'string' && /^https?:\/\/\S+$/i.test(href)
    ? href.replaceAll('(', '%28').replaceAll(')', '%29')
    : DEFAULT_SHARE_BASE;
  const title = sanitizeMarkdownText(
    catalog ? (zh ? catalog.titleZh : catalog.title) : (zh ? '自定义主题' : 'Custom Theme'),
  );
  const modeSuffix = resolvedMode === 'dual'
    ? (zh ? '（深浅双拼）' : ' (Dark + Light)')
    : '';
  const alt = `Agent Bubbles — ${title}${modeSuffix}`;
  const cta = zh
    ? `**[在线试玩与二次创作：${title}](${safeHref})** · Agent Bubbles`
    : `**[Try & Remix ${title}](${safeHref})** · Agent Bubbles`;
  return [
    `[![${alt}](./${filename})](${safeHref})`,
    '',
    cta,
    '',
    '```bash',
    cli,
    '```',
  ].join('\n');
}

export async function cardLink(recipe, page, online, shareBase) {
  const base = normalizeShareBase(shareBase) || (online ? new URL('../', import.meta.url).href : DEFAULT_SHARE_BASE);
  const catalog = THEME_PAGES.find(item => item.slug === page?.slug);
  if (catalog) return { href: new URL('themes/' + catalog.slug + '/', base).href, omitted: [] };
  const { hash, omitted } = await encodeShareRecipe(recipe);
  const url = new URL(base);
  url.hash = hash;
  return { href: url.href, omitted };
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key === 'textContent') node.textContent = value;
    else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(value)) node.dataset[dk] = dv;
    } else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child != null) node.append(child);
  }
  return node;
}

function createSwatchChip(item, groupTag = '') {
  const dot = el('i', { 'aria-hidden': 'true' });
  dot.style.background = item.color;
  const text = groupTag ? `${groupTag} · ${item.label}` : item.label;
  return el('span', { className: 'card-swatch-pill' }, dot, el('span', { textContent: text }));
}

// Each dialog owns its temporary canvas and asynchronously prepared URL.
// A late render may not overwrite another format or a newly opened dialog.
export function openShareCard({
  recipe,
  lang,
  page,
  mode,
  persona,
  online,
  initialFormat = 'wide',
  initialCardMode = 'single',
  cliCommand,
}) {
  document.getElementById('share-card')?.close();
  const snapshot = normalizeRecipe(recipe, { strict: true });
  const zh = Boolean(lang?.startsWith('zh'));
  const t = labels[zh ? 'zh' : 'en'];
  const catalog = THEME_PAGES.find(item => item.slug === page?.slug);
  const initialSpec = resolveCardFormat({ format: initialFormat });
  let currentCardMode = resolveCardMode(initialCardMode);

  const dialog = el('dialog', { id: 'share-card', 'aria-labelledby': 'card-title' });

  // Header
  const closeBtn = el('button', { type: 'submit', textContent: t.close });
  const closeForm = el('form', { method: 'dialog' }, closeBtn);
  const header = el('header', {}, el('h2', { id: 'card-title', textContent: t.title }), closeForm);

  // Mode toggle pill (Single / Dual Dark+Light)
  const modeButtons = [
    el('button', {
      type: 'button',
      className: 'card-mode-btn',
      dataset: { cardMode: 'single' },
      'aria-pressed': String(currentCardMode === 'single'),
      textContent: t.modeSingle,
    }),
    el('button', {
      type: 'button',
      className: 'card-mode-btn',
      dataset: { cardMode: 'dual' },
      'aria-pressed': String(currentCardMode === 'dual'),
      textContent: t.modeDual,
    }),
  ];
  const modeSwitch = el(
    'div',
    { className: 'card-mode-switch', role: 'group', 'aria-label': t.modeGroup },
    ...modeButtons,
  );

  // Aspect ratio pills
  const aspectButtons = FORMAT_ORDER.map(id => {
    const spec = CARD_FORMATS[id];
    return el(
      'button',
      {
        type: 'button',
        className: 'card-aspect-btn',
        dataset: { cardAspect: spec.id },
        'aria-pressed': String(spec.id === initialSpec.id),
      },
      el('span', { textContent: spec.pill }),
      el('small', { textContent: `${spec.width}×${spec.height}` }),
    );
  });
  const aspectsBar = el(
    'div',
    { className: 'card-aspects', role: 'group', 'aria-label': t.aspectGroup },
    ...aspectButtons,
  );
  const controlsBar = el('div', { className: 'card-controls' }, modeSwitch, aspectsBar);

  // Preview canvas
  const canvas = el('canvas', { id: 'card-preview', role: 'img', 'aria-label': t.alt });

  // Metadata strip
  const swatchesEl = el('div', { id: 'card-swatches', className: 'card-swatches' });
  const wcagEl = el('span', { id: 'card-wcag', className: 'card-wcag' });
  const wcagLightEl = el('span', { id: 'card-wcag-light', className: 'card-wcag', hidden: true });
  const dimsEl = el('span', { id: 'card-dims', className: 'card-dims' });
  const badgesEl = el('div', { className: 'card-badges' }, wcagEl, wcagLightEl, dimsEl);
  const metaBar = el('div', { id: 'card-meta', className: 'card-meta', hidden: true }, swatchesEl, badgesEl);

  // Action tools
  const format = el(
    'select',
    { id: 'card-format', 'aria-label': t.format },
    ...FORMAT_ORDER.map(id => {
      const spec = CARD_FORMATS[id];
      return el('option', { value: spec.id, textContent: zh ? spec.labelZh : spec.labelEn });
    }),
  );
  format.value = initialSpec.id;

  const copy = el('button', { type: 'button', id: 'card-copy', disabled: true, textContent: t.copy });
  const copyMarkdown = el('button', {
    type: 'button',
    id: 'card-copy-markdown',
    dataset: { action: 'copy-markdown' },
    disabled: true,
    textContent: t.copyMarkdown,
  });
  const copyImage = el('button', { type: 'button', id: 'card-copy-image', disabled: true, textContent: t.copyImage });
  const save = el('a', { id: 'card-download', 'aria-disabled': 'true', textContent: t.download });
  const tools = el('div', { className: 'card-tools' }, format, copy, copyMarkdown, copyImage, save);

  // Notes, status & accessible manual copy fallbacks
  const privacyNote = el('p', { textContent: t.private });
  const warningEl = el('p', { id: 'card-warning', hidden: true });
  const status = el('p', { id: 'card-status', role: 'status', 'aria-live': 'polite' });
  const field = el('input', { id: 'card-url', readonly: true, hidden: true, 'aria-label': t.copy, dir: 'ltr' });
  const markdownFallback = el('textarea', {
    id: 'card-markdown-fallback',
    readonly: true,
    hidden: true,
    rows: '5',
    'aria-label': t.markdownFallbackLabel,
    dir: 'ltr',
  });

  dialog.append(header, controlsBar, canvas, metaBar, tools, privacyNote, warningEl, status, field, markdownFallback);
  document.body.append(dialog);

  let ticket = 0;
  let objectUrl = null;
  let currentBlob = null;
  let shareHref = null;
  let mdFeedbackTimer = null;

  function syncButtons() {
    for (const btn of aspectButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.cardAspect === format.value));
    }
    for (const btn of modeButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.cardMode === currentCardMode));
    }
  }

  function renderMeta(meta) {
    if (!meta) return;
    if (meta.cardMode === 'dual' && meta.dualSwatches && meta.dualContrast) {
      const darkChips = meta.dualSwatches.dark.map((item, idx) =>
        createSwatchChip(item, idx === 0 ? t.swatchDarkTag : ''));
      const lightChips = meta.dualSwatches.light.map((item, idx) =>
        createSwatchChip(item, idx === 0 ? t.swatchLightTag : ''));
      swatchesEl.replaceChildren(...darkChips, ...lightChips);

      const d = meta.dualContrast.dark;
      const l = meta.dualContrast.light;
      wcagEl.textContent = `${t.swatchDarkTag} ${d.grade} · ${d.ratio.toFixed(1)}:1`;
      wcagEl.dataset.grade = (d.grade === 'AAA' || d.grade === 'AA') ? d.grade : 'low';
      wcagLightEl.textContent = `${t.swatchLightTag} ${l.grade} · ${l.ratio.toFixed(1)}:1`;
      wcagLightEl.dataset.grade = (l.grade === 'AAA' || l.grade === 'AA') ? l.grade : 'low';
      wcagLightEl.hidden = false;
      dimsEl.textContent = `${meta.format.width} × ${meta.format.height} · ${t.dualTag}`;
    } else {
      swatchesEl.replaceChildren(...meta.swatches.map(item => createSwatchChip(item)));
      const { grade, ratio } = meta.contrast;
      wcagEl.textContent = `WCAG ${grade} · ${ratio.toFixed(1)}:1`;
      wcagEl.dataset.grade = (grade === 'AAA' || grade === 'AA') ? grade : 'low';
      wcagLightEl.hidden = true;
      wcagLightEl.textContent = '';
      dimsEl.textContent = `${meta.format.width} × ${meta.format.height}`;
    }
    metaBar.hidden = false;
  }

  async function update() {
    const request = ++ticket;
    syncButtons();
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
      const frame = await paintCard(snapshot, {
        mode,
        persona,
        page: catalog,
        zh,
        format: spec.id,
        cardMode: currentCardMode,
        cliCommand,
      });
      if (request !== ticket || !dialog.open) return;
      canvas.width = frame.width;
      canvas.height = frame.height;
      canvas.dataset.abFormat = frame.dataset.abFormat || spec.id;
      canvas.dataset.abCardMode = frame.dataset.abCardMode || currentCardMode;
      canvas.dataset.abCli = frame.dataset.abCli || '';
      canvas.getContext('2d').drawImage(frame, 0, 0);
      renderMeta(frame.cardMeta);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG unavailable');
      if (request !== ticket || !dialog.open) return;
      currentBlob = blob;
      objectUrl = URL.createObjectURL(blob);
      save.href = objectUrl;
      save.download = cardDownloadFilename({ page: catalog, format: spec.id, cardMode: currentCardMode });
      save.removeAttribute('aria-disabled');
      copyImage.disabled = false;
    } catch {
      if (request === ticket) status.textContent = t.error;
    } finally {
      if (request === ticket) canvas.removeAttribute('aria-busy');
    }
  }

  format.addEventListener('change', update);
  for (const btn of aspectButtons) {
    btn.addEventListener('click', () => {
      if (format.value === btn.dataset.cardAspect) return;
      format.value = btn.dataset.cardAspect;
      update();
    });
  }
  for (const btn of modeButtons) {
    btn.addEventListener('click', () => {
      const next = resolveCardMode(btn.dataset.cardMode);
      if (currentCardMode === next) return;
      currentCardMode = next;
      update();
    });
  }

  copyImage.addEventListener('click', async () => {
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
      markdownFallback.hidden = true;
    } catch {
      status.textContent = t.copyImageFailed;
    }
  });

  copyMarkdown.addEventListener('click', async () => {
    if (!shareHref) return;
    const snippet = buildMarkdownEmbed({
      page: catalog,
      href: shareHref,
      format: format.value,
      cardMode: currentCardMode,
      cliCommand,
      zh,
    });
    try {
      await navigator.clipboard.writeText(snippet);
      status.textContent = t.markdownCopied;
      field.hidden = true;
      markdownFallback.hidden = true;
      copyMarkdown.textContent = t.copiedShort;
      copyMarkdown.dataset.copied = 'true';
      if (mdFeedbackTimer) clearTimeout(mdFeedbackTimer);
      mdFeedbackTimer = setTimeout(() => {
        copyMarkdown.textContent = t.copyMarkdown;
        delete copyMarkdown.dataset.copied;
        mdFeedbackTimer = null;
      }, 1800);
    } catch {
      status.textContent = t.manualMarkdown;
      field.hidden = true;
      markdownFallback.value = snippet;
      markdownFallback.hidden = false;
      markdownFallback.select();
    }
  });

  dialog.addEventListener('close', () => {
    ticket++;
    currentBlob = null;
    if (mdFeedbackTimer) {
      clearTimeout(mdFeedbackTimer);
      mdFeedbackTimer = null;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    dialog.remove();
  });
  dialog.showModal();
  update();

  const shareBase = document.querySelector('meta[name=ab-share-base]')?.content;
  cardLink(snapshot, catalog, online, shareBase).then(({ href, omitted }) => {
    if (!dialog.open) return;
    shareHref = href;
    const warning = [!catalog && snapshot.mascot.modelBindings.length > 0 && t.rules, omitted.length > 0 && t.omitted]
      .filter(Boolean).join(' ');
    warningEl.textContent = warning;
    warningEl.hidden = !warning;
    copy.disabled = false;
    copyMarkdown.disabled = false;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(href);
        status.textContent = t.copied;
        field.hidden = true;
        markdownFallback.hidden = true;
      } catch {
        status.textContent = t.manual;
        markdownFallback.hidden = true;
        field.value = href;
        field.hidden = false;
        field.select();
      }
    });
  }).catch(() => { status.textContent = t.linkError; });
  return dialog;
}

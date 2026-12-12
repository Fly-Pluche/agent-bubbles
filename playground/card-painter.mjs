// The export is a poster, never a screenshot. Nothing is read from the active
// conversation. Resolve the original engine's tokens on a separate safe sample.
import { createBubbleEngine } from '../src/core/engine.mjs';
import { BUILTIN_MODEL_BINDINGS, EXTRA_MODEL_BINDINGS } from '../src/modules/mascot/matcher.mjs';
import { browserBuiltinAvatars } from '../src/modules/mascot/builtin-assets.mjs';
import { renderChibiSvg } from '../src/personas/chibi-svg.mjs';
import { I18N } from './i18n.mjs';
import { swatchColors } from './swatches.mjs';
import { evaluateRecipeContrast } from './remix.mjs';

export const CARD_FORMATS = Object.freeze({
  wide: {
    id: 'wide',
    fileTag: 'wide',
    width: 1200,
    height: 630,
    pill: '1.91:1',
    labelEn: 'Landscape OG · 1200 × 630',
    labelZh: '横版封面 · 1200 × 630',
  },
  '16:9': {
    id: '16:9',
    fileTag: '16x9',
    width: 1200,
    height: 675,
    pill: '16:9',
    labelEn: '16:9 Social / GitHub / X · 1200 × 675',
    labelZh: '16:9 社交横屏 · 1200 × 675',
  },
  '4:3': {
    id: '4:3',
    fileTag: '4x3',
    width: 1200,
    height: 900,
    pill: '4:3',
    labelEn: '4:3 Editorial / XHS / Bilibili · 1200 × 900',
    labelZh: '4:3 图文 / 小红书 / B站 · 1200 × 900',
  },
  '1:1': {
    id: '1:1',
    fileTag: '1x1',
    width: 1080,
    height: 1080,
    pill: '1:1',
    labelEn: '1:1 Square Showcase · 1080 × 1080',
    labelZh: '1:1 方形展示卡 · 1080 × 1080',
  },
  tall: {
    id: 'tall',
    fileTag: 'tall',
    width: 1080,
    height: 1350,
    pill: '4:5',
    labelEn: 'Portrait · 1080 × 1350',
    labelZh: '竖版海报 · 1080 × 1350',
  },
});

export function resolveCardFormat({ format, aspect, tall } = {}) {
  const key = format || aspect;
  if (key && Object.hasOwn(CARD_FORMATS, key)) return CARD_FORMATS[key];
  return tall ? CARD_FORMATS.tall : CARD_FORMATS.wide;
}

const models = [...BUILTIN_MODEL_BINDINGS, ...EXTRA_MODEL_BINDINGS];
const embedded = css => css.match(/url\("(data:image\/(?:svg\+xml|webp)[^"]+)"\)/)?.[1];

function materials(recipe, mode, model) {
  const root = document.createElement('div');
  root.hidden = true;
  root.inert = true;
  const roles = ['user', 'assistant', 'composer'];
  for (const role of roles) {
    const node = document.createElement('div');
    node.dataset.abRole = role;
    root.append(node);
  }
  const clean = {
    ...recipe, mode, status: 'idle', persona: 'auto',
    backdrop: { ...recipe.backdrop, wallpaper: '', ambient: 'none' },
    mascot: { enabled: false, modelBindings: EXTRA_MODEL_BINDINGS },
  };
  const engine = createBubbleEngine(root, { recipe: clean, observe: false });
  document.body.append(root);
  try {
    engine.refresh({ persona: model.id }).mount();
    const result = {};
    for (const role of roles) {
      const el = root.querySelector('[data-ab-role="' + role + '"]');
      const style = getComputedStyle(el);
      const read = name => style.getPropertyValue('--ab-' + name).trim();
      result[role] = {
        active: el.dataset.abSurface === 'active',
        start: read('stop1'), end: read('stop2'), line: style.borderTopColor, ink: style.color,
        radii: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(c => parseFloat(style['border' + c + 'Radius']) || 0),
        border: el.dataset.abBorder,
      };
    }
    const particles = root.querySelector('[data-ab-particles]');
    if (particles) result.scene = embedded(getComputedStyle(particles, '::before').backgroundImage)
      || embedded(particles.style.getPropertyValue('--ab-vista'));
    for (const id of ['qq-tail', 'qq-ear', 'qq-charm', 'sakura-blossom', 'sakura-twig', 'snow-snowman']) {
      result[id] = embedded(getComputedStyle(root).getPropertyValue('--ab-' + id));
    }
    return result;
  } finally {
    engine.destroy();
    root.remove();
  }
}

async function picture(src) {
  if (!src) return null;
  const image = new Image();
  image.src = src;
  try { await image.decode(); return image; } catch { return null; }
}

function mix(a, b, ratio) {
  return 'color-mix(in srgb, ' + a + ' ' + (1 - ratio) * 100 + '%, ' + b + ')';
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  for (const [dx, dy] of [[.67, 0], [0, 1], [-.67, 0], [0, -1]]) {
    ctx.quadraticCurveTo(x, y, x + dx * r, y + dy * r);
  }
  ctx.fill();
}

function scatter(ctx, effect, count, x, y, w, h, color) {
  let seed = 137;
  const rand = () => (seed = Math.imul(16807, seed) >>> 0) / 4294967296;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = ctx.shadowColor = color;
  for (let i = 0; i < count; i++) {
    const a = x + rand() * w, b = y + rand() * h;
    const r = 1 + rand() * 5;
    ctx.globalAlpha = .3 + rand() * .62;
    ctx.beginPath();
    if (['sakura-rain', 'sakura-burst', 'kyoto-autumn', 'maple-fall'].includes(effect)) {
      ctx.ellipse(a, b, r * 1.75, r * .75, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    } else if (['bubble-rise', 'liquid-glass', 'whale-fall'].includes(effect)) {
      ctx.arc(a, b, r * 1.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillRect(a - r, b - r, 2, 2);
    } else if (effect === 'tokyo-rain' || effect === 'neon-pulse') {
      ctx.moveTo(a, b); ctx.lineTo(a - r, b + r * 5); ctx.stroke();
    } else if (effect === 'pixel-pop') {
      ctx.fillRect(a, b, r, r);
    } else if (effect === 'sparkles' || (i % 4 === 0 && effect === 'starlight')) {
      star(ctx, a, b, r * 2.1);
    } else {
      ctx.shadowBlur = effect === 'firefly-forest' ? 12 : 4;
      ctx.arc(a, b, r * .5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

const font = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';

const dialogue = {
  starship: ['Where are we headed?', 'Past the last star on the map.', '下一站去哪里？', '去星图边缘，最亮的那颗星。'],
  'whale-fall': ['Did you hear that?', 'A whale is singing below us.', '听见了吗？', '是深海里的鲸，在和我们打招呼。'],
  'tokyo-rain': ['Is it still raining?', 'Look at the lights on the pavement.', '东京的雨停了吗？', '还没。街上的霓虹都落进了水里。'],
  'kyoto-autumn': ['Where did this leaf come from?', 'A little temple garden in Kyoto.', '这片红叶从哪里来？', '京都的一座小庭院，我替你留的。'],
  'firefly-forest': ['Who lit up the woods?', 'A thousand tiny fireflies.', '是谁点亮了森林？', '一千只提着小灯的萤火虫。'],
  'liquid-glass': ['Can you catch the light?', 'Only for a moment, in a bubble.', '能把光留下来吗？', '试试看，把它装进一颗泡泡里。'],
  'sakura-rain': ['Can the cursor bloom?', 'Yes. Type a few words and see.', '光标也可以开花吗？', '当然，敲几个字，花就开了。'],
  snowfall: ['How deep is the snow?', 'Just enough to dust the keys.', '今天的雪下得大吗？', '刚刚好，够在键盘上落薄薄一层。'],
  starlight: ['Are those shooting stars?', 'Quick, make a wish.', '那是流星吗？', '快许个愿，趁星光还在。'],
  none: ['Can I give my chat a new look?', 'Of course. Try this one on for size.', '聊天窗口可以换个样子吗？', '当然。试试这套主题吧！'],
};

export async function paintCard(recipe, { mode, persona, page, zh, tall, format, aspect } = {}) {
  const spec = resolveCardFormat({ format, aspect, tall });
  const { surface, backdrop, typingFx, mascot, ornaments, policy } = recipe;
  const selected = mascot.bindMode === 'single' ? mascot.singlePersona :
    recipe.persona === 'auto' ? (persona || page?.previewPersona) : recipe.persona;
  const model = models.find(m => m.id === selected) || models[0];
  const dark = (recipe.mode === 'auto' ? mode || page?.previewMode : recipe.mode) === 'dark';
  const effectiveMode = dark ? 'dark' : 'light';
  const paint = materials(recipe, effectiveMode, model);
  const contrast = evaluateRecipeContrast(recipe, { mode: effectiveMode, persona: model.id });

  const showAssistant = mascot.enabled && paint.assistant.active && mascot.assistantPlacement !== 'off';
  const showComposer = mascot.enabled && paint.composer.active && mascot.composerPlacement !== 'off';
  const hasAvatar = showAssistant || showComposer;
  if (hasAvatar) paint.avatar = mascot.assetPack === 'builtin-chibi' && browserBuiltinAvatars()[model.id]?.idle;
  const images = {};
  const artwork = ['scene', 'avatar', {
    'persona-ears': 'qq-ear', 'snow-drift': 'snow-snowman', 'sakura-twig': 'sakura-twig',
  }[ornaments.composerTop], {
    'persona-charm': 'qq-charm', 'sakura-blossom': 'sakura-blossom',
  }[ornaments.cornerCharm], ornaments.tail === 'persona-chibi' && 'qq-tail'];
  await Promise.all(artwork.filter(Boolean).map(async key => {
    images[key] = await picture(paint[key]);
  }));
  if (hasAvatar && !images.avatar) {
    images.avatar = await picture('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderChibiSvg(model.id, 'idle')));
  }

  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  const isTall = spec.id === 'tall';
  const width = isTall ? 720 : spec.width;
  const height = isTall ? 900 : spec.height;
  if (isTall) ctx.scale(1.5, 1.5);

  const [swatch, mid, theme] = swatchColors(page?.id || surface.palette, recipe.basePreset);
  const accent = surface.colorSource === 'custom' ? surface.accent : theme;
  const bg = mix(dark ? '#090c18' : '#fffefd', swatch, .22);
  const ink = dark ? '#fcfaff' : '#1c1933';
  const highlight = mix(accent, ink, dark ? .22 : .51);
  const tint = mix(accent, dark ? '#141425' : '#fff', .88);
  const muted = mix(ink, bg, .29);
  const stage = dark ? mix(bg, accent, .055) : mix('#ffffff', swatch, .08);

  const liveSwatches = [
    { key: 'canvas', label: zh ? '画布' : 'Canvas', color: bg },
    { key: 'user', label: zh ? '用户' : 'User', color: paint.user.active ? (paint.user.start || mid) : mix(stage, ink, .1) },
    { key: 'assistant', label: zh ? '回复' : 'Reply', color: paint.assistant.active ? (paint.assistant.end || paint.assistant.start || tint) : mix(stage, ink, .05) },
    { key: 'accent', label: zh ? '强调' : 'Accent', color: accent },
  ];

  function box(x, y, w, h, radius, fill, stroke, lineWidth = 1) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }
  function stamp(id, x, y, w, h) {
    if (images[id]) ctx.drawImage(images[id], x, y, w, h);
  }
  function type(line, x, y, size, color, weight = 550, max = width, family = font) {
    ctx.font = weight + ' ' + size + 'px ' + family;
    ctx.fillStyle = color;
    ctx.fillText(line, x, y, max);
    return Math.min(max, ctx.measureText(line).width);
  }
  function measure(line, size, weight = 550, family = font) {
    ctx.font = weight + ' ' + size + 'px ' + family;
    return ctx.measureText(line).width;
  }
  function glow(x, y, radius, color, opacity) {
    const haze = ctx.createRadialGradient(x, y, 0, x, y, radius);
    haze.addColorStop(0, color); haze.addColorStop(1, 'transparent');
    ctx.globalAlpha = opacity;
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  // Background atmosphere
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  glow(width * .86, height * .18, width * .68, accent, dark ? .4 : .29);
  glow(width * .25, height, width * .51, mid, dark ? .25 : .36);
  if (backdrop.effect !== 'none') {
    scatter(ctx, backdrop.effect, Math.round(120 * backdrop.intensity), 0, 0, width, height, accent);
  }
  if (surface.shape === 'pixel' || surface.palette === 'journal' || backdrop.ambient === 'dot-grid') {
    ctx.fillStyle = mix(bg, ink, .16);
    for (let x = 10; x < width; x += 18) for (let y = 10; y < height; y += 18) ctx.fillRect(x, y, 1.4, 1.4);
  }

  const title = page ? (zh ? page.titleZh : page.title) : (zh ? '我的主题' : 'My chat theme');
  const labels = I18N[zh ? 'zh' : 'en'].options;
  const effects = [backdrop.effect, policy.scope !== 'bubbles-only' && typingFx.effect,
    ornaments.innerFx, ornaments.cornerCharm, surface.composer.shape, surface.shape].filter(id =>
    id && id !== 'none' && id !== page?.id).slice(0, 2);
  const subtitle = effects.map(id => labels[id] || id).join('  ·  ');
  // Never place an editor URL, private origin or custom recipe token in the image.
  const publicUrl = 'fly-pluche.github.io/agent-bubbles/' + (page ? 'themes/' + page.slug + '/' : 'market/');
  const modeText = dark ? (zh ? '深色模式' : 'Dark') : (zh ? '浅色模式' : 'Light');
  const wcagPass = contrast.grade === 'AAA' || contrast.grade === 'AA';
  const wcagText = 'WCAG ' + contrast.grade + ' · ' + contrast.ratio.toFixed(1) + ':1';

  function drawBrand(x, y) {
    box(x + 10, y, 34, 24, [10, 10, 2, 10], accent);
    box(x, y + 10, 34, 24, [10, 10, 10, 2], ink, bg, 2);
    type('Agent Bubbles', x + 59, y + 27, 27, ink, 730);
  }

  function drawPill(x, y, text, {
    align = 'left',
    fontSize = 14,
    pillH = 30,
    fill = mix(bg, ink, .1),
    stroke = mix(bg, ink, .24),
    textColor = ink,
    dotColor = null,
  } = {}) {
    const textW = measure(text, fontSize, 660);
    const dotSpace = dotColor ? 15 : 0;
    const w = Math.ceil(textW + dotSpace + 24);
    const drawX = align === 'right' ? x - w : x;
    box(drawX, y, w, pillH, pillH / 2, fill, stroke, 1.2);
    if (dotColor) {
      ctx.beginPath();
      ctx.arc(drawX + 14, y + pillH / 2, 4, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
    }
    type(text, drawX + 12 + dotSpace, y + pillH / 2 + fontSize * 0.36, fontSize, textColor, 660, w - 16);
    return { x: drawX, y, w, h: pillH };
  }

  function drawMetaPills(x, y, { align = 'left', fontSize = 13.5, pillH = 30 } = {}) {
    const wcagFill = wcagPass
      ? (dark ? mix('#1c7c5c', bg, .58) : mix('#dcfce7', '#ffffff', .2))
      : (dark ? mix('#8c5319', bg, .55) : mix('#fef3c7', '#ffffff', .15));
    const wcagStroke = wcagPass
      ? (dark ? mix('#3ee6b3', bg, .45) : mix('#15803d', '#ffffff', .52))
      : (dark ? mix('#fbbf24', bg, .42) : mix('#b45309', '#ffffff', .48));
    const wcagTextColor = wcagPass
      ? (dark ? '#d9fff2' : '#0f5132')
      : (dark ? '#fef3c7' : '#78350f');
    const wcagDot = wcagPass
      ? (dark ? '#45ebb8' : '#16a34a')
      : (dark ? '#fbbf24' : '#d97706');
    const modeFill = mix(bg, ink, dark ? .11 : .07);
    const modeStroke = mix(bg, ink, .22);
    if (align === 'right') {
      const m = drawPill(x, y, modeText, { align: 'right', fontSize, pillH, fill: modeFill, stroke: modeStroke, textColor: muted });
      const w = drawPill(m.x - 10, y, wcagText, { align: 'right', fontSize, pillH, fill: wcagFill, stroke: wcagStroke, textColor: wcagTextColor, dotColor: wcagDot });
      return { left: w.x, right: m.x + m.w, height: pillH };
    }
    const w = drawPill(x, y, wcagText, { align: 'left', fontSize, pillH, fill: wcagFill, stroke: wcagStroke, textColor: wcagTextColor, dotColor: wcagDot });
    const m = drawPill(w.x + w.w + 10, y, modeText, { align: 'left', fontSize, pillH, fill: modeFill, stroke: modeStroke, textColor: muted });
    return { left: w.x, right: m.x + m.w, height: pillH };
  }

  function drawSwatchBar(x, y, totalW, pillH = 34) {
    const gap = 8;
    const itemW = Math.floor((totalW - gap * (liveSwatches.length - 1)) / liveSwatches.length);
    const dotSize = pillH >= 36 ? 18 : 15;
    const fontSize = pillH >= 36 ? 13.5 : 12.5;
    const pillFill = mix(bg, ink, dark ? .085 : .055);
    const pillStroke = mix(bg, ink, .18);
    const dotStroke = mix(ink, bg, .65);
    liveSwatches.forEach((item, i) => {
      const ix = x + i * (itemW + gap);
      box(ix, y, itemW, pillH, pillH / 2, pillFill, pillStroke, 1);
      box(ix + 8, y + (pillH - dotSize) / 2, dotSize, dotSize, dotSize / 2, item.color, dotStroke, 1.2);
      type(item.label, ix + 14 + dotSize, y + pillH / 2 + fontSize * 0.36, fontSize, ink, 610, itemW - dotSize - 22);
    });
  }

  function drawChatStage(stageX, stageY, stageW, stageH) {
    ctx.save();
    ctx.translate(stageX, stageY);
    ctx.shadowColor = '#04051242'; ctx.shadowBlur = 48; ctx.shadowOffsetY = 22;
    box(0, 0, stageW, stageH, 31, stage);
    ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0;
    ctx.save();
    ctx.clip();
    const scene = images.scene;
    if (scene) {
      const artWidth = Math.round(stageW * 0.703);
      const dimensions = decodeURIComponent(paint.scene).match(/viewBox=['"]0 0 (\d+) (\d+)/);
      const artHeight = dimensions ? artWidth * dimensions[2] / dimensions[1] : Math.round(stageH * 0.32);
      ctx.drawImage(scene, 0, 0, artWidth, artHeight);
    }
    if (backdrop.effect !== 'none') {
      scatter(ctx, backdrop.effect, Math.round(68 * backdrop.intensity * (stageW / 620)), 0, 0, stageW, stageH, accent);
    }
    ctx.restore();
    box(0, 0, stageW, stageH, 31, null, mix(stage, ink, .22), 1.4);

    function bubble(role, x, y, w, h) {
      if (!paint[role].active) {
        paint[role].ink = ink;
        box(x, y, w, h, 18, mix(stage, ink, .06), mix(stage, ink, .18));
        return;
      }
      const { start, end, radii, border, line } = paint[role];
      const fill = ctx.createLinearGradient(x, y, x + w, y + h);
      fill.addColorStop(0, start || tint); fill.addColorStop(1, end || tint);
      const radius = radii.map(r => r * 1.5);
      ctx.save();
      if (border === 'glow-thin') { ctx.shadowBlur = 12; ctx.shadowColor = mix(accent, 'transparent', .68); }
      box(x, y, w, h, radius, fill, border === 'none' ? null : line, border === 'pixel' ? 4 : 1.5);
      if (border === 'double' || ornaments.innerFx === 'paper-stitch') {
        if (ornaments.innerFx === 'paper-stitch') ctx.setLineDash([4, 4]);
        box(x + 5, y + 5, w - 10, h - 10, radius.map(r => Math.max(0, r - 5)), null, line);
      }
      ctx.restore();
      if (ornaments.cornerCharm === 'sakura-blossom') stamp('sakura-blossom', x + w - 27, y - 13, 30, 30);
      if (ornaments.cornerCharm === 'washi-tape') box(x + w / 2 - 32, y - 5, 64, 12, 1, mix(accent, '#f1dcbb', .45));
      if (ornaments.cornerCharm === 'persona-charm') stamp('qq-charm', x - 14, y + h - 24, 32, 28);
      if (ornaments.tail === 'persona-chibi' && role !== 'composer') stamp('qq-tail', x + w - 9, y - 14, 38, 34);
    }

    const padX = Math.round(stageW * 0.068);
    const compH = 69;
    const compY = stageH - compH - 34;
    const compW = stageW - padX * 2;
    const userW = Math.min(Math.round(stageW * 0.603), 520);
    const userH = 65;
    const userX = stageW - padX - userW;
    const userY = Math.max(76, Math.round(stageH * 0.19));
    const asstW = Math.min(Math.round(stageW * 0.772), 740);
    const asstH = Math.min(136, Math.max(120, Math.round(stageH * 0.24)));
    const asstX = padX;
    const asstY = Math.min(compY - asstH - 78, Math.max(userY + userH + 34, Math.round(stageH * 0.39)));

    const sample = dialogue[backdrop.effect] ?? dialogue.none;
    const prompt = sample[zh ? 2 : 0];
    bubble('user', userX, userY, userW, userH);
    type(prompt, userX + 23, userY + 41, 21, paint.user.ink, 520, userW - 44);

    bubble('assistant', asstX, asstY, asstW, asstH);
    const size = Math.min(87, 71 * mascot.scale);
    const nameX = showAssistant ? asstX + size + 26 : asstX + 26;
    if (showAssistant) stamp('avatar', asstX + 17, asstY + 35 - size, size, size);
    type(model.name, nameX, asstY + 34, 19, paint.assistant.ink, 700, Math.min(260, asstW - (nameX - asstX) - 24));
    const response = sample[zh ? 3 : 1];
    type(response, asstX + 26, asstY + 91, 23, paint.assistant.ink, 500, asstW - 52);

    if (paint.composer.active) {
      if (ornaments.composerTop === 'sakura-twig') stamp('sakura-twig', compXOr(compX(), 19), compY - 35, 112, 46);
      if (ornaments.composerTop === 'persona-ears') stamp('qq-ear', compXOr(compX(), 22), compY - 23, 79, 32);
      if (ornaments.composerTop === 'snow-drift') stamp('snow-snowman', compXOr(compX(), 26), compY - 47, 51, 57);
    }
    function compX() { return padX; }
    function compXOr(base, offset) { return base + offset; }

    bubble('composer', padX, compY, compW, compH);
    if (showComposer) {
      const avX = mascot.composerPlacement === 'top-left' ? padX + 19 : padX + compW - 25 - size;
      stamp('avatar', avX, compY + 8 - size, size, size);
    }
    const message = zh ? '你好，世界' : 'Hello, world';
    const caret = padX + 34 + type(message, padX + 27, compY + 43, 21, paint.composer.ink, 530, compW - 140);
    box(caret, compY + 22, 2, 26, 0, paint.composer.ink);
    if (typingFx.effect !== 'none' && policy.scope !== 'bubbles-only') {
      scatter(ctx, typingFx.effect, Math.ceil(10 * typingFx.intensity), caret + 6, compY - 11, 57, 43,
        typingFx.palette === 'custom' ? typingFx.accent : accent);
    }
    const sendX = padX + compW - 63;
    const sendY = compY + 13;
    box(sendX, sendY, 43, 43, 22, highlight);
    ctx.beginPath();
    ctx.moveTo(sendX + 21, sendY + 32); ctx.lineTo(sendX + 21, sendY + 11);
    ctx.moveTo(sendX + 12, sendY + 20); ctx.lineTo(sendX + 21, sendY + 11); ctx.lineTo(sendX + 30, sendY + 20);
    ctx.lineWidth = 2.8; ctx.strokeStyle = bg; ctx.stroke();
    ctx.restore();
  }

  // Format-specific editorial compositions
  if (spec.id === 'wide' || spec.id === '16:9') {
    const textX = 60;
    const leftW = 426;
    drawBrand(textX, 45);
    const lines = title.split(' ');
    const breakAt = lines.length > 1 ? Math.ceil(lines.length / 2) : 1;
    const words = !zh && lines.length > 1 && title.length > 11
      ? [lines.slice(0, breakAt).join(' '), lines.slice(breakAt).join(' ')]
      : [title];
    const baseline = spec.id === '16:9' ? (words.length > 1 ? 236 : 276) : (words.length > 1 ? 222 : 258);
    for (const [i, line] of words.entries()) type(line, textX, baseline + i * 74, zh ? 72 : 64, ink, 760, leftW);
    const subtitleY = baseline + (words.length - 1) * 74 + 48;
    type(subtitle, textX + 2, subtitleY, 22, highlight, 620, leftW);

    const metaY = spec.id === '16:9' ? 476 : 444;
    drawMetaPills(textX, metaY, { align: 'left', fontSize: 13.5, pillH: 30 });
    drawSwatchBar(textX, metaY + 46, leftW, 34);
    type(publicUrl, textX, height - 28, 15, muted, 550, leftW + 10);

    const stageH = spec.id === '16:9' ? 560 : 520;
    const stageY = Math.round((height - stageH) / 2);
    drawChatStage(525, stageY, 620, stageH);
  } else if (spec.id === '4:3') {
    // 1200 x 900 Editorial / Xiaohongshu / Bilibili Card
    const marginX = 64;
    const innerW = width - marginX * 2;
    drawBrand(marginX, 44);
    drawMetaPills(width - marginX, 46, { align: 'right', fontSize: 14, pillH: 32 });
    type(title, marginX, 158, zh ? 64 : 58, ink, 760, 620);
    type(subtitle, marginX + 2, 198, 22, highlight, 620, 620);
    drawSwatchBar(width - marginX - 440, 148, 440, 38);
    drawChatStage(marginX, 236, innerW, 566);
    type(publicUrl, marginX, 856, 17, muted, 550, 740);
    drawPill(width - marginX, 834, zh ? '4:3 图文卡片' : '4:3 Editorial', {
      align: 'right', fontSize: 13, pillH: 28,
      fill: mix(bg, ink, .08), stroke: mix(bg, ink, .18), textColor: muted,
    });
  } else if (spec.id === '1:1') {
    // 1080 x 1080 Square Showcase Card
    const marginX = 64;
    const innerW = width - marginX * 2;
    drawBrand(marginX, 48);
    drawMetaPills(width - marginX, 50, { align: 'right', fontSize: 14, pillH: 32 });
    type(title, marginX, 166, zh ? 66 : 60, ink, 760, innerW);
    type(subtitle, marginX + 2, 212, 23, highlight, 620, innerW);
    drawChatStage(marginX, 252, innerW, 616);
    drawSwatchBar(marginX, 908, 480, 38);
    drawPill(width - marginX, 913, zh ? '1:1 方形展示' : '1:1 Showcase', {
      align: 'right', fontSize: 13.5, pillH: 30,
      fill: mix(bg, ink, .08), stroke: mix(bg, ink, .18), textColor: muted,
    });
    type(publicUrl, marginX, 1022, 18, muted, 550, innerW);
  } else {
    // 1080 x 1350 Portrait Card (logical 720 x 900 @ 1.5x)
    const textX = 52;
    const innerW = width - textX * 2;
    drawBrand(textX, 40);
    drawMetaPills(width - textX, 42, { align: 'right', fontSize: 12.5, pillH: 28 });
    type(title, textX, 158, zh ? 66 : 60, ink, 760, innerW);
    type(subtitle, textX + 2, 206, 22, highlight, 620, innerW);
    drawChatStage(textX, 244, innerW, 520);
    drawSwatchBar(textX, 790, innerW, 36);
    type(publicUrl, textX, 868, 17, muted, 550, innerW);
  }

  canvas.dataset.abFormat = spec.id;
  canvas.dataset.abWcagGrade = contrast.grade;
  canvas.dataset.abWcagRatio = contrast.ratio.toFixed(1);
  canvas.cardMeta = {
    format: spec,
    contrast,
    swatches: liveSwatches,
    dark,
  };
  return canvas;
}

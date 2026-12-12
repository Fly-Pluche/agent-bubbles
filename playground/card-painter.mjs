// The export is a poster, never a screenshot. Nothing is read from the active
// conversation. Resolve the original engine's tokens on a separate safe sample.
import { createBubbleEngine } from '../src/core/engine.mjs';
import { BUILTIN_MODEL_BINDINGS, EXTRA_MODEL_BINDINGS } from '../src/modules/mascot/matcher.mjs';
import { browserBuiltinAvatars } from '../src/modules/mascot/builtin-assets.mjs';
import { renderChibiSvg } from '../src/personas/chibi-svg.mjs';
import { I18N } from './i18n.mjs';
import { swatchColors } from './swatches.mjs';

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
  'starship': ['Where are we headed?', 'Past the last star on the map.', '下一站去哪里？', '去星图边缘，最亮的那颗星。'],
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

export async function paintCard(recipe, { mode, persona, page, zh, tall }) {
  const { surface, backdrop, typingFx, mascot, ornaments, policy } = recipe;
  const selected = mascot.bindMode === 'single' ? mascot.singlePersona :
    recipe.persona === 'auto' ? (persona || page?.previewPersona) : recipe.persona;
  const model = models.find(m => m.id === selected) || models[0];
  const dark = (recipe.mode === 'auto' ? mode || page?.previewMode : recipe.mode) === 'dark';
  const paint = materials(recipe, dark ? 'dark' : 'light', model);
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
  canvas.width = tall ? 1080 : 1200;
  canvas.height = tall ? 1350 : 630;
  const ctx = canvas.getContext('2d');
  const width = tall ? 720 : 1200, height = tall ? 900 : 630;
  if (tall) ctx.scale(1.5, 1.5);
  const [swatch, mid, theme] = swatchColors(page?.id || surface.palette, recipe.basePreset);
  const accent = surface.colorSource === 'custom' ? surface.accent : theme;
  const bg = mix(dark ? '#090c18' : '#fffefd', swatch, .22);
  const ink = dark ? '#fcfaff' : '#1c1933';
  const highlight = mix(accent, ink, dark ? .22 : .51);
  const tint = mix(accent, dark ? '#141425' : '#fff', .88);
  const muted = mix(ink, bg, .29);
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
  function glow(x, y, radius, color, opacity) {
    const haze = ctx.createRadialGradient(x, y, 0, x, y, radius);
    haze.addColorStop(0, color); haze.addColorStop(1, 'transparent');
    ctx.globalAlpha = opacity;
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }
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

  const textX = tall ? 56 : 64;
  box(textX + 10, 45, 34, 24, [10, 10, 2, 10], accent);
  box(textX, 55, 34, 24, [10, 10, 10, 2], ink, bg, 2);
  type('Agent Bubbles', textX + 59, 72, 27, ink, 730);
  const title = page ? zh ? page.titleZh : page.title : zh ? '我的主题' : 'My chat theme';
  const lines = title.split(' ');
  const breakAt = lines.length > 1 ? Math.ceil(lines.length / 2) : 1;
  const words = !tall && !zh && lines.length > 1 && title.length > 11 ?
    [lines.slice(0, breakAt).join(' '), lines.slice(breakAt).join(' ')] : [title];
  const maxTitle = tall ? 610 : 410;
  const baseline = tall ? 180 : words.length > 1 ? 245 : 285;
  for (const [i, line] of words.entries()) type(line, textX, baseline + i * 75, zh ? 75 : 66, ink, 760, maxTitle);
  const labels = I18N[zh ? 'zh' : 'en'].options;
  const effects = [backdrop.effect, policy.scope !== 'bubbles-only' && typingFx.effect,
    ornaments.innerFx, ornaments.cornerCharm, surface.composer.shape, surface.shape].filter(id =>
    id && id !== 'none' && id !== page?.id).slice(0, 2);
  const subtitle = effects.map(id => labels[id] || id).join('  ·  ');
  const subtitleY = baseline + (words.length - 1) * 75 + 51;
  type(subtitle, textX + 2, subtitleY, 23, highlight, 620, maxTitle);
  const palette = [swatch, mid, accent, paint.assistant.end || tint, ink];
  const px = tall ? 502 : textX + 2;
  for (const [i, color] of palette.entries()) box(px + i * 31, tall ? 51 : 534, 24, 24, 12, color, mix(ink, bg, .75));
  if (!tall) type(dark ? (zh ? '深色模式' : 'Dark mode') : (zh ? '浅色模式' : 'Light mode'), textX + 178, 553, 16, muted);
  // Never place an editor URL, private origin or custom recipe token in the image.
  const publicPath = page ? 'themes/' + page.slug + '/' : 'market/';
  type('fly-pluche.github.io/agent-bubbles/' + publicPath, textX, tall ? 870 : 597, tall ? 18 : 15,
    muted, 550, tall ? 606 : 430);

  // A public example conversation with a frozen burst at the cursor.
  ctx.save();
  ctx.translate(tall ? 50 : 525, tall ? 300 : 55);
  const stage = dark ? mix(bg, accent, .055) : mix('#ffffff', swatch, .08);
  ctx.shadowColor = '#04051242'; ctx.shadowBlur = 48; ctx.shadowOffsetY = 22;
  box(0, 0, 620, 520, 31, stage);
  ctx.shadowColor = 'transparent'; ctx.shadowOffsetY = 0;
  ctx.save();
  ctx.clip();
  const scene = images.scene;
  if (scene) {
    const artWidth = 436;
    const dimensions = decodeURIComponent(paint.scene).match(/viewBox=['"]0 0 (\d+) (\d+)/);
    const artHeight = dimensions ? artWidth * dimensions[2] / dimensions[1] : 160;
    ctx.drawImage(scene, 0, 0, artWidth, artHeight);
  }
  if (backdrop.effect !== 'none') scatter(ctx, backdrop.effect, Math.round(68 * backdrop.intensity), 0, 0, 620, 520, accent);
  ctx.restore();
  box(0, 0, 620, 520, 31, null, mix(stage, ink, .22), 1.4);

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
  const sample = dialogue[backdrop.effect] ?? dialogue.none;
  const prompt = sample[zh ? 2 : 0];
  bubble('user', 203, 107, 374, 65);
  type(prompt, 226, 148, 21, paint.user.ink, 520, 328);
  bubble('assistant', 43, 217, 479, 127);
  const size = Math.min(87, 71 * mascot.scale);
  const nameX = showAssistant ? size + 69 : 69;
  if (showAssistant) stamp('avatar', 60, 252 - size, size, size);
  type(model.name, nameX, 251, 19, paint.assistant.ink, 700, 235);
  const response = sample[zh ? 3 : 1];
  type(response, 69, 308, 23, paint.assistant.ink, 500, 427);
  if (paint.composer.active) {
    if (ornaments.composerTop === 'sakura-twig') stamp('sakura-twig', 62, 382, 112, 46);
    if (ornaments.composerTop === 'persona-ears') stamp('qq-ear', 65, 394, 79, 32);
    if (ornaments.composerTop === 'snow-drift') stamp('snow-snowman', 69, 370, 51, 57);
  }
  bubble('composer', 43, 417, 534, 69);
  if (showComposer) {
    const x = mascot.composerPlacement === 'top-left' ? 62 : 552 - size;
    stamp('avatar', x, 425 - size, size, size);
  }
  const message = zh ? '你好，世界' : 'Hello, world';
  const caret = 77 + type(message, 70, 460, 21, paint.composer.ink, 530);
  box(caret, 439, 2, 26, 0, paint.composer.ink);
  if (typingFx.effect !== 'none' && policy.scope !== 'bubbles-only') {
    scatter(ctx, typingFx.effect, Math.ceil(10 * typingFx.intensity), caret + 6, 406, 57, 43,
      typingFx.palette === 'custom' ? typingFx.accent : accent);
  }
  box(514, 430, 43, 43, 22, highlight);
  ctx.beginPath(); ctx.moveTo(535, 462); ctx.lineTo(535, 441); ctx.moveTo(526, 450);
  ctx.lineTo(535, 441); ctx.lineTo(544, 450); ctx.lineWidth = 2.8; ctx.strokeStyle = bg; ctx.stroke();
  ctx.restore();
  return canvas;
}

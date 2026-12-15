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

export const CARD_MODES = Object.freeze(['single', 'dual']);

export function resolveCardFormat({ format, aspect, tall } = {}) {
  const key = format || aspect;
  if (key && Object.hasOwn(CARD_FORMATS, key)) return CARD_FORMATS[key];
  return tall ? CARD_FORMATS.tall : CARD_FORMATS.wide;
}

export function resolveCardMode(cardMode) {
  return cardMode === 'dual' ? 'dual' : 'single';
}

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9-]*$/i;

export function resolveCardCliCommand(page, { cliCommand } = {}) {
  if (typeof cliCommand === 'string' && cliCommand.trim()) {
    const cleaned = cliCommand.trim().replace(/[\r\n`]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned) return cleaned;
  }
  const slug = typeof page?.slug === 'string' ? page.slug.trim() : '';
  if (slug && SAFE_SLUG_RE.test(slug)) {
    return 'npx agent-bubbles apply ' + slug + ' --dry-run';
  }
  return 'npx agent-bubbles preview';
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

async function picture(src, cache) {
  if (!src) return null;
  if (cache?.has(src)) return cache.get(src);
  const promise = (async () => {
    const image = new Image();
    image.src = src;
    try { await image.decode(); return image; } catch { return null; }
  })();
  cache?.set(src, promise);
  return promise;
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
const monoFont = 'ui-monospace, "SF Mono", "Cascadia Mono", "Fira Code", Menlo, Consolas, monospace';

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

async function buildThemeSurface(recipe, effectiveMode, { model, page, zh, imageCache, dual = false }) {
  const { surface, mascot, ornaments } = recipe;
  const dark = effectiveMode === 'dark';
  const paint = materials(recipe, effectiveMode, model);
  const contrast = evaluateRecipeContrast({ ...recipe, mode: effectiveMode }, { mode: effectiveMode, persona: model.id });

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
    images[key] = await picture(paint[key], imageCache);
  }));
  if (hasAvatar && !images.avatar) {
    images.avatar = await picture('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderChibiSvg(model.id, 'idle')), imageCache);
  }

  const [swatch, mid, theme] = swatchColors(page?.id || surface.palette, recipe.basePreset);
  const accent = surface.colorSource === 'custom' ? surface.accent : theme;
  const bg = mix(dark ? '#090c18' : '#fffefd', swatch, dark ? .22 : (dual ? .11 : .22));
  const ink = dark ? '#fcfaff' : '#1a1830';
  const highlight = mix(accent, ink, dark ? .22 : .55);
  const tint = mix(accent, dark ? '#141425' : '#fff', .88);
  const muted = mix(ink, bg, dark ? .29 : .32);
  const stage = dark ? mix(bg, accent, .055) : mix('#ffffff', swatch, dual ? .05 : .08);

  const swatches = [
    { key: 'canvas', label: zh ? '画布' : 'Canvas', color: bg },
    { key: 'user', label: zh ? '用户' : 'User', color: paint.user.active ? (paint.user.start || mid) : mix(stage, ink, .1) },
    { key: 'assistant', label: zh ? '回复' : 'Reply', color: paint.assistant.active ? (paint.assistant.end || paint.assistant.start || tint) : mix(stage, ink, .05) },
    { key: 'accent', label: zh ? '强调' : 'Accent', color: accent },
  ];

  return {
    dark,
    effectiveMode,
    paint,
    contrast,
    showAssistant,
    showComposer,
    images,
    swatch,
    mid,
    accent,
    bg,
    ink,
    highlight,
    tint,
    muted,
    stage,
    swatches,
  };
}

export async function paintCard(recipe, { mode, persona, page, zh, tall, format, aspect, cardMode, cliCommand } = {}) {
  const spec = resolveCardFormat({ format, aspect, tall });
  const resolvedCardMode = resolveCardMode(cardMode);
  const resolvedCli = resolveCardCliCommand(page, { cliCommand });
  const { surface, backdrop, typingFx, mascot, ornaments, policy } = recipe;
  const selected = mascot.bindMode === 'single' ? mascot.singlePersona :
    recipe.persona === 'auto' ? (persona || page?.previewPersona) : recipe.persona;
  const model = models.find(m => m.id === selected) || models[0];
  const primaryDark = (recipe.mode === 'auto' ? mode || page?.previewMode : recipe.mode) === 'dark';
  const primaryMode = primaryDark ? 'dark' : 'light';
  const imageCache = new Map();

  let primaryTheme;
  let darkTheme = null;
  let lightTheme = null;

  if (resolvedCardMode === 'dual') {
    [darkTheme, lightTheme] = await Promise.all([
      buildThemeSurface(recipe, 'dark', { model, page, zh, imageCache, dual: true }),
      buildThemeSurface(recipe, 'light', { model, page, zh, imageCache, dual: true }),
    ]);
    primaryTheme = primaryDark ? darkTheme : lightTheme;
  } else {
    primaryTheme = await buildThemeSurface(recipe, primaryMode, { model, page, zh, imageCache, dual: false });
  }

  const canvas = document.createElement('canvas');
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext('2d');
  const isTall = spec.id === 'tall';
  const width = isTall ? 720 : spec.width;
  const height = isTall ? 900 : spec.height;
  if (isTall) ctx.scale(1.5, 1.5);

  function box(x, y, w, h, radius, fill, stroke, lineWidth = 1) {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }
  function stamp(images, id, x, y, w, h) {
    if (images[id]) ctx.drawImage(images[id], x, y, w, h);
  }
  function type(line, x, y, size, color, weight = 550, max = width, family = font, align = 'left') {
    ctx.save();
    ctx.font = weight + ' ' + size + 'px ' + family;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(line, x, y, max);
    const measured = Math.min(max, ctx.measureText(line).width);
    ctx.restore();
    return measured;
  }
  function measure(line, size, weight = 550, family = font) {
    ctx.font = weight + ' ' + size + 'px ' + family;
    return ctx.measureText(line).width;
  }
  function fitSize(text, startSize, minSize, maxW, weight = 760, family = font) {
    let sz = startSize;
    while (sz > minSize && measure(text, sz, weight, family) > maxW) sz -= 1;
    return sz;
  }
  function glowIn(rx, ry, rw, rh, cx, cy, radius, color, opacity) {
    const haze = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    haze.addColorStop(0, color); haze.addColorStop(1, 'transparent');
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = haze;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.restore();
  }
  function paintAtmosphere(rx, ry, rw, rh, theme, particleScale = 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
    ctx.fillStyle = theme.bg;
    ctx.fillRect(rx, ry, rw, rh);
    glowIn(rx, ry, rw, rh, rx + rw * .84, ry + rh * .18, Math.max(rw, rh) * .68, theme.accent, theme.dark ? .38 : .22);
    glowIn(rx, ry, rw, rh, rx + rw * .22, ry + rh * .96, Math.max(rw, rh) * .54, theme.mid, theme.dark ? .24 : .26);
    if (backdrop.effect !== 'none') {
      scatter(ctx, backdrop.effect, Math.round(110 * backdrop.intensity * particleScale), rx, ry, rw, rh, theme.accent);
    }
    if (surface.shape === 'pixel' || surface.palette === 'journal' || backdrop.ambient === 'dot-grid') {
      ctx.fillStyle = mix(theme.bg, theme.ink, theme.dark ? .15 : .12);
      for (let x = rx + 10; x < rx + rw; x += 18) {
        for (let y = ry + 10; y < ry + rh; y += 18) ctx.fillRect(x, y, 1.4, 1.4);
      }
    }
    ctx.restore();
  }

  function drawMoonIcon(cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0.35 * Math.PI, 1.65 * Math.PI, false);
    ctx.quadraticCurveTo(cx - r * 0.12, cy, cx + Math.cos(0.35 * Math.PI) * r, cy + Math.sin(0.35 * Math.PI) * r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSunIcon(cx, cy, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, r * 0.24);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
      ctx.lineTo(cx + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r * 1.05);
      ctx.stroke();
    }
    ctx.restore();
  }

  const title = page ? (zh ? page.titleZh : page.title) : (zh ? '我的主题' : 'My chat theme');
  const labels = I18N[zh ? 'zh' : 'en'].options;
  const effects = [backdrop.effect, policy.scope !== 'bubbles-only' && typingFx.effect,
    ornaments.innerFx, ornaments.cornerCharm, surface.composer.shape, surface.shape].filter(id =>
    id && id !== 'none' && id !== page?.id).slice(0, 2);
  const rawSubtitle = effects.map(id => labels[id] || id).join('  ·  ');
  const subtitle = rawSubtitle || (page ? (zh ? page.moodZh : page.mood) : '') || (zh ? '个性化对话主题' : 'Custom chat theme');
  // Never place an editor URL, private origin or custom recipe token in the image.
  const publicUrl = 'fly-pluche.github.io/agent-bubbles/' + (page && SAFE_SLUG_RE.test(page.slug || '') ? 'themes/' + page.slug + '/' : 'market/');

  function drawBrand(x, y, theme, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    box(10, 0, 34, 24, [10, 10, 2, 10], theme.accent);
    box(0, 10, 34, 24, [10, 10, 10, 2], theme.ink, theme.bg, 2);
    type('Agent Bubbles', 59, 27, 27, theme.ink, 730, 320);
    ctx.restore();
  }

  function drawPill(x, y, text, {
    align = 'left',
    fontSize = 14,
    pillH = 30,
    fill,
    stroke,
    textColor,
    dotColor = null,
    icon = null,
    iconColor = null,
    weight = 660,
    padX = 12,
  } = {}) {
    const textW = measure(text, fontSize, weight);
    const leadSpace = icon ? 18 : (dotColor ? 15 : 0);
    const w = Math.ceil(textW + leadSpace + padX * 2);
    const drawX = align === 'right' ? x - w : x;
    box(drawX, y, w, pillH, pillH / 2, fill, stroke, 1.2);
    if (icon === 'moon') {
      drawMoonIcon(drawX + padX + 5.5, y + pillH / 2, Math.min(5.5, pillH * 0.21), iconColor || textColor);
    } else if (icon === 'sun') {
      drawSunIcon(drawX + padX + 6, y + pillH / 2, Math.min(5.8, pillH * 0.22), iconColor || textColor);
    } else if (dotColor) {
      ctx.beginPath();
      ctx.arc(drawX + padX + 3, y + pillH / 2, 4, 0, Math.PI * 2);
      ctx.fillStyle = dotColor;
      ctx.fill();
    }
    type(text, drawX + padX + leadSpace, y + pillH / 2 + fontSize * 0.36, fontSize, textColor, weight, w - padX - 4);
    return { x: drawX, y, w, h: pillH };
  }

  function wcagColors(theme) {
    const pass = theme.contrast.grade === 'AAA' || theme.contrast.grade === 'AA';
    return {
      pass,
      fill: pass
        ? (theme.dark ? mix('#1c7c5c', theme.bg, .56) : mix('#dcfce7', '#ffffff', .22))
        : (theme.dark ? mix('#8c5319', theme.bg, .52) : mix('#fef3c7', '#ffffff', .18)),
      stroke: pass
        ? (theme.dark ? mix('#3ee6b3', theme.bg, .44) : mix('#15803d', '#ffffff', .52))
        : (theme.dark ? mix('#fbbf24', theme.bg, .42) : mix('#b45309', '#ffffff', .48)),
      textColor: pass
        ? (theme.dark ? '#d9fff2' : '#0f5132')
        : (theme.dark ? '#fef3c7' : '#78350f'),
      dotColor: pass
        ? (theme.dark ? '#45ebb8' : '#16a34a')
        : (theme.dark ? '#fbbf24' : '#d97706'),
    };
  }

  function drawCliBadge(x, y, command, theme, { maxW = 460, fontSize = 13.5, pillH = 34, align = 'left' } = {}) {
    if (!command) return null;
    const fitted = fitSize('$ ' + command, fontSize, 10.5, maxW - 26, 600, monoFont);
    const promptW = measure('$ ', fitted, 700, monoFont);
    const cmdW = measure(command, fitted, 580, monoFont);
    const w = Math.min(maxW, Math.ceil(promptW + cmdW + 26));
    const drawX = align === 'right' ? x - w : x;
    const fill = theme.dark ? mix('#070914', theme.bg, .34) : mix('#ffffff', theme.bg, .45);
    const stroke = mix(theme.bg, theme.ink, theme.dark ? .26 : .22);
    const promptColor = theme.dark ? theme.accent : theme.highlight;
    const radius = Math.min(11, pillH / 2);
    box(drawX, y, w, pillH, radius, fill, stroke, 1.15);
    const textY = y + pillH / 2 + fitted * 0.35;
    type('$', drawX + 13, textY, fitted, promptColor, 720, 20, monoFont);
    type(command, drawX + 13 + promptW, textY, fitted, theme.ink, 580, w - 24 - promptW, monoFont);
    return { x: drawX, y, w, h: pillH };
  }

  function drawSwatchBar(x, y, totalW, pillH, theme) {
    const gap = totalW < 500 ? 6 : 8;
    const list = theme.swatches;
    const itemW = Math.floor((totalW - gap * (list.length - 1)) / list.length);
    const dotSize = pillH >= 36 ? 17 : (pillH >= 32 ? 14 : 12);
    const fontSize = pillH >= 36 ? 13.5 : (pillH >= 32 ? 12 : 11.5);
    const pillFill = mix(theme.bg, theme.ink, theme.dark ? .085 : .055);
    const pillStroke = mix(theme.bg, theme.ink, theme.dark ? .19 : .16);
    const dotStroke = mix(theme.ink, theme.bg, theme.dark ? .5 : .58);
    list.forEach((item, i) => {
      const ix = x + i * (itemW + gap);
      box(ix, y, itemW, pillH, pillH / 2, pillFill, pillStroke, 1);
      box(ix + 7, y + (pillH - dotSize) / 2, dotSize, dotSize, dotSize / 2, item.color, dotStroke, 1.15);
      type(item.label, ix + 12 + dotSize, y + pillH / 2 + fontSize * 0.36, fontSize, theme.ink, 610, itemW - dotSize - 18);
    });
  }

  function drawChatStage(stageX, stageY, stageW, stageH, theme) {
    const { paint, images, showAssistant, showComposer, stage, ink, tint, accent, highlight, bg, dark } = theme;
    const fullSize = stageH >= 480 && stageW >= 580;
    const s = fullSize ? 1 : Math.max(0.56, Math.min(1, stageH / 465, stageW / 590));
    const cardRadius = Math.round(31 * Math.max(0.72, s));

    ctx.save();
    ctx.translate(stageX, stageY);
    ctx.shadowColor = dark ? '#04051254' : '#0f172a1f';
    ctx.shadowBlur = Math.round(44 * Math.max(0.68, s));
    ctx.shadowOffsetY = Math.round(18 * Math.max(0.65, s));
    box(0, 0, stageW, stageH, cardRadius, stage);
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
      scatter(ctx, backdrop.effect, Math.round(64 * backdrop.intensity * (stageW / 620) * Math.max(0.7, s)), 0, 0, stageW, stageH, accent);
    }
    ctx.restore();
    box(0, 0, stageW, stageH, cardRadius, null, mix(stage, ink, dark ? .23 : .16), 1.35);

    function bubble(role, x, y, w, h) {
      if (!paint[role].active) {
        paint[role].ink = ink;
        box(x, y, w, h, Math.round(18 * s), mix(stage, ink, .06), mix(stage, ink, .18));
        return;
      }
      const { start, end, radii, border, line } = paint[role];
      const fill = ctx.createLinearGradient(x, y, x + w, y + h);
      fill.addColorStop(0, start || tint); fill.addColorStop(1, end || tint);
      const radius = radii.map(r => r * 1.5 * s);
      ctx.save();
      if (border === 'glow-thin') { ctx.shadowBlur = Math.round(12 * s); ctx.shadowColor = mix(accent, 'transparent', .68); }
      box(x, y, w, h, radius, fill, border === 'none' ? null : line, border === 'pixel' ? Math.max(2.5, 4 * s) : Math.max(1.15, 1.5 * s));
      if (border === 'double' || ornaments.innerFx === 'paper-stitch') {
        if (ornaments.innerFx === 'paper-stitch') ctx.setLineDash([4 * s, 4 * s]);
        const inset = Math.max(3, Math.round(5 * s));
        box(x + inset, y + inset, w - inset * 2, h - inset * 2, radius.map(r => Math.max(0, r - inset)), null, line);
      }
      ctx.restore();
      if (ornaments.cornerCharm === 'sakura-blossom') stamp(images, 'sakura-blossom', x + w - 27 * s, y - 13 * s, 30 * s, 30 * s);
      if (ornaments.cornerCharm === 'washi-tape') box(x + w / 2 - 32 * s, y - 5 * s, 64 * s, 12 * s, 1, mix(accent, '#f1dcbb', .45));
      if (ornaments.cornerCharm === 'persona-charm') stamp(images, 'qq-charm', x - 14 * s, y + h - 24 * s, 32 * s, 28 * s);
      if (ornaments.tail === 'persona-chibi' && role !== 'composer') stamp(images, 'qq-tail', x + w - 9 * s, y - 14 * s, 38 * s, 34 * s);
    }

    const padX = Math.round(stageW * (fullSize ? 0.068 : 0.058));
    const compH = Math.round(69 * s);
    const compBottom = Math.round(32 * s);
    const compY = stageH - compH - compBottom;
    const compW = stageW - padX * 2;
    const userW = Math.min(Math.round(stageW * (fullSize ? 0.603 : 0.66)), Math.round(520 * Math.max(0.75, s)));
    const userH = Math.round(65 * s);
    const userX = stageW - padX - userW;
    const userY = fullSize
      ? Math.max(76, Math.round(stageH * 0.19))
      : Math.max(Math.round(34 * s), Math.min(Math.round(stageH * 0.145), Math.round(92 * s)));
    const asstW = Math.min(Math.round(stageW * (fullSize ? 0.772 : 0.81)), Math.round(740 * Math.max(0.78, s)));
    const asstH = fullSize
      ? Math.min(136, Math.max(120, Math.round(stageH * 0.24)))
      : Math.round(124 * s);
    const asstX = padX;
    const asstY = fullSize
      ? Math.min(compY - asstH - 78, Math.max(userY + userH + 34, Math.round(stageH * 0.39)))
      : Math.round(userY + userH + (compY - (userY + userH) - asstH) * 0.44);

    const sample = dialogue[backdrop.effect] ?? dialogue.none;
    const prompt = sample[zh ? 2 : 0];
    bubble('user', userX, userY, userW, userH);
    const promptSize = Math.max(14, Math.round(21 * s));
    type(prompt, userX + Math.round(22 * s), userY + Math.round(userH * 0.63), promptSize, paint.user.ink, 520, userW - Math.round(40 * s));

    bubble('assistant', asstX, asstY, asstW, asstH);
    const avatarSize = Math.min(Math.round(84 * s), Math.round(68 * mascot.scale * s));
    const nameX = showAssistant ? asstX + avatarSize + Math.round(24 * s) : asstX + Math.round(24 * s);
    if (showAssistant) stamp(images, 'avatar', asstX + Math.round(16 * s), asstY + Math.round(32 * s) - avatarSize, avatarSize, avatarSize);
    const nameSize = Math.max(13, Math.round(19 * s));
    const replySize = Math.max(14.5, Math.round(23 * s));
    type(model.name, nameX, asstY + Math.round(34 * s), nameSize, paint.assistant.ink, 700, Math.min(Math.round(260 * s), asstW - (nameX - asstX) - Math.round(20 * s)));
    const response = sample[zh ? 3 : 1];
    type(response, asstX + Math.round(24 * s), asstY + Math.round(asstH * 0.72), replySize, paint.assistant.ink, 500, asstW - Math.round(48 * s));

    if (paint.composer.active) {
      if (ornaments.composerTop === 'sakura-twig') stamp(images, 'sakura-twig', padX + Math.round(19 * s), compY - Math.round(35 * s), Math.round(112 * s), Math.round(46 * s));
      if (ornaments.composerTop === 'persona-ears') stamp(images, 'qq-ear', padX + Math.round(22 * s), compY - Math.round(23 * s), Math.round(79 * s), Math.round(32 * s));
      if (ornaments.composerTop === 'snow-drift') stamp(images, 'snow-snowman', padX + Math.round(26 * s), compY - Math.round(47 * s), Math.round(51 * s), Math.round(57 * s));
    }

    bubble('composer', padX, compY, compW, compH);
    if (showComposer) {
      const avX = mascot.composerPlacement === 'top-left' ? padX + Math.round(19 * s) : padX + compW - Math.round(24 * s) - avatarSize;
      stamp(images, 'avatar', avX, compY + Math.round(8 * s) - avatarSize, avatarSize, avatarSize);
    }
    const message = zh ? '你好，世界' : 'Hello, world';
    const compTextSize = Math.max(14, Math.round(21 * s));
    const caret = padX + Math.round(32 * s) + type(message, padX + Math.round(25 * s), compY + Math.round(compH * 0.62), compTextSize, paint.composer.ink, 530, compW - Math.round(126 * s));
    box(caret, compY + Math.round(compH * 0.31), Math.max(1.6, 2 * s), Math.round(compH * 0.38), 0, paint.composer.ink);
    if (typingFx.effect !== 'none' && policy.scope !== 'bubbles-only') {
      scatter(ctx, typingFx.effect, Math.ceil(10 * typingFx.intensity), caret + Math.round(6 * s), compY - Math.round(10 * s), Math.round(54 * s), Math.round(40 * s),
        typingFx.palette === 'custom' ? typingFx.accent : accent);
    }
    const sendSize = Math.round(43 * s);
    const sendX = padX + compW - sendSize - Math.round(18 * s);
    const sendY = compY + Math.round((compH - sendSize) / 2);
    box(sendX, sendY, sendSize, sendSize, sendSize / 2, highlight);
    ctx.beginPath();
    ctx.moveTo(sendX + sendSize * 0.5, sendY + sendSize * 0.74);
    ctx.lineTo(sendX + sendSize * 0.5, sendY + sendSize * 0.26);
    ctx.moveTo(sendX + sendSize * 0.28, sendY + sendSize * 0.47);
    ctx.lineTo(sendX + sendSize * 0.5, sendY + sendSize * 0.26);
    ctx.lineTo(sendX + sendSize * 0.72, sendY + sendSize * 0.47);
    ctx.lineWidth = Math.max(2, 2.8 * s); ctx.strokeStyle = bg; ctx.stroke();
    ctx.restore();
  }

  function drawSplitDividerVertical(splitX, yStart, yEnd, emblemY, emblemR) {
    const leftGrad = ctx.createLinearGradient(0, yStart, 0, yEnd);
    leftGrad.addColorStop(0, 'rgba(255,255,255,0.03)');
    leftGrad.addColorStop(0.18, 'rgba(255,255,255,0.24)');
    leftGrad.addColorStop(0.82, 'rgba(255,255,255,0.24)');
    leftGrad.addColorStop(1, 'rgba(255,255,255,0.03)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(splitX - 1, yStart, 1, yEnd - yStart);

    const rightGrad = ctx.createLinearGradient(0, yStart, 0, yEnd);
    rightGrad.addColorStop(0, 'rgba(15,23,42,0.02)');
    rightGrad.addColorStop(0.18, 'rgba(15,23,42,0.14)');
    rightGrad.addColorStop(0.82, 'rgba(15,23,42,0.14)');
    rightGrad.addColorStop(1, 'rgba(15,23,42,0.02)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(splitX, yStart, 1, yEnd - yStart);

    // Subtle split-ring emblem in the stage gutter
    ctx.save();
    ctx.beginPath();
    ctx.arc(splitX, emblemY, emblemR, Math.PI * 0.5, Math.PI * 1.5);
    ctx.closePath();
    ctx.fillStyle = darkTheme.stage;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(splitX, emblemY, emblemR, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.closePath();
    ctx.fillStyle = lightTheme.stage;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(splitX, emblemY, emblemR, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = mix(darkTheme.accent, '#ffffff', .35);
    ctx.stroke();
    ctx.restore();
  }

  function drawSplitDividerHorizontal(splitY, xStart, xEnd, emblemX, emblemR) {
    const topGrad = ctx.createLinearGradient(xStart, 0, xEnd, 0);
    topGrad.addColorStop(0, 'rgba(255,255,255,0.04)');
    topGrad.addColorStop(0.15, 'rgba(255,255,255,0.26)');
    topGrad.addColorStop(0.85, 'rgba(255,255,255,0.26)');
    topGrad.addColorStop(1, 'rgba(255,255,255,0.04)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(xStart, splitY - 1, xEnd - xStart, 1);

    const botGrad = ctx.createLinearGradient(xStart, 0, xEnd, 0);
    botGrad.addColorStop(0, 'rgba(15,23,42,0.02)');
    botGrad.addColorStop(0.15, 'rgba(15,23,42,0.14)');
    botGrad.addColorStop(0.85, 'rgba(15,23,42,0.14)');
    botGrad.addColorStop(1, 'rgba(15,23,42,0.02)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(xStart, splitY, xEnd - xStart, 1);

    ctx.save();
    ctx.beginPath();
    ctx.arc(emblemX, splitY, emblemR, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = darkTheme.stage;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(emblemX, splitY, emblemR, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = lightTheme.stage;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(emblemX, splitY, emblemR, 0, Math.PI * 2);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = mix(darkTheme.accent, '#ffffff', .35);
    ctx.stroke();
    ctx.restore();
  }

  function drawPanelHeader(x, y, panelW, theme, { pillH = 26, fontSize = 12 } = {}) {
    const modeLabel = theme.dark ? (zh ? '深色 DARK' : 'DARK') : (zh ? '浅色 LIGHT' : 'LIGHT');
    const badgeFill = theme.dark ? mix(theme.bg, theme.ink, .12) : mix('#ffffff', theme.bg, .3);
    const badgeStroke = mix(theme.bg, theme.ink, theme.dark ? .24 : .2);
    drawPill(x, y, modeLabel, {
      align: 'left',
      fontSize,
      pillH,
      fill: badgeFill,
      stroke: badgeStroke,
      textColor: theme.ink,
      icon: theme.dark ? 'moon' : 'sun',
      iconColor: theme.dark ? theme.accent : theme.highlight,
      weight: 720,
      padX: 10,
    });
    const wcagPrefix = theme.dark ? (zh ? '深色' : 'Dark') : (zh ? '浅色' : 'Light');
    const wcagLabel = `${wcagPrefix} ${theme.contrast.grade} · ${theme.contrast.ratio.toFixed(1)}:1`;
    const wc = wcagColors(theme);
    drawPill(x + panelW, y, wcagLabel, {
      align: 'right',
      fontSize,
      pillH,
      fill: wc.fill,
      stroke: wc.stroke,
      textColor: wc.textColor,
      dotColor: wc.dotColor,
      weight: 680,
      padX: 10,
    });
  }

  if (resolvedCardMode === 'dual') {
    if (isTall) {
      // Portrait 1080 x 1350 (logical 720 x 900 @ 1.5x): Top Dark + Bottom Light split
      const splitY = 450;
      const marginX = 40;
      const panelW = width - marginX * 2;
      paintAtmosphere(0, 0, width, splitY, darkTheme, 0.55);
      paintAtmosphere(0, splitY, width, height - splitY, lightTheme, 0.55);
      drawSplitDividerHorizontal(splitY, 0, width, width / 2, 8.5);

      // Header on top Dark half
      drawBrand(marginX, 18, darkTheme, 0.66);
      drawPill(width - marginX, 19, zh ? '深浅双拼 · WCAG 2.1' : 'DARK + LIGHT · WCAG 2.1', {
        align: 'right', fontSize: 11.5, pillH: 24,
        fill: mix(darkTheme.bg, darkTheme.ink, .11),
        stroke: mix(darkTheme.bg, darkTheme.ink, .22),
        textColor: darkTheme.muted,
        padX: 10,
      });
      const titleSize = fitSize(title, zh ? 34 : 32, 22, 390, 760);
      type(title, marginX, 76, titleSize, darkTheme.ink, 760, 395);
      type(subtitle, width - marginX, 74, 15, darkTheme.highlight, 600, 230, font, 'right');

      // Dark panel (top)
      drawPanelHeader(marginX, 94, panelW, darkTheme, { pillH: 25, fontSize: 11.5 });
      drawChatStage(marginX, 128, panelW, 266, darkTheme);
      drawSwatchBar(marginX, 404, panelW, 30, darkTheme);

      // Light panel (bottom)
      drawPanelHeader(marginX, 468, panelW, lightTheme, { pillH: 25, fontSize: 11.5 });
      drawChatStage(marginX, 502, panelW, 266, lightTheme);
      drawSwatchBar(marginX, 778, panelW, 30, lightTheme);

      // Footer on bottom Light half
      drawCliBadge(marginX, 822, resolvedCli, lightTheme, { maxW: panelW, fontSize: 12.5, pillH: 32 });
      type(publicUrl, marginX, 878, 13.5, lightTheme.muted, 560, panelW);
    } else {
      // Landscape & Square (wide, 16:9, 4:3, 1:1): Left Dark + Right Light split
      const splitX = width / 2;
      paintAtmosphere(0, 0, splitX, height, darkTheme, 0.55);
      paintAtmosphere(splitX, 0, width - splitX, height, lightTheme, 0.55);

      const layout = spec.id === 'wide' ? {
        marginX: 36, gutterHalf: 20, brandY: 20, brandScale: 0.68,
        titleY: 84, titleSize: zh ? 38 : 36, subtitleY: 82, subtitleSize: 17.5,
        panelHeaderY: 106, panelPillH: 26, panelFont: 12,
        stageY: 142, stageH: 344, swatchY: 498, swatchH: 30,
        footerY: 552, cliH: 34, cliFont: 13, urlY: 574, urlFont: 13.5, emblemR: 12,
      } : spec.id === '16:9' ? {
        marginX: 36, gutterHalf: 20, brandY: 22, brandScale: 0.72,
        titleY: 92, titleSize: zh ? 40 : 38, subtitleY: 89, subtitleSize: 18,
        panelHeaderY: 116, panelPillH: 27, panelFont: 12.5,
        stageY: 154, stageH: 372, swatchY: 540, swatchH: 32,
        footerY: 594, cliH: 36, cliFont: 13.5, urlY: 617, urlFont: 14, emblemR: 12,
      } : spec.id === '4:3' ? {
        marginX: 40, gutterHalf: 20, brandY: 32, brandScale: 0.82,
        titleY: 118, titleSize: zh ? 48 : 44, subtitleY: 114, subtitleSize: 20,
        panelHeaderY: 152, panelPillH: 30, panelFont: 13.5,
        stageY: 196, stageH: 514, swatchY: 730, swatchH: 36,
        footerY: 798, cliH: 40, cliFont: 14.5, urlY: 824, urlFont: 15, emblemR: 13,
      } : {
        // 1:1 (1080 x 1080)
        marginX: 36, gutterHalf: 18, brandY: 36, brandScale: 0.8,
        titleY: 128, titleSize: zh ? 44 : 41, subtitleY: 124, subtitleSize: 19,
        panelHeaderY: 168, panelPillH: 30, panelFont: 12.5,
        stageY: 212, stageH: 632, swatchY: 866, swatchH: 36,
        footerY: 944, cliH: 38, cliFont: 12.5, urlY: 969, urlFont: 13.5, emblemR: 11,
      };

      const leftX = layout.marginX;
      const rightX = splitX + layout.gutterHalf;
      const panelW = splitX - layout.marginX - layout.gutterHalf;

      drawSplitDividerVertical(splitX, 0, height, layout.stageY + layout.stageH / 2, layout.emblemR);

      // Left Header (Dark half)
      drawBrand(leftX, layout.brandY, darkTheme, layout.brandScale);
      const fittedTitle = fitSize(title, layout.titleSize, 24, panelW, 760);
      type(title, leftX, layout.titleY, fittedTitle, darkTheme.ink, 760, panelW);

      // Right Header (Light half)
      const dualBadgeText = zh ? `深浅双拼 · ${spec.pill} · WCAG 2.1` : `DARK + LIGHT · ${spec.pill} · WCAG 2.1`;
      drawPill(width - layout.marginX, layout.brandY + 1, dualBadgeText, {
        align: 'right',
        fontSize: spec.id === '1:1' ? 11.5 : 12,
        pillH: 26,
        fill: mix('#ffffff', lightTheme.bg, .35),
        stroke: mix(lightTheme.bg, lightTheme.ink, .18),
        textColor: lightTheme.muted,
        padX: 11,
      });
      type(subtitle, width - layout.marginX, layout.subtitleY, layout.subtitleSize, lightTheme.highlight, 620, panelW, font, 'right');

      // Dual panel headers, chat stages & swatch bars
      drawPanelHeader(leftX, layout.panelHeaderY, panelW, darkTheme, { pillH: layout.panelPillH, fontSize: layout.panelFont });
      drawPanelHeader(rightX, layout.panelHeaderY, panelW, lightTheme, { pillH: layout.panelPillH, fontSize: layout.panelFont });

      drawChatStage(leftX, layout.stageY, panelW, layout.stageH, darkTheme);
      drawChatStage(rightX, layout.stageY, panelW, layout.stageH, lightTheme);

      drawSwatchBar(leftX, layout.swatchY, panelW, layout.swatchH, darkTheme);
      drawSwatchBar(rightX, layout.swatchY, panelW, layout.swatchH, lightTheme);

      // Dual footer: CLI badge on Dark half + public URL right-aligned on Light half
      drawCliBadge(leftX, layout.footerY, resolvedCli, darkTheme, {
        maxW: panelW,
        fontSize: layout.cliFont,
        pillH: layout.cliH,
      });
      type(publicUrl, width - layout.marginX, layout.urlY, layout.urlFont, lightTheme.muted, 560, panelW, font, 'right');
    }
  } else {
    // Single Mode (100% backwards compatible + crisp CLI one-liner footer badge)
    const theme = primaryTheme;
    const { bg, ink, highlight, muted, dark, contrast } = theme;
    paintAtmosphere(0, 0, width, height, theme, 1);

    const modeText = dark ? (zh ? '深色模式' : 'Dark') : (zh ? '浅色模式' : 'Light');
    const wcagText = 'WCAG ' + contrast.grade + ' · ' + contrast.ratio.toFixed(1) + ':1';
    const wc = wcagColors(theme);

    function drawMetaPills(x, y, { align = 'left', fontSize = 13.5, pillH = 30 } = {}) {
      const modeFill = mix(bg, ink, dark ? .11 : .07);
      const modeStroke = mix(bg, ink, .22);
      if (align === 'right') {
        const m = drawPill(x, y, modeText, { align: 'right', fontSize, pillH, fill: modeFill, stroke: modeStroke, textColor: muted });
        const w = drawPill(m.x - 10, y, wcagText, { align: 'right', fontSize, pillH, fill: wc.fill, stroke: wc.stroke, textColor: wc.textColor, dotColor: wc.dotColor });
        return { left: w.x, right: m.x + m.w, height: pillH };
      }
      const w = drawPill(x, y, wcagText, { align: 'left', fontSize, pillH, fill: wc.fill, stroke: wc.stroke, textColor: wc.textColor, dotColor: wc.dotColor });
      const m = drawPill(w.x + w.w + 10, y, modeText, { align: 'left', fontSize, pillH, fill: modeFill, stroke: modeStroke, textColor: muted });
      return { left: w.x, right: m.x + m.w, height: pillH };
    }

    if (spec.id === 'wide' || spec.id === '16:9') {
      const textX = 60;
      const leftW = 426;
      drawBrand(textX, 45, theme);
      const lines = title.split(' ');
      const breakAt = lines.length > 1 ? Math.ceil(lines.length / 2) : 1;
      const words = !zh && lines.length > 1 && title.length > 11
        ? [lines.slice(0, breakAt).join(' '), lines.slice(breakAt).join(' ')]
        : [title];
      const baseline = spec.id === '16:9' ? (words.length > 1 ? 222 : 262) : (words.length > 1 ? 206 : 244);
      for (const [i, line] of words.entries()) type(line, textX, baseline + i * 72, zh ? 70 : 62, ink, 760, leftW);
      const subtitleY = baseline + (words.length - 1) * 72 + 46;
      type(subtitle, textX + 2, subtitleY, 22, highlight, 620, leftW);

      const metaY = spec.id === '16:9' ? 450 : 416;
      drawMetaPills(textX, metaY, { align: 'left', fontSize: 13.5, pillH: 30 });
      drawSwatchBar(textX, metaY + 44, leftW, 34, theme);
      drawCliBadge(textX, metaY + 94, resolvedCli, theme, { maxW: leftW + 14, fontSize: 13, pillH: 34 });
      type(publicUrl, textX, height - 24, 14.5, muted, 550, leftW + 10);

      const stageH = spec.id === '16:9' ? 560 : 520;
      const stageY = Math.round((height - stageH) / 2);
      drawChatStage(525, stageY, 620, stageH, theme);
    } else if (spec.id === '4:3') {
      const marginX = 64;
      const innerW = width - marginX * 2;
      drawBrand(marginX, 44, theme);
      drawMetaPills(width - marginX, 46, { align: 'right', fontSize: 14, pillH: 32 });
      type(title, marginX, 158, zh ? 64 : 58, ink, 760, 620);
      type(subtitle, marginX + 2, 198, 22, highlight, 620, 620);
      drawSwatchBar(width - marginX - 440, 148, 440, 38, theme);
      drawChatStage(marginX, 236, innerW, 560, theme);
      drawCliBadge(marginX, 824, resolvedCli, theme, { maxW: 540, fontSize: 14, pillH: 38 });
      type(publicUrl, width - marginX, 849, 16, muted, 550, 500, font, 'right');
    } else if (spec.id === '1:1') {
      const marginX = 64;
      const innerW = width - marginX * 2;
      drawBrand(marginX, 48, theme);
      drawMetaPills(width - marginX, 50, { align: 'right', fontSize: 14, pillH: 32 });
      type(title, marginX, 166, zh ? 66 : 60, ink, 760, innerW);
      type(subtitle, marginX + 2, 212, 23, highlight, 620, innerW);
      drawChatStage(marginX, 250, innerW, 608, theme);
      drawSwatchBar(marginX, 888, 480, 36, theme);
      drawPill(width - marginX, 891, zh ? '1:1 方形展示' : '1:1 Showcase', {
        align: 'right', fontSize: 13.5, pillH: 30,
        fill: mix(bg, ink, .08), stroke: mix(bg, ink, .18), textColor: muted,
      });
      drawCliBadge(marginX, 944, resolvedCli, theme, { maxW: innerW, fontSize: 14.5, pillH: 38 });
      type(publicUrl, marginX, 1028, 17, muted, 550, innerW);
    } else {
      const textX = 52;
      const innerW = width - textX * 2;
      drawBrand(textX, 40, theme);
      drawMetaPills(width - textX, 42, { align: 'right', fontSize: 12.5, pillH: 28 });
      type(title, textX, 152, zh ? 64 : 58, ink, 760, innerW);
      type(subtitle, textX + 2, 198, 21, highlight, 620, innerW);
      drawChatStage(textX, 232, innerW, 498, theme);
      drawSwatchBar(textX, 748, innerW, 34, theme);
      drawCliBadge(textX, 798, resolvedCli, theme, { maxW: innerW, fontSize: 13, pillH: 34 });
      type(publicUrl, textX, 868, 16, muted, 550, innerW);
    }
  }

  const summaryContrast = resolvedCardMode === 'dual'
    ? (darkTheme.contrast.ratio <= lightTheme.contrast.ratio ? darkTheme.contrast : lightTheme.contrast)
    : primaryTheme.contrast;

  canvas.dataset.abFormat = spec.id;
  canvas.dataset.abCardMode = resolvedCardMode;
  canvas.dataset.abCli = resolvedCli;
  canvas.dataset.abWcagGrade = summaryContrast.grade;
  canvas.dataset.abWcagRatio = summaryContrast.ratio.toFixed(1);
  if (resolvedCardMode === 'dual') {
    canvas.dataset.abWcagDarkGrade = darkTheme.contrast.grade;
    canvas.dataset.abWcagDarkRatio = darkTheme.contrast.ratio.toFixed(1);
    canvas.dataset.abWcagLightGrade = lightTheme.contrast.grade;
    canvas.dataset.abWcagLightRatio = lightTheme.contrast.ratio.toFixed(1);
  }
  canvas.cardMeta = {
    format: spec,
    cardMode: resolvedCardMode,
    cliCommand: resolvedCli,
    contrast: summaryContrast,
    dualContrast: resolvedCardMode === 'dual' ? { dark: darkTheme.contrast, light: lightTheme.contrast } : null,
    swatches: primaryTheme.swatches,
    dualSwatches: resolvedCardMode === 'dual' ? { dark: darkTheme.swatches, light: lightTheme.swatches } : null,
    dark: primaryTheme.dark,
  };
  return canvas;
}

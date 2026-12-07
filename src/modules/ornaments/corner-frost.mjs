import { manageLayer } from '../layer.mjs';

const PALETTES = {
  dark: {
    mistRgb: '192, 224, 255',
    mistA0: 0.092,
    mistA1: 0.026,
    speckRgb: '232, 244, 255',
    speckScale: 0.85,
    fernRgb: '222, 239, 255',
    fernScale: 0.92,
    rimRgb: '234, 246, 255',
    rimAlpha: 0.38,
    flakeRgb: '240, 248, 255',
    flakeAlpha: 0.85,
    driftTop: 'rgba(246, 251, 255, 0.92)',
    driftBot: 'rgba(198, 222, 248, 0.78)',
    driftStroke: 'rgba(255, 255, 255, 0.25)',
  },
  light: {
    mistRgb: '112, 166, 222',
    mistA0: 0.135,
    mistA1: 0.05,
    speckRgb: '78, 134, 194',
    speckScale: 0.8,
    fernRgb: '68, 124, 188',
    fernScale: 0.98,
    rimRgb: '96, 156, 218',
    rimAlpha: 0.38,
    flakeRgb: '108, 164, 222',
    flakeAlpha: 0.78,
    driftTop: 'rgba(240, 248, 255, 0.96)',
    driftBot: 'rgba(176, 210, 244, 0.88)',
    driftStroke: 'rgba(92, 152, 216, 0.34)',
  },
};

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mulberry32(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseRadius(cs, prop, fallback = 16) {
  const v = Number.parseFloat(cs[prop]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function resizeCanvas(canvas, w, h) {
  const dpr = Math.min(2, canvas.ownerDocument.defaultView?.devicePixelRatio || 1);
  const cw = Math.max(1, Math.round(w * dpr));
  const ch = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const patternCache = new Map();
function getCornerPattern(seed, scale, radius) {
  const key = seed + ':' + scale.toFixed(2) + ':' + Math.round(radius);
  const hit = patternCache.get(key);
  if (hit) return hit;
  if (patternCache.size > 48) {
    const first = patternCache.keys().next().value;
    if (first !== undefined) patternCache.delete(first);
  }

  const span = 152 * scale;
  const rand = mulberry32(seed);
  const speckCount = Math.round(520 * scale);
  const specks = [];
  for (let i = 0; i < speckCount; i++) {
    const dist = Math.pow(rand(), 1.65) * span;
    const angle = rand() * (Math.PI / 2);
    specks.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      d: dist,
      a: 0.06 + rand() * 0.28,
      s: rand() < 0.1 ? 1.35 : 0.8,
    });
  }

  const fRand = mulberry32(seed + 137);
  const ferns = [];
  const rClamp = Math.max(4, Math.min(radius, span * 0.6));
  for (let x = rClamp - 2; x < 132 * scale; x += 10 + fRand() * 8) {
    ferns.push({ x, y: 0.5, a: Math.PI / 2 + (fRand() - 0.5) * 0.85, d: x });
  }
  for (let y = rClamp - 2; y < 74 * scale + 10; y += 10 + fRand() * 8) {
    ferns.push({ x: 0.5, y, a: (fRand() - 0.5) * 0.85, d: y * 1.65 });
  }
  for (let k = 0; k < 2; k++) {
    const ang = Math.PI + ((k + 0.5) / 2) * (Math.PI / 2);
    ferns.push({
      x: rClamp + Math.cos(ang) * rClamp,
      y: rClamp + Math.sin(ang) * rClamp,
      a: ang + Math.PI + (fRand() - 0.5) * 0.35,
      d: 26 * scale,
    });
  }
  const styledFerns = ferns.map((f, idx) => {
    const near = 1 - clamp01(f.d / (132 * scale));
    const len = (5 + 21 * Math.pow(near, 1.3)) * Math.pow(scale, 0.5) * (0.65 + fRand() * 0.65);
    return { seed: seed * 17 + idx * 97, x: f.x, y: f.y, a: f.a, len, near, alpha: 0.09 + 0.26 * near };
  });

  const pattern = { specks, ferns: styledFerns };
  patternCache.set(key, pattern);
  return pattern;
}

function drawFernBranch(ctx, seed, x0, y0, angle, len, depth, alpha, progress) {
  if (progress <= 0 || len < 2.6) return;
  const rand = mulberry32(seed);
  const segs = Math.max(3, Math.round(len / 4.5));
  const step = len / segs;
  let cx = x0;
  let cy = y0;
  let ang = angle;
  for (let i = 1; i <= segs; i++) {
    ang += (rand() - 0.5) * 0.16;
    const t = i / segs;
    const prevT = (i - 1) / segs;
    const r1 = rand();
    const r2 = rand();
    const nx = cx + Math.cos(ang) * step;
    const ny = cy + Math.sin(ang) * step;
    if (prevT < progress) {
      const segProg = clamp01((progress - prevT) * segs);
      ctx.globalAlpha = clamp01(alpha * (1 - t * 0.72));
      ctx.lineWidth = Math.max(0.45, (1.0 - depth * 0.26) * (1 - t * 0.42));
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + (nx - cx) * segProg, cy + (ny - cy) * segProg);
      ctx.stroke();
      if ((depth < 1 || (depth < 2 && len > 13)) && i < segs && segProg >= 1) {
        const subLen = len * 0.36 * (1 - t * 0.78) * (0.7 + r1 * 0.55);
        const subProg = clamp01(((progress - t) / (1 - t + 0.001)) * 1.15);
        const nextSeed = (seed * 31 + i * 7) % 2147483000;
        drawFernBranch(ctx, nextSeed + 1, nx, ny, ang + 0.92, subLen, depth + 1, alpha * 0.78, subProg);
        drawFernBranch(ctx, nextSeed + 2, nx, ny, ang - 0.92, subLen * (0.62 + r2 * 0.55), depth + 1, alpha * 0.78, subProg);
      }
    }
    cx = nx;
    cy = ny;
  }
}

function drawCorner(ctx, ox, oy, sx, sy, scale, seed, grow, radius, pal, maxReach = Infinity) {
  const reach = Math.min(152 * scale * (0.28 + 0.72 * grow), maxReach);
  if (reach <= 2) return;
  const r = Math.max(2, Math.min(radius, reach));
  const pat = getCornerPattern(seed, scale, r);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(sx, sy);

  const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, reach * 0.9);
  haze.addColorStop(0, 'rgba(' + pal.mistRgb + ',' + (pal.mistA0 * grow).toFixed(4) + ')');
  haze.addColorStop(0.42, 'rgba(' + pal.mistRgb + ',' + (pal.mistA1 * grow).toFixed(4) + ')');
  haze.addColorStop(0.85, 'rgba(' + pal.mistRgb + ',0)');
  haze.addColorStop(1, 'rgba(' + pal.mistRgb + ',0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, reach, reach);

  const maxSpeckA = 0.32 * pal.speckScale * grow;
  if (maxSpeckA > 0.004) {
    ctx.fillStyle = 'rgb(' + pal.speckRgb + ')';
    const speckReach = reach * 0.88;
    for (const sp of pat.specks) {
      if (sp.d >= speckReach) continue;
      const a = Math.pow(1 - sp.d / speckReach, 1.7) * sp.a * pal.speckScale * grow;
      if (a < 0.015) continue;
      ctx.globalAlpha = clamp01(a);
      ctx.fillRect(sp.x, sp.y, sp.s, sp.s);
    }
  }

  ctx.strokeStyle = 'rgb(' + pal.fernRgb + ')';
  for (const f of pat.ferns) {
    const p = clamp01(grow * 1.65 - (1 - f.near) * 0.65);
    drawFernBranch(ctx, f.seed, f.x, f.y, f.a, f.len, 0, f.alpha * pal.fernScale, p);
  }

  ctx.globalAlpha = 1;
  const rim = ctx.createRadialGradient(0, 0, 0, 0, 0, reach * 0.92);
  rim.addColorStop(0, 'rgba(' + pal.rimRgb + ',' + (pal.rimAlpha * grow).toFixed(4) + ')');
  rim.addColorStop(1, 'rgba(' + pal.rimRgb + ',0)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(reach, 0.5);
  ctx.lineTo(r, 0.5);
  ctx.arc(r, r, Math.max(0.5, r - 0.5), -Math.PI / 2, Math.PI, true);
  ctx.lineTo(0.5, reach);
  ctx.stroke();

  ctx.restore();
}

function paintUserCrest(ctx, w, tr, grow, pal) {
  ctx.clearRect(0, 0, w, 8);
  if (grow < 0.01 || w <= 64) return;
  const pad = Math.min(20, Math.max(12, tr * 0.85));
  const span = w - pad * 2;
  if (span <= 16) return;
  const steps = Math.max(16, Math.round(span / 4));
  ctx.save();
  ctx.globalAlpha = clamp01(grow * (pal === PALETTES.dark ? 0.68 : 0.88));
  const grad = ctx.createLinearGradient(0, 0, 0, 5);
  grad.addColorStop(0, pal.driftTop);
  grad.addColorStop(1, pal.driftBot);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(pad, 0);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = pad + u * span;
    const taper = Math.sin(u * Math.PI);
    const ridge = (1.6 + 0.9 * Math.sin(u * 9.5 + 0.7) + 0.45 * Math.sin(u * 21.0 + 2.1)) * Math.pow(taper, 0.7);
    ctx.lineTo(x, ridge);
  }
  ctx.lineTo(w - pad, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function mountCornerFrost(ctx, layer) {
  const { host, role, doc, view, signals } = ctx;
  layer.setAttribute('data-ab-frost', role);
  function canvas(where) {
    const element = doc.createElement('canvas');
    element.setAttribute('data-ab-frost-corner', where);
    layer.append(element);
    return element;
  }
  const top = canvas('top');
  const bottom = role === 'user' ? null : canvas('bottom');
  const crest = role === 'user' ? canvas('crest') : null;
  let grow = .15;
  let target = role === 'composer' && ctx.recipe.typingFx.effect === 'frost-melt'
    ? 1 - .92 * Math.min(1, (signals.textLengthFor?.(host) ?? signals.state.composerTextLength) / 24) * ctx.recipe.typingFx.intensity : 1;
  let frame;
  let previousTime;
  let paintMode;
  function paint() {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!width || !height || layer.hidden) return;
    const k = Math.min(role === 'user' ? .55 : role === 'composer' ? .95 : .72, width / 250, height / 96);
    const pal = PALETTES[signals.state.mode] || PALETTES.light;
    const radius = view.getComputedStyle(host);
    function corner(el, scale, seed, lower) {
      const boxW = Math.min(Math.ceil(168 * scale), width);
      const boxH = Math.min(Math.ceil(168 * scale), height);
      if (!el || boxW < 4 || boxH < 4) return;
      const brush = resizeCanvas(el, boxW, boxH);
      if (!brush) return;
      brush.clearRect(0, 0, boxW, boxH);
      const maxX = boxW < width ? boxW - 4 : boxW;
      const maxReach = boxH < height ? Math.min(maxX, boxH - 4) : maxX;
      drawCorner(brush, lower ? 0 : boxW, lower ? boxH : 0, lower ? 1 : -1, lower ? -1 : 1,
        scale, seed, grow, parseRadius(radius, lower ? 'borderBottomLeftRadius' : 'borderTopRightRadius'), pal, maxReach);
    }
    corner(top, k, role === 'user' ? 11 : 7, false);
    corner(bottom, k * .42, 29, true);
    if (crest) {
      const brush = resizeCanvas(crest, width, 8);
      if (brush) paintUserCrest(brush, width, parseRadius(radius, 'borderTopRightRadius'), grow, pal);
    }
    paintMode = signals.state.mode;
  }
  function stop() {
    if (frame != null) view.cancelAnimationFrame(frame);
    frame = undefined;
    previousTime = undefined;
  }
  function tick(now) {
    frame = undefined;
    const dt = previousTime == null ? .016 : Math.min(.08, (now - previousTime) / 1000);
    previousTime = now;
    grow += (target - grow) * Math.min(1, dt * (target < grow ? 8 : 3.8));
    if (Math.abs(target - grow) < .008) grow = target;
    paint();
    if (grow !== target && !layer.hidden) frame = view.requestAnimationFrame(tick);
    else previousTime = undefined;
  }
  function redraw() {
    if (layer.hidden || frame != null) return;
    if (typeof view.requestAnimationFrame === 'function' && grow !== target && host.clientWidth > 0)
      frame = view.requestAnimationFrame(tick);
    else { grow = target; paint(); }
  }
  const offPause = manageLayer(ctx, layer, paused => paused ? stop() : redraw());
  const offMode = signals.on('change', () => { if (paintMode !== signals.state.mode && !layer.hidden) paint(); });
  const offMelt = signals.on('frost:melt', ({ composerEl, melt }) => {
    if (role !== 'composer' || composerEl !== host) return;
    target = 1 - .92 * melt;
    redraw();
  });
  const resize = view.ResizeObserver && new view.ResizeObserver(redraw);
  resize?.observe(host);
  return () => { stop(); resize?.disconnect(); offMelt(); offMode(); offPause(); };
}

// The v1 standalone serializer embeds this renderer without the other modules.
export function frostPainterSource() {
  return ['const PALETTES = ' + JSON.stringify(PALETTES) + ';', 'const patternCache = new Map();',
    clamp01, mulberry32, parseRadius, resizeCanvas, getCornerPattern, drawFernBranch, drawCorner, paintUserCrest, mountCornerFrost];
}

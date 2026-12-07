import { manageLayer } from '../layer.mjs';

// Sample the original micro-drift height function into a scalable ridge. The
// compositor drifts the micro-flakes so the composer needs no continuous JS loop.
export function mountSnowDrift(ctx, layer) {
  const { host, doc, signals } = ctx;
  const ns = 'http://www.w3.org/2000/svg';
  const ridge = doc.createElementNS(ns, 'svg');
  ridge.setAttribute('viewBox', '0 0 640 8');
  ridge.setAttribute('preserveAspectRatio', 'none');
  const gradId = 'ab-sd-' + Math.random().toString(36).slice(2, 8);
  const defs = doc.createElementNS(ns, 'defs');
  const grad = doc.createElementNS(ns, 'linearGradient');
  grad.setAttribute('id', gradId);
  grad.setAttribute('x1', '0');
  grad.setAttribute('y1', '0');
  grad.setAttribute('x2', '0');
  grad.setAttribute('y2', '1');
  for (const [offset, color, opacity] of [
    ['0%', '#f2f7ff', '0.92'],
    ['55%', '#cfdceb', '0.72'],
    ['100%', '#9fb6cf', '0.26'],
  ]) {
    const stop = doc.createElementNS(ns, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', color);
    stop.setAttribute('stop-opacity', opacity);
    grad.append(stop);
  }
  defs.append(grad);
  ridge.append(defs);
  const path = doc.createElementNS(ns, 'path');
  let line = 'M0 8';
  for (let x = 0; x <= 640; x += 2) {
    const taper = Math.pow(Math.min(1, x / 22, (640 - x) / 22), 0.75);
    const mound = 1.75
      + 0.95 * Math.sin(x * 0.042 + 0.8)
      + 0.62 * Math.sin(x * 0.115 + 2.3)
      + 0.42 * Math.sin(x * 0.24 + 4.1)
      + 0.22 * Math.sin(x * 0.48 + 1.4);
    const height = Math.max(0.35, mound) * taper;
    line += ' L' + x + ' ' + (8 - height).toFixed(2);
  }
  path.setAttribute('d', line + ' L640 8Z');
  path.setAttribute('fill', 'url(#' + gradId + ')');
  ridge.append(path);
  layer.append(ridge);
  for (let i = 0; i < 22; i++) {
    const flake = doc.createElement('i');
    const size = (1.2 + Math.random() * 1.4).toFixed(1);
    flake.style.left = ((i + Math.random()) / 22 * 100).toFixed(2) + '%';
    flake.style.width = size + 'px';
    flake.style.height = size + 'px';
    flake.style.animationDuration = (3.2 + Math.random() * 2.4).toFixed(2) + 's';
    flake.style.animationDelay = (-Math.random() * 5).toFixed(2) + 's';
    layer.append(flake);
  }
  let animation;
  function shake(event, send) {
    if (layer.hidden || event.composerEl !== host) return;
    animation?.cancel();
    animation = ridge.animate?.([
      { transform: 'scaleY(1)' }, { transform: 'scaleY(' + (send ? .26 : .6) + ')' }, { transform: 'scaleY(1)' }
    ], { duration: send ? 700 : 400, easing: 'ease-out' });
  }
  const offPause = manageLayer(ctx, layer, paused => { if (paused) animation?.cancel(); });
  const input = signals.on('composer:input', event => shake(event, false));
  const send = signals.on('composer:send', event => shake(event, true));
  return () => { animation?.cancel(); input(); send(); offPause(); };
}

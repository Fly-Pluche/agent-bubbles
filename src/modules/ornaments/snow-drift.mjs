import { manageLayer } from '../layer.mjs';

// Sample the original micro-drift height function into a scalable ridge. The
// compositor drifts the micro-flakes so the composer needs no continuous JS loop.
export function mountSnowDrift(ctx, layer) {
  const { host, doc, signals } = ctx;
  const ns = 'http://www.w3.org/2000/svg';
  const ridge = doc.createElementNS(ns, 'svg');
  ridge.setAttribute('viewBox', '0 0 320 8');
  ridge.setAttribute('preserveAspectRatio', 'none');
  const path = doc.createElementNS(ns, 'path');
  let line = 'M0 8';
  for (let x = 0; x <= 320; x += 2) {
    const taper = Math.min(1, x / 24, (320 - x) / 24);
    const height = (2.4 + 1.1 * Math.sin(x * .045 + 1.1) + .55 * Math.sin(x * .12 + 3.4)) * taper;
    line += ' L' + x + ' ' + (7 - height).toFixed(1);
  }
  path.setAttribute('d', line + ' L320 8Z');
  ridge.append(path);
  layer.append(ridge);
  for (let i = 0; i < 14; i++) {
    const flake = doc.createElement('i');
    flake.style.left = ((i + Math.random()) / 14 * 100) + '%';
    flake.style.animationDelay = -Math.random() * 4 + 's';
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

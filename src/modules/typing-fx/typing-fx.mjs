import { manageLayer } from '../layer.mjs';
import { sparkles } from './sparkles.mjs';
import { sakuraBurst } from './sakura-burst.mjs';
import { frostMelt, publishMelt } from './frost-melt.mjs';
import { pixelPop } from './pixel-pop.mjs';
import { neonPulse } from './neon-pulse.mjs';
import { bubbleRise } from './bubble-rise.mjs';
import { mapleFall } from './maple-fall.mjs';
import { prism } from './prism.mjs';
import { auroraRibbon } from './aurora-ribbon.mjs';
import { matrixGlyph } from './matrix-glyph.mjs';
import { inkRipple } from './ink-ripple.mjs';

const bursts = {
  sparkles, 'sakura-burst': sakuraBurst, 'frost-melt': frostMelt, 'pixel-pop': pixelPop, 'neon-pulse': neonPulse,
  'bubble-rise': bubbleRise, 'maple-fall': mapleFall, prism,
  'aurora-ribbon': auroraRibbon, 'matrix-glyph': matrixGlyph, 'ink-ripple': inkRipple,
};

export function mountTypingFx(ctx, config) {
  const { host, slots, doc, signals } = ctx;
  const style = bursts[config.effect];
  if (!style || config.intensity <= 0) return;
  const layer = slots.ensureSlot(host, 'typing-fx', { layer: 5 });
  layer.setAttribute('data-ab-typing', config.effect);
  if (config.effect === 'sparkles') layer.setAttribute('data-ab-sparkles', 'composer');
  let lastBurst = -Infinity;
  function clear() { layer.replaceChildren(); }
  const offPause = manageLayer(ctx, layer, paused => { if (paused) clear(); });
  function emit(event, send) {
    if (event.composerEl !== host || layer.hidden || signals.state.reducedMotion || signals.state.composerQuiet) return;
    if (config.effect === 'frost-melt') publishMelt(ctx, send ? 0 : event.textLength, config.intensity);
    const now = Date.now();
    if (!send && now - lastBurst < 135) return;
    lastBurst = now;
    const caret = config.anchor === 'caret' && event.caretRect;
    const width = host.clientWidth || 300;
    const x = caret ? caret.left : width * (.14 + Math.random() * .58);
    const y = caret ? caret.top : -4;
    const count = Math.ceil((send ? 8 : 3) * config.intensity);
    for (let i = 0; i < count; i++) {
      while (layer.childElementCount >= 30) layer.firstElementChild.remove();
      const spec = style(ctx);
      const mote = doc.createElement('i');
      if (spec.glyph) mote.textContent = spec.glyph;
      if (spec.kind) mote.dataset.abKind = spec.kind;
      mote.style.left = x + 'px';
      mote.style.top = y + 'px';
      mote.style.color = config.palette === 'native' ? spec.color : config.palette === 'custom' ? config.accent : 'var(--ab-accent)';
      mote.style.setProperty('--ab-x', ((Math.random() - .5) * spec.spread) + 'px');
      mote.style.setProperty('--ab-y', -(8 + Math.random() * spec.lift) + 'px');
      mote.style.setProperty('--ab-r', ((Math.random() - .5) * (spec.turn ?? 65)) + 'deg');
      if (spec.easing) mote.style.animationTimingFunction = spec.easing;
      mote.addEventListener('animationend', () => mote.remove(), { once: true });
      layer.append(mote);
    }
    if (config.effect === 'neon-pulse' || config.effect === 'aurora-ribbon' || config.effect === 'ink-ripple') {
      // Use a transient rim element so rapid keystrokes never force layout to restart animation.
      const rims = layer.querySelectorAll(':scope > b');
      for (let r = 0; r <= rims.length - 2; r++) rims[r].remove();
      const rim = doc.createElement('b');
      rim.addEventListener('animationend', () => rim.remove(), { once: true });
      rim.style.color = layer.lastElementChild?.style.color || 'var(--ab-accent)';
      if (config.effect === 'aurora-ribbon' || config.effect === 'ink-ripple') {
        const ratio = Math.max(0.08, Math.min(0.92, x / width));
        rim.style.setProperty('--ab-rim-x', Math.round(ratio * 100) + '%');
      }
      layer.append(rim);
    }
  }
  const offInput = signals.on('composer:input', event => emit(event, false));
  const offSend = signals.on('composer:send', event => emit(event, true));
  return () => {
    offInput(); offSend(); offPause();
    if (config.effect === 'frost-melt') publishMelt(ctx, 0, 1);
    slots.removeSlot(host, 'typing-fx');
  };
}

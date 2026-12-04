import { manageLayer } from '../layer.mjs';
import { mountCornerFrost } from './corner-frost.mjs';
import { mountSnowDrift } from './snow-drift.mjs';
import { mountSakuraTwig } from './sakura-twig.mjs';

const interactive = { 'corner-frost': mountCornerFrost, 'snow-drift': mountSnowDrift, 'sakura-twig': mountSakuraTwig };

export function mountOrnament(ctx, { slot, effect }) {
  if (!effect || effect === 'none') return;
  const { host, slots } = ctx;
  const layer = slots.ensureSlot(host, slot, { layer: slot === 'inner-fx' ? 2 : 3 });
  layer.setAttribute('data-ab-ornament', effect);
  const mount = interactive[effect] || manageLayer;
  const dispose = mount(ctx, layer);
  return () => { dispose(); slots.removeSlot(host, slot); };
}

import { inlineLegacy, legacySession } from './compat.mjs';
import { mountSakuraTwig } from '../modules/ornaments/sakura-twig.mjs';
import { mountTypingFx } from '../modules/typing-fx/typing-fx.mjs';
import { publishMelt } from '../modules/typing-fx/frost-melt.mjs';
import { sakuraBurst } from '../modules/typing-fx/sakura-burst.mjs';

export function createSakuraController() {
  return {
    mountComposerPetals(host, { mode = 'light' } = {}) {
      const session = legacySession(host, { role: 'composer', mode });
      const { ctx } = session;
      const layer = ctx.slots.ensureSlot(host, 'composer-top', { layer: 3 });
      layer.setAttribute('data-ab-ornament', 'sakura-twig');
      layer.setAttribute('data-ab-sakura', 'composer');
      session.use(() => ctx.slots.removeSlot(host, 'composer-top'));
      session.use(mountSakuraTwig(ctx, layer));
      session.use(mountTypingFx(ctx, { effect: 'sakura-burst', intensity: .6, anchor: 'composer-rim', palette: 'native' }));
      return { update: session.update, destroy: session.destroy };
    }
  };
}
export function getSakuraInlineCode() {
  return inlineLegacy(createSakuraController, [mountSakuraTwig, sakuraBurst, publishMelt, "const bursts = { 'sakura-burst': sakuraBurst };", mountTypingFx]);
}

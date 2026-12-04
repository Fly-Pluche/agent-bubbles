import { inlineLegacy, legacySession } from './compat.mjs';
import { mountCornerFrost, frostPainterSource } from '../modules/ornaments/corner-frost.mjs';
import { mountSnowDrift } from '../modules/ornaments/snow-drift.mjs';
import { mountTypingFx } from '../modules/typing-fx/typing-fx.mjs';
import { frostMelt, publishMelt } from '../modules/typing-fx/frost-melt.mjs';

export function createFrostEffectController() {
  return {
    mountCardFrost(host, { role = 'assistant', mode = 'dark', interactive = false } = {}) {
      const session = legacySession(host, { role, mode });
      const { ctx } = session;
      const typingFx = { effect: 'frost-melt', intensity: .9, anchor: 'composer-rim', palette: 'native' };
      ctx.recipe = { typingFx: interactive ? typingFx : { effect: 'none' } };
      const inner = ctx.slots.ensureSlot(host, 'inner-fx', { layer: 2 });
      inner.setAttribute('data-ab-ornament', 'corner-frost');
      session.use(() => ctx.slots.removeSlot(host, 'inner-fx'));
      session.use(mountCornerFrost(ctx, inner));
      if (interactive && role === 'composer') {
        const rim = ctx.slots.ensureSlot(host, 'composer-top', { layer: 3 });
        rim.setAttribute('data-ab-ornament', 'snow-drift');
        rim.setAttribute('data-ab-frost-drift', 'composer');
        session.use(() => ctx.slots.removeSlot(host, 'composer-top'));
        session.use(mountSnowDrift(ctx, rim));
        session.use(mountTypingFx(ctx, typingFx));
      }
      return { update: session.update, destroy: session.destroy };
    }
  };
}
export function getFrostEffectInlineCode() {
  return inlineLegacy(createFrostEffectController, [
    ...frostPainterSource(), mountSnowDrift, frostMelt, publishMelt, "const bursts = { 'frost-melt': frostMelt };", mountTypingFx
  ]);
}

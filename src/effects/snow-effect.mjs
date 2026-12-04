import { inlineLegacy, legacySession } from './compat.mjs';
import { mountBackdrop } from '../modules/backdrop/backdrop.mjs';
import { snowfall } from '../modules/backdrop/snowfall.mjs';

export function mountSnowEffect(root, { intensity = 'gentle' } = {}) {
  if (!root || intensity === 'off') return () => {};
  const session = legacySession(root, { role: 'backdrop' });
  session.use(mountBackdrop(session.ctx, {
    ambient: 'none', effect: 'snowfall', intensity: intensity === 'blizzard' ? 1 : 16 / 54
  }));
  session.ctx.slots.ensureSlot(session.ctx.host, 'backdrop').setAttribute('data-ab-snow', intensity);
  return session.destroy;
}
export function getSnowEffectInlineCode() {
  return inlineLegacy(mountSnowEffect, [snowfall, 'const particles = { snowfall };', mountBackdrop]);
}

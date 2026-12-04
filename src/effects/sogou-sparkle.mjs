import { inlineLegacy, legacySession } from './compat.mjs';
import { mountTypingFx } from '../modules/typing-fx/typing-fx.mjs';
import { publishMelt } from '../modules/typing-fx/frost-melt.mjs';
import { sparkles } from '../modules/typing-fx/sparkles.mjs';

export function createSparkleController() {
  return {
    mountComposerSparkles(host, { persona = 'gemini' } = {}) {
      const session = legacySession(host, { role: 'composer', persona });
      session.use(mountTypingFx(session.ctx, { effect: 'sparkles', intensity: .6, anchor: 'composer-rim', palette: 'follow-model' }));
      return { update: session.update, destroy: session.destroy };
    }
  };
}
export function getSparkleInlineCode() {
  return inlineLegacy(createSparkleController, [sparkles, publishMelt, 'const bursts = { sparkles };', mountTypingFx]);
}

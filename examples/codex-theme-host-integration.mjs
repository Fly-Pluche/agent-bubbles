// Run in the host's Node-side bundle builder. The browser runtime receives
// ctx.onCleanup when codex-theme evaluates its customJs payload.
import { getCodexThemeIntegrationPayload } from 'agent-bubbles/adapters/codex-theme';

export function addAgentBubbles(bootPayload) {
  const { css, js } = getCodexThemeIntegrationPayload({
    skin: 'winter-snow',
    persona: 'auto',
    scope: 'bubbles-only'
  });
  return {
    ...bootPayload,
    customCss: [bootPayload.customCss, css].filter(Boolean).join('\n'),
    customJs: [bootPayload.customJs, js].filter(Boolean).join('\n;\n')
  };
}

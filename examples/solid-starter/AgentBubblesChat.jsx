import { createEffect, createSignal, onCleanup, splitProps } from 'solid-js';
import { createAgentBubblesDirective } from './createAgentBubbles.mjs';

// Load Agent Bubbles core styles once in your app entry (e.g. src/index.jsx or src/app.jsx):
//   import 'agent-bubbles/theme.css';

const agentBubbles = createAgentBubblesDirective({ createEffect, onCleanup });

/**
 * Drop-in SolidJS / SolidStart chat container powered by `use:agentBubbles`.
 *
 * Tag child message bubbles and your input composer with `data-ab-role`:
 * - `<div data-ab-role="user">...</div>`
 * - `<article data-ab-role="assistant" data-ab-badge-host="true">...</article>`
 * - `<form data-ab-role="composer"><textarea /></form>`
 */
export function AgentBubblesChat(props) {
  const [local, others] = splitProps(props, [
    'theme',
    'preset',
    'recipe',
    'mode',
    'status',
    'model',
    'persona',
    'typingFx',
    'mascot',
    'scope',
    'backdrop',
    'zen',
    'observe',
    'effectRoot',
    'builtinAvatars',
    'editorSelector',
    'target',
    'onMount',
    'onChange',
    'onContrast',
    'class',
    'style',
    'children',
  ]);

  const [contrastGrade, setContrastGrade] = createSignal(null);

  const mergedStyle = () => ({
    position: 'relative',
    isolation: 'isolate',
    'box-sizing': 'border-box',
    ...(typeof local.style === 'object' && local.style ? local.style : {}),
  });

  return (
    <div
      use:agentBubbles={{
        theme: local.theme,
        preset: local.preset,
        recipe: local.recipe,
        mode: local.mode ?? 'auto',
        status: local.status ?? 'auto',
        model: local.model,
        persona: local.persona,
        typingFx: local.typingFx,
        mascot: local.mascot,
        scope: local.scope,
        backdrop: local.backdrop,
        zen: local.zen,
        observe: local.observe,
        effectRoot: local.effectRoot,
        builtinAvatars: local.builtinAvatars,
        editorSelector: local.editorSelector,
        target: local.target,
        onMount: local.onMount,
        onChange: local.onChange,
        onContrast(report, recipe) {
          setContrastGrade(report.grade);
          local.onContrast?.(report, recipe);
        },
      }}
      data-ab-contrast-grade={contrastGrade() || undefined}
      class={local.class ? `agent-bubbles-chat ${local.class}` : 'agent-bubbles-chat'}
      style={mergedStyle()}
      {...others}
    >
      {local.children}
    </div>
  );
}

export default AgentBubblesChat;

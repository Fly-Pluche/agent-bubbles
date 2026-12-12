<script>
  import { agentBubbles } from './agentBubblesAction.mjs';

  // Load Agent Bubbles core styles once in your app entry (e.g. src/routes/+layout.svelte or src/main.js):
  //   import 'agent-bubbles/theme.css';

  let {
    tag = 'div',
    theme = undefined,
    preset = undefined,
    recipe = undefined,
    mode = 'auto',
    status = 'auto',
    model = undefined,
    persona = undefined,
    typingFx = undefined,
    mascot = undefined,
    scope = undefined,
    backdrop = undefined,
    zen = undefined,
    observe = undefined,
    effectRoot = undefined,
    builtinAvatars = undefined,
    editorSelector = undefined,
    target = undefined,
    class: className = '',
    onChange = undefined,
    onContrast = undefined,
    children,
    ...rest
  } = $props();

  let engine = $state(null);
  let activeRecipe = $state(null);
  let contrastReport = $state(null);

  const actionParams = $derived({
    theme,
    preset,
    recipe,
    mode,
    status,
    model,
    persona,
    typingFx,
    mascot,
    scope,
    backdrop,
    zen,
    observe,
    effectRoot,
    builtinAvatars,
    editorSelector,
    target,
    onMount(instance) {
      engine = instance;
    },
    onChange(nextRecipe, meta) {
      activeRecipe = nextRecipe;
      if (meta?.engine) engine = meta.engine;
      onChange?.(nextRecipe, meta);
    },
    onContrast(report, nextRecipe) {
      contrastReport = report;
      onContrast?.(report, nextRecipe);
    },
  });

  $effect(() => {
    // Keep external contrast/recipe refs synchronized and reset engine ref on unmount.
    return () => {
      engine = null;
    };
  });

  export function getEngine() {
    return engine;
  }

  export function getRecipe() {
    return engine ? engine.getRecipe() : activeRecipe;
  }

  export function getContrastReport() {
    return contrastReport;
  }

  export function toggleZen() {
    return engine ? engine.toggleZen() : Boolean(zen);
  }
</script>

<svelte:element
  this={tag}
  use:agentBubbles={actionParams}
  class={className ? `agent-bubbles-chat ${className}` : 'agent-bubbles-chat'}
  {...rest}
>
  {@render children?.({ recipe: activeRecipe, contrast: contrastReport })}
</svelte:element>

<style>
  .agent-bubbles-chat {
    display: block;
    position: relative;
    isolation: isolate;
    box-sizing: border-box;
  }
</style>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createUseAgentBubbles } from './useAgentBubbles.mjs';

// Load Agent Bubbles styles once in your app entry (e.g. main.js or nuxt.config.ts):
//   import 'agent-bubbles/theme.css';

const props = defineProps({
  tag: { type: String, default: 'div' },
  recipe: { type: Object, default: undefined },
  theme: { type: String, default: undefined },
  preset: { type: String, default: undefined },
  mode: { type: String, default: 'auto' },
  status: { type: String, default: 'auto' },
  model: { type: String, default: undefined },
  persona: { type: String, default: undefined },
  typingFx: { type: [String, Object], default: undefined },
  mascot: { type: [Boolean, String, Object], default: undefined },
  scope: { type: String, default: undefined },
  backdrop: { type: [String, Object], default: undefined },
  zen: { type: Boolean, default: undefined },
  observe: { type: Boolean, default: undefined },
  target: { type: String, default: undefined },
});

const emit = defineEmits(['change']);

const useBoundAgentBubbles = createUseAgentBubbles({
  onMounted,
  onBeforeUnmount,
  watch,
  ref,
});

const {
  containerRef,
  engine,
  recipe: activeRecipe,
  zen: activeZen,
  applyRecipe,
  setTheme,
  setPreset,
  setMode,
  setStatus,
  setModel,
  setZen,
  toggleZen,
} = useBoundAgentBubbles(() => ({
  recipe: props.recipe,
  theme: props.theme,
  preset: props.preset,
  mode: props.mode,
  status: props.status,
  model: props.model,
  persona: props.persona,
  typingFx: props.typingFx,
  mascot: props.mascot,
  scope: props.scope,
  backdrop: props.backdrop,
  zen: props.zen,
  observe: props.observe,
  target: props.target,
  onChange: nextRecipe => emit('change', nextRecipe),
}));

defineExpose({
  engine,
  recipe: activeRecipe,
  zen: activeZen,
  applyRecipe,
  setTheme,
  setPreset,
  setMode,
  setStatus,
  setModel,
  setZen,
  toggleZen,
});
</script>

<template>
  <component :is="tag" ref="containerRef" class="agent-bubbles-chat">
    <slot />
  </component>
</template>

<style scoped>
.agent-bubbles-chat {
  display: block;
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
}
</style>

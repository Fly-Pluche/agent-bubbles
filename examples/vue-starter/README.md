# Agent Bubbles · Vue 3 / Nuxt Starter Kit

Copy-paste, zero-dependency starter files for integrating **Agent Bubbles** into Vue 3 (Vite) and Nuxt 3/4 applications using either the Composition API composable, the `<AgentBubblesChat>` SFC wrapper, or the native `<agent-bubbles-chat>` Web Component.

## Files Included

| File | Purpose |
| --- | --- |
| [`useAgentBubbles.mjs`](./useAgentBubbles.mjs) | SSR-safe Vue 3 composable factory (`createUseAgentBubbles`) + `useAgentBubbles` with reactive `watch()` syncing and `onBeforeUnmount()` teardown. |
| [`AgentBubblesChat.vue`](./AgentBubblesChat.vue) | Drop-in Vue 3 `<script setup>` wrapper component exposing reactive props, `@change` events, and imperative `defineExpose` controls. |

---

## Quick Start (Vue 3 + Vite)

1. Install `agent-bubbles` and copy `useAgentBubbles.mjs` and `AgentBubblesChat.vue` into your project (update the relative imports at the top of `useAgentBubbles.mjs` to `'agent-bubbles/engine'`, `'agent-bubbles/recipe'`, `'agent-bubbles/matcher'`, and `'agent-bubbles/web-component'`).
2. Load the core stylesheet once in `src/main.js`:

```js
import 'agent-bubbles/theme.css';
```

3. Wrap your chat transcript and composer with `<AgentBubblesChat>`:

```vue
<script setup>
import { ref } from 'vue';
import AgentBubblesChat from './AgentBubblesChat.vue';

const theme = ref('catppuccin-mocha');
const mode = ref('dark');
const streaming = ref(false);
const messages = ref([
  { id: 1, role: 'user', text: 'Summarize our release notes.' },
  { id: 2, role: 'assistant', text: 'All 26 themes pass WCAG 2.1 AA in dark and light mode.' },
]);
</script>

<template>
  <AgentBubblesChat
    :theme="theme"
    :mode="mode"
    model="Claude 3.7 Sonnet"
    :status="streaming ? 'thinking' : 'idle'"
    mascot="builtin-svg"
  >
    <div
      v-for="msg in messages"
      :key="msg.id"
      :data-ab-role="msg.role"
      :data-ab-badge-host="msg.role === 'assistant' ? 'true' : undefined"
    >
      {{ msg.text }}
    </div>

    <form data-ab-role="composer">
      <textarea placeholder="Write a message..." />
    </form>
  </AgentBubblesChat>
</template>
```

---

## Using the `useAgentBubbles` Composable Directly

Pass reactive `ref` fields or a getter function `() => ({ ... })`:

```vue
<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createUseAgentBubbles } from './useAgentBubbles.mjs';

const useAgentBubbles = createUseAgentBubbles({ onMounted, onBeforeUnmount, watch, ref });

const theme = ref('tokyo-night-storm');
const mode = ref('dark');

const { containerRef, recipe, zen, toggleZen } = useAgentBubbles({
  theme,
  mode,
  mascot: 'builtin-svg',
});
</script>

<template>
  <section ref="containerRef" style="position: relative; isolation: isolate;">
    <button type="button" @click="theme = 'rose-pine-moon'">Rosé Pine Moon</button>
    <button type="button" @click="toggleZen">{{ zen ? 'Exit Zen' : 'Zen' }}</button>
    <div data-ab-role="user">Hello from Vue 3!</div>
    <article data-ab-role="assistant" data-ab-badge-host="true">
      Active palette: {{ recipe.surface.palette }}
    </article>
    <form data-ab-role="composer"><textarea /></form>
  </section>
</template>
```

---

## Nuxt 3 / 4 & SSR Notes

- Add `'agent-bubbles/theme.css'` to `css: ['agent-bubbles/theme.css']` in `nuxt.config.ts`.
- `useAgentBubbles.mjs` is SSR-safe: `createBubbleEngine()` only mounts inside `onMounted()` on the client and cleanly destroys all slots, observers, and inline properties inside `onBeforeUnmount()`.
- Always import browser-safe subpaths (`agent-bubbles/engine`, `agent-bubbles/recipe`, `agent-bubbles/web-component`, `agent-bubbles/theme.css`) rather than the Node root `'agent-bubbles'`.
- If you prefer the declarative `<agent-bubbles-chat>` Custom Element directly in Vue templates, tell Vue's compiler to treat `agent-bubbles-*` as custom elements:

```ts
// nuxt.config.ts (or vite.config.ts vue plugin options)
export default defineNuxtConfig({
  css: ['agent-bubbles/theme.css'],
  vue: {
    compilerOptions: {
      isCustomElement: tag => tag.startsWith('agent-bubbles-'),
    },
  },
});
```

---

## Pairing with Tailwind CSS v4 & CSS Variables

Generate WCAG-verified CSS design tokens from any of the 26 built-in themes:

```bash
npx agent-bubbles export-native --target tailwind --recipe examples/recipes/nord-aurora.json --mode dark --out assets/css/chat-theme.css
npx agent-bubbles export-native --target css-vars --recipe examples/recipes/nord-aurora.json --mode dark --out assets/css/chat-tokens.css
```

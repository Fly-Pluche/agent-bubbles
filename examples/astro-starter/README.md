# Agent Bubbles · Astro 4 / 5 Island Starter

Drop-in, zero-framework Astro wrapper for `<agent-bubbles-chat>` with full TypeScript `Props`, zero React/Vue/Svelte hydration runtime, and automatic client-side registration. Ideal for **Astro 4/5**, **Starlight docs**, **MDX chat transcripts**, and interactive AI demo pages.

## Files Included

| File | Purpose |
| --- | --- |
| [`AgentBubblesChat.astro`](./AgentBubblesChat.astro) | Typed Astro component wrapping `<agent-bubbles-chat>` with `theme`, `mode`, `typingFx`, `mascot`, `zen`, `model`, `status`, `scope`, and `backdrop` props. |

---

## Quick Start (Astro 4 / 5)

1. Install `agent-bubbles` and copy [`AgentBubblesChat.astro`](./AgentBubblesChat.astro) into `src/components/AgentBubblesChat.astro`:

```bash
npm install agent-bubbles
```

2. Render styled chat transcripts or live composers directly in any `.astro` page or `.mdx` doc — **no `client:load` directive required** because `<agent-bubbles-chat>` is a native Web Component:

```astro
---
import AgentBubblesChat from '../components/AgentBubblesChat.astro';
---

<AgentBubblesChat
  id="docs-chat"
  theme="tokyo-night-storm"
  mode="dark"
  typingFx="neon-pulse"
  mascot="builtin-svg"
  model="Claude 3.7 Sonnet"
>
  <div data-ab-role="user">
    How does Agent Bubbles work inside Astro docs?
  </div>

  <article data-ab-role="assistant" data-ab-badge-host="true">
    It upgrades progressively as a native Custom Element with zero framework JavaScript.
  </article>

  <form data-ab-role="composer">
    <textarea placeholder="Try typing to trigger live caret FX..."></textarea>
  </form>
</AgentBubblesChat>
```

---

## Component Props

| Prop | HTML Attribute | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `theme` | `theme` | `string` | `'catppuccin-mocha'` | Built-in theme ID (Developer Classics, flagship scenes, or presets). |
| `preset` | `preset` | `string` | `undefined` | Alias for `theme`. |
| `mode` | `mode` | `'auto' \| 'dark' \| 'light'` | `'auto'` | Color scheme override. |
| `typingFx` | `typing-fx` | `TypingFxName \| string` | `undefined` | Caret / composer typing FX (`sparkles`, `neon-pulse`, `ink-ripple`, `aurora-ribbon`, `prism`, etc.). |
| `mascot` | `mascot` | `boolean \| 'builtin-svg' \| 'builtin-chibi' \| 'custom' \| 'off'` | `'builtin-svg'` | Companion mascot asset pack or toggle (`true` maps to `'builtin-svg'`, `false` maps to `'off'`). |
| `zen` | `zen` | `boolean` | `false` | Quiet Zen mode hiding particles, ornaments, and mascot badges. |
| `model` | `model` | `string` | `undefined` | Active model name or persona ID (`claude`, `gemini`, `chatgpt`, `deepseek`, etc.). |
| `status` | `status` | `'auto' \| 'idle' \| 'thinking' \| 'done' \| 'error'` | `undefined` | Companion status animation. |
| `scope` | `scope` | `'bubbles+composer' \| 'bubbles-only' \| 'composer-only'` | `undefined` | Styled regions inside the element. |
| `backdrop` | `backdrop` | `string` | `undefined` | Optional backdrop effect override. |

---

## Client-Side Theme Switching & Contrast Auditing

Control the upgraded `<agent-bubbles-chat>` element from a tiny vanilla `<script>` tag anywhere on your Astro page:

```astro
<button id="theme-switch" type="button">Switch to Everforest Moss</button>
<button id="zen-switch" type="button">Toggle Zen</button>

<script>
  const chat = document.getElementById('docs-chat');

  chat?.addEventListener('ab-change', (event) => {
    const audit = chat.auditContrast();
    console.log(event.detail.theme, audit.grade, audit.minRatio.toFixed(2));
  });

  document.getElementById('theme-switch')?.addEventListener('click', () => {
    chat?.setTheme('everforest-moss');
  });

  document.getElementById('zen-switch')?.addEventListener('click', () => {
    chat?.toggleZen();
  });
</script>
```

---

## Astro View Transitions, Starlight & Tailwind CSS v4 Notes

- **Zero SSR leaks**: `agent-bubbles/web-component` is imported inside Astro's client `<script>` tag and safely no-ops in Node when `HTMLElement` is undefined.
- **View Transitions ready**: `<agent-bubbles-chat>` uses standard `connectedCallback()` and `disconnectedCallback()` lifecycles, so Astro's `<ClientRouter />` automatically tears down slots on navigation and mounts cleanly on arrival.
- **Zero-CLS host styles**: `.agent-bubbles-astro` establishes `display: block; position: relative; isolation: isolate;` during SSR before the Custom Element upgrades.
- **Related starters**: See the [Web Component Demo](../web-component-demo/README.md) for the full Custom Element API, the [Tailwind CSS v4 Starter](../tailwind-v4-starter/README.md) for `@theme` design tokens, or the [Svelte 5 Starter](../svelte-starter/README.md) if you pair Astro with Svelte islands.

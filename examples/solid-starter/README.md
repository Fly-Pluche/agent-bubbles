# Agent Bubbles · SolidJS / SolidStart Starter Kit

Copy-paste, zero-dependency starter files for integrating **Agent Bubbles** into **SolidJS** (Vite) and **SolidStart** applications using either the fine-grained `use:agentBubbles` directive, the `createAgentBubbles` primitive, or the `<AgentBubblesChat>` component wrapper.

## Files Included

| File | Purpose |
| --- | --- |
| [`createAgentBubbles.mjs`](./createAgentBubbles.mjs) | Browser-safe (`0` `node:*` imports) SolidJS reactive primitive (`createAgentBubbles`) and directive factory (`createAgentBubblesDirective`) accepting `{ createEffect, onCleanup }` with full SSR safety, `onContrast` WCAG auditing, and leak-free unmount. |
| [`AgentBubblesChat.jsx`](./AgentBubblesChat.jsx) | Drop-in SolidJS component applying `use:agentBubbles` with `splitProps` and fine-grained reactivity. |

---

## Quick Start (SolidJS / SolidStart)

### 1. Install `agent-bubbles` and Copy the Starter Files

```bash
npm install agent-bubbles
```

Copy [`createAgentBubbles.mjs`](./createAgentBubbles.mjs) and [`AgentBubblesChat.jsx`](./AgentBubblesChat.jsx) into `src/components/agent-bubbles/`. When copying into a standalone app, swap the relative imports at the top of `createAgentBubbles.mjs` to the browser-safe package subpaths:

```js
import { createBubbleEngine } from 'agent-bubbles/engine';
import { normalizeRecipe, patchRecipe } from 'agent-bubbles/recipe';
import { auditRecipeContrast } from 'agent-bubbles/contrast';
import { matchModel } from 'agent-bubbles/matcher';
import { resolveBuiltinTheme } from 'agent-bubbles/web-component';
```

### 2. Import the Core Theme Stylesheet Once

Import `agent-bubbles/theme.css` in `src/index.jsx` (Vite) or `src/app.tsx` (SolidStart):

```js
import 'agent-bubbles/theme.css';
```

### 3. Render `<AgentBubblesChat>` with Fine-Grained Signals

```jsx
import { createSignal, For } from 'solid-js';
import { AgentBubblesChat } from './components/agent-bubbles/AgentBubblesChat';

export function ChatView() {
  const [theme, setTheme] = createSignal('nord-aurora');
  const [mode, setMode] = createSignal('dark');
  const [status, setStatus] = createSignal('idle');
  const [wcag, setWcag] = createSignal('AA');

  const messages = [
    { id: 1, role: 'user', text: 'How does Agent Bubbles work with Solid signals?' },
    { id: 2, role: 'assistant', text: 'createEffect reconciles theme, mode, and status without re-mounting the engine.' },
  ];

  return (
    <AgentBubblesChat
      theme={theme()}
      mode={mode()}
      model="DeepSeek R1"
      status={status()}
      mascot="builtin-svg"
      onContrast={(report) => setWcag(`${report.grade} · ${report.minRatio.toFixed(1)}:1`)}
    >
      <div class="toolbar">
        <button type="button" onClick={() => setTheme('catppuccin-mocha')}>Catppuccin</button>
        <button type="button" onClick={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}>
          Toggle Mode
        </button>
        <button type="button" onClick={() => setStatus((s) => (s === 'idle' ? 'thinking' : 'idle'))}>
          Status: {status()}
        </button>
        <span>WCAG {wcag()}</span>
      </div>

      <For each={messages}>
        {(msg) => (
          <div
            data-ab-role={msg.role}
            data-ab-badge-host={msg.role === 'assistant' ? 'true' : undefined}
          >
            {msg.text}
          </div>
        )}
      </For>

      <form data-ab-role="composer">
        <textarea placeholder="Write a message..." />
      </form>
    </AgentBubblesChat>
  );
}
```

---

## Using `use:agentBubbles` or `createAgentBubbles` Directly

### Option A: Solid Directive (`use:agentBubbles`)

```jsx
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { createAgentBubblesDirective } from './components/agent-bubbles/createAgentBubbles.mjs';

const agentBubbles = createAgentBubblesDirective({ createEffect, onCleanup });

export function DirectDirectiveChat() {
  const [theme, setTheme] = createSignal('everforest-moss');
  const [zen, setZen] = createSignal(false);

  return (
    <section
      use:agentBubbles={{ theme: theme(), mode: 'dark', mascot: 'builtin-svg', zen: zen() }}
      style={{ position: 'relative', isolation: 'isolate' }}
    >
      <button type="button" onClick={() => setTheme('tokyo-night-storm')}>Tokyo Night</button>
      <button type="button" onClick={() => setZen((z) => !z)}>{zen() ? 'Exit Zen' : 'Zen'}</button>
      <div data-ab-role="user">Zero wrapper elements needed.</div>
      <article data-ab-role="assistant" data-ab-badge-host="true">Fine-grained Solid reactivity!</article>
      <form data-ab-role="composer"><textarea /></form>
    </section>
  );
}
```

### Option B: Reactive Primitive (`createAgentBubbles`) with Imperative Helpers

```jsx
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { createAgentBubbles } from './components/agent-bubbles/createAgentBubbles.mjs';

export function PrimitiveChat() {
  const [mode, setMode] = createSignal('dark');
  const bubbles = createAgentBubbles(
    () => ({ theme: 'dracula-prism', mode: mode(), mascot: 'builtin-svg' }),
    { createEffect, onCleanup },
  );

  return (
    <section ref={bubbles.ref} style={{ position: 'relative', isolation: 'isolate' }}>
      <button type="button" onClick={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}>Mode</button>
      <button type="button" onClick={() => bubbles.toggleZen()}>Toggle Zen</button>
      <div data-ab-role="user">Imperative + reactive control!</div>
      <article data-ab-role="assistant" data-ab-badge-host="true">Clean onCleanup teardown.</article>
    </section>
  );
}
```

---

## SolidStart & SSR Notes

- `createAgentBubbles.mjs` contains **zero `node:*` imports** and guards against missing `document`, making it safe for SolidStart SSR and Vite client builds alike.
- SolidJS `use:` directives execute exclusively on the client; `onCleanup` automatically calls `engine.destroy()`, removing all `[data-ab-managed="true"]` slots and restoring original attributes and CSS variables.
- Pair with Tailwind CSS v4 tokens via the [Tailwind CSS v4 Starter](../tailwind-v4-starter/README.md) or browse all official integrations in the [Examples Catalog](../README.md).

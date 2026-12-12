# Agent Bubbles · React 19 / Next.js / Vite Starter Kit

Copy-paste, zero-dependency starter files for embedding **Agent Bubbles** in React 18/19, Next.js App Router, and Vite apps with full SSR safety, clean unmount teardown, and Tailwind CSS v4 / CSS Variables integration.

## Files Included

| File | Purpose |
| --- | --- |
| [`useAgentBubbles.mjs`](./useAgentBubbles.mjs) | SSR-safe React hook factory (`createUseAgentBubbles`) + `useAgentBubbles` with reactive updates and automatic `engine.destroy()` cleanup. |
| [`AgentBubblesChat.jsx`](./AgentBubblesChat.jsx) | Drop-in `'use client'` wrapper component accepting `theme`/`preset`/`recipe`/`mode`/`status`/`model`/`typingFx`/`mascot`/`zen`. |
| [`index.html`](./index.html) | Standalone zero-CDN browser smoke demo exercising `useAgentBubbles`, `<agent-bubbles-chat>`, and live `diffRecipes()` output. |

---

## Quick Start (Vite / React 19)

1. Install `agent-bubbles` and copy `useAgentBubbles.mjs` and `AgentBubblesChat.jsx` into your project (update the relative imports at the top of `useAgentBubbles.mjs` to the package subpaths `'agent-bubbles/engine'`, `'agent-bubbles/recipe'`, `'agent-bubbles/matcher'`, and `'agent-bubbles/web-component'`).
2. Import the core stylesheet once in your app entrypoint (`main.jsx` or `app/layout.tsx`):

```jsx
import 'agent-bubbles/theme.css';
```

3. Wrap your chat markup with `<AgentBubblesChat>` and tag message hosts with `data-ab-role`:

```jsx
import { useState } from 'react';
import { AgentBubblesChat } from './AgentBubblesChat.jsx';

export function ChatPanel({ messages, isStreaming }) {
  const [theme, setTheme] = useState('catppuccin-mocha');
  const [mode, setMode] = useState('dark');

  return (
    <AgentBubblesChat
      theme={theme}
      mode={mode}
      model="Claude 3.7 Sonnet"
      status={isStreaming ? 'thinking' : 'idle'}
      mascot="builtin-svg"
      className="flex flex-col gap-4 rounded-2xl p-6"
    >
      {messages.map(msg => (
        <div
          key={msg.id}
          data-ab-role={msg.role === 'user' ? 'user' : 'assistant'}
          data-ab-badge-host={msg.role === 'assistant' ? 'true' : undefined}
        >
          {msg.content}
        </div>
      ))}

      <form data-ab-role="composer">
        <textarea placeholder="Ask anything..." />
      </form>
    </AgentBubblesChat>
  );
}
```

---

## Using the `useAgentBubbles` Hook Directly

For custom imperative controls (live theme switcher, Zen toggle, contrast auditing):

```jsx
'use client';

import { useEffect, useRef, useState } from 'react';
import { createUseAgentBubbles } from './useAgentBubbles.mjs';

const useAgentBubbles = createUseAgentBubbles({ useEffect, useRef, useState });

export function CustomChat() {
  const { containerRef, recipe, zen, setTheme, toggleZen } = useAgentBubbles({
    theme: 'tokyo-night-storm',
    mode: 'dark',
    mascot: 'builtin-svg',
  });

  return (
    <section ref={containerRef} style={{ position: 'relative', isolation: 'isolate' }}>
      <header>
        <button type="button" onClick={() => setTheme('dracula-prism')}>Dracula Prism</button>
        <button type="button" onClick={toggleZen}>{zen ? 'Exit Zen' : 'Zen Mode'}</button>
        <span>Active palette: {recipe.surface.palette}</span>
      </header>
      <div data-ab-role="user">Hello from React!</div>
      <article data-ab-role="assistant" data-ab-badge-host="true">Ready.</article>
      <form data-ab-role="composer"><textarea /></form>
    </section>
  );
}
```

---

## Next.js App Router & SSR Safety

- `AgentBubblesChat.jsx` includes the `'use client'` directive.
- `useAgentBubbles.mjs` never touches `window` or `document` during server rendering; `createBubbleEngine()` mounts strictly inside `useEffect` and tears down all managed DOM slots, observers, and inline variables on unmount (safe under React StrictMode double-mounting).
- Always import browser-safe subpaths (`agent-bubbles/engine`, `agent-bubbles/recipe`, `agent-bubbles/web-component`, `agent-bubbles/theme.css`) rather than the Node-capable root `'agent-bubbles'`.
- For zero extra static asset copying in Next.js/Vite, pass `mascot="builtin-svg"` to use the inline MIT vector portraits.

---

## React 19 Native `<agent-bubbles-chat>` Option

React 19 supports Custom Elements natively without a wrapper:

```jsx
'use client';
import 'agent-bubbles/theme.css';
import 'agent-bubbles/web-component';

export function DeclarativeChat() {
  return (
    <agent-bubbles-chat theme="nord-aurora" mode="dark" typing-fx="frost-melt" mascot="builtin-svg">
      <div data-ab-role="user">Zero wrapper glue!</div>
      <article data-ab-role="assistant" data-ab-badge-host="true">Native Custom Element in React 19.</article>
      <form data-ab-role="composer"><textarea /></form>
    </agent-bubbles-chat>
  );
}
```

---

## Tailwind CSS v4 & CSS Variables Integration

Export WCAG 2.1 AA-verified design tokens from any of the 26 built-in themes into your Tailwind v4 stylesheet (`@theme`) or plain CSS custom properties:

```bash
# Tailwind CSS v4 @theme tokens
npx agent-bubbles export-native --target tailwind --recipe examples/recipes/catppuccin-mocha.json --mode dark --out src/styles/chat-theme.css

# Plain CSS custom properties (:root --ab-*)
npx agent-bubbles export-native --target css-vars --recipe examples/recipes/catppuccin-mocha.json --mode dark --out src/styles/chat-tokens.css
```

Then import the generated file in your CSS (`@import "tailwindcss"; @import "./styles/chat-theme.css";`) and use classes like `bg-chat-canvas text-chat-ink border-chat-border rounded-chat` alongside Agent Bubbles' runtime surface engine.

---

## Run the Zero-CDN Local Smoke Demo

Serve the repository root over HTTP so native ES modules load cleanly:

```bash
python3 -m http.server 4173
# Open http://localhost:4173/examples/react-starter/
```

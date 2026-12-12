# Agent Bubbles · Vercel AI SDK (`useChat`) Starter

Style any **Vercel AI SDK** (`@ai-sdk/react`) streaming chat UI with live reactive mascots, model-aware personas, typing FX, and WCAG 2.1 AA themes in 5 minutes — with **zero runtime dependencies** and a **zero-CDN** interactive streaming simulator.

## Files Included

| File | Purpose |
| --- | --- |
| [`aiSdkBridge.mjs`](./aiSdkBridge.mjs) | Pure, browser-safe (`0` `node:*` imports) helper exporting `mapAiSdkStatus`, `normalizeAiSdkStatus`, `inferModelPersona`, and `attachAiSdkChat`. |
| [`ChatDemo.jsx`](./ChatDemo.jsx) | Copy-paste `'use client'` React component wiring `@ai-sdk/react`'s `useChat()` to `attachAiSdkChat`, `mapAiSdkStatus`, and `inferModelPersona`. |
| [`index.html`](./index.html) | Standalone zero-CDN interactive simulator driving `submitted` → `streaming` token chunks → `ready` (plus `error` & `Stop`) directly in any browser. |

---

## 5-Minute Integration Guide

### 1. Install `agent-bubbles`

```bash
npm install agent-bubbles
```

### 2. Import the Core Theme Stylesheet Once

Import `agent-bubbles/theme.css` in your Next.js `app/layout.tsx` or Vite `src/main.jsx`:

```js
import 'agent-bubbles/theme.css';
```

### 3. Copy `aiSdkBridge.mjs` & Wire `useChat()`

Copy [`aiSdkBridge.mjs`](./aiSdkBridge.mjs) into your app (and replace its relative `../../src/...` imports with `agent-bubbles/engine`, `agent-bubbles/recipe`, `agent-bubbles/contrast`, `agent-bubbles/matcher`, and `agent-bubbles/web-component`), then attach it to your chat container as shown in [`ChatDemo.jsx`](./ChatDemo.jsx):

```jsx
'use client';

import { useEffect, useRef } from 'react';
import { useChat } from '@ai-sdk/react';
import { attachAiSdkChat, inferModelPersona } from './aiSdkBridge.mjs';

export function StreamingChat({ model = 'anthropic/claude-sonnet-4-5' }) {
  const containerRef = useRef(null);
  const bridgeRef = useRef(null);
  const { messages, status } = useChat({ api: '/api/chat', body: { model } });

  useEffect(() => {
    bridgeRef.current = attachAiSdkChat(containerRef.current, {
      theme: 'catppuccin-mocha',
      mode: 'dark',
      model,
      status,
      mascot: 'builtin-svg',
    });
    return () => bridgeRef.current?.destroy();
  }, []);

  useEffect(() => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    bridgeRef.current?.sync({ model, status, liveTurnId: lastAssistant?.id });
  }, [model, status, messages]);

  const persona = inferModelPersona(model);

  return (
    <div ref={containerRef} style={{ position: 'relative', isolation: 'isolate' }}>
      {messages.map((m) => (
        <article
          key={m.id}
          data-ab-role={m.role === 'assistant' ? 'assistant' : 'user'}
          data-ab-message-id={m.id}
          data-ab-turn-persona={m.role === 'assistant' ? persona : undefined}
          data-ab-badge-host={m.role === 'assistant' ? 'true' : undefined}
        >
          <p>{m.content}</p>
        </article>
      ))}
      <form data-ab-role="composer">
        <textarea placeholder="Send a message..." />
      </form>
    </div>
  );
}
```

---

## Status & Persona Mapping Reference

### `mapAiSdkStatus(status)`

| Vercel AI SDK `useChat().status` | `mapAiSdkStatus()` (`data-ab-status`) | Host `data-ab-ai-sdk-status` | Live Turn (`data-ab-live-turn`) |
| --- | --- | --- | --- |
| `'submitted'` | `'thinking'` | `'submitted'` | `'true'` (awaiting first token) |
| `'streaming'` | `'thinking'` | `'streaming'` | `'true'` (actively streaming chunks) |
| `'ready'` | `'idle'` (`'done'` with `{ justFinished: true }`) | `'ready'` | Cleared cleanly |
| `'error'` | `'error'` | `'error'` | `'true'` (error mascot badge) |

> **Why `'streaming'` maps to `'thinking'`**: Agent Bubbles' canonical `AgentStatus` enum (`agent-bubbles/detect`) is `'idle' | 'thinking' | 'done' | 'error'`, where `'thinking'` drives the active streaming animation. `attachAiSdkChat` simultaneously writes `data-ab-ai-sdk-status` and `data-ab-streaming="true"` on the container so CSS and analytics can distinguish `'submitted'` vs `'streaming'`.

### `inferModelPersona(modelId)`

Automatically resolves Vercel AI SDK provider-qualified model IDs and model descriptor objects:

- `anthropic/claude-sonnet-4-5`, `claude-3-7-sonnet` → `'claude'`
- `openai/gpt-4o`, `o3-mini`, `openai:gpt-5` → `'chatgpt'`
- `google/gemini-2.5-pro`, `gemini-2.5-flash` → `'gemini'`
- `deepseek/deepseek-reasoner`, `deepseek-r1` → `'deepseek'`
- `xai/grok-3` → `'grok'`
- `alibaba/qwen-2.5-72b` → `'qwen'`
- `moonshot/kimi-k2` → `'kimi'`

---

## Try the Zero-CDN Local Simulator

Serve the repository root over HTTP and open [`index.html`](./index.html):

```bash
python3 -m http.server 4173
# Open http://localhost:4173/examples/vercel-ai-sdk-starter/
```

Pair this starter with the [Next.js 15 App Router Starter](../nextjs-app-router/README.md), [React 19 Starter](../react-starter/README.md), [Tailwind CSS v4 Starter](../tailwind-v4-starter/README.md), or explore all official starters in the [Examples Catalog](../README.md).

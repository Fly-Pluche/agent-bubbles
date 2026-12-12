# Agent Bubbles · Next.js 15 App Router Starter

Strictly typed, hydration-safe starter files for integrating **Agent Bubbles** into **Next.js 15 App Router** applications alongside **Tailwind CSS v4** and React Server Components.

## Files Included

| File | Purpose |
| --- | --- |
| [`AgentBubblesProvider.tsx`](./AgentBubblesProvider.tsx) | `'use client'` strictly typed TypeScript wrapper (`PartialRecipe`, `ColorMode` / `ThemeMode`, `AgentStatus`) with hydration-safe `useEffect` mount, reactive theme/mode/status syncing, live WCAG 2.1 `onContrast` callback, React Context (`useAgentBubblesContext`), and leak-free unmount. |
| [`page.tsx`](./page.tsx) | Clean Server Component page importing `agent-bubbles/theme.css` and rendering `<AgentBubblesProvider theme="catppuccin-mocha">` with semantic `data-ab-role` bubbles and composer. |

---

## Quick Start (Next.js 15 App Router + Tailwind CSS v4)

### 1. Install `agent-bubbles`

```bash
npm install agent-bubbles
```

### 2. Import the Core Theme Stylesheet Once

Import `agent-bubbles/theme.css` in `app/layout.tsx` (or inside a route `page.tsx`), right next to your Tailwind CSS v4 stylesheet:

```css
/* app/globals.css */
@import "tailwindcss";
@import "./agent-bubbles-tokens.css"; /* optional: generated via tailwind-v4-starter */
```

```tsx
// app/layout.tsx
import './globals.css';
import 'agent-bubbles/theme.css';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

> Tip: Generate matching Tailwind CSS v4 `@theme` utilities (`bg-chat-canvas`, `bg-chat-user`, `rounded-chat`, `backdrop-blur-chat`) from any of the 30 built-in themes with the [Tailwind CSS v4 Starter](../tailwind-v4-starter/README.md):
>
> ```bash
> node examples/tailwind-v4-starter/generate-tokens.mjs \
>   --theme catppuccin-mocha --mode dark --out app/agent-bubbles-tokens.css
> ```

### 3. Copy `AgentBubblesProvider.tsx` and Render from a Server Component

Copy [`AgentBubblesProvider.tsx`](./AgentBubblesProvider.tsx) into `components/AgentBubblesProvider.tsx`, then wrap your chat UI directly from any Server Component like [`page.tsx`](./page.tsx):

```tsx
import 'agent-bubbles/theme.css';
import { AgentBubblesProvider } from '@/components/AgentBubblesProvider';

export default function Page() {
  return (
    <AgentBubblesProvider
      theme="catppuccin-mocha"
      mode="dark"
      model="Claude 3.7 Sonnet"
      status="idle"
      mascot="builtin-svg"
    >
      <div data-ab-role="user">Hello from Next.js 15!</div>
      <article data-ab-role="assistant" data-ab-badge-host="true" data-ab-live-turn="true">
        Mounted cleanly after hydration with zero console warnings.
      </article>
      <form data-ab-role="composer">
        <textarea placeholder="Ask anything..." />
      </form>
    </AgentBubblesProvider>
  );
}
```

### 4. Read Live Contrast & Controls from Any Nested Client Component

```tsx
'use client';

import { useAgentBubblesContext } from '@/components/AgentBubblesProvider';

export function ThemeToolbar() {
  const { contrast, zen, setTheme, setMode, toggleZen } = useAgentBubblesContext();

  return (
    <div className="flex items-center gap-2">
      <span>WCAG {contrast.grade} ({contrast.minRatio.toFixed(1)}:1)</span>
      <button type="button" onClick={() => setTheme('tokyo-night-storm')}>Tokyo Night</button>
      <button type="button" onClick={() => setMode('light')}>Light</button>
      <button type="button" onClick={() => toggleZen()}>{zen ? 'Exit Zen' : 'Zen'}</button>
    </div>
  );
}
```

---

## Props Reference

| Prop | Type | Description |
| --- | --- | --- |
| `theme` / `preset` | `BuiltinThemeId \| string` | Built-in preset, flagship (`starship`, `tokyo-rain`, `liquid-glass`), or Developer Classic (`catppuccin-mocha`, `tokyo-night-storm`, `one-dark-pro`, `dracula-prism`, etc.). |
| `recipe` | `PartialRecipe` | Partial v2 recipe patch layered on top of `theme`. |
| `mode` | `ThemeMode` (`'auto' \| 'dark' \| 'light'`) | Color scheme override. |
| `status` | `StatusSetting \| AgentStatus` | Companion expression (`'auto' \| 'idle' \| 'thinking' \| 'done' \| 'error'`). |
| `model` / `persona` | `PersonaSetting \| string` | Active model string or persona ID (`claude`, `gemini`, `chatgpt`, `deepseek`, etc.). |
| `mascot` | `ChatElementMascotInput` | `'builtin-svg'`, `'builtin-chibi'`, `'off'`, boolean, or partial config. |
| `typingFx` | `ChatElementTypingFxInput` | Typing FX shorthand (`'sparkles'`, `'neon-pulse'`, `'ink-ripple'`) or config object. |
| `zen` | `boolean` | Quiet mode disabling backdrop particles, ornaments, and mascot badges. |
| `onContrast` | `(report, recipe) => void` | Fires with a live `auditRecipeContrast()` report (`ok`, `grade`, `minRatio`, `checks`). |
| `onRecipeChange` | `(recipe, meta) => void` | Fires on mount and every reactive/imperative recipe update. |

---

## Hydration & Bundle Safety Notes

- **Zero `node:*` imports in client bundles**: `AgentBubblesProvider.tsx` imports runtime APIs exclusively from browser-safe subpaths (`agent-bubbles/engine`, `agent-bubbles/recipe`, `agent-bubbles/contrast`, `agent-bubbles/matcher`, `agent-bubbles/web-component`) and uses `import type { ... } from 'agent-bubbles'` for TypeScript types.
- **Zero hydration mismatches**: No `data-ab-*` attributes or inline CSS custom properties are written during server rendering; `createBubbleEngine` mounts strictly inside `useEffect` and restores all DOM attributes and slots cleanly on unmount.
- Building a streaming AI chat? Pair this provider with the [Vercel AI SDK Starter](../vercel-ai-sdk-starter/README.md), or browse all starters in the [Examples Catalog](../README.md).

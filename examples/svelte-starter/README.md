# Agent Bubbles · Svelte 5 / SvelteKit Starter Kit

Copy-paste, zero-dependency starter files for integrating **Agent Bubbles** into **Svelte 5** (Vite) and **SvelteKit** applications using either the idiomatic `use:agentBubbles` action or the runes-powered `<AgentBubblesChat>` wrapper component.

## Files Included

| File | Purpose |
| --- | --- |
| [`agentBubblesAction.mjs`](./agentBubblesAction.mjs) | Browser-safe Svelte action (`use:agentBubbles={params}`) with `{ update, destroy }` lifecycle, `resolveSvelteBubbleOptions`, `onChange`, and WCAG `onContrast` callbacks. |
| [`AgentBubblesChat.svelte`](./AgentBubblesChat.svelte) | Drop-in Svelte 5 runes (`$props`, `$state`, `$derived`, `$effect`) wrapper component using `use:agentBubbles`. |

---

## Quick Start (SvelteKit / Vite + Svelte 5)

1. Install `agent-bubbles` and copy `agentBubblesAction.mjs` and `AgentBubblesChat.svelte` into your project (`src/lib/agent-bubbles/`). Update the relative imports at the top of `agentBubblesAction.mjs` to the browser-safe package subpaths:

```js
import { createBubbleEngine } from 'agent-bubbles/engine';
import { normalizeRecipe, patchRecipe } from 'agent-bubbles/recipe';
import { auditRecipeContrast } from 'agent-bubbles/contrast';
import { matchModel } from 'agent-bubbles/matcher';
import { resolveBuiltinTheme } from 'agent-bubbles/web-component';
```

2. Import the core stylesheet once in `src/routes/+layout.svelte` (SvelteKit) or `src/main.js` (Vite):

```js
import 'agent-bubbles/theme.css';
```

3. Wrap your chat transcript and composer with `<AgentBubblesChat>`:

```svelte
<script>
  import AgentBubblesChat from '$lib/agent-bubbles/AgentBubblesChat.svelte';

  let theme = $state('catppuccin-mocha');
  let mode = $state('dark');
  let streaming = $state(false);
  let grade = $state('AA');

  const messages = [
    { id: 1, role: 'user', text: 'Summarize our Svelte 5 migration checklist.' },
    { id: 2, role: 'assistant', text: 'Runes active — all 30 built-in themes pass WCAG 2.1 AA.' },
  ];
</script>

<AgentBubblesChat
  {theme}
  {mode}
  model="Claude 3.7 Sonnet"
  status={streaming ? 'thinking' : 'idle'}
  mascot="builtin-svg"
  onContrast={(report) => (grade = report.grade)}
>
  <p class="contrast-pill">WCAG {grade}</p>

  {#each messages as msg (msg.id)}
    <div
      data-ab-role={msg.role}
      data-ab-badge-host={msg.role === 'assistant' ? 'true' : undefined}
    >
      {msg.text}
    </div>
  {/each}

  <form data-ab-role="composer">
    <textarea placeholder="Write a message..."></textarea>
  </form>
</AgentBubblesChat>
```

---

## Using `use:agentBubbles` Directly

Attach the action to any existing chat container without adding an extra wrapper element:

```svelte
<script>
  import { agentBubbles } from '$lib/agent-bubbles/agentBubblesAction.mjs';

  let theme = $state('one-dark-pro');
  let mode = $state('dark');
  let status = $state('idle');
  let zen = $state(false);
  let minRatio = $state(null);
</script>

<section
  use:agentBubbles={{
    theme,
    mode,
    status,
    zen,
    model: 'Gemini 2.5',
    mascot: 'builtin-svg',
    onContrast: (report) => (minRatio = report.minRatio.toFixed(1)),
  }}
  style="position: relative; isolation: isolate;"
>
  <button type="button" onclick={() => (theme = 'everforest-moss')}>Everforest Moss</button>
  <button type="button" onclick={() => (mode = mode === 'dark' ? 'light' : 'dark')}>Toggle Mode</button>
  <button type="button" onclick={() => (zen = !zen)}>{zen ? 'Exit Zen' : 'Zen'}</button>

  <div data-ab-role="user">Hello from Svelte 5!</div>
  <article data-ab-role="assistant" data-ab-badge-host="true">
    Minimum WCAG ratio: {minRatio ?? '—'}:1
  </article>
  <form data-ab-role="composer"><textarea></textarea></form>
</section>
```

---

## Action Parameters & Callbacks

| Param | Type | Description |
| --- | --- | --- |
| `theme` / `preset` | `string` | Built-in theme ID (Developer Classics like `catppuccin-mocha`, `one-dark-pro`, `everforest-moss`, flagships like `starship`, `tokyo-rain`, or base presets). |
| `recipe` | `object` | Full v2 recipe or partial patch layered on top of `theme`. |
| `mode` | `'auto' \| 'dark' \| 'light'` | Color scheme override. |
| `status` | `'auto' \| 'idle' \| 'thinking' \| 'done' \| 'error'` | Companion status animation. |
| `model` / `persona` | `string` | Active model name or persona ID (`claude`, `gemini`, `chatgpt`, `deepseek`, etc.). |
| `typingFx` | `string \| object` | Caret/composer typing FX shorthand (e.g. `'sparkles'`, `'ink-ripple'`, `'aurora-ribbon'`) or config object. |
| `mascot` | `boolean \| string \| object` | `'builtin-svg'`, `'builtin-chibi'`, `'off'`, boolean, or mascot config. |
| `backdrop` | `string \| object` | Ambient or particle backdrop override. |
| `scope` | `'bubbles+composer' \| 'bubbles-only' \| 'composer-only'` | Styled regions inside the element. |
| `zen` | `boolean` | Quiet mode hiding particles, ornaments, and mascot badges. |
| `onChange` | `(recipe, meta) => void` | Fires after mount and every reactive update with the normalized active recipe. |
| `onContrast` | `(report, recipe) => void` | Fires with a live `auditRecipeContrast()` report (`ok`, `grade`, `minRatio`, `checks`). |

---

## SvelteKit & SSR Notes

- Svelte `use:` actions only run on the client after hydration; `agentBubblesAction.mjs` also guards against missing `document` and contains **zero `node:*` imports**, so SSR builds in SvelteKit work out of the box.
- Removing the element triggers `destroy()`, which disconnects observers, clears timers, removes every `[data-ab-managed="true"]` slot, and restores the host element's original attributes and inline CSS variables.
- Pair with Tailwind CSS v4 semantic tokens using the [Tailwind CSS v4 Starter](../tailwind-v4-starter/README.md) or explore the zero-framework [Astro Island Starter](../astro-starter/README.md).

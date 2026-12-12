# Agent Bubbles · Official Examples & Starter Kits

Zero-dependency, browser-safe starter kits, standalone zero-CDN HTML demos, theme recipes, and host integrations for **Agent Bubbles**.

Every client module in this directory has **zero runtime dependencies**, **zero `node:*` imports**, **zero CDN URLs**, and **WCAG 2.1 AA/AAA** contrast verification built in.

---

## Directory Catalog

| Example | Stack / Integration | Key Entry Files | What It Shows |
| --- | --- | --- | --- |
| [`web-embed/`](./web-embed/README.md) | Vanilla ESM (HTML + JS) | [`index.html`](./web-embed/index.html) | Minimal <20-line drop-in `createBubbleEngine` embed with zero build step. |
| [`web-component-demo/`](./web-component-demo/README.md) | Web Components (`<agent-bubbles-chat>`) | [`index.html`](./web-component-demo/index.html) | Declarative Custom Element attributes (`theme`, `mode`, `typing-fx`, `mascot`, `zen`) and `ab-change` events. |
| [`react-starter/`](./react-starter/README.md) | React 18/19 + Vite | [`useAgentBubbles.mjs`](./react-starter/useAgentBubbles.mjs), [`AgentBubblesChat.jsx`](./react-starter/AgentBubblesChat.jsx), [`index.html`](./react-starter/index.html) | SSR-safe `useAgentBubbles` hook, `<AgentBubblesChat>` wrapper, and live recipe diffing smoke demo. |
| [`nextjs-app-router/`](./nextjs-app-router/README.md) | Next.js 15 App Router + TypeScript | [`AgentBubblesProvider.tsx`](./nextjs-app-router/AgentBubblesProvider.tsx), [`page.tsx`](./nextjs-app-router/page.tsx) | Strictly typed `'use client'` provider + Server Component shell with Catppuccin Mocha, live WCAG contrast callback, and hydration-safe teardown. |
| [`vercel-ai-sdk-starter/`](./vercel-ai-sdk-starter/README.md) | Vercel AI SDK (`@ai-sdk/react` `useChat`) | [`aiSdkBridge.mjs`](./vercel-ai-sdk-starter/aiSdkBridge.mjs), [`ChatDemo.jsx`](./vercel-ai-sdk-starter/ChatDemo.jsx), [`index.html`](./vercel-ai-sdk-starter/index.html) | Streaming status bridge (`submitted` → `streaming` → `ready` / `error`), model persona routing (`inferModelPersona`), and zero-CDN streaming simulator. |
| [`vue-starter/`](./vue-starter/README.md) | Vue 3 / Nuxt 3–4 | [`useAgentBubbles.mjs`](./vue-starter/useAgentBubbles.mjs), [`AgentBubblesChat.vue`](./vue-starter/AgentBubblesChat.vue) | Composition API composable (`useAgentBubbles`) with ref/getter reactivity and SFC wrapper. |
| [`svelte-starter/`](./svelte-starter/README.md) | Svelte 5 / SvelteKit | [`agentBubblesAction.mjs`](./svelte-starter/agentBubblesAction.mjs), [`AgentBubblesChat.svelte`](./svelte-starter/AgentBubblesChat.svelte) | Idiomatic `use:agentBubbles` action and Svelte 5 runes (`$props`, `$state`, `$derived`, `$effect`) wrapper. |
| [`solid-starter/`](./solid-starter/README.md) | SolidJS / SolidStart | [`createAgentBubbles.mjs`](./solid-starter/createAgentBubbles.mjs), [`AgentBubblesChat.jsx`](./solid-starter/AgentBubblesChat.jsx) | Fine-grained `createAgentBubbles` primitive, `use:agentBubbles` directive factory, and leak-free `onCleanup` lifecycle. |
| [`astro-starter/`](./astro-starter/README.md) | Astro 4/5 + Starlight / MDX | [`AgentBubblesChat.astro`](./astro-starter/AgentBubblesChat.astro) | Zero-framework Astro island wrapper over `<agent-bubbles-chat>` with full TypeScript `Props`. |
| [`tailwind-v4-starter/`](./tailwind-v4-starter/README.md) | Tailwind CSS v4 `@theme` | [`generate-tokens.mjs`](./tailwind-v4-starter/generate-tokens.mjs), [`index.html`](./tailwind-v4-starter/index.html) | Zero-dependency `@theme` + `:root --ab-*` semantic design token generator CLI and live switcher demo. |
| [`open-webui-theme/`](./open-webui-theme/README.md) | Open WebUI / LibreChat / LobeChat | [`generate.mjs`](./open-webui-theme/generate.mjs) | Ready-to-paste self-hosted LLM Web UI stylesheet generator across built-in themes and custom recipes. |
| [`recipes/`](./recipes/) | Portable v2 JSON Recipes (23 files) | [`catppuccin-mocha.json`](./recipes/catppuccin-mocha.json), [`tokyo-rain.json`](./recipes/tokyo-rain.json) | Complete collection of Flagship, Developer Classic, and custom showcase recipes validated against `schemas/recipe.schema.json`. |
| [`codex-theme-host-integration.mjs`](./codex-theme-host-integration.mjs) | Host / Desktop Integration (Node) | [`codex-theme-host-integration.mjs`](./codex-theme-host-integration.mjs) | Minimal host-side payload integration using `agent-bubbles/adapters/codex-theme`. |

---

## Custom Character Packs & Local Avatars

- [`custom-character-pack.json`](./custom-character-pack.json): Sample custom mascot character pack mapping persona states to local image files.
- [`avatars/`](./avatars/): Sample local mascot assets referenced by `custom-character-pack.json`.

---

## Run Any Standalone Zero-CDN Demo Locally

ES modules require HTTP(S) rather than `file://`. From the repository root, start any static server:

```bash
python3 -m http.server 4173
```

Then open any standalone interactive demo in your browser:

- `http://localhost:4173/examples/vercel-ai-sdk-starter/` — Vercel AI SDK streaming simulator (`submitted` → `streaming` → `ready` / `error`)
- `http://localhost:4173/examples/react-starter/` — React hook lifecycle + Web Component + live recipe diffing
- `http://localhost:4173/examples/tailwind-v4-starter/` — Tailwind CSS v4 `@theme` token switcher
- `http://localhost:4173/examples/web-component-demo/` — `<agent-bubbles-chat>` Custom Element demo
- `http://localhost:4173/examples/web-embed/` — Minimal <20-line vanilla ESM embed

---

## Further Reading

- [Main Documentation](../README.md)
- [JavaScript & TypeScript SDK Guide](../docs/sdk.md)
- [Native Theme Exporters (VS Code, Zed, Tailwind, Ghostty, Alacritty, Base16, Codex, OpenCode)](../docs/native-themes.md)

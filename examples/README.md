# Agent Bubbles · Official Examples & Starter Kits

Zero-dependency, browser-safe starter kits, standalone zero-CDN HTML demos, CLI ecosystem workflows, theme recipes, and host integrations for **Agent Bubbles** (**16 official examples & starters**).

Every browser client module in this directory has **zero runtime dependencies**, **zero `node:*` imports**, **zero CDN URLs**, **zero `innerHTML`**, and **WCAG 2.1 AA/AAA** contrast verification built in.

---

## Directory Catalog (16 Official Examples & Starters)

| Example | Stack / Integration | Key Entry Files | What It Shows |
| --- | --- | --- | --- |
| [`web-embed/`](./web-embed/README.md) | Vanilla ESM (HTML + JS) | [`index.html`](./web-embed/index.html) | Minimal <20-line drop-in `createBubbleEngine` embed with zero build step. |
| [`web-component-demo/`](./web-component-demo/README.md) | Web Components (`<agent-bubbles-chat>`) | [`index.html`](./web-component-demo/index.html) | Declarative Custom Element attributes (`theme`, `mode`, `typing-fx`, `mascot`, `zen`) and `ab-change` events. |
| [`htmx-alpine-starter/`](./htmx-alpine-starter/README.md) | HTMX / Alpine.js / SSR HTML | [`index.html`](./htmx-alpine-starter/index.html) | Zero-build server-rendered HTML starter using `<agent-bubbles-chat>` with progressive-enhancement form/SSE partial appending, live preset switcher, dark/light toggle, and typing status indicator. |
| [`react-starter/`](./react-starter/README.md) | React 18/19 + Vite | [`useAgentBubbles.mjs`](./react-starter/useAgentBubbles.mjs), [`AgentBubblesChat.jsx`](./react-starter/AgentBubblesChat.jsx), [`index.html`](./react-starter/index.html) | SSR-safe `useAgentBubbles` hook, `<AgentBubblesChat>` wrapper, and live recipe diffing smoke demo. |
| [`nextjs-app-router/`](./nextjs-app-router/README.md) | Next.js 15 App Router + TypeScript | [`AgentBubblesProvider.tsx`](./nextjs-app-router/AgentBubblesProvider.tsx), [`page.tsx`](./nextjs-app-router/page.tsx) | Strictly typed `'use client'` provider + Server Component shell with Catppuccin Mocha, live WCAG contrast callback, and hydration-safe teardown. |
| [`vercel-ai-sdk-starter/`](./vercel-ai-sdk-starter/README.md) | Vercel AI SDK (`@ai-sdk/react` `useChat`) | [`aiSdkBridge.mjs`](./vercel-ai-sdk-starter/aiSdkBridge.mjs), [`ChatDemo.jsx`](./vercel-ai-sdk-starter/ChatDemo.jsx), [`index.html`](./vercel-ai-sdk-starter/index.html) | Streaming status bridge (`submitted` → `streaming` → `ready` / `error`), model persona routing (`inferModelPersona`), and zero-CDN streaming simulator. |
| [`vue-starter/`](./vue-starter/README.md) | Vue 3 / Nuxt 3–4 | [`useAgentBubbles.mjs`](./vue-starter/useAgentBubbles.mjs), [`AgentBubblesChat.vue`](./vue-starter/AgentBubblesChat.vue) | Composition API composable (`useAgentBubbles`) with ref/getter reactivity and SFC wrapper. |
| [`svelte-starter/`](./svelte-starter/README.md) | Svelte 5 / SvelteKit | [`agentBubblesAction.mjs`](./svelte-starter/agentBubblesAction.mjs), [`AgentBubblesChat.svelte`](./svelte-starter/AgentBubblesChat.svelte) | Idiomatic `use:agentBubbles` action and Svelte 5 runes (`$props`, `$state`, `$derived`, `$effect`) wrapper. |
| [`solid-starter/`](./solid-starter/README.md) | SolidJS / SolidStart | [`createAgentBubbles.mjs`](./solid-starter/createAgentBubbles.mjs), [`AgentBubblesChat.jsx`](./solid-starter/AgentBubblesChat.jsx) | Fine-grained `createAgentBubbles` primitive, `use:agentBubbles` directive factory, and leak-free `onCleanup` lifecycle. |
| [`astro-starter/`](./astro-starter/README.md) | Astro 4/5 + Starlight / MDX | [`AgentBubblesChat.astro`](./astro-starter/AgentBubblesChat.astro) | Zero-framework Astro island wrapper over `<agent-bubbles-chat>` with full TypeScript `Props`. |
| [`tailwind-v4-starter/`](./tailwind-v4-starter/README.md) | Tailwind CSS v4 `@theme` | [`generate-tokens.mjs`](./tailwind-v4-starter/generate-tokens.mjs), [`index.html`](./tailwind-v4-starter/index.html) | Zero-dependency `@theme` + `:root --ab-*` semantic design token generator CLI and live switcher demo. |
| [`open-webui-theme/`](./open-webui-theme/README.md) | Open WebUI / LibreChat / LobeChat | [`generate.mjs`](./open-webui-theme/generate.mjs) | Ready-to-paste self-hosted LLM Web UI stylesheet generator across built-in themes and custom recipes. |
| [`dotfiles-rice-workflow/`](./dotfiles-rice-workflow/README.md) | Dotfiles / Terminal & Editor Ricing (Node CLI) | [`sync-rice.mjs`](./dotfiles-rice-workflow/sync-rice.mjs) | Synthesize a WCAG AA/AAA OKLCH theme from a single seed color and export `recipe.json`, `SUMMARY.md`, and all 12 native IDE/terminal configs into one folder. |
| [`catalog-api-consumer/`](./catalog-api-consumer/README.md) | Raycast / Alfred / `fzf` & `catalog.json` API (Node CLI) | [`index.mjs`](./catalog-api-consumer/index.mjs) | Consume local or GitHub Pages `catalog.json` with search, category, mode, and WCAG `--min-contrast` filtering across `table`, `json`, `alfred`, and `fzf` formats. |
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

- `http://localhost:4173/examples/htmx-alpine-starter/` — HTMX / Alpine.js / SSR progressive-enhancement starter over `<agent-bubbles-chat>`
- `http://localhost:4173/examples/vercel-ai-sdk-starter/` — Vercel AI SDK streaming simulator (`submitted` → `streaming` → `ready` / `error`)
- `http://localhost:4173/examples/react-starter/` — React hook lifecycle + Web Component + live recipe diffing
- `http://localhost:4173/examples/tailwind-v4-starter/` — Tailwind CSS v4 `@theme` token switcher
- `http://localhost:4173/examples/web-component-demo/` — `<agent-bubbles-chat>` Custom Element demo
- `http://localhost:4173/examples/web-embed/` — Minimal <20-line vanilla ESM embed

---

## Run Ecosystem CLI Workflows Locally

```bash
# 1. Single-seed OKLCH dotfiles ricing -> recipe.json + SUMMARY.md + all 12 native configs
node examples/dotfiles-rice-workflow/sync-rice.mjs \
  --seed "#0ea5e9" --harmony triadic --vibe midnight --contrast AAA --mode dark --out ./my-rice

# 2. Query the static catalog.json API for Raycast / Alfred / fzf
node examples/catalog-api-consumer/index.mjs --search catppuccin --format table
node examples/catalog-api-consumer/index.mjs --min-contrast 7 --format alfred
node examples/catalog-api-consumer/index.mjs --format fzf | fzf --delimiter=$'\t' --with-nth=1..4
```

---

## Further Reading

- [Main Documentation](../README.md)
- [JavaScript & TypeScript SDK Guide](../docs/sdk.md)
- [Native Theme Exporters (VS Code, Zed, Tailwind, Ghostty, Alacritty, WezTerm, Kitty, Warp, Base16, Codex, OpenCode)](../docs/native-themes.md)
- [Cross-Platform Packaging Guide (Nix, Homebrew, Scoop)](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/README.md)

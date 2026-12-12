# Agent Bubbles · Tailwind CSS v4 `@theme` Starter

Generate WCAG 2.1 AA/AAA-verified **Tailwind CSS v4 `@theme`** design tokens and matching `:root --ab-*` CSS custom properties from any of the **30 built-in Agent Bubbles themes** (or your own custom recipe JSON) — with zero runtime dependencies and a standalone zero-CDN interactive demo.

## Files Included

| File | Purpose |
| --- | --- |
| [`generate-tokens.mjs`](./generate-tokens.mjs) | Zero-dependency Node CLI emitting Tailwind CSS v4 `@theme` + `:root` CSS variables via `exportNativeTheme('tailwind')` and `exportNativeTheme('css-vars')`, with atomic writes and `.app`/symlink protection. |
| [`index.html`](./index.html) | Zero-CDN interactive browser demo pairing live `exportNativeTheme('tailwind')` semantic utilities with `createBubbleEngine` across Flagship and Developer Classic themes. |

---

## Step 1 — Generate Your Tailwind v4 Theme File

List all 30 available built-in themes (10 Developer Classics, 6 Flagship scenes, 7 curated mixes, and 7 base presets):

```bash
node examples/tailwind-v4-starter/generate-tokens.mjs --list
```

Emit a combined `@theme` + `:root` token stylesheet for any theme and mode:

```bash
# Catppuccin Mocha (dark) -> src/styles/chat-theme.css
node examples/tailwind-v4-starter/generate-tokens.mjs --theme catppuccin-mocha --mode dark --out src/styles/chat-theme.css

# One Dark Pro (light) -> stdout
node examples/tailwind-v4-starter/generate-tokens.mjs --theme one-dark-pro --mode light

# Custom recipe JSON -> Tailwind @theme block only
node examples/tailwind-v4-starter/generate-tokens.mjs --recipe ./my-theme.json --mode dark --tailwind-only --out src/styles/chat-theme.css
```

You can also export directly via the main CLI:

```bash
npx agent-bubbles export-native --target tailwind --recipe examples/recipes/one-dark-pro.json --mode dark --out src/styles/chat-theme.css
```

---

## Step 2 — Import into Tailwind CSS v4

Import the generated stylesheet immediately after `@import "tailwindcss";` in your main CSS entrypoint (e.g. `src/app.css`):

```css
@import "tailwindcss";
@import "./chat-theme.css";
```

Tailwind CSS v4 automatically turns every `@theme` variable into first-class utility classes:

| `@theme` Token | Tailwind v4 Utility | Purpose |
| --- | --- | --- |
| `--color-chat-canvas` | `bg-chat-canvas` | Chat viewport background |
| `--color-chat-surface` | `bg-chat-surface` | Secondary panel / card surface |
| `--color-chat-elevated` | `bg-chat-elevated` | Header bars, pills, and popover chrome |
| `--color-chat-ink` / `--color-chat-muted` | `text-chat-ink` / `text-chat-muted` | Primary and secondary foreground text |
| `--color-chat-user` / `--color-chat-user-ink` | `bg-chat-user text-chat-user-ink` | User message bubble surface + readable ink |
| `--color-chat-assistant` / `--color-chat-assistant-ink` | `bg-chat-assistant text-chat-assistant-ink` | Assistant bubble surface + readable ink |
| `--color-chat-composer` / `--color-chat-composer-ink` | `bg-chat-composer text-chat-composer-ink` | Chat input composer container |
| `--color-chat-accent` / `--color-chat-accent-ink` | `bg-chat-accent text-chat-accent-ink` | Primary send button and active badges |
| `--color-chat-border` | `border-chat-border` | Subtle divider and bubble hairline borders |
| `--color-chat-added` / `warning` / `removed` / `info` / `skill` | `text-chat-added`, `text-chat-warning`, … | Semantic diff, tool, and status accents |
| `--radius-chat` / `--radius-chat-composer` | `rounded-chat` / `rounded-chat-composer` | Bubble and composer corner geometry |
| `--blur-chat` | `backdrop-blur-chat` | Glassmorphism backdrop blur radius |

---

## Step 3 — Style Chat Markup with Semantic Utilities

```html
<section class="bg-chat-canvas text-chat-ink rounded-chat border border-chat-border p-5 space-y-4">
  <div class="ml-auto max-w-md bg-chat-user text-chat-user-ink rounded-chat border border-chat-border px-4 py-3 backdrop-blur-chat">
    How do I switch between Catppuccin Mocha and One Dark Pro?
  </div>

  <article class="max-w-md bg-chat-assistant text-chat-assistant-ink rounded-chat border border-chat-border px-4 py-3 backdrop-blur-chat">
    Swap the generated token file or call <code>exportNativeTheme(recipe, { target: 'tailwind' })</code> at runtime.
  </article>

  <form class="flex items-center gap-3 bg-chat-composer text-chat-composer-ink rounded-chat-composer border border-chat-border px-4 py-2.5">
    <input class="flex-1 bg-transparent outline-none placeholder:text-chat-muted" placeholder="Message your AI assistant..." />
    <button class="rounded-full bg-chat-accent text-chat-accent-ink px-4 py-1.5 font-semibold">Send</button>
  </form>
</section>
```

---

## Multi-Theme Scoping (`--slug`) & Live Engine Pairing

Pass `--slug` to scope the companion CSS custom properties to `[data-theme="<slug>"]` when bundling multiple themes in one stylesheet:

```bash
node examples/tailwind-v4-starter/generate-tokens.mjs --theme catppuccin-mocha --mode dark --slug catppuccin-dark --out src/styles/catppuccin-dark.css
node examples/tailwind-v4-starter/generate-tokens.mjs --theme one-dark-pro --mode light --slug onedark-light --out src/styles/onedark-light.css
```

Combine these Tailwind v4 tokens with full live Agent Bubbles effects, typing FX, and mascots in any framework:

- [Svelte 5 / SvelteKit Starter](../svelte-starter/README.md)
- [Astro 4 / 5 Island Starter](../astro-starter/README.md)
- [React 18 / 19 Starter](../react-starter/README.md)
- [Vue 3 / Nuxt Starter](../vue-starter/README.md)

---

## Run the Interactive Zero-CDN Demo Locally

Serve the repository root over HTTP so native ES modules load cleanly:

```bash
python3 -m http.server 4173
# Open http://localhost:4173/examples/tailwind-v4-starter/
```

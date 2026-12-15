# Developer SDK Guide

Embed **Agent Bubbles** directly into any web chat application, Next.js 15 / React 19 / Vercel AI SDK / Vue 3 / Svelte 5 / SolidJS / Astro / Tailwind v4 app, self-hosted LLM UI, Node.js build pipeline, or desktop host integration using **zero-dependency ES modules** (`Node.js >= 22.13.0`, standard browser ESM), full **TypeScript declarations** ([`types/index.d.ts`](../types/index.d.ts)), and **JSON Schema Draft 2020-12** ([`schemas/recipe.schema.json`](../schemas/recipe.schema.json)).

- [1. Quickstart & Framework Starters (16-Entry Official Catalog)](#1-quickstart--framework-starters-16-entry-official-catalog)
- [2. `<agent-bubbles-chat>` Web Component (<10 Lines of HTML)](#2-agent-bubbles-chat-web-component-10-lines-of-html)
- [3. CSS Isolation, Markup & Custom Properties](#3-css-isolation-markup--custom-properties)
- [4. Engine Runtime API (`createBubbleEngine`)](#4-engine-runtime-api-createbubbleengine)
- [5. Recipes, Schema Validation, Contrast Auditing, Diff, Universal Theme Importer & OKLCH Harmony](#5-recipes-schema-validation-contrast-auditing-diff-universal-theme-importer--oklch-harmony)
- [6. Build-Time Compilation, Pure-SVG Builds & Host Integration (Node.js)](#6-build-time-compilation-pure-svg-builds--host-integration-nodejs)
- [7. Portable Share Links, 12-Format Native Theme Export & Static `catalog.json` API](#7-portable-share-links-12-format-native-theme-export--static-catalogjson-api)
- [8. Custom Personas, Model Routing & Standalone Effects](#8-custom-personas-model-routing--standalone-effects)
- [9. Signals, Slots & Custom Host Adapters](#9-signals-slots--custom-host-adapters)
- [10. TypeScript & JSON Schema IDE Workflow](#10-typescript--json-schema-ide-workflow)
- [11. Complete Package Exports Reference](#11-complete-package-exports-reference)

---

## 1. Quickstart & Framework Starters (16-Entry Official Catalog)

> **Important (Browser vs. Node imports)**: The root entrypoint `'agent-bubbles'` ([`src/index.mjs`](../src/index.mjs)) re-exports Node-side compilers and desktop adapters (`node:fs`, `node:os`). In **browser apps**, import the dedicated **browser-safe subpaths** (`agent-bubbles/engine`, `agent-bubbles/web-component`, `agent-bubbles/recipe`, `agent-bubbles/validate`, `agent-bubbles/contrast`, `agent-bubbles/diff`, `agent-bubbles/import-theme`, `agent-bubbles/harmony`, `agent-bubbles/share`, `agent-bubbles/native-theme`, `agent-bubbles/presets`, `agent-bubbles/theme.css`, etc.). See the [complete exports table](#11-complete-package-exports-reference) and the [16-entry Official Examples & Starter Kits catalog](../examples/README.md).

### Ready-to-Use Ecosystem Starters

Browse the full [16-entry catalog](../examples/README.md) (including vanilla [Web Embed](../examples/web-embed/README.md), [`<agent-bubbles-chat>` Web Component demo](../examples/web-component-demo/README.md), [24 portable JSON recipes](../examples/recipes/), and [Node host integration](../examples/codex-theme-host-integration.mjs)):

| Stack | Starter Directory | Highlights |
| --- | --- | --- |
| **React 18/19 + Vite** | [`examples/react-starter/`](../examples/react-starter/README.md) | SSR-safe `createUseAgentBubbles` / `useAgentBubbles` hook, `'use client'` `<AgentBubblesChat>` component, React 19 native Custom Element usage, live recipe diffing, and zero-CDN demo (`index.html`). |
| **Next.js 15 App Router + TS** | [`examples/nextjs-app-router/`](../examples/nextjs-app-router/README.md) | Strictly typed `'use client'` `AgentBubblesProvider.tsx` (`useAgentBubblesContext`) + Server Component `page.tsx`, hydration-safe mount/unmount, Tailwind CSS v4 integration, and live WCAG `onContrast` callback. |
| **Vercel AI SDK (`useChat`)** | [`examples/vercel-ai-sdk-starter/`](../examples/vercel-ai-sdk-starter/README.md) | Browser-safe `aiSdkBridge.mjs` (`mapAiSdkStatus`, `normalizeAiSdkStatus`, `inferModelPersona`, `attachAiSdkChat`) wiring `submitted` → `streaming` → `ready` / `error` to reactive mascots, plus `ChatDemo.jsx` and a zero-CDN streaming simulator (`index.html`). |
| **Vue 3 / Nuxt 3–4** | [`examples/vue-starter/`](../examples/vue-starter/README.md) | SSR-safe Composition API `useAgentBubbles` composable (`onMounted` / `onBeforeUnmount`), `<AgentBubblesChat.vue>` SFC wrapper with reactive props and `defineExpose`, plus Nuxt `isCustomElement` config. |
| **Svelte 5 / SvelteKit** | [`examples/svelte-starter/`](../examples/svelte-starter/README.md) | Browser-safe `use:agentBubbles` Svelte action (`agentBubblesAction.mjs`) with `{ update, destroy }` lifecycle, `onChange` / `onContrast` callbacks, plus runes-powered `<AgentBubblesChat.svelte>` wrapper. |
| **SolidJS / SolidStart** | [`examples/solid-starter/`](../examples/solid-starter/README.md) | Fine-grained `createAgentBubbles` primitive, `createAgentBubblesDirective` (`use:agentBubbles`), `<AgentBubblesChat.jsx>` wrapper using `splitProps`, `onContrast` WCAG auditing, and leak-free `onCleanup` teardown. |
| **Astro 4 / 5 Islands** | [`examples/astro-starter/`](../examples/astro-starter/README.md) | Zero-framework `<AgentBubblesChat.astro>` wrapper around `<agent-bubbles-chat>` with typed `Props`, View Transitions compatibility, zero-CLS host styles, and no `client:load` JS framework overhead. |
| **Tailwind CSS v4 `@theme`** | [`examples/tailwind-v4-starter/`](../examples/tailwind-v4-starter/README.md) | Pure-Node token generator (`generate-tokens.mjs`) emitting WCAG-verified `@theme` + `:root` semantic utilities (`bg-chat-user`, `text-chat-ink`, `rounded-chat`, `backdrop-blur-chat`) plus interactive zero-CDN demo. |
| **Open WebUI / LibreChat / LobeChat** | [`examples/open-webui-theme/`](../examples/open-webui-theme/README.md) | Pure-Node CSS theme generator (`generate.mjs`) outputting WCAG-checked `--ab-*` tokens, platform bridges, and pure-SVG scoped core CSS for all **31 catalog themes** or custom recipe JSONs. |
| **HTMX / Alpine.js / SSR HTML** | [`examples/htmx-alpine-starter/`](../examples/htmx-alpine-starter/README.md) | Zero-build server-rendered HTML starter using `<agent-bubbles-chat>` with HTMX swaps and Alpine.js state, no bundler required. |
| **Dotfiles / Terminal & Editor Ricing** | [`examples/dotfiles-rice-workflow/`](../examples/dotfiles-rice-workflow/README.md) | `sync-rice.mjs` turns one OKLCH seed color (`generateHarmonyTheme`) into a WCAG AA recipe, a `SUMMARY.md`, and all 12 native editor/terminal configs. |
| **Raycast / Alfred / `fzf` (`catalog.json`)** | [`examples/catalog-api-consumer/`](../examples/catalog-api-consumer/README.md) | Node CLI that reads a local or GitHub Pages `catalog.json` and emits searchable theme lists with WCAG grades, `#r=` hashes, and CLI snippets. |

### Step 1 — Load the Theme Stylesheet

Import [`agent-bubbles/theme.css`](../src/modules/theme.css) via your bundler, or link a compiled stylesheet generated by `compileThemeCss({ target: 'generic', bundleAllModules: true })` (or `node bin/cli.mjs export-css --mascot builtin-svg --lean --out theme.css` for pure-SVG output):

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css" />
```

### Step 2 — Tag Your Chat DOM with `data-ab-role`

Agent Bubbles never relies on brittle class names in generic web apps. Mark the chat container and each `user`, `assistant`, and `composer` host:

```html
<section id="chat-root" data-ab-skin="sakura-breeze" data-ab-mode="dark">
  <div class="messages">
    <div data-ab-role="user">Design a calm polar workspace theme.</div>
    <article data-ab-role="assistant" data-ab-turn-persona="claude" data-ab-live-turn="true">
      Here is a frosted palette with a summer fireflies backdrop and ink-ripple keystrokes.
    </article>
  </div>
  <form data-ab-role="composer">
    <textarea placeholder="Write a message..."></textarea>
  </form>
</section>
```

### Step 3 — Mount `createBubbleEngine()`

```js
import { createBubbleEngine } from 'agent-bubbles/engine';

const root = document.getElementById('chat-root');

const engine = createBubbleEngine(root, {
  basePreset: 'sakura-breeze',
  mode: 'auto', // 'auto' | 'light' | 'dark'
  persona: 'auto', // 'auto' | 'gemini' | 'claude' | 'chatgpt' | 'deepseek' | custom id
  surface: { opacity: 0.78, blur: 10 },
  backdrop: { ambient: 'fireflies', effect: 'sakura-rain', intensity: 0.45 },
  typingFx: { effect: 'ink-ripple', anchor: 'caret', intensity: 0.7 },
  policy: { scope: 'bubbles+composer' },
}).mount();

// Live-update any layer without remounting
engine.setTypingFx({ effect: 'aurora-ribbon', anchor: 'caret' });
engine.setStatus('thinking');

// Toggle Zen mode (also bound to Alt+Shift+Z outside text editors)
engine.toggleZen();

// Cleanly remove all managed slots, listeners, observers, and inline styles
// engine.destroy();
```

By default, the `< 1 MB` npm package, Online Studio, and MV3 extension ship the 13 credited Q-version chibi portraits (`assets/chibi/*.webp`, credited in [`ATTRIBUTION.md`](../assets/chibi/ATTRIBUTION.md)) mapped by [`browserBuiltinAvatars()`](../src/modules/mascot/builtin-assets.mjs). For **100% pure-MIT zero-WebP builds**, set `mascot: { assetPack: 'builtin-svg' }` (or build with `--mascot builtin-svg --lean`), which renders original vector portraits from [`src/personas/chibi-svg.mjs`](../src/personas/chibi-svg.mjs) and emits `0` `data:image/webp` bytes (the compiler also falls back cleanly to `builtin-svg` if local `.webp` files are absent). To supply custom raster avatars in a private app, pass `builtinAvatars` in engine options or inline data URLs inside your private recipe.

---

## 2. `<agent-bubbles-chat>` Web Component (<10 Lines of HTML)

For zero-boilerplate HTML integration, `agent-bubbles/web-component` ([`src/web-component.mjs`](../src/web-component.mjs)) provides the `<agent-bubbles-chat>` Custom Element with **24 synchronous built-in themes** (all **7 base presets**, **6 flagship scenes**, and all **11 Developer Classics** led by `harness-focus`), reactive attributes, automatic WCAG contrast auditing, custom runtime theme registration (`registerTheme`), and SSR-safe loading (a safe no-op in Node.js when `HTMLElement` / `customElements` are absent). See [`examples/web-component-demo/index.html`](../examples/web-component-demo/index.html) and its [demo README](../examples/web-component-demo/README.md).

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="one-dark-pro" mode="dark" typing-fx="ink-ripple" mascot="builtin-svg">
  <div data-ab-role="user">Hello from HTML!</div>
  <article data-ab-role="assistant">Styled with zero framework glue.</article>
  <form data-ab-role="composer"><textarea placeholder="Type here..."></textarea></form>
</agent-bubbles-chat>
```

### Reactive HTML Attributes

| Attribute | Values | Description |
| --- | --- | --- |
| `theme` (or `preset`) | All 11 Developer Classics (`harness-focus`, `catppuccin-mocha`, `tokyo-night-storm`, `rose-pine-moon`, `nord-aurora`, `gruvbox-warm`, `dracula-prism`, `one-dark-pro`, `solarized-dusk`, `monokai-pro`, `everforest-moss`), 6 flagship scenes (`starship`, `whale-fall`, `tokyo-rain`, `kyoto-autumn`, `firefly-forest`, `liquid-glass`), or any of the 7 base presets | Loads a built-in theme recipe synchronously. |
| `mode` | `auto` \| `dark` \| `light` | Color scheme override. |
| `typing-fx` | `none` \| `sparkles` \| `sakura-burst` \| `frost-melt` \| `pixel-pop` \| `neon-pulse` \| `bubble-rise` \| `maple-fall` \| `prism` \| `aurora-ribbon` \| `matrix-glyph` \| `ink-ripple` | Caret or composer-rim typing particle effect. |
| `mascot` | `builtin-svg` \| `builtin-chibi` \| `custom` \| `off` | Companion avatar asset pack or toggle. |
| `model` (or `persona`) | `auto` \| `gemini` \| `claude` \| `chatgpt` \| `deepseek` \| model string | Active AI model companion and accent color. |
| `status` | `auto` \| `idle` \| `thinking` \| `done` \| `error` | Companion animation/expression state. |
| `zen` | `true` \| `false` (or boolean attribute `zen`) | Quiet mode hiding particles, ornaments, and badges. |
| `scope` | `bubbles+composer` \| `bubbles-only` \| `composer-only` | Styled regions inside the element. |
| `backdrop` | `none` \| `snowfall` \| `sakura-rain` \| `starlight` \| `starship` \| `whale-fall` \| `tokyo-rain` \| `kyoto-autumn` \| `firefly-forest` \| `liquid-glass` | Optional backdrop particle override. |
| `aria-label` (or `label`) | Any string | Accessible name for the Shadow DOM `role="region"` landmark wrapping the chat (falls back to a built-in default label). |

### Programmatic API, Events & Custom Tag Names

```js
import {
  registerAgentBubblesElement,
  createChatElementStyles,
  listBuiltinThemes,
  registerTheme,
} from 'agent-bubbles/web-component';

console.log(listBuiltinThemes()); // 24 synchronous built-in theme IDs

const chat = document.querySelector('agent-bubbles-chat');
chat.addEventListener('ab-change', event => {
  console.log(event.detail.reason, event.detail.theme, event.detail.recipe);
});

chat.setTheme('everforest-moss');
chat.setModel('Claude 3.7 Sonnet');
chat.setStatus('thinking');
chat.applyRecipe({ backdrop: { ambient: 'fireflies' }, typingFx: { effect: 'ink-ripple' } });

const report = chat.auditContrast(); // { ok, grade, minRatio, checks, suggestions }

// Optional custom element tag name + helper host layout styles:
registerAgentBubblesElement('my-ai-chat');
const hostCss = createChatElementStyles('my-ai-chat');
```

Removing `<agent-bubbles-chat>` from the DOM triggers `disconnectedCallback()`, cleanly destroying the underlying engine, disconnecting observers/listeners, and removing all managed slots.

---

## 3. CSS Isolation, Markup & Custom Properties

[`src/modules/theme.css`](../src/modules/theme.css) composes the visual layers in deterministic order:

1. [`src/core/tokens.css`](../src/core/tokens.css) — base `--ab-*` palette tokens for light and dark modes
2. [`src/personas/personas.css`](../src/personas/personas.css) — per-persona accent variables (`--ab-accent-light`, `--ab-accent-dark`)
3. [`src/core/bubbles.css`](../src/core/bubbles.css) — scoped layout rules (`@scope ([data-ab-skin]) to ([data-ab-skin])`) and browser-hole guard
4. [`src/modules/surface/surface.css`](../src/modules/surface/surface.css) & [`flagship.css`](../src/modules/surface/flagship.css) — bubble & composer shapes, borders, glass blur, and flagship materials
5. [`src/modules/backdrop/backdrop.css`](../src/modules/backdrop/backdrop.css), [`vistas.css`](../src/modules/backdrop/vistas.css), [`flagship.css`](../src/modules/backdrop/flagship.css) — ambient glow, polar `aurora` wave, `fireflies` drifting ambient orbs, dot grid, wallpapers, SVG vistas, and particle animations
6. [`src/modules/ornaments/ornaments.css`](../src/modules/ornaments/ornaments.css) — tails, inner corner FX, corner charms, and composer-top ornaments
7. [`src/modules/typing-fx/typing-fx.css`](../src/modules/typing-fx/typing-fx.css) — typing burst motes, `aurora-ribbon` trails, `matrix-glyph` rain, `ink-ripple` calligraphic rings, and neon rim animations
8. [`src/modules/mascot/mascot.css`](../src/modules/mascot/mascot.css) — companion portraits, nameplates, and reactive motion states
9. [`src/adapters/generic.css`](../src/adapters/generic.css) — alignment defaults for generic web chat containers

### Supported Host Attributes

| Attribute | Placed On | Purpose |
| --- | --- | --- |
| `data-ab-role` | `user`, `assistant`, `composer` elements | Marks elements styled and decorated by the engine. |
| `data-ab-mode` | Root element (optional) | Initial `'light'` or `'dark'` hint when `recipe.mode === 'auto'`. |
| `data-ab-turn-persona` | Assistant element (optional) | Overrides the companion persona/accent for a specific turn (e.g., `"claude"`, `"gpt-4o"`, `"deepseek-r1"`). |
| `data-ab-live-turn` | Assistant element (optional) | Set `"true"` on the active streaming turn so only that turn reflects `thinking`/`error`/`done` expressions. |
| `data-ab-badge-host` | Assistant or composer element (optional) | Set `"false"` to suppress the mascot badge on secondary blocks of a multi-part turn. |
| `data-ab-composer-quiet` | Composer element (optional) | Set `"true"` while a modal/approval dialog is open to pause composer ornaments and typing FX when `policy.quietOnDialog` is enabled. |

---

## 4. Engine Runtime API (`createBubbleEngine`)

Exported from `agent-bubbles/engine` ([`src/core/engine.mjs`](../src/core/engine.mjs)) and re-exported by `agent-bubbles`.

```js
createBubbleEngine(root, options = {})
```

### Constructor Options

- `root`: DOM `Element` (or `Document`, normalized to `document.documentElement`). Throws `TypeError` if invalid.
- `effectRoot` *(optional)*: Element that hosts the `backdrop` layer (defaults to `document.body` when `root === document.documentElement`, otherwise `root`).
- `observe` *(optional, default `true`)*: Set `false` when an external adapter (such as `attachHostRuntime`) manages its own `MutationObserver` and calls `engine.refresh()`.
- `builtinAvatars` *(optional)*: Preloaded persona-to-state avatar map overriding `browserBuiltinAvatars()`.
- `editorSelector` *(optional)*: Custom CSS selector for the composer editor forwarded to `createSignalHub()`.
- `target` *(optional, default `'generic'`)*: Host target ID (`'generic'`, `'antigravity'`, `'codex'`, `'dsh'`).
- Any `ThemeRecipe v2` fields or `{ recipe }` object (normalized via `normalizeRecipe()`).

### Returned Handle Methods

| Method | Description |
| --- | --- |
| `mount()` | Attaches signals, observers, and renders all active layers. Returns the handle. |
| `update(patch)` / `applyRecipe(patch)` | Merges a partial recipe patch via `patchRecipe()` (or replaces when `patch.recipe` is passed) and re-renders. |
| `getRecipe()` | Returns a deep clone (`structuredClone`) of the current normalized `ThemeRecipe v2`. |
| `refresh(hostState, patch)` | Updates host-supplied runtime state (`{ mode, persona, status, effectRoot }`) and optionally applies a recipe patch. |
| `setZen(enabled)` / `toggleZen()` / `isZen()` | Enables, toggles, or queries Zen mode (`data-ab-zen="true"`), hiding ambient particles, ornaments, badges, and typing FX. |
| `setPreset(id)` / `setSkin(id)` | Switches base preset (legacy `setSkin` preserves runtime state, personal avatars, and scope). |
| `setScope(scope)` / `setMode(mode)` / `setPersona(persona)` / `setStatus(status)` | Convenience shorthands calling `update(...)`. |
| `setSurface(s)` / `setBackdrop(b)` / `setTypingFx(fx)` / `setOrnaments(o)` / `setMascot(m)` / `setPolicy(p)` / `setCustomAvatars(a)` | Layer-level patch helpers calling `update(...)`. |
| `destroy()` | Disconnects observers, removes all managed slots, destroys signals, restores original host inline styles and attributes, and transitions the engine into a terminal `destroyed` state (subsequent `mount()`, `update()`, `setZen()`, or timer callbacks are guaranteed safe no-ops). |

---

## 5. Recipes, Schema Validation, Contrast Auditing, Diff, Universal Theme Importer & OKLCH Harmony

Import from browser-safe subpaths:
- `agent-bubbles/recipe` ([`src/core/recipe.mjs`](../src/core/recipe.mjs))
- `agent-bubbles/validate` ([`src/core/validate.mjs`](../src/core/validate.mjs))
- `agent-bubbles/contrast` ([`src/core/contrast.mjs`](../src/core/contrast.mjs))
- `agent-bubbles/diff` ([`src/core/diff.mjs`](../src/core/diff.mjs))
- `agent-bubbles/import-theme` ([`src/core/import-theme.mjs`](../src/core/import-theme.mjs))
- `agent-bubbles/presets` ([`src/presets/index.mjs`](../src/presets/index.mjs))
- `agent-bubbles/registry` ([`src/core/registry.mjs`](../src/core/registry.mjs))

```js
import { normalizeRecipe, patchRecipe, resolveSurfaceVars, recipeToCssVars } from 'agent-bubbles/recipe';
import { validateRecipe, VALIDATION_LIMITS } from 'agent-bubbles/validate';
import { auditRecipeContrast, contrastRatio, suggestReadableAccent } from 'agent-bubbles/contrast';
import {
  RECIPE_DIFF_LAYERS,
  diffRecipes,
  summarizeRecipeDiff,
  applyRecipeDiff,
  formatRecipeDiffText,
} from 'agent-bubbles/diff';
import {
  IMPORT_THEME_FORMATS,
  detectImportFormat,
  importExternalTheme,
} from 'agent-bubbles/import-theme';
import { REGISTRY } from 'agent-bubbles/registry';

// Universal external theme importer (7 formats: VS Code/Cursor JSONC, Zed v0.2.0, Base16 YAML/JSON, CSS/Tailwind @theme, Ghostty, Kitty, Alacritty)
const source = `
  @theme {
    color-scheme: dark;
    --color-chat-canvas: #0f1722;
    --color-chat-surface: #162231;
    --color-chat-accent: #34d399;
    --color-chat-ink: #ecfdf5;
  }
`;
const format = detectImportFormat(source); // => 'css-vars'
const imported = importExternalTheme(source, { format: 'auto', name: 'Emerald Midnight' });
if (imported.ok) {
  console.log(imported.format, imported.contrast.grade, imported.recipe);
}

// Terminal themes (Ghostty, Kitty, Alacritty) also auto-detect and round-trip symmetrically (186/186 across 31 themes × 3 formats × dark/light)
const ghosttyImported = importExternalTheme('background = #1e1e2e\nforeground = #cdd6f4\ncursor-color = #cba6f7\n');

// Structured, non-throwing validation with path-indexed errors, warnings & normalized output
const result = validateRecipe(
  {
    schemaVersion: 2,
    basePreset: 'cyber-neon',
    mode: 'dark',
    surface: { opacity: 0.78, blur: 12 },
    backdrop: { ambient: 'fireflies', effect: 'starlight', intensity: 0.45 },
    typingFx: { effect: 'ink-ripple', anchor: 'caret', intensity: 0.8 },
    policy: { scope: 'bubbles+composer' },
  },
  { strict: true }
);

if (!result.valid) {
  console.error(result.errors); // [{ path, code, message }, ...]
} else {
  // WCAG 2.1 contrast audit across dark, light, or both modes
  const audit = auditRecipeContrast(result.normalized, { mode: 'both', minRatio: 4.5 });
  console.log(audit.ok, audit.grade, audit.minRatio, audit.checks, audit.suggestions);

  // Compute deterministic, layer-grouped recipe diffs (used by Studio Mix & Diff, Setup Pro & CLI diff)
  const base = { basePreset: 'cyber-neon', mode: 'dark' };
  const summary = summarizeRecipeDiff(base, result.normalized);
  console.log(summary.summary);
  console.log(formatRecipeDiffText(summary, { format: 'markdown' }));

  // Safely apply a filtered diff patch (rejects prototype-pollution keys & returns a freshly normalized recipe)
  const typingOnly = applyRecipeDiff(base, diffRecipes(base, result.normalized, { layers: ['typingFx'] }));

  // Compute an accessible accent adjustment preserving hue
  const readableAccent = suggestReadableAccent('#6068ff', '#141932', { minRatio: 4.5 });
  const ratio = contrastRatio(readableAccent, '#141932');
  const vars = resolveSurfaceVars(result.normalized, 'dark', readableAccent);
}
```

### OKLCH Seed Color Harmony Engine (`agent-bubbles/harmony`)

[`src/core/harmony.mjs`](../src/core/harmony.mjs) is a zero-dependency, browser-safe synthesizer that turns one seed HEX color into a complete dual-mode recipe. Hues are derived in the perceptual **OKLCH** color space, then every foreground/background pair is tuned until it meets the requested **WCAG 2.1** target in **both dark and light** modes across all 4 built-in personas. The output passes `validateRecipe(recipe, { strict: true })`.

| Export | Signature | Description |
| --- | --- | --- |
| `HARMONY_RULES` | `readonly HarmonyRule[]` | `analogous`, `complementary`, `triadic`, `split-complementary`, `monochrome`, `tetradic` |
| `HARMONY_VIBES` | `readonly HarmonyVibe[]` | `midnight`, `glass`, `nordic`, `pastel`, `editorial`, `cyber` (preset, surface, and typing FX profile) |
| `srgbToOklch(hex)` | `(string) => { l, c, h }` | Converts a 3- or 6-digit sRGB HEX to OKLCH (`l` in `[0, 1]`, `c >= 0`, `h` in degrees). |
| `oklchToHex(color)` | `({ l, c, h? }) => string` | Converts OKLCH back to an sRGB HEX string (out-of-gamut colors are mapped into sRGB by binary-search chroma reduction). |
| `deriveHarmonyHues(seedHue, rule?)` | `(number, HarmonyRule) => HarmonyHues` | Returns `{ rule, seedHue, primary, secondary, accent, companion, hues }` for a rule (default `analogous`). |
| `generateHarmonyTheme(options)` | `(HarmonyThemeOptions) => HarmonyThemeResult` | `options`: `seed` (required), `harmony` (default `analogous`), `vibe` (default `midnight`), `mode` (default `dark`), `contrastTarget` `'AA'` (4.5:1, default) or `'AAA'` (7.0:1), optional `name` / `slug`. Returns `{ recipe, seed, harmony, vibe, mode, contrastTarget, palette: { dark, light }, swatches: { dark, light }, contrast: { dark, light } }`. |
| `generateHarmonyVariants(seed, options?)` | `(string, HarmonyVariantsOptions) => HarmonyThemeResult[]` | Synthesizes one result per rule (all 6 by default, or a non-empty `harmonies` subset) with shared `vibe` / `mode` / `contrastTarget`. |

```js
import {
  HARMONY_RULES,
  srgbToOklch,
  oklchToHex,
  deriveHarmonyHues,
  generateHarmonyTheme,
  generateHarmonyVariants,
} from 'agent-bubbles/harmony';

srgbToOklch('#7c3aed');                 // { l: 0.541..., c: 0.246..., h: 293.0... }
oklchToHex({ l: 0.6, c: 0.15, h: 280 }); // '#7173d7'
deriveHarmonyHues(293, 'triadic');      // { primary: 293, secondary: 53, accent: 173, companion: 353, ... }

const result = generateHarmonyTheme({ seed: '#7c3aed', harmony: 'triadic', vibe: 'glass', contrastTarget: 'AAA' });
result.contrast.dark.grade;   // 'AAA' (min 7.81:1)
result.contrast.light.grade;  // 'AAA' (min 7.78:1)
result.swatches.dark;         // 8 labeled swatches (background, surface, userBubble, accent, ...) with HEX + OKLCH

// Compare all 6 rules for one seed (what Studio's Seed Color Harmony Lab renders as a 3x2 grid)
const variants = generateHarmonyVariants('#7c3aed', { vibe: 'nordic', contrastTarget: 'AA' });
console.log(variants.map(v => `${v.harmony}: ${v.contrast.dark.grade}/${v.contrast.light.grade}`));
console.log(HARMONY_RULES.length); // 6
```

The same engine powers the **`agent-bubbles generate-theme`** CLI and Studio's **Seed Color Harmony Lab** (`#open-harmony-lab`, `⌘K` "Seed Color Harmony Lab"):

```bash
# Dual-mode truecolor ANSI preview (honors NO_COLOR / --no-color)
npx agent-bubbles generate-theme --seed "#7c3aed" --harmony triadic --vibe glass --contrast AAA --preview

# Write the strict-valid recipe, or export it to all 12 native formats + INDEX.txt
npx agent-bubbles generate-theme "#0ea5e9" --harmony analogous --vibe nordic --out ocean.json
npx agent-bubbles generate-theme --seed "#f97316" --harmony split-complementary --vibe cyber --export-all ./my-rice

# Machine-readable output
npx agent-bubbles generate-theme --seed "#22c55e" --harmony monochrome --json
```

### Built-in Presets & Registry Catalog (`BUILTIN_PRESETS` / `REGISTRY`)

- **7 Built-in Presets**: `imessage` · `winter-snow` · `qq-chibi` · `sakura-breeze` · `pixel-retro` · `cyber-neon` · `paper-journal`
- **Ambient backdrops** (`REGISTRY.ambient`, 5 layers + `none`): `none` · `aurora-glow` · `aurora` · `fireflies` · `dot-grid` · `wallpaper`
- **Backdrop particles** (`REGISTRY.backdrops`, 9 effects + `none`): `none` · `snowfall` · `sakura-rain` · `starlight` · `starship` · `whale-fall` · `tokyo-rain` · `kyoto-autumn` · `firefly-forest` · `liquid-glass`
- **Typing FX** (`REGISTRY.typingFx`, 11 effects + `none`): `none` · `sparkles` · `sakura-burst` · `frost-melt` · `pixel-pop` · `neon-pulse` · `bubble-rise` · `maple-fall` · `prism` · `aurora-ribbon` · `matrix-glyph` · `ink-ripple`
- **External theme importer formats** (`IMPORT_THEME_FORMATS`, `auto` + 7 concrete formats): `auto` · `vscode` · `zed` · `base16` · `css-vars` · `ghostty` · `kitty` · `alacritty`
- **Diff layers** (`RECIPE_DIFF_LAYERS`): `core` · `surface` · `backdrop` · `typingFx` · `ornaments` · `mascot` · `models` · `policy`
- **Other catalogs**: `REGISTRY.surfaces` (`shape`, `border`, `palette`, `colorSource`), `REGISTRY.anchors`, `REGISTRY.palettes`, `REGISTRY.ornaments`, `REGISTRY.mascot`, `REGISTRY.scopes`, `REGISTRY.restraints`.

---

## 6. Build-Time Compilation, Pure-SVG Builds & Host Integration (Node.js)

In Node.js (`>= 22.13.0`), import directly from `'agent-bubbles'` ([`src/index.mjs`](../src/index.mjs)) to compile standalone CSS, self-executing runtime bundles, or full artifact directories:

```js
import {
  compileThemeCss,
  compileRuntimeScript,
  buildArtifacts,
  resolveCompileRecipe,
  getThemePackManifest,
} from 'agent-bubbles';

// 1. Resolve a recipe JSON file + CLI-style overrides (including pure-SVG vector mascot mode)
const recipe = resolveCompileRecipe({
  recipe: './examples/recipes/nord-aurora.json',
  mode: 'dark',
  mascot: 'builtin-svg',
});

// 2. Compile inlined CSS (automatically strips WebP-only CSS blocks when builtin-chibi is unused)
const css = compileThemeCss({ target: 'generic', recipe });

// 3. Compile a self-contained browser IIFE runtime (--lean prunes unused effect leaves & WebP data URIs)
const js = compileRuntimeScript({ target: 'generic', recipe, lean: true });

// 4. Write agent-bubbles.css, agent-bubbles.js, and theme-pack.resolved.json to disk
const writtenPaths = await buildArtifacts({ target: 'generic', recipe, out: './dist', lean: true });

// 5. Inspect the machine-readable catalog manifest (theme-pack.json)
const manifest = getThemePackManifest();
```

### Pure-SVG Zero-WebP Builds

Whenever a recipe uses `mascot: { assetPack: 'builtin-svg' }` (or `mascot: { enabled: false }`) and `bundleAllModules` is not set, `compileThemeCss()` strips `/* ab-webp-only:start */ ... /* ab-webp-only:end */` blocks and `compileRuntimeScript({ lean: true })` omits all `assets/chibi/*.webp` data URIs—producing 100% MIT pure-SVG CSS/JS outputs (~75–76% smaller gzipped; see [benchmarks](benchmarks.md)). The CLI exposes this directly via:

```sh
node bin/cli.mjs build --recipe examples/recipes/catppuccin-mocha.json --mascot builtin-svg --lean --out dist-svg
node bin/cli.mjs export-css --recipe examples/recipes/catppuccin-mocha.json --mascot builtin-svg --lean --out catppuccin.css
```

### Portable SHA-256 Desktop Bundles & Read-Only Autostart Health (Node.js)

```js
import {
  exportDesktopBundle,
  verifyDesktopBundle,
  importDesktopBundle,
} from 'agent-bubbles/adapters/export-bundle';
import { getAutostartStatus } from 'agent-bubbles/adapters/autostart';

// Export privacy-sanitized, SHA-256 verified desktop config bundle
const exported = exportDesktopBundle({ out: './my-setup.ab-bundle.json' });

// Verify integrity and preview per-host diffs without mutating disk
const check = verifyDesktopBundle(exported.json);
const dryRun = importDesktopBundle('./my-setup.ab-bundle.json', { dryRun: true });

// Read-only cross-platform autostart health check
const status = getAutostartStatus({ target: 'antigravity' });
console.log(check.valid, dryRun.hosts, status.installed, status.healthy);
```

### Embedding Inside an Antigravity Host Builder

See [`examples/codex-theme-host-integration.mjs`](../examples/codex-theme-host-integration.mjs):

```js
import { getCodexThemeIntegrationPayload } from 'agent-bubbles/adapters/codex-theme';

const { css, js } = getCodexThemeIntegrationPayload({
  skin: 'winter-snow',
  persona: 'auto',
  scope: 'bubbles-only',
});
```

---

## 7. Portable Share Links, 12-Format Native Theme Export & Static `catalog.json` API

### Stateless URL Share Codec (`agent-bubbles/share`)

[`src/core/share.mjs`](../src/core/share.mjs) works identically in browsers and Node.js using Web standard `CompressionStream('deflate-raw')` and `DecompressionStream('deflate-raw')`:

```js
import {
  encodeShareRecipe,
  decodeShareRecipe,
  SHARE_VERSION,
  MAX_SHARE_TOKEN_CHARS,
  MAX_DECOMPRESSED_BYTES,
  MAX_JSON_DEPTH,
} from 'agent-bubbles/share';

const { token, hash, omitted, recipe } = await encodeShareRecipe({
  schemaVersion: 2,
  basePreset: 'sakura-breeze',
  typingFx: { effect: 'ink-ripple', anchor: 'caret' },
});
// hash => "#r=v1.<base64url>"
// omitted => [] (or ['custom-avatars', 'model-avatars', 'wallpaper'] when private images were stripped)

const decoded = await decodeShareRecipe(hash);
// decoded => { version: 1, recipe: { ...normalized }, omitted: [...] }
```

Security invariants enforced by `decodeShareRecipe()`:
- Rejects tokens exceeding `MAX_SHARE_TOKEN_CHARS` (`16384`), decompressed payloads exceeding `MAX_DECOMPRESSED_BYTES` (`65536` bytes), and JSON deeper than `MAX_JSON_DEPTH` (`10`).
- Defends against prototype pollution (`checkStructure()` rejects `__proto__`, `constructor`, and `prototype` keys at any nesting depth) and normalizes unpadded base64url inputs safely.
- Rejects any shared payload containing `wallpaper` or avatar images (`checkAssets`), and validates the decoded recipe with `normalizeRecipe(payload.r, { strict: true })`.
- Studio itself formats canonical share URLs from `hash` using `shareLinkFor(hash, { currentUrl, online, shareBase })` in [`playground/share-link.mjs`](../playground/share-link.mjs).

### 12-Format Native Theme & Token Export (`agent-bubbles/native-theme`)

Export WCAG 2.1 AA-verified (`>= 4.5:1`) color palettes and design tokens (text-only—never reads or embeds image assets) across all **12 developer & terminal ecosystem formats** (`exportNativeTheme.formats`: `['codex', 'opencode', 'vscode', 'zed', 'css-vars', 'tailwind', 'base16', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp']`; see [`docs/native-themes.md`](native-themes.md)):

```js
import { exportNativeTheme } from 'agent-bubbles/native-theme';

console.log(exportNativeTheme.formats);
// => ['codex', 'opencode', 'vscode', 'zed', 'css-vars', 'tailwind',
//     'base16', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp']

const vscode = exportNativeTheme({ basePreset: 'cyber-neon', mode: 'dark' }, { target: 'vscode' });
// vscode => { target: 'vscode', format: 'vscode', mode: 'dark', filename: "*.vscode.json", mime: "application/json; charset=utf-8", text: "...", colors: {...} }

const zed = exportNativeTheme({ basePreset: 'winter-snow', mode: 'dark' }, { target: 'zed' });
const tailwind = exportNativeTheme({ basePreset: 'qq-chibi', mode: 'dark' }, { target: 'tailwind' });
const cssVars = exportNativeTheme({ basePreset: 'kyoto-autumn', mode: 'light' }, { target: 'css-vars' });
const base16 = exportNativeTheme({ basePreset: 'sakura-breeze', mode: 'dark' }, { target: 'base16' }); // round-trips cleanly with importExternalTheme()
const ghostty = exportNativeTheme({ basePreset: 'cyber-neon', mode: 'dark' }, { target: 'ghostty' }); // round-trips cleanly
const alacritty = exportNativeTheme({ basePreset: 'winter-snow', mode: 'dark' }, { target: 'alacritty' }); // round-trips cleanly
const wezterm = exportNativeTheme({ basePreset: 'cyber-neon', mode: 'dark' }, { target: 'wezterm' });
const kitty = exportNativeTheme({ basePreset: 'imessage', mode: 'dark' }, { target: 'kitty' }); // round-trips cleanly
const warp = exportNativeTheme({ basePreset: 'cyber-neon', mode: 'dark' }, { target: 'warp' });
const codex = exportNativeTheme({ basePreset: 'winter-snow', mode: 'dark' }, { target: 'codex' });
const opencode = exportNativeTheme({ basePreset: 'kyoto-autumn' }, { target: 'opencode', mode: 'light' });
```

Batch-export all 12 formats plus an `INDEX.txt` install guide into one directory via the CLI (`export-native --all`):

```sh
node bin/cli.mjs export-native catppuccin-mocha --all ./catppuccin-bundle --mode dark
node bin/cli.mjs export-native examples/recipes/starship.json --all ./starship-bundle --mode light --json
```

### Static GitHub Pages Platform API (`<shareBase>/catalog.json`)

Every static Studio build (`npm run build:studio`, implemented in [`scripts/build-studio.mjs`](../scripts/build-studio.mjs) and [`bin/studio-pages.mjs`](../bin/studio-pages.mjs)) publishes a zero-backend static JSON API and discovery bundle under `<shareBase>` (defaulting to `https://fly-pluche.github.io/agent-bubbles/` or `AGENT_BUBBLES_SHARE_BASE`):

| Artifact | Endpoint | Contents |
| --- | --- | --- |
| **Catalog API** | `<shareBase>/catalog.json` | Machine-readable index (`schemaVersion: 1`) of all **31 themes** with dark/light swatches, WCAG 2.1 contrast scores, `#r=` share hashes, and CLI / Web Component snippets. |
| **Per-Theme Recipes** | `<shareBase>/recipes/<slug>.json` | Strict normalized `ThemeRecipe v2` JSON files for all 31 themes. |
| **SEO & Discovery** | `<shareBase>/sitemap.xml`, `<shareBase>/robots.txt` | **33-URL** XML sitemap (Studio root, Market, and all 31 `/themes/<slug>/` pages with `<lastmod>` and `<priority>`) plus `robots.txt` pointing to the canonical sitemap. |
| **PWA & Canonical** | `<shareBase>/manifest.webmanifest`, `<shareBase>/icon.svg` | Standalone PWA manifest, maskable SVG icon, and `<link rel="canonical">` + `<meta name="theme-color">` across every page. |

#### `catalog.json` Schema (`schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "generator": "agent-bubbles",
  "version": "0.2.0",
  "baseUrl": "https://fly-pluche.github.io/agent-bubbles/",
  "themeCount": 31,
  "themes": [
    {
      "slug": "catppuccin-mocha",
      "id": "catppuccin-mocha",
      "title": "Catppuccin Mocha",
      "titleZh": "卡布奇诺摩卡",
      "description": "...",
      "category": "classics",
      "tags": ["classic", "dark", "..."],
      "author": "Fly-Pluche",
      "published": "2026-...",
      "mode": "dark",
      "persona": "claude",
      "urls": {
        "try": "https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/",
        "studio": "https://fly-pluche.github.io/agent-bubbles/#r=v1...",
        "cover": "https://fly-pluche.github.io/agent-bubbles/playground/covers/catppuccin-mocha.svg",
        "recipe": "https://fly-pluche.github.io/agent-bubbles/recipes/catppuccin-mocha.json"
      },
      "swatches": {
        "dark": ["#1c1e2c", "#...", "#...", "#..."],
        "light": ["#...", "#...", "#...", "#..."]
      },
      "accessibility": {
        "passed": true,
        "grade": "AA",
        "minRatio": 4.8,
        "dark": { "passed": true, "grade": "AAA", "minRatio": 9.1 },
        "light": { "passed": true, "grade": "AA", "minRatio": 4.8 }
      },
      "snippets": {
        "cli": "npx agent-bubbles apply catppuccin-mocha",
        "webComponent": "<agent-bubbles-chat preset=\"catppuccin-mocha\"></agent-bubbles-chat>"
      },
      "shareHash": "#r=v1..."
    }
  ]
}
```

Consume `<shareBase>/catalog.json` from any client or build script:

```js
const res = await fetch('https://fly-pluche.github.io/agent-bubbles/catalog.json');
const catalog = await res.json(); // schemaVersion === 1, themeCount === 31
const mocha = catalog.themes.find(t => t.slug === 'catppuccin-mocha');
const recipe = await fetch(mocha.urls.recipe).then(r => r.json());
```

---

## 8. Custom Personas, Model Routing & Standalone Effects

### Custom Model Bindings (`agent-bubbles/matcher`)

Route arbitrary model IDs or regex patterns to custom names, accents, and avatars via `mascot.modelBindings` (up to 32 bindings, up to 16 patterns each; regexes are checked against ReDoS by `modelPattern()`):

```js
import { matchModel, BUILTIN_MODEL_BINDINGS, EXTRA_MODEL_BINDINGS, validModelId } from 'agent-bubbles/matcher';

const bindings = [
  {
    id: 'llama',
    name: 'Llama',
    character: 'qwen', // reuse any built-in silhouette or provide custom avatars
    accent: '#4f46e5',
    accentDark: '#a5b4fc',
    match: ['llama', '/^meta-llama-[0-9]+/i'],
  },
];

const matched = matchModel('meta-llama-3.3-70b', bindings);
// => { id: 'llama', name: 'Llama', accent: '#4f46e5', ... }
```

### Custom Avatars & Vector Chibi Portraits

- **Browser vector SVG**: `renderChibiSvg(personaId, state, options)` from `agent-bubbles/chibi-svg` ([`src/personas/chibi-svg.mjs`](../src/personas/chibi-svg.mjs)) renders crisp 96×96 SVG portraits for `gemini`, `claude`, `chatgpt`, `deepseek`, `qwen`, `grok`, and `kimi` across `idle`, `thinking`, `done`, and `error`.
- **Node portable character packs**: `loadCharacterPack(filePath, modelBindings)` from `agent-bubbles/personas` ([`src/personas/index.mjs`](../src/personas/index.mjs)) loads a JSON manifest (see [`examples/custom-character-pack.json`](../examples/custom-character-pack.json)) and inlines sibling PNG/WebP/GIF/SVG files into Base64 `data:` URIs while preventing path traversal outside the pack directory.
- **URL sanitization**: `sanitizeImageUrl()` and `resolveAvatarAsset()` in [`src/personas/assets.mjs`](../src/personas/assets.mjs) (re-exported by `agent-bubbles/personas`).

### Standalone Effect Controllers (Browser-Safe)

If your app wants a single ambient or composer effect without mounting the full `createBubbleEngine`:

```js
import { mountSnowEffect } from 'agent-bubbles/effects/snow';
import { createFrostEffectController } from 'agent-bubbles/effects/frost';
import { createSakuraController } from 'agent-bubbles/effects/sakura';
import { createSparkleController } from 'agent-bubbles/effects/sparkle';

const stopSnow = mountSnowEffect(document.body, { intensity: 'gentle' }); // 'off' | 'gentle' | 'blizzard'
const frost = createFrostEffectController().mountCardFrost(composerEl, { role: 'composer', mode: 'dark', interactive: true });
const sakura = createSakuraController().mountComposerPetals(composerEl, { mode: 'light' });
const sparkle = createSparkleController().mountComposerSparkles(composerEl, { persona: 'gemini' });

// Clean up any controller individually
stopSnow();
frost.destroy();
sakura.destroy();
sparkle.destroy();
```

Each effect module also exports a `*InlineCode()` helper (`getSnowEffectInlineCode`, `getFrostEffectInlineCode`, `getSakuraInlineCode`, `getSparkleInlineCode`) for legacy inline injection workflows.

---

## 9. Signals, Slots & Custom Host Adapters

For custom chat frameworks or host integrations where you want low-level control:

- **`createSignalHub(root, options)`** (`agent-bubbles/signals`, [`src/core/signals.mjs`](../src/core/signals.mjs)):
  - Emits `composer:input` (`{ composerEl, caretRect, textLength }`), `composer:send`, `status:change`, `persona:change`, `zen:toggle`, and `change` (`state`).
  - Tracks `mode`, `reducedMotion`, `pageVisible`, `browserHole`, `composerQuiet`, `zen`, `persona`/`activeModel`, and `status`/`agentStatus`.
- **`createSlotManager(doc)` / `isManagedNode(node)` / `hasHostMutation(records)`** (`agent-bubbles/slots`, [`src/core/slots.mjs`](../src/core/slots.mjs)):
  - Manages isolated `[data-ab-managed="true"]` containers and filters self-induced DOM mutations.
- **`resolvePersona(input, fallback, modelBindings)` / `normalizeStatus(raw, fallback)`** (`agent-bubbles/detect`, [`src/core/detect.mjs`](../src/core/detect.mjs)):
  - Normalizes host model labels and status strings (`idle` | `thinking` | `done` | `error`).
- **`attachHostRuntime(config, host, adapter)`** ([`src/adapters/attach-host.mjs`](../src/adapters/attach-host.mjs)):
  - Shared runtime wrapper used by [`src/adapters/codex/attach.mjs`](../src/adapters/codex/attach.mjs), [`src/adapters/dsh/attach.mjs`](../src/adapters/dsh/attach.mjs), [`src/adapters/antigravity/attach.mjs`](../src/adapters/antigravity/attach.mjs), and [`src/adapters/browser/attach.mjs`](../src/adapters/browser/attach.mjs).

---

## 10. TypeScript & JSON Schema IDE Workflow

Agent Bubbles ships pure ESM with **built-in TypeScript declarations** ([`types/index.d.ts`](../types/index.d.ts), declared as `"types": "./types/index.d.ts"` in [`package.json`](../package.json)) and a **JSON Schema Draft 2020-12** definition ([`schemas/recipe.schema.json`](../schemas/recipe.schema.json), exported as `agent-bubbles/schema`):

- **TypeScript projects**: Use `"moduleResolution": "node16"` or `"bundler"` in `tsconfig.json` for full type inference across `'agent-bubbles'` and browser subpaths (`agent-bubbles/engine`, `agent-bubbles/web-component`, `agent-bubbles/validate`, `agent-bubbles/contrast`, `agent-bubbles/diff`, `agent-bubbles/import-theme`, `agent-bubbles/native-theme`, `agent-bubbles/recipe`, `agent-bubbles/share`, `agent-bubbles/adapters/export-bundle`, `agent-bubbles/adapters/autostart`, etc.).
- **VS Code / JetBrains recipe authoring**: Reference `"$schema": "../../schemas/recipe.schema.json"` inside custom recipes (automatically added by `node bin/cli.mjs init-theme <id>` and `node bin/cli.mjs import-theme <file>`) or map `*.recipe.json` via `json.schemas` for inline hover docs, enum autocomplete, and range validation.
- **Boundary validation & CI gating**: Combine `validateRecipe(input, { strict: true })`, `auditRecipeContrast(normalized)`, `importExternalTheme(source)`, and `diffRecipes(before, after)` at runtime or run `node bin/cli.mjs validate --all --strict` (`npm run validate:recipes`) and `node bin/cli.mjs diff a.json b.json --exit-code` in CI.

```ts
import { createBubbleEngine } from 'agent-bubbles/engine';
import { validateRecipe } from 'agent-bubbles/validate';
import { auditRecipeContrast } from 'agent-bubbles/contrast';
import { diffRecipes } from 'agent-bubbles/diff';

const checked = validateRecipe(
  {
    schemaVersion: 2,
    basePreset: 'winter-snow',
    backdrop: { ambient: 'fireflies', effect: 'snowfall', intensity: 0.4 },
    typingFx: { effect: 'ink-ripple', anchor: 'caret' },
    policy: { scope: 'bubbles+composer' },
  },
  { strict: true }
);

if (checked.valid && checked.normalized) {
  const contrast = auditRecipeContrast(checked.normalized);
  const diff = diffRecipes({ basePreset: 'winter-snow' }, checked.normalized);
  console.log('WCAG grade:', contrast.grade, contrast.minRatio, 'changes:', diff.count);
  const root = document.getElementById('chat-root');
  if (root) {
    const engine = createBubbleEngine(root, { recipe: checked.normalized }).mount();
    // ...
    engine.destroy();
  }
}
```

---

## 11. Complete Package Exports Reference

Verified against [`package.json`](../package.json) `exports`:

| Subpath | Runtime | File | Key Exports |
| --- | --- | --- | --- |
| `agent-bubbles` | Node.js | [`src/index.mjs`](../src/index.mjs) | Full barrel: `createBubbleEngine`, `normalizeRecipe`, `patchRecipe`, `validateRecipe`, `VALIDATION_LIMITS`, `auditRecipeContrast`, `contrastRatio`, `parseHexColor`, `relativeLuminance`, `suggestReadableAccent`, `RECIPE_DIFF_LAYERS`, `diffRecipes`, `summarizeRecipeDiff`, `applyRecipeDiff`, `formatRecipeDiffText`, `IMPORT_THEME_FORMATS`, `detectImportFormat`, `importExternalTheme`, `compileThemeCss`, `compileRuntimeScript`, `buildArtifacts`, `getThemePackManifest`, `resolveCompileRecipe`, `loadCharacterPack`, `renderChibiSvg`, `HOSTS`, `TARGETS`, `getHost`, `injectIntoHost`, `runDoctor`, `launchHost`, `watchHost`, `installAutostart`, `inspectAutostart`, `uninstallAutostart`, `installToCodexTheme`, etc. |
| `agent-bubbles/engine` | Browser & Node | [`src/core/engine.mjs`](../src/core/engine.mjs) | `createBubbleEngine` |
| `agent-bubbles/web-component` | Browser & SSR-safe | [`src/web-component.mjs`](../src/web-component.mjs) | `AgentBubblesChatElement`, `BUILTIN_THEMES`, `DEFAULT_ELEMENT_NAME`, `THEME_CSS_SPECIFIER`, `THEME_CSS_HREF`, `registerAgentBubblesElement`, `createChatElementStyles`, `createThemeStylesheetLink`, `listBuiltinThemes`, `registerTheme`, `resolveBuiltinTheme` |
| `agent-bubbles/recipe` | Browser & Node | [`src/core/recipe.mjs`](../src/core/recipe.mjs) | `BUILTIN_PRESETS`, `DEFAULT_RECIPE`, `RECIPE_SCHEMA_VERSION`, `REGISTRY`, `normalizeRecipe`, `patchRecipe`, `resolveSurfaceVars`, `recipeToCssVars` |
| `agent-bubbles/validate` | Browser & Node | [`src/core/validate.mjs`](../src/core/validate.mjs) | `validateRecipe`, `VALIDATION_LIMITS` |
| `agent-bubbles/contrast` | Browser & Node | [`src/core/contrast.mjs`](../src/core/contrast.mjs) | `auditRecipeContrast`, `contrastRatio`, `parseHexColor`, `relativeLuminance`, `suggestReadableAccent` |
| `agent-bubbles/diff` | Browser & Node | [`src/core/diff.mjs`](../src/core/diff.mjs) | `RECIPE_DIFF_LAYERS`, `diffRecipes`, `summarizeRecipeDiff`, `applyRecipeDiff`, `formatRecipeDiffText` |
| `agent-bubbles/import-theme` | Browser & Node | [`src/core/import-theme.mjs`](../src/core/import-theme.mjs) | `IMPORT_THEME_FORMATS` (`auto`, `vscode`, `zed`, `base16`, `css-vars`, `ghostty`, `kitty`, `alacritty`), `detectImportFormat`, `importExternalTheme` |
| `agent-bubbles/harmony` | Browser & Node | [`src/core/harmony.mjs`](../src/core/harmony.mjs) | `HARMONY_RULES`, `HARMONY_VIBES`, `srgbToOklch`, `oklchToHex`, `deriveHarmonyHues`, `generateHarmonyTheme`, `generateHarmonyVariants` |
| `agent-bubbles/presets` | Browser & Node | [`src/presets/index.mjs`](../src/presets/index.mjs) | `BUILTIN_PRESETS` |
| `agent-bubbles/registry` | Browser & Node | [`src/core/registry.mjs`](../src/core/registry.mjs) | `REGISTRY`, `freezeCatalog` |
| `agent-bubbles/share` | Browser & Node | [`src/core/share.mjs`](../src/core/share.mjs) | `encodeShareRecipe`, `decodeShareRecipe`, `SHARE_VERSION`, `MAX_SHARE_TOKEN_CHARS`, `MAX_DECOMPRESSED_BYTES`, `MAX_JSON_DEPTH` |
| `agent-bubbles/native-theme` | Browser & Node | [`src/core/native-theme.mjs`](../src/core/native-theme.mjs) | `exportNativeTheme` (`.formats`: `codex`, `opencode`, `vscode`, `zed`, `css-vars`, `tailwind`, `base16`, `ghostty`, `alacritty`, `wezterm`, `kitty`, `warp`) |
| `agent-bubbles/detect` | Browser & Node | [`src/core/detect.mjs`](../src/core/detect.mjs) | `resolvePersona`, `normalizeStatus` |
| `agent-bubbles/signals` | Browser & Node | [`src/core/signals.mjs`](../src/core/signals.mjs) | `createSignalHub` |
| `agent-bubbles/slots` | Browser & Node | [`src/core/slots.mjs`](../src/core/slots.mjs) | `createSlotManager`, `isManagedNode`, `hasHostMutation` |
| `agent-bubbles/matcher` | Browser & Node | [`src/modules/mascot/matcher.mjs`](../src/modules/mascot/matcher.mjs) | `BUILTIN_MODEL_BINDINGS`, `EXTRA_MODEL_BINDINGS`, `matchModel`, `validModelId`, `modelPattern`, `modelEntries` |
| `agent-bubbles/chibi-svg` | Browser & Node | [`src/personas/chibi-svg.mjs`](../src/personas/chibi-svg.mjs) | `renderChibiSvg`, `getChibiInlineCode` |
| `agent-bubbles/effects/snow` | Browser & Node | [`src/effects/snow-effect.mjs`](../src/effects/snow-effect.mjs) | `mountSnowEffect`, `getSnowEffectInlineCode` |
| `agent-bubbles/effects/frost` | Browser & Node | [`src/effects/frost-effect.mjs`](../src/effects/frost-effect.mjs) | `createFrostEffectController`, `getFrostEffectInlineCode` |
| `agent-bubbles/effects/sakura` | Browser & Node | [`src/effects/sakura-effect.mjs`](../src/effects/sakura-effect.mjs) | `createSakuraController`, `getSakuraInlineCode` |
| `agent-bubbles/effects/sparkle` | Browser & Node | [`src/effects/sogou-sparkle.mjs`](../src/effects/sogou-sparkle.mjs) | `createSparkleController`, `getSparkleInlineCode` |
| `agent-bubbles/theme.css` | CSS Asset | [`src/modules/theme.css`](../src/modules/theme.css) | Composed modular CSS entry |
| `agent-bubbles/manifest` | JSON Asset | [`theme-pack.json`](../theme-pack.json) | Machine-readable pack catalog & presets |
| `agent-bubbles/schema` | JSON Schema | [`schemas/recipe.schema.json`](../schemas/recipe.schema.json) | JSON Schema Draft 2020-12 for `ThemeRecipe v2` |
| `agent-bubbles/skins` | Node.js | [`src/skins/index.mjs`](../src/skins/index.mjs) | `SKINS`, `listSkins`, `getSkin`, `readSkinCss` |
| `agent-bubbles/personas` | Node.js | [`src/personas/index.mjs`](../src/personas/index.mjs) | `PERSONAS`, `listPersonas`, `getPersona`, `sanitizeImageUrl`, `resolveAvatarAsset`, `renderChibiSvg`, `loadCharacterPack` |
| `agent-bubbles/adapters/codex` | Browser | [`src/adapters/codex/attach.mjs`](../src/adapters/codex/attach.mjs) | `attachRuntime` |
| `agent-bubbles/adapters/dsh` | Browser | [`src/adapters/dsh/attach.mjs`](../src/adapters/dsh/attach.mjs) | `attachRuntime` |
| `agent-bubbles/adapters/codex-theme` | Node.js | [`src/adapters/antigravity/codex-theme.mjs`](../src/adapters/antigravity/codex-theme.mjs) | `getCodexThemeIntegrationPayload`, `inspectIntegrationFile`, `installToCodexTheme`, `uninstallFromCodexTheme` |
| `agent-bubbles/adapters/cdp` | Node.js | [`src/adapters/cdp.mjs`](../src/adapters/cdp.mjs) | `probeHost`, `injectIntoHost`, `injectIntoAntigravity`, `injectIntoCodex`, `injectIntoDsh`, `parsePort`, `getPortFileCandidates`, `getDefaultPortFile` |
| `agent-bubbles/adapters/standalone-cdp` | Node.js | [`src/adapters/antigravity/standalone-cdp.mjs`](../src/adapters/antigravity/standalone-cdp.mjs) | `getDefaultPortFile`, `injectIntoAntigravity` |
| `agent-bubbles/adapters/backup` | Node.js | [`src/adapters/backup.mjs`](../src/adapters/backup.mjs) | `createBackup`, `listBackups`, `restoreBackup`, `validateBackupRelPath` |
| `agent-bubbles/adapters/export-bundle` | Node.js | [`src/adapters/export-bundle.mjs`](../src/adapters/export-bundle.mjs) | `BUNDLE_SCHEMA_VERSION`, `BUNDLE_LIMITS`, `DESKTOP_TARGETS`, `exportDesktopBundle`, `verifyDesktopBundle`, `importDesktopBundle` |
| `agent-bubbles/adapters/doctor` | Node.js | [`src/adapters/doctor.mjs`](../src/adapters/doctor.mjs) | `runDoctor`, `detectInstalledApp`, `formatDoctorReport` |
| `agent-bubbles/adapters/launch` | Node.js | [`src/adapters/launch.mjs`](../src/adapters/launch.mjs) | `launchHost`, `resolveLaunchCommand` |
| `agent-bubbles/adapters/watch` | Node.js | [`src/adapters/watch.mjs`](../src/adapters/watch.mjs) | `watchHost` |
| `agent-bubbles/adapters/autostart` | Node.js | [`src/adapters/autostart.mjs`](../src/adapters/autostart.mjs) | `AUTOSTART_IDS`, `getAutostartPaths`, `buildWatchServiceArgs`, `renderLaunchAgentPlist`, `renderSystemdUnit`, `renderWindowsVbs`, `installAutostart`, `inspectAutostart`, `getAutostartStatus`, `uninstallAutostart` |
| `agent-bubbles/adapters/relaunch` | Node.js | [`src/adapters/antigravity/relaunch.mjs`](../src/adapters/antigravity/relaunch.mjs) | `CDP_RELAUNCH_GUARD_FILE`, `CODEX_THEME_GUARD_FILE`, `createAntigravityRelaunchController`, `evaluateColdStartDecision`, `hasActiveConversationWal`, `isCodexThemeDaemonRunning`, `parsePosixEtimeSeconds`, `probeAntigravityProcesses` |

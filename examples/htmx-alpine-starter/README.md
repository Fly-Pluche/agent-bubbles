# Agent Bubbles · HTMX / Alpine.js / Server-Rendered HTML Starter

Ultra-lightweight, zero-build-step, zero-CDN starter showing how to pair **`<agent-bubbles-chat>`** with **HTMX**, **Alpine.js**, **Server-Sent Events (SSE)**, or any server-rendered HTML framework (Django, Rails, Laravel, Go `html/template`, Phoenix, FastAPI + Jinja2).

## What [`index.html`](./index.html) Demonstrates

- **Declarative `<agent-bubbles-chat>` Custom Element**: loads `../../src/modules/theme.css` and `../../src/web-component.mjs` directly with zero bundler and zero CDN dependencies.
- **Progressive-Enhancement Form & SSE Partial Appending**: appends `<div data-ab-role="user">` and `<article data-ab-role="assistant">` nodes safely via DOM APIs (**zero `innerHTML`**) while `<agent-bubbles-chat>`'s internal `MutationObserver` styles every newly appended partial automatically.
- **Live Preset Switcher**: switches seamlessly across Developer Classics, Flagship Scenes, and Base Presets via the `preset` attribute.
- **Dark / Light Mode Toggle**: flips `mode="dark"` / `mode="light"` with live WCAG 2.1 contrast auditing (`chat.auditContrast()`).
- **Accessible Typing & Streaming Status Indicator**: reflects `idle`, `typing`, `thinking`, and `done` inside an `aria-live="polite"` status pill synchronized with `<agent-bubbles-chat status="...">` and respects `@media (prefers-reduced-motion: reduce)`.

---

## Run Locally (Zero Build Step)

ES modules require HTTP(S) rather than `file://`. From the repository root:

```bash
python3 -m http.server 4173
```

Open:

```text
http://localhost:4173/examples/htmx-alpine-starter/
```

---

## Drop-In Server-Rendered Patterns

### HTMX Form & SSE Partial Swap

Return plain semantic HTML fragments from your server endpoint — `<agent-bubbles-chat>` automatically enhances each newly swapped bubble:

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat id="chat" preset="catppuccin-mocha" mode="dark" mascot="builtin-svg">
  <div id="transcript" hx-ext="sse" sse-connect="/chat/stream" sse-swap="message" hx-swap="beforeend">
    <div data-ab-role="user">Hello from server-rendered HTML!</div>
    <article data-ab-role="assistant">Every swapped partial inherits the active theme automatically.</article>
  </div>

  <form
    data-ab-role="composer"
    hx-post="/chat/messages"
    hx-target="#transcript"
    hx-swap="beforeend"
    hx-on::before-request="document.getElementById('chat').setAttribute('status', 'thinking')"
    hx-on::after-swap="document.getElementById('chat').setAttribute('status', 'done'); this.reset()"
  >
    <textarea name="message" required placeholder="Type a message…"></textarea>
    <button type="submit">Send</button>
  </form>
</agent-bubbles-chat>
```

### Alpine.js Reactive Attribute Binding

Bind Alpine.js state directly onto `<agent-bubbles-chat>` attributes (`:preset`, `:mode`, `:status`, `:zen`):

```html
<div x-data="{ preset: 'catppuccin-mocha', mode: 'dark', status: 'idle' }">
  <select x-model="preset">
    <option value="catppuccin-mocha">Catppuccin Mocha</option>
    <option value="tokyo-night-storm">Tokyo Night Storm</option>
    <option value="nord-aurora">Nord Aurora</option>
  </select>
  <button type="button" @click="mode = mode === 'dark' ? 'light' : 'dark'" x-text="mode"></button>

  <agent-bubbles-chat :preset="preset" :mode="mode" :status="status" mascot="builtin-svg">
    <div data-ab-role="user">Switched declaratively with Alpine.js!</div>
    <article data-ab-role="assistant">Zero build step, zero virtual DOM overhead.</article>
  </agent-bubbles-chat>
</div>
```

---

## Related Links

- [All Official Examples & Starters](../README.md)
- [`<agent-bubbles-chat>` Web Component Demo](../web-component-demo/README.md)
- [JavaScript & TypeScript SDK Guide](../../docs/sdk.md)

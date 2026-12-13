# `<agent-bubbles-chat>` Web Component Demo

Wrap any standard AI chat markup in a zero-dependency Custom Element with declarative HTML attributes, built-in developer-classic themes, live typing effects, and automatic WCAG contrast auditing.

## Quick Start (<10 Lines of HTML)

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="catppuccin-mocha" mode="dark" typing-fx="sparkles" mascot="builtin-svg">
  <div data-ab-role="user">Hello from HTML!</div>
  <article data-ab-role="assistant">Styled with zero framework glue.</article>
  <form data-ab-role="composer"><textarea placeholder="Type here..."></textarea></form>
</agent-bubbles-chat>
```

Using a bundler (Vite, esbuild, Webpack, Next.js):

```js
import 'agent-bubbles/theme.css';
import 'agent-bubbles/web-component';
```

## Reactive HTML Attributes

| Attribute | Values | Description |
| --- | --- | --- |
| `theme` (or `preset`) | `catppuccin-mocha`, `tokyo-night-storm`, `rose-pine-moon`, `nord-aurora`, `gruvbox-warm`, `dracula-prism`, `one-dark-pro`, `solarized-dusk`, `monokai-pro`, `everforest-moss`, `tokyo-rain`, `starship`, `whale-fall`, `kyoto-autumn`, `firefly-forest`, `liquid-glass`, or any base preset | Loads a built-in theme recipe synchronously. |
| `mode` | `auto` \| `dark` \| `light` | Color scheme override. |
| `typing-fx` | `none` \| `sparkles` \| `neon-pulse` \| `frost-melt` \| `prism` \| `sakura-burst` \| `bubble-rise` \| `maple-fall` \| `pixel-pop` \| `aurora-ribbon` \| `matrix-glyph` \| `ink-ripple` | Caret/composer typing particle effect. |
| `mascot` | `builtin-svg` \| `builtin-chibi` \| `custom` \| `off` | Companion avatar asset pack or toggle. |
| `model` (or `persona`) | `auto` \| `gemini` \| `claude` \| `chatgpt` \| `deepseek` \| 2025–2026 model strings (e.g. `Gemini 4`, `Claude Opus 4`, `GPT-5`, `o3-mini`, `o4-mini`, `DeepSeek R1`) | Active AI model companion & accent color. |
| `status` | `auto` \| `idle` \| `thinking` \| `done` \| `error` | Companion animation/expression status. |
| `zen` | `true` \| `false` (or boolean attribute `zen`) | Quiet mode hiding particles, ornaments, and badges. |
| `scope` | `bubbles+composer` \| `bubbles-only` \| `composer-only` | Styled regions inside the element. |
| `backdrop` | `none` \| `snowfall` \| `starlight` \| `tokyo-rain` \| `starship` \| ... | Optional backdrop particle override. |

## Programmatic API & Events

```js
const chat = document.querySelector('agent-bubbles-chat');

chat.addEventListener('ab-change', event => {
  console.log(event.detail.reason, event.detail.theme, event.detail.recipe);
});

chat.setTheme('dracula-prism');
chat.setModel('Claude Opus 4'); // or 'GPT-5', 'o4-mini', 'Gemini 4', 'DeepSeek R1'
chat.setStatus('thinking');
chat.applyRecipe({ surface: { blur: 20 } });

const report = chat.auditContrast();
console.log(report.ok, report.grade, report.minRatio);
```

Removing `<agent-bubbles-chat>` from the DOM triggers `disconnectedCallback()`, destroying the underlying engine, disconnecting all observers/listeners, and removing all managed slots cleanly.

## Host Styles & Custom Tag Registration

`src/web-component.mjs` is safe to import in Node.js / SSR (when `HTMLElement` is undefined) and auto-registers `<agent-bubbles-chat>` only when `globalThis.customElements` is present.

```js
import {
  registerAgentBubblesElement,
  createChatElementStyles,
  THEME_CSS_SPECIFIER,
} from 'agent-bubbles/web-component';

// Register under a custom tag name if desired:
registerAgentBubblesElement('my-ai-chat');

// Optional helper for host layout CSS (pair with `agent-bubbles/theme.css`):
const hostCss = createChatElementStyles('my-ai-chat');
```

## Developer-Classic Recipes Included

All 10 iconic developer-classic recipes live in `examples/recipes/` with full JSON Schema links, strict validation, and WCAG AA/AAA contrast in both dark and light modes:

- `catppuccin-mocha` — soothing pastel mauve & sapphire on velvety Mocha espresso
- `tokyo-night-storm` — nocturnal Tokyo Night indigo/cyan glow with subtle night rain streaks
- `rose-pine-moon` — muted iris, rose, and warm gold twilight
- `nord-aurora` — arctic frost polar slate & aurora teal/blue
- `gruvbox-warm` — retro warm amber/terracotta paper & espresso over a dot-grid
- `dracula-prism` — iconic Dracula orchid, purple, and cyan crisp prism glass
- `one-dark-pro` — clean Atom/VS Code slate paired with `aurora-ribbon` typing FX
- `solarized-dusk` — deep teal/ocean dusk surfaces with `aurora-ribbon` highlights
- `monokai-pro` — sharp warm gold neon over `matrix-glyph` keystrokes
- `everforest-moss` — organic forest moss twilight with firefly accents

## 2026 Model Persona Switcher

`index.html` includes a live **2026 Model Persona Switcher** (`Gemini 4`, `Claude Opus 4`, `GPT-5 / o3`, `DeepSeek R1`) alongside all 12 typing FX options (`aurora-ribbon`, `matrix-glyph`, `ink-ripple`, and more), exercising `chat.setModel()` against the built-in 2025–2026 model matcher with zero CDN dependencies and zero `innerHTML`.

## Run Locally

Serve the repository root over HTTP(S) so native ES modules load cleanly:

```bash
python3 -m http.server 4173
# Open http://localhost:4173/examples/web-component-demo/
```

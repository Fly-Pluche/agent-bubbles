# Drop-in Web Embed Example

This standalone example demonstrates embedding **Agent Bubbles** into any web AI chat UI with **zero runtime dependencies** and **<20 lines of ESM**.

## Quick Start (<20 lines of ESM)

1. Tag your existing chat markup with `data-ab-role`:

```html
<div id="chat">
  <div data-ab-role="user">Hello!</div>
  <article data-ab-role="assistant" data-ab-turn-persona="gemini" data-ab-badge-host="true">
    <p>Welcome to your themed AI chat.</p>
  </article>
  <form data-ab-role="composer">
    <div contenteditable="plaintext-only" role="textbox" aria-multiline="true"></div>
    <button type="submit">↑</button>
  </form>
</div>
```

2. Load the stylesheet and mount `createBubbleEngine`:

```js
import { createBubbleEngine } from 'agent-bubbles/engine';
import 'agent-bubbles/theme.css';

const engine = createBubbleEngine(document.getElementById('chat'), {
  basePreset: 'cyber-neon',
  mode: 'dark',
  surface: { palette: 'starship', opacity: 0.92, blur: 12 },
  backdrop: { effect: 'starship', intensity: 0.45 },
  typingFx: { effect: 'sparkles', anchor: 'caret', intensity: 0.9 },
  policy: { scope: 'bubbles+composer' },
}).mount();

// Live runtime controls
themeSelect.onchange = e => engine.setPreset(e.target.value);
fxSelect.onchange = e => engine.setTypingFx({ effect: e.target.value, anchor: 'caret' });
```

Clean up when unmounting a component (React/Vue/Svelte `useEffect` / `onUnmounted`):

```js
engine.destroy();
```

## Run the Demo Locally

Because ES modules require HTTP(S) rather than `file://`, serve the repository root with any static server:

```bash
python3 -m http.server 4173
# Open http://localhost:4173/examples/web-embed/
```

Features shown in [`index.html`](./index.html):
- Live theme switcher across flagship mixes (`starship`, `tokyo-rain`, `whale-fall`, `sakura-glass`, `liquid-glass`, `kyoto-autumn`) and built-in presets
- Caret-anchored live typing effects (`sparkles`, `sakura-burst`, `frost-melt`, `neon-pulse`, `bubble-rise`, `maple-fall`, `prism`, `pixel-pop`)
- Dark / Light mode toggle, persona switching (`gemini`, `claude`, `chatgpt`, `deepseek`), and Zen mode
- Live strict validation badge powered by browser-safe `validateRecipe()`

## Validating Custom Recipes & IDE Autocomplete

Attach the official Draft 2020-12 JSON Schema to any recipe JSON file for instant IDE validation and autocomplete:

```json
{
  "$schema": "../../schemas/recipe.schema.json",
  "schemaVersion": 2,
  "basePreset": "sakura-breeze",
  "typingFx": { "effect": "sakura-burst", "anchor": "caret" },
  "policy": { "scope": "bubbles+composer" }
}
```

And validate user-supplied or community JSON recipes safely in the browser or Node.js without throwing:

```js
import { validateRecipe } from 'agent-bubbles/validate';

const { valid, errors, warnings, normalized } = validateRecipe(userRecipe, { strict: true });
if (valid) engine.applyRecipe({ recipe: normalized });
```

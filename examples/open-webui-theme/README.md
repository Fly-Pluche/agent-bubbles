# Agent Bubbles · Self-Hosted LLM Web UI Theme Generator

Generate a ready-to-paste, zero-dependency CSS stylesheet from **any of the 26 Agent Bubbles themes** (or your own custom recipe JSON) for **Open WebUI**, **LibreChat**, **LobeChat**, and custom self-hosted AI chat frontends.

Every generated stylesheet combines:
1. **WCAG 2.1 AA-verified CSS design tokens** (`:root --ab-*`) from `exportNativeTheme(recipe, { target: 'css-vars' })`.
2. **Non-destructive platform bridges** mapping Open WebUI, LibreChat, and LobeChat chat containers, message bubbles, and composers onto `--ab-*` tokens.
3. **Pure-SVG scoped Agent Bubbles core CSS** (`compileThemeCss({ target: 'generic', characterPack: false })`) with zero external fonts, zero CDN calls, and zero WebP bloat.

---

## Quick Start

List all 26 available themes:

```bash
node examples/open-webui-theme/generate.mjs --list
```

Generate a stylesheet for a Developer Classic or Flagship theme:

```bash
# Catppuccin Mocha (dark) -> file
node examples/open-webui-theme/generate.mjs --theme catppuccin-mocha --mode dark --out catppuccin-mocha.css

# Tokyo Night Storm (dark, Open WebUI bridge only)
node examples/open-webui-theme/generate.mjs --theme tokyo-night-storm --mode dark --platform open-webui --out tokyo-night.css

# Kyoto Autumn (light) -> stdout
node examples/open-webui-theme/generate.mjs --theme kyoto-autumn --mode light

# Custom JSON recipe file
node examples/open-webui-theme/generate.mjs --recipe ./my-custom-recipe.json --mode dark --out my-theme.css
```

Need only the compact CSS custom properties + platform token bridge (without the scoped `[data-ab-skin]` core rules)? Pass `--tokens-only`:

```bash
node examples/open-webui-theme/generate.mjs --theme dracula-prism --mode dark --tokens-only --out dracula-tokens.css
```

---

## Applying to Self-Hosted Chat UIs

### Open WebUI

1. Generate your stylesheet:
   ```bash
   node examples/open-webui-theme/generate.mjs --theme catppuccin-mocha --mode dark --platform open-webui --out open-webui-theme.css
   ```
2. Open your Open WebUI instance as an administrator:
   - Go to **Admin Panel → Settings → Interface → Custom CSS** (or mount `open-webui-theme.css` as a custom stylesheet in your reverse proxy / static overlay).
3. Paste the contents of `open-webui-theme.css` and save.
4. Set Open WebUI's theme mode (**Dark** or **Light**) to match the `--mode` you generated.

### LibreChat

1. Generate with `--platform librechat`:
   ```bash
   node examples/open-webui-theme/generate.mjs --theme nord-aurora --mode dark --platform librechat --out librechat-theme.css
   ```
2. Import `librechat-theme.css` in your custom LibreChat CSS entrypoint (or inject it via your reverse proxy / custom theme plugin). The stylesheet binds `--surface-primary`, `--surface-secondary`, `--surface-tertiary`, `--surface-chat`, `--text-primary`, `--text-secondary`, and composer input styling directly to Agent Bubbles' WCAG-checked tokens.

### LobeChat

1. Generate with `--platform lobechat`:
   ```bash
   node examples/open-webui-theme/generate.mjs --theme rose-pine-moon --mode dark --platform lobechat --out lobechat-theme.css
   ```
2. Load `lobechat-theme.css` via your custom style injection or wrapper app to map `--lobe-color-bg-layout`, `--lobe-color-bg-container`, `--lobe-color-bg-elevated`, `--lobe-color-text`, `--lobe-color-primary`, and `--lobe-color-border`.

### Custom Web Chat Frontends

With the default `--platform all` (and without `--tokens-only`), the generated CSS includes both global `:root --ab-*` variables **and** Agent Bubbles' scoped `[data-ab-skin]` / `[data-ab-role]` rules, so you can style any custom HTML chat container with:

```html
<section data-ab-skin="qq-chibi" data-ab-mode="dark" data-ab-scope="bubbles+composer">
  <div data-ab-role="user">Hello!</div>
  <article data-ab-role="assistant">Styled using the generated stylesheet.</article>
  <form data-ab-role="composer"><textarea></textarea></form>
</section>
```

---

## All 26 Supported Themes

- **Developer Classics (6)**: `catppuccin-mocha`, `tokyo-night-storm`, `rose-pine-moon`, `nord-aurora`, `gruvbox-warm`, `dracula-prism`
- **Flagship Scenes (6)**: `starship`, `whale-fall`, `tokyo-rain`, `kyoto-autumn`, `firefly-forest`, `liquid-glass`
- **Curated Community Mixes (7)**: `obsidian-starlight-cyber` (`starlight`), `night-sakura-velvet` (`sakura`), `arctic-frost-whale` (`frost`), `cyber-frosted-snow`, `sakura-glass-caret`, `minimal-focus-composer` (`focus`), `retro-arcade-pop`
- **Base Presets (7)**: `imessage`, `winter-snow`, `qq-chibi`, `sakura-breeze`, `pixel-retro`, `cyber-neon`, `paper-journal`

# Agent Bubbles · Dotfiles Rice Workflow Starter

Generate an entire, WCAG-certified desktop ricing suite from a **single seed HEX color** with zero runtime dependencies.

[`sync-rice.mjs`](./sync-rice.mjs) combines Agent Bubbles' OKLCH Color Harmony Synthesizer (`generateHarmonyTheme`) and 12-format Native Theme Exporter (`exportNativeTheme`) to generate one unified palette for your AI chat apps, editors, CSS/Tailwind apps, and terminals in a single command.

## What Gets Generated

Running `sync-rice.mjs` into `--out <dir>` writes **14 atomic, symlink-safe files**:

- `recipe.json` — Strict-valid Agent Bubbles v2 portable JSON theme recipe (WCAG AA or AAA in both dark & light modes)
- `SUMMARY.md` — Complete palette swatch table (HEX + OKLCH), contrast report, and copy-pasteable dotfiles sync commands
- **All 12 Native Ecosystem Theme Configs**:
  1. `codex` (`.theme.txt`) — Codex Desktop share string
  2. `opencode` (`.json`) — OpenCode V2 theme JSON (`~/.config/opencode/themes/`)
  3. `vscode` (`.vscode.json`) — VS Code / Cursor `workbench.colorCustomizations`
  4. `zed` (`.zed.json`) — Zed Editor theme family (`~/.config/zed/themes/`)
  5. `css-vars` (`.tokens.css`) — `:root --ab-*` CSS design tokens
  6. `tailwind` (`.tailwind.css`) — Tailwind CSS v4 `@theme` design tokens
  7. `base16` (`.base16.yaml`) — Base16 / Tinty scheme (`~/.config/tinted-theming/tinty/custom-schemes/base16/`)
  8. `ghostty` (`.ghostty`) — Ghostty terminal palette (`~/.config/ghostty/themes/`)
  9. `alacritty` (`.alacritty.toml`) — Alacritty TOML color theme (`~/.config/alacritty/themes/`)
  10. `wezterm` (`.wezterm.toml`) — WezTerm TOML color scheme (`~/.config/wezterm/colors/`)
  11. `kitty` (`.kitty.conf`) — Kitty terminal theme (`~/.config/kitty/themes/`)
  12. `warp` (`.warp.yaml`) — Warp terminal YAML theme (`~/.warp/themes/`)

---

## Quick Start

```bash
# Synthesize a WCAG AAA triadic midnight theme from sky blue (#0ea5e9)
node examples/dotfiles-rice-workflow/sync-rice.mjs \
  --seed "#0ea5e9" \
  --harmony triadic \
  --vibe midnight \
  --contrast AAA \
  --mode dark \
  --out ./my-rice
```

### More Examples

```bash
# Editorial light paper rice with monochrome harmony
node examples/dotfiles-rice-workflow/sync-rice.mjs \
  --seed "#b45309" --harmony monochrome --vibe editorial --contrast AAA --mode light --out ./editorial-light

# Cyber complementary dark rice with JSON manifest output for dotfiles automation
node examples/dotfiles-rice-workflow/sync-rice.mjs \
  --seed "#22d3ee" --harmony complementary --vibe cyber --contrast AA --mode dark --out ./cyber-rice --json
```

### Validate the Generated Recipe

```bash
npx agent-bubbles validate ./my-rice/recipe.json --strict
```

---

## CLI Options

| Flag | Values | Default |
| --- | --- | --- |
| `--seed <#hex>` | 3- or 6-digit HEX color (e.g. `#0ea5e9`, `7c3aed`) | `#7c3aed` |
| `--harmony <rule>` | `analogous`, `complementary`, `triadic`, `split-complementary`, `monochrome`, `tetradic` | `analogous` |
| `--vibe <vibe>` | `midnight`, `glass`, `nordic`, `pastel`, `editorial`, `cyber` | `midnight` |
| `--contrast <AA\|AAA>` | `AA` (>= 4.5:1) or `AAA` (>= 7.0:1) | `AA` |
| `--mode <dark\|light>` | `dark` or `light` | `dark` |
| `--out <dir>` | Destination directory | `./rice-out` |
| `--name <title>` | Custom display title | Auto-derived |
| `--slug <slug>` | Custom lowercase filename slug | Auto-derived |
| `--json` | Emit machine-readable JSON summary to stdout | `false` |

---

## Programmatic Usage

```js
import { syncRiceTheme } from './sync-rice.mjs';

const result = syncRiceTheme({
  seed: '#0ea5e9',
  harmony: 'triadic',
  vibe: 'midnight',
  contrast: 'AAA',
  mode: 'dark',
  out: './my-rice',
});

console.log(result.nativeCount, result.summaryFile);
```

---

## Related Links

- [All Official Examples & Starters](../README.md)
- [Native Theme Exporters Guide](../../docs/native-themes.md)
- [Setup & Installation Guide](../../docs/setup.md)

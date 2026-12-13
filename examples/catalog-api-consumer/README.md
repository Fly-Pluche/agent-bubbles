# Agent Bubbles · `catalog.json` API Consumer (Raycast, Alfred & `fzf`)

Browse, filter, and apply all **30 live Agent Bubbles themes** from the zero-auth static [`catalog.json`](https://fly-pluche.github.io/agent-bubbles/catalog.json) API (or a local Studio build) — with zero runtime dependencies and native formatters for **terminal tables**, **JSON**, **Alfred / Raycast Script Filters**, and **`fzf` fuzzy pickers**.

## Quick Start

### Consume the live GitHub Pages API

```bash
# Browse all 30 themes in an aligned terminal table
node examples/catalog-api-consumer/index.mjs

# Search for Catppuccin themes
node examples/catalog-api-consumer/index.mjs --search catppuccin

# Filter WCAG AAA themes (>= 7.0:1 contrast) as JSON
node examples/catalog-api-consumer/index.mjs --min-contrast 7 --format json

# Filter Developer Classics in dark mode
node examples/catalog-api-consumer/index.mjs --category classics --mode dark
```

### Consume a local offline `catalog.json`

Build the static Studio locally (`npm run build:studio`) or point `--file` at any `catalog.json`:

```bash
npm run build:studio
node examples/catalog-api-consumer/index.mjs --file dist-studio/catalog.json --format table
```

---

## Launcher Integrations

### 1. Terminal `fzf` Fuzzy Theme Picker

Pipe `--format fzf` into `fzf` to interactively browse themes and copy or execute the apply command:

```bash
selected=$(
  node examples/catalog-api-consumer/index.mjs --format fzf \
    | fzf --delimiter=$'\t' --with-nth=1,2,3,4 --prompt="Agent Bubbles > "
)

# Column 5 is the ready-to-run CLI snippet (e.g. `npx agent-bubbles apply catppuccin-mocha`)
cmd=$(printf '%s' "$selected" | cut -f5)
echo "Selected: $cmd"
```

### 2. Alfred Script Filter Workflow

Create a **Script Filter** object in Alfred with `/bin/zsh` (or Node 22):

```bash
node /path/to/agent-bubbles/examples/catalog-api-consumer/index.mjs \
  --search "$1" \
  --format alfred
```

Each item includes:
- `Return` (`arg`): CLI command (`npx agent-bubbles apply <slug>`)
- `⌘ + Return` (`mods.cmd`): Opens the live interactive Try preview URL
- `⌥ + Return` (`mods.alt`): Copies the `<agent-bubbles-chat>` Web Component tag
- `Shift` / `⌘Y` (`quicklookurl`): Quick Look preview of the theme page

### 3. Raycast Script Command

Use `--format json` (or `--format alfred`) inside a Raycast Node.js script or extension to power instant search across categories, modes, and WCAG contrast grades (`--min-contrast 7`).

---

## CLI Options

| Flag | Description | Default |
| --- | --- | --- |
| `--file <path>` | Read a local `catalog.json` file (offline) | — |
| `--url <https://...>` | Fetch remote `catalog.json` over HTTPS (or local `127.0.0.1` / `localhost`) | `https://fly-pluche.github.io/agent-bubbles/catalog.json` |
| `--search <query>` | Case-insensitive multi-token search over slug, title, tags, description | — |
| `--category <cat>` | Filter by category (`featured`, `classics`, `preset`; supports comma-separated) | — |
| `--min-contrast <num>` | Filter by minimum WCAG 2.1 contrast ratio (`0`–`21`, e.g. `7` for AAA) | — |
| `--mode <dark\|light>` | Filter by preview mode and evaluate contrast in that mode | — |
| `--format <fmt>` | Output format: `table`, `json`, `alfred`, or `fzf` | `table` |

---

## Programmatic Library Exports

[`index.mjs`](./index.mjs) exports pure helper functions for unit testing and custom integrations:

```js
import {
  DEFAULT_CATALOG_URL,
  filterCatalogThemes,
  formatAlfredItems,
  formatFzfLines,
  loadCatalog,
} from './index.mjs';

const { catalog } = await loadCatalog({ url: DEFAULT_CATALOG_URL });
const aaaThemes = filterCatalogThemes(catalog.themes, { minContrast: 7 });
const alfredItems = formatAlfredItems(aaaThemes);
const fzfLines = formatFzfLines(aaaThemes);
```

---

## Related Links

- [All Official Examples & Starters](../README.md)
- [JavaScript & TypeScript SDK + Static Platform API](../../docs/sdk.md)
- [Dotfiles Rice Workflow Starter](../dotfiles-rice-workflow/README.md)

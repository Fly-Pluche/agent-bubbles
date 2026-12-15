<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>Zero-dependency modular AI chat bubble &amp; theme customization engine.</strong><br>
One portable JSON recipe to freely mix <strong>glassmorphism chat bubbles, live particle backdrops (snowfall / sakura / starlight / aurora / fireflies), caret typing FX, ornaments &amp; adorable Q-version chibi companions (plus 1-click pure-MIT SVG mode)</strong> — play instantly in Online Studio, skin <strong>ChatGPT / Gemini &amp; web AI chats (MV3 Extension)</strong> or <strong>Antigravity / Codex Desktop / DSH</strong>, switch to the calm <strong>Harness Focus HUD</strong>, and optionally sync the same palette to your editors &amp; terminals.</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/"><strong>Open Online Studio</strong></a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/market/"><strong>Browse 31-Theme Market</strong></a> ·
  Try <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">Night Sakura</a> /
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/">Liquid Glass</a> /
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starlight/">Starlight</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/harness-focus/">Try Harness Focus HUD</a> ·
  <a href="README.md">简体中文</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=262937&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=2563EB&labelColor=262937" alt="zero dependencies">
  <img src="https://img.shields.io/static/v1?label=themes&message=31&color=9333EA&labelColor=262937" alt="31 built-in themes">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13&color=16A34A&labelColor=262937&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13">
  <img src="https://img.shields.io/static/v1?label=WCAG&message=AA%20%2F%20AAA&color=0D9488&labelColor=262937" alt="WCAG AA / AAA">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=475569&labelColor=262937" alt="MIT License"></a>
</p>

<!-- Promo video showcase slot: upload/embed agent-bubbles-v020-bubbles-1080p30-github.mp4 here on GitHub -->

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/showcase-triptych.png" width="760" alt="Agent Bubbles across three desktop harnesses: Antigravity (Obsidian Starlight Cyber + Gemini Starlight Cat), Codex Desktop (Night Sakura Velvet + ChatGPT Silver Dragon), and DSH Harness (Arctic Frost Whale + DeepSeek Azure Whale &amp; whale tail)">
  </a><br>
  <sub><strong>Agent Bubbles (Default Q-Version Chibi Companions · Pure-MIT 0-WebP Option · &lt; 1 MB npm package)</strong><br>
  One recipe skins Online Studio, the MV3 web chat extension, and desktop harnesses. Ships with 13 credited chibi portraits by default (<a href="assets/chibi/ATTRIBUTION.md">ATTRIBUTION.md</a>), plus <code>--mascot builtin-svg --lean</code> and <code>harness-focus</code> for 100% pure-MIT zero-WebP builds.</sub>
</p>

</div>

---

<a id="studio" name="studio"></a>

## 1. Online Studio & 31-Theme Market (Zero Install, Try in 3 Seconds)

No setup required — open [Online Studio](https://fly-pluche.github.io/agent-bubbles/) or the [31-Theme Market](https://fly-pluche.github.io/agent-bubbles/market/) to type directly inside live themed conversations and mix layers freely:

<p align="center">
  <a href="https://fly-pluche.github.io/agent-bubbles/">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/hero-studio.png" width="760" alt="Agent Bubbles Online Studio showing 31 AI chat bubble themes, live glassmorphism blur and opacity sliders, side-by-side Dark + Light preview, CVD simulation, and live WCAG AAA contrast readout">
  </a>
</p>

- **6 decoupled visual layers**: bubble shape, corner radius, **frosted glass blur & per-role opacity** (User / Reply / Composer independently), **5 live particle backdrops** (`snowfall`, `sakura-rain`, `starlight`, `aurora`, `fireflies`), **11 caret typing FX** (`sparkles`, `sakura-burst`, `prism`, `ink-ripple`, `matrix-glyph`, and more), subtle ornaments, **default Q-version chibi companions (`builtin-chibi`, with 1-click switch to pure-MIT original SVG `builtin-svg` or custom packs)**, and 1-key Zen quiet mode.
- **31 ready-to-play themes**: atmospheric favorites ([Night Sakura](https://fly-pluche.github.io/agent-bubbles/themes/sakura/), [Liquid Glass](https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/), [Obsidian Starlight](https://fly-pluche.github.io/agent-bubbles/themes/starlight/), [Tokyo Rain](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-rain/), [Arctic Frost](https://fly-pluche.github.io/agent-bubbles/themes/frost/)), 11 Developer Classics (Catppuccin Mocha, Tokyo Night, Rosé Pine, Nord, Gruvbox, Dracula, One Dark, and more), plus the ultra-clean [Harness Focus HUD](https://fly-pluche.github.io/agent-bubbles/themes/harness-focus/).
- **Built-in design & sharing workbench**: side-by-side **Dark + Light Preview**, 2–3 theme **Mirrored-Typing Compare Arena** (`?compare=`), **OKLCH Seed Color Harmony Lab**, **Color-Vision Deficiency (CVD) Simulator**, zero-API-key offline AI theme prompt synthesis, stateless `#r=` share links, and Dual Dark + Light PNG share cards.

```sh
# Launch Local Studio with zero dependencies (defaults to http://127.0.0.1:4173)
npx agent-bubbles preview
```

---

<a id="extension" name="extension"></a>

## 2. Browser Extension: Skin Web AI Chats (Chrome / Edge / Firefox MV3)

<p align="center">
  <a href="docs/extension.md">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/extension-preview.en.png" width="320" alt="Agent Bubbles MV3 Browser Extension popup showing ChatGPT active status, per-site auto-apply switch, live mini-chat preview, WCAG badge, 31-theme search, Seed Color drawer, and Fine-tune sliders">
  </a>
</p>

Bring all 31 chat bubble themes, live Fine-Tune sliders (opacity / glass blur / Zen mode), OKLCH seed generation, and `#r=` recipes directly to web AI chats:

- **Zero default host permissions, zero background worker, zero network calls**: requests only `activeTab`, `scripting`, and `storage` with `connect-src 'none'`; opt in per site to **Auto-apply on this site** (`optional_host_permissions`, granted one host at a time and revocable in one click).
- **Honest compatibility scope**: **ChatGPT (`chatgpt.com`) and Gemini (`gemini.google.com`) are real-site verified**; **10 additional hosts** (Claude, DeepSeek, Perplexity, Grok, Qwen, Mistral, Poe, Kimi, Copilot, Meta AI) ship as experimental adapters verified against synthetic layouts.
- **Two easy ways to load** (**not yet listed on browser extension stores**):
  1. **Download prebuilt ZIPs**: grab the Chromium (`agent-bubbles-extension.zip`) or Firefox (`agent-bubbles-extension-firefox.zip`) archive + `SHA256SUMS.txt` from [GitHub Releases](https://github.com/Fly-Pluche/agent-bubbles/releases) (shipping default chibi & SVG companions alongside `LICENSE` and `ATTRIBUTION.md`), unzip, and load in Developer mode (`chrome://extensions`, `edge://extensions`, or Firefox `about:debugging`).
  2. **Build from source with zero dependencies**:

```sh
# Chrome / Edge -> dist-extension/
npm run build:extension

# Firefox 121+ -> dist-extension-firefox/
npm run build:extension:firefox
```

Full install steps, privacy boundaries, and keyboard shortcuts: [docs/extension.md](docs/extension.md).

---

<a id="desktop" name="desktop"></a>

## 3. Desktop AI Clients (Antigravity · Codex Desktop · DSH)

Apply the exact same JSON recipe to desktop AI chat clients — enjoy lush atmospheric skins (**Night Sakura Velvet**, **Obsidian Starlight**, **Liquid Glass**, **Tokyo Rain**, **Arctic Frost**) OR switch to the calm, zero-distraction **Harness Focus HUD** (`harness-focus`, pure MIT, 0 WebP, WCAG AAA `9.05:1` dark / `13.01:1` light) with a **2px left semantic rail** signaling `thinking / approval / error / done` without ever obscuring confirmation buttons:

```sh
# 1) Preview an atmospheric theme or Harness Focus HUD safely first (zero disk writes)
npx agent-bubbles apply night-sakura-velvet --dry-run
npx agent-bubbles apply harness-focus --target codex --dry-run

# 2) Read-only check of installed desktop clients and loopback debug endpoints
npx agent-bubbles doctor --target codex --fix-hint

# 3) Cleanly remove temporary window styling in one command
npx agent-bubbles clean-inject --target codex
```

- **Honest safety boundary**: temporary desktop trials attach strictly over loopback CDP (`127.0.0.1`) to active windows, **never modify `.app` bundles**, back up existing config with SHA-256 verification before applying, and revert cleanly in one command. See [docs/setup.md](docs/setup.md) and [docs/desktop-compatibility.md](docs/desktop-compatibility.md).

---

<a id="bonus" name="bonus"></a>

## Bonus Goodies: Editor/Terminal Color Sync & Web SDK

### Bonus A · Sync Your Favorite Chat Palette to Editors & Terminals (`npx agent-bubbles sync`)

Love how a chat bubble theme feels (or want to start from one OKLCH seed color)? Run one zero-injection command — no CDP port, no app restart — to export WCAG 2.1 AA/AAA matching palettes across your coding stack:

```sh
# Dry-run preview by default (zero disk writes); append --write to apply
npx agent-bubbles sync catppuccin-mocha
npx agent-bubbles sync --seed "#7c3aed" --harmony triadic --vibe midnight --write
```

- **8 auto-detected native `themes/` directories**: `zed`, `ghostty`, `warp`, `kitty`, `alacritty`, `wezterm`, `opencode`, and `base16` (atomic standalone file writes with automatic `.bak` backups; never edits your main config).
- **4 paste/snippet-only targets**: `codex`, `vscode` (VS Code / Cursor / Windsurf), `tailwind`, and `css-vars` — **never auto-mutates VS Code `settings.json`** (pass `--out-dir <dir>` to write standalone files). Full 12-format export & 7-format import guide: [docs/native-themes.md](docs/native-themes.md).

### Bonus B · Web SDK (`<agent-bubbles-chat>`) & 16 Framework Starters

Zero-dependency ESM with [TypeScript declarations](types/index.d.ts), [JSON Schema 2020-12](schemas/recipe.schema.json), and `<agent-bubbles-chat>` Custom Element — plus 16 official starters covering Next.js 15, Vercel AI SDK, React 19, Vue 3, Svelte 5, SolidJS, Astro, Tailwind v4, HTMX, Open WebUI, and more:

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="liquid-glass" mode="dark" typing-fx="sakura-burst" mascot="builtin-svg">
  <div data-ab-role="user">Give my web AI chat frosted glass bubbles!</div>
  <article data-ab-role="assistant">Zero framework glue — drop straight into any HTML chat.</article>
  <form data-ab-role="composer"><textarea placeholder="Type to trigger FX..."></textarea></form>
</agent-bubbles-chat>
```

---

<a id="docs" name="docs"></a>

## Documentation & Community Feedback

| Topic | Documentation & Links |
| --- | --- |
| **31-theme catalog, Compare Arena & Studio tools** | [docs/market.md](docs/market.md) · [Online Market](https://fly-pluche.github.io/agent-bubbles/market/) |
| **MV3 browser extension (prebuilt ZIPs, source build & privacy)** | [docs/extension.md](docs/extension.md) · [GitHub Releases](https://github.com/Fly-Pluche/agent-bubbles/releases) |
| **Desktop clients, Harness Focus HUD & full CLI reference** | [docs/setup.md](docs/setup.md) · [docs/desktop-compatibility.md](docs/desktop-compatibility.md) |
| **Bonus: zero-injection editor/terminal sync, 12 exports & 7 imports** | [docs/native-themes.md](docs/native-themes.md) |
| **Web SDK, OKLCH engine & 16 framework starters** | [docs/sdk.md](docs/sdk.md) · [examples/README.md](examples/README.md) |
| **Offline AI theme synthesis & Dual PNG share cards** | [docs/ai-themes.md](docs/ai-themes.md) · [docs/share-cards.md](docs/share-cards.md) |
| **Architecture, zero-`innerHTML` gate & benchmarks** | [docs/architecture.md](docs/architecture.md) · [docs/benchmarks.md](docs/benchmarks.md) |
| **Feedback, theme submissions, changelog & security** | [Share theme/client feedback](https://github.com/Fly-Pluche/agent-bubbles/issues/new?template=theme-feedback.yml) · [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [SECURITY.md](SECURITY.md) |

## License

Source code and original vector SVG portraits are released under the [MIT License](LICENSE). The default `< 1 MB` npm package, Online Studio, and MV3 browser extension ship the 13 credited Q-version chibi fan-art portraits (`builtin-chibi`, see [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)). For **100% pure-MIT zero-WebP builds**, select `builtin-svg` in Studio, use `harness-focus`, or compile with `npx agent-bubbles build --mascot builtin-svg --lean`.

<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>Zero-dependency, modular AI chat theme engine. One portable JSON recipe across 12 AI web chats, cross-browser extensions, desktop AI clients, 16 official framework starters &amp; demos, 12 IDE/terminal/CSS export ecosystems, 7-format external theme importing, and a zero-dependency OKLCH color-harmony engine that turns one seed color into a guaranteed WCAG AA/AAA dark + light theme.</strong></p>

<h2><a href="https://fly-pluche.github.io/agent-bubbles/market/">Try 30 live themes — no install →</a></h2>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/">Developer Classics (10)</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starship/?compare=1">Night voyage</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/?compare=1">Light &amp; nature</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">Night Sakura</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/">Open Studio</a> ·
  <a href="README.md">简体中文</a>
</p>

<p>
  <a href="#quick-start">Quickstart</a> ·
  <a href="#browser-extension">Browser extension</a> ·
  <a href="#ai-theme-designer">Studio &amp; IDE Importer</a> ·
  <a href="#harmony">OKLCH Seed Harmony</a> ·
  <a href="#recipes">30 themes</a> ·
  <a href="#desktop">Desktop &amp; CLI</a> ·
  <a href="docs/sdk.md">Web SDK</a> ·
  <a href="docs/benchmarks.md">Benchmarks</a> ·
  <a href="CONTRIBUTING.md">Submit a theme</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Themes&message=30%20Live&color=8B5CF6&labelColor=363636" alt="30 Live Themes">
  <img src="https://img.shields.io/static/v1?label=Web%20Chats&message=12%20Sites%20MV3&color=0EA5E9&labelColor=363636" alt="12 Web Chat Sites MV3">
  <img src="https://img.shields.io/static/v1?label=Desktop&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Exports&message=12%20IDE%20%2F%20Terminal%20%2F%20CSS&color=EC4899&labelColor=363636" alt="12 IDE / Terminal / CSS Export Formats">
  <img src="https://img.shields.io/static/v1?label=Imports&message=7%20IDE%20%2F%20Terminal&color=F59E0B&labelColor=363636" alt="7 IDE / Terminal Import Formats">
  <img src="https://img.shields.io/static/v1?label=Harmony&message=OKLCH%20%C2%B7%20WCAG%20AA%2FAAA&color=14B8A6&labelColor=363636" alt="OKLCH Harmony · WCAG AA/AAA">
  <img src="https://img.shields.io/static/v1?label=Starters&message=16%20Official&color=F97316&labelColor=363636" alt="16 Official Starters">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="52%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/market/"><img src="docs/theme-market.en.png" width="350" alt="Agent Bubbles 30-theme market sorted by Highest Contrast (WCAG) with live WCAG 2.1 badges and Copy CLI buttons on every card, / search, and the Developer Classics banner"></a><br>
      <sub><strong>30-theme market · Pro Discovery with live WCAG badges &amp; 1-click Copy CLI</strong><br>Live <strong>WCAG 2.1 contrast badges</strong> on all 30 cards, <strong>Highest Contrast (WCAG)</strong> &amp; <strong>A → Z</strong> sorting, 1-click <strong>Copy CLI</strong>, <code>/</code> search with shareable <code>?q</code>/<code>?cat</code>/<code>?sort</code>/<code>?mode</code> filter URLs, plus the <strong>2–3 theme Compare Arena (<code>?compare=</code>)</strong>, live Typing FX switcher / WCAG badge / 1-click Quick-Use snippets / <code>[</code><code>]</code><code>J</code><code>K</code> gallery nav, <code>⌘K</code> palette &amp; static <code>catalog.json</code> API · <a href="https://fly-pluche.github.io/agent-bubbles/market/">Open market</a> · <a href="docs/market.md">Guide</a></sub>
    </td>
    <td width="48%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.en.png" width="396" alt="Chrome/Edge/Firefox MV3 extension popup showing the active-tab host compatibility pill, live WCAG contrast pill in the mini-chat preview, the 7-pill filter bar, and the saved custom recipes library"></a><br>
      <sub><strong>Chrome / Edge / Firefox Extension Pro (MV3 · experimental)</strong><br><strong>12 AI web chat hosts</strong> with an active-tab <strong>host compatibility pill</strong> (e.g. <code>ChatGPT · Ready</code>), a <strong>live WCAG 2.1 contrast pill</strong> in the mini-chat preview, a <strong>12-theme Saved Custom Recipes library</strong> (Rename / Copy <code>#r=</code> / Delete) and full keyboard navigation, with zero extra permissions. <a href="#browser-extension">Setup</a> · <a href="docs/extension.md">Supported sites</a></sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## ⚡ Quickstart

| Goal | Fastest path | Highlights |
| --- | --- | --- |
| **Try & compare 30 themes online** | Open the [theme market](https://fly-pluche.github.io/agent-bubbles/market/), [Developer Classics](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/), [compare three chats](https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1), or [Night Sakura](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | 30 instant-try themes (**10 Developer Classics** + 20 original/flagship themes); **Try Page Pro Showcase** with **live Typing FX quick-switcher (`#try-fx`)**, **live WCAG 2.1 contrast badge (`#try-wcag`)**, **1-click Quick-Use snippet dialog** (CLI / Web Component / Extension `#r=`), **`[`/`]` & `j`/`k` 30-theme keyboard nav**, and **Before / After split curtain**; Market **Theme Compare Arena (`?compare=`)**, universal `⌘K` palette, **5-aspect PNG Share Cards + 1-click Copy PNG**, and static **`catalog.json` API / PWA** ([Market guide](docs/market.md) · [What gets shared](docs/share-cards.md)) |
| **Generate a WCAG AA/AAA theme from one seed color** | Open **Seed Color Harmony Lab** in Online Studio (`⌘K`), or run `npx agent-bubbles generate-theme --seed "#7c3aed" --harmony triadic --vibe glass --contrast AAA --preview` | Zero-dependency **OKLCH perceptual color-harmony engine**: **6 harmony rules** (analogous / complementary / triadic / split-complementary / monochrome / tetradic) × **6 aesthetic vibes** (Midnight / Glass / Nordic / Pastel / Editorial / Cyber) with **guaranteed WCAG 2.1 AA (4.5:1) or AAA (7.0:1)** in both dark and light across all 4 built-in personas; `--export-all <dir>` writes all 12 editor/terminal formats for a one-shot dotfiles rice ([OKLCH Seed Harmony](#harmony) · [SDK guide](docs/sdk.md)) |
| **Dual Dark+Light, CVD sim, 7-format import & 12-format export** | Open [Online Studio](https://fly-pluche.github.io/agent-bubbles/) and use **Dark + Light**, **Vision (CVD)**, **Import IDE / Terminal**, **Export colors**, **Mix & Diff**, **AI theme**, or press `?` | Live **Side-by-Side Dark & Light Dual-Mode Preview** with dual WCAG pills; **Live CVD Color-Vision Accessibility Simulator** (Protanopia, Deuteranopia, Tritanopia, Achromatopsia / Monochrome via CSP-safe same-document SVG `<feColorMatrix>`, working over Dual Preview); **4×3 Export Hub (12 formats)** (VS Code/Cursor/Windsurf, Zed, Tailwind v4, CSS Variables, Ghostty, Alacritty, **WezTerm**, **Kitty**, **Warp**, Base16 YAML, Codex, OpenCode); **7-format drag-and-drop Importer** (adds **Ghostty, Kitty, Alacritty** with **6 one-click samples** & **180/180 terminal round-trip symmetry**, auto WCAG AA+ upgrade); interactive **Mix & Diff**, **`?` Shortcuts**, **`.ab-pack.json` packs**, and **1-click README Badge** ([Native export](docs/native-themes.md) · [AI theme guide](docs/ai-themes.md)) |
| **Use on 12 web AI chats** | `npm run build:extension` (add `-- --target firefox` for Firefox; `package:extension` for verified zip) → load unpacked | Chrome / Edge / Firefox MV3 extension (built from source, not on browser stores) supporting **ChatGPT, Gemini**, plus experimental **Claude, DeepSeek, Perplexity, Grok, Qwen, Mistral, Poe, Kimi, Copilot & Meta AI**, with **Live Mini-Chat Preview + live WCAG pill, 12-theme Saved Custom Recipes library, active-tab host compatibility pill, full keyboard nav (`/` · `↑`/`↓` · `Enter` · `Esc`), Fine-Tune Mini-Studio & `#r=` paste/copy** using only `activeTab`/`scripting`/`storage` ([Extension guide](docs/extension.md)) |
| **Use on desktop clients & terminal CLI** | Clone repo → `npm run preview` (or `node bin/cli.mjs themes --preview catppuccin-mocha`) | Local Studio Setup Pro adds **SHA-256 Portable Setup Bundles**, **read-only `autostart-status` health**, **Saved Recipe Diff**, **Named Backup Snapshot Selector**, and **Inline Doctor Fix-Hints**; CLI adds **24-bit truecolor ANSI `themes --preview <id>`** (honoring `NO_COLOR`), **12-format `export-native`** + **`export-native <preset> --all <dir>` batch export** (12 files + `INDEX.txt`), and **7-format `import-theme`** ([Desktop setup](docs/setup.md) · [Compatibility](docs/desktop-compatibility.md) · [AI setup](#agent-setup)) |
| **Embed in modern frameworks, self-hosted chat UIs, or rice your dotfiles** | Browse the [16-entry examples catalog](examples/README.md): [HTMX / Alpine.js](examples/htmx-alpine-starter/README.md), [Dotfiles rice workflow](examples/dotfiles-rice-workflow/README.md), [`catalog.json` API consumer (Raycast / Alfred / fzf)](examples/catalog-api-consumer/README.md), [Next.js 15 App Router](examples/nextjs-app-router/README.md), [Vercel AI SDK (`useChat`)](examples/vercel-ai-sdk-starter/README.md), [React 19](examples/react-starter/README.md), [Vue 3](examples/vue-starter/README.md), [Svelte 5](examples/svelte-starter/README.md), [SolidJS](examples/solid-starter/README.md), [Astro](examples/astro-starter/README.md), [Tailwind v4](examples/tailwind-v4-starter/README.md), [Open WebUI](examples/open-webui-theme/README.md), or `<agent-bubbles-chat>` | Zero-dependency ESM, full [TypeScript types](types/index.d.ts), [JSON Schema 2020-12](schemas/recipe.schema.json), OKLCH `generateHarmonyTheme` (`agent-bubbles/harmony`), 12-format `exportNativeTheme`, 7-format `importExternalTheme`, `diffRecipes`, `validateRecipe` / `auditRecipeContrast`, static **`catalog.json` API**, pure-SVG `--mascot builtin-svg --lean` builds, and hardened core/CDP runtime (prototype-pollution guards, terminal `destroyed` lifecycle, zero leaked CDP timers, 500-mutation fuzz + 20-cycle zero-leak Chromium proof; [SDK guide](docs/sdk.md) · [Benchmarks](docs/benchmarks.md)) |

**Sharing & privacy scope.** The theme market has no sign-in, backend, or analytics—bookmarks stay local to your browser, and shared collection (`?list=…`) or 2–3 theme comparison (`?compare=…`) links carry only validated public catalog IDs. Studio & extension `#r=v1.…` share links and default `export-bundle` desktop bundles strip wallpapers and custom portraits (export `recipe.json` or pass `--include-inline-assets` to keep images) while preserving custom model names and matching rules—review before sharing; sample conversations, typed text, and simulated state never leave your device in links or share cards.

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![One engine across Antigravity, Codex Desktop and DSH Harness with three distinct themes.](docs/showcase-triptych.png)

---

### Desktop clients: try temporarily and restore in 4 steps

**1. Pick a recipe.** Online Studio lets you design, import VS Code/Zed/Base16/Tailwind/Ghostty/Kitty/Alacritty themes (7 formats), test accessibility with the live CVD color-vision simulator, blend layers, inspect visual recipe diffs, check WCAG contrast, export `.ab-pack.json` collections, share, and export themes. Click **Export recipe** to save `recipe.json`, or skip export and pick from the 30 built-in themes locally—or draft one with **Import IDE / Terminal**, **Mix & Diff**, **Surprise me**, or **AI theme**.

**Just want the colors for your IDE, terminal, or CSS stack?** Open **Export colors** in Studio (4×3 Export Hub) or run `node bin/cli.mjs export-native` (pass `--all <dir>` to batch-export all 12 files + an `INDEX.txt` guide) to copy or download **12 WCAG-verified formats**: **VS Code / Cursor / Windsurf**, **Zed Editor**, **Tailwind CSS v4**, **CSS Variables**, **Ghostty**, **Alacritty**, **WezTerm**, **Kitty**, **Warp**, **Base16 YAML**, **Codex Desktop**, and **OpenCode**. Native color exports do not include bubble shapes, particles, or companions—see the [native theme & token export guide](docs/native-themes.md). For full effects, continue below.

**2. Open local Studio.** Requires Git and **Node.js 22.13+**—no `npm install` needed.

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

Open the loopback URL printed in your terminal (default port `4173`; pass `npm run preview -- --port 0` for a free port). Select your client, import or pick a theme, and click **Save theme**.

**3. Apply temporarily, migrate bundles, pick snapshots & diagnose inline.** In local Studio, click **Use on desktop**. The Local Studio Setup Pro dialog detects installed desktop clients, previews a **Saved Recipe Diff** comparing your active draft against the saved desktop recipe, lets you pick any SHA-256 verified snapshot in the **Named Backup Snapshot Selector** (`Create backup` / `Restore snapshot`), exports/imports **SHA-256 Portable Setup Bundles** (with dry-run per-host diff preview + automatic backup), and runs **Diagnose** (`GET /api/doctor-hints`) for inline OS-specific fix hints plus a read-only **autostart health badge**. With a debug window open, click **Apply temporarily** and inspect the window receipt; click **Remove temporary theme** to undo. All three macOS apps and Antigravity on Windows also support **Launch & apply** from default locations (save work and quit first if already running without debugging). This leaves login services untouched. [Desktop & CLI guide](docs/setup.md)

Or run directly from another terminal:

```sh
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs autostart-status --target antigravity
node bin/cli.mjs setup --target codex --backup
node bin/cli.mjs launch --target codex
```

Replace `codex` with `antigravity` or `dsh` for another app. Starting Codex or DSH on Windows/Linux requires `--app-path <executable>`. If 0 windows update, open a chat view and verify your target and port.

**4. Restore the original appearance.** Stop any running `watch` process first, then run `node bin/cli.mjs clean-inject --target codex`. Temporary themes attach strictly over loopback CDP and never modify app bundles. Quit and reopen the app normally to close the debug port. Plugin installs and login services have [separate removal commands](#desktop).

---

<a id="browser-extension" name="browser-extension"></a>

### 🧩 Cross-Browser Extension (Chrome / Edge / Firefox MV3 · Experimental)

Build the zero-dependency Manifest V3 extension from source (not listed on browser stores) to try all **30 local themes**, paste Studio `#r=` share links, or import your own `recipe.json` across **12 AI web chat hosts**:

- **Primary hosts**: **ChatGPT** (`chatgpt.com`), **Gemini** (`gemini.google.com`)
- **Experimental hosts** (verified offline against synthetic HTML fixtures): **Claude** (`claude.ai`), **DeepSeek** (`chat.deepseek.com`), **Perplexity** (`www.perplexity.ai`), **Grok** (`grok.com`), **Qwen** (`chat.qwen.ai`), **Mistral** (`chat.mistral.ai`), **Poe** (`poe.com`), **Kimi** (`www.kimi.com`), **Copilot** (`copilot.microsoft.com`), **Meta AI** (`www.meta.ai`)

**Upgraded Mini-Studio Popup UX & Zero-Extra-Permissions Guarantee:**
- **Active-Tab Host Compatibility Pill**: The popup header shows the current tab's state at a glance — `ChatGPT · Ready`, `Claude · Active`, `Gemini · Open chat`, `Generic page`, or `Restricted page` — before you apply anything.
- **Live WCAG 2.1 Contrast Pill**: The Mini-Chat Preview shows a live `AAA` / `AA` / `FAIL` grade with the minimum ratio, updating with every theme, mode, and Fine-Tune change.
- **12-Theme Saved Custom Recipes Library**: Pasted `#r=` links and imported `recipe.json` files are saved to a local library (up to 12, with automatic migration of the legacy single custom slot) with inline XSS-safe **Rename**, **Copy `#r=`**, and **Delete**; the filter bar now has 7 pills (`All`, `Pinned`, `Custom`, `Dark`, `Light`, `Atmospheric`, `Minimal`).
- **Full Keyboard Navigation**: `/` focuses search, `ArrowDown` / `ArrowUp` move between themes, `Enter` applies, and `Escape` clears the search.
- **Live Mini-Chat Preview**: The hero card renders a real-time mini conversation (user bubble, assistant bubble, mini composer pill, and companion portrait) that updates live as you pick themes, switch Dark/Light, or drag Fine-Tune sliders.
- **Collapsible Fine-Tune Mini-Studio**: Click **Fine-tune** beside the Quick Mode toggle (`Auto` / `Dark` / `Light`) to dial in **Bubble Opacity (`0–100%`)**, **Glass Blur (`0–24 px`)**, **Zen Mode**, and **Hide Companion** right inside the popup—complete with an active-override badge and 1-click **Reset**.
- **`#r=` Share Link Paste/Copy & 2×2 Footer**: Alongside live search (`/`), 6 category pills (`All`, `Pinned`, `Dark`, `Light`, `Atmospheric`, `Minimal`) plus the `Custom` library pill, `★` pinned favorites, and per-site memory (`Last used on <Host>`), the 2×2 footer lets you **Import `recipe.json`**, **Paste `#r=` / JSON**, **Copy `#r=` Link** (preserving active Mode & Fine-Tune overrides), or jump to **Customize in Studio ↗**.
- **Minimal permissions**: expanding to 12 hosts still declares strictly `activeTab`, `scripting`, and `storage` only—**no** `host_permissions`, **no** `<all_urls>`, **no** background service worker, **no** network calls (`connect-src 'none'`). Themes apply and clear transiently only on explicit click.

```sh
# Chrome / Edge (emits dist-extension/)
npm run build:extension
npm run package:extension                      # Optional: deterministic CRC-verified dist/agent-bubbles-extension.zip

# Firefox MV3 (emits dist-extension-firefox/ with gecko browser_specific_settings)
npm run build:extension -- --target firefox
npm run package:extension -- --target firefox  # Optional: dist/agent-bubbles-extension-firefox.zip
```

- **Chrome / Edge**: open `chrome://extensions` or `edge://extensions` → enable **Developer mode** → **Load unpacked** → select `dist-extension/`.
- **Firefox (121+)**: open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `dist-extension-firefox/manifest.json`.

See the full [browser extension guide](docs/extension.md).

> Automated tests run against synthetic chat fixtures; temporary apply/remove was also verified on DSH Desktop 0.15.0 for macOS. Upstream app or site updates can affect adapters; see [compatibility checks](docs/desktop-compatibility.md).

---

<a id="ai-theme-designer" name="ai-theme-designer"></a>

### ✨ Studio Powerhouse: OKLCH Seed Harmony, Dual Dark+Light, CVD Simulator, 7-Format Importer, 12-Format Export Hub & AI Designer

- **OKLCH Seed Color Harmony Lab**: Open it from the toolbar (`#open-harmony-lab`) or search `⌘K` for **"Seed Color Harmony Lab"**. Pick a seed with the color picker or HEX field (live OKLCH readout), start from **8 brand seeds** or **Random Seed**, choose one of **6 vibes** and **AA / AAA**, then compare **all 6 harmony rules side by side in a live 3×2 grid** (each card shows dark + light swatch tracks with live ratios). **Apply to Studio** joins the Undo stack; **Copy `#r=` Link** and **Download JSON** share the result.
- **Enterprise High-Contrast & Keyboard Accessibility**: Studio, the Market, and every dialog support `@media (forced-colors: active)` (only swatches opt out via `forced-color-adjust: none`), `@media (prefers-contrast: more)`, and `@media (prefers-reduced-motion: reduce)`, with visible keyboard focus rings; `<agent-bubbles-chat>` renders its Shadow DOM as a `role="region"` landmark with a customizable `aria-label`.
- **Live Side-by-Side Dark & Light Dual-Mode Preview (`Dark + Light`)**: Click **Dark + Light** in Studio's preview bar (or trigger via `⌘K`) to render both Dark and Light modes simultaneously with synced typing, samples, model/status, Zen mode, and independent live **WCAG 2.1 contrast pills** on both panes—mounting zero companion DOM when toggled off.
- **Live CVD Color-Vision Accessibility Simulator (`#vision-mode`)**: Simulate **Protanopia** (no red / L-cone), **Deuteranopia** (no green / M-cone), **Tritanopia** (no blue / S-cone), and **Achromatopsia / Monochrome** (Rec.709 luminance grayscale) directly inside Studio using Machado et al. (2009) linear-sRGB matrices rendered via **same-document SVG `<feColorMatrix>` filters** (zero `innerHTML`, strict CSP compliant). Works seamlessly over both single preview and **Dual Dark + Light Preview**, displays a live User-vs-Assistant separation & ΔE badge (`#vision-pill`), integrates with `⌘K` and `?`, and never mutates your recipe or exports.
- **7-Format IDE & Terminal Theme Importer (`Import IDE / Terminal`)**: Drag-and-drop or paste **VS Code / Cursor JSONC**, **Zed v0.2.0**, **Base16/Base24 YAML/JSON**, **CSS `:root` / Tailwind CSS v4 `@theme`**, **Ghostty**, **Kitty**, or **Alacritty TOML** directly in Studio (with **6 one-click sample themes** and **180/180 terminal round-trip symmetry** across all 30 themes × 3 terminal formats × Dark/Light) to synthesize a WCAG AA+ upgraded `ThemeRecipe v2` in 1 second with live swatch/contrast preview and single-step undo (also via `agent-bubbles import-theme` CLI and `agent-bubbles/import-theme` SDK).
- **12-Format 4×3 Export Hub (`Export Colors`)**: Responsive 4×3 tabbed hub covering **VS Code / Cursor / Windsurf**, **Zed Editor**, **Tailwind CSS v4**, **CSS Variables**, **Ghostty**, **Alacritty**, **WezTerm**, **Kitty**, **Warp**, **Base16 YAML**, **Codex Desktop**, and **OpenCode** (all 12 synced with `⌘K` and `?` shortcuts) with dark/light toggle, live swatch bar, code preview, **Copy colors**, and **Download file** (plus `export-native <preset> --all <dir>` batch CLI export; see [native theme guide](docs/native-themes.md)).
- **Universal `⌘K` Command Palette & `?` Keyboard Shortcuts Modal**: Jump to any of the 30 themes, Dual Dark+Light Preview, CVD Vision Simulation modes, Theme Mixer, 7-format importer, or all 12 native exports with `⌘K` / `Ctrl+K` across Studio, Market, and Try pages; press **`?`** anywhere outside text inputs in Studio to open the full Keyboard Shortcuts cheat sheet.
- **Interactive Theme Mixer (Blend A + B) & Visual Recipe Diff (`Mix & Diff`)**:
  - **Theme Blender**: Choose any two themes from the 30-theme catalog (or your current draft) and mix layers independently (`surface`, `backdrop`, `typingFx`, `ornaments`, `mascot`) with Swap A ↔ B, 50/50 Split, live blended preview, and live WCAG contrast badge—applied as a single undoable step.
  - **Visual Recipe Diff**: Compare your draft against its base preset or any catalog theme with layer filters, selective per-layer **Revert Layer**, and 1-click **Copy Markdown Diff**.
- **Portable `.ab-pack.json` My Themes & 1-Click GitHub README Badge**:
  - Batch **Export pack** / **Import pack** your saved **My Themes** collection as a validated, deduplicated **`.ab-pack.json`** file (up to 50 themes, ≤ 512 KiB).
  - Open the **README Badge** tab in the share panel to copy a Shields.io Markdown badge linking straight to a live Online Studio preview of your theme.
- **Live WCAG 2.1 Contrast Guard, Harmonious Remix & 5-Aspect Share Cards**: Live `AAA` / `AA` / `FAIL` badge + undoable **Fix contrast**; color-harmonized **Surprise me** remixing; local Canvas Share Cards in `1.91:1`, `16:9`, `4:3`, `1:1`, and `4:5` with **Copy PNG** and **Download PNG**.
- **Quick Edit, Transparency Reference & AI Theme Designer**: Edit user bubbles, assistant replies, and the composer independently with undo (`↶` / `Ctrl/Cmd+Z`); **AI theme** builds a local allowlisted prompt for any external AI (with preview diff before apply) or optional on-device `window.LanguageModel` when already available—zero cloud calls, no API keys, and zero chat history sent ([AI theme guide](docs/ai-themes.md)).

![Agent Bubbles Customizer Studio showcasing Tokyo Rain in live Side-by-Side Dark & Light Dual-Mode Preview with live WCAG contrast pills (AAA 9.1:1 / AA 4.8:1), alongside ⌘K Command Palette, ? shortcuts, Mix & Diff, Import IDE / Terminal, Export Colors, and Surprise me.](docs/hero-studio.png)

---

<a id="harmony" name="harmony"></a>

### 🎨 OKLCH Seed Color Harmony Engine: One HEX → a Guaranteed WCAG AA/AAA Theme

The zero-dependency `agent-bubbles/harmony` module derives hues in the perceptual OKLCH color space and turns any seed color into a ready-to-use dark + light recipe: **6 harmony rules** (`analogous` / `complementary` / `triadic` / `split-complementary` / `monochrome` / `tetradic`) × **6 aesthetic vibes** (`midnight` / `glass` / `nordic` / `pastel` / `editorial` / `cyber`), with **WCAG 2.1 AA (4.5:1)** or **AAA (7.0:1)** guaranteed in both modes across all 4 built-in personas. Every output passes `validateRecipe` in strict mode.

```sh
# Dual-mode truecolor ANSI preview (honors NO_COLOR / --no-color)
npx agent-bubbles generate-theme --seed "#7c3aed" --harmony triadic --vibe glass --contrast AAA --preview

# Write the recipe JSON
npx agent-bubbles generate-theme "#0ea5e9" --harmony analogous --vibe nordic --out ocean.json

# One-shot dotfiles rice: all 12 editor/terminal formats + INDEX.txt
npx agent-bubbles generate-theme --seed "#f97316" --harmony split-complementary --vibe cyber --export-all ./my-rice
```

```js
import { generateHarmonyTheme, generateHarmonyVariants } from 'agent-bubbles/harmony';

const { recipe, contrast } = generateHarmonyTheme({ seed: '#7c3aed', harmony: 'triadic', vibe: 'glass', contrastTarget: 'AAA' });
console.log(contrast.dark.grade, contrast.light.grade); // 'AAA' 'AAA'
const allSix = generateHarmonyVariants('#7c3aed', { contrastTarget: 'AA' }); // one result per harmony rule
```

Studio's **Seed Color Harmony Lab** is the visual front end for the same engine; see the [SDK guide](docs/sdk.md) for the full API.

---

<a id="agent-setup" name="agent-setup"></a>

### 🤖 Install with an AI Agent

Give this prompt to an agent with access to your computer:

```text
Use an existing checkout of https://github.com/Fly-Pluche/agent-bubbles.git or clone it locally.
Check for Node.js 22.13+ and identify my desktop app (antigravity, codex or dsh).
From the checkout, run node bin/cli.mjs doctor --target <host> --fix-hint.
If available, use node bin/cli.mjs setup --target <host> --backup to back up and apply a theme.
If I need to quit a running app, remind me to save my work. Do not force quit it or enable autostart.
Run npm run preview -- --port 0 and give me the local URL, actual update result and removal command.
```

---

<a id="recipes" name="recipes"></a>

## 🎨 30-Theme Catalog, 10 Developer Classics & Signature FX

**7 built-in presets** + **23 curated JSON recipes** = **30 unified catalog themes** (**10 Developer Classics** + **20 original/flagship themes**) where every visual layer (`surface`, `backdrop`, `typingFx`, `ornaments`, `mascot`, `policy`) toggles and mixes independently:

- **11 Typing FX & 5 Ambient Backdrops**: Features the new **`ink-ripple`** typing FX and **`fireflies`** ambient backdrop alongside **`aurora-ribbon`**, **`matrix-glyph`**, and polar **`aurora`**.
- **Live 3-Theme Compare Arena in Market**: Pin **2–3 themes** inside the [Theme Market](https://fly-pluche.github.io/agent-bubbles/market/) to launch a live side-by-side comparison arena with **mirrored typing across every composer**, synchronized Dark/Light switching, live WCAG contrast pills, and shareable `?compare=` URLs ([Market guide](docs/market.md)).
- **Try Page Pro Showcase (All 30 Themes)**: On any live theme page (`/themes/<slug>/`), hot-swap all 11 typing effects from the **live Typing FX quick-switcher (`#try-fx`)**, inspect the **live WCAG 2.1 contrast badge (`#try-wcag`)**, click **Quick Use** for 1-click copyable **CLI / Web Component / Browser Extension (`#r=`)** snippets, browse all 30 themes with **`[` / `]`** or **`j` / `k`**, and toggle the **Before / After split curtain**.

![Built-in presets showing light and dark materials, frost, sakura petals, a cyber HUD, pixel frames and paper journal.](docs/presets-showcase.png)

![Modular recipe gallery showing frosted glass opacity, caret sakura burst, and minimal pill composer.](docs/recipe-gallery.png)

### 🌟 Developer Classics Collection (10 Themes · Bespoke SVG Covers & WCAG AA/AAA)

| Theme (Live Preview) | Recipe JSON | Highlights |
| --- | --- | --- |
| [Catppuccin Mocha](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/) | [JSON](examples/recipes/catppuccin-mocha.json) | Soothing pastel mauve & sapphire on velvety Mocha espresso with quiet starlight and caret sparkles. |
| [Tokyo Night Storm](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-night-storm/) | [JSON](examples/recipes/tokyo-night-storm.json) | Deep indigo surfaces, crisp cyan-blue glow rims, gentle night rain streaks, and caret neon pulse. |
| [Rosé Pine Moon](https://fly-pluche.github.io/agent-bubbles/themes/rose-pine-moon/) | [JSON](examples/recipes/rose-pine-moon.json) | Muted iris, rose, and warm gold twilight over soft starlight and golden caret sparkles. |
| [Nord Aurora](https://fly-pluche.github.io/agent-bubbles/themes/nord-aurora/) | [JSON](examples/recipes/nord-aurora.json) | Arctic frost polar slate & aurora teal-blue paired with gentle snowfall and frost-melt keystrokes. |
| [Gruvbox Warm](https://fly-pluche.github.io/agent-bubbles/themes/gruvbox-warm/) | [JSON](examples/recipes/gruvbox-warm.json) | Retro warm amber & terracotta on tactile cream paper / dark espresso over a subtle dot grid. |
| [Dracula Prism](https://fly-pluche.github.io/agent-bubbles/themes/dracula-prism/) | [JSON](examples/recipes/dracula-prism.json) | Iconic Dracula orchid, purple, and cyan glass with specular refraction and prism keystrokes. |
| [One Dark Pro](https://fly-pluche.github.io/agent-bubbles/themes/one-dark-pro/) | [JSON](examples/recipes/one-dark-pro.json) | Atom & VS Code's cool obsidian slate with sky-blue highlights, quiet dot-grid backdrop, and `aurora-ribbon` caret trails. |
| [Solarized Dusk](https://fly-pluche.github.io/agent-bubbles/themes/solarized-dusk/) | [JSON](examples/recipes/solarized-dusk.json) | Calibrated Solarized deep petrol slate dark & warm parchment light with teal-cyan accents, aurora dusk, and caret ribbons. |
| [Monokai Pro](https://fly-pluche.github.io/agent-bubbles/themes/monokai-pro/) | [JSON](examples/recipes/monokai-pro.json) | Warm studio charcoal lit by golden yellow, coral, and mint accents, glow rims, and `matrix-glyph` keystrokes. |
| [Everforest Moss](https://fly-pluche.github.io/agent-bubbles/themes/everforest-moss/) | [JSON](examples/recipes/everforest-moss.json) | Eye-comfort soft forest green & warm sage surfaces with aurora canopy light, drifting fireflies, and caret sparkles. |

### ✨ Atmospheric Scenes & Flagship Host Recipes (13 Themes + 7 Built-in Presets)

| Recipe (Live Preview) | Recipe JSON | Highlights |
| --- | --- | --- |
| [Deep Space](https://fly-pluche.github.io/agent-bubbles/themes/starship/) | [JSON](examples/recipes/starship.json) | A starship in orbit with blue sparks at the caret. |
| [Whale Fall](https://fly-pluche.github.io/agent-bubbles/themes/whale-fall/) | [JSON](examples/recipes/whale-fall.json) | A whale in shafts of light and bubbles that rise as you type. |
| [Tokyo Rain](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-rain/) | [JSON](examples/recipes/tokyo-rain.json) | Neon edges light up as rain falls over the skyline. |
| [Kyoto Autumn](https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/) | [JSON](examples/recipes/kyoto-autumn.json) | A torii gate at sunset, warm paper and swirling maple leaves. |
| [Firefly Forest](https://fly-pluche.github.io/agent-bubbles/themes/firefly-forest/) | [JSON](examples/recipes/firefly-forest.json) | A moonlit forest with fireflies and golden typing sparks. |
| [Liquid Glass](https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/) | [JSON](examples/recipes/liquid-glass.json) | Translucent surfaces and prismatic glints around the cursor. |
| [Obsidian Starlight Cyber](https://fly-pluche.github.io/agent-bubbles/themes/starlight/) | [JSON](examples/recipes/obsidian-starlight-cyber.json) | Antigravity showcase: obsidian frosted glass, violet glow rim, HUD reticles, starlight & 1.25× pop-out chibi. |
| [Night Sakura Velvet](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | [JSON](examples/recipes/night-sakura-velvet.json) | Codex showcase: smoked plum velvet, theme-tinted code blocks, falling petals, cherry twig & rose focus glow. |
| [Arctic Frost Whale](https://fly-pluche.github.io/agent-bubbles/themes/frost/) | [JSON](examples/recipes/arctic-frost-whale.json) | DSH showcase: frosted crystal glass, seamless corner frost, organic snow drift, snowfall & cute whale tail. |
| [Cyber Frosted Snow](https://fly-pluche.github.io/agent-bubbles/themes/cyber-frosted-snow/) | [JSON](examples/recipes/cyber-frosted-snow.json) | 65% opacity + 12 px blur Cyber Neon mixed with snowfall, sparkles & persona tail. |
| [Sakura Glass Caret](https://fly-pluche.github.io/agent-bubbles/themes/sakura-glass-caret/) | [JSON](examples/recipes/sakura-glass-caret.json) | Light translucent Sakura Breeze with falling petals & caret blossom bursts. |
| [Minimal Focus Composer](https://fly-pluche.github.io/agent-bubbles/themes/focus/) | [JSON](examples/recipes/minimal-focus-composer.json) | Clean iMessage bubbles, glowing 32 px pill composer & single fixed Claude companion. |
| [Retro Arcade Pop](https://fly-pluche.github.io/agent-bubbles/themes/retro-arcade-pop/) | [JSON](examples/recipes/retro-arcade-pop.json) | Pixel Retro with starlight, pixel-pop keystrokes & custom `qwen` / `grok` model rules. |

---

## 🐾 Per-Model Companions

Built-in routing automatically detects **Gemini, Claude, ChatGPT, and DeepSeek** (plus **Qwen, Grok, Kimi**, or custom keyword/regex rules in Studio) and reacts live to `idle`, `thinking`, `done`, and `error` states.

![Per-model chibi companions for Gemini, Claude, ChatGPT and DeepSeek with live status expressions.](docs/personas.png)

Switch to **100% original MIT vector SVGs** (`--mascot builtin-svg --lean`, zero WebP assets emitted) or supply your own PNG / WebP / GIF pack ([custom-character-pack.json](examples/custom-character-pack.json)).

---

<a id="desktop" name="desktop"></a>

## 🖥️ Desktop & CLI Power Tools

### Cross-Platform Install: npx / Nix / Homebrew / Scoop

Zero runtime dependencies; Node.js 22.13+ is all you need. The repository ships a [Nix Flake](https://github.com/Fly-Pluche/agent-bubbles/blob/main/flake.nix), a [Homebrew Formula](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/homebrew/agent-bubbles.rb), and a [Scoop Manifest](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/scoop/agent-bubbles.json) (see the [packaging guide](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/README.md)):

```sh
npx agent-bubbles doctor                               # any platform, no install
nix run github:Fly-Pluche/agent-bubbles -- doctor      # NixOS / nix-darwin / Linux / macOS
brew install --HEAD ./packaging/homebrew/agent-bubbles.rb   # macOS / Linuxbrew (from a repo checkout)
scoop install .\packaging\scoop\agent-bubbles.json          # Windows (from a repo checkout)
```

### Desktop Management, Portable SHA-256 Bundles, Autostart Health & Backup/Restore

Use `doctor --fix-hint` to inspect installed apps, debug connections, and print OS-specific copy-pasteable fix commands; `autostart-status` for cross-platform read-only login watcher health checks; `export-bundle` / `import-bundle` to migrate multi-host desktop recipes across machines via SHA-256 verified bundles (with `--dry-run` diffs and automatic backups); `setup --backup` to auto-detect, snapshot, and apply in one step; `launch` to start or reuse desktop clients; and `watch` to recover across reloads and new windows.

```sh
node bin/cli.mjs info
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs autostart-status --target antigravity
node bin/cli.mjs setup --backup
node bin/cli.mjs export-bundle --out my-desktop.ab-bundle.json
node bin/cli.mjs import-bundle my-desktop.ab-bundle.json --dry-run
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
node bin/cli.mjs backup
node bin/cli.mjs restore
```

### Truecolor Terminal Preview, OKLCH Seed Harmony, 7-Format Importer, Diff, 12-Format Batch Export & Benchmarks CLI

```sh
# One-command apply for any of the 30 catalog themes, local recipe JSON, or #r= share tokens (--mode / --typing-fx / --dry-run / --json)
node bin/cli.mjs apply catppuccin-mocha --dry-run
node bin/cli.mjs apply tokyo-night-storm --mode light --typing-fx aurora-ribbon
node bin/cli.mjs --version

# Browse all 7 built-in presets and 23 example recipes with live WCAG grades
node bin/cli.mjs themes

# 24-bit truecolor ANSI swatch & chat-bubble preview right in your terminal (honors NO_COLOR / --no-color)
node bin/cli.mjs themes --preview catppuccin-mocha
node bin/cli.mjs themes --preview tokyo-rain --mode light --no-color

# 7-format external theme importer: VS Code/Cursor JSONC, Zed, Base16, CSS/Tailwind, Ghostty, Kitty, Alacritty -> WCAG AA+ recipe
node bin/cli.mjs import-theme tokyo-night.color-theme.jsonc --out my-tokyo.json
node bin/cli.mjs import-theme catppuccin-mocha.ghostty --out mocha-from-ghostty.json
node bin/cli.mjs import-theme nord-frost.kitty.conf --format kitty --out nord-from-kitty.json

# Generate a WCAG AA/AAA dual-mode recipe from one seed color (6 harmony rules x 6 vibes); add --preview / --out / --export-all
node bin/cli.mjs generate-theme --seed "#7c3aed" --harmony triadic --vibe glass --contrast AAA --preview
node bin/cli.mjs generate-theme --seed "#22c55e" --harmony monochrome --vibe editorial --export-all ./forest-rice

# Diff any two recipes, built-in presets, or catalog themes layer-by-layer (--markdown / --json / --exit-code)
node bin/cli.mjs diff catppuccin-mocha one-dark-pro
node bin/cli.mjs diff base.json custom.json --markdown --exit-code

# Strict schema + contrast validation for one recipe or the whole directory (CI gate)
node bin/cli.mjs validate --all --strict
node bin/cli.mjs validate examples/recipes/one-dark-pro.json --strict

# WCAG 2.1 contrast audit; --fix computes readable adjustments without mutating input
node bin/cli.mjs audit examples/recipes/everforest-moss.json --mode both
node bin/cli.mjs audit my-theme.json --fix --out my-theme.fixed.json

# Scaffold a schema-linked community recipe JSON ready for PRs
node bin/cli.mjs init-theme midnight-teal --from cyber-neon --author "YourName"

# Export standalone compiled CSS (add --mascot builtin-svg --lean for pure-SVG zero-WebP output)
node bin/cli.mjs export-css --recipe examples/recipes/nord-aurora.json --mascot builtin-svg --lean --out nord.css

# Export static colors & tokens across all 12 IDE/terminal/CSS formats (codex | opencode | vscode | zed | css-vars | tailwind | base16 | ghostty | alacritty | wezterm | kitty | warp)
node bin/cli.mjs export-native --format vscode --mode dark --recipe examples/recipes/tokyo-night-storm.json
node bin/cli.mjs export-native --format wezterm --mode dark --recipe examples/recipes/starship.json --out starship.wezterm.toml
node bin/cli.mjs export-native --format kitty --mode dark --recipe examples/recipes/whale-fall.json --out whale-fall.kitty.conf
node bin/cli.mjs export-native --format warp --mode dark --recipe examples/recipes/tokyo-rain.json --out tokyo-rain.warp.yaml

# Batch-export all 12 ecosystem formats + an INDEX.txt install guide into one folder
node bin/cli.mjs export-native catppuccin-mocha --all ./catppuccin-bundle --mode dark

# Run the zero-dependency performance & bundle benchmark suite (source checkout; or `npm run bench`)
node bin/cli.mjs bench
```

**Optional Antigravity login service.** `install-autostart` registers a background watcher to restore your saved Studio recipe across launches, updates, and macOS reboots (preview with `--dry-run --json`, inspect read-only with `autostart-status`; uninstalling preserves recipes):

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs autostart-status --target antigravity
node bin/cli.mjs uninstall-autostart
```

Run the same behavior in the foreground via `node bin/cli.mjs watch --auto-relaunch --defer-codex-theme`. Press Ctrl+C to stop (add `--clean-on-stop` to remove the temporary theme on exit).

**One-shot apply and cleanup.** `inject` / `clean-inject` target the active debugging session; Antigravity users can also install or uninstall persistently via `antigravity-codex-theme`:

```sh
node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
node bin/cli.mjs clean-inject --target dsh --port 9224

node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
node bin/cli.mjs uninstall-codex-theme
```

---

<details>
<summary>⚙️ Developer Ecosystem & SDK: 16 Official Starters (Next.js 15 / Vercel AI SDK / React 19 / Vue 3 / Svelte 5 / SolidJS / Astro / Tailwind v4 / HTMX / Open WebUI / Dotfiles / catalog API), <code>&lt;agent-bubbles-chat&gt;</code>, <code>generateHarmonyTheme</code>, <code>importExternalTheme</code> &amp; Self-Hosting</summary>

### 16 Official Examples, Modern Framework Starters & Self-Hosted Chat UI Generator

Browse the full index at [examples/README.md](examples/README.md) (all zero runtime dependencies, zero CDN, browser-safe):

- **Next.js 15 App Router + TypeScript Starter**: [examples/nextjs-app-router/](examples/nextjs-app-router/README.md) — strictly typed `'use client'` `AgentBubblesProvider.tsx` (`useAgentBubblesContext` + live WCAG `onContrast` callback) and Server Component `page.tsx`.
- **Vercel AI SDK (`useChat`) Starter**: [examples/vercel-ai-sdk-starter/](examples/vercel-ai-sdk-starter/README.md) — `aiSdkBridge.mjs` streaming status bridge (`submitted` → `streaming` → `ready` / `error`), model persona routing (`inferModelPersona`), `ChatDemo.jsx`, and zero-CDN interactive simulator.
- **React 18 / 19 + Vite Starter**: [examples/react-starter/](examples/react-starter/README.md) — SSR-safe `useAgentBubbles` hook, `<AgentBubblesChat>` wrapper, live recipe diffing, and zero-CDN demo.
- **Vue 3 / Nuxt 3–4 Starter**: [examples/vue-starter/](examples/vue-starter/README.md) — reactive Composition API `useAgentBubbles` composable and `<AgentBubblesChat.vue>` SFC.
- **Svelte 5 / SvelteKit Starter**: [examples/svelte-starter/](examples/svelte-starter/README.md) — browser-safe `use:agentBubbles` action (with `onChange` / `onContrast` callbacks) and runes-powered `<AgentBubblesChat.svelte>` wrapper.
- **SolidJS / SolidStart Starter**: [examples/solid-starter/](examples/solid-starter/README.md) — fine-grained `createAgentBubbles` primitive, `use:agentBubbles` directive factory, and leak-free `onCleanup` `<AgentBubblesChat.jsx>`.
- **Astro 4 / 5 Island Starter**: [examples/astro-starter/](examples/astro-starter/README.md) — zero-framework `<AgentBubblesChat.astro>` wrapper around `<agent-bubbles-chat>` with View Transitions & Starlight/MDX support.
- **Tailwind CSS v4 `@theme` Starter**: [examples/tailwind-v4-starter/](examples/tailwind-v4-starter/README.md) — pure-Node generator and interactive zero-CDN demo emitting semantic utilities (`bg-chat-user`, `text-chat-ink`, `backdrop-blur-chat`) from all 30 themes.
- **Open WebUI / LibreChat / LobeChat Theme Generator**: [examples/open-webui-theme/](examples/open-webui-theme/README.md) — generate pure-CSS theme stylesheets from any of the 30 themes in one command.
- **HTMX / Alpine.js Zero-Build Starter**: [examples/htmx-alpine-starter/](examples/htmx-alpine-starter/README.md) — server-rendered HTML using `<agent-bubbles-chat>` with no bundler step.
- **Dotfiles Rice Workflow**: [examples/dotfiles-rice-workflow/](examples/dotfiles-rice-workflow/README.md) — `sync-rice.mjs` turns one OKLCH seed color into a WCAG AA recipe, a `SUMMARY.md`, and all 12 native configs.
- **`catalog.json` API Consumer**: [examples/catalog-api-consumer/](examples/catalog-api-consumer/README.md) — read a local or GitHub Pages `catalog.json` and emit theme lists for Raycast / Alfred / `fzf`.
- **Vanilla Web Embed, Web Component, 23 JSON Recipes & Host Integration**: [web-embed](examples/web-embed/README.md) · [web-component-demo](examples/web-component-demo/README.md) · [23 JSON recipes](examples/recipes/) · [codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs).

### Embed in <10 Lines of HTML: `<agent-bubbles-chat>` Web Component

Drop a zero-dependency Custom Element around any chat DOM with declarative attributes, all 10 Developer Classics + 6 flagship scenes + 7 base presets (23 synchronous built-in themes), live typing FX, and automatic WCAG contrast auditing (see [component demo](examples/web-component-demo/index.html) and [SDK guide](docs/sdk.md)):

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="one-dark-pro" mode="dark" typing-fx="ink-ripple" mascot="builtin-svg">
  <div data-ab-role="user">Style this AI chat in pure HTML!</div>
  <article data-ab-role="assistant">Zero framework glue, reactive attributes, built-in contrast audit.</article>
  <form data-ab-role="composer"><textarea placeholder="Type to try ink-ripple FX…"></textarea></form>
</agent-bubbles-chat>
```

### Programmatic Engine, Theme Importer, Validation, Contrast & Diff APIs (Zero-Dep ESM + TypeScript)

Full TypeScript declarations ship at [types/index.d.ts](types/index.d.ts) and JSON Schema Draft 2020-12 at [schemas/recipe.schema.json](schemas/recipe.schema.json) (also see the [web embed demo](examples/web-embed/index.html)):

```js
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles/engine';
import { importExternalTheme } from 'agent-bubbles/import-theme';
import { validateRecipe } from 'agent-bubbles/validate';
import { auditRecipeContrast } from 'agent-bubbles/contrast';
import { diffRecipes, formatRecipeDiffText } from 'agent-bubbles/diff';
import { generateHarmonyTheme } from 'agent-bubbles/harmony';

const recipe = {
  schemaVersion: 2,
  basePreset: 'cyber-neon',
  surface: { opacity: 0.82, blur: 14 },
  backdrop: { ambient: 'fireflies', effect: 'starlight', intensity: 0.45 },
  typingFx: { effect: 'ink-ripple', anchor: 'caret' },
};
const check = validateRecipe(recipe, { strict: true });
const report = auditRecipeContrast(check.normalized); // { ok, grade, minRatio, checks, suggestions }
const diff = diffRecipes({ basePreset: 'cyber-neon' }, check.normalized);
console.log(formatRecipeDiffText(diff, { format: 'markdown' }));

// Parse 7 external formats (VS Code / Zed / Base16 / Tailwind / Ghostty / Kitty / Alacritty) with automatic WCAG AA+ upgrade
const imported = importExternalTheme('@theme { --color-chat-canvas: #0f1722; --color-chat-accent: #34d399; }');

// Or synthesize a dual-mode WCAG AAA recipe from a single seed color
const { recipe: seeded } = generateHarmonyTheme({ seed: '#7c3aed', harmony: 'triadic', vibe: 'glass', contrastTarget: 'AAA' });

const chat = createBubbleEngine(document.querySelector('#chat'), { recipe: check.normalized }).mount();
chat.setZen(true); // Or press Alt+Shift+Z outside an editor
```

`agent-bubbles/share` exports `encodeShareRecipe` and `decodeShareRecipe` for Studio/extension-compatible stateless links (with prototype-pollution and structure-depth defenses); `agent-bubbles/native-theme` exports `exportNativeTheme` across all **12 formats** (`codex`, `opencode`, `vscode`, `zed`, `css-vars`, `tailwind`, `base16`, `ghostty`, `alacritty`, `wezterm`, `kitty`, `warp`); `agent-bubbles/adapters/export-bundle` and `agent-bubbles/adapters/autostart` expose portable SHA-256 desktop bundles and read-only autostart health checks.

### Pure-SVG Builds, Custom Character Packs & Exports

```sh
node bin/cli.mjs list
node bin/cli.mjs build --recipe examples/recipes/catppuccin-mocha.json --mascot builtin-svg --lean --out dist-svg
node bin/cli.mjs export-native --format zed --mode dark --recipe examples/recipes/everforest-moss.json --out everforest.zed.json
node bin/cli.mjs export-native catppuccin-mocha --all ./catppuccin-all --mode dark
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
```

See [examples/custom-character-pack.json](examples/custom-character-pack.json) for custom PNG/WebP/GIF/SVG avatar packs.

### Self-Host Studio, Static `catalog.json` API & PWA

Run `npm run build:studio` from a source checkout to emit the static site in `dist-studio/` (a GitHub Pages workflow lives at `.github/workflows/pages.yml`), automatically generating:
- **`catalog.json`** (`schemaVersion: 1`, endpoint `<shareBase>/catalog.json`): all 30 themes with dark/light swatches, WCAG 2.1 contrast scores, `#r=` share hashes, CLI & Web Component snippets, and normalized `recipes/<slug>.json` endpoints;
- **SEO & PWA assets**: 32-URL `sitemap.xml`, `robots.txt`, installable PWA `manifest.webmanifest`, `icon.svg`, and `<link rel="canonical">` + `<meta name="theme-color">` across every page.

To point copied share links and canonical metadata at your own deployment, set `AGENT_BUBBLES_SHARE_BASE=https://example.com/subdir/` (an absolute HTTP(S) root URL without credentials, query, or fragment) before previewing or building. See the [SDK guide](docs/sdk.md) and [Architecture](docs/architecture.md).

### Programmatic Host & CDP APIs
- Antigravity `codex-theme` integration example: [examples/codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs) (`agent-bubbles/adapters/codex-theme`).
- Multi-host CDP controller: `import { injectIntoHost, injectIntoCodex, injectIntoDsh, injectIntoAntigravity } from 'agent-bubbles/adapters/cdp'`.
- Machine-readable compatibility manifest: [theme-pack.json](theme-pack.json).

### Local Verification, Benchmarks & Security Gates

```sh
npm run check
npm run validate:recipes
npm run bench
npm test
```

See [Performance Benchmarks & Security / Accessibility Conformance](docs/benchmarks.md) for real measured latency, pure-SVG bundle savings, the 7 automated security/a11y gates, and the 500-mutation fuzz + 20-cycle zero-leak Chromium stress proof.

</details>

---

## 📚 Engineering Docs & Open-Source Governance

- [Architecture](docs/architecture.md) · [Developer SDK Guide](docs/sdk.md) · [Benchmarks & Conformance](docs/benchmarks.md)
- [Desktop Setup & CLI](docs/setup.md) · [Native Theme: 12-Format Export & 7-Format Import](docs/native-themes.md) · [Cross-Browser Extension (MV3)](docs/extension.md)
- [Theme Market Guide](docs/market.md) · [AI Theme Designer](docs/ai-themes.md) · [Desktop Compatibility](docs/desktop-compatibility.md)
- [Contributing](CONTRIBUTING.md) · [Security Policy](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

<a id="credits" name="credits"></a>

## Credits & License

- **Source code & original SVG portraits** ([chibi-svg.mjs](src/personas/chibi-svg.mjs)): [MIT License](LICENSE).
- **Default `builtin-chibi` WebP pack** (`assets/chibi/`): credited to [AI Gijinka Gallery](https://genderswapai.com/zh-CN/ai-gijinka) (ZipZipPipe / CrossPet style). The project has no separate redistribution license on file for these images; see [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md). Pass `--mascot builtin-svg --lean` for pure-SVG zero-WebP MIT builds, or supply your own character pack.

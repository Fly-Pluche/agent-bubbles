<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>Zero-dependency, modular AI chat theme engine. One portable JSON recipe across web chats, browser extensions, and desktop AI clients.</strong></p>

<h2><a href="https://fly-pluche.github.io/agent-bubbles/market/">Try 26 live themes — no install →</a></h2>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/">Developer Classics (6)</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starship/?compare=1">Night voyage</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/?compare=1">Light &amp; nature</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">Night Sakura</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/">Open Studio</a> ·
  <a href="README.md">简体中文</a>
</p>

<p>
  <a href="#quick-start">Quickstart</a> ·
  <a href="#browser-extension">Browser extension</a> ·
  <a href="#ai-theme-designer">Studio &amp; AI theme</a> ·
  <a href="#recipes">26 themes</a> ·
  <a href="#desktop">Desktop &amp; CLI</a> ·
  <a href="docs/sdk.md">Web SDK</a> ·
  <a href="CONTRIBUTING.md">Submit a theme</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Themes&message=26%20Live&color=8B5CF6&labelColor=363636" alt="26 Live Themes">
  <img src="https://img.shields.io/static/v1?label=Web%20Chats&message=7%20Sites%20MV3&color=0EA5E9&labelColor=363636" alt="7 Web Chat Sites MV3">
  <img src="https://img.shields.io/static/v1?label=Desktop&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="57%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/market/"><img src="docs/theme-market.en.png" width="475" alt="Agent Bubbles 26-theme market highlighting the 6 Developer Classics with bespoke SVG covers and Command Palette"></a><br>
      <sub><strong>26-theme market · featuring 6 Developer Classics</strong><br>Universal <code>⌘K</code> palette, bespoke SVG covers, Before/After split curtain &amp; collection sharing · <a href="https://fly-pluche.github.io/agent-bubbles/market/">Open market</a> · <a href="docs/market.md">Guide</a></sub>
    </td>
    <td width="43%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.en.png" width="372" alt="Whale Fall active in the Chrome/Edge/Firefox MV3 extension popup over a simulated Gemini chat"></a><br>
      <sub><strong>Chrome / Edge / Firefox extension (MV3 · experimental)</strong><br>7 AI web chat hosts, live search, pins, Auto/Dark/Light mode override &amp; per-site memory with zero extra permissions. Simulated chat shown. <a href="#browser-extension">Setup</a> · <a href="docs/extension.md">Supported sites</a></sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## ⚡ Quickstart

| Goal | Fastest path | Highlights |
| --- | --- | --- |
| **Try 26 themes online** | Open the [theme market](https://fly-pluche.github.io/agent-bubbles/market/), [Developer Classics](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/), [compare three chats](https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1), or [Night Sakura](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | 26 instant-try themes (including 6 Developer Classics), interactive **Before / After split curtain** on Try pages, universal `⌘K` palette, and **multi-aspect PNG Share Cards (`1.91:1`/`16:9`/`4:3`/`1:1`/`4:5`) + 1-click Copy PNG** ([Market guide](docs/market.md) · [What gets shared](docs/share-cards.md)) |
| **Design, remix, or prompt in Studio** | Open [Online Studio](https://fly-pluche.github.io/agent-bubbles/) and use **Quick edit**, **Surprise me**, or **AI theme** | Per-role bubble & composer material editing, **live WCAG 2.1 contrast guard + 1-click Fix**, Hold-to-compare, harmonious Remix, external AI JSON workflow, and **Web Embed (ESM / CSS)** snippets ([AI theme guide](docs/ai-themes.md)) |
| **Use on 7 web AI chats** | `npm run build:extension` (add `-- --target firefox` for Firefox; `package:extension` for verified zip) → load unpacked | Chrome / Edge / Firefox MV3 extension (built from source, not on browser stores) supporting ChatGPT, Gemini, plus experimental Claude, DeepSeek, Perplexity, Grok & Qwen with only `activeTab`/`scripting`/`storage` ([Extension guide](docs/extension.md)) |
| **Use on desktop clients** | Clone repo → `npm run preview` (or `node bin/cli.mjs setup --backup`) | Auto-detects installed clients, SHA-256 verified backup/restore, supports Antigravity, Codex Desktop & DSH Harness ([Desktop setup](docs/setup.md) · [Compatibility](docs/desktop-compatibility.md) · [AI setup](#agent-setup)) |
| **Embed in your web chat** | Drop in `<agent-bubbles-chat>` Web Component or `agent-bubbles/engine` + `agent-bubbles/theme.css` | Zero-dependency ESM, full [TypeScript types](types/index.d.ts), [JSON Schema 2020-12](schemas/recipe.schema.json), `validateRecipe` / `auditRecipeContrast`, and pure-SVG `--mascot builtin-svg --lean` builds ([SDK guide](docs/sdk.md)) |

**Sharing & privacy scope.** The theme market has no sign-in, backend, or analytics—bookmarks stay local to your browser, and shared collection links (`?list=…`) carry only validated public catalog IDs. Studio’s `#r=v1.…` share link strips wallpapers and custom portraits (export `recipe.json` to keep images) while preserving custom model names and matching rules—review before sharing; sample conversations, typed text, and simulated state never leave your device in links or share cards.

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![One engine across Antigravity, Codex Desktop and DSH Harness with three distinct themes.](docs/showcase-triptych.png)

---

### Desktop clients: try temporarily and restore in 4 steps

**1. Pick a recipe.** Online Studio lets you design, check WCAG contrast, share, and export themes. Click **Export recipe** to save `recipe.json`, or skip export and pick from the 26 built-in themes locally—or draft one with **Surprise me** / **AI theme**.

**Just want the colors?** Choose **Export colors** in Studio to copy a Codex Desktop theme or download OpenCode JSON. This is experimental and has not been verified in real clients yet. For bubble shapes, particles, and companions, continue below. See the [native theme guide](docs/native-themes.md).

**2. Open local Studio.** Requires Git and **Node.js 22.13+**—no `npm install` needed.

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

Open the loopback URL printed in your terminal (default port `4173`; pass `npm run preview -- --port 0` for a free port). Select your client, import or pick a theme, and click **Save theme**.

**3. Apply temporarily, back up & restore.** In local Studio, click **Use on desktop**. The dialog detects installed desktop clients and offers SHA-256 verified **Create backup** / **Restore latest** controls. With a debug window open, click **Apply temporarily** and inspect the window receipt; click **Remove temporary theme** to undo. All three macOS apps and Antigravity on Windows also support **Launch & apply** from default locations (save work and quit first if already running without debugging). This leaves login services untouched. [Desktop & CLI guide](docs/setup.md)

Or run directly from another terminal:

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --target codex --backup
node bin/cli.mjs launch --target codex
```

Replace `codex` with `antigravity` or `dsh` for another app. Starting Codex or DSH on Windows/Linux requires `--app-path <executable>`. If 0 windows update, open a chat view and verify your target and port.

**4. Restore the original appearance.** Stop any running `watch` process first, then run `node bin/cli.mjs clean-inject --target codex`. Temporary themes attach strictly over loopback CDP and never modify app bundles. Quit and reopen the app normally to close the debug port. Plugin installs and login services have [separate removal commands](#desktop).

---

<a id="browser-extension" name="browser-extension"></a>

### 🧩 Cross-Browser Extension (Chrome / Edge / Firefox MV3 · Experimental)

Build the zero-dependency Manifest V3 extension from source (not listed on browser stores) to try all **26 local themes** or import your own `recipe.json` across **7 AI web chat hosts**:

- **Primary hosts**: **ChatGPT** (`chatgpt.com`), **Gemini** (`gemini.google.com`)
- **Experimental hosts** (verified offline against synthetic HTML fixtures): **Claude** (`claude.ai`), **DeepSeek** (`chat.deepseek.com`), **Perplexity** (`www.perplexity.ai`), **Grok** (`grok.com`), **Qwen** (`chat.qwen.ai`)

**Upgraded Popup UX & Zero-Extra-Permissions Guarantee:**
- **Flagship popup**: live search (`/` shortcut), **6 category pills** (`All`, `Pinned`, `Dark`, `Light`, `Atmospheric`, `Minimal`), `★` pinned favorites, **Quick Mode override** (`Auto` / `Dark` / `Light`), **per-site theme memory** (`Last used on <Host>`), and a **Customize in Studio ↗** footer link.
- **Minimal permissions**: strictly `activeTab`, `scripting`, and `storage` only—**no** `host_permissions`, **no** `<all_urls>`, **no** background service worker, **no** network calls (`connect-src 'none'`). Themes apply and clear transiently only on explicit click.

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

### ✨ Studio Power UX, Quick Edit & AI Theme Designer

- **Universal `⌘K` / `Ctrl+K` Command Palette**: Jump to any of the 26 themes, toggle dark/light or language, trigger Remix, open comparisons, or navigate across Studio, Theme Market, and Try pages from the keyboard.
- **Live WCAG 2.1 Contrast Guard + 1-Click Fix**: A live contrast badge (`AAA` / `AA` / `FAIL` with minimum ratio) audits your active recipe as you edit. When readability drops below threshold, click **Fix contrast** to compute an accessible adjustment (fully undoable).
- **Harmonious Remix ("Surprise me")**: Generates color-harmonized, mode-aware theme mixes in one click so you can explore fresh looks rapidly and undo anytime.
- **Multi-Aspect PNG Share Cards + 1-Click Copy PNG**: Render crisp local posters in `1.91:1` (1200×630), `16:9` (1200×675), `4:3` (1200×900), `1:1` (1080×1080), or `4:5` (1080×1350) with live palette chips, WCAG badge, **Copy PNG**, and **Download PNG**—drawn locally with sample messages only.
- **Quick Edit & Transparency Reference**: Tune user bubbles, assistant replies, and the composer independently with undo (`↶` / `Ctrl/Cmd+Z`); enable **Show reference** checkerboard and hold **Hold to compare** (or Space) to inspect glass opacity and blur.
- **AI Theme Designer**: Click **AI theme** and describe a style in plain language (e.g., `Quiet deep sea, dark thin glass, subtle rising bubbles while typing`):
  - **External AI (default)**: Studio constructs a minimal allowlisted prompt locally; paste it into any AI tool, paste back the constrained JSON, inspect the preview diff, and explicitly **Apply** or **Undo**.
  - **On-device browser model (optional)**: Shown only when `window.LanguageModel` is already `available` locally. Zero cloud calls, no API keys, and zero chat history sent. See the [AI theme guide](docs/ai-themes.md).

![Agent Bubbles Customizer Studio with multi-host selector, saved themes, and live preview.](docs/hero-studio.png)

---

<a id="agent-setup" name="agent-setup"></a>

### 🤖 Install with an AI Agent

Give this prompt to an agent with access to your computer:

```text
Use an existing checkout of https://github.com/Fly-Pluche/agent-bubbles.git or clone it locally.
Check for Node.js 22.13+ and identify my desktop app (antigravity, codex or dsh).
From the checkout, run node bin/cli.mjs doctor --target <host>.
If available, use node bin/cli.mjs setup --target <host> --backup to back up and apply a theme.
If I need to quit a running app, remind me to save my work. Do not force quit it or enable autostart.
Run npm run preview -- --port 0 and give me the local URL, actual update result and removal command.
```

---

<a id="recipes" name="recipes"></a>

## 🎨 26-Theme Catalog, Developer Classics & New FX

**7 built-in presets** + **19 curated JSON recipes** = **26 unified catalog themes** where every visual layer (`surface`, `backdrop`, `typingFx`, `ornaments`, `mascot`, `policy`) toggles and mixes independently:

- **New Typing FX & Ambient Backdrop**: Introducing **`aurora-ribbon`** and **`matrix-glyph`** typing effects (10 typing FX total), plus the polar **`aurora`** ambient backdrop layer.
- **Before / After Split Curtain on Try Pages**: Click **Before / After** on any live theme page and drag (or use arrow keys on) the split handle to compare **Plain Native** vs. **Agent Bubbles** in real time.

![Built-in presets showing light and dark materials, frost, sakura petals, a cyber HUD, pixel frames and paper journal.](docs/presets-showcase.png)

![Modular recipe gallery showing frosted glass opacity, caret sakura burst, and minimal pill composer.](docs/recipe-gallery.png)

### 🌟 Developer Classics Collection (6 Themes · Bespoke SVG Covers & WCAG AA/AAA)

| Theme (Live Preview) | Recipe JSON | Highlights |
| --- | --- | --- |
| [Catppuccin Mocha](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/) | [JSON](examples/recipes/catppuccin-mocha.json) | Soothing pastel mauve & sapphire on velvety Mocha espresso with quiet starlight and caret sparkles. |
| [Tokyo Night Storm](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-night-storm/) | [JSON](examples/recipes/tokyo-night-storm.json) | Deep indigo surfaces, crisp cyan-blue glow rims, gentle night rain streaks, and caret neon pulse. |
| [Rosé Pine Moon](https://fly-pluche.github.io/agent-bubbles/themes/rose-pine-moon/) | [JSON](examples/recipes/rose-pine-moon.json) | Muted iris, rose, and warm gold twilight over soft starlight and golden caret sparkles. |
| [Nord Aurora](https://fly-pluche.github.io/agent-bubbles/themes/nord-aurora/) | [JSON](examples/recipes/nord-aurora.json) | Arctic frost polar slate & aurora teal-blue paired with gentle snowfall and frost-melt keystrokes. |
| [Gruvbox Warm](https://fly-pluche.github.io/agent-bubbles/themes/gruvbox-warm/) | [JSON](examples/recipes/gruvbox-warm.json) | Retro warm amber & terracotta on tactile cream paper / dark espresso over a subtle dot grid. |
| [Dracula Prism](https://fly-pluche.github.io/agent-bubbles/themes/dracula-prism/) | [JSON](examples/recipes/dracula-prism.json) | Iconic Dracula orchid, purple, and cyan glass with specular refraction and prism keystrokes. |

### ✨ Atmospheric Scenes & Flagship Host Recipes (13 Themes)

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

### Desktop Management, Backup & Restore

Use `doctor` to inspect installed apps and debug connections, `setup --backup` to auto-detect, snapshot, and apply in one step, `launch` to start or reuse desktop clients, and `watch` to recover across reloads and new windows (with hardened diagnostics distinguishing reachable CDP endpoints with no open chat from unreachable ports).

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --backup
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
node bin/cli.mjs backup
node bin/cli.mjs restore
```

### Theme Authoring, Validation & Export CLI

```sh
# Browse all built-in presets and example recipes with live WCAG grades
node bin/cli.mjs themes

# Strict schema + contrast validation for one recipe or the whole directory (CI gate)
node bin/cli.mjs validate --all --strict
node bin/cli.mjs validate examples/recipes/catppuccin-mocha.json --strict

# WCAG 2.1 contrast audit; --fix computes readable adjustments without mutating input
node bin/cli.mjs audit examples/recipes/catppuccin-mocha.json --mode both
node bin/cli.mjs audit my-theme.json --fix --out my-theme.fixed.json

# Scaffold a schema-linked community recipe JSON ready for PRs
node bin/cli.mjs init-theme midnight-teal --from cyber-neon --author "YourName"

# Export standalone compiled CSS (add --mascot builtin-svg --lean for pure-SVG zero-WebP output)
node bin/cli.mjs export-css --recipe examples/recipes/nord-aurora.json --mascot builtin-svg --lean --out nord.css
```

**Optional Antigravity login service.** `install-autostart` registers a background watcher to restore your saved Studio recipe across launches, updates, and macOS reboots (preview with `--dry-run --json`; uninstalling preserves recipes):

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs doctor --target antigravity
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
<summary>⚙️ Developer SDK: <code>&lt;agent-bubbles-chat&gt;</code> Web Component, TypeScript, JSON Schema &amp; Self-Hosting</summary>

### Embed in <10 Lines of HTML: `<agent-bubbles-chat>` Web Component

Drop a zero-dependency Custom Element around any chat DOM with declarative attributes, built-in Developer Classics, live typing FX, and automatic WCAG contrast auditing (see [component demo](examples/web-component-demo/index.html) and [SDK guide](docs/sdk.md)):

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="catppuccin-mocha" mode="dark" typing-fx="aurora-ribbon" mascot="builtin-svg">
  <div data-ab-role="user">Style this AI chat in pure HTML!</div>
  <article data-ab-role="assistant">Zero framework glue, reactive attributes, built-in contrast audit.</article>
  <form data-ab-role="composer"><textarea placeholder="Type to try aurora ribbon FX…"></textarea></form>
</agent-bubbles-chat>
```

### Programmatic Engine, Validation & Contrast APIs (Zero-Dep ESM + TypeScript)

Full TypeScript declarations ship at [types/index.d.ts](types/index.d.ts) and JSON Schema Draft 2020-12 at [schemas/recipe.schema.json](schemas/recipe.schema.json) (also see the [web embed demo](examples/web-embed/index.html)):

```js
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles/engine';
import { validateRecipe } from 'agent-bubbles/validate';
import { auditRecipeContrast } from 'agent-bubbles/contrast';

const recipe = {
  schemaVersion: 2,
  basePreset: 'cyber-neon',
  surface: { opacity: 0.82, blur: 14 },
  backdrop: { ambient: 'aurora', effect: 'starlight', intensity: 0.45 },
  typingFx: { effect: 'matrix-glyph', anchor: 'caret' },
};
const check = validateRecipe(recipe, { strict: true });
const report = auditRecipeContrast(check.normalized); // { ok, grade, minRatio, checks, suggestions }

const chat = createBubbleEngine(document.querySelector('#chat'), { recipe: check.normalized }).mount();
chat.setZen(true); // Or press Alt+Shift+Z outside an editor
```

`agent-bubbles/share` exports `encodeShareRecipe` and `decodeShareRecipe` for Studio-compatible stateless links.

### Pure-SVG Builds, Custom Character Packs & Exports

```sh
node bin/cli.mjs list
node bin/cli.mjs build --recipe examples/recipes/catppuccin-mocha.json --mascot builtin-svg --lean --out dist-svg
node bin/cli.mjs export-native --target codex --mode dark --recipe examples/recipes/night-sakura-velvet.json
node bin/cli.mjs export-native --target opencode --recipe examples/recipes/night-sakura-velvet.json --out night.json
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
```

See [examples/custom-character-pack.json](examples/custom-character-pack.json) for custom PNG/WebP/GIF/SVG avatar packs.

### Self-Host Studio

Run `npm run build:studio` from a source checkout to emit the static site in `dist-studio/` (a GitHub Pages workflow lives at `.github/workflows/pages.yml`). To point copied share links at your own deployment, set `AGENT_BUBBLES_SHARE_BASE=https://example.com/subdir/` (an absolute HTTP(S) root URL without credentials, query, or fragment) before previewing or building.

### Programmatic Host & CDP APIs
- Antigravity `codex-theme` integration example: [examples/codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs) (`agent-bubbles/adapters/codex-theme`).
- Multi-host CDP controller: `import { injectIntoHost, injectIntoCodex, injectIntoDsh, injectIntoAntigravity } from 'agent-bubbles/adapters/cdp'`.
- Machine-readable compatibility manifest: [theme-pack.json](theme-pack.json).

### Local Verification & Tests

```sh
npm run check
npm run validate:recipes
npm test
```

</details>

---

## 📚 Engineering Docs & Open-Source Governance

- [Architecture](docs/architecture.md) · [Developer SDK Guide](docs/sdk.md) · [Desktop Setup & CLI](docs/setup.md)
- [Cross-Browser Extension (MV3)](docs/extension.md) · [Theme Market Guide](docs/market.md) · [AI Theme Designer](docs/ai-themes.md) · [Desktop Compatibility](docs/desktop-compatibility.md)
- [Contributing](CONTRIBUTING.md) · [Security Policy](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md)

<a id="credits" name="credits"></a>

## Credits & License

- **Source code & original SVG portraits** ([chibi-svg.mjs](src/personas/chibi-svg.mjs)): [MIT License](LICENSE).
- **Default `builtin-chibi` WebP pack** (`assets/chibi/`): credited to [AI Gijinka Gallery](https://genderswapai.com/zh-CN/ai-gijinka) (ZipZipPipe / CrossPet style). The project has no separate redistribution license on file for these images; see [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md). Pass `--mascot builtin-svg --lean` for pure-SVG zero-WebP MIT builds, or supply your own character pack.

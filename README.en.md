<div align="center">

<h1>agent-bubbles</h1>

<p><strong>Zero-dependency modular AI chat theme engine for Antigravity, Codex Desktop &amp; DSH Harness</strong></p>

<p>
  <a href="#-install-with-an-ai-agent">AI Install</a> ·
  <a href="#-quickstart">Quickstart</a> ·
  <a href="#-presets--ready-to-use-recipes">Presets &amp; Recipes</a> ·
  <a href="#-desktop-cli-usage">Desktop CLI</a> ·
  <a href="#credits--license">Credits &amp; License</a> ·
  <a href="README.md">简体中文</a>
</p>

<p>
  Mix bubble surfaces, glass blur, ambient backdrops, caret typing effects, ornaments &amp; per-model chibi companions from one portable JSON recipe.<br>
  Never modifies signed app bundles — applies live via local CDP or <code>antigravity-codex-theme</code>, with 7 presets and 120+ automated tests (PRs welcome for more clients).
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Hosts&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=platform&message=macOS%20%C2%B7%20Windows%20%C2%B7%20Linux&color=4B5563&labelColor=363636" alt="macOS · Windows · Linux">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/"><img src="https://img.shields.io/static/v1?label=ONLINE%20STUDIO&message=TRY%20LIVE&color=2B7FFF&style=for-the-badge&labelColor=181818&logo=googlechrome&logoColor=white" alt="Online Studio"></a>
  <a href="#-install-with-an-ai-agent"><img src="https://img.shields.io/static/v1?label=AI%20ONE-CLICK&message=AGENT%20PROMPT&color=0D9488&style=for-the-badge&labelColor=181818&logo=googlegemini&logoColor=white" alt="AI One-Click Install"></a>
  <a href="#-presets--ready-to-use-recipes"><img src="https://img.shields.io/static/v1?label=THEMES&message=9%20FEATURED&color=6366F1&style=for-the-badge&labelColor=181818&logo=codesandbox&logoColor=white" alt="9 Featured Themes"></a>
</p>

</div>

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![One engine across Antigravity, Codex Desktop and DSH Harness with three distinct themes.](docs/showcase-triptych.png)

---

## 🤖 Install with an AI Agent

Copy and paste the prompt below to your agent in **Antigravity, Codex Desktop, or DSH Harness** — it will clone, configure, and apply a theme automatically:

```text
Clone https://github.com/Fly-Pluche/agent-bubbles.git and check for Node.js 22.13+.
Identify my desktop host (antigravity, codex or dsh) and run node bin/cli.mjs doctor --target <host>.
Use node bin/cli.mjs launch --target <host> to apply my saved theme or the default.
If I use Antigravity with the codex-theme plugin, use install-codex-theme for persistence.
Start npm run preview -- --port 0 and give me the local Studio address printed in the terminal.
```

---

## ⚡ Quickstart

Requires **Node.js 22.13+** (zero dependencies). Clone and launch the visual **Customizer Studio**:

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

Open the address Studio prints (default port `4173`, or use `npm run preview -- --port 0` for an available port), or try the zero-install **[Online Studio](https://fly-pluche.github.io/agent-bubbles/)**. Pick from **9 featured themes** covering all 7 visual styles, then edit with **Undo/Redo** and a separate draft for each host. Toggle **Zen mode** in Live Preview to see just the bubbles and static backdrop. Save or apply the recipe locally, export JSON, or copy a shareable `#r=v1.…` link.

From a source checkout, `npm run build:studio` builds the static Online Studio in `dist-studio/` for GitHub Pages via `.github/workflows/pages.yml`. The online version supports preview, sharing and export. Use local Studio for desktop Apply.

![Agent Bubbles Customizer Studio with multi-host selector, saved themes, and live preview.](docs/hero-studio.png)

---

## 🎨 Presets & Ready-to-Use Recipes

Start from **7 built-in presets** — every visual layer (`surface`, `backdrop`, `typingFx`, `ornaments`, `mascot`, `policy`) can be toggled and mixed independently:

![Seven built-in presets showing dark/light materials, snow frost, sakura petals, cyber HUD, pixel frame and paper journal.](docs/presets-showcase.png)

![Modular recipe gallery showing frosted glass opacity, caret sakura burst, and minimal pill composer.](docs/recipe-gallery.png)

Import any JSON below in Studio or pass it via `--recipe`:

| Recipe | Highlights |
| --- | --- |
| [Obsidian Starlight Cyber](examples/recipes/obsidian-starlight-cyber.json) | Antigravity showcase: obsidian frosted glass, violet glow rim, HUD reticles, starlight & 1.25× pop-out chibi. |
| [Night Sakura Velvet](examples/recipes/night-sakura-velvet.json) | Codex showcase: smoked plum velvet, theme-tinted code blocks, falling petals, cherry twig & rose focus glow. |
| [Arctic Frost Whale](examples/recipes/arctic-frost-whale.json) | DSH showcase: frosted crystal glass, seamless corner frost, organic snow drift, snowfall & cute whale tail. |
| [Cyber Frosted Snow](examples/recipes/cyber-frosted-snow.json) | 65% opacity + 12 px blur Cyber Neon mixed with snowfall, sparkles & persona tail. |
| [Sakura Glass Caret](examples/recipes/sakura-glass-caret.json) | Light translucent Sakura Breeze with falling petals & caret blossom bursts. |
| [Minimal Focus Composer](examples/recipes/minimal-focus-composer.json) | Clean iMessage bubbles, glowing 32 px pill composer & single fixed Claude companion. |
| [Retro Arcade Pop](examples/recipes/retro-arcade-pop.json) | Pixel Retro with starlight, pixel-pop keystrokes & custom `qwen` / `grok` model rules. |

---

## 🐾 Per-Model Companions

Built-in routing automatically detects **Gemini, Claude, ChatGPT, and DeepSeek** (plus **Qwen, Grok, Kimi** or custom keyword/regex rules in Studio) and reacts live to `idle`, `thinking`, `done`, and `error` states.

![Per-model chibi companions for Gemini, Claude, ChatGPT and DeepSeek with live status expressions.](docs/personas.png)

Switch to original MIT SVGs (`--mascot builtin-svg`) or drop in your own PNG / WebP / GIF pack ([custom-character-pack.json](examples/custom-character-pack.json)).

---

## 🖥️ Desktop CLI Usage

Use `doctor` to check the connection. `launch` starts or reuses the desktop app and applies its saved recipe in one command. If the app is already running without debugging, save your work and quit it before launching. Use `--app-path` for a custom install.

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
```

**Apply the saved bubble theme whenever Antigravity opens.** Run `install-autostart` once. The login watcher handles Dock, Spotlight, Start Menu and app-menu launches, post-update restarts and windows restored after a macOS reboot.

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs doctor --target antigravity
node bin/cli.mjs uninstall-autostart
```

The service follows the recipe saved by Studio. Pass a theme option such as `--preset winter-snow` at install time to save a new recipe. Use `--dry-run --json` to preview the registration. Uninstalling preserves saved recipes.

For the same behavior in the foreground, run `node bin/cli.mjs watch --auto-relaunch --defer-codex-theme`. During a short startup window the watcher can restart a newly opened Antigravity once with local CDP enabled, leaving the signed app bundle intact. It exempts older processes and processes with detected active conversation writes. It gives `antigravity-codex-theme` time to handle startup and yields windows already managed by that integration.

Keep `watch` running to recover after reloads, new windows and app restarts with debugging enabled. Without theme flags it follows the recipe saved for each host in Studio. Ctrl+C stops recovery. Add `--clean-on-stop` to remove the standalone theme on exit.

For a single application or removal, use `inject` and `clean-inject`. For persistent Antigravity integration, enable custom CSS/JS in `antigravity-codex-theme` and use the installer.

```sh
node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
node bin/cli.mjs clean-inject --target dsh --port 9224
node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
node bin/cli.mjs uninstall-codex-theme
```

---

<details>
<summary>⚙️ Advanced: Web SDK, Custom Avatars, CLI &amp; Development</summary>

### Embed in Your Own Web Chat (Web SDK)
If you are building your own web-based AI chat frontend, tag `data-ab-role="user" | "assistant" | "composer"` and mount the zero-dependency engine directly:
```js
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles/engine';

const chat = createBubbleEngine(document.querySelector('#chat'), {
  skin: 'cyber-neon', persona: 'gemini', scope: 'bubbles+composer',
});
chat.mount();
chat.applyRecipe({ surface: { opacity: 0.82, blur: 14 }, typingFx: { effect: 'sparkles' } });
chat.setZen(true);
```

Use `chat.toggleZen()`, `chat.isZen()` or **Alt+Shift+Z** outside an editor. Zen applies to the current window and preserves the recipe. The `agent-bubbles/share` entry point exports `encodeShareRecipe` and `decodeShareRecipe` for Studio-compatible links.

### Build & Export Recipes
```sh
node bin/cli.mjs list
node bin/cli.mjs export-recipe --preset cyber-neon --scope bubbles+composer \
  --opacity 0.82 --blur 14 --backdrop starlight --typing-fx sparkles --out recipe.json
node bin/cli.mjs build --recipe recipe.json --out dist --target antigravity # generic | antigravity | codex | dsh
```

### Custom Character Pack
Use [examples/custom-character-pack.json](examples/custom-character-pack.json) as a template (`PNG`, `WebP`, `GIF`, `SVG`, or HTTP(S) URLs):
```sh
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
node bin/cli.mjs install-codex-theme --character-pack examples/custom-character-pack.json
```

### Programmatic Host & CDP APIs
- Antigravity `codex-theme` boot payload: `import { getCodexThemeIntegrationPayload } from 'agent-bubbles/adapters/codex-theme'` (see [examples/codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs)).
- Multi-host CDP controller: `import { injectIntoHost, injectIntoCodex, injectIntoDsh, injectIntoAntigravity } from 'agent-bubbles/adapters/cdp'`.
- Compatibility manifest: [theme-pack.json](theme-pack.json).

### Contributing & Tests
Want to add an adapter for another desktop client? **PRs are very welcome!** See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).
```sh
npm run check
npm test
```

</details>

---

## Credits & License

- **Source code & original SVG portraits** ([chibi-svg.mjs](src/personas/chibi-svg.mjs)): [MIT License](LICENSE).
- **Default `builtin-chibi` WebP pack** (`assets/chibi/`): credited to [AI Gijinka Gallery](https://genderswapai.com/zh-CN/ai-gijinka) (ZipZipPipe / CrossPet style). See [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md) for details; switch anytime via `--mascot builtin-svg` or a custom pack.

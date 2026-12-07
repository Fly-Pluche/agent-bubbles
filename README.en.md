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
  Never modifies signed app bundles — applies live via local CDP or <code>antigravity-codex-theme</code>, with 7 presets and 83 automated tests (PRs welcome for more clients).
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
  <a href="#-quickstart"><img src="https://img.shields.io/static/v1?label=STUDIO&message=npm%20run%20preview&color=2B7FFF&style=for-the-badge&labelColor=181818&logo=gnubash&logoColor=white" alt="Studio Preview"></a>
  <a href="#-install-with-an-ai-agent"><img src="https://img.shields.io/static/v1?label=AI%20ONE-CLICK&message=AGENT%20PROMPT&color=0D9488&style=for-the-badge&labelColor=181818&logo=googlegemini&logoColor=white" alt="AI One-Click Install"></a>
  <a href="#-presets--ready-to-use-recipes"><img src="https://img.shields.io/static/v1?label=RECIPES&message=7%20PRESETS&color=6366F1&style=for-the-badge&labelColor=181818&logo=codesandbox&logoColor=white" alt="7 Presets & Recipes"></a>
</p>

</div>

> 🎬 **Watch the 1080p Promo Video (46s)**: [Play `agent-bubbles-promo.mp4`](https://github.com/Fly-Pluche/agent-bubbles/blob/main/docs/agent-bubbles-promo.mp4)

![One engine across Antigravity, Codex Desktop and DSH Harness with three distinct themes.](docs/showcase-triptych.png)

---

## 🤖 Install with an AI Agent

Copy and paste the prompt below to your agent in **Antigravity, Codex Desktop, or DSH Harness** — it will clone, configure, and apply a theme automatically:

```text
Please install and set up Agent Bubbles (https://github.com/Fly-Pluche/agent-bubbles.git) on my machine:
1. Check that Node.js >= 22.13 is available (zero npm dependencies needed), then clone the repo locally.
2. Detect which desktop harness I am using (or ask me if unclear) and apply the matching showcase recipe:
   - Antigravity (persistent via antigravity-codex-theme):
     node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
     (or standalone CDP: launch Antigravity with --remote-debugging-port=0, then run `node bin/cli.mjs inject --recipe examples/recipes/obsidian-starlight-cyber.json`)
   - Codex Desktop (macOS: open -a "/Applications/ChatGPT.app" --args --remote-debugging-port=9223):
     node bin/cli.mjs inject --target codex --port 9223 --recipe examples/recipes/night-sakura-velvet.json
   - DSH Harness Desktop (macOS: open -a "/Applications/DSH Desktop.app" --args --remote-debugging-port=9224):
     node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
3. Start the local Customizer Studio (`npm run preview`) and give me the http://127.0.0.1:4173/ link so I can tweak and 1-click apply themes across hosts.
Note: Never modify signed .app bundles or app.asar files.
```

---

## ⚡ Quickstart

Requires **Node.js 22.13+** (zero dependencies). Clone and launch the visual **Customizer Studio**:

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

Open `http://127.0.0.1:4173/` (supports **EN / 中文** and **Light / Dark**). Pick a target host at the top, mix any preset or module live, then click **Apply** or **Export recipe**.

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

### 1. Antigravity

- **Persistent (recommended, with `antigravity-codex-theme` enabled)**:
  ```sh
  node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
  node bin/cli.mjs uninstall-codex-theme
  ```
- **Standalone CDP (no host plugin needed)**: quit Antigravity, relaunch with `--remote-debugging-port=0`, then run:
  ```sh
  node bin/cli.mjs inject --recipe examples/recipes/obsidian-starlight-cyber.json
  node bin/cli.mjs clean-inject
  ```

### 2. Codex Desktop & DSH Harness Desktop

Fully quit the app, relaunch with a local debugging port, then inject (reloading a window clears the standalone theme):

| Platform | Codex Desktop | DSH Harness Desktop |
| --- | --- | --- |
| **macOS** | `open -a "/Applications/ChatGPT.app" --args --remote-debugging-port=9223` | `open -a "/Applications/DSH Desktop.app" --args --remote-debugging-port=9224` |
| **Windows (PS)** | `& "C:\path\to\Codex.exe" --remote-debugging-port=9223` | `& "C:\path\to\DSH Desktop.exe" --remote-debugging-port=9224` |
| **Linux** | `/path/to/codex-desktop --remote-debugging-port=9223` | `/path/to/dsh-desktop --remote-debugging-port=9224` |

```sh
# Inject themes
node bin/cli.mjs inject --target codex --port 9223 --recipe examples/recipes/night-sakura-velvet.json
node bin/cli.mjs inject --target dsh   --port 9224 --recipe examples/recipes/arctic-frost-whale.json

# Clean up cleanly
node bin/cli.mjs clean-inject --target codex --port 9223
node bin/cli.mjs clean-inject --target dsh   --port 9224
```

---

<details>
<summary>⚙️ Advanced: Web SDK, Custom Avatars, CLI &amp; Development</summary>

### Embed in Your Own Web Chat (Web SDK)
If you are building your own web-based AI chat frontend, tag `data-ab-role="user" | "assistant" | "composer"` and mount the zero-dependency engine directly:
```js
import { createBubbleEngine } from 'agent-bubbles/engine';

const chat = createBubbleEngine(document.querySelector('#chat'), {
  skin: 'cyber-neon', persona: 'gemini', scope: 'bubbles+composer',
});
chat.mount();
chat.applyRecipe({ surface: { opacity: 0.82, blur: 14 }, typingFx: { effect: 'sparkles' } });
```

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

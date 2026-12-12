<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>Make AI chats your own. Pick a bubble, change its color and type a few words to see the effects.</strong></p>

<h2><a href="https://fly-pluche.github.io/agent-bubbles/market/">Try 20 live themes</a></h2>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starship/?compare=1">Night voyage</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/?compare=1">Light and nature</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">Night Sakura</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1">Compare three chats</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/">Open Studio</a> ·
  <a href="README.md">简体中文</a>
</p>

<p>
  <a href="#quick-start">Quickstart</a> ·
  <a href="#browser-extension">Browser extension</a> ·
  <a href="#ai-theme-designer">Quick edit &amp; AI theme</a> ·
  <a href="#recipes">Recipes</a> ·
  <a href="#desktop">CLI &amp; removal</a> ·
  <a href="CONTRIBUTING.md">Submit a theme</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Hosts&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=platform&message=macOS%20%C2%B7%20Windows%20%C2%B7%20Linux&color=4B5563&labelColor=363636" alt="macOS · Windows · Linux">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="63%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/market/"><img src="docs/theme-market.en.png" width="500" alt="Agent Bubbles theme market showing 20 live themes to try in browser"></a><br>
      <sub><strong>20-theme market · try online, no install</strong><br>Shareable creator profiles &amp; bookmarked public collections · <a href="https://fly-pluche.github.io/agent-bubbles/market/">Open market</a> · <a href="docs/market.md">Guide</a></sub>
    </td>
    <td width="37%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.en.png" width="288" alt="Whale Fall preview in the Chrome extension popup"></a><br>
      <sub><strong>Chrome &amp; Edge extension · experimental</strong><br>Try a theme in the current tab. Click Remove to undo it. Screenshot taken on a simulated chat. <a href="#browser-extension">Setup</a> · <a href="docs/extension.md">Supported sites</a></sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## ⚡ Quickstart

| Goal | Fastest path | Notes |
| --- | --- | --- |
| **Try 20 themes online** | Open the [theme market](https://fly-pluche.github.io/agent-bubbles/market/), [compare three chats](https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1), or [Night Sakura](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | Shared 20-theme library with live typing, **Play demo**, samples/models/light-dark, and local PNG cards ([Market guide](docs/market.md) · [What gets shared](docs/share-cards.md)) |
| **Tweak or draft in Studio** | Open [Online Studio](https://fly-pluche.github.io/agent-bubbles/) and use **Quick edit** or **AI theme** | Adjust user, assistant, and composer materials independently with undo, or paste constrained JSON from an external AI to preview and apply ([AI theme guide](docs/ai-themes.md)) |
| **Use on web AI chats** | `npm run build:extension` (or `npm run package:extension` for zip) → load unpacked `dist-extension/` | Experimental Chrome & Edge extension (not listed on any store); click-to-apply on ChatGPT, Gemini, plus experimental Claude & DeepSeek with no new permissions ([Extension guide](docs/extension.md)) |
| **Use on desktop** | Clone repo → `npm run preview` (or `setup --backup`) → apply temporarily or backup/restore | Auto-detects installed clients; supports Antigravity, Codex Desktop, and DSH Harness ([Desktop setup](docs/setup.md) · [Compatibility](docs/desktop-compatibility.md) · [AI setup](#agent-setup)) |

**Sharing & privacy scope.** The theme market has no sign-in, publishing backend, or usage stats—bookmarks stay in this browser, and you can share creator profiles or a bookmarked collection of public themes by link. Studio’s `#r=v1.…` share link omits wallpaper and custom portraits (export JSON to keep images) but includes custom model names and matching rules—review before sharing; sample conversations, typed text, and simulated state stay out of links and share cards.

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![One engine across Antigravity, Codex Desktop and DSH Harness with three distinct themes.](docs/showcase-triptych.png)

### Desktop clients: try temporarily and restore in 4 steps

**1. Pick a recipe.** Online Studio supports preview, sharing and export. Choose **Export recipe** to take your edits to the desktop as `recipe.json`, skip the export and pick Night Sakura Velvet locally, or draft one in Studio with **AI theme**.

**Just want the colors?** Choose **Export colors** in Studio to copy a Codex Desktop theme or download OpenCode JSON. This is experimental. We haven’t verified the import in real clients yet. For bubble shapes, particles and companions, continue below. See the [native theme guide](docs/native-themes.md).

**2. Open local Studio.** Use Git and **Node.js 22.13+**. There are no additional npm packages to install.

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

Open the address printed in the terminal. The default port is `4173`. Use `npm run preview -- --port 0` for a free port. Select your desktop app, import your exported recipe, pick Night Sakura Velvet, or click [**AI theme**](#ai-theme-designer), then click **Save theme**.

**3. Try it on desktop, back up & restore.** In local Studio, choose **Use on desktop**. The dialog displays desktop apps detected on your machine and provides **Create backup** / **Restore latest** controls. For an open debugging window, choose **Apply temporarily** and check the window receipt. Use **Remove temporary theme** to undo. All three macOS apps and Antigravity on Windows also support **Launch & apply** from their standard locations. If the app is running without debugging, save your work and quit it first. This leaves login services untouched. [Desktop setup guide](docs/setup.md)

For the CLI route, open another terminal in the same checkout. `doctor` checks installed apps and debug ports, while `setup --backup` auto-detects clients, creates a safety snapshot, and applies or launches your theme (or use `launch` directly). Save your work first. If the app is running without debugging, quit it fully before launching it again.

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --target codex --backup
node bin/cli.mjs launch --target codex
```

Replace `codex` with `antigravity` or `dsh` for another app. The launcher supports macOS, Windows and Linux. Compatibility depends on your app version and location. On Windows and Linux, add `--app-path` with the executable path to start Codex or DSH. Open a chat window. If the report says 0 windows updated, check the app and port, then retry.

**4. Restore the original appearance.** Stop any running `watch` process first, then run `node bin/cli.mjs clean-inject --target codex` from the same checkout. Temporary themes use a local debugging connection (CDP) and leave the app bundle intact. Fully quit the app and reopen it normally to close the debugging port from this launch. The plugin installation and login service have [separate removal commands](#desktop).

<a id="browser-extension" name="browser-extension"></a>

### 🧩 Chrome & Edge Browser Extension (Experimental, from source)

To try the 20-theme catalog on **ChatGPT** (`chatgpt.com`), **Gemini** (`gemini.google.com`), plus experimental **Claude** (`claude.ai`) and **DeepSeek** (`chat.deepseek.com`) tabs, build the Manifest V3 extension from source (not listed on any browser store):

```sh
npm run build:extension
npm run package:extension   # Optional: emit verified dist/agent-bubbles-extension.zip
```

Open `chrome://extensions` in Chrome or `edge://extensions` in Edge, turn on **Developer mode**, choose **Load unpacked**, and select `dist-extension/`. Adding Claude and DeepSeek requires no new permissions (still no automatic all-sites permission); themes apply and clear transiently only when you click on a supported tab. See the [browser extension guide](docs/extension.md).

> Automated tests use simulated chats. We also verified temporary application and removal on DSH Desktop 0.15.0 for macOS. Changes to an app or website may affect the adapter. See [compatibility checks](docs/desktop-compatibility.md).

<a id="ai-theme-designer" name="ai-theme-designer"></a>

### ✨ Studio Quick Edit & AI Theme Designer

- **Quick edit** changes user bubbles, all assistant replies or the composer independently. Local overrides take priority. Use **Restore base** to inherit global settings again, or undo with `Ctrl/Cmd+Z`.
- **See the difference.** Select **Reply**, enable **Show reference** and set blur to 0 px. Drag fill opacity to 0% to reveal the checkerboard through the bubble while preserving text and borders. Raise blur to soften the pattern. Hold **Hold to compare** or focus it and hold Space to see the previous edit. The pattern stays out of exports.
- **AI theme:** Click **AI theme** in Studio and describe the look you want—for example:

```text
Quiet deep sea, dark thin glass, subtle rising bubbles while typing
```

- **With any external AI (default):** Studio builds a structured prompt locally in your browser. Copy it to any external AI tool you already use, paste back the constrained JSON, review the preview summary, and explicitly **Apply** (or **Undo** anytime).
- **On-device browser model (optional):** A one-click local generate option appears only if your browser already provides a built-in on-device model. Studio makes no automatic cloud calls, requires no API keys, and never sends real chat inputs. See the [AI theme guide](docs/ai-themes.md).

<a id="agent-setup" name="agent-setup"></a>

### 🤖 Install with an AI Agent

Alternatively, give this prompt to an agent with access to your computer.

```text
Use an existing checkout of https://github.com/Fly-Pluche/agent-bubbles.git or clone it locally.
Check for Node.js 22.13+ and identify my desktop app (antigravity, codex or dsh).
From the checkout, run node bin/cli.mjs doctor --target <host>.
If available, use node bin/cli.mjs launch --target <host> to try my saved or default theme.
If I need to quit a running app, remind me to save my work. Do not force quit it or enable autostart.
Run npm run preview -- --port 0 and give me the local URL, actual update result and removal command.
```

![Agent Bubbles Customizer Studio with multi-host selector, saved themes, and live preview.](docs/hero-studio.png)

---

<a id="recipes" name="recipes"></a>

## 🎨 Presets & Ready-to-Use Recipes

Start from **7 built-in presets** — every visual layer (`surface`, `backdrop`, `typingFx`, `ornaments`, `mascot`, `policy`) can be toggled and mixed independently:

![Built-in presets showing light and dark materials, frost, sakura petals, a cyber HUD, pixel frames and paper journal.](docs/presets-showcase.png)

![Modular recipe gallery showing frosted glass opacity, caret sakura burst, and minimal pill composer.](docs/recipe-gallery.png)

Import any JSON below in Studio or pass it via `--recipe`:

| Recipe | Highlights |
| --- | --- |
| [Deep Space](https://fly-pluche.github.io/agent-bubbles/themes/starship/) · [JSON](examples/recipes/starship.json) | A starship in orbit with blue sparks at the caret. |
| [Whale Fall](https://fly-pluche.github.io/agent-bubbles/themes/whale-fall/) · [JSON](examples/recipes/whale-fall.json) | A whale in shafts of light and bubbles that rise as you type. |
| [Tokyo Rain](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-rain/) · [JSON](examples/recipes/tokyo-rain.json) | Neon edges light up as rain falls over the skyline. |
| [Kyoto Autumn](https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/) · [JSON](examples/recipes/kyoto-autumn.json) | A torii gate at sunset, warm paper and swirling maple leaves. |
| [Firefly Forest](https://fly-pluche.github.io/agent-bubbles/themes/firefly-forest/) · [JSON](examples/recipes/firefly-forest.json) | A moonlit forest with fireflies and golden typing sparks. |
| [Liquid Glass](https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/) · [JSON](examples/recipes/liquid-glass.json) | Translucent surfaces and prismatic glints around the cursor. |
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

Switch to original MIT SVG portraits (`--mascot builtin-svg`) or drop in your own PNG / WebP / GIF pack ([custom-character-pack.json](examples/custom-character-pack.json)).

---

<a id="desktop" name="desktop"></a>

## 🖥️ Desktop CLI Usage

Use `doctor` to inspect installed apps and debug connections, `setup --backup` to auto-detect, snapshot, and apply in one step, or `launch` to start or reuse the desktop app with its saved recipe. If the app is already running without debugging, save your work and quit it before launching. Use `--app-path` for a custom install.

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --backup
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
node bin/cli.mjs backup
node bin/cli.mjs restore
```

**Optional Antigravity login service.** `install-autostart` registers a watcher that tries to restore your theme on app launches, post-update restarts and windows restored after a macOS reboot. By default the watcher can restart Antigravity shortly after launch. The commands below install, check and remove the service respectively. Run only the one you need.

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs doctor --target antigravity
node bin/cli.mjs uninstall-autostart
```

The service follows the recipe saved by Studio. Pass a theme option such as `--preset winter-snow` at install time to save a new recipe. Use `--dry-run --json` to preview the registration. Uninstalling preserves saved recipes.

For the same behavior in the foreground, run `node bin/cli.mjs watch --auto-relaunch --defer-codex-theme`. During a short startup window the watcher can restart a newly opened Antigravity once with local CDP enabled, leaving the signed app bundle intact. It exempts older processes and processes with detected active conversation writes. It gives `antigravity-codex-theme` time to handle startup and yields windows already managed by that integration.

Keep `watch` running to recover after reloads, new windows and app restarts with debugging enabled. Without theme flags it follows the recipe saved for each host in Studio. Ctrl+C stops recovery. Add `--clean-on-stop` to remove the standalone theme on exit.

**Apply and remove.** `inject` and `clean-inject` act on the current debugging session. For persistence, enable custom CSS/JS in `antigravity-codex-theme`. Local Studio’s **Apply to Antigravity** writes theme blocks to the plugin’s user files. **Restore default** or `uninstall-codex-theme` removes those blocks. In each pair below, the second command undoes the first.

```sh
node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
node bin/cli.mjs clean-inject --target dsh --port 9224

node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
node bin/cli.mjs uninstall-codex-theme
```

---

<details>
<summary>⚙️ Advanced: Web SDK, Custom Avatars, CLI &amp; Development</summary>

### Self-host Studio

Run `npm run build:studio` from a source checkout to generate the static site in `dist-studio/`. The repository includes a GitHub Pages workflow at `.github/workflows/pages.yml`. Local Studio copies links to the public Online Studio by default. Online Studio uses its current site. To share from your own deployment, set `AGENT_BUBBLES_SHARE_BASE=https://example.com/subdir/` before starting a local preview or building the static site. Substitute the Studio root URL your recipients can access. Use an absolute HTTP(S) address without credentials, a query or a fragment.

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
node bin/cli.mjs export-native --target codex --mode dark --recipe examples/recipes/night-sakura-velvet.json
node bin/cli.mjs export-native --target opencode --recipe examples/recipes/night-sakura-velvet.json --out night.json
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

<a id="credits" name="credits"></a>

## Credits & License

- **Source code & original SVG portraits** ([chibi-svg.mjs](src/personas/chibi-svg.mjs)): [MIT License](LICENSE).
- **Default `builtin-chibi` WebP pack** (`assets/chibi/`): credited to [AI Gijinka Gallery](https://genderswapai.com/zh-CN/ai-gijinka) (ZipZipPipe / CrossPet style). The project has no separate redistribution license on file for these images. See [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md) for details. Use `--mascot builtin-svg` for original portraits or supply your own pack.

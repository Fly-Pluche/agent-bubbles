# Agent Bubbles

Agent Bubbles styles AI conversations from one portable JSON recipe. Start with one of seven presets, then independently mix the surface material, color & true opacity, glass blur, backdrop particles, typing effects, ornaments, main composer, model companions, and scope. The same recipe runs in any browser, the built-in Customizer Studio, and Antigravity.

![Agent Bubbles Customizer Studio — Dark Mode live preview with modular inspector, QQ Chibi velvet bubbles, starlight backdrop, and typing sparkles](docs/hero-studio.png)

## Presets Showcase / 预设风格一览

Start from any of the **7 built-in presets** (Light & Dark modes) and customize every layer freely:

![Six flagship presets rendered live: QQ Chibi, Winter Snow, Sakura Breeze, Cyber Neon, Pixel Retro, and Paper Journal](docs/presets-showcase.png)

## Quickstart / 快速开始

From this checkout, with **Node.js 22.13 or later**, start the zero-dependency Studio on macOS, Windows or Linux. 进入项目目录，使用 **Node.js 22.13 或更高版本**运行以下命令，即可在本地试用，无需安装 npm 依赖或 Antigravity。

```sh
npm run preview
```

Open the address printed in your terminal. Select **Import recipe** and open `examples/recipes/sakura-glass-caret.json`. Type in the preview to see petals at the caret, then change the bubble opacity. **Export recipe** saves the mix, including uploaded artwork and model rules.

打开终端显示的本地地址，切换到**简体中文**。点击**导入配方**，选择 `examples/recipes/sakura-glass-caret.json`，在预览框中输入文字即可看到光标处的花瓣。拖动气泡不透明度滑块可单独改变背景材质。点击**导出配方**保存你的搭配。

![Modular mix-and-match recipes: Cyber Frosted Snow, Sakura Glass Caret, and Minimal Focus Composer](docs/recipe-gallery.png)

## Recipe gallery / 配方示例

Open any of these JSON files in Studio or pass the path to the CLI with `--recipe`. 导入后可以逐项调整，观察每个设置如何改变同一段对话。

| Importable recipe / 配方 | What to try / 观察点 |
| --- | --- |
| [Cyber Frosted Snow / 霓虹雪夜](examples/recipes/cyber-frosted-snow.json) | Cyber Neon at 65% opacity and 12 px blur, with snowfall, sparkles and a persona tail. 在霓虹气泡和角色尾饰旁输入文字，会同时看到背景落雪与打字星芒。 |
| [Sakura Glass Caret / 樱花光标](examples/recipes/sakura-glass-caret.json) | Sakura Breeze at 75% opacity and 10 px blur. Petals fall behind the chat and burst at the caret. 在不同位置输入，观察光标处的花瓣。 |
| [Minimal Focus Composer / 专注输入框](examples/recipes/minimal-focus-composer.json) | iMessage with strict assistant restraint, a glowing pill composer and one fixed Claude companion. 点击胶囊形输入框查看聚焦光晕，切换模型时仍显示 Claude。 |
| [Retro Arcade Pop / 像素街机](examples/recipes/retro-arcade-pop.json) | Pixel Retro with starlight and pixel-pop keystrokes. Custom rules map `arcade-mage` to Qwen and `arcade-pilot` to Grok. 切换千问与 Grok，观察模型配色和角色。 |

## Build a recipe

```sh
node bin/cli.mjs list
node bin/cli.mjs export-recipe --preset cyber-neon --scope bubbles+composer \
  --opacity 0.65 --blur 10 --backdrop snowfall --typing-fx sparkles \
  --tail persona-chibi --out recipe.json
node bin/cli.mjs build --recipe recipe.json --out dist --target antigravity
```

Each file may be a partial recipe. Omitted settings inherit from the selected preset. CLI flags override the file's values. Use `--wallpaper <image-file>` to embed a local image, or supply an HTTP(S) image URL. A global surface knob applies to every role that inherits it. For example, this recipe gives the user bubble a separate opacity while assistant and composer surfaces keep the global value.

```json
{
  "schemaVersion": 2,
  "basePreset": "paper-journal",
  "surface": { "opacity": 0.75, "user": { "opacity": 0.45 }, "blur": 8 },
  "ornaments": { "cornerCharm": "washi-tape", "composerTop": "persona-ears" },
  "typingFx": { "effect": "sakura-burst", "anchor": "caret" },
  "mascot": {
    "modelBindings": [{ "id": "qwen", "match": ["qwen", "/^qw-[0-9]+$/i"] }]
  },
  "policy": { "scope": "bubbles+composer", "assistantRestraint": "balanced" }
}
```

| Recipe section | What it controls |
| --- | --- |
| `surface` | Shape, border, palette, model/custom/neutral colors, fill and border opacity, glass blur, and per-role overrides. |
| `backdrop` | Static background, particle field, intensity and wallpaper treatment. An explicit snowfall selection enables the custom field on Antigravity. |
| `typingFx` | Typing and send bursts, intensity, palette, and anchoring. Editors without a measurable caret use the composer rim. |
| `ornaments` | A tail, clipped inner overlay, corner charm and composer-top ornament. |
| `mascot` | Per-model or single character, state images, placements, size, nameplate and motion. Built-in rules cover Gemini, Claude, ChatGPT and DeepSeek. Add Qwen, Grok, Kimi or your own model in the Studio. |
| `policy` | Bubble/composer scope, assistant restraint, one mascot per turn and dialog quieting. |

### Composer and mascot controls / 输入框与人偶参数

A recipe can define up to 32 custom model bindings, each with up to 16 match rules. Keywords and regex sources may contain up to 120 characters. Use keywords to match longer host text. Regex rules run on model labels up to 256 characters and reject nested repetition and complex alternatives.

Set `policy.scope` to `bubbles+composer` or `composer-only` to see input-box changes. In Studio, disable the radius or minimum-height override to return to the theme's sizing. For a live JSON update, set the override to `null`.

| Recipe field | CLI option | Values and behavior |
| --- | --- | --- |
| `surface.composer.radius` | `--composer-radius` | 0–36 px. Omit to follow the chosen shape. |
| `surface.composer.minHeight` | `--composer-min-height` | 40–180 px. Omit to use the host or theme's minimum. |
| `surface.composer.focusGlow` | `--composer-focus-glow` | 0–1. The default is 0.25. Zero removes the colored focus glow. |
| `mascot.singlePersona` | `--single-persona` | A built-in or registered model ID. Use with `--mascot-bind single` to display that character for every model. |
| `policy.quietOnDialog` | `--quiet-on-dialog` | `true` (default) or `false`. Quiet composer decorations when a host dialog opens. |
| `policy.dedupeTurnMascot` | `--dedupe-turn-mascot` | `true` (default) or `false`. Limit repeated assistant badges within a turn. |

```sh
node bin/cli.mjs export-recipe --preset imessage --scope bubbles+composer --composer-radius 30 --composer-min-height 60 --composer-focus-glow 0.5 --mascot-bind single --single-persona claude --quiet-on-dialog true --out focus.json
```

Studio's **Copy command** targets a POSIX shell on macOS/Linux or PowerShell on Windows. For custom model rules, uploaded images or other file-only settings, use the recipe file named by Studio. After editing a saved mix, export the new recipe before using its file-based command.

The legacy `--skin`, `--persona`, `--scope`, `--mode`, `--status`, `--snowfall` and `--character-pack` flags remain available. The default install scope is `bubbles-only`. The Studio starts with `bubbles+composer` so you can try typing effects immediately.

## Persistent Antigravity installation / 持久安装

On macOS, Windows or Linux, install the `antigravity-codex-theme` host first and open Antigravity. In Studio, choose **Apply to Antigravity** to save and install the current recipe. If Studio only finds a user directory, it reports the destination. To load those files on launch, install the host and enable custom CSS and JS.

在三种系统上都可以先安装 `antigravity-codex-theme`，开启自定义 CSS 与 JS，再从 Studio 点击**一键应用到 Antigravity**。宿主未安装时，Studio 会报告文件写入的位置。使用宿主可在重启后继续加载主题，也可以用下节的 `inject` 临时加载导出的配方。

To install directly from the terminal, run:

```sh
node bin/cli.mjs install-codex-theme --recipe examples/recipes/cyber-frosted-snow.json
```

This adds a marked block to each of `user/custom.css` and `user/custom.js` inside `~/.gemini/antigravity/codex-theme/`. The host applies them when it next loads custom styles and scripts. If changes do not appear, check that the host's `modules.customCss` and `modules.customJs` are enabled and safe mode is off. Re-run the command with different flags to update, or remove just these blocks:

```sh
node bin/cli.mjs uninstall-codex-theme
```

Both commands accept `--user-dir <directory>` for a custom location. Add `--scope bubbles+composer` to theme the composer. With `--persona auto`, the runtime reads host model information and falls back to Gemini. The live metrics pill or the visible cancel control supplies the session status.

## Standalone Antigravity / 临时注入

Fully quit Antigravity, then launch it with a local debugging port using the command for your platform. Open a chat window. 完全退出 Antigravity，按系统选择下列命令启动，再打开聊天窗口。此方式无需安装主题宿主。

| Platform | Launch command | Default port file location |
| --- | --- | --- |
| macOS (Terminal) | `open -a Antigravity --args --remote-debugging-port=0` | `~/Library/Application Support/Antigravity/DevToolsActivePort` |
| Windows (PowerShell) | `& "$env:LOCALAPPDATA\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=0` | `%APPDATA%\Antigravity\DevToolsActivePort` |
| Linux (shell) | `antigravity --remote-debugging-port=0` | `$XDG_CONFIG_HOME/Antigravity/DevToolsActivePort` or `~/.config/Antigravity/DevToolsActivePort` |

Substitute the path to your installed executable if it differs from the example. From the Agent Bubbles checkout, apply a recipe to the open workbench windows, or remove the standalone theme with the second command.

```sh
node bin/cli.mjs inject --recipe examples/recipes/cyber-frosted-snow.json
node bin/cli.mjs clean-inject
```

The adapter reads Antigravity's local `DevToolsActivePort` file. Supply `--port-file <file>` for a custom profile. Reloading a window clears its standalone theme, so run `inject` again after a reload. 如果启动路径或用户配置目录不同，请替换为实际路径。窗口刷新后需要重新注入，可用 `clean-inject` 移除本次注入。

The live handle supports `window.__AGENT_BUBBLES__.setPersona('deepseek')`, `setSkin`, `setStatus`, and `destroy`. The declared compatibility targets are Antigravity 2.30.0+ and, for persistent installation, antigravity-codex-theme 1.4.0+. [Compatibility manifest](theme-pack.json)

### Native host integration

Generate a payload on the **Node side** and pass its CSS and JavaScript to the host's existing style injector and custom script runner:

```js
import { getCodexThemeIntegrationPayload } from 'agent-bubbles/adapters/codex-theme';

const { css, js } = getCodexThemeIntegrationPayload({
  skin: 'winter-snow', persona: 'auto', scope: 'bubbles-only',
});
```

The script registers teardown through the host's `ctx.onCleanup`. The [host integration example](examples/codex-theme-host-integration.mjs) shows how to append both strings to a boot payload.

## Use in your own chat

Tag the elements you want to theme and place them inside a common root:

```html
<section id="chat">
  <p data-ab-role="user">Explain this patch.</p>
  <article data-ab-role="assistant">It adds a retry after a timeout.</article>
  <form data-ab-role="composer"><textarea aria-label="Message"></textarea></form>
</section>
```

Build the stylesheet and standalone runtime from the checkout:

```sh
node bin/cli.mjs build --target generic --skin imessage --out dist
```

Serve `dist/agent-bubbles.css` in a stylesheet link. Choose **one** way to mount the controller:

- Load `dist/agent-bubbles.js` as a deferred script. It uses the settings captured in `dist/theme-pack.resolved.json`.
- For a component with its own lifecycle, import the browser-safe engine and mount it yourself. Package import paths in these examples assume the checkout is installed as a local package (`npm install /path/to/agent-bubbles`).

```js
import { createBubbleEngine } from 'agent-bubbles/engine';

const chat = createBubbleEngine(document.querySelector('#chat'), {
  skin: 'imessage', persona: 'claude', scope: 'bubbles+composer',
});
chat.mount();
chat.setStatus('thinking');
chat.setSkin('winter-snow');
// On component unmount:
chat.destroy();
```

The full bundle supports live switching across every preset. Use `chat.setPreset(id)` for a fresh preset, `chat.applyRecipe({ typingFx: { effect: 'pixel-pop' } })` for a partial update and `chat.getRecipe()` to export the current settings. Hosts that only need a fixed set of features can use `--lean` or `{ lean: true }` when building or installing. A lean runtime rejects a live update that requests an omitted module. Rebuild with that module or use the full bundle for unrestricted switching. Use the Node entry point `agent-bubbles` to call `compileThemeCss`, `compileRuntimeScript`, `buildArtifacts`, or `getThemePackManifest`. Run `node bin/cli.mjs list` for the installed catalog and `--help` for CLI flags.

## Bring your own character / 模型人偶与自定义角色包

![Per-model transparent Q-version chibi companions for Gemini, Claude, ChatGPT, and DeepSeek with live state expressions](docs/personas.png)

A state-specific image wins over the persona's default image. Slots without either use the original expression. The following pack expects both image files next to the JSON:

```json
{
  "customAvatars": {
    "gemini": {
      "default": "./cat.png",
      "thinking": "./cat-thinking.gif"
    }
  }
}
```

Use the included working pack to build or install:

```sh
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
node bin/cli.mjs install-codex-theme --character-pack examples/custom-character-pack.json
```

`loadCharacterPack(path)` reads local PNG, WebP, GIF and SVG files relative to the pack directory and inlines their bytes as image data URIs. HTTP(S) and supported image data URIs also work directly. Remote assets load when displayed. In a web app, pass the persona-keyed map as `customAvatars` or call `chat.setCustomAvatars(map)`. The Playground uploader previews a local image in the selected persona's slot.

## Development

```sh
npm run check
npm test
```

Browser-safe recipe normalization, signals, slots and lifecycle management live in `src/core/`. The seven recipes are in `src/presets/`, with visual modules in `src/modules/` and Antigravity DOM discovery in `src/adapters/`. The Node compiler links the same browser modules into a self-contained IIFE and embeds the character assets for installation. Tests use temporary installations. The rendered integration test runs with a detected Chromium browser or the executable specified by `CHROME_BINARY`.

The legacy skin stylesheets and `readSkinCss()` remain compatibility entry points. The `agent-bubbles/effects/{snow,frost,sakura,sparkle}` package exports also remain available to existing integrations. New recipes can select those effects through their module fields. For the contribution workflow and version history, see [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

## Artwork & Credits / 素材出处

| Asset / 素材 | Source and attribution / 来源 |
| --- | --- |
| Source code and original SVG portraits | MIT © 2026 agent-bubbles contributors. The project draws the `builtin-svg` portraits in [chibi-svg.mjs](src/personas/chibi-svg.mjs). |
| Default `builtin-chibi` pack | The 13 WebP portraits in `assets/chibi/` are credited to the AI Gijinka / Q-version fan-art gallery. Their community designs draw on the ZipZipPipe / CrossPet style. 默认 WebP 角色头像的出处为 [AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)。 |
| Demo fixtures / 演示素材 | The project supplies the generated/original [persona sheet](docs/personas.png) and [example PNG/GIF avatars](examples/avatars/) as demo fixtures. |

Switch to **Built-in SVG** in Studio or use `--mascot builtin-svg`. To use your own images, import a custom character pack. 默认 Q 版立绘可以随时换为原创 SVG 或自定义角色包。源码与原创 SVG 使用 MIT 许可，WebP 头像的来源、文件对应关系及授权记录见 [素材说明](assets/chibi/ATTRIBUTION.md)。

## License

See the [MIT license](LICENSE) for the source code and original SVG portraits. When redistributing built assets, include the license text and the credits for any embedded community artwork.

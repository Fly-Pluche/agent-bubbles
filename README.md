# Agent Bubbles

Agent Bubbles styles AI conversations from one portable JSON recipe. Start with one of seven presets, then change the surface, backdrop, typing effects, ornaments, model companions and scope independently. The same recipe runs in a browser, the Customizer Studio, Antigravity, Codex Desktop and DSH Harness Desktop.

## Quickstart / 快速开始

From this checkout, with **Node.js 22.13 or later**, start the zero-dependency Studio on macOS, Windows or Linux. 进入项目目录，使用 **Node.js 22.13 或更高版本**运行以下命令，即可在本地试用，无需安装 npm 依赖或 Antigravity。

```sh
npm run preview
```

Open the address printed in your terminal. Select **Import recipe** and open `examples/recipes/sakura-glass-caret.json`. Type in the preview to see petals at the caret, then change the bubble opacity. **Export recipe** saves the mix, including uploaded artwork and model rules.

打开终端显示的本地地址，切换到**简体中文**。点击**导入配方**，选择 `examples/recipes/sakura-glass-caret.json`，在预览框中输入文字即可看到光标处的花瓣。拖动气泡不透明度滑块可单独改变背景材质。点击**导出配方**保存你的搭配。

![The same conversation with its base appearance, a changed surface, then added effects and a mascot.](docs/recipe-gallery.png)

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

## Codex Desktop and DSH Harness Desktop / 桌面聊天主题

Select **Target host** in Studio’s **CLI & recipe** section to copy the launch and injection commands for your system. Fully quit the desktop app, launch it with a local debugging port, and open a conversation. From this checkout, run the corresponding injection command below. Reloading the window clears the theme.

在 Studio 的 **CLI 与配方** 中选择目标宿主，可复制当前系统的启动命令和当前配方的注入命令。先完全退出目标应用，再用调试端口启动并打开一个聊天窗口。在项目目录运行下方对应命令即可应用。窗口刷新后需重新注入。

| Platform / 平台 | Codex Desktop | DSH Harness Desktop |
| --- | --- | --- |
| macOS | `open -a "/Applications/ChatGPT.app" --args --remote-debugging-port=9223` | `open -a "/Applications/DSH Desktop.app" --args --remote-debugging-port=9224` |
| Windows (PowerShell) | `& "C:\path\to\Codex.exe" --remote-debugging-port=9223` | `& "C:\path\to\DSH Desktop.exe" --remote-debugging-port=9224` |
| Linux | `/path/to/codex-desktop --remote-debugging-port=9223` | `/path/to/dsh-desktop --remote-debugging-port=9224` |

Windows and Linux commands illustrate the flags for a compatible Electron desktop build. Substitute the path of your installed desktop executable. Windows 和 Linux 示例中的路径需要替换为实际安装的桌面程序路径。

```sh
node bin/cli.mjs inject --target codex --port 9223 --preset cyber-neon --scope bubbles+composer
node bin/cli.mjs inject --target dsh --port 9224 --preset qq-chibi --scope bubbles+composer

node bin/cli.mjs clean-inject --target codex --port 9223
node bin/cli.mjs clean-inject --target dsh --port 9224

node bin/cli.mjs build --target codex --out dist-codex
node bin/cli.mjs build --target dsh --out dist-dsh
```

For an automatically allocated port, launch with `--remote-debugging-port=0` and omit `--port` from the CLI. The injector looks for `DevToolsActivePort` in the selected app’s profile, then tries its default port. The profile names are `Codex` and `dsh-desktop`, under `~/Library/Application Support` on macOS, `%APPDATA%` on Windows and `$XDG_CONFIG_HOME` (default `~/.config`) on Linux. For a custom profile, pass `--port-file <path>`. Results count updated, skipped and failed windows separately.

使用随机端口时，以 `--remote-debugging-port=0` 启动，注入时省略 `--port`。程序先读取对应宿主配置目录里的 `DevToolsActivePort`，再尝试宿主默认端口。自定义配置目录可用 `--port-file` 指定端口文件。注入与清理均通过本机 CDP 操作页面，应用包和用户配置文件保持只读。

### Renderer signals / 聊天界面识别依据

The Node entry point `agent-bubbles/adapters/cdp` exports `injectIntoHost`, `injectIntoCodex`, `injectIntoDsh` and `injectIntoAntigravity`. For example, `await injectIntoDsh({ port: 9224, clean: true })` returns the per-window results. The browser entry points `agent-bubbles/adapters/codex` and `agent-bubbles/adapters/dsh` export `attachRuntime`.

The selectors below come from the installed macOS builds. CDP checks the page URL, the renderer’s document marker and a mounted chat surface before applying a theme. Chromium tests exercise matching and cleanup against fixtures based on these renderers. 下表来自 macOS 安装包的只读核验。注入同时核对窗口网址、页面标记、聊天组件，工具卡片和审批界面保留宿主原样。

| | Codex Desktop 26.1123.101703 | DSH Desktop 0.14.0 |
| --- | --- | --- |
| Page / 页面 | `app://-/`, `meta[name="codex-primary-runtime-preload"]`, chat under `#root` | `dsh-app://app/`, `meta[name="apple-mobile-web-app-title"][content="DSH"]`, chat under `#root` |
| Scroll and user / 滚动区与用户消息 | `[data-app-action-timeline-scroll]`, `[data-user-message-bubble]` | `[data-conversation-scroll]`, `[data-chat-flow-kind="user"] [data-message-bubble]` |
| Reply / 回复正文 | `[data-local-conversation-final-assistant] [data-markdown-text-style="assistant-message"]` | `[data-chat-flow-kind="assistant-step"]` → `.hWmORq_body > ._markdown_rve47_5`, or the reply body’s `[data-text-interaction-source]` marker. |
| Composer and quiet controls / 输入区与避让 | `[data-codex-composer-root]`, `[data-composer-input]`, `[data-codex-approval-surface]`, `[data-question-for-user]` | `[data-composer-card]`, `[data-composer-input]`, `[data-approval-key]`, `[data-question-key]`, `[data-plan-review-key]` |
| Model and appearance / 模型与外观 | `[data-model-selection-label]`, `html[data-theme]`. Auto fallback / 默认角色 `chatgpt`. | `[data-model-id]`, `body[data-ds-dark-theme]`. Auto fallback / 默认角色 `deepseek`. |

Codex anchors particles to the timeline’s stationary `[data-request-input-activity-root]` when present. A visible Stop button or `data-talvt-turn-state="in_progress"` signals activity. A final turn state or the disappearance of the running signal marks completion. DSH reads the running indicator and turn-tail/error rows. Codex can identify a turn from its English or Chinese model-change notice. DSH can identify a historical model after the user opens that turn’s usage details. Neither adapter reads ordinary chat text to guess the model.

Codex 优先把粒子挂在滚动区的固定外层，读取停止按钮、轮次状态和错误提示。中英文模型变更提示可标识该轮使用的模型。DSH 读取运行标记、轮次末尾和错误行。打开某轮用量详情后，适配器可记住该轮显示的模型。工具输出、审批卡、差异视图与菜单不会被当成回复正文。

Codex’s main process is packaged in `app.asar`. Its primary HTML and renderer chunks are in the adjacent `webview.asar`. DSH ships the renderer and its client plugins in `app.asar`. DSH’s bundled `@deepseek-ai/dsh-client-ui-theme` documents `ctx.theme.register` for a plugin’s theme tokens and icons. Client plugins can also bundle styles tied to their own lifecycle. The desktop patch lists enabled plugins. Agent Bubbles uses CDP for the complete recipe, including typing effects and mascots.

Codex 的聊天页面位于 `webview.asar`。DSH 在 `app.asar` 中同时提供界面和插件。其主题插件允许通过 `ctx.theme.register` 注册颜色令牌、替换图标，插件随包加载的 CSS 会在插件卸载时移除。Agent Bubbles 通过 CDP 临时加载完整配方，包含打字特效与人偶。选择器实现见 [Codex adapter](src/adapters/codex/attach.mjs) 和 [DSH adapter](src/adapters/dsh/attach.mjs)。

### Native Antigravity host integration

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

## Bring your own character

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

Browser-safe recipe normalization, signals, slots and lifecycle management live in `src/core/`. The seven recipes are in `src/presets/`, with visual modules in `src/modules/` and desktop host discovery in `src/adapters/`. The Node compiler links the same browser modules into a self-contained IIFE and embeds the character assets for installation. Tests use temporary installations. The rendered integration test runs with a detected Chromium browser or the executable specified by `CHROME_BINARY`.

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

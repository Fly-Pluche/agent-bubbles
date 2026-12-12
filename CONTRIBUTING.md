# Contributing / 参与贡献

## Share a theme / 投稿主题

[Explore the theme market / 浏览主题市场](https://fly-pluche.github.io/agent-bubbles/market/)

Choose **Remix** on a theme to open its recipe in Studio. If your submission adapts that theme, include its original ID from the preview URL (for example, `sakura` in `themes/sakura/`). Review the public issue form before posting. Maintainers verify the recipe, credits, permissions and preview before including an entry in the market.

在主题下点击「改同款」打开工作台。如果投稿是改编作品，请注明试玩地址中的原作 ID，例如 `themes/sakura/` 中的 `sakura`。提交前请检查公开表单。维护者核实配方、署名、授权和预览效果后再决定是否收录。

Use [Online Studio](https://fly-pluche.github.io/agent-bubbles/) to edit a theme and export its JSON. No desktop setup is needed. Import the file again, type in the sample chat and check the result. To start from a file, try [Sakura Glass Caret](examples/recipes/sakura-glass-caret.json) or this small recipe.

打开[在线工作台](https://fly-pluche.github.io/agent-bubbles/)，调整主题后导出 JSON。把文件重新导入，用示例对话试打几行，确认效果。无需安装桌面主题。也可从[樱花光标](examples/recipes/sakura-glass-caret.json)或以下配方开始。

```json
{
  "schemaVersion": 2,
  "basePreset": "sakura-breeze",
  "typingFx": { "effect": "sparkles", "anchor": "caret" },
  "policy": { "scope": "bubbles+composer" }
}
```

| Route / 方式 | What to submit / 提交内容 |
| --- | --- |
| [Theme issue / 主题投稿表单](https://github.com/Fly-Pluche/agent-bubbles/issues/new?template=theme.yml) | Paste the JSON and describe how to see the effect. 粘贴配方，说明预览时如何看到效果。 |
| Pull request | Add one JSON file in `examples/recipes/`, e.g. `rose-mist.json`. Use lowercase letters, digits and hyphens. No README edits needed. 在示例目录添加一个 JSON 文件，文件名仅使用小写英文字母、数字和连字符，无需改 README。 |

Include the theme name, public credit, source and license in the issue or PR description. Use built-in assets for the shared example. Keep private model names, paths, embedded images, remote image URLs and real conversations out of public submissions. A submitted recipe can be imported without being listed in Studio.

在 Issue 或 PR 描述里写明主题名、公开署名、来源和许可。分享示例请使用内置素材。请勿提交私有模型名、个人路径、内嵌图片、外部图片链接或真实聊天记录。新配方可以直接导入，工作台主题目录另行维护。

From a source checkout with Node.js 22.13+, run `npm run preview` and open the printed address. Studio supports English and 简体中文. CI checks example JSON on pull requests for strict validation, import, export and sharing. To check a new recipe locally, run the following tests.

使用 Node.js 22.13+，在仓库根目录运行 `npm run preview`，打开终端显示的地址。提交 PR 后，CI 会严格校验配方并检查导入、导出和分享。可在本地先运行以下测试。

```sh
node --test tests/gallery.test.mjs tests/share-and-online-studio.test.mjs
```

## Add a built-in preset / 添加内置预设

To add a **built-in preset**, follow `src/presets/winter-snow.mjs`: export a frozen recipe, register it in `src/presets/index.mjs`, and add its ID, English/Chinese labels and recipe to the `presets` array in `theme-pack.json`. Add its four-color swatch to the Studio’s `materials` table in `playground/swatches.mjs` and its labels to `playground/i18n.mjs`. If you expose a legacy skin ID as well, follow the forwarding stylesheets in `src/skins/` and update the `skins` array.

## Add a visual module / 添加视觉模块

| Kind | Small working example | Where to connect it |
| --- | --- | --- |
| Typing effect | `src/modules/typing-fx/pixel-pop.mjs` returns the color, spread, lift and timing for one particle. | Add its factory to `bursts` in `typing-fx.mjs` and its selectors to `typing-fx.css`. The shared layer handles caret placement, throttling and cleanup. |
| Backdrop | `src/modules/backdrop/snowfall.mjs` styles a particle and returns its animation duration in seconds. | Add the painter to `particles` in `backdrop.mjs` and its animation to `backdrop.css`. The shared backdrop owns particle count and disposal. |
| Ornament | `src/modules/ornaments/sakura-twig.mjs` mounts a composer-top ornament and returns its cleanup function. | Choose a slot such as `cornerCharm` or `composerTop`, style its `data-ab-ornament` selector in `ornaments.css`, and register any JavaScript mount in `interactive` in `svg-ornaments.mjs`. CSS-only ornaments use the shared layer directly. |

Register each public ID in `src/core/registry.mjs` and the matching catalog in `theme-pack.json`. Include English and Chinese labels in `playground/i18n.mjs` following the adjacent entries. For a new JavaScript effect file, add its ID to `effectLeaves` in `src/core/inline-bundle.mjs` so lean builds can omit it. Use local static imports for browser modules. Exercise the new ID in a recipe and check that switching to another effect or destroying the engine removes its layer and listeners.

在运行时注册表和公开清单中使用同一个模块 ID，再补齐中英文名称。用一份小配方验证模块在启用、切换、销毁时的表现。涉及浏览器交互的改动应覆盖实际 DOM 效果。

## Verify / 验证

```sh
npm run check
npm test
npm pack --dry-run
```

For rendered tests, install Chrome or Chromium. Set `CHROME_BINARY` to its executable if automatic detection misses it. Installer tests use a temporary directory. When testing the CLI installer yourself, direct `--user-dir` to a temporary directory as well.

# Contributing / 参与贡献

Use Node.js 22.13 or later. From a checkout, run `npm run preview` and open the printed address. Switch between English and 简体中文 in Studio. You can develop against the browser preview without installing a desktop theme.

## Add a recipe / 添加配方

For a shareable mix, copy one JSON file from `examples/recipes/`, choose a `basePreset`, and include only the settings your mix overrides. Set `policy.scope` to `bubbles+composer` if it uses typing effects. Import the JSON into Studio, type in the composer and export it again. Add a short gallery row to the README describing what to try.

从 `examples/recipes/` 选一个接近的示例，修改基础预设及需要覆盖的字段。在 Studio 中导入并试打几行文字，确认导出的 JSON 能还原同一效果。示例目录下的每个 JSON 都会接受严格校验。

To add a **built-in preset**, follow `src/presets/winter-snow.mjs`: export a frozen recipe, register it in `src/presets/index.mjs`, and add its ID, English/Chinese labels and recipe to the `presets` array in `theme-pack.json`. Add its four-color swatch to the Studio’s `materials` table in `playground/playground.mjs` and its labels to `playground/i18n.mjs`. If you expose a legacy skin ID as well, follow the forwarding stylesheets in `src/skins/` and update the `skins` array.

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

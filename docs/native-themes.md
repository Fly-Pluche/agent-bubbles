# 原生配色导出 / Native color export

**实验功能。** 在本地或在线 Studio 选择「导出配色」，选应用和明暗模式，复制或下载。导出仅生成文本，不连接桌面应用、不安装主题，也不修改设置。导入前请先备份当前主题。

**Experimental.** In local or online Studio, choose **Export colors**, select the app and appearance, then copy or download. Export only generates text. It leaves desktop apps and settings untouched. Save your current theme before importing.

## Codex Desktop

1. 在「设置 → 外观」中复制并保存已有的浅色或深色主题。
2. 在对应的明暗模式下选择「导入」，粘贴完整的单行 `codex-theme-v1:` 内容，包括前缀。若下载了 `.theme.txt`，打开文件并复制全部内容。
3. 检查正文、代码和增删行的颜色。若要恢复，重新导入备份。

In **Settings → Appearance**, copy and save the existing theme for the chosen mode. Use **Import** on the matching light or dark theme, then paste the entire line including `codex-theme-v1:`. Check prose, code and diff colors. Reimport the saved line to restore your previous colors.

[OpenAI 的外观设置 / OpenAI appearance settings](https://learn.chatgpt.com/docs/reference/settings) describes the import and copy controls. The export follows community [light](https://github.com/CosmicCoderDev/codex-themes/blob/main/desktop/share/hacker-light.theme.txt) and [dark](https://github.com/CosmicCoderDev/codex-themes/blob/main/desktop/share/muse-dark.theme.txt) samples. The wire format may change. This is separate from the Antigravity plugin named `codex-theme`.

## OpenCode 终端 / OpenCode terminal

1. 将下载的 JSON 文件放到 `~/.config/opencode/themes/`。如果目录还不存在，可以新建。遇到同名文件请先改名或备份。
2. 在终端中按 Ctrl+P，进入设置里的主题选项，选择文件名去掉 `.json` 后的名称。
3. 恢复时先选回原主题，再按需移除本次新增的文件。每次仅导出一种明暗模式，可分别保存浅色和深色文件。

Save the downloaded JSON in `~/.config/opencode/themes/`. Create the directory if needed and avoid replacing an existing file. Press Ctrl+P, open settings and select the theme by its filename without `.json`. To revert, switch back to your previous theme before removing your exported file. Each export contains one mode.

This targets [OpenCode V2 themes](https://opencode.ai/docs/themes/) with a complete base and a single hue palette. The implementation follows the [theme definitions](https://github.com/anomalyco/opencode/blob/941bcbe34bb3022d0887ae3a38fdd7d1d73ef759/packages/theme/src/tui/schema.ts) and [built-in theme structure](https://github.com/anomalyco/opencode/blob/941bcbe34bb3022d0887ae3a38fdd7d1d73ef759/packages/tui/src/theme/assets/v2/opencode.json) at revision `941bcbe`. Older clients that only read V1 may reject this file.

## 映射范围 / What carries over

使用配方的全局材质、颜色来源和指定模型计算静态配色。自动跟随模型时，导出使用材质的默认强调色。过于接近背景的强调色会向正文色调整。导出文件没有图片、会话、匹配规则、角色、动态效果或逐条消息的样式。若要还原完整的可编辑设计，请另存 Studio 的 `recipe.json`。

The export uses the global material, color source and explicitly selected model. Automatic model selection uses the material’s accent. Low-contrast accents shift toward the text color. Images, chat content, model rules, companions, animations and per-message styling are omitted. Keep a separate `recipe.json` for editing the full design.

已按公开样本与结构测试，尚未在真实客户端验证导入。Format and palette tests use published structures and examples. Import in real clients remains unverified.

## CLI 和模块 / CLI and module

从源码目录运行。Run from a checkout.

```sh
node bin/cli.mjs export-native --target codex --mode dark --preset sakura-breeze
node bin/cli.mjs export-native --target opencode --mode light --preset winter-snow --out snow-light.json
```

```js
import { exportNativeTheme } from 'agent-bubbles/native-theme';

const { text, filename } = exportNativeTheme(
  { basePreset: 'sakura-breeze' },
  { target: 'opencode', mode: 'dark' },
);
```

CLI 与模块默认导出 Codex 配色，使用配方指定的明暗模式。自动模式在 CLI 和模块中默认深色，Studio 则默认采用预览的明暗模式。

The CLI and module default to Codex and the recipe’s appearance. For automatic appearance they default to dark, while Studio uses the current preview mode.

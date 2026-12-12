# 原生配色与设计令牌导出 / Native Theme & Token Export

**仅导出静态配色与设计令牌。** `exportNativeTheme()` 与 `agent-bubbles export-native` 将任意 Agent Bubbles 配方转换为 9 种主流开发者与终端生态格式：Codex Desktop、OpenCode、VS Code / Cursor / Windsurf、Zed、原生 CSS Custom Properties、Tailwind CSS v4 `@theme`、Base16 YAML、Ghostty 与 Alacritty。导出过程**纯文本、零外部依赖、浏览器与 Node.js 通用**，不会连接桌面客户端、不会修改你的本地设置，也不会嵌入壁纸或角色图片。导入前请先备份当前主题。

**Static color & token export only.** `exportNativeTheme()` and `agent-bubbles export-native` convert any Agent Bubbles recipe into 9 developer and terminal ecosystem formats: Codex Desktop, OpenCode, VS Code / Cursor / Windsurf, Zed, plain CSS Custom Properties, Tailwind CSS v4 `@theme`, Base16 YAML, Ghostty, and Alacritty. Export is **text-only, zero-dependency, and browser + Node safe** — it never touches desktop apps, modifies local settings, or embeds images. Back up your current theme before importing.

## 支持的 9 种导出目标 / Supported Export Formats

| Target (`--target`) | 适用生态 / Ecosystem | 文件名后缀 / Filename | MIME Type | 说明 / Notes |
| --- | --- | --- | --- | --- |
| `codex` *(default)* | Codex Desktop | `*.theme.txt` | `text/plain; charset=utf-8` | 单行 `codex-theme-v1:{...}` 分享串 / Single-line Codex share payload |
| `opencode` | OpenCode TUI (V2) | `*.json` | `application/json; charset=utf-8` | OpenCode V2 单模式完整色阶 JSON / OpenCode V2 single-mode theme JSON |
| `vscode` | VS Code, Cursor, Windsurf | `*.vscode.json` | `application/json; charset=utf-8` | `workbench.colorCustomizations` JSON（含侧栏、输入框、按钮与 Chat 配色） |
| `zed` | Zed Editor (`v0.2.0`) | `*.zed.json` | `application/json; charset=utf-8` | Zed Theme Family v0.2.0 JSON（含表面层级、语法、终端与 `players`） |
| `css-vars` | 任意 Web / 框架 / Any web app | `*.tokens.css` | `text/css; charset=utf-8` | `:root` 或 `[data-theme="<slug>"]` 的 `--ab-*` CSS 变量 |
| `tailwind` | Tailwind CSS v4 | `*.tailwind.css` | `text/css; charset=utf-8` | 可直接贴入 `app.css` 的 `@theme { --color-chat-*: ...; }` 代码块 |
| `base16` | Base16 / Tinted Theming（Neovim、Helix、Vim、tmux 等） | `*.base16.yaml` | `application/yaml; charset=utf-8` | 标准 Base16 YAML 方案（`base00`–`base0F`，完整支持 `import-theme` 双向往返） |
| `ghostty` | Ghostty Terminal | `*.ghostty` | `text/plain; charset=utf-8` | 即拷即用 Ghostty 主题配置（背景、前景、光标、选区与 16 色 ANSI `palette`） |
| `alacritty` | Alacritty Terminal (`v0.13+`) | `*.alacritty.toml` | `application/toml; charset=utf-8` | Alacritty v0.13+ TOML 主题（`[colors.primary/cursor/selection/normal/bright]`） |

所有 9 种导出目标在浅色（`light`）和深色（`dark`）模式下都会自动校验 WCAG 2.1 AA（`>= 4.5:1`）前景/背景可读性，低对比度强调色会自动向正文色收敛。

All 9 targets verify WCAG 2.1 AA (`>= 4.5:1`) foreground/background contrast in both `light` and `dark` modes, automatically shifting low-contrast accents toward readable ink.

---

## 1. Codex Desktop (`codex`)

1. 在 Codex Desktop 的「设置 → 外观」中复制并保存已有的浅色或深色主题作为备份。
2. 在对应明暗模式下选择「导入」，粘贴完整的单行 `codex-theme-v1:` 内容（包含前缀）。
3. 检查正文、代码与增删 diff 颜色；如需恢复，重新导入备份即可。

In **Settings → Appearance**, copy and save your current theme first. Choose **Import** on the matching light or dark variant and paste the full single-line `codex-theme-v1:...` string. Re-import your saved backup to revert.

```sh
node bin/cli.mjs export-native --target codex --mode dark --preset sakura-breeze
```

> 参考 / References: [OpenAI appearance settings](https://learn.chatgpt.com/docs/reference/settings) and community [light](https://github.com/CosmicCoderDev/codex-themes/blob/main/desktop/share/hacker-light.theme.txt) / [dark](https://github.com/CosmicCoderDev/codex-themes/blob/main/desktop/share/muse-dark.theme.txt) samples. Separate from the Antigravity `codex-theme` plugin.

---

## 2. OpenCode 终端 / OpenCode Terminal (`opencode`)

1. 将导出的 JSON 保存到 `~/.config/opencode/themes/`（目录不存在可先新建，避免覆盖已有同名文件）。
2. 在 OpenCode 终端按 `Ctrl+P` 打开主题设置，选择去掉 `.json` 后缀的文件名。
3. 每次导出包含一种明暗模式，可分别导出 `light` 与 `dark` 两份文件。

Save the exported JSON into `~/.config/opencode/themes/`, press `Ctrl+P` in OpenCode, and select the theme by filename (without `.json`). Each export covers one appearance mode (`light` or `dark`).

```sh
node bin/cli.mjs export-native --target opencode --mode light --preset winter-snow --out ~/.config/opencode/themes/agent-bubbles-winter-snow-light.json
```

> 面向 [OpenCode V2 themes](https://opencode.ai/docs/themes/) 结构（revision `941bcbe`），仅读取 V1 的旧客户端可能拒绝此格式。

---

## 3. VS Code / Cursor / Windsurf (`vscode`)

导出包含完整 `workbench.colorCustomizations` 键的 JSON，涵盖编辑器、侧栏、活动栏、状态栏、面板、输入框、按钮、列表选中态、内置 AI Chat（`chat.requestBackground`、`chat.avatarBackground`、`chat.avatarForeground`、`chat.slashCommand*`）、终端 ANSI 色与 Git 装饰色。

Exports a ready-to-paste `workbench.colorCustomizations` JSON block covering editor, sidebar, activity bar, status bar, panel, inputs, buttons, lists, built-in AI Chat (`chat.requestBackground`, `chat.avatarBackground`, `chat.avatarForeground`, `chat.slashCommand*`), terminal ANSI colors, and Git decorations.

1. 运行导出命令或通过 SDK 生成 JSON：
   ```sh
   node bin/cli.mjs export-native --target vscode --mode dark --recipe examples/recipes/catppuccin-mocha.json
   ```
2. 打开 VS Code / Cursor / Windsurf 的 `settings.json`（命令面板 → `Preferences: Open User Settings (JSON)`），将 `"workbench.colorCustomizations"` 块粘贴并合并进去：
   ```json
   {
     "workbench.colorCustomizations": {
       "editor.background": "#1c1e2c",
       "editor.foreground": "#f1f2f2",
       "sideBar.background": "#191b27",
       "button.background": "#af99f5",
       "button.foreground": "#10131b",
       "chat.requestBackground": "#32304c",
       "chat.avatarBackground": "#af99f5",
       "chat.avatarForeground": "#10131b"
     }
   }
   ```
3. 如需按主题作用域限定（不覆盖其他主题），可将内部键值套在 `"[Default Dark Modern]": { ... }` 中。恢复时删除对应块即可。

To scope overrides to a single base theme, wrap the keys inside `"[Your Theme Name]": { ... }`. Remove the block to revert.

---

## 4. Zed 编辑器 / Zed Editor (`zed`)

导出符合 Zed Theme Family `v0.2.0` Schema（`$schema: "https://zed.dev/schema/themes/v0.2.0.json"`）的完整主题文件，包含 `background`、`surface.background`、`elevated_surface.background`、编辑器与行号、文本与强调色、边框、终端 ANSI、诊断状态、`players` 光标选区以及 `syntax` 语法高亮。

Exports a valid Zed Theme Family v0.2.0 JSON file (`$schema: "https://zed.dev/schema/themes/v0.2.0.json"`) with surface elevations, editor/gutter colors, text hierarchy, borders, terminal ANSI colors, diagnostics, `players` cursor/selection, and `syntax` highlights.

1. 将导出的 JSON 保存到 Zed 主题目录 `~/.config/zed/themes/`（macOS / Linux）：
   ```sh
   mkdir -p ~/.config/zed/themes
   node bin/cli.mjs export-native --target zed --mode dark --recipe examples/recipes/tokyo-night-storm.json --out ~/.config/zed/themes/agent-bubbles-tokyo-night-dark.json
   ```
2. 在 Zed 中打开主题选择器（`Cmd+K Cmd+T` 或 `Ctrl+K Ctrl+T`），搜索 `Agent Bubbles` 即可切换。
3. 恢复时切回原主题后删除该文件即可。

Open Zed's Theme Selector (`Cmd+K Cmd+T` / `Ctrl+K Ctrl+T`) and pick the `Agent Bubbles — ...` entry. Switch back and delete the file to revert.

---

## 5. 原生 CSS 变量 / Plain CSS Custom Properties (`css-vars`)

导出零依赖的 `--ab-*` CSS 设计令牌，默认包裹在 `:root { ... }` 中；传入 `slug` 选项时会生成安全的 `[data-theme="<slug>"] { ... }` 作用域块，方便多主题切换。

Exports copy-pasteable `--ab-*` CSS design tokens wrapped in `:root { ... }` by default, or scoped under `[data-theme="<slug>"] { ... }` when a `slug` option is supplied for multi-theme switching.

```sh
node bin/cli.mjs export-native --target css-vars --mode light --recipe examples/recipes/kyoto-autumn.json --out chat-tokens.css
```

```css
/* Agent Bubbles — Kyoto Autumn (light) · CSS Design Tokens */
:root {
  color-scheme: light;
  --ab-canvas: #f6eee1;
  --ab-surface: #ffffff;
  --ab-surface-elevated: #fffdf9;
  --ab-ink: #1e2127;
  --ab-muted: #656564;
  --ab-user-bg: #f3d7c6;
  --ab-user-ink: #1e2127;
  --ab-assistant-bg: #ffffff;
  --ab-assistant-ink: #1e2127;
  --ab-composer-bg: #fffdf9;
  --ab-composer-ink: #1e2127;
  --ab-accent: #ac4127;
  --ab-accent-ink: #ffffff;
  --ab-border: #dbd5ca;
  --ab-radius: 12px;
  --ab-blur: 2px;
}
```

在任意组件样式中直接引用 / Use directly in any stylesheet:

```css
.chat-user-bubble {
  background: var(--ab-user-bg);
  color: var(--ab-user-ink);
  border: 1px solid var(--ab-border);
  border-radius: var(--ab-radius);
}
```

---

## 6. Tailwind CSS v4 `@theme` (`tailwind`)

导出可直接粘贴进 Tailwind CSS v4 `app.css`（位于 `@import "tailwindcss";` 之后）的 `@theme` 令牌块，自动生成 `bg-chat-*`、`text-chat-*`、`border-chat-*`、`rounded-chat` 与 `backdrop-blur-chat` 等原子类。

Exports a drop-in Tailwind CSS v4 `@theme` block for `app.css` (after `@import "tailwindcss";`), unlocking utility classes such as `bg-chat-canvas`, `bg-chat-user`, `text-chat-user-ink`, `bg-chat-assistant`, `border-chat-border`, `rounded-chat`, and `backdrop-blur-chat`.

```sh
node bin/cli.mjs export-native --target tailwind --mode dark --recipe examples/recipes/starship.json --out chat-theme.css
```

```css
@import "tailwindcss";

/* Agent Bubbles — Starship (dark) · Tailwind CSS v4 @theme */
@theme {
  --color-chat-canvas: #101427;
  --color-chat-surface: #21263e;
  --color-chat-elevated: #2a2f45;
  --color-chat-ink: #f1f1f3;
  --color-chat-muted: #a6a8b1;
  --color-chat-user: #373763;
  --color-chat-user-ink: #f1f1f3;
  --color-chat-assistant: #21263e;
  --color-chat-assistant-ink: #f1f1f3;
  --color-chat-composer: #2a2f45;
  --color-chat-composer-ink: #f1f1f3;
  --color-chat-accent: #a697ff;
  --color-chat-accent-ink: #10131b;
  --color-chat-border: #45495c;
  --radius-chat: 7px;
  --radius-chat-composer: 9px;
  --blur-chat: 12px;
}
```

```html
<div class="bg-chat-canvas text-chat-ink p-4">
  <div class="bg-chat-user text-chat-user-ink rounded-chat border border-chat-border px-4 py-2">
    Hello from Agent Bubbles
  </div>
</div>
```

---

## 7. Base16 通用配色方案 / Base16 Scheme YAML (`base16`)

导出符合 Tinted Theming / Base16 规范的通用 YAML 方案（`system: "base16"`、`name`、`author: "Agent Bubbles"`、`variant: "dark" | "light"` 与完整的 `palette: base00..base0F`），所有色槽均保证 `base05`（前景）与 `base0D`（强调色）对 `base00`（背景）对比度 `>= 4.5:1`。该格式可直接接入 Neovim、Helix、Vim、Emacs、tmux 等 Base16 构建生态，也可通过 `agent-bubbles import-theme` / `importExternalTheme()` **无缝回导**为 Agent Bubbles 配方。

Exports a standards-compliant Base16 / Tinted Theming YAML scheme (`system: "base16"`, `name`, `author: "Agent Bubbles"`, `variant: "dark" | "light"`, and full `palette: base00..base0F`) with guaranteed `>= 4.5:1` contrast for `base05` (foreground) and `base0D` (accent) against `base00` (background). Use it with Neovim, Helix, Vim, Emacs, tmux, or any Base16 builder — and round-trip it straight back through `agent-bubbles import-theme` / `importExternalTheme()`.

1. 导出到 Tinted Theming / Base16 自定义方案目录（或本地任意 `.yaml` 路径）：
   ```sh
   mkdir -p ~/.config/tinted-theming/tinty/custom-schemes/base16
   node bin/cli.mjs export-native --target base16 --mode dark --recipe examples/recipes/starship.json --out ~/.config/tinted-theming/tinty/custom-schemes/base16/agent-bubbles-starship-dark.base16.yaml
   ```
2. 导出的 YAML 结构示例 / Example YAML output:
   ```yaml
   # Agent Bubbles — Starship (dark) · Base16 Scheme
   system: "base16"
   name: "Agent Bubbles — Starship Dark"
   author: "Agent Bubbles"
   variant: "dark"
   palette:
     base00: "#141932"
     base01: "#21263e"
     base02: "#3d3c6b"
     base03: "#5b5e70"
     base04: "#a6a8b1"
     base05: "#f1f1f3"
     base06: "#f7f7f8"
     base07: "#ffffff"
     base08: "#ff91a0"
     base09: "#ffab70"
     base0A: "#ffce82"
     base0B: "#65e6ac"
     base0C: "#5eead4"
     base0D: "#a697ff"
     base0E: "#c7afff"
     base0F: "#ffac93"
   ```
3. 如需验证导出 ↔ 导入往返 / Round-trip back into a recipe:
   ```sh
   node bin/cli.mjs import-theme ~/.config/tinted-theming/tinty/custom-schemes/base16/agent-bubbles-starship-dark.base16.yaml --out starship-roundtrip.json
   ```

---

## 8. Ghostty 终端 / Ghostty Terminal (`ghostty`)

导出可直接放入 Ghostty 主题目录的纯文本配色文件，包含 `background`、`foreground`、`cursor-color`、`cursor-text`、`selection-background`、`selection-foreground` 以及完整的 `palette = 0=#...` 到 `palette = 15=#...` 16 色 ANSI 调色板，前景/背景、光标文本与选区前景/背景均严格满足 `>= 4.5:1` 可读性。

Exports a drop-in Ghostty theme config containing `background`, `foreground`, `cursor-color`, `cursor-text`, `selection-background`, `selection-foreground`, and the complete 16-color ANSI `palette = 0=#...` through `palette = 15=#...`, with guaranteed `>= 4.5:1` contrast across foreground/background, cursor, and selection pairs.

1. 将导出的主题保存到 `~/.config/ghostty/themes/`（文件名即主题名，不强制扩展名或保留 `.ghostty` 均可）：
   ```sh
   mkdir -p ~/.config/ghostty/themes
   node bin/cli.mjs export-native --target ghostty --mode dark --recipe examples/recipes/whale-fall.json --out ~/.config/ghostty/themes/agent-bubbles-whale-fall-dark.ghostty
   ```
2. 在 `~/.config/ghostty/config`（macOS 也可使用 `~/Library/Application Support/com.mitchellh.ghostty/config`）中启用该主题：
   ```ini
   theme = agent-bubbles-whale-fall-dark.ghostty
   ```
   ```ini
   # Agent Bubbles — Whale Fall (dark) · Ghostty Theme
   background = #062c40
   foreground = #f0f2f4
   cursor-color = #46cadd
   cursor-text = #10131b
   selection-background = #18586c
   selection-foreground = #f0f2f4
   palette = 0=#1d4052
   palette = 1=#ff91a0
   palette = 2=#65e6ac
   palette = 3=#ffce82
   palette = 4=#88caff
   palette = 5=#c7afff
   palette = 6=#5eead4
   palette = 7=#f0f2f4
   palette = 8=#a6b4bc
   palette = 9=#ffa9b5
   palette = 10=#87ecbe
   palette = 11=#ffd99e
   palette = 12=#a2d6ff
   palette = 13=#d3c1ff
   palette = 14=#81efdd
   palette = 15=#ffffff
   ```
3. 重载配置（macOS `Cmd+Shift+,` / Linux `Ctrl+Shift+,`）；恢复时移除 `theme = ...` 行并删除该文件即可。

Reload Ghostty config (`Cmd+Shift+,` on macOS or `Ctrl+Shift+,` on Linux). Remove the `theme = ...` line and delete the theme file to revert.

---

## 9. Alacritty 终端 / Alacritty Terminal (`alacritty`)

导出面向 Alacritty `v0.13+` 的标准 TOML 主题文件，涵盖 `[colors.primary]`、`[colors.cursor]`、`[colors.selection]`、`[colors.normal]` 与 `[colors.bright]` 五个完整分区，所有文本、光标、选区与 ANSI 彩色均通过 `>= 4.5:1` 对比度校验，且对标题注释与键值执行严格转义。

Exports a clean Alacritty `v0.13+` TOML theme covering `[colors.primary]`, `[colors.cursor]`, `[colors.selection]`, `[colors.normal]`, and `[colors.bright]` with guaranteed `>= 4.5:1` readability and strict TOML/comment sanitization.

1. 将导出的 TOML 保存到 `~/.config/alacritty/themes/`：
   ```sh
   mkdir -p ~/.config/alacritty/themes
   node bin/cli.mjs export-native --target alacritty --mode dark --recipe examples/recipes/tokyo-night-storm.json --out ~/.config/alacritty/themes/agent-bubbles-tokyo-night-storm-dark.alacritty.toml
   ```
2. 在 `~/.config/alacritty/alacritty.toml` 中通过 `[general].import` 引入：
   ```toml
   [general]
   import = [
     "~/.config/alacritty/themes/agent-bubbles-tokyo-night-storm-dark.alacritty.toml",
   ]
   ```
   ```toml
   # Agent Bubbles — Tokyo Night Storm (dark) · Alacritty Theme

   [colors.primary]
   background = "#0e141f"
   foreground = "#f1f1f2"

   [colors.cursor]
   text = "#10131b"
   cursor = "#a18bf9"

   [colors.selection]
   text = "#f1f1f2"
   background = "#2f2a5d"

   [colors.normal]
   black = "#252a34"
   red = "#ff91a0"
   green = "#65e6ac"
   yellow = "#ffce82"
   blue = "#88caff"
   magenta = "#c7afff"
   cyan = "#5eead4"
   white = "#f1f1f2"

   [colors.bright]
   black = "#a4a6aa"
   red = "#ffa9b5"
   green = "#87ecbe"
   yellow = "#ffd99e"
   blue = "#a2d6ff"
   magenta = "#d3c1ff"
   cyan = "#81efdd"
   white = "#ffffff"
   ```
3. Alacritty 会自动热重载配置；恢复时从 `import` 列表中移除该路径并删除文件即可。

Alacritty hot-reloads `alacritty.toml` automatically. Remove the entry from `import` and delete the theme file to revert.

---

## 映射范围与诚实边界 / Scope & Honest Limitations

- **会导出什么 / What carries over**：全局材质（`surface.palette`）、明暗模式（`light` / `dark`）、颜色来源（`follow-model` / `custom` / `neutral`）、显式指定的模型强调色、语义 diff/状态色、16 色 ANSI / Base16 调色板，以及（在 `css-vars` / `tailwind` 中）圆角、模糊度与用户气泡自定义色。所有核心前景/背景、光标与选区色对均保证 `>= 4.5:1` 对比度，且 `name` / `slug` 会经过严格白名单净化与转义，杜绝 CSS / YAML / TOML / 配置文件注入。
- **不会导出什么 / What requires the Engine or Extension**：气泡尖角与装饰件（`ornaments`）、打字粒子特效（`typingFx`）、背景动态粒子与壁纸（`backdrop`）、随模型切换的 Q 版角色与多状态动画（`mascot`），以及实时 DOM 注入能力。这些视觉与交互特性需要运行 [Agent Bubbles 引擎 / SDK](sdk.md) 或[浏览器扩展](extension.md)。
- **单向快照与双向往返 / Snapshots vs Round-Trip**：`vscode`、`zed`、`base16`、`css-vars` 与 `tailwind` 支持通过 `agent-bubbles import-theme` / `importExternalTheme()` 重新导入为合法且符合 WCAG AA 的配方（但会丢失动效、饰件等非色彩层）；`codex`、`opencode`、`ghostty` 与 `alacritty` 为单向静态配色快照。若要在 Studio 中保留完整动效并继续二次编辑，请始终另存完整的 `recipe.json`。
- **验证边界 / Verification Scope**：所有 9 种格式均经过自动化结构解析、防注入安全测试，以及全部 30 套主题 × 明暗双模式（60 组）的 WCAG 2.1 AA 对比度验证与 Base16 双向往返测试；Codex Desktop、OpenCode、VS Code/Cursor/Windsurf、Zed、Base16、Ghostty 与 Alacritty 均依据公开文档与官方 Schema 生成，不同客户端版本间仍建议在导入前做好备份。

---

## CLI 与 JS/ESM 模块用法 / CLI & Module API

### CLI

从源码目录运行 / Run from a checkout (or `npx agent-bubbles`):

```sh
node bin/cli.mjs export-native --target codex --mode dark --preset sakura-breeze
node bin/cli.mjs export-native --target opencode --mode light --preset winter-snow --out snow-light.json
node bin/cli.mjs export-native --target vscode --mode dark --recipe examples/recipes/catppuccin-mocha.json --out mocha.vscode.json
node bin/cli.mjs export-native --target zed --mode dark --recipe examples/recipes/nord-aurora.json --out nord.zed.json
node bin/cli.mjs export-native --target css-vars --mode light --recipe examples/recipes/kyoto-autumn.json --out kyoto.tokens.css
node bin/cli.mjs export-native --target tailwind --mode dark --recipe examples/recipes/dracula-prism.json --out dracula.tailwind.css
node bin/cli.mjs export-native --target base16 --mode dark --recipe examples/recipes/starship.json --out starship.base16.yaml
node bin/cli.mjs export-native --target ghostty --mode dark --recipe examples/recipes/whale-fall.json --out whale-fall.ghostty
node bin/cli.mjs export-native --target alacritty --mode dark --recipe examples/recipes/tokyo-night-storm.json --out tokyo-night.alacritty.toml
```

### Browser & Node ESM SDK

```js
import { exportNativeTheme } from 'agent-bubbles/native-theme';

// Supported targets (9 formats):
// ['codex', 'opencode', 'vscode', 'zed', 'css-vars', 'tailwind', 'base16', 'ghostty', 'alacritty']
console.log(exportNativeTheme.formats);

const vscode = exportNativeTheme(
  { basePreset: 'cyber-neon' },
  { target: 'vscode', mode: 'dark' },
);

const zed = exportNativeTheme(
  { basePreset: 'winter-snow' },
  { target: 'zed', mode: 'dark', name: 'Winter Snow', slug: 'winter-snow' },
);

// Passing `slug` switches css-vars from `:root` to `[data-theme="<slug>"]`.
const cssVars = exportNativeTheme(
  { basePreset: 'sakura-breeze' },
  { target: 'css-vars', mode: 'light', slug: 'sakura-breeze' },
);

const tailwind = exportNativeTheme(
  { basePreset: 'paper-journal' },
  { target: 'tailwind', mode: 'dark' },
);

const base16 = exportNativeTheme(
  { basePreset: 'cyber-neon' },
  { target: 'base16', mode: 'dark', name: 'Starship', slug: 'starship' },
);

const ghostty = exportNativeTheme(
  { basePreset: 'imessage' },
  { target: 'ghostty', mode: 'dark', name: 'Whale Fall', slug: 'whale-fall' },
);

const alacritty = exportNativeTheme(
  { basePreset: 'cyber-neon' },
  { target: 'alacritty', mode: 'dark', name: 'Tokyo Night', slug: 'tokyo-night' },
);

// Every call returns { target, format, mode, filename, mime, text, colors }.
console.log(base16.filename, base16.mime, ghostty.filename, alacritty.filename);
```

CLI 与模块默认导出 `codex` 格式，并采用配方指定的明暗模式（当配方 `mode` 为 `auto` 时默认导出 `dark`；Studio 预览弹窗默认跟随当前预览明暗模式）。

The CLI and module default to `target: 'codex'` and the recipe's appearance (`auto` resolves to `dark`; Studio's color export dialog follows the current preview mode).

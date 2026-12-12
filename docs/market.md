# 主题市场与试玩体验 / Theme Market & Live Try

[浏览 30 套主题市场 / Open the 30-theme market](https://fly-pluche.github.io/agent-bubbles/market/) · [投稿说明 / Contribute](../CONTRIBUTING.md)

## 中文指南

### 1. 30 套主题与开发者经典配色（10 套）

主题市场与在线 Studio、试玩页和 12 站点浏览器扩展共享同一套 **30 主题目录**（7 套内置风格预设 + 23 套精选配方）：

- **开发者经典配色合集（`经典配色 10`）**：精选 10 套源自经典编辑器与终端的标志性主题——**卡布奇诺摩卡（Catppuccin Mocha）**、**东京之夜·风暴（Tokyo Night Storm）**、**玫瑰松·暮月（Rosé Pine Moon）**、**北欧极光（Nord Aurora）**、**复古暖棕（Gruvbox Warm）**、**德古拉棱镜（Dracula Prism）**、**原子暗夜（One Dark Pro）**、**日蚀暮蓝（Solarized Dusk）**、**摩诺凯暗金（Monokai Pro）**与**常青苔森（Everforest Moss）**。每套配备专属定制矢量封面（`playground/covers/<slug>.svg`）、`经典` 徽章，并通过深浅双模 WCAG AA/AAA 对比度校验。点击顶部 `经典配色 10` 筛选胶囊即可进入 10 色板横幅视图。
- **全站 `⌘K` / `Ctrl+K` 命令面板**：在主题市场、在线 Studio 与任意主题试玩页均可按 `⌘K`（Windows/Linux 为 `Ctrl+K`）或点击顶部 `命令面板` 按钮，用键盘模糊检索全部 30 套主题、切换页面明暗与中/英文，或直接跳转到 Studio、市场、深浅同屏预览、主题混搭、编辑器主题导入与 9 大生态导出。
- **搜索、排序与署名**：支持按中/英文主题名、作者、模型、氛围或标签搜索；明暗筛选匹配作者设置的默认预览模式，页面右上角外观切换只改网站底色而不改配方。「编辑推荐」沿用维护者目录顺序，「最新收录」按收录日期排序，无虚构点赞或下载榜单。

### 2. 主题同屏对比台（Theme Compare Arena · `?compare=`）

无需反复点开多个标签页，在主题市场内即可并排实测 **2–3 套实时主题**：

- **勾选与底部对比栏**：点击任意主题卡片上的 **「对比 / Compare」** 按钮将其加入底部浮动对比栏（最多 3 套），点击 **「同屏对比」** 即刻打开 **主题同屏对比台（Theme Compare Arena）**。
- **同步打字、深浅切换与实时 WCAG 徽章**：对比台为每套主题独立挂载完整实时聊天引擎——在任意一栏的输入框打字或发送消息，其余栏会**同步镜像输入并触发各自专属的打字特效**；顶部提供全局 **深色 / 浅色** 一键同步切换，每栏实时展示 **WCAG 2.1 对比度评级徽章**、配色材质/氛围背景/打字特效元数据，以及直达 **「在 Studio 打开」** 和 **「试玩」** 的快捷按钮。
- **可分享的 `?compare=` 链接**：点击 **「复制对比链接 / Copy Compare Link」** 生成规范公开链接（如 `?compare=catppuccin-mocha,tokyo-rain,nord-aurora`，仅含经过校验与去重的 2–3 个公开主题编号，绝不含 `localhost` 或私有数据）；他人打开后将自动展开同款实时对比台，不会改动接收方的本地书签。

### 3. 试玩页：Before / After 前后对比滑帘与多比例分享卡

点开任意主题卡片进入独立试玩页（`/themes/<slug>/`）：

- **Before / After 前后对比滑帘**：点击顶部 **「前后对比 / Before / After」**，用鼠标拖动或键盘方向键移动分屏手柄，实时对比「原生无主题（Plain Native）」与「Agent Bubbles」在气泡、背景、代码与输入框上的差异。
- **同步打字与三端同屏对比**：可在试玩页直接打字体验全部 **11 款打字特效**（含 **`ink-ripple`** 墨韵涟漪、**`aurora-ribbon`** 极光流光与 **`matrix-glyph`** 矩阵微光）及 **5 种氛围背景层**（含 **`aurora`** 极光天幕与 **`fireflies`** 萤火夏夜），切换多轮示例、模型与状态、播放演示，或点击「同屏对比」并排试用三端效果。
- **多比例 PNG 分享卡 + 一键复制图片**：点击 **「生成展示卡 / Create card」**，可在 5 种画幅间即时切换——`1.91:1`（1200×630 横版封面）、`16:9`（1200×675 社交横屏）、`4:3`（1200×900 图文/小红书/B站）、`1:1`（1080×1080 方形展示）与 `4:5`（1080×1350 竖版海报）。预览底部展示实时色板与 WCAG 对比度徽章，支持 **「复制图片（Copy PNG）」** 一键写入剪贴板或 **「下载 PNG」**（全部本地绘制示例对话，不截取真实聊天）。

### 4. 收藏、Studio 进阶工具、合集导入导出与 README 徽章

- **改同款与 Studio 创作工具链**：点主题进入试玩，点「改同款」把完整配方与原作标识带入 Studio，可直接使用：
  - **深浅同屏预览（Dark + Light Dual-Mode Preview）**：点击预览栏 **「深浅同屏 / Dark + Light」**（或 `⌘K` 触发），左右并排实时渲染同一配方的深色与浅色外观，输入与设置完全同步，双栏各自显示实时 WCAG 2.1 对比度徽章；关闭时零额外 DOM 开销；
  - **主题混搭与配方对比（Mix & Diff）**：将任意两套目录主题按图层自由拼装，或逐层对比差异与精准还原；
  - **导入编辑器主题（Import IDE Theme）**：拖放或粘贴 VS Code/Cursor JSONC、Zed v0.2.0、Base16 YAML/JSON 或 CSS `:root` / Tailwind v4 `@theme`，1 秒生成通过 WCAG AA+ 校验的配方；
  - **9 格式原生配色导出（Export Colors）**：一键导出 **VS Code/Cursor/Windsurf**、**Zed**、**Tailwind v4**、**CSS Variables**、**Ghostty**、**Alacritty**、**Base16 YAML**、**Codex Desktop** 与 **OpenCode** 9 大开发者与终端生态配色；
  - **`?` 快捷键一览、`.ab-pack.json` 我的主题合集导入/导出与 1 键 GitHub README 徽章**：随时按 `?` 查阅全部工作台快捷键；在「我的主题」将本地收藏批量导出或导入为便携的 `.ab-pack.json` 合集（最多 50 套、≤ 512 KiB、自动校验去重）；在分享面板的 **「README 徽章」** 一键复制 Shields.io Markdown 徽章，点击即可直达在线试玩。
- **作者主页与本地书签**：点署名进入作者页，展示公开署名、GitHub 链接、收录数及「分享作者合集」与「浏览衍生」入口。书签仅保存在当前浏览器的 `localStorage` 中（存储受限时仅当前页有效），不上传不跨端同步。
- **分享合集链接**：点「分享合集」可将当前已收藏主题生成可预览的公开列表链接（`?list=slug1,slug2`）。链接只含经过校验与去重的公开主题编号，且始终使用公开规范地址（不含 `localhost`）；打开他人分享链接不会同步、覆盖或合并接收方原有收藏。
- **投稿主题**：「投稿主题」打开流程说明与 GitHub 表单链接，不会自动发布或上传文件；投稿前请先清除私有数据。

---

## English

### 1. 30 Live Themes & the Developer Classics Collection (10)

The Theme Market, Online Studio, Try pages, and the 12-host browser extension share one unified **30-theme catalog** (7 built-in presets + 23 curated recipes):

- **Developer Classics (`Classics 10`)**: Ten iconic editor/terminal color schemes adapted for AI chat—**Catppuccin Mocha**, **Tokyo Night Storm**, **Rosé Pine Moon**, **Nord Aurora**, **Gruvbox Warm**, **Dracula Prism**, **One Dark Pro**, **Solarized Dusk**, **Monokai Pro**, and **Everforest Moss**—each paired with bespoke vector cover art (`playground/covers/<slug>.svg`), a `Classic` badge, and verified WCAG AA/AAA contrast in both dark and light modes. Click the **Classics 10** filter pill to open the 10-swatch spotlight banner and browse all ten together.
- **Universal `⌘K` / `Ctrl+K` Command Palette**: Available across the Theme Market, Studio, and every Try page. Press `⌘K` (or `Ctrl+K`) to jump straight to any of the 30 themes, switch appearance or language, toggle Dual Dark + Light Preview, open Theme Mixer / Import IDE Theme / 9-Format Export Colors in Studio, or run quick actions without leaving the keyboard.
- **Search, sorting & credits**: Search in English or Chinese by title, author, model, mood, or style tag. The light/dark filter matches each theme's default preview mode; toggling site appearance leaves theme previews intact. **Recommended** follows the maintained catalog order and **Newest** sorts by date added—no fabricated popularity metrics.

### 2. Live Theme Compare Arena (`?compare=`)

Evaluate **2–3 live themes side-by-side** directly inside the Theme Market without juggling tabs:

- **Compare toggle & floating dock**: Click **Compare** on any 2–3 theme cards to pin them in the bottom comparison dock (`#market-compare-bar`), then click **Compare Themes** to launch the full **Theme Compare Arena**.
- **Mirrored typing, synced Dark/Light & live WCAG pills**: Each column mounts its own live `createBubbleEngine` instance—typing or sending in any composer **mirrors across every pane in real time**, letting you feel each theme's typing FX, bubbles, and backdrop simultaneously. Toggle **Dark / Light** globally across all panes, inspect each theme's live **WCAG 2.1 contrast badge** and Palette/Ambient/Typing FX metadata, or jump straight to **Open in Studio** / **Try Full Page**.
- **Shareable `?compare=` URLs**: Click **Copy Compare Link** to share a canonical public comparison URL (e.g., `?compare=catppuccin-mocha,tokyo-rain,nord-aurora`). Links carry only 2–3 validated, deduplicated public catalog slugs (never `localhost`, zero private data), auto-launch the Compare Arena for recipients, and never alter local bookmarks.

### 3. Try Pages: Before / After Split Curtain & Multi-Aspect Share Cards

Open any theme card to launch its live Try page (`/themes/<slug>/`):

- **Before / After split curtain**: Click **Before / After** and drag the handle (or focus it and use arrow keys) to compare **Plain Native** vs. **Agent Bubbles** side-by-side over the same live conversation.
- **Live typing & side-by-side comparison**: Type directly in the composer to feel all **11 typing effects** (including **`ink-ripple`**, **`aurora-ribbon`**, and **`matrix-glyph`**) and **5 ambient backdrops** (including polar **`aurora`** and **`fireflies`**), switch models/status/samples, run **Play demo**, or open **Side by side** to compare three hosts at once.
- **Multi-aspect PNG Share Cards + 1-click Copy PNG**: Click **Create card** to render local posters across 5 aspect ratios—`1.91:1` Wide OG (1200×630), `16:9` Social/GitHub/X (1200×675), `4:3` Editorial (1200×900), `1:1` Square (1080×1080), and `4:5` Portrait (1080×1350)—complete with live palette swatches, WCAG contrast badge, **Copy PNG** to clipboard, and **Download PNG** (drawn locally from sample messages only).

### 4. Bookmarks, Studio Power Tools, `.ab-pack.json` Packs & README Badges

- **Remix & Studio workbench**: Click a theme to try it, or select **Remix** to load its recipe and source ID in Studio, where you can:
  - Toggle **Dark + Light Dual-Mode Preview** (`#toggle-dual-preview` or `⌘K`) to render both Dark and Light appearances side-by-side with synced typing/samples/Zen mode and independent live WCAG 2.1 contrast pills (zero companion DOM when disabled);
  - Blend any two catalog themes layer-by-layer or inspect/revert changes in **Mix & Diff**;
  - Drag-and-drop or paste VS Code/Cursor JSONC, Zed v0.2.0, Base16 YAML/JSON, or CSS `:root` / Tailwind v4 `@theme` via **Import IDE Theme** with automatic WCAG AA+ contrast upgrade;
  - Export static colors and tokens across **9 developer & terminal formats** (VS Code/Cursor/Windsurf, Zed, Tailwind v4, CSS Variables, Ghostty, Alacritty, Base16 YAML, Codex Desktop, OpenCode);
  - Press **`?`** for the Keyboard Shortcuts cheat sheet, export/import your saved **My Themes** collection as a portable **`.ab-pack.json`** file (up to 50 themes, ≤ 512 KiB, schema-validated & deduplicated), and copy a 1-click **GitHub README Badge** (Shields.io Markdown linking straight to your live theme).
- **Creator profiles & local bookmarks**: Click an author credit to inspect their profile strip (public name, GitHub link, authored count, **Share author**, and **Browse remixes**). Bookmarks stay local in this browser and origin (falling back to session-only if storage is blocked).
- **Collection sharing**: Select **Share collection** to generate an explicit, previewable link (`?list=slug1,slug2`) using the canonical public URL (never `localhost`). Links carry only validated, deduplicated public catalog slugs—never private data—and opening a shared list never modifies or merges the recipient's own bookmarks.
- **Submit a theme**: Opens the public GitHub submission guide; nothing is uploaded automatically.

---

## 维护与收录 / Maintainer Review

1. **校验与对比度检查**：在 Studio 重新导入配方（或使用 `node bin/cli.mjs import-theme <file>` 从外部编辑器主题转换）并核对署名、来源与许可，移除任何个人信息、私有模型名或未核验图片；将配方 JSON 放到 `examples/recipes/`（也可用 `node bin/cli.mjs init-theme <id>` 生成脚手架），运行严格校验、WCAG 审计与 `diff` 差异检查。
   Import the recipe in Studio (or convert an external editor theme via `node bin/cli.mjs import-theme <file>`), verify public attribution and permissions, remove private data, place the JSON in `examples/recipes/`, and run strict validation, contrast auditing, and `diff` inspection.
2. **登记目录与封面**：在 `playground/featured.mjs` / `playground/theme-pages.mjs` 登记元数据（含稳定地址、原作、收录日期、标签与集合），按需更新 `playground/i18n.mjs`、`playground/swatches.mjs`，并提供 `playground/covers/<slug>.svg`（或 `.png`）。
   Register catalog metadata, bilingual labels, swatches, and a cover (`playground/covers/<slug>.svg` or `.png`). The Market, Studio, Try pages, and Extension all consume this shared catalog.
3. **验证路由与构建**：验证根路径与子路径下的市场、主题对比台、试玩页、命令面板、改编链接（支持 `?author=Fly-Pluche`、`?author=Fly-Pluche&remixes=1`、`?source=cyber-neon`、`?list=catppuccin-mocha,one-dark-pro,starship`、`?compare=catppuccin-mocha,tokyo-rain,nord-aurora`）与扩展目录构建。

```sh
npm run check
npm run validate:recipes
node bin/cli.mjs audit examples/recipes/<slug>.json --mode both
node bin/cli.mjs diff <base-preset> examples/recipes/<slug>.json --markdown
npm run build:studio
npm run build:extension
npm test
```

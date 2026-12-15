# 主题市场与试玩体验 / Theme Market & Live Try

[浏览 31 套主题市场 / Open the 31-theme market](https://fly-pluche.github.io/agent-bubbles/market/) · [投稿说明 / Contribute](../CONTRIBUTING.md)

## 中文指南

### 1. 31 套主题与开发者经典配色（11 套）

主题市场与在线 Studio、试玩页和 12 站点浏览器扩展共享同一套 **31 主题目录**（7 套内置风格预设 + 24 套精选配方），默认展示高颜值 Q 版同人角色（`builtin-chibi`，出处见 [`ATTRIBUTION.md`](../assets/chibi/ATTRIBUTION.md)），并支持一键切换至纯 MIT 原创矢量角色（`builtin-svg`）或极简无角色模式（如 `harness-focus`）：

- **开发者经典配色合集（`经典配色 11`）**：包含默认旗舰 **Harness Focus HUD** 以及 10 套源自经典编辑器与终端的标志性主题——**卡布奇诺摩卡（Catppuccin Mocha）**、**东京之夜·风暴（Tokyo Night Storm）**、**玫瑰松·暮月（Rosé Pine Moon）**、**北欧极光（Nord Aurora）**、**复古暖棕（Gruvbox Warm）**、**德古拉棱镜（Dracula Prism）**、**原子暗夜（One Dark Pro）**、**日蚀暮蓝（Solarized Dusk）**、**摩诺凯暗金（Monokai Pro）**与**常青苔森（Everforest Moss）**。每套配备专属定制矢量封面（`playground/covers/<slug>.svg`）、`经典` 徽章，并通过深浅双模 WCAG AA/AAA 对比度校验。点击顶部 `经典配色 11` 筛选胶囊即可进入 11 色板横幅视图。
- **全站 `⌘K` / `Ctrl+K` 命令面板**：在主题市场、在线 Studio 与任意主题试玩页均可按 `⌘K`（Windows/Linux 为 `Ctrl+K`）或点击顶部 `命令面板` 按钮，用键盘模糊检索全部 31 套主题、切换页面明暗与中/英文，或直接跳转到 Studio、市场、深浅同屏预览、色觉障碍无障碍模拟（CVD）、主题混搭、7 格式编辑器/终端主题导入与 12 大生态导出。
- **搜索、排序、署名与静态目录 API**：支持按中/英文主题名、作者、模型、氛围或标签搜索；明暗筛选匹配作者设置的默认预览模式，页面右上角外观切换只改网站底色而不改配方。「编辑推荐」沿用维护者目录顺序，「最新收录」按收录日期排序，无虚构点赞或下载榜单。在线静态构建同时发布公开的 **`catalog.json`**（`schemaVersion: 1`，含全部 31 套主题的深浅色板、WCAG 评级、`#r=` 分享哈希、CLI 与 Web Component 代码片段）、`recipes/<slug>.json`、33 条 URL 的 `sitemap.xml`、`robots.txt` 与可安装 PWA `manifest.webmanifest`（详见 [SDK 指南](sdk.md)）。

### 2. 主题同屏对比台（Theme Compare Arena · `?compare=`）

无需反复点开多个标签页，在主题市场内即可并排实测 **2–3 套实时主题**：

- **勾选与底部对比栏**：点击任意主题卡片上的 **「对比 / Compare」** 按钮将其加入底部浮动对比栏（最多 3 套），点击 **「同屏对比」** 即刻打开 **主题同屏对比台（Theme Compare Arena）**。
- **同步打字、深浅切换与实时 WCAG 徽章**：对比台为每套主题独立挂载完整实时聊天引擎——在任意一栏的输入框打字或发送消息，其余栏会**同步镜像输入并触发各自专属的打字特效**；顶部提供全局 **深色 / 浅色** 一键同步切换，每栏实时展示 **WCAG 2.1 对比度评级徽章**、配色材质/氛围背景/打字特效元数据，以及直达 **「在 Studio 打开」** 和 **「试玩」** 的快捷按钮。
- **可分享的 `?compare=` 链接**：点击 **「复制对比链接 / Copy Compare Link」** 生成规范公开链接（如 `?compare=catppuccin-mocha,tokyo-rain,nord-aurora`，仅含经过校验与去重的 2–3 个公开主题编号，绝不含 `localhost` 或私有数据）；他人打开后将自动展开同款实时对比台，不会改动接收方的本地书签。

### 3. 试玩页 Pro 展示体验：实时打字特效、WCAG 徽章、快速使用、键盘逛题与前后对比滑帘

点开任意主题卡片进入独立试玩页（`/themes/<slug>/`）：

- **实时打字特效快切（`#try-fx`）**：在输入框下方工具栏直接切换全部 **11 款打字特效**（含 `ink-ripple`、`aurora-ribbon`、`matrix-glyph` 等）或恢复主题默认特效/关闭特效，实时作用于模拟聊天引擎并同步更新「编辑同款」、分享链接（`?fx=...#r=...`）与快速使用代码片段。
- **实时 WCAG 2.1 对比度徽章（`#try-wcag`）**：标题栏实时显示当前主题在当前深/浅模式下的 WCAG 2.1 评级（`AAA` / `AA` / `FAIL`）与最低对比度比值，切换深浅模式即时刷新。
- **1 键快速使用代码弹窗（Quick Use · `#try-snippet-dialog`）**：点击顶部 **「快速使用 / Quick Use」** 打开三页签接入弹窗——**命令行 CLI**（默认安全的预览命令 `npx agent-bubbles apply <slug> --dry-run`，浅色预览时自动附带 `--mode light`，切换打字特效时附带 `--typing-fx <fx>`）、**Web 组件**（`<agent-bubbles-chat preset="<slug>" ...>`）与 **浏览器扩展**（实时生成的 `#r=v1...` 配方哈希），每页均支持一键复制、剪贴板降级与跳转桌面端安装指南。
- **31 套主题键盘极速切题（`[`/`]` 与 `J`/`K`）**：在非输入区域按 **`[` / `]`** 或 **`J` / `K`** 即可快速浏览上下一套主题（左侧栏底部附带快捷键提示）。
- **Before / After 前后对比滑帘**：点击顶部 **「原版对比 / Before / After」**，用鼠标拖动或键盘方向键移动分屏手柄，实时对比「原版界面（Plain Native）」与「Agent Bubbles」在气泡、背景、代码与输入框上的差异。
- **同步打字与三端同屏对比**：可在试玩页直接打字体验全部 **11 款打字特效**及 **5 种氛围背景层**（含 `aurora` 极光天幕与 `fireflies` 萤火夏夜），切换多轮示例、模型与状态、播放演示，或点击「三端同屏」并排试用三端效果。
- **多比例 PNG 分享卡 + 一键复制图片**：点击 **「生成展示卡 / Create card」**，可在 5 种画幅间即时切换——`1.91:1`（1200×630 横版封面）、`16:9`（1200×675 社交横屏）、`4:3`（1200×900 图文/小红书/B站）、`1:1`（1080×1080 方形展示）与 `4:5`（1080×1350 竖版海报）。预览底部展示实时色板与 WCAG 对比度徽章，支持 **「复制图片（Copy PNG）」** 一键写入剪贴板或 **「下载 PNG」**（全部本地绘制示例对话，不截取真实聊天）。

### 4. 收藏、Studio 进阶工具、色觉无障碍模拟、合集导入导出与 README 徽章

- **改同款与 Studio 创作工具链**：点主题进入试玩，点「编辑同款」把完整配方与原作标识带入 Studio，可直接使用：
  - **深浅同屏预览（Dark + Light Dual-Mode Preview）**：点击预览栏 **「深浅同屏 / Dark + Light」**（或 `⌘K` 触发），左右并排实时渲染同一配方的深色与浅色外观，输入与设置完全同步，双栏各自显示实时 WCAG 2.1 对比度徽章；关闭时零额外 DOM 开销；
  - **实时色觉障碍无障碍模拟器（CVD Simulator · `#vision-mode`）**：支持 **红色盲（Protanopia）**、**绿色盲（Deuteranopia）**、**蓝色盲（Tritanopia）** 与 **全色盲 / 灰度（Achromatopsia / Monochrome）**（Machado et al. 2009 线性 sRGB 矩阵 + Rec.709 亮度），通过同文档严格 CSP 安全 SVG `<feColorMatrix>` 滤镜实时渲染，无缝覆盖单栏与 **深浅双模同屏预览**，实时展示用户/AI 气泡区分度与 ΔE 徽章（`#vision-pill`），接入 `⌘K` 与 `?` 且绝不修改配方或导出文件；
  - **主题混搭与配方对比（Mix & Diff）**：将任意两套目录主题按图层自由拼装，或逐层对比差异与精准还原；
  - **7 格式编辑器 / 终端主题导入器（Import IDE / Terminal）**：拖放或粘贴 VS Code/Cursor JSONC、Zed v0.2.0、Base16 YAML/JSON、CSS `:root` / Tailwind v4 `@theme`、**Ghostty**、**Kitty** 或 **Alacritty TOML**（内置 **6 个一键示例**，通过 **186/186 终端往返对称验证**），1 秒生成通过 WCAG AA+ 校验的配方；
  - **12 格式 4×3 原生配色导出中心（Export Colors）**：4×3 页签弹窗一键导出 **VS Code/Cursor/Windsurf**、**Zed**、**Tailwind v4**、**CSS Variables**、**Ghostty**、**Alacritty**、**WezTerm**、**Kitty**、**Warp**、**Base16 YAML**、**Codex Desktop** 与 **OpenCode** 共 12 大开发者与终端生态配色（全部接入 `⌘K` 与 `?` 快捷键）；
  - **`?` 快捷键一览、`.ab-pack.json` 我的主题合集导入/导出与 1 键 GitHub README 徽章**：随时按 `?` 查阅全部工作台快捷键；在「我的主题」将本地收藏批量导出或导入为便携的 `.ab-pack.json` 合集（最多 50 套、≤ 512 KiB、自动校验去重）；在分享面板的 **「README 徽章」** 一键复制 Shields.io Markdown 徽章，点击即可直达在线试玩。
- **作者主页与本地书签**：点署名进入作者页，展示公开署名、GitHub 链接、收录数及「分享作者合集」与「浏览衍生」入口。书签仅保存在当前浏览器的 `localStorage` 中（存储受限时仅当前页有效），不上传不跨端同步。
- **分享合集链接**：点「分享合集」可将当前已收藏主题生成可预览的公开列表链接（`?list=slug1,slug2`）。链接只含经过校验与去重的公开主题编号，且始终使用公开规范地址（不含 `localhost`）；打开他人分享链接不会同步、覆盖或合并接收方原有收藏。
- **投稿主题**：「投稿主题」打开流程说明与 GitHub 表单链接，不会自动发布或上传文件；投稿前请先清除私有数据。

### 5. 主题市场 Pro 发现体验：实时 WCAG 徽章、对比度排序、一键复制 CLI 与可分享筛选链接

- **全部 31 张卡片的实时 WCAG 2.1 对比度徽章**：每张卡片直接调用 `auditRecipeContrast` 计算当前预览模式下的 `AAA` / `AA` 评级与最低对比度（如 `AAA 9.1:1`），悬停可查看对应模式与最薄弱的配色角色；切换明暗筛选后徽章同步更新。
- **两种新排序**：在「编辑推荐」「最新收录」之外新增 **「最高对比度 (WCAG)」**（按实测最低对比度从高到低）与 **「名称 A → Z」**。
- **一键复制 CLI**：每张卡片都有 **「复制 CLI」** 按钮，一键复制安全预览命令 `npx agent-bubbles apply <slug> --dry-run`（浅色预览时自动附带 `--mode light`），剪贴板不可用时回退为可选中的文本框。
- **键盘搜索**：在页面任意非输入区按 **`/`** 聚焦搜索框，按 **`Escape`** 清空搜索。
- **可分享的筛选链接**：搜索词、分类、排序与明暗筛选实时同步到 URL 参数 **`?q=`**、**`?cat=`**、**`?sort=`**、**`?mode=`**，复制地址即可把同一视图分享给他人（与 `?list=`、`?compare=` 互不干扰）。
- **高对比度与减少动态效果**：市场完整适配 `@media (forced-colors: active)`（仅色块保留 `forced-color-adjust: none`）、`@media (prefers-contrast: more)` 与 `@media (prefers-reduced-motion: reduce)`，并提供清晰的键盘焦点环。

---

## English

### 1. 31 Live Themes & the Developer Classics Collection (11)

The Theme Market, Online Studio, Try pages, and the 12-host browser extension share one unified **31-theme catalog** (7 built-in presets + 24 curated recipes), showcasing the default Q-version chibi companions (`builtin-chibi`, credited in [`ATTRIBUTION.md`](../assets/chibi/ATTRIBUTION.md)) with 1-click switching to pure-MIT original vector SVG portraits (`builtin-svg`) or zero-mascot minimal themes like `harness-focus`:

- **Developer Classics (`Classics 11`)**: Flagship **Harness Focus HUD** plus ten iconic editor/terminal color schemes adapted for AI chat—**Catppuccin Mocha**, **Tokyo Night Storm**, **Rosé Pine Moon**, **Nord Aurora**, **Gruvbox Warm**, **Dracula Prism**, **One Dark Pro**, **Solarized Dusk**, **Monokai Pro**, and **Everforest Moss**—each paired with bespoke vector cover art (`playground/covers/<slug>.svg`), a `Classic` badge, and verified WCAG AA/AAA contrast in both dark and light modes. Click the **Classics 11** filter pill to open the 11-swatch spotlight banner and browse them all together.
- **Universal `⌘K` / `Ctrl+K` Command Palette**: Available across the Theme Market, Studio, and every Try page. Press `⌘K` (or `Ctrl+K`) to jump straight to any of the 31 themes, switch appearance or language, toggle Dual Dark + Light Preview, activate CVD color-vision simulation modes, open Theme Mixer / 7-Format IDE & Terminal Importer / all 12 Export Colors targets in Studio, or run quick actions without leaving the keyboard.
- **Search, sorting, credits & static catalog API**: Search in English or Chinese by title, author, model, mood, or style tag. The light/dark filter matches each theme's default preview mode; toggling site appearance leaves theme previews intact. **Recommended** follows the maintained catalog order and **Newest** sorts by date added—no fabricated popularity metrics. Static GitHub Pages builds also publish a machine-readable **`catalog.json`** (`schemaVersion: 1` with swatches, WCAG scores, `#r=` hashes, and CLI / Web Component snippets for all 31 themes), `recipes/<slug>.json`, a 33-URL `sitemap.xml`, `robots.txt`, and an installable PWA `manifest.webmanifest` (see the [SDK guide](sdk.md)).

### 2. Live Theme Compare Arena (`?compare=`)

Evaluate **2–3 live themes side-by-side** directly inside the Theme Market without juggling tabs:

- **Compare toggle & floating dock**: Click **Compare** on any 2–3 theme cards to pin them in the bottom comparison dock (`#market-compare-bar`), then click **Compare Themes** to launch the full **Theme Compare Arena**.
- **Mirrored typing, synced Dark/Light & live WCAG pills**: Each column mounts its own live `createBubbleEngine` instance—typing or sending in any composer **mirrors across every pane in real time**, letting you feel each theme's typing FX, bubbles, and backdrop simultaneously. Toggle **Dark / Light** globally across all panes, inspect each theme's live **WCAG 2.1 contrast badge** and Palette/Ambient/Typing FX metadata, or jump straight to **Open in Studio** / **Try Full Page**.
- **Shareable `?compare=` URLs**: Click **Copy Compare Link** to share a canonical public comparison URL (e.g., `?compare=catppuccin-mocha,tokyo-rain,nord-aurora`). Links carry only 2–3 validated, deduplicated public catalog slugs (never `localhost`, zero private data), auto-launch the Compare Arena for recipients, and never alter local bookmarks.

### 3. Try Page Pro Showcase: Live Typing FX, WCAG Badge, Quick-Use Snippets, Keyboard Nav & Split Curtain

Open any theme card to launch its live Try page (`/themes/<slug>/`):

- **Live Typing FX quick-switcher (`#try-fx`)**: Swap between all **11 typing effects** (including `ink-ripple`, `aurora-ribbon`, `matrix-glyph`, etc.), `Theme FX` default, or `No typing FX` right in the composer toolbar—live-updating the preview engine, the **Remix in Studio** link, `?fx=...#r=...` share URLs, and Quick-Use snippets.
- **Live WCAG 2.1 contrast badge (`#try-wcag`)**: Displays the active theme's real-time WCAG grade (`AAA` / `AA` / `FAIL`) and minimum contrast ratio for the active Dark or Light mode directly beside the theme title.
- **1-click Quick-Use snippet dialog (`#try-quick-use` / `#try-snippet-dialog`)**: Three accessible tabs with 1-click copy (plus manual selection fallback and a **Desktop setup guide →** link): **CLI** (safe preview command `npx agent-bubbles apply <slug> --dry-run`, synced with `--mode light` when light mode is active and `--typing-fx <fx>` when a custom typing effect is selected), **Web Component** (`<agent-bubbles-chat preset="<slug>" ...>`), and **Browser Extension** (live `#r=v1...` share recipe string).
- **31-theme keyboard gallery nav (`[`/`]` & `j`/`k`)**: Press **`[` / `]`** or **`j` / `k`** outside text inputs to browse previous/next across all 31 themes (hinted in the sidebar via `#try-nav-hint`).
- **Before / After split curtain**: Click **Before / After** and drag the handle (or focus it and use arrow keys) to compare **Plain Native** vs. **Agent Bubbles** side-by-side over the same live conversation.
- **Live typing & side-by-side comparison**: Type directly in the composer to feel all **11 typing effects** and **5 ambient backdrops** (including polar **`aurora`** and **`fireflies`**), switch models/status/samples, run **Play demo**, or open **Side by side** to compare three hosts at once.
- **Multi-aspect PNG Share Cards + 1-click Copy PNG**: Click **Create card** to render local posters across 5 aspect ratios—`1.91:1` Wide OG (1200×630), `16:9` Social/GitHub/X (1200×675), `4:3` Editorial (1200×900), `1:1` Square (1080×1080), and `4:5` Portrait (1080×1350)—complete with live palette swatches, WCAG contrast badge, **Copy PNG** to clipboard, and **Download PNG** (drawn locally from sample messages only).

### 4. Bookmarks, Studio Power Tools, CVD Simulator, `.ab-pack.json` Packs & README Badges

- **Remix & Studio workbench**: Click a theme to try it, or select **Remix** to load its recipe and source ID in Studio, where you can:
  - Toggle **Dark + Light Dual-Mode Preview** (`#toggle-dual-preview` or `⌘K`) to render both Dark and Light appearances side-by-side with synced typing/samples/Zen mode and independent live WCAG 2.1 contrast pills (zero companion DOM when disabled);
  - Simulate **Color-Vision Deficiencies (CVD)** (`#vision-mode`, `#vision-pill`, `⌘K` & `?`) across **Protanopia**, **Deuteranopia**, **Tritanopia**, and **Achromatopsia / Monochrome** (Machado et al. 2009 linear-sRGB matrices + Rec.709 luminance) via same-document SVG `<feColorMatrix>` filters under strict CSP—working over both single and Dual Dark + Light previews while auditing User-vs-Assistant separation & ΔE without mutating your recipe or exports;
  - Blend any two catalog themes layer-by-layer or inspect/revert changes in **Mix & Diff**;
  - Drag-and-drop or paste **7 external theme formats**—VS Code/Cursor JSONC, Zed v0.2.0, Base16 YAML/JSON, CSS `:root` / Tailwind v4 `@theme`, **Ghostty**, **Kitty**, or **Alacritty TOML**—via **Import IDE / Terminal** (complete with **6 one-click samples**, **186/186 terminal round-trip symmetry**, and automatic WCAG AA+ contrast upgrade);
  - Export static colors and tokens across **12 developer & terminal formats** in Studio's **4×3 Export Hub** (VS Code/Cursor/Windsurf, Zed, Tailwind v4, CSS Variables, Ghostty, Alacritty, **WezTerm**, **Kitty**, **Warp**, Base16 YAML, Codex Desktop, OpenCode—all synced with `⌘K` and `?`);
  - Press **`?`** for the Keyboard Shortcuts cheat sheet, export/import your saved **My Themes** collection as a portable **`.ab-pack.json`** file (up to 50 themes, ≤ 512 KiB, schema-validated & deduplicated), and copy a 1-click **GitHub README Badge** (Shields.io Markdown linking straight to your live theme).
- **Creator profiles & local bookmarks**: Click an author credit to inspect their profile strip (public name, GitHub link, authored count, **Share author**, and **Browse remixes**). Bookmarks stay local in this browser and origin (falling back to session-only if storage is blocked).
- **Collection sharing**: Select **Share collection** to generate an explicit, previewable link (`?list=slug1,slug2`) using the canonical public URL (never `localhost`). Links carry only validated, deduplicated public catalog slugs—never private data—and opening a shared list never modifies or merges the recipient's own bookmarks.
- **Submit a theme**: Opens the public GitHub submission guide; nothing is uploaded automatically.

### 5. Theme Market Pro Discovery: Live WCAG Badges, Contrast Sorting, 1-Click Copy CLI & Shareable Filter URLs

- **Live WCAG 2.1 contrast badges on all 31 cards**: Each card runs `auditRecipeContrast` for the active preview mode and shows the `AAA` / `AA` grade with the minimum ratio (e.g. `AAA 9.1:1`); hover for the mode and weakest color role. Badges update when you switch the Dark/Light filter.
- **Two new sort orders**: Alongside **Recommended** and **Newest**, sort by **Highest Contrast (WCAG)** (measured minimum ratio, high to low) or **A → Z**.
- **1-click Copy CLI**: Every card has a **Copy CLI** button that copies the safe preview snippet `npx agent-bubbles apply <slug> --dry-run` (adding `--mode light` when previewing light mode), with a selectable-text fallback when the clipboard is unavailable.
- **Keyboard search**: Press **`/`** anywhere outside a text field to focus search, and **`Escape`** to clear it.
- **Shareable filter URLs**: Search, category, sort, and mode filters stay in sync with **`?q=`**, **`?cat=`**, **`?sort=`**, and **`?mode=`**, so copying the address shares the exact view (independent of `?list=` and `?compare=`).
- **High contrast & reduced motion**: The market supports `@media (forced-colors: active)` (swatch-only `forced-color-adjust: none`), `@media (prefers-contrast: more)`, and `@media (prefers-reduced-motion: reduce)`, with visible keyboard focus rings.

---

## 维护与收录 / Maintainer Review

1. **校验与对比度检查**：在 Studio 重新导入配方（或使用 `node bin/cli.mjs import-theme <file>` 从外部编辑器主题转换）并核对署名、来源与许可，移除任何个人信息、私有模型名或未核验图片；将配方 JSON 放到 `examples/recipes/`（也可用 `node bin/cli.mjs init-theme <id>` 生成脚手架），运行严格校验、WCAG 审计与 `diff` 差异检查。
   Import the recipe in Studio (or convert an external editor theme via `node bin/cli.mjs import-theme <file>`), verify public attribution and permissions, remove private data, place the JSON in `examples/recipes/`, and run strict validation, contrast auditing, and `diff` inspection.
2. **登记目录与封面**：在 `playground/featured.mjs` / `playground/theme-pages.mjs` 登记元数据（含稳定地址、原作、收录日期、标签与集合），按需更新 `playground/i18n.mjs`、`playground/swatches.mjs`，并提供 `playground/covers/<slug>.svg`（或 `.png`）。
   Register catalog metadata, bilingual labels, swatches, and a cover (`playground/covers/<slug>.svg` or `.png`). The Market, Studio, Try pages, and Extension all consume this shared catalog.
3. **验证路由、静态平台产物与构建**：验证根路径与子路径下的市场、主题对比台、试玩页 Pro 功能、命令面板、改编链接（支持 `?author=Fly-Pluche`、`?author=Fly-Pluche&remixes=1`、`?source=cyber-neon`、`?list=catppuccin-mocha,one-dark-pro,starship`、`?compare=catppuccin-mocha,tokyo-rain,nord-aurora`）、静态平台输出（`catalog.json`、`recipes/<slug>.json`、`sitemap.xml`、`robots.txt`、`manifest.webmanifest`、`icon.svg`）与扩展目录构建。

```sh
npm run check
npm run validate:recipes
node bin/cli.mjs audit examples/recipes/<slug>.json --mode both
node bin/cli.mjs diff <base-preset> examples/recipes/<slug>.json --markdown
npm run build:studio
npm run build:extension
npm test
```

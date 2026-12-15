# 浏览器扩展（Chrome / Edge / Firefox MV3） / Browser Extension (Chrome / Edge / Firefox MV3)

[English](#english)

## 中文指南

Agent Bubbles 提供一个**零依赖、纯本地运行**的 Manifest V3 跨浏览器扩展，支持 **Chrome / Edge** 与 **Firefox（121+）**，可在 **12 个主流网页版 AI 聊天站点**上按需切换全部 **31 套内置主题**（含默认旗舰 **Harness Focus HUD** 与 10 套开发者经典配色），支持按站可选刷新自动保持（`optional_host_permissions`）、实时迷你聊天预览、折叠式微调迷你工作台、OKLCH 种子配色、一键粘贴/复制 `#r=` 分享链接或导入本地 Studio 导出的 `recipe.json` 配方。

### 1. 获取预构建包或从源码构建

**当前暂未上架 Chrome Web Store / Edge Add-ons / Firefox 扩展商店**，提供两种免门槛加载方式：

- **方式 A · 直接下载 v0.2.0 GitHub Release 预构建 ZIP（无需克隆仓库）**：前往 [GitHub Releases](https://github.com/Fly-Pluche/agent-bubbles/releases) 下载对应浏览器的压缩包与校验清单 `SHA256SUMS.txt`——Chrome / Edge 下载 **`agent-bubbles-extension.zip`**，Firefox 121+ 下载 **`agent-bubbles-extension-firefox.zip`**（构建门禁自动校验 `manifest.json`、`LICENSE`、`ATTRIBUTION.md` 与内置角色资源完整），解压后按下方第 2 节在开发者模式加载即可。
- **方式 B · 本地源码零依赖构建**（需要 Node.js 22.13 或更高版本，无需 `npm install`）：

```bash
# Chrome / Edge（默认 target: chromium，输出到 dist-extension/）
npm run build:extension

# Firefox MV3（自动写入 browser_specific_settings.gecko，输出到 dist-extension-firefox/）
npm run build:extension:firefox
```

构建产物完全自包含，内置 `manifest.json`、弹窗界面、运行时脚本、本地编译 CSS、31 套双语主题目录、4 张默认 Q 版同人 WebP 头像（Gemini / Claude / ChatGPT / DeepSeek，出处见 `ATTRIBUTION.md`）+ 3 张纯 MIT 矢量 SVG 头像（Qwen / Grok / Kimi）、图标以及 `LICENSE` / `ATTRIBUTION.md`。Firefox 构建会额外写入 `browser_specific_settings.gecko`（ID `agent-bubbles@fly-pluche.github.io`、`strict_min_version: "121.0"` 及 `data_collection_permissions.required: ["none"]`）。

如需本地生成确定性、纯 Node.js 打包并自动校验 CRC-32 与中央目录的 zip 归档（零外部 `zip` 命令依赖），运行：

```bash
# Chrome / Edge -> dist/agent-bubbles-extension.zip
npm run package:extension

# Firefox MV3 -> dist/agent-bubbles-extension-firefox.zip
npm run package:extension:firefox
```

GitHub Releases（v0.2.0+）与 CI `push` 均会自动附带经 SHA-256 校验的 ZIP 归档（含 `LICENSE` 与 `ATTRIBUTION.md`），解压后可直接通过开发者模式加载。

### 2. 在浏览器中加载扩展

#### Chrome / Edge
1. 打开 `chrome://extensions`（Chrome）或 `edge://extensions`（Edge）。
2. 开启右上角的**开发者模式（Developer mode）**。
3. 点击**加载已解压的扩展程序（Load unpacked）**，选择解压后的 Release 目录或本地构建的 `dist-extension/` 目录。
4. 可在浏览器工具栏中固定 **Agent Bubbles**，方便一键打开弹窗。

#### Firefox（121+）
1. 解压 Release 的 `agent-bubbles-extension-firefox.zip`，或本地执行 `npm run build:extension:firefox` 生成 `dist-extension-firefox/`。
2. 打开 `about:debugging#/runtime/this-firefox`。
3. 点击**临时载入附加组件（Load Temporary Add-on…）**，选择目录中的 `manifest.json`。

### 3. 支持的网站与弹窗功能

1. 打开受支持的网页对话（共 **12 个**严格精确 HTTPS 源）：
   - `https://chatgpt.com`（ChatGPT）
   - `https://gemini.google.com`（Gemini）
   - `https://claude.ai`（Claude，实验性，基于合成布局验证）
   - `https://chat.deepseek.com`（DeepSeek，实验性，基于合成布局验证）
   - `https://www.perplexity.ai`（Perplexity，实验性，基于合成布局验证）
   - `https://grok.com`（Grok，实验性，基于合成布局验证）
   - `https://chat.qwen.ai`（Qwen，实验性，基于合成布局验证）
   - `https://chat.mistral.ai`（Mistral，实验性，基于合成布局验证）
   - `https://poe.com`（Poe，实验性，基于合成布局验证）
   - `https://www.kimi.com`（Kimi，实验性，基于合成布局验证）
   - `https://copilot.microsoft.com`（Copilot，实验性，基于合成布局验证）
   - `https://www.meta.ai`（Meta AI，实验性，基于合成布局验证）
2. 点击工具栏中的 **Agent Bubbles** 图标打开弹窗：

   ![扩展弹窗：当前站点兼容徽章、迷你聊天预览中的实时 WCAG 徽章、7 项筛选栏与已保存自定义配方库](extension-preview.png)

   - **按站可选刷新自动保持（Per-Site Opt-In Persistence）**：在受支持的 12 个站点上，顶部状态栏下方提供 **「此站点刷新后自动保持」** 开关——默认关闭且**零默认站点权限**；开启时仅向浏览器申请该单个精确站点的 `optional_host_permissions` 并通过 `scripting.registerContentScripts({ persistAcrossSessions: true })` 在 `document_idle` 自动挂载主题（刷新或新开标签页自动恢复）；底部折叠区可随时查看已开启站点并一键 **「撤销全部站点权限」**。
   - **当前标签页站点兼容徽章（Host Compatibility Pill）**：弹窗顶部实时显示当前标签页状态——`ChatGPT · 就绪`、`Claude · 已生效`、`<站点> · 已刷新`、`<站点> · 加载中`、`<站点> · 未开对话`、`普通网页`（不在 12 个支持站点内）或 `受限页面`（浏览器内部页），应用前即可判断能否生效。
   - **实时 WCAG 2.1 对比度徽章**：迷你聊天预览卡内实时显示当前主题在生效模式下的 `AAA` / `AA` / `FAIL` 评级与最低对比度，切换主题、深浅模式或微调滑块时同步更新。
   - **实时迷你聊天预览（Live Mini-Chat Preview）**：顶部预览卡内置实时同步的用户气泡、助手气泡、迷你输入框与角色徽章——切换 31 套主题、切换深浅模式或拖动微调滑块时即时反映气泡颜色、圆角、边框、不透明度与毛玻璃模糊效果。
   - **外观快速覆盖与折叠式微调迷你工作台（Fine-Tune Mini-Studio）**：一键切换 `自动 / 深色 / 浅色`，点右侧 **「微调」** 展开滑块与快捷开关，直接调节 **气泡不透明度（0–100%）**、**毛玻璃模糊（0–24 px）**、**专注模式（Zen）** 与 **隐藏角色（Hide Companion）**（带生效项计数徽章与一键 **恢复默认**，所有微调均会同步写入实际应用与复制出的 `#r=` 分享链接）。
   - **实时搜索、全键盘导航与 7 项筛选**：按中/英文名称、风格标签、预设、动效或 ID 即时筛选全部 31 套主题，支持 `全部`、`置顶`、`自定`、`深色`、`浅色`、`氛围`、`极简` 筛选胶囊与 `★` 置顶收藏；按 **`/`** 聚焦搜索，**`↓` / `↑`** 在主题间移动，**`Enter`** 应用，**`Esc`** 依次关闭重命名 / 粘贴抽屉 / 微调面板或清空搜索。
   - **12 套已保存自定义配方库（Saved Custom Recipes）**：粘贴的 `#r=` 链接与导入的 `recipe.json` 自动保存到本地配方库（最多 12 套，标题显示 `自定义配方库 · n/12`，旧版单槽自定义配方自动迁移），每条支持内联 **重命名**（纯文本渲染，防 XSS）、**复制 `#r=`** 与 **删除**；库满时会提示先删除旧配方。
   - **按站点记忆主题**：扩展会记住你在每个受支持站点上次应用的主题，再次打开弹窗时自动选中并在预览卡显示「上次在 `<站点>` 使用」。
   - **2×2 底部工具栏（`recipe.json`、`#r=` 粘贴/复制与 Studio 直达）**：
     - **导入 `recipe.json`**：载入本地 Studio 导出的配方文件。
     - **粘贴 `#r=` / JSON**：展开内联抽屉，直接粘贴 Studio 分享链接（`https://…#r=v1.…`）、裸 `#r=v1.…` 片段或原始 JSON 配方并即时预览。
     - **复制 `#r=` 链接**：一键生成并复制包含当前外观覆盖与微调参数的无状态 `#r=v1.…` 分享链接（内置 Clipboard API → `execCommand` → 手动复制框三级降级，自动省略本地壁纸/头像）。
     - **在 Studio 微调 ↗**：在新标签页打开当前主题的在线 Studio / 试玩页。
3. 点击**应用到当前页**生效；切换主题或微调后点击**重新应用**会无重复样式、无重复监听器地平滑替换；点击**移除**可彻底恢复当前标签页默认外观。

### 4. 权限与隐私说明（零默认站点权限 + 按站可选持久化）

扩展严守最小权限与零后台架构：

- 默认仅声明 `activeTab`、`scripting`、`storage` 三项最小权限：
  - **无**默认 `host_permissions`、**无** `<all_urls>` 或通配符域名、**无**后台 Service Worker、**无**默认自动注入 `content_scripts`。
  - 仅声明 12 个精确受支持站点的 `optional_host_permissions`（如 `https://chatgpt.com/*`），只有当你主动开启某站的「刷新后自动保持」并在浏览器弹窗中同意后，才会为该单站注册持久化脚本；关闭或点击「撤销全部站点权限」立即注销脚本并调用 `permissions.remove()` 撤回权限。
  - **无**遥测、**无**远程脚本、**无**远程字体或网络请求（弹窗 CSP 强制 `connect-src 'none'`）。
- 未开启持久化时，仅在用户主动点击弹窗中的**应用**按钮后，才向当前活动标签页的顶层隔离世界（top-frame `ISOLATED` world）注入本地 CSS 与运行时（跨浏览器自动适配 `browser.*` / `chrome.*` API）。
- 本地存储（`storage.local`）仅保存你的界面语言、当前选中主题、置顶列表、外观覆盖模式、微调滑块参数（`quickOverrides`）、按站点记忆的主题 ID、已开启自动保持的站点快照、本地导入配方以及用于检测页面刷新的最小标签页状态，不保存或上传任何聊天内容。扩展仅在当前页面检查对话结构与文本长度以识别气泡。
- 导入 `recipe.json` 或粘贴 `#r=` / JSON 时均执行严格校验（JSON 512 KiB / 分享链接 64 KiB 解压上限、嵌套深度限制、禁止原型污染键、仅允许 HTTPS 链接或裸 `#r=v1.…` 片段、严格 Schema 校验），并**拒绝任何远程或外部图片链接**（仅允许本地内联的 PNG/WebP/GIF/JPEG/AVIF Base64 `data:image/` 数据）。

### 5. 已知限制与测试说明

- **未开启自动保持时刷新页面会重置主题**：默认采用零站点权限模式，刷新或整页跳转会清除已注入样式；如需刷新后自动恢复，可为当前站点开启顶部的 **「此站点刷新后自动保持」** 开关，或在刷新后重新打开弹窗一键应用。
- **非对话页与空白状态**：即使位于受支持的精确 HTTPS 源，如果当前页面尚未加载出可见对话区域或输入框（如登录页、设置页），运行时会主动拒绝挂载并自动清理临时样式，弹窗会提示打开对话后重试。
- **实验性站点与合成布局测试**：`claude.ai`、`chat.deepseek.com`、`www.perplexity.ai`、`grok.com`、`chat.qwen.ai`、`chat.mistral.ai`、`poe.com`、`www.kimi.com`、`copilot.microsoft.com` 与 `www.meta.ai` 属于**实验性支持**，基于保守的已知结构标记实现，并在隔离的合成 HTML 布局（synthetic layouts）中完成自动化验证，未接触真实登录态账号。
- **站点 DOM 变更**：各 AI 聊天网页的前端结构可能随官方更新而变化；如更新后未检测到对话区域，请优先确认已打开实际对话或升级到最新构建。
- **自动化测试**：离线运行 `node --test tests/extension*.test.mjs tests/browser-adapter.test.mjs` 可验证构建、Chrome/Firefox manifest、权限边界、实时迷你预览、微调滑块、`#r=` 链接编解码、按站记忆、隔离注入与全部 12 站点适配；实机验证建议在独立临时浏览器配置（Profile）中加载。

---

## English

Agent Bubbles ships a **zero-dependency, local-only** Manifest V3 cross-browser extension for **Chrome / Edge** and **Firefox (121+)** that applies all **31 built-in themes** (including the flagship **Harness Focus HUD** and 10 Developer Classics)—with optional per-site refresh persistence (`optional_host_permissions`), a live mini-chat preview, collapsible Fine-Tune Mini-Studio, OKLCH Seed Color generator, 1-click `#r=` share link paste/copy, or imported local `recipe.json`—across **12 AI web chat hosts**.

### 1. Download Prebuilt Release ZIPs or Build from Source

The extension is **not yet listed on Chrome Web Store, Edge Add-ons, or Firefox AMO**. Two easy ways to load it:

- **Option A · Download prebuilt Release ZIPs (v0.2.0 GitHub Releases, no repo clone needed)**: Download **`agent-bubbles-extension.zip`** (Chrome / Edge) or **`agent-bubbles-extension-firefox.zip`** (Firefox 121+) together with **`SHA256SUMS.txt`** from [GitHub Releases](https://github.com/Fly-Pluche/agent-bubbles/releases) (release gates verify `manifest.json`, `LICENSE`, `ATTRIBUTION.md`, and bundled companion assets), unzip, and load via Section 2 below.
- **Option B · Build from source with zero dependencies** (requires Node.js 22.13+, no `npm install` needed):

```bash
# Chrome / Edge (default target: chromium -> dist-extension/)
npm run build:extension

# Firefox MV3 (adds browser_specific_settings.gecko -> dist-extension-firefox/)
npm run build:extension:firefox
```

Each build outputs a self-contained unpacked directory with `manifest.json`, popup UI, bundled runtime, compiled local CSS, the generated 31-theme catalog, the 4 default Q-version chibi WebP avatars (Gemini / Claude / ChatGPT / DeepSeek, credited in `ATTRIBUTION.md`) plus 3 pure-MIT vector SVG avatars (Qwen / Grok / Kimi), icons, `LICENSE`, and `ATTRIBUTION.md`. Firefox builds inject `browser_specific_settings.gecko` (`id: "agent-bubbles@fly-pluche.github.io"`, `strict_min_version: "121.0"`, and `data_collection_permissions.required: ["none"]`).

To build a deterministic, CRC-32 verified zip archive locally using pure Node.js (zero external `zip` binary needed):

```bash
# Chrome / Edge -> dist/agent-bubbles-extension.zip
npm run package:extension

# Firefox MV3 -> dist/agent-bubbles-extension-firefox.zip
npm run package:extension:firefox
```

GitHub Releases (v0.2.0+) and CI runs publish SHA-256 verified zip archives (including `LICENSE` and `ATTRIBUTION.md`) that can be unzipped and loaded in Developer mode identically.

### 2. Load the Extension

#### Chrome / Edge
1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped release folder or your local `dist-extension/` directory.
4. Optionally pin **Agent Bubbles** to your toolbar for one-click access.

#### Firefox (121+)
1. Unzip `agent-bubbles-extension-firefox.zip` from GitHub Releases, or build locally with `npm run build:extension:firefox` (`dist-extension-firefox/`).
2. Navigate to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `manifest.json` inside that directory.

### 3. Supported Sites & Popup Features

1. Open a conversation on one of the **12** exact supported HTTPS origins:
   - `https://chatgpt.com` (ChatGPT)
   - `https://gemini.google.com` (Gemini)
   - `https://claude.ai` (Claude — experimental, verified with synthetic layouts)
   - `https://chat.deepseek.com` (DeepSeek — experimental, verified with synthetic layouts)
   - `https://www.perplexity.ai` (Perplexity — experimental, verified with synthetic layouts)
   - `https://grok.com` (Grok — experimental, verified with synthetic layouts)
   - `https://chat.qwen.ai` (Qwen — experimental, verified with synthetic layouts)
   - `https://chat.mistral.ai` (Mistral — experimental, verified with synthetic layouts)
   - `https://poe.com` (Poe — experimental, verified with synthetic layouts)
   - `https://www.kimi.com` (Kimi — experimental, verified with synthetic layouts)
   - `https://copilot.microsoft.com` (Copilot — experimental, verified with synthetic layouts)
   - `https://www.meta.ai` (Meta AI — experimental, verified with synthetic layouts)
2. Click the **Agent Bubbles** toolbar icon:

   ![Extension popup with the active-tab host compatibility pill, live WCAG pill in the mini-chat preview, the 7-pill filter bar, and the saved custom recipes library](extension-preview.en.png)

   - **Per-Site Opt-In Persistence**: Below the status bar on any of the 12 supported sites, toggle **Auto-apply on this site** to keep your theme across refreshes and new tabs. Off by default with **zero default host permissions**; enabling requests `optional_host_permissions` for that single exact origin only and registers a `document_idle` content script via `scripting.registerContentScripts({ persistAcrossSessions: true })`. Manage or revoke all granted sites in one click from the collapsible footer panel.
   - **Active-Tab Host Compatibility Pill**: The popup header shows the current tab's state — `ChatGPT · Ready`, `Claude · Active`, `<Host> · Reloaded`, `<Host> · Loading`, `<Host> · Open chat`, `Generic page` (not one of the 12 supported sites), or `Restricted page` (browser-internal pages) — so you know whether a theme can apply before you click.
   - **Live WCAG 2.1 Contrast Pill**: The Mini-Chat Preview shows the active theme's `AAA` / `AA` / `FAIL` grade and minimum ratio for the effective mode, updating with every theme, mode, and Fine-Tune change.
   - **Live Mini-Chat Preview**: The hero card embeds a live mini conversation (user bubble, assistant bubble, mini composer pill, and companion portrait) that updates instantaneously as you browse all 31 themes, toggle color modes, or adjust Fine-Tune sliders.
   - **Quick Mode & Collapsible Fine-Tune Mini-Studio**: Switch `Auto` / `Dark` / `Light` in one click, or expand **Fine-tune** to adjust **Bubble Opacity (`0–100%`)**, **Glass Blur (`0–24 px`)**, **Zen Mode**, and **Hide Companion** right inside the popup (complete with an active-override badge and **Reset** button; active overrides apply live and flow cleanly into copied `#r=` share links).
   - **Live search, full keyboard navigation & 7 filter pills**: Filter all 31 themes instantaneously by English/Chinese title, tags, mood, preset, effect, or ID across `All`, `Pinned`, `Custom`, `Dark`, `Light`, `Atmospheric`, and `Minimal`, with `★` pinned favorites kept at the top of the grid. Press **`/`** to focus search, **`ArrowDown` / `ArrowUp`** to move between themes, **`Enter`** to apply, and **`Escape`** to close the rename / paste / Fine-Tune panels or clear the search.
   - **12-Theme Saved Custom Recipes Library**: Pasted `#r=` links and imported `recipe.json` files are saved to a local library (up to 12, titled `Saved Custom · n/12`, with automatic migration of the legacy single custom slot). Each entry offers inline **Rename** (rendered as plain text, XSS-safe), **Copy `#r=`**, and **Delete**; when the library is full you are asked to delete one first.
   - **Per-site theme memory**: Remembers the last theme you applied on each supported origin and surfaces a `Last used on <Host>` hint in the hero card.
   - **2×2 Footer Actions (`recipe.json`, `#r=` Paste/Copy & Studio)**:
     - **Import `recipe.json`**: Load a local Studio recipe file.
     - **Paste `#r=` / JSON**: Open the inline paste drawer to load a Studio share URL (`https://…#r=v1.…`), bare `#r=v1.…` hash, or raw JSON recipe with live preview.
     - **Copy `#r=` Link**: Copy a stateless `#r=v1.…` share URL reflecting your selected theme plus active Mode and Fine-Tune overrides (with graceful Clipboard API → `execCommand` → manual fallback; local wallpapers/avatars are stripped automatically).
     - **Customize in Studio ↗**: Open the active theme in Online Studio / Try page in a new tab.
3. Click **Apply to Tab** to theme the active tab. **Reapply Theme** swaps cleanly without duplicate CSS or observers; **Remove** restores the page's default appearance cleanly.

### 4. Permissions & Privacy (Zero Default Host Permissions + Per-Site Opt-In)

The extension enforces strict least privilege and a zero-background architecture:

- Required permissions stay strictly `activeTab`, `scripting`, and `storage`:
  - **No** default `host_permissions`, **no** `<all_urls>` or wildcard hosts, **no** background service worker, **no** ambient `content_scripts`.
  - Declares `optional_host_permissions` strictly matching the 12 exact supported HTTPS origins (e.g. `https://chatgpt.com/*`). Permissions are requested one site at a time only when you turn on **Auto-apply on this site**, and turning it off or clicking **Revoke all site permissions** unregisters scripts and calls `permissions.remove()`.
  - **No** telemetry, **no** remote scripts, **no** remote fonts or network requests (popup CSP enforces `connect-src 'none'`).
- Without per-site persistence enabled, injection runs strictly on explicit user click inside the active tab's top-frame `ISOLATED` world (resolving `globalThis.browser ?? globalThis.chrome` cleanly across Firefox and Chromium).
- `storage.local` stores only UI language, selected theme ID, pinned theme IDs, mode override, Fine-Tune quick overrides (`quickOverrides`), per-site theme memory, opted-in site snapshots, your locally imported recipes, and minimal tab reset metadata—never conversation content. The adapter checks DOM structure and text length locally on-page to locate bubbles.
- Both `recipe.json` and pasted `#r=` / JSON inputs enforce strict validation (512 KiB JSON / 64 KiB decompressed share payload caps, nesting depth guard, prototype-pollution guard, HTTPS-only or bare `#r=v1.…` link validation, strict schema normalization) and **reject all remote or external image URLs** (inline raster Base64 `data:image/` data only).

### 5. Limitations & Testing Notes

- **Refresh behavior**: By default (with zero host permissions granted), refreshing resets the page until you click **Apply to Tab** again. Enable **Auto-apply on this site** for any supported host to keep themes active automatically across refreshes and new tabs.
- **Empty or non-chat views**: Even on exact supported HTTPS origins, pages without a visible chat or composer (such as login or settings pages) decline to mount, remove temporary CSS, and display an actionable status message.
- **Experimental hosts & synthetic fixtures**: Support for `claude.ai`, `chat.deepseek.com`, `www.perplexity.ai`, `grok.com`, `chat.qwen.ai`, `chat.mistral.ai`, `poe.com`, `www.kimi.com`, `copilot.microsoft.com`, and `www.meta.ai` is **experimental**, relies on conservative structural markers, and is verified offline against isolated synthetic HTML fixtures rather than live signed-in accounts.
- **Upstream DOM changes**: Web chat frontends evolve over time. If an active conversation reports no visible chat after an upstream site change, verify you are on a conversation view or rebuild from the latest commit.
- **Automated testing**: Run `node --test tests/extension*.test.mjs tests/browser-adapter.test.mjs` offline to verify Chromium & Firefox builds, manifest constraints, Live Mini-Chat Preview, Fine-Tune sliders, `#r=` share import/copy, per-site memory, isolation, and all 12 site adapters. For manual real-browser checks, load the unpacked folder inside an isolated temporary profile.

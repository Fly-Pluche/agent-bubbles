# 浏览器扩展（Chrome / Edge / Firefox MV3） / Browser Extension (Chrome / Edge / Firefox MV3)

[English](#english)

## 中文指南

Agent Bubbles 提供一个**零依赖、纯本地运行**的 Manifest V3 跨浏览器扩展，支持 **Chrome / Edge** 与 **Firefox（121+）**，可在 **10 个主流网页版 AI 聊天站点**上按需切换全部 **30 套内置主题**（含 10 套开发者经典配色），或导入本地 Studio 导出的 `recipe.json` 配方。

### 1. 构建与打包扩展

需要 Node.js 22.13 或更高版本（无需 `npm install`）：

```bash
# Chrome / Edge（默认 target: chromium，输出到 dist-extension/）
npm run build:extension

# Firefox MV3（自动写入 browser_specific_settings.gecko，输出到 dist-extension-firefox/）
npm run build:extension -- --target firefox
```

构建产物完全自包含，内置 `manifest.json`、弹窗界面、运行时脚本、本地编译 CSS、30 套双语主题目录、本地场景与角色资源、图标以及 `LICENSE` / `ATTRIBUTION.md`。Firefox 构建会额外写入 `browser_specific_settings.gecko`（ID `agent-bubbles@fly-pluche.github.io`、`strict_min_version: "121.0"` 及 `data_collection_permissions.required: ["none"]`）。

如需生成确定性、纯 Node.js 打包并自动校验 CRC-32 与中央目录的 zip 归档（零外部 `zip` 命令依赖），运行：

```bash
# Chrome / Edge -> dist/agent-bubbles-extension.zip
npm run package:extension

# Firefox MV3 -> dist/agent-bubbles-extension-firefox.zip
npm run package:extension -- --target firefox
```

CI 在 `push` 时也会自动构建并上传归档产物。解压后同样可通过开发者模式加载。

### 2. 从源码加载扩展

#### Chrome / Edge
1. 打开 `chrome://extensions`（Chrome）或 `edge://extensions`（Edge）。
2. 开启右上角的**开发者模式（Developer mode）**。
3. 点击**加载已解压的扩展程序（Load unpacked）**，选择 `dist-extension/` 目录。
4. 可在浏览器工具栏中固定 **Agent Bubbles**，方便一键打开弹窗。

#### Firefox（121+）
1. 先执行 `npm run build:extension -- --target firefox` 生成 `dist-extension-firefox/`。
2. 打开 `about:debugging#/runtime/this-firefox`。
3. 点击**临时载入附加组件（Load Temporary Add-on…）**，选择 `dist-extension-firefox/manifest.json`。

### 3. 支持的网站与弹窗功能

1. 打开受支持的网页对话（共 **10 个**严格精确 HTTPS 源）：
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
2. 点击工具栏中的 **Agent Bubbles** 图标打开弹窗：
   - **实时搜索（按 `/` 快速聚焦）**：按中/英文名称、风格标签、预设、动效或 ID 即时筛选全部 30 套主题。
   - **6 个分类筛选标签**：`全部`、`置顶`、`深色`、`浅色`、`氛围`、`极简`。
   - **置顶收藏（`★`）**：点击卡片或预览卡上的星标将常用主题置顶到列表顶部。
   - **外观快速覆盖（自动 / 深色 / 浅色）**：临时覆盖当前应用配方的明暗模式，不改动原始配方。
   - **按站点记忆主题**：扩展会记住你在每个受支持站点上次应用的主题，再次打开弹窗时自动选中并在预览卡显示「上次在 `<站点>` 使用」。
   - **导入自定义配方 & Studio 入口**：点击底部**导入 recipe.json**载入本地 Studio 配方，或点击**在 Studio 微调 ↗**在新标签页打开当前主题的在线 Studio / 试玩页。
3. 点击**应用到当前页**生效；切换主题后点击**重新应用**会无重复样式、无重复监听器地平滑替换；点击**移除**可彻底恢复当前标签页默认外观。

### 4. 权限与隐私说明（零额外权限）

扩展适配从 2 个站点扩展至 **10 个站点**并新增 Firefox MV3 与弹窗交互，**未申请任何新增权限**：

- 仅声明 `activeTab`、`scripting`、`storage` 三项最小权限：
  - **无** `host_permissions`、**无** `<all_urls>`、**无**后台 Service Worker、**无**内容脚本自动注入。
  - **无**遥测、**无**远程脚本、**无**远程字体或网络请求（弹窗 CSP 强制 `connect-src 'none'`）。
- 仅在用户主动点击弹窗中的**应用**按钮时，才会向当前活动标签页的顶层隔离世界（top-frame `ISOLATED` world）注入本地 CSS 与运行时（跨浏览器自动适配 `browser.*` / `chrome.*` API）。
- 本地存储（`storage.local`）仅保存你的界面语言、当前选中主题、置顶列表、外观覆盖模式、按站点记忆的主题 ID、本地导入配方以及用于检测页面刷新的最小标签页状态，不保存或上传任何聊天内容。扩展仅在当前页面检查对话结构与文本长度以识别气泡。
- 导入 `recipe.json` 时会执行严格校验（512 KiB 大小上限、JSON 嵌套深度、禁止原型污染键、严格 Schema 校验），并**拒绝任何远程或外部图片链接**（仅允许本地内联的 PNG/WebP/GIF/JPEG/AVIF Base64 `data:image/` 数据）。

### 5. 已知限制与测试说明

- **刷新页面会重置主题**：由于扩展故意不申请全站主机权限、也不启用后台常驻脚本，刷新页面或整页跳转后浏览器会清除已注入的样式与运行时。再次打开弹窗时会提示「页面已刷新，主题已重置」，并已帮你定位到该站点上次使用的主题，点击**应用到当前页**即可一键恢复。
- **非对话页与空白状态**：即使位于受支持的精确 HTTPS 源，如果当前页面尚未加载出可见对话区域或输入框（如登录页、设置页），运行时会主动拒绝挂载并自动清理临时样式，弹窗会提示打开对话后重试。
- **实验性站点与合成布局测试**：`claude.ai`、`chat.deepseek.com`、`www.perplexity.ai`、`grok.com`、`chat.qwen.ai`、`chat.mistral.ai`、`poe.com` 与 `www.kimi.com` 属于**实验性支持**，基于保守的已知结构标记实现，并在隔离的合成 HTML 布局（synthetic layouts）中完成自动化验证，未接触真实登录态账号。
- **站点 DOM 变更**：各 AI 聊天网页的前端结构可能随官方更新而变化；如更新后未检测到对话区域，请优先确认已打开实际对话或升级到最新构建。
- **自动化测试**：离线运行 `node --test tests/extension*.test.mjs tests/browser-adapter.test.mjs` 可验证构建、Chrome/Firefox manifest、权限边界、按站记忆、隔离注入与全部 10 站点适配；实机验证建议在独立临时浏览器配置（Profile）中加载。

---

## English

Agent Bubbles ships a **zero-dependency, local-only** Manifest V3 cross-browser extension for **Chrome / Edge** and **Firefox (121+)** that applies all **30 built-in themes** (including all 10 Developer Classics)—or an imported local Studio `recipe.json`—on demand across **10 AI web chat hosts**.

### 1. Build & Package the Extension

Requires Node.js 22.13+ (no `npm install` needed):

```bash
# Chrome / Edge (default target: chromium -> dist-extension/)
npm run build:extension

# Firefox MV3 (adds browser_specific_settings.gecko -> dist-extension-firefox/)
npm run build:extension -- --target firefox
```

Each build outputs a self-contained unpacked directory with `manifest.json`, popup UI, bundled runtime, compiled local CSS, the generated 30-theme catalog, local scene/avatar assets, icons, `LICENSE`, and `ATTRIBUTION.md`. Firefox builds inject `browser_specific_settings.gecko` (`id: "agent-bubbles@fly-pluche.github.io"`, `strict_min_version: "121.0"`, and `data_collection_permissions.required: ["none"]`).

To build a deterministic, CRC-32 verified zip archive using pure Node.js (zero external `zip` binary needed):

```bash
# Chrome / Edge -> dist/agent-bubbles-extension.zip
npm run package:extension

# Firefox MV3 -> dist/agent-bubbles-extension-firefox.zip
npm run package:extension -- --target firefox
```

CI also builds and uploads extension packages on `push`. Unzipped archives can be loaded in Developer mode identically.

### 2. Load from Source

#### Chrome / Edge
1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `dist-extension/`.
4. Optionally pin **Agent Bubbles** to your toolbar for one-click access.

#### Firefox (121+)
1. Build the Firefox target first: `npm run build:extension -- --target firefox`.
2. Navigate to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and select `dist-extension-firefox/manifest.json`.

### 3. Supported Sites & Popup Features

1. Open a conversation on one of the **10** exact supported HTTPS origins:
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
2. Click the **Agent Bubbles** toolbar icon:
   - **Live search (`/` shortcut)**: filter all 30 themes instantaneously by English/Chinese title, tags, mood, preset, effect, or ID.
   - **6 category pills**: `All`, `Pinned`, `Dark`, `Light`, `Atmospheric`, and `Minimal`.
   - **Pinned favorites (`★`)**: pin themes from the hero card or any theme card to keep them at the top of the grid.
   - **Quick Mode toggle (`Auto` / `Dark` / `Light`)**: override the applied color mode on the fly without modifying the underlying recipe.
   - **Per-site theme memory**: remembers the last theme you applied on each supported origin and surfaces a `Last used on <Host>` hint in the hero card.
   - **Import `recipe.json` & Studio link**: load local Studio recipes or click **Customize in Studio ↗** in the footer to open the selected theme in a new tab.
3. Click **Apply to Tab** to theme the active tab. **Reapply Theme** swaps cleanly without duplicate CSS or observers; **Remove** restores the page's default appearance cleanly.

### 4. Permissions & Privacy (Zero Extra Permissions)

Expanding to **10 web chat hosts**, Firefox MV3, and rich popup controls added **zero new permissions**:

- Strictly declares only `activeTab`, `scripting`, and `storage`:
  - **No** `host_permissions`, **no** `<all_urls>`, **no** background service worker, **no** automatic `content_scripts`.
  - **No** telemetry, **no** remote scripts, **no** remote fonts or network requests (popup CSP enforces `connect-src 'none'`).
- Injection runs strictly on explicit user click inside the active tab's top-frame `ISOLATED` world (resolving `globalThis.browser ?? globalThis.chrome` cleanly across Firefox and Chromium).
- `storage.local` stores only UI language, selected theme ID, pinned theme IDs, mode override, per-site theme memory (allowlisted origins only), your locally imported recipe, and minimal tab reset metadata—never conversation content. The adapter checks DOM structure and text length locally on-page to locate bubbles.
- Local `recipe.json` imports enforce strict validation (512 KiB size limit, nesting depth guard, prototype-pollution guard, strict schema normalization) and **reject all remote or external image URLs** (inline raster Base64 `data:image/` data only).

### 5. Limitations & Testing Notes

- **Page refresh resets the theme**: Because the extension intentionally avoids broad host permissions and background scripts, reloading or full navigation clears injected CSS and runtime state. Reopening the popup detects the reload, pre-selects your remembered theme for that site, and prompts you to click **Apply to Tab**.
- **Empty or non-chat views**: Even on exact supported HTTPS origins, pages without a visible chat or composer (such as login or settings pages) decline to mount, remove temporary CSS, and display an actionable status message.
- **Experimental hosts & synthetic fixtures**: Support for `claude.ai`, `chat.deepseek.com`, `www.perplexity.ai`, `grok.com`, `chat.qwen.ai`, `chat.mistral.ai`, `poe.com`, and `www.kimi.com` is **experimental**, relies on conservative structural markers, and is verified offline against isolated synthetic HTML fixtures rather than live signed-in accounts.
- **Upstream DOM changes**: Web chat frontends evolve over time. If an active conversation reports no visible chat after an upstream site change, verify you are on a conversation view or rebuild from the latest commit.
- **Automated testing**: Run `node --test tests/extension*.test.mjs tests/browser-adapter.test.mjs` offline to verify Chromium & Firefox builds, manifest constraints, per-site memory, isolation, imports, and all 10 site adapters. For manual real-browser checks, load the unpacked folder inside an isolated temporary profile.

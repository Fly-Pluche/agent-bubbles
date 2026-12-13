<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>零依赖、可组合的 AI 对话主题引擎。一份便携 JSON 配方，打通 12 大网页 AI 聊天、跨浏览器扩展、三大桌面客户端、16 项现代前端框架与模板、12 大编辑器与终端配色导出生态、7 格式外部主题一键导入，以及「一个种子色 → 保证 WCAG AA/AAA 的深浅双模主题」的零依赖 OKLCH 配色和谐引擎。</strong></p>

<h2><a href="https://fly-pluche.github.io/agent-bubbles/market/">立即免安装试玩 30 套主题 →</a></h2>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/">开发者经典配色（10 套）</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starship/?compare=1">深夜航行</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/?compare=1">自然与光</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">夜樱物语</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/">打开 Studio</a> ·
  <a href="README.en.md">English</a>
</p>

<p>
  <a href="#quick-start">快速开始</a> ·
  <a href="#browser-extension">浏览器扩展</a> ·
  <a href="#ai-theme-designer">Studio 与主题导入</a> ·
  <a href="#harmony">OKLCH 种子配色</a> ·
  <a href="#recipes">30 套主题库</a> ·
  <a href="#desktop">桌面与 CLI</a> ·
  <a href="docs/sdk.md">Web SDK</a> ·
  <a href="docs/benchmarks.md">基准与安全</a> ·
  <a href="CONTRIBUTING.md">投稿主题</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Themes&message=30%20Live&color=8B5CF6&labelColor=363636" alt="30 Live Themes">
  <img src="https://img.shields.io/static/v1?label=Web%20Chats&message=12%20Sites%20MV3&color=0EA5E9&labelColor=363636" alt="12 Web Chat Sites MV3">
  <img src="https://img.shields.io/static/v1?label=Desktop&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Exports&message=12%20IDE%20%2F%20Terminal%20%2F%20CSS&color=EC4899&labelColor=363636" alt="12 IDE / Terminal / CSS Export Formats">
  <img src="https://img.shields.io/static/v1?label=Imports&message=7%20IDE%20%2F%20Terminal&color=F59E0B&labelColor=363636" alt="7 IDE / Terminal Import Formats">
  <img src="https://img.shields.io/static/v1?label=Harmony&message=OKLCH%20%C2%B7%20WCAG%20AA%2FAAA&color=14B8A6&labelColor=363636" alt="OKLCH Harmony · WCAG AA/AAA">
  <img src="https://img.shields.io/static/v1?label=Starters&message=16%20Official&color=F97316&labelColor=363636" alt="16 Official Starters">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="52%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/market/"><img src="docs/theme-market.png" width="350" alt="Agent Bubbles 30 套主题市场按最高对比度（WCAG）排序：每张卡片的实时 WCAG 2.1 徽章、一键复制 CLI 按钮、/ 键搜索与开发者经典横幅"></a><br>
      <sub><strong>30 套主题市场 Pro 发现体验 · 实时 WCAG 徽章 + 一键复制 CLI</strong><br>每张卡片实时 <strong>WCAG 2.1 对比度徽章</strong>、<strong>「最高对比度 (WCAG)」/「名称 A → Z」排序</strong>、1 键 <strong>复制 CLI 命令</strong>、<code>/</code> 键搜索与 <code>?q</code>/<code>?cat</code>/<code>?sort</code>/<code>?mode</code> 可分享筛选链接；另含 <strong>2–3 套主题实时同屏对比（<code>?compare=</code>）</strong>、试玩页实时打字特效切换 / WCAG 徽章 / 一键 Quick-Use 代码 / <code>[</code><code>]</code><code>J</code><code>K</code> 键盘切题、<code>⌘K</code> 命令面板与 <code>catalog.json</code> 静态 API · <a href="https://fly-pluche.github.io/agent-bubbles/market/">打开市场</a> · <a href="docs/market.md">说明</a></sub>
    </td>
    <td width="48%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.png" width="396" alt="Chrome/Edge/Firefox MV3 扩展弹窗：当前标签页站点兼容徽章、迷你聊天预览中的实时 WCAG 对比度徽章、7 项分类筛选栏与已保存自定义配方库"></a><br>
      <sub><strong>Chrome / Edge / Firefox 扩展 Pro（MV3 · 实验版）</strong><br>支持 <strong>12 大网页 AI 聊天</strong>：当前标签页<strong>站点兼容徽章</strong>（如 <code>ChatGPT · 就绪</code>）、迷你预览内<strong>实时 WCAG 2.1 对比度徽章</strong>、<strong>12 套已保存自定义配方库</strong>（重命名 / 复制 <code>#r=</code> / 删除）与全键盘导航，零额外权限。图中使用模拟对话。<a href="#browser-extension">安装步骤</a> · <a href="docs/extension.md">支持的网站</a></sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## ⚡ 快速开始

| 想做什么 | 怎么开始 | 亮点 |
| --- | --- | --- |
| **在线试玩与同屏对比 30 套主题** | 打开[主题市场](https://fly-pluche.github.io/agent-bubbles/market/)、[开发者经典](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/)、[三端同屏](https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1)或[夜樱物语](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | 30 套免安装试玩（含 **10 套开发者经典配色** + 20 套原创与旗舰主题）；试玩页升级 **Pro 展示体验**（**实时打字特效快切 `#try-fx`**、**实时 WCAG 2.1 对比度徽章 `#try-wcag`**、**1 键 Quick-Use 接入代码弹窗**支持 CLI / Web Component / 扩展 `#r=`、**`[`/`]` 与 `J`/`K` 键盘逛 30 套主题**及 **Before / After 前后对比滑帘**）；市场内置 **Theme Compare Arena 实时对比台（`?compare=`）**、全站 `⌘K` 命令面板、**5 画幅 PNG 分享卡 + 一键复制图片**与公开 **`catalog.json` / PWA**（[市场说明](docs/market.md) · [分享范围](docs/share-cards.md)） |
| **一个种子色生成 WCAG AA/AAA 主题** | 在线 Studio 点「**OKLCH 种子配色实验室**」（`⌘K`），或运行 `npx agent-bubbles generate-theme --seed "#7c3aed" --harmony triadic --vibe glass --contrast AAA --preview` | 零依赖 **OKLCH 感知配色和谐引擎**：**6 种配色规则**（类似 / 互补 / 三角 / 分裂互补 / 单色 / 四角）× **6 种审美基调**（Midnight / Glass / Nordic / Pastel / Editorial / Cyber），深浅双模均**保证 WCAG 2.1 AA（4.5:1）或 AAA（7.0:1）**，覆盖全部 4 位内置人偶；`--export-all <dir>` 一次写出 12 种编辑器/终端配色，适合 dotfiles 一键换肤（[OKLCH 种子配色](#harmony) · [SDK 指南](docs/sdk.md)） |
| **Studio 深浅双模 / 色觉无障碍 / 7 导入 / 12 导出** | 打开[在线 Studio](https://fly-pluche.github.io/agent-bubbles/)，使用「**深浅同屏（Dark + Light）**」「**色觉模拟（CVD）**」「**导入编辑器 / 终端主题**」「**导出配色**」「**主题混搭与对比**」「**AI 设计主题**」或按 `?` | **实时深浅双模同屏预览（Dark + Light）**配双栏 WCAG 徽章；新增 **实时色觉障碍无障碍模拟器（CVD）**（红色盲 / 绿色盲 / 蓝色盲 / 全色盲灰度，基于同文档严格 CSP 安全 SVG `<feColorMatrix>`，同步作用于深浅双模预览）；**4×3 导出中心（12 大生态格式）**（VS Code/Cursor/Windsurf、Zed、Tailwind v4、CSS Variables、Ghostty、Alacritty、**WezTerm**、**Kitty**、**Warp**、Base16 YAML、Codex、OpenCode）；**7 格式拖放导入器**（新增 **Ghostty / Kitty / Alacritty**，附 **6 个一键示例**与 **180/180 终端往返对称**，自动升至 WCAG AA+）；交互式 **Mix & Diff**、**`?` 快捷键一览**、**`.ab-pack.json` 合集**与 **1 键 README 徽章**（[原生配色](docs/native-themes.md) · [AI 主题](docs/ai-themes.md)） |
| **用在 12 大网页 AI 聊天** | `npm run build:extension`（Firefox 加 `-- --target firefox`；`package:extension` 打校验 zip）→ 开发者模式加载 | Chrome / Edge / Firefox MV3 扩展（从源码构建，未上架商店），覆盖 **ChatGPT、Gemini** 及实验性 **Claude、DeepSeek、Perplexity、Grok、Qwen、Mistral、Poe、Kimi、Copilot、Meta AI**，自带**实时迷你预览 + 实时 WCAG 对比度徽章、12 套已保存自定义配方库、当前站点兼容徽章、全键盘导航（`/` · `↑`/`↓` · `Enter` · `Esc`）、微调滑块与 `#r=` 链接粘贴/复制**，严格仅 `activeTab`/`scripting`/`storage` 三权限（[扩展说明](docs/extension.md)） |
| **用在三大桌面客户端与终端 CLI** | 克隆仓库 → `npm run preview`（或 `node bin/cli.mjs themes --preview catppuccin-mocha`） | 本地 Studio Setup Pro 内置 **SHA-256 跨机便携配置包**、**只读自启动巡检（`autostart-status`）**、**已保存配方差异对比**、**命名备份快照选择器**与 **内联 Doctor 修复建议**；CLI 支持 **24 位真彩 ANSI 终端预览（`themes --preview <id>`）**、**12 格式 `export-native`** + **`export-native <preset> --all <dir>` 一键全格式批量导出**（含 `INDEX.txt`）与 **7 格式 `import-theme`**（[桌面说明](docs/setup.md) · [兼容性](docs/desktop-compatibility.md) · [交给 AI 安装](#agent-setup)） |
| **嵌入现代前端框架、自托管 Chat UI 或 dotfiles 换肤** | 查看 [16 项官方示例目录](examples/README.md)：[HTMX / Alpine.js](examples/htmx-alpine-starter/README.md)、[Dotfiles 一键换肤](examples/dotfiles-rice-workflow/README.md)、[`catalog.json` API 消费者（Raycast / Alfred / fzf）](examples/catalog-api-consumer/README.md)、[Next.js 15 App Router](examples/nextjs-app-router/README.md)、[Vercel AI SDK (`useChat`)](examples/vercel-ai-sdk-starter/README.md)、[React 19](examples/react-starter/README.md)、[Vue 3](examples/vue-starter/README.md)、[Svelte 5](examples/svelte-starter/README.md)、[SolidJS](examples/solid-starter/README.md)、[Astro](examples/astro-starter/README.md)、[Tailwind v4](examples/tailwind-v4-starter/README.md)、[Open WebUI](examples/open-webui-theme/README.md) 或 `<agent-bubbles-chat>` | 零依赖原生 ESM、完整 [TypeScript 类型](types/index.d.ts)、[JSON Schema 2020-12](schemas/recipe.schema.json)、OKLCH `generateHarmonyTheme`（`agent-bubbles/harmony`）、12 格式 `exportNativeTheme`、7 格式 `importExternalTheme`、`diffRecipes`、`validateRecipe` / `auditRecipeContrast`、静态 **`catalog.json` API**、纯 SVG `--mascot builtin-svg --lean` 构建，以及内核/CDP 全面加固（防原型污染、终态 `destroyed`、零泄漏 CDP 计时器、500 次 Fuzz + 20 轮 Chromium 零泄漏验证，见 [SDK 指南](docs/sdk.md) · [性能基准](docs/benchmarks.md)） |

**分享与隐私边界。** 主题市场无登录、无后端或统计上报，收藏保存在当前浏览器本地，可生成仅含公开主题编号的合集链接（`?list=…`）与 2–3 套主题同屏对比链接（`?compare=…`）。Studio 与扩展的 `#r=v1.…` 分享链接及默认 `export-bundle` 跨机迁移包自动省略壁纸与自定义头像（保留图片请导出 `recipe.json` 或显式传 `--include-inline-assets`），但包含自定义模型名与匹配规则，分享前请核对；示例对话、打字内容与模拟状态不会随链接或展示卡外传。

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![三端主力主题同框：Antigravity 星夜黑曜石、Codex Desktop 夜樱物语、DSH Harness 极地鲸霜](docs/showcase-triptych.png)

---

### 桌面客户端：4 步临时试用与还原

**1. 准备配方。** 在线 Studio 可以设计、从 VS Code/Zed/Base16/Tailwind/Ghostty/Kitty/Alacritty（7 格式）一键导入、用色觉模拟（CVD）校验无障碍区分度、混搭、对比差异、校验 WCAG 对比度、打包 `.ab-pack.json` 合集、分享和导出主题。点「导出配方」保存 `recipe.json`，也可以跳过导出，直接在本地挑选 30 套内置主题之一，或用「**导入编辑器 / 终端主题**」/「**主题混搭与对比**」/「**随机灵感**」/「**AI 设计主题**」生成草稿。

**只想把配色带去编辑器、终端或前端框架？** 在 Studio 点「**导出配色**」（4×3 导出中心）或运行 `node bin/cli.mjs export-native`（支持 `--all <dir>` 一次性批量写出全部 12 份文件 + `INDEX.txt`），一键复制或下载 **12 种生态格式**：**VS Code / Cursor / Windsurf**、**Zed Editor**、**Tailwind CSS v4**、**CSS Variables**、**Ghostty**、**Alacritty**、**WezTerm**、**Kitty**、**Warp**、**Base16 YAML**、**Codex Desktop** 与 **OpenCode**（全部经过 WCAG AA 对比度校验；原生配色不包含气泡形状、粒子与角色，详见[原生配色说明](docs/native-themes.md)）。要使用完整效果，请继续以下步骤。

**2. 打开本地 Studio。** 使用 Git 和 **Node.js 22.13+**，无需 `npm install`。

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

打开终端打印的本机地址（默认端口 `4173`，用 `npm run preview -- --port 0` 自动选择空闲端口）。选好客户端，导入配方或挑选主题，点「保存当前主题」。

**3. 临时应用、便携迁移包、命名快照备份与内联诊断。** 在本地 Studio 点「用在电脑上」。Setup Pro 对话框自动展示本机检测到的桌面客户端，并在应用前展示当前草稿与本机已保存配方的 **图层差异对比（Saved Recipe Diff）**；支持按快照 ID 浏览与恢复任意 SHA-256 校验快照的 **备份快照选择器**，支持 **SHA-256 跨机便携配置包导出/导入（先 Dry-Run 差异预览再自动备份写入）**，以及一键运行的 **诊断连接（Inline Doctor Fix-Hints + 只读自启动健康徽章）**（列出各宿主的本机状态与可复制的按系统修复命令）。已有调试窗口时点「临时应用」并核对窗口回执，点「移除临时主题」即可还原。macOS 三个客户端及 Windows 的 Antigravity 支持从默认路径「启动并临时应用」（未开启调试的已运行客户端需先保存工作并手动退出）。此操作不安装登录服务。[桌面与 CLI 说明](docs/setup.md)

也可以在另一个终端直接用命令行：

```sh
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs autostart-status --target antigravity
node bin/cli.mjs setup --target codex --backup
node bin/cli.mjs launch --target codex
```

将 `codex` 换成 `antigravity` 或 `dsh` 可选择其他客户端。Windows 和 Linux 上启动 Codex 或 DSH 时需加 `--app-path` 指向可执行文件。若报告更新了 0 个窗口，请先打开聊天页面并检查端口后重试。

**4. 还原。** 停止任何正在运行的 `watch` 后执行 `node bin/cli.mjs clean-inject --target codex` 移除临时主题。临时主题仅通过本机回环 CDP 连接加载，绝不修改应用安装包。如需关闭本次启动开启的调试端口，完全退出客户端再按平时方式打开即可。持久安装与登录服务各有独立[卸载命令](#desktop)。

---

<a id="browser-extension" name="browser-extension"></a>

### 🧩 跨浏览器扩展（Chrome / Edge / Firefox MV3 · 实验版）

从源码一键构建 Manifest V3 扩展（未上架商店），在 **12 个网页版 AI 聊天站点**按需体验全部 **30 套本地主题**、粘贴 Studio `#r=` 分享链接或导入自己的 `recipe.json`：

- **常规支持**：**ChatGPT**（`chatgpt.com`）、**Gemini**（`gemini.google.com`）
- **实验性支持**（基于隔离合成布局验证）：**Claude**（`claude.ai`）、**DeepSeek**（`chat.deepseek.com`）、**Perplexity**（`www.perplexity.ai`）、**Grok**（`grok.com`）、**Qwen**（`chat.qwen.ai`）、**Mistral**（`chat.mistral.ai`）、**Poe**（`poe.com`）、**Kimi**（`www.kimi.com`）、**Copilot**（`copilot.microsoft.com`）、**Meta AI**（`www.meta.ai`）

**全新弹窗迷你工作台与零额外权限承诺：**
- **当前标签页站点兼容徽章（Host Compatibility Pill）**：打开弹窗即显示当前页面状态，如 `ChatGPT · 就绪`、`Claude · 已生效`、`Gemini · 未开对话`、`普通网页` 或 `受限页面`，应用前就知道能否生效。
- **实时 WCAG 2.1 对比度徽章**：迷你聊天预览右上角随主题、深浅模式与微调实时显示 `AAA` / `AA` / `FAIL` 评级与最低对比度。
- **12 套已保存自定义配方库（Saved Custom Recipes）**：粘贴的 `#r=` 链接与导入的 `recipe.json` 自动入库（最多 12 套，兼容迁移旧版单槽配方），支持内联 XSS 安全重命名、复制 `#r=` 与删除；筛选栏共 7 项（全部 / 置顶 / 自定 / 深色 / 浅色 / 氛围 / 极简）。
- **全键盘导航**：`/` 聚焦搜索、`↓` / `↑` 在主题间移动、`Enter` 应用、`Esc` 清空搜索。
- **实时迷你聊天预览（Live Mini-Chat Preview）**：顶部预览卡内嵌实时渲染的用户/助手气泡、迷你输入框与角色，切换主题、深浅模式或微调滑块所见即所得。
- **折叠式微调迷你工作台（Fine-Tune Mini-Studio）**：外观切换旁点 **「微调」** 展开滑块，直接在弹窗内调节 **气泡不透明度（0–100%）**、**毛玻璃模糊（0–24 px）**、**专注模式（Zen）** 与 **隐藏角色**，带生效计数徽章与一键恢复默认。
- **`#r=` 分享链接一键粘贴/复制与 2×2 底部工具栏**：除实时搜索（`/`）、6 分类筛选（另加「自定义」配方库筛选）、`★` 置顶收藏与按站点记忆外，底部 2×2 工具栏支持 **导入 `recipe.json`**、**粘贴 `#r=` / JSON**、**复制 `#r=` 链接**（完整携带当前外观与微调参数）及 **在 Studio 微调 ↗**。
- **最小权限边界**：扩展至 12 个站点仍严格仅声明 `activeTab`、`scripting`、`storage` 三项权限——**无** `host_permissions`、**无** `<all_urls>`、**无**后台 Service Worker、**无**网络请求（`connect-src 'none'`），仅在你手动点击时作用于当前活动标签页。

```sh
# Chrome / Edge（输出到 dist-extension/）
npm run build:extension
npm run package:extension                      # 可选：生成确定性 CRC-32 校验包 dist/agent-bubbles-extension.zip

# Firefox MV3（输出到 dist-extension-firefox/，含 gecko browser_specific_settings）
npm run build:extension -- --target firefox
npm run package:extension -- --target firefox  # 可选：dist/agent-bubbles-extension-firefox.zip
```

- **Chrome / Edge**：打开 `chrome://extensions` 或 `edge://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 `dist-extension/`。
- **Firefox（121+）**：打开 `about:debugging#/runtime/this-firefox` →「临时载入附加组件」→ 选择 `dist-extension-firefox/manifest.json`。

详见[跨浏览器扩展说明](docs/extension.md)。

> 自动测试使用合成聊天布局；macOS 上另用 DSH Desktop 0.15.0 验证了临时应用与移除。网页或客户端升级可能影响适配，详见[兼容性检查](docs/desktop-compatibility.md)。

---

<a id="ai-theme-designer" name="ai-theme-designer"></a>

### ✨ Studio 高效工作台：OKLCH 种子配色、深浅双模、色觉无障碍模拟、7 格式导入、12 格式导出与 AI 设计

- **OKLCH 种子配色实验室（Seed Color Harmony Lab）**：工具栏 `#open-harmony-lab` 或 `⌘K` 搜索「OKLCH 种子配色实验室」，取色器 / HEX 输入与实时 OKLCH 读数、**8 个品牌种子色**与随机种子、**6 种审美基调**、**AA / AAA** 切换，并用 **3×2 网格同屏对比全部 6 种配色规则**（每张卡片均展示深浅双轨色板与实时对比度）；支持接入撤销栈的 **应用到 Studio**、**复制 `#r=` 链接**与 **下载 JSON**。
- **企业级高对比度与键盘无障碍**：Studio、主题市场与各弹窗完整适配 `@media (forced-colors: active)`（仅色块保留 `forced-color-adjust: none`）、`@media (prefers-contrast: more)` 与 `@media (prefers-reduced-motion: reduce)`，并提供清晰的键盘焦点环；`<agent-bubbles-chat>` 的 Shadow DOM 语义区域为 `role="region"`，可用 `aria-label` 属性自定义。
- **深浅双模同屏实时预览（Side-by-Side Dark & Light Dual-Mode Preview）**：在 Studio 预览栏点击 **「深浅同屏 / Dark + Light」**（或 `⌘K` 直达），左右并排同时渲染同一配方的深色与浅色外观，打字输入、模型与状态、专注模式及示例切换实时同步，双栏各自独立展示 **WCAG 2.1 实时对比度徽章**，关闭时零额外伴随 DOM 开销。
- **实时色觉障碍无障碍模拟器（Live CVD Simulator）**：预览栏内置色觉下拉选择器（`#vision-mode`，同步接入 `⌘K` 与 `?` 快捷键），基于 Machado et al. (2009) 线性 sRGB 矩阵与 Rec.709 亮度权重，通过同文档 SVG `<feColorMatrix>` 滤镜（零 `innerHTML`、严格 CSP 合规）实时模拟 **红色盲（Protanopia）**、**绿色盲（Deuteranopia）**、**蓝色盲（Tritanopia）** 与 **全色盲 / 灰度（Achromatopsia / Monochrome）**；无缝作用于单栏与 **深浅双模同屏预览**，实时展示气泡区分度与 ΔE 徽章（`#vision-pill`），仅影响预览、绝不改动配方与导出内容。
- **7 格式编辑器与终端主题导入器（Import IDE / Terminal）**：在 Studio 点击「**导入编辑器 / 终端主题**」（或 `⌘K` 直达），拖放或粘贴 **VS Code / Cursor JSONC**、**Zed v0.2.0**、**Base16/Base24 YAML/JSON**、**CSS `:root` / Tailwind CSS v4 `@theme`**、**Ghostty**、**Kitty** 或 **Alacritty TOML**（内置 **6 个一键示例**），零依赖解析并自动将对比度提升至 **WCAG AA+**，通过 **180/180 终端导出↔导入往返对称验证**（30 套主题 × 3 终端格式 × 双模式），一键应用且支持单步撤销（CLI 同步提供 `agent-bubbles import-theme` 与 SDK `agent-bubbles/import-theme`）。
- **12 格式 4×3 原生配色导出中心（Export Colors）**：4×3 响应式页签弹窗涵盖 **VS Code / Cursor / Windsurf**、**Zed Editor**、**Tailwind CSS v4**、**CSS Variables**、**Ghostty**、**Alacritty**、**WezTerm**、**Kitty**、**Warp**、**Base16 YAML**、**Codex Desktop** 与 **OpenCode** 共 **12 大生态格式**（全部接入 `⌘K` 与 `?` 快捷键），支持深浅模式切换、色板预览、代码高亮样例、一键复制与文件下载（CLI 另支持 `export-native <preset> --all <dir>` 一次性批量导出，详见[原生配色指南](docs/native-themes.md)）。
- **全站 `⌘K` 命令面板与 `?` 快捷键一览**：在 Studio、主题市场与所有主题试玩页按 `⌘K` / `Ctrl+K` 瞬切 30 套主题、深浅双模、色觉模拟、7 格式导入与 12 大生态导出；在 Studio 任意非输入区按 **`?`** 唤出全套键盘快捷键速查表。
- **交互式主题混搭与可视化配方 Diff（Mix & Diff）**：
  - **Theme Blender（A + B 混搭）**：从 30 套内置主题或当前草稿中任选两套主题，按图层（`surface` / `backdrop` / `typingFx` / `ornaments` / `mascot`）独立勾选来源（支持交换 A ↔ B、50/50 经典混搭、实时混搭预览与实时 WCAG 对比度徽章），一键应用并记为单步撤销。
  - **Visual Recipe Diff（配方变更对比）**：将当前草稿与基础预设或任意目录主题逐项对比，按图层筛选差异、支持单个图层精准还原（**Revert Layer**）以及一键复制 Markdown 差异摘要（**Copy Markdown Diff**）。
- **便携 `.ab-pack.json` 我的主题合集与 1 键 GitHub README 徽章**：
  - 在「我的主题」将所有本地自建主题批量 **导出合集 / 导入合集** 为 `.ab-pack.json` 文件（最多 50 套、≤ 512 KiB，自动 Schema 校验与去重）。
  - 在分享面板打开 **「README 徽章」** 一键复制 Shields.io Markdown 徽章，粘贴到 GitHub README 或 PR 中，访客点击即可在在线 Studio 实时试玩你的主题。
- **实时 WCAG 2.1 对比度守卫、和弦随机灵感与 5 画幅分享卡**：实时显示 `AAA` / `AA` / `FAIL` 评级与一键 **「修复对比度」**；和弦随机灵感（Surprise me）一键抽卡；支持 `1.91:1`、`16:9`、`4:3`、`1:1`、`4:5` 五种本地 Canvas PNG 分享卡 + **一键复制图片**。
- **快速调节、透底参照与 AI 设计主题**：分别修改用户气泡、助手回复与输入框材质并支持撤销（`↶` / `Ctrl/Cmd+Z`）；「**AI 设计主题**」默认在本地构造受限提示词供外部 AI 生成 JSON（先看差异再手动应用），仅在浏览器已就绪 `window.LanguageModel` 时提供端侧一键生成，零云端请求、无需 API Key。详见[AI 主题设计器说明](docs/ai-themes.md)。

![Agent Bubbles 客制化工作台：展示东京雨夜（Tokyo Rain）实时深浅双模同屏预览（Dark + Light）与双栏实时 WCAG 对比度徽章（AAA 9.1:1 / AA 4.8:1），搭配 ⌘K 命令面板、? 快捷键、Mix & Diff、Import IDE / Terminal、Export Colors 与 Surprise me](docs/hero-studio.png)

---

<a id="harmony" name="harmony"></a>

### 🎨 OKLCH 种子配色和谐引擎：一个 HEX → 保证 WCAG AA/AAA 的完整主题

零依赖的 `agent-bubbles/harmony` 在 OKLCH 感知色彩空间中推导色相，把任意种子色变成可直接使用的深浅双模配方：**6 种配色规则**（`analogous` / `complementary` / `triadic` / `split-complementary` / `monochrome` / `tetradic`）× **6 种审美基调**（`midnight` / `glass` / `nordic` / `pastel` / `editorial` / `cyber`），在深色与浅色模式、全部 4 位内置人偶上均保证 **WCAG 2.1 AA（4.5:1）** 或 **AAA（7.0:1）**，输出配方通过 `validateRecipe` 严格校验。

```sh
# 真彩 ANSI 深浅双模预览（自动遵守 NO_COLOR / --no-color）
npx agent-bubbles generate-theme --seed "#7c3aed" --harmony triadic --vibe glass --contrast AAA --preview

# 写出配方 JSON
npx agent-bubbles generate-theme "#0ea5e9" --harmony analogous --vibe nordic --out ocean.json

# dotfiles 一键换肤：配方 + 全部 12 种编辑器/终端配色 + INDEX.txt
npx agent-bubbles generate-theme --seed "#f97316" --harmony split-complementary --vibe cyber --export-all ./my-rice
```

```js
import { generateHarmonyTheme, generateHarmonyVariants } from 'agent-bubbles/harmony';

const { recipe, contrast } = generateHarmonyTheme({ seed: '#7c3aed', harmony: 'triadic', vibe: 'glass', contrastTarget: 'AAA' });
console.log(contrast.dark.grade, contrast.light.grade); // 'AAA' 'AAA'
const allSix = generateHarmonyVariants('#7c3aed', { contrastTarget: 'AA' }); // 6 种配色规则各一份结果
```

Studio 中的「**OKLCH 种子配色实验室**」提供同一引擎的可视化版本；完整 API 见 [SDK 指南](docs/sdk.md)。

---

<a id="agent-setup" name="agent-setup"></a>

### 🤖 让 AI Agent 一句话帮你安装

把以下提示直接发给能操作本机的 Agent：

```text
请在本机使用 https://github.com/Fly-Pluche/agent-bubbles.git 的现有仓库或克隆一份。
检查 Node.js 22.13+，识别我的桌面客户端（antigravity、codex 或 dsh）。
在仓库目录运行 node bin/cli.mjs doctor --target <宿主> --fix-hint。
如可用，用 node bin/cli.mjs setup --target <宿主> --backup 备份并临时应用主题。
若需退出正在运行的客户端，请提醒我先保存工作，不要强制退出或启用自启动。
运行 npm run preview -- --port 0，告诉我本机地址、实际更新结果和还原命令。
```

---

<a id="recipes" name="recipes"></a>

## 🎨 30 套主题库、10 套开发者经典与全新视效

内置 **7 套风格预设** + **23 套精选配方** = **30 套统一目录主题**（包含 **10 套开发者经典配色** + **20 套原创与三端旗舰主题**），每个视觉层（`surface` / `backdrop` / `typingFx` / `ornaments` / `mascot` / `policy`）均可独立开关、在 Studio 混搭器中自由拼装：

- **11 款打字特效与 5 种氛围背景层**：全新加入 **`ink-ripple`**（墨韵涟漪）打字特效与 **`fireflies`**（萤火夏夜）漂浮微光背景层，与 **`aurora-ribbon`**（极光流光）、**`matrix-glyph`**（矩阵微光）及 **`aurora`**（极光天幕）同场组合。
- **市场 3 主题实时同屏对比台（Theme Compare Arena）**：在[主题市场](https://fly-pluche.github.io/agent-bubbles/market/)勾选 **2–3 套主题**即可并排打开实时聊天对比台——在任意输入框打字即刻**跨栏同步触发各自打字特效**，支持全局深浅模式切换、实时 WCAG 徽章与可分享的 `?compare=` 链接（详见[市场说明](docs/market.md)）。
- **试玩页 Pro 展示升级（全部 30 套主题）**：在任意主题试玩页（`/themes/<slug>/`）底部工具栏直接用 **实时打字特效快切（`#try-fx`）** 现场混试全部 11 款打字特效，标题栏实时展示 **WCAG 2.1 对比度徽章（`#try-wcag`）**，点 **「快速使用 / Quick Use」** 一键复制 **CLI / Web Component / 扩展 `#r=`** 接入代码，按 **`[` / `]`** 或 **`J` / `K`** 键盘速览全部 30 套主题，并可随时开启 **Before / After 前后对比滑帘**。

![内置预设示意图，包含 QQ 萌宠、冬日积雪、春樱飘落、赛博霓虹、复古像素、奶油手账](docs/presets-showcase.png)

![模块化混搭配方对照：毛玻璃不透明度、光标樱花绽放与极简胶囊输入框](docs/recipe-gallery.png)

### 🌟 开发者经典配色合集（10 套 · 定制矢量封面 + WCAG AA/AAA 校验）

| 主题（在线试玩） | JSON 配方 | 风格亮点 |
| --- | --- | --- |
| [卡布奇诺摩卡 · Catppuccin Mocha](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/) | [JSON](examples/recipes/catppuccin-mocha.json) | 柔和淡紫与蓝宝石点缀铺陈于天鹅绒摩卡底色，搭配微光星屑与光标星火。 |
| [东京之夜·风暴 · Tokyo Night Storm](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-night-storm/) | [JSON](examples/recipes/tokyo-night-storm.json) | 深邃东京夜蓝质感搭配青蓝流光细边、柔和夜雨斜落与光标霓虹脉动。 |
| [玫瑰松·暮月 · Rosé Pine Moon](https://fly-pluche.github.io/agent-bubbles/themes/rose-pine-moon/) | [JSON](examples/recipes/rose-pine-moon.json) | 低饱和鸢尾紫、玫瑰粉与柔金暮光交织，辅以静谧星光与暖金星火。 |
| [北欧极光 · Nord Aurora](https://fly-pluche.github.io/agent-bubbles/themes/nord-aurora/) | [JSON](examples/recipes/nord-aurora.json) | 极地石板灰与冰霜青蓝，搭配极光微光、细雪轻落与霜融键入动效。 |
| [复古暖棕 · Gruvbox Warm](https://fly-pluche.github.io/agent-bubbles/themes/gruvbox-warm/) | [JSON](examples/recipes/gruvbox-warm.json) | 经典复古琥珀与赤陶纸韵，深色浓缩咖啡与浅色暖米纸页，配细腻点阵底幕。 |
| [德古拉棱镜 · Dracula Prism](https://fly-pluche.github.io/agent-bubbles/themes/dracula-prism/) | [JSON](examples/recipes/dracula-prism.json) | 紫罗兰、兰花粉与青色通透玻璃，兼具棱镜高光折射与棱镜键入动效。 |
| [原子暗夜 · One Dark Pro](https://fly-pluche.github.io/agent-bubbles/themes/one-dark-pro/) | [JSON](examples/recipes/one-dark-pro.json) | 致敬 Atom / VS Code 经典冷调黑曜石板质感，搭配天蓝高光、静谧点阵底幕与极光丝带光标轨迹。 |
| [日蚀暮蓝 · Solarized Dusk](https://fly-pluche.github.io/agent-bubbles/themes/solarized-dusk/) | [JSON](examples/recipes/solarized-dusk.json) | 致敬精密光学配色 Solarized，深海蓝绿暮色与暖羊皮浅底兼备，辅以流动极光暮幕与光标丝带。 |
| [摩诺凯暗金 · Monokai Pro](https://fly-pluche.github.io/agent-bubbles/themes/monokai-pro/) | [JSON](examples/recipes/monokai-pro.json) | 暖炭灰剧场基底交织明金、珊瑚粉与薄荷绿高光，搭配细微发光边框与代码矩阵键入动效。 |
| [常青苔森 · Everforest Moss](https://fly-pluche.github.io/agent-bubbles/themes/everforest-moss/) | [JSON](examples/recipes/everforest-moss.json) | 护眼低疲劳柔和森林绿与暖苔藓质感，融入翠绿高光、林间极光微晕、轻舞萤火与光标星屑。 |

### ✨ 氛围场景与三端精选配方（13 套，另有 7 套内置基础预设）

| 精选配方（在线试玩） | JSON 配方 | 风格亮点 |
| --- | --- | --- |
| [深空星舰](https://fly-pluche.github.io/agent-bubbles/themes/starship/) | [JSON](examples/recipes/starship.json) | 星舰穿过轨道，光标留下冰蓝星芒。 |
| [深海鲸落](https://fly-pluche.github.io/agent-bubbles/themes/whale-fall/) | [JSON](examples/recipes/whale-fall.json) | 鲸鱼穿过光束，打字时气泡从光标向上浮。 |
| [东京雨夜](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-rain/) | [JSON](examples/recipes/tokyo-rain.json) | 雨丝划过城市天际线，输入时边缘亮起霓虹。 |
| [京都深秋](https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/) | [JSON](examples/recipes/kyoto-autumn.json) | 鸟居、落日和纸页上的枫叶，打字时红叶回旋。 |
| [萤火森林](https://fly-pluche.github.io/agent-bubbles/themes/firefly-forest/) | [JSON](examples/recipes/firefly-forest.json) | 月光下的树林与浮动萤火，配上金色打字星光。 |
| [液态玻璃](https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/) | [JSON](examples/recipes/liquid-glass.json) | 半透明曲面、棱镜光斑和随输入散开的碎光。 |
| [星夜黑曜石（Antigravity 同款）](https://fly-pluche.github.io/agent-bubbles/themes/starlight/) | [JSON](examples/recipes/obsidian-starlight-cyber.json) | 暗夜黑曜石毛玻璃、紫蓝极细流光边、HUD 准星、星尘粒子与 1.25× 立体探头小人。 |
| [夜樱物语（Codex 同款）](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | [JSON](examples/recipes/night-sakura-velvet.json) | 暗夜绯梅丝绒卡片、随主题变色的代码块、飘落樱瓣、枝头樱花与柔润樱粉聚焦光晕。 |
| [极地鲸霜（DSH 同款）](https://fly-pluche.github.io/agent-bubbles/themes/frost/) | [JSON](examples/recipes/arctic-frost-whale.json) | 清透冰霜玻璃、无缝冰晶霜角、自然薄雪脊、暗夜飘雪与可爱 Q 版鲸鱼尾。 |
| [霓虹雪夜](https://fly-pluche.github.io/agent-bubbles/themes/cyber-frosted-snow/) | [JSON](examples/recipes/cyber-frosted-snow.json) | 65% 不透明度 + 12 px 模糊的赛博霓虹，混搭落雪、星芒打字特效与角色尾饰。 |
| [樱花光标](https://fly-pluche.github.io/agent-bubbles/themes/sakura-glass-caret/) | [JSON](examples/recipes/sakura-glass-caret.json) | 浅色半透和纸樱花，背景花瓣飘落并在输入光标处绽放。 |
| [专注输入框](https://fly-pluche.github.io/agent-bubbles/themes/focus/) | [JSON](examples/recipes/minimal-focus-composer.json) | 极简 iMessage 气泡、32 px 发光胶囊输入框与固定 Claude 陪伴人偶。 |
| [像素街机](https://fly-pluche.github.io/agent-bubbles/themes/retro-arcade-pop/) | [JSON](examples/recipes/retro-arcade-pop.json) | 像素双框与星尘背景，带像素打字粒子与自定义 `qwen` / `grok` 模型路由示例。 |

---

## 🐾 按模型自动切换人偶

内置识别 **Gemini、Claude、ChatGPT、DeepSeek**（工作台可继续扩展 **Qwen、Grok、Kimi** 或任意自定义关键词/正则规则），并随 `idle` / `thinking` / `done` / `error` 状态实时切换表情。

![四模型 Q 版人偶及实时状态表情展示](docs/personas.png)

可随时切换为 **100% 纯 MIT 原创矢量 SVG**（`--mascot builtin-svg --lean`，构建产物零 WebP 内联数据）或导入自己的 PNG / WebP / GIF 角色包（[custom-character-pack.json](examples/custom-character-pack.json)）。

---

<a id="desktop" name="desktop"></a>

## 🖥️ 桌面端与 CLI 工具箱

### 跨平台安装：npx / Nix / Homebrew / Scoop

零运行时依赖，只需 Node.js 22.13+。仓库自带 [Nix Flake](https://github.com/Fly-Pluche/agent-bubbles/blob/main/flake.nix)、[Homebrew Formula](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/homebrew/agent-bubbles.rb) 与 [Scoop Manifest](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/scoop/agent-bubbles.json) 模板（详见[打包指南](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/README.md)）：

```sh
npx agent-bubbles doctor                               # 任意平台，免安装
nix run github:Fly-Pluche/agent-bubbles -- doctor      # NixOS / nix-darwin / Linux / macOS
brew install --HEAD ./packaging/homebrew/agent-bubbles.rb   # macOS / Linuxbrew（在仓库目录内）
scoop install .\packaging\scoop\agent-bubbles.json          # Windows（在仓库目录内）
```

### 桌面客户端管理、跨机便携迁移包、自启动巡检与备份还原

用 `doctor --fix-hint` 检查已安装客户端、调试连接并生成按系统定制的可复制修复命令；用 `autostart-status` 跨平台只读巡检登录服务与已保存配方健康度；用 `export-bundle` / `import-bundle` 在多台电脑之间通过 SHA-256 校验包无痛迁移多宿主配置（支持 `--dry-run` 差异预览与自动备份）；用 `setup --backup` 一步完成检测、SHA-256 备份并应用主题；`launch` 启动或复用桌面客户端，`watch` 在刷新与新窗口后自动恢复。

```sh
node bin/cli.mjs info
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs autostart-status --target antigravity
node bin/cli.mjs setup --backup
node bin/cli.mjs export-bundle --out my-desktop.ab-bundle.json
node bin/cli.mjs import-bundle my-desktop.ab-bundle.json --dry-run
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
node bin/cli.mjs backup
node bin/cli.mjs restore
```

### 终端真彩预览、OKLCH 种子配色、7 格式外部导入、配方对比、12 格式批量导出与基准测试 CLI

```sh
# 一键应用任意 30 套主题、本地配方 JSON 或 #r= 分享链接（支持 --mode / --typing-fx / --dry-run / --json）
node bin/cli.mjs apply catppuccin-mocha --dry-run
node bin/cli.mjs apply tokyo-night-storm --mode light --typing-fx aurora-ribbon
node bin/cli.mjs --version

# 浏览全部 7 套内置预设与 23 套示例配方及其 WCAG 对比度评级
node bin/cli.mjs themes

# 24 位真彩 ANSI 终端预览任意主题色板与模拟聊天气泡（自动遵守 NO_COLOR / --no-color）
node bin/cli.mjs themes --preview catppuccin-mocha
node bin/cli.mjs themes --preview tokyo-rain --mode light --no-color

# 7 格式外部主题导入：VS Code/Cursor JSONC、Zed、Base16、CSS/Tailwind、Ghostty、Kitty、Alacritty → WCAG AA+ 配方
node bin/cli.mjs import-theme tokyo-night.color-theme.jsonc --out my-tokyo.json
node bin/cli.mjs import-theme catppuccin-mocha.ghostty --out mocha-from-ghostty.json
node bin/cli.mjs import-theme nord-frost.kitty.conf --format kitty --out nord-from-kitty.json

# 用一个种子色生成 WCAG AA/AAA 双模配方（6 种配色规则 × 6 种基调），可加 --preview / --out / --export-all
node bin/cli.mjs generate-theme --seed "#7c3aed" --harmony triadic --vibe glass --contrast AAA --preview
node bin/cli.mjs generate-theme --seed "#22c55e" --harmony monochrome --vibe editorial --export-all ./forest-rice

# 逐层对比任意两份配方文件、预设或目录主题（支持 --markdown / --json / --exit-code）
node bin/cli.mjs diff catppuccin-mocha one-dark-pro
node bin/cli.mjs diff base.json custom.json --markdown --exit-code

# 严格校验单个或全部配方（CI 同款门禁）
node bin/cli.mjs validate --all --strict
node bin/cli.mjs validate examples/recipes/one-dark-pro.json --strict

# 运行 WCAG 2.1 对比度审计；--fix 自动计算可读修复方案（不覆盖原文件）
node bin/cli.mjs audit examples/recipes/everforest-moss.json --mode both
node bin/cli.mjs audit my-theme.json --fix --out my-theme.fixed.json

# 一键脚手架：生成自带 $schema 关联的新社区主题 JSON
node bin/cli.mjs init-theme midnight-teal --from cyber-neon --author "YourName"

# 导出独立编译 CSS（加 --mascot builtin-svg --lean 输出纯 SVG 零 WebP 产物）
node bin/cli.mjs export-css --recipe examples/recipes/nord-aurora.json --mascot builtin-svg --lean --out nord.css

# 导出 12 种编辑器与终端原生配色（codex | opencode | vscode | zed | css-vars | tailwind | base16 | ghostty | alacritty | wezterm | kitty | warp）
node bin/cli.mjs export-native --format vscode --mode dark --recipe examples/recipes/tokyo-night-storm.json
node bin/cli.mjs export-native --format wezterm --mode dark --recipe examples/recipes/starship.json --out starship.wezterm.toml
node bin/cli.mjs export-native --format kitty --mode dark --recipe examples/recipes/whale-fall.json --out whale-fall.kitty.conf
node bin/cli.mjs export-native --format warp --mode dark --recipe examples/recipes/tokyo-rain.json --out tokyo-rain.warp.yaml

# 一次性批量导出某主题的全部 12 种生态格式 + INDEX.txt 安装指南
node bin/cli.mjs export-native catppuccin-mocha --all ./catppuccin-bundle --mode dark

# 运行零依赖性能与产物体积基准套件（源码目录内；也可用 npm run bench）
node bin/cli.mjs bench
```

**可选的 Antigravity 登录服务。** `install-autostart` 注册后台 watcher，在正常启动、更新重启及 macOS 登录后恢复窗口时加载主题（默认跟随 Studio 保存的配方，可用 `--dry-run --json` 预览配置，用 `autostart-status` 只读检查健康度，卸载保留配方）：

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs autostart-status --target antigravity
node bin/cli.mjs uninstall-autostart
```

前台使用同一机制可运行 `node bin/cli.mjs watch --auto-relaunch --defer-codex-theme`。按 Ctrl+C 停止自动恢复，加 `--clean-on-stop` 可在退出时一并移除临时主题。

**单次应用与清理。** `inject` / `clean-inject` 操作当前调试窗口；Antigravity 用户也可在 `antigravity-codex-theme` 启用自定义 CSS/JS 后持久安装或卸载：

```sh
node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
node bin/cli.mjs clean-inject --target dsh --port 9224

node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
node bin/cli.mjs uninstall-codex-theme
```

---

<details>
<summary>⚙️ 开发者生态与 SDK：16 项官方模板（Next.js 15 / Vercel AI SDK / React 19 / Vue 3 / Svelte 5 / SolidJS / Astro / Tailwind v4 / HTMX / Open WebUI / Dotfiles / catalog API）、<code>&lt;agent-bubbles-chat&gt;</code>、<code>generateHarmonyTheme</code>、<code>importExternalTheme</code> 与自托管</summary>

### 16 项开箱即用的官方示例、现代前端框架模板与自托管 Chat UI 生成器

完整目录索引见 [examples/README.md](examples/README.md)（全部零运行时依赖、零 CDN、浏览器安全）：

- **Next.js 15 App Router + TypeScript Starter**：[examples/nextjs-app-router/](examples/nextjs-app-router/README.md) — 严格类型化 `'use client'` `AgentBubblesProvider.tsx`（含 `useAgentBubblesContext` 与实时 WCAG `onContrast` 回调）+ Server Component `page.tsx`。
- **Vercel AI SDK (`useChat`) Starter**：[examples/vercel-ai-sdk-starter/](examples/vercel-ai-sdk-starter/README.md) — `aiSdkBridge.mjs` 流式状态桥接（`submitted` → `streaming` → `ready` / `error`）、模型自动匹配人偶（`inferModelPersona`）、`ChatDemo.jsx` 与零 CDN 流式交互模拟器。
- **React 18 / 19 + Vite Starter**：[examples/react-starter/](examples/react-starter/README.md) — SSR 安全的 `useAgentBubbles` Hook、`<AgentBubblesChat>` 组件、实时配方 Diff 与零 CDN 演示页。
- **Vue 3 / Nuxt 3–4 Starter**：[examples/vue-starter/](examples/vue-starter/README.md) — 响应式 Composition API `useAgentBubbles` 与 `<AgentBubblesChat.vue>` 单文件组件。
- **Svelte 5 / SvelteKit Starter**：[examples/svelte-starter/](examples/svelte-starter/README.md) — 浏览器安全 `use:agentBubbles` Action（带 `onChange`/`onContrast` 回调）与 runes 驱动的 `<AgentBubblesChat.svelte>` 封装。
- **SolidJS / SolidStart Starter**：[examples/solid-starter/](examples/solid-starter/README.md) — 细粒度 `createAgentBubbles` 响应式原语、`use:agentBubbles` 指令工厂与基于 `onCleanup` 的零泄漏 `<AgentBubblesChat.jsx>`。
- **Astro 4 / 5 Island Starter**：[examples/astro-starter/](examples/astro-starter/README.md) — 零前端框架水合开销的 `<AgentBubblesChat.astro>` 组件，原生兼容 View Transitions 与 Starlight/MDX。
- **Tailwind CSS v4 `@theme` Starter**：[examples/tailwind-v4-starter/](examples/tailwind-v4-starter/README.md) — 纯 Node 生成器与零 CDN 演示页，将 30 套主题输出为 `bg-chat-user`、`text-chat-ink`、`backdrop-blur-chat` 等语义工具类。
- **Open WebUI / LibreChat / LobeChat 主题生成器**：[examples/open-webui-theme/](examples/open-webui-theme/README.md) — 一条命令将 30 套主题转为自托管 LLM 网页端的纯 CSS 样式表。
- **HTMX / Alpine.js 零构建 Starter**：[examples/htmx-alpine-starter/](examples/htmx-alpine-starter/README.md) — 服务端渲染 HTML 直接使用 `<agent-bubbles-chat>`，无需任何打包步骤。
- **Dotfiles 一键换肤工作流**：[examples/dotfiles-rice-workflow/](examples/dotfiles-rice-workflow/README.md) — `sync-rice.mjs` 用一个 OKLCH 种子色生成 WCAG AA 配方、`SUMMARY.md` 与全部 12 种原生配色。
- **`catalog.json` API 消费者**：[examples/catalog-api-consumer/](examples/catalog-api-consumer/README.md) — 读取本地或 GitHub Pages 上的 `catalog.json`，为 Raycast / Alfred / `fzf` 输出主题列表。
- **原生 Web 嵌入、Web Component、23 套配方与宿主集成**：[web-embed](examples/web-embed/README.md) · [web-component-demo](examples/web-component-demo/README.md) · [23 套 JSON 配方](examples/recipes/) · [codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs)。

### 10 行 HTML 嵌入：`<agent-bubbles-chat>` Web Component

零框架胶水代码，直接用声明式 HTML 属性接入内置全部 10 套开发者经典主题、6 套旗舰场景与 7 套预设（共 23 套同步内置主题），详见[组件演示](examples/web-component-demo/index.html)与 [SDK 指南](docs/sdk.md)：

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="one-dark-pro" mode="dark" typing-fx="ink-ripple" mascot="builtin-svg">
  <div data-ab-role="user">用 10 行 HTML 给 AI 聊天换上新主题！</div>
  <article data-ab-role="assistant">零依赖原生 Custom Element，自带 WCAG 对比度审计。</article>
  <form data-ab-role="composer"><textarea placeholder="输入试试墨韵涟漪打字特效…"></textarea></form>
</agent-bubbles-chat>
```

### 编程式浏览器引擎、主题导入、校验、对比度与结构 Diff API（零依赖 ESM + TypeScript）

完整 `.d.ts` 类型位于 [types/index.d.ts](types/index.d.ts)，配方 JSON Schema Draft 2020-12 位于 [schemas/recipe.schema.json](schemas/recipe.schema.json)（也见[网页嵌入演示](examples/web-embed/index.html)）：

```js
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles/engine';
import { importExternalTheme } from 'agent-bubbles/import-theme';
import { validateRecipe } from 'agent-bubbles/validate';
import { auditRecipeContrast } from 'agent-bubbles/contrast';
import { diffRecipes, formatRecipeDiffText } from 'agent-bubbles/diff';
import { generateHarmonyTheme } from 'agent-bubbles/harmony';

const recipe = {
  schemaVersion: 2,
  basePreset: 'cyber-neon',
  surface: { opacity: 0.82, blur: 14 },
  backdrop: { ambient: 'fireflies', effect: 'starlight', intensity: 0.45 },
  typingFx: { effect: 'ink-ripple', anchor: 'caret' },
};
const check = validateRecipe(recipe, { strict: true });
const report = auditRecipeContrast(check.normalized); // { ok, grade, minRatio, checks, suggestions }
const diff = diffRecipes({ basePreset: 'cyber-neon' }, check.normalized);
console.log(formatRecipeDiffText(diff, { format: 'markdown' }));

// 也可零依赖解析 7 种外部主题（VS Code / Zed / Base16 / Tailwind / Ghostty / Kitty / Alacritty）并自动升级 WCAG AA+
const imported = importExternalTheme('@theme { --color-chat-canvas: #0f1722; --color-chat-accent: #34d399; }');

// 或用一个种子色合成深浅双模均达 WCAG AAA 的配方
const { recipe: seeded } = generateHarmonyTheme({ seed: '#7c3aed', harmony: 'triadic', vibe: 'glass', contrastTarget: 'AAA' });

const chat = createBubbleEngine(document.querySelector('#chat'), { recipe: check.normalized }).mount();
chat.setZen(true); // 也可在编辑框外按 Alt+Shift+Z 切换专注模式
```

`agent-bubbles/share` 导出 `encodeShareRecipe` / `decodeShareRecipe` 读写与 Studio/扩展兼容的分享链接（内置防原型污染与结构深度校验）；`agent-bubbles/native-theme` 导出 `exportNativeTheme`（支持全部 **12 种格式**：`codex` / `opencode` / `vscode` / `zed` / `css-vars` / `tailwind` / `base16` / `ghostty` / `alacritty` / `wezterm` / `kitty` / `warp`）；`agent-bubbles/adapters/export-bundle` 与 `agent-bubbles/adapters/autostart` 提供桌面便携包与只读自启动巡检 API。

### 纯 SVG 构建、自定义角色包与导出

```sh
node bin/cli.mjs list
node bin/cli.mjs build --recipe examples/recipes/catppuccin-mocha.json --mascot builtin-svg --lean --out dist-svg
node bin/cli.mjs export-native --format zed --mode dark --recipe examples/recipes/everforest-moss.json --out everforest.zed.json
node bin/cli.mjs export-native catppuccin-mocha --all ./catppuccin-all --mode dark
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
```

自定义角色包模板见 [examples/custom-character-pack.json](examples/custom-character-pack.json)。

### 自托管 Studio、静态 `catalog.json` API 与 PWA

运行 `npm run build:studio` 生成 `dist-studio/` 静态站点（仓库自带 `.github/workflows/pages.yml`），自动产出：
- **`catalog.json`**（`schemaVersion: 1`，公开地址 `<shareBase>/catalog.json`）：包含全部 30 套主题的深浅色板、WCAG 2.1 对比度评级、`#r=` 分享哈希、CLI 与 Web Component 代码片段，以及 `recipes/<slug>.json` 规范配方端点；
- **SEO 与 PWA 资产**：32 条 URL 的 `sitemap.xml`、`robots.txt`、PWA `manifest.webmanifest`、`icon.svg`，以及全站 `<link rel="canonical">` 与 `<meta name="theme-color">`。

自托管时在启动预览或构建前设置 `AGENT_BUBBLES_SHARE_BASE=https://example.com/subdir/`（完整 HTTP(S) 根地址，不含凭据、查询参数或片段）。详情见 [SDK 指南](docs/sdk.md) 与 [架构设计](docs/architecture.md)。

### 宿主集成与编程 API
- Antigravity `codex-theme` 集成示例：[examples/codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs)（`agent-bubbles/adapters/codex-theme`）。
- 多宿主 CDP 控制：`import { injectIntoHost, injectIntoCodex, injectIntoDsh, injectIntoAntigravity } from 'agent-bubbles/adapters/cdp'`。
- 兼容性清单：[theme-pack.json](theme-pack.json)。

### 本地验证、基准测试与安全合规门禁

```sh
npm run check
npm run validate:recipes
npm run bench
npm test
```

实测延迟、纯 SVG 体积收益、7 项安全/无障碍门禁与 500 次 Fuzz + 20 轮 Chromium 零泄漏压力证明详见[性能基准与合规报告](docs/benchmarks.md)。

</details>

---

## 📚 工程文档与开源治理

- [架构设计（Architecture）](docs/architecture.md) · [开发者 SDK 指南（Web SDK）](docs/sdk.md) · [性能基准与安全合规（Benchmarks）](docs/benchmarks.md)
- [桌面设置与 CLI](docs/setup.md) · [原生配色与 12 格式导出 / 7 格式导入](docs/native-themes.md) · [跨浏览器扩展（MV3）](docs/extension.md)
- [主题市场指南](docs/market.md) · [AI 主题设计](docs/ai-themes.md) · [桌面兼容性](docs/desktop-compatibility.md)
- [参与贡献（Contributing）](CONTRIBUTING.md) · [安全策略（Security）](SECURITY.md) · [行为准则（Code of Conduct）](CODE_OF_CONDUCT.md) · [更新日志（Changelog）](CHANGELOG.md)

<a id="credits" name="credits"></a>

## 素材出处与开源协议

- **项目源码与原创 SVG 头像**（[chibi-svg.mjs](src/personas/chibi-svg.mjs)）：[MIT License](LICENSE)。
- **默认 `builtin-chibi` WebP 头像包**（`assets/chibi/`）：出处为 [AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)（ZipZipPipe / CrossPet 风格），项目尚无这些图片的单独再分发授权记录，完整对应关系见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)。可随时通过 `--mascot builtin-svg --lean` 输出零 WebP 的纯 MIT 矢量构建，或替换为自定义角色包。

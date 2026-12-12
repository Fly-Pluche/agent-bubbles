<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>零依赖、可组合的 AI 对话主题引擎。一份便携 JSON 配方，打通网页聊天、浏览器扩展、三大桌面客户端与六大编辑器配色生态。</strong></p>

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
  <a href="#ai-theme-designer">Studio 与主题混搭</a> ·
  <a href="#recipes">30 套主题库</a> ·
  <a href="#desktop">桌面与 CLI</a> ·
  <a href="docs/sdk.md">Web SDK</a> ·
  <a href="docs/benchmarks.md">基准与安全</a> ·
  <a href="CONTRIBUTING.md">投稿主题</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Themes&message=30%20Live&color=8B5CF6&labelColor=363636" alt="30 Live Themes">
  <img src="https://img.shields.io/static/v1?label=Web%20Chats&message=10%20Sites%20MV3&color=0EA5E9&labelColor=363636" alt="10 Web Chat Sites MV3">
  <img src="https://img.shields.io/static/v1?label=Desktop&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Exports&message=6%20IDE%20%2F%20CSS%20Formats&color=EC4899&labelColor=363636" alt="6 IDE / CSS Export Formats">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="52%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/market/"><img src="docs/theme-market.png" width="350" alt="Agent Bubbles 30 套主题市场：10 套开发者经典配色定制矢量封面与命令面板"></a><br>
      <sub><strong>30 套主题市场 · 含 10 套开发者经典配色</strong><br>支持 <code>⌘K</code> 命令面板、定制矢量封面、前后对比滑帘与合集分享 · <a href="https://fly-pluche.github.io/agent-bubbles/market/">打开市场</a> · <a href="docs/market.md">说明</a></sub>
    </td>
    <td width="48%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.png" width="396" alt="深海鲸落在 Chrome/Edge/Firefox MV3 扩展弹窗中的预览，覆盖模拟 Gemini 对话"></a><br>
      <sub><strong>Chrome / Edge / Firefox 扩展（MV3 · 实验版）</strong><br>支持 10 大网页 AI 聊天，实时搜索、置顶、深浅覆盖与按站记忆，零额外权限。图中使用模拟对话。<a href="#browser-extension">安装步骤</a> · <a href="docs/extension.md">支持的网站</a></sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## ⚡ 快速开始

| 想做什么 | 怎么开始 | 亮点 |
| --- | --- | --- |
| **在线试玩 30 套主题** | 打开[主题市场](https://fly-pluche.github.io/agent-bubbles/market/)、[开发者经典](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/)、[三端同屏](https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1)或[夜樱物语](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | 30 套免安装试玩（含 **10 套开发者经典配色** + 20 套原创与旗舰主题），支持试玩页 **Before / After 前后对比滑帘**、全站 `⌘K` 命令面板、**5 种比例 PNG 分享卡（1.91:1 / 16:9 / 4:3 / 1:1 / 4:5）+ 一键复制图片**（[市场说明](docs/market.md) · [分享范围](docs/share-cards.md)） |
| **Studio 混搭 / 导出配色 / AI 设计** | 打开[在线 Studio](https://fly-pluche.github.io/agent-bubbles/)，使用「**主题混搭与对比**」「**导出配色**」「**随机灵感**」或「**AI 设计主题**」 | 交互式 **Theme Mixer（A + B 按图层混搭）与可视化配方 Diff**、**6 种生态配色导出**（VS Code/Cursor/Windsurf、Zed、Tailwind v4、CSS Variables、Codex、OpenCode）、实时 **WCAG 2.1 对比度守卫 + 一键修复**、按住对比与 Web Embed（[原生配色](docs/native-themes.md) · [AI 主题](docs/ai-themes.md)） |
| **用在 10 大网页 AI 聊天** | `npm run build:extension`（Firefox 加 `-- --target firefox`；`package:extension` 打校验 zip）→ 开发者模式加载 | Chrome / Edge / Firefox MV3 扩展（从源码构建，未上架商店），覆盖 **ChatGPT、Gemini** 及实验性 **Claude、DeepSeek、Perplexity、Grok、Qwen、Mistral、Poe、Kimi**，严格仅 `activeTab`/`scripting`/`storage` 三权限（[扩展说明](docs/extension.md)） |
| **用在三大桌面客户端** | 克隆仓库 → `npm run preview`（或 `node bin/cli.mjs setup --backup`） | 本地 Studio Setup Pro 内置 **已保存配方差异对比**、**命名备份快照选择器** 与 **内联 Doctor 修复建议**，支持 Antigravity、Codex Desktop、DSH Harness（[桌面说明](docs/setup.md) · [兼容性](docs/desktop-compatibility.md) · [交给 AI 安装](#agent-setup)） |
| **嵌入自己的前端或自托管 Chat UI** | `<agent-bubbles-chat>` Web Component、[React 19 模板](examples/react-starter/README.md)、[Vue 3 模板](examples/vue-starter/README.md)或 [Open WebUI 生成器](examples/open-webui-theme/README.md) | 零依赖原生 ESM、完整 [TypeScript 类型](types/index.d.ts)、[JSON Schema 2020-12](schemas/recipe.schema.json)、`diffRecipes`（`agent-bubbles/diff`）、`validateRecipe` / `auditRecipeContrast` 与纯 SVG `--mascot builtin-svg --lean` 构建（[SDK 指南](docs/sdk.md) · [性能基准](docs/benchmarks.md)） |

**分享与隐私边界。** 主题市场无登录、无后端或统计上报，收藏保存在当前浏览器本地，可生成仅含公开主题编号的合集链接（`?list=…`）。Studio 的 `#r=v1.…` 分享链接自动省略壁纸与自定义头像（保留图片请导出 `recipe.json`），但包含自定义模型名与匹配规则，分享前请核对；示例对话、打字内容与模拟状态不会随链接或展示卡外传。

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![三端主力主题同框：Antigravity 星夜黑曜石、Codex Desktop 夜樱物语、DSH Harness 极地鲸霜](docs/showcase-triptych.png)

---

### 桌面客户端：4 步临时试用与还原

**1. 准备配方。** 在线 Studio 可以设计、混搭、对比差异、校验 WCAG 对比度、分享和导出主题。点「导出配方」保存 `recipe.json`，也可以跳过导出，直接在本地挑选 30 套内置主题之一，或用「**主题混搭与对比**」/「**随机灵感**」/「**AI 设计主题**」生成草稿。

**只想把配色带去编辑器或前端框架？** 在 Studio 点「**导出配色**」（或运行 `node bin/cli.mjs export-native`），一键复制或下载 **6 种生态格式**：**VS Code / Cursor / Windsurf**、**Zed Editor**、**Tailwind CSS v4**、**CSS Variables**、**Codex Desktop** 与 **OpenCode**（全部经过 WCAG AA 对比度校验；原生配色不包含气泡形状、粒子与角色，详见[原生配色说明](docs/native-themes.md)）。要使用完整效果，请继续以下步骤。

**2. 打开本地 Studio。** 使用 Git 和 **Node.js 22.13+**，无需 `npm install`。

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

打开终端打印的本机地址（默认端口 `4173`，用 `npm run preview -- --port 0` 自动选择空闲端口）。选好客户端，导入配方或挑选主题，点「保存当前主题」。

**3. 临时应用、差异预览、命名快照备份与内联诊断。** 在本地 Studio 点「用在电脑上」。Setup Pro 对话框自动展示本机检测到的桌面客户端，并在应用前展示当前草稿与本机已保存配方的 **图层差异对比（Saved Recipe Diff）**；支持按快照 ID 浏览与恢复任意 SHA-256 校验快照的 **备份快照选择器**，以及一键运行的 **诊断连接（Inline Doctor Fix-Hints）**（列出各宿主的本机状态与可复制的按系统修复命令）。已有调试窗口时点「临时应用」并核对窗口回执，点「移除临时主题」即可还原。macOS 三个客户端及 Windows 的 Antigravity 支持从默认路径「启动并临时应用」（未开启调试的已运行客户端需先保存工作并手动退出）。此操作不安装登录服务。[桌面与 CLI 说明](docs/setup.md)

也可以在另一个终端直接用命令行：

```sh
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs setup --target codex --backup
node bin/cli.mjs launch --target codex
```

将 `codex` 换成 `antigravity` 或 `dsh` 可选择其他客户端。Windows 和 Linux 上启动 Codex 或 DSH 时需加 `--app-path` 指向可执行文件。若报告更新了 0 个窗口，请先打开聊天页面并检查端口后重试。

**4. 还原。** 停止任何正在运行的 `watch` 后执行 `node bin/cli.mjs clean-inject --target codex` 移除临时主题。临时主题仅通过本机回环 CDP 连接加载，绝不修改应用安装包。如需关闭本次启动开启的调试端口，完全退出客户端再按平时方式打开即可。持久安装与登录服务各有独立[卸载命令](#desktop)。

---

<a id="browser-extension" name="browser-extension"></a>

### 🧩 跨浏览器扩展（Chrome / Edge / Firefox MV3 · 实验版）

从源码一键构建 Manifest V3 扩展（未上架商店），在 **10 个网页版 AI 聊天站点**按需体验全部 **30 套本地主题**或导入自己的 `recipe.json`：

- **常规支持**：**ChatGPT**（`chatgpt.com`）、**Gemini**（`gemini.google.com`）
- **实验性支持**（基于隔离合成布局验证）：**Claude**（`claude.ai`）、**DeepSeek**（`chat.deepseek.com`）、**Perplexity**（`www.perplexity.ai`）、**Grok**（`grok.com`）、**Qwen**（`chat.qwen.ai`）、**Mistral**（`chat.mistral.ai`）、**Poe**（`poe.com`）、**Kimi**（`www.kimi.com`）

**核心交互与零额外权限承诺：**
- **弹窗体验升级**：实时关键词搜索（按 `/` 聚焦）、**6 个分类筛选标签**（全部 / 置顶 / 深色 / 浅色 / 氛围 / 极简）、`★` 置顶收藏、**外观快速覆盖**（自动 / 深色 / 浅色）、**按站点记住上次使用主题**，以及底部一键 **「在 Studio 微调 ↗」**。
- **最小权限边界**：扩展至 10 个站点仍严格仅声明 `activeTab`、`scripting`、`storage` 三项权限——**无** `host_permissions`、**无** `<all_urls>`、**无**后台 Service Worker、**无**网络请求（`connect-src 'none'`），仅在你手动点击时作用于当前活动标签页。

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

### ✨ Studio 高效工作台：主题混搭、6 格式导出与 AI 设计主题

- **全站 `⌘K` / `Ctrl+K` 命令面板**：在 Studio、主题市场与所有主题试玩页一键搜索切换 30 套主题、切换明暗/语言、打开主题混搭/配方对比、直达 6 种原生配色导出或运行随机灵感。
- **交互式主题混搭与可视化配方 Diff（Mix & Diff）**：
  - **Theme Blender（A + B 混搭）**：从 30 套内置主题或当前草稿中任选两套主题，按图层（`surface` / `backdrop` / `typingFx` / `ornaments` / `mascot`）独立勾选来源（支持交换 A ↔ B、50/50 经典混搭、实时混搭预览与实时 WCAG 对比度徽章），一键应用并记为单步撤销。
  - **Visual Recipe Diff（配方变更对比）**：将当前草稿与基础预设或任意目录主题逐项对比，按图层筛选差异、支持单个图层精准还原（**Revert Layer**）以及一键复制 Markdown 差异摘要（**Copy Markdown Diff**）。
- **6 格式原生配色导出（Export Colors）**：内置 **VS Code / Cursor / Windsurf**、**Zed Editor**、**Tailwind CSS v4**、**CSS Variables**、**Codex Desktop** 与 **OpenCode** 6 个页签，支持深浅模式切换、色板预览、代码高亮样例、一键复制与文件下载（详见[原生配色指南](docs/native-themes.md)）。
- **实时 WCAG 2.1 对比度守卫 + 一键修复**：预览栏实时显示当前配方的对比度等级（`AAA` / `AA` / `FAIL`）与最低对比度比值；当文字可读性不足时弹出 **「修复对比度」**，一键调整高对比度配色且支持撤销。
- **和弦随机灵感（Surprise me）与多比例 PNG 分享卡**：基于色相谐波与明暗配对规则一键抽卡混搭；支持 `1.91:1`（1200×630）、`16:9`（1200×675）、`4:3`（1200×900）、`1:1`（1080×1080）与 `4:5`（1080×1350）五种画幅本地 Canvas 分享卡 + **一键复制 PNG**。
- **快速调节、透底参照与 AI 设计主题**：分别修改用户气泡、助手回复与输入框材质并支持撤销（`↶` / `Ctrl/Cmd+Z`）；「**AI 设计主题**」默认在本地构造受限提示词供外部 AI 生成 JSON（先看差异再手动应用），仅在浏览器已就绪 `window.LanguageModel` 时提供端侧一键生成，零云端请求、无需 API Key。详见[AI 主题设计器说明](docs/ai-themes.md)。

![Agent Bubbles 客制化工作台：展示 ⌘K 命令面板、主题混搭与对比、随机灵感、6 格式导出配色、WCAG 对比度守卫与双人偶实时预览](docs/hero-studio.png)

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

- **10 款打字特效与极光背景层**：内置 **`aurora-ribbon`**（极光丝带）、**`matrix-glyph`**（矩阵字符雨）等 10 款键入特效，以及 **`aurora`** 极光波幕背景层。
- **试玩页 Before / After 前后对比滑帘**：打开任意主题试玩页点击 **「前后对比 / Before / After」**，拖动或用方向键滑动对比「原生聊天」与「Agent Bubbles」实时渲染效果。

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

### 桌面客户端管理、诊断修复建议与备份还原

用 `doctor --fix-hint` 检查已安装客户端、调试连接并生成按系统定制的可复制修复命令；用 `info` 查看版本、支持宿主、30 套目录与 6 种导出格式；用 `setup --backup` 一步完成检测、SHA-256 备份并应用主题；`launch` 启动或复用桌面客户端，`watch` 在刷新与新窗口后自动恢复。

```sh
node bin/cli.mjs info
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs setup --backup
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
node bin/cli.mjs backup
node bin/cli.mjs restore
```

### 主题作者、配方对比、6 格式导出与基准测试 CLI

```sh
# 浏览全部 7 套内置预设与 23 套示例配方及其 WCAG 对比度评级
node bin/cli.mjs themes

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

# 导出 6 种生态原生配色（vscode | zed | tailwind | css-vars | codex | opencode）
node bin/cli.mjs export-native --format vscode --mode dark --recipe examples/recipes/tokyo-night-storm.json
node bin/cli.mjs export-native --format tailwind --mode dark --recipe examples/recipes/catppuccin-mocha.json --out chat-theme.css

# 运行零依赖性能与产物体积基准套件（源码目录内；也可用 npm run bench）
node bin/cli.mjs bench
```

**可选的 Antigravity 登录服务。** `install-autostart` 注册后台 watcher，在正常启动、更新重启及 macOS 登录后恢复窗口时加载主题（默认跟随 Studio 保存的配方，可用 `--dry-run --json` 预览配置，卸载保留配方）：

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs doctor --target antigravity --fix-hint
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
<summary>⚙️ 开发者生态与 SDK：React 19 / Vue 3 / Open WebUI 模板、<code>&lt;agent-bubbles-chat&gt;</code>、<code>diffRecipes</code> 与自托管</summary>

### 开箱即用的框架模板与自托管 Chat UI 生成器

- **React 19 / Next.js / Vite Starter**：[examples/react-starter/](examples/react-starter/README.md) — SSR 安全的 `useAgentBubbles` Hook、`'use client'` `<AgentBubblesChat>` 组件与零 CDN 演示页。
- **Vue 3 / Nuxt Starter**：[examples/vue-starter/](examples/vue-starter/README.md) — 响应式 Composition API `useAgentBubbles` 与 `<AgentBubblesChat.vue>` 单文件组件。
- **Open WebUI / LibreChat / LobeChat 主题生成器**：[examples/open-webui-theme/](examples/open-webui-theme/README.md) — 一条命令将 30 套主题转为自托管 LLM 网页端的纯 CSS 样式表。

### 10 行 HTML 嵌入：`<agent-bubbles-chat>` Web Component

零框架胶水代码，直接用声明式 HTML 属性接入内置全部 10 套开发者经典主题、6 套旗舰场景与 7 套预设（共 23 套同步内置主题），详见[组件演示](examples/web-component-demo/index.html)与 [SDK 指南](docs/sdk.md)：

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="one-dark-pro" mode="dark" typing-fx="aurora-ribbon" mascot="builtin-svg">
  <div data-ab-role="user">用 10 行 HTML 给 AI 聊天换上新主题！</div>
  <article data-ab-role="assistant">零依赖原生 Custom Element，自带 WCAG 对比度审计。</article>
  <form data-ab-role="composer"><textarea placeholder="输入试试极光打字特效…"></textarea></form>
</agent-bubbles-chat>
```

### 编程式浏览器引擎、校验、对比度与结构 Diff API（零依赖 ESM + TypeScript）

完整 `.d.ts` 类型位于 [types/index.d.ts](types/index.d.ts)，配方 JSON Schema Draft 2020-12 位于 [schemas/recipe.schema.json](schemas/recipe.schema.json)（也见[网页嵌入演示](examples/web-embed/index.html)）：

```js
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles/engine';
import { validateRecipe } from 'agent-bubbles/validate';
import { auditRecipeContrast } from 'agent-bubbles/contrast';
import { diffRecipes, formatRecipeDiffText } from 'agent-bubbles/diff';

const recipe = {
  schemaVersion: 2,
  basePreset: 'cyber-neon',
  surface: { opacity: 0.82, blur: 14 },
  backdrop: { ambient: 'aurora', effect: 'starlight', intensity: 0.45 },
  typingFx: { effect: 'matrix-glyph', anchor: 'caret' },
};
const check = validateRecipe(recipe, { strict: true });
const report = auditRecipeContrast(check.normalized); // { ok, grade, minRatio, checks, suggestions }
const diff = diffRecipes({ basePreset: 'cyber-neon' }, check.normalized);
console.log(formatRecipeDiffText(diff, { format: 'markdown' }));

const chat = createBubbleEngine(document.querySelector('#chat'), { recipe: check.normalized }).mount();
chat.setZen(true); // 也可在编辑框外按 Alt+Shift+Z 切换专注模式
```

`agent-bubbles/share` 导出 `encodeShareRecipe` / `decodeShareRecipe` 读写与 Studio 兼容的分享链接；`agent-bubbles/native-theme` 导出 `exportNativeTheme`（支持 `codex` / `opencode` / `vscode` / `zed` / `css-vars` / `tailwind`）。

### 纯 SVG 构建、自定义角色包与导出

```sh
node bin/cli.mjs list
node bin/cli.mjs build --recipe examples/recipes/catppuccin-mocha.json --mascot builtin-svg --lean --out dist-svg
node bin/cli.mjs export-native --format zed --mode dark --recipe examples/recipes/everforest-moss.json --out everforest.zed.json
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
```

自定义角色包模板见 [examples/custom-character-pack.json](examples/custom-character-pack.json)。

### 自托管 Studio

运行 `npm run build:studio` 生成 `dist-studio/` 静态站点（仓库自带 `.github/workflows/pages.yml`）。自托管时在启动预览或构建前设置 `AGENT_BUBBLES_SHARE_BASE=https://example.com/subdir/`（完整 HTTP(S) 根地址，不含凭据、查询参数或片段）。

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

实测延迟、纯 SVG 体积收益与 7 项安全/无障碍门禁详见[性能基准与合规报告](docs/benchmarks.md)。

</details>

---

## 📚 工程文档与开源治理

- [架构设计（Architecture）](docs/architecture.md) · [开发者 SDK 指南（Web SDK）](docs/sdk.md) · [性能基准与安全合规（Benchmarks）](docs/benchmarks.md)
- [桌面设置与 CLI](docs/setup.md) · [原生配色与 6 格式导出](docs/native-themes.md) · [跨浏览器扩展（MV3）](docs/extension.md)
- [主题市场指南](docs/market.md) · [AI 主题设计](docs/ai-themes.md) · [桌面兼容性](docs/desktop-compatibility.md)
- [参与贡献（Contributing）](CONTRIBUTING.md) · [安全策略（Security）](SECURITY.md) · [行为准则（Code of Conduct）](CODE_OF_CONDUCT.md) · [更新日志（Changelog）](CHANGELOG.md)

<a id="credits" name="credits"></a>

## 素材出处与开源协议

- **项目源码与原创 SVG 头像**（[chibi-svg.mjs](src/personas/chibi-svg.mjs)）：[MIT License](LICENSE)。
- **默认 `builtin-chibi` WebP 头像包**（`assets/chibi/`）：出处为 [AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)（ZipZipPipe / CrossPet 风格），项目尚无这些图片的单独再分发授权记录，完整对应关系见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)。可随时通过 `--mascot builtin-svg --lean` 输出零 WebP 的纯 MIT 矢量构建，或替换为自定义角色包。

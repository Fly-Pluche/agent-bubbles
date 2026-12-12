<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>零依赖、可组合的 AI 对话主题引擎。一份便携 JSON 配方，打通网页聊天、浏览器扩展与三大桌面客户端。</strong></p>

<h2><a href="https://fly-pluche.github.io/agent-bubbles/market/">立即免安装试玩 26 套主题 →</a></h2>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/">开发者经典配色（6 套）</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starship/?compare=1">深夜航行</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/?compare=1">自然与光</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">夜樱物语</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/">打开 Studio</a> ·
  <a href="README.en.md">English</a>
</p>

<p>
  <a href="#quick-start">快速开始</a> ·
  <a href="#browser-extension">浏览器扩展</a> ·
  <a href="#ai-theme-designer">Studio 与 AI 主题</a> ·
  <a href="#recipes">26 套主题库</a> ·
  <a href="#desktop">桌面与 CLI</a> ·
  <a href="docs/sdk.md">Web SDK</a> ·
  <a href="CONTRIBUTING.md">投稿主题</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Themes&message=26%20Live&color=8B5CF6&labelColor=363636" alt="26 Live Themes">
  <img src="https://img.shields.io/static/v1?label=Web%20Chats&message=7%20Sites%20MV3&color=0EA5E9&labelColor=363636" alt="7 Web Chat Sites MV3">
  <img src="https://img.shields.io/static/v1?label=Desktop&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="57%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/market/"><img src="docs/theme-market.png" width="475" alt="Agent Bubbles 26 套主题市场：开发者经典配色（6 套）定制矢量封面与命令面板"></a><br>
      <sub><strong>26 套主题市场 · 含 6 套开发者经典配色</strong><br>支持 <code>⌘K</code> 命令面板、定制矢量封面、前后对比滑帘与合集分享 · <a href="https://fly-pluche.github.io/agent-bubbles/market/">打开市场</a> · <a href="docs/market.md">说明</a></sub>
    </td>
    <td width="43%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.png" width="372" alt="深海鲸落在 Chrome/Edge/Firefox MV3 扩展弹窗中的预览，覆盖模拟 Gemini 对话"></a><br>
      <sub><strong>Chrome / Edge / Firefox 扩展（MV3 · 实验版）</strong><br>支持 7 大网页 AI 聊天，实时搜索、置顶、深浅覆盖与按站记忆，零额外权限。图中使用模拟对话。<a href="#browser-extension">安装步骤</a> · <a href="docs/extension.md">支持的网站</a></sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## ⚡ 快速开始

| 想做什么 | 怎么开始 | 亮点 |
| --- | --- | --- |
| **在线试玩 26 套主题** | 打开[主题市场](https://fly-pluche.github.io/agent-bubbles/market/)、[开发者经典](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/)、[三端同屏](https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1)或[夜樱物语](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | 26 套免安装试玩（含 6 套开发者经典配色），支持试玩页 **Before / After 前后对比滑帘**、全站 `⌘K` 命令面板、**多比例 PNG 分享卡（1.91:1 / 16:9 / 4:3 / 1:1 / 4:5）+ 一键复制图片**（[市场说明](docs/market.md) · [分享范围](docs/share-cards.md)） |
| **Studio 精调 / 随机灵感 / AI 设计** | 打开[在线 Studio](https://fly-pluche.github.io/agent-bubbles/)，用「**快速调节**」「**随机灵感**」或「**AI 设计主题**」 | 独立微调用户/助手气泡与输入框，内置 **WCAG 2.1 实时对比度守卫 + 一键修复**、按住对比、和弦随机混搭、外部 AI JSON 导入与 **Web Embed (ESM / CSS)** 代码片段（[AI 主题说明](docs/ai-themes.md)） |
| **用在 7 大网页 AI 聊天** | `npm run build:extension`（Firefox 加 `-- --target firefox`；`package:extension` 打校验 zip）→ 开发者模式加载 | Chrome / Edge / Firefox MV3 扩展（从源码构建，未上架商店），覆盖 ChatGPT、Gemini 及实验性 Claude、DeepSeek、Perplexity、Grok、Qwen，严格仅 `activeTab`/`scripting`/`storage` 三权限（[扩展说明](docs/extension.md)） |
| **用在三大桌面客户端** | 克隆仓库 → `npm run preview`（或 `node bin/cli.mjs setup --backup`） | 自动检测已装客户端、SHA-256 校验备份与原子还原，支持 Antigravity、Codex Desktop、DSH Harness（[桌面说明](docs/setup.md) · [兼容性](docs/desktop-compatibility.md) · [交给 AI 安装](#agent-setup)） |
| **嵌入自己的 Web 聊天前端** | 使用 `<agent-bubbles-chat>` Web Component 或 `agent-bubbles/engine` + `agent-bubbles/theme.css` | 零依赖原生 ESM、完整 [TypeScript 类型](types/index.d.ts)、[JSON Schema 2020-12](schemas/recipe.schema.json)、`validateRecipe` / `auditRecipeContrast` 与纯 SVG `--mascot builtin-svg --lean` 构建（[SDK 指南](docs/sdk.md)） |

**分享与隐私边界。** 主题市场无登录、无后端或统计上报，收藏保存在当前浏览器本地，可生成仅含公开主题编号的合集链接（`?list=…`）。Studio 的 `#r=v1.…` 分享链接自动省略壁纸与自定义头像（保留图片请导出 `recipe.json`），但包含自定义模型名与匹配规则，分享前请核对；示例对话、打字内容与模拟状态不会随链接或展示卡外传。

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![三端主力主题同框：Antigravity 星夜黑曜石、Codex Desktop 夜樱物语、DSH Harness 极地鲸霜](docs/showcase-triptych.png)

---

### 桌面客户端：4 步临时试用与还原

**1. 准备配方。** 在线 Studio 可以设计、预览、校验对比度、分享和导出主题。点「导出配方」保存 `recipe.json`，也可以跳过导出，直接在本地挑选 26 套内置主题之一，或用「**随机灵感**」/「**AI 设计主题**」生成草稿。

**只想换配色？** 在 Studio 点「导出配色」，复制 Codex Desktop 主题或下载 OpenCode JSON。此功能仍在实验阶段，未在真实客户端验证导入。原生配色不包含气泡形状、粒子和角色。详见[原生配色说明](docs/native-themes.md)。要使用完整效果，请继续以下步骤。

**2. 打开本地 Studio。** 使用 Git 和 **Node.js 22.13+**，无需 `npm install`。

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

打开终端打印的本机地址（默认端口 `4173`，用 `npm run preview -- --port 0` 自动选择空闲端口）。选好客户端，导入配方或挑选主题，点「保存当前主题」。

**3. 临时应用、备份与还原。** 在本地 Studio 点「用在电脑上」。对话框自动展示本机检测到的桌面客户端，并提供带 SHA-256 校验的「立即备份」与「恢复最近备份」。已有调试窗口时点「临时应用」并核对窗口回执，点「移除临时主题」即可还原。macOS 三个客户端及 Windows 的 Antigravity 支持从默认路径「启动并临时应用」（未开启调试的已运行客户端需先保存工作并手动退出）。此操作不安装登录服务。[桌面与 CLI 说明](docs/setup.md)

也可以在另一个终端直接用命令行：

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --target codex --backup
node bin/cli.mjs launch --target codex
```

将 `codex` 换成 `antigravity` 或 `dsh` 可选择其他客户端。Windows 和 Linux 上启动 Codex 或 DSH 时需加 `--app-path` 指向可执行文件。若报告更新了 0 个窗口，请先打开聊天页面并检查端口后重试。

**4. 还原。** 停止任何正在运行的 `watch` 后执行 `node bin/cli.mjs clean-inject --target codex` 移除临时主题。临时主题仅通过本机回环 CDP 连接加载，绝不修改应用安装包。如需关闭本次启动开启的调试端口，完全退出客户端再按平时方式打开即可。持久安装与登录服务各有独立[卸载命令](#desktop)。

---

<a id="browser-extension" name="browser-extension"></a>

### 🧩 跨浏览器扩展（Chrome / Edge / Firefox MV3 · 实验版）

从源码一键构建 Manifest V3 扩展（未上架商店），在 **7 个网页版 AI 聊天站点**按需体验全部 **26 套本地主题**或导入自己的 `recipe.json`：

- **常规支持**：**ChatGPT**（`chatgpt.com`）、**Gemini**（`gemini.google.com`）
- **实验性支持**（基于隔离合成布局验证）：**Claude**（`claude.ai`）、**DeepSeek**（`chat.deepseek.com`）、**Perplexity**（`www.perplexity.ai`）、**Grok**（`grok.com`）、**Qwen**（`chat.qwen.ai`）

**核心交互与零额外权限承诺：**
- **弹窗体验升级**：实时关键词搜索（按 `/` 聚焦）、**6 个分类筛选标签**（全部 / 置顶 / 深色 / 浅色 / 氛围 / 极简）、`★` 置顶收藏、**外观快速覆盖**（自动 / 深色 / 浅色）、**按站点记住上次使用主题**，以及底部一键 **「在 Studio 微调 ↗」**。
- **最小权限边界**：严格仅声明 `activeTab`、`scripting`、`storage` 三项权限——**无** `host_permissions`、**无** `<all_urls>`、**无**后台 Service Worker、**无**网络请求（`connect-src 'none'`），仅在你手动点击时作用于当前活动标签页。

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

### ✨ Studio 高效工作台、快速调节与 AI 设计主题

- **全站 `⌘K` / `Ctrl+K` 命令面板**：在 Studio、主题市场与所有主题试玩页一键搜索切换 26 套主题、切换明暗/语言、运行随机灵感、打开对比或跳转页面。
- **实时 WCAG 2.1 对比度守卫 + 一键修复**：预览栏实时显示当前配方的对比度等级（`AAA` / `AA` / `FAIL`）与最低对比度比值；当文字可读性不足时弹出 **「修复对比度」**，一键调整高对比度配色且支持撤销。
- **和弦随机灵感（Surprise me）**：基于色相谐波与明暗配对规则一键生成协调的新混搭方案，可连续抽卡或随时撤销。
- **多比例 PNG 分享卡 + 一键复制图片**：支持 `1.91:1`（1200×630）、`16:9`（1200×675）、`4:3`（1200×900）、`1:1`（1080×1080）与 `4:5`（1080×1350）五种画幅，附带实时色板芯片、WCAG 徽章与 **「复制图片」** 按钮（全部在本地 Canvas 绘制，绝不读取真实对话）。
- **快速调节与透底参照**：分别修改用户气泡、助手回复与输入框材质并支持撤销（`↶` / `Ctrl/Cmd+Z`）；打开「透底参照」配合模糊与不透明度滑块，按住「按住对比」或空格即可瞬时对比上一步。
- **AI 设计主题**：点击「**AI 设计主题**」用自然语言描述观感（如 `安静的深海，深色薄玻璃，打字时有轻微气泡上浮`）：
  - **外部 AI 路径（默认）**：浏览器本地构造结构化提示词，发给任意外部 AI 后粘回受限 JSON，先看预览摘要与逐项差异再手动应用或撤销。
  - **端侧浏览器模型（可选）**：仅当当前浏览器已就绪 `window.LanguageModel` 时显示一键生成。零云端请求、无需 API Key、不发送真实聊天记录。详见[AI 主题设计器说明](docs/ai-themes.md)。

![Agent Bubbles 客制化工作台：支持多宿主切换、保存当前主题与实时预览](docs/hero-studio.png)

---

<a id="agent-setup" name="agent-setup"></a>

### 🤖 让 AI Agent 一句话帮你安装

把以下提示直接发给能操作本机的 Agent：

```text
请在本机使用 https://github.com/Fly-Pluche/agent-bubbles.git 的现有仓库或克隆一份。
检查 Node.js 22.13+，识别我的桌面客户端（antigravity、codex 或 dsh）。
在仓库目录运行 node bin/cli.mjs doctor --target <宿主>。
如可用，用 node bin/cli.mjs setup --target <宿主> --backup 备份并临时应用主题。
若需退出正在运行的客户端，请提醒我先保存工作，不要强制退出或启用自启动。
运行 npm run preview -- --port 0，告诉我本机地址、实际更新结果和还原命令。
```

---

<a id="recipes" name="recipes"></a>

## 🎨 26 套主题库、开发者经典与全新视效

内置 **7 套风格预设** + **19 套精选配方** = **26 套统一目录主题**，每个视觉层（`surface` / `backdrop` / `typingFx` / `ornaments` / `mascot` / `policy`）均可独立开关与自由混搭：

- **全新动效与背景层**：新增 **`aurora-ribbon`**（极光丝带）与 **`matrix-glyph`**（矩阵字符雨）两款键入特效（共 10 款打字特效），以及 **`aurora`** 极光波幕背景层。
- **试玩页 Before / After 前后对比滑帘**：打开任意主题试玩页点击 **「前后对比 / Before / After」**，拖动或用方向键滑动对比「原生聊天」与「Agent Bubbles」实时渲染效果。

![内置预设示意图，包含 QQ 萌宠、冬日积雪、春樱飘落、赛博霓虹、复古像素、奶油手账](docs/presets-showcase.png)

![模块化混搭配方对照：毛玻璃不透明度、光标樱花绽放与极简胶囊输入框](docs/recipe-gallery.png)

### 🌟 开发者经典配色合集（6 套 · 定制矢量封面 + WCAG AA/AAA 校验）

| 主题（在线试玩） | JSON 配方 | 风格亮点 |
| --- | --- | --- |
| [卡布奇诺摩卡 · Catppuccin Mocha](https://fly-pluche.github.io/agent-bubbles/themes/catppuccin-mocha/) | [JSON](examples/recipes/catppuccin-mocha.json) | 柔和淡紫与蓝宝石点缀铺陈于天鹅绒摩卡底色，搭配微光星屑与光标星火。 |
| [东京之夜·风暴 · Tokyo Night Storm](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-night-storm/) | [JSON](examples/recipes/tokyo-night-storm.json) | 深邃东京夜蓝质感搭配青蓝流光细边、柔和夜雨斜落与光标霓虹脉动。 |
| [玫瑰松·暮月 · Rosé Pine Moon](https://fly-pluche.github.io/agent-bubbles/themes/rose-pine-moon/) | [JSON](examples/recipes/rose-pine-moon.json) | 低饱和鸢尾紫、玫瑰粉与柔金暮光交织，辅以静谧星光与暖金星火。 |
| [北欧极光 · Nord Aurora](https://fly-pluche.github.io/agent-bubbles/themes/nord-aurora/) | [JSON](examples/recipes/nord-aurora.json) | 极地石板灰与冰霜青蓝，搭配极光微光、细雪轻落与霜融键入动效。 |
| [复古暖棕 · Gruvbox Warm](https://fly-pluche.github.io/agent-bubbles/themes/gruvbox-warm/) | [JSON](examples/recipes/gruvbox-warm.json) | 经典复古琥珀与赤陶纸韵，深色浓缩咖啡与浅色暖米纸页，配细腻点阵底幕。 |
| [德古拉棱镜 · Dracula Prism](https://fly-pluche.github.io/agent-bubbles/themes/dracula-prism/) | [JSON](examples/recipes/dracula-prism.json) | 紫罗兰、兰花粉与青色通透玻璃，兼具棱镜高光折射与棱镜键入动效。 |

### ✨ 氛围场景与三端精选配方（13 套）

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

### 桌面客户端管理与备份还原

用 `doctor` 检查已安装客户端与调试连接，`setup --backup` 一步完成检测、SHA-256 备份并应用主题，`launch` 启动或复用桌面客户端，`watch` 在刷新与新窗口后自动恢复（支持区分「CDP 可达但无聊天窗口」与「端口不可达」的精准诊断）。

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --backup
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
node bin/cli.mjs backup
node bin/cli.mjs restore
```

### 主题作者与 CI 命令行工具

```sh
# 浏览全部预设与示例配方及其 WCAG 对比度评级
node bin/cli.mjs themes

# 严格校验单个或全部配方（CI 同款门禁）
node bin/cli.mjs validate --all --strict
node bin/cli.mjs validate examples/recipes/catppuccin-mocha.json --strict

# 运行 WCAG 2.1 对比度审计；--fix 自动计算可读修复方案（不覆盖原文件）
node bin/cli.mjs audit examples/recipes/catppuccin-mocha.json --mode both
node bin/cli.mjs audit my-theme.json --fix --out my-theme.fixed.json

# 一键脚手架：生成自带 $schema 关联的新社区主题 JSON
node bin/cli.mjs init-theme midnight-teal --from cyber-neon --author "YourName"

# 导出独立编译 CSS（加 --mascot builtin-svg --lean 输出纯 SVG 零 WebP 产物）
node bin/cli.mjs export-css --recipe examples/recipes/nord-aurora.json --mascot builtin-svg --lean --out nord.css
```

**可选的 Antigravity 登录服务。** `install-autostart` 注册后台 watcher，在正常启动、更新重启及 macOS 登录后恢复窗口时加载主题（默认跟随 Studio 保存的配方，可用 `--dry-run --json` 预览配置，卸载保留配方）：

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs doctor --target antigravity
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
<summary>⚙️ 开发者 SDK：<code>&lt;agent-bubbles-chat&gt;</code> Web Component、TypeScript、JSON Schema 与自托管</summary>

### 10 行 HTML 嵌入：`<agent-bubbles-chat>` Web Component

零框架胶水代码，直接用声明式 HTML 属性接入内置开发者经典主题、键入特效与纯 SVG 角色（详见[组件演示](examples/web-component-demo/index.html)与 [SDK 指南](docs/sdk.md)）：

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="catppuccin-mocha" mode="dark" typing-fx="aurora-ribbon" mascot="builtin-svg">
  <div data-ab-role="user">用 10 行 HTML 给 AI 聊天换上新主题！</div>
  <article data-ab-role="assistant">零依赖原生 Custom Element，自带 WCAG 对比度审计。</article>
  <form data-ab-role="composer"><textarea placeholder="输入试试极光打字特效…"></textarea></form>
</agent-bubbles-chat>
```

### 编程式浏览器引擎、校验与对比度 API（零依赖 ESM + TypeScript）

完整 `.d.ts` 类型位于 [types/index.d.ts](types/index.d.ts)，配方 JSON Schema Draft 2020-12 位于 [schemas/recipe.schema.json](schemas/recipe.schema.json)（也见[网页嵌入演示](examples/web-embed/index.html)）：

```js
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles/engine';
import { validateRecipe } from 'agent-bubbles/validate';
import { auditRecipeContrast } from 'agent-bubbles/contrast';

const recipe = {
  schemaVersion: 2,
  basePreset: 'cyber-neon',
  surface: { opacity: 0.82, blur: 14 },
  backdrop: { ambient: 'aurora', effect: 'starlight', intensity: 0.45 },
  typingFx: { effect: 'matrix-glyph', anchor: 'caret' },
};
const check = validateRecipe(recipe, { strict: true });
const report = auditRecipeContrast(check.normalized); // { ok, grade, minRatio, checks, suggestions }

const chat = createBubbleEngine(document.querySelector('#chat'), { recipe: check.normalized }).mount();
chat.setZen(true); // 也可在编辑框外按 Alt+Shift+Z 切换专注模式
```

`agent-bubbles/share` 导出 `encodeShareRecipe` / `decodeShareRecipe` 读写与 Studio 兼容的分享链接。

### 纯 SVG 构建、自定义角色包与导出

```sh
node bin/cli.mjs list
node bin/cli.mjs build --recipe examples/recipes/catppuccin-mocha.json --mascot builtin-svg --lean --out dist-svg
node bin/cli.mjs export-native --target codex --mode dark --recipe examples/recipes/night-sakura-velvet.json
node bin/cli.mjs export-native --target opencode --recipe examples/recipes/night-sakura-velvet.json --out night.json
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
```

自定义角色包模板见 [examples/custom-character-pack.json](examples/custom-character-pack.json)。

### 自托管 Studio

运行 `npm run build:studio` 生成 `dist-studio/` 静态站点（仓库自带 `.github/workflows/pages.yml`）。自托管时在启动预览或构建前设置 `AGENT_BUBBLES_SHARE_BASE=https://example.com/subdir/`（完整 HTTP(S) 根地址，不含凭据、查询参数或片段）。

### 宿主集成与编程 API
- Antigravity `codex-theme` 集成示例：[examples/codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs)（`agent-bubbles/adapters/codex-theme`）。
- 多宿主 CDP 控制：`import { injectIntoHost, injectIntoCodex, injectIntoDsh, injectIntoAntigravity } from 'agent-bubbles/adapters/cdp'`。
- 兼容性清单：[theme-pack.json](theme-pack.json)。

### 本地验证与测试

```sh
npm run check
npm run validate:recipes
npm test
```

</details>

---

## 📚 工程文档与开源治理

- [架构设计（Architecture）](docs/architecture.md) · [开发者 SDK 指南（Web SDK）](docs/sdk.md) · [桌面设置与 CLI](docs/setup.md)
- [跨浏览器扩展（MV3）](docs/extension.md) · [主题市场指南](docs/market.md) · [AI 主题设计](docs/ai-themes.md) · [桌面兼容性](docs/desktop-compatibility.md)
- [参与贡献（Contributing）](CONTRIBUTING.md) · [安全策略（Security）](SECURITY.md) · [行为准则（Code of Conduct）](CODE_OF_CONDUCT.md) · [更新日志（Changelog）](CHANGELOG.md)

<a id="credits" name="credits"></a>

## 素材出处与开源协议

- **项目源码与原创 SVG 头像**（[chibi-svg.mjs](src/personas/chibi-svg.mjs)）：[MIT License](LICENSE)。
- **默认 `builtin-chibi` WebP 头像包**（`assets/chibi/`）：出处为 [AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)（ZipZipPipe / CrossPet 风格），项目尚无这些图片的单独再分发授权记录，完整对应关系见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)。可随时通过 `--mascot builtin-svg --lean` 输出零 WebP 的纯 MIT 矢量构建，或替换为自定义角色包。

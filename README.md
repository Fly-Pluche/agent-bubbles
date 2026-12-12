<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>给 AI 对话换个样子。点一下气泡调颜色，敲几个字试试光标动效。</strong></p>

<h2><a href="https://fly-pluche.github.io/agent-bubbles/market/">立即试玩 20 套主题</a></h2>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starship/?compare=1">深夜航行</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/?compare=1">自然与光</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">夜樱物语</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1">三端同屏试玩</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/">打开 Studio</a> ·
  <a href="README.en.md">English</a>
</p>

<p>
  <a href="#quick-start">快速开始</a> ·
  <a href="#browser-extension">浏览器扩展</a> ·
  <a href="#ai-theme-designer">快速调节与 AI 主题</a> ·
  <a href="#recipes">主题库</a> ·
  <a href="#desktop">桌面命令</a> ·
  <a href="CONTRIBUTING.md">投稿主题</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Hosts&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=platform&message=macOS%20%C2%B7%20Windows%20%C2%B7%20Linux&color=4B5563&labelColor=363636" alt="macOS · Windows · Linux">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

</div>

<table>
  <tr>
    <td width="63%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/market/"><img src="docs/theme-market.png" width="500" alt="Agent Bubbles 主题市场：20 套主题在线免安装试玩"></a><br>
      <sub><strong>主题市场 · 20 套免安装试玩</strong><br>点作者看作品，收藏后可分享整套合集 · <a href="https://fly-pluche.github.io/agent-bubbles/market/">打开市场</a> · <a href="docs/market.md">说明</a></sub>
    </td>
    <td width="37%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.png" width="288" alt="深海鲸落在 Chrome 测试版扩展弹窗中的预览"></a><br>
      <sub><strong>Chrome / Edge 扩展 · 实验版</strong><br>在当前标签页试用主题，点「移除」即可还原。图中使用模拟对话。<a href="#browser-extension">安装步骤</a> · <a href="docs/extension.md">支持的网站</a></sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## ⚡ 快速开始

| 想做什么 | 怎么开始 | 说明 |
| --- | --- | --- |
| **在线试玩 20 套主题** | 打开[主题市场](https://fly-pluche.github.io/agent-bubbles/market/)、[三端同屏](https://fly-pluche.github.io/agent-bubbles/themes/frost/?compare=1)或[夜樱物语](https://fly-pluche.github.io/agent-bubbles/themes/sakura/) | 共享 20 套主题库，免安装打字、切换示例/模型/深浅色或点「播放演示」，可下载本地 PNG 展示卡（[市场说明](docs/market.md) · [分享范围](docs/share-cards.md)） |
| **Studio 微调 / AI 生成** | 打开[在线 Studio](https://fly-pluche.github.io/agent-bubbles/)，用「**快速调节**」或「**AI 设计主题**」 | 按用户气泡、助手气泡与输入框分别微调材质并支持撤销，或粘回外部 AI 受限 JSON 预览应用（[AI 主题说明](docs/ai-themes.md)） |
| **用在网页版 AI 聊天** | `npm run build:extension`（或 `npm run package:extension` 生成 zip）→ 开发者模式加载 `dist-extension/` | 实验性 Chrome / Edge 扩展（未上架商店），支持 ChatGPT / Gemini，Claude / DeepSeek 为实验性支持（[扩展说明](docs/extension.md)） |
| **用在桌面客户端** | 克隆仓库 → `npm run preview`（或 `setup --backup`）→ 临时应用或备份还原 | 自动检测已装客户端，支持 Antigravity、Codex Desktop、DSH Harness（[桌面试用说明](docs/setup.md) · [兼容性](docs/desktop-compatibility.md) · [交给 AI 安装](#agent-setup)） |

**分享与隐私边界。** 主题市场无登录、无发布后台或统计数据，书签保存在当前浏览器，可随时复制可分享的作者主页或收藏的公开主题合集链接。Studio 的 `#r=v1.…` 分享链接省略壁纸与自定义头像（保留图片请导出 JSON），但包含自定义模型名与匹配规则，分享前请核对；示例对话、打字内容和模拟状态不会随链接或展示卡外传。

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![三端主力主题同框：Antigravity 星夜黑曜石、Codex Desktop 夜樱物语、DSH Harness 极地鲸霜](docs/showcase-triptych.png)

### 桌面客户端：4 步临时试用与还原

**1. 准备配方。** 在线 Studio 可以设计、预览、分享和导出主题。要把修改后的主题带到电脑上，点「导出配方」保存 `recipe.json`。也可以跳过导出，直接在本地选「夜樱物语」，或在 Studio 里点「AI 设计主题」先生成草稿。

**只想换配色？** 在 Studio 点「导出配色」，复制 Codex Desktop 主题或下载 OpenCode JSON。此功能仍在实验阶段，未在真实客户端验证导入。原生配色不包含气泡形状、粒子和角色。详见[原生配色说明](docs/native-themes.md)。要使用完整效果，请继续以下步骤。

**2. 打开本地 Studio。** 使用 Git 和 **Node.js 22.13+**，无需安装额外的 npm 包。

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

打开终端打印的本机地址（默认端口 `4173`，用 `npm run preview -- --port 0` 可自动选择空闲端口）。选好客户端，导入刚才导出的配方、选择「夜樱物语」或点[「AI 设计主题」](#ai-theme-designer)，然后点「保存当前主题」。

**3. 临时应用、备份与还原。** 在本地 Studio 点「用在电脑上」。对话框会自动展示本机检测到的桌面客户端，并提供「立即备份」与「恢复最近备份」按钮。已有调试窗口时，点「临时应用」，确认有聊天窗口更新。需要还原时点「移除临时主题」。macOS 三个客户端及 Windows 的 Antigravity 支持从默认安装路径「启动并临时应用」。未开启调试的已运行客户端需要先保存工作并手动退出。此操作不安装登录服务。[桌面试用说明](docs/setup.md)

也可以用命令行。以下示例在另一个终端的仓库目录中运行：`doctor` 检查客户端安装与连接状态，`setup --backup` 自动检测客户端、先备份再应用主题（也可用 `launch` 直接启动或复用客户端）。请先保存工作。客户端若已在未启用调试的情况下运行，需要手动完全退出后再启动。

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --target codex --backup
node bin/cli.mjs launch --target codex
```

将 `codex` 换成 `antigravity` 或 `dsh` 可选择其他客户端。支持 macOS、Windows 和 Linux 的启动流程，实际可用性取决于客户端版本与安装位置。Windows 和 Linux 上新启动 Codex 或 DSH 时需加 `--app-path` 指向可执行文件。若报告更新了 0 个窗口，请打开一个聊天页面，检查客户端和端口后重试。

**4. 还原。** 在同一目录运行 `node bin/cli.mjs clean-inject --target codex` 移除临时主题。如有运行 `watch`，请先停止。临时主题通过本机调试连接（CDP）加载，不修改应用安装包。如需关闭本次启动开启的调试端口，请完全退出客户端，再按平时的方式打开。插件持久安装与自启动各有独立的[卸载命令](#desktop)。

<a id="browser-extension" name="browser-extension"></a>

### 🧩 Chrome / Edge 浏览器扩展（实验版，从源码安装）

想在网页版 **ChatGPT**（`chatgpt.com`）、**Gemini**（`gemini.google.com`），以及新增的实验性 **Claude**（`claude.ai`）和 **DeepSeek**（`chat.deepseek.com`）聊天标签页里直接试用 20 套本地主题，可从源码构建 Manifest V3 扩展（未上架扩展商店）：

```sh
npm run build:extension
npm run package:extension   # 可选：生成校验过的 dist/agent-bubbles-extension.zip
```

在 Chrome（`chrome://extensions`）或 Edge（`edge://extensions`）开启「开发者模式」，点击「加载已解压的扩展程序」并选择 `dist-extension/`。本次扩展适配不申请任何新权限（仍无全站自动权限），仅在你点击操作时对当前支持的标签页临时应用或移除主题。详见[浏览器扩展说明](docs/extension.md)。

> 自动测试使用模拟对话。macOS 上另用 DSH Desktop 0.15.0 验证了临时应用和移除。网页或客户端升级可能影响适配，详见[兼容性检查](docs/desktop-compatibility.md)。

<a id="ai-theme-designer" name="ai-theme-designer"></a>

### ✨ Studio 快速调节与 AI 设计主题

- **快速调节**可以分别修改用户气泡、所有助手回复和输入框。局部设置优先于全局值，点「恢复继承」即可重新跟随全局。支持撤销（`↶` / `Ctrl/Cmd+Z`）。
- **看清透明度**。选「回复」，打开「透底参照」，先把模糊设为 0 px，再拖动底色不透明度。0% 时棋盘格透过气泡，文字和边框仍然可见。调高模糊会让格子变柔和。按住「按住对比」或聚焦后按住空格，可查看上一步的效果。参照纹不会写入配方。
- **AI 设计主题**：点击「**AI 设计主题**」，用自然语言描述想要的风格，例如：

```text
安静的深海，深色薄玻璃，打字时有轻微气泡上浮
```

- **配合外部 AI（默认）**：Studio 在浏览器本地生成结构化提示词，你复制后发给任意外部 AI 工具，再把返回的受限 JSON 粘回 Studio，查看预览摘要后手动点「应用」或随时「撤销」。
- **浏览器端侧模型（可选）**：仅当当前浏览器已提供本地端侧模型时，才会显示本地一键生成按钮。全程不自动发起云端请求、无需 API Key，也不会发送你的真实对话内容。详见[AI 主题设计器说明](docs/ai-themes.md)。

<a id="agent-setup" name="agent-setup"></a>

### 🤖 让 AI Agent 一句话帮你安装

也可以把以下提示发给能操作本机的 Agent。

```text
请在本机使用 https://github.com/Fly-Pluche/agent-bubbles.git 的现有仓库或克隆一份。
检查 Node.js 22.13+，识别我的桌面客户端（antigravity、codex 或 dsh）。
在仓库目录运行 node bin/cli.mjs doctor --target <宿主>。
如可用，用 node bin/cli.mjs launch --target <宿主> 临时应用已保存的主题或默认主题。
若需退出正在运行的客户端，请提醒我先保存工作，不要强制退出或启用自启动。
运行 npm run preview -- --port 0，告诉我本机地址、实际更新结果和还原命令。
```

![Agent Bubbles 客制化工作台：支持多宿主切换、保存当前主题与实时预览](docs/hero-studio.png)

---

<a id="recipes" name="recipes"></a>

## 🎨 主题库与配方

内置 **7 套风格预设**，每个视觉层（`surface` / `backdrop` / `typingFx` / `ornaments` / `mascot` / `policy`）均可独立开关与自由混搭：

![内置预设示意图，包含 QQ 萌宠、冬日积雪、春樱飘落、赛博霓虹、复古像素、奶油手账](docs/presets-showcase.png)

![模块化混搭配方对照：毛玻璃不透明度、光标樱花绽放与极简胶囊输入框](docs/recipe-gallery.png)

以下精选 JSON 配方可直接导入工作台，或通过 CLI `--recipe` 一键应用：

| 精选配方 | 风格亮点 |
| --- | --- |
| [深空星舰](https://fly-pluche.github.io/agent-bubbles/themes/starship/) · [JSON](examples/recipes/starship.json) | 星舰穿过轨道，光标留下冰蓝星芒。 |
| [深海鲸落](https://fly-pluche.github.io/agent-bubbles/themes/whale-fall/) · [JSON](examples/recipes/whale-fall.json) | 鲸鱼穿过光束，打字时气泡从光标向上浮。 |
| [东京雨夜](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-rain/) · [JSON](examples/recipes/tokyo-rain.json) | 雨丝划过城市天际线，输入时边缘亮起霓虹。 |
| [京都深秋](https://fly-pluche.github.io/agent-bubbles/themes/kyoto-autumn/) · [JSON](examples/recipes/kyoto-autumn.json) | 鸟居、落日和纸页上的枫叶，打字时红叶回旋。 |
| [萤火森林](https://fly-pluche.github.io/agent-bubbles/themes/firefly-forest/) · [JSON](examples/recipes/firefly-forest.json) | 月光下的树林与浮动萤火，配上金色打字星光。 |
| [液态玻璃](https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/) · [JSON](examples/recipes/liquid-glass.json) | 半透明曲面、棱镜光斑和随输入散开的碎光。 |
| [星夜黑曜石（Antigravity 同款）](examples/recipes/obsidian-starlight-cyber.json) | 暗夜黑曜石毛玻璃、紫蓝极细流光边、HUD 准星、星尘粒子与 1.25× 立体探头小人。 |
| [夜樱物语（Codex 同款）](examples/recipes/night-sakura-velvet.json) | 暗夜绯梅丝绒卡片、随主题变色的代码块、飘落樱瓣、枝头樱花与柔润樱粉聚焦光晕。 |
| [极地鲸霜（DSH 同款）](examples/recipes/arctic-frost-whale.json) | 清透冰霜玻璃、无缝冰晶霜角、自然薄雪脊、暗夜飘雪与可爱 Q 版鲸鱼尾。 |
| [霓虹雪夜](examples/recipes/cyber-frosted-snow.json) | 65% 不透明度 + 12 px 模糊的赛博霓虹，混搭落雪、星芒打字特效与角色尾饰。 |
| [樱花光标](examples/recipes/sakura-glass-caret.json) | 浅色半透和纸樱花，背景花瓣飘落并在输入光标处绽放。 |
| [专注输入框](examples/recipes/minimal-focus-composer.json) | 极简 iMessage 气泡、32 px 发光胶囊输入框与固定 Claude 陪伴人偶。 |
| [像素街机](examples/recipes/retro-arcade-pop.json) | 像素双框与星尘背景，带像素打字粒子与自定义 `qwen` / `grok` 模型路由示例。 |

---

## 🐾 按模型自动切换人偶

内置识别 **Gemini、Claude、ChatGPT、DeepSeek**（工作台可继续扩展 **Qwen、Grok、Kimi** 或任意自定义关键词/正则规则），并随 `idle` / `thinking` / `done` / `error` 状态实时切换表情。

![四模型 Q 版人偶及实时状态表情展示](docs/personas.png)

可随时切换为原创 MIT SVG（`--mascot builtin-svg`）或导入自己的 PNG / WebP / GIF 角色包（[custom-character-pack.json](examples/custom-character-pack.json)）。

---

<a id="desktop" name="desktop"></a>

## 🖥️ 桌面端命令行用法

用 `doctor` 检查本地已安装的客户端与调试连接，`setup --backup` 可一步完成检测、备份并应用主题，`launch` 启动或复用桌面客户端并应用已保存的配方。如果客户端已在未开启调试的情况下运行，请保存工作、退出后再启动。自定义安装位置可用 `--app-path` 指定。

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs setup --backup
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
node bin/cli.mjs backup
node bin/cli.mjs restore
```

**可选的 Antigravity 登录服务。** `install-autostart` 注册后台 watcher，尝试在正常启动、更新重启及 macOS 登录后恢复窗口时加载主题。默认允许在启动初期自动重启客户端。以下命令分别用于安装、检查和卸载，请按需运行。

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs doctor --target antigravity
node bin/cli.mjs uninstall-autostart
```

服务默认跟随 Studio 保存的配方。安装时加 `--preset winter-snow` 可指定新配方。先看服务配置可用 `--dry-run --json`。卸载会保留配方。

前台使用同一机制可运行 `node bin/cli.mjs watch --auto-relaunch --defer-codex-theme`。若新启动的 Antigravity 缺少调试端口，watcher 会在短暂的启动窗口内用本地 CDP 参数重启一次，保持签名应用包完整。它会豁免超时或检测到活跃会话写入的进程，给 `antigravity-codex-theme` 优先接手的时间，并沿用它已接管的窗口。

保持 `watch` 运行，刷新页面、打开新窗口或以调试模式重启客户端后都会自动恢复主题。不指定主题参数时，它会跟随 Studio 为各宿主保存的配方。按 Ctrl+C 停止自动恢复，加 `--clean-on-stop` 可在退出时一并移除临时主题。

**单次应用与清理。** `inject` 和 `clean-inject` 操作当前调试窗口。Antigravity 用户也可以在 `antigravity-codex-theme` 启用自定义 CSS/JS 后持久安装。本地 Studio 中的「一键应用到 Antigravity」写入该插件的用户文件。「还原默认主题」或 `uninstall-codex-theme` 移除写入的主题块。以下每组命令分别用于应用和还原。

```sh
node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
node bin/cli.mjs clean-inject --target dsh --port 9224

node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
node bin/cli.mjs uninstall-codex-theme
```

---

<details>
<summary>⚙️ 进阶：网页集成（Web SDK）、自定义头像包、CLI 与开发</summary>

### 自托管 Studio

从源码仓库运行 `npm run build:studio` 会生成 `dist-studio/` 静态站点，仓库包含 GitHub Pages 工作流 `.github/workflows/pages.yml`。本地 Studio 复制的链接默认指向项目的公开在线版，在线版默认使用当前站点。自托管时，在启动本地预览或构建静态站点前设置环境变量 `AGENT_BUBBLES_SHARE_BASE=https://example.com/subdir/`，替换为接收者能访问的 Studio 根地址。请使用完整的 HTTP(S) 地址，不含登录凭据、查询参数或片段。

### 集成到自己的网页聊天前端（Web SDK）
如果你在开发自己的网页版 AI 对话前端，只需给对应容器标注 `data-ab-role="user" | "assistant" | "composer"`，即可直接挂载零依赖引擎：
```js
import 'agent-bubbles/theme.css';
import { createBubbleEngine } from 'agent-bubbles/engine';

const chat = createBubbleEngine(document.querySelector('#chat'), {
  skin: 'cyber-neon', persona: 'gemini', scope: 'bubbles+composer',
});
chat.mount();
chat.applyRecipe({ surface: { opacity: 0.82, blur: 14 }, typingFx: { effect: 'sparkles' } });
chat.setZen(true);
```

用 `chat.toggleZen()` 切换、`chat.isZen()` 查询，也可以在编辑框外按 **Alt+Shift+Z**。专注模式仅对当前窗口生效，配方保持原样。`agent-bubbles/share` 导出的 `encodeShareRecipe` 和 `decodeShareRecipe` 可读写与 Studio 兼容的分享链接。

### 构建与导出配方
```sh
node bin/cli.mjs list
node bin/cli.mjs export-native --target codex --mode dark --recipe examples/recipes/night-sakura-velvet.json
node bin/cli.mjs export-native --target opencode --recipe examples/recipes/night-sakura-velvet.json --out night.json
node bin/cli.mjs export-recipe --preset cyber-neon --scope bubbles+composer \
  --opacity 0.82 --blur 14 --backdrop starlight --typing-fx sparkles --out recipe.json
node bin/cli.mjs build --recipe recipe.json --out dist --target antigravity # generic | antigravity | codex | dsh
```

### 自定义角色头像包
参考 [examples/custom-character-pack.json](examples/custom-character-pack.json)（支持本地 `PNG` / `WebP` / `GIF` / `SVG` 或 HTTP(S) 链接）：
```sh
node bin/cli.mjs build --character-pack examples/custom-character-pack.json
node bin/cli.mjs install-codex-theme --character-pack examples/custom-character-pack.json
```

### 宿主集成与编程 API
- Antigravity `codex-theme` 集成示例：[examples/codex-theme-host-integration.mjs](examples/codex-theme-host-integration.mjs)（`agent-bubbles/adapters/codex-theme`）。
- 多宿主 CDP 控制：`import { injectIntoHost, injectIntoCodex, injectIntoDsh, injectIntoAntigravity } from 'agent-bubbles/adapters/cdp'`。
- 兼容性清单：[theme-pack.json](theme-pack.json)。

### 参与贡献与本地测试
欢迎为更多桌面 AI 客户端提交适配 PR！详见 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [CHANGELOG.md](CHANGELOG.md)。
```sh
npm run check
npm test
```

</details>

---

<a id="credits" name="credits"></a>

## 素材出处与开源协议

- **项目源码与原创 SVG 头像**（[chibi-svg.mjs](src/personas/chibi-svg.mjs)）：[MIT License](LICENSE)。
- **默认 `builtin-chibi` WebP 头像包**（`assets/chibi/`）：出处为 [AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)（ZipZipPipe / CrossPet 风格），项目尚无这些图片的单独再分发授权记录，完整对应关系见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)。可随时通过 `--mascot builtin-svg` 或自定义角色包替换。

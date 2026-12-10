<div align="center">

<h1>agent-bubbles</h1>

<p><strong>零依赖模块化 AI 对话美化引擎 — 支持 Antigravity、Codex Desktop 与 DSH Harness</strong></p>

<p>
  <a href="#-让-ai-agent-一句话帮你安装">AI 一键安装</a> ·
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-内置预设与精选配方">预设与配方</a> ·
  <a href="#-桌面端命令行用法">桌面端用法</a> ·
  <a href="#素材出处与开源协议">致谢与协议</a> ·
  <a href="README.en.md">English</a>
</p>

<p>
  一份便携 JSON 主题配方，自由混搭气泡材质、毛玻璃模糊、背景粒子、光标打字特效与按模型自动切换的 Q 版小人。<br>
  不修改安装包，通过本地 CDP 或 <code>antigravity-codex-theme</code> 实时注入，覆盖 7 套预设与 120+ 项自动化测试（欢迎提 PR 适配更多客户端）。
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=Hosts&message=Antigravity%20%C2%B7%20Codex%20%C2%B7%20DSH&color=2B7FFF&labelColor=363636" alt="Antigravity · Codex · DSH">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=platform&message=macOS%20%C2%B7%20Windows%20%C2%B7%20Linux&color=4B5563&labelColor=363636" alt="macOS · Windows · Linux">
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=6366F1&labelColor=363636" alt="zero dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/"><img src="https://img.shields.io/static/v1?label=ONLINE%20STUDIO&message=TRY%20LIVE&color=2B7FFF&style=for-the-badge&labelColor=181818&logo=googlechrome&logoColor=white" alt="Online Studio"></a>
  <a href="#-让-ai-agent-一句话帮你安装"><img src="https://img.shields.io/static/v1?label=AI%20ONE-CLICK&message=AGENT%20PROMPT&color=0D9488&style=for-the-badge&labelColor=181818&logo=googlegemini&logoColor=white" alt="AI One-Click Install"></a>
  <a href="#-内置预设与精选配方"><img src="https://img.shields.io/static/v1?label=THEMES&message=9%20FEATURED&color=6366F1&style=for-the-badge&labelColor=181818&logo=codesandbox&logoColor=white" alt="9 Featured Themes"></a>
</p>

</div>

https://github.com/user-attachments/assets/0487959a-9a4c-4ad0-b341-7d4f05e6a0a9

![三端主力主题同框：Antigravity 星夜黑曜石、Codex Desktop 夜樱物语、DSH Harness 极地鲸霜](docs/showcase-triptych.png)

---

## 🤖 让 AI Agent 一句话帮你安装

直接复制下面这段话发给 **Antigravity / Codex Desktop / DSH Harness** 中的 Agent，它会自动完成拉取、配置与应用：

```text
请克隆 https://github.com/Fly-Pluche/agent-bubbles.git，检查本机 Node.js 是否达到 22.13。
识别我的桌面客户端（antigravity、codex 或 dsh），运行 node bin/cli.mjs doctor --target <宿主>。
用 node bin/cli.mjs launch --target <宿主> 应用我保存的主题或默认主题。
如果我使用 Antigravity 且已启用 codex-theme 插件，请用 install-codex-theme 持久安装。
运行 npm run preview -- --port 0，让 Studio 选择可用端口，把终端打印的本地地址发给我。
```

---

## ⚡ 快速开始

环境要求：**Node.js 22.13+**（零依赖，无需安装 npm 包）。克隆仓库并启动本地可视化**客制化工作台（Studio）**：

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

打开终端打印的 Studio 地址（默认端口 `4173`，用 `npm run preview -- --port 0` 可自动选择空闲端口），或直接打开免安装的 **[在线试玩版 Studio](https://fly-pluche.github.io/agent-bubbles/)**。内置 **9 套精选主题**（覆盖全部 7 种视觉风格），各宿主独立保留草稿，支持**撤销与重做**。点击实时预览里的**专注模式**即可单看气泡和静态背景。配方可以在本地保存或应用，也可以导出 JSON，或复制 `#r=v1.…` 链接分享。

在源码仓库运行 `npm run build:studio`，会生成 `dist-studio/` 静态在线工作台，可通过 `.github/workflows/pages.yml` 自动部署到 GitHub Pages。在线版支持预览、分享与导出，一键应用到桌面请使用本地工作台。

![Agent Bubbles 客制化工作台：支持多宿主切换、保存当前主题与实时预览](docs/hero-studio.png)

---

## 🎨 内置预设与精选配方

内置 **7 套风格预设**，每个视觉层（`surface` / `backdrop` / `typingFx` / `ornaments` / `mascot` / `policy`）均可独立开关与自由混搭：

![7 套内置预设效果全景：QQ 萌宠、冬日积雪、春樱飘落、赛博霓虹、复古像素、奶油手账](docs/presets-showcase.png)

![模块化混搭配方对照：毛玻璃不透明度、光标樱花绽放与极简胶囊输入框](docs/recipe-gallery.png)

以下精选 JSON 配方可直接导入工作台，或通过 CLI `--recipe` 一键应用：

| 精选配方 | 风格亮点 |
| --- | --- |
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

## 🖥️ 桌面端命令行用法

用 `doctor` 检查连接，`launch` 一条命令即可启动或复用桌面客户端，并应用已保存的配方。如果客户端已在未开启调试的情况下运行，请保存工作、退出后再启动。自定义安装位置可用 `--app-path` 指定。

```sh
node bin/cli.mjs doctor --target codex
node bin/cli.mjs launch --target codex
node bin/cli.mjs watch --target codex,dsh
```

**让 Antigravity 每次打开都使用保存的气泡主题**。运行一次 `install-autostart` 即可。之后从 Dock、Spotlight、开始菜单或应用菜单打开，更新后重启，以及 macOS 重启登录后恢复窗口，后台 watcher 都会自动接手。

```sh
node bin/cli.mjs install-autostart
node bin/cli.mjs doctor --target antigravity
node bin/cli.mjs uninstall-autostart
```

服务默认跟随 Studio 保存的配方；安装时加 `--preset winter-snow` 可指定新配方。先看服务配置可用 `--dry-run --json`。卸载会保留配方。

前台使用同一机制可运行 `node bin/cli.mjs watch --auto-relaunch --defer-codex-theme`。若新启动的 Antigravity 缺少调试端口，watcher 会在短暂的启动窗口内用本地 CDP 参数重启一次，保持签名应用包完整。它会豁免超时或检测到活跃会话写入的进程，给 `antigravity-codex-theme` 优先接手的时间，并沿用它已接管的窗口。

保持 `watch` 运行，刷新页面、打开新窗口或以调试模式重启客户端后都会自动恢复主题。不指定主题参数时，它会跟随 Studio 为各宿主保存的配方。按 Ctrl+C 停止自动恢复，加 `--clean-on-stop` 可在退出时一并移除临时主题。

单次应用与清理使用 `inject` 和 `clean-inject`。Antigravity 用户也可以在 `antigravity-codex-theme` 启用自定义 CSS/JS 后持久安装。

```sh
node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
node bin/cli.mjs clean-inject --target dsh --port 9224
node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
node bin/cli.mjs uninstall-codex-theme
```

---

<details>
<summary>⚙️ 进阶：网页集成（Web SDK）、自定义头像包、CLI 与开发</summary>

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

## 素材出处与开源协议

- **项目源码与原创 SVG 头像**（[chibi-svg.mjs](src/personas/chibi-svg.mjs)）：[MIT License](LICENSE)。
- **默认 `builtin-chibi` WebP 头像包**（`assets/chibi/`）：出处为 [AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)（ZipZipPipe / CrossPet 风格），完整对应关系与授权说明见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)。可随时通过 `--mascot builtin-svg` 或自定义角色包替换。

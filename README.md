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
  不修改安装包，通过本地 CDP 或 <code>antigravity-codex-theme</code> 实时注入，覆盖 7 套预设与 83 项自动化测试（欢迎提 PR 适配更多客户端）。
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
  <a href="#-快速开始"><img src="https://img.shields.io/static/v1?label=STUDIO&message=npm%20run%20preview&color=2B7FFF&style=for-the-badge&labelColor=181818&logo=gnubash&logoColor=white" alt="Studio Preview"></a>
  <a href="#-让-ai-agent-一句话帮你安装"><img src="https://img.shields.io/static/v1?label=AI%20ONE-CLICK&message=AGENT%20PROMPT&color=0D9488&style=for-the-badge&labelColor=181818&logo=googlegemini&logoColor=white" alt="AI One-Click Install"></a>
  <a href="#-内置预设与精选配方"><img src="https://img.shields.io/static/v1?label=RECIPES&message=7%20PRESETS&color=6366F1&style=for-the-badge&labelColor=181818&logo=codesandbox&logoColor=white" alt="7 Presets & Recipes"></a>
</p>

</div>

> 🎬 **观看 1080p 宣传演示视频（46s）**：[点击播放 `agent-bubbles-promo.mp4`](https://github.com/Fly-Pluche/agent-bubbles/blob/main/docs/agent-bubbles-promo.mp4)

![三端主力主题同框：Antigravity 星夜黑曜石、Codex Desktop 夜樱物语、DSH Harness 极地鲸霜](docs/showcase-triptych.png)

---

## 🤖 让 AI Agent 一句话帮你安装

直接复制下面这段话发给 **Antigravity / Codex Desktop / DSH Harness** 中的 Agent，它会自动完成拉取、配置与应用：

```text
请帮我在本机安装并配置 Agent Bubbles（https://github.com/Fly-Pluche/agent-bubbles.git）：
1. 检查本机 Node.js >= 22.13（项目零依赖，无需 npm install），将仓库克隆到本地。
2. 根据我当前使用的桌面客户端应用对应精选主题（不确定时先问我）：
   - Antigravity（推荐配合 antigravity-codex-theme 持久生效）：
     node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
     （或临时 CDP 注入：带 --remote-debugging-port=0 启动后执行 `node bin/cli.mjs inject --recipe examples/recipes/obsidian-starlight-cyber.json`）
   - Codex Desktop（macOS 先退出后用 `open -a "/Applications/ChatGPT.app" --args --remote-debugging-port=9223` 启动）：
     node bin/cli.mjs inject --target codex --port 9223 --recipe examples/recipes/night-sakura-velvet.json
   - DSH Harness Desktop（macOS 先退出后用 `open -a "/Applications/DSH Desktop.app" --args --remote-debugging-port=9224` 启动）：
     node bin/cli.mjs inject --target dsh --port 9224 --recipe examples/recipes/arctic-frost-whale.json
3. 后台启动本地客制化工作台（`npm run preview`），把 http://127.0.0.1:4173/ 链接发给我，方便我后续可视化微调与一键应用。
注意：全程仅通过官方配置目录或本机 CDP 生效，不要修改任何 .app 安装包或 app.asar。
```

---

## ⚡ 快速开始

环境要求：**Node.js 22.13+**（零依赖，无需安装 npm 包）。克隆仓库并启动本地可视化**客制化工作台（Studio）**：

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview
```

浏览器打开 `http://127.0.0.1:4173/`（支持**中文 / EN** 与 **浅色 / 深色** 切换）。在顶部选择目标宿主，自由混搭预设与模块，直接点击**一键应用**或**导出配方**。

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

### 1. Antigravity

- **持久生效（推荐，配合 `antigravity-codex-theme` 并开启自定义 CSS/JS）**：
  ```sh
  node bin/cli.mjs install-codex-theme --recipe examples/recipes/obsidian-starlight-cyber.json
  node bin/cli.mjs uninstall-codex-theme
  ```
- **免插件临时 CDP 注入**：完全退出 Antigravity，带 `--remote-debugging-port=0` 启动后执行：
  ```sh
  node bin/cli.mjs inject --recipe examples/recipes/obsidian-starlight-cyber.json
  node bin/cli.mjs clean-inject
  ```

### 2. Codex Desktop & DSH Harness Desktop

先完全退出目标应用，用本地调试端口启动后再注入（刷新窗口后会清除临时样式，重新执行即可）：

| 平台 | Codex Desktop | DSH Harness Desktop |
| --- | --- | --- |
| **macOS** | `open -a "/Applications/ChatGPT.app" --args --remote-debugging-port=9223` | `open -a "/Applications/DSH Desktop.app" --args --remote-debugging-port=9224` |
| **Windows (PS)** | `& "C:\path\to\Codex.exe" --remote-debugging-port=9223` | `& "C:\path\to\DSH Desktop.exe" --remote-debugging-port=9224` |
| **Linux** | `/path/to/codex-desktop --remote-debugging-port=9223` | `/path/to/dsh-desktop --remote-debugging-port=9224` |

```sh
# 注入主题
node bin/cli.mjs inject --target codex --port 9223 --recipe examples/recipes/night-sakura-velvet.json
node bin/cli.mjs inject --target dsh   --port 9224 --recipe examples/recipes/arctic-frost-whale.json

# 一键还原清理
node bin/cli.mjs clean-inject --target codex --port 9223
node bin/cli.mjs clean-inject --target dsh   --port 9224
```

---

<details>
<summary>⚙️ 进阶：网页集成（Web SDK）、自定义头像包、CLI 与开发</summary>

### 集成到自己的网页聊天前端（Web SDK）
如果你在开发自己的网页版 AI 对话前端，只需给对应容器标注 `data-ab-role="user" | "assistant" | "composer"`，即可直接挂载零依赖引擎：
```js
import { createBubbleEngine } from 'agent-bubbles/engine';

const chat = createBubbleEngine(document.querySelector('#chat'), {
  skin: 'cyber-neon', persona: 'gemini', scope: 'bubbles+composer',
});
chat.mount();
chat.applyRecipe({ surface: { opacity: 0.82, blur: 14 }, typingFx: { effect: 'sparkles' } });
```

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

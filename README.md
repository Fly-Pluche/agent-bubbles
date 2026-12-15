<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>零依赖模块化 AI 对话气泡美化与换肤引擎</strong><br>
一份便携 JSON 配方，自由混搭<strong>毛玻璃气泡材质、动态场景粒子（落雪 / 樱花 / 星空 / 极光 / 萤火）、光标打字特效、挂件与 Q 版萌系同人角色（亦支持一键切纯 MIT 原创矢量角色）</strong>，一键开玩在线 Studio，覆盖 <strong>ChatGPT / Gemini 等网页版 AI（MV3 扩展）</strong> 与 <strong>Antigravity / Codex Desktop / DSH 桌面端</strong>——还支持极简克制的 <strong>Harness Focus HUD</strong>，以及顺手把配色同步到编辑器/终端。</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/"><strong>打开在线 Studio</strong></a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/market/"><strong>浏览 31 套主题市场</strong></a> ·
  试玩 <a href="https://fly-pluche.github.io/agent-bubbles/themes/sakura/">夜樱</a> /
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/">液态玻璃</a> /
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/starlight/">星夜</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/harness-focus/">试玩极简 Harness Focus HUD</a> ·
  <a href="README.en.md">English</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=262937&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=2563EB&labelColor=262937" alt="zero dependencies">
  <img src="https://img.shields.io/static/v1?label=themes&message=31&color=9333EA&labelColor=262937" alt="31 built-in themes">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13&color=16A34A&labelColor=262937&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13">
  <img src="https://img.shields.io/static/v1?label=WCAG&message=AA%20%2F%20AAA&color=0D9488&labelColor=262937" alt="WCAG AA / AAA">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=475569&labelColor=262937" alt="MIT License"></a>
</p>

<!-- Promo video showcase slot: upload/embed agent-bubbles-v020-bubbles-1080p30-github.mp4 here on GitHub -->

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/showcase-triptych.png" width="760" alt="Agent Bubbles 三端实机视觉预览：Antigravity（星夜黑曜石 + Gemini 星夜猫）、Codex Desktop（夜樱物语 + ChatGPT 银龙）与 DSH（极地鲸霜 + DeepSeek 蓝鲸与鲸尾挂件）">
  </a><br>
  <sub><strong>Agent Bubbles（默认内置 Q 版同人角色 · 亦支持纯 MIT 零 WebP 模式 · &lt; 1 MB npm 包）</strong><br>
  同一套配方同时驱动在线 Studio、网页 AI 扩展与三大桌面端；默认配备 13 张 Q 版同人角色（见 <a href="assets/chibi/ATTRIBUTION.md">ATTRIBUTION.md</a>），也支持 <code>--mascot builtin-svg --lean</code> 与 <code>harness-focus</code> 输出 100% 纯 MIT 零 WebP 产物。</sub>
</p>

</div>

---

<a id="studio" name="studio"></a>

## 1. 在线 Studio & 31 套主题市场（零安装 3 秒开玩）

不需要安装任何软件，打开 [在线 Studio](https://fly-pluche.github.io/agent-bubbles/) 或 [31 套主题市场](https://fly-pluche.github.io/agent-bubbles/market/) 就能直接打字试玩，按图层自由混搭属于你的 AI 对话皮肤：

<p align="center">
  <a href="https://fly-pluche.github.io/agent-bubbles/">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/hero-studio.png" width="760" alt="Agent Bubbles Online Studio：31 套 AI 对话气泡主题、实时毛玻璃材质与不透明度滑块、深浅同屏对比、色觉无障碍模拟与 WCAG AAA 对比度徽章">
  </a>
</p>

- **6 大解耦视觉模块**：气泡形状/圆角与**毛玻璃模糊/不透明度**（支持用户气泡、AI 回复与输入框独立微调）、**5 种动态场景背景**（落雪 `snowfall` / 樱花 `sakura-rain` / 星空 `starlight` / 极光 `aurora` / 萤火 `fireflies`）、**11 种光标打字特效**（星辉 / 樱瓣 / 棱镜 / 墨韵涟漪 / 矩阵字符等）、挂件饰条、**默认 Q 版同人角色（`builtin-chibi`，可一键切换纯 MIT 原创矢量 `builtin-svg` 或自定义角色包）**与专注策略（`Zen` 静音一键切换）。
- **31 套开箱即玩主题**：覆盖高颜值氛围系（[夜樱物语](https://fly-pluche.github.io/agent-bubbles/themes/sakura/)、[液态玻璃](https://fly-pluche.github.io/agent-bubbles/themes/liquid-glass/)、[星夜黑曜石](https://fly-pluche.github.io/agent-bubbles/themes/starlight/)、[东京雨夜](https://fly-pluche.github.io/agent-bubbles/themes/tokyo-rain/)、[极地鲸霜](https://fly-pluche.github.io/agent-bubbles/themes/frost/)）、11 套开发者经典（Catppuccin Mocha、Tokyo Night、Rosé Pine、Nord、Gruvbox、Dracula、One Dark 等）以及极简克制的 [Harness Focus HUD](https://fly-pluche.github.io/agent-bubbles/themes/harness-focus/)。
- **实时创作与分享工具链**：内置**深浅双模同屏对比**、2–3 套主题镜像打字对比台（`?compare=`）、**OKLCH 种子配色实验**、**色觉障碍无障碍模拟（CVD）**、本地离线 AI 提示词配色，以及一键生成无状态 `#r=` 分享链接或深浅双拼 PNG 展示卡。

```sh
# 零依赖在本地拉起 Studio（默认 http://127.0.0.1:4173）
npx agent-bubbles preview
```

---

<a id="extension" name="extension"></a>

## 2. 浏览器扩展：给网页 AI 对话换肤（Chrome / Edge / Firefox MV3）

<p align="center">
  <a href="docs/extension.md">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/extension-preview.png" width="320" alt="Agent Bubbles MV3 浏览器扩展弹窗：ChatGPT 已生效状态、按站自动保持开关、实时迷你聊天预览、WCAG 徽章、31 套主题搜索、种子配色与微调滑块">
  </a>
</p>

把 31 套聊天气泡主题、实时微调滑块（不透明度 / 毛玻璃模糊 / 专注模式）与自定义 `#r=` 配方直接带进网页 AI 对话：

- **默认零站点权限、零后台、零联网**：仅声明 `activeTab`、`scripting`、`storage`，弹窗 CSP 强制 `connect-src 'none'`；支持按站可选开启 **「此站点刷新后自动保持」**（`optional_host_permissions`，单站授权、一键撤销）。
- **实测范围诚实说明**：**ChatGPT（`chatgpt.com`）与 Gemini（`gemini.google.com`）已完成真实站点验证**；另含 Claude、DeepSeek、Perplexity、Grok、Qwen、Mistral、Poe、Kimi、Copilot、Meta AI 共 **10 个站点的实验性适配**（基于隔离合成布局验证）。
- **两种免门槛加载方式**（当前**暂未上架浏览器扩展商店**）：
  1. **直接下载预构建 ZIP**：从 [GitHub Releases](https://github.com/Fly-Pluche/agent-bubbles/releases) 下载对应浏览器的预构建压缩包（`agent-bubbles-extension.zip` 或 `agent-bubbles-extension-firefox.zip`，内含默认 Q 版同人角色、原创 SVG 角色、`LICENSE`、`ATTRIBUTION.md` 及校验清单 `SHA256SUMS.txt`），解压后在 `chrome://extensions` / `edge://extensions` 开启开发者模式加载，或在 Firefox `about:debugging` 临时载入。
  2. **本地源码零依赖构建**：

```sh
# Chrome / Edge -> dist-extension/
npm run build:extension

# Firefox 121+ -> dist-extension-firefox/
npm run build:extension:firefox
```

完整安装、权限边界与快捷键说明见 [docs/extension.md](docs/extension.md)。

---

<a id="desktop" name="desktop"></a>

## 3. 桌面 AI 客户端美化（Antigravity · Codex Desktop · DSH）

同一份主题配方可以直接美化你的桌面 AI 聊天窗口——既能换上 **夜樱物语、星夜黑曜石、液态玻璃、东京雨夜、极地鲸霜** 等高颜值氛围主题，也能一键切到极简克制的 **Harness Focus HUD**（`harness-focus`，纯 MIT、0 WebP、深色 `9.05:1` / 浅色 `13.01:1` WCAG AAA，以 **2px 左侧语义色轨**清晰区分 `thinking / approval / error / done`，绝不遮挡审批按钮）：

```sh
# 1) 先用 --dry-run 安全预览氛围主题或极简 Harness Focus HUD（零磁盘写入）
npx agent-bubbles apply night-sakura-velvet --dry-run
npx agent-bubbles apply harness-focus --target codex --dry-run

# 2) 只读诊断本机桌面客户端安装路径与调试端口
npx agent-bubbles doctor --target codex --fix-hint

# 3) 随时一条命令彻底清除活动窗口的临时注入
npx agent-bubbles clean-inject --target codex
```

- **诚实安全边界**：桌面端临时生效严格通过本机回环 CDP（`127.0.0.1`）加载到当前聊天窗口，**绝不修改 `.app` 应用包**；正式应用前默认自动创建 SHA-256 备份快照，可随时一键彻底还原。详见 [docs/setup.md](docs/setup.md) 与 [docs/desktop-compatibility.md](docs/desktop-compatibility.md)。

---

<a id="bonus" name="bonus"></a>

## 顺手彩蛋：配色同步到编辑器/终端 & Web SDK

### 彩蛋 A · 顺手把这套配色同步到编辑器与终端（`npx agent-bubbles sync`）

喜欢某套聊天气泡的配色（或给一个 OKLCH 种子色）？无需 CDP、无需重启，一条零注入命令就能把经过 WCAG 2.1 AA/AAA 校验的同款配色同步到你的开发工具链：

```sh
# 默认 dry-run 预览（零磁盘写入），确认目标与对比度后再加 --write 执行
npx agent-bubbles sync catppuccin-mocha
npx agent-bubbles sync --seed "#7c3aed" --harmony triadic --vibe midnight --write
```

- **8 个自动探测原生目录直写**：`zed`、`ghostty`、`warp`、`kitty`、`alacritty`、`wezterm`、`opencode`、`base16`（仅原子写入独立主题文件并自动生成同目录 `.bak` 备份，绝不改动主配置）。
- **4 个只读片段输出**：`codex`、`vscode`（VS Code / Cursor / Windsurf）、`tailwind`、`css-vars`——**绝不自动改写 VS Code `settings.json`**（传 `--out-dir <dir>` 可导出独立文件）。完整 12 格式导出与 7 格式反向导入见 [docs/native-themes.md](docs/native-themes.md)。

### 彩蛋 B · Web SDK（`<agent-bubbles-chat>`）与 16 个前端 Starter

零依赖 ESM、完整 [TypeScript 类型](types/index.d.ts)、[JSON Schema 2020-12](schemas/recipe.schema.json) 与开箱即用的 Web Component（16 项示例覆盖 Next.js 15、Vercel AI SDK、React 19、Vue 3、Svelte 5、SolidJS、Astro、Tailwind v4、HTMX、Open WebUI 等）：

```html
<link rel="stylesheet" href="./node_modules/agent-bubbles/src/modules/theme.css">
<script type="module" src="./node_modules/agent-bubbles/src/web-component.mjs"></script>

<agent-bubbles-chat theme="liquid-glass" mode="dark" typing-fx="sakura-burst" mascot="builtin-svg">
  <div data-ab-role="user">给我的 AI 对话换上液态玻璃气泡！</div>
  <article data-ab-role="assistant">零框架胶水，直接嵌入任意网页对话。</article>
  <form data-ab-role="composer"><textarea placeholder="输入试试打字特效..."></textarea></form>
</agent-bubbles-chat>
```

---

<a id="docs" name="docs"></a>

## 文档导航与社区反馈

| 专题 | 文档与入口 |
| --- | --- |
| **31 套主题市场、对比台与 Studio 工具链** | [docs/market.md](docs/market.md) · [在线市场](https://fly-pluche.github.io/agent-bubbles/market/) |
| **MV3 浏览器扩展（预构建 ZIP、源码构建与隐私边界）** | [docs/extension.md](docs/extension.md) · [GitHub Releases](https://github.com/Fly-Pluche/agent-bubbles/releases) |
| **桌面 AI 客户端接入、Harness Focus HUD 与全部 CLI** | [docs/setup.md](docs/setup.md) · [docs/desktop-compatibility.md](docs/desktop-compatibility.md) |
| **彩蛋：零注入编辑器/终端同步、12 格式导出与 7 格式导入** | [docs/native-themes.md](docs/native-themes.md) |
| **Web SDK、OKLCH 引擎与 16 项前端 Starter** | [docs/sdk.md](docs/sdk.md) · [examples/README.md](examples/README.md) |
| **离线 AI 主题合成与深浅双拼 PNG 分享卡** | [docs/ai-themes.md](docs/ai-themes.md) · [docs/share-cards.md](docs/share-cards.md) |
| **架构设计、零 `innerHTML` 安全门禁与实测基准** | [docs/architecture.md](docs/architecture.md) · [docs/benchmarks.md](docs/benchmarks.md) |
| **实测反馈、投稿主题、变更日志与安全策略** | [体验实测反馈](https://github.com/Fly-Pluche/agent-bubbles/issues/new?template=theme-feedback.yml) · [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [SECURITY.md](SECURITY.md) |

## 许可协议

全部源码与原创矢量 SVG 头像采用 [MIT License](LICENSE)。默认 `< 1 MB` npm 包、在线 Studio 与 MV3 浏览器扩展内置 13 张社区 Q 版同人角色图（`builtin-chibi`，出处署名见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)）；如需 **100% 纯 MIT 零 WebP 产物**，在 Studio 切到 `builtin-svg`、选用 `harness-focus` 主题，或通过 `npx agent-bubbles build --mascot builtin-svg --lean` 构建即可。

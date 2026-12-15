<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>给我一个颜色，让你的 Zed / Ghostty / OpenCode / Warp / Codex / VS Code 用上同一套经过 WCAG 校验的配色。</strong><br>
零依赖 OKLCH 配色引擎与零注入原生主题同步 CLI（默认 dry-run 预览），附带面向 AI 桌面端的极克制 <strong>Harness Focus HUD</strong>。</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/"><strong>打开在线 Studio</strong></a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/harness-focus/">试用 Harness Focus HUD</a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/market/">浏览 31 套主题</a> ·
  <a href="README.en.md">English</a>
</p>

<p>
  <a href="https://github.com/Fly-Pluche/agent-bubbles/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Fly-Pluche/agent-bubbles/ci.yml?branch=main&label=CI&labelColor=262937&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=deps&message=zero&color=2563EB&labelColor=262937" alt="zero dependencies">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13&color=16A34A&labelColor=262937&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13">
  <img src="https://img.shields.io/static/v1?label=WCAG&message=AA%20%2F%20AAA&color=0D9488&labelColor=262937" alt="WCAG AA / AAA">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=475569&labelColor=262937" alt="MIT License"></a>
</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/">
    <img src="https://raw.githubusercontent.com/Fly-Pluche/agent-bubbles/main/docs/hero-studio.png" width="760" alt="Agent Bubbles Online Studio 默认开启 Harness Focus HUD（WCAG AAA）：2px 语义状态色轨、纯文字 Model · Status 徽标与一键 12 格式原生配色同步">
  </a><br>
  <sub><strong>Online Studio · Harness Focus HUD（WCAG AAA，纯 MIT，零 WebP）</strong><br>
  OKLCH 种子配色实验、31 套主题与一键生成 12 大编辑器/终端原生配色同步命令。</sub>
</p>

</div>

<a id="sync" name="sync"></a>

## 1. 零注入 AI 编程全栈配色同步（`npx agent-bubbles sync`）

**无需 CDP 调试端口、无需重启客户端、绝不改写你的 VS Code `settings.json`。** 给定一个种子色、31 套内置主题之一，或现有的终端/编辑器主题，用一条命令为本机 AI 编程工具链生成经过 WCAG 2.1 AA/AAA 校验的原生主题文件：

```sh
# 1) 默认 dry-run 预览：自动探测本机已安装工具，零磁盘写入
npx agent-bubbles sync --seed "#7c3aed" --harmony triadic --vibe midnight --contrast AAA

# 2) 确认路径与 WCAG 对比度无误后，加 --write 自动备份并原子写入
npx agent-bubbles sync catppuccin-mocha --write
npx agent-bubbles sync harness-focus --mode both --write

# 3) 从现有 Ghostty / Kitty / Alacritty / VS Code / Zed / Base16 主题反向同步到其他工具
npx agent-bubbles sync --from ~/.config/ghostty/themes/my.conf --targets auto --write
```

### `sync` 的真实工作方式（诚实边界）

- **默认只预览不落盘**：不传 `--write` 时仅打印探测到的本地目标、计划路径、WCAG 评级与激活指引，零文件写入；确认无误后在原命令末尾加 `--write` 即可执行（不要同时传 `--dry-run` 与 `--write`）。
- **原生主题目录直写（8 个自动探测目标）**：`opencode`、`zed`、`ghostty`、`alacritty`、`wezterm`、`kitty`、`warp`、`base16`（Tinty）。`--write` 仅向各工具的原生 `themes/`（或 `colors/`）子目录原子写入独立主题文件，覆写前自动生成同目录 `.bak` 备份，严格拒绝符号链接、越界路径与 `.app` 应用包，并在终端打印一行切换/激活说明（不自动改写你的主配置或强行重载应用）。
- **只输出片段不碰用户配置（4 个粘贴/合并目标）**：`codex`（Codex Desktop）、`vscode`（VS Code / Cursor / Windsurf）、`tailwind`（Tailwind CSS v4 `@theme`）、`css-vars`（原生 CSS 变量）。**永不自动修改 VS Code `settings.json`**；如需导出独立片段文件，显式传 `--out-dir <dir>`。
- 完整 12 格式导出与 7 格式导入说明见 [原生配色与同步指南](docs/native-themes.md)。

---

<a id="harness-focus" name="harness-focus"></a>

## 2. Harness Focus HUD（面向 Antigravity · Codex Desktop · DSH）

需要的不只是统一配色，还希望在多 Agent 并行时一眼分辨哪一个会话正在思考或等你审批？默认旗舰主题 **`harness-focus`**（纯 MIT、0 WebP、深色 `9.05:1` / 浅色 `13.01:1` WCAG AAA）提供极低干扰的工程师态势感知层：

- **2px 左侧语义色轨 + 纯文字微标（`policy.statusSignal: "rail"`）**：清晰区分 `thinking`（强调色细轨）、`approval`（需要人工确认时琥珀色外环，绝不遮挡审批按钮）、`error`（警戒红）与 `done`（柔和绿），零粒子、零角色干扰。
- **诚实注入边界**：桌面端临时体验仅通过本机回环 CDP（`127.0.0.1`）加载到当前窗口，**绝不修改 `.app` 应用包**；不需要时随时一条命令彻底还原。

```sh
# 诊断本机桌面客户端与 CDP 状态（纯只读）
npx agent-bubbles doctor --target codex --fix-hint

# 预览桌面配置计划（dry-run）或一条命令清除临时注入
npx agent-bubbles apply harness-focus --target codex --dry-run
npx agent-bubbles clean-inject --target codex
```

完整桌面端安装、SHA-256 备份恢复、本地 Studio（`npm run preview`）与跨平台兼容说明见 [桌面与 CLI 指南](docs/setup.md) 和 [兼容性矩阵](docs/desktop-compatibility.md)。

---

<a id="more" name="more"></a>

## 扩展能力与文档导航

除了核心的零注入配色同步 CLI 与 Harness Focus HUD，仓库还提供以下可选能力（独立按需使用）：

- **12 站点 MV3 浏览器扩展（源码自建）**：支持 Chrome / Edge / Firefox 121+，目前**未上架浏览器扩展商店**，需从源码运行 `npm run build:extension` 加载。12 个站点中**仅 ChatGPT 与 Gemini 完成真实站点验证**，其余 10 个站点（Claude、DeepSeek、Perplexity、Grok、Qwen、Mistral、Poe、Kimi、Copilot、Meta AI）为实验性/合成布局验证；默认零站点权限、支持按站可选刷新保持，详见 [docs/extension.md](docs/extension.md)。
- **Web SDK 与 16 项框架示例**：零依赖 ESM、完整 [TypeScript 类型](types/index.d.ts)、[JSON Schema 2020-12](schemas/recipe.schema.json) 与 `<agent-bubbles-chat>` Web Component，覆盖 Next.js 15、Vercel AI SDK、React 19、Vue 3、Svelte 5、SolidJS、Astro、Tailwind v4、HTMX、Open WebUI 等，详见 [docs/sdk.md](docs/sdk.md) 与 [示例总目录](https://github.com/Fly-Pluche/agent-bubbles/blob/main/examples/README.md)。

| 专题 | 文档与入口 |
| --- | --- |
| **零注入同步、12 格式导出与 7 格式导入** | [docs/native-themes.md](docs/native-themes.md) |
| **31 套主题市场、同屏对比与 Studio 工具链** | [docs/market.md](docs/market.md) · [在线市场](https://fly-pluche.github.io/agent-bubbles/market/) |
| **Harness Focus HUD 桌面端与全部 CLI 命令** | [docs/setup.md](docs/setup.md) · [docs/desktop-compatibility.md](docs/desktop-compatibility.md) |
| **MV3 浏览器扩展（源码构建与隐私边界）** | [docs/extension.md](docs/extension.md) |
| **Web SDK、OKLCH 引擎与 16 项前端 Starter** | [docs/sdk.md](docs/sdk.md) · [examples/README.md](https://github.com/Fly-Pluche/agent-bubbles/blob/main/examples/README.md) |
| **离线 AI 主题合成与 PNG 分享卡** | [docs/ai-themes.md](docs/ai-themes.md) · [docs/share-cards.md](docs/share-cards.md) |
| **架构设计、零 `innerHTML` 门禁与实测基准** | [docs/architecture.md](docs/architecture.md) · [docs/benchmarks.md](docs/benchmarks.md) |
| **反馈同步体验、贡献指南、变更日志与安全策略** | [同步实测反馈](https://github.com/Fly-Pluche/agent-bubbles/issues/new?template=sync-feedback.yml) · [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [SECURITY.md](SECURITY.md) |

## 许可协议

代码采用 [MIT License](LICENSE)。发布的 npm 包、在线 Studio、浏览器扩展构建产物以及默认主题 `harness-focus` 均为**纯 MIT 且 0 内置 WebP 资源**；源码仓库内可选资源的归属说明见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)。

<div align="center">

<h1>Agent Bubbles</h1>

<p><strong>面向 AI Harness 开发者的零依赖视觉态势层与零注入全栈配色同步工具。</strong><br>
一份便携 JSON 配方，同时驱动编辑器/终端静态配色同步、克制的 Agent 状态 HUD 皮肤与 12 站点 MV3 浏览器扩展。</p>

<p>
  <a href="https://fly-pluche.github.io/agent-bubbles/"><strong>打开在线 Studio</strong></a> ·
  <a href="https://fly-pluche.github.io/agent-bubbles/themes/harness-focus/">试玩 Harness Focus HUD</a> ·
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

</div>

<table>
  <tr>
    <td width="64%" align="center" valign="top">
      <a href="https://fly-pluche.github.io/agent-bubbles/"><img src="docs/hero-studio.png" width="560" alt="Agent Bubbles Studio 默认开启极克制 Harness Focus HUD 主题，配备 5 槽位精简工具栏、2px 语义态势色轨与实时 WCAG AAA 徽章"></a><br>
      <sub><strong>Online Studio · 默认 Harness Focus HUD（WCAG AAA）</strong><br>2px 语义状态色轨、纯文字 <code>Model · Status</code> 微标、零萌宠零粒子，一键导出/同步 12 大生态配色。</sub>
    </td>
    <td width="36%" align="center" valign="top">
      <a href="#browser-extension"><img src="docs/extension-preview.png" width="248" alt="Chrome/Edge/Firefox MV3 扩展弹窗：支持按站可选刷新自动保持开关、实时 WCAG AAA 徽章与一键撤销全部站点权限"></a><br>
      <sub><strong>12 站点 MV3 扩展（按站可选持久化）</strong><br>默认零站点权限，开启单站开关即可刷新后自动恢复主题，支持一键全部撤权。</sub>
    </td>
  </tr>
</table>

<a id="quick-start" name="quick-start"></a>

## 三条上手路径

按你的日常工具流任选其一，互不耦合：

---

<a id="sync" name="sync"></a>

### 1. 零注入全栈配色同步（推荐 90% 开发者从这里开始）

**无需 CDP 调试端口、无需重启客户端、不修改 VS Code `settings.json`。** 用一条命令将任意内置主题、单个种子色（OKLCH）或现有终端主题同步到本机全部编辑器与终端：

```sh
# 1) 默认 dry-run 预览：自动探测本机已安装工具，零磁盘写入
npx agent-bubbles sync catppuccin-mocha

# 2) 确认路径与 WCAG 对比度无误后，加 --write 自动备份并原子写入
npx agent-bubbles sync harness-focus --mode both --write

# 3) 用一个种子色合成保证 WCAG AAA 的深浅双模配色并同步
npx agent-bubbles sync --seed "#7c3aed" --harmony triadic --vibe midnight --contrast AAA --dry-run

# 4) 从现有 Ghostty / Kitty / Alacritty / VS Code / Zed / Base16 主题反向同步到其他工具
npx agent-bubbles sync --from ~/.config/ghostty/themes/my.conf --targets auto --write
```

- **自动探测直写 `themes/` 子目录（8 个）**：OpenCode、Zed、Ghostty、Alacritty、WezTerm、Kitty、Warp、Base16/Tinty（覆写前自动创建同目录 `.bak` 备份，严格拒绝符号链接与越界路径）。
- **只输出片段不改配置（4 个）**：Codex Desktop、VS Code / Cursor / Windsurf、Tailwind CSS v4 `@theme`、原生 CSS 变量（传 `--out-dir <dir>` 可独立写出）。
- 详细格式与激活方式见 [原生配色与同步指南](docs/native-themes.md)。

---

<a id="desktop" name="desktop"></a>

### 2. 克制的 Harness 态势感知皮肤（Antigravity · Codex Desktop · DSH）

内置默认旗舰主题 **`harness-focus`**（纯 MIT、0 WebP、深色 `9.05:1` / 浅色 `13.01:1` WCAG AAA）将引擎的底层状态感知转化为极低干扰的工程师视觉信号：

- **2px 左侧语义色轨 + 纯文字微标（`policy.statusSignal: "rail"`）**：`thinking`（强调色细轨）、`approval`（需要人工确认时琥珀色外环，不遮挡按钮）、`error`（警戒红）、`done`（柔和绿），关闭角色后依然一目了然。
- **诚实边界**：桌面端临时试用仅通过本机回环 CDP（`127.0.0.1`）加载，绝不修改 `.app` 应用包；不需要时随时一条命令彻底还原。

```sh
git clone https://github.com/Fly-Pluche/agent-bubbles.git
cd agent-bubbles
npm run preview                              # 打开本地 Studio（无需 npm install）

# 或直接通过 CLI 诊断 / 临时应用 / 一键还原
node bin/cli.mjs doctor --target codex --fix-hint
node bin/cli.mjs apply harness-focus --target codex --dry-run
node bin/cli.mjs clean-inject --target codex
```

完整安装、备份恢复、自启动巡检与各平台兼容性见 [桌面与 CLI 指南](docs/setup.md) 和 [兼容性矩阵](docs/desktop-compatibility.md)。

---

<a id="browser-extension" name="browser-extension"></a>

### 3. 12 站点跨浏览器扩展（Chrome / Edge / Firefox MV3）

从源码零依赖构建，覆盖 ChatGPT、Gemini 及实验性 Claude、DeepSeek、Perplexity、Grok、Qwen、Mistral、Poe、Kimi、Copilot、Meta AI：

```sh
npm run build:extension                      # Chrome / Edge -> dist-extension/
npm run build:extension -- --target firefox  # Firefox 121+  -> dist-extension-firefox/
```

- **默认零站点权限、零后台 Service Worker、零外网请求**：仅声明 `activeTab`、`scripting`、`storage`，CSP 严格锁定 `connect-src 'none'`。
- **按站可选刷新自动保持**：在任意受支持站点打开弹窗，开启 **「此站点刷新后自动保持」** 时仅向浏览器申请该单个精确站点的 `optional_host_permissions`，通过 `scripting.registerContentScripts` 在刷新与新开标签页自动恢复主题；底部折叠区可随时一键撤销全部站点权限。
- 安装步骤、微调滑块与 `#r=` 分享导入见 [浏览器扩展指南](docs/extension.md)。

---

## Web SDK 与框架集成

零运行时依赖原生 ESM，自带完整 [TypeScript 类型](types/index.d.ts)、[JSON Schema 2020-12](schemas/recipe.schema.json) 与 `<agent-bubbles-chat>` Web Component：

```html
<link rel="stylesheet" href="https://unpkg.com/agent-bubbles/src/modules/theme.css">
<script type="module">
  import 'agent-bubbles/web-component';
</script>
<agent-bubbles-chat preset="harness-focus" mode="dark">
  <div data-ab-role="user">检查一下失败的测试用例。</div>
  <article data-ab-role="assistant" data-ab-live-turn="true">正在定位原因…</article>
</agent-bubbles-chat>
```

提供 Next.js 15、Vercel AI SDK (`useChat`)、React 19、Vue 3、Svelte 5、SolidJS、Astro、Tailwind v4、HTMX、Open WebUI 与 dotfiles 换肤等 **16 项官方示例**，详见 [示例总目录](examples/README.md) 与 [Web SDK 指南](docs/sdk.md)。

---

## 文档与进阶能力导航

想要浏览全部 **31 套主题**（含 11 套开发者经典配色与可选氛围/二次元角色主题）、OKLCH 种子配色实验室、主题混搭、色觉障碍模拟（CVD）或安全与性能基准，请查阅对应专题文档：

| 专题 | 文档 |
| --- | --- |
| **零注入全栈同步与 12 格式导出 / 7 格式导入** | [docs/native-themes.md](docs/native-themes.md) |
| **31 套主题目录、同屏对比与氛围/萌宠主题** | [docs/market.md](docs/market.md) · [在线市场](https://fly-pluche.github.io/agent-bubbles/market/) |
| **桌面客户端（Antigravity / Codex / DSH）与全部 CLI 命令** | [docs/setup.md](docs/setup.md) · [docs/desktop-compatibility.md](docs/desktop-compatibility.md) |
| **跨浏览器 MV3 扩展与按站持久化隐私说明** | [docs/extension.md](docs/extension.md) |
| **Web SDK、OKLCH 引擎与 16 项前端 Starter** | [docs/sdk.md](docs/sdk.md) · [examples/README.md](examples/README.md) |
| **AI 离线/本地主题生成与 PNG 分享卡** | [docs/ai-themes.md](docs/ai-themes.md) · [docs/share-cards.md](docs/share-cards.md) |
| **架构设计、零 `innerHTML` 安全审计与实测基准** | [docs/architecture.md](docs/architecture.md) · [docs/benchmarks.md](docs/benchmarks.md) |
| **贡献主题、变更日志与安全策略** | [CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md) · [SECURITY.md](SECURITY.md) |

## 许可协议

代码采用 [MIT License](LICENSE)。默认主题 `harness-focus` 及 `--mascot builtin-svg --lean` 构建均为纯 MIT 零外部资源；可选内置二次元角色贴图来源说明见 [ATTRIBUTION.md](assets/chibi/ATTRIBUTION.md)。

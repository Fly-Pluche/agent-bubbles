# 在电脑上试用与 CLI 工具 / Try on Desktop & CLI Tools

[English](#english)

## 中文指南

### 1. 本地 Studio Setup Pro（图形化桌面设置）

从项目根目录执行 `npm run preview`（或任意目录免安装运行 `npx agent-bubbles preview`，默认 `127.0.0.1:4173`，加 `--port 0` 自动选空闲端口），打开终端给出的本机地址，选择或导入配方。在「用在电脑上」设置对话框中可以看到本机自动检测到的桌面客户端（Antigravity、Codex Desktop、DSH Harness）并选择目标应用，打开该客户端的聊天窗口。调试已开启时点**临时应用**；端口默认自动查找，填写端口则只连接指定端口，成功后会保留该端口便于原路还原。

本地 Studio Setup Pro 对话框（以下仅本地 Studio 可见，在线版不显示）内置四项进阶桌面保护、迁移与诊断工具：

- **已保存配方差异预览（Saved Recipe Diff）**：在应用前自动将当前 Studio 草稿与所选桌面宿主已保存的本地配方进行逐层对比，展示变更数与涉及图层，可展开查看具体变更字段，避免误覆盖。
- **命名备份快照选择器（Named Backup Snapshot Selector）**：通过下拉菜单列出 `~/.gemini/antigravity/codex-theme/user/` 的全部 SHA-256 校验快照（包含快照 ID、文件数与 UTC 时间），支持**立即备份**以及按需选择任意历史快照执行带回滚保护的**恢复所选备份**。
- **跨机便携配置包（Export / Import Setup Bundle）**：点击**导出跨机迁移包**调用 `POST /api/export-bundle`，将已保存的多宿主桌面配置导出为去敏且带 SHA-256 校验的 `.ab-bundle.json` 文件；选择 `.ab-bundle.json` 导入时先通过 `POST /api/import-bundle`（`dryRun: true`）验证哈希与 Schema 并展示逐宿主差异预览，确认后再自动创建 SHA-256 备份并原子写入。
- **内联诊断、修复建议与自启动健康徽章（Inline Doctor Fix-Hints & Autostart Health）**：点击**诊断连接**调用本机只读接口 `GET /api/doctor-hints?target=<host>`，实时检测 Node 版本、客户端安装路径、CDP 端口、已保存配方与跨平台只读自启动服务健康状态（`autostart` 徽章），并直接展示按当前操作系统定制的修复建议与一键可复制命令。

如果应用还没打开，macOS 下的三个客户端及 Windows 下的 Antigravity 可点**启动并临时应用**。此操作使用本机默认安装路径启动客户端并启用本机回环调试，或复用已有的调试窗口，不会强制关闭正在运行的进程。打开聊天窗口后核对回执。其余平台、非默认安装路径或未启用调试的已运行应用，请按下方说明手动操作。

点击**移除临时主题**只清理匹配窗口内的临时效果，不删除已保存配方、其他插件或登录服务。已有 `watch` 进程可能再次应用主题，需先停止它。关闭调试端口需要完全退出客户端，再按平时的方式打开。

### 2. 桌面引导、便携迁移包、自启动诊断与备份 CLI

- **环境与目录总览**：`node bin/cli.mjs info [--json]` 打印包版本、Node/OS 环境、全部桌面与 12 个网页宿主目标、31 套主题目录统计、**12 种原生配色导出格式**及 **7 种外部主题导入格式**。
- **状态诊断与修复建议**：`node bin/cli.mjs doctor [--target <host>] [--fix-hint] [--json]` 检查 Node 版本、本地客户端安装路径检测结果、已保存配方与 CDP 连接状态；加 `--fix-hint` 会按当前操作系统输出可直接复制执行的下一步修复命令（纯只读，不修改任何文件）。
- **只读自启动健康巡检**：`node bin/cli.mjs autostart-status [--target <host>] [--user-dir <dir>] [--json]` 跨平台只读检查 macOS LaunchAgent、Linux systemd 用户单元或 Windows 启动脚本的安装状态、运行状态、关联宿主目标及已保存配方合法性，不改动任何系统配置。
- **快速安装引导**：`node bin/cli.mjs setup --backup` 自动检测本机已安装客户端，先创建 SHA-256 备份快照，再写入或连接主题；支持 `--target`、`--preset`、`--recipe`、`--app-path`、`--dry-run` 与 `--json`。
- **独立备份与恢复**：`node bin/cli.mjs backup` 创建快照；`node bin/cli.mjs restore` 默认恢复最新快照（支持 `--from <目录>`、`--dry-run` 与 `--json`）。
- **SHA-256 跨机便携配置包**：
  - `node bin/cli.mjs export-bundle [--user-dir <dir>] [--target <csv>] [--include-inline-assets] [--out <file>] [--force] [--json]`：将已保存的多宿主桌面配方导出为默认去除本地壁纸/头像的 SHA-256 校验便携 JSON 包（需要携带本地图片时显式加 `--include-inline-assets`）。
  - `node bin/cli.mjs import-bundle <file> [--user-dir <dir>] [--target <csv>] [--no-backup] [--dry-run] [--json]`：校验 SHA-256 完整度与 Schema，支持 `--dry-run` 逐宿主差异预览，导入前默认自动创建 SHA-256 备份并原子落盘。
- **`launch` 与 `watch` 增强诊断**：
  - `node bin/cli.mjs launch --target <host>`：启动前即校验 `--app-path` 与 `--wait`（500–120000 ms），区分 Antigravity 与 Antigravity Insiders 进程，并在子进程启动失败（如 `ENOENT` / `EACCES`）时立即报错，不再盲等超时。
  - `node bin/cli.mjs watch --target codex,dsh`：精准区分**「CDP 端口可达但尚无匹配的聊天窗口（`reachable-no-window`）」**与**「端口不可达（`unreachable`）」**——前者明确输出已跳过的非聊天目标数量且绝不盲目触发冷启动重启；后者按退避间隔重试并按需支持 Antigravity `--auto-relaunch` 与 `--defer-codex-theme`。

### 3. 主题终端真彩预览、OKLCH 种子配色、7 格式外部导入、配方对比、12 格式批量导出与基准测试 CLI

除桌面连接外，CLI 还内置面向主题作者、终端用户、设计系统与 CI 的零依赖工具集：

| 命令 | 作用与常用参数 |
| --- | --- |
| `node bin/cli.mjs apply <slug\|preset\|file\|#r-token> [--mode dark\|light\|auto] [--target antigravity\|codex\|dsh\|all] [--typing-fx <fx>] [--dry-run] [--no-backup] [--json]` | 解析内置主题、`#r=` 分享码或本地 JSON 配方，推荐先加 `--dry-run` 预览（市场卡片、试玩页与分享卡默认复制 `npx agent-bubbles apply <slug> --dry-run`），确认后自动备份并应用到桌面端宿主。 |
| `node bin/cli.mjs sync [<slug\|preset\|recipe> \| --seed <#hex> \| --from <file>] [--targets auto\|all\|...] [--mode dark\|light\|both] [--write] [--out-dir <dir>] [--json]` | **彩蛋功能**：零注入全栈配色同步（默认 dry-run 预览，加 `--write` 带 `.bak` 备份原子写入各工具 `themes/` 目录；绝不改写 VS Code `settings.json`，详见[原生配色指南](native-themes.md)）。 |
| `node bin/cli.mjs info [--json]` | 输出版本、运行环境、桌面与 12 网页宿主、31 套主题目录、**12 种原生配色导出格式**及 **7 种外部主题导入格式**元数据。 |
| `node bin/cli.mjs themes [--preview <id>] [--mode dark\|light] [--no-color] [--json]` | 列出全部 7 套内置预设与 24 套示例配方（共 31 套）及实时 WCAG 评级；传入 `--preview <id>`（如 `harness-focus`、`catppuccin-mocha` 或 `tokyo-rain`）直接在终端渲染 **24 位真彩 ANSI 色板卡片与模拟聊天气泡预览**，自动遵守 `NO_COLOR` 环境变量与 `--no-color` 降级为纯文本。 |
| `node bin/cli.mjs import-theme <file> [--format auto\|vscode\|zed\|base16\|css-vars\|ghostty\|kitty\|alacritty] [--theme-index <n>] [--name <title>] [--out <file>] [--force] [--json]` | 将 **7 种外部主题格式**（VS Code/Cursor JSONC、Zed v0.2.0、Base16/Base24 YAML/JSON、CSS `:root` / Tailwind v4 `@theme`、Ghostty、Kitty、Alacritty TOML）一键转换为带 `$schema` 关联、自动提升至 WCAG AA+ 对比度的 `ThemeRecipe v2` 配方（186/186 终端往返对称验证）。 |
| `node bin/cli.mjs generate-theme [--seed] <#hex> [--harmony analogous\|complementary\|triadic\|split-complementary\|monochrome\|tetradic] [--vibe midnight\|glass\|nordic\|pastel\|editorial\|cyber] [--mode dark\|light] [--contrast AA\|AAA] [--name <title>] [--slug <slug>] [--out <file.json>] [--export-all <out-dir>] [--preview] [--no-color] [--json]` | 用一个种子 HEX 色经 **OKLCH 感知配色和谐引擎**（`agent-bubbles/harmony`）合成通过严格校验的深浅双模配方：6 种配色规则 × 6 种审美基调，深浅两种模式均保证 **WCAG 2.1 AA（4.5:1）或 AAA（7.0:1）**；`--preview` 输出双模真彩 ANSI 预览（遵守 `NO_COLOR`），`--out` 写出配方，`--export-all <dir>` 一次写出全部 12 种原生配色 + `INDEX.txt`。 |
| `node bin/cli.mjs diff <a.json\|preset\|theme> <b.json\|preset\|theme> [--markdown] [--json] [--exit-code]` | 逐层结构化对比任意两份配方文件、内置预设或目录主题；支持 `--markdown` 摘要、`--json` 结构输出，以及供 CI / Git Hook 使用的 `--exit-code`（存在差异时退出码 `1`）。 |
| `node bin/cli.mjs validate <file> [--strict] [--json]` | 按 `ThemeRecipe v2` 规则与 JSON Schema 校验单个配方文件，同时附带 WCAG 对比度检查。 |
| `node bin/cli.mjs validate --all [--strict] [--dir <dir>] [--json]` | 批量校验 `examples/recipes/`（或 `--dir` 指定目录）下的全部 `*.json` 配方（CI 通过 `npm run validate:recipes` 运行此门禁）。 |
| `node bin/cli.mjs audit <file> [--mode dark\|light\|both] [--min-ratio 4.5] [--fix] [--out <file>] [--json]` | 运行 WCAG 2.1 对比度审计；加 `--fix` 会自动计算满足目标对比度的强调色/不透明度修复方案（不修改原文件；配合 `--out` 原子写入新文件）。 |
| `node bin/cli.mjs init-theme <id> [--from <preset>] [--name <title>] [--author <name>] [--out <path>] [--force] [--json]` | 生成带相对 `$schema` 关联、合法 `meta` 元数据的新社区主题 JSON 脚手架，开箱即通过 `validate --strict` 与 `audit`。 |
| `node bin/cli.mjs export-css [--preset <id>] [--recipe <file>] [--mode dark\|light] [--target <host>] [--mascot builtin-svg] [--lean] [--out <file>]` | 输出独立编译 CSS 到标准输出或安全写入 `--out`（阻止符号链接与应用包内部写入）。加上 `--mascot builtin-svg --lean` 可确保产物完全不含 WebP 资源与 WebP 专用 CSS 块。 |
| `node bin/cli.mjs export-native [<preset-or-recipe>] [--format\|--target codex\|opencode\|vscode\|zed\|css-vars\|tailwind\|base16\|ghostty\|alacritty\|wezterm\|kitty\|warp] [--all <out-dir>] [--mode dark\|light] [--preset <id>] [--recipe <file>] [--name <title>] [--slug <slug>] [--out <file>] [--json]` | 将配方导出为 **12 种编辑器、终端与前端生态静态配色**（VS Code/Cursor/Windsurf、Zed v0.2.0、Tailwind CSS v4 `@theme`、CSS Variables、Ghostty、Alacritty v0.13+、WezTerm、Kitty、Warp、Base16 YAML、Codex Desktop、OpenCode V2）；传 **`--all <out-dir>`** 一次性批量写出全部 12 份格式文件 + `INDEX.txt` 安装指南（全格式通过 WCAG AA 对比度校验，详见[原生配色指南](native-themes.md)）。 |
| `node bin/cli.mjs export-bundle / import-bundle` | 导出或验证并导入带 SHA-256 校验与自动备份的跨机多宿主桌面配置包（支持 `--dry-run` 差异预览、`--target <csv>` 与 `--json`）。 |
| `node bin/cli.mjs autostart-status [--target <host>] [--user-dir <dir>] [--json]` | 跨平台只读检查桌面登录自启动服务与已保存配方的健康状态。 |
| `node bin/cli.mjs bench [--iterations <n>] [--json]` | 运行零依赖性能与产物体积基准套件（源码目录内；等价于 `npm run bench` / `node scripts/benchmark.mjs`，详见[基准报告](benchmarks.md)）。 |

**跨平台运行方式。** 除 Git 克隆外，推荐通过 `npx agent-bubbles <命令>` 免安装运行，或通过 Nix Flake 直接调用（仓库内的 [`packaging/`](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/README.md) 目录仅包含尚未发布到正式 Tap / Bucket 的维护者 Homebrew / Scoop 模板）：

```sh
npx agent-bubbles preview                                   # 任意平台启动本地 Studio
npx agent-bubbles apply night-sakura-velvet --dry-run       # 预览桌面氛围主题（零磁盘写入）
npx agent-bubbles apply harness-focus --target codex --dry-run # 预览极简 Harness Focus HUD
npx agent-bubbles doctor                                    # 桌面端只读诊断
npx agent-bubbles sync catppuccin-mocha                     # 彩蛋：编辑器/终端配色同步预览（默认 dry-run）
nix run github:Fly-Pluche/agent-bubbles -- doctor           # Nix Flake（NixOS / nix-darwin / Linux / macOS）
```

### 4. 从网页或首次使用

在线页面和独立试玩页不会连接你的桌面。在桌面设置对话框里选择目标应用、系统和连接方式。使用 Git 和 Node.js 22.13 或更新版本，无需安装 npm 包。

1. 首次获取项目时，复制并执行对话框中的 Git 克隆命令，或进入已有仓库根目录。
2. 下载当前的 `recipe.json` 放到项目根目录（与 `package.json` 同级）。配方可能包含私有图片与模型规则，保留在本地即可。
3. 已启用本机调试时选「已开启调试」；否则先保存工作并完全退出客户端，再选「启动或复用」。Windows 和 Linux 上启动 Codex 或 DSH 需填实际可执行文件绝对路径（Windows 命令在 PowerShell 中执行）。
4. 若返回 0 个更新窗口，请核对目标应用、调试端口、已打开聊天页及是否已有其他主题集成接管窗口。需要还原时单独执行移除命令。

---

## English

### 1. Local Studio Setup Pro (Guided Desktop Setup)

Run `npm run preview` from the repository root (or `npx agent-bubbles preview` anywhere; defaults to `127.0.0.1:4173`, pass `--port 0` for a free port), open the loopback URL printed in your terminal, and pick or import a recipe. Open **Use on desktop** to see desktop apps detected on your machine (Antigravity, Codex Desktop, DSH Harness) and pick your target. With an open chat and local debugging enabled, select **Apply temporarily**. Leave the port blank for auto-discovery, or enter an explicit port; the successful port is kept for clean removal.

Local Studio Setup Pro includes four built-in safety, portability, and diagnostics panels (visible only in Local Studio, never in Online Studio):

- **Saved Recipe Diff**: Automatically compares your active Studio draft against the selected host's saved desktop recipe before you apply, summarizing changed layers with an expandable leaf-level change list.
- **Named Backup Snapshot Selector**: Lists every SHA-256 verified snapshot in `~/.gemini/antigravity/codex-theme/user/` (with snapshot ID, file count, and UTC timestamp), letting you **Create backup** or choose any specific snapshot for atomic **Restore snapshot** with rollback protection.
- **Portable Setup Bundles (Export / Import)**: Click **Export Setup Bundle** (`POST /api/export-bundle`) to save a privacy-sanitized, SHA-256 verified `.ab-bundle.json` containing your desktop host recipes. Selecting a bundle to import runs a verified `POST /api/import-bundle` dry-run first—showing per-host diffs—before creating an automatic SHA-256 backup and atomically applying the import on explicit confirmation.
- **Inline Doctor Fix-Hints & Autostart Health**: Clicking **Diagnose** queries the read-only local endpoint `GET /api/doctor-hints?target=<host>`, displaying app install detection, CDP reachability, saved recipe validity, a read-only **autostart health badge**, and OS-specific recovery steps with copyable commands directly inside the dialog.

For a closed app, select **Launch & apply** on macOS for any of the three apps, or on Windows for Antigravity. This launches the default installation with local debugging enabled—or reuses an existing debug window—without closing running processes. Use the manual steps below for other platforms, custom app paths, or apps already running without debugging.

**Remove temporary theme** cleans only matching temporary windows and leaves saved recipes, other plugins, and login services intact. Stop any running `watch` process first. Quit and reopen the app normally to close the debugging port.

### 2. Onboarding, Portable Bundles, Autostart Health & Backup CLI

- **Environment & catalog overview**: `node bin/cli.mjs info [--json]` reports package version, Node/OS environment, all desktop and 12 web chat targets, the 31-theme catalog, all **12 native export formats**, and all **7 external import formats**.
- **Diagnostics & fix hints**: `node bin/cli.mjs doctor [--target <host>] [--fix-hint] [--json]` checks Node.js, installed desktop app paths, saved recipes, and CDP endpoints. Passing `--fix-hint` appends OS-specific, copy-pasteable next commands without modifying any files.
- **Read-only autostart health check**: `node bin/cli.mjs autostart-status [--target <host>] [--user-dir <dir>] [--json]` inspects macOS LaunchAgent, Linux systemd user unit, or Windows startup script status, target alignment, and saved recipe health completely read-only.
- **Guided onboarding**: `node bin/cli.mjs setup --backup` auto-detects installed desktop clients, creates a SHA-256 verified backup snapshot, and applies or launches your theme (supports `--target`, `--preset`, `--recipe`, `--app-path`, `--dry-run`, and `--json`).
- **Backup & restore**: `node bin/cli.mjs backup` writes a verified snapshot; `node bin/cli.mjs restore` restores the latest snapshot (or pass `--from <dir>`, `--dry-run`, and `--json`).
- **SHA-256 portable desktop bundles**:
  - `node bin/cli.mjs export-bundle [--user-dir <dir>] [--target <csv>] [--include-inline-assets] [--out <file>] [--force] [--json]` exports saved desktop host recipes into a privacy-sanitized, SHA-256 verified portable JSON bundle (strip local inline media by default; opt in with `--include-inline-assets`).
  - `node bin/cli.mjs import-bundle <file> [--user-dir <dir>] [--target <csv>] [--no-backup] [--dry-run] [--json]` verifies SHA-256 + schema integrity, previews per-host diffs with `--dry-run`, and creates an automatic SHA-256 backup before atomic import.
- **Hardened `launch` & `watch` diagnostics**:
  - `node bin/cli.mjs launch --target <host>`: validates `--app-path` and `--wait` (`500..120000` ms) upfront, distinguishes Antigravity vs. Antigravity Insiders processes, and surfaces spawn errors (`ENOENT`/`EACCES`) immediately instead of polling until timeout.
  - `node bin/cli.mjs watch --target codex,dsh`: distinguishes **`reachable-no-window`** (CDP reachable on port, 0 matching chat targets—emits skipped-target diagnostics and skips blind cold-start relaunches) from **`unreachable`** (endpoint down, exponential backoff + optional Antigravity `--auto-relaunch` / `--defer-codex-theme`).

### 3. Truecolor Terminal Preview, OKLCH Seed Harmony, 7-Format Importer, Diff, 12-Format Batch Export & Benchmark CLI

Alongside desktop commands, the CLI ships zero-dependency tools for theme authors, terminal users, design systems, and CI pipelines:

| Command | Purpose & Flags |
| --- | --- |
| `node bin/cli.mjs apply <slug\|preset\|file\|#r-token> [--mode dark\|light\|auto] [--target antigravity\|codex\|dsh\|all] [--typing-fx <fx>] [--dry-run] [--no-backup] [--json]` | Resolves a catalog slug, preset, `#r=` share token, or local JSON recipe — start with `--dry-run` (Market cards, Try Quick-Use, and Share Cards copy `npx agent-bubbles apply <slug> --dry-run`), then remove `--dry-run` to back up and apply to desktop host(s). |
| `node bin/cli.mjs sync [<slug\|preset\|recipe> \| --seed <#hex> \| --from <file>] [--targets auto\|all\|...] [--mode dark\|light\|both] [--write] [--out-dir <dir>] [--json]` | **Bonus**: zero-injection full-stack color sync (dry-run by default; `--write` writes atomically with `.bak` backups into tool `themes/` directories and never edits VS Code `settings.json`; see [native theme guide](native-themes.md)). |
| `node bin/cli.mjs info [--json]` | Prints version, Node/OS info, desktop + 12 web chat targets, 31-theme catalog metadata, all **12 native export formats**, and all **7 external import formats**. |
| `node bin/cli.mjs themes [--preview <id>] [--mode dark\|light] [--no-color] [--json]` | Lists all 7 built-in presets and 24 example recipes (31 themes) with live WCAG contrast grades; pass `--preview <id>` (e.g., `harness-focus`, `catppuccin-mocha`, or `tokyo-rain`) to render a **24-bit truecolor ANSI swatch card and simulated chat-bubble preview** right in your terminal (honors `NO_COLOR` and `--no-color`). |
| `node bin/cli.mjs import-theme <file> [--format auto\|vscode\|zed\|base16\|css-vars\|ghostty\|kitty\|alacritty] [--theme-index <n>] [--name <title>] [--out <file>] [--force] [--json]` | Converts any of **7 external formats** (VS Code/Cursor JSONC, Zed v0.2.0, Base16/Base24 YAML/JSON, CSS `:root` / Tailwind v4 `@theme`, Ghostty, Kitty, Alacritty TOML) into a schema-linked, automatically WCAG AA+ upgraded `ThemeRecipe v2` (186/186 terminal round-trip symmetry verified). |
| `node bin/cli.mjs generate-theme [--seed] <#hex> [--harmony analogous\|complementary\|triadic\|split-complementary\|monochrome\|tetradic] [--vibe midnight\|glass\|nordic\|pastel\|editorial\|cyber] [--mode dark\|light] [--contrast AA\|AAA] [--name <title>] [--slug <slug>] [--out <file.json>] [--export-all <out-dir>] [--preview] [--no-color] [--json]` | Synthesizes a strict-valid dual-mode recipe from one seed HEX via the **OKLCH color-harmony engine** (`agent-bubbles/harmony`): 6 harmony rules × 6 aesthetic vibes with **WCAG 2.1 AA (4.5:1) or AAA (7.0:1)** guaranteed in both dark and light. `--preview` prints a dual-mode truecolor ANSI preview (honors `NO_COLOR`), `--out` writes the recipe, and `--export-all <dir>` writes all 12 native formats + `INDEX.txt`. |
| `node bin/cli.mjs diff <a.json\|preset\|theme> <b.json\|preset\|theme> [--markdown] [--json] [--exit-code]` | Compares any two recipe files, built-in presets, or catalog themes layer-by-layer; supports Markdown, structured JSON, and `--exit-code` (exits `1` when different) for CI gates. |
| `node bin/cli.mjs validate <file> [--strict] [--json]` | Validates a recipe JSON against `ThemeRecipe v2` constraints and runs a WCAG contrast check. |
| `node bin/cli.mjs validate --all [--strict] [--dir <dir>] [--json]` | Batch-validates every `*.json` recipe in `examples/recipes/` (or `--dir`). Wired into CI as `npm run validate:recipes`. |
| `node bin/cli.mjs audit <file> [--mode dark\|light\|both] [--min-ratio 4.5] [--fix] [--out <file>] [--json]` | Runs a WCAG 2.1 contrast audit; `--fix` computes accessible accent/opacity adjustments without mutating the input file (write safely with `--out`). |
| `node bin/cli.mjs init-theme <id> [--from <preset>] [--name <title>] [--author <name>] [--out <path>] [--force] [--json]` | Scaffolds a `$schema`-linked community recipe JSON ready to pass `validate --strict` and `audit`. |
| `node bin/cli.mjs export-css [--preset <id>] [--recipe <file>] [--mode dark\|light] [--target <host>] [--mascot builtin-svg] [--lean] [--out <file>]` | Emits standalone compiled CSS to stdout or safely to `--out` (refusing symlinks and app-bundle paths). Pass `--mascot builtin-svg --lean` for pure-SVG zero-WebP output. |
| `node bin/cli.mjs export-native [<preset-or-recipe>] [--format\|--target codex\|opencode\|vscode\|zed\|css-vars\|tailwind\|base16\|ghostty\|alacritty\|wezterm\|kitty\|warp] [--all <out-dir>] [--mode dark\|light] [--preset <id>] [--recipe <file>] [--name <title>] [--slug <slug>] [--out <file>] [--json]` | Exports WCAG-checked static colors and design tokens across all **12 developer & terminal formats** (VS Code/Cursor/Windsurf, Zed v0.2.0, Tailwind CSS v4 `@theme`, CSS Variables, Ghostty, Alacritty v0.13+, WezTerm, Kitty, Warp, Base16 YAML, Codex Desktop, OpenCode V2); pass **`--all <out-dir>`** to batch-write all 12 format files plus an `INDEX.txt` install guide (see [native theme guide](native-themes.md)). |
| `node bin/cli.mjs export-bundle / import-bundle` | Exports or verifies and imports SHA-256 portable multi-host desktop configuration bundles with `--dry-run` diffs and automatic backups. |
| `node bin/cli.mjs autostart-status [--target <host>] [--user-dir <dir>] [--json]` | Performs a read-only cross-platform autostart service and saved-recipe health inspection. |
| `node bin/cli.mjs bench [--iterations <n>] [--json]` | Runs the zero-dependency performance & bundle benchmark suite from a source checkout (equivalent to `npm run bench` / `node scripts/benchmark.mjs`; see [benchmarks](benchmarks.md)). |

**Cross-platform usage.** Besides cloning, run any command directly with `npx agent-bubbles <command>` or via the Nix Flake (note that [`packaging/`](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/README.md) holds unreleased maintainer templates for Homebrew and Scoop — no public Homebrew tap or Scoop bucket is published yet):

```sh
npx agent-bubbles preview                                   # launch Local Studio anywhere
npx agent-bubbles apply night-sakura-velvet --dry-run       # preview desktop atmospheric theme (zero disk writes)
npx agent-bubbles apply harness-focus --target codex --dry-run # preview calm Harness Focus HUD
npx agent-bubbles doctor                                    # read-only desktop diagnostics
npx agent-bubbles sync catppuccin-mocha                     # bonus: editor/terminal color sync preview (dry-run)
nix run github:Fly-Pluche/agent-bubbles -- doctor           # Nix Flake (NixOS / nix-darwin / Linux / macOS)
```

### 4. Online or First Use

Online Studio and standalone Try pages generate commands without contacting your desktop. Select your target app, OS, and connection method in the setup dialog (requires Git and Node.js 22.13+).

1. Clone the repository once, or open a terminal in an existing checkout.
2. Download `recipe.json` and place it beside `package.json`. Keep private images or model rules local.
3. Choose **Already debugging** for an open debug session; otherwise save your work, quit the app completely, and choose **Launch or reuse**. Launching Codex or DSH on Windows or Linux requires `--app-path` with the executable's absolute path (use PowerShell on Windows).
4. Review updated, skipped, and failed window counts. If 0 windows updated, confirm your target app, port, open chat window, and any existing theme integration. Run the removal command separately to undo.

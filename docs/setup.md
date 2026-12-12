# 在电脑上试用与 CLI 工具 / Try on Desktop & CLI Tools

[English](#english)

## 中文指南

### 1. 本地 Studio（图形化桌面设置）

从项目根目录执行 `npm run preview`（默认 `127.0.0.1:4173`，加 `-- --port 0` 自动选空闲端口），打开终端给出的本机地址，选择或导入配方。在「用在电脑上」设置对话框中可以看到本机自动检测到的桌面客户端（Antigravity、Codex Desktop、DSH Harness）并选择目标应用，打开该客户端的聊天窗口。调试已开启时点**临时应用**；端口默认自动查找，填写端口则只连接指定端口，成功后会保留该端口便于原路还原。

对话框内还提供**立即备份**与**恢复最近备份**按钮（仅本地 Studio 可见，在线版不显示）。点击即可对本地用户配置目录（`~/.gemini/antigravity/codex-theme/user/`）创建带 SHA-256 校验的快照，或将最近一次快照原子恢复回原目录并带回滚保护。

如果应用还没打开，macOS 下的三个客户端及 Windows 下的 Antigravity 可点**启动并临时应用**。此操作使用本机默认安装路径启动客户端并启用本机回环调试，或复用已有的调试窗口，不会强制关闭正在运行的进程。打开聊天窗口后核对回执。其余平台、非默认安装路径或未启用调试的已运行应用，请按下方说明手动操作。

点击**移除临时主题**只清理匹配窗口内的临时效果，不删除已保存配方、其他插件或登录服务。已有 `watch` 进程可能再次应用主题，需先停止它。关闭调试端口需要完全退出客户端，再按平时的方式打开。

### 2. 桌面引导、备份与诊断 CLI

- **快速安装引导**：`node bin/cli.mjs setup --backup` 自动检测本机已安装客户端，先创建 SHA-256 备份快照，再写入或连接主题；支持 `--target`、`--preset`、`--recipe`、`--app-path`、`--dry-run` 与 `--json`。
- **独立备份与恢复**：`node bin/cli.mjs backup` 创建快照；`node bin/cli.mjs restore` 默认恢复最新快照（支持 `--from <目录>`、`--dry-run` 与 `--json`）。
- **状态诊断**：`node bin/cli.mjs doctor [--target <host>] [--json]` 检查 Node 版本、本地客户端安装路径检测结果、已保存配方与 CDP 连接状态。
- **`launch` 与 `watch` 增强诊断**：
  - `node bin/cli.mjs launch --target <host>`：启动前即校验 `--app-path` 与 `--wait`（500–120000 ms），区分 Antigravity 与 Antigravity Insiders 进程，并在子进程启动失败（如 `ENOENT` / `EACCES`）时立即报错，不再盲等超时。
  - `node bin/cli.mjs watch --target codex,dsh`：精准区分**「CDP 端口可达但尚无匹配的聊天窗口（`reachable-no-window`）」**与**「端口不可达（`unreachable`）」**——前者明确输出已跳过的非聊天目标数量且绝不盲目触发冷启动重启；后者按退避间隔重试并按需支持 Antigravity `--auto-relaunch` 与 `--defer-codex-theme`。

### 3. 主题作者、对比度审计与 CSS 导出 CLI

除桌面连接外，CLI 还内置面向主题作者与 CI 的零依赖工具集：

| 命令 | 作用与常用参数 |
| --- | --- |
| `node bin/cli.mjs themes [--json]` | 列出全部 7 套内置预设与 19 套示例配方，并实时展示每套主题的色板、背景、打字特效与 WCAG 对比度评级。 |
| `node bin/cli.mjs validate <file> [--strict] [--json]` | 按 `ThemeRecipe v2` 规则与 JSON Schema 校验单个配方文件，同时附带 WCAG 对比度检查。 |
| `node bin/cli.mjs validate --all [--strict] [--dir <dir>] [--json]` | 批量校验 `examples/recipes/`（或 `--dir` 指定目录）下的全部 `*.json` 配方（CI 通过 `npm run validate:recipes` 运行此门禁）。 |
| `node bin/cli.mjs audit <file> [--mode dark\|light\|both] [--min-ratio 4.5] [--fix] [--out <file>] [--json]` | 运行 WCAG 2.1 对比度审计；加 `--fix` 会自动计算满足目标对比度的强调色/不透明度修复方案（不修改原文件；配合 `--out` 原子写入新文件）。 |
| `node bin/cli.mjs init-theme <id> [--from <preset>] [--name <title>] [--author <name>] [--out <path>] [--force] [--json]` | 生成带相对 `$schema` 关联、合法 `meta` 元数据的新社区主题 JSON 脚手架，开箱即通过 `validate --strict` 与 `audit`。 |
| `node bin/cli.mjs export-css [--preset <id>] [--recipe <file>] [--mode dark\|light] [--target <host>] [--mascot builtin-svg] [--lean] [--out <file>]` | 输出独立编译 CSS 到标准输出或安全写入 `--out`（阻止符号链接与应用包内部写入）。加上 `--mascot builtin-svg --lean` 可确保产物完全不含 WebP 资源与 WebP 专用 CSS 块。 |

### 4. 从网页或首次使用

在线页面和独立试玩页不会连接你的桌面。在桌面设置对话框里选择目标应用、系统和连接方式。使用 Git 和 Node.js 22.13 或更新版本，无需安装 npm 包。

1. 首次获取项目时，复制并执行对话框中的 Git 克隆命令，或进入已有仓库根目录。
2. 下载当前的 `recipe.json` 放到项目根目录（与 `package.json` 同级）。配方可能包含私有图片与模型规则，保留在本地即可。
3. 已启用本机调试时选「已开启调试」；否则先保存工作并完全退出客户端，再选「启动或复用」。Windows 和 Linux 上启动 Codex 或 DSH 需填实际可执行文件绝对路径（Windows 命令在 PowerShell 中执行）。
4. 若返回 0 个更新窗口，请核对目标应用、调试端口、已打开聊天页及是否已有其他主题集成接管窗口。需要还原时单独执行移除命令。

---

## English

### 1. Local Studio (Guided Desktop Setup)

Run `npm run preview` from the repository root (defaults to `127.0.0.1:4173`; pass `-- --port 0` for a free port), open the loopback URL printed in your terminal, and pick or import a recipe. Open **Use on desktop** to see desktop apps detected on your machine (Antigravity, Codex Desktop, DSH Harness) and pick your target. With an open chat and local debugging enabled, select **Apply temporarily**. Leave the port blank for auto-discovery, or enter an explicit port; the successful port is kept for clean removal.

Local Studio's setup dialog also provides **Create backup** and **Restore latest** buttons (never displayed in Online Studio). They snapshot `~/.gemini/antigravity/codex-theme/user/` with SHA-256 verification and restore the latest snapshot atomically with rollback protection.

For a closed app, select **Launch & apply** on macOS for any of the three apps, or on Windows for Antigravity. This launches the default installation with local debugging enabled—or reuses an existing debug window—without closing running processes. Use the manual steps below for other platforms, custom app paths, or apps already running without debugging.

**Remove temporary theme** cleans only matching temporary windows and leaves saved recipes, other plugins, and login services intact. Stop any running `watch` process first. Quit and reopen the app normally to close the debugging port.

### 2. Onboarding, Backup & Hardened Diagnostics CLI

- **Guided onboarding**: `node bin/cli.mjs setup --backup` auto-detects installed desktop clients, creates a SHA-256 verified backup snapshot, and applies or launches your theme (supports `--target`, `--preset`, `--recipe`, `--app-path`, `--dry-run`, and `--json`).
- **Backup & restore**: `node bin/cli.mjs backup` writes a verified snapshot; `node bin/cli.mjs restore` restores the latest snapshot (or pass `--from <dir>`, `--dry-run`, and `--json`).
- **Diagnostics**: `node bin/cli.mjs doctor [--target <host>] [--json]` checks Node.js, installed desktop app paths, saved recipes, and CDP endpoints.
- **Hardened `launch` & `watch` diagnostics**:
  - `node bin/cli.mjs launch --target <host>`: validates `--app-path` and `--wait` (`500..120000` ms) upfront, distinguishes Antigravity vs. Antigravity Insiders processes, and surfaces spawn errors (`ENOENT`/`EACCES`) immediately instead of polling until timeout.
  - `node bin/cli.mjs watch --target codex,dsh`: distinguishes **`reachable-no-window`** (CDP reachable on port, 0 matching chat targets—emits skipped-target diagnostics and skips blind cold-start relaunches) from **`unreachable`** (endpoint down, exponential backoff + optional Antigravity `--auto-relaunch` / `--defer-codex-theme`).

### 3. Theme Authoring, Validation, Contrast Audit & CSS Export CLI

Alongside desktop commands, the CLI ships zero-dependency tools for theme authors and CI pipelines:

| Command | Purpose & Flags |
| --- | --- |
| `node bin/cli.mjs themes [--json]` | Lists all 7 built-in presets and 19 example recipes with palette, ambient/backdrop, typing FX, and live WCAG contrast grades. |
| `node bin/cli.mjs validate <file> [--strict] [--json]` | Validates a recipe JSON against `ThemeRecipe v2` constraints and runs a WCAG contrast check. |
| `node bin/cli.mjs validate --all [--strict] [--dir <dir>] [--json]` | Batch-validates every `*.json` recipe in `examples/recipes/` (or `--dir`). Wired into CI as `npm run validate:recipes`. |
| `node bin/cli.mjs audit <file> [--mode dark\|light\|both] [--min-ratio 4.5] [--fix] [--out <file>] [--json]` | Runs a WCAG 2.1 contrast audit; `--fix` computes accessible accent/opacity adjustments without mutating the input file (write safely with `--out`). |
| `node bin/cli.mjs init-theme <id> [--from <preset>] [--name <title>] [--author <name>] [--out <path>] [--force] [--json]` | Scaffolds a `$schema`-linked community recipe JSON ready to pass `validate --strict` and `audit`. |
| `node bin/cli.mjs export-css [--preset <id>] [--recipe <file>] [--mode dark\|light] [--target <host>] [--mascot builtin-svg] [--lean] [--out <file>]` | Emits standalone compiled CSS to stdout or safely to `--out` (refusing symlinks and app-bundle paths). Pass `--mascot builtin-svg --lean` for pure-SVG zero-WebP output. |

### 4. Online or First Use

Online Studio and standalone Try pages generate commands without contacting your desktop. Select your target app, OS, and connection method in the setup dialog (requires Git and Node.js 22.13+).

1. Clone the repository once, or open a terminal in an existing checkout.
2. Download `recipe.json` and place it beside `package.json`. Keep private images or model rules local.
3. Choose **Already debugging** for an open debug session; otherwise save your work, quit the app completely, and choose **Launch or reuse**. Launching Codex or DSH on Windows or Linux requires `--app-path` with the executable's absolute path (use PowerShell on Windows).
4. Review updated, skipped, and failed window counts. If 0 windows updated, confirm your target app, port, open chat window, and any existing theme integration. Run the removal command separately to undo.

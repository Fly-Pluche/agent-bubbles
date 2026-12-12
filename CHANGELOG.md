# Changelog

## Unreleased / 待发布

- Added six scenes, three typing effects and two new comparison sets. 新增深空星舰、深海鲸落、东京雨夜、京都深秋、萤火森林和液态玻璃，支持气泡上浮、红叶回旋和棱镜碎光。
- Explore the [market](docs/market.md), bookmark themes locally and follow authors and remixes. 在主题市场收藏作品、查看作者和衍生关系，带着来源标识进入工作台编辑。
- Export landscape and portrait [theme cards](docs/share-cards.md) with built-in sample content. 本地导出横竖版 PNG，不截取真实对话。
- [Desktop setup](docs/setup.md) prepares launch and removal commands. Local Studio can apply and clear a temporary preview without saving. 本地工作台支持临时应用和移除，支持的默认安装路径还可按需启动客户端。

- Browse one library of 20 distinct themes in Studio and the previews with their original portraits, multi-turn examples and typing effects. Compare three simulated hosts side by side or remix any recipe in Studio. Local Studio copies a link other devices can open. Self-hosters can set `AGENT_BUBBLES_SHARE_BASE`.
- 试玩页和 Studio 合并为一个含 20 套主题的目录，保留原版人偶、多轮对话与输入演示，支持三端同步打字对比和编辑同款。本地分享链接默认指向在线工作台，自托管可指定分享根地址。
- Export experimental native colors for Codex Desktop and OpenCode from Studio or `export-native`. Full effects still require Agent Bubbles.
- Studio 和 `export-native` 提供实验性的 Codex Desktop 与 OpenCode 原生配色导出。完整动效仍需 Agent Bubbles。
- Submit a theme as a JSON recipe through a GitHub issue or pull request. 主题作者可通过 Issue 或 PR 提交 JSON 配方。
- Edit themes with per-host drafts, undo and redo. Share a recipe through Online Studio or keep its images in a JSON export. Zen mode hides dynamic effects while retaining static backgrounds.
- 工作台提供统一主题库、分客户端草稿、撤销与重做、在线分享和 JSON 导出。专注模式保留静态背景。
- Diagnose and launch desktop clients with `doctor` and `launch`. Restore themes after reload with `watch`, or opt into an Antigravity login service.
- 新增桌面诊断、启动与刷新后自动恢复，可选安装 Antigravity 登录服务。
- Build for generic web chat, Antigravity, Codex Desktop or DSH Harness Desktop. Desktop adapters share the role lifecycle and use each renderer’s own message, composer, model and status signals.
- Target an open desktop chat with `inject --target codex --port 9223` or `inject --target dsh --port 9224`. Studio provides launch and recipe commands. `clean-inject` reports which windows it cleaned.
- 新增 Codex Desktop 和 DSH Harness Desktop 适配，识别回复正文、输入框及审批交互。Studio 支持选择目标宿主，复制启动、注入命令。原有 Antigravity 持久安装与独立注入继续可用。

## 0.1.0 · ThemeRecipe v2

- Compose surfaces, backdrop particles, typing effects, ornaments, model mascots and host policies independently. Seven built-in presets and four importable examples share the same recipe format.
- Customize the composer corner radius, minimum height and focus glow in Studio, JSON or CLI. Resetting an override restores its fallback. Studio copies commands for the current mix and uses a recipe file for settings that need one.
- Studio serves a local preview without host setup. Persistent Apply and Restore require the Studio origin, a per-launch token and a JSON request. Apply validates installation before saving the matching recipe and reports host availability.
- Keep typing state in sync after edits, including capture-phase input in the Antigravity composer. Split-screen mode suppresses the body backdrop over the browser pane.
- Limit imported model-matching rules and report standalone injection and cleanup outcomes for individual Antigravity windows.
- Keep the legacy skin entry points, effect exports and CLI aliases. Built bundles include a license banner. The default `builtin-chibi` pack has a separate [artwork credit](assets/chibi/ATTRIBUTION.md).

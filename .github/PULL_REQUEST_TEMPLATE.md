## Summary / 变更说明

<!-- Briefly explain what this PR changes and why. 简要说明此 PR 的改动内容与原因。 -->

## Type of Change / 变更类型

- [ ] 🐛 Bug fix (non-breaking fix) / 问题修复
- [ ] ✨ Feature or visual module (surface, backdrop, typing FX, ornament, mascot) / 新功能或视觉模块
- [ ] 🎨 Community theme recipe (`examples/recipes/<slug>.json`) / 社区主题配方
- [ ] 🖥️ Desktop or web host adapter (`src/adapters/`, `extension/`) / 桌面端或网页端适配
- [ ] 📚 Documentation, DX, or community health / 文档或开发体验
- [ ] 🔧 CI, release, or refactoring / CI、发布或重构

## Related Issues / 关联 Issue

<!-- e.g. Closes #123 -->

## Checklist / 提交前检查

### Core Principles & Privacy / 架构与隐私检查

- [ ] **Zero runtime dependencies preserved**: No external packages added to `package.json`.
- [ ] **Browser-safe boundaries respected**: Modules under `src/core/` (browser runtime), `src/modules/`, and `playground/` contain no `node:*` imports.
- [ ] **Privacy & safety verified**: No real chat transcripts, private model names, personal local paths, secrets, or remote image URLs in public recipes.
- [ ] **Least-privilege maintained**: If touching `extension/`, `extension/manifest.json` keeps only `activeTab`, `scripting`, and `storage` (no `host_permissions` or `<all_urls>`).
- [ ] **Theme attribution (for theme PRs)**: Includes theme name, public credit, original remix ID (if adapted), and license.

### Local Verification / 本地验证

Run the applicable checks locally on Node.js `>= 22.13.0` before requesting review:

- [ ] `npm run check` (syntax check across all `.mjs` files)
- [ ] `npm test` (full test suite; set `CHROME_BINARY` if Chromium auto-detection misses)
- [ ] `node --test tests/gallery.test.mjs tests/share-and-online-studio.test.mjs` *(required for theme recipe PRs)*
- [ ] `npm run build:studio` *(if touching `playground/` or static site generation)*
- [ ] `npm run build:extension` and `npm run package:extension` *(if touching `extension/` or browser adapters)*
- [ ] `npm pack --dry-run` *(if adding or moving published files)*

## Verification Output & Screenshots / 验证结果与截图

<!-- Paste key test command output and, for visual/UI/theme changes, attach dark & light screenshots or before/after previews using sample chats only. -->

# 桌面端兼容性检查清单 / Desktop Compatibility Checklist

## 中文

### 自动检查说明

[`tests/desktop-compatibility.test.mjs`](../tests/desktop-compatibility.test.mjs) 在隔离的临时无头浏览器里打开三个**模拟聊天窗口**（`antigravity`、`codex`、`dsh`，位于 [`tests/fixtures/`](../tests/fixtures/)，DSH 按 0.15 无旧类名布局编写），对 6 款新主题（`starship`、`whale-fall`、`tokyo-rain`、`kyoto-autumn`、`firefly-forest`、`liquid-glass`）验证挂载、切主题、明暗跟随、作用范围切换、流式/替换消息、卸载清干净且不改正文与输入草稿。

```bash
node --test tests/desktop-compatibility*.test.mjs
# 未自动找到浏览器时可指定：CHROME_BINARY=/path/to/chromium node --test tests/desktop-compatibility*.test.mjs
```

自动检查使用模拟窗口。另在 macOS 的 DSH Desktop 0.15.0 上，临时应用过星夜、深海和东京雨夜三套配方，查看了长回复、代码块与输入框，试填并清空中英文草稿，最后移除主题并确认原生界面恢复。测试未发送消息，也未覆盖所有输入法、客户端版本或插件组合。

### 实机手动抽检（仅用隔离测试配置）

> 建议使用独立的测试配置目录，选择**临时应用 / 临时移除**（`inject` / `clean-inject` 或本地 Studio 临时按钮）；不要运行 `install-codex-theme` 或 `install-autostart`，先停掉 `watch`，不修改应用本体与日常数据。

- [ ] 用独立测试配置和回环调试端口打开目标客户端，确认日常会话与设置未受影响。
- [ ] 轮流临时应用 6 款新主题，看气泡与输入框对比度、背景位置正常，每轮回复最多只有 1 个角色徽章。
- [ ] 切换客户端浅/深色及 `bubbles+composer` / `bubbles-only` / `composer-only`，确认装饰按范围出现和撤回。
- [ ] 在输入框打字（含中文 IME 选词）、粘贴、撤销和发送，确认特效正常且草稿与快捷键未被改动。
- [ ] 观察一次流式回复、上下滚动和审批/提问弹窗，确认没有重复徽章，弹窗按钮不被遮挡。
- [ ] 执行临时移除（`clean-inject` 或「移除临时主题」），确认界面恢复原样且无残留样式/节点，最后退出测试窗口。

---

## English

### Automated Checks

[`tests/desktop-compatibility.test.mjs`](../tests/desktop-compatibility.test.mjs) opens three **simulated chat windows** (`antigravity`, `codex`, `dsh` in [`tests/fixtures/`](../tests/fixtures/), with DSH modeled on 0.15 classless `.hWmORq_body > [data-text-interaction-source]`) in isolated temporary headless browser profiles. It verifies all 6 new themes (`starship`, `whale-fall`, `tokyo-rain`, `kyoto-autumn`, `firefly-forest`, `liquid-glass`) for initial mount, recipe switching, host light/dark mode, scope toggles, streaming and replaced replies, clean detach with zero leftovers, and untouched message/input text.

```bash
node --test tests/desktop-compatibility*.test.mjs
# Override browser on CI if needed: CHROME_BINARY=/path/to/chromium node --test tests/desktop-compatibility*.test.mjs
```

Automated checks use simulated windows. A separate manual check on DSH Desktop 0.15.0 for macOS applied starlight, ocean and Tokyo rain recipes to a chat. We inspected a long reply, code and the composer, entered and cleared a bilingual draft, then removed the theme and verified the native layout returned. This check did not send messages or cover every input method, client version or plugin combination.

### Quick Manual Checklist (Isolated Non-Production Profile)

> Use a separate test profile and **temporary injection** (`inject` / `clean-inject` or Studio "Apply temporarily" / "Remove temporary theme"). Do not run `install-codex-theme` or `install-autostart`, stop any `watch` process first, and keep daily data untouched.

- [ ] Launch one target app with an isolated profile and loopback debug port; verify personal data stays untouched.
- [ ] Temporarily apply all 6 new themes; check readability, backdrop placement, and at most one mascot badge per turn.
- [ ] Toggle host light/dark mode and `bubbles+composer` / `bubbles-only` / `composer-only`; confirm clean apply and removal.
- [ ] Type plain text and IME input, paste, undo, and send; confirm typing FX works without altering text or shortcuts.
- [ ] Check a streaming reply, scrolling, and an approval/question prompt; confirm zero duplicate badges and unobstructed buttons.
- [ ] Run temporary cleanup (`clean-inject` or "Remove temporary theme"), confirm native UI returns with zero leftovers, then quit cleanly.

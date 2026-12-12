# 浏览器扩展（Chrome / Edge MV3） / Browser Extension (Chrome / Edge MV3)

[English](#english)

## 中文指南

Agent Bubbles 提供一个**零依赖、纯本地运行**的 Manifest V3 未打包浏览器扩展，用于在支持的网页版 AI 聊天页面上按需切换 20 套内置主题，或导入本地 Studio `recipe.json` 配方。

### 1. 构建扩展

需要 Node.js 22.13 或更高版本（无需 `npm install`）：

```bash
npm run build:extension
```

构建产物会生成在项目根目录的 `dist-extension/` 中，包含完整的 `manifest.json`、弹窗界面、运行时脚本、样式表、20 套主题目录、图标以及 `LICENSE` / `ATTRIBUTION.md`。

### 2. 加载未打包扩展（Chrome / Edge）

1. 打开 `chrome://extensions`（Chrome）或 `edge://extensions`（Edge）。
2. 开启右上角的**开发者模式（Developer mode）**。
3. 点击**加载已解压的扩展程序（Load unpacked）**，选择 `dist-extension/` 目录。
4. 可在浏览器工具栏中将 **Agent Bubbles** 固定，方便一键打开弹窗。

### 3. 使用方法

1. 打开受支持的网页对话：
   - `https://chatgpt.com`
   - `https://gemini.google.com`
2. 点击工具栏中的 **Agent Bubbles** 图标。
3. 在弹窗中切换中/英文界面、浏览全部 20 套主题的本地场景插画、角色伙伴与配色预览，或点击 **导入 recipe.json** 载入你在本地 Studio 导出的配方文件。
4. 点击**应用到当前页**生效；切换主题后点击**重新应用**会无重复样式、无重复监听器地平滑替换；点击**移除**可彻底恢复当前标签页默认外观。

### 4. 权限与隐私说明

- 仅声明 `activeTab`、`scripting`、`storage` 三项最小权限：
  - **无** `host_permissions`、**无** `<all_urls>`、**无**后台 Service Worker、**无**内容脚本自动注入。
  - **无**遥测、**无**远程脚本、**无**远程字体或网络请求（弹窗 CSP 强制 `connect-src 'none'`）。
- 仅在用户主动点击弹窗中的**应用**按钮时，才会向当前活动标签页的顶层隔离世界（top-frame `ISOLATED` world）注入本地 CSS 与运行时。
- 本地存储（`chrome.storage.local`）仅保存你选中的语言、主题 ID、本地导入配方以及用于检测页面刷新的最小标签页状态，不保存或上传聊天内容。扩展会在当前页面检查对话结构和文本长度，用来识别需要装饰的气泡。
- 导入 `recipe.json` 时会执行严格校验（512 KiB 大小上限、JSON 嵌套深度、禁止原型污染键、严格 Schema 校验），并**拒绝任何远程或外部图片链接**（仅允许本地内联的 PNG/WebP/GIF/JPEG/AVIF Base64 `data:image/` 数据）。

### 5. 已知限制与测试说明

- **刷新页面会重置主题**：由于扩展不申请全站主机权限、也不启用后台常驻脚本，刷新页面或发生整页跳转后浏览器会清除已注入的样式与运行时。再次打开弹窗时会提示「页面已刷新，主题已重置」，点击**应用到当前页**即可恢复。
- **非对话页与空白状态**：即使位于 `chatgpt.com` 或 `gemini.google.com`，如果当前页面尚未加载出可见的对话区域或输入框（如登录页、设置页），运行时会主动拒绝挂载并自动清理临时样式，弹窗会提示打开对话后重试。
- **站点 DOM 变更**：ChatGPT 与 Gemini 的前端结构可能随官方更新而变化；如某次更新后未检测到对话区域，请优先确认是否打开了实际对话，或升级到最新构建。
- **测试建议**：自动化构建与控制器测试可在本地直接运行 `node --test tests/extension*.test.mjs`；实机验证建议在独立的临时浏览器配置（Profile）中加载 `dist-extension/`，避免影响日常使用的浏览器环境。

---

## English

Agent Bubbles ships a **zero-dependency, local-only** Manifest V3 unpacked browser extension for applying all 20 built-in themes—or a local Studio `recipe.json`—on demand to supported web AI chat tabs.

### 1. Build the Extension

Requires Node.js 22.13+ (no `npm install` needed):

```bash
npm run build:extension
```

This generates a self-contained unpacked package in `dist-extension/` including `manifest.json`, popup UI, bundled runtime, compiled local CSS, the generated 20-theme catalog, icons, `LICENSE`, and `ATTRIBUTION.md`.

### 2. Load Unpacked (Chrome / Edge)

1. Navigate to `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `dist-extension/` directory.
4. Optionally pin **Agent Bubbles** to your toolbar for quick access.

### 3. Usage

1. Open a conversation on one of the exact supported HTTPS origins:
   - `https://chatgpt.com`
   - `https://gemini.google.com`
2. Click the **Agent Bubbles** toolbar icon.
3. Switch between Chinese and English, preview all 20 themes with their project-local scene artwork, companion portraits, and real color palettes, or click **Import recipe.json** to load a local Studio recipe.
4. Click **Apply to Tab** to theme the active tab. Reapplying swaps cleanly without duplicate CSS or observers; click **Remove** to restore the page to its default appearance.

### 4. Permissions & Privacy

- Declares only `activeTab`, `scripting`, and `storage`:
  - **No** `host_permissions`, **no** `<all_urls>`, **no** background service worker, **no** automatic `content_scripts`.
  - **No** telemetry, **no** remote scripts, **no** remote fonts or network calls (popup CSP enforces `connect-src 'none'`).
- Injection runs strictly on explicit user click inside the active tab's top-frame `ISOLATED` world.
- `chrome.storage.local` stores only UI language, selected theme ID, your local imported recipe, and minimal tab reset metadata. The adapter checks message structure and text length on the page to identify bubbles. It does not store or upload your messages.
- Local `recipe.json` imports are strictly validated (512 KiB size limit, nesting depth limit, prototype-pollution guard, strict schema normalization) and **reject remote or external image URLs** (only inline raster Base64 `data:image/` URLs are accepted).

### 5. Limitations & Testing Notes

- **Page refresh resets the theme**: Because the extension intentionally avoids broad host permissions and background scripts, reloading the tab or performing a full navigation clears injected CSS and runtime state. Reopening the popup detects the reset and prompts you to click **Apply to Tab** again.
- **Empty or non-chat views**: On `chatgpt.com` or `gemini.google.com` pages without a visible chat or composer (such as sign-in or settings screens), the runtime declines to attach, cleans up any temporary CSS, and shows an actionable status notice.
- **Upstream DOM changes**: Web chat layouts can change over time. If a tab reports no visible chat on an active conversation, check for an updated build.
- **Testing**: Run automated build, manifest, isolation, import, and controller tests offline via `node --test tests/extension*.test.mjs`. For real-browser verification, load `dist-extension/` inside an isolated browser profile rather than a daily profile.

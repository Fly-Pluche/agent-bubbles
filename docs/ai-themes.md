# AI 主题设计 / AI Theme Designer

在 Studio 顶部点击 **「AI 设计主题 / AI theme」**，用自然语言描述想要的聊天气泡观感（例如「安静的深海，薄玻璃，打字冒气泡」或 `"quiet reading, no motion"`），预览 AI 建议的配色和特效，再决定是否应用。

Studio 在浏览器内准备提示词，无需 API 密钥。你可以把它复制给常用的 AI，也可以在支持的浏览器上使用本机模型。

## 1. 通用外部 AI 路径（推荐，跨浏览器可用）

1. 在对话框中写下简短的视觉描述，点击 **「复制 AI 提示词」**（如无法访问剪贴板，可展开底部折叠区手动复制）。
2. 将提示词发送给你正在使用的任意 AI（如 Gemini、AGY、Claude、ChatGPT 等）。
3. 把 AI 返回的小段纯 JSON（或单个 ```` ```json ```` 代码块）粘贴回 Studio，点击 **「解析并预览」**。
4. 在预览卡片中检查名称、说明、迷你气泡效果与逐项改动列表，确认后点击 **「应用到 Studio」**。

## 2. 浏览器本地 AI（可选）

- Studio 会以只读方式调用标准 `window.LanguageModel.availability()`。
- **仅当状态严格为 `available`**（模型已在本机就绪）时，才显示 **「用浏览器本地 AI 生成」** 按钮，通过 `create()` → `prompt()` → `destroy()` 在本地运行，不触发任何网络请求，也不会在 `downloadable` / `downloading` 状态下自动下载模型。
- 如果当前浏览器不支持或模型未就绪，会自动回退并提示使用第 1 条外部 AI 复制/粘贴路径。
- 本地 AI 返回结果同样经过相同的严格校验，并先展示预览，绝不自动覆盖当前主题。

## 隐私、安全与撤销保障

- **最小提示词边界**：提示词只包含你输入的视觉描述和注册表中的合法主题选项，**绝不附带**聊天记录、当前配方、自定义壁纸、自定义头像、模型匹配规则或本地文件路径。
- **严格白名单校验**：仅允许纯 JSON 或单个 ```` ```json ```` 代码块，限制字符/字节大小与嵌套深度；按现有注册表与配方 Schema 校验所有枚举和数值范围；拦截原型污染键（`__proto__`、`constructor`、`prototype`）、未知键、嵌套配方、外部图片/URL、`data:` URI、文件路径、任意 CSS 与脚本标签。
- **保留个人定制**：应用 AI 方案时会自动保留你原有的自定义壁纸、自定义头像、模型匹配规则、`assetPack`、`persona`、`status` 与宿主安全策略。
- **可逆应用**：取消关闭不会修改配方；应用后可直接点击提示栏的 **「撤销刚应用的 AI 主题」**、Studio 顶部撤销按钮（`↶`）或 `Ctrl/Cmd+Z` 完整还原。应用后的配方可直接用于导出 `recipe.json`、导出配色、生成分享链接或主题展示卡。

---

Select **AI theme** in Studio to describe a look in plain language (for example, `"quiet reading, no motion"` or `"安静的深海，薄玻璃，打字冒气泡"`), review the suggested colors and effects, and apply the changes when ready.

Studio builds the prompt in your browser without an API key. Choose an external AI tool or an available on-device model.

## 1. External AI copy & paste (Primary, portable)

1. Enter a short plain-language look description and select **Copy AI prompt** (or expand the prompt inspector to copy manually when clipboard access is restricted).
2. Send that prompt to any AI you already use (Gemini, AGY, Claude, ChatGPT, etc.).
3. Paste the returned small JSON object (or single ```` ```json ```` fenced block) back into Studio and select **Preview theme**.
4. Review the preview card and field-by-field diff, then select **Apply to Studio**.

## 2. Optional on-device browser AI (`window.LanguageModel`)

- Studio checks `window.LanguageModel.availability()` without calling `create()`.
- **Generate with browser AI** is enabled **only** when `availability()` returns `"available"`. It never triggers automatic model downloads when `"downloadable"` or `"downloading"`, runs locally via `create()` / `prompt()` / `destroy()`, and cleans up sessions on completion, error, cancellation, or dialog close.
- When on-device AI is unavailable, Studio falls back cleanly to the primary copy/paste path.
- On-device outputs go through the exact same strict parser and preview step before you choose **Apply to Studio**.

## Privacy, validation & reversibility

- **Minimal prompt scope:** The prompt contains only your plain-language description and allowlisted schema options from the built-in registry—never your conversation text, current recipe, wallpapers, custom avatars, model routing rules, or local paths.
- **Strict allowlist validation:** Accepts only raw JSON or one ```` ```json ```` block within tight size and nesting limits. Rejects prototype keys (`__proto__`, `constructor`, `prototype`), unknown keys, external assets/URLs, `data:` URIs, filesystem paths, arbitrary CSS, HTML/scripts, out-of-range numbers, and invalid choices.
- **Preserves personal customizations:** Applying an AI patch keeps your existing custom wallpaper, custom avatars, custom model rules, `assetPack`, `persona`, `status`, and host restraint preferences intact.
- **Explicit and reversible:** Closing or cancelling changes nothing. Applying commits through Studio’s undo history (`↶`, `Ctrl/Cmd+Z`, or the inline **Undo AI theme** button) and works seamlessly with `recipe.json` export, color export, share links, and theme cards.

# 主题展示卡 / Theme Share Cards

在主题试玩页面或 Studio 打开「生成展示卡」。可在 **5 种画幅**（`1.91:1` 1200×630、`16:9` 1200×675、`4:3` 1200×900、`1:1` 1080×1080、`4:5` 1080×1350）以及 **深浅双拼海报（Dual Dark + Light Split）** 间切换，底部附带实时色板、WCAG 对比度徽章与安全预览命令条（`$ npx agent-bubbles apply <slug> --dry-run`，自定义配方回退为 `$ npx agent-bubbles preview`）。确认预览后可一键 **「复制图片（Copy PNG）」**、**「下载 PNG」** 或 **「复制 Markdown」**；想让别人直接试玩同款，可另外点击 **「复制同款链接」**。

- **图片**完全在浏览器本地绘制，使用内置示例对话、配方中的材质色，并随配方绘制默认 Q 版同人角色（`builtin-chibi`，出处见 [ATTRIBUTION.md](../assets/chibi/ATTRIBUTION.md)）或纯 MIT 原创矢量角色（`builtin-svg` / 极简无角色模式）。卡片会将动态效果定格，布局经过重新排版；实际输入、自定义头像、壁纸、模型匹配规则和本地路径绝不会放进图片。
- **链接**与图片分开。目录主题指向它的固定试玩页，自定义配方指向 Studio 的无状态 `#r=` 分享协议，自动省略壁纸和自定义头像，但可能包含模型名称和匹配规则，请在分享前核对。要保留完整图片设置，请另存配方 JSON。
- **发布**完全由你决定。生成卡片、下载与复制链接都不会向外部发送数据或自动发帖；内置 Q 版同人角色的出处署名与纯 MIT 矢量选项说明见 [ATTRIBUTION.md](../assets/chibi/ATTRIBUTION.md)。

---

In any theme Try page or Studio, select **Create card**. Switch across **5 aspect ratios** (`1.91:1` 1200×630, `16:9` 1200×675, `4:3` 1200×900, `1:1` 1080×1080, `4:5` 1080×1350) or **Dual Dark + Light Split Poster** mode, complete with live palette swatches, WCAG contrast badges, and a monospace CLI footer (`$ npx agent-bubbles apply <slug> --dry-run`, falling back to `$ npx agent-bubbles preview` for unsaved custom mixes). Review the preview, then **Copy PNG**, **Download PNG**, or **Copy Markdown**; select **Copy theme link** separately to share a live interactive link.

- **Image.** Rendered 100% locally in your browser from sample messages, recipe surface tokens, and the recipe's active companion pack — either the default credited Q-version chibi portraits (`builtin-chibi`, credited in [ATTRIBUTION.md](../assets/chibi/ATTRIBUTION.md)) or pure-MIT original vector portraits (`builtin-svg`, or mascot off). Motion effects are captured cleanly as a still illustration; typed text, private images, model rules, and local paths are never included.
- **Link.** Catalog themes link to their canonical Try page; custom mixes link to Studio via the stateless `#r=` share protocol (stripping wallpapers and custom avatars automatically, while preserving any custom model names or matching rules — review before sharing). Export the recipe JSON separately to keep local image assets.
- **Publishing.** Nothing is uploaded or posted automatically. Credits for the default `builtin-chibi` portraits and pure-MIT `builtin-svg` details live in [ATTRIBUTION.md](../assets/chibi/ATTRIBUTION.md).

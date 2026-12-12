# 主题市场 / Theme market

[浏览主题市场 / Open the market](https://fly-pluche.github.io/agent-bubbles/market/) · [投稿说明 / Contribute](../CONTRIBUTING.md)

## 选择和改编主题

- 可以用中英文主题名称、作者、模型或风格搜索。明暗筛选匹配作者设置的预览模式。页面明暗按钮只切换网站外观，不会改动配方。
- 「编辑推荐」沿用维护者的目录顺序，「最新收录」根据首次收录日期排序。页面没有虚构的点赞量或下载排名。
- 点主题进入试玩，点「改同款」把完整配方和原作标识带入 Studio。点署名进入作者页，页面顶部会展示真实作者名、GitHub 链接、收录数量，并提供「分享作者合集」与「浏览衍生」入口。点「改编自」返回原作，点「衍生」查看基于该主题的其他作品。
- 书签只保存在当前浏览器的本地存储，更换浏览器、切换域名或清除站点数据后不会同步。浏览器拒绝写入时仍可在当前页面临时收藏。
- 点「分享合集」可将当前已收藏的主题生成明确可预览的公开列表链接（`?list=slug1,slug2`）。弹窗会明确列出将包含哪些主题；链接只含经过校验与去重的公开主题编号、不含任何私人数据，且始终生成公开规范地址（不含 `localhost`）。接收方打开后可试玩、改同款、单独收藏或返回全部主题，原有本地收藏不会被同步、修改或自动合并。剪贴板不可用时可直接手动选中复制。
- 「投稿主题」打开流程说明。打开 GitHub 表单不会自动发布，也不会自动上传配方。请先移除隐私内容，再手动提交。

## Choose and remix

Search by either language, author credit, model or style. The light and dark filter uses each theme’s default preview mode. Changing the site appearance keeps these previews intact. Recommended follows the maintained catalog order. Newest sorts by date added.

Click a theme to try it, or select **Remix** to load its recipe and source ID in Studio. Click an author credit to open their profile strip with their public name, GitHub link, authored count, a button to copy the author link, and a **Browse remixes** link. Follow the original and remix links to explore related designs.

Bookmarks stay in this browser and origin. If storage is blocked, they last for the open page only. Select **Share collection** to create an explicit, previewable list link (`?list=slug1,slug2`) for your saved themes. The dialog shows an empty state when nothing is saved, lists every theme included in the link, uses the canonical public URL (never `localhost`), and provides a manual copy fallback if clipboard access is blocked. Links only carry validated, deduplicated public catalog slugs—never private data. Opening a shared list never syncs, modifies, or merges the recipient’s own bookmarks; they can try, remix, bookmark themes individually, or return to all themes. **Submit a theme** explains how to open the public GitHub form. You choose what to paste and whether to publish.

## 维护与收录 / Maintainer review

1. 在 Studio 中重新导入配方，检查来源、公开署名和许可。移除个人信息、私有模型名称和未核验的图片。Import the recipe, verify public attribution and permissions, and check for private data.
2. 新增示例 JSON 后运行下方检查。Add the JSON under `examples/recipes/` and run the checks below. The recipe must round-trip without embedded images.
3. 收录后在 `playground/featured.mjs` 中登记预览模式、模型和公开署名，在 `playground/theme-pages.mjs` 中登记稳定地址、原作、收录日期和风格。另更新 `playground/i18n.mjs`、`playground/swatches.mjs` 和 `playground/covers/<slug>.png`。After review, add a catalog entry, bilingual labels, swatches and a cover from the working preview. The market uses this shared catalog.
4. 检查主题、市场和改编链接。Verify the gallery, preview and Studio remix under both the domain root and a Pages subdirectory. The market URL supports `?author=Fly-Pluche`, `?author=Fly-Pluche&remixes=1`, `?source=cyber-neon` and `?list=starship,sakura`.

```sh
npm run check
npm run build:studio
npm test
```

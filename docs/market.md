# 主题市场 / Theme market

[浏览主题市场 / Open the market](https://fly-pluche.github.io/agent-bubbles/market/) · [投稿说明 / Contribute](../CONTRIBUTING.md)

## 选择和改编主题

- 可以用中英文主题名称、作者、模型或风格搜索。明暗筛选匹配作者设置的预览模式。页面明暗按钮只切换网站外观，不会改动配方。
- 「编辑推荐」沿用维护者的目录顺序，「最新收录」根据首次收录日期排序。页面没有虚构的点赞量或下载排名。
- 点主题进入试玩，点「改同款」把完整配方和原作标识带入 Studio。浏览作者作品可点击署名。点「改编自」返回原作，点「衍生」查看基于该主题的其他作品。
- 书签只保存在当前浏览器的本地存储。更换浏览器、切换域名或清除站点数据后不会同步。浏览器拒绝写入时仍可在当前页面临时收藏。
- 「投稿主题」打开流程说明。打开 GitHub 表单不会自动发布，也不会自动上传配方。请先移除隐私内容，再手动提交。

## Choose and remix

Search by either language, author credit, model or style. The light and dark filter uses each theme’s default preview mode. Changing the site appearance keeps these previews intact. Recommended follows the maintained catalog order. Newest sorts by date added.

Click a theme to try it, or select **Remix** to load its recipe and source ID in Studio. Click the author to see their work. Follow the original and remix links to explore related designs.

Bookmarks stay in this browser and origin. If storage is blocked, they last for the open page only. **Submit a theme** explains how to open the public GitHub form. You choose what to paste and whether to publish.

## 维护与收录 / Maintainer review

1. 在 Studio 中重新导入配方，检查来源、公开署名和许可。移除个人信息、私有模型名称和未核验的图片。Import the recipe, verify public attribution and permissions, and check for private data.
2. 新增示例 JSON 后运行下方检查。Add the JSON under `examples/recipes/` and run the checks below. The recipe must round-trip without embedded images.
3. 收录后在 `playground/featured.mjs` 中登记预览模式、模型和公开署名，在 `playground/theme-pages.mjs` 中登记稳定地址、原作、收录日期和风格。另更新 `playground/i18n.mjs`、`playground/swatches.mjs` 和 `playground/covers/<slug>.png`。After review, add a catalog entry, bilingual labels, swatches and a cover from the working preview. The market uses this shared catalog.
4. 检查主题、市场和改编链接。Verify the gallery, preview and Studio remix under both the domain root and a Pages subdirectory. The author and remix filters also support `?author=Fly-Pluche` and `?source=cyber-neon` on the market URL.

```sh
npm run check
npm run build:studio
npm test
```

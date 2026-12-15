# Artwork & Credits / 素材出处

The default `builtin-chibi` pack contains 13 WebP portraits of Gemini, Claude, ChatGPT and DeepSeek. The project credits the AI Gijinka / Q-version fan-art gallery as the source for these community designs, inspired by the ZipZipPipe / CrossPet style. [AI Gijinka gallery / AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)

默认角色包 `builtin-chibi` 收录 Gemini、Claude、ChatGPT 和 DeepSeek 的 13 张 WebP 头像。角色设计参考 ZipZipPipe / CrossPet 风格的社区 Q 版同人作品。下表列出包内每个角色实际使用的素材。完整的状态映射与来源信息见 [character-pack.json](character-pack.json)。

| Character / 角色 | WebP files by state / 实际文件状态 | Reused states / 复用 |
| --- | --- | --- |
| Gemini | idle, thinking | done and error use idle |
| Claude | idle, thinking, done, error | — |
| ChatGPT | idle, thinking, done, error | — |
| DeepSeek | idle, thinking, error | done uses idle |

The MIT license covers the project's source code and original SVG portraits. The bundled WebP portraits carry the source credit above. The project has no recorded separate redistribution license for those images. Therefore, all published distributable artifacts (npm package tarball, Online Studio builds, and MV3 browser extension builds) omit the `.webp` files and automatically fall back to the original MIT-licensed `builtin-svg` portraits. 项目的 MIT 许可适用于源码及原创 SVG 头像。上述 WebP 已注明出处，项目尚无针对这些图片的单独再分发授权记录；因此所有公开发布产物（npm 包、在线 Studio 与浏览器扩展构建产物）均不包含 `.webp` 文件，并自动回退至原创 MIT 协议的 `builtin-svg` 头像。

Select `builtin-svg` in Studio or pass `--mascot builtin-svg` to display the original vector portraits. To distribute a fixed SVG-only build that omits embedded WebPs, build with `--mascot builtin-svg --lean`. You can also supply a character pack with `--character-pack`. 使用 Studio 或 CLI 均可切换至原创 SVG 头像，或载入自己的角色包。

# Artwork & Credits / 素材出处

The default `builtin-chibi` pack contains 13 WebP portraits of Gemini, Claude, ChatGPT and DeepSeek. The project credits the AI Gijinka / Q-version fan-art gallery as the source for these community designs, inspired by the ZipZipPipe / CrossPet style. [AI Gijinka gallery / AI 娘化图鉴](https://genderswapai.com/zh-CN/ai-gijinka)

默认角色包 `builtin-chibi` 收录 Gemini、Claude、ChatGPT 和 DeepSeek 的 13 张 WebP 头像。角色设计参考 ZipZipPipe / CrossPet 风格的社区 Q 版同人作品。下表列出包内每个角色实际使用的素材。完整的状态映射与来源信息见 [character-pack.json](character-pack.json)。

| Character / 角色 | WebP files by state / 实际文件状态 | Reused states / 复用 |
| --- | --- | --- |
| Gemini | idle, thinking | done and error use idle |
| Claude | idle, thinking, done, error | — |
| ChatGPT | idle, thinking, done, error | — |
| DeepSeek | idle, thinking, error | done uses idle |

The MIT license covers the project's source code and original SVG portraits. The default `builtin-chibi` pack bundled in npm, Online Studio, and the MV3 browser extension includes the 13 Q-version fan-art WebP portraits credited to the AI Gijinka gallery above (the project has no separate redistribution license record beyond this source credit). 项目的 MIT 许可适用于全部源码及原创矢量 SVG 头像；默认角色包 `builtin-chibi`（随 npm 包、在线 Studio 与 MV3 浏览器扩展一同提供）收录上述 13 张 Q 版同人 WebP 头像，出处均如上署名。

Select `builtin-svg` in Studio, use the pure-MIT `harness-focus` theme, or pass `--mascot builtin-svg --lean` to produce 100% pure-MIT zero-WebP builds (and if local `.webp` files are absent, the compiler automatically falls back to `builtin-svg`). You can also supply a custom character pack with `--character-pack`. 在 Studio 选择 `builtin-svg`、使用纯 MIT 的 `harness-focus` 主题，或通过 `--mascot builtin-svg --lean` 构建，即可输出 100% 纯 MIT 零 WebP 产物（若移除本地 `.webp` 文件也会自动回退为矢量头像）；也可通过 `--character-pack` 载入自定义角色包。

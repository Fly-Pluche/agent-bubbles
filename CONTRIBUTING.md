# Contributing / 参与贡献

Thank you for helping make **Agent Bubbles** better! Contributions of community themes, visual modules, host adapters, tests, and documentation are welcome in both **English** and **简体中文**.

Please read our [Code of Conduct](CODE_OF_CONDUCT.md) and [Security Policy](SECURITY.md) before contributing. For architectural background and API contracts, see [`docs/architecture.md`](docs/architecture.md) and [`docs/sdk.md`](docs/sdk.md).

- [1. Share a Community Theme / 投稿主题](#1-share-a-community-theme--投稿主题)
- [2. Local Development Setup / 本地开发环境](#2-local-development-setup--本地开发环境)
- [3. Add a Built-in Preset / 添加内置预设](#3-add-a-built-in-preset--添加内置预设)
- [4. Add a Visual Module / 添加视觉模块](#4-add-a-visual-module--添加视觉模块)
- [5. Add a Web or Desktop Adapter / 添加网页或桌面端适配](#5-add-a-web-or-desktop-adapter--添加网页或桌面端适配)
- [6. Recipe Validation & Schema Workflow / 配方校验与 Schema](#6-recipe-validation--schema-workflow--配方校验与-schema)
- [7. Verify & Open a Pull Request / 验证与提交 PR](#7-verify--open-a-pull-request--验证与提交-pr)

---

## 1. Share a Community Theme / 投稿主题

[Explore the Theme Market / 浏览主题市场](https://fly-pluche.github.io/agent-bubbles/market/) · [Open Online Studio / 打开在线工作台](https://fly-pluche.github.io/agent-bubbles/)

Choose **Remix** on any theme in the market to open its recipe in Studio. If your submission adapts that theme, include its original ID from the preview URL (for example, `sakura` in `themes/sakura/`). Maintainers verify the recipe, credits, license, and rendered preview before listing an entry in the market.

在主题市场点击「改同款」即可在工作台打开配方。如果投稿是改编作品，请注明试玩地址中的原作 ID（例如 `themes/sakura/` 中的 `sakura`）。维护者核实配方、署名、许可与预览效果后再决定收录。

Use [Online Studio](https://fly-pluche.github.io/agent-bubbles/) to design a theme and export its JSON — no desktop setup is needed. Re-import the exported file into Studio, type in the sample chat, and confirm the result in both light and dark modes (or your recommended mode). To start from a file, try [`examples/recipes/sakura-glass-caret.json`](examples/recipes/sakura-glass-caret.json) or this minimal v2 recipe:

```json
{
  "schemaVersion": 2,
  "basePreset": "sakura-breeze",
  "typingFx": { "effect": "sparkles", "anchor": "caret" },
  "policy": { "scope": "bubbles+composer" }
}
```

| Route / 方式 | What to submit / 提交内容 |
| --- | --- |
| [Theme Issue Form / 主题投稿表单](https://github.com/Fly-Pluche/agent-bubbles/issues/new?template=theme.yml) | Paste the exported JSON, specify preview mode, credits, and license, and describe how to see the effect. 粘贴配方并说明预览方式、署名与许可。 |
| Pull Request | Add one JSON file in `examples/recipes/`, e.g. `examples/recipes/rose-mist.json`. Use lowercase letters, digits, and hyphens only. No `README` edits needed. 在 `examples/recipes/` 新增单个 JSON 文件（仅小写字母、数字和连字符），无需修改 README。 |

### Privacy & Asset Rules for Public Themes / 公开投稿规范

- Include the **theme name**, **public credit**, **original remix ID** (if adapted), and **license** (MIT recommended) in the issue or PR description.
- Use built-in assets only for shared examples.
- **Do not include** private model names, personal filesystem paths, embedded private images, remote image URLs, or real chat transcripts.
- A submitted recipe can be imported directly by any user even if it is not yet listed in the curated market catalog.

---

## 2. Local Development Setup / 本地开发环境

Agent Bubbles has **zero runtime dependencies** and **zero dev dependencies** (`npm install` is not required).

- **Required**: Node.js `>= 22.13.0` (native ESM + built-in `node:test`, `CompressionStream`, `WebSocket`).
- **Optional (for rendered Chromium integration tests)**: Chrome, Chromium, or Microsoft Edge. If automatic detection misses your executable, set `CHROME_BINARY=/path/to/chromium`.

```bash
# Launch Local Studio on 127.0.0.1:4173
npm run preview

# Fast syntax check across all .mjs files
npm run check

# Full test suite (unit + CLI + headless Chromium tests)
npm test

# Build artifacts
npm run build              # Core CSS + standalone runtime into dist/
npm run build:studio       # Static Online Studio into dist-studio/
npm run build:extension    # Unpacked Chrome/Edge MV3 extension into dist-extension/
npm run package:extension  # Reproducible CRC-verified zip into dist/agent-bubbles-extension.zip
```

### Core Engineering Invariants

1. **Zero dependencies**: Do not add external packages to `package.json`.
2. **Browser-safe core**: Files imported by the browser runtime (`src/core/engine.mjs`, `src/core/recipe.mjs`, `src/core/registry.mjs`, `src/core/signals.mjs`, `src/core/slots.mjs`, `src/core/share.mjs`, `src/modules/**`, `playground/**`, `extension/**`) must never import `node:*` modules.
3. **Static local ESM imports**: Browser modules bundled by [`src/core/inline-bundle.mjs`](src/core/inline-bundle.mjs) must use local static ES imports only (no dynamic `import()`, no `import.meta` in bundled runtime leaves).
4. **Reversible DOM ownership**: All injected DOM nodes live inside managed slots (`data-ab-managed="true"`) and every inline style, attribute, listener, and observer must be restored cleanly on `destroy()`.

---

## 3. Add a Built-in Preset / 添加内置预设

Follow [`src/presets/winter-snow.mjs`](src/presets/winter-snow.mjs):

1. Create `src/presets/<preset-id>.mjs` exporting a frozen partial recipe (`freezeCatalog({ basePreset: '<preset-id>', ... })`).
2. Register it in [`src/presets/index.mjs`](src/presets/index.mjs).
3. Add its ID, English/Chinese labels, and recipe to the `presets` array in [`theme-pack.json`](theme-pack.json).
4. Add its four-color swatch to the Studio's `materials` table in [`playground/swatches.mjs`](playground/swatches.mjs) and bilingual labels to [`playground/i18n.mjs`](playground/i18n.mjs).
5. If exposing a legacy skin ID as well, add a forwarding stylesheet in `src/skins/` and update the `skins` array in [`theme-pack.json`](theme-pack.json).

---

## 4. Add a Visual Module / 添加视觉模块

| Kind | Small working example | Where to connect it |
| --- | --- | --- |
| **Typing effect** | [`src/modules/typing-fx/pixel-pop.mjs`](src/modules/typing-fx/pixel-pop.mjs) returns color, spread, lift, and timing for one particle. | Add its factory to `bursts` in [`src/modules/typing-fx/typing-fx.mjs`](src/modules/typing-fx/typing-fx.mjs) and its selectors to [`src/modules/typing-fx/typing-fx.css`](src/modules/typing-fx/typing-fx.css). The shared layer owns caret placement, 135 ms throttling, particle caps, and cleanup. |
| **Backdrop** | [`src/modules/backdrop/snowfall.mjs`](src/modules/backdrop/snowfall.mjs) styles a particle and returns its animation duration in seconds. | Add the painter to `particles` in [`src/modules/backdrop/backdrop.mjs`](src/modules/backdrop/backdrop.mjs) and its animation to [`src/modules/backdrop/backdrop.css`](src/modules/backdrop/backdrop.css) (or `vistas.css` / `flagship.css`). The shared layer owns particle count, pause signals, and disposal. |
| **Ornament** | [`src/modules/ornaments/sakura-twig.mjs`](src/modules/ornaments/sakura-twig.mjs) mounts a composer-top ornament and returns its cleanup function. | Choose a slot (`tail`, `inner-fx`, `corner-charm`, or `composer-top`), style its `data-ab-ornament` selector in [`src/modules/ornaments/ornaments.css`](src/modules/ornaments/ornaments.css), and register interactive mounts in `interactive` in [`src/modules/ornaments/svg-ornaments.mjs`](src/modules/ornaments/svg-ornaments.mjs). CSS-only ornaments use the shared layer directly. |

After creating the module:

1. Register its public ID in [`src/core/registry.mjs`](src/core/registry.mjs) and the matching catalog section in [`theme-pack.json`](theme-pack.json).
2. Add English and Chinese labels in [`playground/i18n.mjs`](playground/i18n.mjs).
3. For any new JavaScript effect file, add its ID to `effectLeaves` in [`src/core/inline-bundle.mjs`](src/core/inline-bundle.mjs) so `--lean` builds can tree-shake it cleanly.
4. Add or update automated tests verifying enable, live switching, reduced-motion / Zen pause, and clean `destroy()` teardown.

---

## 5. Add a Web or Desktop Adapter / 添加网页或桌面端适配

All adapters delegate lifecycle, attribute ownership, scroll preservation, and mutation filtering to [`attachHostRuntime()`](src/adapters/attach-host.mjs).

### Desktop Host Adapter (`src/adapters/<host>/`)

Reference [`src/adapters/codex/attach.mjs`](src/adapters/codex/attach.mjs) and [`src/adapters/dsh/attach.mjs`](src/adapters/dsh/attach.mjs):

1. Create `src/adapters/<host>/attach.mjs` exporting `attachRuntime(config, host)` backed by `attachHostRuntime()`, plus `src/adapters/<host>/selectors.css` for host-specific alignment tweaks.
2. Register the host in `HOSTS` inside [`src/adapters/hosts.mjs`](src/adapters/hosts.mjs) with self-contained `matchesUrl` and `matchesDocument` guards (both are serialized into CDP evaluations), `defaultPersona`, `defaultPort`, `profileNames`, and platform `launch` commands.
3. Wire app installation detection and launching in [`src/adapters/doctor.mjs`](src/adapters/doctor.mjs) and [`src/adapters/launch.mjs`](src/adapters/launch.mjs), and expose the target in [`theme-pack.json`](theme-pack.json) and [`package.json`](package.json).
4. **Never patch host binaries**: Desktop adapters must operate via loopback CDP or isolated user config hooks only, respecting `assertOutsideAppBundle()`.
5. Add a synthetic HTML fixture in `tests/fixtures/desktop-<host>.html` and automated tests modeling [`tests/codex-adapter.test.mjs`](tests/codex-adapter.test.mjs) and [`tests/desktop-compatibility.test.mjs`](tests/desktop-compatibility.test.mjs).

### Web Chat / Browser Extension Adapter (`src/adapters/browser/attach.mjs` & `extension/`)

Reference existing ChatGPT, Gemini, Claude, and DeepSeek adapters in [`src/adapters/browser/attach.mjs`](src/adapters/browser/attach.mjs):

1. Add the exact HTTPS origin to `ALLOWED_ORIGINS` in [`src/adapters/browser/attach.mjs`](src/adapters/browser/attach.mjs) and to `SUPPORTED_ORIGINS` / `HOST_LABELS` in [`extension/controller.mjs`](extension/controller.mjs).
2. Enforce fail-closed guards: top-frame only (`isTopFrame`), exact HTTPS origin (no HTTP, subdomains, or userinfo), never decorate editors/inputs/auth forms/dialogs/sidebars, and return `false` on non-chat views so temporary CSS is automatically cleaned up.
3. **Never expand manifest permissions**: [`extension/manifest.json`](extension/manifest.json) must remain strictly limited to `activeTab`, `scripting`, and `storage` with `connect-src 'none'`.
4. Add a synthetic fixture in `tests/fixtures/browser-<site>.html` and test role discovery, typing FX, streaming updates, cross-origin refusal, and zero-leftover `destroy()` in [`tests/browser-adapter.test.mjs`](tests/browser-adapter.test.mjs) and [`tests/extension-controller.test.mjs`](tests/extension-controller.test.mjs).

---

## 6. Recipe Validation & Schema Workflow / 配方校验与 Schema

### What Runs Today in Local Tests & CI

Every recipe in `examples/recipes/*.json` is validated strictly in CI by [`tests/gallery.test.mjs`](tests/gallery.test.mjs) and [`tests/share-and-online-studio.test.mjs`](tests/share-and-online-studio.test.mjs):

- [`normalizeRecipe(input, { strict: true })`](src/core/recipe.mjs) validates all `ThemeRecipe v2` enums against [`REGISTRY`](src/core/registry.mjs), numeric ranges (`opacity`, `blur`, `dim`, `intensity`, `scale`, composer `radius`/`minHeight`/`focusGlow`), HEX colors, safe image URLs, and ReDoS-safe regex rules, then checks idempotent round-tripping.
- Run the recipe checks locally before opening a theme PR:

```bash
node --test tests/gallery.test.mjs tests/share-and-online-studio.test.mjs
```

### IDE JSON Schema Validation (`schemas/recipe.schema.json`)

For real-time autocomplete and inline linting in VS Code or JetBrains IDEs, Agent Bubbles' companion SDK schema lives at `schemas/recipe.schema.json` (JSON Schema Draft 2020-12 mirroring `src/core/recipe.mjs` and `REGISTRY`).

> **Note on current branch vs. integrated SDK schema**: Today, runtime and CI enforcement is powered by `normalizeRecipe(..., { strict: true })` and [`theme-pack.json`](theme-pack.json). If `schemas/recipe.schema.json` is present in your checkout or release, you can reference it locally in your editor settings or via `"$schema"` while authoring recipes — and keep `"$schema"` optional or omit it if validating strictly against `normalizeRecipe()` alone until the schema integration is wired into `package.json`.

---

## 7. Verify & Open a Pull Request / 验证与提交 PR

Before opening a pull request, run:

```bash
npm run check
npm test
npm pack --dry-run
```

If your changes touch Online Studio or the Browser Extension, also run:

```bash
npm run build:studio
npm run build:extension
npm run package:extension
```

### Safety Tips When Testing Locally

- **Installer & backup tests** use temporary directories. When running CLI commands manually (`install-codex-theme`, `setup`, `backup`, `restore`), pass `--user-dir /tmp/ab-test-user` so your real desktop profile stays untouched.
- **Rendered browser tests** launch isolated ephemeral headless Chromium profiles and require no signed-in accounts.
- Fill out the [Pull Request Template](.github/PULL_REQUEST_TEMPLATE.md) with your test output and (for visual/UI changes) sample-chat screenshots in both dark and light modes.

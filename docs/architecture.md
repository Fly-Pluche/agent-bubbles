# Architecture

Agent Bubbles is a **zero-dependency**, modular AI chat theme engine written in standard ES modules (`"type": "module"`, Node.js `>= 22.13.0`), backed by full TypeScript definitions ([`types/index.d.ts`](../types/index.d.ts)) and a JSON Schema Draft 2020-12 contract ([`schemas/recipe.schema.json`](../schemas/recipe.schema.json)). A single portable JSON recipe (`ThemeRecipe v2`) drives live browser rendering, `<agent-bubbles-chat>` Web Components, **16 official starters & examples** (Next.js 15 App Router, Vercel AI SDK `useChat`, React 19, Vue 3, Svelte 5, SolidJS, Astro 4/5, Tailwind CSS v4, HTMX/Alpine.js, Open WebUI/LibreChat/LobeChat, Dotfiles Rice Workflow, and `catalog.json` API Consumer), standalone compiled bundles (including pure-SVG zero-WebP builds), zero-dependency **OKLCH perceptual color-harmony synthesis** (`agent-bubbles/harmony` + `generate-theme`), **12-format** native IDE/terminal/CSS color exports (`codex`, `opencode`, `vscode`, `zed`, `css-vars`, `tailwind`, `base16`, `ghostty`, `alacritty`, `wezterm`, `kitty`, `warp` + CLI `export-native --all <dir>`), **7-format** external theme importing (`vscode`, `zed`, `base16`, `css-vars`, `ghostty`, `kitty`, `alacritty` with 186/186 terminal round-trip symmetry), desktop host integrations (Antigravity, Codex Desktop, DSH Harness) with SHA-256 portable setup bundles & read-only autostart diagnostics, a cross-browser Manifest V3 Extension Pro (Chrome, Edge, Firefox across **12 AI web chat sites** with host-compat pill, live mini-chat preview & WCAG pill, 12-theme saved custom library, keyboard navigation, Fine-Tune Mini-Studio, and `#r=` link paste/copy), and both Local and Online Studio (**31 themes**, **OKLCH Seed Color Harmony Lab**, **Side-by-Side Dark & Light Dual-Mode Preview**, **Live CVD Color-Vision Accessibility Simulator**, **Theme Market Pro Discovery**, **Try Page Pro Showcase**, **3-Theme Live Compare Arena**, enterprise high-contrast/reduced-motion a11y, and static GitHub Pages **`catalog.json` API / SEO / PWA**).

For developer integration examples and API signatures, see [`docs/sdk.md`](sdk.md). For real measured latency, bundle savings, and automated conformance gates, see [`docs/benchmarks.md`](benchmarks.md). For threat-model invariants and vulnerability reporting, see [`SECURITY.md`](../SECURITY.md).

---

## 1. System Overview

```mermaid
flowchart LR
  ExtTheme["7 External Formats — VS Code / Zed / Base16 / CSS / Ghostty / Kitty / Alacritty"] --> Importer["importExternalTheme() — src/core/import-theme.mjs"]
  Input["Recipe JSON / Preset / CLI Flags"] --> Val["validateRecipe(), auditRecipeContrast() & diffRecipes()"]
  Importer --> Val
  SeedHex["Seed HEX"] --> Harmony["OKLCH Harmony — generateHarmonyTheme() — src/core/harmony.mjs"]
  Harmony --> Val
  Val --> Norm["normalizeRecipe() — src/core/recipe.mjs"]
  Norm --> Browser["Browser Runtime — createBubbleEngine()"]
  Norm --> Compiler["Node Compiler — compileThemeCss() & compileRuntimeScript()"]
  Norm --> Share["Share Codec — encodeShareRecipe() / decodeShareRecipe()"]
  Norm --> Native["12-Format Export — exportNativeTheme() & --all"]

  Browser --> Studio["Studio (Harmony Lab, Dual Preview, CVD Sim, 4x3 Export, 7-Format Import) + 31-Theme Market Pro, Compare Arena & Pro Try — playground/"]
  Browser --> WebComp["Web Component & 16 Official Starters (Next.js / Vercel AI / React / Vue / Svelte / Solid / Astro / HTMX) — src/web-component.mjs"]

  Compiler --> Desktop["Desktop Hosts — Antigravity / Codex / DSH"]
  Compiler --> Ext["Chrome / Edge / Firefox MV3 Extension (12 Sites) — extension/"]
```

### Core Architectural Properties

- **Single source of truth for modules**: [`src/core/registry.mjs`](../src/core/registry.mjs) defines the frozen `REGISTRY` of every surface, backdrop, ambient (incl. `aurora` and `fireflies`), typing FX (11 effects incl. `aurora-ribbon`, `matrix-glyph`, and `ink-ripple`), ornament, mascot, scope, and restraint ID. The same catalog drives `normalizeRecipe()`, `validateRecipe()`, `diffRecipes()`, `importExternalTheme()`, [`schemas/recipe.schema.json`](../schemas/recipe.schema.json), Studio controls, and CLI validation.
- **Strict Browser vs. Node separation**: All runtime, validation, contrast auditing, structural diffing, external theme importing, native export, and visual modules (`src/core/engine.mjs`, `recipe.mjs`, `registry.mjs`, `validate.mjs`, `contrast.mjs`, `diff.mjs`, `import-theme.mjs`, `signals.mjs`, `slots.mjs`, `share.mjs`, `native-theme.mjs`, `src/web-component.mjs`, `src/modules/**`, `src/presets/**`, `src/personas/assets.mjs`, `src/personas/chibi-svg.mjs`) contain **zero `node:*` imports** (continuously audited across **86 transitive browser source modules** by `tests/a11y-security-audit.test.mjs`).
- **Non-destructive DOM ownership & terminal lifecycle**: Every injected element lives in a managed slot (`data-ab-managed="true"`, `aria-hidden="true"`), CSS rules are isolated with `@scope ([data-ab-skin]) to ([data-ab-skin])`, all inline custom properties and attributes written to host nodes are snapshotted and restored verbatim on `destroy()`, and `destroyed` is a strict terminal state in `engine.mjs` preventing late timer or post-destroy writes.
- **Zero build toolchains & pure-SVG builds**: [`src/core/inline-bundle.mjs`](../src/core/inline-bundle.mjs) links local static browser ESM graphs directly in pure Node.js—with `--lean` dead-effect pruning—into a self-contained IIFE. Selecting `--mascot builtin-svg --lean` strips both WebP avatar data URIs and `ab-webp-only` CSS blocks for 100% pure-SVG MIT bundles (~75–76% smaller gzipped).

---

## 2. The 6-Layer Modular Theme Engine

[`createBubbleEngine()`](../src/core/engine.mjs) mounts on a DOM root element (directly or wrapped inside `<agent-bubbles-chat>` from [`src/web-component.mjs`](../src/web-component.mjs)) and reconciles six orthogonal recipe layers against `[data-ab-role]` hosts (`user`, `assistant`, `composer`) plus an optional backdrop container (`effectRoot`):

```mermaid
flowchart TD
  Engine["createBubbleEngine() — src/core/engine.mjs"]
  Signals["createSignalHub() — src/core/signals.mjs"]
  Slots["createSlotManager() — src/core/slots.mjs"]

  Engine --> Signals
  Engine --> Slots

  Engine --> L1["1. surface — resolveSurfaceVars() + surface.css / flagship.css"]
  Engine --> L2["2. backdrop — mountBackdrop() + aurora & fireflies + 9 particle/vista leaves"]
  Engine --> L3["3. typingFx — mountTypingFx() + 11 burst leaves"]
  Engine --> L4["4. ornaments — mountOrnament() + 4 named slots"]
  Engine --> L5["5. mascot — renderMascot() + matchModel() + chibi-svg"]
  Engine --> L6["6. policy — scope, assistantRestraint, dedupeTurnMascot, quietOnDialog, Zen"]

  Signals -. "composer:input / composer:send" .-> L3
  Signals -. "mode / reducedMotion / pageVisible / browserHole / zen" .-> L2
  Signals -. "composerQuiet / zen / reducedMotion" .-> L4
```

### Layer Breakdown

| Layer | Recipe Keys | Key Source Files | Responsibility |
| --- | --- | --- | --- |
| **1. `surface`** | `shape`, `border`, `palette`, `colorSource`, `accent`, `opacity`, `blur`, `borderOpacity`, per-role `user` / `assistant` / `composer` (plus composer `radius`, `minHeight`, `focusGlow`) | [`src/core/recipe.mjs`](../src/core/recipe.mjs), [`src/core/contrast.mjs`](../src/core/contrast.mjs), [`src/core/tokens.css`](../src/core/tokens.css), [`src/core/bubbles.css`](../src/core/bubbles.css), [`src/modules/surface/surface.css`](../src/modules/surface/surface.css), [`src/modules/surface/flagship.css`](../src/modules/surface/flagship.css) | Computes role CSS custom properties via `resolveSurfaceVars()` (`--ab-user-*`, `--ab-assistant-*`, `--ab-composer-*`), computes WCAG-readable `--ab-*-custom-ink` via `customSurfaceInk()`, audits readability via `auditRecipeContrast()`, and sets `data-ab-surface`, `data-ab-shape`, `data-ab-border`, `data-ab-palette`, `data-ab-blur`, and `data-ab-color-source`. |
| **2. `backdrop`** | `ambient`, `effect`, `intensity`, `wallpaper`, `dim`, `blur`, `respectHostNative`, `forceEffect` | [`src/modules/backdrop/backdrop.mjs`](../src/modules/backdrop/backdrop.mjs), [`backdrop.css`](../src/modules/backdrop/backdrop.css), [`vistas.css`](../src/modules/backdrop/vistas.css), [`flagship.css`](../src/modules/backdrop/flagship.css), plus 9 leaf painters (`snowfall`, `sakura-rain`, `starlight`, `starship`, `whale-fall`, `tokyo-rain`, `kyoto-autumn`, `firefly-forest`, `liquid-glass`) | Mounts the prepended `backdrop` slot on `effectRoot`, renders 5 ambient layers (`aurora-glow`, polar `aurora`, `fireflies`, `dot-grid`, `wallpaper`), SVG vistas, and up to `ceil(intensity * 54)` animated particles. Yields to Antigravity's native snowfall unless `forceEffect` is set, and pauses on `data-has-browser-hole="true"`, `prefers-reduced-motion`, `document.hidden`, or Zen mode. |
| **3. `typingFx`** | `effect`, `anchor` (`composer-rim` \| `caret`), `intensity`, `palette` (`follow-model` \| `native` \| `custom`), `accent` | [`src/modules/typing-fx/typing-fx.mjs`](../src/modules/typing-fx/typing-fx.mjs), [`typing-fx.css`](../src/modules/typing-fx/typing-fx.css), plus **11 burst leaves** (`sparkles`, `sakura-burst`, `frost-melt`, `pixel-pop`, `neon-pulse`, `bubble-rise`, `maple-fall`, `prism`, `aurora-ribbon`, `matrix-glyph`, `ink-ripple`) | Listens to delegated `composer:input` and `composer:send` events from `createSignalHub()`, emits throttled particle bursts (135 ms input throttle, capped at 30 active motes, `animationend` cleanup), positions motes at live caret coordinates or composer rim, and publishes `frost-melt` thaw progress. |
| **4. `ornaments`** | `tail`, `innerFx`, `cornerCharm`, `composerTop` | [`src/modules/ornaments/svg-ornaments.mjs`](../src/modules/ornaments/svg-ornaments.mjs), [`ornaments.css`](../src/modules/ornaments/ornaments.css), [`corner-frost.mjs`](../src/modules/ornaments/corner-frost.mjs), [`snow-drift.mjs`](../src/modules/ornaments/snow-drift.mjs), [`sakura-twig.mjs`](../src/modules/ornaments/sakura-twig.mjs) | Mounts up to 4 named slots per role host (`tail`, `inner-fx`, `corner-charm`, `composer-top`). CSS-only ornaments subscribe to `manageLayer()`; interactive ornaments attach stateful painters/cleanups. Defers to Antigravity's native `[data-testid="holiday-frost-overlay"]` when `respectHostNative` is enabled. |
| **5. `mascot`** | `enabled`, `bindMode`, `singlePersona`, `assetPack`, `modelBindings`, `customAvatars`, `assistantPlacement`, `composerPlacement`, `scale`, `nameplate`, `motion` | [`src/modules/mascot/mascot.mjs`](../src/modules/mascot/mascot.mjs), [`mascot.css`](../src/modules/mascot/mascot.css), [`matcher.mjs`](../src/modules/mascot/matcher.mjs), [`builtin-assets.mjs`](../src/modules/mascot/builtin-assets.mjs), [`src/personas/assets.mjs`](../src/personas/assets.mjs), [`src/personas/chibi-svg.mjs`](../src/personas/chibi-svg.mjs) | Resolves active/per-turn model labels through `matchModel()` (4 core personas + 3 built-in extra routing bindings `qwen`/`grok`/`kimi` + up to 32 custom `modelBindings` guarded by `checkedRegex` against ReDoS). Portrait resolution falls back cleanly: `customAvatars` → `binding.avatars` → `builtin-chibi` WebP → `renderChibiSvg()` inline vector portrait, with `onerror` fallback to SVG. |
| **6. `policy`** | `scope`, `assistantRestraint`, `dedupeTurnMascot`, `quietOnDialog` | [`src/core/engine.mjs`](../src/core/engine.mjs), [`src/adapters/attach-host.mjs`](../src/adapters/attach-host.mjs), [`src/modules/layer.mjs`](../src/modules/layer.mjs) | Controls which roles receive decoration (`bubbles-only`, `bubbles+composer`, `composer-only`), filters intermediate/short assistant nodes (`strict`, `balanced`, `full`), deduplicates mascots to at most one per assistant turn, silences composer ornaments when dialogs/approval cards appear (`data-ab-composer-quiet="true"`), and supports Zen mode (`Alt+Shift+Z` / `setZen()`). |

### DOM Reconciliation, Nested Roots & Teardown

- **Managed slots & mutation filtering**: [`createSlotManager()`](../src/core/slots.mjs) creates `<span data-ab-managed="true" data-ab-slot="..." aria-hidden="true">` containers, deduplicates or cleans orphaned managed slots safely on non-element/detached hosts, and `hasHostMutation()` inspects mutation records (including recently detached managed subtrees) so Agent Bubbles never triggers infinite `MutationObserver` loops on its own writes.
- **Attribute/style restoration & terminal `destroyed` guard**: `createBubbleEngine()` records the exact prior value and priority of every `--ab-*` property and `data-ab-*` attribute in a `paint` `Map`, validates connected `backdropHost` nodes, and enforces a terminal `destroyed` flag so post-`destroy()` calls to `mount()`, `update()`, `setZen()`, `schedule()`, or `render()` are guaranteed no-ops.
- **Nested roots**: `mountedEngines` (`WeakMap`) coordinates ancestor and descendant engines (such as live theme cards inside Market and Studio) using `host.closest('[data-ab-skin]') === root` and `@scope ([data-ab-skin]) to ([data-ab-skin])`.

---

## 3. Recipe Validation, External Importer, OKLCH Harmony Synthesizer, Contrast Auditing, Diff Engine & Compilation Pipeline

```mermaid
flowchart LR
  External["7 External Formats — VS Code / Zed / Base16 / CSS / Ghostty / Kitty / Alacritty"] --> Importer["importExternalTheme() — src/core/import-theme.mjs"]
  Raw["Raw Input — JSON / v1 Options / CLI Flags / File"] --> Val["validateRecipe() — src/core/validate.mjs"]
  Importer --> Val
  Seed["Seed HEX — generate-theme CLI / Studio Harmony Lab"] --> Harmony["generateHarmonyTheme() — src/core/harmony.mjs (OKLCH, 6 rules x 6 vibes, AA/AAA)"]
  Harmony --> Val
  Val --> Audit["auditRecipeContrast() — src/core/contrast.mjs"]
  Val --> Diff["diffRecipes() / applyRecipeDiff() — src/core/diff.mjs"]
  Raw --> Resolve["resolveCompileRecipe() — src/core/compile-options.mjs"]
  Resolve --> Norm["normalizeRecipe() / patchRecipe() — src/core/recipe.mjs"]
  Norm --> Vars["recipeToCssVars() / resolveSurfaceVars()"]

  Norm --> Css["compileThemeCss() — src/core/compile.mjs (strips WebP blocks if builtin-svg)"]
  Vars --> Css
  Css --> OutCss["dist/agent-bubbles.css — theme.css + host selectors.css + initial vars"]

  Norm --> Profile["leanModuleIds() — src/core/bundle-profile.mjs"]
  Profile --> Linker["bundleRuntime() — src/core/inline-bundle.mjs"]
  Norm --> Assets["runtimeAssets() & loadCharacterPack()"]
  Linker --> Render["renderRuntimeScript() — src/adapters/runtime.mjs"]
  Assets --> Render
  Render --> OutJs["dist/agent-bubbles.js — Self-contained IIFE + deduped images[]"]
```

### Pipeline Stages

1. **7-format external theme importer, validation, contrast auditing & diffing ([`src/core/import-theme.mjs`](../src/core/import-theme.mjs), [`src/core/validate.mjs`](../src/core/validate.mjs), [`src/core/contrast.mjs`](../src/core/contrast.mjs), [`src/core/diff.mjs`](../src/core/diff.mjs))**:
   - `importExternalTheme()` / `detectImportFormat()` parse **7 external formats**—VS Code/Cursor JSONC, Zed v0.2.0 theme families, Base16/Base24 YAML/JSON, CSS `:root` / Tailwind v4 `@theme`, **Ghostty**, **Kitty**, and **Alacritty TOML**—with zero dependencies, 512 KiB / depth / prototype-pollution guards, automatic WCAG 2.1 AA+ contrast upgrading, **186/186 terminal round-trip symmetry**, and strict `ThemeRecipe v2` output—powering Studio's 7-format **Import IDE / Terminal** modal ([`playground/import-ide.mjs`](../playground/import-ide.mjs), with 6 one-click samples) and `agent-bubbles import-theme`.
   - `generateHarmonyTheme()` / `generateHarmonyVariants()` ([`src/core/harmony.mjs`](../src/core/harmony.mjs)) convert a seed HEX to OKLCH (`srgbToOklch`), derive 4 hues per harmony rule (`deriveHarmonyHues`: analogous, complementary, triadic, split-complementary, monochrome, tetradic), shape them through one of 6 vibes (`midnight`, `glass`, `nordic`, `pastel`, `editorial`, `cyber`), map back to sRGB (`oklchToHex`, with binary-search chroma reduction for out-of-gamut colors), and binary-search OKLCH lightness until `auditRecipeContrast` meets the requested WCAG 2.1 target (`AA` 4.5:1 or `AAA` 7.0:1) in both dark and light modes for all 4 built-in personas. Every result is re-validated with `validateRecipe(..., { strict: true })`; the same module drives `agent-bubbles generate-theme` and Studio's Seed Color Harmony Lab.
   - `validateRecipe(input, { strict })` mirrors [`schemas/recipe.schema.json`](../schemas/recipe.schema.json) without external dependencies: enforces size/depth caps (`VALIDATION_LIMITS`), rejects active SVG payloads and prototype-pollution keys, reports path-indexed errors/warnings, and returns the canonical normalized recipe.
   - `auditRecipeContrast(recipe, { mode, minRatio })` computes WCAG 2.1 relative luminance and contrast ratios across user/assistant/composer bubbles, nameplates, and accents, surfacing grades (`AAA`, `AA`, `FAIL`) and hue-preserving `suggestReadableAccent()` fixes used by Studio's live contrast guard and `agent-bubbles audit --fix`.
   - `diffRecipes()` / `summarizeRecipeDiff()` / `applyRecipeDiff()` / `formatRecipeDiffText()` compute deterministic leaf-level diffs across 8 recipe layers (`core`, `surface`, `backdrop`, `typingFx`, `ornaments`, `mascot`, `models`, `policy`), rejecting prototype-pollution paths and powering Studio's **Theme Mixer & Visual Recipe Diff** modal ([`playground/theme-mixer.mjs`](../playground/theme-mixer.mjs)), Local Studio Setup Pro's **Saved Recipe Diff** & bundle dry-run diffs, and `agent-bubbles diff`.
2. **Boundary normalization ([`src/core/recipe.mjs`](../src/core/recipe.mjs))**:
   - Translates legacy v1 top-level fields into canonical `ThemeRecipe v2`, validates every ID against `REGISTRY`, clamps or rejects numeric ranges, sanitizes image URLs, and checks regex complexity via `modelPattern()`.
3. **CSS compilation & pure-SVG stripping ([`src/core/compile.mjs`](../src/core/compile.mjs))**:
   - Inlines all `@import url(...)` directives inside [`src/modules/theme.css`](../src/modules/theme.css), strips `/* ab-webp-only:start */ ... /* ab-webp-only:end */` blocks whenever `builtin-chibi` WebP assets are not required, appends the target host's `selectors.css`, and injects a `:not([data-ab-runtime])` initial custom-property block.
4. **Zero-dependency ESM linking ([`src/core/inline-bundle.mjs`](../src/core/inline-bundle.mjs))**:
   - Walks the static local ESM import graph starting from the target adapter's `attach.mjs`, rejects circular/non-local imports at build time, wraps modules in lexical IIFEs, and stubs unused `effectLeaves` (including `aurora-ribbon`, `matrix-glyph`, and `ink-ripple`) when `--lean` is requested.
   - [`renderRuntimeScript()`](../src/adapters/runtime.mjs) deduplicates identical `data:image/` strings into a shared `images[]` table (empty when building with `--mascot builtin-svg --lean`) and escapes `<` as `\u003c`.
5. **Portable sharing & 12-format native export**:
   - [`encodeShareRecipe()` / `decodeShareRecipe()`](../src/core/share.mjs) strip wallpapers and custom/model avatars, compress with Web standard `CompressionStream('deflate-raw')`, normalize base64url padding, reject prototype-pollution keys (`__proto__`/`constructor`/`prototype`) via `checkStructure()`, and enforce strict size (`16,384` chars, `64 KiB` decompressed) and depth (`10`) caps—shared seamlessly between Studio, Try page Quick-Use snippets, and the MV3 extension popup's `#r=` Paste/Copy workflow.
   - [`exportNativeTheme()`](../src/core/native-theme.mjs) derives WCAG-legible (`>= 4.5:1`) opaque color palettes and design tokens for **12 developer & terminal formats** (`codex`, `opencode`, `vscode`, `zed`, `css-vars`, `tailwind`, `base16`, `ghostty`, `alacritty`, `wezterm`, `kitty`, `warp`) without reading image assets, with lossless round-trip symmetry alongside `importExternalTheme()` across VS Code, Zed, Base16, CSS/Tailwind, Ghostty, Kitty, and Alacritty; CLI `export-native <preset-or-recipe> --all <dir>` batch-writes all 12 files plus an `INDEX.txt` guide.

---

## 4. Multi-Host Adapter Architecture

All desktop and browser adapters share a single lifecycle controller: [`attachHostRuntime()`](../src/adapters/attach-host.mjs).

```mermaid
flowchart TD
  Controller["attachHostRuntime() — src/adapters/attach-host.mjs"]
  Scroll["captureScrollSnapshot() / restoreScrollSnapshot()"]
  RoleSync["ownedAttrs Reconciler & isSubstantialAssistantProse()"]
  EditorGuard["isEditorOnlyMutation() — Zero DOM churn while typing"]

  Controller --> Scroll
  Controller --> RoleSync
  Controller --> EditorGuard
  Controller --> Engine["createBubbleEngine()"]

  Generic["Generic Web & Web Component — src/adapters/generic/attach.mjs"] --> Controller
  AG["Antigravity — src/adapters/antigravity/attach.mjs"] --> Controller
  Codex["Codex Desktop — src/adapters/codex/attach.mjs"] --> Controller
  DSH["DSH Harness — src/adapters/dsh/attach.mjs"] --> Controller
  Browser["Cross-Browser MV3 (12 Sites) — src/adapters/browser/attach.mjs"] --> Controller
```

### Shared Adapter Responsibilities (`attachHostRuntime`)

- **Scroll preservation & cleanup unregistration**: Captures the active scrollable container, bottom-stick state, or visible viewport anchor (verifying anchor containment and non-zero layout visibility) before injecting/removing styles and restores it afterward so applying or removing a theme never jumps the chat transcript, and properly unregisters host cleanup callbacks on `destroy()`.
- **Attribute ownership**: Records every `data-ab-role`, `data-ab-badge-host`, `data-ab-live-turn`, `data-ab-turn-persona`, and `data-ab-composer-quiet` attribute it sets and restores original attributes when virtualized rows recycle or on `destroy()`.
- **Typing fast-path**: `isEditorOnlyMutation()` ignores DOM mutations strictly inside the host's `editorSelector`, preventing expensive full-tree role scans on every keystroke while `createSignalHub()` handles typing FX directly.

### Target Host Matrix

| Target | Entry Point & Selectors | Transport | Target Verification | Default Persona |
| --- | --- | --- | --- | --- |
| **Generic Web & `<agent-bubbles-chat>`** | [`src/adapters/generic/attach.mjs`](../src/adapters/generic/attach.mjs), [`src/web-component.mjs`](../src/web-component.mjs), [`src/adapters/generic.css`](../src/adapters/generic.css) | Direct browser ESM, Custom Element, Next.js 15 / Vercel AI SDK / React / Vue / Svelte / Solid / Astro / Tailwind starters, or `dist/` build | Host supplies `[data-ab-role]` markup | `gemini` |
| **Antigravity** | [`src/adapters/antigravity/attach.mjs`](../src/adapters/antigravity/attach.mjs), [`selectors.css`](../src/adapters/antigravity/selectors.css), [`codex-theme.mjs`](../src/adapters/antigravity/codex-theme.mjs), [`relaunch.mjs`](../src/adapters/antigravity/relaunch.mjs) | Persistent marked blocks in `custom.css`/`custom.js`, or loopback CDP (`DevToolsActivePort`) | `antigravityUrl` (`vscode-file:`, `plugin://swarm--*`, loopback HTTP) + `antigravityDocument` | `gemini` |
| **Codex Desktop** | [`src/adapters/codex/attach.mjs`](../src/adapters/codex/attach.mjs), [`selectors.css`](../src/adapters/codex/selectors.css) | Loopback CDP (`DevToolsActivePort` or default port `9223`) | `codexUrl` (`app://-`, excluding detached/network windows) + `codexDocument` | `chatgpt` |
| **DSH Harness** | [`src/adapters/dsh/attach.mjs`](../src/adapters/dsh/attach.mjs), [`selectors.css`](../src/adapters/dsh/selectors.css) | Loopback CDP (`DevToolsActivePort` or default port `9224`) | `dshUrl` (`dsh-app://app`) + `dshDocument` | `deepseek` |
| **Chrome / Edge / Firefox MV3 Extension** | [`src/adapters/browser/attach.mjs`](../src/adapters/browser/attach.mjs), [`extension/controller.mjs`](../extension/controller.mjs), [`extension/manifest.json`](../extension/manifest.json) | User-click `scripting` (`browser.*` / `chrome.*`) into top-frame `ISOLATED` world (`activeTab`, `scripting`, `storage` only; Firefox adds `browser_specific_settings.gecko`) | Exact HTTPS origin allowlist (**12 hosts**: `chatgpt.com`, `gemini.google.com`, `claude.ai`, `chat.deepseek.com`, `www.perplexity.ai`, `grok.com`, `chat.qwen.ai`, `chat.mistral.ai`, `poe.com`, `www.kimi.com`, `copilot.microsoft.com`, `www.meta.ai`), top-frame only, visible chat required | Per site |

---

## 5. Local vs. Online Studio & Desktop Security Boundary

```mermaid
flowchart LR
  subgraph Online["Online Studio — Static GitHub Pages (dist-studio/)"]
    OS["playground/ + strict Meta CSP + Dual Preview, CVD Sim, OKLCH Harmony Lab, 4x3 Export, 7-Format Import, 31-Theme Market Pro, Compare Arena & Pro Try"]
    StaticAPI["Static Platform API & SEO — catalog.json (v1), recipes/*.json, sitemap.xml (33 URLs), robots.txt, manifest.webmanifest, icon.svg"]
    ShareHash["Share Links (#r=v1.*) & .ab-pack.json — Private Assets Guarded"]
    OS --> ShareHash
    OS --> StaticAPI
  end

  subgraph Local["Local Studio — 127.0.0.1 Only (bin/preview.mjs)"]
    LS["HTTP Server — Host Allowlist + X-Frame-Options: DENY"]
    ReadOnly["GET /api/doctor-hints — Read-Only Diagnostics + Autostart Health"]
    Guard["POST /api/* Guard — Origin + X-AB-Studio-Token + JSON"]
    LS --> ReadOnly
    LS --> Guard
  end

  subgraph DesktopOps["Local Desktop Operations — Node.js Only"]
    CDP["src/adapters/cdp.mjs — Loopback HTTP & ws://127.0.0.1 Only"]
    Backup["src/adapters/backup.mjs — SHA-256 Named Snapshots + Rollback"]
    Bundle["src/adapters/export-bundle.mjs — SHA-256 Portable Setup Bundles"]
    Doctor["src/adapters/doctor.mjs & autostart.mjs — OS Fix-Hints & Autostart Status"]
    CodexTheme["src/adapters/antigravity/codex-theme.mjs — Marked Blocks + Lock"]
    Atomic["src/adapters/atomic-write.mjs — assertOutsideAppBundle()"]
  end

  ReadOnly --> Doctor
  Guard --> CDP
  Guard --> Backup
  Guard --> Bundle
  Guard --> CodexTheme
  Backup --> Atomic
  Bundle --> Atomic
  CodexTheme --> Atomic
```

- **Online Studio, Static Platform API & PWA ([`scripts/build-studio.mjs`](../scripts/build-studio.mjs), [`bin/studio-pages.mjs`](../bin/studio-pages.mjs))**: Compiled as static HTML/JS/CSS with `data-studio-mode="online"` and a strict CSP (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`). Studio's CVD accessibility simulator ([`playground/vision-sim.mjs`](../playground/vision-sim.mjs)) injects same-document SVG `<feColorMatrix>` filters via `createElementNS` (zero `innerHTML`, fully strict-CSP compliant). Each static build also emits **`catalog.json`** (`schemaVersion: 1` at `<shareBase>/catalog.json` with all 31 themes, swatches, WCAG scores, `#r=` share hashes, and CLI/Web Component snippets), normalized **`recipes/<slug>.json`** files, **33-URL `sitemap.xml`**, **`robots.txt`**, PWA **`manifest.webmanifest`**, **`icon.svg`**, and `<link rel="canonical">` + `<meta name="theme-color">` on every page. Desktop live-apply, named backup, bundle import/export, and inline doctor panels are absent; setup dialogs generate copyable local commands without contacting `localhost`.
- **Local Studio ([`bin/preview.mjs`](../bin/preview.mjs))**: Listens strictly on `127.0.0.1`, validates `Host` against `127.0.0.1:<port>` / `localhost:<port>`, injects a per-process token (`randomBytes(24)`) via `<meta name="ab-studio-token">`, serves read-only host diagnostics + autostart health on `GET /api/doctor-hints`, and requires matching `Origin`, `X-AB-Studio-Token`, and `application/json` on every `POST /api/*` mutation route (apply, uninstall, save, temporary inject, named backup/restore, `POST /api/export-bundle`, and `POST /api/import-bundle`). Static files are served only after `realpath` resolution inside allowlisted repository directories.
- **Desktop Operations**: `cdp.mjs` enforces loopback endpoints (`127.0.0.1`, `localhost`, `[::1]`), double URL/DOM checks, and zero leaked timeout timers (`withTimeoutSignal` clears every `setTimeout` and abort listener in `finally`); `doctor.mjs` & `autostart.mjs` (`getAutostartStatus`) compute read-only OS-specific fix hints and autostart health; `export-bundle.mjs` produces privacy-sanitized, SHA-256 verified portable desktop config bundles with dry-run per-host diffing and automatic pre-import backups; `launch.mjs` & `watch.mjs` validate arguments upfront and distinguish reachable-but-empty CDP sessions from unreachable ports; `backup.mjs` verifies SHA-256 checksums, refuses symlinks and path traversals, holds `.agent-bubbles.lock`, and rolls back atomically on error; `atomic-write.mjs` blocks writes inside `.app` bundles.

---

## 6. Repository Map

| Path | Role |
| --- | --- |
| [`src/core/`](../src/core/) | Engine (`engine.mjs`, terminal `destroyed` lifecycle), recipe normalization (`recipe.mjs`), registry (`registry.mjs`), schema validator (`validate.mjs`), WCAG 2.1 contrast auditor (`contrast.mjs`), structural recipe diff engine (`diff.mjs`), **7-format** external theme importer (`import-theme.mjs`), signal hub (`signals.mjs`), hardened slots (`slots.mjs`), prototype-safe share codec (`share.mjs`), **12-format** native theme exporter (`native-theme.mjs`), zero-dependency OKLCH color-harmony synthesizer (`harmony.mjs`), Node CSS/JS compiler (`compile.mjs`, `compile-options.mjs`, `inline-bundle.mjs`, `bundle-profile.mjs`). |
| [`src/web-component.mjs`](../src/web-component.mjs) | SSR-safe `<agent-bubbles-chat>` Custom Element (`agent-bubbles/web-component`) with 24 synchronous built-in recipes (all 11 Developer Classics incl. `harness-focus`, 6 flagship scenes, 7 presets), reactive attributes, contrast auditing, and an accessible Shadow DOM `role="region"` landmark with a customizable `aria-label` plus `forced-colors` / `prefers-contrast` / `prefers-reduced-motion` styles. |
| [`src/modules/`](../src/modules/) | Composable visual layers: `surface/`, `backdrop/` (5 ambient layers incl. polar `aurora` & `fireflies` + 9 particle/vista leaves), `typing-fx/` (11 effects incl. `aurora-ribbon`, `matrix-glyph` & `ink-ripple`), `ornaments/`, `mascot/`, shared `layer.mjs`, `visual.mjs`, and `theme.css`. |
| [`src/presets/`](../src/presets/) | 7 frozen built-in base presets (`imessage`, `winter-snow`, `qq-chibi`, `sakura-breeze`, `pixel-retro`, `cyber-neon`, `paper-journal`). |
| [`src/personas/`](../src/personas/) | Built-in persona metadata (`assets.mjs`), inline MIT vector chibi renderer (`chibi-svg.mjs`), and Node character pack loader (`index.mjs`). |
| [`src/skins/`](../src/skins/) & [`src/effects/`](../src/effects/) | Legacy skin lookup/CSS helpers and standalone effect controllers (`snow`, `frost`, `sakura`, `sparkle`). |
| [`src/adapters/`](../src/adapters/) | Host controller (`attach-host.mjs`), host registry (`hosts.mjs`), desktop adapters (`antigravity/`, `codex/`, `dsh/`), **12-site** browser extension adapter (`browser/`), generic web adapter (`generic/`), and Node desktop operations (`cdp.mjs`, `backup.mjs`, `export-bundle.mjs`, `atomic-write.mjs`, `doctor.mjs` with OS fix-hints, `launch.mjs`, `watch.mjs`, `autostart.mjs` with `getAutostartStatus`). |
| [`flake.nix`](https://github.com/Fly-Pluche/agent-bubbles/blob/main/flake.nix) & [`packaging/`](https://github.com/Fly-Pluche/agent-bubbles/blob/main/packaging/README.md) | Repo-level cross-platform packaging (excluded from the npm tarball): Nix Flake (`nix run github:Fly-Pluche/agent-bubbles -- doctor`), Homebrew Formula (`packaging/homebrew/agent-bubbles.rb`), and Scoop Manifest (`packaging/scoop/agent-bubbles.json`). |
| [`types/`](../types/) & [`schemas/`](../schemas/) | Full TypeScript declarations (`types/index.d.ts`) and JSON Schema Draft 2020-12 (`schemas/recipe.schema.json`). |
| [`extension/`](../extension/) | Chrome / Edge / Firefox MV3 extension source (`manifest.json`, `controller.mjs`, `recipe-import.mjs`, `popup.*`, `i18n.mjs`, `icons.mjs`) covering **12 web chat hosts**, 31 themes, Live Mini-Chat Preview with a live WCAG 2.1 pill, active-tab host compatibility pill, 12-theme Saved Custom Recipes library (Rename / Copy `#r=` / Delete), full keyboard navigation, Fine-Tune Mini-Studio, and `#r=` share paste/copy. |
| [`playground/`](../playground/) | Studio with **Side-by-Side Dark & Light Dual-Mode Preview** (`dual-preview.*`), **Live CVD Color-Vision Accessibility Simulator** (`vision-sim.*`, CSP-safe SVG `<feColorMatrix>`), **31-Theme Market** (bespoke `covers/*.svg` for all 11 Developer Classics) + **Live 3-Theme Compare Arena** (`market-compare.*` with shareable `?compare=` links), **7-Format IDE & Terminal Theme Importer** (`import-ide.*` with 6 one-click samples), **Interactive Theme Mixer & Visual Recipe Diff** (`theme-mixer.*`), **`?` Shortcuts Modal + `.ab-pack.json` Packs + README Badge** (`shortcuts-help.*`), **12-Format 4×3 Export Colors Hub**, **Local Studio Setup Pro** (`setup.*` with portable bundles & autostart badge), **Try Page Pro Showcase** (`try.*`: `#try-fx` live Typing FX switcher, `#try-wcag` live WCAG badge, `#try-snippet-dialog` 1-click Quick-Use snippets, `[`/`]` & `j`/`k` 31-theme keyboard nav, Before/After split curtain, 5-aspect Share Cards + Copy PNG), universal `⌘K` Command Palette, Harmonious Remix, **OKLCH Seed Color Harmony Lab** (`harmony-lab.*`, `#open-harmony-lab`), Market Pro Discovery (live WCAG badges, contrast / A → Z sorting, Copy CLI, `/` search, `?q`/`?cat`/`?sort`/`?mode` URL sync), live WCAG contrast pills, and `forced-colors` / `prefers-contrast` / `prefers-reduced-motion` support across every surface. |
| [`bin/`](../bin/) & [`scripts/`](../scripts/) | CLI (`bin/cli.mjs` with `sync`, `apply`, `info`, `themes` + truecolor ANSI `themes --preview <id>`, **7-format** `import-theme`, OKLCH `generate-theme` (`--preview` / `--out` / `--export-all`), `diff`, `validate`, `audit`, `init-theme`, `export-css`, **12-format** `export-native` + `--all <dir>` batch export, `export-bundle`, `import-bundle`, `autostart-status`, `doctor --fix-hint`, `bench`, desktop commands), Local Studio server (`bin/preview.mjs`), static page / `catalog.json` / `sitemap.xml` / `robots.txt` / PWA manifest builder (`bin/studio-pages.mjs`, `scripts/build-studio.mjs`), Chromium/Firefox MV3 extension builder & pure-Node CRC-verified zipper (`scripts/build-extension.mjs`, `scripts/package-extension.mjs`), and reproducible benchmark suite (`scripts/benchmark.mjs`). |
| [`examples/`](../examples/) & [`tests/`](../tests/) | Complete **16-entry examples catalog** ([`examples/README.md`](../examples/README.md)): **24 curated recipe JSON files** (`examples/recipes/`, incl. 11 Developer Classics), Next.js 15 App Router starter (`examples/nextjs-app-router/`), Vercel AI SDK `useChat` starter (`examples/vercel-ai-sdk-starter/`), React 19 starter (`examples/react-starter/`), Vue 3 starter (`examples/vue-starter/`), Svelte 5 starter (`examples/svelte-starter/`), SolidJS starter (`examples/solid-starter/`), Astro 4/5 island starter (`examples/astro-starter/`), Tailwind CSS v4 starter (`examples/tailwind-v4-starter/`), Open WebUI / LibreChat / LobeChat CSS generator (`examples/open-webui-theme/`), `<agent-bubbles-chat>` demo (`examples/web-component-demo/`), Web SDK embed demo (`examples/web-embed/`), host integration & character pack examples, synthetic desktop/browser fixtures, and **79 test files** (`node:test`, Headless Chromium E2E, security/a11y audit, `tests/core-edge-cases-hardening.test.mjs`, `tests/studio-static-platform.test.mjs`, `tests/studio-vision-sim.test.mjs`, and `tests/engine-stress-and-leaks.test.mjs` 500-mutation fuzz + 20-cycle zero-leak stress proof). |

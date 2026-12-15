# Performance Benchmarks & Security / Accessibility Conformance

Agent Bubbles ships with a zero-dependency, reproducible Node.js benchmark suite ([`scripts/benchmark.mjs`](../scripts/benchmark.mjs)) — wired to `npm run bench` and `agent-bubbles bench` — plus an automated security & accessibility conformance test gate ([`tests/a11y-security-audit.test.mjs`](../tests/a11y-security-audit.test.mjs)) and a fuzz + zero-leak Headless Chromium stress suite ([`tests/engine-stress-and-leaks.test.mjs`](../tests/engine-stress-and-leaks.test.mjs)). Every metric below was measured directly on this repository without external libraries or synthetic mocks.

---

## Reproducing These Numbers

Requires **Node.js `>= 22.13.0`** (zero `npm install` needed):

```bash
# Default Markdown report (~2 s) via npm script, CLI, or direct script
npm run bench
node bin/cli.mjs bench
node scripts/benchmark.mjs

# Machine-readable JSON output for CI regression tracking
node bin/cli.mjs bench --json
node scripts/benchmark.mjs --json

# Custom base iteration count
node bin/cli.mjs bench --iterations 500
node scripts/benchmark.mjs --iterations 500

# Automated security, browser-safety, MV3 CSP, and WCAG 2.1 AA conformance gate
node --test --test-concurrency=1 tests/a11y-security-audit.test.mjs

# 500-mutation fuzz & 20-cycle Headless Chromium zero-leak stress proof
node --test --test-concurrency=1 tests/engine-stress-and-leaks.test.mjs
```

Programmatic import:

```js
import { runBenchmarks } from './scripts/benchmark.mjs';

const report = await runBenchmarks({ iterations: 2000 });
console.log(report.hotPaths, report.bundles);
```

---

## Measurement Environment

| Field | Measured Value |
| --- | --- |
| Package | `agent-bubbles@0.1.0` (commit `b456ade`, pre-0.2.0 snapshot) |
| Node.js | `v22.22.1` |
| OS / Architecture | `darwin arm64` (macOS, Apple M2, 8 cores) |
| Command | `npm run bench` (`node scripts/benchmark.mjs`) |
| Base Iterations | `2000` (with proportional scaling for async share codec, 31-theme catalog sweep, flagship engine sweeps, and full bundle builds) |
| Bundle Comparison Preset | `qq-chibi` (exercises surface, `sparkles` typing FX, persona ornaments, and mascot assets) |
| Total Suite Wall Time | `2490.4 ms` |

---

## 1. Core Hot-Path Latency & Throughput

All micro-benchmarks rotate across the full **31-theme catalog** (`THEME_PAGES` — 7 built-in presets + 24 curated example recipes, including all 11 Developer Classics led by `harness-focus`) after a JIT warmup phase, timed with `node:perf_hooks` (`performance.now()`).

| Operation | Iterations | Mean (µs/op) | Throughput (ops/sec) | Notes |
| --- | ---: | ---: | ---: | --- |
| `normalizeRecipe (strict)` | 2,000 | 13.32 | 75,062.0 | Rotating across 31 catalog recipes |
| `validateRecipe (strict)` | 2,000 | 24.30 | 41,147.6 | Strict schema + prototype/URL/ReDoS safety across 31 recipes |
| `auditRecipeContrast (dark+light)` | 2,000 | 58.85 | 16,993.1 | WCAG 2.1 luminance & contrast across user, assistant, composer, nameplate |
| `encodeShareRecipe + decodeShareRecipe` | 400 | 321.38 | 3,111.6 | Native `deflate-raw` round-trip; avg share hash **775 B** (range **704–814 B**) |
| `Full 31-theme catalog validate + contrast sweep` | 100 | 2,211.24 | 452.2 | **2.211 ms/sweep** (31/31 strict valid, 31/31 WCAG AA+, min **4.80:1**) |

### Flagship Engines (OKLCH Harmony, 12-Format Export & 7-Format Import)

| Workload | Iterations | Mean Latency | Throughput | Notes |
| --- | ---: | ---: | ---: | --- |
| `generateHarmonyTheme (AA, dark+light)` | 80 | 585.44 µs/op | 1,708.1 ops/sec | Rotating 6 rules × 6 vibes (6/6 WCAG AA, min **5.57:1**) |
| `generateHarmonyTheme (AAA, dark+light)` | 80 | 583.21 µs/op | 1,714.6 ops/sec | Rotating 6 rules × 6 vibes (6/6 WCAG AAA, min **7.32:1**) |
| `exportNativeTheme (all 12 formats)` | 100 | 1.505 ms/sweep | 664.3 sweeps/sec | `catppuccin-mocha`, all 12 formats, 16 KB total |
| `importExternalTheme (all 7 formats, auto-detect)` | 80 | 1.152 ms/sweep | 867.9 sweeps/sec | 7/7 auto-detected, 7/7 WCAG AA+, min **4.66:1** |

### Highlights

- **Sub-100 µs live editing loop**: `normalizeRecipe` (13.32 µs), `validateRecipe` (24.30 µs), and dual-mode `auditRecipeContrast` (58.85 µs) together run in **~0.096 ms** — over **170× faster than a single 16.6 ms 60 fps frame budget**, allowing Studio's **Side-by-Side Dark & Light Dual-Mode Preview**, the **Live CVD Accessibility Simulator**, the **OKLCH Seed Color Harmony Lab** (6 live harmony variants per seed), the Market Pro live WCAG badges on all 31 cards, the Extension live WCAG pill, the Market **3-Theme Compare Arena**, Theme Mixer, the 7-format IDE/Terminal Importer, Try Page Pro live WCAG badges, the Extension Fine-Tune Mini-Studio, and `<agent-bubbles-chat>` to validate and contrast-audit every live change synchronously.
- **Compact URL share hashes**: Compressing normalized recipes with Web Streams `deflate-raw` produces **~775 B** share hashes (704–814 B across all 31 themes), fitting comfortably in URL fragments at ~3,112 round-trips/sec.
- **Instant CI catalog gate**: Strictly validating and dual-mode contrast-auditing the entire **31-theme catalog** completes in **2.21 ms** (452.2 sweeps/sec).

---

## 2. Bundle Size & Compilation Latency (`qq-chibi`)

Exact UTF-8 raw sizes and `zlib.gzipSync(..., { level: 9 })` compressed sizes comparing the three compilation profiles across all four supported hosts (`generic`, `antigravity`, `codex`, `dsh`):

- **Default (`builtin-chibi`)**: Full runtime with bundled WebP chibi portraits and DeepSeek WebP ornament tail.
- **Lean Pure SVG (`--lean --mascot builtin-svg`)**: Dead-effect pruned IIFE + inline procedural SVG portraits and pure-SVG ornaments (**0 `data:image/webp`** bytes in both CSS and JS).
- **Lean Mascot Off (`--lean --mascot off`)**: Dead-effect pruned IIFE with mascot layer omitted (**0 `data:image/webp`**).

| Target | Profile | CSS Raw / Gzip (KB) | JS Raw / Gzip (KB) | Combined Raw / Gzip (KB) | Size Delta vs Default | WebP Assets | Compile CSS / JS (ms) |
| --- | --- | ---: | ---: | ---: | ---: | :---: | ---: |
| `generic` | Default (`builtin-chibi`) | 90.32 / 22.39 | 306.98 / 170.80 | 397.31 / 193.19 | baseline | Yes | 0.40 / 5.14 |
| `generic` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 85.07 / 17.69 | 103.11 / 30.28 | 188.17 / 47.97 | **-52.6%** (**-75.2% gz**) | 0 | 0.52 / 2.02 |
| `generic` | Lean Mascot Off (`--lean --mascot off`) | 85.07 / 17.69 | 92.13 / 25.86 | 177.20 / 43.54 | **-55.4%** (**-77.5% gz**) | 0 | 0.42 / 1.95 |
| `antigravity` | Default (`builtin-chibi`) | 95.90 / 23.53 | 312.47 / 172.22 | 408.38 / 195.75 | baseline | Yes | 0.36 / 4.96 |
| `antigravity` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 90.65 / 18.83 | 108.60 / 31.76 | 199.25 / 50.59 | **-51.2%** (**-74.2% gz**) | 0 | 0.56 / 2.01 |
| `antigravity` | Lean Mascot Off (`--lean --mascot off`) | 90.65 / 18.83 | 97.62 / 27.32 | 188.27 / 46.15 | **-53.9%** (**-76.4% gz**) | 0 | 0.52 / 1.82 |
| `codex` | Default (`builtin-chibi`) | 97.78 / 23.61 | 313.52 / 172.58 | 411.30 / 196.19 | baseline | Yes | 0.35 / 4.55 |
| `codex` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 92.53 / 18.91 | 109.64 / 32.19 | 202.17 / 51.10 | **-50.8%** (**-74.0% gz**) | 0 | 0.44 / 1.94 |
| `codex` | Lean Mascot Off (`--lean --mascot off`) | 92.53 / 18.91 | 98.67 / 27.74 | 191.19 / 46.65 | **-53.5%** (**-76.2% gz**) | 0 | 0.49 / 1.80 |
| `dsh` | Default (`builtin-chibi`) | 94.43 / 23.30 | 313.22 / 172.50 | 407.65 / 195.80 | baseline | Yes | 0.32 / 4.52 |
| `dsh` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 89.17 / 18.61 | 109.34 / 32.10 | 198.52 / 50.71 | **-51.3%** (**-74.1% gz**) | 0 | 0.41 / 1.86 |
| `dsh` | Lean Mascot Off (`--lean --mascot off`) | 89.17 / 18.61 | 98.37 / 27.67 | 187.54 / 46.28 | **-54.0%** (**-76.4% gz**) | 0 | 0.43 / 1.83 |

### Why Lean Pure-SVG Saves ~74–75% Gzipped

1. **Zero embedded WebP payloads on pure-MIT SVG builds**: Switching from `builtin-chibi` to `--mascot builtin-svg` removes all base64 WebP portrait assets from the runtime bundle and strips the `/* ab-webp-only:start */ ... /* ab-webp-only:end */` DeepSeek WebP tail block from CSS, saving **~209.1 KB raw (~145.2 KB gzipped)** on every target while keeping full vector companion portraits. Default v0.2.0 npm tarballs (`< 1 MB` compressed), Online Studio builds, and MV3 extension builds ship the 13 credited `builtin-chibi` portraits (~157 KB, credited in `ATTRIBUTION.md`) with automatic fallback to `builtin-svg` if `.webp` files are absent; pass `--mascot builtin-svg --lean` whenever a 100% pure-MIT zero-WebP bundle is required.
2. **Static dead-effect pruning**: `--lean` uses `leanModuleIds()` inside `src/core/inline-bundle.mjs` to omit unused backdrop vistas, typing FX leaves (including `aurora-ribbon`, `matrix-glyph`, and `ink-ripple`), and ornament painters directly during pure-Node ESM linking.
3. **Zero-bundler compilation speed**: Generating standalone CSS takes **0.32–0.56 ms** and linking the full self-contained IIFE runtime takes **1.80–5.14 ms** without webpack, Rollup, or esbuild.

---

## 3. Automated Security & Accessibility Conformance Gates

All invariants below are continuously verified by [`tests/a11y-security-audit.test.mjs`](../tests/a11y-security-audit.test.mjs) (8/8 passing):

| Gate | Scope Audited | Enforced Invariant | Status |
| --- | --- | --- | :---: |
| **Browser-Safety Graph** | `src/core/{recipe,engine,contrast,validate,share}.mjs`, `src/web-component.mjs`, all `playground/*.mjs` (**27**, incl. `harmony-lab.mjs` → `src/core/harmony.mjs`, `vision-sim.mjs`, `dual-preview.mjs`, `market-compare.mjs`, `theme-mixer.mjs` → `src/core/diff.mjs`, `import-ide.mjs` → `src/core/import-theme.mjs`, `shortcuts-help.mjs`), all browser `extension/*.mjs` (**5**, incl. `auto-apply.mjs`) (+ build-generated extension `catalog.mjs`) | Strictly **0** `node:*` imports anywhere in the transitive browser dependency graph; build-only `extension/icons.mjs` is never imported by browser code or shipped in extension builds. | PASS |
| **Static Security Sink Audit** | All `.mjs` files across `src/`, `playground/`, `extension/`, and `bin/` | Strictly **0** `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write(`, `eval(`, or `new Function(` sinks anywhere in the repository (enforced permanently with comment/string-safe scanning and self-tests). | PASS |
| **MV3 Least-Privilege & CSP** | Both `buildExtension({ target: 'chromium' })` and `buildExtension({ target: 'firefox' })` builds (covering all **12 AI web chat hosts** and **31 themes**) | Exact required permissions `["activeTab", "scripting", "storage"]`; **0** default `host_permissions`, exact 12-origin `optional_host_permissions`, **0** `<all_urls>`, **0** static `content_scripts`, **0** background service workers; strict CSP (`default-src 'self'; script-src 'self'; connect-src 'none'; object-src 'none'`, zero `unsafe-eval`/`unsafe-inline`); Firefox declares `data_collection_permissions.required: ["none"]`. | PASS |
| **WCAG 2.1 AA Contrast** | All **7** built-in presets, all **31** `THEME_PAGES`, and all **24** `examples/recipes/*.json` | **100% pass** (`ok: true`, `minRatio >= 4.5`) in **both** `dark` and `light` modes across user bubble, assistant bubble, composer, nameplate, and custom accents; lowest catalog contrast ratio is **4.80:1**. All 24 example recipes pass `validateRecipe(..., { strict: true })` with 0 errors and 0 warnings. | PASS |
| **Reduced Motion Compliance** | All **10** `src/modules/**/*.css` (incl. `status-signal.css`), **17** `playground/*.css`, and `extension/popup.css` | Every stylesheet with `@keyframes` / `animation` respects `prefers-reduced-motion` via explicit `@media (prefers-reduced-motion: ...)` rules or runtime `manageLayer()` layer hiding, verified alongside `signals.mjs`. | PASS |
| **High-Contrast CSS Audit** | Playground stylesheets across Studio, Market, Compare Arena, Setup, and dialogs | Full coverage of `@media (forced-colors: active)` (swatch-only `forced-color-adjust: none`), `@media (prefers-contrast: more)`, and `@media (prefers-reduced-motion: reduce)`. | PASS |
| **HTML Entrypoint Accessibility** | `playground/index.html`, `playground/market.html`, `playground/try.html`, `extension/popup.html` (plus rendered `marketPage()` / `themePage()`) | Valid `lang` attribute on `<html>`, non-empty `<title>`, `<main>` landmark, and accessible `aria-label` / `aria-labelledby` coverage on every icon-only `<button>`. | PASS |
| **Benchmark Smoke Regression Gate** | `runBenchmarks({ iterations: 50 })` | Every timing, throughput, and byte metric is a finite positive number; for every target, `lean-svg` is strictly smaller than `default-chibi` (raw & gzipped) with **0 `data:image/webp`**, and `lean-off` is strictly smaller than `lean-svg`. | PASS |

---

## 4. Fuzzing, Core/CDP Hardening & Zero-Leak Chromium Stress Proof

Beyond unit and E2E suites across all **79 test files** (`npm test`), [`tests/engine-stress-and-leaks.test.mjs`](../tests/engine-stress-and-leaks.test.mjs), [`tests/core-edge-cases-hardening.test.mjs`](../tests/core-edge-cases-hardening.test.mjs), and [`tests/import-theme.test.mjs`](../tests/import-theme.test.mjs) continuously verify engine stability, adversarial hardening, terminal round-trip symmetry, and teardown hygiene:

| Verification Suite | Workload | Verified Invariants | Status |
| --- | --- | --- | :---: |
| **Node 500-Mutation Fuzz** | **500 randomized recipe mutations** (360 valid boundary combinations + 140 edge-case / hostile inputs) rotating across all **31 catalog themes**, all **11 typing FX**, all **5 ambient layers**, all **9 particle backdrops**, custom `modelBindings`, inline assets, `validateRecipe`, `auditRecipeContrast`, `diffRecipes`, and `encodeShareRecipe` / `decodeShareRecipe` | **0** unhandled throws, **0** prototype pollution (`Object.prototype` unchanged, `DEFAULT_RECIPE` / `REGISTRY` / `BUILTIN_PRESETS` frozen), valid round-trip codec & diff invariants on every mutation. | PASS |
| **Chromium 20-Cycle Zero-Leak Stress** | **Phase A**: rapid live hot-swap across all **31 themes**, all **11 typing FX** with real caret/rim typing & send bursts, all **5 ambient layers**, plus dark/light/zen/quiet/reduced-motion/visibility toggles. **Phase B**: **20 consecutive `mount()` → rapid-typing → `destroy()` cycles** (including idempotent double `destroy()`, post-destroy input/shortcut events, and pending timer flushes) | Strictly **0** leaked `[data-ab-managed]` / `[data-ab-slot]` / `[data-ab-runtime]` nodes, **`±0`** DOM element & total node count drift vs. pre-mount baseline, exact restoration of root/body/host attributes & inline CSS variables, bounded typing-FX mote cap (`<= 34`), and **0** console/uncaught/CDP errors. | PASS |
| **Core & CDP Edge-Case Hardening** | `tests/core-edge-cases-hardening.test.mjs`: hostile share payloads (`__proto__`/`constructor`/`prototype`, unpadded base64url), post-`destroy()` terminal engine calls, detached/duplicate managed slots, scroll-anchor containment/visibility edge cases, and CDP timeout/abort sweeps | Prototype-pollution rejected at any depth; terminal `destroyed` lifecycle prevents post-teardown mutations; orphaned/duplicate slots purged; scroll anchor safely preserved; **0** leaked CDP timeout timers (`withTimeoutSignal`). | PASS |
| **186/186 Terminal Round-Trip Symmetry** | `tests/import-theme.test.mjs`: all **31 catalog themes** × **3 terminal formats** (`ghostty`, `kitty`, `alacritty`) × **2 modes** (`dark`, `light`) = **186** export → auto-detect → import round-trips (plus VS Code, Zed, Base16, CSS/Tailwind round-trips & ReDoS/injection defense) | **186/186** exact format auto-detection, strict `ThemeRecipe v2` schema validity, and WCAG 2.1 AA+ contrast conformance on every round-tripped recipe. | PASS |

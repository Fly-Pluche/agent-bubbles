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
| Package | `agent-bubbles@0.1.0` (commit `149a69a`) |
| Node.js | `v22.22.1` |
| OS / Architecture | `darwin arm64` (macOS, Apple M2, 8 cores) |
| Command | `node scripts/benchmark.mjs` |
| Base Iterations | `2000` (with proportional scaling for async share codec, 30-theme catalog sweep, and full bundle builds) |
| Bundle Comparison Preset | `qq-chibi` (exercises surface, `sparkles` typing FX, persona ornaments, and mascot assets) |
| Total Suite Wall Time | `1922.4 ms` |

---

## 1. Core Hot-Path Latency & Throughput

All micro-benchmarks rotate across the full **30-theme catalog** (`THEME_PAGES` — 7 built-in presets + 23 curated example recipes, including all 10 Developer Classics) after a JIT warmup phase, timed with `node:perf_hooks` (`performance.now()`).

| Operation | Iterations | Mean (µs/op) | Throughput (ops/sec) | Notes |
| --- | ---: | ---: | ---: | --- |
| `normalizeRecipe (strict)` | 2,000 | 12.84 | 77,903.1 | Rotating across 30 catalog recipes |
| `validateRecipe (strict)` | 2,000 | 25.12 | 39,804.9 | Strict schema + prototype/URL/ReDoS safety across 30 recipes |
| `auditRecipeContrast (dark+light)` | 2,000 | 52.43 | 19,071.6 | WCAG 2.1 luminance & contrast across user, assistant, composer, nameplate |
| `encodeShareRecipe + decodeShareRecipe` | 400 | 318.43 | 3,140.4 | Native `deflate-raw` round-trip; avg share hash **760.6 B** (range **688–798 B**) |
| `Full 30-theme catalog validate + contrast sweep` | 100 | 1,958.18 | 510.7 | **1.958 ms/sweep** (30/30 strict valid, 30/30 WCAG AA+, min **4.80:1**) |

### Highlights

- **Sub-100 µs live editing loop**: `normalizeRecipe` (12.84 µs), `validateRecipe` (25.12 µs), and dual-mode `auditRecipeContrast` (52.43 µs) together run in **~0.090 ms** — over **180× faster than a single 16.6 ms 60 fps frame budget**, allowing Studio's **Side-by-Side Dark & Light Dual-Mode Preview**, the Market **3-Theme Compare Arena**, Theme Mixer, the IDE Theme Importer, the Extension Fine-Tune Mini-Studio, and `<agent-bubbles-chat>` to validate and contrast-audit every live change synchronously.
- **Compact URL share hashes**: Compressing normalized recipes with Web Streams `deflate-raw` produces **~760.6 B** share hashes (688–798 B across all 30 themes), fitting comfortably in URL fragments at ~3,140 round-trips/sec.
- **Instant CI catalog gate**: Strictly validating and dual-mode contrast-auditing the entire **30-theme catalog** completes in **1.96 ms** (510.7 sweeps/sec).

---

## 2. Bundle Size & Compilation Latency (`qq-chibi`)

Exact UTF-8 raw sizes and `zlib.gzipSync(..., { level: 9 })` compressed sizes comparing the three compilation profiles across all four supported hosts (`generic`, `antigravity`, `codex`, `dsh`):

- **Default (`builtin-chibi`)**: Full runtime with bundled WebP chibi portraits and DeepSeek WebP ornament tail.
- **Lean Pure SVG (`--lean --mascot builtin-svg`)**: Dead-effect pruned IIFE + inline procedural SVG portraits and pure-SVG ornaments (**0 `data:image/webp`** bytes in both CSS and JS).
- **Lean Mascot Off (`--lean --mascot off`)**: Dead-effect pruned IIFE with mascot layer omitted (**0 `data:image/webp`**).

| Target | Profile | CSS Raw / Gzip (KB) | JS Raw / Gzip (KB) | Combined Raw / Gzip (KB) | Size Delta vs Default | WebP Assets | Compile CSS / JS (ms) |
| --- | --- | ---: | ---: | ---: | ---: | :---: | ---: |
| `generic` | Default (`builtin-chibi`) | 82.80 / 21.12 | 300.77 / 169.38 | 383.58 / 190.50 | baseline | Yes | 0.30 / 4.71 |
| `generic` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 77.55 / 16.41 | 96.90 / 28.83 | 174.45 / 45.24 | **-54.5%** (**-76.3% gz**) | 0 | 0.31 / 1.91 |
| `generic` | Lean Mascot Off (`--lean --mascot off`) | 77.55 / 16.41 | 85.92 / 24.38 | 163.47 / 40.79 | **-57.4%** (**-78.6% gz**) | 0 | 0.30 / 1.77 |
| `antigravity` | Default (`builtin-chibi`) | 88.38 / 22.26 | 306.26 / 170.82 | 394.65 / 193.08 | baseline | Yes | 0.28 / 4.72 |
| `antigravity` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 83.13 / 17.56 | 102.39 / 30.30 | 185.52 / 47.86 | **-53.0%** (**-75.2% gz**) | 0 | 0.34 / 1.87 |
| `antigravity` | Lean Mascot Off (`--lean --mascot off`) | 83.13 / 17.56 | 91.41 / 25.85 | 174.54 / 43.41 | **-55.8%** (**-77.5% gz**) | 0 | 0.39 / 1.75 |
| `codex` | Default (`builtin-chibi`) | 90.26 / 22.33 | 307.31 / 171.20 | 397.57 / 193.53 | baseline | Yes | 0.27 / 4.43 |
| `codex` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 85.01 / 17.64 | 103.43 / 30.74 | 188.44 / 48.37 | **-52.6%** (**-75.0% gz**) | 0 | 0.32 / 1.81 |
| `codex` | Lean Mascot Off (`--lean --mascot off`) | 85.01 / 17.64 | 92.46 / 26.30 | 177.46 / 43.93 | **-55.4%** (**-77.3% gz**) | 0 | 0.34 / 1.68 |
| `dsh` | Default (`builtin-chibi`) | 86.91 / 22.04 | 307.01 / 171.10 | 393.92 / 193.14 | baseline | Yes | 0.28 / 4.39 |
| `dsh` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 81.65 / 17.33 | 103.13 / 30.64 | 184.79 / 47.98 | **-53.1%** (**-75.2% gz**) | 0 | 0.35 / 1.79 |
| `dsh` | Lean Mascot Off (`--lean --mascot off`) | 81.65 / 17.33 | 92.16 / 26.22 | 173.82 / 43.56 | **-55.9%** (**-77.4% gz**) | 0 | 0.31 / 1.72 |

### Why Lean Pure-SVG Saves ~75–76% Gzipped

1. **Zero embedded WebP payloads**: Switching from `builtin-chibi` to `--mascot builtin-svg` removes all base64 WebP portrait assets from the runtime bundle and strips the `/* ab-webp-only:start */ ... /* ab-webp-only:end */` DeepSeek WebP tail block from CSS, saving **~209.1 KB raw (~145.2 KB gzipped)** on every target while keeping full vector companion portraits.
2. **Static dead-effect pruning**: `--lean` uses `leanModuleIds()` inside `src/core/inline-bundle.mjs` to omit unused backdrop vistas, typing FX leaves (including `aurora-ribbon`, `matrix-glyph`, and `ink-ripple`), and ornament painters directly during pure-Node ESM linking.
3. **Zero-bundler compilation speed**: Generating standalone CSS takes **0.27–0.39 ms** and linking the full self-contained IIFE runtime takes **1.68–4.72 ms** without webpack, Rollup, or esbuild.

---

## 3. Automated Security & Accessibility Conformance Gates

All invariants below are continuously verified by [`tests/a11y-security-audit.test.mjs`](../tests/a11y-security-audit.test.mjs) (7/7 passing):

| Gate | Scope Audited | Enforced Invariant | Status |
| --- | --- | --- | :---: |
| **Browser-Safety Graph** | `src/core/{recipe,engine,contrast,validate,share}.mjs`, `src/web-component.mjs`, all `playground/*.mjs` (**25**, incl. `dual-preview.mjs`, `market-compare.mjs`, `theme-mixer.mjs` → `src/core/diff.mjs`, `import-ide.mjs` → `src/core/import-theme.mjs`, `shortcuts-help.mjs`), all browser `extension/*.mjs` (**4**) — **85 transitive source modules** (+ build-generated extension `catalog.mjs`) | Strictly **0** `node:*` imports anywhere in the transitive browser dependency graph; build-only `extension/icons.mjs` is never imported by browser code or shipped in extension builds. | PASS |
| **Static Security Sink Audit** | All **118** `.mjs` files across `src/` (**88**), `playground/` (**25**), and `extension/` (**5**) | Strictly **0** `eval(`, `new Function(`, `document.write(`, `outerHTML`, or `insertAdjacentHTML`; strictly **0** `innerHTML` in `src/`, `extension/`, `dual-preview.mjs`, and `market-compare.mjs`; the 3 audited static dialog/card templates in `playground/` allow only verified static/enum expressions with zero untrusted input. | PASS |
| **MV3 Least-Privilege & CSP** | Both `buildExtension({ target: 'chromium' })` and `buildExtension({ target: 'firefox' })` builds (covering all **12 AI web chat hosts** and **30 themes**) | Exact permissions `["activeTab", "scripting", "storage"]`; **0** `host_permissions`, **0** `<all_urls>`, **0** `content_scripts`, **0** background service workers; strict CSP (`default-src 'self'; script-src 'self'; connect-src 'none'; object-src 'none'`, zero `unsafe-eval`/`unsafe-inline`); Firefox declares `data_collection_permissions.required: ["none"]`. | PASS |
| **WCAG 2.1 AA Contrast** | All **7** built-in presets, all **30** `THEME_PAGES`, and all **23** `examples/recipes/*.json` | **100% pass** (`ok: true`, `minRatio >= 4.5`) in **both** `dark` and `light` modes across user bubble, assistant bubble, composer, nameplate, and custom accents; lowest catalog contrast ratio is **4.80:1**. All 23 example recipes pass `validateRecipe(..., { strict: true })` with 0 errors and 0 warnings. | PASS |
| **Reduced Motion Compliance** | All **9** `src/modules/**/*.css`, **15** `playground/*.css` (incl. `dual-preview.css`, `market-compare.css`, `import-ide.css`, `shortcuts-help.css`), and `extension/popup.css` | Every stylesheet with `@keyframes` / `animation` respects `prefers-reduced-motion` via explicit `@media (prefers-reduced-motion: ...)` rules (`backdrop.css`, `mascot.css`, `typing-fx.css`, `command-palette.css`, `dual-preview.css`, `market-compare.css`, `theme-mixer.css`, `import-ide.css`, `shortcuts-help.css`, `popup.css`, etc.) or runtime `manageLayer()` layer hiding (`flagship.css` / `ornaments.css`), verified alongside `signals.mjs`. | PASS |
| **HTML Entrypoint Accessibility** | `playground/index.html`, `playground/market.html`, `playground/try.html`, `extension/popup.html` (plus rendered `marketPage()` / `themePage()`) | Valid `lang` attribute on `<html>`, non-empty `<title>`, `<main>` landmark, and accessible `aria-label` / `aria-labelledby` coverage on every icon-only `<button>`. | PASS |
| **Benchmark Smoke Regression Gate** | `runBenchmarks({ iterations: 50 })` | Every timing, throughput, and byte metric is a finite positive number; for every target, `lean-svg` is strictly smaller than `default-chibi` (raw & gzipped) with **0 `data:image/webp`**, and `lean-off` is strictly smaller than `lean-svg`. | PASS |

---

## 4. Fuzzing & Zero-Leak Chromium Stress Proof

Beyond unit and E2E suites across all **64 test files** (`npm test`), [`tests/engine-stress-and-leaks.test.mjs`](../tests/engine-stress-and-leaks.test.mjs) continuously verifies engine stability and teardown hygiene under sustained adversarial load (2/2 passing in ~1.9 s):

| Stress Suite | Workload | Verified Invariants | Status |
| --- | --- | --- | :---: |
| **Node 500-Mutation Fuzz** | **500 randomized recipe mutations** (360 valid boundary combinations + 140 edge-case / hostile inputs) rotating across all **30 catalog themes**, all **11 typing FX**, all **5 ambient layers**, all **9 particle backdrops**, custom `modelBindings`, inline assets, `validateRecipe`, `auditRecipeContrast`, `diffRecipes`, and `encodeShareRecipe` / `decodeShareRecipe` | **0** unhandled throws, **0** prototype pollution (`Object.prototype` unchanged, `DEFAULT_RECIPE` / `REGISTRY` / `BUILTIN_PRESETS` frozen), valid round-trip codec & diff invariants on every mutation. | PASS |
| **Chromium 20-Cycle Zero-Leak Stress** | **Phase A**: rapid live hot-swap across all **30 themes**, all **11 typing FX** with real caret/rim typing & send bursts, all **5 ambient layers**, plus dark/light/zen/quiet/reduced-motion/visibility toggles. **Phase B**: **20 consecutive `mount()` → rapid-typing → `destroy()` cycles** (including idempotent double `destroy()`, post-destroy input/shortcut events, and pending timer flushes) | Strictly **0** leaked `[data-ab-managed]` / `[data-ab-slot]` / `[data-ab-runtime]` nodes, **`±0`** DOM element & total node count drift vs. pre-mount baseline, exact restoration of root/body/host attributes & inline CSS variables, bounded typing-FX mote cap (`<= 34`), and **0** console/uncaught/CDP errors. | PASS |

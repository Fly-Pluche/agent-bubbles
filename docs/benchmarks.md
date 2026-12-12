# Performance Benchmarks & Security / Accessibility Conformance

Agent Bubbles ships with a zero-dependency, reproducible Node.js benchmark suite ([`scripts/benchmark.mjs`](../scripts/benchmark.mjs)) — wired to `npm run bench` and `agent-bubbles bench` — plus an automated security & accessibility conformance test gate ([`tests/a11y-security-audit.test.mjs`](../tests/a11y-security-audit.test.mjs)). Every metric below was measured directly on this repository without external libraries or synthetic mocks.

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
| Package | `agent-bubbles@0.1.0` (commit `1eb601c`) |
| Node.js | `v22.22.1` |
| OS / Architecture | `darwin arm64` (macOS, Apple M2, 8 cores) |
| Command | `node scripts/benchmark.mjs` |
| Base Iterations | `2000` (with proportional scaling for async share codec, 30-theme catalog sweep, and full bundle builds) |
| Bundle Comparison Preset | `qq-chibi` (exercises surface, `sparkles` typing FX, persona ornaments, and mascot assets) |
| Total Suite Wall Time | `1892.6 ms` |

---

## 1. Core Hot-Path Latency & Throughput

All micro-benchmarks rotate across the full **30-theme catalog** (`THEME_PAGES` — 7 built-in presets + 23 curated example recipes, including all 10 Developer Classics) after a JIT warmup phase, timed with `node:perf_hooks` (`performance.now()`).

| Operation | Iterations | Mean (µs/op) | Throughput (ops/sec) | Notes |
| --- | ---: | ---: | ---: | --- |
| `normalizeRecipe (strict)` | 2,000 | 13.36 | 74,876.9 | Rotating across 30 catalog recipes |
| `validateRecipe (strict)` | 2,000 | 25.88 | 38,643.7 | Strict schema + prototype/URL/ReDoS safety across 30 recipes |
| `auditRecipeContrast (dark+light)` | 2,000 | 53.57 | 18,667.7 | WCAG 2.1 luminance & contrast across user, assistant, composer, nameplate |
| `encodeShareRecipe + decodeShareRecipe` | 400 | 313.49 | 3,189.9 | Native `deflate-raw` round-trip; avg share hash **760.6 B** (range **688–798 B**) |
| `Full 30-theme catalog validate + contrast sweep` | 100 | 2,026.96 | 493.3 | **2.03 ms/sweep** (30/30 strict valid, 30/30 WCAG AA+, min **4.80:1**) |

### Highlights

- **Sub-100 µs live editing loop**: `normalizeRecipe` (13.36 µs), `validateRecipe` (25.88 µs), and dual-mode `auditRecipeContrast` (53.57 µs) together run in **~0.093 ms** — over **175× faster than a single 16.6 ms 60 fps frame budget**, allowing Studio, Theme Mixer, and `<agent-bubbles-chat>` to validate and contrast-audit every live slider or blend change synchronously.
- **Compact URL share hashes**: Compressing normalized recipes with Web Streams `deflate-raw` produces **~760.6 B** share hashes (688–798 B across all 30 themes), fitting comfortably in URL fragments at ~3,190 round-trips/sec.
- **Instant CI catalog gate**: Strictly validating and dual-mode contrast-auditing the entire **30-theme catalog** completes in **2.03 ms** (493.3 sweeps/sec).

---

## 2. Bundle Size & Compilation Latency (`qq-chibi`)

Exact UTF-8 raw sizes and `zlib.gzipSync(..., { level: 9 })` compressed sizes comparing the three compilation profiles across all four supported hosts (`generic`, `antigravity`, `codex`, `dsh`):

- **Default (`builtin-chibi`)**: Full runtime with bundled WebP chibi portraits and DeepSeek WebP ornament tail.
- **Lean Pure SVG (`--lean --mascot builtin-svg`)**: Dead-effect pruned IIFE + inline procedural SVG portraits and pure-SVG ornaments (**0 `data:image/webp`** bytes in both CSS and JS).
- **Lean Mascot Off (`--lean --mascot off`)**: Dead-effect pruned IIFE with mascot layer omitted (**0 `data:image/webp`**).

| Target | Profile | CSS Raw / Gzip (KB) | JS Raw / Gzip (KB) | Combined Raw / Gzip (KB) | Size Delta vs Default | WebP Assets | Compile CSS / JS (ms) |
| --- | --- | ---: | ---: | ---: | ---: | :---: | ---: |
| `generic` | Default (`builtin-chibi`) | 71.19 / 19.61 | 297.63 / 168.60 | 368.82 / 188.21 | baseline | Yes | 0.29 / 4.60 |
| `generic` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 65.94 / 14.88 | 94.33 / 28.13 | 160.27 / 43.01 | **-56.5%** (**-77.1% gz**) | 0 | 0.28 / 1.83 |
| `generic` | Lean Mascot Off (`--lean --mascot off`) | 65.94 / 14.88 | 83.36 / 23.69 | 149.30 / 38.57 | **-59.5%** (**-79.5% gz**) | 0 | 0.28 / 1.66 |
| `antigravity` | Default (`builtin-chibi`) | 76.77 / 20.74 | 303.12 / 170.05 | 379.89 / 190.79 | baseline | Yes | 0.30 / 4.46 |
| `antigravity` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 71.52 / 16.03 | 99.82 / 29.61 | 171.34 / 45.63 | **-54.9%** (**-76.1% gz**) | 0 | 0.33 / 1.80 |
| `antigravity` | Lean Mascot Off (`--lean --mascot off`) | 71.52 / 16.03 | 88.85 / 25.14 | 160.37 / 41.17 | **-57.8%** (**-78.4% gz**) | 0 | 0.34 / 1.69 |
| `codex` | Default (`builtin-chibi`) | 78.65 / 20.83 | 304.16 / 170.43 | 382.81 / 191.27 | baseline | Yes | 0.28 / 4.46 |
| `codex` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 73.40 / 16.10 | 100.87 / 30.04 | 174.26 / 46.14 | **-54.5%** (**-75.9% gz**) | 0 | 0.34 / 1.77 |
| `codex` | Lean Mascot Off (`--lean --mascot off`) | 73.40 / 16.10 | 89.89 / 25.59 | 163.29 / 41.70 | **-57.3%** (**-78.2% gz**) | 0 | 0.34 / 1.68 |
| `dsh` | Default (`builtin-chibi`) | 75.30 / 20.53 | 303.86 / 170.34 | 379.16 / 190.87 | baseline | Yes | 0.25 / 4.40 |
| `dsh` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 70.04 / 15.80 | 100.57 / 29.95 | 170.61 / 45.75 | **-55.0%** (**-76.0% gz**) | 0 | 0.29 / 1.75 |
| `dsh` | Lean Mascot Off (`--lean --mascot off`) | 70.04 / 15.80 | 89.60 / 25.52 | 159.64 / 41.32 | **-57.9%** (**-78.4% gz**) | 0 | 0.32 / 1.69 |

### Why Lean Pure-SVG Saves ~76–77% Gzipped

1. **Zero embedded WebP payloads**: Switching from `builtin-chibi` to `--mascot builtin-svg` removes all base64 WebP portrait assets from the runtime bundle and strips the `/* ab-webp-only:start */ ... /* ab-webp-only:end */` DeepSeek WebP tail block from CSS, saving **~208.6 KB raw (~145.1–145.2 KB gzipped)** on every target while keeping full vector companion portraits.
2. **Static dead-effect pruning**: `--lean` uses `leanModuleIds()` inside `src/core/inline-bundle.mjs` to omit unused backdrop vistas, typing FX leaves, and ornament painters directly during pure-Node ESM linking.
3. **Zero-bundler compilation speed**: Generating standalone CSS takes **0.25–0.34 ms** and linking the full self-contained IIFE runtime takes **1.66–4.60 ms** without webpack, Rollup, or esbuild.

---

## 3. Automated Security & Accessibility Conformance Gates

All invariants below are continuously verified by [`tests/a11y-security-audit.test.mjs`](../tests/a11y-security-audit.test.mjs) (7/7 passing):

| Gate | Scope Audited | Enforced Invariant | Status |
| --- | --- | --- | :---: |
| **Browser-Safety Graph** | `src/core/{recipe,engine,contrast,validate,share}.mjs`, `src/web-component.mjs`, all `playground/*.mjs` (21, incl. `theme-mixer.mjs` → `src/core/diff.mjs`), all browser `extension/*.mjs` (4) — **78 transitive source modules** (+ build-generated extension `catalog.mjs`) | Strictly **0** `node:*` imports anywhere in the transitive browser dependency graph; build-only `extension/icons.mjs` is never imported by browser code or shipped in extension builds. | PASS |
| **Static Security Sink Audit** | All **111** `.mjs` files across `src/` (85), `playground/` (21), and `extension/` (5) | Strictly **0** `eval(`, `new Function(`, `document.write(`, `outerHTML`, or `insertAdjacentHTML`; strictly **0** `innerHTML` in `src/` and `extension/`; the 3 audited static dialog/card templates in `playground/` allow only verified static/enum expressions with zero untrusted input. | PASS |
| **MV3 Least-Privilege & CSP** | Both `buildExtension({ target: 'chromium' })` and `buildExtension({ target: 'firefox' })` builds (covering all **10 AI web chat hosts** and **30 themes**) | Exact permissions `["activeTab", "scripting", "storage"]`; **0** `host_permissions`, **0** `<all_urls>`, **0** `content_scripts`, **0** background service workers; strict CSP (`default-src 'self'; script-src 'self'; connect-src 'none'; object-src 'none'`, zero `unsafe-eval`/`unsafe-inline`); Firefox declares `data_collection_permissions.required: ["none"]`. | PASS |
| **WCAG 2.1 AA Contrast** | All **7** built-in presets, all **30** `THEME_PAGES`, and all **23** `examples/recipes/*.json` | **100% pass** (`ok: true`, `minRatio >= 4.5`) in **both** `dark` and `light` modes across user bubble, assistant bubble, composer, nameplate, and custom accents; lowest catalog contrast ratio is **4.80:1**. All 23 example recipes pass `validateRecipe(..., { strict: true })` with 0 errors and 0 warnings. | PASS |
| **Reduced Motion Compliance** | All **9** `src/modules/**/*.css`, **11** `playground/*.css`, and `extension/popup.css` | Every stylesheet with `@keyframes` / `animation` respects `prefers-reduced-motion` via explicit `@media (prefers-reduced-motion: ...)` rules (`backdrop.css`, `mascot.css`, `typing-fx.css`, `command-palette.css`, `theme-mixer.css`, `popup.css`, etc.) or runtime `manageLayer()` layer hiding (`flagship.css` / `ornaments.css`), verified alongside `signals.mjs`. | PASS |
| **HTML Entrypoint Accessibility** | `playground/index.html`, `playground/market.html`, `playground/try.html`, `extension/popup.html` (plus rendered `marketPage()` / `themePage()`) | Valid `lang` attribute on `<html>`, non-empty `<title>`, `<main>` landmark, and accessible `aria-label` / `aria-labelledby` coverage on every icon-only `<button>`. | PASS |
| **Benchmark Smoke Regression Gate** | `runBenchmarks({ iterations: 50 })` | Every timing, throughput, and byte metric is a finite positive number; for every target, `lean-svg` is strictly smaller than `default-chibi` (raw & gzipped) with **0 `data:image/webp`**, and `lean-off` is strictly smaller than `lean-svg`. | PASS |

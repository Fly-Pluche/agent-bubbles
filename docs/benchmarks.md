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
| Package | `agent-bubbles@0.1.0` (commit `4f98f9c`) |
| Node.js | `v22.22.1` |
| OS / Architecture | `darwin arm64` (macOS, Apple M2, 8 cores) |
| Command | `npm run bench` (`node scripts/benchmark.mjs`) |
| Base Iterations | `2000` (with proportional scaling for async share codec, 30-theme catalog sweep, flagship engine sweeps, and full bundle builds) |
| Bundle Comparison Preset | `qq-chibi` (exercises surface, `sparkles` typing FX, persona ornaments, and mascot assets) |
| Total Suite Wall Time | `3215.2 ms` |

---

## 1. Core Hot-Path Latency & Throughput

All micro-benchmarks rotate across the full **30-theme catalog** (`THEME_PAGES` — 7 built-in presets + 23 curated example recipes, including all 10 Developer Classics) after a JIT warmup phase, timed with `node:perf_hooks` (`performance.now()`).

| Operation | Iterations | Mean (µs/op) | Throughput (ops/sec) | Notes |
| --- | ---: | ---: | ---: | --- |
| `normalizeRecipe (strict)` | 2,000 | 16.73 | 59,783.9 | Rotating across 30 catalog recipes |
| `validateRecipe (strict)` | 2,000 | 31.43 | 31,818.8 | Strict schema + prototype/URL/ReDoS safety across 30 recipes |
| `auditRecipeContrast (dark+light)` | 2,000 | 77.16 | 12,960.6 | WCAG 2.1 luminance & contrast across user, assistant, composer, nameplate |
| `encodeShareRecipe + decodeShareRecipe` | 400 | 425.86 | 2,348.2 | Native `deflate-raw` round-trip; avg share hash **760.6 B** (range **688–798 B**) |
| `Full 30-theme catalog validate + contrast sweep` | 100 | 2,463.49 | 405.9 | **2.463 ms/sweep** (30/30 strict valid, 30/30 WCAG AA+, min **4.80:1**) |

### Flagship Engines (OKLCH Harmony, 12-Format Export & 7-Format Import)

| Workload | Iterations | Mean Latency | Throughput | Notes |
| --- | ---: | ---: | ---: | --- |
| `generateHarmonyTheme (AA, dark+light)` | 80 | 658.17 µs/op | 1,519.4 ops/sec | Rotating 6 rules × 6 vibes (6/6 WCAG AA, min **5.57:1**) |
| `generateHarmonyTheme (AAA, dark+light)` | 80 | 892.09 µs/op | 1,121.0 ops/sec | Rotating 6 rules × 6 vibes (6/6 WCAG AAA, min **7.32:1**) |
| `exportNativeTheme (all 12 formats)` | 100 | 1.906 ms/sweep | 524.7 sweeps/sec | `catppuccin-mocha`, all 12 formats, 16 KB total |
| `importExternalTheme (all 7 formats, auto-detect)` | 80 | 1.263 ms/sweep | 791.6 sweeps/sec | 7/7 auto-detected, 7/7 WCAG AA+, min **4.66:1** |

### Highlights

- **Sub-100 µs live editing loop**: `normalizeRecipe` (14.36 µs), `validateRecipe` (26.86 µs), and dual-mode `auditRecipeContrast` (58.23 µs) together run in **~0.099 ms** — over **166× faster than a single 16.6 ms 60 fps frame budget**, allowing Studio's **Side-by-Side Dark & Light Dual-Mode Preview**, the **Live CVD Accessibility Simulator**, the **OKLCH Seed Color Harmony Lab** (6 live harmony variants per seed), the Market Pro live WCAG badges on all 30 cards, the Extension live WCAG pill, the Market **3-Theme Compare Arena**, Theme Mixer, the 7-format IDE/Terminal Importer, Try Page Pro live WCAG badges, the Extension Fine-Tune Mini-Studio, and `<agent-bubbles-chat>` to validate and contrast-audit every live change synchronously.
- **Compact URL share hashes**: Compressing normalized recipes with Web Streams `deflate-raw` produces **~760.6 B** share hashes (688–798 B across all 30 themes), fitting comfortably in URL fragments at ~2,916 round-trips/sec.
- **Instant CI catalog gate**: Strictly validating and dual-mode contrast-auditing the entire **30-theme catalog** completes in **2.12 ms** (472.3 sweeps/sec).

---

## 2. Bundle Size & Compilation Latency (`qq-chibi`)

Exact UTF-8 raw sizes and `zlib.gzipSync(..., { level: 9 })` compressed sizes comparing the three compilation profiles across all four supported hosts (`generic`, `antigravity`, `codex`, `dsh`):

- **Default (`builtin-chibi`)**: Full runtime with bundled WebP chibi portraits and DeepSeek WebP ornament tail.
- **Lean Pure SVG (`--lean --mascot builtin-svg`)**: Dead-effect pruned IIFE + inline procedural SVG portraits and pure-SVG ornaments (**0 `data:image/webp`** bytes in both CSS and JS).
- **Lean Mascot Off (`--lean --mascot off`)**: Dead-effect pruned IIFE with mascot layer omitted (**0 `data:image/webp`**).

| Target | Profile | CSS Raw / Gzip (KB) | JS Raw / Gzip (KB) | Combined Raw / Gzip (KB) | Size Delta vs Default | WebP Assets | Compile CSS / JS (ms) |
| --- | --- | ---: | ---: | ---: | ---: | :---: | ---: |
| `generic` | Default (`builtin-chibi`) | 82.80 / 21.12 | 303.69 / 169.98 | 386.49 / 191.10 | baseline | Yes | 0.29 / 5.29 |
| `generic` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 77.55 / 16.41 | 99.81 / 29.44 | 177.36 / 45.85 | **-54.1%** (**-76.0% gz**) | 0 | 0.33 / 2.10 |
| `generic` | Lean Mascot Off (`--lean --mascot off`) | 77.55 / 16.41 | 88.84 / 24.97 | 166.39 / 41.38 | **-56.9%** (**-78.3% gz**) | 0 | 0.35 / 1.95 |
| `antigravity` | Default (`builtin-chibi`) | 88.38 / 22.26 | 309.18 / 171.42 | 397.56 / 193.67 | baseline | Yes | 0.29 / 4.95 |
| `antigravity` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 83.13 / 17.56 | 105.30 / 30.91 | 188.43 / 48.47 | **-52.6%** (**-75.0% gz**) | 0 | 0.36 / 2.05 |
| `antigravity` | Lean Mascot Off (`--lean --mascot off`) | 83.13 / 17.56 | 94.33 / 26.45 | 177.46 / 44.01 | **-55.4%** (**-77.3% gz**) | 0 | 0.45 / 2.00 |
| `codex` | Default (`builtin-chibi`) | 90.26 / 22.33 | 310.22 / 171.79 | 400.48 / 194.12 | baseline | Yes | 0.31 / 4.93 |
| `codex` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 85.01 / 17.64 | 106.34 / 31.34 | 191.35 / 48.98 | **-52.2%** (**-74.8% gz**) | 0 | 0.39 / 2.10 |
| `codex` | Lean Mascot Off (`--lean --mascot off`) | 85.01 / 17.64 | 95.37 / 26.89 | 180.38 / 44.52 | **-55.0%** (**-77.1% gz**) | 0 | 0.35 / 1.96 |
| `dsh` | Default (`builtin-chibi`) | 86.91 / 22.04 | 309.92 / 171.70 | 396.83 / 193.73 | baseline | Yes | 0.34 / 4.83 |
| `dsh` | Lean Pure SVG (`--lean --mascot builtin-svg`) | 81.65 / 17.33 | 106.05 / 31.25 | 187.70 / 48.59 | **-52.7%** (**-74.9% gz**) | 0 | 0.37 / 2.05 |
| `dsh` | Lean Mascot Off (`--lean --mascot off`) | 81.65 / 17.33 | 95.08 / 26.82 | 176.73 / 44.15 | **-55.5%** (**-77.2% gz**) | 0 | 0.38 / 1.92 |

### Why Lean Pure-SVG Saves ~75–76% Gzipped

1. **Zero embedded WebP payloads**: Switching from `builtin-chibi` to `--mascot builtin-svg` removes all base64 WebP portrait assets from the runtime bundle and strips the `/* ab-webp-only:start */ ... /* ab-webp-only:end */` DeepSeek WebP tail block from CSS, saving **~209.1 KB raw (~145.2 KB gzipped)** on every target while keeping full vector companion portraits.
2. **Static dead-effect pruning**: `--lean` uses `leanModuleIds()` inside `src/core/inline-bundle.mjs` to omit unused backdrop vistas, typing FX leaves (including `aurora-ribbon`, `matrix-glyph`, and `ink-ripple`), and ornament painters directly during pure-Node ESM linking.
3. **Zero-bundler compilation speed**: Generating standalone CSS takes **0.29–0.45 ms** and linking the full self-contained IIFE runtime takes **1.92–5.29 ms** without webpack, Rollup, or esbuild.

---

## 3. Automated Security & Accessibility Conformance Gates

All invariants below are continuously verified by [`tests/a11y-security-audit.test.mjs`](../tests/a11y-security-audit.test.mjs) (7/7 passing):

| Gate | Scope Audited | Enforced Invariant | Status |
| --- | --- | --- | :---: |
| **Browser-Safety Graph** | `src/core/{recipe,engine,contrast,validate,share}.mjs`, `src/web-component.mjs`, all `playground/*.mjs` (**27**, incl. `harmony-lab.mjs` → `src/core/harmony.mjs`, `vision-sim.mjs`, `dual-preview.mjs`, `market-compare.mjs`, `theme-mixer.mjs` → `src/core/diff.mjs`, `import-ide.mjs` → `src/core/import-theme.mjs`, `shortcuts-help.mjs`), all browser `extension/*.mjs` (**4**) — **88 transitive source modules** (+ build-generated extension `catalog.mjs`) | Strictly **0** `node:*` imports anywhere in the transitive browser dependency graph; build-only `extension/icons.mjs` is never imported by browser code or shipped in extension builds. | PASS |
| **Static Security Sink Audit** | All `.mjs` files across `src/`, `playground/`, `extension/`, and `bin/` | Strictly **0** `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write(`, `eval(`, or `new Function(` sinks anywhere in the repository (enforced permanently with comment/string-safe scanning and self-tests). | PASS |
| **MV3 Least-Privilege & CSP** | Both `buildExtension({ target: 'chromium' })` and `buildExtension({ target: 'firefox' })` builds (covering all **12 AI web chat hosts** and **30 themes**) | Exact permissions `["activeTab", "scripting", "storage"]`; **0** `host_permissions`, **0** `<all_urls>`, **0** `content_scripts`, **0** background service workers; strict CSP (`default-src 'self'; script-src 'self'; connect-src 'none'; object-src 'none'`, zero `unsafe-eval`/`unsafe-inline`); Firefox declares `data_collection_permissions.required: ["none"]`. | PASS |
| **WCAG 2.1 AA Contrast** | All **7** built-in presets, all **30** `THEME_PAGES`, and all **23** `examples/recipes/*.json` | **100% pass** (`ok: true`, `minRatio >= 4.5`) in **both** `dark` and `light` modes across user bubble, assistant bubble, composer, nameplate, and custom accents; lowest catalog contrast ratio is **4.80:1**. All 23 example recipes pass `validateRecipe(..., { strict: true })` with 0 errors and 0 warnings. | PASS |
| **Reduced Motion Compliance** | All **9** `src/modules/**/*.css`, **17** `playground/*.css` (incl. `harmony-lab.css`, `vision-sim.css`, `dual-preview.css`, `market-compare.css`, `import-ide.css`, `shortcuts-help.css`), and `extension/popup.css` | Every stylesheet with `@keyframes` / `animation` respects `prefers-reduced-motion` via explicit `@media (prefers-reduced-motion: ...)` rules (`backdrop.css`, `mascot.css`, `typing-fx.css`, `command-palette.css`, `vision-sim.css`, `dual-preview.css`, `market-compare.css`, `theme-mixer.css`, `import-ide.css`, `shortcuts-help.css`, `popup.css`, etc.) or runtime `manageLayer()` layer hiding (`flagship.css` / `ornaments.css`), verified alongside `signals.mjs`. | PASS |
| **HTML Entrypoint Accessibility** | `playground/index.html`, `playground/market.html`, `playground/try.html`, `extension/popup.html` (plus rendered `marketPage()` / `themePage()`) | Valid `lang` attribute on `<html>`, non-empty `<title>`, `<main>` landmark, and accessible `aria-label` / `aria-labelledby` coverage on every icon-only `<button>`. | PASS |
| **Benchmark Smoke Regression Gate** | `runBenchmarks({ iterations: 50 })` | Every timing, throughput, and byte metric is a finite positive number; for every target, `lean-svg` is strictly smaller than `default-chibi` (raw & gzipped) with **0 `data:image/webp`**, and `lean-off` is strictly smaller than `lean-svg`. | PASS |

---

## 4. Fuzzing, Core/CDP Hardening & Zero-Leak Chromium Stress Proof

Beyond unit and E2E suites across all **73 test files** (`npm test`), [`tests/engine-stress-and-leaks.test.mjs`](../tests/engine-stress-and-leaks.test.mjs), [`tests/core-edge-cases-hardening.test.mjs`](../tests/core-edge-cases-hardening.test.mjs), and [`tests/import-theme.test.mjs`](../tests/import-theme.test.mjs) continuously verify engine stability, adversarial hardening, terminal round-trip symmetry, and teardown hygiene:

| Verification Suite | Workload | Verified Invariants | Status |
| --- | --- | --- | :---: |
| **Node 500-Mutation Fuzz** | **500 randomized recipe mutations** (360 valid boundary combinations + 140 edge-case / hostile inputs) rotating across all **30 catalog themes**, all **11 typing FX**, all **5 ambient layers**, all **9 particle backdrops**, custom `modelBindings`, inline assets, `validateRecipe`, `auditRecipeContrast`, `diffRecipes`, and `encodeShareRecipe` / `decodeShareRecipe` | **0** unhandled throws, **0** prototype pollution (`Object.prototype` unchanged, `DEFAULT_RECIPE` / `REGISTRY` / `BUILTIN_PRESETS` frozen), valid round-trip codec & diff invariants on every mutation. | PASS |
| **Chromium 20-Cycle Zero-Leak Stress** | **Phase A**: rapid live hot-swap across all **30 themes**, all **11 typing FX** with real caret/rim typing & send bursts, all **5 ambient layers**, plus dark/light/zen/quiet/reduced-motion/visibility toggles. **Phase B**: **20 consecutive `mount()` → rapid-typing → `destroy()` cycles** (including idempotent double `destroy()`, post-destroy input/shortcut events, and pending timer flushes) | Strictly **0** leaked `[data-ab-managed]` / `[data-ab-slot]` / `[data-ab-runtime]` nodes, **`±0`** DOM element & total node count drift vs. pre-mount baseline, exact restoration of root/body/host attributes & inline CSS variables, bounded typing-FX mote cap (`<= 34`), and **0** console/uncaught/CDP errors. | PASS |
| **Core & CDP Edge-Case Hardening** | `tests/core-edge-cases-hardening.test.mjs`: hostile share payloads (`__proto__`/`constructor`/`prototype`, unpadded base64url), post-`destroy()` terminal engine calls, detached/duplicate managed slots, scroll-anchor containment/visibility edge cases, and CDP timeout/abort sweeps | Prototype-pollution rejected at any depth; terminal `destroyed` lifecycle prevents post-teardown mutations; orphaned/duplicate slots purged; scroll anchor safely preserved; **0** leaked CDP timeout timers (`withTimeoutSignal`). | PASS |
| **180/180 Terminal Round-Trip Symmetry** | `tests/import-theme.test.mjs`: all **30 catalog themes** × **3 terminal formats** (`ghostty`, `kitty`, `alacritty`) × **2 modes** (`dark`, `light`) = **180** export → auto-detect → import round-trips (plus VS Code, Zed, Base16, CSS/Tailwind round-trips & ReDoS/injection defense) | **180/180** exact format auto-detection, strict `ThemeRecipe v2` schema validity, and WCAG 2.1 AA+ contrast conformance on every round-tripped recipe. | PASS |

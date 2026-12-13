import { readFileSync } from 'node:fs';
import { arch, cpus, platform, release } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

import { TARGETS } from '../src/adapters/hosts.mjs';
import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { generateHarmonyTheme } from '../src/core/harmony.mjs';
import { importExternalTheme } from '../src/core/import-theme.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { decodeShareRecipe, encodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const PKG = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));

export const DEFAULT_ITERATIONS = 2000;
export const BUNDLE_BASE_PRESET = 'qq-chibi';
export const NATIVE_EXPORT_BENCH_THEME = 'catppuccin-mocha';

export const HARMONY_BENCH_CASES = Object.freeze([
  Object.freeze({ seed: '#7c3aed', harmony: 'triadic', vibe: 'midnight' }),
  Object.freeze({ seed: '#0ea5e9', harmony: 'analogous', vibe: 'glass' }),
  Object.freeze({ seed: '#10b981', harmony: 'split-complementary', vibe: 'nordic' }),
  Object.freeze({ seed: '#f472b6', harmony: 'complementary', vibe: 'pastel' }),
  Object.freeze({ seed: '#d97706', harmony: 'monochrome', vibe: 'editorial' }),
  Object.freeze({ seed: '#06b6d4', harmony: 'tetradic', vibe: 'cyber' }),
]);

export const IMPORT_BENCH_SAMPLES = Object.freeze([
  Object.freeze({
    format: 'vscode',
    label: 'VS Code JSONC',
    input: [
      '{',
      '  // Realistic VS Code theme with JSONC comment & low-contrast accent for WCAG upgrade',
      '  "name": "One Dark Bench",',
      '  "type": "dark",',
      '  "colors": {',
      '    "editor.background": "#282c34",',
      '    "editor.foreground": "#abb2bf",',
      '    "sideBar.background": "#21252b",',
      '    "activityBarBadge.background": "#5c6370",',
      '    "button.background": "#528bff",',
      '    "input.background": "#1d1f23",',
      '    "panel.border": "#3e4451",',
      '    "textLink.foreground": "#61afef",',
      '    "chat.requestBackground": "#2c313c",',
      '  }',
      '}',
    ].join('\n'),
  }),
  Object.freeze({
    format: 'zed',
    label: 'Zed Theme Family',
    input: JSON.stringify({
      $schema: 'https://zed.dev/schema/themes/v0.2.0.json',
      name: 'Catppuccin Mocha Bench',
      author: 'Benchmark',
      themes: [
        {
          name: 'Catppuccin Mocha',
          appearance: 'dark',
          style: {
            background: '#1e1e2e',
            'surface.background': '#181825',
            'elevated_surface.background': '#313244',
            'editor.background': '#1e1e2e',
            'editor.foreground': '#cdd6f4',
            text: '#cdd6f4',
            'text.muted': '#a6adc8',
            'text.accent': '#cba6f7',
            border: '#45475a',
            'element.background': '#313244',
            'element.selected': '#45475a',
            'terminal.ansi.blue': '#89b4fa',
            'terminal.ansi.magenta': '#cba6f7',
          },
        },
      ],
    }),
  }),
  Object.freeze({
    format: 'base16',
    label: 'Base16 YAML',
    input: [
      'system: "base16"',
      'name: "Tokyo Night Storm Bench"',
      'author: "Benchmark"',
      'variant: "dark"',
      'palette:',
      '  base00: "#24283b"',
      '  base01: "#1f2335"',
      '  base02: "#292e42"',
      '  base03: "#565f89"',
      '  base04: "#a9b1d6"',
      '  base05: "#c0caf5"',
      '  base06: "#c0caf5"',
      '  base07: "#d5d6db"',
      '  base08: "#f7768e"',
      '  base09: "#ff9e64"',
      '  base0A: "#e0af68"',
      '  base0B: "#9ece6a"',
      '  base0C: "#7dcfff"',
      '  base0D: "#7aa2f7"',
      '  base0E: "#bb9af7"',
      '  base0F: "#db4b4b"',
    ].join('\n'),
  }),
  Object.freeze({
    format: 'css-vars',
    label: 'CSS Custom Properties',
    input: [
      '/* Rosé Pine Dawn Bench */',
      ':root {',
      '  color-scheme: light;',
      '  --background: #faf4ed;',
      '  --surface: #fffaf3;',
      '  --foreground: #575279;',
      '  --muted: #797593;',
      '  --primary: #907aa9;',
      '  --accent: #d7827e;',
      '  --border: #dfdad9;',
      '  --user-bubble: #f2e9e1;',
      '  --assistant-bubble: #fffaf3;',
      '}',
    ].join('\n'),
  }),
  Object.freeze({
    format: 'ghostty',
    label: 'Ghostty Config',
    input: [
      '# Dracula Ghostty Bench',
      'background = #282a36',
      'foreground = #f8f8f2',
      'cursor-color = #bd93f9',
      'cursor-text = #282a36',
      'selection-background = #44475a',
      'selection-foreground = #f8f8f2',
      'palette = 0=#21222c',
      'palette = 1=#ff5555',
      'palette = 2=#50fa7b',
      'palette = 3=#f1fa8c',
      'palette = 4=#bd93f9',
      'palette = 5=#ff79c6',
      'palette = 6=#8be9fd',
      'palette = 7=#f8f8f2',
    ].join('\n'),
  }),
  Object.freeze({
    format: 'kitty',
    label: 'Kitty Conf',
    input: [
      '# Nord Aurora Kitty Bench',
      'foreground #d8dee9',
      'background #2e3440',
      'cursor #88c0d0',
      'selection_foreground #2e3440',
      'selection_background #88c0d0',
      'active_border_color #81a1c1',
      'color0 #3b4252',
      'color1 #bf616a',
      'color2 #a3be8c',
      'color3 #ebcb8b',
      'color4 #81a1c1',
      'color5 #b48ead',
      'color6 #88c0d0',
      'color7 #e5e9f0',
    ].join('\n'),
  }),
  Object.freeze({
    format: 'alacritty',
    label: 'Alacritty TOML',
    input: [
      '# Gruvbox Dark Alacritty Bench',
      '[colors.primary]',
      'background = "#282828"',
      'foreground = "#ebdbb2"',
      '',
      '[colors.cursor]',
      'text = "#282828"',
      'cursor = "#fabd2f"',
      '',
      '[colors.selection]',
      'text = "#ebdbb2"',
      'background = "#504945"',
      '',
      '[colors.normal]',
      'black = "#282828"',
      'red = "#cc241d"',
      'green = "#98971a"',
      'yellow = "#d79921"',
      'blue = "#458588"',
      'magenta = "#b16286"',
      'cyan = "#689d6a"',
      'white = "#a89984"',
    ].join('\n'),
  }),
]);

export const BUNDLE_PROFILES = Object.freeze([
  Object.freeze({
    id: 'default-chibi',
    label: 'Default (`builtin-chibi`)',
    shortLabel: 'Default (builtin-chibi)',
    buildOptions: target => ({
      target,
      preset: BUNDLE_BASE_PRESET,
    }),
  }),
  Object.freeze({
    id: 'lean-svg',
    label: 'Pure SVG (`--lean --mascot builtin-svg`)',
    shortLabel: 'Lean Pure SVG',
    buildOptions: target => ({
      target,
      preset: BUNDLE_BASE_PRESET,
      lean: true,
      mascot: { enabled: true, assetPack: 'builtin-svg' },
    }),
  }),
  Object.freeze({
    id: 'lean-off',
    label: 'No Mascot (`--lean --mascot off`)',
    shortLabel: 'Lean Mascot Off',
    buildOptions: target => ({
      target,
      preset: BUNDLE_BASE_PRESET,
      lean: true,
      mascot: { enabled: false },
    }),
  }),
]);

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function loadCatalogRecipes() {
  return THEME_PAGES.map(page => {
    const raw = page.preset
      ? { basePreset: page.id, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(readFileSync(join(REPO_ROOT, 'examples', 'recipes', `${page.id}.json`), 'utf8'));
    return { id: page.id, slug: page.slug, preset: page.preset, raw };
  });
}

function benchSync(fn, iterations, warmup = Math.max(1, Math.min(25, Math.floor(iterations / 5)))) {
  let sink = 0;
  for (let i = 0; i < warmup; i++) {
    sink ^= Number(fn(i)) | 0;
  }
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    sink ^= Number(fn(i)) | 0;
  }
  const totalMs = Math.max(performance.now() - start, 0.0001);
  const usPerOp = (totalMs * 1000) / iterations;
  const opsPerSec = (iterations * 1000) / totalMs;
  return {
    iterations,
    totalMs: round(totalMs, 3),
    usPerOp: round(usPerOp, 2),
    opsPerSec: round(opsPerSec, 1),
    _sink: sink,
  };
}

async function benchAsync(fn, iterations, warmup = Math.max(1, Math.min(10, Math.floor(iterations / 10)))) {
  let sink = 0;
  for (let i = 0; i < warmup; i++) {
    sink ^= Number(await fn(i)) | 0;
  }
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    sink ^= Number(await fn(i)) | 0;
  }
  const totalMs = Math.max(performance.now() - start, 0.0001);
  const usPerOp = (totalMs * 1000) / iterations;
  const opsPerSec = (iterations * 1000) / totalMs;
  return {
    iterations,
    totalMs: round(totalMs, 3),
    usPerOp: round(usPerOp, 2),
    opsPerSec: round(opsPerSec, 1),
    _sink: sink,
  };
}

function measureBytes(text) {
  const buf = Buffer.from(text, 'utf8');
  const gzip = gzipSync(buf, { level: 9 });
  return {
    bytes: buf.byteLength,
    gzipBytes: gzip.byteLength,
    kb: round(buf.byteLength / 1024, 2),
    gzipKb: round(gzip.byteLength / 1024, 2),
    hasWebp: text.includes('data:image/webp'),
  };
}

function stripInternal({ _sink, ...rest }) {
  return rest;
}

/**
 * Run the Agent Bubbles zero-dependency performance & bundle benchmark suite.
 *
 * @param {object} [options]
 * @param {number} [options.iterations=1000] Base iteration count for hot-path benchmarks.
 * @returns {Promise<object>} Structured JSON-serializable benchmark results.
 */
export async function runBenchmarks(options = {}) {
  const rawIterations = options.iterations ?? DEFAULT_ITERATIONS;
  if (!Number.isInteger(rawIterations) || rawIterations < 1) {
    throw new RangeError(`Expected a positive integer for iterations, received: ${String(rawIterations)}`);
  }

  const suiteStart = performance.now();
  const catalog = loadCatalogRecipes();
  const rawRecipes = catalog.map(item => item.raw);
  const normalizedRecipes = rawRecipes.map(recipe => normalizeRecipe(recipe, { strict: true }));
  const count = rawRecipes.length;

  const normalizeIters = rawIterations;
  const validateIters = rawIterations;
  const contrastIters = rawIterations;
  const shareIters = Math.max(1, Math.min(rawIterations, Math.round(rawIterations * 0.2)));
  const sweepIters = Math.max(1, Math.min(rawIterations, Math.round(rawIterations * 0.05)));
  const harmonyIters = Math.max(1, Math.min(rawIterations, Math.round(rawIterations * 0.04)));
  const nativeExportIters = Math.max(1, Math.min(rawIterations, Math.round(rawIterations * 0.05)));
  const importIters = Math.max(1, Math.min(rawIterations, Math.round(rawIterations * 0.04)));
  const compileIters = Math.max(1, Math.min(rawIterations, Math.round(rawIterations * 0.015)));
  const compileWarmup = Math.max(1, Math.min(4, Math.floor(compileIters / 4)));

  // 1. normalizeRecipe
  const normalizeBench = stripInternal(benchSync(i => {
    const out = normalizeRecipe(rawRecipes[i % count], { strict: true });
    return out.schemaVersion;
  }, normalizeIters));

  // 2. validateRecipe(..., { strict: true })
  const validateBench = stripInternal(benchSync(i => {
    const res = validateRecipe(rawRecipes[i % count], { strict: true });
    return res.valid ? 1 : 0;
  }, validateIters));

  // 3. auditRecipeContrast across dark + light
  const contrastBench = stripInternal(benchSync(i => {
    const res = auditRecipeContrast(normalizedRecipes[i % count], { mode: 'both' });
    return res.ok ? res.checks.length : 0;
  }, contrastIters));

  // 4. encodeShareRecipe + decodeShareRecipe round-trip
  let hashBytesSum = 0;
  let hashSamples = 0;
  let minHashBytes = Infinity;
  let maxHashBytes = 0;
  for (const recipe of normalizedRecipes) {
    const encoded = await encodeShareRecipe(recipe);
    const bytes = Buffer.byteLength(encoded.hash, 'utf8');
    hashBytesSum += bytes;
    hashSamples += 1;
    if (bytes < minHashBytes) minHashBytes = bytes;
    if (bytes > maxHashBytes) maxHashBytes = bytes;
  }
  const avgHashBytes = round(hashBytesSum / Math.max(1, hashSamples), 1);

  const shareBench = stripInternal(await benchAsync(async i => {
    const encoded = await encodeShareRecipe(normalizedRecipes[i % count]);
    const decoded = await decodeShareRecipe(encoded.hash);
    return encoded.hash.length + decoded.recipe.schemaVersion;
  }, shareIters));

  // 5. Full 26-theme catalog validation + contrast audit sweep
  let sweepValidCount = 0;
  let sweepContrastPassCount = 0;
  let sweepLowestRatio = Infinity;
  const gradeCounts = { AAA: 0, AA: 0, WARN: 0, FAIL: 0 };

  for (const recipe of rawRecipes) {
    const v = validateRecipe(recipe, { strict: true });
    if (v.valid) sweepValidCount += 1;
    const c = auditRecipeContrast(v.normalized ?? recipe, { mode: 'both' });
    if (c.ok) sweepContrastPassCount += 1;
    if (c.minRatio < sweepLowestRatio) sweepLowestRatio = c.minRatio;
    gradeCounts[c.grade] = (gradeCounts[c.grade] ?? 0) + 1;
  }

  const catalogSweepBench = stripInternal(benchSync(() => {
    let passed = 0;
    for (let j = 0; j < count; j++) {
      const v = validateRecipe(rawRecipes[j], { strict: true });
      const c = auditRecipeContrast(v.normalized ?? rawRecipes[j], { mode: 'both' });
      if (v.valid && c.ok) passed += 1;
    }
    return passed;
  }, sweepIters, Math.max(1, Math.min(5, Math.floor(sweepIters / 2)))));

  const catalogSweep = {
    themeCount: count,
    validCount: sweepValidCount,
    contrastPassedCount: sweepContrastPassCount,
    minRatio: round(sweepLowestRatio, 2),
    grades: gradeCounts,
    iterations: catalogSweepBench.iterations,
    totalMs: catalogSweepBench.totalMs,
    msPerSweep: round(catalogSweepBench.usPerOp / 1000, 3),
    usPerOp: catalogSweepBench.usPerOp,
    opsPerSec: catalogSweepBench.opsPerSec,
  };

  // 6. Flagship Engine Benchmarks: OKLCH Harmony (AA & AAA), 12-Format Native Export, 7-Format External Import
  const harmonyCaseCount = HARMONY_BENCH_CASES.length;
  const harmonyWarmup = Math.max(1, Math.min(6, Math.floor(harmonyIters / 4)));

  function summarizeHarmonyTarget(contrastTarget) {
    let passedCount = 0;
    let minDarkRatio = Infinity;
    let minLightRatio = Infinity;
    for (const sample of HARMONY_BENCH_CASES) {
      const res = generateHarmonyTheme({ ...sample, contrastTarget });
      if (res.contrast.dark.ok && res.contrast.light.ok) passedCount += 1;
      if (res.contrast.dark.minRatio < minDarkRatio) minDarkRatio = res.contrast.dark.minRatio;
      if (res.contrast.light.minRatio < minLightRatio) minLightRatio = res.contrast.light.minRatio;
    }
    const bench = stripInternal(benchSync(i => {
      const sample = HARMONY_BENCH_CASES[i % harmonyCaseCount];
      const res = generateHarmonyTheme({ ...sample, contrastTarget });
      return res.swatches.dark.length + res.swatches.light.length;
    }, harmonyIters, harmonyWarmup));
    const minRatio = Math.min(minDarkRatio, minLightRatio);
    return {
      contrastTarget,
      caseCount: harmonyCaseCount,
      passedCount,
      minDarkRatio: round(minDarkRatio, 2),
      minLightRatio: round(minLightRatio, 2),
      minRatio: round(minRatio, 2),
      ...bench,
    };
  }

  const harmonyAA = summarizeHarmonyTarget('AA');
  const harmonyAAA = summarizeHarmonyTarget('AAA');

  const nativeExportEntry = catalog.find(item => item.id === NATIVE_EXPORT_BENCH_THEME);
  if (!nativeExportEntry) {
    throw new Error(`Benchmark theme "${NATIVE_EXPORT_BENCH_THEME}" not found in catalog.`);
  }
  const nativeExportRecipe = nativeExportEntry.raw;
  const nativeFormats = [...exportNativeTheme.formats];
  let nativeTotalBytes = 0;
  for (const format of nativeFormats) {
    const out = exportNativeTheme(nativeExportRecipe, { target: format, mode: 'dark' });
    nativeTotalBytes += Buffer.byteLength(out.text, 'utf8');
  }
  const nativeExportWarmup = Math.max(1, Math.min(10, Math.floor(nativeExportIters / 5)));
  const nativeExportBench = stripInternal(benchSync(() => {
    let chars = 0;
    for (let j = 0; j < nativeFormats.length; j++) {
      chars += exportNativeTheme(nativeExportRecipe, { target: nativeFormats[j], mode: 'dark' }).text.length;
    }
    return chars;
  }, nativeExportIters, nativeExportWarmup));

  const nativeExportSweep = {
    theme: NATIVE_EXPORT_BENCH_THEME,
    mode: 'dark',
    formatCount: nativeFormats.length,
    formats: nativeFormats,
    totalBytes: nativeTotalBytes,
    iterations: nativeExportBench.iterations,
    totalMs: nativeExportBench.totalMs,
    msPerSweep: round(nativeExportBench.usPerOp / 1000, 3),
    usPerOp: nativeExportBench.usPerOp,
    opsPerSec: nativeExportBench.opsPerSec,
    sweepsPerSec: nativeExportBench.opsPerSec,
  };

  let importAutoDetectedCount = 0;
  let importValidCount = 0;
  let importContrastPassedCount = 0;
  let importWcagUpgradedCount = 0;
  let importMinRatio = Infinity;
  for (const sample of IMPORT_BENCH_SAMPLES) {
    const res = importExternalTheme(sample.input);
    if (!res.ok) {
      throw new Error(`Benchmark import sample "${sample.format}" failed: ${res.error?.message || 'unknown error'}`);
    }
    if (res.format === sample.format) importAutoDetectedCount += 1;
    importValidCount += 1;
    if (res.contrast?.ok) importContrastPassedCount += 1;
    if (typeof res.contrast?.minRatio === 'number' && res.contrast.minRatio < importMinRatio) {
      importMinRatio = res.contrast.minRatio;
    }
    if (Array.isArray(res.warnings) && res.warnings.some(w => /contrast|wcag|upgraded|adjusted/i.test(w))) {
      importWcagUpgradedCount += 1;
    }
  }
  const importWarmup = Math.max(1, Math.min(6, Math.floor(importIters / 4)));
  const importSweepBench = stripInternal(benchSync(() => {
    let okCount = 0;
    for (let j = 0; j < IMPORT_BENCH_SAMPLES.length; j++) {
      const res = importExternalTheme(IMPORT_BENCH_SAMPLES[j].input);
      if (res.ok) okCount += 1;
    }
    return okCount;
  }, importIters, importWarmup));

  const themeImportSweep = {
    formatCount: IMPORT_BENCH_SAMPLES.length,
    formats: IMPORT_BENCH_SAMPLES.map(sample => sample.format),
    autoDetectedCount: importAutoDetectedCount,
    validCount: importValidCount,
    contrastPassedCount: importContrastPassedCount,
    wcagUpgradedCount: importWcagUpgradedCount,
    minRatio: round(importMinRatio, 2),
    iterations: importSweepBench.iterations,
    totalMs: importSweepBench.totalMs,
    msPerSweep: round(importSweepBench.usPerOp / 1000, 3),
    usPerOp: importSweepBench.usPerOp,
    opsPerSec: importSweepBench.opsPerSec,
    sweepsPerSec: importSweepBench.opsPerSec,
  };

  const engineBenchmarks = [
    {
      id: 'generateHarmonyThemeAA',
      name: 'generateHarmonyTheme (AA, dark+light)',
      unit: 'op',
      iterations: harmonyAA.iterations,
      totalMs: harmonyAA.totalMs,
      usPerOp: harmonyAA.usPerOp,
      opsPerSec: harmonyAA.opsPerSec,
      caseCount: harmonyAA.caseCount,
      passedCount: harmonyAA.passedCount,
      minDarkRatio: harmonyAA.minDarkRatio,
      minLightRatio: harmonyAA.minLightRatio,
      minRatio: harmonyAA.minRatio,
      notes: `Rotating ${harmonyAA.caseCount} rules × vibes (${harmonyAA.passedCount}/${harmonyAA.caseCount} WCAG AA, min ${harmonyAA.minRatio}:1)`,
    },
    {
      id: 'generateHarmonyThemeAAA',
      name: 'generateHarmonyTheme (AAA, dark+light)',
      unit: 'op',
      iterations: harmonyAAA.iterations,
      totalMs: harmonyAAA.totalMs,
      usPerOp: harmonyAAA.usPerOp,
      opsPerSec: harmonyAAA.opsPerSec,
      caseCount: harmonyAAA.caseCount,
      passedCount: harmonyAAA.passedCount,
      minDarkRatio: harmonyAAA.minDarkRatio,
      minLightRatio: harmonyAAA.minLightRatio,
      minRatio: harmonyAAA.minRatio,
      notes: `Rotating ${harmonyAAA.caseCount} rules × vibes (${harmonyAAA.passedCount}/${harmonyAAA.caseCount} WCAG AAA, min ${harmonyAAA.minRatio}:1)`,
    },
    {
      id: 'exportNativeThemeAll12',
      name: 'exportNativeTheme (all 12 formats)',
      unit: 'sweep',
      iterations: nativeExportSweep.iterations,
      totalMs: nativeExportSweep.totalMs,
      usPerOp: nativeExportSweep.usPerOp,
      msPerSweep: nativeExportSweep.msPerSweep,
      opsPerSec: nativeExportSweep.opsPerSec,
      sweepsPerSec: nativeExportSweep.sweepsPerSec,
      theme: nativeExportSweep.theme,
      mode: nativeExportSweep.mode,
      formatCount: nativeExportSweep.formatCount,
      totalBytes: nativeExportSweep.totalBytes,
      notes: `${nativeExportSweep.msPerSweep} ms/sweep (${nativeExportSweep.theme}, ${nativeExportSweep.formatCount} formats, ${round(nativeExportSweep.totalBytes / 1024, 1)} KB total)`,
    },
    {
      id: 'importExternalThemeAll7',
      name: 'importExternalTheme (all 7 formats, auto-detect)',
      unit: 'sweep',
      iterations: themeImportSweep.iterations,
      totalMs: themeImportSweep.totalMs,
      usPerOp: themeImportSweep.usPerOp,
      msPerSweep: themeImportSweep.msPerSweep,
      opsPerSec: themeImportSweep.opsPerSec,
      sweepsPerSec: themeImportSweep.sweepsPerSec,
      formatCount: themeImportSweep.formatCount,
      autoDetectedCount: themeImportSweep.autoDetectedCount,
      validCount: themeImportSweep.validCount,
      contrastPassedCount: themeImportSweep.contrastPassedCount,
      wcagUpgradedCount: themeImportSweep.wcagUpgradedCount,
      minRatio: themeImportSweep.minRatio,
      notes: `${themeImportSweep.msPerSweep} ms/sweep (${themeImportSweep.autoDetectedCount}/${themeImportSweep.formatCount} auto-detected, ${themeImportSweep.contrastPassedCount}/${themeImportSweep.formatCount} WCAG AA+, min ${themeImportSweep.minRatio}:1)`,
    },
  ];

  // 7. compileThemeCss & compileRuntimeScript across 4 targets x 3 profiles
  const bundles = [];
  for (const target of TARGETS) {
    let defaultCombinedBytes = 0;
    let defaultCombinedGzipBytes = 0;

    for (const profile of BUNDLE_PROFILES) {
      const buildOpts = profile.buildOptions(target);

      const sampleCss = compileThemeCss(buildOpts);
      const sampleJs = compileRuntimeScript(buildOpts);
      const cssSize = measureBytes(sampleCss);
      const jsSize = measureBytes(sampleJs);

      const cssTiming = stripInternal(benchSync(() => compileThemeCss(buildOpts).length, compileIters, compileWarmup));
      const jsTiming = stripInternal(benchSync(() => compileRuntimeScript(buildOpts).length, compileIters, compileWarmup));

      const combinedBytes = cssSize.bytes + jsSize.bytes;
      const combinedGzipBytes = cssSize.gzipBytes + jsSize.gzipBytes;

      if (profile.id === 'default-chibi') {
        defaultCombinedBytes = combinedBytes;
        defaultCombinedGzipBytes = combinedGzipBytes;
      }

      const savingsBytes = defaultCombinedBytes - combinedBytes;
      const savingsGzipBytes = defaultCombinedGzipBytes - combinedGzipBytes;
      const savingsPct = defaultCombinedBytes > 0 ? round((savingsBytes / defaultCombinedBytes) * 100, 1) : 0;
      const savingsGzipPct = defaultCombinedGzipBytes > 0 ? round((savingsGzipBytes / defaultCombinedGzipBytes) * 100, 1) : 0;

      bundles.push({
        target,
        profile: profile.id,
        label: profile.label,
        shortLabel: profile.shortLabel,
        preset: BUNDLE_BASE_PRESET,
        css: {
          ...cssSize,
          iterations: cssTiming.iterations,
          usPerOp: cssTiming.usPerOp,
          msPerOp: round(cssTiming.usPerOp / 1000, 3),
          opsPerSec: cssTiming.opsPerSec,
        },
        js: {
          ...jsSize,
          iterations: jsTiming.iterations,
          usPerOp: jsTiming.usPerOp,
          msPerOp: round(jsTiming.usPerOp / 1000, 3),
          opsPerSec: jsTiming.opsPerSec,
        },
        combined: {
          bytes: combinedBytes,
          gzipBytes: combinedGzipBytes,
          kb: round(combinedBytes / 1024, 2),
          gzipKb: round(combinedGzipBytes / 1024, 2),
          hasWebp: cssSize.hasWebp || jsSize.hasWebp,
          savingsBytes,
          savingsGzipBytes,
          savingsPct,
          savingsGzipPct,
        },
      });
    }
  }

  const cpuInfo = cpus();
  const totalElapsedMs = round(performance.now() - suiteStart, 1);

  return {
    meta: {
      packageName: PKG.name,
      version: PKG.version,
      nodeVersion: process.version,
      platform: platform(),
      release: release(),
      arch: arch(),
      cpuCount: cpuInfo.length,
      cpuModel: cpuInfo[0]?.model?.trim() || 'unknown',
      iterations: rawIterations,
      bundleBasePreset: BUNDLE_BASE_PRESET,
      totalElapsedMs,
      timestamp: new Date().toISOString(),
    },
    hotPaths: [
      {
        id: 'normalizeRecipe',
        name: 'normalizeRecipe (strict)',
        ...normalizeBench,
        notes: `Rotating across ${count} catalog recipes`,
      },
      {
        id: 'validateRecipe',
        name: 'validateRecipe (strict)',
        ...validateBench,
        notes: `Strict schema + safety validation across ${count} recipes`,
      },
      {
        id: 'auditRecipeContrast',
        name: 'auditRecipeContrast (dark+light)',
        ...contrastBench,
        notes: 'WCAG 2.1 contrast across user, assistant, composer, nameplate',
      },
      {
        id: 'shareRoundTrip',
        name: 'encodeShareRecipe + decodeShareRecipe',
        ...shareBench,
        avgHashBytes,
        minHashBytes,
        maxHashBytes,
        notes: `Avg share hash: ${avgHashBytes} B (range ${minHashBytes}–${maxHashBytes} B)`,
      },
      {
        id: 'catalogSweep',
        name: `Full ${count}-theme catalog validate + contrast sweep`,
        iterations: catalogSweep.iterations,
        totalMs: catalogSweep.totalMs,
        usPerOp: catalogSweep.usPerOp,
        opsPerSec: catalogSweep.opsPerSec,
        notes: `${catalogSweep.msPerSweep} ms/sweep (${catalogSweep.validCount}/${count} valid, min ${catalogSweep.minRatio}:1)`,
      },
    ],
    shareCodec: {
      avgHashBytes,
      minHashBytes,
      maxHashBytes,
      samples: hashSamples,
    },
    catalogSweep,
    engineBenchmarks,
    harmony: {
      caseCount: harmonyCaseCount,
      cases: HARMONY_BENCH_CASES.map(c => ({ ...c })),
      aa: harmonyAA,
      aaa: harmonyAAA,
    },
    nativeExportSweep,
    themeImportSweep,
    bundles,
  };
}

function fmtNum(n, digits = 0) {
  return n.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatMarkdownReport(result) {
  const { meta, hotPaths, engineBenchmarks, catalogSweep, bundles } = result;
  const lines = [];

  lines.push(`# Agent Bubbles Benchmark Results`);
  lines.push('');
  lines.push(
    `- **Package**: \`${meta.packageName}@${meta.version}\` | **Node.js**: \`${meta.nodeVersion}\` | **OS/Arch**: \`${meta.platform} ${meta.arch}\` (${meta.cpuModel}, ${meta.cpuCount} cores)`
  );
  lines.push(
    `- **Base Iterations**: \`${meta.iterations}\` | **Bundle Preset**: \`${meta.bundleBasePreset}\` | **Total Suite Time**: \`${meta.totalElapsedMs} ms\``
  );
  lines.push('');
  lines.push('## Core Hot Paths');
  lines.push('');
  lines.push('| Operation | Iterations | Mean (µs/op) | Throughput (ops/sec) | Notes |');
  lines.push('| --- | ---: | ---: | ---: | --- |');
  for (const row of hotPaths) {
    lines.push(
      `| \`${row.name}\` | ${fmtNum(row.iterations)} | ${fmtNum(row.usPerOp, 2)} | ${fmtNum(row.opsPerSec, 1)} | ${row.notes} |`
    );
  }

  if (Array.isArray(engineBenchmarks) && engineBenchmarks.length > 0) {
    lines.push('');
    lines.push('## Flagship Engines (OKLCH Harmony, 12-Format Export & 7-Format Import)');
    lines.push('');
    lines.push('| Workload | Iterations | Mean Latency | Throughput | Notes |');
    lines.push('| --- | ---: | ---: | ---: | --- |');
    for (const row of engineBenchmarks) {
      const meanText = row.unit === 'sweep'
        ? `${fmtNum(row.msPerSweep, 3)} ms/sweep`
        : `${fmtNum(row.usPerOp, 2)} µs/op`;
      const throughputText = row.unit === 'sweep'
        ? `${fmtNum(row.sweepsPerSec, 1)} sweeps/sec`
        : `${fmtNum(row.opsPerSec, 1)} ops/sec`;
      lines.push(
        `| \`${row.name}\` | ${fmtNum(row.iterations)} | ${meanText} | ${throughputText} | ${row.notes} |`
      );
    }
  }

  lines.push('');
  lines.push(`## Bundle Size & Compilation Latency (\`${meta.bundleBasePreset}\`)`);
  lines.push('');
  lines.push('| Target | Profile | CSS Raw / Gzip (KB) | JS Raw / Gzip (KB) | Combined Raw / Gzip (KB) | Size Delta | WebP | Compile CSS / JS (ms) |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | :---: | ---: |');
  for (const b of bundles) {
    const delta = b.profile === 'default-chibi'
      ? 'baseline'
      : `-${b.combined.savingsPct.toFixed(1)}% (-${b.combined.savingsGzipPct.toFixed(1)}% gz)`;
    const webp = b.combined.hasWebp ? 'Yes' : '0';
    lines.push(
      `| \`${b.target}\` | ${b.shortLabel} | ${b.css.kb.toFixed(2)} / ${b.css.gzipKb.toFixed(2)} | ${b.js.kb.toFixed(2)} / ${b.js.gzipKb.toFixed(2)} | ${b.combined.kb.toFixed(2)} / ${b.combined.gzipKb.toFixed(2)} | ${delta} | ${webp} | ${b.css.msPerOp.toFixed(2)} / ${b.js.msPerOp.toFixed(2)} |`
    );
  }

  lines.push('');
  lines.push(`## Full ${catalogSweep.themeCount}-Theme Catalog Sweep`);
  lines.push('');
  lines.push(
    `- **Validated (strict)**: ${catalogSweep.validCount}/${catalogSweep.themeCount} | **WCAG 2.1 AA Pass (dark+light)**: ${catalogSweep.contrastPassedCount}/${catalogSweep.themeCount} (lowest ratio: \`${catalogSweep.minRatio.toFixed(2)}:1\`)`
  );
  lines.push(
    `- **Sweep Duration**: \`${catalogSweep.msPerSweep.toFixed(2)} ms\`/sweep (${fmtNum(catalogSweep.opsPerSec, 1)} sweeps/sec over ${catalogSweep.iterations} sweeps)`
  );

  return lines.join('\n') + '\n';
}

function parseCliArgs(args) {
  const usage = 'Usage: node scripts/benchmark.mjs [--json] [--iterations <n>] [--help]';
  let json = false;
  let iterations;
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--json') {
      json = true;
    } else if (flag === '--help' || flag === '-h') {
      help = true;
    } else if (flag === '--iterations' || flag.startsWith('--iterations=')) {
      if (iterations !== undefined) {
        throw new Error(usage);
      }
      const next = flag === '--iterations' ? args[++i] : flag.slice('--iterations='.length);
      if (next === undefined || !/^[1-9]\d*$/.test(next)) {
        throw new Error(`Invalid --iterations value: ${String(next)}. Expected a positive integer.\n${usage}`);
      }
      iterations = Number(next);
    } else {
      throw new Error(`Unknown option: ${flag}\n${usage}`);
    }
  }

  return { json, help, ...(iterations !== undefined && { iterations }), usage };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const cli = parseCliArgs(process.argv.slice(2));
    if (cli.help) {
      console.log(cli.usage);
      process.exit(0);
    }
    const result = await runBenchmarks(cli.iterations !== undefined ? { iterations: cli.iterations } : {});
    if (cli.json) {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } else {
      process.stdout.write(formatMarkdownReport(result));
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

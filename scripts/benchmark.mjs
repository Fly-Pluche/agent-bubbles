import { readFileSync } from 'node:fs';
import { arch, cpus, platform, release } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

import { TARGETS } from '../src/adapters/hosts.mjs';
import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { decodeShareRecipe, encodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const PKG = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));

export const DEFAULT_ITERATIONS = 2000;
export const BUNDLE_BASE_PRESET = 'qq-chibi';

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

  // 6. compileThemeCss & compileRuntimeScript across 4 targets x 3 profiles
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
  const { meta, hotPaths, catalogSweep, bundles } = result;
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

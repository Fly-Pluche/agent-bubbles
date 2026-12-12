#!/usr/bin/env node
import { lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { atomicWrite, assertOutsideAppBundle } from '../../src/adapters/atomic-write.mjs';
import { auditRecipeContrast } from '../../src/core/contrast.mjs';
import { exportNativeTheme } from '../../src/core/native-theme.mjs';
import { normalizeRecipe } from '../../src/core/recipe.mjs';
import { validateRecipe } from '../../src/core/validate.mjs';
import { THEME_PAGES } from '../../playground/theme-pages.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const RECIPES_DIR = join(REPO_ROOT, 'examples', 'recipes');
const VALID_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeLabel(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[^\p{L}\p{N} \-·&+.,]/gu, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

function validateSlugOption(slug) {
  if (slug === undefined || slug === null || slug === '') return undefined;
  const cleaned = String(slug).trim().toLowerCase();
  if (!VALID_SLUG_RE.test(cleaned) || DANGEROUS_KEYS.has(cleaned)) {
    throw new RangeError(`Invalid slug "${slug}". Expected lowercase letters, digits, and hyphens.`);
  }
  return cleaned;
}

/**
 * List all catalog theme entries (flagships, Developer Classics, community mixes, and presets).
 */
export function listCatalogThemes() {
  return THEME_PAGES.map(page => ({
    id: page.id,
    slug: page.slug,
    title: page.title,
    classic: Boolean(page.classic),
    featured: Boolean(page.featured),
    preset: Boolean(page.preset),
    previewMode: page.previewMode === 'light' ? 'light' : 'dark',
  }));
}

/**
 * Load any built-in catalog theme by `id` or short `slug` alias.
 */
export function loadCatalogTheme(id) {
  if (typeof id !== 'string') {
    throw new TypeError('Theme id must be a non-empty string.');
  }
  const key = id.trim().toLowerCase();
  if (!VALID_SLUG_RE.test(key) || DANGEROUS_KEYS.has(key)) {
    throw new RangeError(
      `Invalid theme id "${id}". Run with --list to see all ${THEME_PAGES.length} available themes.`,
    );
  }
  const page = THEME_PAGES.find(entry => entry.id === key || entry.slug === key);
  if (!page) {
    const sample = THEME_PAGES.slice(0, 8).map(entry => entry.id).join(', ');
    throw new RangeError(
      `Unknown theme "${id}". Try e.g. ${sample} (or run --list for all ${THEME_PAGES.length} themes).`,
    );
  }

  const raw = page.preset
    ? {
        basePreset: page.id,
        mode: 'auto',
        persona: 'auto',
        status: 'auto',
        policy: { scope: 'bubbles+composer' },
      }
    : JSON.parse(readFileSync(join(RECIPES_DIR, `${page.id}.json`), 'utf8'));

  return {
    id: page.id,
    slug: page.slug,
    name: page.title || page.id,
    defaultMode: page.previewMode === 'light' ? 'light' : 'dark',
    raw,
  };
}

function buildReducedMotionRule() {
  return [
    '@media (prefers-reduced-motion: reduce) {',
    '  [data-ab-skin],',
    '  [data-ab-role] {',
    '    scroll-behavior: auto;',
    '    transition-duration: 0.001ms !important;',
    '    animation-duration: 0.001ms !important;',
    '  }',
    '}',
  ].join('\n');
}

/**
 * Generate a Tailwind CSS v4 `@theme` + `:root` CSS custom-property token sheet
 * from any built-in Agent Bubbles theme or custom recipe JSON file.
 */
export function generateTailwindTokensCss({
  theme = 'catppuccin-mocha',
  recipe = null,
  mode,
  slug,
  tailwindOnly = false,
} = {}) {
  let rawRecipe;
  let themeId;
  let displayName;
  let fallbackMode = 'dark';

  if (recipe != null) {
    rawRecipe = typeof recipe === 'string' ? JSON.parse(readFileSync(resolve(recipe), 'utf8')) : recipe;
    const checked = validateRecipe(rawRecipe, { strict: false });
    if (!checked.valid || !checked.normalized) {
      const reasons = checked.errors.map(err => `${err.path}: ${err.message}`).join('; ');
      throw new TypeError(`Invalid recipe: ${reasons}`);
    }
    themeId = sanitizeLabel(rawRecipe?.meta?.id, checked.normalized.basePreset)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-') || checked.normalized.basePreset;
    displayName = sanitizeLabel(rawRecipe?.meta?.name, themeId);
    fallbackMode = rawRecipe?.meta?.previewMode === 'light' || checked.normalized.mode === 'light'
      ? 'light'
      : 'dark';
  } else {
    const loaded = loadCatalogTheme(theme);
    rawRecipe = loaded.raw;
    themeId = loaded.id;
    displayName = sanitizeLabel(loaded.name, loaded.id);
    fallbackMode = loaded.defaultMode;
  }

  const resolvedMode = mode === undefined ? fallbackMode : String(mode).trim().toLowerCase();
  if (resolvedMode !== 'dark' && resolvedMode !== 'light') {
    throw new TypeError(`Invalid mode "${mode}". Expected "dark" or "light".`);
  }

  const scopeSlug = validateSlugOption(slug);
  const normalized = normalizeRecipe(rawRecipe, { strict: true });
  const modeRecipe = { ...normalized, mode: resolvedMode };

  const tailwindExport = exportNativeTheme(modeRecipe, {
    target: 'tailwind',
    mode: resolvedMode,
    name: displayName,
    slug: themeId,
  });

  const cssVarsExport = exportNativeTheme(modeRecipe, {
    target: 'css-vars',
    mode: resolvedMode,
    name: displayName,
    ...(scopeSlug ? { slug: scopeSlug } : {}),
  });

  const contrast = auditRecipeContrast(modeRecipe, { mode: resolvedMode });

  const sections = [
    [
      '/*!',
      ` * Agent Bubbles · Tailwind CSS v4 Design Tokens — ${displayName} (${resolvedMode})`,
      ` * Theme ID: ${themeId} | WCAG 2.1 ${contrast.grade} (min ${contrast.minRatio.toFixed(2)}:1)`,
      ' * Generated via exportNativeTheme(tailwind) + exportNativeTheme(css-vars)',
      ' * Import right after `@import "tailwindcss";` in your main CSS entrypoint.',
      ' */',
    ].join('\n'),
    tailwindExport.text.trimEnd(),
  ];

  if (!tailwindOnly) {
    sections.push(cssVarsExport.text.trimEnd());
  }

  sections.push(buildReducedMotionRule());

  return {
    themeId,
    name: displayName,
    mode: resolvedMode,
    filename: `agent-bubbles-${themeId}-${resolvedMode}.tailwind.css`,
    contrast,
    colors: tailwindExport.colors,
    tailwindCss: tailwindExport.text,
    cssVarsCss: cssVarsExport.text,
    css: sections.join('\n\n') + '\n',
  };
}

/**
 * Safely write generated CSS using atomic temp+rename, refusing `.app` bundles,
 * symbolic links (including dangling symlinks), and directory targets.
 */
export function writeTokensSafely(outPath, css) {
  if (typeof outPath !== 'string' || !outPath.trim()) {
    throw new TypeError('Output path must be a non-empty string.');
  }
  const absolute = resolve(outPath);
  assertOutsideAppBundle(absolute);

  let stat = null;
  try {
    stat = lstatSync(absolute);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  if (stat?.isSymbolicLink()) {
    throw new Error(`Refusing to overwrite symbolic link: ${outPath}`);
  }
  if (stat?.isDirectory()) {
    throw new Error(`Refusing to overwrite directory: ${outPath}`);
  }

  mkdirSync(dirname(absolute), { recursive: true });
  atomicWrite(absolute, css);
  return absolute;
}

function printHelp() {
  console.log([
    'Usage: node examples/tailwind-v4-starter/generate-tokens.mjs [options]',
    '',
    'Generate Tailwind CSS v4 `@theme` tokens and matching `:root --ab-*` CSS variables',
    `from any of the ${THEME_PAGES.length} built-in Agent Bubbles themes or a custom recipe JSON file.`,
    '',
    'Options:',
    '  --theme <id>         Built-in theme ID or alias (default: catppuccin-mocha)',
    '  --recipe <file>      Custom recipe JSON file (overrides --theme)',
    '  --mode <dark|light>  Color mode (defaults to theme preview mode / dark)',
    '  --slug <name>        Scope `:root` CSS vars to `[data-theme="<name>"]`',
    '  --tailwind-only      Emit only the `@theme { ... }` block (omit `:root` vars)',
    '  --out <file>         Write tokens atomically to a file (default: stdout)',
    `  --list               List all ${THEME_PAGES.length} available themes`,
    '  -h, --help           Show this help message',
    '',
    'Examples:',
    '  node examples/tailwind-v4-starter/generate-tokens.mjs --theme catppuccin-mocha --mode dark',
    '  node examples/tailwind-v4-starter/generate-tokens.mjs --theme one-dark-pro --mode light --out src/styles/chat-theme.css',
    '  node examples/tailwind-v4-starter/generate-tokens.mjs --recipe ./my-theme.json --mode dark --out chat-tokens.css',
  ].join('\n'));
}

export function runCli(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: false,
    options: {
      theme: { type: 'string' },
      recipe: { type: 'string' },
      mode: { type: 'string' },
      slug: { type: 'string' },
      out: { type: 'string' },
      'tailwind-only': { type: 'boolean', default: false },
      list: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    printHelp();
    return 0;
  }

  if (values.list) {
    const items = listCatalogThemes();
    console.log(`Available Agent Bubbles themes (${items.length}):\n`);
    for (const item of items) {
      const kind = item.classic ? 'classic' : item.featured ? 'featured' : item.preset ? 'preset' : 'recipe';
      const alias = item.slug !== item.id ? ` (alias: ${item.slug})` : '';
      console.log(`  ${item.id.padEnd(26)} [${kind.padEnd(8)}] ${item.title}${alias}`);
    }
    return 0;
  }

  const result = generateTailwindTokensCss({
    theme: values.theme || 'catppuccin-mocha',
    recipe: values.recipe || null,
    mode: values.mode,
    slug: values.slug,
    tailwindOnly: Boolean(values['tailwind-only']),
  });

  if (values.out) {
    const written = writeTokensSafely(values.out, result.css);
    console.error(
      `Wrote ${result.name} (${result.mode}) Tailwind v4 tokens (${result.css.length} bytes, WCAG ${result.contrast.grade}) to ${written}`,
    );
  } else {
    process.stdout.write(result.css);
  }
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error?.message || String(error)}`);
    process.exitCode = 1;
  }
}

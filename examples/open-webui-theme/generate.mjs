#!/usr/bin/env node
import { existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { atomicWrite, assertOutsideAppBundle } from '../../src/adapters/atomic-write.mjs';
import { compileThemeCss } from '../../src/core/compile.mjs';
import { exportNativeTheme } from '../../src/core/native-theme.mjs';
import { normalizeRecipe } from '../../src/core/recipe.mjs';
import { validateRecipe } from '../../src/core/validate.mjs';
import { THEME_PAGES } from '../../playground/theme-pages.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const RECIPES_DIR = join(REPO_ROOT, 'examples', 'recipes');
const VALID_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_PLATFORMS = new Set(['all', 'open-webui', 'librechat', 'lobechat']);

function sanitizeLabel(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[^\p{L}\p{N} \-·&+.,]/gu, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 64);
  return cleaned || fallback;
}

/**
 * List all 26 catalog theme entries (presets, flagships, classics, and community mixes).
 */
export function listCatalogThemes() {
  return THEME_PAGES.map(page => ({
    id: page.id,
    slug: page.slug,
    title: page.title,
    classic: Boolean(page.classic),
    featured: Boolean(page.featured),
    preset: Boolean(page.preset),
    previewMode: page.previewMode || 'dark',
  }));
}

/**
 * Load any of the 26 built-in catalog themes (by `id` or short `slug` alias).
 */
export function loadCatalogTheme(id) {
  if (typeof id !== 'string') {
    throw new TypeError('Theme id must be a non-empty string.');
  }
  const key = id.trim().toLowerCase();
  if (!VALID_SLUG_RE.test(key) || DANGEROUS_KEYS.has(key)) {
    throw new RangeError(`Invalid theme id "${id}". Run with --list to see all 26 available themes.`);
  }
  const page = THEME_PAGES.find(entry => entry.id === key || entry.slug === key);
  if (!page) {
    const sample = THEME_PAGES.slice(0, 8).map(entry => entry.id).join(', ');
    throw new RangeError(`Unknown theme "${id}". Try e.g. ${sample} (or run --list for all 26 themes).`);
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

function buildOpenWebUiBridge(mode) {
  const modeScope = mode === 'dark' ? 'html.dark' : 'html:not(.dark)';
  return [
    '/* ------------------------------------------------------------------------- */',
    '/* Open WebUI surface & bubble token bridge                                  */',
    '/* Paste in Admin Panel -> Settings -> Interface -> Custom CSS               */',
    '/* ------------------------------------------------------------------------- */',
    `:root, ${modeScope} {`,
    '  --ab-host-bg: var(--ab-canvas);',
    '  --ab-host-surface: var(--ab-surface);',
    '  --ab-host-border: var(--ab-border);',
    '}',
    `${modeScope} body,`,
    `${modeScope} #chat-container,`,
    `${modeScope} main[class*="bg-"] {`,
    '  background-color: var(--ab-canvas);',
    '  color: var(--ab-ink);',
    '}',
    `${modeScope} .chat-user,`,
    `${modeScope} .user-message,`,
    `${modeScope} [data-role="user"] {`,
    '  background-color: var(--ab-user-bg);',
    '  color: var(--ab-user-ink);',
    '  border: 1px solid var(--ab-border);',
    '  border-radius: var(--ab-radius);',
    '  backdrop-filter: blur(var(--ab-blur));',
    '}',
    `${modeScope} .chat-assistant,`,
    `${modeScope} .assistant-message,`,
    `${modeScope} [data-role="assistant"] {`,
    '  background-color: var(--ab-assistant-bg);',
    '  color: var(--ab-assistant-ink);',
    '  border: 1px solid var(--ab-border);',
    '  border-radius: var(--ab-radius);',
    '  backdrop-filter: blur(var(--ab-blur));',
    '}',
    `${modeScope} #chat-input-container,`,
    `${modeScope} #message-input-container,`,
    `${modeScope} #chat-input {`,
    '  background-color: var(--ab-composer-bg);',
    '  color: var(--ab-composer-ink);',
    '  border-color: var(--ab-border);',
    '  border-radius: var(--ab-composer-radius);',
    '}',
    `${modeScope} #send-message-button {`,
    '  background-color: var(--ab-accent);',
    '  color: var(--ab-accent-ink);',
    '}',
    `${modeScope} ::selection {`,
    '  background-color: var(--ab-selection-bg);',
    '  color: var(--ab-selection-ink);',
    '}',
  ].join('\n');
}

function buildLibreChatBridge(mode) {
  const scope = mode === 'dark' ? ':root, html.dark, .dark' : ':root, html.light';
  return [
    '/* ------------------------------------------------------------------------- */',
    '/* LibreChat CSS token & chat container bridge                               */',
    '/* ------------------------------------------------------------------------- */',
    `${scope} {`,
    '  --surface-primary: var(--ab-canvas);',
    '  --surface-secondary: var(--ab-surface);',
    '  --surface-tertiary: var(--ab-surface-elevated);',
    '  --surface-chat: var(--ab-canvas);',
    '  --text-primary: var(--ab-ink);',
    '  --text-secondary: var(--ab-muted);',
    '  --border-light: var(--ab-border);',
    '  --border-medium: var(--ab-border);',
    '  --brand-purple: var(--ab-accent);',
    '}',
    `${scope} .message-render {`,
    '  color: var(--ab-assistant-ink);',
    '}',
    `${scope} [data-testid="text-input"],`,
    `${scope} form textarea#prompt-textarea {`,
    '  background-color: var(--ab-composer-bg);',
    '  color: var(--ab-composer-ink);',
    '  border-radius: var(--ab-composer-radius);',
    '}',
  ].join('\n');
}

function buildLobeChatBridge(mode) {
  const scope = mode === 'dark' ? ':root, [data-theme="dark"]' : ':root, [data-theme="light"]';
  return [
    '/* ------------------------------------------------------------------------- */',
    '/* LobeChat CSS token bridge                                                 */',
    '/* ------------------------------------------------------------------------- */',
    `${scope} {`,
    '  --lobe-color-bg-layout: var(--ab-canvas);',
    '  --lobe-color-bg-container: var(--ab-surface);',
    '  --lobe-color-bg-elevated: var(--ab-surface-elevated);',
    '  --lobe-color-text: var(--ab-ink);',
    '  --lobe-color-text-secondary: var(--ab-muted);',
    '  --lobe-color-primary: var(--ab-accent);',
    '  --lobe-color-border: var(--ab-border);',
    '}',
  ].join('\n');
}

function buildReducedMotionGuard() {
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
 * Generate a ready-to-paste self-hosted CSS stylesheet combining WCAG-verified
 * `:root` design tokens (`exportNativeTheme` css-vars), self-hosted UI bridges
 * (Open WebUI / LibreChat / LobeChat), and pure-SVG compiled Agent Bubbles CSS
 * (`compileThemeCss`).
 */
export function generateSelfHostedThemeCss({
  theme = 'catppuccin-mocha',
  recipe = null,
  mode,
  platform = 'all',
  tokensOnly = false,
} = {}) {
  if (!VALID_PLATFORMS.has(platform)) {
    throw new RangeError(
      `Unsupported platform "${platform}". Expected one of: ${[...VALID_PLATFORMS].join(', ')}.`,
    );
  }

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

  const normalized = normalizeRecipe(rawRecipe, { strict: true });
  const modeRecipe = { ...normalized, mode: resolvedMode };

  const tokensExport = exportNativeTheme(modeRecipe, {
    target: 'css-vars',
    mode: resolvedMode,
    name: displayName,
  });

  const sections = [
    [
      '/*!',
      ` * Agent Bubbles Self-Hosted Theme — ${displayName} (${resolvedMode})`,
      ` * Theme ID: ${themeId} | Platform: ${platform}`,
      ' * Generated via exportNativeTheme(css-vars) + compileThemeCss(generic, pure-SVG)',
      ' * WCAG 2.1 AA contrast-verified tokens · Zero external assets or network requests',
      ' */',
    ].join('\n'),
    tokensExport.text.trimEnd(),
  ];

  if (platform === 'all' || platform === 'open-webui') {
    sections.push(buildOpenWebUiBridge(resolvedMode));
  }
  if (platform === 'all' || platform === 'librechat') {
    sections.push(buildLibreChatBridge(resolvedMode));
  }
  if (platform === 'all' || platform === 'lobechat') {
    sections.push(buildLobeChatBridge(resolvedMode));
  }

  if (!tokensOnly) {
    const coreCss = compileThemeCss({
      recipe: modeRecipe,
      target: 'generic',
      characterPack: false,
    });
    sections.push(
      '/* ------------------------------------------------------------------------- */\n' +
      '/* Agent Bubbles Core Surface Stylesheet (Scoped to [data-ab-skin])          */\n' +
      '/* ------------------------------------------------------------------------- */\n' +
      coreCss.trimEnd(),
    );
  }

  sections.push(buildReducedMotionGuard());

  return {
    themeId,
    name: displayName,
    mode: resolvedMode,
    platform,
    filename: `agent-bubbles-${themeId}-${resolvedMode}.open-webui.css`,
    colors: tokensExport.colors,
    css: sections.join('\n\n') + '\n',
  };
}

function writeCssSafely(outPath, css) {
  const absolute = resolve(outPath);
  assertOutsideAppBundle(absolute);
  if (existsSync(absolute) && lstatSync(absolute).isSymbolicLink()) {
    throw new Error(`Refusing to overwrite symbolic link: ${outPath}`);
  }
  mkdirSync(dirname(absolute), { recursive: true });
  atomicWrite(absolute, css);
  return absolute;
}

function printHelp() {
  console.log([
    'Usage: node examples/open-webui-theme/generate.mjs [options]',
    '',
    'Emit a ready-to-paste self-hosted CSS stylesheet for Open WebUI, LibreChat,',
    'LobeChat, and custom web chat frontends from any of the 26 Agent Bubbles themes.',
    '',
    'Options:',
    '  --theme <id>         Built-in theme ID or slug (default: catppuccin-mocha)',
    '  --recipe <file>      Custom recipe JSON file (overrides --theme)',
    '  --mode <dark|light>  Color mode (defaults to theme preview mode / dark)',
    '  --platform <name>    Target bridge: all | open-webui | librechat | lobechat (default: all)',
    '  --tokens-only        Emit only CSS variables + host bridges without core scoped CSS',
    '  --out <file>         Write stylesheet safely to file (default: stdout)',
    '  --list               List all 26 available themes',
    '  -h, --help           Show this help message',
    '',
    'Examples:',
    '  node examples/open-webui-theme/generate.mjs --theme catppuccin-mocha --mode dark --out catppuccin.css',
    '  node examples/open-webui-theme/generate.mjs --theme tokyo-rain --mode dark --platform open-webui',
    '  node examples/open-webui-theme/generate.mjs --recipe ./my-theme.json --mode light --out my-theme.css',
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
      platform: { type: 'string', default: 'all' },
      out: { type: 'string' },
      'tokens-only': { type: 'boolean', default: false },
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

  const result = generateSelfHostedThemeCss({
    theme: values.theme || 'catppuccin-mocha',
    recipe: values.recipe || null,
    mode: values.mode,
    platform: values.platform || 'all',
    tokensOnly: Boolean(values['tokens-only']),
  });

  if (values.out) {
    const written = writeCssSafely(values.out, result.css);
    console.error(`Wrote ${result.name} (${result.mode}) stylesheet (${result.css.length} bytes) to ${written}`);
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

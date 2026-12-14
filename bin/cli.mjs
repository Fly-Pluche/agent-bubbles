#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import {
  closeSync, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmdirSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { release as osRelease } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildArtifacts, compileThemeCss, getThemePackManifest, resolveCompileRecipe } from '../src/core/compile.mjs';
import { auditRecipeContrast, contrastRatio, parseHexColor, suggestReadableAccent } from '../src/core/contrast.mjs';
import { diffRecipes, formatRecipeDiffText, summarizeRecipeDiff } from '../src/core/diff.mjs';
import { HARMONY_RULES, HARMONY_VIBES, generateHarmonyTheme } from '../src/core/harmony.mjs';
import { IMPORT_THEME_FORMATS, importExternalTheme } from '../src/core/import-theme.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { BUILTIN_PRESETS, REGISTRY, normalizeRecipe } from '../src/core/recipe.mjs';
import { decodeShareRecipe } from '../src/core/share.mjs';
import { VALIDATION_LIMITS, validateRecipe } from '../src/core/validate.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';
import { inspectIntegrationFile, installToCodexTheme, uninstallFromCodexTheme } from '../src/adapters/antigravity/codex-theme.mjs';
import { assertOutsideAppBundle, atomicWrite } from '../src/adapters/atomic-write.mjs';
import { createBackup, listBackups, restoreBackup } from '../src/adapters/backup.mjs';
import { exportDesktopBundle, importDesktopBundle } from '../src/adapters/export-bundle.mjs';
import { injectIntoHost, parsePort } from '../src/adapters/cdp.mjs';
import { defaultUserDir, desktopHost, recipePathForTarget } from '../src/adapters/desktop-files.mjs';
import { getHost, HOSTS, TARGETS } from '../src/adapters/hosts.mjs';
import { moduleFlags, optionsFromFlags, shellQuote } from '../src/core/cli-flags.mjs';
import { runDoctor, formatDoctorReport } from '../src/adapters/doctor.mjs';
import { launchHost, resolveLaunchCommand } from '../src/adapters/launch.mjs';
import { getAutostartStatus, installAutostart, uninstallAutostart } from '../src/adapters/autostart.mjs';
import { watchHost } from '../src/adapters/watch.mjs';
import {
  SYNC_ALL_TARGETS,
  SYNC_DIRECT_TARGETS,
  SYNC_MODES,
  SYNC_PASTE_TARGETS,
  detectSyncTargets,
  executeNativeSync,
  planNativeSync,
} from '../src/adapters/native-sync.mjs';
import { preview } from './preview.mjs';

const themeFlags = ['recipe', 'preset', 'skin', 'persona', 'mode', 'status', 'snowfall', 'character-pack',
  'mascot', ...Object.keys(moduleFlags)];
const bundleFlags = ['lean', 'bundle-all-modules'];
const commands = {
  list: [],
  info: ['json'],
  sync: ['seed', 'harmony', 'vibe', 'contrast', 'from', 'format', 'theme-index', 'targets', 'mode', 'write', 'dry-run', 'home-dir', 'out-dir', 'name', 'slug', 'json'],
  apply: ['mode', 'target', 'typing-fx', 'user-dir', 'port', 'dry-run', 'no-backup', 'json'],
  themes: ['preview', 'mode', 'no-color', 'json'],
  doctor: ['target', 'port', 'port-file', 'user-dir', 'app-path', 'fix-hint', 'json'],
  setup: [...themeFlags, ...bundleFlags, 'target', 'user-dir', 'backup', 'app-path', 'dry-run', 'json'],
  backup: ['user-dir', 'out', 'json'],
  restore: ['from', 'user-dir', 'dry-run', 'json'],
  'export-bundle': ['user-dir', 'target', 'include-inline-assets', 'out', 'force', 'json'],
  'import-bundle': ['user-dir', 'target', 'no-backup', 'dry-run', 'json'],
  launch: [...themeFlags, ...bundleFlags, 'target', 'port', 'app-path', 'user-dir', 'wait', 'no-inject', 'dry-run'],
  watch: [...themeFlags, ...bundleFlags, 'target', 'port', 'port-file', 'user-dir', 'interval', 'clean-on-stop', 'auto-relaunch', 'defer-codex-theme', 'app-path'],
  'install-autostart': [...themeFlags, ...bundleFlags, 'target', 'user-dir', 'interval', 'app-path',
    'no-auto-relaunch', 'no-defer-codex-theme', 'no-start', 'dry-run', 'json'],
  'uninstall-autostart': ['user-dir', 'json'],
  'autostart-status': ['target', 'user-dir', 'json'],
  validate: ['strict', 'json', 'all', 'dir'],
  audit: ['mode', 'min-ratio', 'fix', 'out', 'strict', 'json'],
  diff: ['markdown', 'json', 'exit-code'],
  'init-theme': ['from', 'name', 'author', 'out', 'force', 'json'],
  'import-theme': ['format', 'theme-index', 'name', 'out', 'force', 'json'],
  'generate-theme': ['seed', 'harmony', 'vibe', 'mode', 'contrast', 'name', 'slug', 'out', 'export-all', 'preview', 'no-color', 'json'],
  build: [...themeFlags, ...bundleFlags, 'out', 'target'],
  'export-css': [...themeFlags, ...bundleFlags, 'target', 'out'],
  'export-recipe': [...themeFlags, 'out'],
  'export-native': [...themeFlags, 'target', 'format', 'out', 'all', 'json', 'name', 'slug'],
  bench: ['iterations', 'json'],
  preview: ['port'],
  'install-codex-theme': [...themeFlags, ...bundleFlags, 'user-dir'],
  'uninstall-codex-theme': ['user-dir'],
  inject: [...themeFlags, ...bundleFlags, 'target', 'port', 'port-file', 'clean'],
  'clean-inject': ['target', 'port', 'port-file'],
};

function help() {
  console.log('agent-bubbles <command> [options]  (-v | --version | -h | --help)\n\n' + Object.keys(commands).join(' | ') +
    '\n\n  -v, --version                        Print the installed package version and exit.' +
    '\n  info [--json]                        Show version, environment, targets, theme catalog, export and import formats.' +
    '\n  sync [<slug-or-preset-or-recipe> | --seed <#hex> | --from <file>] [--targets auto|all|' + SYNC_ALL_TARGETS.join(',') + '] [--mode dark|light|both] [--write | --dry-run] [--home-dir <dir>] [--out-dir <dir>] [--json]' +
    '\n    Zero-injection static color sync across editors & terminals (dry-run by default; --write writes atomically with backups; never edits VS Code settings.json).' +
    '\n  apply <slug-or-preset-or-recipe-file-or-#r-token> [--mode dark|light|auto] [--target antigravity|codex|dsh|all] [--typing-fx <fx>] [--user-dir <dir>] [--port <n>] [--dry-run] [--no-backup] [--json]' +
    '\n    Resolve a built-in preset, catalog slug, #r=v1... share token, or local recipe JSON, back up existing config, and apply it to desktop host(s).' +
    '\n  themes [--preview <id>] [--mode dark|light] [--no-color] [--json]' +
    '\n    Browse built-in presets and example recipes with WCAG grades, or preview any theme in truecolor ANSI.' +
    '\n  doctor [--target <host>] [--fix-hint] [--json]  Check Node, installed apps, saved themes and connections.' +
    '\n    --fix-hint adds OS-specific, copy-pasteable next commands without modifying any files.' +
    '\n  setup [--target <host>] [--backup]   Auto-detect installed clients, back up and apply a theme.' +
    '\n    Supports --preset, --recipe, --user-dir, --app-path, --dry-run and --json.' +
    '\n  backup [--user-dir <dir>] [--out <dir>] [--json]  Create a SHA-256 verified backup snapshot.' +
    '\n  restore [--from <dir>] [--user-dir <dir>] [--dry-run] [--json]  Restore a backup snapshot (latest if --from omitted).' +
    '\n  export-bundle [--user-dir <dir>] [--target <csv>] [--include-inline-assets] [--out <file>] [--force] [--json]' +
    '\n    Export saved desktop host recipes into a privacy-sanitized, SHA-256 verified portable JSON bundle.' +
    '\n  import-bundle <file> [--user-dir <dir>] [--target <csv>] [--no-backup] [--dry-run] [--json]' +
    '\n    Verify SHA-256 + schema, preview per-host diffs (--dry-run), back up automatically and import a desktop bundle.' +
    '\n  launch [--target <host>]             Reuse or start a desktop host and apply its theme.' +
    '\n    --dry-run prints the command. --no-inject only connects. --wait <ms> defaults to 15000.' +
    '\n    Use --app-path <executable> for a custom desktop install.' +
    '\n  watch [--target codex,dsh]            Restore themes until Ctrl+C (default target: antigravity).' +
    '\n    --interval <250..60000> defaults to 2000 ms. --clean-on-stop also removes the theme.' +
    '\n    --auto-relaunch enables the Antigravity cold-start relay. --defer-codex-theme yields managed windows.' +
    '\n  install-autostart [--dry-run] [--json]  Install the login watcher with both options enabled.' +
    '\n    --no-auto-relaunch, --no-defer-codex-theme and --no-start override the defaults.' +
    '\n  uninstall-autostart [--user-dir <dir>] [--json]  Remove the watcher and keep saved recipes.' +
    '\n  autostart-status [--target <host>] [--user-dir <dir>] [--json]  Read-only cross-platform autostart health inspection.' +
    '\n  validate <recipe.json> [--strict] [--json]       Validate a theme recipe JSON and audit its contrast.' +
    '\n  validate --all [--strict] [--dir <dir>] [--json] Validate every *.json recipe in examples/recipes (or --dir).' +
    '\n  audit <recipe.json> [--mode dark|light|both] [--min-ratio 4.5] [--fix] [--out <file>] [--strict] [--json]' +
    '\n    Run a WCAG 2.1 contrast audit; --fix computes readable fixes without mutating the input file.' +
    '\n  diff <a.json|preset|theme> <b.json|preset|theme> [--markdown] [--json] [--exit-code]' +
    '\n    Compare two recipes, built-in presets, or catalog themes layer-by-layer (--exit-code exits 1 when different).' +
    '\n  init-theme <id> [--from <preset>] [--name <title>] [--author <name>] [--out <path>] [--force] [--json]' +
    '\n    Scaffold a schema-linked community theme JSON ready for validate --strict and audit.' +
    '\n  import-theme <file> [--format ' + IMPORT_THEME_FORMATS.join('|') + '] [--theme-index <n>] [--name <title>] [--out <file>] [--force] [--json]' +
    '\n    Import any of ' + (IMPORT_THEME_FORMATS.length - 1) + ' formats (VS Code/Cursor, Zed, Base16/Base24, CSS/Tailwind, Ghostty, Kitty, Alacritty) into a schema-linked, WCAG-compliant recipe.' +
    '\n  generate-theme [--seed] <#hex> [--harmony ' + HARMONY_RULES.join('|') + '] [--vibe ' + HARMONY_VIBES.join('|') + '] [--mode dark|light] [--contrast AA|AAA] [--name <title>] [--slug <slug>] [--out <file.json>] [--export-all <out-dir>] [--preview] [--no-color] [--json]' +
    '\n    Synthesize a strict-valid, dual-mode WCAG 2.1 AA/AAA theme recipe from any seed HEX color using OKLCH color harmony.' +
    '\n    Add --preview for a dual-mode truecolor ANSI preview, --out <file.json> to write the recipe, or --export-all <out-dir> to export all ' + exportNativeTheme.formats.length + ' native formats + INDEX.txt.' +
    '\n  export-css [--preset <id>] [--recipe <file>] [--mode dark|light] [--out <file>] [--lean] [--mascot <mode>]' +
    '\n    Export standalone compiled CSS to stdout or safely to --out (add --mascot builtin-svg --lean for pure SVG).' +
    '\n  export-native [<preset-or-recipe>] [--format|--target ' + exportNativeTheme.formats.join('|') + '] [--mode dark|light] [--preset <id>] [--recipe <file>] [--name <title>] [--slug <slug>] [--out <file>] [--json]' +
    '\n  export-native [<preset-or-recipe>] --all <out-dir> [--mode dark|light] [--preset <id>] [--recipe <file>] [--name <title>] [--slug <slug>] [--json]' +
    '\n    Export static colors and design tokens for all ' + exportNativeTheme.formats.length + ' ecosystem formats (default: codex; auto mode resolves to dark).' +
    '\n    Use --all <out-dir> to write all ' + exportNativeTheme.formats.length + ' format files plus an INDEX.txt guide into a directory.' +
    '\n    Install paths: ~/.config/opencode/themes/, ~/.config/zed/themes/, ~/.config/tinted-theming/tinty/custom-schemes/base16/, ~/.config/ghostty/themes/, ~/.config/alacritty/themes/, ~/.config/wezterm/colors/, ~/.config/kitty/themes/, ~/.warp/themes/.' +
    '\n  bench [--iterations <n>] [--json]    Run the zero-dependency performance & bundle benchmark suite (source checkout).' +
    '\n\nRecipe options\n' + themeFlags.map(f => '--' + f).join(' ') +
    '\n\nBuild supports --out <dir>, --target ' + TARGETS.join('|') + ' and --lean.' +
    '\nExport JSON or CSS to stdout, or use --out <file>.\n' +
    'Use --mascot on|off|builtin-chibi|builtin-svg|custom. Use --opacity 0..1 and --blur 0..24.' +
    '\nInstall accepts --user-dir <dir>. Preview accepts --port <number>.\n' +
    'Inject and clean-inject default to Antigravity. Use --port <number> or --port-file <file> to select an endpoint.\n' +
    '  agent-bubbles inject --target codex --port 9223 --preset cyber-neon\n' +
    '  agent-bubbles inject --target dsh --port 9224 --preset qq-chibi\n' +
    '  agent-bubbles clean-inject --target codex --port 9223\n' +
    '  agent-bubbles clean-inject --target dsh --port 9224\n' +
    '  agent-bubbles build --target codex --out dist-codex\n' +
    '  agent-bubbles build --target dsh --out dist-dsh' +
    '\nRun agent-bubbles list for the module catalog or agent-bubbles themes to browse presets and recipes.');
}

function wallpaperSource(value) {
  if (/^(?:https?:|data:)/i.test(value)) return value;
  const types = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp',
    '.gif': 'gif', '.avif': 'avif', '.svg': 'svg+xml' };
  const type = types[extname(value).toLowerCase()];
  if (!type) throw new TypeError('Expected a local wallpaper image or HTTP(S)/image data URL.');
  return 'data:image/' + type + ';base64,' + readFileSync(value).toString('base64');
}

const positionalCommands = new Set([
  'sync', 'apply', 'validate', 'audit', 'diff', 'init-theme', 'import-theme', 'generate-theme', 'import-bundle', 'export-native',
]);
const booleanFlags = new Set([
  'clean', 'clean-on-stop', 'json', 'markdown', 'exit-code', 'no-inject', 'no-color', 'dry-run', 'write', 'auto-relaunch', 'defer-codex-theme',
  'no-auto-relaunch', 'no-defer-codex-theme', 'no-start', 'backup', 'no-backup', 'include-inline-assets',
  'strict', 'fix', 'fix-hint', 'force', 'all',
  ...bundleFlags,
]);
const commandStringFlags = Object.freeze({
  'export-native': new Set(['all']),
});
const commandBooleanFlags = Object.freeze({
  'generate-theme': new Set(['preview']),
});
const PACKAGE_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const DEFAULT_RECIPES_DIR = join(PACKAGE_ROOT, 'examples', 'recipes');
const SLUG_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const IMPORT_THEME_MAX_BYTES = 512 * 1024;
const IMPORT_FORMAT_LABELS = Object.freeze({
  vscode: 'VS Code',
  zed: 'Zed',
  base16: 'Base16',
  'css-vars': 'CSS variables',
  ghostty: 'Ghostty',
  kitty: 'Kitty',
  alacritty: 'Alacritty',
});

function parseOptions(command, args) {
  const stringOverrides = commandStringFlags[command];
  const booleanOverrides = commandBooleanFlags[command];
  const schema = Object.fromEntries(commands[command].map(key => [key,
    { type: (booleanFlags.has(key) || booleanOverrides?.has(key)) && !stringOverrides?.has(key) ? 'boolean' : 'string' }]));
  const allowPositionals = positionalCommands.has(command);
  let values;
  let positionals;
  try {
    ({ values, positionals } = parseArgs({ args, options: schema, allowPositionals }));
  } catch (error) {
    if (
      command === 'export-native'
      && error?.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE'
      && /'--all\b/.test(error.message)
    ) {
      throw new TypeError("Option '--all <out-dir>' requires an output directory path.");
    }
    if (
      command === 'generate-theme'
      && error?.code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE'
      && /'--export-all\b/.test(error.message)
    ) {
      throw new TypeError("Option '--export-all <out-dir>' requires an output directory path.");
    }
    throw error;
  }
  if (values.wallpaper !== undefined) values.wallpaper = wallpaperSource(values.wallpaper);
  const options = optionsFromFlags(values);
  if (allowPositionals) options._ = positionals;
  return options;
}

function requireSinglePositional(positionals, usage) {
  if (!Array.isArray(positionals) || positionals.length !== 1 || !positionals[0].trim()) {
    throw new Error('Usage: ' + usage);
  }
  return positionals[0];
}

function requireTwoPositionals(positionals, usage) {
  if (
    !Array.isArray(positionals)
    || positionals.length !== 2
    || !positionals[0].trim()
    || !positionals[1].trim()
  ) {
    throw new Error('Usage: ' + usage);
  }
  return [positionals[0], positionals[1]];
}

function resolveDiffOperand(rawInput) {
  const input = rawInput.trim();
  const isBareSlug = SLUG_ID_RE.test(input) && !FORBIDDEN_IDS.has(input);

  if (isBareSlug && Object.hasOwn(BUILTIN_PRESETS, input)) {
    return {
      ok: true,
      ref: input,
      kind: 'preset',
      id: input,
      label: input,
      recipe: { basePreset: input },
    };
  }

  if (isBareSlug) {
    const page = THEME_PAGES.find(entry => entry.slug === input || entry.id === input);
    if (page) {
      if (page.preset && Object.hasOwn(BUILTIN_PRESETS, page.id)) {
        return {
          ok: true,
          ref: input,
          kind: 'preset',
          id: page.id,
          label: input,
          recipe: { basePreset: page.id },
        };
      }
      const recipeFile = join(DEFAULT_RECIPES_DIR, `${page.id}.json`);
      const loaded = readRecipeJsonFile(recipeFile);
      if (!loaded.ok) return { ...loaded, ref: input };
      return {
        ok: true,
        ref: input,
        kind: 'theme',
        id: page.id,
        slug: page.slug,
        file: loaded.file,
        label: input,
        recipe: loaded.data,
      };
    }

    const directRecipeFile = join(DEFAULT_RECIPES_DIR, `${input}.json`);
    if (existsSync(directRecipeFile)) {
      const loaded = readRecipeJsonFile(directRecipeFile);
      if (!loaded.ok) return { ...loaded, ref: input };
      return {
        ok: true,
        ref: input,
        kind: 'theme',
        id: input,
        file: loaded.file,
        label: input,
        recipe: loaded.data,
      };
    }
  }

  const loaded = readRecipeJsonFile(input);
  if (!loaded.ok) {
    if (isBareSlug && loaded.code === 'READ_ERROR') {
      return {
        ok: false,
        ref: input,
        file: loaded.file,
        code: loaded.code,
        message: `Unknown preset/theme "${input}" and failed to read file ${input}.`,
      };
    }
    return { ...loaded, ref: input };
  }

  const validation = validateRecipe(loaded.data);
  if (!validation.valid || !validation.normalized) {
    return {
      ok: false,
      ref: input,
      file: loaded.file,
      code: 'INVALID_RECIPE',
      message: `Invalid recipe in ${input}: ${validation.errors[0]?.message ?? 'validation failed'}`,
      errors: validation.errors,
    };
  }

  return {
    ok: true,
    ref: input,
    kind: 'file',
    file: loaded.file,
    label: input,
    recipe: loaded.data,
  };
}

function diffSourceMeta(operand) {
  return {
    ref: operand.ref,
    kind: operand.kind,
    ...(operand.id !== undefined && { id: operand.id }),
    ...(operand.slug !== undefined && { slug: operand.slug }),
    ...(operand.file !== undefined && { file: operand.file }),
  };
}

function emitDiffError(failed, side, asJson) {
  if (asJson) {
    console.log(JSON.stringify({
      ok: false,
      side,
      ref: failed.ref,
      ...(failed.file !== undefined && { file: failed.file }),
      error: { code: failed.code, message: failed.message },
      ...(failed.errors && { errors: failed.errors }),
    }, null, 2));
  } else {
    console.error('agent-bubbles: ' + failed.message);
    if (failed.errors?.length) {
      for (const e of failed.errors) console.error(`  - [${e.code}] ${e.path}: ${e.message}`);
    }
  }
}

function readRecipeJsonFile(filePath) {
  const resolved = resolve(filePath);
  let raw;
  try {
    raw = readFileSync(resolved, 'utf8');
  } catch (error) {
    return { ok: false, file: resolved, code: 'READ_ERROR', message: `Failed to read ${filePath}: ${error.message}` };
  }
  try {
    return { ok: true, file: resolved, data: JSON.parse(raw) };
  } catch (error) {
    return { ok: false, file: resolved, code: 'JSON_PARSE_ERROR', message: `Invalid JSON in ${filePath}: ${error.message}` };
  }
}

function readExternalThemeFile(filePath, maxBytes = IMPORT_THEME_MAX_BYTES) {
  const resolved = resolve(filePath);
  let fd;
  try {
    const preStat = statSync(resolved);
    if (preStat.isDirectory()) {
      return {
        ok: false,
        file: resolved,
        code: 'IS_DIRECTORY',
        error: `Cannot import theme because path is a directory: ${filePath}`,
      };
    }
    if (!preStat.isFile()) {
      return {
        ok: false,
        file: resolved,
        code: 'INVALID_INPUT',
        error: `Cannot import theme because path is not a regular file: ${filePath}`,
      };
    }
    if (preStat.size > maxBytes) {
      return {
        ok: false,
        file: resolved,
        code: 'INPUT_TOO_LARGE',
        error: `Theme file ${filePath} (${preStat.size} bytes) exceeds maximum size of ${maxBytes} bytes (512 KiB).`,
      };
    }

    fd = openSync(resolved, 'r');
    const st = fstatSync(fd);
    if (st.isDirectory()) {
      return {
        ok: false,
        file: resolved,
        code: 'IS_DIRECTORY',
        error: `Cannot import theme because path is a directory: ${filePath}`,
      };
    }
    if (!st.isFile()) {
      return {
        ok: false,
        file: resolved,
        code: 'INVALID_INPUT',
        error: `Cannot import theme because path is not a regular file: ${filePath}`,
      };
    }
    if (st.size > maxBytes) {
      return {
        ok: false,
        file: resolved,
        code: 'INPUT_TOO_LARGE',
        error: `Theme file ${filePath} (${st.size} bytes) exceeds maximum size of ${maxBytes} bytes (512 KiB).`,
      };
    }

    const chunks = [];
    let totalBytes = 0;
    const buf = Buffer.allocUnsafe(Math.min(65536, maxBytes + 1));
    while (true) {
      const remaining = (maxBytes + 1) - totalBytes;
      const bytesRead = readSync(fd, buf, 0, Math.min(buf.length, remaining), null);
      if (bytesRead === 0) break;
      totalBytes += bytesRead;
      if (totalBytes > maxBytes) {
        return {
          ok: false,
          file: resolved,
          code: 'INPUT_TOO_LARGE',
          error: `Theme file ${filePath} exceeds maximum size of ${maxBytes} bytes (512 KiB).`,
        };
      }
      chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
    }
    return { ok: true, file: resolved, text: Buffer.concat(chunks, totalBytes).toString('utf8') };
  } catch (error) {
    if (error?.code === 'EISDIR') {
      return {
        ok: false,
        file: resolved,
        code: 'IS_DIRECTORY',
        error: `Cannot import theme because path is a directory: ${filePath}`,
      };
    }
    return {
      ok: false,
      file: resolved,
      code: 'READ_ERROR',
      error: `Failed to read ${filePath}: ${error.message}`,
    };
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

function slugFromThemeName(name, fallback = 'imported-theme') {
  const slug = String(name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  if (!slug || !SLUG_ID_RE.test(slug) || FORBIDDEN_IDS.has(slug)) {
    return fallback;
  }
  return slug;
}

function emitImportThemeError(failure, asJson) {
  const warnings = Array.isArray(failure.warnings) ? failure.warnings : [];
  if (asJson) {
    console.log(JSON.stringify({
      ok: false,
      code: failure.code ?? 'IMPORT_ERROR',
      error: failure.error,
      ...(failure.file !== undefined && { file: failure.file }),
      warnings,
    }, null, 2));
  } else {
    console.error('agent-bubbles: ' + failure.error);
  }
}

function formatImportThemeSummary({ result, outPath, schemaRef }) {
  const lines = [
    `Imported theme recipe: ${outPath}`,
    `Source: ${result.format} · Name: ${result.name} · Mode: ${result.mode} · Palette: ${result.recipe.surface.palette} · Accent: ${result.recipe.surface.accent}`,
    `Schema: ${schemaRef}`,
    `Contrast: ${result.contrast.grade} · min ${result.contrast.minRatio.toFixed(2)}:1 (${result.contrast.ok ? 'PASS' : 'FAIL'})`,
  ];
  if (result.warnings.length) {
    lines.push('Warnings:');
    for (const warning of result.warnings) lines.push(`  - ${warning}`);
  }
  lines.push('Next steps:');
  lines.push(`  agent-bubbles validate ${outPath} --strict`);
  lines.push(`  agent-bubbles audit ${outPath}`);
  return lines.join('\n');
}

function emitBundleError(error, asJson) {
  const errors = Array.isArray(error?.errors) ? error.errors : null;
  if (asJson) {
    console.log(JSON.stringify({
      ok: false,
      error: error.message,
      ...(errors && { errors }),
    }, null, 2));
  } else {
    console.error('agent-bubbles: ' + error.message);
    if (errors?.length) {
      for (const e of errors) console.error(`  - [${e.code}] ${e.path}: ${e.message}`);
    }
  }
}

function formatExportBundleSummary(result) {
  const exportedLabel = result.targets.length ? result.targets.join(', ') : 'none';
  const lines = [
    `Exported desktop bundle: ${result.out}`,
    `Hosts exported: ${exportedLabel}${result.missingTargets.length ? ` (missing: ${result.missingTargets.join(', ')})` : ''}`,
    `SHA-256: ${result.sha256}`,
    result.includeInlineAssets
      ? 'Inline assets: included'
      : `Inline assets: stripped (${result.omittedAssets.length} omitted)`,
  ];
  if (result.omittedAssets.length) {
    for (const asset of result.omittedAssets) {
      lines.push(`  - [${asset.kind}] ${asset.target}: ${asset.path}`);
    }
  }
  return lines.join('\n');
}

function formatImportBundleSummary(result, { noBackup = false } = {}) {
  const lines = [
    result.dryRun
      ? `Dry-run desktop bundle import into ${result.userDir} (${result.plannedCount} host(s) planned)`
      : `Imported desktop bundle into ${result.userDir} (${result.appliedCount} host(s) applied)`,
    `SHA-256: ${result.sha256}`,
  ];
  if (result.dryRun) {
    lines.push(`Backup: ${result.backupPlanned ? 'planned (pass --no-backup to skip)' : (noBackup ? 'disabled (--no-backup)' : 'none')}`);
  } else if (result.backup) {
    lines.push(`Backup created: ${result.backup.path} (${result.backup.fileCount} file(s))`);
  } else if (noBackup) {
    lines.push('Backup: skipped (--no-backup)');
  }
  if (!result.targets.length) {
    lines.push('No matching hosts in bundle to import.');
  } else {
    for (const target of result.targets) {
      const entry = result.hosts[target];
      lines.push(`  - ${target} (${getHost(target).name}): ${entry.action} — ${entry.diff.summary} (${entry.path})`);
      if (entry.previousError) {
        lines.push(`    previous recipe invalid: ${entry.previousError}`);
      }
      if (result.dryRun && entry.diff.count > 0) {
        const diffLines = formatRecipeDiffText(entry.diff, { format: 'terminal' }).split('\n').slice(1);
        for (const line of diffLines) lines.push(`    ${line}`);
      }
    }
  }
  if (result.skippedTargets.length) {
    lines.push(`Skipped (not in bundle): ${result.skippedTargets.join(', ')}`);
  }
  return lines.join('\n');
}

function formatAutostartStatus(status) {
  const icon = status.healthy ? '✔' : (status.error ? '✖' : '!');
  const state = status.error
    ? `error (${status.error})`
    : !status.installed
      ? 'not installed'
      : status.running
        ? 'running'
        : 'stopped';
  const recipe = !status.recipeExists
    ? 'missing'
    : status.recipeValid
      ? 'valid'
      : `invalid (${status.recipeError})`;
  const lines = [
    `${icon} Autostart (${status.target} · ${status.platform}): ${state}${status.healthy ? ' [healthy]' : ''}`,
    `  Summary: ${status.summary}`,
    `  Service: ${status.label} (${status.servicePath})`,
    `  Recipe:  ${recipe} (${status.recipePath})`,
  ];
  if (status.installed && status.targets.length) {
    lines.push(`  Targets: ${status.targets.join(', ')}${status.matchesTarget ? '' : ` (does not include ${status.target})`}`);
  }
  if (status.installed && !status.matchesUserDir) {
    lines.push('  UserDir: mismatch with configured watcher --user-dir');
  }
  return lines.join('\n');
}

function assertSafeOutputFileTarget(targetPath, flagName = '--out') {
  if (typeof targetPath !== 'string' || !targetPath.trim() || CONTROL_CHARS_RE.test(targetPath)) {
    throw new TypeError(`Expected a non-empty file path for ${flagName}.`);
  }
  const resolved = resolve(targetPath);
  assertOutsideAppBundle(resolved);
  const existing = lstatSync(resolved, { throwIfNoEntry: false });
  if (existing?.isSymbolicLink()) {
    throw new Error('Refusing to write through symbolic link: ' + targetPath);
  }
  if (existing?.isDirectory()) {
    throw new Error('Cannot write file because target is a directory: ' + targetPath);
  }
  return resolved;
}

function writeTextSafely(targetPath, text, { overwrite = true } = {}) {
  if (typeof targetPath !== 'string' || !targetPath.trim() || CONTROL_CHARS_RE.test(targetPath)) {
    throw new TypeError('Expected a non-empty file path for --out.');
  }
  const resolved = resolve(targetPath);
  assertOutsideAppBundle(resolved);
  const existing = lstatSync(resolved, { throwIfNoEntry: false });
  if (existing?.isSymbolicLink()) {
    throw new Error('Refusing to write through symbolic link: ' + targetPath);
  }
  if (existing?.isDirectory()) {
    throw new Error('Cannot write file because target is a directory: ' + targetPath);
  }
  if (existing && !overwrite) {
    throw new Error(`Refusing to overwrite existing file: ${resolved}. Pass --force to overwrite.`);
  }
  mkdirSync(dirname(resolved), { recursive: true });
  assertOutsideAppBundle(resolved);
  if (!overwrite) {
    try {
      writeFileSync(resolved, text, { flag: 'wx' });
    } catch (error) {
      if (error?.code === 'EEXIST') {
        throw new Error(`Refusing to overwrite existing file: ${resolved}. Pass --force to overwrite.`);
      }
      throw error;
    }
  } else {
    atomicWrite(resolved, text);
  }
  return { path: resolved, overwritten: Boolean(existing) };
}

function writeJsonSafely(targetPath, payload, { overwrite = true } = {}) {
  return writeTextSafely(targetPath, JSON.stringify(payload, null, 2) + '\n', { overwrite });
}

function ensurePlainObject(parent, key) {
  if (!parent[key] || typeof parent[key] !== 'object' || Array.isArray(parent[key])) parent[key] = {};
  return parent[key];
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const delta = max - min, l = (max + min) / 2;
  let h = 0, s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((sector % 2) - 1));
  const m = l - c / 2;
  let rn = 0, gn = 0, bn = 0;
  if (sector < 1) [rn, gn, bn] = [c, x, 0];
  else if (sector < 2) [rn, gn, bn] = [x, c, 0];
  else if (sector < 3) [rn, gn, bn] = [0, c, x];
  else if (sector < 4) [rn, gn, bn] = [0, x, c];
  else if (sector < 5) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  const clamp = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + clamp((rn + m) * 255) + clamp((gn + m) * 255) + clamp((bn + m) * 255);
}

function findDualModeAccent(accentHex, minRatio) {
  const parsed = parseHexColor(accentHex);
  if (!parsed) return null;
  const { h, s, l: l0 } = rgbToHsl(parsed);
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i <= 200; i++) {
    const l = i / 200;
    const candidate = hslToHex(h, s, l);
    if (contrastRatio(candidate, '#ffffff') >= minRatio && contrastRatio(candidate, '#262937') >= minRatio) {
      const dist = Math.abs(l - l0);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
  }
  return best;
}

function auditRecipeData(recipeObj, { mode, minRatio, strict = false }) {
  const validation = validateRecipe(recipeObj, { strict });
  return auditRecipeContrast(validation.normalized ?? recipeObj, {
    ...(mode !== undefined && { mode }),
    minRatio,
  });
}

function setModelBindingColor(recipeObj, modelId, colorKey, hex) {
  let containerKey = 'mascot.modelBindings';
  let container;
  if (recipeObj.mascot && typeof recipeObj.mascot === 'object' && recipeObj.mascot.modelBindings !== undefined) {
    container = recipeObj.mascot.modelBindings;
  } else if (recipeObj.modelBindings !== undefined) {
    containerKey = 'modelBindings';
    container = recipeObj.modelBindings;
  } else if (recipeObj.models !== undefined) {
    containerKey = 'models';
    container = recipeObj.models;
  } else {
    const mascot = ensurePlainObject(recipeObj, 'mascot');
    mascot.modelBindings = [];
    container = mascot.modelBindings;
  }

  if (Array.isArray(container)) {
    let idx = container.findIndex(item => (typeof item === 'string' ? item === modelId : item?.id === modelId));
    if (idx === -1) {
      idx = container.length;
      container.push({ id: modelId, [colorKey]: hex });
    } else if (typeof container[idx] === 'string') {
      container[idx] = { id: modelId, [colorKey]: hex };
    } else {
      container[idx] = { ...container[idx], [colorKey]: hex };
    }
    return `${containerKey}[${idx}].${colorKey}`;
  }
  const entry = container[modelId] && typeof container[modelId] === 'object' ? { ...container[modelId] } : {};
  entry[colorKey] = hex;
  container[modelId] = entry;
  return `${containerKey}.${modelId}.${colorKey}`;
}

function setSurfaceAccent(recipeObj, property, hex) {
  const surface = ensurePlainObject(recipeObj, 'surface');
  if (property === 'surface.accent') {
    surface.accent = hex;
  } else {
    const role = property.split('.')[1];
    ensurePlainObject(surface, role).accent = hex;
  }
}

function computeContrastFixes(rawRecipe, beforeAudit, { mode, minRatio }) {
  const fixedRecipe = structuredClone(rawRecipe);
  const fixes = [];
  if (beforeAudit.ok) return { fixedRecipe, fixes, after: beforeAudit };

  let currentAudit = beforeAudit;

  // Phase 1: Fix persona modelBindings accent / accentDark first (can resolve nameplate + follow-model bubbles).
  const bindingSuggestions = currentAudit.suggestions.filter(s => s.property === 'mascot.modelBindings');
  if (bindingSuggestions.length) {
    const normalized = validateRecipe(fixedRecipe).normalized ?? normalizeRecipe(fixedRecipe);
    const activeModel = matchModel(normalized.persona === 'auto' ? undefined : normalized.persona, normalized.mascot.modelBindings);
    const seenModes = new Set();
    for (const suggestion of bindingSuggestions) {
      if (seenModes.has(suggestion.mode)) continue;
      seenModes.add(suggestion.mode);
      const colorKey = suggestion.mode === 'dark' ? 'accentDark' : 'accent';
      let chosen = suggestion.suggested;
      for (const targetRatio of [minRatio, minRatio + 0.5, minRatio + 1.5, minRatio + 3, minRatio + 6, 21]) {
        const candidate = suggestReadableAccent(suggestion.current, suggestion.surface, { minRatio: Math.min(21, targetRatio) });
        const probe = structuredClone(fixedRecipe);
        setModelBindingColor(probe, activeModel.id, colorKey, candidate);
        const probeAudit = auditRecipeData(probe, { mode: suggestion.mode, minRatio });
        chosen = candidate;
        if (probeAudit.checks.filter(c => c.role === 'nameplate' || c.role === 'user').every(c => c.pass)) break;
      }
      const path = setModelBindingColor(fixedRecipe, activeModel.id, colorKey, chosen);
      if (chosen !== suggestion.current) {
        fixes.push({ path, mode: suggestion.mode, from: suggestion.current, to: chosen });
      }
    }
    currentAudit = auditRecipeData(fixedRecipe, { mode, minRatio });
  }

  // Phase 2: Fix custom surface.accent first, then any remaining per-role surface.<role>.accent overrides.
  const applyAccentProperty = property => {
    const list = currentAudit.suggestions.filter(s => s.property === property);
    if (!list.length) return;
    const currentHex = list[0].current;
    let chosen = null;
    let fixMode = null;
    if (currentAudit.modes.length > 1) {
      const dual = findDualModeAccent(currentHex, minRatio);
      if (dual) {
        const probe = structuredClone(fixedRecipe);
        setSurfaceAccent(probe, property, dual);
        const probeAudit = auditRecipeData(probe, { mode, minRatio });
        if (probeAudit.suggestions.every(s => s.property !== property)) {
          chosen = dual;
          fixMode = 'both';
        }
      }
    }
    if (!chosen) {
      const primary = list.reduce((worst, item) => (item.currentRatio < worst.currentRatio ? item : worst), list[0]);
      fixMode = primary.mode;
      chosen = suggestReadableAccent(currentHex, primary.surface, { minRatio });
      for (const targetRatio of [minRatio, minRatio + 0.5, minRatio + 1.5, minRatio + 3, 21]) {
        const candidate = suggestReadableAccent(currentHex, primary.surface, { minRatio: Math.min(21, targetRatio) });
        const probe = structuredClone(fixedRecipe);
        setSurfaceAccent(probe, property, candidate);
        const probeAudit = auditRecipeData(probe, { mode: primary.mode, minRatio });
        chosen = candidate;
        if (probeAudit.suggestions.every(s => s.property !== property)) break;
      }
    }
    setSurfaceAccent(fixedRecipe, property, chosen);
    if (chosen !== currentHex) {
      fixes.push({ path: property, mode: fixMode, from: currentHex, to: chosen });
    }
    currentAudit = auditRecipeData(fixedRecipe, { mode, minRatio });
  };

  applyAccentProperty('surface.accent');
  for (const role of ['user', 'assistant', 'composer']) {
    applyAccentProperty(`surface.${role}.accent`);
  }

  // Phase 3: Fix remaining translucent bubble opacity issues.
  const opacitySuggestions = currentAudit.suggestions.filter(
    s => /^surface\.(?:user|assistant|composer)\.opacity$/.test(s.property),
  );
  if (opacitySuggestions.length) {
    const normalized = validateRecipe(fixedRecipe).normalized ?? normalizeRecipe(fixedRecipe);
    const seenRoles = new Set();
    for (const suggestion of opacitySuggestions) {
      const role = suggestion.role;
      if (seenRoles.has(role)) continue;
      seenRoles.add(role);
      const currentOpacity = normalized.surface[role]?.opacity ?? normalized.surface.opacity;
      let bestOpacity = null;
      const startStep = Math.min(50, Math.floor(currentOpacity * 50) + 1);
      for (let step = startStep; step <= 50; step++) {
        const candidate = Number((step / 50).toFixed(2));
        const probe = structuredClone(fixedRecipe);
        ensurePlainObject(ensurePlainObject(probe, 'surface'), role).opacity = candidate;
        const probeAudit = auditRecipeData(probe, { mode, minRatio });
        if (probeAudit.checks.filter(c => c.role === role).every(c => c.pass)) {
          bestOpacity = candidate;
          break;
        }
      }
      if (bestOpacity !== null && bestOpacity !== currentOpacity) {
        ensurePlainObject(ensurePlainObject(fixedRecipe, 'surface'), role).opacity = bestOpacity;
        fixes.push({ path: `surface.${role}.opacity`, mode: suggestion.mode, from: currentOpacity, to: bestOpacity });
      }
    }
    currentAudit = auditRecipeData(fixedRecipe, { mode, minRatio });
  }

  return { fixedRecipe, fixes, after: currentAudit };
}

function formatValidateReport({ file, strict, validation, contrast }) {
  const lines = [
    `${validation.valid ? 'VALID' : 'INVALID'}  ${file} (strict: ${strict ? 'on' : 'off'})`,
    `Schema: ${validation.errors.length} error(s), ${validation.warnings.length} warning(s)`,
  ];
  if (validation.errors.length) {
    lines.push('Errors:');
    for (const e of validation.errors) lines.push(`  - [${e.code}] ${e.path}: ${e.message}`);
  }
  if (validation.warnings.length) {
    lines.push('Warnings:');
    for (const w of validation.warnings) lines.push(`  - [${w.code}] ${w.path}: ${w.message}`);
  }
  if (contrast) {
    lines.push(`Contrast: ${contrast.grade} · min ${contrast.minRatio.toFixed(2)}:1 (${contrast.modes.join(', ')}) — ${contrast.ok ? 'PASS' : `${contrast.suggestions.length} issue(s)`}`);
    if (!contrast.ok) {
      for (const s of contrast.suggestions) lines.push(`  - ${s.property}: ${s.message}`);
      lines.push(`Tip: Run \`agent-bubbles audit ${file} --fix\` to preview readable contrast fixes.`);
    }
  }
  return lines.join('\n');
}

function formatAuditReport({ file, report, targetMinRatio }) {
  const lines = [
    `AUDIT ${report.ok ? 'PASS' : 'FAIL'}  ${file} · grade ${report.grade} · min ${report.minRatio.toFixed(2)}:1 (target >= ${targetMinRatio}:1 · modes: ${report.modes.join(', ')})`,
  ];
  for (const check of report.checks) {
    const status = check.pass ? 'PASS' : 'FAIL';
    lines.push(`  ${status}  ${check.id.padEnd(22)} ${check.ratio.toFixed(2).padStart(5)}:1 (${check.grade.padEnd(4)})  ${check.foreground} on ${check.background}`);
  }
  if (report.suggestions.length) {
    lines.push('Suggestions:');
    for (const s of report.suggestions) lines.push(`  - ${s.property}: ${s.message}`);
  }
  return lines.join('\n');
}

function titleFromSlug(id) {
  return id.split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
}

function validateAllRecipes({ dir, strict }) {
  const targetDir = dir !== undefined ? resolve(dir) : DEFAULT_RECIPES_DIR;
  let stats;
  try {
    stats = statSync(targetDir);
  } catch (error) {
    return {
      ok: false,
      valid: false,
      strict,
      dir: targetDir,
      total: 0,
      passed: 0,
      failed: 0,
      results: [],
      error: { code: 'READ_ERROR', message: `Failed to read recipes directory ${dir ?? targetDir}: ${error.message}` },
    };
  }
  if (!stats.isDirectory()) {
    return {
      ok: false,
      valid: false,
      strict,
      dir: targetDir,
      total: 0,
      passed: 0,
      failed: 0,
      results: [],
      error: { code: 'READ_ERROR', message: `Path is not a directory: ${dir ?? targetDir}` },
    };
  }
  const files = readdirSync(targetDir, { withFileTypes: true })
    .filter(entry => !entry.isDirectory() && entry.name.endsWith('.json'))
    .map(entry => entry.name)
    .sort();
  if (!files.length) {
    return {
      ok: false,
      valid: false,
      strict,
      dir: targetDir,
      total: 0,
      passed: 0,
      failed: 0,
      results: [],
      error: { code: 'EMPTY_DIR', message: `No *.json recipe files found in ${dir ?? targetDir}.` },
    };
  }

  const results = [];
  for (const name of files) {
    const fullPath = join(targetDir, name);
    const loaded = readRecipeJsonFile(fullPath);
    if (!loaded.ok) {
      results.push({
        file: fullPath,
        name,
        valid: false,
        errors: [{ path: '$', code: loaded.code, message: loaded.message }],
        warnings: [],
        contrast: null,
      });
      continue;
    }
    const validation = validateRecipe(loaded.data, { strict });
    const contrast = validation.valid && validation.normalized ? auditRecipeContrast(validation.normalized) : null;
    results.push({
      file: fullPath,
      name,
      valid: validation.valid,
      errors: validation.errors,
      warnings: validation.warnings,
      contrast,
    });
  }

  const total = results.length;
  const passed = results.filter(item => item.valid).length;
  const failed = total - passed;
  const ok = failed === 0;
  return { ok, valid: ok, strict, dir: targetDir, total, passed, failed, results };
}

function formatValidateAllReport(summary, displayDir) {
  const nameWidth = Math.max(24, ...summary.results.map(r => r.name.length));
  const lines = [];
  for (const r of summary.results) {
    const status = r.valid ? 'VALID  ' : 'INVALID';
    const contrastText = r.contrast
      ? `${r.contrast.grade.padEnd(4)} (${r.contrast.minRatio.toFixed(2)}:1)`
      : '-'.padEnd(13);
    lines.push(`${status}  ${r.name.padEnd(nameWidth)}  WCAG ${contrastText}  ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
    for (const e of r.errors) lines.push(`  - [${e.code}] ${e.path}: ${e.message}`);
    for (const w of r.warnings) lines.push(`  - [WARN ${w.code}] ${w.path}: ${w.message}`);
  }
  lines.push('');
  lines.push(`Validated ${summary.total} recipe(s) in ${displayDir} (strict: ${summary.strict ? 'on' : 'off'}): ${summary.passed} passed, ${summary.failed} failed.`);
  return lines.join('\n');
}

function collectThemesCatalog() {
  const manifest = getThemePackManifest();
  const skinNames = new Map((manifest.skins ?? []).map(skin => [skin.id, skin.name]));
  const presets = Object.keys(BUILTIN_PRESETS).map(id => {
    const normalized = normalizeRecipe({ basePreset: id }, { strict: true });
    const contrast = auditRecipeContrast(normalized);
    return {
      id,
      name: skinNames.get(id) ?? titleFromSlug(id),
      kind: 'preset',
      basePreset: id,
      palette: normalized.surface.palette,
      ambient: normalized.backdrop.ambient,
      backdropEffect: normalized.backdrop.effect,
      typingFx: normalized.typingFx.effect,
      contrast: {
        grade: contrast.grade,
        minRatio: Number(contrast.minRatio.toFixed(2)),
        ok: contrast.ok,
      },
    };
  });

  const recipes = [];
  if (existsSync(DEFAULT_RECIPES_DIR)) {
    const files = readdirSync(DEFAULT_RECIPES_DIR, { withFileTypes: true })
      .filter(entry => !entry.isDirectory() && entry.name.endsWith('.json'))
      .map(entry => entry.name)
      .sort();
    for (const file of files) {
      const loaded = readRecipeJsonFile(join(DEFAULT_RECIPES_DIR, file));
      if (!loaded.ok || !loaded.data || typeof loaded.data !== 'object' || Array.isArray(loaded.data)) continue;
      const normalized = normalizeRecipe(loaded.data);
      const contrast = auditRecipeContrast(normalized);
      const slug = file.replace(/\.json$/, '');
      const id = typeof loaded.data.meta?.id === 'string' && loaded.data.meta.id.trim() ? loaded.data.meta.id : slug;
      const name = typeof loaded.data.meta?.name === 'string' && loaded.data.meta.name.trim()
        ? loaded.data.meta.name : titleFromSlug(id);
      recipes.push({
        id,
        name,
        kind: 'recipe',
        file: `examples/recipes/${file}`,
        basePreset: normalized.basePreset,
        palette: normalized.surface.palette,
        ambient: normalized.backdrop.ambient,
        backdropEffect: normalized.backdrop.effect,
        typingFx: normalized.typingFx.effect,
        ...(Array.isArray(loaded.data.meta?.tags) && loaded.data.meta.tags.length ? { tags: loaded.data.meta.tags } : {}),
        contrast: {
          grade: contrast.grade,
          minRatio: Number(contrast.minRatio.toFixed(2)),
          ok: contrast.ok,
        },
      });
    }
  }

  return {
    version: manifest.version,
    total: presets.length + recipes.length,
    presets,
    recipes,
  };
}

function formatThemesCatalog(data) {
  const all = [...data.presets, ...data.recipes];
  const width = (header, pick) => Math.max(header.length, ...all.map(item => String(pick(item)).length));
  const wId = width('ID', item => item.id);
  const wPalette = width('PALETTE', item => item.palette);
  const wAmbient = width('AMBIENT', item => item.ambient);
  const wBackdrop = width('BACKDROP', item => item.backdropEffect);
  const wTyping = width('TYPING FX', item => item.typingFx);
  const formatRow = item => [
    item.id.padEnd(wId),
    item.palette.padEnd(wPalette),
    item.ambient.padEnd(wAmbient),
    item.backdropEffect.padEnd(wBackdrop),
    item.typingFx.padEnd(wTyping),
    `${item.contrast.grade.padEnd(4)} (${item.contrast.minRatio.toFixed(2)}:1)`,
  ].join('  ');
  const header = [
    'ID'.padEnd(wId),
    'PALETTE'.padEnd(wPalette),
    'AMBIENT'.padEnd(wAmbient),
    'BACKDROP'.padEnd(wBackdrop),
    'TYPING FX'.padEnd(wTyping),
    'WCAG',
  ].join('  ');

  const lines = [
    `Agent Bubbles ${data.version} · Themes Catalog (${data.presets.length} presets, ${data.recipes.length} recipes)`,
    '',
    `Built-in Presets (${data.presets.length})`,
    header,
    ...data.presets.map(formatRow),
    '',
    `Example Recipes (${data.recipes.length})`,
    header,
    ...data.recipes.map(formatRow),
    '',
    'Tip: Preview any theme in your terminal with `agent-bubbles themes --preview <id>`, export CSS with `agent-bubbles export-css --preset <id>`, or launch Studio with `agent-bubbles preview`.',
  ];
  return lines.join('\n');
}

const ANSI_RESET = '\x1b[0m';
const ANSI_BOLD = '\x1b[1m';
const ANSI_DIM = '\x1b[2m';
const PREVIEW_CARD_WIDTH = 66;
const PREVIEW_CANVAS_WIDTH = 62;
const POPULAR_THEME_SUGGESTIONS = Object.freeze([
  'catppuccin-mocha',
  'tokyo-rain',
  'starship',
  'imessage',
  'cyber-neon',
  'sakura-breeze',
]);
const PERSONA_DISPLAY_LABELS = Object.freeze({
  gemini: 'Gemini',
  claude: 'Claude',
  chatgpt: 'ChatGPT',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  grok: 'Grok',
  kimi: 'Kimi',
});

function isTerminalColorEnabled(options, env = process.env) {
  if (options?.noColor) return false;
  if (env?.NO_COLOR !== undefined && env.NO_COLOR !== '') return false;
  return true;
}

function sanitizeCliText(value, maxLen = 64) {
  return String(value ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, maxLen);
}

function fitText(text, maxLen) {
  const str = String(text ?? '');
  if (str.length <= maxLen) return str;
  if (maxLen <= 1) return str.slice(0, maxLen);
  return str.slice(0, maxLen - 1) + '…';
}

function hexToRgbTuple(hex) {
  const parsed = parseHexColor(hex);
  if (!parsed) return [128, 128, 128];
  return [parsed.r, parsed.g, parsed.b];
}

function paintAnsi(text, { fg, bg, bold = false, dim = false } = {}, useColor = true) {
  if (!useColor) return text;
  let seq = '';
  if (bold) seq += ANSI_BOLD;
  if (dim) seq += ANSI_DIM;
  if (fg) {
    const [r, g, b] = hexToRgbTuple(fg);
    seq += `\x1b[38;2;${r};${g};${b}m`;
  }
  if (bg) {
    const [r, g, b] = hexToRgbTuple(bg);
    seq += `\x1b[48;2;${r};${g};${b}m`;
  }
  return seq ? `${seq}${text}${ANSI_RESET}` : text;
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let curr = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function listAllThemeCandidates() {
  const seen = new Set();
  for (const id of Object.keys(BUILTIN_PRESETS)) seen.add(id);
  for (const page of THEME_PAGES) {
    if (page.id) seen.add(page.id);
    if (page.slug) seen.add(page.slug);
  }
  if (existsSync(DEFAULT_RECIPES_DIR)) {
    for (const entry of readdirSync(DEFAULT_RECIPES_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory() && entry.name.endsWith('.json')) {
        seen.add(entry.name.replace(/\.json$/, ''));
      }
    }
  }
  return [...seen].sort();
}

function suggestThemeIds(rawQuery, limit = 6) {
  const candidates = listAllThemeCandidates();
  const query = sanitizeCliText(rawQuery, 64).toLowerCase();
  if (!query) return POPULAR_THEME_SUGGESTIONS.filter(id => candidates.includes(id)).slice(0, limit);

  const queryParts = query.split(/[^a-z0-9]+/).filter(Boolean);
  const scored = candidates.map(id => {
    const lower = id.toLowerCase();
    let score = levenshteinDistance(query, lower);
    if (lower.startsWith(query)) score -= 8;
    else if (lower.includes(query) || query.includes(lower)) score -= 5;
    if (queryParts.length) {
      const matches = queryParts.filter(part => lower.includes(part)).length;
      score -= matches * 3;
    }
    return { id, score, dist: levenshteinDistance(query, lower) };
  }).sort((a, b) => a.score - b.score || a.dist - b.dist || a.id.localeCompare(b.id));

  const close = scored
    .filter(item => item.score < Math.max(4, Math.ceil(query.length * 0.6)))
    .slice(0, limit)
    .map(item => item.id);
  if (close.length >= 3) return close;

  const fallback = POPULAR_THEME_SUGGESTIONS.filter(id => candidates.includes(id) && !close.includes(id));
  return [...close, ...fallback].slice(0, limit);
}

function resolvePreviewTheme(rawId) {
  const displayInput = sanitizeCliText(rawId, 64);
  const input = typeof rawId === 'string' ? rawId.trim() : '';
  const isBareSlug = Boolean(input) && SLUG_ID_RE.test(input) && !FORBIDDEN_IDS.has(input);
  if (!isBareSlug) {
    return {
      ok: false,
      code: 'UNKNOWN_THEME',
      query: displayInput,
      suggestions: suggestThemeIds(displayInput),
      message: displayInput
        ? `Unknown theme "${displayInput}".`
        : 'Missing theme ID for --preview.',
    };
  }

  const manifest = getThemePackManifest();
  const skinNames = new Map((manifest.skins ?? []).map(skin => [skin.id, skin.name]));
  const page = THEME_PAGES.find(entry => entry.slug === input || entry.id === input) ?? null;

  if (Object.hasOwn(BUILTIN_PRESETS, input) || (page?.preset && Object.hasOwn(BUILTIN_PRESETS, page.id))) {
    const id = Object.hasOwn(BUILTIN_PRESETS, input) ? input : page.id;
    const rawRecipe = { basePreset: id };
    const recipe = normalizeRecipe(rawRecipe, { strict: true });
    const title = page?.title ?? skinNames.get(id) ?? titleFromSlug(id);
    const defaultMode = recipe.mode === 'light' || recipe.mode === 'dark'
      ? recipe.mode
      : (page?.previewMode === 'light' || page?.previewMode === 'dark' ? page.previewMode : 'dark');
    return {
      ok: true,
      id,
      slug: page?.slug ?? id,
      title,
      kind: 'preset',
      file: null,
      rawRecipe,
      recipe,
      defaultMode,
      previewPersona: page?.previewPersona ?? (recipe.persona !== 'auto' ? recipe.persona : recipe.mascot.singlePersona),
    };
  }

  const loadRecipeByFile = (filePath, relFile, matchedPage) => {
    const loaded = readRecipeJsonFile(filePath);
    if (!loaded.ok || !loaded.data || typeof loaded.data !== 'object' || Array.isArray(loaded.data)) {
      return null;
    }
    const rawRecipe = loaded.data;
    const recipe = normalizeRecipe(rawRecipe);
    const stem = relFile.replace(/^examples\/recipes\//, '').replace(/\.json$/, '');
    const id = typeof rawRecipe.meta?.id === 'string' && rawRecipe.meta.id.trim()
      ? rawRecipe.meta.id.trim()
      : (matchedPage?.id ?? stem);
    const title = typeof rawRecipe.meta?.name === 'string' && rawRecipe.meta.name.trim()
      ? rawRecipe.meta.name.trim()
      : (matchedPage?.title ?? titleFromSlug(id));
    const defaultMode = recipe.mode === 'light' || recipe.mode === 'dark'
      ? recipe.mode
      : (rawRecipe.meta?.previewMode === 'light' || rawRecipe.meta?.previewMode === 'dark'
        ? rawRecipe.meta.previewMode
        : (matchedPage?.previewMode === 'light' || matchedPage?.previewMode === 'dark' ? matchedPage.previewMode : 'dark'));
    const previewPersona = rawRecipe.meta?.previewPersona
      ?? matchedPage?.previewPersona
      ?? (recipe.persona !== 'auto' ? recipe.persona : recipe.mascot.singlePersona);
    return {
      ok: true,
      id,
      slug: matchedPage?.slug ?? id,
      title,
      kind: 'recipe',
      file: relFile,
      rawRecipe,
      recipe,
      defaultMode,
      previewPersona,
    };
  };

  if (page) {
    const relFile = `examples/recipes/${page.id}.json`;
    const resolved = loadRecipeByFile(join(DEFAULT_RECIPES_DIR, `${page.id}.json`), relFile, page);
    if (resolved) return resolved;
  }

  const directFile = join(DEFAULT_RECIPES_DIR, `${input}.json`);
  if (existsSync(directFile)) {
    const resolved = loadRecipeByFile(directFile, `examples/recipes/${input}.json`, page);
    if (resolved) return resolved;
  }

  if (existsSync(DEFAULT_RECIPES_DIR)) {
    const files = readdirSync(DEFAULT_RECIPES_DIR, { withFileTypes: true })
      .filter(entry => !entry.isDirectory() && entry.name.endsWith('.json'))
      .map(entry => entry.name)
      .sort();
    for (const file of files) {
      const loaded = readRecipeJsonFile(join(DEFAULT_RECIPES_DIR, file));
      if (loaded.ok && loaded.data?.meta?.id === input) {
        const resolved = loadRecipeByFile(join(DEFAULT_RECIPES_DIR, file), `examples/recipes/${file}`, page);
        if (resolved) return resolved;
      }
    }
  }

  return {
    ok: false,
    code: 'UNKNOWN_THEME',
    query: displayInput,
    suggestions: suggestThemeIds(displayInput),
    message: `Unknown theme "${displayInput}".`,
  };
}

function parseCssVarHexTokens(cssText) {
  const tokens = {};
  for (const match of String(cssText).matchAll(/^\s*(--ab-[a-z-]+):\s*(#[0-9a-f]{6});$/gim)) {
    tokens[match[1].toLowerCase()] = match[2].toLowerCase();
  }
  return tokens;
}

function buildThemePreviewData(resolved, requestedMode) {
  const mode = requestedMode ?? resolved.defaultMode;
  const recipeInput = resolved.rawRecipe?.meta
    ? { ...resolved.recipe, meta: resolved.rawRecipe.meta }
    : { ...resolved.recipe, meta: { id: resolved.id, name: resolved.title } };
  const exported = exportNativeTheme(recipeInput, {
    target: 'css-vars',
    mode,
    name: resolved.title,
    slug: resolved.slug,
  });
  const cssTokens = parseCssVarHexTokens(exported.text);
  const colors = {
    ...exported.colors,
    canvas: cssTokens['--ab-canvas'] ?? exported.colors.paper,
    surface: cssTokens['--ab-surface'] ?? exported.colors.paper,
    elevated: cssTokens['--ab-surface-elevated'] ?? exported.colors.paper,
    border: cssTokens['--ab-border'] ?? exported.colors.muted,
    userBg: cssTokens['--ab-user-bg'] ?? exported.colors.accent,
    userInk: cssTokens['--ab-user-ink'] ?? exported.colors.ink,
    assistantBg: cssTokens['--ab-assistant-bg'] ?? exported.colors.paper,
    assistantInk: cssTokens['--ab-assistant-ink'] ?? exported.colors.ink,
    composerBg: cssTokens['--ab-composer-bg'] ?? exported.colors.paper,
    composerInk: cssTokens['--ab-composer-ink'] ?? exported.colors.ink,
    accentSafe: cssTokens['--ab-accent'] ?? exported.colors.accent,
    accentInk: cssTokens['--ab-accent-ink'] ?? exported.colors.ink,
  };

  const darkAudit = auditRecipeContrast(resolved.recipe, { mode: 'dark' });
  const lightAudit = auditRecipeContrast(resolved.recipe, { mode: 'light' });
  const bothAudit = auditRecipeContrast(resolved.recipe, { mode: 'both' });

  const contrast = {
    ok: bothAudit.ok,
    grade: bothAudit.grade,
    minRatio: Number(bothAudit.minRatio.toFixed(2)),
    activeMode: mode,
    dark: {
      ok: darkAudit.ok,
      grade: darkAudit.grade,
      minRatio: Number(darkAudit.minRatio.toFixed(2)),
    },
    light: {
      ok: lightAudit.ok,
      grade: lightAudit.grade,
      minRatio: Number(lightAudit.minRatio.toFixed(2)),
    },
  };

  return {
    id: resolved.id,
    slug: resolved.slug,
    title: resolved.title,
    kind: resolved.kind,
    file: resolved.file,
    previewPersona: resolved.previewPersona,
    mode,
    recipe: resolved.recipe,
    colors,
    contrast,
  };
}

function formatThemePreviewCard(data, { color = true } = {}) {
  const { id, slug, title, kind, file, mode, recipe, colors, contrast, previewPersona } = data;
  const W = PREVIEW_CARD_WIDTH;
  const CW = PREVIEW_CANVAS_WIDTH;
  const borderStyle = { fg: colors.border };
  const vBar = paintAnsi('│', borderStyle, color);
  const topBorder = paintAnsi('╭' + '─'.repeat(W) + '╮', borderStyle, color);
  const midBorder = paintAnsi('├' + '─'.repeat(W) + '┤', borderStyle, color);
  const botBorder = paintAnsi('╰' + '─'.repeat(W) + '╯', borderStyle, color);

  const boxRow = (content, visibleLen) => {
    const pad = Math.max(0, W - visibleLen);
    return `${vBar}${content}${' '.repeat(pad)}${vBar}`;
  };

  const personaKey = String(previewPersona || 'claude').toLowerCase();
  const personaLabel = PERSONA_DISPLAY_LABELS[personaKey] ?? titleFromSlug(personaKey);
  const activeContrast = mode === 'light' ? contrast.light : contrast.dark;

  // Header row: title + (id) on left, mode pill on right
  const idTag = slug && slug !== id ? `(${id} · ${slug})` : `(${id})`;
  const modePillRaw = color ? ` ${mode.toUpperCase()} ` : `[${mode.toUpperCase()}]`;
  const maxTitleBlock = W - 4 - modePillRaw.length - 2;
  const rawTitleMeta = fitText(`${title}  ${idTag}`, maxTitleBlock);
  const titlePart = rawTitleMeta.startsWith(title)
    ? paintAnsi(title, { fg: colors.accentSafe, bold: true }, color) +
      paintAnsi(rawTitleMeta.slice(title.length), { fg: colors.muted }, color)
    : paintAnsi(rawTitleMeta, { fg: colors.accentSafe, bold: true }, color);
  const modePill = paintAnsi(modePillRaw, { bg: colors.accentSafe, fg: colors.accentInk, bold: true }, color);
  const headerGap = Math.max(1, W - 4 - rawTitleMeta.length - modePillRaw.length);
  const headerLine = boxRow(`  ${titlePart}${' '.repeat(headerGap)}${modePill}  `, 2 + rawTitleMeta.length + headerGap + modePillRaw.length + 2);

  // Metadata rows
  const meta1Raw = fitText(
    `Palette: ${recipe.surface.palette}  ·  Shape: ${recipe.surface.shape}  ·  Border: ${recipe.surface.border}`,
    W - 4,
  );
  const meta2Raw = fitText(
    `Backdrop: ${recipe.backdrop.ambient} / ${recipe.backdrop.effect}  ·  Typing FX: ${recipe.typingFx.effect}`,
    W - 4,
  );
  const darkLabel = `${contrast.dark.grade} (${contrast.dark.minRatio.toFixed(2)}:1)`;
  const lightLabel = `${contrast.light.grade} (${contrast.light.minRatio.toFixed(2)}:1)`;
  const wcagPrefix = 'WCAG 2.1: Dark ';
  const wcagSep = ' · Light ';
  const wcagVisible = `${wcagPrefix}${darkLabel}${wcagSep}${lightLabel}`;
  const darkColor = contrast.dark.ok ? colors.added : colors.removed;
  const lightColor = contrast.light.ok ? colors.added : colors.removed;
  const wcagRendered =
    paintAnsi(wcagPrefix, { fg: colors.muted }, color) +
    paintAnsi(darkLabel, { fg: darkColor, bold: true }, color) +
    paintAnsi(wcagSep, { fg: colors.muted }, color) +
    paintAnsi(lightLabel, { fg: lightColor, bold: true }, color);

  // Swatch bar (6 columns × 10 chars = 60 chars, 2-char left padding)
  const swatches = [
    { label: 'canvas', hex: colors.canvas },
    { label: 'surface', hex: colors.surface },
    { label: 'user', hex: colors.userBg },
    { label: 'accent', hex: colors.accentSafe },
    { label: 'added', hex: colors.added },
    { label: 'removed', hex: colors.removed },
  ];
  const swatchTitleRaw = `Swatches (${mode})`;
  const swatchBars = swatches.map(s => (
    color
      ? paintAnsi('████████', { fg: s.hex, bg: s.hex }, true) + '  '
      : '[▓▓▓▓▓▓]  '
  )).join('');
  const swatchHexes = swatches.map(s => paintAnsi(s.hex.padEnd(10), { fg: colors.ink }, color)).join('');
  const swatchLabels = swatches.map(s => paintAnsi(s.label.padEnd(10), { fg: colors.muted }, color)).join('');

  // Chat Preview section (mini canvas)
  const previewTitleRaw = `Chat Preview (${mode} · ${personaLabel})`;
  const shortTitle = fitText(title, 20);
  const userText = fitText(` User: Preview ${shortTitle} bubbles! `, CW - 10);
  const assistantTag = ` Assistant · ${personaLabel} `;
  const assistantBody = fitText(` WCAG ${activeContrast.grade} (${activeContrast.minRatio.toFixed(2)}:1) verified. `, CW - 4 - assistantTag.length - 1);
  const composerText = fitText(` > Type a message...  [${recipe.typingFx.effect}] `, CW - 4);

  const canvasLines = [];
  if (color) {
    const bgFill = n => paintAnsi(' '.repeat(Math.max(0, n)), { bg: colors.canvas }, true);
    const canvasBox = content => boxRow(`  ${content}  `, CW + 4);
    canvasLines.push(canvasBox(bgFill(CW)));

    const userPadLeft = Math.max(2, CW - 2 - userText.length);
    const userBubble = paintAnsi(userText, { bg: colors.userBg, fg: colors.userInk }, true);
    canvasLines.push(canvasBox(bgFill(userPadLeft) + userBubble + bgFill(CW - userPadLeft - userText.length)));

    canvasLines.push(canvasBox(bgFill(CW)));

    const badge = paintAnsi(assistantTag, { bg: colors.accentSafe, fg: colors.accentInk, bold: true }, true);
    const reply = paintAnsi(assistantBody, { bg: colors.assistantBg, fg: colors.assistantInk }, true);
    const assistantUsed = 2 + assistantTag.length + 1 + assistantBody.length;
    canvasLines.push(canvasBox(bgFill(2) + badge + bgFill(1) + reply + bgFill(CW - assistantUsed)));

    canvasLines.push(canvasBox(bgFill(CW)));

    const compInner = composerText.padEnd(CW - 4, ' ');
    const compBar = paintAnsi(compInner, { bg: colors.composerBg, fg: colors.composerInk }, true);
    canvasLines.push(canvasBox(bgFill(2) + compBar + bgFill(2)));

    canvasLines.push(canvasBox(bgFill(CW)));
  } else {
    const innerW = CW - 2;
    const plainCanvasRow = text => {
      const fitted = fitText(text, innerW).padEnd(innerW, ' ');
      return boxRow(`  │${fitted}│  `, CW + 4);
    };
    canvasLines.push(boxRow(`  ┌${'─'.repeat(innerW)}┐  `, CW + 4));
    const userPlain = fitText(`[User] Preview ${shortTitle} bubbles!`, innerW - 2);
    const userLine = ' '.repeat(Math.max(1, innerW - 1 - userPlain.length)) + userPlain + ' ';
    canvasLines.push(plainCanvasRow(userLine));
    canvasLines.push(plainCanvasRow(''));
    const assistantPlain = ` [Assistant · ${personaLabel}] WCAG ${activeContrast.grade} (${activeContrast.minRatio.toFixed(2)}:1) verified.`;
    canvasLines.push(plainCanvasRow(assistantPlain));
    canvasLines.push(plainCanvasRow(''));
    const composerPlain = ` > Type a message...  [${recipe.typingFx.effect}]`;
    canvasLines.push(plainCanvasRow(composerPlain));
    canvasLines.push(boxRow(`  └${'─'.repeat(innerW)}┘  `, CW + 4));
  }

  const exportSource = kind === 'preset' ? `--preset ${id}` : `--recipe ${file ?? `examples/recipes/${id}.json`}`;
  const footerHint = `  Export: agent-bubbles export-native --target ghostty --mode ${mode} ${exportSource}`;

  return [
    topBorder,
    headerLine,
    midBorder,
    boxRow(`  ${paintAnsi(meta1Raw, { fg: colors.ink }, color)}`, 2 + meta1Raw.length),
    boxRow(`  ${paintAnsi(meta2Raw, { fg: colors.ink }, color)}`, 2 + meta2Raw.length),
    boxRow(`  ${wcagRendered}`, 2 + wcagVisible.length),
    midBorder,
    boxRow(`  ${paintAnsi(swatchTitleRaw, { fg: colors.muted, bold: true }, color)}`, 2 + swatchTitleRaw.length),
    boxRow(`  ${swatchBars}`, 2 + swatches.length * 10),
    boxRow(`  ${swatchHexes}`, 2 + swatches.length * 10),
    boxRow(`  ${swatchLabels}`, 2 + swatches.length * 10),
    midBorder,
    boxRow(`  ${paintAnsi(previewTitleRaw, { fg: colors.muted, bold: true }, color)}`, 2 + previewTitleRaw.length),
    ...canvasLines,
    botBorder,
    paintAnsi(footerHint, { fg: colors.muted }, color),
  ].join('\n');
}

function formatHarmonyPreviewCard(result, { color = true } = {}) {
  const { seed, harmony, vibe, mode, contrastTarget, contrast, palette, recipe } = result;
  const W = PREVIEW_CARD_WIDTH;
  const CW = PREVIEW_CANVAS_WIDTH;
  const darkPal = palette.dark;
  const borderStyle = { fg: darkPal.border };
  const vBar = paintAnsi('│', borderStyle, color);
  const topBorder = paintAnsi('╭' + '─'.repeat(W) + '╮', borderStyle, color);
  const midBorder = paintAnsi('├' + '─'.repeat(W) + '┤', borderStyle, color);
  const botBorder = paintAnsi('╰' + '─'.repeat(W) + '╯', borderStyle, color);

  const boxRow = (content, visibleLen) => {
    const pad = Math.max(0, W - visibleLen);
    return `${vBar}${content}${' '.repeat(pad)}${vBar}`;
  };

  const title = sanitizeCliText(recipe.meta?.name, 44) || `Harmony ${seed.toUpperCase()}`;
  const pillRaw = color ? ` WCAG ${contrastTarget} ` : `[WCAG ${contrastTarget}]`;
  const maxTitleLen = W - 4 - pillRaw.length - 2;
  const fittedTitle = fitText(title, maxTitleLen);
  const titleRendered = paintAnsi(fittedTitle, { fg: darkPal.accent, bold: true }, color);
  const pillRendered = paintAnsi(pillRaw, { bg: darkPal.accent, fg: darkPal.accentText, bold: true }, color);
  const headerGap = Math.max(1, W - 4 - fittedTitle.length - pillRaw.length);
  const headerLine = boxRow(
    `  ${titleRendered}${' '.repeat(headerGap)}${pillRendered}  `,
    2 + fittedTitle.length + headerGap + pillRaw.length + 2,
  );

  const meta1Raw = fitText(`Seed: ${seed}  ·  Harmony: ${harmony}  ·  Vibe: ${vibe}`, W - 4);
  const meta2Raw = fitText(
    `Mode: ${mode}  ·  Palette: ${recipe.surface.palette}  ·  Typing FX: ${recipe.typingFx.effect}`,
    W - 4,
  );

  const passGreen = '#65e6ac';
  const failRed = '#ff91a0';
  const darkBadge = `${contrast.dark.grade} (${contrast.dark.minRatio.toFixed(2)}:1)`;
  const lightBadge = `${contrast.light.grade} (${contrast.light.minRatio.toFixed(2)}:1)`;
  const wcagPrefix = 'WCAG 2.1: Dark ';
  const wcagSep = ' · Light ';
  const wcagVisible = `${wcagPrefix}${darkBadge}${wcagSep}${lightBadge}`;
  const wcagRendered =
    paintAnsi(wcagPrefix, { fg: darkPal.muted }, color) +
    paintAnsi(darkBadge, { fg: contrast.dark.ok ? passGreen : failRed, bold: true }, color) +
    paintAnsi(wcagSep, { fg: darkPal.muted }, color) +
    paintAnsi(lightBadge, { fg: contrast.light.ok ? passGreen : failRed, bold: true }, color);

  const renderModeBlock = modeKey => {
    const p = palette[modeKey];
    const c = contrast[modeKey];
    const label = modeKey === 'dark' ? 'Dark Mode' : 'Light Mode';
    const sectionTitle = fitText(
      `${label}  ·  WCAG ${c.grade} (${c.minRatio.toFixed(2)}:1)  ·  text ${p.text} on ${p.background}`,
      W - 4,
    );
    const swatches = [
      { label: 'canvas', hex: p.background },
      { label: 'user', hex: p.userBubble },
      { label: 'accent', hex: p.accent },
      { label: 'second', hex: p.secondary },
      { label: 'tertiary', hex: p.tertiary },
      { label: 'comp', hex: p.companion },
    ];
    const swatchBars = swatches.map(s => (
      color
        ? paintAnsi('████████', { fg: s.hex, bg: s.hex }, true) + '  '
        : '[▓▓▓▓▓▓]  '
    )).join('');
    const swatchHexes = swatches.map(s => paintAnsi(s.hex.padEnd(10), { fg: darkPal.text }, color)).join('');
    const swatchLabels = swatches.map(s => paintAnsi(s.label.padEnd(10), { fg: darkPal.muted }, color)).join('');

    let bubbleLine;
    if (color) {
      const bgFill = n => paintAnsi(' '.repeat(Math.max(0, n)), { bg: p.background }, true);
      const badgeText = ' Gemini ';
      const replyText = ` WCAG ${c.grade} ${c.minRatio.toFixed(2)}:1 `;
      const maxUserLen = Math.max(8, CW - 4 - badgeText.length - replyText.length - 1);
      const userText = fitText(` User: ${seed} `, maxUserLen);
      const innerGap = Math.max(1, CW - 3 - badgeText.length - replyText.length - userText.length);
      const badge = paintAnsi(badgeText, { bg: p.accent, fg: p.accentText, bold: true }, true);
      const reply = paintAnsi(replyText, { bg: p.assistantBubble, fg: p.assistantBubbleText }, true);
      const userPill = paintAnsi(userText, { bg: p.userBubble, fg: p.userBubbleText }, true);
      bubbleLine = boxRow(
        `  ${bgFill(1)}${badge}${bgFill(1)}${reply}${bgFill(innerGap)}${userPill}${bgFill(1)}  `,
        CW + 4,
      );
    } else {
      const plainBubble = fitText(
        `[Gemini] WCAG ${c.grade} (${c.minRatio.toFixed(2)}:1)  |  [User] ${seed} ${harmony}`,
        W - 4,
      );
      bubbleLine = boxRow(`  ${plainBubble}`, 2 + plainBubble.length);
    }

    return [
      boxRow(`  ${paintAnsi(sectionTitle, { fg: darkPal.muted, bold: true }, color)}`, 2 + sectionTitle.length),
      boxRow(`  ${swatchBars}`, 2 + swatches.length * 10),
      boxRow(`  ${swatchHexes}`, 2 + swatches.length * 10),
      boxRow(`  ${swatchLabels}`, 2 + swatches.length * 10),
      bubbleLine,
    ];
  };

  const personaNames = (recipe.mascot?.modelBindings ?? []).map(b => b.name || b.id).join(' · ');
  const personaSummary = fitText(
    `Personas: ${personaNames} (${(recipe.mascot?.modelBindings ?? []).length}/4 WCAG ${contrastTarget})`,
    W - 4,
  );
  const footerHint = `  Export all 12 formats: agent-bubbles generate-theme --seed "${seed}" --harmony ${harmony} --vibe ${vibe} --contrast ${contrastTarget} --export-all ./theme-pack`;

  return [
    topBorder,
    headerLine,
    midBorder,
    boxRow(`  ${paintAnsi(meta1Raw, { fg: darkPal.text }, color)}`, 2 + meta1Raw.length),
    boxRow(`  ${paintAnsi(meta2Raw, { fg: darkPal.text }, color)}`, 2 + meta2Raw.length),
    boxRow(`  ${wcagRendered}`, 2 + wcagVisible.length),
    midBorder,
    ...renderModeBlock('dark'),
    midBorder,
    ...renderModeBlock('light'),
    midBorder,
    boxRow(`  ${paintAnsi(personaSummary, { fg: darkPal.muted }, color)}`, 2 + personaSummary.length),
    botBorder,
    paintAnsi(footerHint, { fg: darkPal.muted }, color),
  ].join('\n');
}

function emitGenerateThemeError(message, asJson) {
  const safeMsg = sanitizeCliText(message, 400) || 'Failed to generate harmony theme.';
  if (asJson) {
    console.log(JSON.stringify({ ok: false, error: safeMsg }, null, 2));
  } else {
    console.error('agent-bubbles: ' + safeMsg);
  }
}

function formatGenerateThemeSummary({ result, outFile, batchExport }) {
  const lines = [
    `Generated OKLCH harmony theme: ${result.recipe.meta.name} (${result.recipe.meta.id})`,
    `Seed: ${result.seed} · Harmony: ${result.harmony} · Vibe: ${result.vibe} · Mode: ${result.mode} · Target: WCAG ${result.contrastTarget}`,
    `Contrast: Dark ${result.contrast.dark.grade} (${result.contrast.dark.minRatio.toFixed(2)}:1) · Light ${result.contrast.light.grade} (${result.contrast.light.minRatio.toFixed(2)}:1)`,
  ];
  if (outFile) {
    lines.push(`Recipe: ${outFile}`);
  }
  if (batchExport) {
    const wFmt = Math.max(...batchExport.files.map(f => f.format.length));
    const wFile = Math.max(...batchExport.files.map(f => f.filename.length));
    lines.push(`Exported ${batchExport.count} native theme formats (${batchExport.mode} mode) to ${batchExport.outDir}:`);
    for (const item of batchExport.files) {
      lines.push(`  ${item.format.padEnd(wFmt)}  ${item.filename.padEnd(wFile)}  -> ${item.installPath}`);
    }
    lines.push(`Index: ${batchExport.indexFile}`);
  }
  if (outFile) {
    lines.push('Next steps:');
    lines.push(`  agent-bubbles validate ${outFile} --strict`);
    lines.push(`  agent-bubbles audit ${outFile} --strict`);
  }
  return lines.join('\n');
}

function resolveSchemaRef(targetPath) {
  const packageSchema = join(PACKAGE_ROOT, 'schemas', 'recipe.schema.json');
  const relFromPkg = relative(PACKAGE_ROOT, targetPath);
  if (relFromPkg && !relFromPkg.startsWith('..') && !isAbsolute(relFromPkg) && existsSync(packageSchema)) {
    const rel = relative(dirname(targetPath), packageSchema).replaceAll('\\', '/');
    return rel.startsWith('.') ? rel : './' + rel;
  }
  const cwdSchema = join(process.cwd(), 'schemas', 'recipe.schema.json');
  const relFromCwd = relative(process.cwd(), targetPath);
  if (relFromCwd && !relFromCwd.startsWith('..') && !isAbsolute(relFromCwd) && existsSync(cwdSchema)) {
    const rel = relative(dirname(targetPath), cwdSchema).replaceAll('\\', '/');
    return rel.startsWith('.') ? rel : './' + rel;
  }
  return '../../schemas/recipe.schema.json';
}

const DEFAULT_WEB_SITES = Object.freeze([
  Object.freeze({ id: 'chatgpt', name: 'ChatGPT', origin: 'https://chatgpt.com' }),
  Object.freeze({ id: 'gemini', name: 'Gemini', origin: 'https://gemini.google.com' }),
  Object.freeze({ id: 'claude', name: 'Claude', origin: 'https://claude.ai' }),
  Object.freeze({ id: 'deepseek', name: 'DeepSeek', origin: 'https://chat.deepseek.com' }),
  Object.freeze({ id: 'perplexity', name: 'Perplexity', origin: 'https://www.perplexity.ai' }),
  Object.freeze({ id: 'grok', name: 'Grok', origin: 'https://grok.com' }),
  Object.freeze({ id: 'qwen', name: 'Qwen', origin: 'https://chat.qwen.ai' }),
  Object.freeze({ id: 'mistral', name: 'Mistral', origin: 'https://chat.mistral.ai' }),
  Object.freeze({ id: 'poe', name: 'Poe', origin: 'https://poe.com' }),
  Object.freeze({ id: 'kimi', name: 'Kimi', origin: 'https://www.kimi.com' }),
  Object.freeze({ id: 'copilot', name: 'Copilot', origin: 'https://copilot.microsoft.com' }),
  Object.freeze({ id: 'meta-ai', name: 'Meta AI', origin: 'https://www.meta.ai' }),
]);

const NATIVE_FORMAT_METADATA = Object.freeze({
  codex: Object.freeze({
    ecosystem: 'Codex Desktop',
    extension: '.theme.txt',
    installPath: 'Codex Settings → Appearance → Import',
  }),
  opencode: Object.freeze({
    ecosystem: 'OpenCode TUI (V2)',
    extension: '.json',
    installPath: '~/.config/opencode/themes/',
  }),
  vscode: Object.freeze({
    ecosystem: 'VS Code / Cursor / Windsurf',
    extension: '.vscode.json',
    installPath: 'User settings.json (workbench.colorCustomizations)',
  }),
  zed: Object.freeze({
    ecosystem: 'Zed Editor (v0.2.0)',
    extension: '.zed.json',
    installPath: '~/.config/zed/themes/',
  }),
  'css-vars': Object.freeze({
    ecosystem: 'CSS Custom Properties',
    extension: '.tokens.css',
    installPath: 'Import in your stylesheet (:root or [data-theme])',
  }),
  tailwind: Object.freeze({
    ecosystem: 'Tailwind CSS v4 @theme',
    extension: '.tailwind.css',
    installPath: 'Paste into app.css after @import "tailwindcss";',
  }),
  base16: Object.freeze({
    ecosystem: 'Base16 / Tinted Theming (Neovim, Helix, Vim, tmux)',
    extension: '.base16.yaml',
    installPath: '~/.config/tinted-theming/tinty/custom-schemes/base16/',
  }),
  ghostty: Object.freeze({
    ecosystem: 'Ghostty Terminal',
    extension: '.ghostty',
    installPath: '~/.config/ghostty/themes/',
  }),
  alacritty: Object.freeze({
    ecosystem: 'Alacritty Terminal (v0.13+)',
    extension: '.alacritty.toml',
    installPath: '~/.config/alacritty/themes/',
  }),
  wezterm: Object.freeze({
    ecosystem: 'WezTerm Terminal',
    extension: '.wezterm.toml',
    installPath: '~/.config/wezterm/colors/',
  }),
  kitty: Object.freeze({
    ecosystem: 'Kitty Terminal',
    extension: '.kitty.conf',
    installPath: '~/.config/kitty/themes/',
  }),
  warp: Object.freeze({
    ecosystem: 'Warp Terminal',
    extension: '.warp.yaml',
    installPath: '~/.warp/themes/',
  }),
});

function resolveExportNativePositional(rawInput) {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    throw new TypeError('Expected a non-empty preset ID, theme slug, or recipe file path.');
  }
  if (CONTROL_CHARS_RE.test(rawInput)) {
    throw new TypeError('Theme argument contains invalid control characters.');
  }
  const input = rawInput.trim();
  const isBareSlug = SLUG_ID_RE.test(input) && !FORBIDDEN_IDS.has(input);

  if (isBareSlug && Object.hasOwn(BUILTIN_PRESETS, input)) {
    return { basePreset: input };
  }

  if (isBareSlug) {
    const page = THEME_PAGES.find(entry => entry.slug === input || entry.id === input);
    if (page) {
      if (page.preset && Object.hasOwn(BUILTIN_PRESETS, page.id)) {
        return { basePreset: page.id };
      }
      const recipeFile = join(DEFAULT_RECIPES_DIR, `${page.id}.json`);
      const loaded = readRecipeJsonFile(recipeFile);
      if (!loaded.ok) throw new Error(loaded.message);
      return { recipe: loaded.file };
    }

    const directRecipeFile = join(DEFAULT_RECIPES_DIR, `${input}.json`);
    if (existsSync(directRecipeFile)) {
      const loaded = readRecipeJsonFile(directRecipeFile);
      if (!loaded.ok) throw new Error(loaded.message);
      return { recipe: loaded.file };
    }
  }

  const loaded = readRecipeJsonFile(input);
  if (!loaded.ok) {
    if (isBareSlug && loaded.code === 'READ_ERROR') {
      throw new Error(`Unknown preset/theme "${input}" and failed to read recipe file ${input}.`);
    }
    throw new Error(loaded.message);
  }
  return { recipe: loaded.file };
}

function resolveSafeOutputFile(outDir, filename) {
  if (typeof filename !== 'string' || !filename.trim() || CONTROL_CHARS_RE.test(filename)) {
    throw new Error(`Invalid generated export filename: ${String(filename)}`);
  }
  if (filename === '.' || filename === '..' || filename.includes('/') || filename.includes('\\') || isAbsolute(filename)) {
    throw new Error(`Refusing unsafe export filename outside output directory: ${filename}`);
  }
  const baseDir = resolve(outDir);
  const fullPath = resolve(baseDir, filename);
  const rel = relative(baseDir, fullPath);
  if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.includes('/') || rel.includes('\\')) {
    throw new Error(`Refusing path traversal outside output directory: ${filename}`);
  }
  return fullPath;
}

function formatNativeBatchIndex({ displayName, mode, entries }) {
  const safeTitle = sanitizeCliText(displayName, 64) || 'Agent Bubbles Theme';
  const wFmt = Math.max('FORMAT'.length, ...entries.map(e => e.format.length));
  const wFile = Math.max('FILENAME'.length, ...entries.map(e => e.filename.length));
  const wEco = Math.max('ECOSYSTEM'.length, ...entries.map(e => e.ecosystem.length));
  const lines = [
    `Agent Bubbles — Native Theme Export Bundle (${entries.length} formats)`,
    `Theme: ${safeTitle} (${mode} mode)`,
    '',
    [
      'FORMAT'.padEnd(wFmt),
      'FILENAME'.padEnd(wFile),
      'ECOSYSTEM'.padEnd(wEco),
      'INSTALL PATH',
    ].join('  '),
    ...entries.map(entry => [
      entry.format.padEnd(wFmt),
      entry.filename.padEnd(wFile),
      entry.ecosystem.padEnd(wEco),
      entry.installPath,
    ].join('  ')),
  ];
  return lines.join('\n') + '\n';
}

function planNativeBatchExport({ recipeInput, outDirArg, flagName = '--all', mode, name, slug, fallbackDisplayName }) {
  if (typeof outDirArg !== 'string' || !outDirArg.trim() || CONTROL_CHARS_RE.test(outDirArg)) {
    throw new TypeError(`Expected a non-empty output directory path for ${flagName} <out-dir>.`);
  }
  const outDir = resolve(outDirArg);
  assertOutsideAppBundle(outDir);
  const existingDir = lstatSync(outDir, { throwIfNoEntry: false });
  if (existingDir?.isSymbolicLink()) {
    throw new Error('Refusing to write through symbolic link: ' + outDirArg);
  }
  if (existingDir && !existingDir.isDirectory()) {
    throw new Error('Cannot export all formats because target is not a directory: ' + outDirArg);
  }

  const planned = [];
  const seenFilenames = new Set();
  let resolvedMode = null;
  let resolvedColors = null;
  for (const fmt of exportNativeTheme.formats) {
    const exported = exportNativeTheme(recipeInput, {
      target: fmt,
      ...(mode !== undefined && { mode }),
      ...(name !== undefined && { name }),
      ...(slug !== undefined && { slug }),
    });
    if (seenFilenames.has(exported.filename)) {
      throw new Error(`Duplicate generated filename in batch export: ${exported.filename}`);
    }
    seenFilenames.add(exported.filename);
    const fullPath = resolveSafeOutputFile(outDir, exported.filename);
    const meta = NATIVE_FORMAT_METADATA[fmt];
    resolvedMode ??= exported.mode;
    resolvedColors ??= exported.colors;
    planned.push({
      format: exported.format,
      ecosystem: meta?.ecosystem ?? fmt,
      filename: exported.filename,
      path: fullPath,
      mime: exported.mime,
      installPath: meta?.installPath ?? '',
      text: exported.text,
      bytes: Buffer.byteLength(exported.text, 'utf8'),
    });
  }

  const nonEmpty = value => (typeof value === 'string' && value.trim() ? value.trim() : null);
  const displayName = nonEmpty(name)
    ?? nonEmpty(recipeInput?.meta?.name)
    ?? (nonEmpty(slug) ? titleFromSlug(slug.trim()) : null)
    ?? (nonEmpty(recipeInput?.meta?.id) ? titleFromSlug(recipeInput.meta.id.trim()) : null)
    ?? fallbackDisplayName;
  const indexPath = resolveSafeOutputFile(outDir, 'INDEX.txt');
  const indexText = formatNativeBatchIndex({ displayName, mode: resolvedMode, entries: planned });

  for (const dest of [...planned.map(item => item.path), indexPath]) {
    assertOutsideAppBundle(dest);
    const existingFile = lstatSync(dest, { throwIfNoEntry: false });
    if (existingFile?.isSymbolicLink()) {
      throw new Error('Refusing to write through symbolic link: ' + dest);
    }
    if (existingFile?.isDirectory()) {
      throw new Error('Cannot write file because target is a directory: ' + dest);
    }
  }

  return { outDir, mode: resolvedMode, colors: resolvedColors, indexPath, indexText, planned };
}

function commitNativeBatchExport(plan) {
  mkdirSync(plan.outDir, { recursive: true });
  assertOutsideAppBundle(plan.outDir);
  for (const item of plan.planned) {
    writeTextSafely(item.path, item.text, { overwrite: true });
  }
  writeTextSafely(plan.indexPath, plan.indexText, { overwrite: true });
  return {
    outDir: plan.outDir,
    mode: plan.mode,
    count: plan.planned.length,
    indexFile: plan.indexPath,
    colors: plan.colors,
    files: plan.planned.map(({ text: _text, ...summary }) => summary),
  };
}

async function loadSupportedWebSites() {
  const controllerPath = join(PACKAGE_ROOT, 'extension', 'controller.mjs');
  if (existsSync(controllerPath)) {
    try {
      const mod = await import(pathToFileURL(controllerPath).href);
      if (Array.isArray(mod.SUPPORTED_ORIGINS) && mod.SUPPORTED_ORIGINS.length) {
        return mod.SUPPORTED_ORIGINS.map(origin => {
          const name = mod.HOST_LABELS?.[origin] ?? origin;
          const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          return { id, name, origin };
        });
      }
    } catch {
      // Fall back to static list when extension sources are unavailable (e.g. npm tarball).
    }
  }
  return DEFAULT_WEB_SITES.map(site => ({ ...site }));
}

async function collectInfo() {
  const pkg = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));
  const manifest = getThemePackManifest();
  const presets = Object.keys(BUILTIN_PRESETS);
  const recipes = [];
  if (existsSync(DEFAULT_RECIPES_DIR)) {
    const files = readdirSync(DEFAULT_RECIPES_DIR, { withFileTypes: true })
      .filter(entry => !entry.isDirectory() && entry.name.endsWith('.json'))
      .map(entry => entry.name)
      .sort();
    for (const file of files) {
      const loaded = readRecipeJsonFile(join(DEFAULT_RECIPES_DIR, file));
      if (!loaded.ok || !loaded.data || typeof loaded.data !== 'object' || Array.isArray(loaded.data)) continue;
      const slug = file.replace(/\.json$/, '');
      const id = typeof loaded.data.meta?.id === 'string' && loaded.data.meta.id.trim() ? loaded.data.meta.id : slug;
      recipes.push(id);
    }
  }
  const desktopTargets = TARGETS.filter(id => id !== 'generic').map(id => {
    const host = HOSTS[id];
    return {
      id: host.id,
      name: host.name,
      defaultPort: host.defaultPort,
      compatibility: manifest.hostCompatibility?.[id] ?? null,
    };
  });
  const webTargets = await loadSupportedWebSites();
  const nativeExportFormats = exportNativeTheme.formats.map(id => ({
    id,
    ecosystem: NATIVE_FORMAT_METADATA[id]?.ecosystem ?? id,
    extension: NATIVE_FORMAT_METADATA[id]?.extension ?? '',
    installPath: NATIVE_FORMAT_METADATA[id]?.installPath ?? '',
  }));
  const importThemeFormats = IMPORT_THEME_FORMATS.filter(id => id !== 'auto').map(id => ({
    id,
    label: IMPORT_FORMAT_LABELS[id] ?? id,
  }));

  return {
    name: pkg.name,
    version: pkg.version,
    schemaVersion: manifest.schemaVersion,
    license: pkg.license ?? 'MIT',
    environment: {
      node: process.version,
      nodeRequired: pkg.engines?.node ?? '>=22.13.0',
      platform: process.platform,
      arch: process.arch,
      release: osRelease(),
    },
    targets: {
      all: [...TARGETS],
      desktop: desktopTargets,
      web: webTargets,
    },
    catalog: {
      total: presets.length + recipes.length,
      presetsCount: presets.length,
      recipesCount: recipes.length,
      presets,
      recipes,
    },
    nativeExportFormats,
    importThemeFormats,
    harmonyRules: [...HARMONY_RULES],
    harmonyVibes: [...HARMONY_VIBES],
    commands: Object.keys(commands),
    personas: {
      builtin: (manifest.personas ?? []).map(p => p.id),
      additional: (manifest.modelBindings ?? []).map(m => m.id),
    },
  };
}

function formatInfoReport(info) {
  const desktopList = info.targets.desktop
    .map(t => `${t.id} (${t.name}${t.defaultPort ? ` :${t.defaultPort}` : ''})`)
    .join(', ');
  const webSites = info.targets.web.map(s => s.name).join(', ');
  const formats = info.nativeExportFormats.map(f => f.id).join(', ');
  const importFormats = (info.importThemeFormats ?? []).map(f => f.id).join(', ');
  const harmonyRules = (info.harmonyRules ?? []).join(', ');
  const harmonyVibes = (info.harmonyVibes ?? []).join(', ');
  const personas = `${info.personas.builtin.join(', ')}${info.personas.additional.length ? ` (+ ${info.personas.additional.join(', ')})` : ''}`;
  return [
    `Agent Bubbles v${info.version} (ThemeRecipe v${info.schemaVersion} · ${info.license})`,
    `Environment:   Node ${info.environment.node} (requires ${info.environment.nodeRequired}) · ${info.environment.platform} ${info.environment.arch} (${info.environment.release})`,
    `Desktop hosts: ${desktopList}`,
    `Web targets:   generic SDK + ${info.targets.web.length} extension sites (${webSites})`,
    `Theme catalog: ${info.catalog.total} themes (${info.catalog.presetsCount} built-in presets + ${info.catalog.recipesCount} example recipes)`,
    `Native export: ${info.nativeExportFormats.length} formats (${formats})`,
    `Theme import:  ${info.importThemeFormats.length} formats (${importFormats})`,
    `Harmony gen:   ${info.harmonyRules.length} rules (${harmonyRules}) × ${info.harmonyVibes.length} vibes (${harmonyVibes}) via generate-theme`,
    `Personas:      ${personas}`,
  ].join('\n');
}

function catalog() {
  const m = getThemePackManifest();
  const ids = list => list.map(item => item.id ?? item).join(', ');
  const rows = [
    ['Targets', m.targets], ['Presets', m.presets], ['Skins', m.skins], ['Shapes', m.surfaces.shapes], ['Borders', m.surfaces.borders],
    ['Color sources', m.surfaces.colorSources], ['Palettes', m.surfaces.palettes],
    ['Backdrop particles', m.backdrops.effects], ['Ambient layers', m.backdrops.ambient],
    ['Typing FX', m.typingFx.effects], ['Typing anchors', m.typingFx.anchors], ['Typing palettes', m.typingFx.palettes],
    ...Object.entries(m.ornaments), ...Object.entries(m.mascot),
    ['Personas', ['auto', ...m.personas]], ['Additional model rules', m.modelBindings], ['Scopes', m.scopes], ['Restraints', m.restraints],
  ];
  console.log(['Agent Bubbles ' + m.version + ' · ThemeRecipe v' + m.schemaVersion, ...rows.map(([key, items]) => key + ': ' + ids(items))].join('\n'));
}

function readPackageVersion() {
  return JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')).version;
}

const APPLY_USAGE = 'agent-bubbles apply <slug-or-preset-or-recipe-file-or-#r-token> [--mode dark|light|auto] [--target antigravity|codex|dsh|all] [--typing-fx <fx>] [--user-dir <dir>] [--port <n>] [--dry-run] [--no-backup] [--json]';
const APPLY_DESKTOP_TARGETS = Object.freeze(['antigravity', 'codex', 'dsh']);
const APPLY_COLOR_MODES = Object.freeze(['dark', 'light', 'auto']);

function readBoundedRecipeFile(filePath, maxBytes = VALIDATION_LIMITS.maxTotalBytes) {
  const resolved = resolve(filePath);
  let fd;
  try {
    const preStat = statSync(resolved);
    if (preStat.isDirectory()) {
      return {
        ok: false,
        file: resolved,
        code: 'IS_DIRECTORY',
        message: `Cannot read recipe because path is a directory: ${sanitizeCliText(filePath, 120)}`,
      };
    }
    if (!preStat.isFile()) {
      return {
        ok: false,
        file: resolved,
        code: 'INVALID_INPUT',
        message: `Cannot read recipe because path is not a regular file: ${sanitizeCliText(filePath, 120)}`,
      };
    }
    if (preStat.size > maxBytes) {
      return {
        ok: false,
        file: resolved,
        code: 'INPUT_TOO_LARGE',
        message: `Recipe file ${sanitizeCliText(filePath, 120)} (${preStat.size} bytes) exceeds maximum size of ${maxBytes} bytes.`,
      };
    }

    fd = openSync(resolved, 'r');
    const st = fstatSync(fd);
    if (st.isDirectory()) {
      return {
        ok: false,
        file: resolved,
        code: 'IS_DIRECTORY',
        message: `Cannot read recipe because path is a directory: ${sanitizeCliText(filePath, 120)}`,
      };
    }
    if (!st.isFile()) {
      return {
        ok: false,
        file: resolved,
        code: 'INVALID_INPUT',
        message: `Cannot read recipe because path is not a regular file: ${sanitizeCliText(filePath, 120)}`,
      };
    }
    if (st.size > maxBytes) {
      return {
        ok: false,
        file: resolved,
        code: 'INPUT_TOO_LARGE',
        message: `Recipe file ${sanitizeCliText(filePath, 120)} (${st.size} bytes) exceeds maximum size of ${maxBytes} bytes.`,
      };
    }

    const chunks = [];
    let totalBytes = 0;
    const buf = Buffer.allocUnsafe(Math.min(65536, maxBytes + 1));
    while (true) {
      const remaining = (maxBytes + 1) - totalBytes;
      const bytesRead = readSync(fd, buf, 0, Math.min(buf.length, remaining), null);
      if (bytesRead === 0) break;
      totalBytes += bytesRead;
      if (totalBytes > maxBytes) {
        return {
          ok: false,
          file: resolved,
          code: 'INPUT_TOO_LARGE',
          message: `Recipe file ${sanitizeCliText(filePath, 120)} exceeds maximum size of ${maxBytes} bytes.`,
        };
      }
      chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
    }
    const text = Buffer.concat(chunks, totalBytes).toString('utf8');
    try {
      return { ok: true, file: resolved, data: JSON.parse(text) };
    } catch (error) {
      return {
        ok: false,
        file: resolved,
        code: 'JSON_PARSE_ERROR',
        message: `Invalid JSON in ${sanitizeCliText(filePath, 120)}: ${error.message}`,
      };
    }
  } catch (error) {
    if (error?.code === 'EISDIR') {
      return {
        ok: false,
        file: resolved,
        code: 'IS_DIRECTORY',
        message: `Cannot read recipe because path is a directory: ${sanitizeCliText(filePath, 120)}`,
      };
    }
    return {
      ok: false,
      file: resolved,
      code: 'READ_ERROR',
      message: `Failed to read ${sanitizeCliText(filePath, 120)}: ${error.message}`,
    };
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch {}
    }
  }
}

async function resolveApplyTheme(rawInput) {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    return { ok: false, code: 'MISSING_THEME', message: 'Usage: ' + APPLY_USAGE };
  }
  if (CONTROL_CHARS_RE.test(rawInput)) {
    return { ok: false, code: 'INVALID_THEME', message: 'Theme argument contains invalid control characters.' };
  }
  const input = rawInput.trim();
  const isBareSlug = SLUG_ID_RE.test(input) && !FORBIDDEN_IDS.has(input);
  const manifest = getThemePackManifest();
  const skinNames = new Map((manifest.skins ?? []).map(skin => [skin.id, skin.name]));

  const resolvePreset = (presetId, matchedPage) => {
    const validation = validateRecipe({ basePreset: presetId }, { strict: true });
    if (!validation.valid || !validation.normalized) {
      return {
        ok: false,
        code: 'INVALID_RECIPE',
        message: `Invalid built-in preset "${presetId}": ${validation.errors[0]?.message ?? 'validation failed'}`,
        errors: validation.errors,
      };
    }
    return {
      ok: true,
      source: 'preset',
      id: presetId,
      slug: matchedPage?.slug ?? presetId,
      title: matchedPage?.title ?? skinNames.get(presetId) ?? titleFromSlug(presetId),
      file: null,
      recipe: validation.normalized,
    };
  };

  const resolveCatalogFile = (filePath, matchedPage, fallbackSlug) => {
    const loaded = readBoundedRecipeFile(filePath, VALIDATION_LIMITS.maxTotalBytes);
    if (!loaded.ok) return loaded;
    const validation = validateRecipe(loaded.data, { strict: true });
    if (!validation.valid || !validation.normalized) {
      return {
        ok: false,
        code: 'INVALID_RECIPE',
        file: loaded.file,
        message: `Invalid catalog recipe "${fallbackSlug}": ${validation.errors[0]?.message ?? 'validation failed'}`,
        errors: validation.errors,
      };
    }
    const metaId = typeof loaded.data?.meta?.id === 'string' && loaded.data.meta.id.trim()
      ? loaded.data.meta.id.trim()
      : null;
    const id = matchedPage?.id ?? metaId ?? fallbackSlug;
    const slug = matchedPage?.slug ?? fallbackSlug;
    const title = typeof loaded.data?.meta?.name === 'string' && loaded.data.meta.name.trim()
      ? loaded.data.meta.name.trim()
      : (matchedPage?.title ?? titleFromSlug(id));
    return {
      ok: true,
      source: 'catalog',
      id,
      slug,
      title,
      file: loaded.file,
      recipe: validation.normalized,
    };
  };

  // Priority 1: Built-in preset ID
  if (isBareSlug && Object.hasOwn(BUILTIN_PRESETS, input)) {
    const page = THEME_PAGES.find(entry => entry.id === input || entry.slug === input) ?? null;
    return resolvePreset(input, page);
  }

  // Priority 2: Catalog / gallery / classic recipe slug
  if (isBareSlug) {
    const page = THEME_PAGES.find(entry => entry.slug === input || entry.id === input) ?? null;
    if (page) {
      if (page.preset && Object.hasOwn(BUILTIN_PRESETS, page.id)) {
        return resolvePreset(page.id, page);
      }
      return resolveCatalogFile(join(DEFAULT_RECIPES_DIR, `${page.id}.json`), page, page.slug);
    }

    const directRecipeFile = join(DEFAULT_RECIPES_DIR, `${input}.json`);
    if (existsSync(directRecipeFile)) {
      return resolveCatalogFile(directRecipeFile, null, input);
    }

    if (existsSync(DEFAULT_RECIPES_DIR)) {
      const files = readdirSync(DEFAULT_RECIPES_DIR, { withFileTypes: true })
        .filter(entry => !entry.isDirectory() && entry.name.endsWith('.json'))
        .map(entry => entry.name)
        .sort();
      for (const file of files) {
        const candidatePath = join(DEFAULT_RECIPES_DIR, file);
        const loaded = readBoundedRecipeFile(candidatePath, VALIDATION_LIMITS.maxTotalBytes);
        if (loaded.ok && loaded.data?.meta?.id === input) {
          return resolveCatalogFile(candidatePath, null, input);
        }
      }
    }
  }

  // Priority 3: #r=v1... or v1... share token
  const looksLikeShareToken = /^#?r=/i.test(input)
    || (/^v\d+\./i.test(input) && !/\.json$/i.test(input) && !input.includes('/') && !input.includes('\\') && !existsSync(resolve(input)));
  if (looksLikeShareToken) {
    let decoded;
    try {
      decoded = await decodeShareRecipe(input);
    } catch (error) {
      return {
        ok: false,
        code: 'INVALID_SHARE_TOKEN',
        message: `Invalid share token: ${error?.message ?? 'failed to decode'}`,
      };
    }
    const validation = validateRecipe(decoded.recipe, { strict: true });
    if (!validation.valid || !validation.normalized) {
      return {
        ok: false,
        code: 'INVALID_RECIPE',
        message: `Decoded share recipe failed strict validation: ${validation.errors[0]?.message ?? 'validation failed'}`,
        errors: validation.errors,
      };
    }
    const baseId = validation.normalized.basePreset;
    return {
      ok: true,
      source: 'share-token',
      id: baseId,
      slug: baseId,
      title: `${titleFromSlug(baseId)} (Shared)`,
      file: null,
      omitted: decoded.omitted,
      recipe: validation.normalized,
    };
  }

  // Priority 4: Local .json recipe file path (bounded read + strict validateRecipe)
  if (isBareSlug && !existsSync(resolve(input))) {
    const safeInput = sanitizeCliText(input, 64);
    return {
      ok: false,
      code: 'UNKNOWN_THEME',
      message: `Unknown theme "${safeInput}".`,
      suggestions: suggestThemeIds(safeInput),
    };
  }

  const loaded = readBoundedRecipeFile(input, VALIDATION_LIMITS.maxTotalBytes);
  if (!loaded.ok) return loaded;

  const validation = validateRecipe(loaded.data, { strict: true });
  if (!validation.valid || !validation.normalized) {
    return {
      ok: false,
      code: 'INVALID_RECIPE',
      file: loaded.file,
      message: `Invalid recipe in ${sanitizeCliText(input, 120)}: ${validation.errors[0]?.message ?? 'validation failed'}`,
      errors: validation.errors,
    };
  }

  const rawMeta = loaded.data?.meta;
  const stem = basename(loaded.file, extname(loaded.file));
  const id = typeof rawMeta?.id === 'string' && rawMeta.id.trim()
    ? rawMeta.id.trim()
    : slugFromThemeName(stem, 'custom-recipe');
  const title = typeof rawMeta?.name === 'string' && rawMeta.name.trim()
    ? rawMeta.name.trim()
    : titleFromSlug(id);
  return {
    ok: true,
    source: 'file',
    id,
    slug: id,
    title,
    file: loaded.file,
    recipe: validation.normalized,
  };
}

function resolveApplyTargets(rawTarget) {
  if (rawTarget === undefined) {
    return { label: 'antigravity', targets: ['antigravity'] };
  }
  if (typeof rawTarget !== 'string' || !rawTarget.trim() || CONTROL_CHARS_RE.test(rawTarget)) {
    throw Object.assign(
      new TypeError('Invalid --target. Choose antigravity, codex, dsh, or all.'),
      { code: 'INVALID_TARGET' },
    );
  }
  const trimmed = rawTarget.trim().toLowerCase();
  if (trimmed === 'all') {
    return { label: 'all', targets: [...APPLY_DESKTOP_TARGETS] };
  }
  const parts = trimmed.split(',').map(part => part.trim());
  const seen = new Set();
  const targets = [];
  for (const part of parts) {
    if (!part || part === 'all' || FORBIDDEN_IDS.has(part) || !APPLY_DESKTOP_TARGETS.includes(part)) {
      throw Object.assign(
        new TypeError(`Invalid --target "${sanitizeCliText(rawTarget, 48)}". Choose antigravity, codex, dsh, or all.`),
        { code: 'INVALID_TARGET' },
      );
    }
    desktopHost(part);
    if (!seen.has(part)) {
      seen.add(part);
      targets.push(part);
    }
  }
  return { label: targets.join(','), targets };
}

function preflightApplyUserDir(resolvedUserDir, targets, { noBackup }) {
  assertOutsideAppBundle(resolvedUserDir);
  const userLst = lstatSync(resolvedUserDir, { throwIfNoEntry: false });
  if (userLst?.isSymbolicLink()) {
    throw Object.assign(new Error(`Refusing to write through symbolic link: ${resolvedUserDir}`), { code: 'UNSAFE_PATH' });
  }
  if (userLst && !userLst.isDirectory()) {
    throw Object.assign(new Error(`Expected a directory at --user-dir: ${resolvedUserDir}`), { code: 'UNSAFE_PATH' });
  }
  if (!noBackup) {
    const backupsDir = join(resolvedUserDir, 'backups');
    assertOutsideAppBundle(backupsDir);
    const backupsLst = lstatSync(backupsDir, { throwIfNoEntry: false });
    if (backupsLst?.isSymbolicLink()) {
      throw Object.assign(new Error(`Refusing to write through symbolic link: ${backupsDir}`), { code: 'UNSAFE_PATH' });
    }
    if (backupsLst && !backupsLst.isDirectory()) {
      throw Object.assign(new Error(`Expected a directory at ${backupsDir}`), { code: 'UNSAFE_PATH' });
    }
  }
  for (const hostId of targets) {
    const recipePath = recipePathForTarget(resolvedUserDir, hostId);
    assertOutsideAppBundle(recipePath);
    const recipeLst = lstatSync(recipePath, { throwIfNoEntry: false });
    if (recipeLst?.isSymbolicLink()) {
      throw Object.assign(new Error(`Refusing to write through symbolic link: ${recipePath}`), { code: 'UNSAFE_PATH' });
    }
    if (recipeLst && !recipeLst.isFile()) {
      throw Object.assign(new Error(`Expected a regular file at ${recipePath}`), { code: 'UNSAFE_PATH' });
    }
    if (hostId === 'antigravity') {
      for (const type of ['css', 'js']) {
        const hostFile = join(resolvedUserDir, `custom.${type}`);
        assertOutsideAppBundle(hostFile);
        const hostLst = lstatSync(hostFile, { throwIfNoEntry: false });
        if (hostLst?.isSymbolicLink()) {
          throw Object.assign(new Error(`Refusing to write through symbolic link: ${hostFile}`), { code: 'UNSAFE_PATH' });
        }
        if (hostLst && !hostLst.isFile()) {
          throw Object.assign(new Error(`Expected a regular file at ${hostFile}`), { code: 'UNSAFE_PATH' });
        }
        if (hostLst) {
          const inspected = inspectIntegrationFile(resolvedUserDir, type);
          if (inspected.error) {
            throw Object.assign(new Error(inspected.error), { code: 'CORRUPT_MARKERS' });
          }
        }
      }
    }
  }
}

function writeSavedHostRecipesAtomically(resolvedUserDir, hostIds, recipe) {
  if (!hostIds.length) return [];
  mkdirSync(resolvedUserDir, { recursive: true });
  assertOutsideAppBundle(resolvedUserDir);
  const lock = join(resolvedUserDir, '.agent-bubbles.lock');
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`User directory is locked. Wait for the active operation. If interrupted, stop all writers, then remove the empty lock directory ${lock} and retry.`);
  }
  try {
    const serialized = JSON.stringify(recipe, null, 2) + '\n';
    const plans = hostIds.map(hostId => {
      const destPath = recipePathForTarget(resolvedUserDir, hostId);
      assertOutsideAppBundle(destPath);
      const lst = lstatSync(destPath, { throwIfNoEntry: false });
      if (lst?.isSymbolicLink()) {
        throw new Error(`Refusing to write through symbolic link: ${destPath}`);
      }
      if (lst && !lst.isFile()) {
        throw new Error(`Expected a regular file at ${destPath}`);
      }
      return {
        target: hostId,
        path: destPath,
        existed: Boolean(lst),
        priorBytes: lst ? readFileSync(destPath) : null,
        priorMode: lst ? lst.mode : 0o600,
      };
    });
    const written = [];
    try {
      for (const plan of plans) {
        atomicWrite(plan.path, serialized, plan.priorMode);
        written.push(plan);
      }
    } catch (error) {
      for (const plan of written.reverse()) {
        if (plan.existed) atomicWrite(plan.path, plan.priorBytes, plan.priorMode);
        else rmSync(plan.path, { force: true });
      }
      throw error;
    }
    return written.map(plan => ({ target: plan.target, path: plan.path }));
  } finally {
    rmdirSync(lock);
  }
}

function emitApplyError(failure, asJson) {
  const safeMsg = sanitizeCliText(failure.message ?? failure.error, 400) || 'Failed to apply theme.';
  const code = failure.code ?? 'APPLY_ERROR';
  const suggestions = Array.isArray(failure.suggestions) && failure.suggestions.length ? failure.suggestions : null;
  const errors = Array.isArray(failure.errors) && failure.errors.length ? failure.errors : null;
  if (asJson) {
    console.log(JSON.stringify({
      ok: false,
      code,
      error: safeMsg,
      ...(failure.file !== undefined && { file: failure.file }),
      ...(suggestions && { suggestions }),
      ...(errors && { errors }),
    }, null, 2));
  } else {
    console.error('agent-bubbles: ' + safeMsg);
    if (suggestions) {
      console.error('Did you mean: ' + suggestions.join(', '));
      console.error('Run `agent-bubbles themes` to list all available presets and example recipes.');
    }
    if (errors) {
      for (const e of errors) console.error(`  - [${e.code}] ${e.path}: ${e.message}`);
    }
  }
}

function formatApplySummary(payload) {
  const lines = [
    payload.dryRun
      ? `Dry-run apply: ${payload.theme} (${payload.slug})`
      : `Applied theme: ${payload.theme} (${payload.slug})`,
    `Source: ${payload.source} · Mode: ${payload.mode} · Typing FX: ${payload.typingFx} · Target: ${payload.target}`,
    `Contrast: WCAG ${payload.contrast.grade} · min ${payload.contrast.minRatio.toFixed(2)}:1 (${payload.contrast.modes.join(', ')}) — ${payload.contrast.ok ? 'PASS' : 'WARN'}`,
    `User dir: ${payload.userDir}`,
  ];
  if (payload.dryRun) {
    lines.push(`Backup: ${payload.backupPlanned ? 'planned (pass --no-backup to skip)' : 'skipped (--no-backup)'}`);
  } else if (payload.backup) {
    lines.push(`Backup created: ${payload.backup.path} (${payload.backup.fileCount} file(s))`);
  } else {
    lines.push('Backup: skipped (--no-backup)');
  }
  lines.push(payload.dryRun ? 'Planned actions:' : 'Actions:');
  for (const action of payload.actions) {
    if (action.type === 'backup') {
      lines.push(`  - [backup:${action.status}] ${action.path ?? action.reason ?? ''}`.trimEnd());
    } else if (action.type === 'save-recipe') {
      lines.push(`  - [${action.target}:${action.status}] save recipe -> ${action.path}`);
    } else if (action.type === 'apply-codex-theme') {
      lines.push(`  - [${action.target}:${action.status}] apply host integration -> ${action.paths.join(', ')}`);
    } else if (action.type === 'cdp-inject') {
      lines.push(`  - [${action.target}:${action.status}] live CDP inject on port ${action.port}`);
    }
  }
  if (payload.nextCommands?.length) {
    lines.push('Next steps:');
    for (const cmd of payload.nextCommands) lines.push(`  ${cmd}`);
  }
  return lines.join('\n');
}

async function main([command, ...args]) {
  if (!command || ['-h', '--help', 'help'].includes(command) || args.includes('--help') || args.includes('-h')) return help();
  if (['--version', '-v'].includes(command)) {
    console.log(readPackageVersion());
    return;
  }
  if (!Object.hasOwn(commands, command)) throw new Error('Unknown command: ' + command);
  const options = parseOptions(command, args);
  switch (command) {
    case 'list': return catalog();
    case 'info': {
      const data = await collectInfo();
      console.log(options.json ? JSON.stringify(data, null, 2) : formatInfoReport(data));
      break;
    }
    case 'sync': {
      const asJson = Boolean(options.json);
      const emitSyncError = (payload) => {
        if (asJson) {
          console.log(JSON.stringify({ ok: false, ...payload }, null, 2));
        } else {
          console.error(sanitizeCliText(payload.message ?? payload.error ?? 'Native sync failed.', 400));
        }
      };
      const SYNC_USAGE =
        'agent-bubbles sync [<slug-or-preset-or-recipe> | --seed <#hex> | --from <file>] ' +
        '[--targets auto|all|csv] [--mode dark|light|both] [--write | --dry-run] [--home-dir <dir>] [--out-dir <dir>] [--json]';
      try {
        const positionals = options._ ?? [];
        if (options.dryRun && options.write) {
          emitSyncError({
            code: 'CONFLICTING_OPTIONS',
            message: 'Conflicting --dry-run and --write flags. Omit --write for dry-run preview, or pass --write to apply.',
          });
          process.exitCode = 1;
          break;
        }
        if (positionals.length > 1) {
          emitSyncError({ code: 'INVALID_ARGS', message: 'Usage: ' + SYNC_USAGE });
          process.exitCode = 1;
          break;
        }
        const hasPositional = positionals.length === 1 && Boolean(positionals[0].trim());
        const hasSeed = options.seed !== undefined;
        const hasFrom = options.from !== undefined;
        const sourceCount = Number(hasPositional) + Number(hasSeed) + Number(hasFrom);
        if (sourceCount === 0) {
          emitSyncError({ code: 'MISSING_SOURCE', message: 'Usage: ' + SYNC_USAGE });
          process.exitCode = 1;
          break;
        }
        if (sourceCount > 1) {
          emitSyncError({
            code: 'CONFLICTING_SOURCE',
            message: 'Pass only one input source: a theme slug/recipe path, --seed <#hex>, or --from <file>.',
          });
          process.exitCode = 1;
          break;
        }

        const dryRun = !options.write;
        let recipeInput;
        let resolvedSlug = options.slug;
        let resolvedName = options.name;
        let sourceInfo;
        let syncMode = options.mode;
        let warnings = [];

        if (hasPositional) {
          const resolved = await resolveApplyTheme(positionals[0]);
          if (!resolved.ok) {
            emitSyncError({
              code: resolved.code ?? 'UNKNOWN_THEME',
              message: resolved.message ?? `Unknown theme "${sanitizeCliText(positionals[0], 64)}".`,
              ...(resolved.suggestions ? { suggestions: resolved.suggestions } : {}),
            });
            process.exitCode = 1;
            break;
          }
          recipeInput = resolved.recipe;
          resolvedSlug ??= resolved.slug ?? resolved.id;
          resolvedName ??= resolved.title;
          sourceInfo = { kind: resolved.source ?? 'catalog', input: positionals[0] };
        } else if (hasSeed) {
          if (typeof options.seed !== 'string' || !options.seed.trim() || CONTROL_CHARS_RE.test(options.seed)) {
            emitSyncError({
              code: 'INVALID_SEED',
              message: `Invalid --seed "${sanitizeCliText(options.seed, 32)}". Expected a 3-digit or 6-digit hex color (e.g. "#7c3aed").`,
            });
            process.exitCode = 1;
            break;
          }
          const harmonyMode = syncMode === 'light' ? 'light' : 'dark';
          const generated = generateHarmonyTheme({
            seed: options.seed,
            ...(options.harmony !== undefined && { harmony: options.harmony }),
            ...(options.vibe !== undefined && { vibe: options.vibe }),
            mode: harmonyMode,
            ...(options.contrast !== undefined && { contrastTarget: options.contrast }),
            ...(options.name !== undefined && { name: options.name }),
            ...(options.slug !== undefined && { slug: options.slug }),
          });
          recipeInput = generated.recipe;
          resolvedSlug ??= generated.recipe.meta.id;
          resolvedName ??= generated.recipe.meta.name;
          sourceInfo = {
            kind: 'seed',
            seed: generated.seed,
            harmony: generated.harmony,
            vibe: generated.vibe,
            contrastTarget: generated.contrastTarget,
          };
        } else {
          const importFormat = options.format ?? 'auto';
          if (!IMPORT_THEME_FORMATS.includes(importFormat)) {
            emitSyncError({
              code: 'UNSUPPORTED_FORMAT',
              message: `Invalid --format "${sanitizeCliText(importFormat, 32)}". Expected one of: ${IMPORT_THEME_FORMATS.join(', ')}.`,
            });
            process.exitCode = 1;
            break;
          }
          let themeIndex = 0;
          if (options.themeIndex !== undefined) {
            const rawIndex = String(options.themeIndex).trim();
            if (!/^\d+$/.test(rawIndex) || !Number.isSafeInteger(Number(rawIndex))) {
              emitSyncError({
                code: 'INVALID_OPTIONS',
                message: `Invalid --theme-index "${sanitizeCliText(options.themeIndex, 32)}". Expected a non-negative integer.`,
              });
              process.exitCode = 1;
              break;
            }
            themeIndex = Number(rawIndex);
          }
          const loaded = readExternalThemeFile(options.from, IMPORT_THEME_MAX_BYTES);
          if (!loaded.ok) {
            emitSyncError({ code: loaded.code ?? 'READ_ERROR', message: loaded.error ?? 'Failed to read --from file.' });
            process.exitCode = 1;
            break;
          }
          const imported = importExternalTheme(loaded.text, {
            format: importFormat,
            themeIndex,
            ...(options.name !== undefined && { name: options.name }),
            maxBytes: IMPORT_THEME_MAX_BYTES,
          });
          if (!imported.ok) {
            emitSyncError({ code: imported.code ?? 'IMPORT_ERROR', message: imported.error ?? 'Failed to import external theme.' });
            process.exitCode = 1;
            break;
          }
          recipeInput = imported.recipe;
          resolvedSlug ??= slugFromThemeName(imported.name);
          resolvedName ??= imported.name;
          syncMode ??= imported.mode;
          warnings = [...imported.warnings];
          sourceInfo = {
            kind: 'from',
            file: loaded.file,
            format: imported.format,
            detectedMode: imported.mode,
          };
        }

        const plan = planNativeSync(recipeInput, {
          targets: options.targets ?? 'auto',
          mode: syncMode ?? 'dark',
          slug: resolvedSlug,
          name: resolvedName,
          ...(options.homeDir !== undefined && { homeDir: options.homeDir }),
          ...(options.outDir !== undefined && { outDir: options.outDir }),
        });
        const result = executeNativeSync(plan, { dryRun });

        if (asJson) {
          console.log(JSON.stringify({
            ok: true,
            dryRun: result.dryRun,
            source: sourceInfo,
            slug: result.slug,
            name: result.name,
            modes: result.modes,
            homeDir: result.homeDir,
            outDir: result.outDir,
            targetSelection: result.targetSelection,
            detectedTargets: result.detectedTargets,
            availableDirectTargets: result.availableDirectTargets,
            contrast: result.contrast,
            warnings,
            writes: result.writes.map(({ text: _text, ...meta }) => meta),
            paste: result.paste,
            written: result.written,
            backups: result.backups,
          }, null, 2));
        } else {
          const lines = [
            `Agent Bubbles · Zero-Injection Native Sync (${result.dryRun ? 'DRY RUN — no files written' : 'WRITTEN'})`,
            `Theme:   ${sanitizeCliText(result.name, 80)} (${result.slug}) · Mode: ${result.modes.join(' + ')} · WCAG ${result.contrast.grade} (${result.contrast.minRatio.toFixed(2)}:1)`,
            `Detected local targets (${result.detectedTargets.length}): ${result.detectedTargets.length ? result.detectedTargets.join(', ') : 'none'}`,
          ];
          if (warnings.length) {
            lines.push(`Notes:   ${warnings.map(w => sanitizeCliText(w, 160)).join(' | ')}`);
          }
          if (result.writes.length > 0) {
            lines.push('', result.dryRun ? 'Planned direct theme files:' : 'Written direct theme files:');
            for (const item of result.writes) {
              const status = result.dryRun
                ? (item.exists ? 'overwrite (backup)' : 'create')
                : (item.exists ? 'overwritten (backed up)' : 'created');
              lines.push(`  [${status}] ${item.target} (${item.mode}) -> ${item.path}`);
              lines.push(`    Activate: ${item.activation}`);
            }
          } else if (result.targetSelection === 'auto') {
            lines.push(
              '',
              `No direct editor/terminal config directories detected under ${result.homeDir}.`,
              `Supported direct targets: ${SYNC_DIRECT_TARGETS.join(', ')}`,
              'Tip: pass --targets zed,ghostty to create them, or --out-dir ./theme-pack for all snippets.',
            );
          }
          if (result.paste.length > 0) {
            lines.push('', 'Paste / merge targets (user settings.json is never auto-modified):');
            for (const item of result.paste) {
              const status = item.outPath
                ? (result.dryRun ? `plan -> ${item.outPath}` : `written -> ${item.outPath}`)
                : 'paste-only';
              lines.push(`  [${status}] ${item.target} (${item.mode}) · ${item.activation}`);
            }
          }
          if (result.backups.length > 0) {
            lines.push('', 'Backups created:');
            for (const bak of result.backups) {
              lines.push(`  ${bak.backupPath}`);
            }
          }
          if (result.dryRun) {
            lines.push('', 'Dry run only — zero files modified. Re-run with --write to apply atomically with backups.');
          }
          console.log(lines.join('\n'));
        }
      } catch (error) {
        emitSyncError({
          code: error?.code && typeof error.code === 'string' ? error.code : 'SYNC_ERROR',
          message: error?.message ?? 'Native sync failed.',
        });
        process.exitCode = 1;
      }
      break;
    }
    case 'apply': {
      const asJson = Boolean(options.json);
      const dryRun = Boolean(options.dryRun);
      const noBackup = Boolean(options.noBackup);
      try {
        const positionals = options._ ?? [];
        if (positionals.length === 0 || !positionals[0].trim()) {
          emitApplyError({ code: 'MISSING_THEME', message: 'Usage: ' + APPLY_USAGE }, asJson);
          process.exitCode = 1;
          break;
        }
        if (positionals.length > 1) {
          emitApplyError({ code: 'INVALID_ARGS', message: 'Usage: ' + APPLY_USAGE }, asJson);
          process.exitCode = 1;
          break;
        }

        const modeOverride = options.mode;
        if (modeOverride !== undefined && !APPLY_COLOR_MODES.includes(modeOverride)) {
          emitApplyError({
            code: 'INVALID_MODE',
            message: `Invalid --mode "${sanitizeCliText(modeOverride, 32)}". Expected one of: ${APPLY_COLOR_MODES.join(', ')}.`,
          }, asJson);
          process.exitCode = 1;
          break;
        }

        const typingFxOverride = options.typingFx?.effect;
        if (typingFxOverride !== undefined && !REGISTRY.typingFx.includes(typingFxOverride)) {
          emitApplyError({
            code: 'INVALID_TYPING_FX',
            message: `Invalid --typing-fx "${sanitizeCliText(typingFxOverride, 32)}". Expected one of: ${REGISTRY.typingFx.join(', ')}.`,
          }, asJson);
          process.exitCode = 1;
          break;
        }

        const { label: targetLabel, targets } = resolveApplyTargets(options.target);

        let port;
        if (options.port !== undefined) {
          try {
            port = parsePort(options.port);
          } catch (error) {
            emitApplyError({ code: 'INVALID_PORT', message: error.message }, asJson);
            process.exitCode = 1;
            break;
          }
          if (targets.length > 1) {
            emitApplyError({
              code: 'INVALID_OPTIONS',
              message: '--port can only be used with a single --target host (antigravity, codex, or dsh).',
            }, asJson);
            process.exitCode = 1;
            break;
          }
        }

        if (options.userDir !== undefined && (typeof options.userDir !== 'string' || !options.userDir.trim() || CONTROL_CHARS_RE.test(options.userDir))) {
          emitApplyError({
            code: 'INVALID_USER_DIR',
            message: 'Expected a non-empty directory path without control characters for --user-dir.',
          }, asJson);
          process.exitCode = 1;
          break;
        }
        const hasCustomUserDir = options.userDir !== undefined;
        const resolvedUserDir = resolve(options.userDir ?? defaultUserDir());

        const resolved = await resolveApplyTheme(positionals[0]);
        if (!resolved.ok) {
          emitApplyError(resolved, asJson);
          process.exitCode = 1;
          break;
        }

        const finalRecipe = normalizeRecipe({
          ...resolved.recipe,
          ...(modeOverride !== undefined && { mode: modeOverride }),
          ...(typingFxOverride !== undefined && { typingFx: { ...resolved.recipe.typingFx, effect: typingFxOverride } }),
        }, { strict: true });
        const finalValidation = validateRecipe(finalRecipe, { strict: true });
        if (!finalValidation.valid || !finalValidation.normalized) {
          emitApplyError({
            code: 'INVALID_RECIPE',
            message: `Resolved recipe failed strict validation: ${finalValidation.errors[0]?.message ?? 'validation failed'}`,
            errors: finalValidation.errors,
          }, asJson);
          process.exitCode = 1;
          break;
        }

        preflightApplyUserDir(resolvedUserDir, targets, { noBackup });

        const contrastReport = auditRecipeContrast(finalRecipe);
        const contrast = {
          ok: contrastReport.ok,
          grade: contrastReport.grade,
          minRatio: Number(contrastReport.minRatio.toFixed(2)),
          modes: contrastReport.modes,
        };

        const configPaths = {};
        const savedRecipes = {};
        for (const hostId of targets) {
          const recipePath = recipePathForTarget(resolvedUserDir, hostId);
          savedRecipes[hostId] = recipePath;
          configPaths[hostId] = hostId === 'antigravity'
            ? {
                recipe: recipePath,
                customCss: join(resolvedUserDir, 'custom.css'),
                customJs: join(resolvedUserDir, 'custom.js'),
              }
            : { recipe: recipePath };
        }

        const userDirArg = hasCustomUserDir
          ? ' --user-dir ' + shellQuote(resolvedUserDir, process.platform === 'win32')
          : '';
        const primaryTarget = targets[0];
        const nextCommands = [
          `agent-bubbles launch --target ${primaryTarget}${userDirArg}`,
          `agent-bubbles watch --target ${targets.join(',')}${userDirArg}`,
        ];

        if (dryRun) {
          const actions = [];
          if (!noBackup) {
            actions.push({ type: 'backup', status: 'planned', path: join(resolvedUserDir, 'backups') });
          } else {
            actions.push({ type: 'backup', status: 'skipped', reason: '--no-backup' });
          }
          for (const hostId of targets) {
            actions.push({ type: 'save-recipe', target: hostId, status: 'planned', path: savedRecipes[hostId] });
            if (hostId === 'antigravity') {
              actions.push({
                type: 'apply-codex-theme',
                target: 'antigravity',
                status: 'planned',
                paths: [configPaths.antigravity.customCss, configPaths.antigravity.customJs],
              });
            }
          }
          if (port !== undefined) {
            actions.push({ type: 'cdp-inject', target: primaryTarget, status: 'planned', port });
          }
          const payload = {
            ok: true,
            dryRun: true,
            theme: resolved.title,
            id: resolved.id,
            slug: resolved.slug,
            source: resolved.source,
            ...(resolved.file && { sourceFile: resolved.file }),
            ...(resolved.omitted?.length && { omitted: resolved.omitted }),
            mode: finalRecipe.mode,
            typingFx: finalRecipe.typingFx.effect,
            target: targetLabel,
            targets,
            userDir: resolvedUserDir,
            contrast,
            recipe: finalRecipe,
            configPaths,
            savedRecipes,
            backup: null,
            backupPlanned: !noBackup,
            actions,
            nextCommands,
          };
          console.log(asJson ? JSON.stringify(payload, null, 2) : formatApplySummary(payload));
          break;
        }

        const actions = [];
        let backupResult = null;
        if (!noBackup) {
          backupResult = createBackup({ userDir: resolvedUserDir });
          actions.push({
            type: 'backup',
            status: 'applied',
            id: backupResult.id,
            path: backupResult.path,
            fileCount: backupResult.fileCount,
          });
        } else {
          actions.push({ type: 'backup', status: 'skipped', reason: '--no-backup' });
        }

        if (targets.includes('antigravity')) {
          const appliedAntigravity = installToCodexTheme({ userDir: resolvedUserDir, recipe: finalRecipe, studio: true });
          actions.push({
            type: 'save-recipe',
            target: 'antigravity',
            status: 'applied',
            path: savedRecipes.antigravity,
          });
          actions.push({
            type: 'apply-codex-theme',
            target: 'antigravity',
            status: 'applied',
            paths: [configPaths.antigravity.customCss, configPaths.antigravity.customJs],
            changed: appliedAntigravity.changed,
          });
        }

        const nonAntigravityTargets = targets.filter(hostId => hostId !== 'antigravity');
        if (nonAntigravityTargets.length) {
          const writtenOther = writeSavedHostRecipesAtomically(resolvedUserDir, nonAntigravityTargets, finalRecipe);
          for (const item of writtenOther) {
            actions.push({
              type: 'save-recipe',
              target: item.target,
              status: 'applied',
              path: item.path,
            });
          }
        }

        let injectionResult = null;
        let ok = true;
        if (port !== undefined) {
          injectionResult = await injectIntoHost({ target: primaryTarget, port, recipe: finalRecipe });
          const injectionOk = injectionResult.failed.length === 0 && injectionResult.updated.length > 0;
          ok = injectionOk;
          actions.push({
            type: 'cdp-inject',
            target: primaryTarget,
            status: injectionOk ? 'applied' : 'failed',
            port,
            updated: injectionResult.updated.length,
            skipped: injectionResult.skipped.length,
            failed: injectionResult.failed.length,
          });
        }

        const payload = {
          ok,
          dryRun: false,
          theme: resolved.title,
          id: resolved.id,
          slug: resolved.slug,
          source: resolved.source,
          ...(resolved.file && { sourceFile: resolved.file }),
          ...(resolved.omitted?.length && { omitted: resolved.omitted }),
          mode: finalRecipe.mode,
          typingFx: finalRecipe.typingFx.effect,
          target: targetLabel,
          targets,
          userDir: resolvedUserDir,
          contrast,
          recipe: finalRecipe,
          configPaths,
          savedRecipes,
          backup: backupResult
            ? { id: backupResult.id, path: backupResult.path, fileCount: backupResult.fileCount }
            : null,
          backupPlanned: !noBackup,
          actions,
          ...(injectionResult && { injection: injectionResult }),
          nextCommands,
        };
        console.log(asJson ? JSON.stringify(payload, null, 2) : formatApplySummary(payload));
        if (!ok) process.exitCode = 1;
      } catch (error) {
        emitApplyError({ code: error?.code ?? 'APPLY_ERROR', message: error?.message ?? String(error) }, asJson);
        process.exitCode = 1;
      }
      break;
    }
    case 'themes': {
      if (options.preview !== undefined) {
        if (options.mode !== undefined && !['dark', 'light'].includes(options.mode)) {
          const msg = `Invalid --mode "${sanitizeCliText(options.mode, 32)}". Expected dark or light.`;
          if (options.json) {
            console.log(JSON.stringify({ ok: false, error: msg }, null, 2));
          } else {
            console.error('agent-bubbles: ' + msg);
          }
          process.exitCode = 1;
          break;
        }
        const resolved = resolvePreviewTheme(options.preview);
        if (!resolved.ok) {
          if (options.json) {
            console.log(JSON.stringify({
              ok: false,
              code: resolved.code,
              error: resolved.message,
              suggestions: resolved.suggestions,
            }, null, 2));
          } else {
            console.error('agent-bubbles: ' + resolved.message);
            if (resolved.suggestions.length) {
              console.error('Did you mean: ' + resolved.suggestions.join(', '));
            }
            console.error('Run `agent-bubbles themes` to list all available presets and example recipes.');
          }
          process.exitCode = 1;
          break;
        }
        const previewData = buildThemePreviewData(resolved, options.mode);
        if (options.json) {
          console.log(JSON.stringify({
            id: previewData.id,
            slug: previewData.slug,
            title: previewData.title,
            kind: previewData.kind,
            mode: previewData.mode,
            recipe: previewData.recipe,
            colors: previewData.colors,
            contrast: previewData.contrast,
          }, null, 2));
        } else {
          const useColor = isTerminalColorEnabled(options);
          console.log(formatThemePreviewCard(previewData, { color: useColor }));
        }
        break;
      }
      if (options.mode !== undefined) {
        throw new Error('--mode requires --preview <id>.');
      }
      const data = collectThemesCatalog();
      console.log(options.json ? JSON.stringify(data, null, 2) : formatThemesCatalog(data));
      break;
    }
    case 'doctor': {
      const { fixHint, ...doctorOptions } = options;
      const report = await runDoctor({
        ...doctorOptions,
        ...(fixHint && { fixHints: true }),
      });
      console.log(options.json ? JSON.stringify(report, null, 2) : formatDoctorReport(report, { fixHints: Boolean(fixHint) }));
      if (!report.ok) process.exitCode = 1;
      break;
    }
    case 'backup': {
      const userDir = options.userDir ?? defaultUserDir();
      const result = createBackup({ userDir, out: options.out });
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(`Backup created: ${result.path} (${result.fileCount} file(s))`);
      break;
    }
    case 'restore': {
      const userDir = options.userDir ?? defaultUserDir();
      let from = options.from;
      if (!from) {
        const snapshots = listBackups({ userDir });
        if (!snapshots.length) {
          throw new Error(`No backups found in ${join(userDir, 'backups')}. Run agent-bubbles backup first or pass --from <dir>.`);
        }
        from = snapshots[0].path;
      }
      const result = restoreBackup({ from, userDir, dryRun: Boolean(options.dryRun) });
      if (options.json) console.log(JSON.stringify(result, null, 2));
      else console.log(`Restored ${result.restoredCount} file(s) from ${result.from}${result.dryRun ? ' (dry-run)' : ''}.`);
      break;
    }
    case 'export-bundle': {
      const asJson = Boolean(options.json);
      try {
        const result = exportDesktopBundle({
          ...(options.userDir !== undefined && { userDir: options.userDir }),
          ...(options.target !== undefined && { targets: options.target }),
          includeInlineAssets: Boolean(options.includeInlineAssets),
          ...(options.out !== undefined && { out: options.out }),
          force: Boolean(options.force),
        });
        if (asJson) {
          const { json: _rawJson, ...payload } = result;
          console.log(JSON.stringify(payload, null, 2));
        } else if (result.written) {
          console.log(formatExportBundleSummary(result));
        } else {
          process.stdout.write(result.json);
        }
      } catch (error) {
        emitBundleError(error, asJson);
        process.exitCode = 1;
      }
      break;
    }
    case 'import-bundle': {
      const fileArg = requireSinglePositional(
        options._,
        'agent-bubbles import-bundle <file> [--user-dir <dir>] [--target <csv>] [--no-backup] [--dry-run] [--json]',
      );
      const asJson = Boolean(options.json);
      try {
        if (CONTROL_CHARS_RE.test(fileArg)) {
          throw new Error('Bundle file path contains invalid control characters.');
        }
        const bundleFilePath = resolve(fileArg);
        const result = importDesktopBundle(bundleFilePath, {
          ...(options.userDir !== undefined && { userDir: options.userDir }),
          ...(options.target !== undefined && { targets: options.target }),
          backup: !options.noBackup,
          dryRun: Boolean(options.dryRun),
        });
        if (asJson) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(formatImportBundleSummary(result, { noBackup: Boolean(options.noBackup) }));
        }
      } catch (error) {
        emitBundleError(error, asJson);
        process.exitCode = 1;
      }
      break;
    }
    case 'setup': {
      const { target: requestedTarget, userDir = defaultUserDir(), backup = false, appPath, dryRun = false, json = false, ...themeOptions } = options;
      if (requestedTarget != null) desktopHost(requestedTarget);
      const doctor = await runDoctor({
        ...(requestedTarget != null && { target: requestedTarget }),
        userDir,
        ...(appPath !== undefined && { appPath }),
      });
      const chosen = requestedTarget != null
        ? doctor.hosts[0]
        : (doctor.hosts.find(host => host.status === 'ready') ?? doctor.hosts.find(host => host.installed));
      if (!chosen) {
        throw new Error('No supported AI desktop client detected. Pass --target <antigravity|codex|dsh> and --app-path <executable>.');
      }
      const target = chosen.target;
      const resolvedAppPath = appPath ?? chosen.appPath ?? undefined;
      const hasExplicitTheme = Object.keys(themeOptions).length > 0;
      const effectiveTheme = hasExplicitTheme
        ? themeOptions
        : (chosen.savedRecipe?.valid ? { recipe: chosen.savedRecipe.path } : {});
      const useCodexTheme = target === 'antigravity' && chosen.codexThemeInstalled;

      if (dryRun) {
        let command = null;
        if (!useCodexTheme && chosen.cdp.status !== 'ready') {
          try {
            command = resolveLaunchCommand(target, { ...(resolvedAppPath && { appPath: resolvedAppPath }), dryRun: true }).displayCommand;
          } catch {}
        }
        const plan = {
          ok: true,
          dryRun: true,
          target,
          userDir,
          installed: chosen.installed,
          appPath: resolvedAppPath ?? null,
          codexThemeInstalled: Boolean(chosen.codexThemeInstalled),
          method: useCodexTheme ? 'codex-theme' : (chosen.cdp.status === 'ready' ? 'cdp-inject' : 'launch'),
          backupPlanned: Boolean(backup),
          ...(command && { command }),
        };
        if (json) console.log(JSON.stringify(plan, null, 2));
        else {
          console.log(`Setup plan for ${getHost(target).name}: method=${plan.method}, installed=${plan.installed}${plan.appPath ? ` (${plan.appPath})` : ''}, backup=${plan.backupPlanned}`);
          if (command) console.log(`Command: ${command}`);
        }
        break;
      }

      const backupResult = backup ? createBackup({ userDir }) : null;
      let method;
      let changed = [];
      let launchResult = null;
      if (useCodexTheme) {
        method = 'codex-theme';
        const applied = installToCodexTheme({ ...effectiveTheme, userDir });
        changed = applied.changed;
        if (chosen.cdp.status === 'ready') {
          launchResult = await launchHost({ ...effectiveTheme, target, userDir, ...(resolvedAppPath && { appPath: resolvedAppPath }) });
        }
      } else {
        launchResult = await launchHost({ ...effectiveTheme, target, userDir, ...(resolvedAppPath && { appPath: resolvedAppPath }) });
        method = launchResult.action === 'reused' ? 'cdp-inject' : 'launch';
      }

      const injectionOk = !launchResult?.injected
        || (useCodexTheme ? launchResult.injection.failed.length === 0 : (launchResult.injection.updated.length > 0 && launchResult.injection.failed.length === 0));
      const result = {
        ok: injectionOk,
        dryRun: false,
        target,
        userDir,
        installed: chosen.installed,
        appPath: resolvedAppPath ?? null,
        method,
        ...(backupResult && { backup: { id: backupResult.id, path: backupResult.path, fileCount: backupResult.fileCount } }),
        ...(useCodexTheme && { changed }),
        ...(launchResult && { port: launchResult.port, action: launchResult.action, injected: launchResult.injected }),
      };
      if (json) console.log(JSON.stringify(result, null, 2));
      else {
        if (backupResult) console.log(`Backup created: ${backupResult.path} (${backupResult.fileCount} file(s))`);
        if (useCodexTheme) console.log(`Setup applied ${getHost(target).name} codex-theme in ${userDir}.`);
        if (launchResult) console.log(`${getHost(target).name}: ${launchResult.action} on port ${launchResult.port}.`);
      }
      if (!injectionOk) process.exitCode = 1;
      break;
    }
    case 'launch': {
      const result = await launchHost(options);
      if (result.action === 'dry-run') console.log(result.displayCommand);
      else {
        console.log(`${getHost(result.target).name}: ${result.action} on port ${result.port}.`);
        if (result.injected) {
          const { updated, skipped, failed } = result.injection;
          console.log(`${updated.length} updated, ${skipped.length} skipped, ${failed.length} failed.`);
          for (const failure of failed) console.error(failure.id + ': ' + failure.error);
          if (!updated.length || failed.length) process.exitCode = 1;
        }
      }
      break;
    }
    case 'install-autostart':
    case 'uninstall-autostart': {
      const { json, noAutoRelaunch, noDeferCodexTheme, noStart, ...settings } = options;
      const result = command === 'install-autostart'
        ? installAutostart({ ...settings, autoRelaunch: !noAutoRelaunch, deferToHostIntegration: !noDeferCodexTheme, start: !noStart })
        : uninstallAutostart(settings);
      if (json) console.log(JSON.stringify(result, null, 2));
      else {
        console.log(`Autostart ${result.action}: ${result.servicePath}`);
        if (result.content) console.log(result.content);
      }
      break;
    }
    case 'autostart-status': {
      if (options.userDir !== undefined && (!options.userDir.trim() || CONTROL_CHARS_RE.test(options.userDir))) {
        throw new TypeError('Expected a non-empty directory path for --user-dir.');
      }
      const status = getAutostartStatus({
        ...(options.target !== undefined && { target: options.target }),
        ...(options.userDir !== undefined && { userDir: options.userDir }),
      });
      if (options.json) {
        console.log(JSON.stringify(status, null, 2));
      } else {
        console.log(formatAutostartStatus(status));
      }
      break;
    }
    case 'validate': {
      const strict = Boolean(options.strict);
      if (options.dir !== undefined && !options.all) {
        throw new Error('--dir requires --all.');
      }
      if (options.all) {
        if (options._.length > 0) {
          throw new Error('Cannot combine --all with a positional recipe file.');
        }
        if (options.dir !== undefined && !options.dir.trim()) {
          throw new TypeError('Expected a non-empty directory path for --dir.');
        }
        const summary = validateAllRecipes({ dir: options.dir, strict });
        if (options.json) {
          console.log(JSON.stringify(summary, null, 2));
        } else if (summary.error) {
          console.error('agent-bubbles: ' + summary.error.message);
        } else {
          console.log(formatValidateAllReport(summary, options.dir ?? 'examples/recipes'));
        }
        if (!summary.ok) process.exitCode = 1;
        break;
      }
      const fileArg = requireSinglePositional(
        options._,
        'agent-bubbles validate <recipe.json> [--strict] [--json] | validate --all [--strict] [--dir <dir>] [--json]',
      );
      const loaded = readRecipeJsonFile(fileArg);
      if (!loaded.ok) {
        if (options.json) {
          console.log(JSON.stringify({
            file: loaded.file,
            valid: false,
            strict,
            errors: [{ path: '$', code: loaded.code, message: loaded.message }],
            warnings: [],
            contrast: null,
            normalized: null,
          }, null, 2));
        } else {
          console.error('agent-bubbles: ' + loaded.message);
        }
        process.exitCode = 1;
        break;
      }
      const validation = validateRecipe(loaded.data, { strict });
      const contrast = validation.valid && validation.normalized ? auditRecipeContrast(validation.normalized) : null;
      if (options.json) {
        console.log(JSON.stringify({
          file: loaded.file,
          valid: validation.valid,
          strict,
          errors: validation.errors,
          warnings: validation.warnings,
          contrast,
          normalized: validation.normalized,
        }, null, 2));
      } else {
        console.log(formatValidateReport({ file: fileArg, strict, validation, contrast }));
      }
      if (!validation.valid) process.exitCode = 1;
      break;
    }
    case 'audit': {
      const fileArg = requireSinglePositional(
        options._,
        'agent-bubbles audit <recipe.json> [--mode dark|light|both] [--min-ratio 4.5] [--fix] [--out <file>] [--strict] [--json]',
      );
      const strict = Boolean(options.strict);
      const mode = options.mode;
      if (mode !== undefined && !['light', 'dark', 'both', 'auto'].includes(mode)) {
        throw new TypeError(`Invalid --mode "${mode}". Choose light, dark, both, or auto.`);
      }
      let minRatio = 4.5;
      if (options.minRatio !== undefined) {
        const parsed = options.minRatio.trim() ? Number(options.minRatio) : NaN;
        if (!Number.isFinite(parsed) || parsed < 1 || parsed > 21) {
          throw new RangeError('--min-ratio must be a finite number between 1 and 21.');
        }
        minRatio = parsed;
      }
      if (options.out !== undefined && !options.fix) {
        throw new Error('--out requires --fix.');
      }
      const loaded = readRecipeJsonFile(fileArg);
      if (!loaded.ok) {
        if (options.json) {
          console.log(JSON.stringify({
            file: loaded.file,
            ok: false,
            error: { code: loaded.code, message: loaded.message },
          }, null, 2));
        } else {
          console.error('agent-bubbles: ' + loaded.message);
        }
        process.exitCode = 1;
        break;
      }
      const validation = validateRecipe(loaded.data, { strict });
      if (!validation.valid || !validation.normalized) {
        if (options.json) {
          console.log(JSON.stringify({
            file: loaded.file,
            ok: false,
            error: { code: 'INVALID_RECIPE', message: 'Recipe failed validation and cannot be audited.' },
            errors: validation.errors,
          }, null, 2));
        } else {
          console.error('agent-bubbles: Recipe failed validation and cannot be audited:');
          for (const e of validation.errors) console.error(`  - [${e.code}] ${e.path}: ${e.message}`);
        }
        process.exitCode = 1;
        break;
      }
      const before = auditRecipeContrast(validation.normalized, { ...(mode !== undefined && { mode }), minRatio });
      if (!options.fix) {
        if (options.json) {
          console.log(JSON.stringify({ file: loaded.file, ...before, targetMinRatio: minRatio }, null, 2));
        } else {
          console.log(formatAuditReport({ file: fileArg, report: before, targetMinRatio: minRatio }));
        }
        if (!before.ok) process.exitCode = 1;
        break;
      }

      const { fixedRecipe, fixes, after } = computeContrastFixes(loaded.data, before, { mode, minRatio });
      const written = options.out ? writeJsonSafely(options.out, fixedRecipe, { overwrite: true }) : null;
      if (options.json) {
        console.log(JSON.stringify({
          file: loaded.file,
          ok: after.ok,
          grade: after.grade,
          minRatio: after.minRatio,
          targetMinRatio: minRatio,
          modes: after.modes,
          checks: after.checks,
          suggestions: after.suggestions,
          before,
          after,
          fixes,
          fixedRecipe,
          ...(written && { out: written.path }),
        }, null, 2));
      } else {
        console.log(formatAuditReport({ file: fileArg, report: before, targetMinRatio: minRatio }));
        if (fixes.length) {
          console.log('\nFixes applied:');
          for (const fix of fixes) console.log(`  - ${fix.path} (${fix.mode}): ${fix.from} -> ${fix.to}`);
        } else {
          console.log('\nNo contrast fixes needed.');
        }
        console.log(`After fix: ${after.ok ? 'PASS' : 'FAIL'} · grade ${after.grade} · min ${after.minRatio.toFixed(2)}:1`);
        if (!after.ok && after.suggestions.length) {
          for (const s of after.suggestions) console.log(`  - ${s.property}: ${s.message}`);
        }
        if (written) {
          console.log(`Wrote fixed recipe to ${written.path} (input file unchanged).`);
        } else {
          console.log('\nSuggested fixed recipe (input file unchanged):');
          console.log(JSON.stringify(fixedRecipe, null, 2));
        }
      }
      if (!after.ok) process.exitCode = 1;
      break;
    }
    case 'diff': {
      const [leftArg, rightArg] = requireTwoPositionals(
        options._,
        'agent-bubbles diff <a.json|preset|theme> <b.json|preset|theme> [--markdown] [--json] [--exit-code]',
      );
      if (options.json && options.markdown) {
        throw new TypeError('Conflicting --json and --markdown flags. Pass only one output format.');
      }
      const left = resolveDiffOperand(leftArg);
      if (!left.ok) {
        emitDiffError(left, 'before', Boolean(options.json));
        process.exitCode = 1;
        break;
      }
      const right = resolveDiffOperand(rightArg);
      if (!right.ok) {
        emitDiffError(right, 'after', Boolean(options.json));
        process.exitCode = 1;
        break;
      }
      if (options.json) {
        const summary = summarizeRecipeDiff(left.recipe, right.recipe);
        console.log(JSON.stringify({
          ok: true,
          before: diffSourceMeta(left),
          after: diffSourceMeta(right),
          equal: summary.equal,
          count: summary.count,
          layersChanged: summary.layersChanged,
          countsByLayer: summary.countsByLayer,
          countsByKind: summary.countsByKind,
          summary: summary.summary,
          changes: summary.changes,
        }, null, 2));
        if (options.exitCode && !summary.equal) process.exitCode = 1;
      } else {
        const diff = diffRecipes(left.recipe, right.recipe);
        console.log(formatRecipeDiffText(diff, {
          format: options.markdown ? 'markdown' : 'terminal',
          title: `${left.label} -> ${right.label}`,
        }));
        if (options.exitCode && !diff.equal) process.exitCode = 1;
      }
      break;
    }
    case 'init-theme': {
      const id = requireSinglePositional(
        options._,
        'agent-bubbles init-theme <id> [--from <preset>] [--name <title>] [--author <name>] [--out <path>] [--force] [--json]',
      );
      if (!SLUG_ID_RE.test(id) || FORBIDDEN_IDS.has(id)) {
        throw new TypeError(`Invalid theme ID "${id}". Expected a lowercase slug (1-64 chars: a-z, 0-9, hyphens; no slashes or path traversal).`);
      }
      const presetId = options.from ?? 'imessage';
      if (!Object.hasOwn(BUILTIN_PRESETS, presetId)) {
        throw new TypeError(`Unknown preset "${presetId}". Choose one of: ${Object.keys(BUILTIN_PRESETS).join(', ')}.`);
      }
      const defaultName = id.split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 80);
      const name = options.name !== undefined ? options.name.trim() : defaultName;
      if (!name || name.length > 80 || CONTROL_CHARS_RE.test(name)) {
        throw new TypeError('Invalid --name: expected 1-80 characters without control characters.');
      }
      const author = options.author !== undefined ? options.author.trim() : 'community';
      if (author.length > 80 || CONTROL_CHARS_RE.test(author)) {
        throw new TypeError('Invalid --author: expected at most 80 characters without control characters.');
      }
      const description = `Custom Agent Bubbles theme based on the ${presetId} preset.`;

      let targetPath;
      if (options.out !== undefined) {
        if (!options.out.trim()) throw new TypeError('Expected a non-empty file or directory path for --out.');
        const resolvedOut = resolve(options.out);
        const treatAsDir = /[\\/]$/.test(options.out) || lstatSync(resolvedOut, { throwIfNoEntry: false })?.isDirectory();
        targetPath = treatAsDir ? join(resolvedOut, `${id}.json`) : resolvedOut;
      } else {
        targetPath = resolve(`${id}.json`);
      }

      const schemaRef = resolveSchemaRef(targetPath);
      const { schemaVersion, ...rest } = normalizeRecipe({ basePreset: presetId }, { strict: true });
      const recipe = {
        $schema: schemaRef,
        schemaVersion,
        meta: { id, name, author, description },
        ...rest,
      };
      const written = writeJsonSafely(targetPath, recipe, { overwrite: Boolean(options.force) });
      if (options.json) {
        console.log(JSON.stringify({
          ok: true,
          id,
          preset: presetId,
          path: written.path,
          schema: schemaRef,
          overwritten: written.overwritten,
          recipe,
        }, null, 2));
      } else {
        console.log(`Created theme recipe: ${written.path}`);
        console.log(`Preset: ${presetId} · Schema: ${schemaRef}`);
        console.log('Next steps:');
        console.log(`  agent-bubbles validate ${written.path} --strict`);
        console.log(`  agent-bubbles audit ${written.path}`);
      }
      break;
    }
    case 'import-theme': {
      const fileArg = requireSinglePositional(
        options._,
        `agent-bubbles import-theme <file> [--format ${IMPORT_THEME_FORMATS.join('|')}] [--theme-index <n>] [--name <title>] [--out <file>] [--force] [--json]`,
      );
      const asJson = Boolean(options.json);
      const format = options.format ?? 'auto';
      if (!IMPORT_THEME_FORMATS.includes(format)) {
        emitImportThemeError({
          code: 'UNSUPPORTED_FORMAT',
          error: `Invalid --format "${format}". Expected one of: ${IMPORT_THEME_FORMATS.join(', ')}.`,
        }, asJson);
        process.exitCode = 1;
        break;
      }

      let themeIndex = 0;
      if (options.themeIndex !== undefined) {
        const rawIndex = options.themeIndex.trim();
        if (!/^\d+$/.test(rawIndex) || !Number.isSafeInteger(Number(rawIndex))) {
          emitImportThemeError({
            code: 'INVALID_OPTIONS',
            error: `Invalid --theme-index "${options.themeIndex}". Expected a non-negative integer.`,
          }, asJson);
          process.exitCode = 1;
          break;
        }
        themeIndex = Number(rawIndex);
      }

      const loaded = readExternalThemeFile(fileArg, IMPORT_THEME_MAX_BYTES);
      if (!loaded.ok) {
        emitImportThemeError(loaded, asJson);
        process.exitCode = 1;
        break;
      }

      const result = importExternalTheme(loaded.text, {
        format,
        themeIndex,
        ...(options.name !== undefined && { name: options.name }),
        maxBytes: IMPORT_THEME_MAX_BYTES,
      });
      if (!result.ok) {
        emitImportThemeError({ ...result, file: loaded.file }, asJson);
        process.exitCode = 1;
        break;
      }

      const themeId = slugFromThemeName(result.name);
      const schemaTargetPath = options.out !== undefined && options.out.trim()
        ? resolve(options.out)
        : resolve(`${themeId}.json`);
      const schemaRef = resolveSchemaRef(schemaTargetPath);
      const description = `Imported from ${IMPORT_FORMAT_LABELS[result.format] ?? result.format} (${result.mode} mode) via agent-bubbles import-theme.`;
      const { schemaVersion, ...restRecipe } = result.recipe;
      const recipe = {
        $schema: schemaRef,
        schemaVersion,
        meta: {
          id: themeId,
          name: result.name,
          description,
        },
        ...restRecipe,
      };
      const recipeText = JSON.stringify(recipe, null, 2) + '\n';

      let written = null;
      if (options.out !== undefined) {
        try {
          written = writeTextSafely(options.out, recipeText, { overwrite: Boolean(options.force) });
        } catch (error) {
          emitImportThemeError({
            code: 'WRITE_ERROR',
            error: error.message,
            file: loaded.file,
            warnings: result.warnings,
          }, asJson);
          process.exitCode = 1;
          break;
        }
      }

      if (asJson) {
        console.log(JSON.stringify({
          ok: true,
          format: result.format,
          name: result.name,
          mode: result.mode,
          out: written ? written.path : null,
          recipe,
          extractedColors: result.extractedColors,
          contrast: result.contrast,
          warnings: result.warnings,
        }, null, 2));
      } else if (written) {
        console.log(formatImportThemeSummary({ result, outPath: written.path, schemaRef }));
      } else {
        process.stdout.write(recipeText);
      }
      break;
    }
    case 'generate-theme': {
      const asJson = Boolean(options.json);
      const positionals = options._ ?? [];
      try {
        if (positionals.length > 1) {
          throw new Error(
            'Usage: agent-bubbles generate-theme [--seed] <#hex> [--harmony ' + HARMONY_RULES.join('|') +
            '] [--vibe ' + HARMONY_VIBES.join('|') +
            '] [--mode dark|light] [--contrast AA|AAA] [--name <title>] [--slug <slug>] [--out <file.json>] [--export-all <out-dir>] [--preview] [--no-color] [--json]',
          );
        }
        if (positionals.length === 1 && options.seed !== undefined) {
          throw new TypeError(
            `Conflicting positional seed "${sanitizeCliText(positionals[0], 32)}" with --seed "${sanitizeCliText(options.seed, 32)}". Pass either a positional hex color or --seed <#hex>, not both.`,
          );
        }
        const rawSeed = positionals.length === 1 ? positionals[0] : options.seed;
        if (rawSeed === undefined || !rawSeed.trim()) {
          throw new TypeError(
            'Missing seed hex color. Pass --seed <#hex> or a positional hex color (e.g. agent-bubbles generate-theme --seed "#7c3aed").',
          );
        }
        if (CONTROL_CHARS_RE.test(rawSeed)) {
          throw new RangeError(`Invalid hex color "${sanitizeCliText(rawSeed, 32)}". Expected a 3-digit or 6-digit hex string (e.g. "#7c3aed", "7c3aed", or "#f0a").`);
        }

        const result = generateHarmonyTheme({
          seed: rawSeed,
          ...(options.harmony !== undefined && { harmony: options.harmony }),
          ...(options.vibe !== undefined && { vibe: options.vibe }),
          ...(options.mode !== undefined && { mode: options.mode }),
          ...(options.contrast !== undefined && { contrastTarget: options.contrast }),
          ...(options.name !== undefined && { name: options.name }),
          ...(options.slug !== undefined && { slug: options.slug }),
        });

        const schemaTargetPath = options.out !== undefined && options.out.trim()
          ? resolve(options.out)
          : resolve(`${result.recipe.meta.id}.json`);
        const schemaRef = resolveSchemaRef(schemaTargetPath);
        const { schemaVersion, ...restRecipe } = result.recipe;
        const recipe = {
          $schema: schemaRef,
          schemaVersion,
          ...restRecipe,
        };
        const recipeText = JSON.stringify(recipe, null, 2) + '\n';

        const plannedOutPath = options.out !== undefined
          ? assertSafeOutputFileTarget(options.out, '--out')
          : null;
        const batchPlan = options.exportAll !== undefined
          ? planNativeBatchExport({
            recipeInput: result.recipe,
            outDirArg: options.exportAll,
            flagName: '--export-all',
            name: result.recipe.meta.name,
            slug: result.recipe.meta.id,
            fallbackDisplayName: result.recipe.meta.name,
          })
          : null;

        if (plannedOutPath && batchPlan) {
          const batchPaths = new Set([batchPlan.outDir, batchPlan.indexPath, ...batchPlan.planned.map(item => item.path)]);
          if (batchPaths.has(plannedOutPath)) {
            throw new Error(`--out path collides with --export-all output: ${plannedOutPath}`);
          }
        }

        const written = plannedOutPath
          ? writeTextSafely(options.out, recipeText, { overwrite: true })
          : null;
        const batchExport = batchPlan ? commitNativeBatchExport(batchPlan) : null;

        if (asJson) {
          console.log(JSON.stringify({
            ok: true,
            seed: result.seed,
            harmony: result.harmony,
            vibe: result.vibe,
            mode: result.mode,
            contrastTarget: result.contrastTarget,
            contrast: result.contrast,
            swatches: result.swatches,
            palette: result.palette,
            recipe,
            outFile: written ? written.path : null,
            exportedFiles: batchExport ? batchExport.files : [],
            ...(batchExport && { exportDir: batchExport.outDir, indexFile: batchExport.indexFile }),
          }, null, 2));
        } else if (options.preview) {
          const useColor = isTerminalColorEnabled(options);
          console.log(formatHarmonyPreviewCard(result, { color: useColor }));
          if (written) console.log(`Recipe saved: ${written.path}`);
          if (batchExport) {
            console.log(`Exported ${batchExport.count} native formats (${batchExport.mode} mode) to ${batchExport.outDir} (Index: ${batchExport.indexFile})`);
          }
        } else if (written || batchExport) {
          console.log(formatGenerateThemeSummary({
            result,
            outFile: written ? written.path : null,
            batchExport,
          }));
        } else {
          process.stdout.write(recipeText);
        }
      } catch (error) {
        emitGenerateThemeError(error.message, asJson);
        process.exitCode = 1;
      }
      break;
    }
    case 'watch': {
      const { deferCodexTheme, ...settings } = options;
      const watcher = watchHost({ ...settings, deferToHostIntegration: deferCodexTheme, onEvent(event) {
        if (event.type === 'stopped') console.log('Watch stopped.');
        else if (event.type === 'relaunched' || event.type === 'exempt') {
          console.log(`${event.target}: ${event.type} PID ${event.pid} (${event.elapsedSec}s, ${event.reason}).`);
        } else {
          const detail = event.updated ? event.updated.length + ' window(s)' : event.error;
          console.log(`${event.target}: ${event.type} ${detail ?? ''}`.replace(/\s+/g, ' ').trim());
        }
      } });
      console.log('Watching ' + watcher.targets.join(', ') + '. Press Ctrl+C to stop.');
      const stop = () => watcher.stop();
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      try { await watcher.done; } finally {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
      }
      break;
    }
    case 'build':
      console.log((await buildArtifacts(options)).join('\n'));
      break;
    case 'export-css': {
      const { out, ...compileOptions } = options;
      const css = compileThemeCss(compileOptions);
      if (out !== undefined) {
        const written = writeTextSafely(out, css, { overwrite: true });
        console.log(written.path);
      } else {
        process.stdout.write(css);
      }
      break;
    }
    case 'export-recipe': {
      const json = JSON.stringify(resolveCompileRecipe(options), null, 2) + '\n';
      if (options.out) {
        await writeFile(options.out, json);
        console.log(resolve(options.out));
      } else process.stdout.write(json);
      break;
    }
    case 'export-native': {
      const { _: positionals = [], target, format, out, all, json, name, slug, ...theme } = options;
      if (positionals.length > 1) {
        throw new Error(
          'Usage: agent-bubbles export-native [<preset-or-recipe>] [--format <fmt> | --all <out-dir>] [--mode dark|light] [--name <title>] [--slug <slug>] [--out <file>] [--json]',
        );
      }
      if (positionals.length === 1) {
        if (theme.basePreset !== undefined || theme.recipe !== undefined || theme.skin !== undefined) {
          throw new TypeError(
            `Conflicting positional theme "${sanitizeCliText(positionals[0], 64)}" with --preset/--recipe/--skin. Pass either a positional theme or flags, not both.`,
          );
        }
        Object.assign(theme, resolveExportNativePositional(positionals[0]));
      }
      if (all !== undefined) {
        if (typeof all !== 'string' || !all.trim() || CONTROL_CHARS_RE.test(all)) {
          throw new TypeError('Expected a non-empty output directory path for --all <out-dir>.');
        }
        if (target !== undefined || format !== undefined) {
          throw new TypeError('Conflicting --all with --format/--target. Pass --all <out-dir> to export all formats, or --format/--target for a single format.');
        }
        if (out !== undefined) {
          throw new TypeError('Conflicting --all with --out. Pass the output directory directly to --all <out-dir>.');
        }
      }
      if (target !== undefined && format !== undefined && target !== format) {
        throw new TypeError(`Conflicting --target "${target}" and --format "${format}". Pass only one or matching values.`);
      }
      const resolvedFormat = target ?? format;
      let rawMeta;
      if (typeof theme.recipe === 'string' && theme.basePreset === undefined && theme.skin === undefined) {
        const loaded = readRecipeJsonFile(theme.recipe);
        if (loaded.ok && loaded.data?.meta && typeof loaded.data.meta === 'object' && !Array.isArray(loaded.data.meta)) {
          rawMeta = loaded.data.meta;
        }
      }
      const compiledRecipe = resolveCompileRecipe(theme);
      const recipeInput = rawMeta ? { ...compiledRecipe, meta: rawMeta } : compiledRecipe;

      if (all !== undefined) {
        const batchPlan = planNativeBatchExport({
          recipeInput,
          outDirArg: all,
          flagName: '--all',
          name,
          slug,
          fallbackDisplayName: titleFromSlug(compiledRecipe.basePreset),
        });
        const batchResult = commitNativeBatchExport(batchPlan);
        const { outDir, mode: resolvedMode, colors: resolvedColors, indexFile: indexPath, files } = batchResult;
        if (json) {
          console.log(JSON.stringify({
            ok: true,
            outDir,
            mode: resolvedMode,
            count: files.length,
            indexFile: indexPath,
            colors: resolvedColors,
            files,
          }, null, 2));
        } else {
          const wFmt = Math.max(...files.map(f => f.format.length));
          const wFile = Math.max(...files.map(f => f.filename.length));
          console.log(`Exported ${files.length} native theme formats (${resolvedMode} mode) to ${outDir}:`);
          for (const item of files) {
            console.log(`  ${item.format.padEnd(wFmt)}  ${item.filename.padEnd(wFile)}  -> ${item.installPath}`);
          }
          console.log(`Index: ${indexPath}`);
        }
        break;
      }

      const exported = exportNativeTheme(recipeInput, {
        ...(resolvedFormat !== undefined && { target: resolvedFormat }),
        ...(name !== undefined && { name }),
        ...(slug !== undefined && { slug }),
      });
      const written = out !== undefined
        ? writeTextSafely(out, exported.text, { overwrite: true })
        : null;
      if (json) {
        console.log(JSON.stringify({
          format: exported.format,
          mode: exported.mode,
          filename: exported.filename,
          mime: exported.mime,
          text: exported.text,
          colors: exported.colors,
          ...(written && { out: written.path }),
        }, null, 2));
      } else if (written) {
        console.log(written.path);
      } else {
        process.stdout.write(exported.text + (exported.text.endsWith('\n') ? '' : '\n'));
      }
      break;
    }
    case 'bench': {
      const benchPath = join(PACKAGE_ROOT, 'scripts', 'benchmark.mjs');
      if (!existsSync(benchPath)) {
        throw new Error('The benchmark suite (scripts/benchmark.mjs) is only available in a source checkout.');
      }
      let iterations;
      if (options.iterations !== undefined) {
        if (!/^[1-9]\d*$/.test(options.iterations)) {
          throw new RangeError(`Invalid --iterations value: ${options.iterations}. Expected a positive integer.`);
        }
        iterations = Number(options.iterations);
      }
      const { runBenchmarks, formatMarkdownReport } = await import(pathToFileURL(benchPath).href);
      const result = await runBenchmarks(iterations !== undefined ? { iterations } : {});
      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        process.stdout.write(formatMarkdownReport(result));
      }
      break;
    }
    case 'preview': {
      const port = Number(options.port ?? 4173);
      if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid preview port');
      await preview(port);
      break;
    }
    case 'install-codex-theme':
      await installToCodexTheme(options);
      console.log('Installed agent-bubbles in the codex-theme user directory.');
      break;
    case 'uninstall-codex-theme':
      await uninstallFromCodexTheme(options);
      console.log('Removed agent-bubbles integration blocks.');
      break;
    default: {
      const target = options.target ?? 'antigravity';
      const result = await injectIntoHost({ ...options, target, clean: command === 'clean-inject' || options.clean });
      console.log(`${getHost(target).name} windows: ${result.updated.length} updated, ${result.skipped.length} skipped, ${result.failed.length} failed.`);
      for (const failure of result.failed) console.error(failure.id + ': ' + failure.error);
      if (result.failed.length || (!result.clean && !result.updated.length)) process.exitCode = 1;
    }
  }
}

main(process.argv.slice(2)).catch(error => {
  console.error('agent-bubbles: ' + error.message);
  process.exitCode = 1;
});

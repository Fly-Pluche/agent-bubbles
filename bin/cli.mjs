#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildArtifacts, getThemePackManifest, resolveCompileRecipe } from '../src/core/compile.mjs';
import { auditRecipeContrast, contrastRatio, parseHexColor, suggestReadableAccent } from '../src/core/contrast.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { matchModel } from '../src/modules/mascot/matcher.mjs';
import { installToCodexTheme, uninstallFromCodexTheme } from '../src/adapters/antigravity/codex-theme.mjs';
import { assertOutsideAppBundle, atomicWrite } from '../src/adapters/atomic-write.mjs';
import { createBackup, listBackups, restoreBackup } from '../src/adapters/backup.mjs';
import { injectIntoHost } from '../src/adapters/cdp.mjs';
import { defaultUserDir, desktopHost } from '../src/adapters/desktop-files.mjs';
import { getHost, TARGETS } from '../src/adapters/hosts.mjs';
import { moduleFlags, optionsFromFlags } from '../src/core/cli-flags.mjs';
import { runDoctor, formatDoctorReport } from '../src/adapters/doctor.mjs';
import { launchHost, resolveLaunchCommand } from '../src/adapters/launch.mjs';
import { installAutostart, uninstallAutostart } from '../src/adapters/autostart.mjs';
import { watchHost } from '../src/adapters/watch.mjs';
import { preview } from './preview.mjs';

const themeFlags = ['recipe', 'preset', 'skin', 'persona', 'mode', 'status', 'snowfall', 'character-pack',
  'mascot', ...Object.keys(moduleFlags)];
const bundleFlags = ['lean', 'bundle-all-modules'];
const commands = {
  list: [],
  doctor: ['target', 'port', 'port-file', 'user-dir', 'json'],
  setup: [...themeFlags, ...bundleFlags, 'target', 'user-dir', 'backup', 'app-path', 'dry-run', 'json'],
  backup: ['user-dir', 'out', 'json'],
  restore: ['from', 'user-dir', 'dry-run', 'json'],
  launch: [...themeFlags, ...bundleFlags, 'target', 'port', 'app-path', 'user-dir', 'wait', 'no-inject', 'dry-run'],
  watch: [...themeFlags, ...bundleFlags, 'target', 'port', 'port-file', 'user-dir', 'interval', 'clean-on-stop', 'auto-relaunch', 'defer-codex-theme', 'app-path'],
  'install-autostart': [...themeFlags, ...bundleFlags, 'target', 'user-dir', 'interval', 'app-path',
    'no-auto-relaunch', 'no-defer-codex-theme', 'no-start', 'dry-run', 'json'],
  'uninstall-autostart': ['user-dir', 'json'],
  validate: ['strict', 'json'],
  audit: ['mode', 'min-ratio', 'fix', 'out', 'json'],
  'init-theme': ['from', 'name', 'author', 'out', 'force', 'json'],
  build: [...themeFlags, ...bundleFlags, 'out', 'target'],
  'export-recipe': [...themeFlags, 'out'],
  'export-native': [...themeFlags, 'target', 'out'],
  preview: ['port'],
  'install-codex-theme': [...themeFlags, ...bundleFlags, 'user-dir'],
  'uninstall-codex-theme': ['user-dir'],
  inject: [...themeFlags, ...bundleFlags, 'target', 'port', 'port-file', 'clean'],
  'clean-inject': ['target', 'port', 'port-file'],
};

function help() {
  console.log('agent-bubbles <command> [options]\n\n' + Object.keys(commands).join(' | ') +
    '\n\n  doctor [--target <host>] [--json]     Check Node, installed apps, saved themes and connections.' +
    '\n  setup [--target <host>] [--backup]   Auto-detect installed clients, back up and apply a theme.' +
    '\n    Supports --preset, --recipe, --user-dir, --app-path, --dry-run and --json.' +
    '\n  backup [--user-dir <dir>] [--out <dir>] [--json]  Create a SHA-256 verified backup snapshot.' +
    '\n  restore [--from <dir>] [--user-dir <dir>] [--dry-run] [--json]  Restore a backup snapshot (latest if --from omitted).' +
    '\n  launch [--target <host>]             Reuse or start a desktop host and apply its theme.' +
    '\n    --dry-run prints the command. --no-inject only connects. --wait <ms> defaults to 15000.' +
    '\n    Use --app-path <executable> for a custom desktop install.' +
    '\n  watch [--target codex,dsh]            Restore themes until Ctrl+C (default target: antigravity).' +
    '\n    --interval <250..60000> defaults to 2000 ms. --clean-on-stop also removes the theme.' +
    '\n    --auto-relaunch enables the Antigravity cold-start relay. --defer-codex-theme yields managed windows.' +
    '\n  install-autostart [--dry-run] [--json]  Install the login watcher with both options enabled.' +
    '\n    --no-auto-relaunch, --no-defer-codex-theme and --no-start override the defaults.' +
    '\n  uninstall-autostart [--user-dir <dir>] [--json]  Remove the watcher and keep saved recipes.' +
    '\n  validate <recipe.json> [--strict] [--json]       Validate a theme recipe JSON and audit its contrast.' +
    '\n  audit <recipe.json> [--mode dark|light|both] [--min-ratio 4.5] [--fix] [--out <file>] [--json]' +
    '\n    Run a WCAG 2.1 contrast audit; --fix computes readable fixes without mutating the input file.' +
    '\n  init-theme <id> [--from <preset>] [--name <title>] [--author <name>] [--out <path>] [--force] [--json]' +
    '\n    Scaffold a schema-linked community theme JSON ready for validate --strict and audit.' +
    '\n  export-native --target codex|opencode [--mode light|dark] [--out <file>]' +
    '\n    Export native colors only (experimental). Defaults to Codex and the recipe mode, or dark for auto.' +
    '\n\nRecipe options\n' + themeFlags.map(f => '--' + f).join(' ') +
    '\n\nBuild supports --out <dir>, --target ' + TARGETS.join('|') + ' and --lean.' +
    '\nExport JSON to stdout or use --out <file>.\n' +
    'Use --mascot on|off|builtin-chibi|builtin-svg|custom. Use --opacity 0..1 and --blur 0..24.' +
    '\nInstall accepts --user-dir <dir>. Preview accepts --port <number>.\n' +
    'Inject and clean-inject default to Antigravity. Use --port <number> or --port-file <file> to select an endpoint.\n' +
    '  agent-bubbles inject --target codex --port 9223 --preset cyber-neon\n' +
    '  agent-bubbles inject --target dsh --port 9224 --preset qq-chibi\n' +
    '  agent-bubbles clean-inject --target codex --port 9223\n' +
    '  agent-bubbles clean-inject --target dsh --port 9224\n' +
    '  agent-bubbles build --target codex --out dist-codex\n' +
    '  agent-bubbles build --target dsh --out dist-dsh' +
    '\nRun agent-bubbles list for the module catalog.');
}

function wallpaperSource(value) {
  if (/^(?:https?:|data:)/i.test(value)) return value;
  const types = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp',
    '.gif': 'gif', '.avif': 'avif', '.svg': 'svg+xml' };
  const type = types[extname(value).toLowerCase()];
  if (!type) throw new TypeError('Expected a local wallpaper image or HTTP(S)/image data URL.');
  return 'data:image/' + type + ';base64,' + readFileSync(value).toString('base64');
}

const positionalCommands = new Set(['validate', 'audit', 'init-theme']);
const booleanFlags = new Set([
  'clean', 'clean-on-stop', 'json', 'no-inject', 'dry-run', 'auto-relaunch', 'defer-codex-theme',
  'no-auto-relaunch', 'no-defer-codex-theme', 'no-start', 'backup', 'strict', 'fix', 'force',
  ...bundleFlags,
]);
const SLUG_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FORBIDDEN_IDS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;

function parseOptions(command, args) {
  const schema = Object.fromEntries(commands[command].map(key => [key,
    { type: booleanFlags.has(key) ? 'boolean' : 'string' }]));
  const allowPositionals = positionalCommands.has(command);
  const { values, positionals } = parseArgs({ args, options: schema, allowPositionals });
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

function writeJsonSafely(targetPath, payload, { overwrite = true } = {}) {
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
  const text = JSON.stringify(payload, null, 2) + '\n';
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

function auditRecipeData(recipeObj, { mode, minRatio }) {
  const validation = validateRecipe(recipeObj);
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

function resolveSchemaRef(targetPath) {
  const packageRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
  const packageSchema = join(packageRoot, 'schemas', 'recipe.schema.json');
  const relFromPkg = relative(packageRoot, targetPath);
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

async function main([command, ...args]) {
  if (!command || ['-h', '--help', 'help'].includes(command) || args.includes('--help')) return help();
  if (!Object.hasOwn(commands, command)) throw new Error('Unknown command: ' + command);
  const options = parseOptions(command, args);
  switch (command) {
    case 'list': return catalog();
    case 'doctor': {
      const report = await runDoctor(options);
      console.log(options.json ? JSON.stringify(report, null, 2) : formatDoctorReport(report));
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
    case 'validate': {
      const fileArg = requireSinglePositional(options._, 'agent-bubbles validate <recipe.json> [--strict] [--json]');
      const strict = Boolean(options.strict);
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
        'agent-bubbles audit <recipe.json> [--mode dark|light|both] [--min-ratio 4.5] [--fix] [--out <file>] [--json]',
      );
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
      const validation = validateRecipe(loaded.data);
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
    case 'export-recipe': {
      const json = JSON.stringify(resolveCompileRecipe(options), null, 2) + '\n';
      if (options.out) {
        await writeFile(options.out, json);
        console.log(resolve(options.out));
      } else process.stdout.write(json);
      break;
    }
    case 'export-native': {
      const { exportNativeTheme } = await import('../src/core/native-theme.mjs');
      const { target, out, ...theme } = options;
      const { text } = exportNativeTheme(resolveCompileRecipe(theme), { target });
      if (out) {
        await writeFile(out, text);
        console.log(resolve(out));
      } else process.stdout.write(text + (text.endsWith('\n') ? '' : '\n'));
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

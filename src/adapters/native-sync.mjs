import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { auditRecipeContrast } from '../core/contrast.mjs';
import { exportNativeTheme } from '../core/native-theme.mjs';
import { normalizeRecipe } from '../core/recipe.mjs';
import { assertOutsideAppBundle, atomicWrite } from './atomic-write.mjs';

const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const APP_BUNDLE_RE = /\.app(?:[\\/]|$)/i;

export const SYNC_DIRECT_TARGETS = Object.freeze([
  'opencode',
  'zed',
  'ghostty',
  'alacritty',
  'wezterm',
  'kitty',
  'warp',
  'base16',
]);

export const SYNC_PASTE_TARGETS = Object.freeze([
  'codex',
  'vscode',
  'tailwind',
  'css-vars',
]);

export const SYNC_ALL_TARGETS = Object.freeze([
  ...SYNC_DIRECT_TARGETS,
  ...SYNC_PASTE_TARGETS,
]);

export const SYNC_MODES = Object.freeze(['dark', 'light', 'both']);

const DIRECT_TARGET_SPECS = Object.freeze({
  opencode: Object.freeze({
    label: 'OpenCode',
    detectSegments: Object.freeze(['.config', 'opencode']),
    dirSegments: Object.freeze(['.config', 'opencode', 'themes']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}.json`,
    activation: (slug, mode) => `OpenCode: press Ctrl+P → Themes → select "agent-bubbles-${slug}-${mode}".`,
  }),
  zed: Object.freeze({
    label: 'Zed Editor',
    detectSegments: Object.freeze(['.config', 'zed']),
    dirSegments: Object.freeze(['.config', 'zed', 'themes']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}.json`,
    activation: (_slug, _mode, displayName) => `Zed: open Theme Selector (Cmd/Ctrl+K Cmd/Ctrl+T) → select "${displayName}".`,
  }),
  ghostty: Object.freeze({
    label: 'Ghostty',
    detectSegments: Object.freeze(['.config', 'ghostty']),
    dirSegments: Object.freeze(['.config', 'ghostty', 'themes']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}`,
    activation: (slug, mode) => `Ghostty: set \`theme = agent-bubbles-${slug}-${mode}\` in ~/.config/ghostty/config.`,
  }),
  alacritty: Object.freeze({
    label: 'Alacritty',
    detectSegments: Object.freeze(['.config', 'alacritty']),
    dirSegments: Object.freeze(['.config', 'alacritty', 'themes']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}.toml`,
    activation: (slug, mode) => `Alacritty: add \`general.import = ["~/.config/alacritty/themes/agent-bubbles-${slug}-${mode}.toml"]\` in alacritty.toml.`,
  }),
  wezterm: Object.freeze({
    label: 'WezTerm',
    detectSegments: Object.freeze(['.config', 'wezterm']),
    dirSegments: Object.freeze(['.config', 'wezterm', 'colors']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}.toml`,
    activation: (_slug, _mode, displayName) => `WezTerm: set \`config.color_scheme = "${displayName}"\` in ~/.config/wezterm/wezterm.lua.`,
  }),
  kitty: Object.freeze({
    label: 'Kitty',
    detectSegments: Object.freeze(['.config', 'kitty']),
    dirSegments: Object.freeze(['.config', 'kitty', 'themes']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}.conf`,
    activation: (slug, mode) => `Kitty: add \`include themes/agent-bubbles-${slug}-${mode}.conf\` in ~/.config/kitty/kitty.conf.`,
  }),
  warp: Object.freeze({
    label: 'Warp',
    detectSegments: Object.freeze(['.warp']),
    dirSegments: Object.freeze(['.warp', 'themes']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}.yaml`,
    activation: (slug, mode) => `Warp: Settings → Appearance → Themes → select "agent-bubbles-${slug}-${mode}".`,
  }),
  base16: Object.freeze({
    label: 'Base16 / Tinty',
    detectSegments: Object.freeze(['.config', 'tinted-theming']),
    dirSegments: Object.freeze(['.config', 'tinted-theming', 'tinty', 'custom-schemes', 'base16']),
    fileName: (slug, mode) => `agent-bubbles-${slug}-${mode}.yaml`,
    activation: (slug, mode) => `Base16/Tinty: run \`tinty apply base16-agent-bubbles-${slug}-${mode}\` (or load YAML in Neovim/Helix/tmux).`,
  }),
});

const PASTE_TARGET_SPECS = Object.freeze({
  codex: Object.freeze({
    label: 'Codex Desktop',
    activation: (_slug, mode) => `Codex Desktop: Settings → Appearance (${mode}) → Import → paste the single-line codex-theme-v1:... string.`,
  }),
  vscode: Object.freeze({
    label: 'VS Code / Cursor / Windsurf',
    activation: () => 'VS Code / Cursor / Windsurf: merge "workbench.colorCustomizations" into your User settings.json (never auto-modified).',
  }),
  tailwind: Object.freeze({
    label: 'Tailwind CSS v4',
    activation: () => 'Tailwind CSS v4: paste the @theme block into your main CSS entrypoint (e.g. app.css).',
  }),
  'css-vars': Object.freeze({
    label: 'CSS Variables',
    activation: () => 'Web / CSS: import or paste the :root / [data-theme] --ab-* custom properties into your stylesheet.',
  }),
});

function sanitizePathInput(rawPath, flagLabel) {
  if (typeof rawPath !== 'string' || !rawPath.trim() || CONTROL_CHARS_RE.test(rawPath)) {
    throw new TypeError(`Expected a non-empty directory path without control characters for ${flagLabel}.`);
  }
  const trimmed = rawPath.trim();
  if (APP_BUNDLE_RE.test(trimmed)) {
    throw new Error(`Refusing to operate inside an application bundle: ${trimmed}`);
  }
  const resolved = resolve(trimmed);
  assertOutsideAppBundle(resolved);
  return resolved;
}

function sanitizeSlug(rawSlug, fallback = 'custom') {
  const cleaned = String(rawSlug ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (SLUG_RE.test(cleaned)) return cleaned;
  return SLUG_RE.test(fallback) ? fallback : 'custom';
}

function lstatSafe(filePath) {
  try {
    return fs.lstatSync(filePath);
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return null;
    throw error;
  }
}

function assertBaseDirSafe(baseDir, label, { requireExisting = false } = {}) {
  const resolved = sanitizePathInput(baseDir, label);
  const stat = lstatSafe(resolved);
  if (stat) {
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to use symlinked ${label}: ${resolved}`);
    }
    if (!stat.isDirectory()) {
      throw new Error(`Expected ${label} to be a directory: ${resolved}`);
    }
  } else if (requireExisting) {
    throw new Error(`${label} does not exist: ${resolved}`);
  }
  return resolved;
}

function assertTargetChainSafe(baseDir, targetPath, { allowExistingFile = true } = {}) {
  const resolvedBase = resolve(baseDir);
  const resolvedTarget = resolve(targetPath);
  assertOutsideAppBundle(resolvedTarget);

  const rel = relative(resolvedBase, resolvedTarget);
  if (!rel || rel === '.' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Refusing path outside ${resolvedBase}: ${targetPath}`);
  }

  const baseStat = lstatSafe(resolvedBase);
  if (baseStat) {
    if (baseStat.isSymbolicLink()) {
      throw new Error(`Refusing symlink directory: ${resolvedBase}`);
    }
    if (!baseStat.isDirectory()) {
      throw new Error(`Expected directory at ${resolvedBase}`);
    }
  }

  const segments = rel.split(/[\\/]+/).filter(Boolean);
  let cursor = resolvedBase;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg === '.' || seg === '..' || CONTROL_CHARS_RE.test(seg)) {
      throw new Error(`Refusing unsafe path segment "${seg}" in ${targetPath}`);
    }
    cursor = join(cursor, seg);
    const stat = lstatSafe(cursor);
    if (!stat) continue;
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to traverse or overwrite symlink: ${cursor}`);
    }
    const isLast = i === segments.length - 1;
    if (!isLast && !stat.isDirectory()) {
      throw new Error(`Expected directory along path: ${cursor}`);
    }
    if (isLast) {
      if (!allowExistingFile) {
        throw new Error(`Destination already exists: ${cursor}`);
      }
      if (!stat.isFile()) {
        throw new Error(`Refusing to overwrite non-regular file: ${cursor}`);
      }
    }
  }
  return resolvedTarget;
}

function ensureSafeDirectoryChain(baseDir, dirPath) {
  const resolvedBase = resolve(baseDir);
  const resolvedDir = resolve(dirPath);
  const rel = relative(resolvedBase, resolvedDir);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Refusing directory outside ${resolvedBase}: ${dirPath}`);
  }

  const baseStat = lstatSafe(resolvedBase);
  if (!baseStat) {
    fs.mkdirSync(resolvedBase, { recursive: true });
  } else if (baseStat.isSymbolicLink() || !baseStat.isDirectory()) {
    throw new Error(`Refusing unsafe base directory: ${resolvedBase}`);
  }

  if (!rel || rel === '.') return;
  const segments = rel.split(/[\\/]+/).filter(Boolean);
  let cursor = resolvedBase;
  for (const seg of segments) {
    cursor = join(cursor, seg);
    const stat = lstatSafe(cursor);
    if (!stat) {
      fs.mkdirSync(cursor);
    } else if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to write through symlink directory: ${cursor}`);
    } else if (!stat.isDirectory()) {
      throw new Error(`Expected directory at ${cursor}`);
    }
  }
}

function formatBackupStamp(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function parseModes(mode) {
  const normalized = mode === undefined ? 'dark' : String(mode).trim().toLowerCase();
  if (!SYNC_MODES.includes(normalized)) {
    throw new TypeError(`Invalid --mode "${mode}". Expected one of: ${SYNC_MODES.join(', ')}.`);
  }
  return normalized === 'both' ? ['dark', 'light'] : [normalized];
}

function parseTargetSelection(targetsInput, detectedTargets) {
  if (targetsInput === undefined || targetsInput === null || targetsInput === '' || targetsInput === 'auto') {
    return {
      selection: 'auto',
      direct: [...detectedTargets],
      paste: [...SYNC_PASTE_TARGETS],
    };
  }
  const rawList = Array.isArray(targetsInput)
    ? targetsInput.flatMap(item => String(item).split(','))
    : String(targetsInput).split(',');
  const cleaned = rawList.map(item => item.trim().toLowerCase()).filter(Boolean);
  if (cleaned.length === 0) {
    throw new TypeError(`Invalid --targets value. Expected "auto", "all", or comma-separated targets from: ${SYNC_ALL_TARGETS.join(', ')}.`);
  }
  if (cleaned.includes('auto')) {
    if (cleaned.length > 1) {
      throw new TypeError('Cannot combine "auto" with explicit targets in --targets.');
    }
    return {
      selection: 'auto',
      direct: [...detectedTargets],
      paste: [...SYNC_PASTE_TARGETS],
    };
  }
  if (cleaned.includes('all')) {
    if (cleaned.length > 1) {
      throw new TypeError('Cannot combine "all" with explicit targets in --targets.');
    }
    return {
      selection: 'all',
      direct: [...SYNC_DIRECT_TARGETS],
      paste: [...SYNC_PASTE_TARGETS],
    };
  }
  const direct = [];
  const paste = [];
  const seen = new Set();
  for (const name of cleaned) {
    if (!SYNC_ALL_TARGETS.includes(name)) {
      throw new TypeError(
        `Unknown sync target "${name}". Expected "auto", "all", or one of: ${SYNC_ALL_TARGETS.join(', ')}.`,
      );
    }
    if (seen.has(name)) continue;
    seen.add(name);
    if (SYNC_DIRECT_TARGETS.includes(name)) direct.push(name);
    else paste.push(name);
  }
  return { selection: 'explicit', direct, paste };
}

function isDirNoSymlink(baseDir, segments) {
  let cursor = baseDir;
  for (const seg of segments) {
    cursor = join(cursor, seg);
    const stat = lstatSafe(cursor);
    if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) return false;
  }
  return true;
}

function extractExportedThemeName(target, exportedText, fallback) {
  if (target === 'zed') {
    try {
      const parsed = JSON.parse(exportedText);
      const name = parsed?.themes?.[0]?.name;
      if (typeof name === 'string' && name.trim()) return name;
    } catch { /* fall back */ }
  }
  if (target === 'wezterm') {
    const match = exportedText.match(/^\[metadata\][\s\S]*?^name\s*=\s*"((?:\\.|[^"\\])*)"/m);
    if (match?.[1]) return match[1].replace(/\\(["\\])/g, '$1');
  }
  return fallback;
}

export function detectSyncTargets({ homeDir } = {}) {
  const resolvedHome = assertBaseDirSafe(homeDir ?? homedir(), '--home-dir');
  return SYNC_DIRECT_TARGETS.map(target => {
    const spec = DIRECT_TARGET_SPECS[target];
    const configDir = join(resolvedHome, ...spec.detectSegments);
    const themesDir = join(resolvedHome, ...spec.dirSegments);
    const detected = isDirNoSymlink(resolvedHome, spec.detectSegments);
    return {
      target,
      kind: 'direct',
      label: spec.label,
      detected,
      configDir,
      themesDir,
    };
  });
}

export function planNativeSync(recipeInput, options = {}) {
  if (!recipeInput || typeof recipeInput !== 'object' || Array.isArray(recipeInput)) {
    throw new TypeError('planNativeSync requires a valid recipe object.');
  }
  const normalized = normalizeRecipe(recipeInput, { strict: true });
  const rawMeta = recipeInput.meta && typeof recipeInput.meta === 'object' && !Array.isArray(recipeInput.meta)
    ? recipeInput.meta
    : null;
  const exportSource = rawMeta ? { ...normalized, meta: rawMeta } : normalized;

  const modes = parseModes(options.mode);
  const resolvedHome = assertBaseDirSafe(options.homeDir ?? homedir(), '--home-dir');
  const resolvedOutDir = options.outDir !== undefined && options.outDir !== null && options.outDir !== ''
    ? assertBaseDirSafe(options.outDir, '--out-dir')
    : null;

  const slug = sanitizeSlug(options.slug ?? rawMeta?.id ?? normalized.basePreset, normalized.basePreset);
  const displayName = typeof options.name === 'string' && options.name.trim()
    ? options.name.trim().replace(CONTROL_CHARS_RE, '').slice(0, 80)
    : (typeof rawMeta?.name === 'string' && rawMeta.name.trim()
      ? rawMeta.name.trim().replace(CONTROL_CHARS_RE, '').slice(0, 80)
      : slug.split('-').map(part => part.slice(0, 1).toUpperCase() + part.slice(1)).join(' '));

  const detectedList = detectSyncTargets({ homeDir: resolvedHome });
  const detectedTargets = detectedList.filter(item => item.detected).map(item => item.target);
  const { selection, direct, paste } = parseTargetSelection(options.targets, detectedTargets);

  const auditMode = modes.length === 2 ? 'both' : modes[0];
  const audit = auditRecipeContrast(normalized, { mode: auditMode });
  const contrast = {
    ok: audit.ok,
    grade: audit.grade,
    minRatio: Number(audit.minRatio.toFixed(2)),
    modes: [...audit.modes],
  };

  const writes = [];
  for (const target of direct) {
    const spec = DIRECT_TARGET_SPECS[target];
    for (const mode of modes) {
      const exported = exportNativeTheme(exportSource, {
        target,
        mode,
        slug,
        name: displayName,
      });
      const dir = join(resolvedHome, ...spec.dirSegments);
      const filename = spec.fileName(slug, mode);
      const destPath = join(dir, filename);
      assertTargetChainSafe(resolvedHome, destPath);
      const existingStat = lstatSafe(destPath);
      const exists = Boolean(existingStat);
      const fallbackTitle = `Agent Bubbles — ${displayName} ${mode === 'light' ? 'Light' : 'Dark'}`;
      const titleForActivation = extractExportedThemeName(target, exported.text, fallbackTitle);
      writes.push({
        target,
        label: spec.label,
        kind: 'direct',
        mode,
        dir,
        filename,
        path: destPath,
        mime: exported.mime,
        exists,
        action: exists ? 'overwrite' : 'create',
        activation: spec.activation(slug, mode, titleForActivation),
        bytes: Buffer.byteLength(exported.text, 'utf8'),
        colors: exported.colors,
        text: exported.text,
      });
    }
  }

  const pasteItems = [];
  for (const target of paste) {
    const spec = PASTE_TARGET_SPECS[target];
    for (const mode of modes) {
      const exported = exportNativeTheme(exportSource, {
        target,
        mode,
        slug,
        name: displayName,
      });
      let outPath = null;
      let exists = false;
      if (resolvedOutDir) {
        outPath = join(resolvedOutDir, exported.filename);
        assertTargetChainSafe(resolvedOutDir, outPath);
        exists = Boolean(lstatSafe(outPath));
      }
      pasteItems.push({
        target,
        label: spec.label,
        kind: 'paste',
        mode,
        filename: exported.filename,
        mime: exported.mime,
        outPath,
        exists,
        action: outPath ? (exists ? 'overwrite-out-dir' : 'write-out-dir') : 'paste-only',
        activation: spec.activation(slug, mode, displayName),
        bytes: Buffer.byteLength(exported.text, 'utf8'),
        colors: exported.colors,
        text: exported.text,
      });
    }
  }

  return {
    ok: true,
    dryRun: true,
    slug,
    name: displayName,
    modes,
    homeDir: resolvedHome,
    outDir: resolvedOutDir,
    targetSelection: selection,
    detectedTargets,
    availableDirectTargets: [...SYNC_DIRECT_TARGETS],
    contrast,
    writes,
    paste: pasteItems,
    written: [],
    backups: [],
  };
}

export function executeNativeSync(plan, { dryRun = true } = {}) {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.writes) || !Array.isArray(plan.paste)) {
    throw new TypeError('executeNativeSync requires a plan created by planNativeSync().');
  }
  if (dryRun) {
    return {
      ...plan,
      dryRun: true,
      written: [],
      backups: [],
    };
  }

  const homeDir = assertBaseDirSafe(plan.homeDir, '--home-dir');
  const outDir = plan.outDir ? assertBaseDirSafe(plan.outDir, '--out-dir') : null;

  // Preflight every direct write and optional out-dir paste write before touching disk.
  for (const item of plan.writes) {
    assertTargetChainSafe(homeDir, item.path);
  }
  for (const item of plan.paste) {
    if (item.outPath) {
      if (!outDir) throw new Error('Plan contains outPath without plan.outDir.');
      assertTargetChainSafe(outDir, item.outPath);
    }
  }

  const stamp = formatBackupStamp();
  const written = [];
  const backups = [];

  const writeWithBackup = (baseDir, destPath, text, meta) => {
    const dir = dirname(destPath);
    ensureSafeDirectoryChain(baseDir, dir);
    assertTargetChainSafe(baseDir, destPath);
    const existing = lstatSafe(destPath);
    let backupPath = null;
    if (existing) {
      if (existing.isSymbolicLink() || !existing.isFile()) {
        throw new Error(`Refusing to overwrite non-regular file: ${destPath}`);
      }
      const prevContent = fs.readFileSync(destPath);
      backupPath = `${destPath}.bak.${stamp}-${randomBytes(3).toString('hex')}`;
      assertTargetChainSafe(baseDir, backupPath, { allowExistingFile: false });
      atomicWrite(backupPath, prevContent, 0o644);
      backups.push({
        target: meta.target,
        mode: meta.mode,
        sourcePath: destPath,
        backupPath,
      });
    }
    atomicWrite(destPath, text, 0o644);
    written.push({
      target: meta.target,
      kind: meta.kind,
      mode: meta.mode,
      path: destPath,
      bytes: Buffer.byteLength(text, 'utf8'),
      overwrote: Boolean(existing),
      backupPath,
    });
  };

  for (const item of plan.writes) {
    writeWithBackup(homeDir, item.path, item.text, item);
  }
  for (const item of plan.paste) {
    if (item.outPath && outDir) {
      writeWithBackup(outDir, item.outPath, item.text, item);
    }
  }

  // Verify every written path stayed inside its intended boundary.
  for (const entry of written) {
    const boundary = entry.kind === 'paste' && outDir ? outDir : homeDir;
    const rel = relative(boundary, entry.path);
    if (!rel || rel.startsWith('..') || isAbsolute(rel) || entry.path.includes(`${sep}..${sep}`)) {
      throw new Error(`Unexpected write boundary violation for ${entry.path}`);
    }
  }

  return {
    ...plan,
    dryRun: false,
    written,
    backups,
  };
}

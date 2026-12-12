import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { summarizeRecipeDiff } from '../core/diff.mjs';
import { validateRecipe } from '../core/validate.mjs';
import { assertOutsideAppBundle, atomicWrite } from './atomic-write.mjs';
import { createBackup } from './backup.mjs';
import { defaultUserDir, desktopHost, recipePathForTarget } from './desktop-files.mjs';

export const BUNDLE_SCHEMA_VERSION = 1;
export const DESKTOP_TARGETS = Object.freeze(['antigravity', 'codex', 'dsh']);
export const BUNDLE_LIMITS = Object.freeze({
  maxBundleBytes: 2 * 1024 * 1024,
  maxJsonDepth: 14,
});

const BUNDLE_GENERATOR = 'agent-bubbles';
const BUNDLE_TOP_KEYS = new Set(['schemaVersion', 'createdAt', 'generator', 'hosts', 'sha256']);
const DESKTOP_TARGET_SET = new Set(DESKTOP_TARGETS);
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;
const SHA256_HEX = /^[0-9a-f]{64}$/i;
const DATA_URI_RE = /^data:/i;

function compareCodePoints(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertCleanPathString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty path string.`);
  }
  if (CONTROL_CHARS.test(value)) {
    throw new Error(`${label} contains invalid control characters.`);
  }
}

function assertNotSymlink(path, label) {
  const lst = fs.lstatSync(path, { throwIfNoEntry: false });
  if (lst?.isSymbolicLink()) {
    throw new Error(`Refusing to follow symbolic link at ${label}: ${path}`);
  }
  return lst;
}

function assertSafeUserDir(userDir) {
  assertCleanPathString(userDir, 'userDir');
  const resolved = resolve(userDir);
  assertOutsideAppBundle(resolved);
  const lst = assertNotSymlink(resolved, 'userDir');
  if (lst && !lst.isDirectory()) {
    throw new Error(`Expected a directory at userDir: ${resolved}`);
  }
  return { resolved, lst };
}

function normalizeTargets(targets) {
  if (targets === undefined || targets === null) return [...DESKTOP_TARGETS];
  const rawList = typeof targets === 'string'
    ? targets.split(',').map(part => part.trim())
    : Array.isArray(targets)
      ? targets
      : null;
  if (!rawList || rawList.length === 0) {
    throw new TypeError('targets must be a non-empty desktop host name, comma-separated string, or array.');
  }
  const seen = new Set();
  const normalized = [];
  for (const item of rawList) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new TypeError('Each desktop target must be a non-empty string.');
    }
    const id = item.trim();
    if (DANGEROUS_KEYS.has(id) || !DESKTOP_TARGET_SET.has(id)) {
      desktopHost(id);
    }
    if (!seen.has(id)) {
      seen.add(id);
      normalized.push(id);
    }
  }
  return normalized;
}

function scanTreeSafety(root, maxDepth, onError) {
  let hasCycle = false;
  let depthExceeded = false;
  const ancestors = new WeakSet();

  function visit(node, path, depth) {
    if (node === null || typeof node !== 'object') return;
    if (ancestors.has(node)) {
      hasCycle = true;
      onError(path || '$', 'CIRCULAR_REFERENCE', 'Bundle contains a circular object reference.');
      return;
    }
    if (depth > maxDepth) {
      if (!depthExceeded) {
        depthExceeded = true;
        onError(path || '$', 'MAX_DEPTH_EXCEEDED', `Bundle exceeds maximum nesting depth of ${maxDepth}.`);
      }
      return;
    }
    if (!Array.isArray(node) && !isPlainObject(node)) {
      onError(path || '$', 'INVALID_TYPE', `Expected a plain JSON object or array at "${path || '$'}".`);
      return;
    }
    ancestors.add(node);
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        visit(node[i], `${path || '$'}[${i}]`, depth + 1);
      }
    } else {
      for (const key of Object.getOwnPropertyNames(node)) {
        const childPath = path ? `${path}.${key}` : key;
        if (DANGEROUS_KEYS.has(key)) {
          onError(childPath, 'FORBIDDEN_KEY', `Disallowed prototype-polluting key "${key}".`);
          continue;
        }
        visit(node[key], childPath, depth + 1);
      }
    }
    ancestors.delete(node);
  }

  visit(root, '', 1);
  return { hasCycle };
}

function safeCloneJsonValue(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(item => (item === undefined ? null : safeCloneJsonValue(item)));
  const out = {};
  for (const key of Object.keys(value).sort(compareCodePoints)) {
    if (DANGEROUS_KEYS.has(key) || value[key] === undefined) continue;
    out[key] = safeCloneJsonValue(value[key]);
  }
  return out;
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(item => (item === undefined ? 'null' : canonicalJson(item))).join(',') + ']';
  }
  const keys = Object.keys(value).sort(compareCodePoints);
  const entries = [];
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) continue;
    const child = value[key];
    if (child === undefined) continue;
    entries.push(JSON.stringify(key) + ':' + canonicalJson(child));
  }
  return '{' + entries.join(',') + '}';
}

function computeHostsSha256(hosts) {
  return createHash('sha256').update(canonicalJson(hosts), 'utf8').digest('hex');
}

function digestsEqual(actualHex, expectedHex) {
  const a = Buffer.from(actualHex.toLowerCase(), 'hex');
  const b = Buffer.from(expectedHex.toLowerCase(), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function stripInlineAssetsFromRecipe(recipe, target) {
  const cloned = structuredClone(recipe);
  const omitted = [];

  if (typeof cloned.backdrop?.wallpaper === 'string' && DATA_URI_RE.test(cloned.backdrop.wallpaper.trim())) {
    cloned.backdrop.wallpaper = '';
    if (cloned.backdrop.ambient === 'wallpaper') cloned.backdrop.ambient = 'none';
    omitted.push({ target, path: 'backdrop.wallpaper', kind: 'wallpaper' });
  }

  if (isPlainObject(cloned.mascot?.customAvatars)) {
    for (const modelId of Object.keys(cloned.mascot.customAvatars).sort(compareCodePoints)) {
      if (DANGEROUS_KEYS.has(modelId)) continue;
      const slots = cloned.mascot.customAvatars[modelId];
      if (typeof slots === 'string') {
        if (DATA_URI_RE.test(slots.trim())) {
          delete cloned.mascot.customAvatars[modelId];
          omitted.push({ target, path: `mascot.customAvatars.${modelId}.default`, kind: 'custom-avatar' });
        }
        continue;
      }
      if (!isPlainObject(slots)) continue;
      for (const slot of Object.keys(slots).sort(compareCodePoints)) {
        if (DANGEROUS_KEYS.has(slot)) continue;
        const url = slots[slot];
        if (typeof url === 'string' && DATA_URI_RE.test(url.trim())) {
          delete slots[slot];
          omitted.push({ target, path: `mascot.customAvatars.${modelId}.${slot}`, kind: 'custom-avatar' });
        }
      }
      if (Object.keys(slots).length === 0) {
        delete cloned.mascot.customAvatars[modelId];
      }
    }
  }

  if (Array.isArray(cloned.mascot?.modelBindings)) {
    for (const binding of cloned.mascot.modelBindings) {
      if (!isPlainObject(binding) || !isPlainObject(binding.avatars)) continue;
      for (const slot of Object.keys(binding.avatars).sort(compareCodePoints)) {
        if (DANGEROUS_KEYS.has(slot)) continue;
        const url = binding.avatars[slot];
        if (typeof url === 'string' && DATA_URI_RE.test(url.trim())) {
          delete binding.avatars[slot];
          omitted.push({ target, path: `mascot.modelBindings.${binding.id}.avatars.${slot}`, kind: 'model-avatar' });
        }
      }
      if (Object.keys(binding.avatars).length === 0) {
        delete binding.avatars;
      }
    }
  }

  return { recipe: cloned, omitted };
}

function readAndValidateSavedRecipe(recipePath, target) {
  const lst = assertNotSymlink(recipePath, `saved recipe for ${target}`);
  if (!lst) return null;
  if (!lst.isFile()) {
    throw new Error(`Expected a regular saved recipe file for ${target}: ${recipePath}`);
  }
  if (lst.size > BUNDLE_LIMITS.maxBundleBytes) {
    throw new Error(`Saved recipe for ${target} exceeds size limit (${lst.size} > ${BUNDLE_LIMITS.maxBundleBytes} bytes): ${recipePath}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
  } catch (error) {
    throw new Error(`Invalid JSON in saved recipe for ${target} (${recipePath}): ${error.message}`);
  }
  const validation = validateRecipe(parsed);
  if (!validation.valid) {
    const detail = validation.errors.map(e => `${e.path}: ${e.message}`).join('; ');
    const err = new Error(`Invalid saved recipe for ${target} (${recipePath}): ${detail}`);
    err.errors = validation.errors;
    throw err;
  }
  return validation.normalized;
}

function formatCreatedAt(now) {
  const date = now instanceof Date
    ? now
    : (typeof now === 'number' || typeof now === 'string')
      ? new Date(now)
      : new Date();
  if (Number.isNaN(date.getTime())) throw new TypeError('Invalid bundle timestamp.');
  return date.toISOString();
}

function acquireUserDirLock(resolvedUserDir) {
  const lock = join(resolvedUserDir, '.agent-bubbles.lock');
  try {
    fs.mkdirSync(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`User directory is locked. Wait for the active operation. If interrupted, stop all writers, then remove the empty lock directory ${lock} and retry.`);
  }
  return lock;
}

/**
 * Export saved desktop host recipes from `userDir` into a portable, SHA-256-verified JSON bundle.
 */
export function exportDesktopBundle({
  userDir = defaultUserDir(),
  targets,
  includeInlineAssets = false,
  out,
  force = false,
  platform = process.platform,
  now,
} = {}) {
  const { resolved: resolvedUserDir, lst: userLst } = assertSafeUserDir(userDir);
  const requestedTargets = normalizeTargets(targets);
  const createdAt = formatCreatedAt(now);

  let resolvedOut = null;
  if (out !== undefined && out !== null) {
    assertCleanPathString(out, 'out');
    resolvedOut = resolve(out);
    assertOutsideAppBundle(resolvedOut);
    const outLst = assertNotSymlink(resolvedOut, 'out');
    if (outLst) {
      if (!outLst.isFile()) {
        throw new Error(`Refusing to overwrite directory or non-regular file: ${resolvedOut}`);
      }
      if (force !== true) {
        throw new Error(`Bundle output file already exists (pass force: true to overwrite): ${resolvedOut}`);
      }
    }
  }

  const hosts = {};
  const exportedTargets = [];
  const missingTargets = [];
  const omittedAssets = [];

  for (const target of requestedTargets) {
    if (!userLst) {
      missingTargets.push(target);
      continue;
    }
    const recipePath = recipePathForTarget(resolvedUserDir, target);
    const validated = readAndValidateSavedRecipe(recipePath, target);
    if (!validated) {
      missingTargets.push(target);
      continue;
    }
    if (includeInlineAssets === true) {
      hosts[target] = validated;
    } else {
      const stripped = stripInlineAssetsFromRecipe(validated, target);
      hosts[target] = stripped.recipe;
      omittedAssets.push(...stripped.omitted);
    }
    exportedTargets.push(target);
  }

  const sortedHosts = {};
  for (const target of DESKTOP_TARGETS) {
    if (Object.hasOwn(hosts, target)) sortedHosts[target] = hosts[target];
  }

  const sha256 = computeHostsSha256(sortedHosts);
  const bundle = {
    schemaVersion: BUNDLE_SCHEMA_VERSION,
    createdAt,
    generator: BUNDLE_GENERATOR,
    hosts: sortedHosts,
    sha256,
  };
  const json = JSON.stringify(bundle, null, 2) + '\n';
  if (Buffer.byteLength(json, 'utf8') > BUNDLE_LIMITS.maxBundleBytes) {
    throw new Error(`Exported bundle exceeds maximum size limit of ${BUNDLE_LIMITS.maxBundleBytes} bytes.`);
  }

  if (resolvedOut) {
    fs.mkdirSync(dirname(resolvedOut), { recursive: true });
    assertOutsideAppBundle(resolvedOut);
    const finalLst = assertNotSymlink(resolvedOut, 'out');
    if (finalLst && !finalLst.isFile()) {
      throw new Error(`Refusing to overwrite directory or non-regular file: ${resolvedOut}`);
    }
    if (finalLst && force !== true) {
      throw new Error(`Bundle output file already exists (pass force: true to overwrite): ${resolvedOut}`);
    }
    atomicWrite(resolvedOut, json, 0o600);
  }

  return {
    ok: true,
    bundle,
    json,
    userDir: resolvedUserDir,
    platform,
    out: resolvedOut,
    written: Boolean(resolvedOut),
    targets: exportedTargets,
    missingTargets,
    includeInlineAssets: includeInlineAssets === true,
    omittedAssets,
    sha256,
  };
}

/**
 * Parse and strictly verify a desktop bundle object or JSON string without throwing on invalid input.
 */
export function verifyDesktopBundle(bundleOrJson) {
  const errors = [];
  const warnings = [];
  const addError = (path, code, message) => { errors.push({ path: path || '$', code, message }); };
  const addWarning = (path, code, message) => { warnings.push({ path: path || '$', code, message }); };
  const fail = () => ({ valid: false, errors, warnings, bundle: null, normalizedHosts: null, targets: [], sha256: null });

  let parsed = bundleOrJson;
  if (typeof bundleOrJson === 'string') {
    const bytes = Buffer.byteLength(bundleOrJson, 'utf8');
    if (bytes > BUNDLE_LIMITS.maxBundleBytes) {
      addError('$', 'OVERSIZED_BUNDLE', `Bundle JSON (${bytes} bytes) exceeds maximum limit of ${BUNDLE_LIMITS.maxBundleBytes} bytes.`);
      return fail();
    }
    try {
      parsed = JSON.parse(bundleOrJson);
    } catch (error) {
      addError('$', 'INVALID_JSON', `Bundle is not valid JSON: ${error.message}`);
      return fail();
    }
  }

  if (!isPlainObject(parsed)) {
    addError('$', 'INVALID_TYPE', 'Expected a desktop bundle JSON object.');
    return fail();
  }

  const { hasCycle } = scanTreeSafety(parsed, BUNDLE_LIMITS.maxJsonDepth, addError);
  if (hasCycle) return fail();

  if (typeof bundleOrJson !== 'string') {
    try {
      const serialized = JSON.stringify(parsed);
      const bytes = Buffer.byteLength(serialized, 'utf8');
      if (bytes > BUNDLE_LIMITS.maxBundleBytes) {
        addError('$', 'OVERSIZED_BUNDLE', `Serialized bundle (${bytes} bytes) exceeds maximum limit of ${BUNDLE_LIMITS.maxBundleBytes} bytes.`);
      }
    } catch {
      addError('$', 'INVALID_STRUCTURE', 'Bundle could not be serialized as JSON.');
    }
  }

  for (const key of Object.getOwnPropertyNames(parsed)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    if (!BUNDLE_TOP_KEYS.has(key)) {
      addError(key, 'UNKNOWN_KEY', `Unknown top-level bundle property "${key}".`);
    }
  }

  if (parsed.schemaVersion !== BUNDLE_SCHEMA_VERSION) {
    addError('schemaVersion', 'INVALID_SCHEMA_VERSION',
      `Unsupported bundle schemaVersion ${JSON.stringify(parsed.schemaVersion)}; expected ${BUNDLE_SCHEMA_VERSION}.`);
  }

  if (typeof parsed.createdAt !== 'string' || !parsed.createdAt.trim() || CONTROL_CHARS.test(parsed.createdAt) || Number.isNaN(Date.parse(parsed.createdAt))) {
    addError('createdAt', 'INVALID_TIMESTAMP', 'Bundle createdAt must be a valid ISO timestamp string.');
  }

  if (parsed.generator !== BUNDLE_GENERATOR) {
    addError('generator', 'INVALID_GENERATOR', `Unsupported bundle generator ${JSON.stringify(parsed.generator)}; expected "${BUNDLE_GENERATOR}".`);
  }

  const hasValidDigestFormat = typeof parsed.sha256 === 'string' && SHA256_HEX.test(parsed.sha256);
  if (!hasValidDigestFormat) {
    addError('sha256', 'INVALID_DIGEST', 'Bundle sha256 must be a 64-character hexadecimal SHA-256 digest.');
  }

  if (!isPlainObject(parsed.hosts)) {
    addError('hosts', 'INVALID_TYPE', 'Bundle hosts must be a plain object keyed by desktop host ID.');
    return fail();
  }

  const normalizedHosts = {};
  const verifiedHosts = {};
  const verifiedTargets = [];

  for (const key of Object.getOwnPropertyNames(parsed.hosts)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    if (!DESKTOP_TARGET_SET.has(key)) {
      addError(`hosts.${key}`, 'UNKNOWN_HOST', `Unknown desktop host "${key}". Allowed targets: ${DESKTOP_TARGETS.join(', ')}.`);
      continue;
    }
    const recipe = parsed.hosts[key];
    const validation = validateRecipe(recipe);
    for (const err of validation.errors) {
      const path = err.path === '$' ? `hosts.${key}` : `hosts.${key}.${err.path}`;
      addError(path, err.code, err.message);
    }
    for (const warn of validation.warnings) {
      const path = warn.path === '$' ? `hosts.${key}` : `hosts.${key}.${warn.path}`;
      addWarning(path, warn.code, warn.message);
    }
    if (validation.valid) {
      normalizedHosts[key] = validation.normalized;
      verifiedHosts[key] = safeCloneJsonValue(recipe);
      verifiedTargets.push(key);
    }
  }

  const orderedTargets = DESKTOP_TARGETS.filter(t => verifiedTargets.includes(t));
  let actualDigest = null;
  if (hasValidDigestFormat && errors.every(e => !['FORBIDDEN_KEY', 'MAX_DEPTH_EXCEEDED', 'INVALID_STRUCTURE', 'INVALID_TYPE'].includes(e.code))) {
    try {
      actualDigest = computeHostsSha256(parsed.hosts);
      if (!digestsEqual(actualDigest, parsed.sha256)) {
        addError('sha256', 'DIGEST_MISMATCH', 'Bundle SHA-256 digest mismatch; hosts payload may have been tampered with or corrupted.');
      }
    } catch {
      addError('hosts', 'INVALID_STRUCTURE', 'Bundle hosts payload could not be canonicalized for SHA-256 verification.');
    }
  }

  if (errors.length > 0) return fail();

  const orderedHosts = {};
  const orderedNormalized = {};
  for (const target of orderedTargets) {
    orderedHosts[target] = verifiedHosts[target];
    orderedNormalized[target] = normalizedHosts[target];
  }

  return {
    valid: true,
    errors: [],
    warnings,
    bundle: {
      schemaVersion: BUNDLE_SCHEMA_VERSION,
      createdAt: parsed.createdAt,
      generator: BUNDLE_GENERATOR,
      hosts: orderedHosts,
      sha256: actualDigest,
    },
    normalizedHosts: orderedNormalized,
    targets: orderedTargets,
    sha256: actualDigest,
  };
}

function tryLstat(path) {
  try {
    return fs.lstatSync(path, { throwIfNoEntry: false });
  } catch (error) {
    if (error && (error.code === 'ENAMETOOLONG' || error.code === 'EINVAL' || error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
      return undefined;
    }
    throw error;
  }
}

function loadBundleInput(bundleOrPath) {
  if (isPlainObject(bundleOrPath)) return bundleOrPath;
  if (typeof bundleOrPath !== 'string') {
    throw new TypeError('Expected a desktop bundle object, JSON string, or file path.');
  }
  const trimmed = bundleOrPath.trimStart();
  const hasControl = CONTROL_CHARS.test(bundleOrPath);
  if (trimmed.startsWith('{') && (hasControl || !tryLstat(bundleOrPath))) {
    return bundleOrPath;
  }
  assertCleanPathString(bundleOrPath, 'bundlePath');
  const resolvedPath = resolve(bundleOrPath);
  const lst = assertNotSymlink(resolvedPath, 'bundle');
  if (!lst) {
    throw new Error(`Bundle file does not exist: ${resolvedPath}`);
  }
  if (!lst.isFile()) {
    throw new Error(`Expected a regular bundle file: ${resolvedPath}`);
  }
  if (lst.size > BUNDLE_LIMITS.maxBundleBytes) {
    throw new Error(`Bundle file (${lst.size} bytes) exceeds maximum limit of ${BUNDLE_LIMITS.maxBundleBytes} bytes: ${resolvedPath}`);
  }
  return fs.readFileSync(resolvedPath, 'utf8');
}

function inspectExistingForDiff(destPath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(destPath, 'utf8'));
    const validation = validateRecipe(parsed);
    if (!validation.valid) {
      return { valid: false, recipe: null, error: validation.errors.map(e => `${e.path}: ${e.message}`).join('; ') };
    }
    return { valid: true, recipe: validation.normalized, error: null };
  } catch (error) {
    return { valid: false, recipe: null, error: error.message };
  }
}

/**
 * Verify and import a portable multi-host desktop bundle into `userDir`.
 * Supports dry-run diff previews, automatic pre-import safety backups, locking, and rollback.
 */
export function importDesktopBundle(bundleOrPath, {
  userDir = defaultUserDir(),
  targets,
  backup = true,
  dryRun = false,
  platform = process.platform,
  writeFileAtomic = atomicWrite,
} = {}) {
  const bundleInput = loadBundleInput(bundleOrPath);
  const verification = verifyDesktopBundle(bundleInput);
  if (!verification.valid) {
    const detail = verification.errors.map(e => `${e.path}: ${e.message}`).join('; ');
    const error = new Error(`Invalid desktop bundle: ${detail}`);
    error.errors = verification.errors;
    throw error;
  }

  const { resolved: resolvedUserDir, lst: userLst } = assertSafeUserDir(userDir);
  const requestedTargets = targets !== undefined && targets !== null
    ? normalizeTargets(targets)
    : verification.targets;

  const selectedTargets = [];
  const skippedTargets = [];
  for (const target of requestedTargets) {
    if (Object.hasOwn(verification.normalizedHosts, target)) {
      selectedTargets.push(target);
    } else {
      skippedTargets.push(target);
    }
  }

  const plans = [];
  const hostsReport = {};
  const diffs = {};

  for (const target of selectedTargets) {
    const destPath = recipePathForTarget(resolvedUserDir, target);
    assertOutsideAppBundle(destPath);
    const destLst = userLst ? assertNotSymlink(destPath, `recipe for ${target}`) : null;
    if (destLst && !destLst.isFile()) {
      throw new Error(`Refusing to overwrite non-regular recipe file: ${destPath}`);
    }

    const incomingRecipe = verification.normalizedHosts[target];
    const serialized = JSON.stringify(incomingRecipe, null, 2) + '\n';
    let action = 'create';
    let diff;
    let previousError = null;

    if (destLst) {
      const existing = inspectExistingForDiff(destPath);
      if (existing.valid) {
        diff = summarizeRecipeDiff(existing.recipe, incomingRecipe);
        action = diff.equal ? 'unchanged' : 'update';
      } else {
        diff = summarizeRecipeDiff({}, incomingRecipe);
        action = 'replace-invalid';
        previousError = existing.error;
      }
    } else {
      diff = summarizeRecipeDiff({}, incomingRecipe);
    }

    const entry = {
      target,
      path: destPath,
      action,
      existed: Boolean(destLst),
      changed: action !== 'unchanged',
      ...(previousError ? { previousError } : {}),
      diff,
    };
    plans.push({ ...entry, serialized });
    hostsReport[target] = entry;
    diffs[target] = diff;
  }

  if (dryRun === true) {
    return {
      ok: true,
      dryRun: true,
      userDir: resolvedUserDir,
      platform,
      targets: selectedTargets,
      skippedTargets,
      backup: null,
      backupPlanned: backup === true && plans.length > 0,
      hosts: hostsReport,
      diffs,
      files: plans.map(p => p.path),
      appliedCount: 0,
      plannedCount: plans.length,
      sha256: verification.sha256,
    };
  }

  if (plans.length === 0) {
    return {
      ok: true,
      dryRun: false,
      userDir: resolvedUserDir,
      platform,
      targets: selectedTargets,
      skippedTargets,
      backup: null,
      backupPlanned: false,
      hosts: hostsReport,
      diffs,
      files: [],
      appliedCount: 0,
      plannedCount: 0,
      sha256: verification.sha256,
    };
  }

  fs.mkdirSync(resolvedUserDir, { recursive: true });
  assertSafeUserDir(resolvedUserDir);
  const lock = acquireUserDirLock(resolvedUserDir);
  try {
    // Re-check destinations under lock to prevent TOCTOU races before backup or writes.
    for (const plan of plans) {
      assertOutsideAppBundle(plan.path);
      const destLst = assertNotSymlink(plan.path, `recipe for ${plan.target}`);
      if (destLst && !destLst.isFile()) {
        throw new Error(`Refusing to overwrite non-regular recipe file: ${plan.path}`);
      }
      plan.existed = Boolean(destLst);
      plan.priorBytes = destLst ? fs.readFileSync(plan.path) : null;
      plan.priorMode = destLst ? destLst.mode : 0o600;
    }

    let backupResult = null;
    if (backup === true) {
      backupResult = createBackup({ userDir: resolvedUserDir, platform });
    }

    const applied = [];
    try {
      for (const plan of plans) {
        writeFileAtomic(plan.path, plan.serialized, plan.priorMode);
        applied.push(plan);
      }
    } catch (error) {
      for (const plan of applied.reverse()) {
        if (plan.existed) atomicWrite(plan.path, plan.priorBytes, plan.priorMode);
        else fs.rmSync(plan.path, { force: true });
      }
      throw error;
    }

    return {
      ok: true,
      dryRun: false,
      userDir: resolvedUserDir,
      platform,
      targets: selectedTargets,
      skippedTargets,
      backup: backupResult,
      backupPlanned: backup === true,
      hosts: hostsReport,
      diffs,
      files: plans.map(p => p.path),
      appliedCount: applied.length,
      plannedCount: plans.length,
      sha256: verification.sha256,
    };
  } finally {
    fs.rmdirSync(lock);
  }
}

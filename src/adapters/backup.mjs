import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { basename, dirname, join, posix, relative, resolve, sep, win32 } from 'node:path';
import { assertOutsideAppBundle, atomicWrite } from './atomic-write.mjs';
import { defaultUserDir } from './desktop-files.mjs';

const BACKUP_SCHEMA_VERSION = 1;
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;
const SHA256_HEX = /^[0-9a-f]{64}$/i;

function formatTimestamp(now) {
  const date = now instanceof Date
    ? now
    : (typeof now === 'number' || typeof now === 'string')
      ? new Date(now)
      : new Date();
  if (Number.isNaN(date.getTime())) throw new TypeError('Invalid backup timestamp.');
  const iso = date.toISOString();
  const compact = iso.replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const ms = String(date.getUTCMilliseconds()).padStart(3, '0');
  return { iso, tag: `${compact}-${ms}-${randomBytes(3).toString('hex')}` };
}

function assertCleanPathString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty path string.`);
  }
  if (CONTROL_CHARS.test(value)) {
    throw new Error(`${label} contains invalid control characters.`);
  }
}

function assertNoTraversalSegments(value, label) {
  if (value.split(/[\\/]/).includes('..')) {
    throw new Error(`${label} must not contain path traversal segments.`);
  }
}

function assertNotSymlink(path, label) {
  const lst = fs.lstatSync(path, { throwIfNoEntry: false });
  if (lst?.isSymbolicLink()) {
    throw new Error(`Refusing to follow symbolic link at ${label}: ${path}`);
  }
  return lst;
}

function readRegularFileNoFollow(filePath, label) {
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(filePath, flags);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error(`Expected a regular file at ${label}: ${filePath}`);
    }
    return fs.readFileSync(fd);
  } catch (error) {
    if (error?.code === 'ELOOP' || error?.code === 'EMLINK') {
      throw new Error(`Refusing to follow symbolic link at ${label}: ${filePath}`);
    }
    throw error;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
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

function assertRelativeChainNoSymlinks(rootDir, relPath) {
  const segments = relPath.split('/');
  let current = rootDir;
  for (let i = 0; i < segments.length; i++) {
    current = join(current, segments[i]);
    const lst = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!lst) return null;
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing to follow symbolic link at ${current}`);
    }
    if (i < segments.length - 1 && !lst.isDirectory()) {
      throw new Error(`Expected a directory at ${current}`);
    }
    if (i === segments.length - 1) return lst;
  }
  return null;
}

export function validateBackupRelPath(relPath, userDir) {
  if (typeof relPath !== 'string' || !relPath.length) {
    throw new Error('Manifest entry relPath must be a non-empty string.');
  }
  if (CONTROL_CHARS.test(relPath)) {
    throw new Error(`Invalid control character in manifest relPath: ${JSON.stringify(relPath)}`);
  }
  if (relPath.includes('\\')) {
    throw new Error(`Invalid backslash in manifest relPath: ${relPath}`);
  }
  if (posix.isAbsolute(relPath) || win32.isAbsolute(relPath) || /^[a-zA-Z]:/.test(relPath) || relPath.startsWith('//')) {
    throw new Error(`Manifest relPath must be relative: ${relPath}`);
  }
  const segments = relPath.split('/');
  if (segments.some(seg => seg === '' || seg === '.' || seg === '..')) {
    throw new Error(`Manifest relPath contains invalid segment: ${relPath}`);
  }
  if (segments[0] === 'backups' || segments[0] === '.agent-bubbles.lock') {
    throw new Error(`Manifest relPath targets reserved path: ${relPath}`);
  }
  const resolvedUserDir = resolve(userDir);
  const resolvedDest = resolve(resolvedUserDir, relPath);
  const rel = relative(resolvedUserDir, resolvedDest);
  if (!rel || rel === '..' || rel.startsWith('..' + sep) || posix.isAbsolute(rel) || win32.isAbsolute(rel)) {
    throw new Error(`Manifest relPath escapes userDir: ${relPath}`);
  }
  return resolvedDest;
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

export function createBackup({ userDir = defaultUserDir(), out, now, platform = process.platform } = {}) {
  const { resolved: resolvedUserDir, lst: userLst } = assertSafeUserDir(userDir);
  const { iso: createdAt, tag } = formatTimestamp(now);

  let resolvedOut;
  if (out !== undefined && out !== null && out !== '') {
    assertCleanPathString(out, 'out');
    assertNoTraversalSegments(out, 'out');
    resolvedOut = resolve(out);
  } else {
    const backupsRoot = join(resolvedUserDir, 'backups');
    const backupsLst = assertNotSymlink(backupsRoot, 'backups directory');
    if (backupsLst && !backupsLst.isDirectory()) {
      throw new Error(`Expected a directory at ${backupsRoot}`);
    }
    resolvedOut = join(backupsRoot, `ab-${tag}`);
  }

  assertOutsideAppBundle(resolvedOut);
  const outRelFromUser = relative(resolvedUserDir, resolvedOut);
  if (outRelFromUser && outRelFromUser !== '..' && !outRelFromUser.startsWith('..' + sep) && !posix.isAbsolute(outRelFromUser) && !win32.isAbsolute(outRelFromUser)) {
    assertRelativeChainNoSymlinks(resolvedUserDir, outRelFromUser.split(sep).join('/'));
  }
  const outLst = assertNotSymlink(resolvedOut, 'backup output');
  if (outLst) {
    if (!outLst.isDirectory()) {
      throw new Error(`Backup output path exists and is not a directory: ${resolvedOut}`);
    }
    if (fs.readdirSync(resolvedOut).length > 0) {
      throw new Error(`Backup output directory already exists and is not empty: ${resolvedOut}`);
    }
  }

  const entries = [];
  if (userLst) {
    const dirents = fs.readdirSync(resolvedUserDir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const dirent of dirents) {
      const name = dirent.name;
      if (name === 'backups' || name === '.agent-bubbles.lock' || name.endsWith('.tmp')) continue;
      const srcPath = join(resolvedUserDir, name);
      const lst = fs.lstatSync(srcPath);
      if (lst.isSymbolicLink() || !lst.isFile()) continue;
      const data = readRegularFileNoFollow(srcPath, `userDir/${name}`);
      const sha256 = createHash('sha256').update(data).digest('hex');
      entries.push({ relPath: name, sha256, bytes: data.length, data });
    }
  }

  const manifest = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    createdAt,
    platform,
    files: entries.map(({ relPath, sha256, bytes }) => ({ relPath, sha256, bytes })),
  };
  const manifestText = JSON.stringify(manifest, null, 2) + '\n';

  fs.mkdirSync(dirname(resolvedOut), { recursive: true });
  if (!outLst) {
    const stage = fs.mkdtempSync(join(dirname(resolvedOut), '.ab-backup-stage-'));
    try {
      for (const entry of entries) {
        fs.writeFileSync(join(stage, entry.relPath), entry.data, { flag: 'wx' });
      }
      fs.writeFileSync(join(stage, 'manifest.json'), manifestText, { flag: 'wx' });
      fs.renameSync(stage, resolvedOut);
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  } else {
    const written = [];
    try {
      for (const entry of entries) {
        const dest = join(resolvedOut, entry.relPath);
        fs.writeFileSync(dest, entry.data, { flag: 'wx' });
        written.push(dest);
      }
      const manifestPath = join(resolvedOut, 'manifest.json');
      atomicWrite(manifestPath, manifestText);
      written.push(manifestPath);
    } catch (error) {
      for (const file of written) fs.rmSync(file, { force: true });
      throw error;
    }
  }

  return {
    ok: true,
    id: basename(resolvedOut),
    path: resolvedOut,
    userDir: resolvedUserDir,
    createdAt,
    platform,
    fileCount: manifest.files.length,
    files: manifest.files,
  };
}

export function listBackups({ userDir = defaultUserDir() } = {}) {
  const { resolved: resolvedUserDir, lst: userLst } = assertSafeUserDir(userDir);
  if (!userLst) return [];
  const backupsRoot = join(resolvedUserDir, 'backups');
  const rootLst = assertNotSymlink(backupsRoot, 'backups directory');
  if (!rootLst || !rootLst.isDirectory()) return [];

  const snapshots = [];
  for (const dirent of fs.readdirSync(backupsRoot, { withFileTypes: true })) {
    if (dirent.isSymbolicLink() || !dirent.isDirectory()) continue;
    const snapDir = join(backupsRoot, dirent.name);
    const snapLst = fs.lstatSync(snapDir, { throwIfNoEntry: false });
    if (!snapLst || snapLst.isSymbolicLink() || !snapLst.isDirectory()) continue;
    const manifestPath = join(snapDir, 'manifest.json');
    const manifestLst = fs.lstatSync(manifestPath, { throwIfNoEntry: false });
    if (!manifestLst || manifestLst.isSymbolicLink() || !manifestLst.isFile()) continue;
    try {
      const parsed = JSON.parse(readRegularFileNoFollow(manifestPath, 'manifest.json').toString('utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || parsed.schemaVersion !== BACKUP_SCHEMA_VERSION || typeof parsed.createdAt !== 'string' || !Array.isArray(parsed.files)) {
        continue;
      }
      snapshots.push({
        id: dirent.name,
        path: snapDir,
        createdAt: parsed.createdAt,
        fileCount: parsed.files.length,
      });
    } catch {
      continue;
    }
  }

  snapshots.sort((a, b) => {
    const ta = Date.parse(a.createdAt);
    const tb = Date.parse(b.createdAt);
    const diff = (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    return diff !== 0 ? diff : b.id.localeCompare(a.id);
  });
  return snapshots;
}

export function restoreBackup({ from, userDir = defaultUserDir(), dryRun = false, writeFileAtomic = atomicWrite } = {}) {
  assertCleanPathString(from, 'from');
  assertNoTraversalSegments(from, 'from');
  const resolvedFrom = resolve(from);
  const fromLst = assertNotSymlink(resolvedFrom, 'from');
  if (!fromLst || !fromLst.isDirectory()) {
    throw new Error(`Backup directory does not exist: ${resolvedFrom}`);
  }

  const { resolved: resolvedUserDir, lst: userLst } = assertSafeUserDir(userDir);
  const manifestPath = join(resolvedFrom, 'manifest.json');
  const manifestLst = assertNotSymlink(manifestPath, 'manifest.json');
  if (!manifestLst || !manifestLst.isFile()) {
    throw new Error(`Missing backup manifest.json in ${resolvedFrom}`);
  }

  const rawManifest = readRegularFileNoFollow(manifestPath, 'manifest.json').toString('utf8');
  if (!rawManifest.trim()) {
    throw new Error(`Corrupted or truncated backup manifest.json in ${resolvedFrom}: file is empty. Verify the backup snapshot or choose another backup.`);
  }

  let manifest;
  try {
    manifest = JSON.parse(rawManifest);
  } catch (error) {
    throw new Error(`Corrupted or truncated backup manifest.json in ${resolvedFrom}: ${error.message}. Verify the backup snapshot or choose another backup.`);
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error(`Invalid backup manifest.json in ${resolvedFrom}: expected a JSON object.`);
  }
  if (manifest.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error(`Unsupported backup manifest schemaVersion in ${resolvedFrom}: expected ${BACKUP_SCHEMA_VERSION}, got ${JSON.stringify(manifest.schemaVersion)}.`);
  }
  if (!Array.isArray(manifest.files)) {
    throw new Error(`Invalid backup manifest.json in ${resolvedFrom}: "files" must be an array.`);
  }

  const seen = new Set();
  const plan = [];
  let verifiedChecksums = 0;
  let skippedChecksums = 0;
  for (let index = 0; index < manifest.files.length; index++) {
    const entry = manifest.files[index];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Invalid manifest file entry at index ${index}: expected an object.`);
    }
    const relPath = Object.hasOwn(entry, 'relPath') ? entry.relPath : undefined;
    const hasSha256 = Object.hasOwn(entry, 'sha256') && entry.sha256 !== undefined;
    const sha256 = hasSha256 ? entry.sha256 : undefined;
    const hasBytes = Object.hasOwn(entry, 'bytes') && entry.bytes !== undefined;
    const bytes = hasBytes ? entry.bytes : undefined;

    const destPath = validateBackupRelPath(relPath, resolvedUserDir);
    if (seen.has(relPath)) {
      throw new Error(`Duplicate manifest relPath: ${relPath}`);
    }
    seen.add(relPath);

    if (hasBytes && (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0)) {
      throw new Error(`Invalid byte size in manifest for ${relPath}: expected a non-negative integer.`);
    }
    if (hasSha256 && (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256))) {
      throw new Error(`Invalid SHA-256 digest in manifest for ${relPath}: expected a 64-character hex string.`);
    }

    const srcLst = assertRelativeChainNoSymlinks(resolvedFrom, relPath);
    if (!srcLst || !srcLst.isFile()) {
      throw new Error(`Missing backup source file: ${relPath}`);
    }
    const srcPath = join(resolvedFrom, relPath);
    const data = readRegularFileNoFollow(srcPath, `backup source ${relPath}`);
    if (hasBytes && data.length !== bytes) {
      throw new Error(`Backup byte size mismatch for ${relPath}: expected ${bytes}, got ${data.length} (file may be truncated or modified).`);
    }
    const actualHash = createHash('sha256').update(data).digest('hex');
    if (hasSha256) {
      if (actualHash !== sha256.toLowerCase()) {
        throw new Error(`SHA-256 verification failed for ${relPath}: expected ${sha256.toLowerCase()}, got ${actualHash} (backup file may be tampered or corrupted).`);
      }
      verifiedChecksums++;
    } else {
      skippedChecksums++;
    }

    const destLst = userLst ? assertRelativeChainNoSymlinks(resolvedUserDir, relPath) : null;
    if (destLst && !destLst.isFile()) {
      throw new Error(`Refusing to overwrite non-regular file at ${destPath}`);
    }

    plan.push({
      relPath,
      destPath,
      data,
      sha256: actualHash,
      checksumVerified: hasSha256,
      existed: Boolean(destLst),
      priorBytes: null,
      priorMode: destLst ? destLst.mode : undefined,
    });
  }

  const checksums = {
    status: skippedChecksums === 0 ? 'verified' : (verifiedChecksums === 0 ? 'legacy-unverified' : 'partial'),
    verified: verifiedChecksums,
    unverified: skippedChecksums,
    total: plan.length,
  };

  if (dryRun) {
    return {
      ok: true,
      from: resolvedFrom,
      userDir: resolvedUserDir,
      restoredCount: plan.length,
      files: plan.map(item => item.relPath),
      dryRun: true,
      checksums,
    };
  }

  fs.mkdirSync(resolvedUserDir, { recursive: true });
  assertSafeUserDir(resolvedUserDir);
  const lock = acquireUserDirLock(resolvedUserDir);
  try {
    // Re-check destination state under lock before writing any bytes.
    for (const item of plan) {
      const destLst = assertRelativeChainNoSymlinks(resolvedUserDir, item.relPath);
      if (destLst && !destLst.isFile()) {
        throw new Error(`Refusing to overwrite non-regular file at ${item.destPath}`);
      }
      item.existed = Boolean(destLst);
      item.priorBytes = destLst ? readRegularFileNoFollow(item.destPath, `destination ${item.relPath}`) : null;
      item.priorMode = destLst ? destLst.mode : undefined;
    }

    const applied = [];
    const createdDirs = [];
    try {
      for (const item of plan) {
        assertRelativeChainNoSymlinks(resolvedUserDir, item.relPath);
        const parent = dirname(item.destPath);
        if (!fs.existsSync(parent)) {
          const missing = [];
          let cur = parent;
          while (cur !== resolvedUserDir && !fs.existsSync(cur)) {
            missing.unshift(cur);
            cur = dirname(cur);
          }
          fs.mkdirSync(parent, { recursive: true });
          createdDirs.push(...missing);
        }
        writeFileAtomic(item.destPath, item.data, item.priorMode);
        applied.push(item);
      }
    } catch (error) {
      for (const item of applied.reverse()) {
        if (item.existed) atomicWrite(item.destPath, item.priorBytes, item.priorMode);
        else fs.rmSync(item.destPath, { force: true });
      }
      for (const dir of createdDirs.reverse()) {
        try { fs.rmdirSync(dir); } catch {}
      }
      throw error;
    }

    return {
      ok: true,
      from: resolvedFrom,
      userDir: resolvedUserDir,
      restoredCount: applied.length,
      files: plan.map(item => item.relPath),
      dryRun: false,
      checksums,
    };
  } finally {
    fs.rmdirSync(lock);
  }
}

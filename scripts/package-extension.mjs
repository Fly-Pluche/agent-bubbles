import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { buildExtension, normalizeTarget } from './build-extension.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const DEFAULT_ZIP_OUT = Object.freeze({
  chromium: 'dist/agent-bubbles-extension.zip',
  firefox: 'dist/agent-bubbles-extension-firefox.zip',
});
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;
const PROTECTED_REPO_DIRS = new Set([
  'src', 'playground', 'assets', 'examples', 'scripts', 'bin', 'docs', 'tests', 'extension', '.git', '.github',
]);
const DOS_TIME = 0x0000;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
const UTF8_FLAG = 0x0800;

async function physicalPath(path) {
  try {
    return await realpath(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return join(await physicalPath(dirname(path)), basename(path));
  }
}

async function resolveZipOutputPath(out) {
  if (typeof out !== 'string' || !out.trim() || CONTROL_CHARS.test(out) || out.split(/[\\/]/).includes('..')) {
    throw new Error('Invalid extension zip output path');
  }
  if (!out.toLowerCase().endsWith('.zip')) {
    throw new Error('Extension zip output path must end with .zip');
  }
  const requested = resolve(out);
  const stat = await lstat(requested).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (stat?.isSymbolicLink()) throw new Error('Refusing to replace a symbolic link: ' + out);
  if (stat && !stat.isFile()) throw new Error('Extension zip output must be a file path: ' + out);

  const path = await physicalPath(requested);
  const repo = await realpath(root);
  const rel = relative(repo, path);
  const first = rel.split(sep)[0];
  if (
    repo === path ||
    dirname(path) === repo ||
    repo.startsWith(path.endsWith(sep) ? path : path + sep) ||
    PROTECTED_REPO_DIRS.has(first)
  ) {
    throw new Error('Refusing to write extension zip inside a repository directory');
  }
  return path;
}

export function createZipBuffer(entries) {
  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of sorted) {
    if (
      typeof entry.name !== 'string' ||
      !entry.name ||
      CONTROL_CHARS.test(entry.name) ||
      entry.name.includes('\\') ||
      entry.name.startsWith('/') ||
      entry.name.split('/').some(seg => seg === '' || seg === '.' || seg === '..')
    ) {
      throw new Error('Invalid zip entry name: ' + entry.name);
    }
    const nameBytes = Buffer.from(entry.name, 'utf8');
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const crc = crc32(raw) >>> 0;
    const deflated = deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? deflated : raw;

    const local = Buffer.allocUnsafe(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBytes, payload);

    const central = Buffer.allocUnsafe(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(UTF8_FLAG, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);

    offset += 30 + nameBytes.length + payload.length;
  }

  const cdSize = centralParts.reduce((sum, buf) => sum + buf.length, 0);
  const eocd = Buffer.allocUnsafe(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

export function verifyZipBuffer(zipBuffer, expectedFiles) {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) {
    throw new Error('ZIP verification failed: buffer is too small');
  }
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 22 - 65535);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('ZIP verification failed: missing End of Central Directory');

  const diskEntries = zipBuffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  if (diskEntries !== totalEntries || cdOffset + cdSize > eocdOffset) {
    throw new Error('ZIP verification failed: corrupt central directory bounds');
  }

  const verifiedNames = [];
  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > eocdOffset || zipBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('ZIP verification failed: invalid central directory signature');
    }
    const method = zipBuffer.readUInt16LE(cursor + 10);
    const crc = zipBuffer.readUInt32LE(cursor + 16);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localOffset = zipBuffer.readUInt32LE(cursor + 42);
    const name = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    if (localOffset + 30 > cdOffset || zipBuffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('ZIP verification failed: invalid local file header for ' + name);
    }
    const localNameLen = zipBuffer.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > cdOffset) {
      throw new Error('ZIP verification failed: compressed payload out of bounds for ' + name);
    }
    const compressed = zipBuffer.subarray(dataStart, dataEnd);
    let inflated;
    if (method === 0) inflated = compressed;
    else if (method === 8) inflated = inflateRawSync(compressed);
    else throw new Error(`ZIP verification failed: unsupported compression method ${method} for ${name}`);

    if (inflated.length !== uncompressedSize) {
      throw new Error(`ZIP verification failed: size mismatch for ${name}`);
    }
    if ((crc32(inflated) >>> 0) !== crc) {
      throw new Error(`ZIP verification failed: CRC-32 mismatch for ${name}`);
    }
    verifiedNames.push(name);
  }

  if (cursor !== cdOffset + cdSize) {
    throw new Error('ZIP verification failed: central directory length mismatch');
  }
  if (expectedFiles) {
    const expected = [...expectedFiles].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const actual = [...verifiedNames].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    if (expected.length !== actual.length || expected.some((name, idx) => name !== actual[idx])) {
      throw new Error('ZIP verification failed: archived file list does not match build output');
    }
  }
  return verifiedNames;
}

async function collectExtensionFiles(dir) {
  const dirStat = await lstat(dir);
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
    throw new Error('Extension directory must be a non-symlink directory: ' + dir);
  }
  const dirents = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = [];
  for (const dirent of dirents) {
    const full = join(dirent.parentPath, dirent.name);
    const lst = await lstat(full);
    if (lst.isSymbolicLink()) throw new Error('Refusing to package symlink inside extension directory: ' + full);
    if (!lst.isFile()) continue;
    const rel = relative(dir, full).replaceAll(sep, '/');
    files.push(rel);
  }
  files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!files.includes('manifest.json')) {
    throw new Error('Extension directory is missing manifest.json: ' + dir);
  }
  return files;
}

export async function packageExtension({ target = 'chromium', out, extensionDir } = {}) {
  const resolvedTarget = normalizeTarget(target);
  const outPath = await resolveZipOutputPath(out ?? DEFAULT_ZIP_OUT[resolvedTarget]);
  const outDir = dirname(outPath);
  await mkdir(outDir, { recursive: true });

  let work = null;
  let sourceDir;
  let files;
  try {
    if (extensionDir != null) {
      sourceDir = resolve(extensionDir);
      files = await collectExtensionFiles(sourceDir);
    } else {
      work = await mkdtemp(join(outDir, '.extension-zip-stage-'));
      sourceDir = join(work, 'ext');
      const built = await buildExtension({ target: resolvedTarget, out: sourceDir });
      files = built.files;
    }

    const entries = await Promise.all(files.map(async name => ({
      name,
      data: await readFile(join(sourceDir, name)),
    })));
    const zipBuffer = createZipBuffer(entries);
    verifyZipBuffer(zipBuffer, files);

    const tempZip = join(outDir, `.${basename(outPath)}.${randomUUID()}.tmp`);
    try {
      await writeFile(tempZip, zipBuffer, { flag: 'wx' });
      await rename(tempZip, outPath);
    } finally {
      await rm(tempZip, { force: true }).catch(() => {});
    }

    const sha256 = createHash('sha256').update(zipBuffer).digest('hex');
    return { out: outPath, target: resolvedTarget, files, bytes: zipBuffer.length, sha256 };
  } finally {
    if (work) await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

function parsePackageCliArgs(args) {
  const usage = 'Usage: node scripts/package-extension.mjs [--target chromium|firefox] [--out <file.zip>]';
  let out;
  let target;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--out') {
      if (out !== undefined || i + 1 >= args.length || args[i + 1] === '--out' || args[i + 1] === '--target') {
        throw new Error(usage);
      }
      out = args[++i];
    } else if (flag === '--target') {
      if (target !== undefined || i + 1 >= args.length || args[i + 1] === '--out' || args[i + 1] === '--target') {
        throw new Error(usage);
      }
      target = args[++i];
    } else {
      throw new Error(usage);
    }
  }
  return { ...(target !== undefined && { target }), ...(out !== undefined && { out }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const options = parsePackageCliArgs(process.argv.slice(2));
  const result = await packageExtension(options);
  console.log(`Packaged MV3 Extension (${result.target}): ${result.files.length} files (${result.bytes} bytes) -> ${result.out}`);
}

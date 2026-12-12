import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createBackup, listBackups, restoreBackup } from '../src/adapters/backup.mjs';

const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));

function tempDir(t, prefix = 'ab-backup-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

test('createBackup handles missing/empty userDir, excludes internal/temp/symlinks and writes SHA-256 manifest', t => {
  const root = tempDir(t);
  const missingUser = join(root, 'missing-user');
  const emptyOut = join(root, 'empty-out');

  const emptyResult = createBackup({ userDir: missingUser, out: emptyOut, now: '2026-12-12T10:00:00.000Z', platform: 'darwin' });
  assert.equal(emptyResult.ok, true);
  assert.equal(emptyResult.fileCount, 0);
  assert.deepEqual(emptyResult.files, []);
  assert.equal(existsSync(missingUser), false);
  const emptyManifest = JSON.parse(readFileSync(join(emptyOut, 'manifest.json'), 'utf8'));
  assert.deepEqual(emptyManifest, {
    schemaVersion: 1,
    createdAt: '2026-12-12T10:00:00.000Z',
    platform: 'darwin',
    files: [],
  });

  const userDir = join(root, 'user');
  mkdirSync(join(userDir, 'backups'), { recursive: true });
  mkdirSync(join(userDir, '.agent-bubbles.lock'));
  mkdirSync(join(userDir, 'nested-dir'));
  writeFileSync(join(userDir, 'custom.css'), '/* user css */\n');
  writeFileSync(join(userDir, 'custom.js'), '// user js\n');
  writeFileSync(join(userDir, 'agent-bubbles.recipe.json'), '{"basePreset":"winter-snow"}\n');
  writeFileSync(join(userDir, 'agent-bubbles.codex.recipe.json'), '{"basePreset":"cyber-neon"}\n');
  writeFileSync(join(userDir, 'notes.txt'), 'keep me\n');
  writeFileSync(join(userDir, 'scratch.tmp'), 'ignore tmp\n');
  writeFileSync(join(userDir, 'backups', 'old.txt'), 'ignore backups\n');
  const outsideSecret = join(root, 'outside-secret.txt');
  writeFileSync(outsideSecret, 'SECRET');
  symlinkSync(outsideSecret, join(userDir, 'leak-link.txt'));

  const snap = createBackup({ userDir, now: '2026-12-12T10:05:00.000Z', platform: 'linux' });
  assert.equal(snap.ok, true);
  assert.ok(snap.id.startsWith('ab-20261212-100500-'));
  assert.equal(snap.fileCount, 5);
  assert.deepEqual(snap.files.map(f => f.relPath), [
    'agent-bubbles.codex.recipe.json',
    'agent-bubbles.recipe.json',
    'custom.css',
    'custom.js',
    'notes.txt',
  ]);
  for (const file of snap.files) {
    const backed = readFileSync(join(snap.path, file.relPath));
    assert.equal(backed.length, file.bytes);
    assert.equal(sha256(backed), file.sha256);
  }
  assert.equal(existsSync(join(snap.path, 'leak-link.txt')), false);
  assert.equal(existsSync(join(snap.path, 'scratch.tmp')), false);
});

test('createBackup rejects symlinks, traversal, app bundles and non-empty explicit output', t => {
  const root = tempDir(t);
  const realUser = join(root, 'real-user');
  mkdirSync(realUser);
  const symUser = join(root, 'sym-user');
  symlinkSync(realUser, symUser);

  assert.throws(() => createBackup({ userDir: symUser, out: join(root, 'out1') }), /symbolic link/i);

  const symOut = join(root, 'sym-out');
  const targetDir = join(root, 'target-dir');
  mkdirSync(targetDir);
  symlinkSync(targetDir, symOut);
  assert.throws(() => createBackup({ userDir: realUser, out: symOut }), /symbolic link/i);

  assert.throws(() => createBackup({ userDir: realUser, out: '../escape' }), /traversal/i);
  assert.throws(() => createBackup({ userDir: realUser, out: join(root, 'Demo.app', 'Contents', 'backup'), platform: 'darwin' }), /application bundle/i);

  const populated = join(root, 'populated');
  mkdirSync(populated);
  writeFileSync(join(populated, 'existing.txt'), 'hi');
  assert.throws(() => createBackup({ userDir: realUser, out: populated }), /not empty/i);

  symlinkSync(targetDir, join(realUser, 'backups'));
  assert.throws(() => createBackup({ userDir: realUser }), /symbolic link/i);
});

test('listBackups returns snapshots sorted newest-first and ignores invalid entries', t => {
  const root = tempDir(t);
  const userDir = join(root, 'user');
  assert.deepEqual(listBackups({ userDir }), []);

  mkdirSync(userDir);
  writeFileSync(join(userDir, 'custom.css'), 'v1');
  const first = createBackup({ userDir, now: '2026-12-12T08:00:00.000Z' });
  writeFileSync(join(userDir, 'custom.css'), 'v2');
  const second = createBackup({ userDir, now: '2026-12-12T09:00:00.000Z' });

  // Add corrupt / non-backup folders in backups/
  mkdirSync(join(userDir, 'backups', 'broken-json'), { recursive: true });
  writeFileSync(join(userDir, 'backups', 'broken-json', 'manifest.json'), '{');
  mkdirSync(join(userDir, 'backups', 'no-manifest'), { recursive: true });

  const listed = listBackups({ userDir });
  assert.equal(listed.length, 2);
  assert.equal(listed[0].id, second.id);
  assert.equal(listed[1].id, first.id);
  assert.equal(listed[0].fileCount, 1);
});

test('restoreBackup verifies SHA-256, supports dry-run and roundtrips while preserving unrelated files', t => {
  const root = tempDir(t);
  const userDir = join(root, 'user');
  mkdirSync(userDir);
  writeFileSync(join(userDir, 'custom.css'), '/* original */\n');
  writeFileSync(join(userDir, 'agent-bubbles.recipe.json'), '{"basePreset":"imessage"}\n');

  const snap = createBackup({ userDir });

  // Mutate tracked files and add an unrelated file.
  writeFileSync(join(userDir, 'custom.css'), '/* mutated */\n');
  rmSync(join(userDir, 'agent-bubbles.recipe.json'));
  writeFileSync(join(userDir, 'unrelated.txt'), 'keep this intact\n');

  const dry = restoreBackup({ from: snap.path, userDir, dryRun: true });
  assert.equal(dry.ok, true);
  assert.equal(dry.dryRun, true);
  assert.equal(dry.restoredCount, 2);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), '/* mutated */\n');
  assert.equal(existsSync(join(userDir, 'agent-bubbles.recipe.json')), false);

  const restored = restoreBackup({ from: snap.path, userDir });
  assert.equal(restored.ok, true);
  assert.equal(restored.dryRun, false);
  assert.equal(restored.restoredCount, 2);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), '/* original */\n');
  assert.equal(readFileSync(join(userDir, 'agent-bubbles.recipe.json'), 'utf8'), '{"basePreset":"imessage"}\n');
  assert.equal(readFileSync(join(userDir, 'unrelated.txt'), 'utf8'), 'keep this intact\n');

  // Tamper check: corrupt backed-up file and verify zero writes occur.
  writeFileSync(join(userDir, 'custom.css'), '/* before tamper */\n');
  writeFileSync(join(snap.path, 'custom.css'), '/* tampered! */\n');
  assert.throws(() => restoreBackup({ from: snap.path, userDir }), /byte size mismatch|SHA-256 verification failed/i);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), '/* before tamper */\n');

  // Same length tamper -> triggers SHA-256 mismatch specifically.
  const sameLen = '/* tamper!! */\n';
  assert.equal(sameLen.length, '/* original */\n'.length);
  writeFileSync(join(snap.path, 'custom.css'), sameLen);
  assert.throws(() => restoreBackup({ from: snap.path, userDir }), /SHA-256 verification failed/i);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), '/* before tamper */\n');
});

test('restoreBackup rejects malicious manifest relPath entries (POSIX/Windows/UNC/NUL/control/traversal/duplicates)', t => {
  const root = tempDir(t);
  const userDir = join(root, 'user');
  mkdirSync(userDir);
  writeFileSync(join(userDir, 'custom.css'), 'safe');
  const snap = createBackup({ userDir });
  const content = Buffer.from('evil');
  const hash = sha256(content);

  const invalidRelPaths = [
    '',
    '/etc/passwd',
    'C:/Windows/System32/drivers/etc/hosts',
    'C:\\Users\\evil.txt',
    '//server/share/file.txt',
    '\\\\server\\share\\file.txt',
    'sub\\nested.txt',
    'custom.css\0.txt',
    'custom\n.css',
    'custom\x1f.css',
    'custom\x7f.css',
    '.',
    '..',
    './custom.css',
    '../escape.css',
    'a/../b.css',
    '.agent-bubbles.lock',
    'backups/nested.css',
  ];

  for (const relPath of invalidRelPaths) {
    const badSnap = join(root, 'bad-snap-' + Math.random().toString(36).slice(2));
    mkdirSync(badSnap);
    writeFileSync(join(badSnap, 'manifest.json'), JSON.stringify({
      schemaVersion: 1,
      createdAt: '2026-12-12T10:00:00.000Z',
      platform: 'linux',
      files: [{ relPath, sha256: hash, bytes: content.length }],
    }));
    assert.throws(() => restoreBackup({ from: badSnap, userDir }), /manifest|relative|control|backslash|invalid|reserved|escapes/i,
      `Expected rejection for relPath: ${JSON.stringify(relPath)}`);
  }

  // Duplicate relPath rejection
  const dupSnap = join(root, 'dup-snap');
  mkdirSync(dupSnap);
  writeFileSync(join(dupSnap, 'custom.css'), content);
  writeFileSync(join(dupSnap, 'manifest.json'), JSON.stringify({
    schemaVersion: 1,
    createdAt: '2026-12-12T10:00:00.000Z',
    platform: 'linux',
    files: [
      { relPath: 'custom.css', sha256: hash, bytes: content.length },
      { relPath: 'custom.css', sha256: hash, bytes: content.length },
    ],
  }));
  assert.throws(() => restoreBackup({ from: dupSnap, userDir }), /Duplicate manifest relPath/);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), 'safe');
  assert.ok(existsSync(join(snap.path, 'manifest.json')));
});

test('restoreBackup refuses destination symlinks, honors lock, and rolls back on mid-restore failure', t => {
  const root = tempDir(t);
  const userDir = join(root, 'user');
  mkdirSync(userDir);
  writeFileSync(join(userDir, 'a.css'), 'old-a');
  writeFileSync(join(userDir, 'b.js'), 'old-b');
  const snap = createBackup({ userDir });

  // Destination symlink refusal
  const outside = join(root, 'outside.txt');
  writeFileSync(outside, 'do-not-touch');
  rmSync(join(userDir, 'b.js'));
  symlinkSync(outside, join(userDir, 'b.js'));
  writeFileSync(join(userDir, 'a.css'), 'changed-a');
  assert.throws(() => restoreBackup({ from: snap.path, userDir }), /symbolic link/i);
  assert.equal(readFileSync(outside, 'utf8'), 'do-not-touch');
  assert.equal(readFileSync(join(userDir, 'a.css'), 'utf8'), 'changed-a');
  assert.ok(lstatSync(join(userDir, 'b.js')).isSymbolicLink());

  // Restore real b.js, test lock file contention
  rmSync(join(userDir, 'b.js'));
  const lockDir = join(userDir, '.agent-bubbles.lock');
  mkdirSync(lockDir);
  assert.throws(() => restoreBackup({ from: snap.path, userDir }), /locked/i);
  rmSync(lockDir, { recursive: true });

  // Mid-restore write failure rollback (using injected writer failure on 2nd file)
  writeFileSync(join(userDir, 'a.css'), 'pre-fail-a');
  let calls = 0;
  assert.throws(() => restoreBackup({
    from: snap.path,
    userDir,
    writeFileAtomic(dest, data, mode) {
      calls++;
      if (calls === 2) throw new Error('Simulated disk full');
      writeFileSync(dest, data, { mode });
    },
  }), /Simulated disk full/);
  assert.equal(readFileSync(join(userDir, 'a.css'), 'utf8'), 'pre-fail-a');
  assert.equal(existsSync(join(userDir, 'b.js')), false);
  assert.equal(existsSync(lockDir), false);

  // Also test real filesystem permission rollback when running non-root on POSIX
  if (process.platform !== 'win32' && typeof process.getuid === 'function' && process.getuid() !== 0) {
    const subSnap = join(root, 'sub-snap');
    mkdirSync(join(subSnap, 'locked'), { recursive: true });
    const aBuf = Buffer.from('new-a');
    const cBuf = Buffer.from('new-c');
    writeFileSync(join(subSnap, 'a.css'), aBuf);
    writeFileSync(join(subSnap, 'locked', 'c.txt'), cBuf);
    writeFileSync(join(subSnap, 'manifest.json'), JSON.stringify({
      schemaVersion: 1,
      createdAt: '2026-12-12T10:00:00.000Z',
      platform: process.platform,
      files: [
        { relPath: 'a.css', sha256: sha256(aBuf), bytes: aBuf.length },
        { relPath: 'locked/c.txt', sha256: sha256(cBuf), bytes: cBuf.length },
      ],
    }));
    const lockedDir = join(userDir, 'locked');
    mkdirSync(lockedDir);
    chmodSync(lockedDir, 0o555);
    t.after(() => { try { chmodSync(lockedDir, 0o755); } catch {} });
    assert.throws(() => restoreBackup({ from: subSnap, userDir }));
    assert.equal(readFileSync(join(userDir, 'a.css'), 'utf8'), 'pre-fail-a');
  }
});

test('CLI backup, restore (--from omitted & explicit) and setup (--backup) roundtrip cleanly', t => {
  const root = tempDir(t);
  const userDir = join(root, 'codex-theme', 'user');
  const coreDir = join(root, 'codex-theme', 'core');
  mkdirSync(userDir, { recursive: true });
  mkdirSync(coreDir, { recursive: true });
  writeFileSync(join(userDir, 'custom.css'), '/* initial css */\n');
  writeFileSync(join(userDir, 'custom.js'), '// initial js\n');

  const isoEnv = { ...process.env, HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: root, APPDATA: root };
  const runCli = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: isoEnv });

  // Empty restore fails clearly
  const noSnap = runCli('restore', '--user-dir', userDir);
  assert.equal(noSnap.status, 1);
  assert.match(noSnap.stderr, /No backups found/i);

  // Create first backup via CLI
  const b1 = runCli('backup', '--user-dir', userDir, '--json');
  assert.equal(b1.status, 0, b1.stderr);
  const snap1 = JSON.parse(b1.stdout);
  assert.equal(snap1.ok, true);
  assert.equal(snap1.fileCount, 2);

  // Setup --dry-run does not mutate files or create backups
  const setupDry = runCli('setup', '--target', 'antigravity', '--user-dir', userDir, '--preset', 'winter-snow', '--backup', '--dry-run', '--json');
  assert.equal(setupDry.status, 0, setupDry.stderr);
  const dryPlan = JSON.parse(setupDry.stdout);
  assert.equal(dryPlan.ok, true);
  assert.equal(dryPlan.dryRun, true);
  assert.equal(dryPlan.method, 'codex-theme');
  assert.equal(dryPlan.backupPlanned, true);
  assert.equal(listBackups({ userDir }).length, 1);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), '/* initial css */\n');

  // Setup live with --backup creates a pre-install backup and applies codex-theme
  const setupRun = runCli('setup', '--target', 'antigravity', '--user-dir', userDir, '--preset', 'winter-snow', '--backup', '--json');
  assert.equal(setupRun.status, 0, setupRun.stderr);
  const setupOut = JSON.parse(setupRun.stdout);
  assert.equal(setupOut.ok, true);
  assert.equal(setupOut.method, 'codex-theme');
  assert.ok(setupOut.backup?.id);
  assert.match(readFileSync(join(userDir, 'custom.css'), 'utf8'), /agent-bubbles:start/);

  // Modify file and dry-run restore (latest snapshot when --from omitted)
  writeFileSync(join(userDir, 'custom.css'), '/* corrupted edit */\n');
  const rDry = runCli('restore', '--user-dir', userDir, '--dry-run', '--json');
  assert.equal(rDry.status, 0, rDry.stderr);
  assert.equal(JSON.parse(rDry.stdout).dryRun, true);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), '/* corrupted edit */\n');

  // Restore latest (omitting --from)
  const rLatest = runCli('restore', '--user-dir', userDir, '--json');
  assert.equal(rLatest.status, 0, rLatest.stderr);
  const restoredLatest = JSON.parse(rLatest.stdout);
  assert.equal(restoredLatest.ok, true);
  assert.equal(restoredLatest.from, setupOut.backup.path);
  assert.equal(readFileSync(join(userDir, 'custom.css'), 'utf8'), '/* initial css */\n');

  // Restore from explicit --out backup
  const explicitOut = join(root, 'explicit-snap');
  const b2 = runCli('backup', '--user-dir', userDir, '--out', explicitOut, '--json');
  assert.equal(b2.status, 0, b2.stderr);
  writeFileSync(join(userDir, 'custom.js'), '// overwritten\n');
  const rExplicit = runCli('restore', '--from', explicitOut, '--user-dir', userDir);
  assert.equal(rExplicit.status, 0, rExplicit.stderr);
  assert.match(rExplicit.stdout, /Restored 2 file\(s\)/);
  assert.equal(readFileSync(join(userDir, 'custom.js'), 'utf8'), '// initial js\n');
});

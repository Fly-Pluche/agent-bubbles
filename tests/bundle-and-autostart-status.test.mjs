import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  AUTOSTART_IDS,
  getAutostartStatus,
  installAutostart,
  renderWindowsVbs,
} from '../src/adapters/autostart.mjs';
import { listBackups, restoreBackup } from '../src/adapters/backup.mjs';
import {
  BUNDLE_LIMITS,
  BUNDLE_SCHEMA_VERSION,
  DESKTOP_TARGETS,
  exportDesktopBundle,
  importDesktopBundle,
  verifyDesktopBundle,
} from '../src/adapters/export-bundle.mjs';

const TINY_PNG_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_WEBP_DATA_URI = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

function tempDir(t, prefix = 'ab-portability-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(v => (v === undefined ? 'null' : canonicalJson(v))).join(',') + ']';
  return '{' + Object.keys(value)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .filter(k => value[k] !== undefined)
    .map(k => JSON.stringify(k) + ':' + canonicalJson(value[k]))
    .join(',') + '}';
}

function sha256Hosts(hosts) {
  return createHash('sha256').update(canonicalJson(hosts), 'utf8').digest('hex');
}

function writeSavedRecipes(userDir, recipes) {
  mkdirSync(userDir, { recursive: true });
  for (const [target, recipe] of Object.entries(recipes)) {
    const file = target === 'antigravity'
      ? 'agent-bubbles.recipe.json'
      : `agent-bubbles.${target}.recipe.json`;
    writeFileSync(join(userDir, file), JSON.stringify(recipe, null, 2) + '\n', 'utf8');
  }
}

function readSavedRecipe(userDir, target) {
  const file = target === 'antigravity'
    ? 'agent-bubbles.recipe.json'
    : `agent-bubbles.${target}.recipe.json`;
  return JSON.parse(readFileSync(join(userDir, file), 'utf8'));
}

test('exportDesktopBundle -> verifyDesktopBundle -> importDesktopBundle full round-trip across all 3 desktop hosts', t => {
  const root = tempDir(t);
  const srcUserDir = join(root, 'machine-a', 'user');
  const destUserDir = join(root, 'machine-b', 'user');
  const bundleFile = join(root, 'exports', 'desktop-setup.ab-bundle.json');

  assert.equal(BUNDLE_SCHEMA_VERSION, 1);
  assert.deepEqual(DESKTOP_TARGETS, ['antigravity', 'codex', 'dsh']);

  writeSavedRecipes(srcUserDir, {
    antigravity: { basePreset: 'winter-snow', mode: 'dark', surface: { accent: '#5b6cff' } },
    codex: { basePreset: 'cyber-neon', mode: 'dark', typingFx: { effect: 'sparkles' } },
    dsh: { basePreset: 'sakura-breeze', mode: 'light', ornaments: { cornerCharm: 'sakura-blossom' } },
  });

  const exported = exportDesktopBundle({
    userDir: srcUserDir,
    out: bundleFile,
    platform: 'darwin',
    now: '2026-12-12T12:00:00.000Z',
  });

  assert.equal(exported.ok, true);
  assert.equal(exported.written, true);
  assert.equal(exported.out, bundleFile);
  assert.deepEqual(exported.targets, ['antigravity', 'codex', 'dsh']);
  assert.deepEqual(exported.missingTargets, []);
  assert.deepEqual(exported.omittedAssets, []);
  assert.equal(exported.bundle.schemaVersion, 1);
  assert.equal(exported.bundle.generator, 'agent-bubbles');
  assert.equal(exported.bundle.createdAt, '2026-12-12T12:00:00.000Z');
  assert.match(exported.bundle.sha256, /^[0-9a-f]{64}$/);
  assert.equal(exported.sha256, exported.bundle.sha256);

  // Verify both in-memory object and serialized JSON file.
  const rawJson = readFileSync(bundleFile, 'utf8');
  const checkObj = verifyDesktopBundle(exported.bundle);
  const checkJson = verifyDesktopBundle(rawJson);
  assert.equal(checkObj.valid, true);
  assert.equal(checkJson.valid, true);
  assert.deepEqual(checkObj.targets, ['antigravity', 'codex', 'dsh']);
  assert.equal(checkJson.sha256, exported.sha256);

  // Key-order & whitespace invariance: reversed host keys and minified JSON still verify cleanly!
  const reordered = {
    sha256: exported.bundle.sha256,
    hosts: {
      dsh: exported.bundle.hosts.dsh,
      codex: exported.bundle.hosts.codex,
      antigravity: exported.bundle.hosts.antigravity,
    },
    generator: 'agent-bubbles',
    createdAt: exported.bundle.createdAt,
    schemaVersion: 1,
  };
  const minifiedJson = JSON.stringify(reordered);
  assert.ok(minifiedJson.length > 1024, 'Expected minified 3-host bundle JSON to exceed 1024 bytes');
  assert.equal(verifyDesktopBundle(minifiedJson).valid, true);

  // Regression: single-line minified JSON > 1024 bytes (macOS PATH_MAX) imports cleanly without ENAMETOOLONG.
  const minifiedDry = importDesktopBundle(minifiedJson, {
    userDir: destUserDir,
    dryRun: true,
    platform: 'darwin',
  });
  assert.equal(minifiedDry.ok, true);
  assert.equal(minifiedDry.dryRun, true);
  assert.deepEqual(minifiedDry.targets, ['antigravity', 'codex', 'dsh']);
  assert.equal(existsSync(destUserDir), false);

  // Import from file path into a fresh machine userDir.
  const imported = importDesktopBundle(bundleFile, {
    userDir: destUserDir,
    platform: 'linux',
  });
  assert.equal(imported.ok, true);
  assert.equal(imported.dryRun, false);
  assert.equal(imported.appliedCount, 3);
  assert.deepEqual(imported.targets, ['antigravity', 'codex', 'dsh']);
  assert.ok(imported.backup?.id);
  assert.equal(imported.hosts.antigravity.action, 'create');
  assert.equal(imported.hosts.codex.action, 'create');
  assert.equal(imported.hosts.dsh.action, 'create');

  // Verify exact normalized recipes on disk for all 3 hosts.
  assert.deepEqual(readSavedRecipe(destUserDir, 'antigravity'), exported.bundle.hosts.antigravity);
  assert.deepEqual(readSavedRecipe(destUserDir, 'codex'), exported.bundle.hosts.codex);
  assert.deepEqual(readSavedRecipe(destUserDir, 'dsh'), exported.bundle.hosts.dsh);
  assert.equal(existsSync(join(destUserDir, '.agent-bubbles.lock')), false);

  // Empty/absent userDir exports an empty verified bundle without creating directories
  const emptyDir = join(root, 'absent-user');
  const emptyExport = exportDesktopBundle({ userDir: emptyDir });
  assert.equal(existsSync(emptyDir), false);
  assert.deepEqual(emptyExport.targets, []);
  assert.deepEqual(emptyExport.missingTargets, ['antigravity', 'codex', 'dsh']);
  assert.equal(verifyDesktopBundle(emptyExport.bundle).valid, true);

  // Comma-separated target export selects only requested hosts
  const filtered = exportDesktopBundle({ userDir: srcUserDir, targets: 'antigravity, dsh' });
  assert.deepEqual(filtered.targets, ['antigravity', 'dsh']);
  assert.deepEqual(Object.keys(filtered.bundle.hosts), ['antigravity', 'dsh']);
});

test('exportDesktopBundle strips inline data-URI wallpaper and avatars by default, preserves them with includeInlineAssets: true', t => {
  const root = tempDir(t);
  const userDir = join(root, 'user');
  const destDir = join(root, 'dest');

  writeSavedRecipes(userDir, {
    antigravity: {
      basePreset: 'winter-snow',
      backdrop: { ambient: 'wallpaper', wallpaper: TINY_PNG_DATA_URI },
      mascot: {
        customAvatars: {
          gemini: {
            default: TINY_PNG_DATA_URI,
            thinking: 'https://example.com/gemini-thinking.png',
          },
          claude: {
            default: TINY_WEBP_DATA_URI,
          },
        },
      },
    },
    codex: {
      basePreset: 'cyber-neon',
      mascot: {
        modelBindings: [
          {
            id: 'custom-bot',
            name: 'Custom Bot',
            avatars: {
              default: TINY_WEBP_DATA_URI,
              done: 'https://example.com/bot-done.png',
            },
          },
        ],
      },
    },
    dsh: {
      basePreset: 'imessage',
      backdrop: { ambient: 'wallpaper', wallpaper: 'https://example.com/remote-wallpaper.png' },
    },
  });

  // Default: privacy-preserving strip of inline data URIs
  const stripped = exportDesktopBundle({ userDir });
  assert.equal(stripped.includeInlineAssets, false);
  assert.equal(stripped.bundle.hosts.antigravity.backdrop.wallpaper, '');
  assert.equal(stripped.bundle.hosts.antigravity.backdrop.ambient, 'none');
  assert.deepEqual(stripped.bundle.hosts.antigravity.mascot.customAvatars, {
    gemini: { thinking: 'https://example.com/gemini-thinking.png' },
  });
  assert.deepEqual(stripped.bundle.hosts.codex.mascot.modelBindings[0].avatars, {
    done: 'https://example.com/bot-done.png',
  });
  // Non-data remote wallpaper URL stays intact
  assert.equal(stripped.bundle.hosts.dsh.backdrop.wallpaper, 'https://example.com/remote-wallpaper.png');
  assert.equal(stripped.bundle.hosts.dsh.backdrop.ambient, 'wallpaper');

  assert.deepEqual(stripped.omittedAssets, [
    { target: 'antigravity', path: 'backdrop.wallpaper', kind: 'wallpaper' },
    { target: 'antigravity', path: 'mascot.customAvatars.claude.default', kind: 'custom-avatar' },
    { target: 'antigravity', path: 'mascot.customAvatars.gemini.default', kind: 'custom-avatar' },
    { target: 'codex', path: 'mascot.modelBindings.custom-bot.avatars.default', kind: 'model-avatar' },
  ]);
  assert.equal(verifyDesktopBundle(stripped.bundle).valid, true);

  // Opt-in: includeInlineAssets: true preserves all data URIs verbatim and round-trips through import
  const full = exportDesktopBundle({ userDir, includeInlineAssets: true });
  assert.equal(full.includeInlineAssets, true);
  assert.deepEqual(full.omittedAssets, []);
  assert.equal(full.bundle.hosts.antigravity.backdrop.wallpaper, TINY_PNG_DATA_URI);
  assert.equal(full.bundle.hosts.antigravity.backdrop.ambient, 'wallpaper');
  assert.equal(full.bundle.hosts.antigravity.mascot.customAvatars.gemini.default, TINY_PNG_DATA_URI);
  assert.equal(full.bundle.hosts.antigravity.mascot.customAvatars.claude.default, TINY_WEBP_DATA_URI);
  assert.equal(full.bundle.hosts.codex.mascot.modelBindings[0].avatars.default, TINY_WEBP_DATA_URI);
  assert.notEqual(full.sha256, stripped.sha256);
  assert.equal(verifyDesktopBundle(full.bundle).valid, true);

  importDesktopBundle(full.bundle, { userDir: destDir, backup: false });
  assert.equal(readSavedRecipe(destDir, 'antigravity').backdrop.wallpaper, TINY_PNG_DATA_URI);
  assert.equal(readSavedRecipe(destDir, 'antigravity').mascot.customAvatars.claude.default, TINY_WEBP_DATA_URI);
  assert.equal(readSavedRecipe(destDir, 'codex').mascot.modelBindings[0].avatars.default, TINY_WEBP_DATA_URI);
});

test('importDesktopBundle dryRun computes diffs without mutating disk, and live import creates restorable safety backup', t => {
  const root = tempDir(t);
  const srcUserDir = join(root, 'src-user');
  const destUserDir = join(root, 'dest-user');

  writeSavedRecipes(srcUserDir, {
    antigravity: { basePreset: 'cyber-neon', mode: 'dark', surface: { accent: '#00ffd5' } },
    codex: { basePreset: 'winter-snow', mode: 'light' },
  });
  const exported = exportDesktopBundle({ userDir: srcUserDir });

  // Existing destination has different antigravity recipe, identical codex recipe, and an unrelated custom.css
  writeSavedRecipes(destUserDir, {
    antigravity: { basePreset: 'imessage', mode: 'light' },
    codex: { basePreset: 'winter-snow', mode: 'light' },
  });
  writeFileSync(join(destUserDir, 'custom.css'), '/* keep my css */\n', 'utf8');
  const beforeAntigravity = readFileSync(join(destUserDir, 'agent-bubbles.recipe.json'), 'utf8');

  // Dry-run: computes diffRecipes summary, touches zero files, creates zero backups
  const dry = importDesktopBundle(exported.bundle, {
    userDir: destUserDir,
    dryRun: true,
    backup: true,
    platform: 'darwin',
  });
  assert.equal(dry.ok, true);
  assert.equal(dry.dryRun, true);
  assert.equal(dry.appliedCount, 0);
  assert.equal(dry.plannedCount, 2);
  assert.equal(dry.backup, null);
  assert.equal(dry.backupPlanned, true);
  assert.equal(dry.hosts.antigravity.action, 'update');
  assert.equal(dry.hosts.antigravity.diff.equal, false);
  assert.ok(dry.hosts.antigravity.diff.changes.some(c => c.path === 'basePreset' && c.before === 'imessage' && c.after === 'cyber-neon'));
  assert.ok(dry.hosts.antigravity.diff.summary.includes('change'));
  assert.equal(dry.hosts.codex.action, 'unchanged');
  assert.equal(dry.hosts.codex.diff.equal, true);
  assert.equal(dry.diffs.antigravity.count, dry.hosts.antigravity.diff.count);

  // Confirm zero disk mutation during dry-run
  assert.equal(readFileSync(join(destUserDir, 'agent-bubbles.recipe.json'), 'utf8'), beforeAntigravity);
  assert.deepEqual(listBackups({ userDir: destUserDir }), []);

  // Also test dry-run against a non-existent userDir (must not create the directory)
  const absentDir = join(root, 'never-created');
  const dryAbsent = importDesktopBundle(exported.bundle, { userDir: absentDir, dryRun: true });
  assert.equal(dryAbsent.hosts.antigravity.action, 'create');
  assert.equal(existsSync(absentDir), false);

  // Live import with backup: true (default) creates pre-import safety backup and applies changes
  const applied = importDesktopBundle(exported.bundle, {
    userDir: destUserDir,
    platform: 'darwin',
  });
  assert.equal(applied.ok, true);
  assert.equal(applied.dryRun, false);
  assert.equal(applied.appliedCount, 2);
  assert.ok(applied.backup?.id);
  assert.equal(applied.backup.platform, 'darwin');
  assert.equal(listBackups({ userDir: destUserDir }).length, 1);
  assert.equal(readSavedRecipe(destUserDir, 'antigravity').basePreset, 'cyber-neon');
  assert.equal(readFileSync(join(destUserDir, 'custom.css'), 'utf8'), '/* keep my css */\n');

  // Restoring the automatic safety backup recovers the exact pre-import recipe!
  restoreBackup({ from: applied.backup.path, userDir: destUserDir });
  assert.equal(readFileSync(join(destUserDir, 'agent-bubbles.recipe.json'), 'utf8'), beforeAntigravity);

  // Target-filtered import only writes requested target and skips absent ones
  const subset = importDesktopBundle(exported.bundle, {
    userDir: destUserDir,
    targets: ['antigravity', 'dsh'],
    backup: false,
  });
  assert.deepEqual(subset.targets, ['antigravity']);
  assert.deepEqual(subset.skippedTargets, ['dsh']);
  assert.equal(subset.backup, null);
  assert.equal(readSavedRecipe(destUserDir, 'antigravity').basePreset, 'cyber-neon');
  assert.equal(existsSync(join(destUserDir, 'agent-bubbles.dsh.recipe.json')), false);
});

test('verifyDesktopBundle and importDesktopBundle fail closed on tampering, invalid recipes, prototype pollution, unknown hosts, and size/depth abuse', t => {
  const root = tempDir(t);
  const srcUserDir = join(root, 'src');
  const destUserDir = join(root, 'dest');

  writeSavedRecipes(srcUserDir, {
    antigravity: { basePreset: 'winter-snow', mode: 'dark' },
  });
  const { bundle } = exportDesktopBundle({ userDir: srcUserDir });

  // 1. Tampered recipe fails SHA-256 verification and import performs zero disk writes
  const tampered = structuredClone(bundle);
  tampered.hosts.antigravity.basePreset = 'cyber-neon';
  const tamperedCheck = verifyDesktopBundle(tampered);
  assert.equal(tamperedCheck.valid, false);
  assert.ok(tamperedCheck.errors.some(e => e.code === 'DIGEST_MISMATCH' && e.path === 'sha256'));
  assert.throws(() => importDesktopBundle(tampered, { userDir: destUserDir }), /digest mismatch/i);
  assert.equal(existsSync(destUserDir), false);

  // 2. Prototype-pollution payloads in raw JSON (at root, inside hosts, and inside recipe)
  const protoPayloads = [
    `{"schemaVersion":1,"createdAt":"2026-12-12T00:00:00.000Z","generator":"agent-bubbles","__proto__":{"polluted":true},"hosts":{},"sha256":"${sha256Hosts({})}"}`,
    `{"schemaVersion":1,"createdAt":"2026-12-12T00:00:00.000Z","generator":"agent-bubbles","hosts":{"__proto__":{"polluted":true}},"sha256":"${sha256Hosts({})}"}`,
    `{"schemaVersion":1,"createdAt":"2026-12-12T00:00:00.000Z","generator":"agent-bubbles","hosts":{"constructor":{"prototype":{"polluted":true}}},"sha256":"${sha256Hosts({})}"}`,
    `{"schemaVersion":1,"createdAt":"2026-12-12T00:00:00.000Z","generator":"agent-bubbles","hosts":{"antigravity":{"basePreset":"imessage","surface":{"__proto__":{"polluted":true}}}},"sha256":"${'a'.repeat(64)}"}`,
  ];
  for (const raw of protoPayloads) {
    const res = verifyDesktopBundle(raw);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some(e => e.code === 'FORBIDDEN_KEY'), `Expected FORBIDDEN_KEY for ${raw}`);
    assert.throws(() => importDesktopBundle(raw, { userDir: destUserDir }), /prototype-polluting/i);
  }
  assert.equal(({}).polluted, undefined);

  // 3. Unknown hosts (including 'generic' and arbitrary names) rejected even with matching SHA-256
  for (const badHost of ['generic', 'vscode', '../escape']) {
    const badHosts = { [badHost]: { basePreset: 'imessage' } };
    const badBundle = {
      schemaVersion: 1,
      createdAt: '2026-12-12T00:00:00.000Z',
      generator: 'agent-bubbles',
      hosts: badHosts,
      sha256: sha256Hosts(badHosts),
    };
    const res = verifyDesktopBundle(badBundle);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some(e => e.code === 'UNKNOWN_HOST'));
    assert.throws(() => importDesktopBundle(badBundle, { userDir: destUserDir }), /Unknown desktop host/);
  }

  // 4. Invalid schemaVersion, generator, unknown top-level key, and invalid recipe even with matching SHA-256
  assert.equal(verifyDesktopBundle({ ...bundle, schemaVersion: 2 }).valid, false);
  assert.equal(verifyDesktopBundle({ ...bundle, generator: 'evil-gen' }).valid, false);
  assert.equal(verifyDesktopBundle({ ...bundle, smuggled: true }).valid, false);
  assert.equal(verifyDesktopBundle('not-json{').valid, false);

  const xssHosts = {
    antigravity: {
      basePreset: 'imessage',
      backdrop: {
        ambient: 'wallpaper',
        wallpaper: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      },
    },
  };
  const xssBundle = {
    schemaVersion: 1,
    createdAt: '2026-12-12T00:00:00.000Z',
    generator: 'agent-bubbles',
    hosts: xssHosts,
    sha256: sha256Hosts(xssHosts),
  };
  const xssCheck = verifyDesktopBundle(xssBundle);
  assert.equal(xssCheck.valid, false);
  assert.ok(xssCheck.errors.some(e => e.code === 'UNSAFE_DATA_URL'));
  assert.throws(() => importDesktopBundle(xssBundle, { userDir: destUserDir }), /disallowed active script/i);

  // 5. Oversized bundle and excessive depth/cycles rejected cleanly
  const oversized = '{"a":"' + 'x'.repeat(BUNDLE_LIMITS.maxBundleBytes + 32) + '"}';
  const sizeCheck = verifyDesktopBundle(oversized);
  assert.equal(sizeCheck.valid, false);
  assert.ok(sizeCheck.errors.some(e => e.code === 'OVERSIZED_BUNDLE'));

  let deep = { leaf: true };
  for (let i = 0; i < 18; i++) deep = { nested: deep };
  const depthCheck = verifyDesktopBundle({
    schemaVersion: 1,
    createdAt: '2026-12-12T00:00:00.000Z',
    generator: 'agent-bubbles',
    hosts: { antigravity: deep },
    sha256: 'a'.repeat(64),
  });
  assert.equal(depthCheck.valid, false);
  assert.ok(depthCheck.errors.some(e => e.code === 'MAX_DEPTH_EXCEEDED'));

  const cyclic = { schemaVersion: 1, createdAt: '2026-12-12T00:00:00.000Z', generator: 'agent-bubbles', hosts: {}, sha256: sha256Hosts({}) };
  cyclic.hosts.antigravity = cyclic;
  assert.equal(verifyDesktopBundle(cyclic).errors.some(e => e.code === 'CIRCULAR_REFERENCE'), true);

  // 6. Invalid target arguments and invalid saved recipe on disk rejected
  assert.throws(() => exportDesktopBundle({ userDir: srcUserDir, targets: ['generic'] }), TypeError);
  assert.throws(() => importDesktopBundle(bundle, { userDir: destUserDir, targets: ['unknown'] }), TypeError);

  const corruptUserDir = join(root, 'corrupt-user');
  mkdirSync(corruptUserDir);
  writeFileSync(join(corruptUserDir, 'agent-bubbles.recipe.json'), '{"basePreset":"not-a-real-preset"}', 'utf8');
  assert.throws(() => exportDesktopBundle({ userDir: corruptUserDir }), /Invalid saved recipe for antigravity/);

  // Replacing an existing corrupt recipe via importDesktopBundle reports replace-invalid and repairs it after backup
  const dryReplace = importDesktopBundle(bundle, { userDir: corruptUserDir, dryRun: true });
  assert.equal(dryReplace.hosts.antigravity.action, 'replace-invalid');
  assert.ok(dryReplace.hosts.antigravity.previousError);
  const liveReplace = importDesktopBundle(bundle, { userDir: corruptUserDir, backup: true });
  assert.equal(liveReplace.hosts.antigravity.action, 'replace-invalid');
  assert.ok(liveReplace.backup?.id);
  assert.equal(readSavedRecipe(corruptUserDir, 'antigravity').basePreset, 'winter-snow');
});

test('exportDesktopBundle and importDesktopBundle enforce .app bundle, symlink, directory, overwrite-without-force, lock, and rollback guards', t => {
  const root = tempDir(t);
  const srcUserDir = join(root, 'src-user');
  const destUserDir = join(root, 'dest-user');

  writeSavedRecipes(srcUserDir, {
    antigravity: { basePreset: 'winter-snow' },
    codex: { basePreset: 'cyber-neon' },
  });

  // 1. Refuse writing inside .app bundles (direct and via directory symlink)
  const fakeApp = join(root, 'Antigravity.app');
  mkdirSync(join(fakeApp, 'Contents'), { recursive: true });
  assert.throws(() => exportDesktopBundle({
    userDir: srcUserDir,
    out: join(fakeApp, 'Contents', 'bundle.json'),
  }), /application bundle/i);

  const aliasToApp = join(root, 'alias-to-app');
  symlinkSync(fakeApp, aliasToApp, 'dir');
  assert.throws(() => exportDesktopBundle({
    userDir: srcUserDir,
    out: join(aliasToApp, 'bundle.json'),
  }), /application bundle/i);

  const { bundle } = exportDesktopBundle({ userDir: srcUserDir });
  assert.throws(() => importDesktopBundle(bundle, {
    userDir: join(fakeApp, 'Contents', 'user'),
  }), /application bundle/i);
  assert.throws(() => importDesktopBundle(bundle, {
    userDir: join(aliasToApp, 'user'),
  }), /application bundle/i);

  // 2. Refuse symlinks on out (even with force: true), directories on out, and existing regular files without force: true
  const outsideSecret = join(root, 'outside.json');
  writeFileSync(outsideSecret, 'DO_NOT_OVERWRITE', 'utf8');
  const outSymlink = join(root, 'bundle-link.json');
  symlinkSync(outsideSecret, outSymlink);
  assert.throws(() => exportDesktopBundle({ userDir: srcUserDir, out: outSymlink, force: true }), /symbolic link/i);
  assert.equal(readFileSync(outsideSecret, 'utf8'), 'DO_NOT_OVERWRITE');

  const outDir = join(root, 'existing-dir');
  mkdirSync(outDir);
  assert.throws(() => exportDesktopBundle({ userDir: srcUserDir, out: outDir, force: true }), /directory|non-regular/i);

  const regularOut = join(root, 'portable.json');
  exportDesktopBundle({ userDir: srcUserDir, out: regularOut });
  assert.throws(() => exportDesktopBundle({ userDir: srcUserDir, out: regularOut }), /already exists|force/i);
  const overwritten = exportDesktopBundle({ userDir: srcUserDir, out: regularOut, force: true, now: '2026-12-13T00:00:00.000Z' });
  assert.equal(overwritten.written, true);
  assert.equal(JSON.parse(readFileSync(regularOut, 'utf8')).createdAt, '2026-12-13T00:00:00.000Z');

  // 3. Refuse reading symlink bundle path and symlink saved recipe on export
  const symBundle = join(root, 'sym-bundle.json');
  symlinkSync(regularOut, symBundle);
  assert.throws(() => importDesktopBundle(symBundle, { userDir: destUserDir }), /symbolic link/i);

  const badSrcDir = join(root, 'bad-src');
  mkdirSync(badSrcDir);
  symlinkSync(outsideSecret, join(badSrcDir, 'agent-bubbles.recipe.json'));
  assert.throws(() => exportDesktopBundle({ userDir: badSrcDir }), /symbolic link/i);

  // 4. Refuse destination recipe symlink on import (without touching other hosts or target file)
  writeSavedRecipes(destUserDir, {
    antigravity: { basePreset: 'imessage' },
  });
  symlinkSync(outsideSecret, join(destUserDir, 'agent-bubbles.codex.recipe.json'));
  assert.throws(() => importDesktopBundle(bundle, { userDir: destUserDir }), /symbolic link/i);
  assert.equal(readFileSync(outsideSecret, 'utf8'), 'DO_NOT_OVERWRITE');
  assert.equal(readSavedRecipe(destUserDir, 'antigravity').basePreset, 'imessage');
  assert.ok(lstatSync(join(destUserDir, 'agent-bubbles.codex.recipe.json')).isSymbolicLink());
  rmSync(join(destUserDir, 'agent-bubbles.codex.recipe.json'));

  // 5. Honor .agent-bubbles.lock contention without creating backups
  const lockDir = join(destUserDir, '.agent-bubbles.lock');
  mkdirSync(lockDir);
  assert.throws(() => importDesktopBundle(bundle, { userDir: destUserDir }), /locked/i);
  assert.deepEqual(listBackups({ userDir: destUserDir }), []);
  rmSync(lockDir, { recursive: true });

  // 6. Mid-import write failure rolls back earlier written host recipe and releases lock
  let writeCount = 0;
  assert.throws(() => importDesktopBundle(bundle, {
    userDir: destUserDir,
    backup: false,
    writeFileAtomic(dest, data, mode) {
      writeCount += 1;
      if (writeCount === 2) throw new Error('Simulated disk full');
      writeFileSync(dest, data, { mode });
    },
  }), /Simulated disk full/);
  assert.equal(readSavedRecipe(destUserDir, 'antigravity').basePreset, 'imessage');
  assert.equal(existsSync(join(destUserDir, 'agent-bubbles.codex.recipe.json')), false);
  assert.equal(existsSync(lockDir), false);
});

for (const [platform, expectedLabel] of [
  ['darwin', AUTOSTART_IDS.macLabel],
  ['linux', AUTOSTART_IDS.linuxUnit],
  ['win32', AUTOSTART_IDS.winTaskName],
]) {
  test(`getAutostartStatus inspects ${platform} uninstalled, installed+stopped, installed+running, and missing/corrupt recipe cleanly with zero mutation`, t => {
    const dir = tempDir(t, `ab-status-${platform}-`);
    const userDir = join(dir, 'user');
    const calls = [];
    const installOpts = {
      platform,
      userDir,
      homeDir: dir,
      tmpDir: dir,
      uid: 501,
      execFileSyncImpl: () => '',
    };

    // 1. Uninstalled + missing recipe -> strictly read-only, run never called, zero files created
    const uninstalled = getAutostartStatus({
      target: 'antigravity',
      userDir,
      platform,
      homeDir: dir,
      uid: 501,
      run(cmd, args) {
        calls.push([cmd, ...args]);
        return '';
      },
    });
    assert.equal(uninstalled.target, 'antigravity');
    assert.equal(uninstalled.platform, platform);
    assert.equal(uninstalled.installed, false);
    assert.equal(uninstalled.running, false);
    assert.equal(uninstalled.recipeExists, false);
    assert.equal(uninstalled.recipeValid, false);
    assert.equal(uninstalled.healthy, false);
    assert.equal(uninstalled.label, expectedLabel);
    assert.equal(uninstalled.recipePath, join(userDir, 'agent-bubbles.recipe.json'));
    assert.match(uninstalled.summary, /not installed/i);
    assert.match(uninstalled.summary, /missing/i);
    assert.deepEqual(calls, []);
    assert.deepEqual(readdirSync(dir), []);

    // 2. Install service without starting (and write valid recipe) -> installed + stopped
    const { servicePath } = installAutostart({
      ...installOpts,
      target: 'antigravity,codex',
      basePreset: 'winter-snow',
      start: false,
    });

    const stoppedCalls = [];
    const stopped = getAutostartStatus({
      target: 'antigravity',
      userDir,
      platform,
      homeDir: dir,
      uid: 501,
      run(cmd, args) {
        stoppedCalls.push([cmd, ...args]);
        if (platform === 'darwin') throw Object.assign(new Error('Could not find service'), { status: 113 });
        if (platform === 'linux') return { status: 3, stdout: 'inactive\n' };
        if (cmd === 'schtasks') return '<Arguments>&quot;' + servicePath + '&quot;</Arguments>';
        return '';
      },
    });
    assert.equal(stopped.installed, true);
    assert.equal(stopped.running, false);
    assert.equal(stopped.servicePath, servicePath);
    assert.equal(stopped.recipeExists, true);
    assert.equal(stopped.recipeValid, true);
    assert.equal(stopped.healthy, false);
    assert.equal(stopped.label, expectedLabel);
    assert.match(stopped.summary, /installed but stopped/i);
    assert.ok(stoppedCalls.length >= 1);

    // 3. Installed + running + valid recipe -> healthy
    const runningCalls = [];
    const mockRunning = (cmd, args) => {
      runningCalls.push([cmd, ...args]);
      if (platform === 'darwin') return '  state = running\n  pid = 4242\n';
      if (platform === 'linux') return { status: 0, stdout: 'active\n' };
      if (cmd === 'schtasks') return Buffer.from('\ufeff<Arguments>&quot;' + servicePath + '&quot;</Arguments>', 'utf16le');
      if (cmd === 'powershell.exe') return 'running\r\n';
      return '';
    };
    const running = getAutostartStatus({
      target: 'codex',
      userDir,
      platform,
      homeDir: dir,
      uid: 501,
      run: mockRunning,
    });
    assert.equal(running.target, 'codex');
    assert.equal(running.installed, true);
    assert.equal(running.running, true);
    assert.equal(running.recipeExists, true);
    assert.equal(running.recipeValid, true);
    assert.equal(running.healthy, true);
    assert.equal(running.recipePath, join(userDir, 'agent-bubbles.codex.recipe.json'));
    assert.match(running.summary, /installed and running/i);
    assert.ok(runningCalls.length >= 1);

    // 4. Target not included in service -> matchesTarget: false, running: false
    const unmatched = getAutostartStatus({
      target: 'dsh',
      userDir,
      platform,
      homeDir: dir,
      uid: 501,
      run: mockRunning,
    });
    assert.equal(unmatched.installed, true);
    assert.equal(unmatched.matchesTarget, false);
    assert.equal(unmatched.running, false);
    assert.equal(unmatched.healthy, false);
    assert.match(unmatched.summary, /not dsh/i);

    // 5. Missing recipe while service is installed + running
    const agyRecipe = join(userDir, 'agent-bubbles.recipe.json');
    rmSync(agyRecipe);
    const missingRecipe = getAutostartStatus({
      target: 'antigravity',
      userDir,
      platform,
      homeDir: dir,
      uid: 501,
      run: mockRunning,
    });
    assert.equal(missingRecipe.installed, true);
    assert.equal(missingRecipe.running, true);
    assert.equal(missingRecipe.recipeExists, false);
    assert.equal(missingRecipe.recipeValid, false);
    assert.equal(missingRecipe.healthy, false);
    assert.match(missingRecipe.summary, /recipe is missing/i);

    // 6. Corrupt recipe (malformed JSON, invalid preset, and prototype-polluted JSON)
    for (const badContent of [
      '{ broken json',
      JSON.stringify({ basePreset: 'nonexistent-preset' }),
      '{"basePreset":"imessage","__proto__":{"polluted":true}}',
    ]) {
      writeFileSync(agyRecipe, badContent, 'utf8');
      const corrupt = getAutostartStatus({
        target: 'antigravity',
        userDir,
        platform,
        homeDir: dir,
        uid: 501,
        run: mockRunning,
      });
      assert.equal(corrupt.installed, true);
      assert.equal(corrupt.running, true);
      assert.equal(corrupt.recipeExists, true);
      assert.equal(corrupt.recipeValid, false);
      assert.ok(corrupt.recipeError);
      assert.equal(corrupt.healthy, false);
      assert.match(corrupt.summary, /recipe is invalid/i);
    }
    assert.equal(({}).polluted, undefined);
  });
}

test('getAutostartStatus detects Windows Startup folder artifact via appData, rejects symlink service artifacts, and validates inputs', t => {
  const dir = tempDir(t, 'ab-status-edge-');
  const userDir = join(dir, 'user');
  const appData = join(dir, 'Roaming');
  const startupDir = join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  mkdirSync(startupDir, { recursive: true });
  writeSavedRecipes(userDir, { antigravity: { basePreset: 'imessage' } });

  const startupVbs = join(startupDir, AUTOSTART_IDS.winVbsName);
  const vbs = renderWindowsVbs({
    nodeExecPath: 'C:\\Program Files\\nodejs\\node.exe',
    args: ['C:\\ab\\cli.mjs', 'watch', '--target', 'antigravity', '--user-dir', userDir],
  });
  writeFileSync(startupVbs, Buffer.from('\ufeff' + vbs, 'utf16le'));

  const status = getAutostartStatus({
    target: 'antigravity',
    userDir,
    platform: 'win32',
    homeDir: dir,
    appData,
    run(cmd) {
      if (cmd === 'schtasks') throw Object.assign(new Error('Not a scheduled task'), { status: 1 });
      if (cmd === 'powershell.exe') return 'running\r\n';
      return '';
    },
  });
  assert.equal(status.installed, true);
  assert.equal(status.running, true);
  assert.equal(status.servicePath, startupVbs);
  assert.equal(status.recipeExists, true);
  assert.equal(status.healthy, true);

  // Symlinked service artifact is refused safely without calling run
  const symHome = join(dir, 'sym-home');
  const agentsDir = join(symHome, 'Library', 'LaunchAgents');
  mkdirSync(agentsDir, { recursive: true });
  const targetPlist = join(dir, 'real.plist');
  writeFileSync(targetPlist, '<plist/>', 'utf8');
  symlinkSync(targetPlist, join(agentsDir, AUTOSTART_IDS.macLabel + '.plist'));

  let ran = false;
  const symStatus = getAutostartStatus({
    target: 'antigravity',
    userDir,
    platform: 'darwin',
    homeDir: symHome,
    run() { ran = true; return ''; },
  });
  assert.equal(symStatus.installed, false);
  assert.equal(symStatus.running, false);
  assert.match(symStatus.error, /symbolic link/i);
  assert.equal(ran, false);

  // Symlinked saved recipe is reported invalid without following the symlink
  const symRecipeDir = join(dir, 'sym-recipe-user');
  mkdirSync(symRecipeDir);
  const secretFile = join(dir, 'secret.txt');
  writeFileSync(secretFile, 'not-a-recipe', 'utf8');
  symlinkSync(secretFile, join(symRecipeDir, 'agent-bubbles.recipe.json'));
  const symRecipeStatus = getAutostartStatus({
    target: 'antigravity',
    userDir: symRecipeDir,
    platform: 'darwin',
    homeDir: dir,
    run: () => '',
  });
  assert.equal(symRecipeStatus.recipeExists, true);
  assert.equal(symRecipeStatus.recipeValid, false);
  assert.match(symRecipeStatus.recipeError, /regular saved recipe/i);

  // Input validation
  assert.throws(() => getAutostartStatus({ target: 'generic', userDir, homeDir: dir }), TypeError);
  assert.throws(() => getAutostartStatus({ target: 'antigravity', platform: 'sunos', userDir, homeDir: dir }), /Unsupported autostart platform/);
});

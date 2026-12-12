import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import * as exportBundleSubpath from 'agent-bubbles/adapters/export-bundle';
import * as autostartSubpath from 'agent-bubbles/adapters/autostart';
import * as exportBundleSrc from '../src/adapters/export-bundle.mjs';
import * as autostartSrc from '../src/adapters/autostart.mjs';
import { listBackups, restoreBackup } from '../src/adapters/backup.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));

const TINY_PNG_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const TINY_WEBP_DATA_URI = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

const EXPORT_BUNDLE_EXPORTS = [
  'BUNDLE_SCHEMA_VERSION',
  'DESKTOP_TARGETS',
  'BUNDLE_LIMITS',
  'exportDesktopBundle',
  'verifyDesktopBundle',
  'importDesktopBundle',
];

function runCli(args, { cwd = repoRoot, env = process.env } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], { cwd, env, encoding: 'utf8' });
}

function makeTempDir(t, prefix = 'ab-bundle-cli-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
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

// ---------------------------------------------------------------------------
// 1. Subpath Exports, package.json, TypeScript Types & CLI Help Parity
// ---------------------------------------------------------------------------

test('package.json, types/index.d.ts, and subpath imports expose export-bundle and getAutostartStatus cleanly', t => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./adapters/export-bundle'], './src/adapters/export-bundle.mjs');
  assert.equal(pkg.exports['./adapters/autostart'], './src/adapters/autostart.mjs');

  // Verify exact runtime export parity for agent-bubbles/adapters/export-bundle
  assert.deepEqual(Object.keys(exportBundleSubpath).sort(), [...EXPORT_BUNDLE_EXPORTS].sort());
  for (const name of EXPORT_BUNDLE_EXPORTS) {
    assert.equal(
      exportBundleSubpath[name],
      exportBundleSrc[name],
      `agent-bubbles/adapters/export-bundle.${name} must match src/adapters/export-bundle.mjs`,
    );
  }

  // Verify exact runtime export parity for agent-bubbles/adapters/autostart (including getAutostartStatus)
  assert.deepEqual(Object.keys(autostartSubpath).sort(), Object.keys(autostartSrc).sort());
  assert.equal(typeof autostartSubpath.getAutostartStatus, 'function');
  for (const name of Object.keys(autostartSrc)) {
    assert.equal(
      autostartSubpath[name],
      autostartSrc[name],
      `agent-bubbles/adapters/autostart.${name} must match src/adapters/autostart.mjs`,
    );
  }

  // Exercise both public subpaths end-to-end
  const dir = makeTempDir(t);
  const srcUserDir = join(dir, 'user');
  writeSavedRecipes(srcUserDir, { antigravity: { basePreset: 'winter-snow', mode: 'dark' } });
  const exported = exportBundleSubpath.exportDesktopBundle({ userDir: srcUserDir });
  assert.equal(exported.ok, true);
  assert.equal(exportBundleSubpath.verifyDesktopBundle(exported.json).valid, true);

  const status = autostartSubpath.getAutostartStatus({
    target: 'antigravity',
    userDir: srcUserDir,
    homeDir: dir,
    platform: 'darwin',
    run: () => '',
  });
  assert.equal(status.target, 'antigravity');
  assert.equal(status.installed, false);
  assert.equal(status.recipeExists, true);
  assert.equal(status.recipeValid, true);

  // Verify types/index.d.ts syntax, interfaces, AutostartSubpathModule, and PackageSubpathExports
  const dts = readFileSync(join(repoRoot, 'types', 'index.d.ts'), 'utf8');
  assert.doesNotThrow(() => stripTypeScriptTypes(dts));

  for (const symbol of [
    'AutostartStatusOptions',
    'AutostartStatusResult',
    'DesktopBundleLimits',
    'DesktopBundle',
    'OmittedBundleAsset',
    'ExportDesktopBundleOptions',
    'ExportDesktopBundleResult',
    'DesktopBundleIssue',
    'VerifyDesktopBundleResult',
    'ImportDesktopBundleHostReport',
    'ImportDesktopBundleOptions',
    'ImportDesktopBundleResult',
    'ExportBundleSubpathModule',
  ]) {
    assert.match(dts, new RegExp(`^export\\s+(?:interface|type)\\s+${symbol}\\b`, 'm'), `Missing TS symbol ${symbol}`);
  }
  assert.match(dts, /'\.\/adapters\/export-bundle':\s*ExportBundleSubpathModule;/);

  const autostartIface = /export\s+interface\s+AutostartSubpathModule\s*\{([\s\S]*?)\n\}/.exec(dts);
  assert.ok(autostartIface, 'Missing AutostartSubpathModule');
  assert.match(autostartIface[1], /\bgetAutostartStatus\s*\(/);

  // Verify CLI --help documents all 3 commands and their flags
  for (const helpArgs of [
    ['--help'],
    ['export-bundle', '--help'],
    ['import-bundle', '--help'],
    ['autostart-status', '--help'],
  ]) {
    const res = runCli(helpArgs);
    assert.equal(res.status, 0);
    assert.match(res.stdout, /\bexport-bundle\b/);
    assert.match(res.stdout, /--include-inline-assets/);
    assert.match(res.stdout, /\bimport-bundle\b/);
    assert.match(res.stdout, /--no-backup/);
    assert.match(res.stdout, /\bautostart-status\b/);
  }
});

// ---------------------------------------------------------------------------
// 2. Full CLI Round-Trip: export-bundle -> import-bundle --dry-run -> import-bundle
// ---------------------------------------------------------------------------

test('CLI export-bundle -> import-bundle --dry-run -> import-bundle round-trips stdout, --out, --force, --include-inline-assets, --no-backup, and --json', t => {
  const dir = makeTempDir(t);
  const srcUserDir = join(dir, 'machine-a', 'user');
  const destUserDir = join(dir, 'machine-b', 'user');
  const bundleOut = join(dir, 'exports', 'desktop.ab-bundle.json');

  writeSavedRecipes(srcUserDir, {
    antigravity: {
      basePreset: 'winter-snow',
      mode: 'dark',
      surface: { accent: '#5b6cff' },
      backdrop: { ambient: 'wallpaper', wallpaper: TINY_PNG_DATA_URI },
      mascot: {
        customAvatars: {
          gemini: {
            default: TINY_PNG_DATA_URI,
            thinking: 'https://example.com/gemini-thinking.png',
          },
        },
      },
    },
    codex: {
      basePreset: 'cyber-neon',
      mode: 'dark',
      typingFx: { effect: 'sparkles' },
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
      basePreset: 'sakura-breeze',
      mode: 'light',
      backdrop: { ambient: 'wallpaper', wallpaper: 'https://example.com/remote-wallpaper.png' },
    },
  });

  // 1. Default stdout export: pure verified bundle JSON with inline data-URI assets stripped
  const stdoutRes = runCli(['export-bundle', '--user-dir', srcUserDir], { cwd: dir });
  assert.equal(stdoutRes.status, 0, stdoutRes.stderr);
  assert.equal(stdoutRes.stderr, '');
  const stdoutBundle = JSON.parse(stdoutRes.stdout);
  assert.equal(exportBundleSubpath.verifyDesktopBundle(stdoutBundle).valid, true);
  assert.deepEqual(Object.keys(stdoutBundle.hosts), ['antigravity', 'codex', 'dsh']);
  assert.equal(stdoutBundle.hosts.antigravity.backdrop.wallpaper, '');
  assert.equal(stdoutBundle.hosts.antigravity.backdrop.ambient, 'none');
  assert.deepEqual(stdoutBundle.hosts.antigravity.mascot.customAvatars, {
    gemini: { thinking: 'https://example.com/gemini-thinking.png' },
  });
  assert.deepEqual(stdoutBundle.hosts.codex.mascot.modelBindings[0].avatars, {
    done: 'https://example.com/bot-done.png',
  });
  assert.equal(stdoutBundle.hosts.dsh.backdrop.wallpaper, 'https://example.com/remote-wallpaper.png');

  // 2. --json without --out returns structured envelope (no duplicate raw json string)
  const jsonOnlyRes = runCli(['export-bundle', '--user-dir', srcUserDir, '--json'], { cwd: dir });
  assert.equal(jsonOnlyRes.status, 0, jsonOnlyRes.stderr);
  const jsonOnly = JSON.parse(jsonOnlyRes.stdout);
  assert.equal(jsonOnly.ok, true);
  assert.equal(jsonOnly.written, false);
  assert.equal(jsonOnly.out, null);
  assert.equal('json' in jsonOnly, false);
  assert.deepEqual(jsonOnly.targets, ['antigravity', 'codex', 'dsh']);
  assert.deepEqual(jsonOnly.missingTargets, []);
  assert.equal(jsonOnly.includeInlineAssets, false);
  assert.equal(jsonOnly.omittedAssets.length, 3);
  assert.equal(jsonOnly.sha256, stdoutBundle.sha256);

  // 3. --out writes file safely and prints concise human summary
  const outRes = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', bundleOut], { cwd: dir });
  assert.equal(outRes.status, 0, outRes.stderr);
  assert.match(outRes.stdout, /Exported desktop bundle:/);
  assert.match(outRes.stdout, /Hosts exported: antigravity, codex, dsh/);
  assert.match(outRes.stdout, /Inline assets: stripped \(3 omitted\)/);
  assert.equal(existsSync(bundleOut), true);
  if (process.platform !== 'win32') {
    assert.equal(lstatSync(bundleOut).mode & 0o777, 0o600);
  }
  const strippedFileBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  assert.equal(strippedFileBundle.sha256, stdoutBundle.sha256);

  // 4. Re-exporting to existing --out without --force fails cleanly (plain & --json)
  const noForcePlain = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', bundleOut], { cwd: dir });
  assert.equal(noForcePlain.status, 1);
  assert.match(noForcePlain.stderr, /already exists|force/i);

  const noForceJson = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', bundleOut, '--json'], { cwd: dir });
  assert.equal(noForceJson.status, 1);
  const noForcePayload = JSON.parse(noForceJson.stdout);
  assert.equal(noForcePayload.ok, false);
  assert.match(noForcePayload.error, /already exists|force/i);

  // 5. --force + --include-inline-assets + --json overwrites and preserves all data URIs
  const fullRes = runCli([
    'export-bundle',
    '--user-dir', srcUserDir,
    '--include-inline-assets',
    '--out', bundleOut,
    '--force',
    '--json',
  ], { cwd: dir });
  assert.equal(fullRes.status, 0, fullRes.stderr);
  const fullPayload = JSON.parse(fullRes.stdout);
  assert.equal(fullPayload.ok, true);
  assert.equal(fullPayload.written, true);
  assert.equal(fullPayload.out, bundleOut);
  assert.equal(fullPayload.includeInlineAssets, true);
  assert.deepEqual(fullPayload.omittedAssets, []);
  assert.notEqual(fullPayload.sha256, strippedFileBundle.sha256);
  assert.equal(fullPayload.bundle.hosts.antigravity.backdrop.wallpaper, TINY_PNG_DATA_URI);
  assert.equal(fullPayload.bundle.hosts.antigravity.mascot.customAvatars.gemini.default, TINY_PNG_DATA_URI);
  assert.equal(fullPayload.bundle.hosts.codex.mascot.modelBindings[0].avatars.default, TINY_WEBP_DATA_URI);

  // 6. import-bundle --dry-run on non-existent destUserDir shows planned diffs without creating dir or backups
  const dryAbsentText = runCli(['import-bundle', bundleOut, '--user-dir', destUserDir, '--dry-run'], { cwd: dir });
  assert.equal(dryAbsentText.status, 0, dryAbsentText.stderr);
  assert.match(dryAbsentText.stdout, /Dry-run desktop bundle import/);
  assert.match(dryAbsentText.stdout, /antigravity \(Antigravity\): create/);
  assert.match(dryAbsentText.stdout, /codex \(Codex Desktop\): create/);
  assert.match(dryAbsentText.stdout, /dsh \(DSH Harness Desktop\): create/);
  assert.match(dryAbsentText.stdout, /Backup: planned/);
  assert.equal(existsSync(destUserDir), false, '--dry-run must never create absent userDir');

  // Seed destUserDir with existing recipes (1 differing, 1 identical, 1 corrupt) + unrelated custom.css
  writeSavedRecipes(destUserDir, {
    antigravity: { basePreset: 'imessage', mode: 'light' },
    dsh: {
      basePreset: 'sakura-breeze',
      mode: 'light',
      backdrop: { ambient: 'wallpaper', wallpaper: 'https://example.com/remote-wallpaper.png' },
    },
  });
  writeFileSync(join(destUserDir, 'agent-bubbles.codex.recipe.json'), '{"basePreset":"broken-preset"}\n', 'utf8');
  writeFileSync(join(destUserDir, 'custom.css'), '/* preserve custom css */\n', 'utf8');
  const beforeAntigravity = readFileSync(join(destUserDir, 'agent-bubbles.recipe.json'), 'utf8');

  // 7. import-bundle --dry-run --json reports update / replace-invalid / unchanged without mutating disk
  const dryJsonRes = runCli(['import-bundle', bundleOut, '--user-dir', destUserDir, '--dry-run', '--json'], { cwd: dir });
  assert.equal(dryJsonRes.status, 0, dryJsonRes.stderr);
  const dryPayload = JSON.parse(dryJsonRes.stdout);
  assert.equal(dryPayload.ok, true);
  assert.equal(dryPayload.dryRun, true);
  assert.equal(dryPayload.appliedCount, 0);
  assert.equal(dryPayload.plannedCount, 3);
  assert.equal(dryPayload.backup, null);
  assert.equal(dryPayload.backupPlanned, true);
  assert.equal(dryPayload.hosts.antigravity.action, 'update');
  assert.equal(dryPayload.hosts.codex.action, 'replace-invalid');
  assert.ok(dryPayload.hosts.codex.previousError);
  assert.equal(dryPayload.hosts.dsh.action, 'unchanged');
  assert.equal(readFileSync(join(destUserDir, 'agent-bubbles.recipe.json'), 'utf8'), beforeAntigravity);
  assert.deepEqual(listBackups({ userDir: destUserDir }), []);

  // Also check human-readable --dry-run includes per-host diff lines
  const dryTextRes = runCli(['import-bundle', bundleOut, '--user-dir', destUserDir, '--dry-run'], { cwd: dir });
  assert.equal(dryTextRes.status, 0, dryTextRes.stderr);
  assert.match(dryTextRes.stdout, /basePreset: "imessage" -> "winter-snow"/);
  assert.match(dryTextRes.stdout, /codex \(Codex Desktop\): replace-invalid/);
  assert.match(dryTextRes.stdout, /previous recipe invalid:/);

  // 8. Live import-bundle (default backup: true) creates automatic pre-import safety backup and writes all 3 hosts
  const liveRes = runCli(['import-bundle', bundleOut, '--user-dir', destUserDir, '--json'], { cwd: dir });
  assert.equal(liveRes.status, 0, liveRes.stderr);
  const livePayload = JSON.parse(liveRes.stdout);
  assert.equal(livePayload.ok, true);
  assert.equal(livePayload.dryRun, false);
  assert.equal(livePayload.appliedCount, 3);
  assert.ok(livePayload.backup?.id);
  assert.ok(existsSync(livePayload.backup.path));
  assert.equal(listBackups({ userDir: destUserDir }).length, 1);
  assert.equal(readSavedRecipe(destUserDir, 'antigravity').basePreset, 'winter-snow');
  assert.equal(readSavedRecipe(destUserDir, 'antigravity').backdrop.wallpaper, TINY_PNG_DATA_URI);
  assert.equal(readSavedRecipe(destUserDir, 'codex').basePreset, 'cyber-neon');
  assert.equal(readSavedRecipe(destUserDir, 'codex').mascot.modelBindings[0].avatars.default, TINY_WEBP_DATA_URI);
  assert.equal(readFileSync(join(destUserDir, 'custom.css'), 'utf8'), '/* preserve custom css */\n');

  // Verify the automatic safety backup can restore exact pre-import state!
  restoreBackup({ from: livePayload.backup.path, userDir: destUserDir });
  assert.equal(readFileSync(join(destUserDir, 'agent-bubbles.recipe.json'), 'utf8'), beforeAntigravity);

  // 9. Target-filtered export + --no-backup live import (plain text) leaves other hosts untouched and creates 0 backups
  const subsetBundlePath = join(dir, 'subset.json');
  const subsetExport = runCli([
    'export-bundle',
    '--user-dir', srcUserDir,
    '--target', 'antigravity,dsh',
    '--out', subsetBundlePath,
    '--json',
  ], { cwd: dir });
  assert.equal(subsetExport.status, 0, subsetExport.stderr);
  assert.deepEqual(JSON.parse(subsetExport.stdout).targets, ['antigravity', 'dsh']);

  const freshUserDir = join(dir, 'fresh-no-backup');
  const noBackupRes = runCli([
    'import-bundle',
    'subset.json',
    '--user-dir', freshUserDir,
    '--target', 'antigravity,codex',
    '--no-backup',
  ], { cwd: dir });
  assert.equal(noBackupRes.status, 0, noBackupRes.stderr);
  assert.match(noBackupRes.stdout, /Imported desktop bundle/);
  assert.match(noBackupRes.stdout, /Backup: skipped \(--no-backup\)/);
  assert.match(noBackupRes.stdout, /Skipped \(not in bundle\): codex/);
  assert.equal(readSavedRecipe(freshUserDir, 'antigravity').basePreset, 'winter-snow');
  assert.equal(existsSync(join(freshUserDir, 'agent-bubbles.codex.recipe.json')), false);
  assert.equal(existsSync(join(freshUserDir, 'agent-bubbles.dsh.recipe.json')), false);
  assert.deepEqual(listBackups({ userDir: freshUserDir }), []);

  // 10. Absent userDir exports an empty verified bundle without creating directories
  const absentSrc = join(dir, 'never-created-src');
  const emptyRes = runCli(['export-bundle', '--user-dir', absentSrc, '--json'], { cwd: dir });
  assert.equal(emptyRes.status, 0, emptyRes.stderr);
  const emptyPayload = JSON.parse(emptyRes.stdout);
  assert.equal(emptyPayload.ok, true);
  assert.deepEqual(emptyPayload.targets, []);
  assert.deepEqual(emptyPayload.missingTargets, ['antigravity', 'codex', 'dsh']);
  assert.equal(existsSync(absentSrc), false);
});

// ---------------------------------------------------------------------------
// 3. Adversarial Tamper, Oversized, Missing, Symlink & .app Bundle Guards
// ---------------------------------------------------------------------------

test('CLI export-bundle and import-bundle enforce tamper, oversized, missing, symlink, .app, and input validation guards', t => {
  const dir = makeTempDir(t);
  const srcUserDir = join(dir, 'src-user');
  const destUserDir = join(dir, 'dest-user');

  writeSavedRecipes(srcUserDir, {
    antigravity: { basePreset: 'winter-snow', mode: 'dark' },
    codex: { basePreset: 'cyber-neon', mode: 'dark' },
  });

  const validBundleFile = join(dir, 'valid-bundle.json');
  const expRes = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', validBundleFile], { cwd: dir });
  assert.equal(expRes.status, 0, expRes.stderr);
  const validBundle = JSON.parse(readFileSync(validBundleFile, 'utf8'));

  // 1. Missing / extra / empty positional args on import-bundle
  for (const badArgs of [
    ['import-bundle'],
    ['import-bundle', '   '],
    ['import-bundle', validBundleFile, validBundleFile],
  ]) {
    const res = runCli(badArgs, { cwd: dir });
    assert.equal(res.status, 1, `Expected exit 1 for ${badArgs.join(' ')}`);
    assert.match(res.stderr, /Usage: agent-bubbles import-bundle/);
  }

  // 2. Tampered bundle rejected (plain & --json) with zero disk writes
  const tamperedFile = join(dir, 'tampered.json');
  const tampered = structuredClone(validBundle);
  tampered.hosts.antigravity.basePreset = 'imessage';
  writeFileSync(tamperedFile, JSON.stringify(tampered, null, 2));

  const tamperPlain = runCli(['import-bundle', tamperedFile, '--user-dir', destUserDir], { cwd: dir });
  assert.equal(tamperPlain.status, 1);
  assert.match(tamperPlain.stderr, /digest mismatch/i);
  assert.equal(existsSync(destUserDir), false);

  const tamperJson = runCli(['import-bundle', tamperedFile, '--user-dir', destUserDir, '--json'], { cwd: dir });
  assert.equal(tamperJson.status, 1);
  const tamperPayload = JSON.parse(tamperJson.stdout);
  assert.equal(tamperPayload.ok, false);
  assert.ok(tamperPayload.errors.some(e => e.code === 'DIGEST_MISMATCH' && e.path === 'sha256'));
  assert.equal(existsSync(destUserDir), false);

  // 3. Prototype pollution & XSS SVG data URI rejected even with valid SHA-256
  const protoFile = join(dir, 'proto.json');
  writeFileSync(
    protoFile,
    `{"schemaVersion":1,"createdAt":"2026-12-12T00:00:00.000Z","generator":"agent-bubbles","hosts":{"__proto__":{"polluted":true}},"sha256":"${sha256Hosts({})}"}`,
  );
  const protoRes = runCli(['import-bundle', protoFile, '--user-dir', destUserDir, '--json'], { cwd: dir });
  assert.equal(protoRes.status, 1);
  const protoPayload = JSON.parse(protoRes.stdout);
  assert.equal(protoPayload.ok, false);
  assert.ok(protoPayload.errors.some(e => e.code === 'FORBIDDEN_KEY'));

  const xssHosts = {
    antigravity: {
      basePreset: 'imessage',
      backdrop: {
        ambient: 'wallpaper',
        wallpaper: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      },
    },
  };
  const xssFile = join(dir, 'xss.json');
  writeFileSync(xssFile, JSON.stringify({
    schemaVersion: 1,
    createdAt: '2026-12-12T00:00:00.000Z',
    generator: 'agent-bubbles',
    hosts: xssHosts,
    sha256: sha256Hosts(xssHosts),
  }));
  const xssRes = runCli(['import-bundle', xssFile, '--user-dir', destUserDir, '--json'], { cwd: dir });
  assert.equal(xssRes.status, 1);
  assert.ok(JSON.parse(xssRes.stdout).errors.some(e => e.code === 'UNSAFE_DATA_URL'));

  // 4. Missing file (including brace-prefixed name), directory input, and oversized (> 2 MiB) file rejected
  for (const missingPath of [join(dir, 'absent.json'), '{missing}.json']) {
    const res = runCli(['import-bundle', missingPath, '--user-dir', destUserDir, '--json'], { cwd: dir });
    assert.equal(res.status, 1);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.ok, false);
    assert.match(payload.error, /does not exist/i);
  }

  const dirInputRes = runCli(['import-bundle', dir, '--user-dir', destUserDir], { cwd: dir });
  assert.equal(dirInputRes.status, 1);
  assert.match(dirInputRes.stderr, /regular bundle file/i);

  const oversizedFile = join(dir, 'oversized.json');
  writeFileSync(oversizedFile, 'x'.repeat(exportBundleSubpath.BUNDLE_LIMITS.maxBundleBytes + 64));
  const oversizedRes = runCli(['import-bundle', oversizedFile, '--user-dir', destUserDir, '--json'], { cwd: dir });
  assert.equal(oversizedRes.status, 1);
  const oversizedPayload = JSON.parse(oversizedRes.stdout);
  assert.equal(oversizedPayload.ok, false);
  assert.match(oversizedPayload.error, /exceeds maximum limit/i);

  // 5. Symlink guards: live & dangling symlinks on --out, import <file>, --user-dir, and destination recipe
  const secretFile = join(dir, 'secret.txt');
  writeFileSync(secretFile, 'DO_NOT_OVERWRITE', 'utf8');

  const liveOutSym = join(dir, 'live-out.json');
  symlinkSync(secretFile, liveOutSym);
  const liveOutRes = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', liveOutSym, '--force'], { cwd: dir });
  assert.equal(liveOutRes.status, 1);
  assert.match(liveOutRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(secretFile, 'utf8'), 'DO_NOT_OVERWRITE');

  const danglingTarget = join(dir, 'dangling-target.json');
  const danglingOutSym = join(dir, 'dangling-out.json');
  symlinkSync(danglingTarget, danglingOutSym);
  const danglingOutRes = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', danglingOutSym, '--force'], { cwd: dir });
  assert.equal(danglingOutRes.status, 1);
  assert.match(danglingOutRes.stderr, /symbolic link/i);
  assert.equal(existsSync(danglingTarget), false);

  const symBundle = join(dir, 'sym-bundle.json');
  symlinkSync(validBundleFile, symBundle);
  const symBundleRes = runCli(['import-bundle', symBundle, '--user-dir', destUserDir], { cwd: dir });
  assert.equal(symBundleRes.status, 1);
  assert.match(symBundleRes.stderr, /symbolic link/i);

  const danglingBundle = join(dir, 'dangling-bundle.json');
  symlinkSync(join(dir, 'nope.json'), danglingBundle);
  const danglingBundleRes = runCli(['import-bundle', danglingBundle, '--user-dir', destUserDir], { cwd: dir });
  assert.equal(danglingBundleRes.status, 1);
  assert.match(danglingBundleRes.stderr, /symbolic link/i);

  const symUserDir = join(dir, 'sym-user-dir');
  symlinkSync(srcUserDir, symUserDir, 'dir');
  assert.equal(runCli(['export-bundle', '--user-dir', symUserDir], { cwd: dir }).status, 1);
  assert.equal(runCli(['import-bundle', validBundleFile, '--user-dir', symUserDir], { cwd: dir }).status, 1);

  // Destination recipe symlink refused without mutating target
  mkdirSync(destUserDir, { recursive: true });
  symlinkSync(secretFile, join(destUserDir, 'agent-bubbles.codex.recipe.json'));
  const destSymRes = runCli(['import-bundle', validBundleFile, '--user-dir', destUserDir], { cwd: dir });
  assert.equal(destSymRes.status, 1);
  assert.match(destSymRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(secretFile, 'utf8'), 'DO_NOT_OVERWRITE');

  // 6. .app bundle refusal (direct & via symlinked parent dir) on both export-bundle and import-bundle
  const fakeApp = join(dir, 'FakeHost.app');
  mkdirSync(join(fakeApp, 'Contents'), { recursive: true });
  const appAlias = join(dir, 'alias-to-app');
  symlinkSync(fakeApp, appAlias, 'dir');

  for (const appOut of [
    join(fakeApp, 'Contents', 'Resources', 'bundle.json'),
    join(appAlias, 'sub', 'bundle.json'),
  ]) {
    const res = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', appOut, '--force'], { cwd: dir });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /application bundle/i);
    assert.equal(existsSync(appOut), false);
  }

  for (const appUserDir of [
    join(fakeApp, 'Contents', 'user'),
    join(appAlias, 'user'),
  ]) {
    const res = runCli(['import-bundle', validBundleFile, '--user-dir', appUserDir], { cwd: dir });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /application bundle/i);
    assert.equal(existsSync(appUserDir), false);
  }

  // 7. Directory on --out and invalid --target values refused cleanly
  const outDirRes = runCli(['export-bundle', '--user-dir', srcUserDir, '--out', dir, '--force'], { cwd: dir });
  assert.equal(outDirRes.status, 1);
  assert.match(outDirRes.stderr, /directory|non-regular/i);

  for (const badTarget of ['generic', 'unknown', '__proto__', '']) {
    assert.equal(runCli(['export-bundle', '--user-dir', srcUserDir, '--target', badTarget], { cwd: dir }).status, 1);
    assert.equal(runCli(['import-bundle', validBundleFile, '--user-dir', join(dir, 'u2'), '--target', badTarget], { cwd: dir }).status, 1);
  }
});

// ---------------------------------------------------------------------------
// 4. Read-Only `autostart-status` CLI Inspection (--json & text)
// ---------------------------------------------------------------------------

test('CLI autostart-status inspects uninstalled, installed, mismatched, corrupt-recipe, and symlink states read-only with exit 0', t => {
  const dir = makeTempDir(t, 'ab-autostart-cli-');
  const fakeHome = join(dir, 'home');
  mkdirSync(fakeHome);
  const absentUserDir = join(dir, 'never-created-user');
  const env = { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome };

  // 1. Uninstalled + absent userDir -> exits 0, zero files/dirs created
  const uninstalledJson = runCli(['autostart-status', '--user-dir', absentUserDir, '--json'], { cwd: dir, env });
  assert.equal(uninstalledJson.status, 0, uninstalledJson.stderr);
  const st0 = JSON.parse(uninstalledJson.stdout);
  assert.equal(st0.target, 'antigravity');
  assert.equal(st0.platform, process.platform);
  assert.equal(st0.installed, false);
  assert.equal(st0.running, false);
  assert.equal(st0.recipeExists, false);
  assert.equal(st0.recipeValid, false);
  assert.equal(st0.healthy, false);
  assert.equal(st0.recipePath, join(absentUserDir, 'agent-bubbles.recipe.json'));
  assert.match(st0.summary, /not installed/i);
  assert.equal(existsSync(absentUserDir), false, 'autostart-status must never create userDir');
  assert.deepEqual(readdirSync(fakeHome), [], 'autostart-status must never create files in HOME');

  const uninstalledText = runCli(['autostart-status', '--user-dir', absentUserDir], { cwd: dir, env });
  assert.equal(uninstalledText.status, 0, uninstalledText.stderr);
  assert.match(uninstalledText.stdout, /Autostart \(antigravity · /);
  assert.match(uninstalledText.stdout, /not installed/);
  assert.match(uninstalledText.stdout, /Summary:/);
  assert.match(uninstalledText.stdout, /Recipe:\s+missing/);

  // 2. Install service without starting (hermetic fakeHome) and inspect across targets
  const userDir = join(dir, 'user');
  const installed = autostartSubpath.installAutostart({
    platform: process.platform,
    homeDir: fakeHome,
    tmpDir: dir,
    userDir,
    target: 'antigravity,codex',
    basePreset: 'winter-snow',
    start: false,
    execFileSyncImpl: () => '',
  });
  assert.equal(installed.ok, true);

  const codexJson = runCli(['autostart-status', '--target', 'codex', '--user-dir', userDir, '--json'], { cwd: dir, env });
  assert.equal(codexJson.status, 0, codexJson.stderr);
  const stCodex = JSON.parse(codexJson.stdout);
  assert.equal(stCodex.target, 'codex');
  assert.equal(stCodex.installed, true);
  assert.equal(stCodex.servicePath, installed.servicePath);
  assert.equal(stCodex.recipeExists, true);
  assert.equal(stCodex.recipeValid, true);
  assert.equal(stCodex.matchesTarget, true);
  assert.equal(stCodex.matchesUserDir, true);
  assert.deepEqual(stCodex.targets, ['antigravity', 'codex']);

  // 3. Target not covered by installed service (dsh) reports matchesTarget: false cleanly with exit 0
  const dshText = runCli(['autostart-status', '--target', 'dsh', '--user-dir', userDir], { cwd: dir, env });
  assert.equal(dshText.status, 0, dshText.stderr);
  assert.match(dshText.stdout, /not dsh/i);
  assert.match(dshText.stdout, /does not include dsh/i);

  const dshJson = runCli(['autostart-status', '--target', 'dsh', '--user-dir', userDir, '--json'], { cwd: dir, env });
  assert.equal(dshJson.status, 0, dshJson.stderr);
  assert.equal(JSON.parse(dshJson.stdout).matchesTarget, false);

  // 4. Mismatched --user-dir reports matchesUserDir: false cleanly with exit 0
  const otherUserDir = join(dir, 'other-user');
  const mismatchText = runCli(['autostart-status', '--target', 'antigravity', '--user-dir', otherUserDir], { cwd: dir, env });
  assert.equal(mismatchText.status, 0, mismatchText.stderr);
  assert.match(mismatchText.stdout, /different user directory/i);
  assert.match(mismatchText.stdout, /UserDir: mismatch/i);

  // 5. Corrupt saved recipe reports recipeValid: false with error detail and exit 0
  writeFileSync(join(userDir, 'agent-bubbles.recipe.json'), '{ broken json', 'utf8');
  const corruptJson = runCli(['autostart-status', '--target', 'antigravity', '--user-dir', userDir, '--json'], { cwd: dir, env });
  assert.equal(corruptJson.status, 0, corruptJson.stderr);
  const stCorrupt = JSON.parse(corruptJson.stdout);
  assert.equal(stCorrupt.recipeExists, true);
  assert.equal(stCorrupt.recipeValid, false);
  assert.ok(stCorrupt.recipeError);
  assert.equal(stCorrupt.healthy, false);

  // 6. Symlinked service artifact reports error safely with exit 0
  const symHome = join(dir, 'sym-home');
  const symUserDir = join(dir, 'sym-user');
  mkdirSync(symHome);
  mkdirSync(symUserDir);
  const { servicePath: symServicePath } = autostartSubpath.getAutostartPaths({
    platform: process.platform,
    homeDir: symHome,
    userDir: symUserDir,
  });
  mkdirSync(resolve(symServicePath, '..'), { recursive: true });
  const realService = join(dir, 'real-service.txt');
  writeFileSync(realService, 'dummy', 'utf8');
  symlinkSync(realService, symServicePath);
  const symEnv = { ...process.env, HOME: symHome, USERPROFILE: symHome };
  const symRes = runCli(['autostart-status', '--user-dir', symUserDir, '--json'], { cwd: dir, env: symEnv });
  assert.equal(symRes.status, 0, symRes.stderr);
  const stSym = JSON.parse(symRes.stdout);
  assert.equal(stSym.installed, false);
  assert.match(stSym.error, /symbolic link/i);
  const symText = runCli(['autostart-status', '--user-dir', symUserDir], { cwd: dir, env: symEnv });
  assert.equal(symText.status, 0, symText.stderr);
  assert.match(symText.stdout, /^✖ Autostart/);
  assert.match(symText.stdout, /symbolic link/i);

  // 7. Invalid --target and empty --user-dir fail cleanly with exit 1
  assert.equal(runCli(['autostart-status', '--target', 'generic'], { cwd: dir, env }).status, 1);
  assert.equal(runCli(['autostart-status', '--target', 'not-a-host'], { cwd: dir, env }).status, 1);
  assert.equal(runCli(['autostart-status', '--user-dir', '   '], { cwd: dir, env }).status, 1);
});

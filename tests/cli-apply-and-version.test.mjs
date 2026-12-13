import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { encodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { assertOutsideAppBundle } from '../src/adapters/atomic-write.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';

const cliPath = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));

function runCli(args, { cwd = repoRoot } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function makeTempDir(t, prefix = 'ab-apply-cli-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function assertPathInsideDir(filePath, parentDir, message) {
  const rel = relative(resolve(parentDir), resolve(filePath)).replaceAll('\\', '/');
  assert.ok(
    Boolean(rel) && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel),
    message ?? `Path escaped dir: ${filePath} (expected inside ${parentDir})`,
  );
}

// ---------------------------------------------------------------------------
// 1. `--version` / `-v` & Help / Info Wiring
// ---------------------------------------------------------------------------

test('--version and -v print exact package.json version and exit 0 while keeping info unchanged', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));

  for (const flag of ['--version', '-v']) {
    const res = runCli([flag]);
    assert.equal(res.status, 0, `${flag} failed: ${res.stderr}`);
    assert.equal(res.stdout, `${pkg.version}\n`);
    assert.equal(res.stderr, '');
  }

  // Help flag takes precedence
  const verHelp = runCli(['--version', '--help']);
  assert.equal(verHelp.status, 0);
  assert.match(verHelp.stdout, /\bapply\b/);
  assert.match(verHelp.stdout, /-v, --version/);

  // `info --json` remains intact and lists `apply` in commands
  const infoRes = runCli(['info', '--json']);
  assert.equal(infoRes.status, 0, infoRes.stderr);
  const info = JSON.parse(infoRes.stdout);
  assert.equal(info.version, pkg.version);
  assert.ok(Array.isArray(info.commands) && info.commands.includes('apply'));
});

// ---------------------------------------------------------------------------
// 2. All 30 Catalog Theme Slugs (`--dry-run --json`) + Built-in Presets
// ---------------------------------------------------------------------------

test('apply resolves all 30 catalog theme slugs in --dry-run --json with strict-valid recipes & WCAG AA+ without mutating disk', t => {
  assert.equal(THEME_PAGES.length, 30, 'Expected 30 themes in THEME_PAGES catalog');
  const dir = makeTempDir(t);
  const untouchedDir = join(dir, 'never-created-user-dir');

  for (const page of THEME_PAGES) {
    const res = runCli(['apply', page.slug, '--dry-run', '--user-dir', untouchedDir, '--json']);
    assert.equal(res.status, 0, `apply ${page.slug} failed: ${res.stderr}\n${res.stdout}`);
    const payload = JSON.parse(res.stdout);

    assert.equal(payload.ok, true);
    assert.equal(payload.dryRun, true);
    assert.equal(payload.slug, page.slug);
    assert.equal(payload.id, page.id);
    assert.equal(payload.theme, page.title);
    assert.equal(payload.target, 'antigravity');
    assert.deepEqual(payload.targets, ['antigravity']);
    assert.equal(payload.userDir, untouchedDir);
    assert.equal(payload.backup, null);
    assert.equal(payload.backupPlanned, true);
    assert.ok(Array.isArray(payload.actions) && payload.actions.length >= 2);
    assert.ok(payload.actions.every(action => action.status === 'planned'));

    // Strict schema validation on resolved recipe
    const validation = validateRecipe(payload.recipe, { strict: true });
    assert.equal(validation.valid, true, `${page.slug} invalid recipe: ${JSON.stringify(validation.errors)}`);
    assert.deepEqual(validation.errors, []);
    assert.deepEqual(validation.warnings, []);

    // WCAG 2.1 AA+ verification
    assert.equal(payload.contrast.ok, true, `${page.slug} contrast failed`);
    assert.ok(['AA', 'AAA'].includes(payload.contrast.grade), `${page.slug} grade=${payload.contrast.grade}`);
    assert.ok(payload.contrast.minRatio >= 4.5, `${page.slug} minRatio=${payload.contrast.minRatio}`);
  }

  // Alias full recipe IDs also resolve cleanly
  for (const [fullId, aliasSlug] of [
    ['obsidian-starlight-cyber', 'starlight'],
    ['night-sakura-velvet', 'sakura'],
    ['arctic-frost-whale', 'frost'],
    ['minimal-focus-composer', 'focus'],
  ]) {
    const res = runCli(['apply', fullId, '--dry-run', '--user-dir', untouchedDir, '--json']);
    assert.equal(res.status, 0, res.stderr);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.id, fullId);
    assert.equal(payload.slug, aliasSlug);
  }

  assert.equal(existsSync(untouchedDir), false, '--dry-run must never create userDir or mutate files');
});

test('apply resolves built-in preset with --mode light and --typing-fx aurora-ribbon overrides', t => {
  const dir = makeTempDir(t);
  const dryDir = join(dir, 'preset-dry');

  const res = runCli([
    'apply', 'qq-chibi',
    '--mode', 'light',
    '--typing-fx', 'aurora-ribbon',
    '--dry-run',
    '--user-dir', dryDir,
    '--json',
  ]);
  assert.equal(res.status, 0, res.stderr);
  const payload = JSON.parse(res.stdout);

  assert.equal(payload.ok, true);
  assert.equal(payload.dryRun, true);
  assert.equal(payload.source, 'preset');
  assert.equal(payload.id, 'qq-chibi');
  assert.equal(payload.slug, 'qq-chibi');
  assert.equal(payload.mode, 'light');
  assert.equal(payload.typingFx, 'aurora-ribbon');
  assert.equal(payload.recipe.basePreset, 'qq-chibi');
  assert.equal(payload.recipe.mode, 'light');
  assert.equal(payload.recipe.typingFx.effect, 'aurora-ribbon');
  assert.equal(validateRecipe(payload.recipe, { strict: true }).valid, true);
  assert.equal(payload.contrast.ok, true);
  assert.deepEqual(payload.contrast.modes, ['light']);
  assert.equal(existsSync(dryDir), false);

  // Human-readable --dry-run summary
  const humanRes = runCli(['apply', 'qq-chibi', '--mode', 'light', '--typing-fx', 'aurora-ribbon', '--dry-run', '--user-dir', dryDir]);
  assert.equal(humanRes.status, 0, humanRes.stderr);
  assert.match(humanRes.stdout, /Dry-run apply: QQ Chibi \(qq-chibi\)/);
  assert.match(humanRes.stdout, /Mode: light · Typing FX: aurora-ribbon/);
  assert.match(humanRes.stdout, /Contrast: WCAG AA/);
  assert.match(humanRes.stdout, /Planned actions:/);
  assert.match(humanRes.stdout, /agent-bubbles launch --target antigravity/);
  assert.equal(existsSync(dryDir), false);
});

// ---------------------------------------------------------------------------
// 3. Isolated Apply + Backup + Saved Recipe + Multi-Target + Restore
// ---------------------------------------------------------------------------

test('apply catppuccin-mocha --mode dark --user-dir <tmpDir> creates isolated backup, saved recipe, and host integration with zero outside writes', t => {
  const sandbox = makeTempDir(t);
  const userDir = join(sandbox, 'isolated-user');

  const res = runCli([
    'apply', 'catppuccin-mocha',
    '--mode', 'dark',
    '--user-dir', userDir,
    '--json',
  ]);
  assert.equal(res.status, 0, res.stderr);
  const payload = JSON.parse(res.stdout);

  assert.equal(payload.ok, true);
  assert.equal(payload.dryRun, false);
  assert.equal(payload.theme, 'Catppuccin Mocha');
  assert.equal(payload.slug, 'catppuccin-mocha');
  assert.equal(payload.source, 'catalog');
  assert.equal(payload.mode, 'dark');
  assert.equal(payload.target, 'antigravity');
  assert.equal(payload.userDir, userDir);
  assert.equal(payload.contrast.ok, true);
  assert.ok(['AA', 'AAA'].includes(payload.contrast.grade));

  // Verify backup created inside userDir
  assert.ok(payload.backup && typeof payload.backup.path === 'string');
  assert.ok(existsSync(payload.backup.path), 'Backup directory should exist');
  assertPathInsideDir(payload.backup.path, userDir, 'Backup must stay inside isolated userDir');
  assert.ok(existsSync(join(payload.backup.path, 'manifest.json')));

  // Verify saved recipe and Antigravity integration files inside userDir
  const savedRecipePath = join(userDir, 'agent-bubbles.recipe.json');
  const customCssPath = join(userDir, 'custom.css');
  const customJsPath = join(userDir, 'custom.js');
  assert.equal(payload.savedRecipes.antigravity, savedRecipePath);
  assert.ok(existsSync(savedRecipePath));
  assert.ok(existsSync(customCssPath));
  assert.ok(existsSync(customJsPath));

  const savedRecipe = JSON.parse(readFileSync(savedRecipePath, 'utf8'));
  assert.deepEqual(savedRecipe, payload.recipe);
  assert.equal(savedRecipe.mode, 'dark');
  assert.equal(validateRecipe(savedRecipe, { strict: true }).valid, true);
  assert.match(readFileSync(customCssPath, 'utf8'), />>> agent-bubbles:start >>>/);
  assert.match(readFileSync(customJsPath, 'utf8'), />>> agent-bubbles:start >>>/);

  // Zero writes outside userDir inside sandbox
  assert.deepEqual(readdirSync(sandbox), ['isolated-user']);

  // Second apply snapshots existing 3 files into backup and can be restored cleanly
  const secondRes = runCli([
    'apply', 'tokyo-night-storm',
    '--mode', 'light',
    '--typing-fx', 'aurora-ribbon',
    '--user-dir', userDir,
    '--json',
  ]);
  assert.equal(secondRes.status, 0, secondRes.stderr);
  const secondPayload = JSON.parse(secondRes.stdout);
  assert.equal(secondPayload.backup.fileCount, 3);
  assert.equal(JSON.parse(readFileSync(savedRecipePath, 'utf8')).mode, 'light');
  assert.equal(JSON.parse(readFileSync(savedRecipePath, 'utf8')).typingFx.effect, 'aurora-ribbon');

  const restoreRes = runCli(['restore', '--user-dir', userDir, '--json']);
  assert.equal(restoreRes.status, 0, restoreRes.stderr);
  assert.deepEqual(JSON.parse(readFileSync(savedRecipePath, 'utf8')), savedRecipe);

  // Human-readable non-dry-run output includes applied theme, contrast grade, backup path, and next hint
  const humanUserDir = join(sandbox, 'human-user');
  const humanApply = runCli(['apply', 'nord-aurora', '--mode', 'dark', '--user-dir', humanUserDir]);
  assert.equal(humanApply.status, 0, humanApply.stderr);
  assert.match(humanApply.stdout, /Applied theme: Nord Aurora \(nord-aurora\)/);
  assert.match(humanApply.stdout, /Contrast: WCAG AA/);
  assert.match(humanApply.stdout, /Backup created:/);
  assert.match(humanApply.stdout, /agent-bubbles launch --target antigravity/);
});

test('apply supports --target all, --target codex, --target dsh, and --no-backup', t => {
  const dir = makeTempDir(t);

  // --target all --no-backup writes all 3 host recipes + Antigravity integration with no backups directory
  const allDir = join(dir, 'all-hosts');
  const allRes = runCli([
    'apply', 'dracula-prism',
    '--target', 'all',
    '--mode', 'dark',
    '--no-backup',
    '--user-dir', allDir,
    '--json',
  ]);
  assert.equal(allRes.status, 0, allRes.stderr);
  const allPayload = JSON.parse(allRes.stdout);
  assert.equal(allPayload.ok, true);
  assert.equal(allPayload.target, 'all');
  assert.deepEqual(allPayload.targets, ['antigravity', 'codex', 'dsh']);
  assert.equal(allPayload.backup, null);
  assert.equal(allPayload.backupPlanned, false);
  assert.equal(existsSync(join(allDir, 'backups')), false);
  assert.ok(existsSync(join(allDir, 'agent-bubbles.recipe.json')));
  assert.ok(existsSync(join(allDir, 'agent-bubbles.codex.recipe.json')));
  assert.ok(existsSync(join(allDir, 'agent-bubbles.dsh.recipe.json')));
  assert.ok(existsSync(join(allDir, 'custom.css')));
  assert.ok(existsSync(join(allDir, 'custom.js')));

  // --target codex writes only codex recipe (+ backup) without Antigravity integration files
  const codexDir = join(dir, 'codex-only');
  const codexRes = runCli([
    'apply', 'one-dark-pro',
    '--target', 'codex',
    '--user-dir', codexDir,
    '--json',
  ]);
  assert.equal(codexRes.status, 0, codexRes.stderr);
  const codexPayload = JSON.parse(codexRes.stdout);
  assert.equal(codexPayload.target, 'codex');
  assert.deepEqual(codexPayload.targets, ['codex']);
  assert.ok(existsSync(join(codexDir, 'agent-bubbles.codex.recipe.json')));
  assert.ok(existsSync(codexPayload.backup.path));
  assert.equal(existsSync(join(codexDir, 'agent-bubbles.recipe.json')), false);
  assert.equal(existsSync(join(codexDir, 'custom.css')), false);
  assert.equal(existsSync(join(codexDir, 'custom.js')), false);
});

// ---------------------------------------------------------------------------
// 4. Local Recipe JSON File & `#r=v1.…` / `v1.…` Share Tokens
// ---------------------------------------------------------------------------

test('apply resolves local recipe JSON files and #r=v1... / v1... share tokens with strict validation', async t => {
  const dir = makeTempDir(t);

  // 1. Local custom recipe JSON file
  const localRecipePath = join(dir, 'my-night-studio.json');
  writeFileSync(localRecipePath, JSON.stringify({
    schemaVersion: 2,
    meta: {
      id: 'my-night-studio',
      name: 'My Night Studio',
    },
    basePreset: 'cyber-neon',
    mode: 'dark',
    typingFx: { effect: 'neon-pulse' },
  }, null, 2));

  const fileUserDir = join(dir, 'file-user');
  const fileRes = runCli([
    'apply', localRecipePath,
    '--typing-fx', 'aurora-ribbon',
    '--user-dir', fileUserDir,
    '--json',
  ]);
  assert.equal(fileRes.status, 0, fileRes.stderr);
  const filePayload = JSON.parse(fileRes.stdout);
  assert.equal(filePayload.ok, true);
  assert.equal(filePayload.source, 'file');
  assert.equal(filePayload.id, 'my-night-studio');
  assert.equal(filePayload.theme, 'My Night Studio');
  assert.equal(filePayload.mode, 'dark');
  assert.equal(filePayload.typingFx, 'aurora-ribbon');
  assert.equal(filePayload.recipe.typingFx.effect, 'aurora-ribbon');
  assert.equal(JSON.parse(readFileSync(join(fileUserDir, 'agent-bubbles.recipe.json'), 'utf8')).typingFx.effect, 'aurora-ribbon');

  // 2. `#r=v1...` and bare `v1...` share tokens
  const encoded = await encodeShareRecipe({
    basePreset: 'sakura-breeze',
    mode: 'light',
    typingFx: { effect: 'sakura-burst' },
  });

  for (const tokenInput of [encoded.hash, encoded.token]) {
    const shareDryDir = join(dir, 'share-dry');
    const shareRes = runCli([
      'apply', tokenInput,
      '--mode', 'dark',
      '--typing-fx', 'aurora-ribbon',
      '--dry-run',
      '--user-dir', shareDryDir,
      '--json',
    ]);
    assert.equal(shareRes.status, 0, `Share token apply failed: ${shareRes.stderr}`);
    const sharePayload = JSON.parse(shareRes.stdout);
    assert.equal(sharePayload.ok, true);
    assert.equal(sharePayload.source, 'share-token');
    assert.equal(sharePayload.recipe.basePreset, 'sakura-breeze');
    assert.equal(sharePayload.recipe.mode, 'dark');
    assert.equal(sharePayload.recipe.typingFx.effect, 'aurora-ribbon');
    assert.equal(validateRecipe(sharePayload.recipe, { strict: true }).valid, true);
    assert.equal(existsSync(shareDryDir), false);
  }
});

// ---------------------------------------------------------------------------
// 5. Error Handling & Security Guardrails
// ---------------------------------------------------------------------------

test('apply fails cleanly (exit 1) on unknown slug, bad flags, missing arg, malformed recipes, and unsafe paths', t => {
  const dir = makeTempDir(t);

  // Missing theme arg (human + JSON)
  const missingHuman = runCli(['apply']);
  assert.equal(missingHuman.status, 1);
  assert.match(missingHuman.stderr, /Usage: agent-bubbles apply/);

  const missingJson = runCli(['apply', '--json']);
  assert.equal(missingJson.status, 1);
  assert.equal(JSON.parse(missingJson.stdout).ok, false);
  assert.equal(JSON.parse(missingJson.stdout).code, 'MISSING_THEME');

  // Extra positional args
  const extraPos = runCli(['apply', 'qq-chibi', 'imessage']);
  assert.equal(extraPos.status, 1);
  assert.match(extraPos.stderr, /Usage: agent-bubbles apply/);

  // Unknown slug with suggestions
  const unknownRes = runCli(['apply', 'catpuccin-mocha', '--dry-run', '--json']);
  assert.equal(unknownRes.status, 1);
  const unknownPayload = JSON.parse(unknownRes.stdout);
  assert.equal(unknownPayload.ok, false);
  assert.equal(unknownPayload.code, 'UNKNOWN_THEME');
  assert.ok(unknownPayload.suggestions.includes('catppuccin-mocha'));

  // Invalid --mode
  for (const badMode of ['sepia', 'DARK', 'both']) {
    const res = runCli(['apply', 'qq-chibi', '--mode', badMode, '--dry-run']);
    assert.equal(res.status, 1, `Expected exit 1 for --mode ${badMode}`);
    assert.match(res.stderr, /Invalid --mode/i);
  }

  // Invalid --typing-fx
  const badFx = runCli(['apply', 'qq-chibi', '--typing-fx', 'laser-beams', '--dry-run']);
  assert.equal(badFx.status, 1);
  assert.match(badFx.stderr, /Invalid --typing-fx/i);

  // Invalid --target & conflicting --port + --target all
  for (const badTarget of ['generic', 'vscode', 'all,codex']) {
    const res = runCli(['apply', 'qq-chibi', '--target', badTarget, '--dry-run']);
    assert.equal(res.status, 1, `Expected exit 1 for --target ${badTarget}`);
    assert.match(res.stderr, /Invalid --target/i);
  }
  assert.equal(runCli(['apply', 'qq-chibi', '--port', '0', '--dry-run']).status, 1);
  assert.equal(runCli(['apply', 'qq-chibi', '--target', 'all', '--port', '9223', '--dry-run']).status, 1);

  // Control characters / ANSI injection rejected cleanly
  const ansiRes = runCli(['apply', 'qq-chibi\x1b[31m', '--dry-run']);
  assert.equal(ansiRes.status, 1);
  assert.equal(ansiRes.stderr.includes('\x1b'), false);

  // Malformed share tokens
  for (const badToken of ['#r=v1.not-valid!!', 'v1.corrupt', '#r=v2.abc']) {
    const res = runCli(['apply', badToken, '--dry-run']);
    assert.equal(res.status, 1, `Expected exit 1 for share token "${badToken}"`);
    assert.match(res.stderr, /Invalid share token/i);
  }

  // Malformed / non-strict / oversized local recipe JSON
  const badJsonFile = join(dir, 'broken.json');
  writeFileSync(badJsonFile, '{ broken');
  assert.equal(runCli(['apply', badJsonFile, '--dry-run']).status, 1);

  const nonStrictFile = join(dir, 'non-strict.json');
  writeFileSync(nonStrictFile, JSON.stringify({ basePreset: 'imessage', extraUnknownKey: true }));
  const nonStrictRes = runCli(['apply', nonStrictFile, '--dry-run', '--json']);
  assert.equal(nonStrictRes.status, 1);
  assert.equal(JSON.parse(nonStrictRes.stdout).code, 'INVALID_RECIPE');

  const protoFile = join(dir, 'proto.json');
  writeFileSync(protoFile, '{"__proto__":{"polluted":true},"basePreset":"imessage"}');
  assert.equal(runCli(['apply', protoFile, '--dry-run']).status, 1);

  const oversizedFile = join(dir, 'huge.json');
  writeFileSync(oversizedFile, '{"basePreset":"imessage","pad":"' + 'x'.repeat(600 * 1024) + '"}');
  const oversizedRes = runCli(['apply', oversizedFile, '--dry-run', '--json']);
  assert.equal(oversizedRes.status, 1);
  assert.equal(JSON.parse(oversizedRes.stdout).code, 'INPUT_TOO_LARGE');

  // Directory passed as recipe path
  assert.equal(runCli(['apply', dir, '--dry-run']).status, 1);

  // Unsafe --user-dir: .app bundle (POSIX & Windows style) and symlinks
  const appUserDir = join(dir, 'FakeApp.app', 'Contents', 'user');
  const appRes = runCli(['apply', 'qq-chibi', '--user-dir', appUserDir]);
  assert.equal(appRes.status, 1);
  assert.match(appRes.stderr, /application bundle/i);
  assert.equal(existsSync(appUserDir), false);

  const winAppRes = runCli(['apply', 'qq-chibi', '--dry-run', '--user-dir', 'C:\\Apps\\FakeApp.app\\user']);
  assert.equal(winAppRes.status, 1);
  assert.match(winAppRes.stderr, /application bundle/i);

  const realDir = join(dir, 'real-user');
  mkdirSync(realDir, { recursive: true });
  const symDir = join(dir, 'sym-user');
  symlinkSync(realDir, symDir);
  const symDirRes = runCli(['apply', 'qq-chibi', '--user-dir', symDir]);
  assert.equal(symDirRes.status, 1);
  assert.match(symDirRes.stderr, /symbolic link/i);
  assert.deepEqual(readdirSync(realDir), []);

  // Symlinked saved recipe file inside userDir is refused before any write
  const poisonedDir = join(dir, 'poisoned-user');
  mkdirSync(poisonedDir, { recursive: true });
  const innocentFile = join(dir, 'innocent.json');
  writeFileSync(innocentFile, '{"safe":true}\n');
  symlinkSync(innocentFile, join(poisonedDir, 'agent-bubbles.recipe.json'));
  const poisonedRes = runCli(['apply', 'qq-chibi', '--user-dir', poisonedDir]);
  assert.equal(poisonedRes.status, 1);
  assert.match(poisonedRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(innocentFile, 'utf8'), '{"safe":true}\n');
  assert.equal(existsSync(join(poisonedDir, 'backups')), false);
});

// ---------------------------------------------------------------------------
// 6. Cross-Platform `.app` Bundle Refusal (`src/adapters/atomic-write.mjs`)
// ---------------------------------------------------------------------------

test('assertOutsideAppBundle rejects both POSIX and Windows .app bundle paths while allowing benign paths', t => {
  const dir = makeTempDir(t);

  // Reject POSIX `.app` bundle paths (case-insensitive, with or without trailing subpath)
  for (const badPath of [
    '/tmp/Foo.app/x',
    '/tmp/Foo.app',
    '/Applications/Antigravity.app/Contents/Resources/theme.json',
    join(dir, 'MyApp.APP', 'theme.json'),
  ]) {
    assert.throws(
      () => assertOutsideAppBundle(badPath),
      /Refusing to write inside an application bundle/i,
      `Expected POSIX .app refusal for ${badPath}`,
    );
  }

  // Reject Windows `.app` bundle paths (backslash separator and end-of-path)
  for (const badWinPath of [
    'C:\\Apps\\Foo.app\\x',
    'C:\\Apps\\Foo.app',
    'D:\\Program Files\\Antigravity.APP\\Contents\\theme.json',
    'C:\\Apps\\Foo.app\\nested\\deep\\custom.css',
  ]) {
    assert.throws(
      () => assertOutsideAppBundle(badWinPath),
      /Refusing to write inside an application bundle/i,
      `Expected Windows .app refusal for ${badWinPath}`,
    );
  }

  // Allow benign paths that merely contain "app" or ".appconfig"
  for (const safePath of [
    join(dir, 'my-app-settings', 'theme.json'),
    join(dir, 'foo.appconfig', 'theme.json'),
    'C:\\Apps\\foo.appconfig\\theme.json',
    'C:\\Users\\Ada\\agent-bubbles\\recipe.json',
  ]) {
    assert.doesNotThrow(
      () => assertOutsideAppBundle(safePath),
      `Expected benign path to be allowed: ${safePath}`,
    );
  }
});

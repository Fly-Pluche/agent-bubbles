import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { exportNativeTheme } from 'agent-bubbles/native-theme';

test('export-native writes only portable colors and respects CLI recipe overrides', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ab-palette-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const file = fileURLToPath(new URL('../examples/recipes/night-sakura-velvet.json', import.meta.url));
  const recipe = JSON.parse(readFileSync(file));
  const args = [cli, 'export-native', '--recipe', file];
  const run = (...opts) => execFileSync(process.execPath, [...args, ...opts], { cwd: dir, encoding: 'utf8' });
  assert.equal(run().trimEnd(), exportNativeTheme(recipe).text);
  const out = join(dir, 'theme colors.json');
  assert.equal(run('--target', 'opencode', '--mode', 'light', '--out', out).trimEnd(), out);
  assert.equal(readFileSync(out, 'utf8'), exportNativeTheme(recipe, { target: 'opencode', mode: 'light' }).text);
  const failed = spawnSync(process.execPath, [...args, '--target', 'dsh'], { cwd: dir, encoding: 'utf8' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /codex or opencode/i);
});

const ALL_NATIVE_FORMATS = [
  'codex',
  'opencode',
  'vscode',
  'zed',
  'css-vars',
  'tailwind',
  'base16',
  'ghostty',
  'alacritty',
  'wezterm',
  'kitty',
  'warp',
];

test('export-native supports all 12 ecosystem formats via stdout, --format, --json, and safe --out writes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ab-native-12-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const recipeFile = fileURLToPath(new URL('../examples/recipes/tokyo-night-storm.json', import.meta.url));
  const recipe = JSON.parse(readFileSync(recipeFile, 'utf8'));

  assert.deepEqual([...exportNativeTheme.formats], ALL_NATIVE_FORMATS);

  for (const format of ALL_NATIVE_FORMATS) {
    const expected = exportNativeTheme(recipe, { format, mode: 'dark' });
    const res = spawnSync(process.execPath, [
      cli, 'export-native', '--format', format, '--mode', 'dark', '--recipe', recipeFile, '--json',
    ], { cwd: dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `${format}: ${res.stderr}`);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.format, format);
    assert.equal(payload.mode, 'dark');
    assert.equal(payload.filename, expected.filename);
    assert.equal(payload.mime, expected.mime);
    assert.equal(payload.text, expected.text);
    assert.deepEqual(payload.colors, expected.colors);

    if (['base16', 'ghostty', 'alacritty', 'wezterm', 'kitty', 'warp'].includes(format)) {
      const stdoutRes = spawnSync(process.execPath, [
        cli, 'export-native', '--format', format, '--mode', 'dark', '--recipe', recipeFile,
      ], { cwd: dir, encoding: 'utf8' });
      assert.equal(stdoutRes.status, 0, `${format} stdout: ${stdoutRes.stderr}`);
      assert.equal(stdoutRes.stdout, expected.text);

      const outPath = join(dir, 'nested', format, expected.filename);
      const outRes = spawnSync(process.execPath, [
        cli, 'export-native', '--target', format, '--mode', 'dark', '--recipe', recipeFile, '--out', outPath,
      ], { cwd: dir, encoding: 'utf8' });
      assert.equal(outRes.status, 0, `${format} --out: ${outRes.stderr}`);
      assert.equal(outRes.stdout.trim(), outPath);
      assert.equal(readFileSync(outPath, 'utf8'), expected.text);
    }
  }

  // Safe write refusal for .app bundles and symlinks (including all terminal targets)
  for (const [format, rel] of [
    ['vscode', 'theme.json'],
    ['base16', 'scheme.base16.yaml'],
    ['ghostty', 'theme.ghostty'],
    ['alacritty', 'theme.alacritty.toml'],
    ['wezterm', 'theme.wezterm.toml'],
    ['kitty', 'theme.kitty.conf'],
    ['warp', 'theme.warp.yaml'],
  ]) {
    const bundleOut = join(dir, 'Sample.app', 'Contents', rel);
    const bundleRes = spawnSync(process.execPath, [
      cli, 'export-native', '--format', format, '--preset', 'cyber-neon', '--out', bundleOut,
    ], { cwd: dir, encoding: 'utf8' });
    assert.equal(bundleRes.status, 1, `${format} should refuse .app write`);
    assert.match(bundleRes.stderr, /application bundle/i);
    assert.equal(existsSync(bundleOut), false);
  }

  for (const [format, ext] of [
    ['tailwind', 'css'],
    ['base16', 'yaml'],
    ['ghostty', 'ghostty'],
    ['alacritty', 'toml'],
    ['wezterm', 'wezterm.toml'],
    ['kitty', 'kitty.conf'],
    ['warp', 'warp.yaml'],
  ]) {
    const real = join(dir, `real-${format}.${ext}`);
    const link = join(dir, `link-${format}.${ext}`);
    writeFileSync(real, '# keep\n');
    symlinkSync(real, link);
    const symRes = spawnSync(process.execPath, [
      cli, 'export-native', '--format', format, '--preset', 'cyber-neon', '--out', link,
    ], { cwd: dir, encoding: 'utf8' });
    assert.equal(symRes.status, 1, `${format} should refuse symlink write`);
    assert.match(symRes.stderr, /symbolic link/i);
    assert.equal(readFileSync(real, 'utf8'), '# keep\n');
  }
});

test('export-native supports wezterm, kitty, and warp with --json, --mode light, and custom recipe files', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ab-native-wkw-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const customRecipePath = join(dir, 'custom-aurora.json');
  const customRecipe = {
    schemaVersion: 2,
    meta: {
      id: 'custom-aurora',
      name: 'Custom Aurora',
    },
    basePreset: 'winter-snow',
    mode: 'dark',
    surface: {
      palette: 'frost',
      colorSource: 'custom',
      accent: '#2c6bd8',
    },
  };
  writeFileSync(customRecipePath, JSON.stringify(customRecipe, null, 2));

  // WezTerm (light mode + custom recipe + --json)
  const wezRes = spawnSync(process.execPath, [
    cli, 'export-native', '--format', 'wezterm', '--mode', 'light', '--recipe', customRecipePath, '--json',
  ], { cwd: dir, encoding: 'utf8' });
  assert.equal(wezRes.status, 0, wezRes.stderr);
  const wezPayload = JSON.parse(wezRes.stdout);
  const wezExpected = exportNativeTheme(customRecipe, { format: 'wezterm', mode: 'light' });
  assert.equal(wezPayload.format, 'wezterm');
  assert.equal(wezPayload.mode, 'light');
  assert.equal(wezPayload.filename, 'agent-bubbles-custom-aurora-light.wezterm.toml');
  assert.equal(wezPayload.mime, 'application/toml; charset=utf-8');
  assert.equal(wezPayload.text, wezExpected.text);
  assert.match(wezPayload.text, /^\[colors\]$/m);
  assert.match(wezPayload.text, /^ansi = \[$/m);
  assert.match(wezPayload.text, /^brights = \[$/m);
  assert.match(wezPayload.text, /^\[metadata\]$/m);
  assert.match(wezPayload.text, /name = "Agent Bubbles — Custom Aurora Light"/);

  // Kitty (light mode + custom recipe + --json)
  const kittyRes = spawnSync(process.execPath, [
    cli, 'export-native', '--format', 'kitty', '--mode', 'light', '--recipe', customRecipePath, '--json',
  ], { cwd: dir, encoding: 'utf8' });
  assert.equal(kittyRes.status, 0, kittyRes.stderr);
  const kittyPayload = JSON.parse(kittyRes.stdout);
  const kittyExpected = exportNativeTheme(customRecipe, { format: 'kitty', mode: 'light' });
  assert.equal(kittyPayload.format, 'kitty');
  assert.equal(kittyPayload.mode, 'light');
  assert.equal(kittyPayload.filename, 'agent-bubbles-custom-aurora-light.kitty.conf');
  assert.equal(kittyPayload.mime, 'text/plain; charset=utf-8');
  assert.equal(kittyPayload.text, kittyExpected.text);
  assert.match(kittyPayload.text, /^foreground #[0-9a-f]{6}$/m);
  assert.match(kittyPayload.text, /^background #[0-9a-f]{6}$/m);
  assert.match(kittyPayload.text, /^active_tab_background #[0-9a-f]{6}$/m);
  assert.match(kittyPayload.text, /^color0 #[0-9a-f]{6}$/m);
  assert.match(kittyPayload.text, /^color15 #[0-9a-f]{6}$/m);

  // Warp (light mode + custom recipe + --json + positional recipe file)
  const warpRes = spawnSync(process.execPath, [
    cli, 'export-native', customRecipePath, '--format', 'warp', '--mode', 'light', '--json',
  ], { cwd: dir, encoding: 'utf8' });
  assert.equal(warpRes.status, 0, warpRes.stderr);
  const warpPayload = JSON.parse(warpRes.stdout);
  const warpExpected = exportNativeTheme(customRecipe, { format: 'warp', mode: 'light' });
  assert.equal(warpPayload.format, 'warp');
  assert.equal(warpPayload.mode, 'light');
  assert.equal(warpPayload.filename, 'agent-bubbles-custom-aurora-light.warp.yaml');
  assert.equal(warpPayload.mime, 'application/yaml; charset=utf-8');
  assert.equal(warpPayload.text, warpExpected.text);
  assert.match(warpPayload.text, /^name: "Agent Bubbles — Custom Aurora Light"$/m);
  assert.match(warpPayload.text, /^details: lighter$/m);
  assert.match(warpPayload.text, /^terminal_colors:$/m);
  assert.match(warpPayload.text, /^  normal:$/m);
  assert.match(warpPayload.text, /^  bright:$/m);
});

test('export-native <preset-or-recipe> --all <dir> writes all 12 format files + INDEX.txt with --json and guards', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ab-native-all-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });

  // 1. Positional preset + --all <out-dir> (human output)
  const presetOutDir = join(dir, 'bundle-cyber-dark');
  const presetRes = run('export-native', 'cyber-neon', '--all', presetOutDir, '--mode', 'dark');
  assert.equal(presetRes.status, 0, presetRes.stderr);
  assert.match(presetRes.stdout, /Exported 12 native theme formats \(dark mode\)/);
  assert.match(presetRes.stdout, /INDEX\.txt/);

  const presetEntries = readdirSync(presetOutDir).sort();
  assert.equal(presetEntries.length, 13, 'Expected 12 format files + INDEX.txt');
  assert.ok(presetEntries.includes('INDEX.txt'));

  const indexText = readFileSync(join(presetOutDir, 'INDEX.txt'), 'utf8');
  assert.match(indexText, /12 formats/);
  assert.match(indexText, /Cyber Neon \(dark mode\)/);

  for (const format of ALL_NATIVE_FORMATS) {
    const expected = exportNativeTheme({ basePreset: 'cyber-neon' }, { format, mode: 'dark' });
    const filePath = join(presetOutDir, expected.filename);
    assert.ok(existsSync(filePath), `Missing exported file for ${format}: ${expected.filename}`);
    const content = readFileSync(filePath, 'utf8');
    assert.ok(content.length > 0, `${format} file should be non-empty`);
    assert.equal(content, expected.text, `${format} content mismatch`);
    assert.ok(indexText.includes(expected.filename), `INDEX.txt missing filename ${expected.filename}`);
  }
  assert.match(indexText, /~\/\.config\/wezterm\/colors\//);
  assert.match(indexText, /~\/\.config\/kitty\/themes\//);
  assert.match(indexText, /~\/\.warp\/themes\//);

  // 2. Positional catalog recipe + --all <out-dir> + --mode light + --name + --json
  const recipeOutDir = join(dir, 'nested', 'mocha-light');
  const recipeFile = fileURLToPath(new URL('../examples/recipes/catppuccin-mocha.json', import.meta.url));
  const mochaRecipe = JSON.parse(readFileSync(recipeFile, 'utf8'));
  const jsonRes = run(
    'export-native', 'catppuccin-mocha', '--all', recipeOutDir,
    '--mode', 'light', '--name', 'Mocha Day', '--json',
  );
  assert.equal(jsonRes.status, 0, jsonRes.stderr);
  const payload = JSON.parse(jsonRes.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.outDir, recipeOutDir);
  assert.equal(payload.mode, 'light');
  assert.equal(payload.count, 12);
  assert.equal(payload.indexFile, join(recipeOutDir, 'INDEX.txt'));
  assert.equal(payload.files.length, 12);
  assert.deepEqual(payload.files.map(f => f.format), ALL_NATIVE_FORMATS);
  for (const entry of payload.files) {
    const expected = exportNativeTheme(mochaRecipe, { format: entry.format, mode: 'light', name: 'Mocha Day' });
    assert.equal(entry.filename, expected.filename);
    assert.equal(entry.path, join(recipeOutDir, expected.filename));
    assert.equal(entry.mime, expected.mime);
    assert.equal(entry.bytes, Buffer.byteLength(expected.text, 'utf8'));
    assert.ok(typeof entry.ecosystem === 'string' && entry.ecosystem.length > 0);
    assert.ok(typeof entry.installPath === 'string' && entry.installPath.length > 0);
    assert.equal(readFileSync(entry.path, 'utf8'), expected.text);
  }
  assert.match(readFileSync(payload.indexFile, 'utf8'), /Mocha Day \(light mode\)/);

  // 3. Positional custom recipe file path + path-traversal --slug stays inside <out-dir>
  const slugOutDir = join(dir, 'slug-guard');
  const slugRes = run('export-native', recipeFile, '--all', slugOutDir, '--slug', '../../escape', '--json');
  assert.equal(slugRes.status, 0, slugRes.stderr);
  const slugPayload = JSON.parse(slugRes.stdout);
  assert.equal(slugPayload.count, 12);
  for (const entry of slugPayload.files) {
    assert.ok(entry.path.startsWith(slugOutDir + '/'), `File must stay inside outDir: ${entry.path}`);
    assert.equal(entry.filename.includes('..'), false);
    assert.equal(entry.filename.includes('/'), false);
  }
  assert.equal(existsSync(join(dir, 'escape')), false);

  // 4. Error handling: missing dir, empty dir, conflicting --format/--target/--out, conflicting positional + flags
  const missingDir = run('export-native', 'cyber-neon', '--all');
  assert.equal(missingDir.status, 1);
  assert.match(missingDir.stderr, /--all.*directory/i);

  const missingDirBeforeFlag = run('export-native', 'cyber-neon', '--all', '--mode', 'light');
  assert.equal(missingDirBeforeFlag.status, 1);
  assert.match(missingDirBeforeFlag.stderr, /--all.*directory/i);

  const emptyDir = run('export-native', 'cyber-neon', '--all', '   ');
  assert.equal(emptyDir.status, 1);
  assert.match(emptyDir.stderr, /--all/i);

  const conflictFormat = run('export-native', 'cyber-neon', '--all', join(dir, 'c1'), '--format', 'wezterm');
  assert.equal(conflictFormat.status, 1);
  assert.match(conflictFormat.stderr, /conflicting --all with --format/i);
  assert.equal(existsSync(join(dir, 'c1')), false);

  const conflictTarget = run('export-native', 'cyber-neon', '--all', join(dir, 'c2'), '--target', 'kitty');
  assert.equal(conflictTarget.status, 1);
  assert.match(conflictTarget.stderr, /conflicting --all with --format\/--target/i);
  assert.equal(existsSync(join(dir, 'c2')), false);

  const conflictOut = run('export-native', 'cyber-neon', '--all', join(dir, 'c3'), '--out', join(dir, 'single.txt'));
  assert.equal(conflictOut.status, 1);
  assert.match(conflictOut.stderr, /conflicting --all with --out/i);
  assert.equal(existsSync(join(dir, 'c3')), false);

  const conflictPositional = run('export-native', 'cyber-neon', '--preset', 'imessage', '--all', join(dir, 'c4'));
  assert.equal(conflictPositional.status, 1);
  assert.match(conflictPositional.stderr, /conflicting positional/i);
  assert.equal(existsSync(join(dir, 'c4')), false);

  const unknownTheme = run('export-native', 'no-such-theme-xyz', '--all', join(dir, 'c5'));
  assert.equal(unknownTheme.status, 1);
  assert.match(unknownTheme.stderr, /Unknown preset\/theme/i);
  assert.equal(existsSync(join(dir, 'c5')), false);

  // 5. Security guards on --all <out-dir>: file target, symlink dir, .app bundle, symlink child atomic refusal
  const existingFile = join(dir, 'not-a-dir.txt');
  writeFileSync(existingFile, 'sentinel\n');
  const fileTargetRes = run('export-native', 'cyber-neon', '--all', existingFile);
  assert.equal(fileTargetRes.status, 1);
  assert.match(fileTargetRes.stderr, /not a directory/i);
  assert.equal(readFileSync(existingFile, 'utf8'), 'sentinel\n');

  const realDir = join(dir, 'real-out');
  const symDir = join(dir, 'sym-out');
  mkdirSync(realDir, { recursive: true });
  symlinkSync(realDir, symDir);
  const symDirRes = run('export-native', 'cyber-neon', '--all', symDir);
  assert.equal(symDirRes.status, 1);
  assert.match(symDirRes.stderr, /symbolic link/i);
  assert.deepEqual(readdirSync(realDir), []);

  const appOutDir = join(dir, 'Locked.app', 'Contents', 'Themes');
  const appDirRes = run('export-native', 'cyber-neon', '--all', appOutDir);
  assert.equal(appDirRes.status, 1);
  assert.match(appDirRes.stderr, /application bundle/i);
  assert.equal(existsSync(appOutDir), false);

  // Pre-existing symlink file inside outDir aborts cleanly before writing ANY of the 12 files
  const poisonedDir = join(dir, 'poisoned-dir');
  mkdirSync(poisonedDir, { recursive: true });
  const innocentFile = join(dir, 'innocent.yaml');
  writeFileSync(innocentFile, '# keep me\n');
  symlinkSync(innocentFile, join(poisonedDir, 'agent-bubbles-cyber-neon-dark.warp.yaml'));
  const poisonedRes = run('export-native', 'cyber-neon', '--all', poisonedDir, '--mode', 'dark');
  assert.equal(poisonedRes.status, 1);
  assert.match(poisonedRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(innocentFile, 'utf8'), '# keep me\n');
  assert.deepEqual(readdirSync(poisonedDir), ['agent-bubbles-cyber-neon-dark.warp.yaml']);
});

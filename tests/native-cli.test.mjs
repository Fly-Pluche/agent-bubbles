import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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
];

test('export-native supports all 9 ecosystem formats via stdout, --format, --json, and safe --out writes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ab-native-9-'));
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

    if (['base16', 'ghostty', 'alacritty'].includes(format)) {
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

  // Safe write refusal for .app bundles and symlinks (including terminal targets)
  for (const [format, rel] of [
    ['vscode', 'theme.json'],
    ['base16', 'scheme.base16.yaml'],
    ['ghostty', 'theme.ghostty'],
    ['alacritty', 'theme.alacritty.toml'],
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

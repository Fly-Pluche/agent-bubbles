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

test('export-native supports all 6 ecosystem formats via --format, --json, and safe --out writes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ab-native-6-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const recipeFile = fileURLToPath(new URL('../examples/recipes/tokyo-night-storm.json', import.meta.url));
  const recipe = JSON.parse(readFileSync(recipeFile, 'utf8'));

  for (const format of ['codex', 'opencode', 'vscode', 'zed', 'css-vars', 'tailwind']) {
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
  }

  // Safe write refusal for .app bundles and symlinks
  const bundleOut = join(dir, 'Sample.app', 'Contents', 'theme.json');
  const bundleRes = spawnSync(process.execPath, [
    cli, 'export-native', '--format', 'vscode', '--preset', 'cyber-neon', '--out', bundleOut,
  ], { cwd: dir, encoding: 'utf8' });
  assert.equal(bundleRes.status, 1);
  assert.match(bundleRes.stderr, /application bundle/i);
  assert.equal(existsSync(bundleOut), false);

  const real = join(dir, 'real.css');
  const link = join(dir, 'link.css');
  writeFileSync(real, '/* keep */\n');
  symlinkSync(real, link);
  const symRes = spawnSync(process.execPath, [
    cli, 'export-native', '--format', 'tailwind', '--preset', 'cyber-neon', '--out', link,
  ], { cwd: dir, encoding: 'utf8' });
  assert.equal(symRes.status, 1);
  assert.match(symRes.stderr, /symbolic link/i);
  assert.equal(readFileSync(real, 'utf8'), '/* keep */\n');
});

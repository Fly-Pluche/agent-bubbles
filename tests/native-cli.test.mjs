import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installToCodexTheme, uninstallFromCodexTheme, getCodexThemeIntegrationPayload, loadCharacterPack } from '../src/index.mjs';

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ab-adapter-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  return dir;
}

test('installer preserves user bytes on both sides, is idempotent and handles a changed skin', async t => {
  const userDir = temporary(t);
  const originals = { css: '/* original CSS */\r\n', js: 'const original = true' };
  const suffixes = { css: '/* later CSS */\r\n', js: '\n// later JS\n' };
  const file = ext => join(userDir, 'custom.' + ext);
  const read = ext => readFileSync(file(ext), 'utf8');
  for (const ext of Object.keys(originals)) writeFileSync(file(ext), originals[ext]);
  await installToCodexTheme({ userDir });
  for (const ext of Object.keys(originals)) appendFileSync(file(ext), suffixes[ext]);
  const first = [read('css'), read('js')];
  await installToCodexTheme({ userDir });
  assert.deepEqual([read('css'), read('js')], first);
  await installToCodexTheme({ userDir, skin: 'winter-snow' });
  for (const ext of Object.keys(originals)) {
    assert.equal(read(ext).split('>>> agent-bubbles:start >>>').length, 2);
    assert.ok(read(ext).startsWith(originals[ext]));
    assert.ok(read(ext).endsWith(suffixes[ext]));
  }
  await uninstallFromCodexTheme({ userDir });
  await uninstallFromCodexTheme({ userDir });
  for (const ext of Object.keys(originals)) assert.equal(read(ext), originals[ext] + suffixes[ext]);
});

test('new files are removed, pre-existing empty files survive', async t => {
  const userDir = temporary(t);
  writeFileSync(join(userDir, 'custom.js'), '');
  await installToCodexTheme({userDir});
  await uninstallFromCodexTheme({userDir});
  assert.equal(existsSync(join(userDir, 'custom.css')), false);
  assert.equal(readFileSync(join(userDir, 'custom.js'), 'utf8'), '');
});

test('pack compiles local relative images into the portable host payload', async t => {
  const userDir = temporary(t);
  const characterPack = join(userDir, 'custom-character-pack.json');
  cpSync(new URL('../examples/custom-character-pack.json', import.meta.url), characterPack);
  cpSync(new URL('../examples/avatars/', import.meta.url), join(userDir, 'avatars'), { recursive: true });
  const pack = loadCharacterPack(characterPack);
  const slots = Object.values(pack).flatMap(Object.values);
  const image = slots.find(s => /^data:image\/(gif|png);base64,/.test(s));
  assert.ok(image);
  const { css, js } = getCodexThemeIntegrationPayload({ characterPack });
  assert.ok(js.includes(image));
  await installToCodexTheme({ userDir, characterPack });
  assert.ok(readFileSync(join(userDir, 'custom.js'), 'utf8').includes(image));
  assert.match(css, /agy-user-bubble/);
  assert.doesNotThrow(() => new Function('ctx', 'themeCtx', js));
});

test('ambiguous markers leave both files intact', async t => {
  const userDir = temporary(t);
  const css = join(userDir, 'custom.css');
  const js = join(userDir, 'custom.js');
  writeFileSync(css, '/* user rules */');
  writeFileSync(js, '// >>> agent-bubbles:start >>>\n');
  await assert.rejects(async () => installToCodexTheme({userDir}), /Ambiguous/);
  assert.equal(readFileSync(css, 'utf8'), '/* user rules */');
  assert.equal(readFileSync(js, 'utf8'), '// >>> agent-bubbles:start >>>\n');
});

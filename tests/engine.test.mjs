import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createSakuraController, getSakuraInlineCode } from 'agent-bubbles/effects/sakura';
import { createFrostEffectController, getFrostEffectInlineCode } from 'agent-bubbles/effects/frost';
import { mountSnowEffect, getSnowEffectInlineCode } from 'agent-bubbles/effects/snow';
import { createSparkleController, getSparkleInlineCode } from 'agent-bubbles/effects/sparkle';
import { compileThemeCss, compileRuntimeScript, normalizeStatus, resolvePersona } from '../src/index.mjs';

test('model, provider and harness aliases resolve without matching unrelated words', () => {
  const labels = {
    gemini: ['Gemini 4 Neon', 'antigravity', 'google', 'gemini-3'],
    claude: ['Claude 4.5 Sonnet', 'claude-code', 'anthropic', 'opus', 'Haiku'],
    chatgpt: ['gpt-5.2-codex', 'codex', 'OpenAI', 'o1', 'o3-mini', 'o4'],
    deepseek: ['DeepSeek-R1', 'ds', 'R1', 'v3'],
  };
  for (const [persona, names] of Object.entries(labels)) {
    for (const name of names) assert.equal(resolvePersona(name), persona, name);
  }
  assert.equal(resolvePersona('words', 'claude'), 'claude');
  assert.equal(resolvePersona(null), 'gemini');
});

test('normalizes host progress states', () => {
  for (const [status, inputs] of Object.entries({
    idle: ['idle', null], thinking: ['running', 'slow'], done: ['completed', 'done'], error: ['failed', 'error'],
  })) for (const input of inputs) assert.equal(normalizeStatus(input), status);
});

const skins = ['imessage', 'winter-snow', 'qq-chibi', 'sakura-breeze', 'pixel-retro', 'cyber-neon', 'paper-journal'];

for (const target of ['generic', 'antigravity']) {
  for (const skin of skins) {
    for (const scope of ['bubbles-only', 'bubbles+composer']) {
      test(`compile ${target} / ${skin} / ${scope}`, () => {
        const options = { target, skin, scope };
        const css = compileThemeCss(options);
        assert.ok(css.includes(`[data-ab-skin="${skin}"]`));
        assert.match(css, /data-ab-scope/);
        assert.match(css, /data-has-browser-hole/);
        assert.equal(css.includes('.agy-user-bubble'), target === 'antigravity');
        assert.doesNotMatch(css, /\bundefined\b/);
        const script = compileRuntimeScript(options);
        assert.doesNotThrow(() => new Function('ctx', 'themeCtx', script));
      });
    }
  }
}

test('legacy effect entry points work as modules and as standalone inline source', () => {
  for (const [factory, inline, mount] of [
    [createSakuraController, getSakuraInlineCode, 'mountComposerPetals'],
    [createFrostEffectController, getFrostEffectInlineCode, 'mountCardFrost'],
    [createSparkleController, getSparkleInlineCode, 'mountComposerSparkles'],
  ]) {
    assert.equal(typeof factory()[mount], 'function');
    const inlineFactory = new Function(inline() + '\nreturn ' + factory.name)();
    assert.equal(typeof inlineFactory()[mount], 'function');
  }
  const inlineSnow = new Function(getSnowEffectInlineCode() + '\nreturn mountSnowEffect')();
  for (const mount of [mountSnowEffect, inlineSnow]) assert.doesNotThrow(mount(null));
});

test('compiles safe custom avatar overrides and rejects unsupported protocols', () => {
  const avatar = 'https://example.org/mascot.webp';
  const script = compileRuntimeScript({ customAvatars: { claude: { thinking: avatar } } });
  assert.ok(script.includes(avatar));
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,hello']) {
    assert.throws(() => compileRuntimeScript({ customAvatars: { gemini: { default: url } } }), /image URL/);
  }
});

test('CLI lists catalog and builds all three distribution files', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ab-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url));
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' });
  const catalog = run('list');
  assert.match(catalog, /deepseek/);
  assert.ok(catalog.includes('Skins: ' + skins.join(', ')));
  run('build', '--skin', 'winter-snow', '--out', dir);
  assert.deepEqual(readdirSync(dir).sort(), ['agent-bubbles.css', 'agent-bubbles.js', 'theme-pack.resolved.json']);
  assert.equal(JSON.parse(readFileSync(join(dir, 'theme-pack.resolved.json'))).resolved.skin, 'winter-snow');
});

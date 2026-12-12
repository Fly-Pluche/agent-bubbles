import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Script } from 'node:vm';
import { compileThemeCss, compileRuntimeScript, getThemePackManifest, normalizeRecipe, REGISTRY } from 'agent-bubbles';
import { decodeShareRecipe, encodeShareRecipe } from 'agent-bubbles/share';
import { browserRequired, openTestPage } from './chromium.mjs';

const ids = ['starship', 'whale-fall', 'tokyo-rain', 'kyoto-autumn', 'firefly-forest', 'liquid-glass'];
const recipes = ids.map(id => normalizeRecipe(JSON.parse(
  readFileSync(new URL('../examples/recipes/' + id + '.json', import.meta.url), 'utf8')
), { strict: true }));

test('scene and palette choices stay in sync across the catalog, CLI, recipes, and sharing', async () => {
  const manifest = getThemePackManifest();
  assert.deepEqual(manifest.surfaces.palettes, REGISTRY.surfaces.palette);
  assert.deepEqual(manifest.backdrops.effects, REGISTRY.backdrops);
  assert.deepEqual(manifest.typingFx.effects, REGISTRY.typingFx);
  for (const [index, recipe] of recipes.entries()) {
    assert.equal(recipe.surface.palette, ids[index]);
    assert.equal(recipe.backdrop.effect, ids[index]);
    assert.equal(recipe.mascot.assetPack, 'builtin-chibi');
    assert.equal(recipe.policy.scope, 'bubbles+composer');
    const { hash, omitted } = await encodeShareRecipe(recipe);
    assert.deepEqual(omitted, []);
    assert.deepEqual((await decodeShareRecipe(hash)).recipe, recipe);
  }
});

test('lean renderers only include artwork for the active scene on every target', async () => {
  const assets = await Promise.all(ids.map(async id => {
    const leaf = await import('../src/modules/backdrop/' + id + '.mjs');
    const { art } = Object.values(leaf)[0];
    assert.doesNotMatch(art, /<script|<foreignObject|https?:|onload=/i);
    return art;
  }));
  for (const target of getThemePackManifest().targets) {
    for (const [i, recipe] of recipes.entries()) {
      const script = compileRuntimeScript({ target, recipe, lean: true });
      assert.doesNotThrow(() => new Script(script));
      assert.deepEqual(assets.map(art => script.includes(art)), assets.map((_, j) => i === j));
      const css = compileThemeCss({ recipe, target });
      assert.ok(css.includes('[data-ab-palette="' + ids[i] + '"]'));
      assert.doesNotMatch(css, /@import\s/);
    }
  }
});

async function checkVisuals(all) {
  const api = window.__AGENT_BUBBLES__;
  const q = selector => document.querySelector(selector);
  const input = q('textarea');
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const canvas = document.createElement('canvas').getContext('2d');
  function luminance(color, mode) {
    canvas.fillStyle = mode === 'dark' ? '#141421' : '#fafafa';
    canvas.fillRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data.slice(0, 3);
    const linear = v => v / 255 <= .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4;
    return linear(r) * .2126 + linear(g) * .7152 + linear(b) * .0722;
  }
  for (const recipe of all) {
    const id = recipe.backdrop.effect;
    for (const mode of ['light', 'dark']) {
      api.update({ recipe: { ...recipe, mode } });
      const layer = q('[data-ab-vista]');
      check(layer?.dataset.abParticles === id, id + ' did not mount');
      check(document.querySelectorAll('[data-ab-vista]').length === 1, 'Stale artwork');
      const image = new Image();
      image.src = getComputedStyle(layer, '::before').backgroundImage.match(/^url\("([^"]+)"\)/)?.[1] || '';
      await image.decode();
      for (const role of ['user', 'assistant', 'composer']) {
        const style = getComputedStyle(q('[data-ab-role="' + role + '"]'));
        check(style.backgroundImage.includes('gradient'), id + ' missing surface');
        const ink = luminance(style.color, mode);
        for (const stop of ['--ab-stop1', '--ab-stop2']) {
          const bg = luminance(style.getPropertyValue(stop), mode);
          check((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05) >= 4.5,
            [id, role, mode, stop, 'low contrast'].join(' '));
        }
      }
      const fx = q('[data-ab-typing]');
      check(fx?.dataset.abTyping === recipe.typingFx.effect, 'Incorrect typing effect');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      check(fx.hidden || fx.childElementCount > 0, 'No burst');
      api.setZen(true);
      check(layer.hidden && fx.hidden && !fx.childElementCount, 'Zen did not quiet the scene');
      api.setZen(false);
    }
    api.setBackdrop({ ambient: 'dot-grid' });
    check(!q('[data-ab-vista]'), 'Illustration obscured an explicit ambient layer');
    api.setBackdrop({ intensity: 0 });
    check(!q('[data-ab-particles]'), 'Zero intensity retained particles');
  }
  api.destroy();
  return !q('[data-ab-managed]');
}

test('inline themes render legible light and dark surfaces, animate and clean up on live switches', browserRequired, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ab-flagship-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'theme.css'), compileThemeCss());
  writeFileSync(join(dir, 'theme.js'), compileRuntimeScript({ bundleAllModules: true }));
  const file = join(dir, 'fixture.html');
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="theme.css">' +
    '<div data-ab-role="user">Question</div><article data-ab-role="assistant">Answer</article>' +
    '<form data-ab-role="composer"><textarea></textarea></form><script src="theme.js"></script>');
  const page = await openTestPage(t, pathToFileURL(file).href, { monitor: true });
  await page.waitFor('window.__AGENT_BUBBLES__ != null');
  assert.equal(await page.evaluate('(' + checkVisuals + ')(' + JSON.stringify(recipes) + ')'), true);
  assert.deepEqual(page.errors, []);
});

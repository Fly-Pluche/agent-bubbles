import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preview } from '../bin/preview.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

async function startStudio(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ab-material-feedback-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const server = await preview(0, { userDir: join(dir, 'user') });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port + '/';
}

async function setupPage(page) {
  await page.waitFor('document.querySelector("#qe-bar") && document.querySelector("#command")?.textContent');
  await page.evaluate(`
    window.readRecipe = () => {
      const d = document.getElementById('recipe-source'), open = d.open;
      d.open = true; d.dispatchEvent(new Event('toggle'));
      const data = JSON.parse(document.getElementById('json').textContent);
      if (!open) { d.open = false; d.dispatchEvent(new Event('toggle')); }
      return data;
    };
    window.exportRecipe = async () => {
      let blob; const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
      try {
        URL.createObjectURL = v => { blob = v; return create(v); }; HTMLAnchorElement.prototype.click = () => {};
        document.querySelector('[data-export]').click(); return JSON.parse(await blob.text());
      } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; }
    };
    window.dragSlider = (id, values) => {
      const el = document.getElementById(id);
      for (const v of values) { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    window.fillSig = el => [el, el.firstElementChild].filter(Boolean).flatMap(n =>
      [null, '::before', '::after'].map(p => { const s = getComputedStyle(n, p); return [s.backgroundImage, s.backgroundColor, s.opacity].join(';'); })
    ).join('|');
    document.querySelector('[name=lang][value=en]').click();
  `);
}

test('Assistant opacity shows live fill, swatch, role snippet, isolation, undo/redo, and reset', browserRequired, async t => {
  const page = await openTestPage(t, await startStudio(t), { monitor: true });
  await setupPage(page);
  await page.waitFor('document.querySelector("[data-featured=tokyo-rain]")');
  await page.evaluate('document.querySelector("[data-featured=tokyo-rain]").click()');
  await page.waitFor('document.querySelector("#chat[data-ab-palette=tokyo-rain]")');
  await page.evaluate('document.querySelector(\'[data-qe-target="assistant"]\').click(); dragSlider("qe-opacity", [0.64, 0.38]);');

  const at38 = await page.evaluate(`(() => {
    const r = document.querySelector('#qe-panel #qe-opacity-sample')?.getBoundingClientRect();
    return [
      document.getElementById('chat').style.getPropertyValue('--ab-assistant-opacity'),
      document.getElementById('surface-opacity').value,
      document.getElementById('sample-opacity')?.textContent.trim(),
      Boolean(r && r.width > 0 && r.height > 0),
      document.getElementById('sample-surface')?.textContent ?? '',
      document.getElementById('sample-typing')?.textContent.trim() ?? '',
    ];
  })()`);
  assert.deepEqual(at38.slice(0, 4), ['0.38', '0.89', '0.38', true]);
  assert.match(at38[4], /assistant/);
  assert.ok(at38[5].includes('neon-pulse'));

  const stops = {};
  for (const v of [0, 0.5, 1]) {
    await page.evaluate(`dragSlider('qe-opacity', [${v}])`);
    stops[v] = await page.evaluate(`(() => {
      const chat = document.getElementById('chat'), bubble = document.querySelector('#chat [data-ab-role="assistant"]');
      const bcs = getComputedStyle(bubble);
      return {
        vals: [
          chat.style.getPropertyValue('--ab-assistant-opacity'),
          document.getElementById('sample-opacity').textContent.trim(),
          document.getElementById('surface-opacity').value,
          chat.style.getPropertyValue('--ab-user-opacity'),
          chat.style.getPropertyValue('--ab-composer-opacity'),
          chat.style.getPropertyValue('--ab-assistant-blur'),
          bcs.opacity, getComputedStyle(bubble.querySelector('p')).opacity,
        ],
        surfaceCode: document.getElementById('sample-surface').textContent,
        backdropFilter: bcs.backdropFilter,
        bubbleFill: bcs.backgroundImage + '|' + bcs.backgroundColor,
        swatchFill: fillSig(document.querySelector('#qe-panel #qe-opacity-sample')),
      };
    })()`);
    assert.deepEqual(stops[v].vals, [String(v), String(v), '0.89', '0.89', '0.89', '16px', '1', '1']);
    assert.match(stops[v].surfaceCode, /assistant/);
    assert.match(stops[v].backdropFilter, /blur\(16px\)/);
  }
  assert.equal(new Set([stops[0].bubbleFill, stops[0.5].bubbleFill, stops[1].bubbleFill]).size, 3);
  assert.equal(new Set([stops[0].swatchFill, stops[0.5].swatchFill, stops[1].swatchFill]).size, 3);

  await page.evaluate('document.getElementById("undo-recipe").click()');
  assert.equal(await page.evaluate('document.getElementById("chat").style.getPropertyValue("--ab-assistant-opacity")'), '0.5');
  await page.evaluate('document.getElementById("redo-recipe").click()');
  assert.equal(await page.evaluate('document.getElementById("chat").style.getPropertyValue("--ab-assistant-opacity")'), '1');
  await page.evaluate('document.getElementById("qe-restore").click()');
  assert.deepEqual(await page.evaluate(`[
    readRecipe().surface.assistant.opacity ?? null,
    document.getElementById('chat').style.getPropertyValue('--ab-assistant-opacity'),
    document.getElementById('sample-opacity').textContent.trim(),
    document.getElementById('qe-restore').disabled,
  ]`), [null, '0.89', '0.89', true]);
  assert.deepEqual(page.errors, []);
});

test('Compare-before hold previews prior undo snapshot without mutating controls, history, or export', browserRequired, async t => {
  const page = await openTestPage(t, await startStudio(t), { monitor: true });
  await setupPage(page);
  await page.evaluate('document.querySelector(\'[data-qe-target="assistant"]\').click(); dragSlider("qe-opacity", [0.7, 0.38]);');
  const beforeHold = await page.evaluate('exportRecipe()');

  const pairs = await page.evaluate(`(async () => {
    const btn = document.getElementById('compare-before');
    const pe = type => new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0 });
    const ke = type => new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true, cancelable: true });
    const snap = async () => ({
      state: [
        document.getElementById('chat').style.getPropertyValue('--ab-assistant-opacity'),
        document.getElementById('qe-opacity').value, document.getElementById('surface-opacity').value,
        document.getElementById('undo-recipe').disabled, document.getElementById('redo-recipe').disabled,
      ],
      exported: await exportRecipe(),
    });
    const runs = [
      ['pointerup', () => btn.dispatchEvent(pe('pointerdown')), () => btn.dispatchEvent(pe('pointerup'))],
      ['pointercancel', () => btn.dispatchEvent(pe('pointerdown')), () => btn.dispatchEvent(pe('pointercancel'))],
      ['keyup', () => { btn.focus(); btn.dispatchEvent(ke('keydown')); }, () => btn.dispatchEvent(ke('keyup'))],
      ['blur', () => { btn.focus(); btn.dispatchEvent(ke('keydown')); }, () => { btn.blur(); window.dispatchEvent(new Event('blur')); }],
    ];
    const results = [];
    for (const [name, hold, release] of runs) { hold(); const held = await snap(); release(); results.push({ name, held, released: await snap() }); }
    return results;
  })()`);
  for (const { name, held, released } of pairs) {
    assert.deepEqual(held.state, ['0.96', '0.38', '0.98', false, true], name + ' held');
    assert.deepEqual(held.exported, beforeHold, name + ' held export');
    assert.deepEqual(released.state, ['0.38', '0.38', '0.98', false, true], name + ' released');
    assert.deepEqual(released.exported, beforeHold, name + ' released export');
  }
  await page.evaluate('document.getElementById("undo-recipe").click()');
  assert.deepEqual(await page.evaluate('[document.getElementById("chat").style.getPropertyValue("--ab-assistant-opacity"), document.getElementById("undo-recipe").disabled]'), ['0.96', true]);
  assert.deepEqual(page.errors, []);
});

test('The material reference is temporary and changing blur leaves the reply fill alone', browserRequired, async t => {
  const page = await openTestPage(t, await startStudio(t), { monitor: true });
  await setupPage(page);
  const result = await page.evaluate(`(async () => {
    const $ = id => document.getElementById(id);
    const shown = () => $('chat').hasAttribute('data-material-reference');
    const reference = [];
    const original = await exportRecipe();
    $('surface-opacity').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    reference.push(shown());
    document.dispatchEvent(new PointerEvent('pointercancel', {bubbles: true}));
    reference.push(shown());
    document.querySelector('[data-qe-target=assistant]').click();
    const key = type => $('qe-opacity').dispatchEvent(new KeyboardEvent(type, {key: 'ArrowLeft', bubbles: true}));
    key('keydown');
    reference.push(shown());
    key('keyup');
    reference.push(shown());
    $('qe-reference').click();
    reference.push(shown());
    const unchanged = JSON.stringify(original) === JSON.stringify(await exportRecipe());
    const cleanHistory = $('undo-recipe').disabled;
    dragSlider('qe-opacity', [0.38]);
    dragSlider('qe-blur', [16]);
    const blurred = $('sample-surface').textContent;
    dragSlider('qe-blur', [0]);
    const clear = $('sample-surface').textContent;
    const filter = getComputedStyle(document.querySelector('#chat article')).backdropFilter;
    $('qe-close').click();
    reference.push(shown());
    return { reference, unchanged, cleanHistory, blurred, clear, filter };
  })()`);
  assert.deepEqual(result.reference, [true, false, true, false, true, false]);
  assert.ok(result.unchanged && result.cleanHistory);
  assert.match(result.blurred, /assistant: .*opacity: 0\.38, blur: 16/);
  assert.match(result.clear, /assistant: .*opacity: 0\.38, blur: 0/);
  assert.equal(result.filter, 'none');
  assert.deepEqual(page.errors, []);
});

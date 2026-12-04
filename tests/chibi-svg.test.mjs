import test from 'node:test';
import assert from 'node:assert/strict';
import { listPersonas, renderChibiSvg, resolveAvatarAsset, sanitizeImageUrl } from '../src/personas/index.mjs';

test('all 16 expressive portraits and repeated renders can share a document', () => {
  const ids = new Set();
  const portraits = new Set();
  for (const { id } of listPersonas()) {
    for (const state of ['idle', 'thinking', 'done', 'error']) {
      for (let copy = 0; copy < 2; copy++) {
        const svg = renderChibiSvg(id, state);
        assert.match(svg, /^<svg\b[\s\S]*<\/svg>$/);
        assert.doesNotMatch(svg, /<script\b|\bonload=|undefined/i);
        const local = [...svg.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
        for (const gradient of local) {
          assert.ok(!ids.has(gradient), 'Duplicate SVG id: ' + gradient);
          ids.add(gradient);
        }
        for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(local.includes(ref));
        if (!copy) portraits.add(svg.replaceAll(/\bid="[^"]+"|url\(#[^)]+\)|<title>.*?<\/title>/g, ''));
      }
    }
  }
  assert.equal(portraits.size, 16);
});

test('state slots fall back to default and built-in portraits', () => {
  const pack = { deepseek: { default: './whale.png', done: 'https://example.org/happy.gif' } };
  assert.equal(resolveAvatarAsset('deepseek', 'done', pack), pack.deepseek.done);
  assert.equal(resolveAvatarAsset('deepseek', 'error', pack), pack.deepseek.default);
  assert.equal(resolveAvatarAsset('chatgpt', 'idle', pack), null);
  assert.equal(sanitizeImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeImageUrl('data:image/png;base64,AA=='), 'data:image/png;base64,AA==');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe, decodeShareRecipe } from '../src/core/share.mjs';
import { preview } from '../bin/preview.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  SHORTCUTS_PALETTE_SHORTCUTS,
  README_BADGE_PALETTE_SHORTCUTS,
  buildShortcutsPaletteItems,
  buildReadmeBadgePaletteItems,
  buildNativeExportPaletteItems,
  buildMixerPaletteItems,
  buildImportIdePaletteItems,
  filterPaletteItems,
} from '../playground/command-palette.mjs';
import {
  THEME_PACK_SCHEMA_VERSION,
  THEME_PACK_GENERATOR,
  MAX_THEME_PACK_BYTES,
  MAX_THEME_PACK_ITEMS,
  SHORTCUT_GROUPS,
  isEditableTarget,
  summarizeRecipeContrast,
  auditThemePackContrast,
  serializeThemePack,
  parseThemePack,
  sanitizeBadgeLabel,
  normalizeHexColor,
  resolveReadmeBadgeMeta,
  buildReadmeBadgeMarkdown,
} from '../playground/shortcuts-help.mjs';
import { openTestPage, browserRequired } from './chromium.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6ioAAAAASUVORK5CYII=';

async function tempDir(t, prefix = 'ab-shortcuts-packs-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startLocalStudio(t) {
  const dir = await tempDir(t, 'ab-shortcuts-local-');
  const server = await preview(0, { userDir: join(dir, 'user') });
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
}

async function serveBuiltSite(t, out, prefix = '/agent-bubbles/') {
  const httpErrors = [];
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname;
      if (!path.startsWith(prefix)) throw new Error('Outside mount');
      const rel = path.slice(prefix.length);
      const file = resolve(out, rel + (path.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(resolve(out) + sep) && file !== resolve(out, 'index.html')) throw new Error('Forbidden');
      const data = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' }).end(data);
    } catch {
      httpErrors.push(req.url);
      res.writeHead(404).end('Not found');
    }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  return { url: 'http://127.0.0.1:' + server.address().port + prefix, httpErrors };
}

test('shortcuts-help browser safety, reduced-motion CSS, editable-target guard, and ⌘K shortcut ranking', async () => {
  // 1. Browser safety & zero innerHTML across all owned browser modules
  for (const rel of [
    'playground/shortcuts-help.mjs',
    'playground/playground.mjs',
    'playground/command-palette.mjs',
    'playground/i18n.mjs',
  ]) {
    const src = await readFile(resolve(rel), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]node:|import\s*\(\s*['"]node:/, `Forbidden node:* import in ${rel}`);
    assert.doesNotMatch(src, /\.innerHTML\s*[+]?=/, `Forbidden innerHTML assignment in ${rel}`);
  }
  const shCss = await readFile(resolve('playground/shortcuts-help.css'), 'utf8');
  assert.match(shCss, /@media[^{]*prefers-reduced-motion\s*:\s*reduce/);

  // 2. Shortcut categories & editable target detection
  assert.deepEqual(SHORTCUT_GROUPS.map(g => g.id), ['navigation', 'editing', 'inspection']);
  for (const group of SHORTCUT_GROUPS) {
    assert.ok(group.titleEn && group.titleZh);
    assert.ok(group.items.length >= 4);
  }
  const inspection = SHORTCUT_GROUPS.find(g => g.id === 'inspection');
  const harmonyItem = inspection.items.find(i => i.id === 'harmony-lab');
  const dualItem = inspection.items.find(i => i.id === 'dual-preview');
  const visionItem = inspection.items.find(i => i.id === 'vision-sim');
  const exportItem = inspection.items.find(i => i.id === 'export-colors');
  const importItem = inspection.items.find(i => i.id === 'import-ide');
  assert.ok(harmonyItem, 'Visual Inspection section must include Seed Color Harmony Lab');
  assert.equal(harmonyItem.action, 'harmony-lab');
  assert.match(harmonyItem.labelEn, /Seed Color Harmony Lab/);
  assert.match(harmonyItem.labelZh, /种子色和谐实验室/);
  assert.deepEqual(harmonyItem.keys, [['⌘K', 'Seed Lab']]);
  assert.ok(dualItem, 'Visual Inspection section must include Dual Dark + Light Preview');
  assert.equal(dualItem.action, 'dual-preview');
  assert.match(dualItem.labelEn, /Dual Dark \+ Light Preview/);
  assert.match(dualItem.labelZh, /深浅同屏预览/);
  assert.ok(visionItem, 'Visual Inspection section must include Color Vision Simulator (CVD)');
  assert.equal(visionItem.action, 'vision-sim');
  assert.match(visionItem.labelEn, /Color Vision Simulator \(CVD\)/);
  assert.match(visionItem.labelZh, /色觉无障碍模拟/);
  assert.match(exportItem.labelEn, /12 Formats/);
  assert.match(exportItem.labelZh, /12 大生态/);
  assert.match(importItem.labelEn, /7 Formats/);
  assert.match(importItem.labelZh, /7 种格式/);
  assert.equal(isEditableTarget(null), false);
  assert.equal(isEditableTarget({ tagName: 'DIV' }), false);
  assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableTarget({ tagName: 'INPUT' }), true);
  assert.equal(isEditableTarget({ tagName: 'textarea' }), true);
  assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', getAttribute: a => (a === 'contenteditable' ? 'plaintext-only' : null) }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', getAttribute: a => (a === 'contenteditable' ? 'false' : null) }), false);
  assert.equal(isEditableTarget({ tagName: 'DIV', getAttribute: a => (a === 'role' ? 'textbox' : null) }), true);

  // 3. Command Palette integration does not steal ranking from existing actions
  assert.equal(SHORTCUTS_PALETTE_SHORTCUTS.length, 1);
  assert.equal(README_BADGE_PALETTE_SHORTCUTS.length, 1);
  for (const lang of ['en', 'zh']) {
    let opened = 0;
    let copied = 0;
    const shortcutItems = buildShortcutsPaletteItems({ lang, onOpen: () => { opened++; } });
    const badgeItems = buildReadmeBadgePaletteItems({ lang, onCopy: () => { copied++; } });
    assert.equal(shortcutItems[0].id, 'action-shortcuts-help');
    assert.equal(shortcutItems[0].keepFocusAfter, true);
    shortcutItems[0].run();
    assert.equal(opened, 1);
    assert.equal(badgeItems[0].id, 'action-copy-readme-badge');
    badgeItems[0].run();
    assert.equal(copied, 1);

    const combined = [
      ...buildMixerPaletteItems({ lang, onOpen: () => {} }),
      ...buildNativeExportPaletteItems({ lang, onSelect: () => {} }),
      ...buildImportIdePaletteItems({ lang, onOpen: () => {} }),
      ...shortcutItems,
      ...badgeItems,
    ];
    assert.equal(filterPaletteItems(combined, 'shortcuts')[0].item.id, 'action-shortcuts-help');
    assert.equal(filterPaletteItems(combined, '快捷键')[0].item.id, 'action-shortcuts-help');
    assert.equal(filterPaletteItems(combined, '?')[0].item.id, 'action-shortcuts-help');
    assert.equal(filterPaletteItems(combined, 'readme badge')[0].item.id, 'action-copy-readme-badge');
    assert.equal(filterPaletteItems(combined, '徽章')[0].item.id, 'action-copy-readme-badge');
    // Existing rankings preserved + Wave 11 9-format terminal/universal shortcuts
    assert.equal(filterPaletteItems(combined, 'vscode')[0].item.id, 'action-export-vscode');
    assert.equal(filterPaletteItems(combined, 'zed')[0].item.id, 'action-export-zed');
    assert.equal(filterPaletteItems(combined, 'tailwind')[0].item.id, 'action-export-tailwind');
    assert.equal(filterPaletteItems(combined, 'ghostty')[0].item.id, 'action-export-ghostty');
    assert.equal(filterPaletteItems(combined, 'alacritty')[0].item.id, 'action-export-alacritty');
    assert.equal(filterPaletteItems(combined, 'base16 yaml')[0].item.id, 'action-export-base16');
    assert.equal(filterPaletteItems(combined, 'import ide')[0].item.id, 'action-import-ide');
  }
});

test('serializeThemePack and parseThemePack: valid round-trip, dedupe, 512 KiB cap, 50 item cap, prototype pollution, invalid recipe rejection', () => {
  const r1 = normalizeRecipe({ basePreset: 'sakura-breeze', surface: { blur: 14, opacity: 0.88 } });
  const r2 = normalizeRecipe({ basePreset: 'cyber-neon', surface: { colorSource: 'custom', accent: '#7aa2f7', blur: 10 } });
  const r3 = normalizeRecipe({ basePreset: 'winter-snow', typingFx: { effect: 'frost-melt', intensity: 0.7 } });

  // 1. Valid pack serialization (privacy-safe: strips extra local fields, skips invalid, deduplicates)
  const serialized = serializeThemePack([
    { id: 'item-1', name: 'Night Sakura', savedAt: '2026-05-01T10:00:00.000Z', recipe: r1, localPath: '/Users/secret/path' },
    { id: 'item-1-dup', name: 'Night Sakura Copy', savedAt: '2026-05-01T10:05:00.000Z', recipe: structuredClone(r1) },
    { id: 'item-bad', name: 'Corrupt Entry', recipe: { basePreset: 'nonexistent-preset' } },
    { id: 'item-2', name: 'Neon Tokyo', savedAt: '2026-05-02T12:00:00.000Z', recipe: r2 },
  ], { exportedAt: '2026-05-03T00:00:00.000Z' });

  assert.equal(serialized.pack.schemaVersion, THEME_PACK_SCHEMA_VERSION);
  assert.equal(serialized.pack.generator, THEME_PACK_GENERATOR);
  assert.equal(serialized.pack.exportedAt, '2026-05-03T00:00:00.000Z');
  assert.equal(serialized.pack.items.length, 2);
  assert.equal(serialized.skippedCount, 1);
  assert.ok(serialized.bytes > 0 && serialized.bytes <= MAX_THEME_PACK_BYTES);
  assert.doesNotMatch(serialized.json, /localPath|\/Users\/secret/);
  assert.deepEqual(Object.keys(serialized.pack.items[0]).sort(), ['id', 'name', 'recipe', 'savedAt']);
  // r1 (sakura-breeze) passes WCAG AA+, while r2 (light custom #7aa2f7 accent in light mode) is accurately flagged FAIL
  assert.equal(serialized.contrast.totalCount, 2);
  assert.equal(serialized.contrast.passCount, 1);
  assert.equal(serialized.contrast.failCount, 1);
  assert.equal(serialized.contrast.grade, 'FAIL');
  assert.ok(serialized.contrast.minRatio < 4.5);
  assert.deepEqual(serialized.contrast.items.map(i => [i.name, i.ok]), [['Night Sakura', true], ['Neon Tokyo', false]]);

  const singleAudit = summarizeRecipeContrast(r1);
  assert.equal(singleAudit.ok, true);
  assert.ok(['AA', 'AAA'].includes(singleAudit.grade));
  assert.ok(singleAudit.minRatio >= 4.5);

  // All-compliant pack reports WCAG AA+ grade & minRatio >= 4.5
  const compliantAudit = auditThemePackContrast([
    { id: 'ok-1', name: 'Night Sakura', recipe: r1 },
    { id: 'ok-2', name: 'Alpine Frost', recipe: r3 },
  ]);
  assert.equal(compliantAudit.totalCount, 2);
  assert.equal(compliantAudit.passCount, 2);
  assert.ok(['AA', 'AAA'].includes(compliantAudit.grade));
  assert.ok(compliantAudit.minRatio >= 4.5);

  // 2. Oversized inline wallpaper is stripped cleanly with warning to keep pack portable
  const hugeWallpaper = 'data:image/png;base64,' + 'A'.repeat(200 * 1024);
  const withOversizedMedia = serializeThemePack([
    { id: 'wp-1', name: 'Heavy Wallpaper', recipe: { basePreset: 'winter-snow', backdrop: { ambient: 'wallpaper', wallpaper: hugeWallpaper } } },
  ]);
  assert.equal(withOversizedMedia.pack.items.length, 1);
  assert.equal(withOversizedMedia.strippedMediaCount, 1);
  assert.equal(withOversizedMedia.pack.items[0].recipe.backdrop.wallpaper, '');
  assert.equal(withOversizedMedia.pack.items[0].recipe.backdrop.ambient, 'none');
  assert.ok(withOversizedMedia.warnings.some(w => w.code === 'STRIPPED_OVERSIZED_MEDIA'));
  assert.ok(withOversizedMedia.bytes <= MAX_THEME_PACK_BYTES);

  // 3. Parse valid pack round-trip + deduplication against existing history
  const firstImport = parseThemePack(serialized.json, { existing: [] });
  assert.equal(firstImport.ok, true);
  assert.equal(firstImport.importedCount, 2);
  assert.equal(firstImport.duplicateCount, 0);
  assert.equal(firstImport.rejectedCount, 0);
  assert.deepEqual(firstImport.items.map(i => i.name), ['Night Sakura', 'Neon Tokyo']);
  assert.deepEqual(firstImport.items[0].recipe, r1);
  assert.deepEqual(firstImport.items[1].recipe, r2);

  // Re-importing same pack deduplicates everything cleanly
  const secondImport = parseThemePack(serialized.json, { existing: firstImport.merged });
  assert.equal(secondImport.ok, true);
  assert.equal(secondImport.importedCount, 0);
  assert.equal(secondImport.duplicateCount, 2);
  assert.equal(secondImport.merged.length, 2);

  // Pack with internal duplicate + 1 existing + 1 brand-new item
  const mixedPack = JSON.stringify({
    schemaVersion: 1,
    generator: 'agent-bubbles-studio',
    exportedAt: '2026-05-03T00:00:00.000Z',
    items: [
      { id: 'a', name: 'Dup Existing', recipe: r1 },
      { id: 'b', name: 'New Frost', recipe: r3 },
      { id: 'c', name: 'New Frost Copy', recipe: structuredClone(r3) },
    ],
  });
  const thirdImport = parseThemePack(mixedPack, { existing: firstImport.merged });
  assert.equal(thirdImport.ok, true);
  assert.equal(thirdImport.importedCount, 1);
  assert.equal(thirdImport.duplicateCount, 2);
  assert.equal(thirdImport.merged.length, 3);
  assert.equal(thirdImport.merged[0].name, 'New Frost');

  // 4. Cap enforcement: > 512 KiB rejected
  const overBytes = '{"schemaVersion":1,"items":[{"id":"x","name":"' + 'a'.repeat(MAX_THEME_PACK_BYTES + 128) + '","recipe":{}}]}';
  const tooLargeRes = parseThemePack(overBytes);
  assert.equal(tooLargeRes.ok, false);
  assert.equal(tooLargeRes.code, 'PACK_TOO_LARGE');

  // 5. Cap enforcement: > 50 items rejected
  const overItems = JSON.stringify({
    schemaVersion: 1,
    items: Array.from({ length: MAX_THEME_PACK_ITEMS + 1 }, (_, i) => ({
      id: `t-${i}`,
      name: `Theme ${i}`,
      recipe: { basePreset: 'imessage', surface: { blur: i % 24 } },
    })),
  });
  const tooManyRes = parseThemePack(overItems);
  assert.equal(tooManyRes.ok, false);
  assert.equal(tooManyRes.code, 'TOO_MANY_ITEMS');

  // 6. Prototype pollution rejection (top-level, item-level, and nested in recipe)
  for (const hostile of [
    '{"__proto__":{"abPackPolluted":true},"schemaVersion":1,"items":[{"id":"1","name":"x","recipe":{"basePreset":"imessage"}}]}',
    '{"schemaVersion":1,"items":[{"id":"1","name":"x","constructor":{"prototype":{"abPackPolluted":true}},"recipe":{"basePreset":"imessage"}}]}',
    '{"schemaVersion":1,"items":[{"id":"1","name":"x","recipe":{"basePreset":"imessage","surface":{"__proto__":{"abPackPolluted":true}}}}]}',
  ]) {
    const res = parseThemePack(hostile);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'PROTOTYPE_POLLUTION');
  }
  assert.equal(({}).abPackPolluted, undefined);

  // 7. Malformed JSON, unsupported schema, empty pack, and invalid recipe rejection
  assert.equal(parseThemePack('').code, 'EMPTY_INPUT');
  assert.equal(parseThemePack('{ broken json').code, 'PARSE_ERROR');
  assert.equal(parseThemePack('{"schemaVersion":2,"items":[]}').code, 'UNSUPPORTED_SCHEMA');
  assert.equal(parseThemePack('{"schemaVersion":1,"items":[]}').code, 'EMPTY_PACK');

  const allInvalid = parseThemePack(JSON.stringify({
    schemaVersion: 1,
    items: [
      { id: 'bad1', name: 'Bad Preset', recipe: { basePreset: 'does-not-exist' } },
      { id: 'bad2', name: 'Bad Image', recipe: { basePreset: 'imessage', backdrop: { ambient: 'wallpaper', wallpaper: 'javascript:alert(1)' } } },
    ],
  }));
  assert.equal(allInvalid.ok, false);
  assert.equal(allInvalid.code, 'INVALID_RECIPES');
  assert.equal(allInvalid.rejectedCount, 2);

  const partialInvalid = parseThemePack(JSON.stringify({
    schemaVersion: 1,
    items: [
      { id: 'good', name: 'Good Theme', recipe: r1 },
      { id: 'bad', name: 'Invalid Color', recipe: { basePreset: 'imessage', surface: { accent: 'not-a-hex' } } },
      { id: 'bad-key', name: 'Corrupt Unknown Key', recipe: { basePreset: 'imessage', corruptField: 42 } },
    ],
  }));
  assert.equal(partialInvalid.ok, true);
  assert.equal(partialInvalid.importedCount, 1);
  assert.equal(partialInvalid.rejectedCount, 2);
  assert.equal(partialInvalid.items[0].name, 'Good Theme');
  assert.equal(partialInvalid.rejected[0].name, 'Invalid Color');
  assert.equal(partialInvalid.rejected[1].name, 'Corrupt Unknown Key');
  assert.equal(partialInvalid.rejected[1].errors[0].code, 'UNKNOWN_KEY');
  assert.equal(partialInvalid.contrast.totalCount, 1);
  assert.ok(['AA', 'AAA'].includes(partialInvalid.contrast.grade));
  assert.ok(partialInvalid.contrast.minRatio >= 4.5);

  // Verify small valid PNG survives serialization within budget
  const smallPngPack = serializeThemePack([
    { id: 'tiny', name: 'Tiny Icon', recipe: { basePreset: 'imessage', mascot: { customAvatars: { gemini: { default: TINY_PNG } } } } },
  ]);
  assert.equal(smallPngPack.strippedMediaCount, 0);
  assert.equal(parseThemePack(smallPngPack.json).ok, true);
});

test('buildReadmeBadgeMarkdown: valid #r=v1. URL, Shields escaping, and sanitization of brackets/newlines/script schemes', async () => {
  const sample = normalizeRecipe({ basePreset: 'sakura-breeze', surface: { blur: 12, colorSource: 'custom', accent: '#e89bb4' } });
  const encoded = await encodeShareRecipe(sample);
  const shareUrl = 'https://fly-pluche.github.io/agent-bubbles/' + encoded.hash;

  // 1. Clean Markdown output with valid #r=v1. URL
  const md = buildReadmeBadgeMarkdown({
    themeName: 'Night Sakura Velvet',
    shareUrl,
    accentHex: '#e89bb4',
  });
  assert.equal(md.includes('\n'), false);
  assert.match(
    md,
    /^\[!\[Agent Bubbles: Night Sakura Velvet\]\(https:\/\/img\.shields\.io\/badge\/Agent%20Bubbles-Night%20Sakura%20Velvet-e89bb4\?style=flat-square\)\]\(https:\/\/fly-pluche\.github\.io\/agent-bubbles\/#r=v1\.[A-Za-z0-9_-]+\)$/,
  );

  // Extract linked URL and confirm #r=v1. decodes back to exact recipe
  const linkMatch = md.match(/\]\((https:\/\/[^)]+)\)$/);
  assert.ok(linkMatch);
  const decoded = await decodeShareRecipe(new URL(linkMatch[1]).hash);
  assert.deepEqual(decoded.recipe, sample);

  // 2. Shields.io hyphen & underscore escaping + hash-only input + 3-digit hex expansion
  const hyphenMd = buildReadmeBadgeMarkdown({
    themeName: 'Tokyo-Night_Storm',
    hash: encoded.hash,
    shareBase: 'https://studio.example.org/app/',
    accentHex: '#7af',
  });
  assert.ok(hyphenMd.includes('Tokyo--Night__Storm-77aaff?style=flat-square'));
  assert.ok(hyphenMd.endsWith('](https://studio.example.org/app/' + encoded.hash + ')'));

  // 3. Sanitization of Markdown injection (brackets, parens, newlines, HTML, script schemes)
  const hostileName = 'Evil ](https://evil.test)\r\n![xss](javascript:alert(1)) <script>alert(1)</script> `code` | vbscript:x | data:text/html,hi';
  const safeMd = buildReadmeBadgeMarkdown({
    themeName: hostileName,
    shareUrl,
    accentHex: 'not-a-color',
  });
  assert.equal(safeMd.includes('\n'), false);
  assert.equal(safeMd.includes('\r'), false);
  assert.doesNotMatch(safeMd, /javascript:|vbscript:|data:|<script/i);
  // Must have exact single outer badge link structure: [![...](https://img.shields.io/...)](https://...)
  const strictStructure = /^\[!\[([^\[\]()\r\n]+)\]\((https:\/\/img\.shields\.io\/badge\/[^()\s]+)\)\]\((https:\/\/[^()\s]+#r=v1\.[A-Za-z0-9_-]+)\)$/;
  assert.match(safeMd, strictStructure);
  assert.ok(safeMd.includes('-6355c4?style=flat-square'));

  // 4. Rejects disallowed schemes and invalid/missing #r=v1. URLs
  for (const badUrl of [
    'javascript:alert(1)#r=v1.abc',
    'vbscript:msgbox(1)#r=v1.abc',
    'data:text/html,<script>alert(1)</script>#r=v1.abc',
    'file:///etc/passwd#r=v1.abc',
    'https://user:pass@example.com/#r=v1.abc',
    'https://fly-pluche.github.io/agent-bubbles/',
    'https://fly-pluche.github.io/agent-bubbles/#r=v2.abc',
    'https://fly-pluche.github.io/agent-bubbles/#r=v1.abc\n[evil](https://evil.test)',
  ]) {
    assert.throws(() => buildReadmeBadgeMarkdown({ themeName: 'Safe', shareUrl: badUrl }), TypeError);
  }
  assert.throws(() => buildReadmeBadgeMarkdown({ themeName: 'Safe', hash: '#invalid' }), TypeError);
  assert.throws(() => buildReadmeBadgeMarkdown({ themeName: 'Safe' }), TypeError);

  // 5. Helper sanity checks
  assert.equal(sanitizeBadgeLabel('[]()\n\tjavascript:alert(1)', 'Fallback'), 'alert 1');
  assert.equal(sanitizeBadgeLabel('[]()\n\t', 'Fallback'), 'Fallback');
  assert.equal(normalizeHexColor('#AbC'), 'aabbcc');
  assert.equal(normalizeHexColor('invalid', '6355c4'), '6355c4');
  const metaLight = resolveReadmeBadgeMeta({ themeName: 'Cream', accentHex: '#fff5c0' });
  const metaDark = resolveReadmeBadgeMeta({ themeName: 'Space', accentHex: '#23173a' });
  assert.equal(metaLight.ink, '#161724');
  assert.equal(metaDark.ink, '#ffffff');
});

test('Studio E2E: ? Shortcuts modal, composer guard, ⌘K launch, My Themes .ab-pack.json round-trip, and Copy README Badge', browserRequired, async t => {
  const baseUrl = await startLocalStudio(t);
  const page = await openTestPage(t, baseUrl + '/', { monitor: true });
  await page.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent');

  await page.evaluate(`(() => {
    document.querySelector('[name=lang][value=en]').click();
    window.readRecipe = () => {
      const d = document.getElementById('recipe-source');
      const was = d.open;
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
      const parsed = JSON.parse(document.getElementById('json').textContent);
      if (!was) { d.open = false; d.dispatchEvent(new Event('toggle')); }
      return parsed;
    };
  })()`);

  // 1. Typing `?` inside #message chat composer does NOT open #shortcuts-dialog
  const composerGuard = await page.evaluate(`(() => {
    const msg = document.getElementById('message');
    msg.focus();
    const ev1 = new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true, cancelable: true });
    msg.dispatchEvent(ev1);
    const closedAfterComposer = !document.getElementById('shortcuts-dialog').open && !ev1.defaultPrevented;

    // Also verify <select> guard
    const sel = document.getElementById('target-host-top');
    sel.focus();
    const ev2 = new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true, cancelable: true });
    sel.dispatchEvent(ev2);
    const closedAfterSelect = !document.getElementById('shortcuts-dialog').open && !ev2.defaultPrevented;

    return { closedAfterComposer, closedAfterSelect };
  })()`);
  assert.deepEqual(composerGuard, { closedAfterComposer: true, closedAfterSelect: true });

  // 2. Pressing `?` outside inputs opens #shortcuts-dialog; Escape closes and restores focus
  const keyboardTrigger = await page.evaluate(`(() => {
    const btn = document.getElementById('open-shortcuts');
    btn.focus();
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true, cancelable: true }));
    const dlg = document.getElementById('shortcuts-dialog');
    const opened = {
      open: dlg.open,
      role: dlg.getAttribute('role'),
      modal: dlg.getAttribute('aria-modal'),
      title: document.getElementById('shortcuts-title').textContent,
      categories: [...dlg.querySelectorAll('[data-shortcut-category]')].map(n => n.dataset.shortcutCategory),
      inspectionItems: [...dlg.querySelectorAll('[data-shortcut-category="inspection"] [data-shortcut-item]')].map(n => n.dataset.shortcutItem),
      harmonyLabel: dlg.querySelector('[data-shortcut-item="harmony-lab"] .ab-sh-row-label')?.textContent,
      visionLabel: dlg.querySelector('[data-shortcut-item="vision-sim"] .ab-sh-row-label')?.textContent,
      exportLabel: dlg.querySelector('[data-shortcut-item="export-colors"] .ab-sh-row-label')?.textContent,
      importLabel: dlg.querySelector('[data-shortcut-item="import-ide"] .ab-sh-row-label')?.textContent,
      dualLabel: dlg.querySelector('[data-shortcut-item="dual-preview"] .ab-sh-row-label')?.textContent,
      packSectionPresent: Boolean(dlg.querySelector('#shortcuts-pack-section')),
      kbdCount: dlg.querySelectorAll('kbd').length,
    };
    // Pressing Escape closes modal and restores focus to #open-shortcuts
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    return {
      opened,
      closedAfterEsc: !dlg.open,
      restoredFocus: document.activeElement === btn,
    };
  })()`);
  assert.equal(keyboardTrigger.opened.open, true);
  assert.equal(keyboardTrigger.opened.role, 'dialog');
  assert.equal(keyboardTrigger.opened.modal, 'true');
  assert.equal(keyboardTrigger.opened.title, 'Keyboard Shortcuts');
  assert.deepEqual(keyboardTrigger.opened.categories, ['navigation', 'editing', 'inspection']);
  assert.ok(keyboardTrigger.opened.inspectionItems.includes('harmony-lab'));
  assert.ok(keyboardTrigger.opened.inspectionItems.includes('dual-preview'));
  assert.ok(keyboardTrigger.opened.inspectionItems.includes('vision-sim'));
  assert.ok(keyboardTrigger.opened.inspectionItems.includes('export-colors'));
  assert.ok(keyboardTrigger.opened.inspectionItems.includes('import-ide'));
  assert.match(keyboardTrigger.opened.harmonyLabel, /Seed Color Harmony Lab/);
  assert.match(keyboardTrigger.opened.visionLabel, /Color Vision Simulator \(CVD\)/);
  assert.match(keyboardTrigger.opened.dualLabel, /Dual Dark \+ Light Preview/);
  assert.match(keyboardTrigger.opened.exportLabel, /12 Formats/);
  assert.match(keyboardTrigger.opened.importLabel, /7 Formats/);
  assert.equal(keyboardTrigger.opened.packSectionPresent, true);
  assert.ok(keyboardTrigger.opened.kbdCount >= 22);
  assert.equal(keyboardTrigger.closedAfterEsc, true);
  assert.equal(keyboardTrigger.restoredFocus, true);

  // 2a. Clicking Seed Color Harmony Lab inside ? Shortcuts opens live #harmony-lab-dialog cleanly
  const harmonyFromHelp = await page.evaluate(`(() => {
    document.getElementById('open-shortcuts').click();
    document.querySelector('#shortcuts-dialog [data-shortcut-launch="harmony-lab"]').click();
    const shortcutsClosed = !document.getElementById('shortcuts-dialog').open;
    const harmonyOpen = Boolean(document.getElementById('harmony-lab-dialog')?.open);
    document.getElementById('harmony-lab-close')?.click();
    return { shortcutsClosed, harmonyOpen };
  })()`);
  assert.deepEqual(harmonyFromHelp, { shortcutsClosed: true, harmonyOpen: true });

  // 2b. Clicking Dual Dark + Light Preview inside ? Shortcuts toggles live Dual-Mode Preview cleanly
  const dualFromHelp = await page.evaluate(`(() => {
    document.getElementById('open-shortcuts').click();
    document.querySelector('#shortcuts-dialog [data-shortcut-launch="dual-preview"]').click();
    const closedAfterLaunch = !document.getElementById('shortcuts-dialog').open;
    const dualActive = Boolean(document.getElementById('dual-preview-pane'))
      && document.getElementById('toggle-dual-preview').getAttribute('aria-pressed') === 'true';
    // Toggle off via Shortcuts again to verify round-trip
    document.getElementById('open-shortcuts').click();
    document.querySelector('#shortcuts-dialog [data-shortcut-launch="dual-preview"]').click();
    const dualClosed = document.getElementById('dual-preview-pane') === null
      && document.getElementById('toggle-dual-preview').getAttribute('aria-pressed') === 'false';
    return { closedAfterLaunch, dualActive, dualClosed };
  })()`);
  assert.deepEqual(dualFromHelp, {
    closedAfterLaunch: true,
    dualActive: true,
    dualClosed: true,
  });

  // 3. Pressing `?` while another dialog (#ab-cmdk-dialog) is open does NOT open #shortcuts-dialog;
  //    launching Shortcuts via ⌘K in EN & ZH works cleanly!
  const cmdkLaunch = await page.evaluate(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }));
    const cmdkOpen = document.getElementById('ab-cmdk-dialog').open;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true, cancelable: true }));
    const blockedByCmdk = !document.getElementById('shortcuts-dialog').open;

    const input = document.getElementById('ab-cmdk-input');
    input.value = 'Keyboard shortcuts';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const openedFromCmdk = document.getElementById('shortcuts-dialog').open && !document.getElementById('ab-cmdk-dialog').open;
    document.getElementById('shortcuts-close').click();

    // Switch to ZH and launch via Ctrl+K ("快捷键一览")
    document.querySelector('[name=lang][value=zh]').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    input.value = '快捷键一览';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const zhTitle = document.getElementById('shortcuts-title').textContent;
    const zhHarmonyLabel = document.querySelector('#shortcuts-dialog [data-shortcut-item="harmony-lab"] .ab-sh-row-label')?.textContent;
    const zhDualLabel = document.querySelector('#shortcuts-dialog [data-shortcut-item="dual-preview"] .ab-sh-row-label')?.textContent;
    const zhVisionLabel = document.querySelector('#shortcuts-dialog [data-shortcut-item="vision-sim"] .ab-sh-row-label')?.textContent;
    const zhExportLabel = document.querySelector('#shortcuts-dialog [data-shortcut-item="export-colors"] .ab-sh-row-label')?.textContent;
    const zhImportLabel = document.querySelector('#shortcuts-dialog [data-shortcut-item="import-ide"] .ab-sh-row-label')?.textContent;
    const zhOpen = document.getElementById('shortcuts-dialog').open;
    // Backdrop click closes dialog
    document.getElementById('shortcuts-dialog').click();
    const closedByBackdrop = !document.getElementById('shortcuts-dialog').open;
    document.querySelector('[name=lang][value=en]').click();
    return { cmdkOpen, blockedByCmdk, openedFromCmdk, zhOpen, zhTitle, zhHarmonyLabel, zhDualLabel, zhVisionLabel, zhExportLabel, zhImportLabel, closedByBackdrop };
  })()`);
  assert.deepEqual(cmdkLaunch, {
    cmdkOpen: true,
    blockedByCmdk: true,
    openedFromCmdk: true,
    zhOpen: true,
    zhTitle: '快捷键一览',
    zhHarmonyLabel: '种子色和谐实验室 (OKLCH)',
    zhDualLabel: '深浅同屏预览 (Dark + Light)',
    zhVisionLabel: '色觉无障碍模拟 (CVD)',
    zhExportLabel: '导出 12 大生态配色',
    zhImportLabel: '导入 IDE / 终端主题（7 种格式）',
    closedByBackdrop: true,
  });

  // 4. My Themes .ab-pack.json Export -> Transfer to fresh Studio -> Import round-trip + dedupe + hostile rejection
  const exported = await page.evaluate(`(async () => {
    // Initially empty -> export-pack disabled
    const initialDisabled = document.getElementById('export-pack').disabled;

    // Save 2 distinct themes via local Studio Save theme
    document.querySelector('[data-featured="night-sakura-velvet"]').click();
    await new Promise(r => setTimeout(r, 80));
    document.getElementById('save-recipe').click();
    for (let i = 0; i < 80 && document.getElementById('save-recipe').disabled; i++) await new Promise(r => setTimeout(r, 25));

    document.querySelector('[data-featured="retro-arcade-pop"]').click();
    await new Promise(r => setTimeout(r, 80));
    document.getElementById('save-recipe').click();
    for (let i = 0; i < 80 && document.getElementById('save-recipe').disabled; i++) await new Promise(r => setTimeout(r, 25));

    const enabledAfterSave = !document.getElementById('export-pack').disabled;

    // Spy on download Blob when clicking Export Pack
    let exportedText = '';
    let exportedName = '';
    const origCreate = URL.createObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    try {
      URL.createObjectURL = blob => {
        blob.text().then(t => { exportedText = t; });
        return origCreate(blob);
      };
      HTMLAnchorElement.prototype.click = function () { exportedName = this.download; };
      document.getElementById('export-pack').click();
      for (let i = 0; i < 50 && !exportedText; i++) await new Promise(r => setTimeout(r, 15));
    } finally {
      URL.createObjectURL = origCreate;
      HTMLAnchorElement.prototype.click = origClick;
    }

    const exportedPack = JSON.parse(exportedText);
    const exportNotice = document.getElementById('notice').textContent;
    return {
      initialDisabled,
      enabledAfterSave,
      exportedName,
      exportedText,
      schemaVersion: exportedPack.schemaVersion,
      generator: exportedPack.generator,
      exportedCount: exportedPack.items.length,
      exportNotice,
    };
  })()`);

  assert.equal(exported.initialDisabled, true);
  assert.equal(exported.enabledAfterSave, true);
  assert.equal(exported.exportedName, 'agent-bubbles-themes.ab-pack.json');
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.generator, 'agent-bubbles-studio');
  assert.equal(exported.exportedCount, 2);
  assert.match(exported.exportNotice, /Exported 2 themes/);

  // Open a clean second Studio session (simulating another machine/browser) and import the exported pack!
  const recipientUrl = await startLocalStudio(t);
  const recipientPage = await openTestPage(t, recipientUrl + '/', { monitor: true });
  await recipientPage.waitFor('document.querySelectorAll("#featured-strip .swatch").length === ' + THEME_PAGES.length + ' && document.querySelector("#command").textContent');
  await recipientPage.evaluate('document.querySelector("[name=lang][value=en]").click()');

  const importRoundTrip = await recipientPage.evaluate(`(async () => {
    const startDisabled = document.getElementById('export-pack').disabled;
    const fileInput = document.getElementById('pack-file');

    // Import the 2-theme exported pack
    const dt1 = new DataTransfer();
    dt1.items.add(new File([${JSON.stringify(exported.exportedText)}], 'my-collection.ab-pack.json', { type: 'application/json' }));
    fileInput.files = dt1.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 60 && !document.getElementById('notice').textContent.includes('Imported 2'); i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const importNotice1 = document.getElementById('notice').textContent;
    const cardsAfterImport = document.querySelectorAll('#my-theme-strip .my-theme-card').length;
    const exportEnabledAfterImport = !document.getElementById('export-pack').disabled;
    const historyAfterImport = JSON.parse(localStorage.getItem('agent-bubbles.studio.history') || '[]');

    // Click an imported card and confirm it applies to Studio
    document.querySelector('#my-theme-strip .my-theme-card').click();
    const switchedNotice = document.getElementById('notice').textContent;

    // Re-importing same pack deduplicates cleanly (0 new imported)
    const dt2 = new DataTransfer();
    dt2.items.add(new File([${JSON.stringify(exported.exportedText)}], 'my-collection.ab-pack.json', { type: 'application/json' }));
    fileInput.files = dt2.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 60 && !document.getElementById('notice').textContent.includes('already in My Themes'); i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const importNoticeDup = document.getElementById('notice').textContent;
    const historyAfterDup = JSON.parse(localStorage.getItem('agent-bubbles.studio.history') || '[]');

    // Importing mixed pack (1 valid + 1 corrupted recipe) via Shortcuts modal validates with validateRecipe,
    // rejects/reports corrupted entry cleanly while importing valid ones, and shows live WCAG badge!
    const mixedWithBad = JSON.stringify({
      schemaVersion: 1,
      generator: 'agent-bubbles-studio',
      exportedAt: '2026-12-13T00:00:00.000Z',
      items: [
        { id: 'fresh-snow', name: 'Alpine Frost', recipe: { basePreset: 'winter-snow', surface: { blur: 10, opacity: 0.9 } } },
        { id: 'corrupt-1', name: 'Broken Accent', recipe: { basePreset: 'imessage', surface: { accent: 'not-a-hex' } } },
      ],
    });
    document.getElementById('open-shortcuts').click();
    const modalInput = document.getElementById('shortcuts-pack-file');
    const dtMixed = new DataTransfer();
    dtMixed.items.add(new File([mixedWithBad], 'mixed-check.ab-pack.json', { type: 'application/json' }));
    modalInput.files = dtMixed.files;
    modalInput.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 60 && !document.getElementById('shortcuts-pack-rejected'); i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const modalWcagBadge = document.getElementById('shortcuts-pack-wcag')?.textContent || '';
    const modalWcagGrade = document.getElementById('shortcuts-pack-wcag')?.dataset?.grade || '';
    const modalPackSummary = document.getElementById('shortcuts-pack-summary')?.textContent || '';
    const modalRejectedText = document.getElementById('shortcuts-pack-rejected')?.textContent || '';
    const modalChipCount = document.querySelectorAll('#shortcuts-pack-items .ab-sh-pack-chip').length;
    const hostPackPillText = document.getElementById('pack-wcag-badge')?.textContent || '';
    const hostPackPillGrade = document.getElementById('pack-wcag-badge')?.dataset?.grade || '';
    document.getElementById('shortcuts-close').click();

    // Importing hostile prototype-pollution pack fails safely
    const dtHostile = new DataTransfer();
    dtHostile.items.add(new File(
      ['{"__proto__":{"e2ePolluted":true},"schemaVersion":1,"items":[{"id":"1","name":"Evil","recipe":{"basePreset":"imessage"}}]}'],
      'evil.ab-pack.json',
      { type: 'application/json' },
    ));
    fileInput.files = dtHostile.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 60 && !document.getElementById('notice').textContent.includes('failed'); i++) {
      await new Promise(r => setTimeout(r, 20));
    }
    const hostileNotice = document.getElementById('notice').textContent;
    const hostileTone = document.getElementById('notice').dataset.tone;

    return {
      startDisabled,
      importNotice1,
      cardsAfterImport,
      exportEnabledAfterImport,
      historyCountAfterImport: historyAfterImport.length,
      switchedNotice,
      importNoticeDup,
      historyCountAfterDup: historyAfterDup.length,
      modalWcagBadge,
      modalWcagGrade,
      modalPackSummary,
      modalRejectedText,
      modalChipCount,
      hostPackPillText,
      hostPackPillGrade,
      hostileNotice,
      hostileTone,
      polluted: ({}).e2ePolluted === true,
    };
  })()`);

  assert.equal(importRoundTrip.startDisabled, true);
  assert.match(importRoundTrip.importNotice1, /Imported 2 themes from my-collection\.ab-pack\.json/);
  assert.equal(importRoundTrip.cardsAfterImport, 2);
  assert.equal(importRoundTrip.exportEnabledAfterImport, true);
  assert.equal(importRoundTrip.historyCountAfterImport, 2);
  assert.match(importRoundTrip.switchedNotice, /Switched to saved theme/);
  assert.match(importRoundTrip.importNoticeDup, /already in My Themes/);
  assert.equal(importRoundTrip.historyCountAfterDup, 2);
  assert.ok(['AA', 'AAA'].includes(importRoundTrip.modalWcagGrade));
  assert.match(importRoundTrip.modalWcagBadge, /WCAG (AA|AAA) · \d+\.\d:1/);
  assert.match(importRoundTrip.modalPackSummary, /mixed-check\.ab-pack\.json · 1 valid theme · 1\/1 WCAG AA\+ · 1 invalid skipped/);
  assert.match(importRoundTrip.modalRejectedText, /Broken Accent/);
  assert.equal(importRoundTrip.modalChipCount, 1);
  assert.ok(['AA', 'AAA'].includes(importRoundTrip.hostPackPillGrade));
  assert.match(importRoundTrip.hostPackPillText, /1 valid · WCAG (AA|AAA)/);
  assert.match(importRoundTrip.hostileNotice, /Theme pack import failed/);
  assert.equal(importRoundTrip.hostileTone, 'warning');
  assert.equal(importRoundTrip.polluted, false);
  assert.deepEqual(recipientPage.errors, []);

  // 5. Copy GitHub README Badge button + README Badge tab (zero external <img> calls!)
  const badgeCheck = await page.evaluate(`(async () => {
    document.querySelector('[data-featured="night-sakura-velvet"]').click();
    await new Promise(r => setTimeout(r, 80));
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { copied = text; } },
    });
    document.getElementById('copy-readme-badge').click();
    for (let i = 0; i < 80 && !copied; i++) await new Promise(r => setTimeout(r, 20));

    // Also inspect #tab-badge panel & zero external img tags
    document.getElementById('tab-badge').click();
    for (let i = 0; i < 80 && !document.getElementById('badge-code').textContent; i++) await new Promise(r => setTimeout(r, 20));
    const panelVisible = !document.getElementById('panel-badge').hidden;
    const panelCode = document.getElementById('badge-code').textContent;
    const externalImgs = document.getElementById('panel-badge').querySelectorAll('img').length;
    const previewRight = document.getElementById('badge-preview-right').textContent;
    return { copied, panelVisible, panelCode, externalImgs, previewRight };
  })()`);

  assert.equal(badgeCheck.panelVisible, true);
  assert.equal(badgeCheck.externalImgs, 0);
  assert.equal(badgeCheck.copied, badgeCheck.panelCode);
  assert.equal(badgeCheck.previewRight, 'Night Sakura Velvet');
  assert.match(
    badgeCheck.copied,
    /^\[!\[Agent Bubbles: Night Sakura Velvet\]\(https:\/\/img\.shields\.io\/badge\/Agent%20Bubbles-Night%20Sakura%20Velvet-[0-9a-f]{6}\?style=flat-square\)\]\(https:\/\/fly-pluche\.github\.io\/agent-bubbles\/#r=v1\.[A-Za-z0-9_-]+\)$/,
  );

  const badgeUrl = badgeCheck.copied.match(/\]\((https:\/\/[^)]+)\)$/)[1];
  const decodedBadge = await decodeShareRecipe(new URL(badgeUrl).hash);
  const expectedSakura = normalizeRecipe(JSON.parse(await readFile(resolve('examples/recipes/night-sakura-velvet.json'), 'utf8')), { strict: true });
  assert.deepEqual(decodedBadge.recipe, expectedSakura);

  assert.deepEqual(page.errors, []);
});

test('Online Studio build:studio passes strict CSP and Shortcuts modal + Pack/Badge UI have zero horizontal overflow across 320/390/1280/1440 in dark & light and EN & ZH + forced-colors: active', browserRequired, async t => {
  const out = await tempDir(t, 'ab-shortcuts-online-');
  const { files } = await buildStudio({ out, shareBase: '' });
  for (const required of [
    'playground/shortcuts-help.mjs',
    'playground/shortcuts-help.css',
  ]) {
    assert.ok(files.includes(required), `Online Studio build missing ${required}`);
  }

  const { url, httpErrors } = await serveBuiltSite(t, out, '/agent-bubbles/');
  const host = await openTestPage(t, url, { monitor: true });
  await host.waitFor('document.getElementById("open-shortcuts") && document.getElementById("shortcuts-dialog")');

  const studioPath = new URL(url).pathname;
  const matrix = [];
  for (const width of [320, 390, 1280, 1440]) {
    for (const mode of ['dark', 'light']) {
      for (const lang of ['en', 'zh']) {
        const row = await host.evaluate(`(async () => {
          const frame = document.createElement('iframe');
          frame.style.cssText = 'position:fixed;left:0;top:0;height:860px;border:0;width:${width}px';
          frame.src = ${JSON.stringify(studioPath)};
          document.body.append(frame);
          await new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
          const doc = frame.contentDocument;
          for (let i = 0; i < 200 && !doc.getElementById('shortcuts-dialog'); i++) {
            await new Promise(r => setTimeout(r, 25));
          }
          doc.querySelector('[name=lang][value=${lang}]').click();
          doc.querySelector('[name=mode][value=${mode}]').click();
          doc.getElementById('tab-badge').click();
          for (let i = 0; i < 80 && !doc.getElementById('badge-code').textContent; i++) {
            await new Promise(r => setTimeout(r, 25));
          }
          const closedPageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;

          // Open Shortcuts modal via ? key
          doc.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true, bubbles: true, cancelable: true }));
          const dlg = doc.getElementById('shortcuts-dialog');
          const body = dlg.querySelector('.ab-sh-body');
          const rect = dlg.getBoundingClientRect();
          const openPageOverflow = doc.documentElement.scrollWidth - doc.documentElement.clientWidth;
          const dialogOverflow = dlg.scrollWidth - dlg.clientWidth;
          const bodyOverflow = body.scrollWidth - body.clientWidth;
          const open = dlg.open;

          frame.remove();
          return {
            width: ${width},
            mode: ${JSON.stringify(mode)},
            lang: ${JSON.stringify(lang)},
            open,
            closedPageOverflow,
            openPageOverflow,
            dialogOverflow,
            bodyOverflow,
            fitsViewport: rect.width <= ${width} && rect.left >= -1 && rect.right <= ${width} + 1,
          };
        })()`);
        matrix.push(row);
      }
    }
  }

  for (const row of matrix) {
    assert.equal(row.open, true, `Shortcuts dialog did not open at ${row.width}px ${row.mode} ${row.lang}`);
    assert.ok(row.closedPageOverflow <= 1, `Closed page overflow at ${row.width}px ${row.mode} ${row.lang}: +${row.closedPageOverflow}px`);
    assert.ok(row.openPageOverflow <= 1, `Open page overflow at ${row.width}px ${row.mode} ${row.lang}: +${row.openPageOverflow}px`);
    assert.ok(row.dialogOverflow <= 1, `Shortcuts dialog overflow at ${row.width}px ${row.mode} ${row.lang}: +${row.dialogOverflow}px`);
    assert.ok(row.bodyOverflow <= 1, `Shortcuts body overflow at ${row.width}px ${row.mode} ${row.lang}: +${row.bodyOverflow}px`);
    assert.equal(row.fitsViewport, true, `Shortcuts dialog exceeded viewport at ${row.width}px ${row.mode} ${row.lang}`);
  }

  // Verify forced-colors: active keeps Shortcuts modal, WCAG pack badge & buttons crisp with visible borders
  const targets = await (await fetch(`http://127.0.0.1:${host.debuggingPort}/json/list`)).json();
  const target = targets.find(item => item.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(resolveOpen => ws.addEventListener('open', resolveOpen, { once: true }));
  await new Promise((resolveReq, rejectReq) => {
    const id = 1;
    const onMsg = event => {
      const msg = JSON.parse(event.data);
      if (msg.id !== id) return;
      ws.removeEventListener('message', onMsg);
      if (msg.error) rejectReq(new Error(msg.error.message));
      else resolveReq(msg.result);
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({
      id,
      method: 'Emulation.setEmulatedMedia',
      params: {
        features: [
          { name: 'forced-colors', value: 'active' },
          { name: 'prefers-color-scheme', value: 'dark' },
        ],
      },
    }));
  });
  t.after(() => ws.close());

  const forcedReport = await host.evaluate(`(() => {
    const bw = el => {
      if (!el) return 0;
      const s = getComputedStyle(el);
      return Math.max(
        parseFloat(s.borderTopWidth) || 0,
        parseFloat(s.borderRightWidth) || 0,
        parseFloat(s.borderBottomWidth) || 0,
        parseFloat(s.borderLeftWidth) || 0,
      );
    };
    document.getElementById('open-shortcuts').click();
    const dlg = document.getElementById('shortcuts-dialog');
    const packSection = document.getElementById('shortcuts-pack-section');
    const wcagBadge = document.getElementById('shortcuts-pack-wcag');
    const importBtn = document.getElementById('shortcuts-pack-import');
    const res = {
      forcedMatches: matchMedia('(forced-colors: active)').matches,
      dlgBorder: bw(dlg),
      packSectionBorder: bw(packSection),
      wcagBadgeBorder: bw(wcagBadge),
      importBtnBorder: bw(importBtn),
      overflow: dlg.scrollWidth - dlg.clientWidth,
    };
    document.getElementById('shortcuts-close').click();
    return res;
  })()`);
  assert.equal(forcedReport.forcedMatches, true);
  assert.ok(forcedReport.dlgBorder >= 2);
  assert.ok(forcedReport.packSectionBorder >= 1);
  assert.ok(forcedReport.wcagBadgeBorder >= 1);
  assert.ok(forcedReport.importBtnBorder >= 1);
  assert.ok(forcedReport.overflow <= 1);

  assert.deepEqual([...host.errors, ...httpErrors], []);
});

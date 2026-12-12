import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  parseHexColor,
  relativeLuminance,
  contrastRatio,
  auditRecipeContrast,
  suggestReadableAccent,
} from '../src/core/contrast.mjs';
import { BUILTIN_PRESETS, normalizeRecipe } from '../src/core/recipe.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';

const examplesDir = new URL('../examples/recipes/', import.meta.url);

test('contrast.mjs and its full ESM import graph contain zero node:* imports (browser-safe)', async () => {
  const visited = new Set();
  const queue = [new URL('../src/core/contrast.mjs', import.meta.url)];
  while (queue.length) {
    const fileUrl = queue.shift();
    if (visited.has(fileUrl.href)) continue;
    visited.add(fileUrl.href);
    const source = await readFile(fileUrl, 'utf8');
    const imports = [...source.matchAll(/\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map(m => m[1]);
    for (const specifier of imports) {
      assert.ok(!specifier.startsWith('node:'), `${fileUrl.pathname} must not import ${specifier}`);
      if (specifier.startsWith('.')) queue.push(new URL(specifier, fileUrl));
    }
  }
  assert.ok(visited.size >= 4, 'Expected to traverse contrast.mjs and its core dependencies');
});

test('parseHexColor handles 3, 4, 6, and 8-digit hex colors and rejects invalid inputs', () => {
  assert.deepEqual(parseHexColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseHexColor('#000'), { r: 0, g: 0, b: 0, a: 1 });
  assert.deepEqual(parseHexColor('  #09C  '), { r: 0, g: 153, b: 204, a: 1 });
  assert.deepEqual(parseHexColor('#09c8'), { r: 0, g: 153, b: 204, a: 0x88 / 255 });
  assert.deepEqual(parseHexColor('#0000'), { r: 0, g: 0, b: 0, a: 0 });
  assert.deepEqual(parseHexColor('#ffff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseHexColor('#5b6cff'), { r: 91, g: 108, b: 255, a: 1 });
  assert.deepEqual(parseHexColor('#5B6CFF80'), { r: 91, g: 108, b: 255, a: 0x80 / 255 });
  assert.deepEqual(parseHexColor('#12345600'), { r: 18, g: 52, b: 86, a: 0 });
  assert.deepEqual(parseHexColor('#123456ff'), { r: 18, g: 52, b: 86, a: 1 });

  for (const invalid of [
    '', '#', '#1', '#12', '#12345', '#1234567', '#123456789',
    '#ggg', '#12345z', 'ffffff', 'rgb(0,0,0)', null, undefined, 0xffffff, {}, [],
  ]) {
    assert.equal(parseHexColor(invalid), null, `Expected null for ${String(invalid)}`);
  }
});

test('relativeLuminance and contrastRatio match exact WCAG 2.1 math and alpha compositing', () => {
  assert.equal(relativeLuminance('#000000'), 0);
  assert.equal(relativeLuminance('#ffffff'), 1);
  assert.equal(relativeLuminance('#fff'), 1);
  assert.ok(Math.abs(relativeLuminance('#ff0000') - 0.2126) < 1e-12);
  assert.ok(Math.abs(relativeLuminance('#00ff00') - 0.7152) < 1e-12);
  assert.ok(Math.abs(relativeLuminance('#0000ff') - 0.0722) < 1e-12);

  // Linear vs gamma branch boundary around sRGB = 0.04045 (10/255 = 0.039216 vs 11/255 = 0.043137).
  assert.ok(Math.abs(relativeLuminance('#0a0a0a') - (10 / 255) / 12.92) < 1e-12);
  assert.ok(Math.abs(relativeLuminance('#0b0b0b') - (((11 / 255) + 0.055) / 1.055) ** 2.4) < 1e-12);
  assert.equal(relativeLuminance({ r: 255, g: 255, b: 255 }), 1);
  assert.ok(Math.abs(relativeLuminance('#00000080', '#ffffff') - relativeLuminance({ r: 127, g: 127, b: 127 })) < 0.01);

  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#fff', '#000'), 21);
  assert.equal(contrastRatio('#5b6cff', '#5b6cff'), 1);
  assert.equal(contrastRatio('#3a4ce8', '#f5fbff'), contrastRatio('#f5fbff', '#3a4ce8'));

  // Famous WCAG 2.1 AA / AAA gray boundaries against white.
  assert.ok(contrastRatio('#767676', '#ffffff') >= 4.5 && contrastRatio('#767676', '#ffffff') < 4.6);
  assert.ok(contrastRatio('#777777', '#ffffff') < 4.5 && contrastRatio('#777777', '#ffffff') > 4.4);
  assert.ok(contrastRatio('#595959', '#ffffff') >= 7.0 && contrastRatio('#595959', '#ffffff') < 7.1);

  // 4-digit and 8-digit hex alpha compositing.
  assert.equal(contrastRatio('#00000000', '#ffffff'), 1);
  assert.equal(contrastRatio('#000000ff', '#ffffffff'), 21);
  assert.equal(contrastRatio('#0008', '#fff'), contrastRatio('#00000088', '#ffffff'));
  const halfBlackOnWhite = contrastRatio('#00000080', '#ffffff');
  assert.ok(halfBlackOnWhite > 3.9 && halfBlackOnWhite < 4.05);
  const halfWhiteOnBlack = contrastRatio('#ffffff80', '#000000');
  assert.ok(halfWhiteOnBlack > 5.2 && halfWhiteOnBlack < 5.4);
  const translucentBgDark = contrastRatio('#ffffff', '#00000080', { backdrop: '#000000' });
  assert.equal(translucentBgDark, 21);

  assert.throws(() => relativeLuminance('not-a-hex'), TypeError);
  assert.throws(() => relativeLuminance({ r: 300, g: 0, b: 0 }), TypeError);
  assert.throws(() => contrastRatio('#12345', '#ffffff'), TypeError);
  assert.throws(() => contrastRatio('#ffffff', null), TypeError);
});

test('suggestReadableAccent reaches >= minRatio across difficult accents, surfaces, and hex formats', () => {
  // Already readable colors stay unchanged (normalized to 6-digit lowercase hex).
  assert.equal(suggestReadableAccent('#1D4ED8', '#ffffff'), '#1d4ed8');
  assert.equal(suggestReadableAccent('#000', '#fff'), '#000000');
  assert.equal(suggestReadableAccent('#a5b4fc', '#141932'), '#a5b4fc');

  // Yellow on white -> darkened readable olive-gold preserving yellow hue (R == G > B).
  const yellowFix = suggestReadableAccent('#ffff00', '#ffffff');
  assert.match(yellowFix, /^#[0-9a-f]{6}$/);
  assert.ok(contrastRatio(yellowFix, '#ffffff') >= 4.5);
  const yellowRgb = parseHexColor(yellowFix);
  assert.ok(yellowRgb.r > yellowRgb.b && yellowRgb.g > yellowRgb.b);

  // 3-digit & 8-digit hex inputs.
  const shortFix = suggestReadableAccent('#ff0', '#fff', { minRatio: 7 });
  assert.ok(contrastRatio(shortFix, '#ffffff') >= 7);
  const alphaFix = suggestReadableAccent('#ffff0080', '#ffffff');
  assert.match(alphaFix, /^#[0-9a-f]{6}$/);
  assert.ok(contrastRatio(alphaFix, '#ffffff') >= 4.5);
  const transparentFix = suggestReadableAccent('#00000000', '#ffffff');
  assert.ok(contrastRatio(transparentFix, '#ffffff') >= 4.5);

  // Dark purple on dark bg -> lightened readable lavender preserving purple hue (B > R > G).
  const purpleFix = suggestReadableAccent('#2d1b4e', '#141932');
  assert.match(purpleFix, /^#[0-9a-f]{6}$/);
  assert.ok(contrastRatio(purpleFix, '#141932') >= 4.5);
  const purpleRgb = parseHexColor(purpleFix);
  assert.ok(purpleRgb.b > purpleRgb.r && purpleRgb.r > purpleRgb.g);

  // Exhaustive matrix including mid-gray #808080 and critical-luminance #767676:
  // minRatio = 4.5 is mathematically achievable against every sRGB surface.
  const accents = ['#ffff00', '#ff0000', '#00ff00', '#0000ff', '#2d1b4e', '#808080', '#ffffff', '#000000', '#5b6cff', '#f4ad45'];
  const surfaces = ['#ffffff', '#000000', '#262937', '#141932', '#f5fbff', '#808080', '#767676', '#777777', '#cccccc', '#333333'];
  for (const accent of accents) {
    for (const surface of surfaces) {
      const fixed = suggestReadableAccent(accent, surface, { minRatio: 4.5 });
      assert.match(fixed, /^#[0-9a-f]{6}$/);
      assert.ok(
        contrastRatio(fixed, surface) >= 4.5,
        `Expected ${fixed} on ${surface} (from ${accent}) to reach >= 4.5, got ${contrastRatio(fixed, surface)}`,
      );
    }
  }

  // Unachievable target (15:1 on mid-gray #808080) returns highest-contrast fallback (#000000).
  assert.equal(suggestReadableAccent('#808080', '#808080', { minRatio: 15 }), '#000000');

  assert.throws(() => suggestReadableAccent('bad', '#ffffff'), TypeError);
  assert.throws(() => suggestReadableAccent('#5b6cff', 'bad'), TypeError);
  assert.throws(() => suggestReadableAccent('#5b6cff', '#ffffff', { minRatio: 0.5 }), RangeError);
  assert.throws(() => suggestReadableAccent('#5b6cff', '#ffffff', { minRatio: 22 }), RangeError);
});

test('auditRecipeContrast passes sensibly on all 7 builtin presets and all 20 featured recipes', async () => {
  assert.equal(Object.keys(BUILTIN_PRESETS).length, 7);
  for (const presetId of Object.keys(BUILTIN_PRESETS)) {
    const report = auditRecipeContrast({ basePreset: presetId });
    assert.equal(report.ok, true, `Preset ${presetId} should pass WCAG AA (minRatio=${report.minRatio})`);
    assert.ok(['AA', 'AAA'].includes(report.grade), `Preset ${presetId} grade was ${report.grade}`);
    assert.ok(report.minRatio >= 4.5, `Preset ${presetId} minRatio=${report.minRatio}`);
    assert.deepEqual(report.modes, ['light', 'dark']);
    assert.equal(report.suggestions.length, 0);
    for (const check of report.checks) {
      assert.equal(check.ratio, contrastRatio(check.foreground, check.background));
      assert.equal(check.pass, true);
    }
    assert.equal(report.minRatio, Math.min(...report.checks.map(c => c.ratio)));
  }

  assert.equal(THEME_PAGES.length, 20);
  for (const page of THEME_PAGES) {
    const raw = page.preset
      ? { basePreset: page.id, mode: 'auto', status: 'auto', persona: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(await readFile(new URL(page.id + '.json', examplesDir), 'utf8'));
    const report = auditRecipeContrast(raw);
    assert.equal(report.ok, true, `Theme ${page.id} should pass WCAG AA (minRatio=${report.minRatio})`);
    assert.ok(['AA', 'AAA'].includes(report.grade), `Theme ${page.id} grade was ${report.grade}`);
    assert.ok(report.minRatio >= 4.5, `Theme ${page.id} minRatio=${report.minRatio}`);
    assert.equal(report.suggestions.length, 0);
    const roles = new Set(report.checks.map(c => c.role));
    assert.ok(roles.has('user') && roles.has('assistant') && roles.has('composer'));
  }
});

test('auditRecipeContrast flags low-contrast custom accents, opacities, and bindings with working fixes', () => {
  // Yellow custom accent on light mode fails and its suggestion fixes the recipe cleanly.
  const yellowLight = auditRecipeContrast(
    { basePreset: 'imessage', surface: { colorSource: 'custom', accent: '#ffff00' } },
    { mode: 'light' },
  );
  assert.equal(yellowLight.ok, false);
  assert.equal(yellowLight.grade, 'FAIL');
  assert.ok(yellowLight.minRatio < 2);
  const yellowSuggestion = yellowLight.suggestions.find(s => s.property === 'surface.accent');
  assert.ok(yellowSuggestion, 'Expected suggestion for surface.accent');
  assert.ok(yellowSuggestion.suggestedRatio >= 4.5);
  assert.equal(contrastRatio(yellowSuggestion.suggested, yellowSuggestion.surface), yellowSuggestion.suggestedRatio);
  const yellowFixed = auditRecipeContrast(
    { basePreset: 'imessage', surface: { colorSource: 'custom', accent: yellowSuggestion.suggested } },
    { mode: 'light' },
  );
  assert.equal(yellowFixed.ok, true);
  assert.ok(['AA', 'AAA'].includes(yellowFixed.grade));
  assert.ok(yellowFixed.minRatio >= 4.5);

  // Dark purple custom accent on dark mode fails and its suggestion fixes the recipe cleanly.
  const purpleDark = auditRecipeContrast(
    { basePreset: 'cyber-neon', surface: { colorSource: 'custom', accent: '#2d1b4e' } },
    { mode: 'dark' },
  );
  assert.equal(purpleDark.ok, false);
  assert.equal(purpleDark.grade, 'FAIL');
  assert.ok(purpleDark.minRatio < 2);
  const purpleSuggestion = purpleDark.suggestions.find(s => s.property === 'surface.accent');
  assert.ok(purpleSuggestion);
  assert.ok(purpleSuggestion.suggestedRatio >= 4.5);
  const purpleFixed = auditRecipeContrast(
    { basePreset: 'cyber-neon', surface: { colorSource: 'custom', accent: purpleSuggestion.suggested } },
    { mode: 'dark' },
  );
  assert.equal(purpleFixed.ok, true);
  assert.ok(purpleFixed.minRatio >= 4.5);

  // Medium-contrast custom accent (~3.19:1) reports WARN (not FAIL) and suggests an AA upgrade.
  const warnAudit = auditRecipeContrast(
    { basePreset: 'imessage', surface: { colorSource: 'custom', accent: '#d97706' } },
    { mode: 'light' },
  );
  assert.equal(warnAudit.ok, false);
  assert.equal(warnAudit.grade, 'WARN');
  assert.ok(warnAudit.minRatio >= 3 && warnAudit.minRatio < 4.5);
  assert.ok(warnAudit.suggestions.length >= 1);
  assert.ok(warnAudit.suggestions[0].suggestedRatio >= 4.5);

  // Per-role custom accent override is individually audited and reported.
  const roleOverride = auditRecipeContrast(
    { basePreset: 'imessage', surface: { user: { colorSource: 'custom', accent: '#ffff00' } } },
    { mode: 'light' },
  );
  assert.equal(roleOverride.ok, false);
  assert.ok(roleOverride.suggestions.some(s => s.property === 'surface.user.accent'));

  // Low-contrast custom persona model binding is caught on nameplate and user bubble.
  const badPersona = auditRecipeContrast(
    {
      basePreset: 'imessage',
      persona: 'sun',
      mascot: { modelBindings: [{ id: 'sun', accent: '#ffff00', accentDark: '#2d1b4e' }] },
    },
    { mode: 'both' },
  );
  assert.equal(badPersona.ok, false);
  assert.equal(badPersona.grade, 'FAIL');
  assert.ok(badPersona.checks.some(c => c.role === 'nameplate' && !c.pass));
  assert.ok(badPersona.suggestions.every(s => s.suggestedRatio >= 4.5));

  // Translucent user bubble just above the ink-flip threshold (0.56) fails readability.
  const translucentUser = auditRecipeContrast(
    { basePreset: 'imessage', surface: { user: { opacity: 0.56 } } },
    { mode: 'light' },
  );
  assert.equal(translucentUser.ok, false);
  assert.ok(translucentUser.checks.some(c => c.id === 'light:user' && !c.pass));
});

test('auditRecipeContrast respects mode resolution, AAA grading, and disabled nameplates', () => {
  const lockedDark = auditRecipeContrast(normalizeRecipe({ mode: 'dark', basePreset: 'cyber-neon' }));
  assert.deepEqual(lockedDark.modes, ['dark']);
  assert.equal(lockedDark.ok, true);
  assert.equal(lockedDark.grade, 'AAA');
  assert.ok(lockedDark.minRatio >= 7);

  const forcedLight = auditRecipeContrast({ mode: 'dark', basePreset: 'cyber-neon' }, { mode: 'light' });
  assert.deepEqual(forcedLight.modes, ['light']);

  const noNameplate = auditRecipeContrast({ basePreset: 'imessage', mascot: { nameplate: 'none' } }, { mode: 'dark' });
  assert.equal(noNameplate.checks.some(c => c.role === 'nameplate'), false);

  assert.throws(() => auditRecipeContrast({}, { mode: 'sepia' }), TypeError);
});

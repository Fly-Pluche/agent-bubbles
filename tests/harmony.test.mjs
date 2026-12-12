import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  HARMONY_RULES,
  HARMONY_VIBES,
  srgbToOklch,
  oklchToHex,
  deriveHarmonyHues,
  generateHarmonyTheme,
  generateHarmonyVariants,
} from '../src/core/harmony.mjs';
import { auditRecipeContrast, contrastRatio } from '../src/core/contrast.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { encodeShareRecipe, decodeShareRecipe } from '../src/core/share.mjs';
import { validateRecipe } from '../src/core/validate.mjs';

const HEX6_RE = /^#[0-9a-f]{6}$/;

function parseByteRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function angularDistance(a, b) {
  const diff = Math.abs((((a - b) % 360) + 360) % 360);
  return diff > 180 ? 360 - diff : diff;
}

// ---------------------------------------------------------------------------
// 1. Zero-Dependency & Browser-Safety Module Graph Audit
// ---------------------------------------------------------------------------

test('harmony.mjs and its transitive ESM import graph have zero node:* or third-party imports', async () => {
  const visited = new Set();
  const queue = [new URL('../src/core/harmony.mjs', import.meta.url)];

  while (queue.length) {
    const fileUrl = queue.shift();
    if (visited.has(fileUrl.href)) continue;
    visited.add(fileUrl.href);
    const source = await readFile(fileUrl, 'utf8');
    const imports = [...source.matchAll(/\b(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)]
      .map(match => match[1]);
    for (const specifier of imports) {
      assert.ok(!specifier.startsWith('node:'), `${fileUrl.pathname} must not import ${specifier}`);
      assert.ok(specifier.startsWith('.'), `${fileUrl.pathname} must not import third-party package "${specifier}"`);
      queue.push(new URL(specifier, fileUrl));
    }
  }

  assert.ok(visited.size >= 5, `Expected to traverse harmony.mjs and sibling core modules, walked ${visited.size}`);
});

test('exported HARMONY_RULES and HARMONY_VIBES constants match spec and are frozen', () => {
  assert.deepEqual(HARMONY_RULES, [
    'analogous',
    'complementary',
    'triadic',
    'split-complementary',
    'monochrome',
    'tetradic',
  ]);
  assert.deepEqual(HARMONY_VIBES, [
    'midnight',
    'glass',
    'nordic',
    'pastel',
    'editorial',
    'cyber',
  ]);
  assert.equal(Object.isFrozen(HARMONY_RULES), true);
  assert.equal(Object.isFrozen(HARMONY_VIBES), true);
});

// ---------------------------------------------------------------------------
// 2. OKLCH Math Round-Trip Accuracy & Binary-Search Gamut Clipping
// ---------------------------------------------------------------------------

test('srgbToOklch <-> oklchToHex round-trips within <= 1/255 across primaries, pastels, darks, neutrals, and RGB grid', () => {
  // Exact achromatic & landmark coordinates
  assert.deepEqual(srgbToOklch('#000000'), { l: 0, c: 0, h: 0 });
  assert.deepEqual(srgbToOklch('#ffffff'), { l: 1, c: 0, h: 0 });
  const midGray = srgbToOklch('#808080');
  assert.equal(midGray.c, 0);
  assert.equal(midGray.h, 0);
  assert.ok(midGray.l > 0.59 && midGray.l < 0.61);

  // Shorthand, uppercase, and hashless hex formats
  assert.deepEqual(srgbToOklch('#f0a'), srgbToOklch('#ff00aa'));
  assert.deepEqual(srgbToOklch('7C3AED'), srgbToOklch('#7c3aed'));
  assert.deepEqual(srgbToOklch('  #0EA5E9  '), srgbToOklch('#0ea5e9'));

  // Curated primaries, secondaries, pastels, darks, neutrals, and edge boundaries
  const landmarks = [
    '#000000', '#ffffff', '#010101', '#fefefe', '#0a0a0a', '#0b0b0b',
    '#808080', '#404040', '#c0c0c0', '#64748b',
    '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff',
    '#7c3aed', '#0ea5e9', '#f43f5e', '#10b981', '#f59e0b',
    '#fbcfe8', '#ddd6fe', '#bae6fd', '#bbf7d0', '#fef08a',
    '#1e1b4b', '#052e16', '#450a0a', '#172554', '#27272a',
  ];
  for (const hex of landmarks) {
    const oklch = srgbToOklch(hex);
    assert.ok(oklch.l >= 0 && oklch.l <= 1, `${hex} lightness out of range: ${oklch.l}`);
    assert.ok(oklch.c >= 0, `${hex} chroma must be >= 0: ${oklch.c}`);
    assert.ok(oklch.h >= 0 && oklch.h < 360, `${hex} hue out of range: ${oklch.h}`);

    const roundTrip = oklchToHex(oklch);
    assert.match(roundTrip, HEX6_RE);
    const [r1, g1, b1] = parseByteRgb(hex);
    const [r2, g2, b2] = parseByteRgb(roundTrip);
    const maxErr = Math.max(Math.abs(r1 - r2), Math.abs(g1 - g2), Math.abs(b1 - b2));
    assert.ok(maxErr <= 1, `Round-trip error > 1/255 for ${hex} -> ${roundTrip} (err=${maxErr})`);
  }

  // Dense 4,096-color full sRGB cube grid (16 steps per channel: 0, 17, 34, ..., 255)
  let maxGridErr = 0;
  for (let r = 0; r <= 255; r += 17) {
    for (let g = 0; g <= 255; g += 17) {
      for (let b = 0; b <= 255; b += 17) {
        const hex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
        const roundTrip = oklchToHex(srgbToOklch(hex));
        const [r2, g2, b2] = parseByteRgb(roundTrip);
        const err = Math.max(Math.abs(r - r2), Math.abs(g - g2), Math.abs(b - b2));
        if (err > maxGridErr) maxGridErr = err;
      }
    }
  }
  assert.ok(maxGridErr <= 1, `Expected <= 1/255 error across full 4,096-point RGB cube, got ${maxGridErr}`);
});

test('oklchToHex performs binary-search chroma gamut clipping preserving lightness L and hue H', () => {
  // Hue wrapping equivalence
  assert.equal(oklchToHex({ l: 0.65, c: 0.16, h: -30 }), oklchToHex({ l: 0.65, c: 0.16, h: 330 }));
  assert.equal(oklchToHex({ l: 0.65, c: 0.16, h: 420 }), oklchToHex({ l: 0.65, c: 0.16, h: 60 }));
  assert.equal(oklchToHex({ l: 0, c: 0.4, h: 120 }), '#000000');
  assert.equal(oklchToHex({ l: 1, c: 0.4, h: 120 }), '#ffffff');

  // Extreme out-of-gamut chroma (including huge c = 1e6) still converges tightly to sRGB boundary
  assert.equal(oklchToHex({ l: 0.65, c: 1e6, h: 280 }), oklchToHex({ l: 0.65, c: 0.45, h: 280 }));

  // Extreme out-of-gamut chroma (c = 0.42) across all 24 hue angles x 5 lightness levels
  for (let h = 0; h < 360; h += 15) {
    for (const l of [0.25, 0.45, 0.60, 0.75, 0.88]) {
      const hex = oklchToHex({ l, c: 0.42, h });
      assert.match(hex, HEX6_RE);
      const back = srgbToOklch(hex);
      assert.ok(
        Math.abs(back.l - l) < 0.015,
        `Gamut clipping drifted lightness for (L=${l}, H=${h}): got L=${back.l} (${hex})`,
      );
      if (back.c > 0.015) {
        const hErr = angularDistance(back.h, h);
        assert.ok(
          hErr < 2.0,
          `Gamut clipping drifted hue for (L=${l}, H=${h}): got H=${back.h} (err=${hErr.toFixed(2)}deg, ${hex})`,
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// 3. Harmony Hue Derivation
// ---------------------------------------------------------------------------

test('deriveHarmonyHues computes exact color-theory angles across all 6 rules and wrap-around hues', () => {
  const expectedOffsets = {
    analogous: [0, 30, 330, 60],
    complementary: [0, 180, 15, 195],
    triadic: [0, 120, 240, 60],
    'split-complementary': [0, 150, 210, 30],
    monochrome: [0, 0, 0, 0],
    tetradic: [0, 90, 180, 270],
  };

  for (const seedHue of [0, 27.5, 180, 350, -45, 725]) {
    const base = ((seedHue % 360) + 360) % 360;
    for (const rule of HARMONY_RULES) {
      const derived = deriveHarmonyHues(seedHue, rule);
      assert.equal(derived.rule, rule);
      assert.equal(derived.seedHue, base);
      const expected = expectedOffsets[rule].map(off => (base + off) % 360);
      assert.deepEqual(derived.hues, expected);
      assert.equal(derived.primary, expected[0]);
      assert.equal(derived.secondary, expected[1]);
      assert.equal(derived.accent, expected[2]);
      assert.equal(derived.companion, expected[3]);
    }
  }
});

// ---------------------------------------------------------------------------
// 4. Determinism, Hex Normalization, Metadata & Vibe Characteristics
// ---------------------------------------------------------------------------

test('generateHarmonyTheme is strictly deterministic and normalizes 3/6-digit hex inputs identically', () => {
  const a = generateHarmonyTheme({ seed: '#7c3aed', harmony: 'triadic', vibe: 'midnight', mode: 'dark', contrastTarget: 'AA' });
  const b = generateHarmonyTheme({ seed: '7C3AED', harmony: 'triadic', vibe: 'midnight', mode: 'dark', contrastTarget: 'AA' });
  const c = generateHarmonyTheme({ seed: '  #7c3AeD  ', harmony: 'triadic', vibe: 'midnight', mode: 'dark', contrastTarget: 'AA' });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(JSON.stringify(a), JSON.stringify(c));
  assert.equal(a.seed, '#7c3aed');

  const short1 = generateHarmonyTheme({ seed: '#f0a', harmony: 'analogous', vibe: 'pastel' });
  const short2 = generateHarmonyTheme({ seed: 'F0A', harmony: 'analogous', vibe: 'pastel' });
  const long1 = generateHarmonyTheme({ seed: '#ff00aa', harmony: 'analogous', vibe: 'pastel' });
  assert.equal(short1.seed, '#ff00aa');
  assert.equal(JSON.stringify(short1), JSON.stringify(short2));
  assert.equal(JSON.stringify(short1), JSON.stringify(long1));

  // Custom name & slug + hostile metadata sanitization
  const named = generateHarmonyTheme({
    seed: '#0ea5e9',
    harmony: 'complementary',
    vibe: 'glass',
    mode: 'light',
    contrastTarget: 'AAA',
    name: 'Acme Sky Glass',
    slug: 'acme-sky-glass',
  });
  assert.equal(named.mode, 'light');
  assert.equal(named.recipe.mode, 'light');
  assert.equal(named.recipe.meta.name, 'Acme Sky Glass');
  assert.equal(named.recipe.meta.id, 'acme-sky-glass');
  assert.equal(named.recipe.meta.previewMode, 'light');

  const autoMode = generateHarmonyTheme({ seed: '#10b981', mode: 'auto', vibe: 'nordic' });
  assert.equal(autoMode.recipe.mode, 'auto');
  assert.equal(autoMode.recipe.meta.previewMode, 'dark');
  assert.equal(validateRecipe(autoMode.recipe, { strict: true }).valid, true);
  assert.deepEqual(JSON.parse(JSON.stringify(autoMode.recipe)), autoMode.recipe);

  // Null-prototype plain options object is safely supported.
  const nullProtoOpts = Object.assign(Object.create(null), { seed: '#7c3aed', harmony: 'analogous', vibe: 'midnight' });
  assert.equal(generateHarmonyTheme(nullProtoOpts).seed, '#7c3aed');

  const sanitized = generateHarmonyTheme({
    seed: '#f43f5e',
    name: '<script>\x00Evil\x07Name</script>',
    slug: '__proto__',
  });
  assert.equal(validateRecipe(sanitized.recipe, { strict: true }).valid, true);
  assert.ok(!sanitized.recipe.meta.name.includes('<'));
  assert.ok(!sanitized.recipe.meta.name.includes('\x00'));
  assert.notEqual(sanitized.recipe.meta.id, '__proto__');
  assert.match(sanitized.recipe.meta.id, /^[a-z0-9][a-z0-9-]{0,63}$/);
});

test('all 6 vibes produce distinct schema-valid aesthetics, full semantic palettes, swatches, and 4 passing persona bindings', () => {
  const expectedPaletteTokens = [
    'background', 'surface', 'surfaceElevated',
    'userBubble', 'userBubbleText', 'assistantBubble', 'assistantBubbleText',
    'composer', 'composerText', 'text', 'muted',
    'accent', 'accentText', 'secondary', 'tertiary', 'companion',
    'border', 'borderSubtle', 'codeBg', 'codeText', 'codeAccent', 'codeKeyword', 'focusRing',
  ];

  const seenTypingFx = new Set();
  const seenPalettes = new Set();

  for (const vibe of HARMONY_VIBES) {
    const res = generateHarmonyTheme({ seed: '#7c3aed', harmony: 'tetradic', vibe, contrastTarget: 'AA' });
    assert.equal(res.vibe, vibe);
    assert.equal(res.harmony, 'tetradic');
    assert.equal(res.contrastTarget, 'AA');

    seenTypingFx.add(res.recipe.typingFx.effect);
    seenPalettes.add(res.recipe.surface.palette);

    for (const m of ['dark', 'light']) {
      for (const token of expectedPaletteTokens) {
        assert.match(res.palette[m][token], HEX6_RE, `${vibe}.${m}.${token} must be #rrggbb`);
      }
      assert.ok(Array.isArray(res.swatches[m]) && res.swatches[m].length >= 6);
      for (const swatch of res.swatches[m]) {
        assert.match(swatch.hex, HEX6_RE);
        assert.equal(typeof swatch.role, 'string');
        assert.equal(typeof swatch.label, 'string');
        assert.equal(typeof swatch.oklch.l, 'number');
      }
      assert.equal(res.contrast[m].ok, true);
      assert.ok(res.contrast[m].minRatio >= 4.5);
    }

    // All 4 harmonized built-in persona bindings must pass auditRecipeContrast individually.
    assert.equal(res.recipe.mascot.modelBindings.length, 4);
    for (const binding of res.recipe.mascot.modelBindings) {
      const personaRecipe = { ...res.recipe, persona: binding.id };
      assert.equal(auditRecipeContrast(personaRecipe, { mode: 'dark', minRatio: 4.5 }).ok, true);
      assert.equal(auditRecipeContrast(personaRecipe, { mode: 'light', minRatio: 4.5 }).ok, true);
    }
  }

  assert.equal(seenTypingFx.size, 6, 'Each vibe should map to a distinct typingFx effect');
  assert.equal(seenPalettes.size, 6, 'Each vibe should map to a distinct surface palette');

  // Neutral monochrome seed (#000000) keeps zero chroma across all surfaces/accents.
  const monoBlack = generateHarmonyTheme({ seed: '#000000', harmony: 'monochrome', vibe: 'editorial' });
  for (const m of ['dark', 'light']) {
    assert.equal(srgbToOklch(monoBlack.palette[m].background).c, 0);
    assert.equal(srgbToOklch(monoBlack.palette[m].accent).c, 0);
  }
});

// ---------------------------------------------------------------------------
// 5. Exhaustive Matrix & Fuzz Test (69 Seeds x 6 Rules x 6 Vibes = 2,484 AA + 972 AAA)
// ---------------------------------------------------------------------------

test('exhaustive AA matrix & fuzz (69 seeds x 6 rules x 6 vibes = 2,484 themes): 100% strict-valid and >= 4.5:1 dark & light', () => {
  const edgeAndRealWorldSeeds = [
    '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00',
    '#00ffff', '#ff00ff', '#7c3aed', '#0ea5e9', '#f43f5e', '#10b981',
    '#f59e0b', '#64748b', '#f0a',
  ];

  // 54 deterministic evenly-spaced hue/chroma/lightness seeds across the full OKLCH cylinder
  const fuzzSeeds = [];
  const tiers = [
    { l: 0.32, c: 0.14 }, // deep jewel tones
    { l: 0.62, c: 0.24 }, // vivid midtones
    { l: 0.84, c: 0.11 }, // soft airy pastels
  ];
  for (let i = 0; i < 18; i++) {
    const h = i * 20;
    for (const tier of tiers) {
      fuzzSeeds.push(oklchToHex({ l: tier.l, c: tier.c, h }));
    }
  }

  const allSeeds = [...edgeAndRealWorldSeeds, ...fuzzSeeds];
  assert.equal(allSeeds.length, 69);

  let count = 0;
  for (const seed of allSeeds) {
    for (const harmony of HARMONY_RULES) {
      for (const vibe of HARMONY_VIBES) {
        count++;
        const result = generateHarmonyTheme({ seed, harmony, vibe, contrastTarget: 'AA' });

        // 1. Strict schema validation (0 errors, 0 warnings)
        const validation = validateRecipe(result.recipe, { strict: true });
        assert.equal(
          validation.valid,
          true,
          `Strict validation failed for (${seed}, ${harmony}, ${vibe}): ${JSON.stringify(validation.errors)}`,
        );
        assert.deepEqual(
          validation.warnings,
          [],
          `Strict validation warnings for (${seed}, ${harmony}, ${vibe}): ${JSON.stringify(validation.warnings)}`,
        );

        // 2. Direct auditRecipeContrast in BOTH dark and light modes (>= 4.5:1)
        const darkAudit = auditRecipeContrast(result.recipe, { mode: 'dark', minRatio: 4.5 });
        const lightAudit = auditRecipeContrast(result.recipe, { mode: 'light', minRatio: 4.5 });
        assert.equal(
          darkAudit.ok,
          true,
          `Dark AA recipe audit failed for (${seed}, ${harmony}, ${vibe}): minRatio=${darkAudit.minRatio}`,
        );
        assert.ok(darkAudit.minRatio >= 4.5);
        assert.equal(
          lightAudit.ok,
          true,
          `Light AA recipe audit failed for (${seed}, ${harmony}, ${vibe}): minRatio=${lightAudit.minRatio}`,
        );
        assert.ok(lightAudit.minRatio >= 4.5);

        // 3. Combined palette + recipe contrast guarantees (>= 4.5:1)
        assert.equal(result.contrast.dark.ok, true);
        assert.ok(result.contrast.dark.minRatio >= 4.5);
        assert.equal(result.contrast.light.ok, true);
        assert.ok(result.contrast.light.minRatio >= 4.5);

        // 4. Independent verification of code-block & bubble text pairs
        assert.ok(contrastRatio(result.palette.dark.codeText, result.palette.dark.codeBg) >= 4.5);
        assert.ok(contrastRatio(result.palette.light.codeText, result.palette.light.codeBg) >= 4.5);
        assert.ok(contrastRatio(result.palette.dark.userBubbleText, result.palette.dark.userBubble) >= 4.5);
        assert.ok(contrastRatio(result.palette.light.userBubbleText, result.palette.light.userBubble) >= 4.5);
      }
    }
  }
  assert.equal(count, 69 * 6 * 6);
});

test('exhaustive AAA matrix (27 edge & hue seeds x 6 rules x 6 vibes = 972 themes): 100% strict-valid and >= 7.0:1 dark & light', () => {
  const aaaSeeds = [
    '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00',
    '#00ffff', '#ff00ff', '#7c3aed', '#0ea5e9', '#f43f5e', '#10b981',
    '#f59e0b', '#64748b', '#f0a',
  ];
  for (let deg = 0; deg < 360; deg += 30) {
    aaaSeeds.push(oklchToHex({ l: 0.60, c: 0.22, h: deg }));
  }
  assert.equal(aaaSeeds.length, 27);

  let count = 0;
  for (const seed of aaaSeeds) {
    for (const harmony of HARMONY_RULES) {
      for (const vibe of HARMONY_VIBES) {
        count++;
        const result = generateHarmonyTheme({ seed, harmony, vibe, contrastTarget: 'AAA' });
        const validation = validateRecipe(result.recipe, { strict: true });
        assert.equal(validation.valid, true, `AAA strict validation failed for (${seed}, ${harmony}, ${vibe})`);
        assert.deepEqual(validation.warnings, []);

        const darkAudit = auditRecipeContrast(result.recipe, { mode: 'dark', minRatio: 7.0 });
        const lightAudit = auditRecipeContrast(result.recipe, { mode: 'light', minRatio: 7.0 });
        assert.equal(
          darkAudit.ok,
          true,
          `Dark AAA audit failed for (${seed}, ${harmony}, ${vibe}): minRatio=${darkAudit.minRatio}`,
        );
        assert.equal(darkAudit.grade, 'AAA');
        assert.ok(darkAudit.minRatio >= 7.0);

        assert.equal(
          lightAudit.ok,
          true,
          `Light AAA audit failed for (${seed}, ${harmony}, ${vibe}): minRatio=${lightAudit.minRatio}`,
        );
        assert.equal(lightAudit.grade, 'AAA');
        assert.ok(lightAudit.minRatio >= 7.0);

        assert.equal(result.contrast.dark.ok, true);
        assert.equal(result.contrast.dark.grade, 'AAA');
        assert.ok(result.contrast.dark.minRatio >= 7.0);
        assert.equal(result.contrast.light.ok, true);
        assert.equal(result.contrast.light.grade, 'AAA');
        assert.ok(result.contrast.light.minRatio >= 7.0);
      }
    }
  }
  assert.equal(count, 27 * 6 * 6);
});

// ---------------------------------------------------------------------------
// 6. Share URL Round-Trip & All 12 Native Theme Exporters
// ---------------------------------------------------------------------------

test('generated harmony recipes round-trip through encodeShareRecipe/decodeShareRecipe and export across all 12 native formats', async () => {
  assert.equal(exportNativeTheme.formats.length, 12);

  const testCases = [
    { seed: '#7c3aed', harmony: 'analogous', vibe: 'midnight', contrastTarget: 'AA' },
    { seed: '#0ea5e9', harmony: 'complementary', vibe: 'glass', contrastTarget: 'AAA' },
    { seed: '#10b981', harmony: 'triadic', vibe: 'nordic', contrastTarget: 'AAA' },
    { seed: '#f43f5e', harmony: 'split-complementary', vibe: 'pastel', contrastTarget: 'AA' },
    { seed: '#f59e0b', harmony: 'monochrome', vibe: 'editorial', contrastTarget: 'AA' },
    { seed: '#f0a', harmony: 'tetradic', vibe: 'cyber', contrastTarget: 'AAA' },
  ];

  for (const tc of testCases) {
    const { recipe } = generateHarmonyTheme(tc);

    // 1. Share token encode -> decode round-trip
    const encoded = await encodeShareRecipe(recipe);
    assert.deepEqual(encoded.omitted, []);
    assert.ok(encoded.token.startsWith('v1.'));
    const decoded = await decodeShareRecipe(encoded.hash);
    assert.deepEqual(decoded.omitted, []);
    assert.deepEqual(decoded.recipe, normalizeRecipe(recipe, { strict: true }));

    // 2. All 12 native theme export formats in BOTH dark and light modes
    for (const format of exportNativeTheme.formats) {
      for (const mode of ['dark', 'light']) {
        const exported = exportNativeTheme(recipe, { format, mode });
        assert.equal(exported.format, format);
        assert.equal(exported.mode, mode);
        assert.ok(typeof exported.text === 'string' && exported.text.length > 20, `${format} (${mode}) returned empty output`);
        if (format === 'codex') {
          assert.ok(exported.text.startsWith('codex-theme-v1:'));
        } else if (format === 'opencode' || format === 'vscode' || format === 'zed') {
          assert.doesNotThrow(() => JSON.parse(exported.text), `${format} (${mode}) must emit valid JSON`);
        }
      }
    }
  }
});

// ---------------------------------------------------------------------------
// 7. generateHarmonyVariants Helper
// ---------------------------------------------------------------------------

test('generateHarmonyVariants generates all 6 harmony rules from one seed and supports filtering', () => {
  const variants = generateHarmonyVariants('#7c3aed', { vibe: 'glass', mode: 'dark', contrastTarget: 'AA' });
  assert.equal(variants.length, 6);
  assert.deepEqual(variants.map(v => v.harmony), [...HARMONY_RULES]);

  const slugs = new Set();
  for (const item of variants) {
    assert.equal(item.seed, '#7c3aed');
    assert.equal(item.vibe, 'glass');
    assert.equal(item.contrast.dark.ok, true);
    assert.equal(item.contrast.light.ok, true);
    assert.equal(validateRecipe(item.recipe, { strict: true }).valid, true);
    slugs.add(item.recipe.meta.id);
  }
  assert.equal(slugs.size, 6, 'Each variant must have a unique slug');

  const subset = generateHarmonyVariants('#0ea5e9', {
    vibe: 'cyber',
    contrastTarget: 'AAA',
    harmonies: ['complementary', 'triadic'],
  });
  assert.equal(subset.length, 2);
  assert.deepEqual(subset.map(v => v.harmony), ['complementary', 'triadic']);
  assert.equal(subset[0].contrast.dark.grade, 'AAA');
  assert.equal(subset[1].contrast.light.grade, 'AAA');
});

// ---------------------------------------------------------------------------
// 8. Invalid Input Validation & Prototype-Pollution Security Tests
// ---------------------------------------------------------------------------

test('rejects malformed hex, invalid rule/vibe/mode/contrastTarget, and prototype-pollution objects', () => {
  // Malformed hex inputs
  for (const badHex of [
    '', ' ', '#', '#1', '#12', '#1234', '#12345', '#1234567', '#12345678',
    '#gggggg', 'zzzzzz', 'rgb(124, 58, 237)', 'rebeccapurple', '#7c3aed;',
  ]) {
    assert.throws(() => srgbToOklch(badHex), RangeError, `srgbToOklch should reject "${badHex}"`);
    assert.throws(() => generateHarmonyTheme({ seed: badHex }), RangeError, `generateHarmonyTheme should reject "${badHex}"`);
    assert.throws(() => generateHarmonyVariants(badHex), RangeError, `generateHarmonyVariants should reject "${badHex}"`);
  }

  for (const nonString of [null, undefined, 0x7c3aed, {}, [], true]) {
    assert.throws(() => srgbToOklch(nonString), TypeError);
    assert.throws(() => generateHarmonyTheme({ seed: nonString }), TypeError);
  }

  // Invalid oklchToHex inputs
  assert.throws(() => oklchToHex(null), TypeError);
  assert.throws(() => oklchToHex([]), TypeError);
  assert.throws(() => oklchToHex({ l: -0.1, c: 0.1, h: 100 }), RangeError);
  assert.throws(() => oklchToHex({ l: 1.1, c: 0.1, h: 100 }), RangeError);
  assert.throws(() => oklchToHex({ l: 0.5, c: -0.01, h: 100 }), RangeError);
  assert.throws(() => oklchToHex({ l: NaN, c: 0.1, h: 100 }), TypeError);
  assert.throws(() => oklchToHex({ l: 0.5, c: Infinity, h: 100 }), TypeError);
  assert.throws(() => oklchToHex({ l: 0.5, c: 0.1, h: NaN }), TypeError);

  // Invalid deriveHarmonyHues inputs
  assert.throws(() => deriveHarmonyHues(NaN, 'analogous'), TypeError);
  assert.throws(() => deriveHarmonyHues('120', 'analogous'), TypeError);
  assert.throws(() => deriveHarmonyHues(120, 'rainbow'), RangeError);
  assert.throws(() => deriveHarmonyHues(120, 42), TypeError);

  // Unknown & null enum options
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', harmony: 'pentadic' }), RangeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', harmony: 123 }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', harmony: null }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', vibe: 'vaporwave' }), RangeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', vibe: null }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', mode: 'sepia' }), RangeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', mode: null }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', contrastTarget: 'AA+' }), RangeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', contrastTarget: 'aa' }), RangeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', contrastTarget: null }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', name: 42 }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', name: null }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', slug: 42 }), TypeError);
  assert.throws(() => generateHarmonyTheme({ seed: '#7c3aed', slug: null }), TypeError);
  assert.throws(() => generateHarmonyTheme(null), TypeError);
  assert.throws(() => generateHarmonyTheme([]), TypeError);
  assert.throws(() => generateHarmonyVariants('#7c3aed', null), TypeError);
  assert.throws(() => generateHarmonyVariants('#7c3aed', { harmonies: [] }), TypeError);
  assert.throws(() => generateHarmonyVariants('#7c3aed', { harmonies: null }), TypeError);
  assert.throws(() => generateHarmonyVariants('#7c3aed', { harmonies: ['unknown'] }), RangeError);

  // Prototype-pollution option objects
  const protoPayload = JSON.parse('{"seed":"#7c3aed","__proto__":{"polluted":true}}');
  const ctorPayload = Object.defineProperty({ seed: '#7c3aed' }, 'constructor', {
    value: { prototype: { polluted: true } },
    enumerable: true,
  });
  const prototypeKeyPayload = Object.defineProperty({ seed: '#7c3aed' }, 'prototype', {
    value: { polluted: true },
    enumerable: true,
  });
  class CustomOptions {
    constructor() {
      this.seed = '#7c3aed';
    }
  }

  for (const hostile of [protoPayload, ctorPayload, prototypeKeyPayload, new CustomOptions()]) {
    assert.throws(() => generateHarmonyTheme(hostile), TypeError, 'Should reject prototype-polluting options');
  }

  const variantProto = JSON.parse('{"vibe":"midnight","__proto__":{"polluted":true}}');
  assert.throws(() => generateHarmonyVariants('#7c3aed', variantProto), TypeError);

  const oklchProto = JSON.parse('{"l":0.5,"c":0.1,"h":200,"__proto__":{"polluted":true}}');
  assert.throws(() => oklchToHex(oklchProto), TypeError);

  assert.equal(({}).polluted, undefined, 'Object.prototype must remain clean');
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { extname, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { BUILTIN_PRESETS, normalizeRecipe, REGISTRY } from '../src/core/recipe.mjs';
import { validateRecipe, VALIDATION_LIMITS } from '../src/core/validate.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { IMPORT_THEME_FORMATS } from '../src/core/import-theme.mjs';
import { HARMONY_RULES, HARMONY_VIBES } from '../src/core/harmony.mjs';
import { TARGETS } from '../src/adapters/hosts.mjs';
import { THEME_PAGES, loadThemePage } from '../playground/theme-pages.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const repoRoot = resolve(fileURLToPath(new URL('../', import.meta.url)));
const schemaPath = new URL('../schemas/recipe.schema.json', import.meta.url);
const dtsPath = new URL('../types/index.d.ts', import.meta.url);
const validateSrcPath = new URL('../src/core/validate.mjs', import.meta.url);
const examplesDir = new URL('../examples/recipes/', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
const dts = readFileSync(dtsPath, 'utf8');

// Minimal Draft 2020-12 schema evaluator covering the keywords used in schemas/recipe.schema.json.
function resolveRef(rootSchema, ref) {
  assert.ok(ref.startsWith('#/'), `Expected local $ref, got ${ref}`);
  return ref.slice(2).split('/').reduce((node, part) => {
    const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
    assert.ok(node && Object.hasOwn(node, key), `Unresolvable $ref: ${ref}`);
    return node[key];
  }, rootSchema);
}

function matchesSchemaType(value, expected) {
  if (Array.isArray(expected)) return expected.some(t => matchesSchemaType(value, t));
  if (expected === 'null') return value === null;
  if (expected === 'array') return Array.isArray(value);
  if (expected === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (expected === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (expected === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === expected;
}

function evaluateSchema(instance, node, rootSchema = schema, path = '$') {
  const failures = [];
  if (node.$ref) {
    failures.push(...evaluateSchema(instance, resolveRef(rootSchema, node.$ref), rootSchema, path));
  }
  if (node.allOf) {
    for (const sub of node.allOf) failures.push(...evaluateSchema(instance, sub, rootSchema, path));
  }
  if (node.anyOf) {
    const results = node.anyOf.map(sub => evaluateSchema(instance, sub, rootSchema, path));
    if (!results.some(r => r.length === 0)) failures.push(`${path}: failed anyOf`);
  }
  if (node.oneOf) {
    const passing = node.oneOf.filter(sub => evaluateSchema(instance, sub, rootSchema, path).length === 0).length;
    if (passing !== 1) failures.push(`${path}: expected 1 oneOf match, got ${passing}`);
  }
  if (node.not) {
    if (evaluateSchema(instance, node.not, rootSchema, path).length === 0) failures.push(`${path}: matched disallowed "not" schema`);
  }
  if (Object.hasOwn(node, 'const') && instance !== node.const) {
    failures.push(`${path}: expected const ${JSON.stringify(node.const)}, got ${JSON.stringify(instance)}`);
  }
  if (node.enum && !node.enum.includes(instance)) {
    failures.push(`${path}: ${JSON.stringify(instance)} not in enum [${node.enum.join(', ')}]`);
  }
  if (node.type && !matchesSchemaType(instance, node.type)) {
    failures.push(`${path}: expected type ${JSON.stringify(node.type)}`);
    return failures;
  }
  if (typeof instance === 'string') {
    if (node.minLength !== undefined && instance.length < node.minLength) failures.push(`${path}: length < ${node.minLength}`);
    if (node.maxLength !== undefined && instance.length > node.maxLength) failures.push(`${path}: length > ${node.maxLength}`);
    if (node.pattern && !new RegExp(node.pattern, 'u').test(instance)) {
      failures.push(`${path}: ${JSON.stringify(instance)} did not match pattern ${node.pattern}`);
    }
  }
  if (typeof instance === 'number') {
    if (node.minimum !== undefined && instance < node.minimum) failures.push(`${path}: ${instance} < ${node.minimum}`);
    if (node.maximum !== undefined && instance > node.maximum) failures.push(`${path}: ${instance} > ${node.maximum}`);
  }
  if (Array.isArray(instance)) {
    if (node.maxItems !== undefined && instance.length > node.maxItems) failures.push(`${path}: length > ${node.maxItems}`);
    if (node.uniqueItems && new Set(instance.map(x => JSON.stringify(x))).size !== instance.length) {
      failures.push(`${path}: duplicate array items`);
    }
    if (node.items) {
      instance.forEach((item, i) => failures.push(...evaluateSchema(item, node.items, rootSchema, `${path}[${i}]`)));
    }
  }
  if (instance !== null && typeof instance === 'object' && !Array.isArray(instance)) {
    const keys = Object.keys(instance);
    if (node.maxProperties !== undefined && keys.length > node.maxProperties) {
      failures.push(`${path}: property count > ${node.maxProperties}`);
    }
    for (const req of node.required || []) {
      if (!Object.hasOwn(instance, req)) failures.push(`${path}: missing required property "${req}"`);
    }
    for (const key of keys) {
      if (node.propertyNames) {
        failures.push(...evaluateSchema(key, node.propertyNames, rootSchema, `${path}.<key:${key}>`));
      }
      let matched = false;
      if (node.properties && Object.hasOwn(node.properties, key)) {
        matched = true;
        failures.push(...evaluateSchema(instance[key], node.properties[key], rootSchema, `${path}.${key}`));
      }
      if (node.patternProperties) {
        for (const [pat, sub] of Object.entries(node.patternProperties)) {
          if (new RegExp(pat, 'u').test(key)) {
            matched = true;
            failures.push(...evaluateSchema(instance[key], sub, rootSchema, `${path}.${key}`));
          }
        }
      }
      if (!matched && node.additionalProperties === false) {
        failures.push(`${path}.${key}: additional property not allowed`);
      }
    }
  }
  return failures;
}

// ---------------------------------------------------------------------------
// 1. JSON Schema Draft 2020-12 Integrity & Registry Parity
// ---------------------------------------------------------------------------

test('schemas/recipe.schema.json is valid Draft 2020-12 JSON Schema matching src/core/recipe.mjs and REGISTRY', () => {
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.match(schema.$id, /^https:\/\/.+\/schemas\/recipe\.schema\.json$/);
  assert.equal(schema.type, 'object');
  assert.equal(schema.additionalProperties, false);
  assert.ok(schema.title && schema.description);

  for (const key of ['$schema', 'schemaVersion', 'meta', 'basePreset', 'mode', 'persona', 'status',
    'surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'policy', 'models']) {
    assert.ok(Object.hasOwn(schema.properties, key), `Schema missing top-level property: ${key}`);
  }

  // Every $ref resolves cleanly and every regex pattern compiles under ECMA-262 Unicode mode.
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.$ref === 'string') resolveRef(schema, node.$ref);
    if (typeof node.pattern === 'string') assert.doesNotThrow(() => new RegExp(node.pattern, 'u'), node.pattern);
    if (node.patternProperties) {
      for (const pat of Object.keys(node.patternProperties)) {
        assert.doesNotThrow(() => new RegExp(pat, 'u'), pat);
      }
    }
    for (const child of Object.values(node)) walk(child);
  };
  walk(schema);

  const defs = schema.$defs;
  assert.deepEqual([...defs.PresetId.enum].sort(), Object.keys(BUILTIN_PRESETS).sort());
  assert.deepEqual([...defs.SurfaceShape.enum], [...REGISTRY.surfaces.shape]);
  assert.deepEqual([...defs.SurfaceBorder.enum], [...REGISTRY.surfaces.border]);
  assert.deepEqual([...defs.SurfacePalette.enum], [...REGISTRY.surfaces.palette]);
  assert.deepEqual([...defs.SurfaceColorSource.enum], [...REGISTRY.surfaces.colorSource]);
  assert.deepEqual([...defs.BackdropConfig.properties.ambient.enum], [...REGISTRY.ambient]);
  assert.deepEqual([...defs.BackdropConfig.properties.effect.enum], [...REGISTRY.backdrops]);
  assert.deepEqual([...defs.TypingFxConfig.properties.effect.enum], [...REGISTRY.typingFx]);
  assert.deepEqual([...defs.TypingFxConfig.properties.anchor.enum], [...REGISTRY.anchors]);
  assert.deepEqual([...defs.TypingFxConfig.properties.palette.enum], [...REGISTRY.palettes]);
  for (const [k, values] of Object.entries(REGISTRY.ornaments)) {
    assert.deepEqual([...defs.OrnamentsConfig.properties[k].enum], [...values], `ornaments.${k}`);
  }
  for (const [k, values] of Object.entries(REGISTRY.mascot)) {
    assert.deepEqual([...defs.MascotConfig.properties[k].enum], [...values], `mascot.${k}`);
  }
  assert.deepEqual([...defs.Scope.enum], [...REGISTRY.scopes]);
  assert.deepEqual([...defs.PolicyConfig.properties.assistantRestraint.enum], [...REGISTRY.restraints]);

  // Verify numeric bounds align with src/core/recipe.mjs.
  assert.deepEqual([defs.SurfaceConfig.properties.opacity.minimum, defs.SurfaceConfig.properties.opacity.maximum], [0, 1]);
  assert.deepEqual([defs.SurfaceConfig.properties.blur.minimum, defs.SurfaceConfig.properties.blur.maximum], [0, 24]);
  assert.deepEqual([defs.SurfaceConfig.properties.borderOpacity.minimum, defs.SurfaceConfig.properties.borderOpacity.maximum], [0, 1]);
  assert.deepEqual([defs.SurfaceRoleOverride.properties.radius.minimum, defs.SurfaceRoleOverride.properties.radius.maximum], [0, 36]);
  assert.deepEqual([defs.SurfaceRoleOverride.properties.minHeight.minimum, defs.SurfaceRoleOverride.properties.minHeight.maximum], [40, 180]);
  assert.deepEqual([defs.SurfaceRoleOverride.properties.focusGlow.minimum, defs.SurfaceRoleOverride.properties.focusGlow.maximum], [0, 1]);
  assert.deepEqual([defs.BackdropConfig.properties.intensity.minimum, defs.BackdropConfig.properties.intensity.maximum], [0, 1]);
  assert.deepEqual([defs.BackdropConfig.properties.dim.minimum, defs.BackdropConfig.properties.dim.maximum], [0, 0.9]);
  assert.deepEqual([defs.BackdropConfig.properties.blur.minimum, defs.BackdropConfig.properties.blur.maximum], [0, 24]);
  assert.deepEqual([defs.TypingFxConfig.properties.intensity.minimum, defs.TypingFxConfig.properties.intensity.maximum], [0, 1]);
  assert.deepEqual([defs.MascotConfig.properties.scale.minimum, defs.MascotConfig.properties.scale.maximum], [0.6, 1.5]);
});

// ---------------------------------------------------------------------------
// 2. Built-in Presets, Example Recipes, and 30 Theme Pages Validation
// ---------------------------------------------------------------------------

test('src/core/validate.mjs has zero node:* imports (browser-safe ESM)', () => {
  const source = readFileSync(validateSrcPath, 'utf8');
  assert.doesNotMatch(source, /\b(?:from|import\s*\()\s*['"]node:/, 'validate.mjs must remain browser-compatible with no node:* imports');
});

test('all built-in presets, example recipes, and 30 theme pages pass schema and validateRecipe (default & strict)', async t => {
  for (const [id, preset] of Object.entries(BUILTIN_PRESETS)) {
    assert.deepEqual(evaluateSchema(preset, schema), [], `Schema failed for preset ${id}`);
    for (const strict of [false, true]) {
      const res = validateRecipe(preset, { strict });
      assert.equal(res.valid, true, `Preset ${id} (strict=${strict}): ${JSON.stringify(res.errors)}`);
      assert.deepEqual(res.errors, []);
      assert.deepEqual(res.warnings, []);
      assert.deepEqual(res.normalized, normalizeRecipe(preset, { strict: true }));
    }
  }

  const exampleFiles = readdirSync(examplesDir).filter(file => file.endsWith('.json')).sort();
  assert.ok(exampleFiles.length >= 13, 'Expected all example recipe JSON files');
  for (const file of exampleFiles) {
    const data = JSON.parse(readFileSync(new URL(file, examplesDir), 'utf8'));
    assert.deepEqual(evaluateSchema(data, schema), [], `Schema failed for examples/recipes/${file}`);
    for (const strict of [false, true]) {
      const res = validateRecipe(data, { strict });
      assert.equal(res.valid, true, `Example ${file} (strict=${strict}): ${JSON.stringify(res.errors)}`);
      assert.deepEqual(res.errors, []);
      assert.deepEqual(res.warnings, []);
      assert.deepEqual(res.normalized, normalizeRecipe(data, { strict: true }));
    }
  }

  t.mock.method(globalThis, 'fetch', async url => Response.json(JSON.parse(await readFile(url, 'utf8'))));
  assert.equal(THEME_PAGES.length, 31);
  for (const page of THEME_PAGES) {
    const recipe = await loadThemePage(page);
    assert.deepEqual(evaluateSchema(recipe, schema), [], `Schema failed for theme page ${page.id}`);
    for (const strict of [false, true]) {
      const res = validateRecipe(recipe, { strict });
      assert.equal(res.valid, true, `Theme page ${page.id} (strict=${strict}): ${JSON.stringify(res.errors)}`);
      assert.deepEqual(res.errors, []);
      assert.deepEqual(res.warnings, []);
    }
  }
});

test('validateRecipe and JSON Schema support $schema, meta, per-role surface overrides, and top-level models', () => {
  const communityRecipe = {
    $schema: '../../schemas/recipe.schema.json',
    schemaVersion: 2,
    meta: {
      id: 'midnight-nebula',
      name: 'Midnight Nebula',
      nameZh: '午夜星云',
      description: 'Translucent cobalt bubbles over a quiet starlight sky.',
      author: 'sdk-tester',
      authorUrl: 'https://github.com/Fly-Pluche',
      license: 'MIT',
      version: '1.0.0',
      published: '2026-12-12',
      tags: ['space', 'glass', 'typing'],
      previewMode: 'dark',
      previewPersona: 'qwen',
      sourcePreset: 'cyber-neon',
      host: 'generic',
    },
    basePreset: 'cyber-neon',
    mode: 'dark',
    persona: 'qwen',
    status: 'auto',
    surface: {
      palette: 'starship',
      colorSource: 'custom',
      accent: '#7c8cff',
      opacity: 0.85,
      blur: 14,
      borderOpacity: 0.8,
      user: { opacity: 0.92, blur: 10 },
      assistant: { opacity: 0.84 },
      composer: { shape: 'pill', radius: null, minHeight: 60, focusGlow: 0.45 },
    },
    backdrop: { ambient: 'aurora-glow', effect: 'starlight', intensity: 0.5, dim: 0.3, blur: 0 },
    typingFx: { effect: 'sparkles', anchor: 'caret', intensity: 0.8, palette: 'custom', accent: '#9af' },
    ornaments: { tail: 'none', innerFx: 'hud-reticle', cornerCharm: 'none', composerTop: 'none' },
    mascot: { enabled: true, bindMode: 'per-model', singlePersona: 'qwen', scale: 1.1 },
    policy: { scope: 'bubbles+composer', assistantRestraint: 'balanced', dedupeTurnMascot: true, quietOnDialog: true },
    models: {
      qwen: {
        name: 'Qwen Max',
        character: 'qwen',
        accent: '#7764cf',
        accentDark: '#b9a9ff',
        match: ['qwen', { regex: 'qwq-\\d+', flags: 'i' }],
      },
    },
  };

  assert.deepEqual(evaluateSchema(communityRecipe, schema), []);
  const res = validateRecipe(communityRecipe, { strict: true });
  assert.equal(res.valid, true, JSON.stringify(res.errors));
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.warnings, []);
  assert.equal(res.normalized.persona, 'qwen');
  assert.equal(res.normalized.mascot.singlePersona, 'qwen');
  assert.equal(res.normalized.mascot.modelBindings.length, 1);
  assert.equal(res.normalized.mascot.modelBindings[0].id, 'qwen');
  assert.equal(res.normalized.surface.composer.radius, undefined);
  assert.equal(res.normalized.surface.composer.minHeight, 60);
});

// ---------------------------------------------------------------------------
// 3. Invalid, Malicious, Out-of-Range & Strict Mode Validation Cases
// ---------------------------------------------------------------------------

test('validateRecipe rejects non-objects, non-plain objects, circular objects, deep trees, and prototype-pollution keys without throwing', () => {
  for (const bad of [null, undefined, 'imessage', 42, true, [], new Date(), new Map(), /abc/]) {
    const res = validateRecipe(bad);
    assert.equal(res.valid, false);
    assert.equal(res.normalized, null);
    assert.equal(res.errors[0].code, 'INVALID_TYPE');
  }

  const nullProto = Object.assign(Object.create(null), { basePreset: 'imessage', mode: 'dark' });
  const nullProtoRes = validateRecipe(nullProto, { strict: true });
  assert.equal(nullProtoRes.valid, true);
  assert.equal(nullProtoRes.normalized.mode, 'dark');

  const boundary = {
    schemaVersion: 2,
    basePreset: 'imessage',
    surface: {
      opacity: 0, blur: 24, borderOpacity: 1,
      composer: { radius: 36, minHeight: 40, focusGlow: 0 },
      user: { radius: 0, minHeight: 180, focusGlow: 1 },
    },
    backdrop: { intensity: 1, dim: 0.9, blur: 24 },
    typingFx: { intensity: 0 },
    mascot: { scale: 0.6 },
  };
  assert.equal(validateRecipe(boundary, { strict: true }).valid, true);
  assert.equal(validateRecipe({ mascot: { scale: 1.5 } }, { strict: true }).valid, true);

  const tooManyBindings = validateRecipe({
    mascot: { modelBindings: Array.from({ length: 33 }, (_, i) => ({ id: `m-${i}` })) },
  });
  assert.equal(tooManyBindings.valid, false);
  assert.ok(tooManyBindings.errors.some(e => e.code === 'TOO_MANY_ITEMS'));

  const legacy = validateRecipe({ skin: 'winter-snow', scope: 'bubbles+composer', snowfall: 'blizzard' });
  assert.equal(legacy.valid, true);
  assert.equal(legacy.normalized.basePreset, 'winter-snow');
  assert.equal(legacy.normalized.policy.scope, 'bubbles+composer');
  assert.equal(legacy.normalized.backdrop.effect, 'snowfall');
  assert.ok(legacy.warnings.some(w => w.code === 'DEPRECATED_FIELD'));

  const cyclic = { basePreset: 'imessage' };
  cyclic.self = cyclic;
  const cyclicRes = validateRecipe(cyclic);
  assert.equal(cyclicRes.valid, false);
  assert.ok(cyclicRes.errors.some(e => e.code === 'CIRCULAR_REFERENCE'));

  const polluted = JSON.parse('{"basePreset":"imessage","__proto__":{"polluted":true},"surface":{"constructor":{}}}');
  const pollutedRes = validateRecipe(polluted);
  assert.equal(pollutedRes.valid, false);
  assert.ok(pollutedRes.errors.some(e => e.path === '__proto__' && e.code === 'FORBIDDEN_KEY'));
  assert.ok(pollutedRes.errors.some(e => e.path === 'surface.constructor' && e.code === 'FORBIDDEN_KEY'));

  let deep = { leaf: true };
  for (let i = 0; i < VALIDATION_LIMITS.maxJsonDepth + 2; i++) deep = { nested: deep };
  const deepRes = validateRecipe(deep);
  assert.equal(deepRes.valid, false);
  assert.ok(deepRes.errors.some(e => e.code === 'MAX_DEPTH_EXCEEDED'));
});

test('validateRecipe reports exact paths and codes for invalid enums, out-of-range numbers, and bad hex colors', () => {
  const broken = {
    schemaVersion: 3,
    basePreset: 'not-a-preset',
    mode: 'sepia',
    status: 'flying',
    persona: 'unknown-bot',
    surface: {
      shape: 'triangle',
      border: 'dashed',
      palette: 'neon-rainbow',
      colorSource: 'magic',
      accent: 'not-hex',
      opacity: 1.5,
      blur: 30,
      borderOpacity: -0.2,
      composer: { radius: 99, minHeight: 10, focusGlow: 2 },
    },
    backdrop: { ambient: 'fog', effect: 'tornado', intensity: 1.2, dim: 0.95, blur: -3, respectHostNative: 'yes' },
    typingFx: { effect: 'fireworks', anchor: 'screen', palette: 'rgb', accent: '#12345678', intensity: NaN },
    ornaments: { tail: 'cat', innerFx: 'glow', cornerCharm: 'star', composerTop: 'hat' },
    mascot: { enabled: 1, scale: 3, bindMode: 'all', singlePersona: 'missing-model' },
    policy: { scope: 'everything', assistantRestraint: 'zero', dedupeTurnMascot: 'true' },
  };

  const res = validateRecipe(broken);
  assert.equal(res.valid, false);
  assert.equal(res.normalized, null);

  const byPath = new Map(res.errors.map(e => [e.path, e.code]));
  assert.equal(byPath.get('schemaVersion'), 'INVALID_SCHEMA_VERSION');
  assert.equal(byPath.get('basePreset'), 'INVALID_ENUM');
  assert.equal(byPath.get('mode'), 'INVALID_ENUM');
  assert.equal(byPath.get('status'), 'INVALID_ENUM');
  assert.equal(byPath.get('persona'), 'UNKNOWN_PERSONA');
  assert.equal(byPath.get('surface.accent'), 'INVALID_HEX_COLOR');
  assert.equal(byPath.get('surface.opacity'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('surface.blur'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('surface.borderOpacity'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('surface.composer.radius'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('surface.composer.minHeight'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('surface.composer.focusGlow'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('backdrop.dim'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('backdrop.blur'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('backdrop.respectHostNative'), 'INVALID_TYPE');
  assert.equal(byPath.get('typingFx.accent'), 'INVALID_HEX_COLOR');
  assert.equal(byPath.get('typingFx.intensity'), 'INVALID_TYPE');
  assert.equal(byPath.get('mascot.scale'), 'OUT_OF_RANGE');
  assert.equal(byPath.get('mascot.singlePersona'), 'UNKNOWN_PERSONA');
  assert.equal(byPath.get('policy.scope'), 'INVALID_ENUM');
});

test('validateRecipe catches malicious URLs, active SVG XSS, oversized inline assets, ReDoS regexes, and unknown keys', () => {
  // 1. Disallowed protocols & path traversal
  for (const evilUrl of [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'data:text/html,<script>alert(1)</script>',
    '//evil.example/a.png',
    '../../../etc/passwd',
    '/etc/shadow',
  ]) {
    const res = validateRecipe({ backdrop: { wallpaper: evilUrl } });
    assert.equal(res.valid, false, `Expected failure for ${evilUrl}`);
    assert.ok(res.errors.some(e => e.path === 'backdrop.wallpaper' && e.code === 'UNSAFE_URL'), evilUrl);
    assert.ok(evaluateSchema({ backdrop: { wallpaper: evilUrl } }, schema).length > 0, `Schema should reject ${evilUrl}`);
  }

  // 2. Active SVG XSS data URLs (raw, base64, malformed encoding, XML entities, nested <use>) ALWAYS error
  const rawXssSvg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
  const b64XssSvg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  const malformedPctSvg = 'data:image/svg+xml;charset=utf-8,%3Csvg%20onload%3Dalert(1)%3E%ZZ';
  const malformedB64Svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"/>').toString('base64') + '!';
  const decEntitySvg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg><a xlink:href="&#106;avascript:alert(1)"></a></svg>');
  const hexEntitySvg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg><a xlink:href="&#x6a;avascript:alert(1)"></a></svg>');
  const ctrlEntitySvg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg><a href="java&#x0a;script:alert(1)"></a></svg>');
  const nestedUseSvg = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg><use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=#x"/></svg>');
  for (const xssSvg of [rawXssSvg, b64XssSvg, malformedPctSvg, malformedB64Svg, decEntitySvg, hexEntitySvg, ctrlEntitySvg, nestedUseSvg]) {
    const res = validateRecipe({ mascot: { customAvatars: { gemini: { idle: xssSvg } } } });
    assert.equal(res.valid, false, `Expected UNSAFE_DATA_URL for ${xssSvg}`);
    assert.ok(res.errors.some(e => e.code === 'UNSAFE_DATA_URL'), xssSvg);
  }

  // 2b. Whitespace-only backdrop.wallpaper fails cleanly at backdrop.wallpaper (never NORMALIZATION_FAILED)
  const wsWallpaper = validateRecipe({ backdrop: { wallpaper: '   ' } });
  assert.equal(wsWallpaper.valid, false);
  assert.ok(wsWallpaper.errors.some(e => e.path === 'backdrop.wallpaper' && e.code === 'UNSAFE_URL'));
  assert.ok(!wsWallpaper.errors.some(e => e.code === 'NORMALIZATION_FAILED'));
  assert.ok(evaluateSchema({ backdrop: { wallpaper: '   ' } }, schema).length > 0);

  // 2c. mascot.customAvatars: null fails cleanly at mascot.customAvatars (legacy top-level customAvatars: null still works)
  const nullMascotAvatars = validateRecipe({ mascot: { customAvatars: null } });
  assert.equal(nullMascotAvatars.valid, false);
  assert.ok(nullMascotAvatars.errors.some(e => e.path === 'mascot.customAvatars' && e.code === 'INVALID_TYPE'));
  assert.ok(!nullMascotAvatars.errors.some(e => e.code === 'NORMALIZATION_FAILED'));
  assert.ok(evaluateSchema({ mascot: { customAvatars: null } }, schema).length > 0);
  const legacyNullAvatars = validateRecipe({ customAvatars: null });
  assert.equal(legacyNullAvatars.valid, true);
  assert.deepEqual(legacyNullAvatars.normalized.mascot.customAvatars, {});
  assert.ok(legacyNullAvatars.warnings.some(w => w.path === 'customAvatars' && w.code === 'DEPRECATED_FIELD'));

  // 2d. JSON Schema rejects "constructor" / "prototype" keys in CustomAvatars and object ModelBindings
  for (const dangerousKey of ['constructor', 'prototype']) {
    const avatarObj = Object.defineProperty({}, dangerousKey, { value: 'https://example.com/a.png', enumerable: true });
    const bindingObj = Object.defineProperty({}, dangerousKey, { value: { name: 'Bad' }, enumerable: true });
    assert.ok(evaluateSchema({ mascot: { customAvatars: avatarObj } }, schema).length > 0, `Schema must reject customAvatars.${dangerousKey}`);
    assert.ok(evaluateSchema({ mascot: { modelBindings: bindingObj } }, schema).length > 0, `Schema must reject modelBindings.${dangerousKey}`);
    assert.ok(evaluateSchema({ models: bindingObj }, schema).length > 0, `Schema must reject models.${dangerousKey}`);
  }

  // 3. Clean SVG data URL warns in default mode and errors in strict mode
  const cleanSvg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>');
  const svgDefault = validateRecipe({ mascot: { customAvatars: { gemini: { idle: cleanSvg } } } });
  assert.equal(svgDefault.valid, true);
  assert.ok(svgDefault.warnings.some(w => w.code === 'SVG_DATA_URL'));
  const svgStrict = validateRecipe({ mascot: { customAvatars: { gemini: { idle: cleanSvg } } } }, { strict: true });
  assert.equal(svgStrict.valid, false);
  assert.ok(svgStrict.errors.some(e => e.code === 'UNSAFE_DATA_URL'));

  // 4. Oversized inline PNG warns in default mode and errors in strict mode
  const hugePng = 'data:image/png;base64,' + 'A'.repeat(VALIDATION_LIMITS.maxInlineAssetBytes + 1024);
  const bigDefault = validateRecipe({ backdrop: { ambient: 'wallpaper', wallpaper: hugePng } });
  assert.equal(bigDefault.valid, true);
  assert.ok(bigDefault.warnings.some(w => w.code === 'OVERSIZED_ASSET'));
  const bigStrict = validateRecipe({ backdrop: { ambient: 'wallpaper', wallpaper: hugePng } }, { strict: true });
  assert.equal(bigStrict.valid, false);
  assert.ok(bigStrict.errors.some(e => e.code === 'OVERSIZED_ASSET'));

  // 5. Unknown top-level and nested keys warn in default mode and error in strict mode
  const extraKeys = { basePreset: 'imessage', unknownTop: 1, surface: { unknownSurface: true } };
  const extraDefault = validateRecipe(extraKeys);
  assert.equal(extraDefault.valid, true);
  assert.ok(extraDefault.warnings.some(w => w.path === 'unknownTop' && w.code === 'UNKNOWN_KEY'));
  assert.ok(extraDefault.warnings.some(w => w.path === 'surface.unknownSurface' && w.code === 'UNKNOWN_KEY'));
  const extraStrict = validateRecipe(extraKeys, { strict: true });
  assert.equal(extraStrict.valid, false);
  assert.ok(extraStrict.errors.some(e => e.path === 'unknownTop' && e.code === 'UNKNOWN_KEY'));
  assert.ok(extraStrict.errors.some(e => e.path === 'surface.unknownSurface' && e.code === 'UNKNOWN_KEY'));

  // 6. Catastrophic backtracking regex in model match rule
  const redos = validateRecipe({
    mascot: { modelBindings: [{ id: 'evil-bot', match: ['/(a+)+$/'] }] },
  });
  assert.equal(redos.valid, false);
  assert.ok(redos.errors.some(e => e.path === 'mascot.modelBindings[0].match[0]' && e.code === 'UNSAFE_REGEX'));

  // 7. Insecure HTTP vs remote HTTPS policy
  const httpDefault = validateRecipe({ backdrop: { ambient: 'wallpaper', wallpaper: 'http://example.com/bg.png' } });
  assert.equal(httpDefault.valid, true);
  assert.ok(httpDefault.warnings.some(w => w.code === 'INSECURE_URL'));
  const httpStrict = validateRecipe({ backdrop: { ambient: 'wallpaper', wallpaper: 'http://example.com/bg.png' } }, { strict: true });
  assert.equal(httpStrict.valid, false);
  assert.ok(httpStrict.errors.some(e => e.code === 'INSECURE_URL'));
  const httpsBlocked = validateRecipe(
    { backdrop: { ambient: 'wallpaper', wallpaper: 'https://example.com/bg.png' } },
    { allowRemoteAssets: false },
  );
  assert.equal(httpsBlocked.valid, false);
  assert.ok(httpsBlocked.errors.some(e => e.code === 'REMOTE_ASSET'));
});

// ---------------------------------------------------------------------------
// 4. TypeScript Definitions (`types/index.d.ts`) Verification
// ---------------------------------------------------------------------------

test('types/index.d.ts parses cleanly and matches all main and subpath runtime exports', async () => {
  // Parse syntax via Node 22 built-in SWC TypeScript parser.
  assert.doesNotThrow(() => stripTypeScriptTypes(dts));

  // If tsc happens to be available on PATH, run full strict typechecking too.
  let hasTsc = false;
  try {
    execFileSync('tsc', ['--version'], { stdio: 'ignore' });
    hasTsc = true;
  } catch { /* tsc not installed in this zero-dep environment */ }
  if (hasTsc) {
    execFileSync('tsc', [
      '--noEmit', '--strict', '--skipLibCheck',
      '--target', 'ES2022', '--lib', 'ES2022,DOM',
      '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
      fileURLToPath(dtsPath),
    ], { stdio: 'inherit' });
  }

  // Verify every named export of src/index.mjs is declared at top level (and no spurious runtime exports exist).
  const mainMod = await import('../src/index.mjs');
  const mainExports = Object.keys(mainMod).sort();
  for (const name of mainExports) {
    assert.match(dts, new RegExp(`^export\\s+declare\\s+(?:function|const)\\s+${name}\\b`, 'm'),
      `types/index.d.ts missing main export: ${name}`);
  }
  const declaredRuntime = [...dts.matchAll(/^export\s+declare\s+(?:function|const)\s+([A-Za-z0-9_$]+)\b/gm)].map(m => m[1]);
  for (const name of new Set(declaredRuntime)) {
    assert.ok(mainExports.includes(name), `types/index.d.ts declares non-existent src/index.mjs export: ${name}`);
  }

  // Verify flagship SDK interfaces are exported.
  for (const iface of [
    'Recipe', 'PartialRecipe', 'RecipeMeta', 'SurfaceConfig', 'SurfaceRoleOverride',
    'ComposerSurfaceOverride', 'BackdropConfig', 'TypingFxConfig', 'MascotConfig',
    'OrnamentsConfig', 'PolicyConfig', 'ThemeEngine', 'DoctorReport', 'BackupManifest',
    'ValidationResult', 'ValidationIssue', 'ValidateRecipeOptions', 'ShareEncodeResult',
    'ShareDecodeResult', 'NativeThemeExport', 'HarmonyRule', 'HarmonyVibe',
    'HarmonyContrastTarget', 'OklchColor', 'HarmonyThemeOptions', 'HarmonyThemeResult',
    'HarmonyVariantsOptions', 'HarmonySubpathModule', 'PackageSubpathExports',
  ]) {
    assert.match(dts, new RegExp(`^export\\s+(?:interface|type)\\s+${iface}\\b`, 'm'),
      `types/index.d.ts missing type/interface: ${iface}`);
  }

  // Verify PartialMascotConfig.customAvatars does not accept null (matches recipe.mjs & schema).
  const partialMascotMatch = /export\s+interface\s+PartialMascotConfig\s*\{([\s\S]*?)\n\}/.exec(dts);
  assert.ok(partialMascotMatch);
  assert.match(partialMascotMatch[1], /customAvatars\?:\s*CustomAvatars;/);

  // Verify every ESM subpath in package.json exports + ./validate matches all of its runtime exports.
  const subpathEntries = [...Object.entries(pkg.exports), ['./validate', './src/core/validate.mjs']];
  for (const [subpath, rawTarget] of subpathEntries) {
    const target = typeof rawTarget === 'string' ? rawTarget : rawTarget?.import;
    if (subpath === '.' || typeof target !== 'string' || !target.endsWith('.mjs')) continue;
    const mod = await import(new URL('.' + target, import.meta.url));
    const escaped = subpath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mapMatch = new RegExp(`['"]${escaped}['"]:\\s*([A-Za-z0-9_]+)`).exec(dts);
    assert.ok(mapMatch, `PackageSubpathExports missing entry for ${subpath}`);
    const ifaceMatch = new RegExp(`export\\s+interface\\s+${mapMatch[1]}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(dts);
    assert.ok(ifaceMatch, `Missing interface ${mapMatch[1]} for ${subpath}`);
    for (const exportName of Object.keys(mod)) {
      assert.match(ifaceMatch[1], new RegExp(`\\b${exportName}\\s*[:(]`),
        `Subpath ${subpath} (${mapMatch[1]}) missing export: ${exportName}`);
    }
  }

  // Verify ./harmony subpath exports exact { types, import } map and zero runtime dependencies.
  assert.deepEqual(pkg.exports['./harmony'], {
    types: './types/index.d.ts',
    import: './src/core/harmony.mjs',
  });
  assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0);

  // Verify key TS string-literal unions stay synchronized with runtime registries.
  for (const value of [
    ...Object.keys(BUILTIN_PRESETS),
    ...REGISTRY.surfaces.shape,
    ...REGISTRY.surfaces.border,
    ...REGISTRY.surfaces.palette,
    ...REGISTRY.surfaces.colorSource,
    ...REGISTRY.backdrops,
    ...REGISTRY.ambient,
    ...REGISTRY.typingFx,
    ...REGISTRY.anchors,
    ...REGISTRY.palettes,
    ...REGISTRY.scopes,
    ...REGISTRY.restraints,
    ...TARGETS,
    ...exportNativeTheme.formats,
    ...IMPORT_THEME_FORMATS,
    ...HARMONY_RULES,
    ...HARMONY_VIBES,
  ]) {
    assert.ok(dts.includes(`'${value}'`), `types/index.d.ts missing union literal '${value}'`);
  }

  // Exact union parity for NativeThemeTarget (12 formats), DetectedImportThemeFormat (7 formats),
  // and Harmony unions (6 rules, 6 vibes, AA|AAA contrast targets).
  const nativeTargetUnion = /export\s+type\s+NativeThemeTarget\s*=([\s\S]*?);/.exec(dts);
  assert.ok(nativeTargetUnion, 'types/index.d.ts missing NativeThemeTarget union');
  const declaredNativeTargets = [...nativeTargetUnion[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.deepEqual(declaredNativeTargets, [...exportNativeTheme.formats]);

  const importFormatUnion = /export\s+type\s+DetectedImportThemeFormat\s*=([\s\S]*?);/.exec(dts);
  assert.ok(importFormatUnion, 'types/index.d.ts missing DetectedImportThemeFormat union');
  const declaredImportFormats = [...importFormatUnion[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.deepEqual(declaredImportFormats, IMPORT_THEME_FORMATS.filter(f => f !== 'auto'));

  const harmonyRuleUnion = /export\s+type\s+HarmonyRule\s*=([\s\S]*?);/.exec(dts);
  assert.ok(harmonyRuleUnion, 'types/index.d.ts missing HarmonyRule union');
  assert.deepEqual([...harmonyRuleUnion[1].matchAll(/'([^']+)'/g)].map(m => m[1]), [...HARMONY_RULES]);

  const harmonyVibeUnion = /export\s+type\s+HarmonyVibe\s*=([\s\S]*?);/.exec(dts);
  assert.ok(harmonyVibeUnion, 'types/index.d.ts missing HarmonyVibe union');
  assert.deepEqual([...harmonyVibeUnion[1].matchAll(/'([^']+)'/g)].map(m => m[1]), [...HARMONY_VIBES]);

  const harmonyContrastUnion = /export\s+type\s+HarmonyContrastTarget\s*=([\s\S]*?);/.exec(dts);
  assert.ok(harmonyContrastUnion, 'types/index.d.ts missing HarmonyContrastTarget union');
  assert.deepEqual([...harmonyContrastUnion[1].matchAll(/'([^']+)'/g)].map(m => m[1]), ['AA', 'AAA']);
});

// ---------------------------------------------------------------------------
// 5. Drop-in Web Embed Example Static & Headless Chromium Verification
// ---------------------------------------------------------------------------

test('examples/web-embed files are standalone, zero-dependency, and document the <20-line ESM embed', () => {
  const htmlPath = new URL('../examples/web-embed/index.html', import.meta.url);
  const readmePath = new URL('../examples/web-embed/README.md', import.meta.url);
  assert.ok(existsSync(htmlPath));
  assert.ok(existsSync(readmePath));

  const html = readFileSync(htmlPath, 'utf8');
  const readme = readFileSync(readmePath, 'utf8');
  assert.match(html, /href="\.\.\/\.\.\/src\/modules\/theme\.css"/);
  assert.match(html, /import\s+\{\s*createBubbleEngine\s*\}\s+from\s+['"]\.\.\/\.\.\/src\/core\/engine\.mjs['"]/);
  assert.match(html, /data-ab-role="user"/);
  assert.match(html, /data-ab-role="assistant"/);
  assert.match(html, /data-ab-role="composer"/);
  assert.doesNotMatch(html, /https?:\/\/(?:cdn\.|unpkg\.|esm\.sh|fonts\.googleapis)/i, 'Must not rely on external CDNs');

  const jsFence = /```js\n([\s\S]*?)```/.exec(readme);
  assert.ok(jsFence, 'README must include a ```js embed snippet');
  const snippetLines = jsFence[1].trim().split('\n');
  assert.ok(snippetLines.length < 20, `Embed snippet should be <20 lines, got ${snippetLines.length}`);
});

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

test('examples/web-embed/index.html mounts cleanly in Chromium with live theme switching, typing FX, and zero errors', browserRequired, async t => {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const rel = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
    const full = resolve(repoRoot, '.' + rel);
    if (!full.startsWith(repoRoot + sep) && full !== repoRoot) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const body = await readFile(full);
      res.writeHead(200, { 'Content-Type': mimeTypes[extname(full)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });

  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => server.close(done)));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/examples/web-embed/index.html`;

  const { evaluate, waitFor, errors } = await openTestPage(t, url, { monitor: true });
  await waitFor(`document.getElementById('chat')?.getAttribute('data-ab-runtime') === 'mounted'`);

  const initial = await evaluate(`({
    skin: document.getElementById('chat').getAttribute('data-ab-skin'),
    mode: document.getElementById('chat').getAttribute('data-ab-mode'),
    backdrop: document.getElementById('chat').getAttribute('data-ab-backdrop'),
    valid: document.getElementById('validation-badge').dataset.valid,
    typingSlot: Boolean(document.querySelector('[data-ab-role="composer"] [data-ab-slot="typing-fx"]')),
    mascotSlot: Boolean(document.querySelector('[data-ab-role="assistant"] [data-ab-slot="mascot"]')),
  })`);
  assert.equal(initial.skin, 'cyber-neon');
  assert.equal(initial.mode, 'dark');
  assert.equal(initial.backdrop, 'active');
  assert.equal(initial.valid, 'true');
  assert.equal(initial.typingSlot, true);
  assert.equal(initial.mascotSlot, true);

  // Switch theme to sakura-glass, toggle light mode, and toggle Zen mode.
  const switched = await evaluate(`(() => {
    const sel = document.getElementById('theme-select');
    sel.value = 'sakura-glass';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('mode-toggle').click();
    const chat = document.getElementById('chat');
    return {
      skin: chat.getAttribute('data-ab-skin'),
      mode: chat.getAttribute('data-ab-mode'),
      fx: document.getElementById('fx-select').value,
      valid: document.getElementById('validation-badge').dataset.valid,
    };
  })()`);
  assert.equal(switched.skin, 'sakura-breeze');
  assert.equal(switched.mode, 'light');
  assert.equal(switched.fx, 'sakura-burst');
  assert.equal(switched.valid, 'true');

  // Type and send a message to exercise live composer input + DOM mutation observation.
  await evaluate(`(() => {
    const msg = document.getElementById('message');
    msg.textContent = 'Hello Agent Bubbles!';
    msg.dispatchEvent(new InputEvent('input', { bubbles: true, data: '!' }));
    document.getElementById('composer').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  })()`);

  await waitFor(`document.querySelectorAll('[data-ab-role="user"]').length === 3 && document.getElementById('chat').getAttribute('data-ab-status') === 'done'`);

  const zenAfter = await evaluate(`(() => {
    document.getElementById('zen-toggle').click();
    return document.getElementById('chat').getAttribute('data-ab-zen');
  })()`);
  assert.equal(zenAfter, 'true');

  assert.deepEqual(errors, [], `Expected zero runtime/HTTP errors in web-embed demo, got: ${errors.join('; ')}`);
});

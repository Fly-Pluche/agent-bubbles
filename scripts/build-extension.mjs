import { cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileThemeCss } from '../src/core/compile.mjs';
import { licenseBanner, resolveBuildOptions, runtimeAssets } from '../src/core/compile-options.mjs';
import { bundleRuntime } from '../src/core/inline-bundle.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { renderChibiSvg } from '../src/personas/chibi-svg.mjs';
import { starship } from '../src/modules/backdrop/starship.mjs';
import { whaleFall } from '../src/modules/backdrop/whale-fall.mjs';
import { tokyoRain } from '../src/modules/backdrop/tokyo-rain.mjs';
import { kyotoAutumn } from '../src/modules/backdrop/kyoto-autumn.mjs';
import { fireflyForest } from '../src/modules/backdrop/firefly-forest.mjs';
import { liquidGlass } from '../src/modules/backdrop/liquid-glass.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { swatchColors } from '../playground/swatches.mjs';
import { renderIconPng } from '../extension/icons.mjs';
import { SUPPORTED_ORIGINS } from '../extension/controller.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const EXTENSION_TARGETS = Object.freeze(['chromium', 'firefox']);
export const DEFAULT_EXTENSION_OUT = Object.freeze({
  chromium: 'dist-extension',
  firefox: 'dist-extension-firefox',
});
export const FIREFOX_GECKO_SETTINGS = Object.freeze({
  id: 'agent-bubbles@fly-pluche.github.io',
  strict_min_version: '121.0',
  data_collection_permissions: Object.freeze({
    required: Object.freeze(['none']),
  }),
});
const ICON_SIZES = [16, 32, 48, 128];
const POPUP_FILES = ['popup.html', 'popup.css', 'popup.mjs', 'controller.mjs', 'recipe-import.mjs', 'i18n.mjs'];
const WEBP_PERSONAS = ['gemini', 'claude', 'chatgpt', 'deepseek'];
const SVG_PERSONAS = ['qwen', 'grok', 'kimi'];
const FLAGSHIP_SCENES = Object.freeze({
  starship,
  'whale-fall': whaleFall,
  'tokyo-rain': tokyoRain,
  'kyoto-autumn': kyotoAutumn,
  'firefly-forest': fireflyForest,
  'liquid-glass': liquidGlass,
});
const RECIPE_VALIDATOR_FILES = [
  'src/core/recipe.mjs',
  'src/core/registry.mjs',
  'src/core/detect.mjs',
  'src/core/share.mjs',
  'src/core/contrast.mjs',
  'src/core/validate.mjs',
  'src/core/harmony.mjs',
  'src/personas/assets.mjs',
  'src/modules/mascot/matcher.mjs',
];

async function physicalPath(path) {
  try {
    return await realpath(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return join(await physicalPath(dirname(path)), basename(path));
  }
}

async function outputPath(out) {
  if (typeof out !== 'string' || !out.trim() || out.split(/[\\/]/).includes('..')) {
    throw new Error('Invalid extension output path');
  }
  const requested = resolve(out);
  const stat = await lstat(requested).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (stat && !stat.isDirectory()) throw new Error('Extension output must be a directory');
  const path = await physicalPath(requested);
  const repo = await realpath(root);
  const first = relative(repo, path).split(sep)[0];
  if (
    repo === path ||
    repo.startsWith(path.endsWith(sep) ? path : path + sep) ||
    ['src', 'playground', 'assets', 'examples', 'scripts', 'bin', 'docs', 'tests', 'extension', '.git', '.github'].includes(first)
  ) {
    throw new Error('Refusing to replace a repository directory');
  }
  const existing = stat ? await readdir(path) : [];
  if (existing.length) {
    const manifestText = await readFile(join(path, 'manifest.json'), 'utf8').catch(() => '');
    const runtimeStat = await lstat(join(path, 'runtime/runtime.js')).catch(() => null);
    let validPrevious = false;
    try {
      const parsed = JSON.parse(manifestText);
      validPrevious = parsed?.manifest_version === 3 && parsed?.name === 'Agent Bubbles' && Boolean(runtimeStat?.isFile());
    } catch {
      validPrevious = false;
    }
    if (!validPrevious) {
      throw new Error('Extension output contains files from outside a previous extension build');
    }
  }
  return path;
}

// Inline each unique WebP data URI once while preserving the full builtinAvatars state map.
function serializeAssets(assets) {
  const urls = new Set();
  JSON.stringify(assets, (_, value) => {
    if (typeof value === 'string' && value.startsWith('data:image/')) urls.add(value);
    return value;
  });
  const indices = new Map([...urls].map((url, i) => [url, i]));
  function literal(value) {
    if (typeof value === 'string' && indices.has(value)) return 'images[' + indices.get(value) + ']';
    if (Array.isArray(value)) return '[' + value.map(literal).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.entries(value)
        .filter(([, child]) => child !== undefined)
        .map(([key, child]) => '[' + JSON.stringify(key) + ']:' + literal(child))
        .join(',') + '}';
    }
    return JSON.stringify(value);
  }
  return (
    'const images=' + JSON.stringify([...urls]) + ';\n' +
    'const builtinAvatars=' + literal(assets) + ';'
  ).replaceAll('<', '\\u003c');
}

function buildRuntimeBundle() {
  const settings = resolveBuildOptions({ target: 'generic', bundleAllModules: true });
  const builtinAvatars = runtimeAssets(settings, {});
  const fragment = bundleRuntime({ target: 'generic', browserExtension: true, bundleAllModules: true });
  if (!/\bconst attachRuntime\s*=/.test(fragment)) {
    throw new Error('Unexpected runtime fragment: missing final attachRuntime binding');
  }
  const credits = Object.keys(builtinAvatars).length
    ? '/*! Bundled WebP portraits: AI Gijinka gallery, https://genderswapai.com/zh-CN/ai-gijinka (see ATTRIBUTION.md). */\n'
    : '';
  return (
    licenseBanner +
    credits +
    ';(() => {\n' +
    '  "use strict";\n' +
    '  if (typeof globalThis.__AB_EXT_MOUNT__ === "function") return;\n' +
    fragment + '\n' +
    serializeAssets(builtinAvatars) + '\n' +
    '  globalThis.__AB_EXT_MOUNT__ = recipe => Boolean(attachRuntime({ target: "generic", recipe, builtinAvatars }));\n' +
    '})();\n'
  );
}

async function buildAutoApplyBundle() {
  const raw = await readFile(join(root, 'extension/auto-apply.mjs'), 'utf8');
  const body = raw
    .replace(/^export\s+(?=(?:const|function|async\s+function)\b)/gm, '')
    .trim();
  return (
    licenseBanner +
    ';(() => {\n' +
    '  "use strict";\n' +
    '  if (globalThis.__AB_EXT_AUTO_APPLY_STARTED__) return;\n' +
    '  globalThis.__AB_EXT_AUTO_APPLY_STARTED__ = true;\n' +
    body + '\n' +
    '  void runAutoApply();\n' +
    '})();\n'
  );
}

function resolveSceneMeta(recipe) {
  const effect = recipe.backdrop.effect;
  if (Object.hasOwn(FLAGSHIP_SCENES, effect)) {
    return { scene: `../assets/scenes/${effect}.svg`, sceneStyle: effect };
  }
  if (effect === 'starlight') {
    const isPixel = recipe.basePreset === 'pixel-retro';
    return {
      scene: isPixel ? '../assets/scenes/pixel-starlight.svg' : '../assets/scenes/starlight.svg',
      sceneStyle: isPixel ? 'pixel' : 'starlight',
    };
  }
  if (effect === 'sakura-rain') {
    return { scene: '../assets/scenes/sakura-rain.svg', sceneStyle: 'sakura' };
  }
  if (effect === 'snowfall') {
    return { scene: '../assets/scenes/snowfall.svg', sceneStyle: 'snow' };
  }
  if (recipe.basePreset === 'sakura-breeze') {
    return { scene: '../assets/scenes/sakura-rain.svg', sceneStyle: 'sakura' };
  }
  if (recipe.basePreset === 'winter-snow') {
    return { scene: '../assets/scenes/snowfall.svg', sceneStyle: 'snow' };
  }
  if (recipe.basePreset === 'pixel-retro') {
    return { scene: '../assets/scenes/pixel-starlight.svg', sceneStyle: 'pixel' };
  }
  const styleByPreset = {
    'paper-journal': 'paper',
    'cyber-neon': 'cyber',
    'qq-chibi': 'qq',
  };
  return { scene: null, sceneStyle: styleByPreset[recipe.basePreset] ?? 'clean' };
}

function resolveAvatarPath(personaId) {
  if (WEBP_PERSONAS.includes(personaId)) return `../assets/avatars/${personaId}-idle.webp`;
  if (SVG_PERSONAS.includes(personaId)) return `../assets/avatars/${personaId}-idle.svg`;
  return '../assets/avatars/gemini-idle.webp';
}

async function extractVistaScenes() {
  const css = await readFile(join(root, 'src/modules/backdrop/vistas.css'), 'utf8');
  const rules = [
    ['sakura-rain', /\[data-ab-particles="sakura-rain"\]::before\s*\{[\s\S]*?url\("data:image\/svg\+xml,([^"]+)"\)/],
    ['starlight', /\[data-ab-layer="backdrop"\]\[data-ab-ambient="none"\]\s*>\s*\[data-ab-particles="starlight"\]::before\s*\{[\s\S]*?url\("data:image\/svg\+xml,([^"]+)"\)/],
    ['snowfall', /\[data-ab-particles="snowfall"\]::before\s*\{[\s\S]*?url\("data:image\/svg\+xml,([^"]+)"\)/],
    ['pixel-starlight', /\[data-ab-skin="pixel-retro"\][\s\S]*?\[data-ab-particles="starlight"\]::before\s*\{[\s\S]*?url\("data:image\/svg\+xml,([^"]+)"\)/],
  ];
  const scenes = {};
  for (const [id, pattern] of rules) {
    const match = css.match(pattern);
    if (!match) throw new Error('Missing vista scene artwork in vistas.css: ' + id);
    scenes[id] = decodeURIComponent(match[1]);
  }
  return scenes;
}

async function buildCatalogModule() {
  const items = [];
  for (const page of THEME_PAGES) {
    const input = page.preset
      ? { basePreset: page.id, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(await readFile(join(root, 'examples/recipes', page.id + '.json'), 'utf8'));
    const recipe = normalizeRecipe(input, { strict: true });
    const { scene, sceneStyle } = resolveSceneMeta(recipe);
    items.push({
      id: page.id,
      slug: page.slug,
      title: page.title,
      titleZh: page.titleZh,
      tags: page.tags,
      featured: page.featured,
      preset: page.preset,
      previewMode: page.previewMode,
      previewPersona: page.previewPersona,
      avatar: resolveAvatarPath(page.previewPersona),
      scene,
      sceneStyle,
      swatches: swatchColors(page.id, recipe.basePreset),
      recipe,
    });
  }
  const serialized = JSON.stringify(items, null, 2).replaceAll('<', '\\u003c');
  return '// Generated from playground/theme-pages.mjs, playground/swatches.mjs, presets and examples/recipes.\n' +
    'export const THEMES = Object.freeze(' + serialized + ');\n';
}

export function normalizeTarget(target = 'chromium') {
  if (typeof target !== 'string' || !EXTENSION_TARGETS.includes(target)) {
    throw new Error(`Unsupported extension target: ${String(target)} (expected chromium or firefox)`);
  }
  return target;
}

export function buildManifestForTarget(baseManifest, { version, target = 'chromium' } = {}) {
  const resolvedTarget = normalizeTarget(target);
  const manifest = structuredClone(baseManifest);
  if (version) manifest.version = version;
  manifest.optional_host_permissions = SUPPORTED_ORIGINS.map(origin => `${origin}/*`);
  if (resolvedTarget === 'firefox') {
    manifest.browser_specific_settings = {
      gecko: {
        id: FIREFOX_GECKO_SETTINGS.id,
        strict_min_version: FIREFOX_GECKO_SETTINGS.strict_min_version,
        data_collection_permissions: {
          required: [...FIREFOX_GECKO_SETTINGS.data_collection_permissions.required],
        },
      },
    };
  }
  return manifest;
}

export async function buildExtension({ target = 'chromium', out } = {}) {
  const resolvedTarget = normalizeTarget(target);
  out = await outputPath(out ?? DEFAULT_EXTENSION_OUT[resolvedTarget]);
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const baseManifest = JSON.parse(await readFile(join(root, 'extension/manifest.json'), 'utf8'));
  const manifest = buildManifestForTarget(baseManifest, { version: pkg.version, target: resolvedTarget });

  await mkdir(dirname(out), { recursive: true });
  const work = await mkdtemp(join(dirname(out), '.extension-build-'));
  const stage = join(work, 'ext');

  try {
    await mkdir(join(stage, 'popup'), { recursive: true });
    await mkdir(join(stage, 'runtime'), { recursive: true });
    await mkdir(join(stage, 'icons'), { recursive: true });
    await mkdir(join(stage, 'assets/avatars'), { recursive: true });
    await mkdir(join(stage, 'assets/scenes'), { recursive: true });
    await mkdir(join(stage, 'src/presets'), { recursive: true });

    await writeFile(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    await writeFile(join(stage, 'runtime/theme.css'), compileThemeCss({ target: 'generic', bundleAllModules: true }));
    await writeFile(join(stage, 'runtime/runtime.js'), buildRuntimeBundle());
    await writeFile(join(stage, 'runtime/auto-apply.js'), await buildAutoApplyBundle());
    await writeFile(join(stage, 'popup/catalog.mjs'), await buildCatalogModule());

    for (const persona of WEBP_PERSONAS) {
      await cp(join(root, 'assets/chibi', `${persona}-idle.webp`), join(stage, 'assets/avatars', `${persona}-idle.webp`));
    }
    for (const persona of SVG_PERSONAS) {
      // Normalize renderChibiSvg's process-local counter so repeated builds are byte-for-byte deterministic.
      const svg = renderChibiSvg(persona, 'idle', { size: 96, idSuffix: 'ext' })
        .replaceAll(/ab-hair-([a-z0-9-]+)-\d+-ext\b/g, 'ab-hair-$1-ext');
      await writeFile(join(stage, 'assets/avatars', `${persona}-idle.svg`), svg + '\n');
    }
    for (const [id, module] of Object.entries(FLAGSHIP_SCENES)) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 160">' + module.art.trim() + '</svg>\n';
      await writeFile(join(stage, 'assets/scenes', `${id}.svg`), svg);
    }
    const vistaScenes = await extractVistaScenes();
    for (const [id, svg] of Object.entries(vistaScenes)) {
      await writeFile(join(stage, 'assets/scenes', `${id}.svg`), svg + '\n');
    }

    for (const file of POPUP_FILES) {
      await cp(join(root, 'extension', file), join(stage, 'popup', file));
    }

    for (const file of RECIPE_VALIDATOR_FILES) {
      const dest = join(stage, file);
      await mkdir(dirname(dest), { recursive: true });
      await cp(join(root, file), dest);
    }

    const presetFiles = (await readdir(join(root, 'src/presets')))
      .filter(name => name.endsWith('.mjs'))
      .sort();
    for (const file of presetFiles) {
      await cp(join(root, 'src/presets', file), join(stage, 'src/presets', file));
    }

    for (const size of ICON_SIZES) {
      await writeFile(join(stage, 'icons', `icon-${size}.png`), renderIconPng(size));
    }

    await cp(join(root, 'LICENSE'), join(stage, 'LICENSE'));
    await cp(join(root, 'assets/chibi/ATTRIBUTION.md'), join(stage, 'ATTRIBUTION.md'));

    const entries = await readdir(stage, { recursive: true, withFileTypes: true });
    const files = entries
      .filter(entry => entry.isFile())
      .map(entry => relative(stage, join(entry.parentPath, entry.name)).replaceAll(sep, '/'))
      .sort();

    await rm(out, { recursive: true, force: true });
    await rename(stage, out);
    return { out, target: resolvedTarget, files };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

function parseBuildCliArgs(args) {
  const usage = 'Usage: node scripts/build-extension.mjs [--target chromium|firefox] [--out <dir>]';
  let out;
  let target;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--out') {
      if (out !== undefined || i + 1 >= args.length || args[i + 1] === '--out' || args[i + 1] === '--target') {
        throw new Error(usage);
      }
      out = args[++i];
    } else if (flag === '--target') {
      if (target !== undefined || i + 1 >= args.length || args[i + 1] === '--out' || args[i + 1] === '--target') {
        throw new Error(usage);
      }
      target = args[++i];
    } else {
      throw new Error(usage);
    }
  }
  return { ...(target !== undefined && { target }), ...(out !== undefined && { out }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const options = parseBuildCliArgs(process.argv.slice(2));
  const { out, target, files } = await buildExtension(options);
  console.log(`Built MV3 Extension (${target}): ${files.length} files in ${out}`);
}

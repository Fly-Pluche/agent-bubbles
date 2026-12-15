import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { renderRuntimeScript } from '../adapters/runtime.mjs';
import { getHost } from '../adapters/hosts.mjs';
import { hasDefaultChibiAssets, licenseBanner, resolveBuildOptions } from './compile-options.mjs';
export { resolveCompileRecipe } from './compile-options.mjs';
import { recipeToCssVars } from './recipe.mjs';

const read = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const manifest = JSON.parse(read('../../theme-pack.json'));
export const getThemePackManifest = () => structuredClone(manifest);

function usesWebpAssets({ recipe, bundleAllModules }, options = {}) {
  if (options.characterPack === false) return false;
  const wantsChibi = Boolean(
    bundleAllModules || (recipe.mascot.enabled && recipe.mascot.assetPack === 'builtin-chibi'),
  );
  if (!wantsChibi) return false;
  if (options.builtinAvatars != null) {
    return Object.keys(options.builtinAvatars).length > 0;
  }
  return hasDefaultChibiAssets(options.defaultPackPath);
}

function stripWebpOnlyBlocks(css) {
  return css.replace(/[ \t]*\/\* ab-webp-only:start \*\/[\s\S]*?\/\* ab-webp-only:end \*\/[ \t]*\r?\n?/g, '');
}

function themeCss(settings, options = {}) {
  const { target, recipe } = settings;
  const entry = new URL('../modules/theme.css', import.meta.url);
  let css = readFileSync(entry, 'utf8').replace(/@import url\("([^"]+)"\);/g,
    (_, file) => readFileSync(new URL(file, entry), 'utf8').trimEnd());
  if (!usesWebpAssets(settings, options)) {
    css = stripWebpOnlyBlocks(css);
  }
  const { selectors } = getHost(target);
  const adapter = selectors ? read('../adapters/' + selectors) : '';
  // Give a pre-tagged host the compiled recipe's initial values before the runtime mounts.
  const vars = Object.entries(recipeToCssVars(recipe))
    .filter(([, value]) => value != null)
    .map(([key, value]) => '  ' + key + ': ' + value + ';');
  const initial = '[data-ab-skin="' + recipe.basePreset + '"]:not([data-ab-runtime]) {\n' + vars.join('\n') + '\n}';
  return licenseBanner + [css.trimEnd(), adapter.trimEnd(), initial].filter(Boolean).join('\n\n') + '\n';
}

export function compileThemeCss(options = {}) {
  return themeCss(resolveBuildOptions(options), options);
}

export function compileRuntimeScript(options = {}) {
  const settings = resolveBuildOptions(options);
  return renderRuntimeScript(settings, options);
}

export async function buildArtifacts(options = {}) {
  const settings = resolveBuildOptions(options);
  const { recipe, target } = settings;
  const out = resolve(options.out ?? './dist');
  const resolved = {
    ...recipe, recipe, target, skin: recipe.basePreset, scope: recipe.policy.scope,
    showComposerMascot: recipe.mascot.enabled && recipe.mascot.composerPlacement !== 'off',
    snowfall: recipe.backdrop.effect !== 'snowfall' ? 'off' : recipe.backdrop.intensity >= 1 ? 'blizzard' : 'gentle',
    customAvatars: recipe.mascot.customAvatars,
  };
  const files = {
    'agent-bubbles.css': themeCss(settings, options),
    'agent-bubbles.js': renderRuntimeScript(settings, options),
    'theme-pack.resolved.json': JSON.stringify({ ...manifest, resolved }, null, 2) + '\n',
  };
  await mkdir(out, { recursive: true });
  await Promise.all(Object.entries(files).map(([name, data]) => writeFile(resolve(out, name), data)));
  return Object.keys(files).map(name => resolve(out, name));
}

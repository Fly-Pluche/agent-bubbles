import { licenseBanner, resolveBuildOptions, runtimeAssets } from '../../core/compile-options.mjs';
import { bundleRuntime } from '../../core/inline-bundle.mjs';
import { leanModuleIds } from '../../core/bundle-profile.mjs';

// Asset packs commonly map several states to one WebP. Reference each unique
// embedded image once while preserving the exact JSON structure and user keys.
function serializeConfig(config) {
  const urls = new Set();
  JSON.stringify(config, (_, value) => {
    if (typeof value === 'string' && value.startsWith('data:image/')) urls.add(value);
    return value;
  });
  const indices = new Map([...urls].map((url, i) => [url, i]));
  function literal(value) {
    if (typeof value === 'string' && indices.has(value)) return 'images[' + indices.get(value) + ']';
    if (Array.isArray(value)) return '[' + value.map(literal).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.entries(value).filter(([, child]) => child !== undefined)
        .map(([key, child]) => '[' + JSON.stringify(key) + ']:' + literal(child)).join(',') + '}';
    }
    return JSON.stringify(value);
  }
  return ('const images=' + JSON.stringify([...urls]) + ';\nconst config=' + literal(config) + ';').replaceAll('<', '\\u003c');
}

export function generateRuntimeScript(options = {}) {
  const settings = resolveBuildOptions({ target: 'antigravity', ...options });
  return renderRuntimeScript(settings, options);
}

export function renderRuntimeScript(settings, options = {}) {
  const { recipe, target } = settings;
  const builtinAvatars = runtimeAssets(settings, options);
  const credits = options.builtinAvatars == null && Object.keys(builtinAvatars).length
    ? '/*! Bundled WebP portraits: AI Gijinka gallery, https://genderswapai.com/zh-CN/ai-gijinka (see assets/chibi/ATTRIBUTION.md). */\n' : '';
  const config = { recipe, target, builtinAvatars };
  if (settings.lean && !settings.bundleAllModules) config.modules = leanModuleIds(recipe);
  return licenseBanner + credits + ';(() => {\n' + bundleRuntime(settings) + '\n' + serializeConfig(config) +
    '\nattachRuntime(config, typeof ctx !== "undefined" ? ctx : typeof themeCtx !== "undefined" ? themeCtx : globalThis.__AG_CODEX_CTX__);\n})();';
}

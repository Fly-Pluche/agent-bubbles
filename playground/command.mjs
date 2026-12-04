import { moduleFlags, optionsFromFlags } from '../src/core/cli-flags.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';

export function sameValues(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameValues(a[key], b[key]));
}

function shellQuote(value, windows) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  if (windows) {
    // PowerShell treats typographic quotes as delimiters too.
    if (/["“”„`$]/u.test(value)) return "'" + value.replace(/['‘’‚‛]/gu, "'$&") + "'";
    return '"' + value + '"';
  }
  if (value.includes('!')) return "'" + value.replaceAll("'", "'\\''") + "'";
  return '"' + value.replace(/["\\$`]/g, '\\$&') + '"';
}

function flagsFor(recipe) {
  const baseline = normalizeRecipe({ basePreset: recipe.basePreset });
  const flags = { preset: recipe.basePreset };
  for (const key of ['mode', 'persona', 'status']) {
    if (recipe[key] !== baseline[key]) flags[key] = recipe[key];
  }
  for (const [flag, path] of Object.entries(moduleFlags)) {
    if (flag === 'wallpaper') continue; // Keep uploaded images and long URLs out of terminal commands.
    const read = r => path.split('.').reduce((value, part) => value?.[part], r);
    const value = read(recipe);
    if (value != null && value !== read(baseline)) flags[flag] = String(value);
  }
  if (flags.accent) flags['color-source'] = recipe.surface.colorSource;
  if (recipe.backdrop.forceEffect !== baseline.backdrop.forceEffect) flags.backdrop = recipe.backdrop.effect;
  if (!recipe.mascot.enabled) flags.mascot = 'off';
  else if (recipe.mascot.assetPack !== baseline.mascot.assetPack) flags.mascot = recipe.mascot.assetPack;

  // Check the entire normalized result. New fields and composite flags that cannot reproduce
  // a particular combination automatically fall back to the exported JSON.
  const restored = normalizeRecipe(optionsFromFlags(flags));
  return sameValues(restored, recipe) ? flags : null;
}

export function commandFor(recipe, studioInfo) {
  const cliPath = studioInfo.cliPath || 'bin/cli.mjs';
  const windows = /^(?:[a-z]:[\\/]|\\\\)/i.test(cliPath);
  const args = ['node', cliPath, 'install-codex-theme'];
  const flags = flagsFor(recipe);
  if (flags) {
    for (const [flag, value] of Object.entries(flags)) args.push('--' + flag, value);
  } else {
    const useSavedFile = studioInfo.hasSavedFile && studioInfo.savedRecipePath;
    args.push('--recipe', useSavedFile ? studioInfo.savedRecipePath : 'recipe.json');
  }
  return { command: args.map(arg => shellQuote(arg, windows)).join(' '), needsRecipeFile: !flags };
}

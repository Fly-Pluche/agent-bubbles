import { lstatSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { resolveCompileRecipe } from '../core/compile-options.mjs';
import { getHost } from './hosts.mjs';

export function desktopHost(target) {
  const host = getHost(target);
  if (!host.matchesUrl) throw new TypeError('Choose a desktop host: antigravity, codex or dsh.');
  return host;
}

export const defaultUserDir = () => join(homedir(), '.gemini', 'antigravity', 'codex-theme', 'user');

export function recipePathForTarget(userDir, target) {
  return join(userDir, target === 'antigravity' ? 'agent-bubbles.recipe.json' : `agent-bubbles.${target}.recipe.json`);
}

export function codexThemeInstalled(userDir) {
  return statSync(resolve(userDir, '../core'), { throwIfNoEntry: false })?.isDirectory() === true;
}

export function inspectSavedRecipe(userDir, target, { includeRecipe = false } = {}) {
  const path = recipePathForTarget(userDir, target);
  let exists = false;
  try {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    exists = Boolean(stat);
    if (stat && !stat.isFile()) throw new Error('Expected a regular saved recipe file.');
    const recipe = exists && resolveCompileRecipe({ recipe: path });
    return { path, exists, valid: exists, error: null, ...(includeRecipe && exists && { recipe }) };
  } catch (error) {
    return { path, exists, valid: false, error: error.message };
  }
}

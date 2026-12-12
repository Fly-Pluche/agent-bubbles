import { normalizeRecipe } from '../src/core/recipe.mjs';

export const featuredMixes = [
  { id: 'starship', previewMode: 'dark', previewPersona: 'gemini' },
  { id: 'whale-fall', previewMode: 'dark', previewPersona: 'deepseek' },
  { id: 'tokyo-rain', previewMode: 'dark', previewPersona: 'chatgpt' },
  { id: 'kyoto-autumn', previewMode: 'light', previewPersona: 'claude' },
  { id: 'firefly-forest', previewMode: 'dark', previewPersona: 'gemini' },
  { id: 'liquid-glass', previewMode: 'light', previewPersona: 'chatgpt' },
  { id: 'obsidian-starlight-cyber', previewMode: 'dark', previewPersona: 'gemini', host: 'antigravity' },
  { id: 'night-sakura-velvet', previewMode: 'dark', previewPersona: 'chatgpt', host: 'codex' },
  { id: 'arctic-frost-whale', previewMode: 'dark', previewPersona: 'deepseek', host: 'dsh' },
  { id: 'qq-chibi', preset: 'qq-chibi', previewMode: 'dark', previewPersona: 'gemini' },
  { id: 'paper-journal', preset: 'paper-journal', previewMode: 'light', previewPersona: 'claude' },
  { id: 'cyber-frosted-snow', previewMode: 'dark', previewPersona: 'gemini' },
  { id: 'sakura-glass-caret', previewMode: 'light', previewPersona: 'gemini' },
  { id: 'minimal-focus-composer', previewMode: 'dark', previewPersona: 'claude' },
  { id: 'retro-arcade-pop', previewMode: 'dark', previewPersona: 'qwen' },
];

export async function loadFeatured(mix) {
  if (mix.preset) {
    return normalizeRecipe({
      basePreset: mix.preset, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' },
    }, { strict: true });
  }
  const response = await fetch(new URL('../examples/recipes/' + mix.id + '.json', import.meta.url));
  if (!response.ok) throw new Error(mix.id + ' · HTTP ' + response.status);
  return normalizeRecipe(await response.json(), { strict: true });
}

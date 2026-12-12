import { BUILTIN_PRESETS } from '../src/presets/index.mjs';
import { featuredMixes, loadFeatured } from './featured.mjs';
import { I18N } from './i18n.mjs';

// Preserve links already in circulation. Other pages use their original recipe IDs.
const aliases = {
  'obsidian-starlight-cyber': 'starlight',
  'night-sakura-velvet': 'sakura',
  'arctic-frost-whale': 'frost',
  'minimal-focus-composer': 'focus',
};

const descriptions = {
  starship: 'Plot a course through deep space with a luminous cockpit and cool starlight.',
  'whale-fall': 'Type under the waves as tiny air bubbles rise from the cursor.',
  'tokyo-rain': 'See the city lights through rainy glass and type in a neon glow.',
  'kyoto-autumn': 'Try warm paper, falling maple leaves and a quiet autumn palette.',
  'firefly-forest': 'Write by the glow of fireflies and watch golden sparks follow your words.',
  'liquid-glass': 'Layer translucent bubbles over soft light with a trail of prism glints.',
  'obsidian-starlight-cyber': 'Switch models and watch your companion react against a sky full of stars.',
  'night-sakura-velvet': 'Type a few words to scatter petals at the cursor under falling cherry blossoms.',
  'arctic-frost-whale': 'Type to melt the frost on snowy glass and meet the DeepSeek companion.',
  'qq-chibi': 'Try pastel bubbles with character tails, a pop-out companion and typing sparkles.',
  'paper-journal': 'Write on stitched paper with a little washi tape and a stamped nameplate.',
  'cyber-frosted-snow': 'Watch snow fall over translucent neon chat bubbles as you type.',
  'sakura-glass-caret': 'Try translucent cherry blossom bubbles with petals that follow the caret.',
  'minimal-focus-composer': 'Try a quiet chat layout with a rounded composer and a single companion.',
  'retro-arcade-pop': 'Switch between Qwen and Grok in a pixel arcade with a starry backdrop.',
  imessage: 'Try clean, rounded messages with familiar speech bubble tails.',
  'winter-snow': 'Type to melt icy corners under falling snow.',
  'sakura-breeze': 'Try a flowering branch over the composer and petals that burst as you type.',
  'pixel-retro': 'Write in pixel frames with tiny arrow ornaments and bursts of pixel confetti.',
  'cyber-neon': 'Try sharp edges, fine neon outlines and a pulse of color as you type.',
};

// Editorial metadata for the public catalog. The source is the recipe's actual base preset.
const catalog = {
  starship: ['2026-12-12', 'cyber-neon', 'space', 'neon', 'typing'],
  'whale-fall': ['2026-12-12', 'imessage', 'nature', 'glass', 'typing'],
  'tokyo-rain': ['2026-12-12', 'cyber-neon', 'neon', 'glass', 'typing'],
  'kyoto-autumn': ['2026-12-12', 'paper-journal', 'nature', 'cozy', 'typing'],
  'firefly-forest': ['2026-12-12', 'imessage', 'nature', 'cozy', 'typing'],
  'liquid-glass': ['2026-12-12', 'imessage', 'glass', 'minimal', 'typing'],
  starlight: ['2026-12-07', 'cyber-neon', 'space', 'glass', 'typing'],
  sakura: ['2026-12-07', 'sakura-breeze', 'nature', 'cozy', 'typing'],
  frost: ['2026-12-07', 'winter-snow', 'nature', 'glass', 'typing'],
  'cyber-frosted-snow': ['2026-12-04', 'cyber-neon', 'glass', 'neon', 'typing'],
  'sakura-glass-caret': ['2026-12-04', 'sakura-breeze', 'nature', 'glass', 'typing'],
  focus: ['2026-12-04', 'imessage', 'minimal'],
  'retro-arcade-pop': ['2026-12-04', 'pixel-retro', 'space', 'pixel', 'typing'],
  imessage: ['2026-12-04', null, 'minimal'],
  'winter-snow': ['2026-12-04', null, 'nature', 'typing'],
  'sakura-breeze': ['2026-12-04', null, 'cozy', 'nature', 'typing'],
  'pixel-retro': ['2026-12-04', null, 'pixel', 'typing'],
  'cyber-neon': ['2026-12-04', null, 'neon', 'typing'],
  'qq-chibi': ['2026-12-04', null, 'cozy', 'typing'],
  'paper-journal': ['2026-12-04', null, 'cozy'],
};

// Studio and the live preview use the same ordered catalog. Keep each recipe
// once, including presets that already have a curated card and preview model.
const mixes = new Map(featuredMixes.map(mix => [mix.id, mix]));
for (const id of Object.keys(BUILTIN_PRESETS)) {
  if (mixes.has(id)) continue;
  const previewMode = ['imessage', 'sakura-breeze'].includes(id) ? 'light' : 'dark';
  const previewPersona = { imessage: 'chatgpt', 'winter-snow': 'deepseek', 'sakura-breeze': 'claude' }[id] ?? 'gemini';
  mixes.set(id, { id, preset: id, previewMode, previewPersona });
}

export const THEME_PAGES = Array.from(mixes.values(), mix => {
  const { id, previewMode, previewPersona } = mix;
  const featured = featuredMixes.includes(mix);
  const slug = aliases[id] ?? id;
  const [published, sourceSlug, ...tags] = catalog[slug];
  const title = lang => (featured ? I18N[lang].featuredNames : I18N[lang].options)[id];
  return {
    author: mix.author ?? 'Fly-Pluche', authorUrl: mix.authorUrl ?? 'https://github.com/Fly-Pluche',
    published, sourceSlug, tags, slug, id, title: title('en'), titleZh: title('zh'),
    description: descriptions[id], featured, preset: Boolean(mix.preset), host: mix.host, previewMode, previewPersona,
  };
});

export async function loadThemePage(page) {
  const mix = mixes.get(page.id);
  if (!mix) throw new RangeError('Unknown theme page: ' + page.id);
  return loadFeatured(mix);
}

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

// Six iconic developer-classic recipes promoted from examples/recipes/*.json.
export const DEVELOPER_CLASSICS = [
  {
    id: 'catppuccin-mocha',
    title: 'Catppuccin Mocha',
    titleZh: '卡布奇诺摩卡',
    description: 'Soothing pastel mauve and sapphire accents over velvety Mocha espresso surfaces with quiet starlight and caret sparkles.',
    descriptionZh: '柔和淡紫与蓝宝石点缀铺陈于天鹅绒摩卡底色之上，搭配微光星屑与光标星火。',
    mood: 'Velvet Espresso',
    moodZh: '摩卡丝绒',
    swatches: ['#1e1e2e', '#45475a', '#cba6f7', '#313244'],
    author: 'Agent Bubbles',
    authorUrl: 'https://github.com/Fly-Pluche',
    published: '2026-12-12',
    sourceSlug: 'qq-chibi',
    tags: ['cozy', 'glass', 'typing'],
    previewMode: 'dark',
    previewPersona: 'claude',
    collection: 'classics',
    classic: true,
  },
  {
    id: 'tokyo-night-storm',
    title: 'Tokyo Night Storm',
    titleZh: '东京之夜·风暴',
    description: 'Deep Tokyo Night indigo surfaces with crisp cyan-blue glow rims, subtle night rain streaks over an aurora wash, and caret neon pulse.',
    descriptionZh: '深邃东京夜蓝质感搭配青蓝细边微光，柔和夜雨斜落于极光底幕之上，伴随光标霓虹脉动。',
    mood: 'Indigo Rain',
    moodZh: '风暴夜蓝',
    swatches: ['#24283b', '#414868', '#7aa2f7', '#1f2335'],
    author: 'Agent Bubbles',
    authorUrl: 'https://github.com/Fly-Pluche',
    published: '2026-12-12',
    sourceSlug: 'cyber-neon',
    tags: ['neon', 'glass', 'typing'],
    previewMode: 'dark',
    previewPersona: 'gemini',
    collection: 'classics',
    classic: true,
  },
  {
    id: 'rose-pine-moon',
    title: 'Rosé Pine Moon',
    titleZh: '玫瑰松·暮月',
    description: 'Muted iris, rose, and warm gold atmospheric twilight inspired by Rosé Pine Moon and Dawn, with soft starlight and golden caret sparkles.',
    descriptionZh: '灵感源自 Rosé Pine 暮月与晨曦，低饱和鸢尾紫、玫瑰粉与柔金暮光交织，辅以静谧星光与暖金星火。',
    mood: 'Twilight Iris',
    moodZh: '暮月鸢尾',
    swatches: ['#232136', '#56526e', '#c4a7e7', '#2a273f'],
    author: 'Agent Bubbles',
    authorUrl: 'https://github.com/Fly-Pluche',
    published: '2026-12-12',
    sourceSlug: 'sakura-breeze',
    tags: ['cozy', 'nature', 'typing'],
    previewMode: 'dark',
    previewPersona: 'claude',
    collection: 'classics',
    classic: true,
  },
  {
    id: 'nord-aurora',
    title: 'Nord Aurora',
    titleZh: '北欧极光',
    description: 'Arctic frost polar slate surfaces and aurora teal-blue highlights inspired by Nord, paired with gentle snowfall and frost-melt keystrokes.',
    descriptionZh: '源自 Nord 极地石板灰与冰霜青蓝，搭配极光微光、细雪轻落与霜融键入动效。',
    mood: 'Polar Frost',
    moodZh: '极地冰霜',
    swatches: ['#2e3440', '#4c566a', '#88c0d0', '#3b4252'],
    author: 'Agent Bubbles',
    authorUrl: 'https://github.com/Fly-Pluche',
    published: '2026-12-12',
    sourceSlug: 'winter-snow',
    tags: ['nature', 'glass', 'minimal'],
    previewMode: 'dark',
    previewPersona: 'deepseek',
    collection: 'classics',
    classic: true,
  },
  {
    id: 'gruvbox-warm',
    title: 'Gruvbox Warm',
    titleZh: '复古暖棕 Gruvbox',
    description: 'Retro warm amber and terracotta accents on tactile cream paper and dark espresso surfaces inspired by Gruvbox, over a subtle dot-grid backdrop.',
    descriptionZh: '致敬经典 Gruvbox 复古琥珀与赤陶纸韵，深色如浓缩咖啡、浅色如暖米纸页，搭配细腻点阵底幕。',
    mood: 'Retro Amber',
    moodZh: '复古琥珀',
    swatches: ['#282828', '#504945', '#fabd2f', '#3c3836'],
    author: 'Agent Bubbles',
    authorUrl: 'https://github.com/Fly-Pluche',
    published: '2026-12-12',
    sourceSlug: 'paper-journal',
    tags: ['cozy', 'minimal', 'typing'],
    previewMode: 'dark',
    previewPersona: 'claude',
    collection: 'classics',
    classic: true,
  },
  {
    id: 'dracula-prism',
    title: 'Dracula Prism',
    titleZh: '德古拉棱镜',
    description: 'Iconic Dracula orchid, purple, and cyan crisp glass surfaces with specular prism refraction, twilight aurora glow, and prism keystrokes.',
    descriptionZh: '经典 Dracula 紫罗兰、兰花粉与青色通透玻璃，兼具棱镜高光折射、极光微晕与棱镜键入动效。',
    mood: 'Orchid Prism',
    moodZh: '紫罗兰棱镜',
    swatches: ['#282a36', '#44475a', '#bd93f9', '#1e1f29'],
    author: 'Agent Bubbles',
    authorUrl: 'https://github.com/Fly-Pluche',
    published: '2026-12-12',
    sourceSlug: 'cyber-neon',
    tags: ['glass', 'neon', 'typing'],
    previewMode: 'dark',
    previewPersona: 'chatgpt',
    collection: 'classics',
    classic: true,
  },
];

// Studio and the live preview use the same ordered catalog. Keep each recipe
// once, including presets that already have a curated card and preview model.
const mixes = new Map();
for (const mix of featuredMixes.slice(0, 6)) mixes.set(mix.id, mix);
for (const mix of DEVELOPER_CLASSICS) mixes.set(mix.id, mix);
for (const mix of featuredMixes.slice(6)) mixes.set(mix.id, mix);
for (const id of Object.keys(BUILTIN_PRESETS)) {
  if (mixes.has(id)) continue;
  const previewMode = ['imessage', 'sakura-breeze'].includes(id) ? 'light' : 'dark';
  const previewPersona = { imessage: 'chatgpt', 'winter-snow': 'deepseek', 'sakura-breeze': 'claude' }[id] ?? 'gemini';
  mixes.set(id, { id, preset: id, previewMode, previewPersona });
}

export const THEME_PAGES = Array.from(mixes.values(), mix => {
  const { id, previewMode, previewPersona } = mix;
  const featured = featuredMixes.includes(mix);
  const classic = Boolean(mix.classic);
  const slug = aliases[id] ?? id;
  const [published, sourceSlug, ...tags] = classic
    ? [mix.published, mix.sourceSlug, ...mix.tags]
    : catalog[slug];
  const title = lang => {
    if (classic) return lang === 'zh' ? mix.titleZh : mix.title;
    return (featured ? I18N[lang].featuredNames : I18N[lang].options)[id];
  };
  return {
    author: mix.author ?? 'Fly-Pluche',
    authorUrl: mix.authorUrl ?? 'https://github.com/Fly-Pluche',
    published,
    sourceSlug,
    tags,
    slug,
    id,
    title: title('en'),
    titleZh: title('zh'),
    description: classic ? mix.description : descriptions[id],
    ...(classic ? {
      descriptionZh: mix.descriptionZh,
      mood: mix.mood,
      moodZh: mix.moodZh,
      swatches: mix.swatches,
      collection: mix.collection,
    } : {}),
    classic,
    cover: 'playground/covers/' + slug + (classic ? '.svg' : '.png'),
    featured,
    preset: Boolean(mix.preset),
    host: mix.host,
    previewMode,
    previewPersona,
  };
});

export async function loadThemePage(page) {
  const mix = mixes.get(page.id);
  if (!mix) throw new RangeError('Unknown theme page: ' + page.id);
  return loadFeatured(mix);
}

const materials = {
  'qq-chibi': ['#e8e0ff', '#ab9bea', '#6953b1', '#fff6fe'],
  'winter-snow': ['#dcecf6', '#a6c7db', '#6594af', '#f7fcff'],
  'sakura-breeze': ['#f8e4e8', '#f4c9d2', '#bf828b', '#fff4e9'],
  'cyber-neon': ['#26213e', '#9156ca', '#44f6e7', '#292844'],
  'pixel-retro': ['#d7ddc9', '#a9b59a', '#424e38', '#eaf0de'],
  'paper-journal': ['#efe6d6', '#e4d3b2', '#a18c6a', '#fff6e4'],
  'imessage': ['#e1eaf8', '#4984cd', '#7195c6', '#fff'],
};

const featuredSwatches = {
  'obsidian-starlight-cyber': ['#141524', '#4e3f92', '#8f7cff', '#1c1d30'],
  'night-sakura-velvet': ['#231720', '#5a3649', '#e89bb4', '#31212c'],
  'arctic-frost-whale': ['#131e2c', '#2f5f8f', '#8ec5ff', '#1c2b3e'],
  'qq-chibi': ['#211d38', '#5e4aa8', '#b89eff', '#2a2446'],
  'paper-journal': ['#efe6d6', '#e4d3b2', '#a18c6a', '#fff6e4'],
  'cyber-frosted-snow': ['#172033', '#366ea8', '#52f0e6', '#212d42'],
  'sakura-glass-caret': ['#fff5f7', '#f7cfd9', '#d87a98', '#fffbf5'],
  'minimal-focus-composer': ['#181c28', '#3c4f7a', '#7c96d6', '#222838'],
  'retro-arcade-pop': ['#161b2e', '#36446e', '#a994ff', '#212842'],
};

export function swatchColors(id, fallbackPreset = id) {
  return Object.hasOwn(featuredSwatches, id) ? featuredSwatches[id]
    : materials[Object.hasOwn(materials, fallbackPreset) ? fallbackPreset : 'imessage'];
}

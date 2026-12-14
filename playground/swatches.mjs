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
  'harness-focus': ['#131722', '#263044', '#60a5fa', '#1a2030'],
  starship: ['#0d1025', '#453887', '#a697ff', '#141932'],
  'whale-fall': ['#021a2a', '#126786', '#46cadd', '#062c40'],
  'tokyo-rain': ['#18142e', '#84315b', '#ff75b8', '#231830'],
  'kyoto-autumn': ['#fff7e9', '#efbd94', '#bc4527', '#fff9ee'],
  'firefly-forest': ['#051d23', '#40694c', '#bcdc67', '#0c2927'],
  'liquid-glass': ['#dce5ff', '#bacaff', '#6f8aff', '#f2f6ff'],
  'obsidian-starlight-cyber': ['#141524', '#4e3f92', '#8f7cff', '#1c1d30'],
  'night-sakura-velvet': ['#231720', '#5a3649', '#e89bb4', '#31212c'],
  'arctic-frost-whale': ['#131e2c', '#2f5f8f', '#8ec5ff', '#1c2b3e'],
  'qq-chibi': ['#211d38', '#5e4aa8', '#b89eff', '#2a2446'],
  'paper-journal': ['#efe6d6', '#e4d3b2', '#a18c6a', '#fff6e4'],
  'cyber-frosted-snow': ['#172033', '#366ea8', '#52f0e6', '#212d42'],
  'sakura-glass-caret': ['#fff5f7', '#f7cfd9', '#d87a98', '#fffbf5'],
  'minimal-focus-composer': ['#181c28', '#3c4f7a', '#7c96d6', '#222838'],
  'retro-arcade-pop': ['#161b2e', '#36446e', '#a994ff', '#212842'],
  'catppuccin-mocha': ['#1e1e2e', '#45475a', '#cba6f7', '#313244'],
  'tokyo-night-storm': ['#24283b', '#414868', '#7aa2f7', '#1f2335'],
  'rose-pine-moon': ['#232136', '#56526e', '#c4a7e7', '#2a273f'],
  'nord-aurora': ['#2e3440', '#4c566a', '#88c0d0', '#3b4252'],
  'gruvbox-warm': ['#282828', '#504945', '#fabd2f', '#3c3836'],
  'dracula-prism': ['#282a36', '#44475a', '#bd93f9', '#1e1f29'],
  'one-dark-pro': ['#282c34', '#3e4451', '#61afef', '#21252b'],
  'solarized-dusk': ['#002b36', '#073642', '#2aa198', '#268bd2'],
  'monokai-pro': ['#2d2a2e', '#403e41', '#ffd866', '#ff6188'],
  'everforest-moss': ['#2d353b', '#3d484d', '#a7c080', '#343f44'],
};

export function swatchColors(id, fallbackPreset = id) {
  return Object.hasOwn(featuredSwatches, id) ? featuredSwatches[id]
    : materials[Object.hasOwn(materials, fallbackPreset) ? fallbackPreset : 'imessage'];
}

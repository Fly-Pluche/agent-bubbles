// The same IDs drive validation, discovery and the studio controls.
export function freezeCatalog(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freezeCatalog(child);
    Object.freeze(value);
  }
  return value;
}

export const REGISTRY = freezeCatalog({
  surfaces: {
    shape: ['rounded', 'pill', 'sharp', 'pixel', 'paper'],
    border: ['none', 'hairline', 'double', 'pixel', 'glow-thin'],
    palette: ['default', 'frost', 'pastel-velvet', 'sakura', 'pixel', 'cyber', 'journal',
      'starship', 'whale-fall', 'tokyo-rain', 'kyoto-autumn', 'firefly-forest', 'liquid-glass', 'custom'],
    colorSource: ['follow-model', 'custom', 'neutral'],
  },
  backdrops: ['none', 'snowfall', 'sakura-rain', 'starlight',
    'starship', 'whale-fall', 'tokyo-rain', 'kyoto-autumn', 'firefly-forest', 'liquid-glass'],
  ambient: ['none', 'aurora-glow', 'aurora', 'fireflies', 'dot-grid', 'wallpaper'],
  typingFx: ['none', 'sparkles', 'sakura-burst', 'frost-melt', 'pixel-pop', 'neon-pulse',
    'bubble-rise', 'maple-fall', 'prism', 'aurora-ribbon', 'matrix-glyph', 'ink-ripple'],
  anchors: ['composer-rim', 'caret'],
  palettes: ['follow-model', 'native', 'custom'],
  ornaments: {
    tail: ['none', 'imessage', 'persona-chibi'],
    innerFx: ['none', 'corner-frost', 'paper-stitch', 'hud-reticle'],
    cornerCharm: ['none', 'persona-charm', 'sakura-blossom', 'washi-tape', 'pixel-cursor'],
    composerTop: ['none', 'persona-ears', 'sakura-twig', 'snow-drift'],
  },
  mascot: {
    bindMode: ['per-model', 'single'],
    assetPack: ['builtin-chibi', 'builtin-svg', 'custom'],
    assistantPlacement: ['pop-out', 'inline', 'off'],
    composerPlacement: ['top-right', 'top-left', 'off'],
    nameplate: ['none', 'minimal', 'pill', 'pixel', 'stamp'],
    motion: ['reactive', 'static'],
  },
  scopes: ['bubbles-only', 'bubbles+composer', 'composer-only'],
  restraints: ['strict', 'balanced', 'full'],
  statusSignals: ['off', 'subtle', 'rail'],
});

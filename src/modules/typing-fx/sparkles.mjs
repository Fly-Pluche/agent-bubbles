export function sparkles(ctx) {
  const charms = {
    gemini: ['✦', '✧', '⋆'], claude: ['✿', '❀', '✦'],
    chatgpt: ['✦', '❖', '✧'], deepseek: ['○', '◌', '✦']
  };
  const glyphs = charms[ctx.signals.state.persona] || charms.gemini;
  return { glyph: glyphs[Math.floor(Math.random() * glyphs.length)], color: '#c294ff', spread: 34, lift: 28 };
}

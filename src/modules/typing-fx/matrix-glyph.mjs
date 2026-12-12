const glyphs = ['0', '1', '0', '1', '✦', '◈'];
const darkColors = ['#34d399', '#2dd4bf', '#5eead4', '#6ee7b7'];
const lightColors = ['#047857', '#0f766e', '#065f46', '#0e7490'];

export function matrixGlyph(ctx) {
  const palette = (ctx?.mode || ctx?.signals?.state?.mode) === 'dark' ? darkColors : lightColors;
  return {
    glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
    color: palette[Math.floor(Math.random() * palette.length)],
    spread: 26,
    lift: 34,
    turn: 0,
    easing: 'cubic-bezier(.2, .85, .32, 1)',
  };
}

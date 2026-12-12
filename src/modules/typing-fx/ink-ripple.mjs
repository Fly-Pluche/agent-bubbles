const darkColors = ['#e2e8f0', '#cbd5e1', '#c7d2fe', '#99f6e4'];
const lightColors = ['#1e293b', '#334155', '#475569', '#312e81'];
const kinds = ['ring', 'outer', 'droplet'];
let index = 0;

export function inkRipple(ctx) {
  const palette = (ctx?.mode || ctx?.signals?.state?.mode) === 'dark' ? darkColors : lightColors;
  const kind = kinds[index++ % kinds.length];
  return {
    kind,
    color: palette[Math.floor(Math.random() * palette.length)],
    spread: kind === 'droplet' ? 40 : 28,
    lift: kind === 'droplet' ? 24 : 14,
    turn: kind === 'droplet' ? 28 : 0,
    easing: 'cubic-bezier(.16, .74, .28, 1)',
  };
}

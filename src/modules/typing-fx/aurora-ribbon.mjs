const darkColors = ['#2dd4bf', '#34d399', '#60a5fa', '#a78bfa'];
const lightColors = ['#0d9488', '#059669', '#2563eb', '#7c3aed'];

export function auroraRibbon(ctx) {
  const palette = (ctx?.mode || ctx?.signals?.state?.mode) === 'dark' ? darkColors : lightColors;
  return {
    color: palette[Math.floor(Math.random() * palette.length)],
    spread: 68,
    lift: 32,
    turn: 28,
    easing: 'cubic-bezier(.16, .78, .3, 1)',
  };
}

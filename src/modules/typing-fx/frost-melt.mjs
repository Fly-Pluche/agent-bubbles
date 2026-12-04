export function frostMelt() {
  return { color: '#b7dffc', spread: 50, lift: 18, turn: 0 };
}

export function publishMelt(ctx, textLength, intensity) {
  ctx.signals.emit('frost:melt', { composerEl: ctx.host, melt: intensity * Math.min(1, textLength / 24) });
}

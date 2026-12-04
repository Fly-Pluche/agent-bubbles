// One subscription per module. A text or status change doesn't restart its animation.
export function manageLayer(ctx, slot, onPauseChange = () => {}) {
  let paused;
  function sync() {
    const state = ctx.signals.state;
    const bodyOverlayHole = state.browserHole && slot.parentElement === ctx.doc.body;
    const next = Boolean(state.reducedMotion || !state.pageVisible || bodyOverlayHole || state.composerQuiet);
    if (next === paused) return;
    paused = next;
    slot.hidden = paused;
    onPauseChange(paused);
  }
  const off = ctx.signals.on('change', sync);
  sync();
  return off;
}

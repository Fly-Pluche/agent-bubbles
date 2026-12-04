// Adapt standalone v1 callers to the same delegated signals and managed layers
// used by v2. Multiple legacy controllers on a host share listeners and slots.
import { createSignalHub } from '../core/signals.mjs';
import { createSlotManager, isManagedNode, hasHostMutation } from '../core/slots.mjs';
import { manageLayer } from '../modules/layer.mjs';

const legacyHosts = new WeakMap();

// v1 controllers can be used on their own, without installing a compiled theme.
function standaloneStyle(host, doc) {
  const style = doc.createElement('style');
  style.setAttribute('data-ab-managed', 'true');
  style.textContent = `
    :where([data-ab-managed][data-ab-slot]) { pointer-events:none }
    :where([data-ab-managed][hidden]) { display:none !important }
    :where([data-ab-layer="backdrop"]) { inset:0; z-index:0; overflow:hidden; contain:strict; container-type:size }
    :where([data-ab-particles="snowfall"]) > :where(i) { position:absolute; top:-6px; width:var(--ab-size); height:var(--ab-size); border-radius:50%; background:white; box-shadow:0 0 2px #96bed9; animation:ab-legacy-snow var(--ab-duration) linear var(--ab-delay) infinite }
    :where([data-ab-slot="inner-fx"], [data-ab-slot="typing-fx"]) { position:absolute; inset:0; z-index:1; border-radius:inherit }
    :where([data-ab-slot="inner-fx"]) { overflow:hidden }
    :where([data-ab-frost-corner]) { position:absolute }
    :where([data-ab-frost-corner="top"]) { right:0; top:0 }
    :where([data-ab-frost-corner="bottom"]) { left:0; bottom:0 }
    :where([data-ab-frost-corner="crest"]) { top:0; left:0 }
    :where([data-ab-slot="typing-fx"]) { z-index:4 }
    :where([data-ab-typing]) > :where(i) { position:absolute; color:var(--ab-accent,#919eff); animation:ab-legacy-burst .75s ease-out forwards; font:12px/1 system-ui }
    :where([data-ab-typing="sakura-burst"],[data-ab-typing="frost-melt"]) > :where(i) { width:5px; height:4px; background:currentColor; border-radius:80% 25% 65% 25% }
    :where([data-ab-slot="composer-top"]) { position:absolute; z-index:2; left:12px; right:12px; top:-26px; height:27px }
    :where([data-ab-ornament="snow-drift"]) > :where(svg) { position:absolute; bottom:0; width:100%; height:8px; fill:#d8edff }
    :where([data-ab-slot="composer-top"]) > :where(i) { position:absolute; width:2px; height:2px; background:#b3d6ee; border-radius:50%; animation:ab-legacy-fall 4s linear infinite }
    :where([data-ab-ornament="sakura-twig"]) > :where(i) { background:#e69db3; width:7px; height:4px; border-radius:80% 10% 70% 20% }
    @keyframes ab-legacy-snow { to { transform:translate(var(--ab-drift),calc(100cqh + 16px)) } }
    @keyframes ab-legacy-fall { from { opacity:0 } 18%,80% { opacity:.8 } to { opacity:0; transform:translate(10px,24px) } }
    @keyframes ab-legacy-burst { from { opacity:1 } to { opacity:0; transform:translate(var(--ab-x),var(--ab-y)) rotate(var(--ab-r)) } }
  `;
  host.prepend(style);
  return () => style.remove();
}

export function legacySession(host, { role, mode, persona } = {}) {
  const doc = host.ownerDocument || host;
  if (host.nodeType === 9) host = doc.body;
  const view = doc.defaultView;
  let shared = legacyHosts.get(host);
  if (!shared) {
    const root = host.closest('[data-ab-skin]') || host;
    const signals = createSignalHub(root, { mode });
    shared = { root, slots: createSlotManager(doc), signals, uses: 0, tagged: false, removeStyle: standaloneStyle(host, doc) };
    legacyHosts.set(host, shared);
  }
  shared.uses++;
  if (role && role !== 'backdrop' && !host.hasAttribute('data-ab-role')) {
    host.setAttribute('data-ab-role', role);
    shared.tagged = true;
  }
  function update(options = {}) {
    if (options.mode) shared.signals.sync({ mode: options.mode });
    if (options.persona) shared.signals.set({ persona: options.persona });
  }
  update({ mode, persona });
  const disposers = [];
  let disposed = false;
  return {
    ctx: { root: shared.root, host, role, doc, view, signals: shared.signals, slots: shared.slots },
    use(fn) { if (fn) disposers.push(fn); },
    update,
    destroy() {
      if (disposed) return;
      disposed = true;
      for (const dispose of disposers.splice(0).reverse()) dispose();
      if (--shared.uses === 0) {
        shared.removeStyle();
        shared.signals.destroy();
        shared.slots.clearAll();
        if (shared.tagged) host.removeAttribute('data-ab-role');
        legacyHosts.delete(host);
      }
    }
  };
}

// The old public inline-source helpers also work in a host without ESM.
export function inlineLegacy(fn, dependencies) {
  const source = [
    'const legacyHosts = new WeakMap();', createSignalHub, isManagedNode, hasHostMutation, createSlotManager,
    manageLayer, standaloneStyle, legacySession, ...dependencies
  ].map(part => part.toString()).join('\n');
  return 'function ' + fn.name + '(...args) {\n' + source + '\nreturn (' + fn.toString() + ')(...args);\n}';
}

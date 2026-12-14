import { normalizeRecipe, patchRecipe, resolveSurfaceVars } from './recipe.mjs';
import { createSignalHub } from './signals.mjs';
import { createSlotManager, hasHostMutation } from './slots.mjs';
import { normalizeStatus } from './detect.mjs';
import { matchModel } from '../modules/mascot/matcher.mjs';
import { renderMascot } from '../modules/mascot/mascot.mjs';
import { mountBackdrop, mountTypingFx, mountOrnament } from '../modules/visual.mjs';

const mountedEngines = new WeakMap();
const STATUS_HUD_LABELS = Object.freeze({
  idle: 'Ready',
  thinking: 'Thinking',
  approval: 'Approval Needed',
  error: 'Error',
  done: 'Done',
});

function renderStatusHud(ctx, attention) {
  const slot = ctx.slots.ensureSlot(ctx.host, 'status-hud', 'span');
  slot.className = 'ab-status-hud';
  slot.setAttribute('data-ab-status-hud', 'true');
  slot.setAttribute('data-ab-attention', attention);
  slot.setAttribute('data-ab-role-host', ctx.role);
  slot.setAttribute('aria-hidden', 'true');
  const dot = ctx.doc.createElement('span');
  dot.className = 'ab-status-hud-dot';
  const text = ctx.doc.createElement('span');
  text.className = 'ab-status-hud-text';
  const modelName = ctx.binding?.name || ctx.binding?.id || ctx.persona || 'Agent';
  const statusText = STATUS_HUD_LABELS[attention] || STATUS_HUD_LABELS.idle;
  text.textContent = `${modelName} · ${statusText}`;
  slot.replaceChildren(dot, text);
}

export function createBubbleEngine(root, options = {}) {
  if (root?.nodeType === 9) root = root.documentElement;
  if (!root?.querySelectorAll) throw new TypeError('A DOM root element is required.');
  const doc = root.ownerDocument;
  const view = doc?.defaultView;
  if (!doc || !view) throw new TypeError('A DOM root element with an active document view is required.');
  const { effectRoot, observe, builtinAvatars, editorSelector, ...initial } = options;
  const settings = { effectRoot, observe, builtinAvatars, target: options.target };
  let recipe = normalizeRecipe(initial);
  const slots = createSlotManager(doc);
  const paint = new Map();
  const effects = new Map();
  let hostState = {};
  let signals, observer, timer;
  let mounted = false;
  let destroyed = false;
  let zen = false;
  let rendering = false;
  let mascotRevision = 0;
  const roles = ['user', 'assistant', 'composer'];

  // Keep each host's original inline paint and attributes for scope changes and unmount.
  function write(node, key, value) {
    const property = key.startsWith('--');
    const get = () => property ? node.style.getPropertyValue(key) : node.getAttribute(key);
    let previous = paint.get(node);
    if (!previous) paint.set(node, previous = new Map());
    if (!previous.has(key)) previous.set(key, { value: get(), priority: property && node.style.getPropertyPriority(key) });
    if (value == null) {
      if (property) node.style.removeProperty(key);
      else if (get() !== null) node.removeAttribute(key);
      return;
    }
    const v = String(value);
    if (get() === v) return;
    if (property) node.style.setProperty(key, v);
    else node.setAttribute(key, v);
  }
  function restore(node) {
    for (const [key, original] of paint.get(node) || []) {
      if (key.startsWith('--')) {
        if (original.value) node.style.setProperty(key, original.value, original.priority);
        else node.style.removeProperty(key);
      } else if (original.value === null) node.removeAttribute(key);
      else node.setAttribute(key, original.value);
    }
    paint.delete(node);
  }
  function schedule() {
    if (!mounted || destroyed || timer !== undefined) return;
    timer = view.setTimeout(() => {
      timer = undefined;
      render();
    }, 32);
  }

  // Mount a module only when its own inputs changed. Host edits sometimes remove
  // decorations with replaceChildren(), so verify that its owned slot still exists.
  function reconcile(ctx, slot, key, mount, active, reuse = false) {
    let map = effects.get(ctx.host);
    if (!map) effects.set(ctx.host, map = new Map());
    if (!active.has(ctx.host)) active.set(ctx.host, new Set());
    active.get(ctx.host).add(slot);
    const prev = map.get(slot);
    const stillAttached = Boolean(prev?.element && prev.element.parentNode === ctx.host &&
      prev.element.getAttribute?.('data-ab-managed') === 'true');
    if (prev?.key === key && (!prev.element || stillAttached)) return;
    if (reuse && stillAttached) {
      mount();
      prev.key = key;
      return;
    }
    prev?.destroy();
    const handle = mount();
    const element = Array.from(ctx.host.children || []).find(child =>
      child.getAttribute?.('data-ab-managed') === 'true' && child.getAttribute?.('data-ab-slot') === slot);
    map.set(slot, { key, element, destroy() {
      if (typeof handle === 'function') handle();
      else handle?.destroy?.();
      slots.removeSlot(ctx.host, slot);
    } });
  }
  function cleanEffects(active) {
    for (const [host, map] of effects) {
      for (const [slot, item] of map) {
        if (!active.get(host)?.has(slot)) {
          item.destroy();
          map.delete(slot);
        }
      }
      if (!map.size) effects.delete(host);
    }
  }

  function writePaused({ reducedMotion, pageVisible, composerQuiet }) {
    write(root, 'data-ab-effects-paused', reducedMotion || !pageVisible || composerQuiet);
  }
  function render() {
    if (!mounted || destroyed || rendering) return;
    rendering = true;
    try {
      const { surface, backdrop, typingFx, ornaments, mascot, policy } = recipe;
      const model = matchModel(recipe.persona === 'auto' ? hostState.persona : recipe.persona, mascot.modelBindings);
      const status = normalizeStatus(recipe.status === 'auto' ? hostState.status : recipe.status);
      signals.sync({ mode: recipe.mode === 'auto' ? hostState.mode || 'auto' : recipe.mode, persona: model.id, activeModel: model.id, status, agentStatus: status, quietOnDialog: policy.quietOnDialog });
      const { mode, browserHole } = signals.state;
      writePaused(signals.state);
      const accentOf = binding => mode === 'dark' ? binding.accentDark || binding.accent : binding.accent;
      const vars = resolveSurfaceVars(recipe, mode, accentOf(model));
      for (const [key, value] of Object.entries(vars)) write(root, key, value);
      const ownedHosts = [];
      let hasApprovalComposer = false;
      for (const host of root.querySelectorAll('[data-ab-role]')) {
        if (host.closest('[data-ab-skin]') !== root) continue;
        const role = host.getAttribute('data-ab-role');
        if (!roles.includes(role)) continue;
        if (role === 'composer' && host.getAttribute('data-ab-composer-quiet') === 'true') {
          hasApprovalComposer = true;
        }
        if (role === 'composer' ? policy.scope === 'bubbles-only' : policy.scope === 'composer-only') continue;
        ownedHosts.push({ host, role });
      }
      const attention = hasApprovalComposer ? 'approval'
        : status === 'error' ? 'error'
        : status === 'thinking' ? 'thinking'
        : status === 'done' ? 'done'
        : 'idle';
      const attrs = { skin: recipe.basePreset, shape: surface.shape, border: surface.border, palette: surface.palette,
        scope: policy.scope, 'ambient-mode': backdrop.ambient, mode, persona: model.id, status,
        attention, 'status-signal': policy.statusSignal, nameplate: mascot.nameplate,
        'mascot-motion': mascot.motion, 'mascot-placement': mascot.assistantPlacement,
        'composer-placement': mascot.composerPlacement, restraint: policy.assistantRestraint };
      for (const [attr, value] of Object.entries(attrs)) write(root, 'data-ab-' + attr, value);
      const active = new Map();
      const painted = new Set([root]);
      const base = { root, doc, view, signals, slots, recipe, target: settings.target || 'generic',
        model, binding: model, persona: model.id, mode, status, builtinAvatars: settings.builtinAvatars };
      const backdropHost = hostState.effectRoot !== undefined ? hostState.effectRoot
        : settings.effectRoot !== undefined ? settings.effectRoot : root === doc.documentElement ? doc.body : root;
      const skipSnow = base.target === 'antigravity' && backdrop.respectHostNative && !backdrop.forceEffect;
      const background = backdrop.effect === 'snowfall' && skipSnow ? { ...backdrop, effect: 'none' } : backdrop;
      const blockBodyBackdrop = browserHole && backdropHost === doc.body;
      const validBackdropHost = Boolean(backdropHost) && (
        root.isConnected === false
          ? (backdropHost === root || Boolean(root.contains?.(backdropHost)))
          : backdropHost.isConnected !== false
      );
      const hasBackdrop = !blockBodyBackdrop && validBackdropHost && (background.effect !== 'none' || background.ambient !== 'none');
      write(root, 'data-ab-backdrop', hasBackdrop ? 'active' : 'none');
      if (hasBackdrop) {
        const ctx = { ...base, host: backdropHost, role: 'backdrop' };
        reconcile(ctx, 'backdrop', JSON.stringify([background, mode, model.id]), () => mountBackdrop(ctx, background), active);
      }

      for (const { host, role } of ownedHosts) {
        painted.add(host);
        const turn = role === 'assistant' && host.getAttribute('data-ab-turn-persona');
        const binding = turn ? matchModel(turn, mascot.modelBindings, model.id) : model;
        const nodeStatus = role === 'composer' || host.getAttribute('data-ab-live-turn') === 'true' ? status : 'idle';
        const hostAttention = role === 'composer'
          ? (host.getAttribute('data-ab-composer-quiet') === 'true' ? 'approval' : attention)
          : role === 'assistant' && host.getAttribute('data-ab-live-turn') === 'true'
            ? attention
            : 'idle';
        const ctx = { ...base, host, role, model: binding, binding, persona: binding.id, status: nodeStatus };
        const local = { ...surface, ...surface[role] };
        write(host, 'data-ab-surface', 'active');
        for (const attr of ['shape', 'border', 'palette']) write(host, 'data-ab-' + attr, local[attr]);
        write(host, 'data-ab-blur', String(local.blur > 0));
        write(host, 'data-ab-color-source', local.colorSource);
        write(host, 'data-ab-turn-attention', hostAttention);
        write(host, '--ab-accent', accentOf(binding));
        write(host, '--ab-' + role + '-accent', vars['--ab-' + role + '-accent']);
        const showStatusHud = !mascot.enabled && policy.statusSignal !== 'off' && (
          role === 'composer' || (role === 'assistant' && host.getAttribute('data-ab-live-turn') === 'true' && hostAttention !== 'idle')
        );
        if (showStatusHud) {
          reconcile(ctx, 'status-hud', [role, binding.id, binding.name || binding.id, hostAttention, policy.statusSignal, mode].join('|'),
            () => { renderStatusHud(ctx, hostAttention); }, active, true);
        }
        const quiet = role === 'composer' && policy.quietOnDialog && host.getAttribute('data-ab-composer-quiet') === 'true';
        if (quiet) continue;
        const nativeFrost = role === 'composer' && base.target === 'antigravity' && backdrop.respectHostNative &&
          host.querySelector('[data-testid="holiday-frost-overlay"]');
        const decorations = [
          ['tail', ornaments.tail, role === 'user' || (role === 'assistant' && ornaments.tail !== 'imessage')],
          ['inner-fx', ornaments.innerFx, !(nativeFrost && ornaments.innerFx === 'corner-frost')],
          ['corner-charm', ornaments.cornerCharm, true],
          ['composer-top', ornaments.composerTop, role === 'composer' && !(nativeFrost && ornaments.composerTop === 'snow-drift')],
        ];
        for (const [slot, effect, eligible] of decorations) {
          if (eligible && effect !== 'none') reconcile(ctx, slot, [role, effect, mode, binding.id].join('|'),
            () => mountOrnament(ctx, { slot, effect }), active);
        }
        if (role === 'composer' && typingFx.effect !== 'none' && typingFx.intensity > 0) {
          reconcile(ctx, 'typing-fx', JSON.stringify([typingFx, mode, binding.id]), () => mountTypingFx(ctx, typingFx), active);
        }
        const showBadge = role === 'composer' ? mascot.composerPlacement !== 'off'
          : role === 'assistant' && mascot.assistantPlacement !== 'off' &&
            (!policy.dedupeTurnMascot || host.getAttribute('data-ab-badge-host') !== 'false');
        if (mascot.enabled && showBadge) {
          reconcile(ctx, 'mascot', [mascotRevision, role, binding.id, nodeStatus, mode].join('|'),
            () => { renderMascot(ctx, mascot); }, active, true);
        }
      }
      cleanEffects(active);
      for (const host of paint.keys()) if (!painted.has(host)) restore(host);
    } finally {
      rendering = false;
    }
  }
  function setZen(enabled) {
    if (destroyed) return false;
    zen = Boolean(enabled);
    if (mounted) {
      write(root, 'data-ab-zen', zen ? 'true' : null);
      signals.set({ zen });
    }
    return zen;
  }
  function parentEngine() {
    for (let node = root.parentElement; node; node = node.parentElement) {
      if (mountedEngines.has(node)) return mountedEngines.get(node);
    }
  }
  function mount() {
    if (destroyed || mounted) return api;
    mountedEngines.get(root)?.destroy();
    try {
      // An ancestor may currently own these slots. Release them before the child
      // adopts any DOM, and return ownership when the child unmounts.
      write(root, 'data-ab-skin', recipe.basePreset);
      parentEngine()?.refresh();
      mountedEngines.set(root, api);
      mounted = true;
      write(root, 'data-ab-runtime', 'mounted');
      signals = createSignalHub(root, { mode: recipe.mode, observe: settings.observe, editorSelector });
      signals.on('zen:toggle', () => { if (mounted && !destroyed) setZen(!zen); });
      setZen(zen);
      let hostKey;
      signals.on('change', state => {
        if (!mounted || destroyed) return;
        writePaused(state);
        const key = [state.mode, state.browserHole, state.composerQuiet].join('/');
        if (!rendering && hostKey !== key) schedule();
        hostKey = key;
      });
      render();
      if (settings.observe !== false && view?.MutationObserver) {
        observer = new view.MutationObserver(records => {
          if (mounted && !destroyed && hasHostMutation(records)) schedule();
        });
        observer.observe(root, { subtree: true, childList: true, attributes: true,
          attributeFilter: ['data-ab-role', 'data-ab-turn-persona', 'data-ab-live-turn', 'data-ab-badge-host', 'data-ab-composer-quiet'] });
      }
    } catch (error) {
      destroy();
      throw error;
    }
    return api;
  }
  function update(patch = {}) {
    if (destroyed) return api;
    if (patch.recipe) recipe = normalizeRecipe(patch);
    else recipe = patchRecipe(recipe, patch);
    if ('builtinAvatars' in patch) settings.builtinAvatars = patch.builtinAvatars;
    if ('effectRoot' in patch) settings.effectRoot = patch.effectRoot;
    mascotRevision++;
    render();
    return api;
  }
  function destroy() {
    if (destroyed && !mounted) return;
    destroyed = true;
    zen = false;
    if (!mounted) {
      hostState = {};
      return;
    }
    mounted = false;
    mountedEngines.delete(root);
    observer?.disconnect();
    observer = undefined;
    view?.clearTimeout?.(timer);
    timer = undefined;
    cleanEffects(new Map());
    signals?.destroy();
    signals = undefined;
    slots.clearAll();
    for (const host of [...paint.keys()]) restore(host);
    hostState = {};
    parentEngine()?.refresh();
  }
  const api = {
    setZen, toggleZen: () => setZen(!zen), isZen: () => zen,
    mount, update, destroy, applyRecipe: update, getRecipe: () => structuredClone(recipe),
    refresh(state = {}, patch) {
      if (destroyed) return api;
      hostState = { ...hostState, ...state };
      if (patch) return update(patch);
      render();
      return api;
    },
    setPreset: basePreset => update({ basePreset }), setSkin: skin => update({ skin }),
    setScope: scope => update({ scope }), setPersona: persona => update({ persona }),
    setStatus: status => update({ status }), setMode: mode => update({ mode }),
    setCustomAvatars: customAvatars => update({ customAvatars }),
    setSurface: surface => update({ surface }), setBackdrop: backdrop => update({ backdrop }),
    setTypingFx: typingFx => update({ typingFx }), setOrnaments: ornaments => update({ ornaments }),
    setMascot: mascot => update({ mascot }), setPolicy: policy => update({ policy }),
  };
  return api;
}

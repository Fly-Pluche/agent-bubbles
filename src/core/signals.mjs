import { hasHostMutation } from './slots.mjs';

// A single delegated listener per event serves every current and future composer.
export function createSignalHub(root, options = {}) {
  if (root.nodeType === 9) root = root.documentElement;
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const dark = view.matchMedia?.('(prefers-color-scheme: dark)');
  const reduce = view.matchMedia?.('(prefers-reduced-motion: reduce)');
  const initialMode = root.getAttribute('data-ab-mode');
  const events = new Map();
  const cleanups = [];
  let requestedMode = options.mode || 'auto';
  let respectQuiet = true;
  let lastComposer = null;
  let enterComposer = null;
  let enterTimer;
  const state = {
    mode: 'light', persona: 'gemini', activeModel: 'gemini', status: 'idle', agentStatus: 'idle',
    zen: false, composerTextLength: 0, composerQuiet: false, browserHole: false, reducedMotion: false, pageVisible: true,
  };
  function on(type, callback) {
    if (!events.has(type)) events.set(type, new Set());
    events.get(type).add(callback);
    return () => events.get(type)?.delete(callback);
  }
  function emit(type, payload) {
    for (const listener of [...(events.get(type) || [])]) listener(payload);
  }
  function set(patch) {
    patch = { ...patch };
    if ('status' in patch && !('agentStatus' in patch)) patch.agentStatus = patch.status;
    if ('persona' in patch && !('activeModel' in patch)) patch.activeModel = patch.persona;
    const changes = Object.keys(patch).filter(key => state[key] !== patch[key]);
    if (!changes.length) return;
    Object.assign(state, patch);
    if (changes.includes('status')) emit('status:change', state.status);
    if (changes.includes('persona')) emit('persona:change', state.persona);
    emit('change', state);
  }
  function scoped(el) {
    const owner = el?.closest('[data-ab-skin]');
    return !owner || owner === root;
  }
  function sync({ mode = requestedMode, quietOnDialog = respectQuiet, ...patch } = {}) {
    requestedMode = mode;
    respectQuiet = quietOnDialog;
    const host = doc.documentElement.getAttribute('data-ag-theme-mode');
    const preferred = doc.body?.matches('.dark, .theme-dark') ? 'dark' : host;
    const candidates = [requestedMode, initialMode, preferred];
    const quietComposer = lastComposer && root.contains(lastComposer) ? lastComposer : null;
    const composerQuiet = respectQuiet && (quietComposer
      ? quietComposer.getAttribute('data-ab-composer-quiet') === 'true'
      : root.matches('[data-ab-composer-quiet="true"]') || Array.from(root.querySelectorAll('[data-ab-composer-quiet="true"]')).some(scoped));
    set({
      ...patch, mode: candidates.find(value => value === 'light' || value === 'dark') || (dark?.matches ? 'dark' : 'light'),
      reducedMotion: Boolean(reduce?.matches), pageVisible: !doc.hidden,
      browserHole: doc.body?.getAttribute('data-has-browser-hole') === 'true', composerQuiet,
    });
  }
  function listen(target, type, listener, capture = false) {
    target?.addEventListener?.(type, listener, capture);
    cleanups.push(() => target?.removeEventListener?.(type, listener, capture));
  }
  function composerOf(target) {
    const composer = target?.closest?.('[data-ab-role="composer"]');
    return composer && scoped(composer) ? composer : null;
  }
  const editorSelector = options.editorSelector || 'textarea, input:not([type]), input[type="text"], [contenteditable]:not([contenteditable="false"])';
  function inputComposer(target) {
    if (options.editorSelector && !target?.closest?.(options.editorSelector)) return null;
    return composerOf(target);
  }
  function textLengthFor(composerEl, target) {
    const editor = target?.closest?.(editorSelector) || composerEl.querySelector(editorSelector);
    return String(editor?.value ?? editor?.textContent ?? '').length;
  }
  function payload(composerEl, target) {
    const textLength = textLengthFor(composerEl, target);
    let caretRect = null;
    const selection = view.getSelection?.();
    if (selection?.rangeCount && composerEl.contains(selection.focusNode)) {
      try {
        const range = selection.getRangeAt(0).cloneRange();
        range.collapse(false);
        const rect = range.getBoundingClientRect();
        if (rect.height > 0 || rect.width > 0) {
          const box = composerEl.getBoundingClientRect();
          const x = rect.left - box.left, y = rect.top - box.top;
          caretRect = { x, y, left: x, top: y, right: x + rect.width, bottom: y + rect.height, width: rect.width, height: rect.height };
        }
      } catch { /* Detached editor or layout-free selection: use composer rim. */ }
    }
    lastComposer = composerEl;
    set({ composerTextLength: textLength, composerQuiet: respectQuiet && composerEl.getAttribute('data-ab-composer-quiet') === 'true' });
    return { composerEl, caretRect, textLength };
  }
  // Some editors suppress input. Give the post-edit event the first chance to
  // publish the updated text and caret, with one pending fallback per composer.
  const pendingInputs = new Map();
  function scheduleFallback(composer, target) {
    if (pendingInputs.has(composer)) return;
    pendingInputs.set(composer, view.setTimeout(() => {
      pendingInputs.delete(composer);
      if (root.contains(composer) && scoped(composer)) emit('composer:input', payload(composer, target));
    }, 35));
  }
  listen(root, 'input', event => {
    const composer = inputComposer(event.target);
    if (!composer) return;
    view.clearTimeout(pendingInputs.get(composer));
    pendingInputs.delete(composer);
    emit('composer:input', payload(composer, event.target));
  }, true);
  listen(root, 'beforeinput', event => {
    const composer = inputComposer(event.target);
    if (composer && !event.isComposing) scheduleFallback(composer, event.target);
  }, true);
  listen(doc, 'keydown', event => {
    if (event.code !== 'KeyZ' || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey ||
        event.repeat || event.isComposing || event.defaultPrevented) return;
    const target = event.composedPath()[0];
    if (target.closest && (!scoped(target) || target.closest('textarea,input,select,[contenteditable]:not([contenteditable="false"])'))) return;
    // With multiple chat roots, only the focused chat owns the shortcut.
    if (!root.contains(event.target) && doc.querySelectorAll('[data-ab-runtime="mounted"]').length !== 1) return;
    if (events.get('zen:toggle')?.size) {
      event.preventDefault();
      emit('zen:toggle');
    }
  });
  listen(root, 'keydown', event => {
    const composer = inputComposer(event.target);
    if (!composer) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      enterComposer = composer;
      view.clearTimeout(enterTimer);
      enterTimer = view.setTimeout(() => { enterComposer = null; }, 0);
      emit('composer:send', payload(composer, event.target));
    } else if (event.key?.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing && event.keyCode !== 229) {
      scheduleFallback(composer, event.target);
    }
  }, true);
  listen(root, 'submit', event => {
    const composer = composerOf(event.target);
    if (composer && composer !== enterComposer) emit('composer:send', payload(composer, event.target));
  }, true);
  const readHost = () => sync();
  listen(dark, 'change', readHost);
  listen(reduce, 'change', readHost);
  listen(doc, 'visibilitychange', readHost);
  if (options.observe !== false && view.MutationObserver) {
    const observer = new view.MutationObserver(readHost);
    observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-ag-theme-mode'] });
    if (doc.body) observer.observe(doc.body, { attributes: true, attributeFilter: ['class', 'data-has-browser-hole'] });
    const quietObserver = new view.MutationObserver(records => {
      if (hasHostMutation(records)) sync();
    });
    quietObserver.observe(root, { attributes: true, subtree: true, attributeFilter: ['data-ab-composer-quiet'] });
    cleanups.push(() => { observer.disconnect(); quietObserver.disconnect(); });
  }
  const initialComposer = Array.from(root.querySelectorAll('[data-ab-role="composer"]')).find(scoped);
  sync({
    persona: options.persona && options.persona !== 'auto' ? options.persona : state.persona,
    status: options.status && options.status !== 'auto' ? options.status : state.status,
    composerTextLength: initialComposer ? textLengthFor(initialComposer) : 0,
  });
  function destroy() {
    view.clearTimeout(enterTimer);
    for (const timer of pendingInputs.values()) view.clearTimeout(timer);
    pendingInputs.clear();
    cleanups.forEach(fn => fn());
    events.clear();
    lastComposer = null;
  }
  return { state, getState: () => state, textLengthFor, on, emit, set, sync, destroy };
}

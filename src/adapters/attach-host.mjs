import { createBubbleEngine } from '../core/engine.mjs';
import { patchRecipe } from '../core/recipe.mjs';
import { normalizeStatus } from '../core/detect.mjs';
import { hasHostMutation, isManagedNode } from '../core/slots.mjs';
import { leanModuleIds } from '../core/bundle-profile.mjs';
import { matchModel } from '../modules/mascot/matcher.mjs';

// Host adapters discover DOM nodes. This controller owns only the attributes and
// decorations it installs, including when the renderer recycles a message node.
export function attachHostRuntime(config, host, adapter) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.__AGENT_BUBBLES__?.destroy?.();
  const root = document.documentElement;
  const engine = createBubbleEngine(root, { ...config, observe: false, editorSelector: adapter?.editorSelector });
  let recipe = engine.getRecipe();
  const ownedAttrs = new Map();
  function isSubstantialAssistantProse(node, isFinalReply = true) {
    const restraint = recipe.policy.assistantRestraint;
    if (restraint === 'strict' && !isFinalReply) return false;
    // Balanced preserves the existing rich-block rule. Strict still needs visible content.
    const rich = node.querySelector('pre, table, h1, h2, h3, ul, ol, blockquote');
    if (rich && restraint !== 'strict') return true;
    // Measure visible text length excluding injected <style> tags.
    let text = '';
    for (const child of node.childNodes) {
      if (isManagedNode(child) || (child.nodeType === 1 && child.tagName === 'STYLE')) continue;
      text += child.textContent || '';
    }
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return false;
    if (restraint !== 'balanced') return true;
    // Count rendered height when layout is available; 1-2 lines of prose is typically <= 72px.
    const rect = node.getBoundingClientRect?.();
    const hasLayout = Boolean(rect && rect.height > 0);
    // Final replies use a gentler threshold; intermediate step status lines need >= 3 lines.
    if (isFinalReply) {
      if (hasLayout) return rect.height >= 64 || clean.length >= 110;
      return clean.length >= 90;
    }
    if (hasLayout) return rect.height >= 88 && clean.length >= 140;
    return clean.length >= 160;
  }
  let timer;
  let disposed = false;
  let lastStatus = 'idle';
  let locationKey;

  function own(node, name, value) {
    let attrs = ownedAttrs.get(node);
    if (!attrs) ownedAttrs.set(node, attrs = new Map());
    if (!attrs.has(name)) attrs.set(name, { original: node.getAttribute(name), value });
    attrs.get(name).value = value;
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }

  function reconcile(next) {
    for (const [node, attrs] of ownedAttrs) {
      for (const [name, { original, value }] of attrs) {
        if (next.get(node)?.has(name)) continue;
        if (node.getAttribute(name) === value) {
          if (original === null) node.removeAttribute(name);
          else node.setAttribute(name, original);
        }
        attrs.delete(name);
      }
      if (!attrs.size) ownedAttrs.delete(node);
    }
    for (const [node, attrs] of next) {
      for (const [name, value] of attrs) own(node, name, value);
    }
  }
  function isVisibleElement(el) {
    if (!el || el.closest('[hidden], [aria-hidden="true"]')) return false;
    if (typeof el.checkVisibility === 'function') {
      try { return el.checkVisibility({ visibilityProperty: true }); } catch {}
    }
    const r = el.getBoundingClientRect?.();
    return Boolean(r && r.width > 0 && r.height > 0);
  }

  function inScope(node) {
    const owner = node?.closest('[data-ab-skin]');
    return !!node && (!owner || owner === root) && !isManagedNode(node);
  }

  function syncRoles() {
    const next = new Map();
    function role(node, name) {
      if (!inScope(node)) return;
      const attrs = new Map();
      // Respect role tags supplied by the host or a containing integration.
      const current = node.getAttribute('data-ab-role');
      if (current === null || ownedAttrs.get(node)?.get('data-ab-role')?.value === current) {
        attrs.set('data-ab-role', name);
      } else if (current !== name) return;
      next.set(node, attrs);
      return attrs;
    }
    adapter.syncRoles({
      root, recipe, inScope, isVisible: isVisibleElement, substantial: isSubstantialAssistantProse,
      user(node) { role(node, 'user'); },
      composer(node, quiet = false) {
        const attrs = role(node, 'composer');
        if (!attrs) return;
        quiet = recipe.policy.quietOnDialog && quiet;
        if (quiet) attrs.set('data-ab-composer-quiet', 'true');
        attrs.set('data-ab-badge-host', quiet ? 'false' : 'true');
      },
      assistantTurn(nodes, { label, live = false } = {}) {
        const persona = label && recipe.persona === 'auto' && matchModel(label, recipe.mascot.modelBindings, null)?.id;
        let index = 0;
        for (const node of nodes) {
          const attrs = role(node, 'assistant');
          if (!attrs) continue;
          const badge = !recipe.policy.dedupeTurnMascot || index === 0;
          attrs.set('data-ab-badge-host', String(badge));
          if (live && badge) attrs.set('data-ab-live-turn', 'true');
          if (persona) attrs.set('data-ab-turn-persona', persona);
          index++;
        }
      },
    });
    reconcile(next);
  }

  function activePersona() {
    for (const label of adapter.personaSources(root, host)) {
      if (!label) continue;
      const model = matchModel(label, recipe.mascot.modelBindings, null);
      if (model) return model.id;
    }
    return adapter.defaultPersona;
  }

  function activeStatus() {
    const key = adapter.conversationKey?.(root) ?? window.location.href;
    if (locationKey !== key) {
      locationKey = key;
      lastStatus = 'idle';
    }
    return adapter.status(root, isVisibleElement) ?? (['thinking', 'done'].includes(lastStatus) ? 'done' : 'idle');
  }

  function refresh(patch) {
    timer = undefined;
    if (disposed) return;
    if (adapter) syncRoles();
    const persona = adapter && recipe.persona === 'auto' ? activePersona() : recipe.persona;
    const status = adapter && recipe.status === 'auto' ? activeStatus() : recipe.status;
    lastStatus = normalizeStatus(status);
    const effectRoot = adapter?.effectRoot(root);
    const mode = adapter?.mode?.(root);
    engine.refresh({ persona, status, effectRoot, mode }, patch);
  }
  function schedule() {
    if (timer === undefined) timer = window.setTimeout(refresh, 40);
  }
  function isEditorOnlyMutation(mutations) {
    if (!adapter?.editorSelector || !mutations.length) return false;
    for (const m of mutations) {
      if (isManagedNode(m.target)) continue;
      const el = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
      if (!el || !el.closest?.(adapter.editorSelector)) return false;
    }
    return true;
  }
  const observer = new window.MutationObserver(mutations => {
    if (!hasHostMutation(mutations) || isEditorOnlyMutation(mutations)) return;
    if (mutations.some(m => m.attributeName === 'data-has-browser-hole' && m.target === document.body)) {
      window.clearTimeout(timer);
      refresh();
      return;
    }
    schedule();
  });
  function destroy() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    window.clearTimeout(timer);
    engine.destroy();
    reconcile(new Map());
    if (window.__AGENT_BUBBLES__ === handle) delete window.__AGENT_BUBBLES__;
  }
  function update(patch = {}) {
    if (disposed) return handle;
    const next = patchRecipe(recipe, patch);
    if (config.modules) {
      const missing = leanModuleIds(next).filter(id => !config.modules.includes(id));
      if (missing.length) throw new RangeError('Modules omitted from this lean build: ' + missing.join(', '));
    }
    window.clearTimeout(timer);
    recipe = next;
    refresh({ recipe });
    return handle;
  }
  const handle = {
    update, applyRecipe: update, destroy, getRecipe: engine.getRecipe,
    setZen: engine.setZen, toggleZen: engine.toggleZen, isZen: engine.isZen,
    setPreset: basePreset => update({ basePreset }),
    setSurface: surface => update({ surface }), setBackdrop: backdrop => update({ backdrop }),
    setTypingFx: typingFx => update({ typingFx }), setOrnaments: ornaments => update({ ornaments }),
    setMascot: mascot => update({ mascot }), setPolicy: policy => update({ policy }),
    setSkin: skin => update({ skin }),
    setScope: scope => update({ scope }),
    setMode: mode => update({ mode }),
    setPersona: persona => update({ persona }),
    setStatus: status => update({ status }),
    setCustomAvatars: customAvatars => update({ customAvatars }),
  };
  try {
    refresh();
    engine.mount();
    observer.observe(root, {
      subtree: true, childList: true, characterData: Boolean(adapter), attributes: true,
      attributeFilter: ['class', 'id', 'hidden', 'style', 'aria-hidden', 'aria-label', 'data-ab-role',
        'data-ab-turn-persona', 'data-ab-live-turn', 'data-ab-badge-host', 'data-ab-composer-quiet',
        'data-ag-theme-mode', 'data-has-browser-hole', ...(adapter?.attributes ?? [])],
    });
    window.__AGENT_BUBBLES__ = handle;
    host?.onCleanup?.(destroy);
  } catch (error) {
    destroy();
    throw error;
  }
  return handle;
}

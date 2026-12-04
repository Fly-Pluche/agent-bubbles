import { createBubbleEngine } from '../../core/engine.mjs';
import { patchRecipe } from '../../core/recipe.mjs';
import { normalizeStatus } from '../../core/detect.mjs';
import { hasHostMutation, isManagedNode } from '../../core/slots.mjs';
import { leanModuleIds } from '../../core/bundle-profile.mjs';
import { matchModel } from '../../modules/mascot/matcher.mjs';

export function attachRuntime(config, host) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.__AGENT_BUBBLES__?.destroy?.();
  const root = document.documentElement;
  const native = config.target !== 'generic';
  const engine = createBubbleEngine(root, { ...config, observe: false });
  let recipe = engine.getRecipe();
  const ownedRoles = new Map();
  const ownedAttrs = new Map();
  const userSel = '.agy-user-bubble, [data-testid="user-message-content"]';
  const composerOuterSel = '[id="antigravity.agentSidePanelInputBox"], .surface-composer';
  const composerFallbackSel = '.surface-composer-card, [id="antigravity.agentSidePanelInputBox"] > div.bg-card';
  const excludedAssistantAncestor = [
    '#ag-live-metrics-pill', '.ag-live-metrics-pill',
    'label', 'button', 'details', 'summary', '[role="button"]', '[role="radiogroup"]', '[role="option"]',
    '[role="listbox"]', '[role="dialog"]', '[role="menu"]', 'form',
    '[data-testid^="ask-question"]', '[data-testid="turn-cards-container"]',
    '[data-testid*="approval"]', '[data-testid*="permission"]',
    '[data-testid*="timer"]', '[data-testid*="system"]'
  ].join(', ');

  function isSubstantialAssistantProse(node, isFinalReply) {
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
    // Final replies (planner-response-text) use a gentler threshold; intermediate step status lines need >= 3 lines.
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

  function setOwnedAttr(node, name, value) {
    let map = ownedAttrs.get(node);
    if (value == null) {
      if (map?.has(name)) {
        const original = map.get(name);
        if (original === null) node.removeAttribute(name);
        else node.setAttribute(name, original);
        map.delete(name);
      }
      return;
    }
    if (!map) ownedAttrs.set(node, map = new Map());
    if (!map.has(name)) map.set(name, node.getAttribute(name));
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }

  function clearStaleAttrs(activeNodes) {
    for (const [node, map] of ownedAttrs) {
      if (activeNodes.has(node)) continue;
      for (const name of map.keys()) setOwnedAttr(node, name, null);
      ownedAttrs.delete(node);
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

  function detectTurnPersona(agentResp) {
    if (!agentResp) return null;
    const turn = agentResp.parentElement;
    if (!turn) return null;
    const metricEl = turn.querySelector('.ag-turn-metrics');
    if (metricEl) {
      const id = matchModel(metricEl.textContent, recipe.mascot.modelBindings, null)?.id;
      if (id) return id;
    }
    return null;
  }

  function hasInteractiveCardAboveComposer(composerNode) {
    // Detect ask_question / approval / form cards perched directly above the composer so the mascot never overlaps Submit buttons.
    if (Array.from(root.querySelectorAll('[data-testid="ask-question-option"], [role="radiogroup"]')).some(isVisibleElement)) {
      return true;
    }
    const inputBox = composerNode.closest('[data-testid="agent-input-box"]') || composerNode.parentElement;
    const stack = inputBox?.parentElement;
    if (stack) {
      for (const sibling of stack.children) {
        if (sibling === inputBox || sibling.contains(composerNode)) continue;
        if (isVisibleElement(sibling) &&
            Array.from(sibling.querySelectorAll('button, [role="radiogroup"], input, textarea')).some(isVisibleElement)) {
          const r = sibling.getBoundingClientRect();
          const cr = composerNode.getBoundingClientRect();
          if (r.height > 40 && r.bottom <= cr.top + 32 && cr.top - r.bottom < 80) return true;
        }
      }
    }
    return false;
  }

  function inThisRoot(node) {
    const owner = node.closest('[data-ab-skin]');
    return !owner || owner === root;
  }

  function syncRoles() {
    const next = new Map();
    const badgeHosts = new Map();
    const turnPersonas = new Map();
    const liveTurns = new Set();
    const quietComposers = new Set();

    {
      // 1. User bubbles
      for (const node of root.querySelectorAll(userSel)) {
        if (!inThisRoot(node) || node.closest('#ag-live-metrics-pill, .ag-live-metrics-pill')) continue;
        if (!node.parentElement?.closest(userSel)) next.set(node, 'user');
      }

      // 2. Composer (prefer outer container so overflow:visible keeps the mascot unclipped)
      const outerComposers = Array.from(root.querySelectorAll(composerOuterSel))
        .filter(n => inThisRoot(n) && !n.parentElement?.closest(composerOuterSel));
      const composerNodes = outerComposers.length
        ? outerComposers
        : Array.from(root.querySelectorAll(composerFallbackSel)).filter(n => !n.querySelector(composerFallbackSel));
      for (const node of composerNodes) {
        if (!inThisRoot(node) || node.closest('#ag-live-metrics-pill, .ag-live-metrics-pill')) continue;
        next.set(node, 'composer');
        if (recipe.policy.quietOnDialog && hasInteractiveCardAboveComposer(node)) quietComposers.add(node);
      }

      // 3. Assistant bubbles — strictly match real prose replies, never ask_question options or dialogs
      const agentResponses = Array.from(root.querySelectorAll('[data-testid="agent-response"]')).filter(inThisRoot);
      const autoPersona = recipe.persona === 'auto';
      if (agentResponses.length) {
        const lastResp = agentResponses[agentResponses.length - 1];
        for (const resp of agentResponses) {
          const turnPersona = autoPersona ? detectTurnPersona(resp) : null;
          const proseSelector = recipe.policy.assistantRestraint === 'full' ? '[data-markdown-root]' : '[data-testid="planner-response-text"] > [data-markdown-root], [data-step-list="true"] > [data-step-index] > [data-markdown-root]';
          const proseNodes = Array.from(resp.querySelectorAll(proseSelector)).filter(node => {
            if (!inThisRoot(node) || node.closest(userSel) ||
                node.closest(composerOuterSel) ||
                node.closest(excludedAssistantAncestor) ||
                node.parentElement?.closest('[data-markdown-root]')) {
              return false;
            }
            const isFinalReply = Boolean(node.parentElement?.matches('[data-testid="planner-response-text"]'));
            return isSubstantialAssistantProse(node, isFinalReply);
          });
          proseNodes.forEach((node, idx) => {
            next.set(node, 'assistant');
            // Only show one mascot/persona header per assistant turn to avoid repetitive visual clutter.
            badgeHosts.set(node, !recipe.policy.dedupeTurnMascot || idx === 0 ? 'true' : 'false');
            if (turnPersona) turnPersonas.set(node, turnPersona);
            if (resp === lastResp && (idx === 0 || !recipe.policy.dedupeTurnMascot)) liveTurns.add(node);
          });
        }
      } else {
        // Fallback for minimal mock/legacy workbenches without [data-testid="agent-response"]
        const fallbackNodes = Array.from(root.querySelectorAll('[data-markdown-root]')).filter(node =>
          inThisRoot(node) && !node.closest(userSel) &&
          !node.closest(composerOuterSel) &&
          !node.closest(excludedAssistantAncestor) &&
          !node.parentElement?.closest('[data-markdown-root]')
        );
        for (const node of fallbackNodes) {
          const final = Boolean(node.closest('[data-testid="planner-response-text"]'));
          if (recipe.policy.assistantRestraint !== 'balanced' && !isSubstantialAssistantProse(node, final)) continue;
          next.set(node, 'assistant');
          badgeHosts.set(node, 'true');
        }
      }
    }

    for (const [node, role] of ownedRoles) {
      if (next.get(node) === role && node.getAttribute('data-ab-role') === role) continue;
      if (node.getAttribute('data-ab-role') === role) node.removeAttribute('data-ab-role');
      ownedRoles.delete(node);
    }
    for (const [node, role] of next) {
      if (!node.hasAttribute('data-ab-role')) {
        node.setAttribute('data-ab-role', role);
        ownedRoles.set(node, role);
      }
      if (role === 'assistant') {
        setOwnedAttr(node, 'data-ab-badge-host', badgeHosts.get(node) ?? 'true');
        setOwnedAttr(node, 'data-ab-turn-persona', turnPersonas.get(node) ?? null);
        setOwnedAttr(node, 'data-ab-live-turn', liveTurns.has(node) ? 'true' : null);
      } else if (role === 'composer') {
        const quiet = quietComposers.has(node);
        setOwnedAttr(node, 'data-ab-composer-quiet', quiet ? 'true' : null);
        setOwnedAttr(node, 'data-ab-badge-host', quiet ? 'false' : 'true');
      }
    }
    clearStaleAttrs(next);
  }

  function activePersona() {
    const picker = root.querySelector('[data-testid="model-selector-trigger"], [data-testid="model-picker-button"]');
    const sources = [host?.metrics?.model, picker?.getAttribute('data-model-label'),
      picker?.textContent, picker?.getAttribute('aria-label')];
    for (const source of sources) {
      const id = matchModel(source, recipe.mascot.modelBindings, null)?.id;
      if (id) return id;
    }
    return 'gemini';
  }

  function activeStatus() {
    const pill = document.getElementById('ag-live-metrics-pill');
    const state = pill?.getAttribute('data-status') || pill?.getAttribute('data-state');
    const label = pill?.getAttribute('aria-label') || pill?.textContent || '';
    if (window.location?.href !== locationKey) {
      locationKey = window.location?.href;
      lastStatus = 'idle';
    }
    if (state) return normalizeStatus(state);
    if (pill?.querySelector('.ag-dot-error') || /\b(error|failed)\b|会话状态：异常/i.test(label)) return 'error';
    const cancelButtons = root.querySelectorAll('[data-testid="input-cancel-button"]');
    const canCancel = Array.from(cancelButtons).some(isVisibleElement);
    if (canCancel ||
        pill?.querySelector('.ag-dot-running, .ag-dot-slow') ||
        /\b(running|slow|thinking)\b|会话状态：(执行中|等待或重试)/i.test(label)) return 'thinking';
    if (/\b(done|completed)\b|已完成/i.test(label)) return 'done';
    return lastStatus === 'thinking' || lastStatus === 'done' ? 'done' : 'idle';
  }

  function refresh(patch) {
    timer = undefined;
    if (disposed) return;
    if (native) syncRoles();
    const persona = native && recipe.persona === 'auto' ? activePersona() : recipe.persona;
    const status = native && recipe.status === 'auto' ? activeStatus() : recipe.status;
    lastStatus = normalizeStatus(status);
    // Never mount snowfall inside a single message bubble; use conversation view or document.body.
    const effectRoot = native
      ? root.querySelector('[data-testid="conversation-view"]') || document.body
      : undefined;
    engine.refresh({ persona, status, effectRoot }, patch);
  }

  function schedule() {
    if (timer === undefined) timer = window.setTimeout(refresh, 40);
  }
  const observer = new window.MutationObserver(mutations => {
    if (!hasHostMutation(mutations)) return;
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
    for (const [node, role] of ownedRoles) {
      if (node.getAttribute('data-ab-role') === role) node.removeAttribute('data-ab-role');
    }
    ownedRoles.clear();
    clearStaleAttrs(new Set());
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
  refresh();
  engine.mount();
  observer.observe(root, {
    subtree: true, childList: true, characterData: native, attributes: true,
    attributeFilter: ['id', 'class', 'hidden', 'aria-hidden', 'style', 'data-testid', 'data-markdown-root', 'data-ab-role',
      'data-ab-turn-persona', 'data-ab-live-turn', 'data-ab-badge-host', 'data-ab-composer-quiet',
      'data-has-browser-hole', 'data-ag-theme-mode', 'data-status', 'data-state', 'data-model-label', 'aria-label'],
  });
  window.__AGENT_BUBBLES__ = handle;
  host?.onCleanup?.(destroy);
}

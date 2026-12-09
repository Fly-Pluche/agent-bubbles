import { attachHostRuntime } from '../attach-host.mjs';
import { normalizeStatus } from '../../core/detect.mjs';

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

function hasInteractiveCardAboveComposer(root, composerNode, isVisibleElement) {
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

function syncRoles({ root, recipe, inScope, isVisible, substantial, user, composer, assistantTurn }) {
  for (const node of root.querySelectorAll(userSel)) {
    if (!node.closest('#ag-live-metrics-pill, .ag-live-metrics-pill') && !node.parentElement?.closest(userSel)) user(node);
  }

  const outer = Array.from(root.querySelectorAll(composerOuterSel))
    .filter(node => inScope(node) && !node.parentElement?.closest(composerOuterSel));
  const composers = outer.length ? outer : Array.from(root.querySelectorAll(composerFallbackSel))
    .filter(node => !node.querySelector(composerFallbackSel));
  for (const node of composers) {
    if (node.closest('#ag-live-metrics-pill, .ag-live-metrics-pill')) continue;
    composer(node, recipe.policy.quietOnDialog && hasInteractiveCardAboveComposer(root, node, isVisible));
  }

  const eligible = node => inScope(node) && !node.closest(userSel) && !node.closest(composerOuterSel)
    && !node.closest(excludedAssistantAncestor) && !node.parentElement?.closest('[data-markdown-root]');
  const responses = Array.from(root.querySelectorAll('[data-testid="agent-response"]')).filter(inScope);
  if (!responses.length) {
    for (const node of root.querySelectorAll('[data-markdown-root]')) {
      const final = Boolean(node.closest('[data-testid="planner-response-text"]'));
      if (eligible(node) && (recipe.policy.assistantRestraint === 'balanced' || substantial(node, final))) assistantTurn([node]);
    }
    return;
  }
  const selector = recipe.policy.assistantRestraint === 'full' ? '[data-markdown-root]' :
    '[data-testid="planner-response-text"] > [data-markdown-root], [data-step-list="true"] > [data-step-index] > [data-markdown-root]';
  for (const response of responses) {
    const prose = Array.from(response.querySelectorAll(selector)).filter(node =>
      eligible(node) && substantial(node, node.parentElement?.matches('[data-testid="planner-response-text"]')));
    const label = response.parentElement?.querySelector('.ag-turn-metrics')?.textContent;
    assistantTurn(prose, { label, live: response === responses.at(-1) });
  }
}

function personaSources(root, host) {
  const picker = root.querySelector('[data-testid="model-selector-trigger"], [data-testid="model-picker-button"]');
  return [host?.metrics?.model, picker?.getAttribute('data-model-label'), picker?.textContent, picker?.getAttribute('aria-label')];
}

function status(root, isVisible) {
  const pill = root.ownerDocument.getElementById('ag-live-metrics-pill');
  const state = pill?.getAttribute('data-status') || pill?.getAttribute('data-state');
  const label = pill?.getAttribute('aria-label') || pill?.textContent || '';
  if (state) return normalizeStatus(state);
  if (pill?.querySelector('.ag-dot-error') || /\b(error|failed)\b|会话状态：异常/i.test(label)) return 'error';
  const cancelButtons = root.querySelectorAll('[data-testid="input-cancel-button"]');
  const canCancel = Array.from(cancelButtons).some(isVisible);
  if (canCancel ||
      pill?.querySelector('.ag-dot-running, .ag-dot-slow') ||
      /\b(running|slow|thinking)\b|会话状态：(执行中|等待或重试)/i.test(label)) return 'thinking';
  if (/\b(done|completed)\b|已完成/i.test(label)) return 'done';
  return null;
}

const adapter = {
  editorSelector: '[data-lexical-editor="true"], [id="antigravity.agentSidePanelInputBox"] [contenteditable="true"], [id="antigravity.agentSidePanelInputBox"] textarea, .surface-composer [contenteditable="true"], .surface-composer textarea',
  defaultPersona: 'gemini', syncRoles, personaSources, status,
  effectRoot: root => root.querySelector('[data-testid="conversation-view"]') || root.ownerDocument.body,
  attributes: ['data-testid', 'data-markdown-root', 'data-status', 'data-state', 'data-model-label'],
};

export function attachRuntime(config = {}, host) {
  return attachHostRuntime(config, host, adapter);
}

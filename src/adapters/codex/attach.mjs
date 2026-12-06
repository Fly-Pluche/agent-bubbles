import { attachHostRuntime } from '../attach-host.mjs';

// Codex 26.1123 ships these renderer components in Resources/webview.asar.
const timeline = '[data-app-action-timeline-scroll], .thread-scroll-container';
const turns = '[data-turn-key], [data-chatgpt-conversation-turn]';
const userBubble = '[data-user-message-bubble]';
const prose = '[data-markdown-text-style="assistant-message"]';
const finalReply = '[data-local-conversation-final-assistant="true"], [data-message-author-role="assistant"]';
const composers = '[data-codex-composer-root], form[data-chatgpt-composer]';
const prompts = '[data-codex-approval-surface], [data-codex-composer-request], [data-question-for-user]';
const excluded = [
  '[hidden]', '[aria-hidden="true"]', '[inert]', '[data-ab-managed]', composers, prompts,
  '[data-testid="turn-subagent-calls"]', '[data-diff]', '[data-inline-file-diff-review-viewport]',
  '[data-app-shell-main-banner]', '[data-conversation-disclosure]', '[data-turn-activity-targets]',
  'details', 'label', 'button', '[role="button"]', '[role="alert"]', '[role="status"]', '[role="dialog"]',
  '[role="alertdialog"]', '[role="radiogroup"]', '[role="radio"]', '[role="listbox"]', '[role="option"]', '[role="menu"]',
].join(', ');
const modelLabel = '[data-model-selection-label]';
const dialog = '[role="dialog"], [role="alertdialog"]';

function shown(node) {
  return !node.closest('[hidden], [aria-hidden="true"], [inert]') && node.checkVisibility?.() !== false;
}

function turnModel(turn) {
  // These two notices have localized text but no data attribute containing the model ID.
  // Only read the renderer’s system divider outside user/assistant-authored content.
  let result;
  for (const node of turn.querySelectorAll('[class~="@container/divider"] .text-center')) {
    if (node.closest([prose, userBubble, excluded].join(', '))) continue;
    const text = node.textContent.trim();
    const match = /^(?:Model changed from .+? to |Your request was routed to )(.+)\.$/u.exec(text)
      || /^(?:模型已从 .+? 更改为 |你的请求已转发至 )(.+)。$/u.exec(text);
    if (match) result = match[1];
  }
  return result;
}

const adapter = {
  defaultPersona: 'chatgpt',
  editorSelector: '[data-codex-composer="true"][contenteditable="true"], '
    + '[data-composer-placement] .ProseMirror[contenteditable="true"], textarea#pending-home-input',
  attributes: [
    'data-theme', 'data-turn-key', 'data-user-message-bubble', 'data-markdown-text-style',
    'data-composer-placement', 'data-codex-composer-root', 'data-chatgpt-composer',
    'data-codex-approval-surface', 'data-codex-composer-request', 'data-question-for-user',
    'data-app-action-timeline-scroll', 'data-local-conversation-final-assistant', 'data-model-selection-label',
    'data-message-author-role', 'data-talvt-turn-state', 'data-turn-finishing', 'data-content-streaming',
    'role', 'inert', 'disabled',
  ],

  syncRoles({ root, recipe, inScope, isVisible, user, composer, assistantTurn, substantial }) {
    const openDialog = Array.from(root.querySelectorAll(dialog)).some(node => inScope(node) && isVisible(node));
    const promptNodes = Array.from(root.querySelectorAll(prompts)).filter(node => inScope(node)
      && !node.closest('[inert]')
      && (!node.closest(turns) || node.closest('[data-thread-scroll-footer], [data-above-composer-portal], [data-above-composer-attached-portal]')));
    // Request wrappers can use display:contents, so test their controls as well.
    const openPrompt = promptNodes.some(node => isVisible(node)
      || Array.from(node.querySelectorAll('button, input, [role="radio"]')).some(isVisible));
    for (const node of root.querySelectorAll(composers)) {
      if (inScope(node) && !node.parentElement?.closest(composers) && !node.closest(dialog)) {
        composer(node, openDialog || openPrompt);
      }
    }

    for (const node of root.querySelectorAll(userBubble)) {
      if (inScope(node) && node.closest(timeline) && !node.closest(excluded)) user(node);
    }

    const groups = new Map();
    for (const node of root.querySelectorAll(prose)) {
      if (!inScope(node) || !node.closest(timeline) || node.closest(excluded) || node.closest(userBubble) || node.parentElement?.closest(prose)) continue;
      const final = node.closest(finalReply);
      const turn = node.closest(turns);
      if (!final && !turn) continue;
      if (!substantial(node, Boolean(final))) continue;
      const owner = turn || final;
      if (!groups.has(owner)) groups.set(owner, []);
      groups.get(owner).push(node);
    }
    const allTurns = Array.from(root.querySelectorAll(turns)).filter(node => inScope(node) && node.closest(timeline));
    const newest = allTurns.length ? allTurns[allTurns.length - 1] : Array.from(groups.keys()).at(-1);
    for (const [turn, nodes] of groups) {
      assistantTurn(nodes, { label: recipe.persona === 'auto' ? turnModel(turn) : undefined, live: turn === newest });
    }
  },

  personaSources(root) {
    return Array.from(root.querySelectorAll(modelLabel))
      .filter(node => node.closest(composers) && shown(node))
      .flatMap(node => [node.getAttribute('data-model-selection-label'), node.textContent]);
  },

  status(root, isVisible) {
    const current = Array.from(root.querySelectorAll(turns)).filter(node => node.closest(timeline)).at(-1);
    const state = current?.querySelector('[data-talvt-turn-state]')?.getAttribute('data-talvt-turn-state')
      || current?.closest('[data-talvt-turn-state]')?.getAttribute('data-talvt-turn-state');
    const forms = Array.from(root.querySelectorAll(composers)).filter(shown);
    if (['failed', 'error'].includes(state)
      || forms.some(form => Array.from(form.querySelectorAll('[role="alert"]')).some(isVisible))
      || Array.from(current?.querySelectorAll('[role="alert"].text-danger') || []).some(isVisible)) return 'error';
    if (state === 'in_progress' || current?.querySelector('[data-turn-finishing="true"], [data-content-streaming="true"]')
      || forms.some(form => Array.from(form.querySelectorAll('button[aria-label]:not(:disabled)'))
        .some(node => /^(?:stop|stop generation|停止|停止生成)$/i.test(node.getAttribute('aria-label')) && isVisible(node)))) return 'thinking';
    return state === 'complete' ? 'done' : null;
  },

  mode(root) {
    const mode = root.getAttribute('data-theme');
    if (mode === 'dark' || mode === 'light') return mode;
    if (root.classList.contains('dark')) return 'dark';
    if (root.classList.contains('light')) return 'light';
  },

  effectRoot(root) {
    const scroll = Array.from(root.querySelectorAll(timeline)).find(shown);
    // This is the stationary viewport around the scrolling, virtualized transcript.
    return scroll?.closest('[data-request-input-activity-root]') || scroll || null;
  },
};

export function attachRuntime(config = {}, host) {
  return attachHostRuntime({ ...config, target: 'codex' }, host, adapter);
}

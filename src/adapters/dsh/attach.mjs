import { attachHostRuntime } from '../attach-host.mjs';

// DSH Desktop 0.14, @deepseek-ai/dsh-client-ui-{chat,conversation,model-selection}.
// Flow rows describe transcript semantics. Reasoning, commands and tool output
// can also render MarkdownText, so matching markdown anywhere is too broad.
const conversationSelector = '[data-conversation-content]';
const assistantRow = '[data-chat-flow-kind="assistant-step"]';
const proseSelector = '.hWmORq_body > :is(._markdown_rve47_5, [data-text-interaction-source])';
const questions = '[data-approval-key], [data-question-key], [data-plan-review-key]';
const userRows = '[data-chat-flow-kind="user"], [data-chat-flow-kind="steering"], [data-submission-echo], [data-pending-steering]';
const runningSignals = [
  '[data-chat-running]:not([data-holding])',
  '[data-chat-flow-kind="assistant-step"] .hWmORq_root[data-streaming]',
  '[data-composer-card] .uV2eYG_primary:has(> svg > rect[width="10"][height="10"])',
].join(', ');
const controls = [
  questions, '[data-action-card]', '[data-question-reply]', '[data-tool]', '[data-turn-process-inline]',
  '[data-turn-process-hidden]', '[data-chat-group-part="reasoning"]', '[hidden]', '[aria-hidden="true"]',
  'details', 'button', 'form', 'dialog', '[role="button"]', '[role="dialog"]', '[role="alertdialog"]',
  '[role="status"]', '[role="alert"]', '[role="menu"]', '[role="radiogroup"]', '[role="listbox"]'
].join(', ');

function activeConversation(root) {
  return [...root.querySelectorAll(conversationSelector)].find(node => {
    const owner = node.closest('[data-ab-skin]');
    return (!owner || owner === root) && !node.closest('[hidden], [aria-hidden="true"]');
  });
}

// Detailed usage lives in a body portal while its own turn's trigger is expanded.
// Only pair an unambiguous trigger and panel. Keep the route on the original
// turn element so closing the panel preserves it and changing sessions drops it.
function rememberTurnRoute(root, routeCache) {
  const triggers = root.querySelectorAll('[data-turn-tail] .Q51KRG_trigger[aria-expanded="true"]');
  const routes = root.querySelectorAll('[role="dialog"] [data-turn-usage-details] dd.bRhRbq_route');
  if (triggers.length !== 1 || routes.length !== 1) return;
  const tail = triggers[0].closest('[data-turn-tail]');
  const route = routes[0].textContent.trim();
  if (route && !route.includes(',')) routeCache.set(tail, {
    session: tail.closest(conversationSelector)?.getAttribute('data-conversation-session'),
    turn: tail.getAttribute('data-turn-tail'), route,
  });
}

function syncConversation(ctx, chat, routeCache) {
  const { root, inScope, isVisible, user, composer, assistantTurn, substantial } = ctx;
  for (const bubble of chat.querySelectorAll('[data-chat-flow] [data-message-bubble]')) {
    if (!bubble.closest(controls) && bubble.closest(userRows)) user(bubble);
  }

  const modal = [...root.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')]
    .some(node => inScope(node) && isVisible(node));
  const quiet = modal || [...chat.querySelectorAll(questions)].some(node => inScope(node) && isVisible(node));
  for (const card of chat.querySelectorAll('[data-composer-seat] [data-composer-card]')) {
    if (inScope(card) && card.querySelector('[data-composer-input]')) composer(card.parentElement, quiet);
  }

  const labels = new Map();
  for (const tail of chat.querySelectorAll('[data-turn-tail]')) {
    const cached = routeCache.get(tail);
    if (cached?.turn === tail.getAttribute('data-turn-tail') && cached.session === chat.getAttribute('data-conversation-session')) {
      labels.set(cached.turn, cached.route);
    }
  }
  const turns = new Map();
  for (const row of chat.querySelectorAll(assistantRow)) {
    if (!inScope(row) || row.closest(controls)) continue;
    const key = row.getAttribute('data-chat-turn') ?? row;
    if (!turns.has(key)) turns.set(key, []);
    turns.get(key).push(row);
  }
  const last = [...turns.keys()].at(-1);
  for (const [key, rows] of turns) {
    const nodes = [];
    for (const row of rows) {
      const final = row === rows.at(-1) && !row.hasAttribute('data-turn-process-member');
      for (const node of row.querySelectorAll(proseSelector)) {
        if (node.closest(assistantRow) === row && !node.closest(controls) && substantial(node, final)) nodes.push(node);
      }
    }
    assistantTurn(nodes, { label: labels.get(key), live: key === last });
  }
}

function status(root, visible) {
  const chat = activeConversation(root);
  if (!chat) return null;
  if ([...chat.querySelectorAll(runningSignals)].some(visible)) return 'thinking';
  if ([...chat.querySelectorAll('.EvIC1a_openError')].some(visible)) return 'error';
  const rows = [...chat.querySelectorAll('[data-chat-flow-kind]')].filter(row => !row.closest('[hidden]'));
  const lastTurn = rows.at(-1)?.getAttribute('data-chat-turn');
  const latest = rows.filter(row => row.getAttribute('data-chat-turn') === lastTurn);
  if (latest.some(row => row.matches('[data-chat-flow-kind="turn-error"]'))) return 'error';
  if (latest.some(row => row.matches('[data-chat-flow-kind="turn-tail"]'))) return 'done';
  return null;
}

export function attachRuntime(config = {}, host) {
  const routeCache = new WeakMap();
  return attachHostRuntime({ ...config, target: 'dsh' }, host, {
    defaultPersona: 'deepseek',
    editorSelector: '[data-composer-input][contenteditable="true"]',
    attributes: ['data-ds-dark-theme', 'data-model-id', 'data-provider-id', 'aria-expanded', 'data-chat-flow-kind',
      'data-chat-turn', 'data-turn-tail', 'data-chat-group-part', 'data-turn-process-hidden', 'data-conversation-session',
      'data-chat-running', 'data-holding', 'data-streaming', 'hidden', 'aria-hidden', 'open', 'data-approval-key', 'data-question-key', 'data-plan-review-key'],
    syncRoles(ctx) {
      rememberTurnRoute(ctx.root, routeCache);
      for (const chat of ctx.root.querySelectorAll(conversationSelector)) {
        if (ctx.inScope(chat)) syncConversation(ctx, chat, routeCache);
      }
    },
    personaSources(root) {
      const model = activeConversation(root)?.querySelector('[data-composer-card] button[aria-haspopup="menu"] [data-model-id]');
      return [model?.getAttribute('data-model-id'), model?.textContent, model?.getAttribute('data-provider-id')];
    },
    mode: root => root.ownerDocument.body?.hasAttribute('data-ds-dark-theme') ? 'dark' : 'light',
    conversationKey: root => activeConversation(root)?.getAttribute('data-conversation-session') || 'hero',
    effectRoot: root => activeConversation(root)?.querySelector('[data-conversation-scroll], .EvIC1a_scroll') ?? null,
    status,
  });
}

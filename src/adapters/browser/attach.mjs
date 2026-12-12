import { attachHostRuntime } from '../attach-host.mjs';
import { isManagedNode } from '../../core/slots.mjs';

const ALLOWED_ORIGINS = Object.freeze({
  'https://chatgpt.com': 'chatgpt',
  'https://gemini.google.com': 'gemini',
  'https://claude.ai': 'claude',
  'https://chat.deepseek.com': 'deepseek',
  'https://www.perplexity.ai': 'perplexity',
});

const STOP_LABEL_RE = /^(?:stop|stop response|stop generating|stop generation|stop streaming|停止|停止回答|停止生成)$/i;
const AUTH_INPUT_SEL = 'input[type="password"], input[type="email"]';

const HIDDEN_SEL = '[hidden], [aria-hidden="true"], [inert], .sr-only, .visually-hidden';
const DIALOG_SEL = 'dialog[open], [role="dialog"], [role="alertdialog"]';
const EDITOR_NODE_SEL = 'textarea, input, select, [contenteditable]:not([contenteditable="false"])';
const EXCLUDED_COMPOSER_ANCESTOR = [
  HIDDEN_SEL, '[data-ab-managed]', 'dialog', '[role="dialog"]', '[role="alertdialog"]',
  '[role="menu"]', '[role="menubar"]', '[role="listbox"]', '[role="tooltip"]',
  'nav', 'aside', 'header', '[role="navigation"]', '[role="banner"]', '[role="complementary"]',
].join(', ');
const EXCLUDED_MESSAGE_ANCESTOR = [
  EXCLUDED_COMPOSER_ANCESTOR, 'footer', '[role="contentinfo"]',
  'details', 'summary', 'button', 'label', '[role="button"]', '[role="tab"]', '[role="tabpanel"]',
  '[role="toolbar"]', '[role="alert"]', '[role="status"]', '[role="radiogroup"]', '[role="radio"]',
  '[role="option"]', 'pre', 'code',
].join(', ');
const CHATGPT_EXCLUDED_ASSISTANT_ANCESTOR = [
  EXCLUDED_MESSAGE_ANCESTOR, 'form', '[data-message-author-role="user"]',
  '[data-testid*="thought"]', '[data-testid*="reasoning"]', '[data-testid*="feedback"]',
  '[data-testid="message-actions"]', '[data-testid*="turn-action"]',
  '[data-testid*="copy"]', '[data-testid*="code-block"]',
  '[data-testid*="good-response"]', '[data-testid*="bad-response"]',
].join(', ');
const GEMINI_EXCLUDED_ASSISTANT_ANCESTOR = [
  EXCLUDED_MESSAGE_ANCESTOR, 'form', 'user-query', 'rich-textarea',
  'model-thoughts', 'message-actions', 'response-actions', 'feedback-container',
  'thumb-up-button', 'thumb-down-button', 'code-block', '.code-block',
  '.response-footer', '.buttons-container',
  '[data-test-id*="thought"]', '[data-test-id*="feedback"]', '[data-test-id="message-actions"]',
  '[data-test-id*="action-button"]', '[data-test-id*="code-block"]',
  '[data-testid*="thought"]', '[data-testid*="feedback"]', '[data-testid*="code-block"]',
].join(', ');

const CHATGPT_MARKDOWN_SEL = '.markdown, .prose, [data-markdown-root], [data-markdown-text-style="assistant-message"]';
const CHATGPT_USER_BUBBLE_SEL = '.user-message-bubble-color, [data-user-message-bubble]';
const CHATGPT_COMPOSER_SURFACE_SEL = '[data-type="unified-composer"], [data-testid="composer-background"], [data-composer-surface]';
const CHATGPT_TURN_SEL = 'article, [data-testid^="conversation-turn"]';

const GEMINI_COMPOSER_WRAPPERS = [
  '.text-input-field',
  '.input-area-container',
  '.input-area',
  'input-area-v2',
  '[data-testid="input-area"]',
  '[data-test-id="input-area"]',
  'input-container',
  'form',
];
const GEMINI_MARKDOWN_SEL = '.markdown-main-panel, .markdown, [data-markdown-root]';

const CLAUDE_EXCLUDED_ASSISTANT_ANCESTOR = [
  EXCLUDED_MESSAGE_ANCESTOR, 'form', 'fieldset', 'div[data-testid="user-message"]',
  '[data-testid*="thought"]', '[data-testid*="thinking"]', '[data-testid*="reasoning"]',
  '[data-testid*="feedback"]', '[data-testid*="action-bar"]', '[data-testid="message-actions"]',
  '[data-testid*="artifact"]', '[data-testid*="code-block"]', '[data-testid*="copy"]',
  '[data-testid*="thumbs"]', '.code-block',
].join(', ');
const CLAUDE_EDITOR_SEL = '.ProseMirror[contenteditable]:not([contenteditable="false"]):not(#prompt-textarea), [data-testid="chat-input"][contenteditable]:not([contenteditable="false"])';
const CLAUDE_COMPOSER_WRAPPERS = [
  '[data-testid="chat-input-ssr"]', '[data-testid="chat-input-container"]',
  '[data-testid="composer"]', '[data-chat-input-container]', 'fieldset', 'form',
];
const CLAUDE_ASSISTANT_BODY_SEL = '.font-claude-message, .font-claude-response';
const CLAUDE_ASSISTANT_ROOT_SEL = '[data-is-streaming], [data-testid="assistant-message"]';
const CLAUDE_MSG_SEL = `div[data-testid="user-message"], ${CLAUDE_ASSISTANT_ROOT_SEL}, ${CLAUDE_ASSISTANT_BODY_SEL}`;

const DEEPSEEK_USER_MARKER_SEL = '[data-role="user"], [data-message-role="user"], [data-author="user"], .ds-message--user, .ds-message-user';
const DEEPSEEK_ASSISTANT_MARKER_SEL = '[data-role="assistant"], [data-message-role="assistant"], [data-author="assistant"], .ds-message--assistant, .ds-message-assistant';
const DEEPSEEK_EXCLUDED_ASSISTANT_ANCESTOR = [
  EXCLUDED_MESSAGE_ANCESTOR, 'form', DEEPSEEK_USER_MARKER_SEL,
  '.ds-think-content', '.ds-reasoning', '[data-role="reasoning"]', '[data-role="thinking"]',
  '[data-testid*="think"]', '[data-testid*="thought"]', '[data-testid*="reasoning"]',
  '.md-code-block', '.ds-code-block', '.ds-markdown-code',
  '.ds-message-actions', '.ds-message-footer', '.ds-feedback',
  '[data-testid*="feedback"]', '[data-testid*="action"]', '[data-testid*="copy"]', '[data-testid*="code-block"]',
].join(', ');
const DEEPSEEK_EDITOR_SEL = '#chat-input, textarea.ds-scroll-area';
const DEEPSEEK_COMPOSER_WRAPPERS = [
  '.ds-chat-input', '.ds-composer', '[data-testid="chat-input-container"]', '[data-testid="composer"]', 'form',
];
const DEEPSEEK_MSG_SEL = `.ds-message, .ds-markdown, ${DEEPSEEK_USER_MARKER_SEL}, ${DEEPSEEK_ASSISTANT_MARKER_SEL}`;
const DEEPSEEK_NON_USER_DESCENDANT_SEL = '.ds-markdown, .ds-think-content, .ds-reasoning, details, [role="progressbar"], [data-role="reasoning"], [data-role="thinking"], [data-testid*="think"], [data-testid*="thought"], [data-testid*="reasoning"]';

const PERPLEXITY_USER_SEL = [
  '[data-testid="user-query"]',
  '[data-testid="thread-query"]',
  '[data-testid="query-title"]',
  '[data-message-role="user"]',
  '.pplx-query',
].join(', ');
const PERPLEXITY_ANSWER_ROOT_SEL = [
  '[data-testid="answer-section"]',
  '[data-testid="assistant-message"]',
  '[data-testid="thread-answer"]',
  '[data-message-role="assistant"]',
  '.pplx-answer',
].join(', ');
const PERPLEXITY_PROSE_SEL = [
  '[data-testid="answer-prose"]',
  '.prose',
  '.markdown-content',
  '.markdown',
  '[data-markdown-root]',
].join(', ');
const PERPLEXITY_EXCLUDED_USER_ANCESTOR = [
  EXCLUDED_MESSAGE_ANCESTOR, 'form',
  '[data-testid*="source"]', '[data-testid*="citation"]', '.pplx-sources',
  '[data-testid*="related"]', '.pplx-related',
].join(', ');
const PERPLEXITY_EXCLUDED_ASSISTANT_ANCESTOR = [
  EXCLUDED_MESSAGE_ANCESTOR, 'form', PERPLEXITY_USER_SEL,
  '[data-testid*="source"]', '[data-testid*="citation"]', '.pplx-sources',
  '[data-testid*="related"]', '.pplx-related',
  '[data-testid*="thought"]', '[data-testid*="thinking"]', '[data-testid*="reasoning"]',
  '[data-testid*="search-steps"]', '[data-testid*="pro-search"]',
  '[data-testid*="feedback"]', '[data-testid*="action"]', '[data-testid="answer-footer"]',
  '[data-testid*="copy"]', '[data-testid*="share"]', '[data-testid*="rewrite"]',
  '[data-testid*="code-block"]', '.code-block', '[data-testid*="media"]',
].join(', ');
const PERPLEXITY_EDITOR_SEL = [
  '#ask-input',
  '[data-testid="ask-input"]',
  '[data-testid="follow-up-input"]',
  '[data-testid="ask-input-container"] textarea',
  '[data-testid="follow-up-composer"] textarea',
  '[data-lexical-editor="true"][contenteditable]:not([contenteditable="false"])',
].join(', ');
const PERPLEXITY_COMPOSER_WRAPPERS = [
  '[data-testid="ask-input-container"]',
  '[data-testid="follow-up-composer"]',
  '[data-testid="composer"]',
  '[data-testid="search-bar"]',
  '[data-testid="prompt-composer"]',
  '.pplx-composer',
  'form',
];
const PERPLEXITY_MSG_SEL = `${PERPLEXITY_USER_SEL}, ${PERPLEXITY_ANSWER_ROOT_SEL}`;

function isTopFrame(doc) {
  const view = doc?.defaultView;
  if (!view) return false;
  try {
    if ('frameElement' in view && view.frameElement != null) return false;
    if ('top' in view && view.top != null) return view.top === view;
    if ('parent' in view && view.parent != null) return view.parent === view;
  } catch {
    return false;
  }
  return true;
}

function resolveHost(doc) {
  if (!doc?.documentElement || typeof doc.querySelectorAll !== 'function') return null;
  if (!isTopFrame(doc)) return null;
  const loc = doc.location || doc.defaultView?.location;
  if (!loc) return null;
  if (typeof loc.protocol === 'string' && loc.protocol !== 'https:') return null;
  let origin = typeof loc.origin === 'string' && loc.origin !== 'null' ? loc.origin : '';
  if (!origin && typeof loc.href === 'string' && loc.href) {
    try {
      const parsed = new URL(loc.href);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
      origin = parsed.origin;
    } catch {
      return null;
    }
  }
  if (!origin || !Object.hasOwn(ALLOWED_ORIGINS, origin)) return null;
  if (typeof loc.href === 'string' && loc.href) {
    try {
      const parsed = new URL(loc.href);
      if (parsed.origin !== origin || parsed.username || parsed.password) return null;
    } catch {
      return null;
    }
  }
  return ALLOWED_ORIGINS[origin];
}

function isElementShown(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.closest(HIDDEN_SEL)) return false;
  const view = el.ownerDocument?.defaultView;
  if (view && typeof view.getComputedStyle === 'function') {
    try {
      const style = view.getComputedStyle(el);
      if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse')) {
        return false;
      }
    } catch {}
  }
  if (typeof el.checkVisibility === 'function') {
    try {
      if (!el.checkVisibility({ visibilityProperty: true })) return false;
    } catch {}
  }
  return true;
}

function isVisible(el) {
  if (!isElementShown(el)) return false;
  const rect = el.getBoundingClientRect?.();
  if (rect) return rect.width > 0 && rect.height > 0;
  return true;
}

function inDocumentScope(root, node) {
  const owner = node?.closest?.('[data-ab-skin]');
  return Boolean(node) && (!owner || owner === root) && !isManagedNode(node);
}

// Checks whether a message wrapper has visible non-empty content without storing text.
function hasVisibleContent(node) {
  if (!node) return false;
  if (node.querySelector('pre, table, ul, ol, blockquote, h1, h2, h3, h4, h5, h6, img, math')) {
    return true;
  }
  for (const child of node.childNodes) {
    if (child.nodeType === 3 && child.nodeValue && /\S/.test(child.nodeValue)) return true;
    if (child.nodeType === 1) {
      if (child.getAttribute('data-ab-managed') === 'true') continue;
      if (child.tagName === 'STYLE' || child.tagName === 'SCRIPT') continue;
      if (child.matches(HIDDEN_SEL)) continue;
      if (hasVisibleContent(child)) return true;
    }
  }
  return false;
}

function containsVisibleEditor(node, visible) {
  return Array.from(node.querySelectorAll('textarea, [contenteditable]:not([contenteditable="false"])'))
    .some(visible);
}

function dedupeTopLevel(nodes) {
  const unique = [];
  const seen = new Set();
  for (const node of nodes) {
    if (!node || seen.has(node)) continue;
    seen.add(node);
    unique.push(node);
  }
  return unique.filter(node => !unique.some(other => other !== node && other.contains(node)));
}

function hasOpenDialog(root, inScope, visible) {
  return Array.from(root.querySelectorAll(DIALOG_SEL))
    .some(node => inScope(node) && visible(node));
}

function readThemeMode(root) {
  const doc = root.ownerDocument;
  const body = doc?.body;
  const attr = root.getAttribute('data-theme') || body?.getAttribute('data-theme')
    || root.getAttribute('data-mode') || body?.getAttribute('data-mode')
    || root.getAttribute('data-color-scheme') || body?.getAttribute('data-color-scheme')
    || root.getAttribute('data-ds-dark-theme') || body?.getAttribute('data-ds-dark-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  if (root.classList.contains('dark') || root.classList.contains('dark-theme')
    || body?.classList.contains('dark') || body?.classList.contains('dark-theme')) return 'dark';
  if (root.classList.contains('light') || root.classList.contains('light-theme')
    || body?.classList.contains('light') || body?.classList.contains('light-theme')) return 'light';
  const scheme = root.style?.colorScheme || body?.style?.colorScheme;
  if (scheme === 'dark' || scheme === 'light') return scheme;
}

function overlapsAny(target, list) {
  return list.some(node => node === target || node.contains(target) || target.contains(node));
}

function isSafeWrapper(el, editor, root, inScope, visible, excludedAncestor, messageSel) {
  if (!el || el === editor || el.matches(EDITOR_NODE_SEL)) return false;
  if (el === root || el === root.ownerDocument?.body || el.tagName === 'MAIN') return false;
  if (!inScope(el) || !visible(el)) return false;
  if (el.closest(excludedAncestor)) return false;
  if (messageSel && (el.closest(messageSel) || el.querySelector(messageSel))) return false;
  if (el.querySelector(AUTH_INPUT_SEL)) return false;
  return true;
}

function findTopLevelTargets(container, selector, inScope, visible, excludedAncestor) {
  return dedupeTopLevel(Array.from(container.querySelectorAll(selector)).filter(el =>
    inScope(el) && visible(el)
    && !el.matches(EDITOR_NODE_SEL)
    && !el.closest(excludedAncestor)
    && !el.parentElement?.closest(selector)
    && hasVisibleContent(el)
  ));
}

function defaultEffectRoot(root, selector = 'main') {
  const main = Array.from(root.querySelectorAll(selector)).find(el => inDocumentScope(root, el) && isVisible(el));
  return main || root.ownerDocument?.body || null;
}

function conversationKey(root) {
  const loc = root.ownerDocument?.location || root.ownerDocument?.defaultView?.location;
  return loc?.pathname || '';
}

function filterAssistantNodes(nodes, recipe, substantial) {
  if (nodes.length <= 1 || recipe.policy.assistantRestraint === 'full') return nodes;
  const last = nodes[nodes.length - 1];
  if (recipe.policy.assistantRestraint === 'strict') return [last];
  return nodes.filter(node => node === last || substantial(node, false));
}

function findChatGptComposers(root, inScope, visible) {
  const candidates = [];
  for (const editor of root.querySelectorAll('#prompt-textarea')) {
    if (!inScope(editor) || !visible(editor)) continue;
    if (editor.closest(EXCLUDED_COMPOSER_ANCESTOR) || editor.closest('[data-message-author-role]')) continue;
    const form = editor.closest('form');
    if (!form || !inScope(form) || !visible(form)) continue;
    if (form.closest(EXCLUDED_COMPOSER_ANCESTOR) || form.closest('[data-message-author-role]')) continue;
    if (form.querySelector('[data-message-author-role]')) continue;
    let target = form;
    const surface = editor.closest(CHATGPT_COMPOSER_SURFACE_SEL);
    if (surface && surface !== editor && !surface.matches(EDITOR_NODE_SEL)
      && form.contains(surface) && inScope(surface) && visible(surface)
      && !surface.closest(EXCLUDED_COMPOSER_ANCESTOR)) {
      target = surface;
    }
    if (target !== editor && !target.matches(EDITOR_NODE_SEL)) candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

function findChatGptUsers(root, inScope, visible, composers) {
  const candidates = [];
  for (const msg of root.querySelectorAll('[data-message-author-role="user"]')) {
    if (!inScope(msg) || msg.closest(EXCLUDED_MESSAGE_ANCESTOR) || msg.closest('form')) continue;
    if (msg.parentElement?.closest('[data-message-author-role]')) continue;
    if (containsVisibleEditor(msg, visible)) continue;
    const bubble = Array.from(msg.querySelectorAll(CHATGPT_USER_BUBBLE_SEL))
      .find(el => inScope(el) && visible(el) && !el.closest(EXCLUDED_MESSAGE_ANCESTOR) && !el.matches(EDITOR_NODE_SEL));
    const target = bubble || (visible(msg) && !msg.matches(EDITOR_NODE_SEL) ? msg : null);
    if (!target || !hasVisibleContent(target)) continue;
    if (composers.some(c => c === target || c.contains(target) || target.contains(c))) continue;
    candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

function findChatGptAssistantTurns(root, inScope, visible, composers, users) {
  const groups = new Map();
  const labels = new Map();
  for (const msg of root.querySelectorAll('[data-message-author-role="assistant"]')) {
    if (!inScope(msg) || msg.closest(CHATGPT_EXCLUDED_ASSISTANT_ANCESTOR)) continue;
    if (msg.parentElement?.closest('[data-message-author-role]')) continue;
    if (containsVisibleEditor(msg, visible)) continue;

    const markdowns = Array.from(msg.querySelectorAll(CHATGPT_MARKDOWN_SEL)).filter(el =>
      inScope(el) && visible(el)
      && !el.matches(EDITOR_NODE_SEL)
      && !el.closest(CHATGPT_EXCLUDED_ASSISTANT_ANCESTOR)
      && !el.parentElement?.closest(CHATGPT_MARKDOWN_SEL)
      && hasVisibleContent(el)
    );
    let targets = dedupeTopLevel(markdowns);
    if (!targets.length && visible(msg) && !msg.matches(EDITOR_NODE_SEL)
      && !msg.querySelector('details, [data-testid*="thought"], [data-testid*="reasoning"], [data-testid="message-actions"], [data-testid*="feedback"]')
      && hasVisibleContent(msg)) {
      targets = [msg];
    }
    targets = targets.filter(target =>
      !composers.some(c => c === target || c.contains(target) || target.contains(c))
      && !users.some(u => u === target || u.contains(target) || target.contains(u))
    );
    if (!targets.length) continue;

    const turn = msg.closest(CHATGPT_TURN_SEL) || msg;
    if (!groups.has(turn)) groups.set(turn, []);
    groups.get(turn).push(...targets);
    const slug = msg.getAttribute('data-message-model-slug');
    if (slug) labels.set(turn, slug);
  }
  return { groups, labels };
}

function chatGptStatus(root, visible) {
  const check = el => inDocumentScope(root, el) && visible(el) && !el.closest(HIDDEN_SEL);
  const forms = Array.from(root.querySelectorAll('form')).filter(f => f.querySelector('#prompt-textarea') && check(f));
  const turns = Array.from(root.querySelectorAll(CHATGPT_TURN_SEL)).filter(check);
  const lastTurn = turns.at(-1);

  if (Array.from(root.querySelectorAll('[data-testid="error-message"], [data-testid="conversation-error"]')).some(check)) {
    return 'error';
  }
  if (forms.some(f => Array.from(f.querySelectorAll('[role="alert"]')).some(check))
    || Array.from(lastTurn?.querySelectorAll('[role="alert"]') || []).some(check)) {
    return 'error';
  }
  if (forms.some(f => Array.from(f.querySelectorAll('button:not(:disabled)')).some(btn =>
    check(btn) && (btn.getAttribute('data-testid') === 'stop-button'
      || /^(?:stop|stop generating|stop generation|stop streaming|停止|停止生成)$/i.test((btn.getAttribute('aria-label') || '').trim()))
  ))) {
    return 'thinking';
  }
  if (Array.from(root.querySelectorAll('[data-message-author-role="assistant"] .result-streaming, [data-message-author-role="assistant"][data-is-streaming="true"]')).some(check)) {
    return 'thinking';
  }
  return null;
}

const chatGptAdapter = {
  defaultPersona: 'chatgpt',
  editorSelector: '#prompt-textarea',
  attributes: [
    'data-theme', 'data-message-author-role', 'data-message-model-slug', 'data-testid',
    'data-turn', 'data-is-streaming', 'data-type', 'role', 'open', 'inert', 'disabled',
    'aria-busy', 'contenteditable',
  ],
  syncRoles({ root, recipe, inScope, isVisible: visible, user, composer, assistantTurn, substantial }) {
    const check = el => visible(el) && isVisible(el);
    const quiet = hasOpenDialog(root, inScope, check);
    const composers = findChatGptComposers(root, inScope, check);
    for (const node of composers) composer(node, quiet);

    const users = findChatGptUsers(root, inScope, check, composers);
    for (const node of users) user(node);

    const { groups, labels } = findChatGptAssistantTurns(root, inScope, check, composers, users);
    const newest = Array.from(groups.keys()).at(-1);
    for (const [turn, nodes] of groups) {
      const selected = filterAssistantNodes(dedupeTopLevel(nodes), recipe, substantial);
      if (selected.length) {
        assistantTurn(selected, {
          label: recipe.persona === 'auto' ? labels.get(turn) : undefined,
          live: turn === newest,
        });
      }
    }
  },
  personaSources(root) {
    const sources = [];
    const switcher = root.querySelector('[data-testid="model-switcher-dropdown-button"]');
    if (switcher && isVisible(switcher) && !switcher.closest('[data-message-author-role], form')) {
      sources.push(switcher.getAttribute('aria-label'), switcher.textContent);
    }
    const latest = Array.from(root.querySelectorAll('[data-message-author-role="assistant"][data-message-model-slug]')).at(-1);
    if (latest) sources.push(latest.getAttribute('data-message-model-slug'));
    return sources;
  },
  status: chatGptStatus,
  mode: readThemeMode,
  conversationKey,
  effectRoot(root) {
    const main = Array.from(root.querySelectorAll('main')).find(el => inDocumentScope(root, el) && isVisible(el));
    return main || root.ownerDocument?.body || null;
  },
};

function findGeminiComposers(root, inScope, visible) {
  const candidates = [];
  for (const rich of root.querySelectorAll('rich-textarea')) {
    if (!inScope(rich) || rich.closest(EXCLUDED_COMPOSER_ANCESTOR) || rich.closest('user-query, model-response')) continue;
    const editor = Array.from(rich.querySelectorAll('[contenteditable]:not([contenteditable="false"])'))
      .find(el => inScope(el) && visible(el));
    if (!editor) continue;

    let target = null;
    for (const sel of GEMINI_COMPOSER_WRAPPERS) {
      const candidate = rich.closest(sel);
      if (!candidate || candidate === editor || candidate.matches(EDITOR_NODE_SEL)) continue;
      if (candidate === root || candidate === root.ownerDocument?.body || candidate.tagName === 'MAIN') continue;
      if (!inScope(candidate) || !visible(candidate)) continue;
      if (candidate.closest(EXCLUDED_COMPOSER_ANCESTOR) || candidate.closest('user-query, model-response')) continue;
      if (candidate.querySelector('user-query, model-response')) continue;
      target = candidate;
      break;
    }
    if (!target) {
      const parent = rich.parentElement;
      if (parent && parent !== root && parent !== root.ownerDocument?.body && parent.tagName !== 'MAIN'
        && !parent.matches(EDITOR_NODE_SEL) && !parent.querySelector('user-query, model-response')
        && !parent.closest(EXCLUDED_COMPOSER_ANCESTOR) && inScope(parent) && visible(parent)) {
        target = parent;
      } else if (visible(rich) && !rich.matches(EDITOR_NODE_SEL)) {
        target = rich;
      }
    }
    if (target) candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

function findGeminiUsers(root, inScope, visible, composers) {
  const candidates = [];
  for (const query of root.querySelectorAll('user-query')) {
    if (!inScope(query) || query.closest(EXCLUDED_MESSAGE_ANCESTOR) || query.closest('model-response, rich-textarea')) continue;
    if (query.parentElement?.closest('user-query')) continue;
    if (containsVisibleEditor(query, visible)) continue;
    let target = null;
    for (const sel of ['.user-query-bubble-with-background', '.query-text', 'user-query-content']) {
      const el = Array.from(query.querySelectorAll(sel))
        .find(node => inScope(node) && visible(node) && !node.closest(EXCLUDED_MESSAGE_ANCESTOR) && !node.matches(EDITOR_NODE_SEL));
      if (el) {
        target = el;
        break;
      }
    }
    if (!target && visible(query) && !query.matches(EDITOR_NODE_SEL)) target = query;
    if (!target || !hasVisibleContent(target)) continue;
    if (composers.some(c => c === target || c.contains(target) || target.contains(c))) continue;
    candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

function findGeminiAssistantTurns(root, inScope, visible, composers, users) {
  const groups = new Map();
  for (const response of root.querySelectorAll('model-response')) {
    if (!inScope(response) || response.closest(GEMINI_EXCLUDED_ASSISTANT_ANCESTOR)) continue;
    if (response.parentElement?.closest('model-response')) continue;
    if (containsVisibleEditor(response, visible)) continue;

    const markdowns = Array.from(response.querySelectorAll(GEMINI_MARKDOWN_SEL)).filter(el =>
      inScope(el) && visible(el)
      && !el.matches(EDITOR_NODE_SEL)
      && !el.closest(GEMINI_EXCLUDED_ASSISTANT_ANCESTOR)
      && !el.parentElement?.closest(GEMINI_MARKDOWN_SEL)
      && hasVisibleContent(el)
    );
    let targets = dedupeTopLevel(markdowns);
    if (!targets.length) {
      const contents = Array.from(response.querySelectorAll('message-content')).filter(el =>
        inScope(el) && visible(el)
        && !el.matches(EDITOR_NODE_SEL)
        && !el.closest(GEMINI_EXCLUDED_ASSISTANT_ANCESTOR)
        && !el.parentElement?.closest('message-content')
        && hasVisibleContent(el)
      );
      targets = dedupeTopLevel(contents);
    }
    if (!targets.length && visible(response) && !response.matches(EDITOR_NODE_SEL)
      && !response.querySelector('model-thoughts, message-actions, response-actions, feedback-container, details')
      && hasVisibleContent(response)) {
      targets = [response];
    }
    targets = targets.filter(target =>
      !composers.some(c => c === target || c.contains(target) || target.contains(c))
      && !users.some(u => u === target || u.contains(target) || target.contains(u))
    );
    if (!targets.length) continue;

    groups.set(response, targets);
  }
  return groups;
}

function geminiStatus(root, visible) {
  const inScope = el => inDocumentScope(root, el);
  const check = el => inScope(el) && visible(el) && !el.closest(HIDDEN_SEL);
  const responses = Array.from(root.querySelectorAll('model-response'))
    .filter(el => inScope(el) && !el.closest(EXCLUDED_MESSAGE_ANCESTOR));
  const lastResponse = responses.at(-1);
  const composerRoots = new Set(findGeminiComposers(root, inScope, check));
  for (const rich of root.querySelectorAll('rich-textarea')) {
    const box = rich.closest('input-container, input-area-v2, .input-area-container, .text-input-field, form');
    if (box && check(box) && !box.closest(EXCLUDED_COMPOSER_ANCESTOR)) composerRoots.add(box);
  }
  const boxes = Array.from(composerRoots);

  if (Array.from(root.querySelectorAll('response-error, [data-test-id="error-message"], [data-testid="error-message"], .error-response')).some(check)) {
    return 'error';
  }
  if (boxes.some(box => Array.from(box.querySelectorAll('[role="alert"]')).some(check))
    || Array.from(lastResponse?.querySelectorAll('[role="alert"]') || []).some(check)) {
    return 'error';
  }
  if (boxes.some(box => Array.from(box.querySelectorAll('button:not(:disabled)')).some(btn =>
    check(btn) && (btn.classList.contains('stop-button')
      || btn.getAttribute('data-test-id') === 'stop-button'
      || btn.getAttribute('data-testid') === 'stop-button'
      || /^(?:stop|stop response|stop generating|stop generation|停止|停止回答|停止生成)$/i.test((btn.getAttribute('aria-label') || '').trim()))
  ))) {
    return 'thinking';
  }
  if (lastResponse && (
    (lastResponse.getAttribute('aria-busy') === 'true' && inScope(lastResponse) && isElementShown(lastResponse))
    || Array.from(lastResponse.querySelectorAll('.response-streaming, [data-streaming="true"], [role="progressbar"], mat-progress-bar, bard-avatar[data-loading="true"]')).some(check)
  )) {
    return 'thinking';
  }
  return null;
}

const geminiAdapter = {
  defaultPersona: 'gemini',
  editorSelector: 'rich-textarea [contenteditable="true"], rich-textarea [contenteditable=""], rich-textarea .ql-editor',
  attributes: [
    'data-theme', 'data-test-id', 'data-testid', 'data-streaming', 'data-loading',
    'role', 'open', 'inert', 'disabled', 'aria-busy', 'contenteditable',
  ],
  syncRoles({ root, recipe, inScope, isVisible: visible, user, composer, assistantTurn, substantial }) {
    const check = el => visible(el) && isVisible(el);
    const quiet = hasOpenDialog(root, inScope, check);
    const composers = findGeminiComposers(root, inScope, check);
    for (const node of composers) composer(node, quiet);

    const users = findGeminiUsers(root, inScope, check, composers);
    for (const node of users) user(node);

    const groups = findGeminiAssistantTurns(root, inScope, check, composers, users);
    const newest = Array.from(groups.keys()).at(-1);
    for (const [turn, nodes] of groups) {
      const selected = filterAssistantNodes(dedupeTopLevel(nodes), recipe, substantial);
      if (selected.length) assistantTurn(selected, { live: turn === newest });
    }
  },
  personaSources(root) {
    const picker = root.querySelector('[data-test-id="bard-mode-menu-button"], bard-mode-switcher button, [data-testid="model-switcher"]');
    if (picker && isVisible(picker) && !picker.closest('user-query, model-response, rich-textarea')) {
      return [picker.getAttribute('aria-label'), picker.textContent];
    }
    return [];
  },
  status: geminiStatus,
  mode: readThemeMode,
  conversationKey,
  effectRoot(root) {
    const main = Array.from(root.querySelectorAll('chat-window, main'))
      .find(el => inDocumentScope(root, el) && isVisible(el));
    return main || root.ownerDocument?.body || null;
  },
};

function readPickerPersona(root, selector, excludedClosest) {
  const picker = root.querySelector(selector);
  if (picker && isVisible(picker) && !picker.closest(excludedClosest)) {
    return [picker.getAttribute('aria-label'), picker.textContent];
  }
  return [];
}

function createSiteSyncRoles({ findComposers, findUsers, findAssistants, assistantFirst = false }) {
  return function syncRoles({ root, recipe, inScope, isVisible: visible, user, composer, assistantTurn, substantial }) {
    const check = el => visible(el) && isVisible(el);
    const quiet = hasOpenDialog(root, inScope, check);
    const composers = findComposers(root, inScope, check);
    for (const node of composers) composer(node, quiet);

    let users;
    let groups;
    if (assistantFirst) {
      groups = findAssistants(root, inScope, check, composers);
      users = findUsers(root, inScope, check, composers, groups);
    } else {
      users = findUsers(root, inScope, check, composers);
      groups = findAssistants(root, inScope, check, composers, users);
    }
    for (const node of users) user(node);

    const newest = Array.from(groups.keys()).at(-1);
    for (const [turn, nodes] of groups) {
      const selected = filterAssistantNodes(dedupeTopLevel(nodes), recipe, substantial);
      if (selected.length) assistantTurn(selected, { live: turn === newest });
    }
  };
}

function detectSiteStatus(root, visible, {
  findComposers, lastTurn, errorSel, stopBtnSel, stopTestIds, isStreaming,
}) {
  const inScope = el => inDocumentScope(root, el);
  const check = el => inScope(el) && visible(el) && !el.closest(HIDDEN_SEL);
  const composers = findComposers(root, inScope, check);
  const turn = lastTurn(root, inScope, check, composers);

  if (Array.from(root.querySelectorAll(errorSel)).some(check)) return 'error';
  if (composers.some(c => Array.from(c.querySelectorAll('[role="alert"]')).some(check))
    || Array.from(turn?.querySelectorAll('[role="alert"]') || []).some(check)) {
    return 'error';
  }
  if (composers.some(c => Array.from(c.querySelectorAll(stopBtnSel)).some(btn =>
    check(btn) && (stopTestIds.includes(btn.getAttribute('data-testid'))
      || STOP_LABEL_RE.test((btn.getAttribute('aria-label') || '').trim()))
  ))) {
    return 'thinking';
  }
  return isStreaming(root, inScope, check, turn) ? 'thinking' : null;
}

function findClaudeComposers(root, inScope, visible) {
  const candidates = [];
  for (const editor of root.querySelectorAll(CLAUDE_EDITOR_SEL)) {
    if (!inScope(editor) || !visible(editor)) continue;
    if (editor.closest(EXCLUDED_COMPOSER_ANCESTOR) || editor.closest(CLAUDE_MSG_SEL)) continue;
    if (editor.closest('[data-message-author-role], [data-type="unified-composer"]')) continue;
    for (const sel of CLAUDE_COMPOSER_WRAPPERS) {
      const candidate = editor.closest(sel);
      if (isSafeWrapper(candidate, editor, root, inScope, visible, EXCLUDED_COMPOSER_ANCESTOR, CLAUDE_MSG_SEL)) {
        candidates.push(candidate);
        break;
      }
    }
  }
  return dedupeTopLevel(candidates);
}

function findClaudeUsers(root, inScope, visible, composers) {
  const candidates = [];
  for (const msg of root.querySelectorAll('div[data-testid="user-message"]')) {
    if (!inScope(msg) || !visible(msg) || msg.matches(EDITOR_NODE_SEL)) continue;
    if (msg.closest(EXCLUDED_MESSAGE_ANCESTOR) || msg.closest('form, fieldset')) continue;
    if (msg.parentElement?.closest('div[data-testid="user-message"]')) continue;
    if (containsVisibleEditor(msg, visible) || !hasVisibleContent(msg) || overlapsAny(msg, composers)) continue;
    candidates.push(msg);
  }
  return dedupeTopLevel(candidates);
}

function findClaudeAssistantTurns(root, inScope, visible, composers, users) {
  const groups = new Map();
  const isCleanBox = el => visible(el) && !el.matches(EDITOR_NODE_SEL)
    && !el.querySelector('details, [data-testid*="thought"], [data-testid*="thinking"], [data-testid*="reasoning"], [data-testid*="action-bar"], [data-testid="message-actions"], [data-testid*="feedback"]')
    && hasVisibleContent(el);

  for (const turnRoot of root.querySelectorAll(CLAUDE_ASSISTANT_ROOT_SEL)) {
    if (!inScope(turnRoot) || turnRoot.closest(CLAUDE_EXCLUDED_ASSISTANT_ANCESTOR)) continue;
    if (turnRoot.parentElement?.closest(CLAUDE_ASSISTANT_ROOT_SEL) || containsVisibleEditor(turnRoot, visible)) continue;

    let targets = findTopLevelTargets(turnRoot, CLAUDE_ASSISTANT_BODY_SEL, inScope, visible, CLAUDE_EXCLUDED_ASSISTANT_ANCESTOR);
    if (!targets.length && turnRoot.matches(CLAUDE_ASSISTANT_BODY_SEL) && visible(turnRoot)
      && !turnRoot.matches(EDITOR_NODE_SEL) && hasVisibleContent(turnRoot)) {
      targets = [turnRoot];
    }
    if (!targets.length && turnRoot.matches('[data-testid="assistant-message"]') && isCleanBox(turnRoot)) {
      targets = [turnRoot];
    }
    if (!targets.length) {
      targets = findTopLevelTargets(turnRoot, '[data-testid="assistant-message"]', inScope, visible, CLAUDE_EXCLUDED_ASSISTANT_ANCESTOR)
        .filter(isCleanBox);
    }
    targets = targets.filter(target => !overlapsAny(target, composers) && !overlapsAny(target, users));
    if (targets.length) groups.set(turnRoot, targets);
  }

  for (const body of root.querySelectorAll(CLAUDE_ASSISTANT_BODY_SEL)) {
    if (body.closest(CLAUDE_ASSISTANT_ROOT_SEL) || !inScope(body) || !visible(body) || body.matches(EDITOR_NODE_SEL)) continue;
    if (body.closest(CLAUDE_EXCLUDED_ASSISTANT_ANCESTOR) || body.parentElement?.closest(CLAUDE_ASSISTANT_BODY_SEL)) continue;
    if (containsVisibleEditor(body, visible) || !hasVisibleContent(body)) continue;
    if (overlapsAny(body, composers) || overlapsAny(body, users)) continue;
    const turn = body.closest('[data-test-render-count]') || body;
    if (!groups.has(turn)) groups.set(turn, []);
    groups.get(turn).push(body);
  }
  return groups;
}

const claudeAdapter = {
  defaultPersona: 'claude',
  editorSelector: '.ProseMirror[contenteditable="true"], .ProseMirror[contenteditable=""], [data-testid="chat-input"][contenteditable="true"], [data-testid="chat-input"][contenteditable=""]',
  attributes: [
    'data-theme', 'data-mode', 'data-testid', 'data-is-streaming', 'role',
    'open', 'inert', 'disabled', 'aria-busy', 'contenteditable',
  ],
  syncRoles: createSiteSyncRoles({
    findComposers: findClaudeComposers,
    findUsers: findClaudeUsers,
    findAssistants: findClaudeAssistantTurns,
  }),
  personaSources: root => readPickerPersona(
    root,
    '[data-testid="model-selector-dropdown"], [data-testid="model-switcher"]',
    `${CLAUDE_MSG_SEL}, form, fieldset`,
  ),
  status: (root, visible) => detectSiteStatus(root, visible, {
    findComposers: findClaudeComposers,
    lastTurn: (r, inScope) => Array.from(r.querySelectorAll(CLAUDE_ASSISTANT_ROOT_SEL))
      .filter(el => inScope(el) && !el.closest(CLAUDE_EXCLUDED_ASSISTANT_ANCESTOR)).at(-1),
    errorSel: '[data-testid="error-message"], [data-testid="chat-error"], [data-testid*="error-banner"]',
    stopBtnSel: 'button:not(:disabled)',
    stopTestIds: ['stop-button', 'stop-response-button'],
    isStreaming: (r, inScope) => Array.from(r.querySelectorAll('[data-is-streaming="true"]'))
      .some(el => inScope(el) && isElementShown(el) && !el.closest(CLAUDE_EXCLUDED_ASSISTANT_ANCESTOR)),
  }),
  mode: readThemeMode,
  conversationKey,
  effectRoot: root => defaultEffectRoot(root, 'main'),
};

function findDeepSeekComposers(root, inScope, visible) {
  const candidates = [];
  for (const editor of root.querySelectorAll(DEEPSEEK_EDITOR_SEL)) {
    if (!inScope(editor) || !visible(editor)) continue;
    if (editor.closest(EXCLUDED_COMPOSER_ANCESTOR) || editor.closest(DEEPSEEK_MSG_SEL)) continue;
    let target = null;
    for (const sel of DEEPSEEK_COMPOSER_WRAPPERS) {
      const candidate = editor.closest(sel);
      if (isSafeWrapper(candidate, editor, root, inScope, visible, EXCLUDED_COMPOSER_ANCESTOR, DEEPSEEK_MSG_SEL)) {
        target = candidate;
        break;
      }
    }
    if (!target) {
      let fallback = null;
      for (let depth = 0, cur = editor.parentElement; depth < 3 && cur; depth++, cur = cur.parentElement) {
        if (!isSafeWrapper(cur, editor, root, inScope, visible, EXCLUDED_COMPOSER_ANCESTOR, DEEPSEEK_MSG_SEL)) break;
        if (!fallback && editor.id === 'chat-input') fallback = cur;
        if (cur.querySelector('button, [role="button"]')) {
          target = cur;
          break;
        }
      }
      target = target || fallback;
    }
    if (target) candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

function findDeepSeekAssistantTurns(root, inScope, visible, composers) {
  const groups = new Map();
  const rootSel = `.ds-message, ${DEEPSEEK_ASSISTANT_MARKER_SEL}`;
  for (const msg of root.querySelectorAll(rootSel)) {
    if (!inScope(msg) || msg.closest(DEEPSEEK_EXCLUDED_ASSISTANT_ANCESTOR)) continue;
    if (msg.parentElement?.closest(rootSel) || containsVisibleEditor(msg, visible)) continue;

    let targets = findTopLevelTargets(msg, '.ds-markdown', inScope, visible, DEEPSEEK_EXCLUDED_ASSISTANT_ANCESTOR);
    if (!targets.length && msg.matches(DEEPSEEK_ASSISTANT_MARKER_SEL) && visible(msg)
      && !msg.matches(EDITOR_NODE_SEL)
      && !msg.querySelector('.ds-think-content, .ds-reasoning, details, .ds-message-actions, .ds-message-footer, .ds-feedback, [data-testid*="feedback"], [data-testid*="thought"], [data-testid*="reasoning"]')
      && hasVisibleContent(msg)) {
      targets = [msg];
    }
    targets = targets.filter(target => !overlapsAny(target, composers));
    if (targets.length) groups.set(msg, targets);
  }
  return groups;
}

function findDeepSeekUsers(root, inScope, visible, composers, assistantGroups) {
  const candidates = [];
  const hasChatContext = composers.length > 0 || assistantGroups.size > 0;
  const userSel = `${DEEPSEEK_USER_MARKER_SEL}, .ds-message`;
  const assistantNodes = Array.from(assistantGroups.values()).flat();

  for (const msg of root.querySelectorAll(userSel)) {
    const explicitUser = msg.matches(DEEPSEEK_USER_MARKER_SEL);
    if (!explicitUser && !hasChatContext) continue;
    if (!inScope(msg) || msg.closest(EXCLUDED_MESSAGE_ANCESTOR) || msg.closest('form')) continue;
    if (msg.closest(DEEPSEEK_ASSISTANT_MARKER_SEL) || msg.parentElement?.closest(userSel)) continue;
    if (containsVisibleEditor(msg, visible)) continue;
    if (!explicitUser && (
      assistantGroups.has(msg)
      || msg.querySelector(DEEPSEEK_ASSISTANT_MARKER_SEL)
      || msg.querySelector(DEEPSEEK_NON_USER_DESCENDANT_SEL)
      || msg.getAttribute('aria-busy') === 'true'
      || msg.getAttribute('data-is-streaming') === 'true'
      || msg.getAttribute('data-streaming') === 'true'
    )) continue;

    const content = Array.from(msg.querySelectorAll('.ds-message-content'))
      .find(el => inScope(el) && visible(el) && !el.closest(EXCLUDED_MESSAGE_ANCESTOR) && !el.matches(EDITOR_NODE_SEL));
    const target = content || (visible(msg) && !msg.matches(EDITOR_NODE_SEL) ? msg : null);
    if (!target || !hasVisibleContent(target)) continue;
    if (overlapsAny(target, composers) || overlapsAny(target, assistantNodes)) continue;
    candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

const deepSeekAdapter = {
  defaultPersona: 'deepseek',
  editorSelector: DEEPSEEK_EDITOR_SEL,
  attributes: [
    'data-theme', 'data-mode', 'data-ds-dark-theme', 'data-role', 'data-message-role', 'data-author',
    'data-testid', 'data-streaming', 'data-is-streaming', 'role', 'open', 'inert',
    'disabled', 'aria-disabled', 'aria-busy', 'contenteditable',
  ],
  syncRoles: createSiteSyncRoles({
    findComposers: findDeepSeekComposers,
    findUsers: findDeepSeekUsers,
    findAssistants: findDeepSeekAssistantTurns,
    assistantFirst: true,
  }),
  personaSources: root => readPickerPersona(
    root,
    '[data-testid="model-switcher"], [data-testid="model-selector"]',
    `${DEEPSEEK_MSG_SEL}, form`,
  ),
  status: (root, visible) => detectSiteStatus(root, visible, {
    findComposers: findDeepSeekComposers,
    lastTurn: (r, inScope) => Array.from(r.querySelectorAll(`.ds-message, ${DEEPSEEK_ASSISTANT_MARKER_SEL}`))
      .filter(el => inScope(el) && !el.closest(DEEPSEEK_EXCLUDED_ASSISTANT_ANCESTOR) && (
        el.matches(DEEPSEEK_ASSISTANT_MARKER_SEL)
        || el.getAttribute('aria-busy') === 'true'
        || el.getAttribute('data-is-streaming') === 'true'
        || el.getAttribute('data-streaming') === 'true'
        || Boolean(el.querySelector('.ds-markdown, .ds-think-content, .ds-reasoning, [role="progressbar"], [data-streaming="true"], [data-is-streaming="true"]'))
      )).at(-1),
    errorSel: '[data-testid="error-message"], [data-testid="chat-error"], .ds-error-message, .ds-chat-error',
    stopBtnSel: 'button:not(:disabled), [role="button"]:not([aria-disabled="true"])',
    stopTestIds: ['stop-button'],
    isStreaming: (r, inScope, check, turn) => Boolean(turn && (
      ((turn.getAttribute('aria-busy') === 'true' || turn.getAttribute('data-is-streaming') === 'true'
        || turn.getAttribute('data-streaming') === 'true') && inScope(turn) && isElementShown(turn))
      || Array.from(turn.querySelectorAll('.ds-markdown--streaming, [data-streaming="true"], [data-is-streaming="true"], [role="progressbar"]')).some(check)
    )),
  }),
  mode: readThemeMode,
  conversationKey,
  effectRoot: root => defaultEffectRoot(root, 'main'),
};

function findPerplexityComposers(root, inScope, visible) {
  const candidates = [];
  for (const editor of root.querySelectorAll(PERPLEXITY_EDITOR_SEL)) {
    if (!inScope(editor) || !visible(editor)) continue;
    if (!editor.matches('textarea, [contenteditable]:not([contenteditable="false"])')) continue;
    if (editor.closest(EXCLUDED_COMPOSER_ANCESTOR) || editor.closest(PERPLEXITY_MSG_SEL)) continue;
    let target = null;
    for (const sel of PERPLEXITY_COMPOSER_WRAPPERS) {
      const candidate = editor.closest(sel);
      if (isSafeWrapper(candidate, editor, root, inScope, visible, EXCLUDED_COMPOSER_ANCESTOR, PERPLEXITY_MSG_SEL)) {
        target = candidate;
        break;
      }
    }
    if (!target && editor.matches('#ask-input, [data-testid="ask-input"], [data-testid="follow-up-input"]')) {
      for (let depth = 0, cur = editor.parentElement; depth < 3 && cur; depth++, cur = cur.parentElement) {
        if (!isSafeWrapper(cur, editor, root, inScope, visible, EXCLUDED_COMPOSER_ANCESTOR, PERPLEXITY_MSG_SEL)) break;
        if (cur.querySelector('button, [role="button"]')) {
          target = cur;
          break;
        }
      }
    }
    if (target) candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

function findPerplexityUsers(root, inScope, visible, composers) {
  const candidates = [];
  for (const msg of root.querySelectorAll(PERPLEXITY_USER_SEL)) {
    if (!inScope(msg) || msg.closest(PERPLEXITY_EXCLUDED_USER_ANCESTOR) || msg.closest(PERPLEXITY_ANSWER_ROOT_SEL)) continue;
    if (msg.parentElement?.closest(PERPLEXITY_USER_SEL)) continue;
    if (containsVisibleEditor(msg, visible)) continue;
    const inner = Array.from(msg.querySelectorAll('[data-testid="query-text"], .query-text'))
      .find(el => inScope(el) && visible(el) && !el.closest(PERPLEXITY_EXCLUDED_USER_ANCESTOR) && !el.matches(EDITOR_NODE_SEL));
    const target = inner || (visible(msg) && !msg.matches(EDITOR_NODE_SEL) ? msg : null);
    if (!target || !hasVisibleContent(target)) continue;
    if (overlapsAny(target, composers)) continue;
    candidates.push(target);
  }
  return dedupeTopLevel(candidates);
}

function findPerplexityAssistantTurns(root, inScope, visible, composers, users) {
  const groups = new Map();
  const labels = new Map();
  const cleanDisallowSel = [
    'details', '[data-testid*="source"]', '[data-testid*="citation"]', '.pplx-sources',
    '[data-testid*="related"]', '.pplx-related', '[data-testid*="thought"]', '[data-testid*="thinking"]',
    '[data-testid*="reasoning"]', '[data-testid*="search-steps"]', '[data-testid*="pro-search"]',
    '[data-testid*="action"]', '[data-testid*="feedback"]', '[data-testid="answer-footer"]',
  ].join(', ');

  for (const turnRoot of root.querySelectorAll(PERPLEXITY_ANSWER_ROOT_SEL)) {
    if (!inScope(turnRoot) || turnRoot.closest(PERPLEXITY_EXCLUDED_ASSISTANT_ANCESTOR)) continue;
    if (turnRoot.parentElement?.closest(PERPLEXITY_ANSWER_ROOT_SEL) || containsVisibleEditor(turnRoot, visible)) continue;

    let targets = findTopLevelTargets(turnRoot, PERPLEXITY_PROSE_SEL, inScope, visible, PERPLEXITY_EXCLUDED_ASSISTANT_ANCESTOR);
    if (!targets.length && visible(turnRoot) && !turnRoot.matches(EDITOR_NODE_SEL)
      && (turnRoot.matches(PERPLEXITY_PROSE_SEL) || !turnRoot.querySelector(cleanDisallowSel))
      && hasVisibleContent(turnRoot)) {
      targets = [turnRoot];
    }
    targets = targets.filter(target => !overlapsAny(target, composers) && !overlapsAny(target, users));
    if (!targets.length) continue;

    const turn = turnRoot.closest('[data-testid^="thread-turn"], article') || turnRoot;
    if (!groups.has(turn)) groups.set(turn, []);
    groups.get(turn).push(...targets);
    const model = turnRoot.getAttribute('data-model');
    if (model) labels.set(turn, model);
  }
  return { groups, labels };
}

const perplexityAdapter = {
  defaultPersona: 'gemini',
  editorSelector: PERPLEXITY_EDITOR_SEL,
  attributes: [
    'data-theme', 'data-mode', 'data-color-scheme', 'data-testid', 'data-message-role', 'data-model',
    'data-streaming', 'data-is-streaming', 'data-lexical-editor', 'role', 'open', 'inert',
    'disabled', 'aria-disabled', 'aria-busy', 'contenteditable',
  ],
  syncRoles({ root, recipe, inScope, isVisible: visible, user, composer, assistantTurn, substantial }) {
    const check = el => visible(el) && isVisible(el);
    const quiet = hasOpenDialog(root, inScope, check);
    const composers = findPerplexityComposers(root, inScope, check);
    for (const node of composers) composer(node, quiet);

    const users = findPerplexityUsers(root, inScope, check, composers);
    for (const node of users) user(node);

    const { groups, labels } = findPerplexityAssistantTurns(root, inScope, check, composers, users);
    const newest = Array.from(groups.keys()).at(-1);
    for (const [turn, nodes] of groups) {
      const selected = filterAssistantNodes(dedupeTopLevel(nodes), recipe, substantial);
      if (selected.length) {
        assistantTurn(selected, {
          label: recipe.persona === 'auto' ? labels.get(turn) : undefined,
          live: turn === newest,
        });
      }
    }
  },
  personaSources(root) {
    const sources = readPickerPersona(
      root,
      '[data-testid="model-switcher"], [data-testid="model-selector"], [data-testid="ai-model-button"]',
      `${PERPLEXITY_MSG_SEL}, form`,
    );
    const latest = Array.from(root.querySelectorAll(`${PERPLEXITY_ANSWER_ROOT_SEL}[data-model]`))
      .filter(el => inDocumentScope(root, el) && !el.closest(PERPLEXITY_EXCLUDED_ASSISTANT_ANCESTOR))
      .at(-1);
    if (latest) sources.push(latest.getAttribute('data-model'));
    return sources;
  },
  status: (root, visible) => detectSiteStatus(root, visible, {
    findComposers: findPerplexityComposers,
    lastTurn: (r, inScope) => Array.from(r.querySelectorAll(PERPLEXITY_ANSWER_ROOT_SEL))
      .filter(el => inScope(el) && !el.closest(PERPLEXITY_EXCLUDED_ASSISTANT_ANCESTOR)).at(-1),
    errorSel: '[data-testid="error-message"], [data-testid="answer-error"], [data-testid="thread-error"], .pplx-error',
    stopBtnSel: 'button:not(:disabled), [role="button"]:not([aria-disabled="true"])',
    stopTestIds: ['stop-button', 'stop-generating-button', 'stop-response-button'],
    isStreaming: (r, inScope, check, turn) => Boolean(turn && (
      ((turn.getAttribute('aria-busy') === 'true' || turn.getAttribute('data-is-streaming') === 'true'
        || turn.getAttribute('data-streaming') === 'true') && inScope(turn) && isElementShown(turn))
      || Array.from(turn.querySelectorAll('[data-streaming="true"], [data-is-streaming="true"], [role="progressbar"], [data-testid="answer-streaming"]')).some(check)
    )),
  }),
  mode: readThemeMode,
  conversationKey,
  effectRoot: root => defaultEffectRoot(root, 'main'),
};

const ADAPTERS = Object.freeze({
  chatgpt: chatGptAdapter,
  gemini: geminiAdapter,
  claude: claudeAdapter,
  deepseek: deepSeekAdapter,
  perplexity: perplexityAdapter,
});

export function canAttach(doc = typeof document !== 'undefined' ? document : null) {
  const host = resolveHost(doc);
  if (!host) return false;
  const root = doc.documentElement;
  const inScope = node => inDocumentScope(root, node);
  if (host === 'chatgpt') {
    const composers = findChatGptComposers(root, inScope, isVisible);
    if (composers.length > 0) return true;
    const users = findChatGptUsers(root, inScope, isVisible, composers);
    if (users.length > 0) return true;
    const { groups } = findChatGptAssistantTurns(root, inScope, isVisible, composers, users);
    return groups.size > 0;
  }
  if (host === 'gemini') {
    const composers = findGeminiComposers(root, inScope, isVisible);
    if (composers.length > 0) return true;
    const users = findGeminiUsers(root, inScope, isVisible, composers);
    if (users.length > 0) return true;
    const groups = findGeminiAssistantTurns(root, inScope, isVisible, composers, users);
    return groups.size > 0;
  }
  if (host === 'claude') {
    const composers = findClaudeComposers(root, inScope, isVisible);
    if (composers.length > 0) return true;
    const users = findClaudeUsers(root, inScope, isVisible, composers);
    if (users.length > 0) return true;
    return findClaudeAssistantTurns(root, inScope, isVisible, composers, users).size > 0;
  }
  if (host === 'deepseek') {
    const composers = findDeepSeekComposers(root, inScope, isVisible);
    if (composers.length > 0) return true;
    const groups = findDeepSeekAssistantTurns(root, inScope, isVisible, composers);
    if (groups.size > 0) return true;
    return findDeepSeekUsers(root, inScope, isVisible, composers, groups).length > 0;
  }
  if (host === 'perplexity') {
    const composers = findPerplexityComposers(root, inScope, isVisible);
    if (composers.length > 0) return true;
    const users = findPerplexityUsers(root, inScope, isVisible, composers);
    if (users.length > 0) return true;
    return findPerplexityAssistantTurns(root, inScope, isVisible, composers, users).groups.size > 0;
  }
  return false;
}

export function attachRuntime(config = {}, host) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
  const site = resolveHost(document);
  if (!site || !canAttach(document)) return undefined;
  const opts = config && typeof config === 'object' ? config : {};
  const adapter = ADAPTERS[site];
  return adapter ? attachHostRuntime({ ...opts, target: 'generic' }, host, adapter) : undefined;
}

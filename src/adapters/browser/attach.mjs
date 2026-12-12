import { attachHostRuntime } from '../attach-host.mjs';
import { isManagedNode } from '../../core/slots.mjs';

const ALLOWED_ORIGINS = Object.freeze({
  'https://chatgpt.com': 'chatgpt',
  'https://gemini.google.com': 'gemini',
});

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
  const attr = root.getAttribute('data-theme') || body?.getAttribute('data-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  if (root.classList.contains('dark') || root.classList.contains('dark-theme')
    || body?.classList.contains('dark') || body?.classList.contains('dark-theme')) return 'dark';
  if (root.classList.contains('light') || root.classList.contains('light-theme')
    || body?.classList.contains('light') || body?.classList.contains('light-theme')) return 'light';
  const scheme = root.style?.colorScheme || body?.style?.colorScheme;
  if (scheme === 'dark' || scheme === 'light') return scheme;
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
  return false;
}

export function attachRuntime(config = {}, host) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
  const site = resolveHost(document);
  if (!site || !canAttach(document)) return undefined;
  const opts = config && typeof config === 'object' ? config : {};
  const adapter = site === 'chatgpt' ? chatGptAdapter : geminiAdapter;
  return attachHostRuntime({ ...opts, target: 'generic' }, host, adapter);
}

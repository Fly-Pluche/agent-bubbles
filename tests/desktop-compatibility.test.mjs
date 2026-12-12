import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { HOSTS } from '../src/adapters/hosts.mjs';
import { injectIntoHost } from '../src/adapters/cdp.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const NEW_THEME_IDS = ['starship', 'whale-fall', 'tokyo-rain', 'kyoto-autumn', 'firefly-forest', 'liquid-glass'];
const RECIPES = NEW_THEME_IDS.map(id => ({
  id,
  recipe: normalizeRecipe(
    JSON.parse(readFileSync(new URL('../examples/recipes/' + id + '.json', import.meta.url), 'utf8')),
    { strict: true },
  ),
}));
const RECIPES_BY_ID = Object.fromEntries(RECIPES.map(entry => [entry.id, entry.recipe]));

const ADAPTER_SPECS = {
  antigravity: {
    fixture: 'desktop-antigravity.html',
    composerSelector: '[id="antigravity.agentSidePanelInputBox"]',
    effectRootSelector: '[data-testid="conversation-view"]',
    expectedPersona: 'gemini',
    expectedTurnPersona: 'claude',
    hostThemeAttr: { node: 'html', attr: 'data-ag-theme-mode', value: 'dark' },
    hostVar: '--background',
    excludedSelectors: ['#excluded-1', '#ag-live-metrics-pill'],
  },
  codex: {
    fixture: 'desktop-codex.html',
    composerSelector: '[data-codex-composer-root]',
    effectRootSelector: '[data-request-input-activity-root]',
    expectedPersona: 'chatgpt',
    expectedTurnPersona: null,
    hostThemeAttr: { node: 'html', attr: 'data-theme', value: 'dark' },
    hostVar: '--user-chat-width',
    excludedSelectors: ['#excluded-1', '#excluded-2'],
  },
  dsh: {
    fixture: 'desktop-dsh.html',
    composerSelector: '[data-composer-card]',
    effectRootSelector: '[data-conversation-scroll]',
    expectedPersona: 'deepseek',
    expectedTurnPersona: null,
    hostThemeAttr: { node: 'body', attr: 'data-ds-dark-theme', value: 'dark' },
    hostVar: '--dsh-composer-card-max-width',
    excludedSelectors: ['#excluded-1', '#excluded-2'],
  },
};

function startFixtureServer(t) {
  const htmlByTarget = Object.fromEntries(
    Object.entries(ADAPTER_SPECS).map(([target, spec]) => [
      target,
      readFileSync(new URL('./fixtures/' + spec.fixture, import.meta.url), 'utf8'),
    ]),
  );
  const server = createServer((req, res) => {
    const target = req.url?.replace(/^\//, '').split('?')[0];
    if (target === 'favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    if (Object.hasOwn(htmlByTarget, target)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(htmlByTarget[target]);
      return;
    }
    res.writeHead(404).end('Not found');
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      t.after(() => new Promise(done => {
        server.close(done);
        server.closeAllConnections();
      }));
      resolve('http://127.0.0.1:' + server.address().port);
    });
  });
}

// Executed inside each isolated headless Chromium fixture document.
async function runBrowserCompatibilityMatrix(target, spec, recipes, initialPayload, swapPayloads) {
  const check = (ok, message) => { if (!ok) throw new Error('[' + target + '] ' + message); };
  const q = selector => document.querySelector(selector);
  const qa = selector => Array.from(document.querySelectorAll(selector));
  const wait = async (predicate, message) => {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await new Promise(done => setTimeout(done, 25));
    }
    throw new Error('[' + target + '] Timed out: ' + message);
  };
  const directSlots = (host, name) =>
    Array.from(host.children).filter(child => child.getAttribute('data-ab-managed') === 'true'
      && child.getAttribute('data-ab-slot') === name);

  function hostText(node) {
    let text = '';
    const walk = current => {
      for (const child of current.childNodes) {
        if (child.nodeType === 1 && child.getAttribute('data-ab-managed') === 'true') continue;
        if (child.nodeType === 3) text += child.nodeValue || '';
        else if (child.nodeType === 1) walk(child);
      }
    };
    walk(node);
    return text;
  }

  function assertNoDuplicateSlots() {
    for (const host of new Set([...qa('[data-ab-role]'), effectRoot])) {
      const seen = new Set();
      for (const child of host.children) {
        if (child.getAttribute('data-ab-managed') !== 'true') continue;
        const slot = child.getAttribute('data-ab-slot');
        check(slot && !seen.has(slot), 'Duplicate managed slot "' + slot + '" on #' + (host.id || host.tagName));
        seen.add(slot);
      }
    }
  }

  function applyBundle(payload) {
    let style = document.getElementById('agent-bubbles-style');
    if (!style) {
      style = document.createElement('style');
      style.id = 'agent-bubbles-style';
      document.head.append(style);
    }
    style.textContent = payload.css;
    (0, eval)(payload.js);
  }

  function detachBundle() {
    window.__AGENT_BUBBLES__?.destroy?.();
    document.getElementById('agent-bubbles-style')?.remove();
  }

  const root = document.documentElement;
  const effectRoot = q(spec.effectRootSelector);
  const user = q('#user-1');
  const step = q('#assistant-step-1');
  const finalReply = q('#assistant-final-1');
  const excludedNodes = spec.excludedSelectors.map(sel => q(sel));
  const themeHolder = spec.hostThemeAttr.node === 'html' ? root : document.body;

  check(effectRoot && user && step && finalReply && excludedNodes.every(Boolean), 'Missing fixture nodes');
  if (target === 'dsh') {
    // DSH Desktop 0.15.0 omits the legacy _markdown_rve47_5 class; ensure this fixture tests .hWmORq_body > [data-text-interaction-source] only.
    check(qa('._markdown_rve47_5').length === 0, 'DSH 0.15 fixture must not use legacy _markdown_rve47_5 class');
    check(step.matches('.hWmORq_body > [data-text-interaction-source]') && finalReply.matches('.hWmORq_body > [data-text-interaction-source]'),
      'Original DSH replies must match .hWmORq_body > [data-text-interaction-source]');
  }

  const baseline = {
    userText: hostText(user),
    stepText: hostText(step),
    finalText: hostText(finalReply),
    excludedTexts: excludedNodes.map(hostText),
    editorText: q('#editor').textContent,
    rootFont: getComputedStyle(root).getPropertyValue('--host-font').trim(),
    rootInk: getComputedStyle(root).getPropertyValue('--host-ink').trim(),
    hostVar: getComputedStyle(root).getPropertyValue(spec.hostVar).trim(),
    rootShell: root.getAttribute('data-host-shell'),
    bodyPreserve: document.body.getAttribute('data-host-body'),
    effectRootPosition: effectRoot.style.position,
    nodes: [
      ['#user-1', user],
      ['#assistant-step-1', step],
      ['#assistant-final-1', finalReply],
    ].map(([id, el]) => ({
      id,
      marker: el.getAttribute('data-host-marker'),
      letterSpacing: el.style.letterSpacing,
      hostLocal: el.style.getPropertyValue('--host-local').trim(),
      className: el.className,
    })),
  };

  function assertHostValuesPreserved(expectedEditorText) {
    const composer = q(spec.composerSelector);
    const editor = q('#editor');
    check(hostText(user) === baseline.userText, 'User message text was altered');
    check(hostText(step) === baseline.stepText, 'Intermediate assistant text was altered');
    check(hostText(finalReply) === baseline.finalText, 'Final assistant text was altered');
    excludedNodes.forEach((node, index) => {
      check(hostText(node) === baseline.excludedTexts[index], 'Excluded node text was altered');
      check(!node.hasAttribute('data-ab-role') && !node.hasAttribute('data-ab-surface'),
        'Excluded node was decorated: ' + spec.excludedSelectors[index]);
      check(!node.querySelector('[data-ab-managed="true"]'), 'Excluded node received managed children');
    });
    check(editor.textContent === expectedEditorText, 'Composer input text was altered');
    check(editor.getAttribute('contenteditable') === 'true', 'Composer contenteditable attribute changed');
    check(themeHolder.getAttribute(spec.hostThemeAttr.attr) === spec.hostThemeAttr.value, 'Host theme attribute changed');
    check(root.getAttribute('data-host-shell') === baseline.rootShell, 'Host root attribute changed');
    check(document.body.getAttribute('data-host-body') === baseline.bodyPreserve, 'Host body attribute changed');
    check(getComputedStyle(root).getPropertyValue('--host-font').trim() === baseline.rootFont, 'Inherited --host-font lost');
    check(getComputedStyle(root).getPropertyValue('--host-ink').trim() === baseline.rootInk, 'Inherited --host-ink lost');
    check(getComputedStyle(root).getPropertyValue(spec.hostVar).trim() === baseline.hostVar, 'Inherited ' + spec.hostVar + ' lost');
    for (const saved of baseline.nodes) {
      const node = q(saved.id);
      check(node.getAttribute('data-host-marker') === saved.marker, saved.id + ' lost data-host-marker');
      check(node.style.letterSpacing === saved.letterSpacing, saved.id + ' lost inline letter-spacing');
      check(node.style.getPropertyValue('--host-local').trim() === saved.hostLocal, saved.id + ' lost inline --host-local');
      check(node.className === saved.className, saved.id + ' className changed');
    }
    check(composer.getAttribute('data-host-marker') === 'keep-composer', 'Composer lost data-host-marker');
    check(composer.style.letterSpacing === '0.25px', 'Composer lost inline letter-spacing');
    check(composer.style.getPropertyValue('--host-local').trim() === '13', 'Composer lost inline --host-local');
  }

  function assertNoLeftovers(expectedEditorText) {
    check(qa('#agent-bubbles-style').length === 0, 'Leftover #agent-bubbles-style');
    check(!window.__AGENT_BUBBLES__ && !window.__AGENT_BUBBLES_STANDALONE__, 'Leftover global runtime handle');
    check(qa('[data-ab-managed], [data-ab-slot], [data-ab-layer], [data-ab-role], [data-ab-surface], [data-ab-badge], [data-ab-vista]').length === 0,
      'Leftover managed DOM nodes or markers');
    const leftoverAttrs = qa('*').flatMap(el =>
      Array.from(el.attributes).filter(attr => attr.name.startsWith('data-ab-')).map(attr => el.tagName + ':' + attr.name));
    check(leftoverAttrs.length === 0, 'Leftover data-ab-* attributes: ' + leftoverAttrs.join(', '));
    const leftoverVars = qa('*').flatMap(el =>
      Array.from(el.style).filter(prop => prop.startsWith('--ab-')).map(prop => el.tagName + ':' + prop));
    check(leftoverVars.length === 0, 'Leftover inline --ab-* properties: ' + leftoverVars.join(', '));
    check(effectRoot.style.position === baseline.effectRootPosition, 'effectRoot inline position was not restored');
    assertHostValuesPreserved(expectedEditorText);
  }

  function assertActiveTheme(id, recipe, expectedMascotCount, expectedEditorText) {
    const composer = q(spec.composerSelector);
    check(root.getAttribute('data-ab-runtime') === 'mounted', id + ': runtime not mounted');
    check(root.getAttribute('data-ab-skin') === recipe.basePreset, id + ': wrong skin');
    check(root.getAttribute('data-ab-palette') === id, id + ': wrong palette');
    check(root.getAttribute('data-ab-shape') === recipe.surface.shape, id + ': wrong shape');
    check(root.getAttribute('data-ab-border') === recipe.surface.border, id + ': wrong border');
    check(root.getAttribute('data-ab-nameplate') === recipe.mascot.nameplate, id + ': wrong nameplate');
    check(root.getAttribute('data-ab-backdrop') === 'active', id + ': backdrop inactive');
    check(root.getAttribute('data-ab-mode') === 'dark', id + ': expected dark mode from host');
    check(root.getAttribute('data-ab-persona') === spec.expectedPersona, id + ': wrong host persona');

    check(user.getAttribute('data-ab-role') === 'user' && user.getAttribute('data-ab-surface') === 'active', id + ': user not decorated');
    check(!q('#user-1-text')?.hasAttribute('data-ab-role'), id + ': nested user text child should not get duplicate role');
    check(step.getAttribute('data-ab-role') === 'assistant' && step.getAttribute('data-ab-surface') === 'active', id + ': step not decorated');
    check(finalReply.getAttribute('data-ab-role') === 'assistant' && finalReply.getAttribute('data-ab-surface') === 'active', id + ': final reply not decorated');
    check(composer.getAttribute('data-ab-role') === 'composer' && composer.getAttribute('data-ab-surface') === 'active', id + ': composer not decorated');
    if (spec.expectedTurnPersona) {
      check(step.getAttribute('data-ab-turn-persona') === spec.expectedTurnPersona, id + ': wrong turn persona');
    }

    for (const [label, node] of [['user', user], ['assistant', step], ['composer', composer]]) {
      const style = getComputedStyle(node);
      check(style.backgroundImage.includes('gradient'), id + ': missing themed gradient on ' + label);
    }
    if (id === 'liquid-glass') {
      check(composer.getAttribute('data-ab-blur') === 'true', 'liquid-glass composer blur flag missing');
      check(getComputedStyle(composer).backdropFilter.includes('blur(22px)'), 'liquid-glass composer backdrop-filter missing');
    }

    // Backdrop & vista integrity.
    check(directSlots(effectRoot, 'backdrop').length === 1, id + ': backdrop missing from host effectRoot');
    check(qa('[data-ab-slot="backdrop"]').length === 1, id + ': duplicate backdrop slots');
    const vistas = qa('[data-ab-vista]');
    check(vistas.length === 1 && vistas[0].dataset.abParticles === id, id + ': vista mismatch');

    // Badge deduplication: Turn 1 has two substantial assistant blocks, only the first owns a mascot.
    check(step.getAttribute('data-ab-badge-host') === 'true', id + ': first turn block should own badge');
    check(finalReply.getAttribute('data-ab-badge-host') === 'false', id + ': second turn block should suppress badge');
    check(directSlots(step, 'mascot').length === 1, id + ': first turn block missing mascot');
    check(directSlots(finalReply, 'mascot').length === 0, id + ': duplicate turn mascot on second block');
    check(directSlots(composer, 'mascot').length === 1, id + ': composer missing mascot');
    check(qa('[data-ab-slot="mascot"]').length === expectedMascotCount, id + ': unexpected total mascot count');

    // Ornaments match active recipe without stale slots from prior themes.
    const expectedTail = recipe.ornaments.tail !== 'none' ? 1 : 0;
    const expectedInner = recipe.ornaments.innerFx !== 'none' ? 1 : 0;
    const expectedCharm = recipe.ornaments.cornerCharm !== 'none' ? 1 : 0;
    check(directSlots(user, 'tail').length === expectedTail, id + ': user tail count mismatch');
    check(directSlots(step, 'tail').length === expectedTail, id + ': assistant tail count mismatch');
    check(directSlots(composer, 'tail').length === 0, id + ': composer should not get tail');
    check(directSlots(user, 'inner-fx').length === expectedInner, id + ': user inner-fx mismatch');
    check(directSlots(composer, 'inner-fx').length === expectedInner, id + ': composer inner-fx mismatch');
    check(directSlots(user, 'corner-charm').length === expectedCharm, id + ': user corner-charm mismatch');
    check(directSlots(composer, 'corner-charm').length === expectedCharm, id + ': composer corner-charm mismatch');

    // Typing FX mounted on composer.
    const typingSlots = directSlots(composer, 'typing-fx');
    check(typingSlots.length === 1 && typingSlots[0].getAttribute('data-ab-typing') === recipe.typingFx.effect,
      id + ': typing-fx mismatch');

    assertNoDuplicateSlots();
    assertHostValuesPreserved(expectedEditorText);
  }

  // 1. Initial application with first new theme (starship).
  applyBundle(initialPayload);
  assertActiveTheme(recipes[0].id, recipes[0].recipe, 2, baseline.editorText);

  // 2. Live recipe switching across all six new themes + typing FX verification.
  const api = window.__AGENT_BUBBLES__;
  for (const { id, recipe } of recipes) {
    api.applyRecipe({ recipe });
    assertActiveTheme(id, recipe, 2, baseline.editorText);
    const editor = q('#editor');
    const fx = directSlots(q(spec.composerSelector), 'typing-fx')[0];
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'x' }));
    check(fx.childElementCount > 0, id + ': typing FX did not burst on editor input');
    check(editor.textContent === baseline.editorText, id + ': typing FX altered editor input');
  }

  // 2b. Inherited host light/dark mode switch with mode: "auto".
  if (target === 'antigravity') root.setAttribute('data-ag-theme-mode', 'light');
  else if (target === 'codex') root.setAttribute('data-theme', 'light');
  else document.body.removeAttribute('data-ds-dark-theme');
  await wait(() => root.getAttribute('data-ab-mode') === 'light', 'Did not follow host switch to light mode');
  for (const [label, node] of [['user', user], ['assistant', step], ['composer', q(spec.composerSelector)]]) {
    check(getComputedStyle(node).backgroundImage.includes('gradient'), 'Light mode missing themed gradient on ' + label);
  }
  if (target === 'antigravity') root.setAttribute('data-ag-theme-mode', 'dark');
  else if (target === 'codex') root.setAttribute('data-theme', 'dark');
  else document.body.setAttribute('data-ds-dark-theme', 'dark');
  await wait(() => root.getAttribute('data-ab-mode') === 'dark', 'Did not follow host switch back to dark mode');

  // 3. Runtime scope switching: bubbles-only, composer-only, bubbles+composer.
  api.setScope('bubbles-only');
  check(root.getAttribute('data-ab-scope') === 'bubbles-only', 'scope did not switch to bubbles-only');
  check(user.getAttribute('data-ab-surface') === 'active' && step.getAttribute('data-ab-surface') === 'active',
    'bubbles-only dropped message decoration');
  check(directSlots(step, 'mascot').length === 1 && directSlots(finalReply, 'mascot').length === 0,
    'bubbles-only broke turn mascot deduplication');
  {
    const composer = q(spec.composerSelector);
    check(!composer.hasAttribute('data-ab-surface') && !composer.hasAttribute('data-ab-palette'),
      'bubbles-only left surface attributes on composer');
    check(!composer.querySelector('[data-ab-managed="true"]'), 'bubbles-only left managed slots on composer');
    check(Array.from(composer.style).every(prop => !prop.startsWith('--ab-')), 'bubbles-only left --ab-* vars on composer');
  }
  assertHostValuesPreserved(baseline.editorText);

  api.setScope('composer-only');
  check(root.getAttribute('data-ab-scope') === 'composer-only', 'scope did not switch to composer-only');
  {
    const composer = q(spec.composerSelector);
    check(composer.getAttribute('data-ab-surface') === 'active', 'composer-only did not decorate composer');
    check(getComputedStyle(composer).backgroundImage.includes('gradient'), 'composer-only missing composer gradient');
    check(directSlots(composer, 'mascot').length === 1 && directSlots(composer, 'typing-fx').length === 1,
      'composer-only missing composer slots');
    for (const msg of [user, step, finalReply]) {
      check(!msg.hasAttribute('data-ab-surface') && !msg.hasAttribute('data-ab-palette'),
        'composer-only left surface attributes on message');
      check(!msg.querySelector('[data-ab-managed="true"]'), 'composer-only left managed slots on message');
      check(Array.from(msg.style).every(prop => !prop.startsWith('--ab-')), 'composer-only left --ab-* vars on message');
    }
  }
  assertHostValuesPreserved(baseline.editorText);

  api.setScope('bubbles+composer');
  check(root.getAttribute('data-ab-scope') === 'bubbles+composer', 'scope did not restore to bubbles+composer');
  assertActiveTheme('liquid-glass', recipes.at(-1).recipe, 2, baseline.editorText);

  // 4. Streaming update, recycled DOM, and late-arriving DOM (with kyoto-autumn ornaments active).
  const kyoto = recipes.find(entry => entry.id === 'kyoto-autumn').recipe;
  api.applyRecipe({ recipe: kyoto });
  assertActiveTheme('kyoto-autumn', kyoto, 2, baseline.editorText);

  const messages = q('#messages');
  function createElementFromHtml(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html.trim();
    return tpl.content.firstElementChild;
  }

  // 4a. Streaming Turn 2: starts short (undecorated), streams into substantial prose (decorated live turn).
  let turn2Node;
  if (target === 'antigravity') {
    const turn2 = createElementFromHtml(
      '<div class="turn-shell"><div data-testid="agent-response" id="turn-2">' +
      '<div data-testid="planner-response-text"><div data-markdown-root id="turn-2-assistant"><p>Streaming...</p></div></div>' +
      '</div></div>',
    );
    messages.append(turn2);
    turn2Node = q('#turn-2-assistant');
  } else if (target === 'codex') {
    const turn2 = createElementFromHtml(
      '<section data-turn-key="turn-2" id="turn-2"><div data-local-conversation-final-assistant="true">' +
      '<div data-markdown-text-style="assistant-message" id="turn-2-assistant"><p>Streaming...</p></div>' +
      '</div></section>',
    );
    messages.append(turn2);
    turn2Node = q('#turn-2-assistant');
  } else {
    const turn2 = createElementFromHtml(
      '<div data-chat-flow-kind="assistant-step" data-chat-turn="2" data-chat-group-part="response" id="turn-2">' +
      '<div data-slot="conversation.chat.node"><div class="hWmORq_root"><div class="hWmORq_body">' +
      '<div data-text-interaction-source id="turn-2-assistant"><p>Streaming...</p></div>' +
      '</div></div></div></div>',
    );
    messages.append(turn2);
    turn2Node = q('#turn-2-assistant');
  }
  await new Promise(done => setTimeout(done, 80));
  check(!turn2Node.hasAttribute('data-ab-role'), 'Short streaming placeholder was prematurely decorated');

  const streamedText = 'Streaming completed with a full synthetic verification summary covering all three desktop hosts, scope restoration, mascot deduplication, and zero leftover attributes after detachment.';
  turn2Node.querySelector('p').textContent = streamedText.slice(0, 70);
  await new Promise(done => setTimeout(done, 20));
  turn2Node.querySelector('p').textContent = streamedText;
  await wait(() => turn2Node.getAttribute('data-ab-role') === 'assistant'
    && turn2Node.getAttribute('data-ab-surface') === 'active'
    && directSlots(turn2Node, 'mascot').length === 1, 'Streamed Turn 2 did not decorate');
  check(turn2Node.getAttribute('data-ab-live-turn') === 'true', 'Streamed Turn 2 missing live-turn marker');
  check(!step.hasAttribute('data-ab-live-turn'), 'Previous Turn 1 retained live-turn marker');
  check(hostText(turn2Node) === streamedText, 'Streamed Turn 2 text was altered');
  check(qa('[data-ab-slot="mascot"]').length === 3, 'Unexpected mascot count after streaming Turn 2');

  // 4b. Recycled DOM (Case A): framework replaceChildren wipes injected slots inside Turn 2,
  // followed by a full late replacement of the reply element itself (including classless DSH 0.15 reply matching).
  const rerenderedText = 'Re-rendered synthetic Turn 2 body after a virtualized child replacement; ornaments and mascot must remount once without duplicates.';
  const freshP = document.createElement('p');
  freshP.textContent = rerenderedText;
  turn2Node.replaceChildren(freshP);
  await wait(() => directSlots(turn2Node, 'mascot').length === 1
    && directSlots(turn2Node, 'inner-fx').length === 1
    && directSlots(turn2Node, 'corner-charm').length === 1, 'Engine did not recover slots after replaceChildren');
  check(hostText(turn2Node) === rerenderedText, 'Re-rendered Turn 2 text was altered');

  const replacedReplyText = 'Late replacement reply node mounted after reconciliation; the host adapter must match and decorate it cleanly with zero duplicate badges.';
  let replacedReply;
  if (target === 'antigravity') {
    replacedReply = createElementFromHtml('<div data-markdown-root id="turn-2-replacement"><p>' + replacedReplyText + '</p></div>');
  } else if (target === 'codex') {
    replacedReply = createElementFromHtml('<div data-markdown-text-style="assistant-message" id="turn-2-replacement"><p>' + replacedReplyText + '</p></div>');
  } else {
    replacedReply = createElementFromHtml('<div data-text-interaction-source id="turn-2-replacement"><p>' + replacedReplyText + '</p></div>');
  }
  turn2Node.replaceWith(replacedReply);
  await wait(() => replacedReply.getAttribute('data-ab-role') === 'assistant'
    && replacedReply.getAttribute('data-ab-surface') === 'active'
    && directSlots(replacedReply, 'mascot').length === 1
    && directSlots(replacedReply, 'inner-fx').length === 1
    && directSlots(replacedReply, 'corner-charm').length === 1, 'Late replacement reply node did not decorate');
  if (target === 'dsh') {
    check(replacedReply.className === '' && replacedReply.matches('.hWmORq_body > [data-text-interaction-source]'),
      'Late replacement DSH reply must stay classless under .hWmORq_body');
    check(qa('._markdown_rve47_5').length === 0, 'Unexpected legacy _markdown_rve47_5 class during DSH test');
  }
  check(replacedReply.getAttribute('data-ab-live-turn') === 'true', 'Late replacement reply missing live-turn marker');
  check(hostText(replacedReply) === replacedReplyText, 'Late replacement reply text was altered');
  check(qa('[data-ab-slot="mascot"]').length === 3, 'Unexpected mascot count after late replacement reply');
  assertNoDuplicateSlots();

  // 4c. Recycled DOM (Case B): host recycles an assistant node into a non-assistant / excluded node.
  let recycledRow, recycledNode;
  if (target === 'antigravity') {
    recycledRow = createElementFromHtml(
      '<div class="turn-shell"><div data-testid="agent-response" id="turn-3">' +
      '<div data-testid="planner-response-text"><div data-markdown-root id="recycled-node" data-host-marker="recycled-ok">' +
      '<h3>Recycled Turn 3</h3><p>This node will lose its markdown-root marker when recycled by the host.</p></div></div>' +
      '</div></div>',
    );
    messages.append(recycledRow);
    recycledNode = q('#recycled-node');
  } else if (target === 'codex') {
    recycledRow = createElementFromHtml(
      '<section data-turn-key="turn-3" id="turn-3"><div data-local-conversation-final-assistant="true">' +
      '<div data-markdown-text-style="assistant-message" id="recycled-node" data-host-marker="recycled-ok">' +
      '<h3>Recycled Turn 3</h3><p>This node will lose its assistant-message marker when recycled by the host.</p></div>' +
      '</div></section>',
    );
    messages.append(recycledRow);
    recycledNode = q('#recycled-node');
  } else {
    recycledRow = createElementFromHtml(
      '<div data-chat-flow-kind="assistant-step" data-chat-turn="3" data-chat-group-part="response" id="turn-3">' +
      '<div data-slot="conversation.chat.node"><div class="hWmORq_root"><div class="hWmORq_body">' +
      '<div data-text-interaction-source id="recycled-node" data-host-marker="recycled-ok">' +
      '<h3>Recycled Turn 3</h3><p>This row will flip from assistant-step to command when recycled by the host.</p></div>' +
      '</div></div></div></div>',
    );
    messages.append(recycledRow);
    recycledNode = q('#recycled-node');
  }
  await wait(() => recycledNode.getAttribute('data-ab-role') === 'assistant'
    && directSlots(recycledNode, 'mascot').length === 1, 'Recyclable Turn 3 did not decorate');
  const recycledText = hostText(recycledNode);
  if (target === 'antigravity') recycledNode.removeAttribute('data-markdown-root');
  else if (target === 'codex') recycledNode.removeAttribute('data-markdown-text-style');
  else recycledRow.setAttribute('data-chat-flow-kind', 'command');
  await wait(() => !recycledNode.hasAttribute('data-ab-role')
    && !recycledNode.hasAttribute('data-ab-surface')
    && !recycledNode.querySelector('[data-ab-managed="true"]'), 'Recycled node retained Agent Bubbles decorations');
  check(Array.from(recycledNode.style).every(prop => !prop.startsWith('--ab-')), 'Recycled node retained inline --ab-* vars');
  check(recycledNode.getAttribute('data-host-marker') === 'recycled-ok', 'Recycled node lost host marker');
  check(hostText(recycledNode) === recycledText, 'Recycled node text was altered');

  // 4d. Late-arriving DOM: late user bubble + replaced composer with fresh editor draft.
  let lateUser;
  const lateUserText = 'Late synthetic follow-up message after live streaming.';
  if (target === 'antigravity') {
    messages.append(createElementFromHtml(
      '<div class="agy-user-bubble-frame"><div class="agy-user-bubble" id="user-late" data-host-marker="late-user">' +
      '<div data-testid="user-message-content">' + lateUserText + '</div></div></div>',
    ));
    lateUser = q('#user-late');
  } else if (target === 'codex') {
    messages.append(createElementFromHtml(
      '<section data-turn-key="turn-4"><div data-conversation-bubble>' +
      '<div id="user-late" data-user-message-bubble="true" data-host-marker="late-user"><span class="break-words">' +
      lateUserText + '</span></div></div></section>',
    ));
    lateUser = q('#user-late');
  } else {
    messages.append(createElementFromHtml(
      '<div data-chat-flow-kind="user" data-chat-turn="4"><div class="Sixlwa_userRow"><div class="Sixlwa_userStack">' +
      '<div data-message-bubble id="user-late" data-host-marker="late-user">' + lateUserText + '</div></div></div></div>',
    ));
    lateUser = q('#user-late');
  }
  await wait(() => lateUser.getAttribute('data-ab-role') === 'user'
    && lateUser.getAttribute('data-ab-surface') === 'active', 'Late user bubble was not decorated');
  check(hostText(lateUser) === lateUserText, 'Late user text was altered');

  const lateDraft = 'Late composer draft stays untouched';
  const composerMount = q('#composer-mount');
  if (target === 'antigravity') {
    composerMount.innerHTML = '<div id="antigravity.agentSidePanelInputBox" data-host-marker="keep-composer" style="letter-spacing: 0.25px; --host-local: 13;">' +
      '<div class="bg-card"><div id="editor" data-lexical-editor="true" contenteditable="true" data-host-marker="keep-editor">' + lateDraft + '</div></div>' +
      '<button type="button" data-testid="model-selector-trigger" data-model-label="gemini-2.5-pro">Gemini 2.5 Pro</button></div>';
  } else if (target === 'codex') {
    composerMount.innerHTML = '<div data-codex-composer-root data-composer-placement="bottom" id="composer-2" data-host-marker="keep-composer" style="letter-spacing: 0.25px; --host-local: 13;">' +
      '<div data-composer-input-layout><div data-composer-input><div id="editor" class="ProseMirror" contenteditable="true" data-codex-composer="true" data-host-marker="keep-editor">' + lateDraft + '</div></div></div>' +
      '<button type="button" data-model-selection-label="gpt-5">GPT-5</button></div>';
  } else {
    composerMount.innerHTML = '<div class="uV2eYG_root"><div data-composer-card id="composer-2" data-host-marker="keep-composer" style="letter-spacing: 0.25px; --host-local: 13;">' +
      '<div contenteditable="true" role="textbox" data-composer-input id="editor" data-host-marker="keep-editor">' + lateDraft + '</div>' +
      '<button type="button" aria-haspopup="menu"><span data-provider-id="deepseek" data-model-id="deepseek-r1">DeepSeek R1</span></button></div></div>';
  }
  await wait(() => q(spec.composerSelector)?.getAttribute('data-ab-role') === 'composer'
    && directSlots(q(spec.composerSelector), 'mascot').length === 1
    && directSlots(q(spec.composerSelector), 'typing-fx').length === 1, 'Replaced composer was not decorated');
  check(qa('[data-ab-slot="mascot"]').length === 3, 'Duplicate or leaked mascot after composer replacement');
  const lateEditor = q('#editor');
  const lateFx = directSlots(q(spec.composerSelector), 'typing-fx')[0];
  lateEditor.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'z' }));
  check(lateFx.childElementCount > 0, 'Typing FX did not bind to late-mounted composer');
  check(lateEditor.textContent === lateDraft, 'Late composer draft text was altered');
  assertNoDuplicateSlots();
  assertHostValuesPreserved(lateDraft);

  // 5. Full lean theme swap, detach (zero leftovers), reapply, and final detach.
  // For non-CDP inline hosts (codex & dsh), exercise compiled lean bundle swap/detach/reapply here.
  // Antigravity executes the real loopback CDP inject/swap/clean/reapply path in the Node test right after this returns.
  if (swapPayloads) {
    for (const [swapId, payload] of swapPayloads) {
      applyBundle(payload);
      check(qa('#agent-bubbles-style').length === 1, swapId + ': duplicate #agent-bubbles-style on swap');
      assertActiveTheme(swapId, recipes.find(entry => entry.id === swapId).recipe, 3, lateDraft);
    }
    detachBundle();
    assertNoLeftovers(lateDraft);

    // Reapply cleanly after full detach, then detach again.
    applyBundle(swapPayloads.at(-1)[1]);
    assertActiveTheme(swapPayloads.at(-1)[0], recipes.find(entry => entry.id === swapPayloads.at(-1)[0]).recipe, 3, lateDraft);
    detachBundle();
    assertNoLeftovers(lateDraft);
  } else {
    detachBundle();
    assertNoLeftovers(lateDraft);
  }

  return { lateDraft, expectedMascots: 3 };
}

for (const [target, spec] of Object.entries(ADAPTER_SPECS)) {
  test(target + ' desktop compatibility matrix across all six new themes, scopes, dynamic DOM and cleanup', {
    ...browserRequired,
    timeout: 60_000,
  }, async t => {
    const baseUrl = await startFixtureServer(t);
    const page = await openTestPage(t, baseUrl + '/' + target, { monitor: true });
    await page.waitFor('Boolean(document.querySelector("#editor"))');

    // Confirm the synthetic fixture satisfies the host adapter's real document contract.
    const docMatches = await page.evaluate(`Boolean((${HOSTS[target].matchesDocument})())`);
    assert.equal(docMatches, true, target + ' fixture must satisfy HOSTS.' + target + '.matchesDocument()');

    const initialPayload = {
      css: compileThemeCss({ target, recipe: RECIPES[0].recipe }),
      js: compileRuntimeScript({ target, recipe: RECIPES[0].recipe, bundleAllModules: true }),
    };

    const swapPayloads = target === 'antigravity' ? null : ['tokyo-rain', 'whale-fall', 'firefly-forest'].map(id => [
      id,
      {
        css: compileThemeCss({ target, recipe: RECIPES_BY_ID[id] }),
        js: compileRuntimeScript({ target, recipe: RECIPES_BY_ID[id], lean: true }),
      },
    ]);

    const summary = await page.evaluate(
      `(${runBrowserCompatibilityMatrix})(${JSON.stringify(target)}, ${JSON.stringify(spec)}, ${JSON.stringify(RECIPES)}, ${JSON.stringify(initialPayload)}, ${JSON.stringify(swapPayloads)})`,
    );

    if (target === 'antigravity') {
      // Exercise real loopback CDP injection, lean theme swap, clean, reapply, and final clean on the same browser instance.
      const port = page.debuggingPort;
      for (const id of ['tokyo-rain', 'whale-fall']) {
        const applied = await injectIntoHost({ target: 'antigravity', port, recipe: RECIPES_BY_ID[id], lean: true });
        assert.equal(applied.updated.length, 1, 'CDP inject failed for ' + id);
        assert.deepEqual(applied.failed, []);
        const state = await page.evaluate(`({
          styles: document.querySelectorAll('#agent-bubbles-style').length,
          palette: document.documentElement.dataset.abPalette,
          vista: document.querySelector('[data-ab-vista]')?.dataset.abParticles,
          mascots: document.querySelectorAll('[data-ab-slot="mascot"]').length,
          dupBadge: document.querySelector('#assistant-final-1')?.querySelectorAll(':scope > [data-ab-slot="mascot"]').length,
          draft: document.querySelector('#editor')?.textContent,
        })`);
        assert.deepEqual(state, {
          styles: 1,
          palette: id,
          vista: id,
          mascots: summary.expectedMascots,
          dupBadge: 0,
          draft: summary.lateDraft,
        });
      }

      const cleaned = await injectIntoHost({ target: 'antigravity', port, clean: true });
      assert.equal(cleaned.updated.length, 1);
      assert.deepEqual(cleaned.failed, []);

      const verifyClean = `({
        styles: document.querySelectorAll('#agent-bubbles-style').length,
        globals: Boolean(window.__AGENT_BUBBLES__ || window.__AGENT_BUBBLES_STANDALONE__),
        abAttrs: [...document.querySelectorAll('*')].flatMap(el => [...el.attributes].filter(a => a.name.startsWith('data-ab-'))).length,
        abVars: [...document.querySelectorAll('*')].flatMap(el => [...el.style].filter(p => p.startsWith('--ab-'))).length,
        managed: document.querySelectorAll('[data-ab-managed], [data-ab-slot], [data-ab-role]').length,
        draft: document.querySelector('#editor')?.textContent,
        hostMode: document.documentElement.getAttribute('data-ag-theme-mode'),
        effectPos: document.querySelector('[data-testid="conversation-view"]').style.position,
      })`;
      assert.deepEqual(await page.evaluate(verifyClean), {
        styles: 0,
        globals: false,
        abAttrs: 0,
        abVars: 0,
        managed: 0,
        draft: summary.lateDraft,
        hostMode: 'dark',
        effectPos: '',
      });

      // Reapply after clean, verify fresh mount without duplicates, then final clean.
      const reapplied = await injectIntoHost({ target: 'antigravity', port, recipe: RECIPES_BY_ID['firefly-forest'], lean: true });
      assert.equal(reapplied.updated.length, 1);
      assert.deepEqual(reapplied.failed, []);
      assert.deepEqual(await page.evaluate(`({
        palette: document.documentElement.dataset.abPalette,
        vista: document.querySelector('[data-ab-vista]')?.dataset.abParticles,
        mascots: document.querySelectorAll('[data-ab-slot="mascot"]').length,
        tailOnUser: document.querySelector('#user-1')?.querySelectorAll(':scope > [data-ab-slot="tail"]').length,
      })`), {
        palette: 'firefly-forest',
        vista: 'firefly-forest',
        mascots: summary.expectedMascots,
        tailOnUser: 1,
      });

      const finalClean = await injectIntoHost({ target: 'antigravity', port, clean: true });
      assert.equal(finalClean.updated.length, 1);
      assert.deepEqual(finalClean.failed, []);
      assert.deepEqual(await page.evaluate(verifyClean), {
        styles: 0,
        globals: false,
        abAttrs: 0,
        abVars: 0,
        managed: 0,
        draft: summary.lateDraft,
        hostMode: 'dark',
        effectPos: '',
      });
    }

    assert.deepEqual(page.errors, [], target + ' emitted browser runtime/network/security errors');
  });
}

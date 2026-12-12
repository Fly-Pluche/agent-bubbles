import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { normalizeRecipe } from '../src/core/recipe.mjs';
import {
  agentBubbles as solidDefaultDirective,
  createAgentBubbles,
  createAgentBubblesDirective,
  resolveSolidBubbleOptions,
  setSolidApi,
} from '../examples/solid-starter/createAgentBubbles.mjs';
import {
  AI_SDK_STATUSES,
  attachAiSdkChat,
  inferModelPersona,
  mapAiSdkStatus,
  normalizeAiSdkStatus,
  resolveAiSdkChatOptions,
} from '../examples/vercel-ai-sdk-starter/aiSdkBridge.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function extractSpecifiers(code) {
  const specs = [];
  const staticRe = /(?:^|[;\n}])\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?(['"])([^'"]+)\1/g;
  const dynamicRe = /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  const requireRe = /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  for (const re of [staticRe, dynamicRe, requireRe]) {
    let m;
    while ((m = re.exec(code))) specs.push(m[2]);
  }
  return specs;
}

function walkBrowserGraph(entryRelPaths) {
  const visited = new Set();
  const nodeViolations = [];
  const missingImports = [];

  function walk(relPath) {
    const norm = normalize(relPath).replaceAll('\\', '/');
    if (visited.has(norm)) return;
    visited.add(norm);
    const abs = join(REPO_ROOT, norm);
    if (!existsSync(abs)) {
      missingImports.push(norm);
      return;
    }
    const code = readFileSync(abs, 'utf8');
    for (const spec of extractSpecifiers(code)) {
      if (spec.startsWith('node:')) {
        nodeViolations.push({ file: norm, spec });
      } else if (spec.startsWith('.')) {
        const nextRel = relative(REPO_ROOT, resolve(dirname(abs), spec)).replaceAll('\\', '/');
        walk(nextRel);
      }
    }
  }

  for (const entry of entryRelPaths) walk(entry);
  return { visited, nodeViolations, missingImports };
}

/**
 * Neutralize top-level JSX return blocks (`return (\n  <...>\n);`) into
 * `return (null);` so Node 22's built-in SWC `stripTypeScriptTypes` (which
 * parses `.ts` syntax without JSX) can validate 100% of imports, interfaces,
 * type annotations, generics, hooks, and executable statements inside `.tsx`.
 */
function stripJsxReturnForTypeCheck(tsxSource) {
  let out = '';
  let i = 0;
  const len = tsxSource.length;
  while (i < len) {
    if (tsxSource.startsWith('return (', i)) {
      let j = i + 'return ('.length;
      while (j < len && /\s/.test(tsxSource[j])) j++;
      if (tsxSource[j] === '<') {
        let depth = 1;
        let k = i + 'return ('.length;
        let inQuote = null;
        while (k < len && depth > 0) {
          const ch = tsxSource[k];
          if (inQuote) {
            if (ch === '\\') {
              k += 2;
              continue;
            }
            if (ch === inQuote) inQuote = null;
          } else if (ch === "'" || ch === '"' || ch === '`') {
            inQuote = ch;
          } else if (ch === '(') {
            depth += 1;
          } else if (ch === ')') {
            depth -= 1;
            if (depth === 0) {
              k += 1;
              break;
            }
          }
          k += 1;
        }
        assert.equal(depth, 0, 'Unbalanced parentheses in JSX return block');
        out += 'return (null)';
        i = k;
        continue;
      }
    }
    out += tsxSource[i];
    i += 1;
  }
  return out;
}

function createMockEngineFactory() {
  const instances = [];
  function createBubbleEngine(root, initial = {}) {
    let recipe = normalizeRecipe(initial);
    let mounted = false;
    let zen = false;
    const calls = {
      mount: 0,
      destroy: 0,
      applyRecipe: [],
      refresh: [],
      setStatus: [],
      setPersona: [],
      setMode: [],
      setZen: [],
    };
    const api = {
      root,
      calls,
      mount() {
        mounted = true;
        calls.mount += 1;
        return api;
      },
      destroy() {
        mounted = false;
        calls.destroy += 1;
      },
      isMounted: () => mounted,
      applyRecipe(patch = {}) {
        recipe = patch.recipe ? normalizeRecipe(patch) : normalizeRecipe({ recipe, ...patch });
        calls.applyRecipe.push(structuredClone(patch));
        return api;
      },
      getRecipe: () => structuredClone(recipe),
      refresh(state = {}) {
        calls.refresh.push(structuredClone(state));
        return api;
      },
      setPreset(basePreset) {
        return api.applyRecipe({ basePreset });
      },
      setMode(mode) {
        calls.setMode.push(mode);
        return api.applyRecipe({ mode });
      },
      setStatus(status) {
        calls.setStatus.push(status);
        return api.applyRecipe({ status });
      },
      setPersona(persona) {
        calls.setPersona.push(persona);
        return api.applyRecipe({ persona });
      },
      setTypingFx(typingFx) {
        return api.applyRecipe({ typingFx });
      },
      setMascot(mascot) {
        return api.applyRecipe({ mascot });
      },
      setBackdrop(backdrop) {
        return api.applyRecipe({ backdrop });
      },
      setZen(enabled) {
        zen = Boolean(enabled);
        calls.setZen.push(zen);
        return zen;
      },
      toggleZen() {
        return api.setZen(!zen);
      },
      isZen: () => zen,
    };
    instances.push(api);
    return api;
  }
  return { createBubbleEngine, instances };
}

function createFakeDomElement(initialAttrs = {}) {
  const attrs = new Map(Object.entries(initialAttrs));
  const children = [];
  return {
    ownerDocument: { defaultView: {} },
    children,
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    setAttribute(name, value) {
      attrs.set(name, String(value));
    },
    removeAttribute(name) {
      attrs.delete(name);
    },
    querySelectorAll(selector) {
      if (selector === '[data-ab-role="assistant"]') {
        return children.filter(c => c.getAttribute('data-ab-role') === 'assistant');
      }
      return [];
    },
  };
}

function createMockSolidRuntime() {
  let currentEffect = null;
  const cleanups = [];

  function createSignal(initialValue) {
    let value = initialValue;
    const subscribers = new Set();
    const read = () => {
      if (currentEffect) subscribers.add(currentEffect);
      return value;
    };
    const write = next => {
      const resolved = typeof next === 'function' ? next(value) : next;
      if (Object.is(resolved, value)) return value;
      value = resolved;
      for (const runner of [...subscribers]) runner();
      return value;
    };
    return [read, write];
  }

  function createEffect(fn) {
    const runner = () => {
      const prev = currentEffect;
      currentEffect = runner;
      try {
        fn();
      } finally {
        currentEffect = prev;
      }
    };
    runner();
  }

  function onCleanup(cb) {
    cleanups.push(cb);
  }

  function dispose() {
    while (cleanups.length) {
      const cb = cleanups.pop();
      cb();
    }
  }

  return {
    api: { createEffect, onCleanup },
    createSignal,
    dispose,
    getCleanupCount: () => cleanups.length,
  };
}

async function startStaticRepoServer(t) {
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    const rel = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
    const full = resolve(REPO_ROOT, '.' + rel);
    if (!full.startsWith(REPO_ROOT + sep) && full !== REPO_ROOT) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const body = await readFile(full);
      const headers = { 'Content-Type': MIME_TYPES[extname(full)] || 'application/octet-stream' };
      if (extname(full) === '.html') {
        headers['Content-Security-Policy'] =
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'";
      }
      res.writeHead(200, headers);
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });

  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(done => server.close(done)));
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

// ---------------------------------------------------------------------------
// 1. Browser-Safety, Zero-CDN, Zero-innerHTML, and A11y Audit
// ---------------------------------------------------------------------------

test('SolidJS, Vercel AI SDK, and Next.js client files have zero node:* imports, zero CDNs, and zero innerHTML sinks', () => {
  // Full transitive ESM graph check on browser modules
  const graph = walkBrowserGraph([
    'examples/solid-starter/createAgentBubbles.mjs',
    'examples/vercel-ai-sdk-starter/aiSdkBridge.mjs',
  ]);
  assert.ok(graph.visited.has('examples/solid-starter/createAgentBubbles.mjs'));
  assert.ok(graph.visited.has('examples/vercel-ai-sdk-starter/aiSdkBridge.mjs'));
  assert.ok(graph.visited.has('src/core/engine.mjs'));
  assert.ok(graph.visited.has('src/core/contrast.mjs'));
  assert.ok(graph.visited.has('src/modules/mascot/matcher.mjs'));
  assert.ok(graph.visited.has('src/web-component.mjs'));
  assert.deepEqual(graph.missingImports, [], `Missing local imports: ${JSON.stringify(graph.missingImports)}`);
  assert.deepEqual(graph.nodeViolations, [], `Unexpected node:* imports: ${JSON.stringify(graph.nodeViolations)}`);

  const clientFiles = [
    'examples/nextjs-app-router/AgentBubblesProvider.tsx',
    'examples/nextjs-app-router/page.tsx',
    'examples/solid-starter/createAgentBubbles.mjs',
    'examples/solid-starter/AgentBubblesChat.jsx',
    'examples/vercel-ai-sdk-starter/aiSdkBridge.mjs',
    'examples/vercel-ai-sdk-starter/ChatDemo.jsx',
    'examples/vercel-ai-sdk-starter/index.html',
  ];

  const unsafeSinkRe = /\.(?:innerHTML|outerHTML)\s*[+]?=|\.insertAdjacentHTML\s*\(|\bdocument\.write(?:ln)?\s*\(|\beval\s*\(|\b(?:new\s+)?Function\s*\(/;
  const cdnUrlRe = /(?:src|href)\s*=\s*["'](?:https?:)?\/\/|from\s+["']https?:\/\//i;
  const nodeImportRe = /\bfrom\s+['"]node:|import\s*\(\s*['"]node:|require\s*\(\s*['"]node:/;

  for (const rel of clientFiles) {
    const abs = join(REPO_ROOT, rel);
    assert.ok(existsSync(abs), `Missing expected file: ${rel}`);
    const content = readFileSync(abs, 'utf8');
    assert.doesNotMatch(content, nodeImportRe, `${rel}: must contain zero node:* imports`);
    assert.doesNotMatch(content, unsafeSinkRe, `${rel}: must avoid innerHTML and dynamic execution sinks`);
    assert.doesNotMatch(content, cdnUrlRe, `${rel}: must contain zero external CDN URLs`);
  }

  // Inline module script walk & accessibility audit for examples/vercel-ai-sdk-starter/index.html
  const htmlRel = 'examples/vercel-ai-sdk-starter/index.html';
  const htmlAbs = join(REPO_ROOT, htmlRel);
  const html = readFileSync(htmlAbs, 'utf8');
  const moduleScripts = [...html.matchAll(/<script\b[^>]*type=["']module["'][^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(moduleScripts.length >= 1, 'Expected inline module script in vercel-ai-sdk-starter/index.html');

  const demoEntries = [];
  for (const [, scriptBody] of moduleScripts) {
    for (const spec of extractSpecifiers(scriptBody)) {
      assert.equal(spec.startsWith('node:'), false, `Inline script must not import ${spec}`);
      if (spec.startsWith('.')) {
        demoEntries.push(relative(REPO_ROOT, resolve(dirname(htmlAbs), spec)).replaceAll('\\', '/'));
      }
    }
  }
  assert.ok(demoEntries.includes('examples/vercel-ai-sdk-starter/aiSdkBridge.mjs'));
  const demoGraph = walkBrowserGraph(demoEntries);
  assert.deepEqual(demoGraph.missingImports, []);
  assert.deepEqual(demoGraph.nodeViolations, []);

  assert.match(html, /<html\b[^>]*lang="en"/i);
  assert.match(html, /<title>[^<]+<\/title>/i);
  assert.match(html, /<main\b/i);
  assert.match(html, /aria-live="polite"/i);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(html, /\bon[a-z]+\s*=/i, 'Demo HTML must not use inline event handler attributes');
});

// ---------------------------------------------------------------------------
// 2. Next.js 15 App Router TypeScript Syntax (SWC stripTypeScriptTypes) & Types Parity
// ---------------------------------------------------------------------------

test('Next.js App Router AgentBubblesProvider.tsx and page.tsx pass SWC stripTypeScriptTypes and match types/index.d.ts', () => {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  const dts = readFileSync(join(REPO_ROOT, 'types', 'index.d.ts'), 'utf8');

  const providerPath = join(REPO_ROOT, 'examples', 'nextjs-app-router', 'AgentBubblesProvider.tsx');
  const pagePath = join(REPO_ROOT, 'examples', 'nextjs-app-router', 'page.tsx');
  const providerSrc = readFileSync(providerPath, 'utf8');
  const pageSrc = readFileSync(pagePath, 'utf8');

  // Directive & RSC boundary invariants
  assert.match(providerSrc, /^'use client';\r?\n/, 'AgentBubblesProvider.tsx must start with "use client"');
  assert.doesNotMatch(pageSrc, /['"]use client['"]/, 'page.tsx must stay a Server Component');
  assert.match(pageSrc, /import\s+['"]agent-bubbles\/theme\.css['"]/, 'page.tsx must import agent-bubbles/theme.css');
  assert.match(pageSrc, /theme="catppuccin-mocha"/, 'page.tsx must showcase catppuccin-mocha Developer Classic');
  assert.match(pageSrc, /<AgentBubblesProvider\b[\s\S]*?<\/AgentBubblesProvider>/);

  // Provider features: hydration-safe useEffect mount, contrast callback, clean unmount, ThemeMode alias
  assert.match(providerSrc, /export\s+type\s+ThemeMode\s*=\s*ColorMode;/);
  assert.match(providerSrc, /useEffect\s*\(/);
  assert.match(providerSrc, /engine\.destroy\s*\(\)/);
  assert.match(providerSrc, /auditRecipeContrast\s*\(/);
  assert.match(providerSrc, /onContrast\?:/);
  assert.match(providerSrc, /useAgentBubblesContext/);

  // Verify every `import type { ... } from 'agent-bubbles'` symbol exists in types/index.d.ts
  const typeImportMatch = /import\s+type\s*\{([\s\S]*?)\}\s*from\s*['"]agent-bubbles['"]/.exec(providerSrc);
  assert.ok(typeImportMatch, 'AgentBubblesProvider.tsx must import types from "agent-bubbles"');
  const importedTypes = typeImportMatch[1]
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
  assert.ok(importedTypes.includes('PartialRecipe'));
  assert.ok(importedTypes.includes('ColorMode'));
  assert.ok(importedTypes.includes('AgentStatus'));
  for (const symbol of importedTypes) {
    assert.match(
      dts,
      new RegExp(`^export\\s+(?:type|interface)\\s+${symbol}\\b`, 'm'),
      `AgentBubblesProvider.tsx imports missing type "${symbol}" not found in types/index.d.ts`,
    );
  }

  // Verify every `agent-bubbles/*` runtime subpath imported by provider & page exists in package.json exports
  for (const src of [providerSrc, pageSrc]) {
    for (const spec of extractSpecifiers(src)) {
      if (spec.startsWith('agent-bubbles/')) {
        const subpath = './' + spec.slice('agent-bubbles/'.length);
        assert.ok(
          Object.hasOwn(pkg.exports, subpath),
          `Imported subpath "${spec}" is missing from package.json exports`,
        );
      }
    }
  }

  // Verify strict SWC TypeScript stripping & ESM JS validity on both TSX files
  for (const [label, src] of [
    ['AgentBubblesProvider.tsx', providerSrc],
    ['page.tsx', pageSrc],
  ]) {
    const tsOnly = stripJsxReturnForTypeCheck(src);
    const stripped = stripTypeScriptTypes(tsOnly, { mode: 'strip', sourceUrl: label });
    assert.equal(typeof stripped, 'string');
    assert.ok(stripped.length > 0);
    // Validate stripped ESM JavaScript syntax with Node's own parser
    execFileSync(process.execPath, ['--input-type=module', '--check'], {
      input: stripped,
      stdio: 'pipe',
    });
  }

  // Self-test: prove SWC stripTypeScriptTypes catches broken TypeScript syntax
  assert.throws(() => {
    stripTypeScriptTypes('export interface Broken { bad: ; }', { mode: 'strip' });
  });
});

// ---------------------------------------------------------------------------
// 3. SolidJS Reactive Directive & Primitive Lifecycle Tests
// ---------------------------------------------------------------------------

test('SolidJS createAgentBubblesDirective and createAgentBubbles handle SSR, reactive signals, and leak-free onCleanup', () => {
  // Pure SSR option resolver unwraps signal getters
  const resolved = resolveSolidBubbleOptions({
    theme: () => 'nord-aurora',
    mode: () => 'light',
    status: () => 'thinking',
    model: () => 'DeepSeek R1',
    typingFx: () => 'frost-melt',
    mascot: () => 'builtin-svg',
    zen: () => true,
  });
  assert.equal(resolved.themeId, 'nord-aurora');
  assert.equal(resolved.recipe.surface.palette, 'frost');
  assert.equal(resolved.recipe.mode, 'light');
  assert.equal(resolved.recipe.status, 'thinking');
  assert.equal(resolved.recipe.persona, 'deepseek');
  assert.equal(resolved.recipe.typingFx.effect, 'frost-melt');
  assert.equal(resolved.recipe.mascot.assetPack, 'builtin-svg');
  assert.equal(resolved.zen, true);

  // Missing Solid primitives throws TypeError
  assert.throws(() => createAgentBubblesDirective(null), TypeError);
  assert.throws(() => createAgentBubbles({}, {}), TypeError);
  assert.throws(() => solidDefaultDirective(createFakeDomElement(), () => ({})), TypeError);

  // 3A. Reactive `use:agentBubbles` directive lifecycle
  const solidA = createMockSolidRuntime();
  const factoryA = createMockEngineFactory();
  const directive = createAgentBubblesDirective(solidA.api, {
    createBubbleEngine: factoryA.createBubbleEngine,
  });

  // SSR null node is a safe no-op
  directive(null, () => ({ theme: 'catppuccin-mocha' }));
  assert.equal(factoryA.instances.length, 0);

  const [theme, setTheme] = solidA.createSignal('catppuccin-mocha');
  const [mode, setMode] = solidA.createSignal('dark');
  const [status, setStatus] = solidA.createSignal('idle');
  const [model, setModel] = solidA.createSignal('Claude 3.7 Sonnet');
  const [zen, setZen] = solidA.createSignal(false);

  const changes = [];
  const contrasts = [];
  let mountedEngine = null;

  const rootA = createFakeDomElement();
  directive(rootA, () => ({
    theme: theme(),
    mode: mode(),
    status: status(),
    model: model(),
    mascot: 'builtin-svg',
    zen: zen(),
    onMount: eng => {
      mountedEngine = eng;
    },
    onChange: (recipe, meta) => changes.push({ recipe, meta }),
    onContrast: report => contrasts.push(report),
  }));

  assert.equal(factoryA.instances.length, 1);
  const engA = factoryA.instances[0];
  assert.equal(mountedEngine, engA);
  assert.equal(engA.calls.mount, 1);
  assert.equal(engA.isMounted(), true);
  assert.equal(engA.calls.applyRecipe.length, 0, 'Initial mount should not redundantly call applyRecipe');
  assert.equal(engA.getRecipe().surface.palette, 'pastel-velvet');
  assert.equal(engA.getRecipe().persona, 'claude');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].meta.reason, 'mount');
  assert.equal(contrasts.length, 1);
  assert.equal(contrasts[0].ok, true);

  // Reactive signal updates: theme + mode + status + unmatched modelHint + zen
  setTheme('one-dark-pro');
  setMode('light');
  setStatus('thinking');
  setModel('Custom Internal LLM');
  setZen(true);

  assert.equal(engA.getRecipe().mode, 'light');
  assert.equal(engA.getRecipe().status, 'thinking');
  assert.equal(engA.getRecipe().persona, 'auto');
  assert.equal(engA.calls.refresh.at(-1).persona, 'Custom Internal LLM');
  assert.equal(engA.isZen(), true);
  assert.ok(contrasts.at(-1).ok);

  // Switch back to matched persona and confirm stale modelHint is cleared
  setModel('Gemini 2.5');
  assert.equal(engA.getRecipe().persona, 'gemini');
  assert.equal(engA.calls.refresh.at(-1).persona, undefined);

  // onCleanup destroys cleanly and prevents further updates
  const applyCountBeforeDispose = engA.calls.applyRecipe.length;
  solidA.dispose();
  assert.equal(engA.calls.destroy, 1);
  assert.equal(engA.isMounted(), false);
  setTheme('starship');
  assert.equal(engA.calls.applyRecipe.length, applyCountBeforeDispose);

  // 3B. `createAgentBubbles` primitive with JSX `ref` + imperative controls + `onCleanup`
  const solidB = createMockSolidRuntime();
  const factoryB = createMockEngineFactory();
  const [primTheme, setPrimTheme] = solidB.createSignal('dracula-prism');
  const [primMode, setPrimMode] = solidB.createSignal('dark');

  const bubbles = createAgentBubbles(
    () => ({ theme: primTheme(), mode: primMode(), mascot: 'builtin-svg' }),
    solidB.api,
    { createBubbleEngine: factoryB.createBubbleEngine },
  );

  // Before ref attaches, SSR/pre-mount holds recipe without creating an engine
  assert.equal(factoryB.instances.length, 0);
  assert.equal(bubbles.getRecipe().surface.palette, 'liquid-glass');
  assert.equal(bubbles.getContrast().ok, true);

  const rootB = createFakeDomElement();
  bubbles.ref(rootB);
  assert.equal(factoryB.instances.length, 1);
  const engB = factoryB.instances[0];
  assert.equal(engB.calls.mount, 1);

  setPrimTheme('everforest-moss');
  setPrimMode('light');
  assert.equal(bubbles.getRecipe().surface.palette, 'firefly-forest');
  assert.equal(bubbles.getRecipe().mode, 'light');

  // Imperative methods
  bubbles.setStatus('done');
  assert.equal(bubbles.getRecipe().status, 'done');
  bubbles.setModel('openai/gpt-4o');
  assert.equal(bubbles.getRecipe().persona, 'chatgpt');
  assert.equal(bubbles.toggleZen(), true);
  assert.equal(bubbles.isZen(), true);

  solidB.dispose();
  assert.equal(engB.calls.destroy, 1);
  assert.equal(bubbles.getEngine(), null);

  // 3C. `createAgentBubbles` explicit reactive `container` accessor + container swap
  const solidSwap = createMockSolidRuntime();
  const factorySwap = createMockEngineFactory();
  const host1 = createFakeDomElement();
  const host2 = createFakeDomElement();
  const [hostSig, setHostSig] = solidSwap.createSignal(host1);
  const swapPrimitive = createAgentBubbles(
    () => ({ container: hostSig(), theme: 'tokyo-night-storm', mode: 'dark' }),
    solidSwap.api,
    { createBubbleEngine: factorySwap.createBubbleEngine },
  );
  assert.equal(factorySwap.instances.length, 1);
  assert.equal(factorySwap.instances[0].root, host1);
  setHostSig(host2);
  assert.equal(factorySwap.instances.length, 2);
  assert.equal(factorySwap.instances[0].calls.destroy, 1);
  assert.equal(factorySwap.instances[1].root, host2);
  solidSwap.dispose();
  assert.equal(factorySwap.instances[1].calls.destroy, 1);
  assert.equal(swapPrimitive.getEngine(), null);

  // Configure default Solid API via setSolidApi and verify convenience directive works
  const solidC = createMockSolidRuntime();
  setSolidApi(solidC.api);
  assert.doesNotThrow(() => solidDefaultDirective(null, () => ({ theme: 'imessage' })));

  // SolidJS component static verification
  const jsxPath = join(REPO_ROOT, 'examples', 'solid-starter', 'AgentBubblesChat.jsx');
  const jsxSrc = readFileSync(jsxPath, 'utf8');
  assert.match(jsxSrc, /from\s+['"]solid-js['"]/);
  assert.match(jsxSrc, /import\s+\{\s*createAgentBubblesDirective\s*\}\s+from\s+['"]\.\/createAgentBubbles\.mjs['"]/);
  assert.match(jsxSrc, /use:agentBubbles=/);
  assert.match(jsxSrc, /\bsplitProps\s*\(/);
});

// ---------------------------------------------------------------------------
// 4. Vercel AI SDK Bridge (`mapAiSdkStatus`, `inferModelPersona`, `attachAiSdkChat`)
// ---------------------------------------------------------------------------

test('Vercel AI SDK bridge maps statuses, infers all personas safely, and drives attachAiSdkChat lifecycle cleanly', () => {
  assert.deepEqual(AI_SDK_STATUSES, ['submitted', 'streaming', 'ready', 'error']);

  // Status mapping (Vercel AI SDK v4/v5 -> canonical Agent Bubbles AgentStatus)
  assert.equal(mapAiSdkStatus('submitted'), 'thinking');
  assert.equal(mapAiSdkStatus('streaming'), 'thinking');
  assert.equal(mapAiSdkStatus('ready'), 'idle');
  assert.equal(mapAiSdkStatus('ready', { justFinished: true }), 'done');
  assert.equal(mapAiSdkStatus('error'), 'error');

  // Aliases, legacy boolean isLoading, casing, and unknown fallback
  assert.equal(mapAiSdkStatus('  STREAMING  '), 'thinking');
  assert.equal(mapAiSdkStatus('responding'), 'thinking');
  assert.equal(mapAiSdkStatus('loading'), 'thinking');
  assert.equal(mapAiSdkStatus('done'), 'done');
  assert.equal(mapAiSdkStatus('failed'), 'error');
  assert.equal(mapAiSdkStatus(true), 'thinking');
  assert.equal(mapAiSdkStatus(false), 'idle');
  assert.equal(mapAiSdkStatus(false, { justFinished: true }), 'done');
  assert.equal(mapAiSdkStatus(null), 'idle');
  assert.equal(mapAiSdkStatus(undefined), 'idle');
  assert.equal(mapAiSdkStatus('unexpected-status'), 'idle');

  // Granular SDK status normalizer
  assert.equal(normalizeAiSdkStatus('submitted'), 'submitted');
  assert.equal(normalizeAiSdkStatus('streaming'), 'streaming');
  assert.equal(normalizeAiSdkStatus('ready'), 'ready');
  assert.equal(normalizeAiSdkStatus('error'), 'error');
  assert.equal(normalizeAiSdkStatus(true), 'streaming');
  assert.equal(normalizeAiSdkStatus(false), 'ready');

  // Model persona inference across all 7 personas, provider prefixes, gateways, and objects
  const personaCases = [
    ['anthropic/claude-sonnet-4-5', 'claude'],
    ['claude-3-7-sonnet-20250219', 'claude'],
    ['openrouter/anthropic/claude-opus-4', 'claude'],
    ['openai/gpt-4o', 'chatgpt'],
    ['openai:o3-mini', 'chatgpt'],
    ['gpt-4.1-mini', 'chatgpt'],
    ['google/gemini-2.5-pro', 'gemini'],
    ['gemini-2.5-flash', 'gemini'],
    ['deepseek/deepseek-reasoner', 'deepseek'],
    ['deepseek-r1', 'deepseek'],
    ['xai/grok-3-mini', 'grok'],
    ['alibaba/qwen-2.5-72b', 'qwen'],
    ['moonshot/kimi-k2', 'kimi'],
    [{ modelId: 'openai/gpt-4o-mini' }, 'chatgpt'],
    [{ id: 'anthropic/claude-haiku-3-5' }, 'claude'],
  ];
  for (const [input, expected] of personaCases) {
    assert.equal(inferModelPersona(input), expected, `Expected ${JSON.stringify(input)} -> ${expected}`);
  }

  // Custom model bindings + custom fallback + adversarial/prototype-pollution inputs
  assert.equal(
    inferModelPersona('acme/nebula-7b', {
      modelBindings: [{ id: 'nebula', match: ['nebula'] }],
    }),
    'nebula',
  );
  assert.equal(inferModelPersona('unknown-model-xyz', { fallback: 'claude' }), 'claude');
  assert.equal(inferModelPersona('unknown-model-xyz', { fallback: null }), null);
  for (const hostile of ['__proto__', 'constructor', 'prototype', '', null, undefined, 42]) {
    assert.equal(inferModelPersona(hostile), 'gemini');
  }

  // Pure SSR option resolver
  const ssrOptions = resolveAiSdkChatOptions({
    theme: 'tokyo-night-storm',
    mode: 'dark',
    model: 'openai/gpt-4o',
    status: 'streaming',
  });
  assert.equal(ssrOptions.sdkStatus, 'streaming');
  assert.equal(ssrOptions.engineStatus, 'thinking');
  assert.equal(ssrOptions.persona, 'chatgpt');
  assert.equal(ssrOptions.recipe.surface.palette, 'cyber');

  // SSR null container returns safe no-op handle
  const ssrHandle = attachAiSdkChat(null, { theme: 'catppuccin-mocha', status: 'ready' });
  assert.equal(ssrHandle.engine, null);
  assert.equal(ssrHandle.getStatus().sdkStatus, 'ready');
  assert.equal(ssrHandle.auditContrast().ok, true);
  ssrHandle.destroy();

  // Full mock-engine attachAiSdkChat lifecycle with live-turn & host attribute restoration
  const factory = createMockEngineFactory();
  const container = createFakeDomElement({ 'data-ab-ai-sdk-status': 'pre-existing' });
  const turn1 = createFakeDomElement({ 'data-ab-role': 'assistant', 'data-ab-message-id': 'm1' });
  const turn2 = createFakeDomElement({ 'data-ab-role': 'assistant', 'data-ab-message-id': 'm2' });
  container.children.push(turn1, turn2);

  const statusEvents = [];
  const contrastReports = [];

  const bridge = attachAiSdkChat(
    container,
    {
      theme: 'catppuccin-mocha',
      mode: 'dark',
      model: 'anthropic/claude-sonnet-4-5',
      status: 'ready',
      mascot: 'builtin-svg',
      onStatusChange: evt => statusEvents.push(evt),
      onContrast: report => contrastReports.push(report),
    },
    { createBubbleEngine: factory.createBubbleEngine },
  );

  assert.equal(factory.instances.length, 1);
  const eng = factory.instances[0];
  assert.equal(eng.calls.mount, 1);
  assert.equal(container.getAttribute('data-ab-ai-sdk-status'), 'ready');
  assert.equal(container.getAttribute('data-ab-streaming'), null);
  assert.equal(turn1.getAttribute('data-ab-live-turn'), null);
  assert.equal(turn2.getAttribute('data-ab-live-turn'), null);
  assert.equal(contrastReports.at(-1).ok, true);

  // Transition: ready -> submitted -> streaming -> ready -> error
  assert.equal(bridge.setSdkStatus('submitted', { liveTurnId: 'm2' }), 'thinking');
  assert.equal(container.getAttribute('data-ab-ai-sdk-status'), 'submitted');
  assert.equal(container.getAttribute('data-ab-streaming'), 'true');
  assert.equal(turn1.getAttribute('data-ab-live-turn'), null);
  assert.equal(turn2.getAttribute('data-ab-live-turn'), 'true');

  assert.equal(bridge.setSdkStatus('streaming', { liveTurnId: 'm2' }), 'thinking');
  assert.equal(container.getAttribute('data-ab-ai-sdk-status'), 'streaming');
  assert.equal(container.getAttribute('data-ab-streaming'), 'true');
  assert.equal(turn2.getAttribute('data-ab-live-turn'), 'true');

  assert.equal(bridge.setSdkStatus('ready', { liveTurnId: 'm2' }), 'idle');
  assert.equal(container.getAttribute('data-ab-ai-sdk-status'), 'ready');
  assert.equal(container.getAttribute('data-ab-streaming'), null);
  assert.equal(turn2.getAttribute('data-ab-live-turn'), null);

  assert.equal(bridge.setSdkStatus('error', { liveTurnId: 'm2' }), 'error');
  assert.equal(container.getAttribute('data-ab-ai-sdk-status'), 'error');
  assert.equal(container.getAttribute('data-ab-streaming'), null);
  assert.equal(turn2.getAttribute('data-ab-live-turn'), 'true');

  assert.deepEqual(
    statusEvents.map(e => `${e.sdkStatus}:${e.engineStatus}`),
    ['submitted:thinking', 'streaming:thinking', 'ready:idle', 'error:error'],
  );

  // Sync model, theme, mode, zen cleanly
  bridge.sync({
    theme: 'one-dark-pro',
    mode: 'light',
    model: 'deepseek/deepseek-reasoner',
    status: 'ready',
    zen: true,
  });
  assert.equal(bridge.getRecipe().mode, 'light');
  assert.equal(bridge.getRecipe().persona, 'deepseek');
  assert.equal(bridge.getRecipe().status, 'idle');
  assert.equal(eng.isZen(), true);

  // Destroy restores original host attributes and cleans up once
  bridge.destroy();
  assert.equal(eng.calls.destroy, 1);
  assert.equal(bridge.engine, null);
  assert.equal(container.getAttribute('data-ab-ai-sdk-status'), 'pre-existing');
  assert.equal(container.getAttribute('data-ab-streaming'), null);
  bridge.destroy();
  assert.equal(eng.calls.destroy, 1);

  // Static structure verification on ChatDemo.jsx
  const demoJsxPath = join(REPO_ROOT, 'examples', 'vercel-ai-sdk-starter', 'ChatDemo.jsx');
  const demoJsx = readFileSync(demoJsxPath, 'utf8');
  assert.match(demoJsx, /^'use client';\r?\n/);
  assert.match(demoJsx, /from\s+['"]@ai-sdk\/react['"]/);
  assert.match(demoJsx, /from\s+['"]\.\/aiSdkBridge\.mjs['"]/);
  assert.match(demoJsx, /\battachAiSdkChat\s*\(/);
  assert.match(demoJsx, /\bmapAiSdkStatus\s*\(/);
  assert.match(demoJsx, /\binferModelPersona\s*\(/);
});

// ---------------------------------------------------------------------------
// 5. 100% Link Integrity Across examples/README.md + All 3 New Starter READMEs
// ---------------------------------------------------------------------------

test('examples/README.md and all 3 new starter READMEs have 100% valid relative links and complete catalog coverage', () => {
  const readmes = [
    'examples/README.md',
    'examples/nextjs-app-router/README.md',
    'examples/solid-starter/README.md',
    'examples/vercel-ai-sdk-starter/README.md',
  ];

  const linkRe = /\[[^\]]+\]\(([^)\s#]+)(?:#[^)\s]*)?\)/g;

  for (const relReadme of readmes) {
    const absReadme = join(REPO_ROOT, relReadme);
    assert.ok(existsSync(absReadme), `Missing README: ${relReadme}`);
    const content = readFileSync(absReadme, 'utf8');
    let linkCount = 0;
    let match;
    while ((match = linkRe.exec(content))) {
      const target = match[1];
      if (/^[\w+.-]+:/.test(target)) continue;
      linkCount += 1;
      const resolvedTarget = resolve(dirname(absReadme), target);
      assert.ok(
        existsSync(resolvedTarget),
        `${relReadme}: broken relative link "${target}" -> ${resolvedTarget}`,
      );
    }
    assert.ok(linkCount >= 3, `${relReadme}: expected at least 3 verified relative links, found ${linkCount}`);
  }

  // Verify master examples/README.md links ALL 13 official example entries
  const masterReadme = readFileSync(join(REPO_ROOT, 'examples', 'README.md'), 'utf8');
  const requiredCatalogEntries = [
    'web-embed',
    'web-component-demo',
    'react-starter',
    'nextjs-app-router',
    'vercel-ai-sdk-starter',
    'vue-starter',
    'svelte-starter',
    'solid-starter',
    'astro-starter',
    'tailwind-v4-starter',
    'open-webui-theme',
    'recipes/',
    'codex-theme-host-integration.mjs',
  ];
  for (const entry of requiredCatalogEntries) {
    assert.ok(
      masterReadme.includes(`./${entry}`),
      `examples/README.md missing catalog link for "./${entry}"`,
    );
  }
});

// ---------------------------------------------------------------------------
// 6. Headless Chromium E2E: Vercel AI SDK Streaming Demo & Real-DOM SolidJS Probe
// ---------------------------------------------------------------------------

test('Headless Chromium E2E: vercel-ai-sdk-starter/index.html streaming lifecycle, persona routing, error recovery, and real-DOM SolidJS cleanup with 0 errors', browserRequired, async t => {
  const baseUrl = await startStaticRepoServer(t);
  const url = `${baseUrl}/examples/vercel-ai-sdk-starter/index.html`;
  const { evaluate, waitFor, errors } = await openTestPage(t, url, { monitor: true });

  await waitFor(`document.getElementById('chat-stage')?.getAttribute('data-ab-runtime') === 'mounted'`);

  // 1. Verify initial mounted state
  const initial = await evaluate(`(() => {
    const stage = document.getElementById('chat-stage');
    const contrast = document.getElementById('contrast-badge');
    return {
      runtime: stage.getAttribute('data-ab-runtime'),
      skin: stage.getAttribute('data-ab-skin'),
      mode: stage.getAttribute('data-ab-mode'),
      status: stage.getAttribute('data-ab-status'),
      sdkStatus: stage.getAttribute('data-ab-ai-sdk-status'),
      streaming: stage.getAttribute('data-ab-streaming'),
      persona: stage.getAttribute('data-ab-persona'),
      managedCount: stage.querySelectorAll('[data-ab-managed="true"]').length,
      contrastOk: contrast.dataset.ok,
    };
  })()`);

  assert.equal(initial.runtime, 'mounted');
  assert.equal(initial.skin, 'qq-chibi');
  assert.equal(initial.mode, 'dark');
  assert.equal(initial.status, 'idle');
  assert.equal(initial.sdkStatus, 'ready');
  assert.equal(initial.streaming, null);
  assert.equal(initial.persona, 'claude');
  assert.ok(initial.managedCount > 0, 'Expected live Agent Bubbles managed slots');
  assert.equal(initial.contrastOk, 'true');

  // 2. Drive simulated streaming (`submitted` -> `streaming` -> `ready`) and inspect every phase
  const afterSubmitted = await evaluate(`(() => {
    window.__AGENT_BUBBLES_VERCEL_DEMO__.runSimulatedStream(
      'Stream a deterministic test response.',
      { submittedDelayMs: 140, chunkDelayMs: 45 },
    );
    const stage = document.getElementById('chat-stage');
    const liveTurns = Array.from(stage.querySelectorAll('[data-ab-role="assistant"][data-ab-live-turn="true"]'));
    return {
      status: stage.getAttribute('data-ab-status'),
      sdkStatus: stage.getAttribute('data-ab-ai-sdk-status'),
      streaming: stage.getAttribute('data-ab-streaming'),
      liveTurnCount: liveTurns.length,
      sdkPill: document.getElementById('sdk-status-pill').textContent,
      abPill: document.getElementById('ab-status-pill').textContent,
      stopDisabled: document.getElementById('stop-stream-btn').disabled,
    };
  })()`);

  assert.equal(afterSubmitted.status, 'thinking');
  assert.equal(afterSubmitted.sdkStatus, 'submitted');
  assert.equal(afterSubmitted.streaming, 'true');
  assert.equal(afterSubmitted.liveTurnCount, 1);
  assert.equal(afterSubmitted.sdkPill, 'SDK: submitted');
  assert.equal(afterSubmitted.abPill, 'Engine: thinking');
  assert.equal(afterSubmitted.stopDisabled, false);

  await waitFor(`document.getElementById('chat-stage')?.getAttribute('data-ab-ai-sdk-status') === 'streaming'`);

  const duringStreaming = await evaluate(`(() => {
    const stage = document.getElementById('chat-stage');
    const liveTurns = Array.from(stage.querySelectorAll('[data-ab-role="assistant"][data-ab-live-turn="true"]'));
    return {
      status: stage.getAttribute('data-ab-status'),
      sdkStatus: stage.getAttribute('data-ab-ai-sdk-status'),
      streaming: stage.getAttribute('data-ab-streaming'),
      liveTurnCount: liveTurns.length,
    };
  })()`);

  assert.equal(duringStreaming.status, 'thinking');
  assert.equal(duringStreaming.sdkStatus, 'streaming');
  assert.equal(duringStreaming.streaming, 'true');
  assert.equal(duringStreaming.liveTurnCount, 1);

  await waitFor(`document.getElementById('chat-stage')?.getAttribute('data-ab-ai-sdk-status') === 'ready'`);

  const afterReady = await evaluate(`(() => {
    const stage = document.getElementById('chat-stage');
    const turns = Array.from(stage.querySelectorAll('[data-ab-role="assistant"]'));
    const lastTurn = turns.at(-1);
    const liveTurns = Array.from(stage.querySelectorAll('[data-ab-role="assistant"][data-ab-live-turn="true"]'));
    const historyPhases = window.__AGENT_BUBBLES_VERCEL_DEMO__.state.history.map(h => h.sdkStatus);
    return {
      status: stage.getAttribute('data-ab-status'),
      sdkStatus: stage.getAttribute('data-ab-ai-sdk-status'),
      streaming: stage.getAttribute('data-ab-streaming'),
      liveTurnCount: liveTurns.length,
      chunks: window.__AGENT_BUBBLES_VERCEL_DEMO__.state.chunks,
      lastText: lastTurn.textContent,
      historyPhases,
      stopDisabled: document.getElementById('stop-stream-btn').disabled,
    };
  })()`);

  assert.equal(afterReady.status, 'idle');
  assert.equal(afterReady.sdkStatus, 'ready');
  assert.equal(afterReady.streaming, null);
  assert.equal(afterReady.liveTurnCount, 0);
  assert.equal(afterReady.chunks, 5);
  assert.match(afterReady.lastText, /Streaming live chunks over the Vercel AI SDK bridge/);
  assert.deepEqual(afterReady.historyPhases.slice(-3), ['submitted', 'streaming', 'ready']);
  assert.equal(afterReady.stopDisabled, true);

  // 3. Test persona routing, theme switch, Light mode, Zen toggle, and Error state + recovery
  const afterControlsAndError = await evaluate(`(() => {
    const modelSel = document.getElementById('model-select');
    modelSel.value = 'openai/gpt-4o';
    modelSel.dispatchEvent(new Event('change'));
    const chatgptPersona = document.getElementById('chat-stage').getAttribute('data-ab-persona');

    modelSel.value = 'deepseek/deepseek-reasoner';
    modelSel.dispatchEvent(new Event('change'));
    const deepseekPersona = document.getElementById('chat-stage').getAttribute('data-ab-persona');

    const themeSel = document.getElementById('theme-select');
    themeSel.value = 'tokyo-rain';
    themeSel.dispatchEvent(new Event('change'));
    document.getElementById('mode-toggle').click();
    document.getElementById('simulate-error-btn').click();

    const stage = document.getElementById('chat-stage');
    return {
      chatgptPersona,
      deepseekPersona,
      palette: stage.getAttribute('data-ab-palette'),
      mode: stage.getAttribute('data-ab-mode'),
      status: stage.getAttribute('data-ab-status'),
      sdkStatus: stage.getAttribute('data-ab-ai-sdk-status'),
      errorBannerHidden: document.getElementById('error-banner').hidden,
      contrastOk: document.getElementById('contrast-badge').dataset.ok,
    };
  })()`);

  assert.equal(afterControlsAndError.chatgptPersona, 'chatgpt');
  assert.equal(afterControlsAndError.deepseekPersona, 'deepseek');
  assert.equal(afterControlsAndError.palette, 'tokyo-rain');
  assert.equal(afterControlsAndError.mode, 'light');
  assert.equal(afterControlsAndError.status, 'error');
  assert.equal(afterControlsAndError.sdkStatus, 'error');
  assert.equal(afterControlsAndError.errorBannerHidden, false);
  assert.equal(afterControlsAndError.contrastOk, 'true');

  // 3B. Click Retry to recover cleanly from error -> streaming -> ready, and test composer submit + Zen
  await evaluate(`(() => {
    document.getElementById('retry-btn').click();
  })()`);
  await waitFor(`document.getElementById('chat-stage')?.getAttribute('data-ab-ai-sdk-status') === 'ready'`);

  const afterRecovery = await evaluate(`(() => {
    const stage = document.getElementById('chat-stage');
    document.getElementById('zen-toggle').click();
    const zenOn = stage.getAttribute('data-ab-zen');
    document.getElementById('zen-toggle').click();
    const zenOff = stage.getAttribute('data-ab-zen');
    const msg = document.getElementById('message');
    msg.textContent = 'Composer prompt check';
    msg.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('send-btn').click();
    return {
      statusAfterRetry: stage.getAttribute('data-ab-status'),
      sdkStatusAfterSend: stage.getAttribute('data-ab-ai-sdk-status'),
      errorBannerHidden: document.getElementById('error-banner').hidden,
      zenOn,
      zenOff,
      composerCleared: msg.textContent === '',
    };
  })()`);

  assert.equal(afterRecovery.statusAfterRetry, 'thinking');
  assert.equal(afterRecovery.sdkStatusAfterSend, 'submitted');
  assert.equal(afterRecovery.errorBannerHidden, true);
  assert.equal(afterRecovery.zenOn, 'true');
  assert.equal(afterRecovery.zenOff, null);
  assert.equal(afterRecovery.composerCleared, true);

  await waitFor(`document.getElementById('chat-stage')?.getAttribute('data-ab-ai-sdk-status') === 'ready'`);
  const afterComposerStream = await evaluate(`(() => ({
    status: document.getElementById('chat-stage').getAttribute('data-ab-status'),
    userCount: document.querySelectorAll('#transcript [data-ab-role="user"]').length,
    noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth,
  }))()`);
  assert.equal(afterComposerStream.status, 'idle');
  assert.ok(afterComposerStream.userCount >= 3);
  assert.equal(afterComposerStream.noHorizontalOverflow, true);

  // 4. Real-DOM SolidJS directive + attachAiSdkChat teardown leak verification
  const realDomLifecycle = await evaluate(`(async () => {
    const { createAgentBubblesDirective } = await import('/examples/solid-starter/createAgentBubbles.mjs');
    const { attachAiSdkChat } = await import('/examples/vercel-ai-sdk-starter/aiSdkBridge.mjs');

    // Minimal Solid reactive runtime in-browser
    let current = null;
    const cleanups = [];
    const createSignal = init => {
      let val = init;
      const subs = new Set();
      return [
        () => { if (current) subs.add(current); return val; },
        next => { val = next; for (const fn of [...subs]) fn(); },
      ];
    };
    const createEffect = fn => {
      const run = () => { const prev = current; current = run; try { fn(); } finally { current = prev; } };
      run();
    };
    const onCleanup = cb => cleanups.push(cb);

    const host = document.createElement('section');
    host.style.position = 'relative';
    host.style.isolation = 'isolate';
    const user = document.createElement('div');
    user.setAttribute('data-ab-role', 'user');
    user.textContent = 'Solid probe';
    const assistant = document.createElement('article');
    assistant.setAttribute('data-ab-role', 'assistant');
    assistant.setAttribute('data-ab-badge-host', 'true');
    assistant.textContent = 'Solid response';
    host.append(user, assistant);
    document.body.append(host);

    const [theme, setTheme] = createSignal('catppuccin-mocha');
    const [status, setStatus] = createSignal('idle');
    const directive = createAgentBubblesDirective({ createEffect, onCleanup });
    directive(host, () => ({ theme: theme(), mode: 'dark', status: status(), mascot: 'builtin-svg' }));

    const solidMounted = {
      runtime: host.getAttribute('data-ab-runtime'),
      skin: host.getAttribute('data-ab-skin'),
      managed: host.querySelectorAll('[data-ab-managed="true"]').length,
    };

    setTheme('everforest-moss');
    setStatus('thinking');
    const solidUpdated = {
      palette: host.getAttribute('data-ab-palette'),
      status: host.getAttribute('data-ab-status'),
    };

    while (cleanups.length) cleanups.pop()();
    const solidCleaned = {
      runtime: host.getAttribute('data-ab-runtime'),
      managed: host.querySelectorAll('[data-ab-managed="true"]').length,
      slots: host.querySelectorAll('[data-ab-slot]').length,
      vars: Array.from(host.style).filter(p => p.startsWith('--ab-')).length,
    };

    // Reuse host to verify attachAiSdkChat clean destroy & attribute restoration
    const bridge2 = attachAiSdkChat(host, { theme: 'one-dark-pro', mode: 'dark', model: 'google/gemini-2.5-pro', status: 'streaming', mascot: 'builtin-svg' });
    const bridgeMounted = {
      status: host.getAttribute('data-ab-status'),
      sdkStatus: host.getAttribute('data-ab-ai-sdk-status'),
      streaming: host.getAttribute('data-ab-streaming'),
      persona: host.getAttribute('data-ab-persona'),
    };
    bridge2.destroy();
    const bridgeCleaned = {
      runtime: host.getAttribute('data-ab-runtime'),
      sdkStatus: host.getAttribute('data-ab-ai-sdk-status'),
      streaming: host.getAttribute('data-ab-streaming'),
      managed: host.querySelectorAll('[data-ab-managed="true"]').length,
      vars: Array.from(host.style).filter(p => p.startsWith('--ab-')).length,
    };

    host.remove();
    return { solidMounted, solidUpdated, solidCleaned, bridgeMounted, bridgeCleaned };
  })()`);

  assert.equal(realDomLifecycle.solidMounted.runtime, 'mounted');
  assert.equal(realDomLifecycle.solidMounted.skin, 'qq-chibi');
  assert.ok(realDomLifecycle.solidMounted.managed > 0);
  assert.equal(realDomLifecycle.solidUpdated.palette, 'firefly-forest');
  assert.equal(realDomLifecycle.solidUpdated.status, 'thinking');
  assert.equal(realDomLifecycle.solidCleaned.runtime, null);
  assert.equal(realDomLifecycle.solidCleaned.managed, 0);
  assert.equal(realDomLifecycle.solidCleaned.slots, 0);
  assert.equal(realDomLifecycle.solidCleaned.vars, 0);

  assert.equal(realDomLifecycle.bridgeMounted.status, 'thinking');
  assert.equal(realDomLifecycle.bridgeMounted.sdkStatus, 'streaming');
  assert.equal(realDomLifecycle.bridgeMounted.streaming, 'true');
  assert.equal(realDomLifecycle.bridgeMounted.persona, 'gemini');
  assert.equal(realDomLifecycle.bridgeCleaned.runtime, null);
  assert.equal(realDomLifecycle.bridgeCleaned.sdkStatus, null);
  assert.equal(realDomLifecycle.bridgeCleaned.streaming, null);
  assert.equal(realDomLifecycle.bridgeCleaned.managed, 0);
  assert.equal(realDomLifecycle.bridgeCleaned.vars, 0);

  assert.deepEqual(errors, [], `Expected zero console/HTTP/CSP errors, got: ${JSON.stringify(errors)}`);
});

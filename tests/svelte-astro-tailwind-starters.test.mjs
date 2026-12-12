import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { normalizeRecipe } from '../src/core/recipe.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import {
  agentBubbles,
  createAgentBubblesAction,
  resolveSvelteBubbleOptions,
} from '../examples/svelte-starter/agentBubblesAction.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const TAILWIND_CLI = join(REPO_ROOT, 'examples', 'tailwind-v4-starter', 'generate-tokens.mjs');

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

function makeTempDir(t, prefix = 'ab-wave8-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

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

function createFakeDomRoot() {
  return {
    ownerDocument: { defaultView: {} },
    querySelectorAll: () => [],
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
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(full)] || 'application/octet-stream' });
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
// 1. Browser-Safety, Zero-CDN, and Security/A11y Audit for Client Files
// ---------------------------------------------------------------------------

test('agentBubblesAction.mjs and tailwind-v4-starter/index.html have zero node:* imports, zero CDNs, and clean security/a11y', () => {
  const graph = walkBrowserGraph(['examples/svelte-starter/agentBubblesAction.mjs']);
  assert.ok(graph.visited.has('examples/svelte-starter/agentBubblesAction.mjs'));
  assert.ok(graph.visited.has('src/core/engine.mjs'));
  assert.ok(graph.visited.has('src/core/contrast.mjs'));
  assert.deepEqual(graph.missingImports, [], `Missing local imports: ${JSON.stringify(graph.missingImports)}`);
  assert.deepEqual(graph.nodeViolations, [], `Unexpected node:* imports: ${JSON.stringify(graph.nodeViolations)}`);

  const htmlRel = 'examples/tailwind-v4-starter/index.html';
  const htmlAbs = join(REPO_ROOT, htmlRel);
  const html = readFileSync(htmlAbs, 'utf8');

  // Zero CDN URLs
  assert.doesNotMatch(
    html,
    /(?:src|href)\s*=\s*["'](?:https?:)?\/\/|from\s+["']https?:\/\//i,
    'Tailwind v4 starter demo must be 100% zero-CDN',
  );

  // Zero dangerous DOM/eval sinks
  assert.doesNotMatch(
    html,
    /\.(?:innerHTML|outerHTML)\s*[+]?=|\.insertAdjacentHTML\s*\(|\bdocument\.write(?:ln)?\s*\(|\beval\s*\(|\b(?:new\s+)?Function\s*\(/,
    'Tailwind v4 starter demo must avoid unsafe DOM/eval sinks',
  );

  // Extract inline module script imports and walk their full transitive ESM graph
  const moduleScripts = [...html.matchAll(/<script\b[^>]*type=["']module["'][^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(moduleScripts.length >= 1, 'Expected at least one inline module script');
  const demoDir = dirname(htmlAbs);
  const demoEntryImports = [];
  for (const [, scriptBody] of moduleScripts) {
    for (const spec of extractSpecifiers(scriptBody)) {
      assert.equal(spec.startsWith('node:'), false, `Inline script must not import ${spec}`);
      if (spec.startsWith('.')) {
        demoEntryImports.push(relative(REPO_ROOT, resolve(demoDir, spec)).replaceAll('\\', '/'));
      }
    }
  }
  assert.ok(demoEntryImports.includes('src/core/native-theme.mjs'));
  assert.ok(demoEntryImports.includes('src/core/engine.mjs'));
  const demoGraph = walkBrowserGraph(demoEntryImports);
  assert.deepEqual(demoGraph.missingImports, []);
  assert.deepEqual(demoGraph.nodeViolations, []);

  // Accessibility basics
  assert.match(html, /<html\b[^>]*lang="en"/i);
  assert.match(html, /<title>[^<]+<\/title>/i);
  assert.match(html, /<main\b/i);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
});

// ---------------------------------------------------------------------------
// 2. Svelte 5 Action Lifecycle (SSR + Mock Engine Mount / Update / Destroy)
// ---------------------------------------------------------------------------

test('Svelte 5 agentBubbles action handles SSR safety, reactive updates, onChange/onContrast callbacks, and clean destroy', () => {
  // Pure SSR option resolver
  const resolved = resolveSvelteBubbleOptions({
    theme: 'one-dark-pro',
    mode: 'light',
    status: 'thinking',
    model: 'Claude 3.7 Sonnet',
    typingFx: 'ink-ripple',
    mascot: 'builtin-svg',
    zen: true,
  });
  assert.equal(resolved.themeId, 'one-dark-pro');
  assert.equal(resolved.recipe.mode, 'light');
  assert.equal(resolved.recipe.status, 'thinking');
  assert.equal(resolved.recipe.persona, 'claude');
  assert.equal(resolved.recipe.typingFx.effect, 'ink-ripple');
  assert.equal(resolved.recipe.mascot.assetPack, 'builtin-svg');
  assert.equal(resolved.zen, true);

  // SSR / missing DOM root returns safe no-op handle
  const ssrHandle = agentBubbles(null, { theme: 'catppuccin-mocha', mode: 'dark' });
  assert.equal(typeof ssrHandle.update, 'function');
  assert.equal(typeof ssrHandle.destroy, 'function');
  ssrHandle.update({ theme: 'tokyo-rain' });
  ssrHandle.destroy();

  // Full action lifecycle with injectable mock engine
  const factory = createMockEngineFactory();
  const action = createAgentBubblesAction({ createBubbleEngine: factory.createBubbleEngine });

  const changes = [];
  const contrasts = [];
  let mountedEngine = null;

  const root = createFakeDomRoot();
  const handle = action(root, {
    theme: 'catppuccin-mocha',
    mode: 'dark',
    status: 'idle',
    model: 'claude',
    mascot: 'builtin-svg',
    onMount: eng => {
      mountedEngine = eng;
    },
    onChange: (recipe, meta) => changes.push({ recipe, meta }),
    onContrast: report => contrasts.push(report),
  });

  assert.equal(factory.instances.length, 1);
  const eng = factory.instances[0];
  assert.equal(mountedEngine, eng);
  assert.equal(eng.calls.mount, 1);
  assert.equal(eng.isMounted(), true);
  assert.equal(eng.getRecipe().surface.palette, 'pastel-velvet');
  assert.equal(eng.calls.applyRecipe.length, 0, 'Initial mount should not call applyRecipe redundantly');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].meta.reason, 'mount');
  assert.equal(contrasts.length, 1);
  assert.equal(contrasts[0].ok, true);
  assert.ok(contrasts[0].minRatio >= 4.5);

  // Updating with identical params is a no-op
  handle.update({
    theme: 'catppuccin-mocha',
    mode: 'dark',
    status: 'idle',
    model: 'claude',
    mascot: 'builtin-svg',
    onChange: (recipe, meta) => changes.push({ recipe, meta }),
    onContrast: report => contrasts.push(report),
  });
  assert.equal(eng.calls.applyRecipe.length, 0);
  assert.equal(changes.length, 1);

  // Update across themes, mode, status, unmatched model hint, and zen
  handle.update({
    theme: 'one-dark-pro',
    mode: 'light',
    status: 'thinking',
    model: 'Custom Lab LLM',
    mascot: 'builtin-svg',
    zen: true,
    onChange: (recipe, meta) => changes.push({ recipe, meta }),
    onContrast: report => contrasts.push(report),
  });
  assert.equal(eng.calls.applyRecipe.length, 1);
  assert.equal(eng.getRecipe().mode, 'light');
  assert.equal(eng.getRecipe().status, 'thinking');
  assert.equal(eng.getRecipe().persona, 'auto');
  assert.equal(eng.calls.refresh.at(-1).persona, 'Custom Lab LLM');
  assert.equal(eng.isZen(), true);
  assert.equal(changes.length, 2);
  assert.equal(changes[1].meta.reason, 'update');
  assert.equal(contrasts.length, 2);
  assert.equal(contrasts[1].ok, true);

  // Switch back to matched model and verify stale modelHint is cleared
  handle.update({
    theme: 'everforest-moss',
    mode: 'dark',
    status: 'done',
    model: 'Gemini 2.5',
    mascot: 'builtin-svg',
    zen: false,
    onChange: (recipe, meta) => changes.push({ recipe, meta }),
    onContrast: report => contrasts.push(report),
  });
  assert.equal(eng.calls.applyRecipe.length, 2);
  assert.equal(eng.getRecipe().surface.palette, 'firefly-forest');
  assert.equal(eng.getRecipe().persona, 'gemini');
  assert.equal(eng.getRecipe().status, 'done');
  assert.equal(eng.calls.refresh.at(-1).persona, undefined);
  assert.equal(eng.isZen(), false);
  assert.equal(changes.length, 3);
  assert.equal(contrasts.length, 3);
  assert.equal(contrasts[2].ok, true);

  // Destroy cleans up once and ignores subsequent calls
  handle.destroy();
  assert.equal(eng.calls.destroy, 1);
  assert.equal(eng.isMounted(), false);
  handle.update({ theme: 'starship' });
  handle.destroy();
  assert.equal(eng.calls.applyRecipe.length, 2);
  assert.equal(eng.calls.destroy, 1);
});

// ---------------------------------------------------------------------------
// 3. Svelte 5 SFC, Astro Component Syntax, Imports, and README Link Integrity
// ---------------------------------------------------------------------------

test('AgentBubblesChat.svelte, AgentBubblesChat.astro, and all starter READMEs have valid structure, imports, and links', () => {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));

  // Svelte 5 SFC verification
  const sveltePath = join(REPO_ROOT, 'examples', 'svelte-starter', 'AgentBubblesChat.svelte');
  const svelteSource = readFileSync(sveltePath, 'utf8');
  assert.match(svelteSource, /<script>[\s\S]*<\/script>/);
  assert.match(svelteSource, /<style>[\s\S]*<\/style>/);
  assert.match(svelteSource, /import\s+\{\s*agentBubbles\s*\}\s+from\s+['"]\.\/agentBubblesAction\.mjs['"]/);
  assert.ok(existsSync(resolve(dirname(sveltePath), './agentBubblesAction.mjs')));
  assert.match(svelteSource, /\$props\s*\(/, 'AgentBubblesChat.svelte must use Svelte 5 $props rune');
  assert.match(svelteSource, /\$effect\s*\(/, 'AgentBubblesChat.svelte must use Svelte 5 $effect rune');
  assert.match(svelteSource, /\$state\s*\(/, 'AgentBubblesChat.svelte must use Svelte 5 $state rune');
  assert.match(svelteSource, /\$derived\s*\(/, 'AgentBubblesChat.svelte must use Svelte 5 $derived rune');
  assert.match(svelteSource, /use:agentBubbles=/, 'AgentBubblesChat.svelte must apply use:agentBubbles action');
  assert.match(svelteSource, /\{@render\s+children\?\.\(/, 'AgentBubblesChat.svelte must render Svelte 5 children snippet');
  assert.doesNotMatch(svelteSource, /from\s+['"]node:/, 'Svelte component must have zero node:* imports');

  // Astro Island component verification
  const astroPath = join(REPO_ROOT, 'examples', 'astro-starter', 'AgentBubblesChat.astro');
  const astroSource = readFileSync(astroPath, 'utf8');
  const frontmatterMatch = /^---\n([\s\S]*?)\n---/m.exec(astroSource);
  assert.ok(frontmatterMatch, 'AgentBubblesChat.astro must have valid --- frontmatter delimiters');
  const frontmatter = frontmatterMatch[1];
  assert.match(frontmatter, /export\s+interface\s+Props\s*\{/);
  for (const propName of ['theme', 'mode', 'typingFx', 'mascot', 'zen']) {
    assert.match(frontmatter, new RegExp(`\\b${propName}\\?:`), `Astro Props interface missing "${propName}"`);
  }
  assert.match(frontmatter, /\bAstro\.props\b/);
  assert.match(astroSource, /<agent-bubbles-chat\b[\s\S]*?<slot\s*\/>[\s\S]*?<\/agent-bubbles-chat>/);
  assert.match(astroSource, /typing-fx=\{typingFx\}/);
  assert.match(astroSource, /import\s+['"]agent-bubbles\/theme\.css['"]/);
  assert.match(astroSource, /import\s+['"]agent-bubbles\/web-component['"]/);
  assert.ok(Object.hasOwn(pkg.exports, './theme.css'), 'package.json exports must expose ./theme.css');
  assert.ok(Object.hasOwn(pkg.exports, './web-component'), 'package.json exports must expose ./web-component');
  assert.doesNotMatch(astroSource, /from\s+['"]node:/, 'Astro component must have zero node:* imports');

  // Verify every internal relative markdown link across all 3 new READMEs resolves on disk
  const readmes = [
    'examples/svelte-starter/README.md',
    'examples/astro-starter/README.md',
    'examples/tailwind-v4-starter/README.md',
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
        `${relReadme}: broken internal link "${target}" -> ${resolvedTarget}`,
      );
    }
    assert.ok(linkCount >= 2, `${relReadme}: expected at least 2 verified internal links`);
  }
});

// ---------------------------------------------------------------------------
// 4. Tailwind CSS v4 Token Generator CLI (execFileSync + Security Checks)
// ---------------------------------------------------------------------------

test('examples/tailwind-v4-starter/generate-tokens.mjs generates valid @theme + :root tokens and refuses unsafe paths', t => {
  // --list enumerates all 30 built-in catalog themes
  const listOut = execFileSync(process.execPath, [TAILWIND_CLI, '--list'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.match(listOut, new RegExp(`Available Agent Bubbles themes \\(${THEME_PAGES.length}\\)`));
  for (const id of ['catppuccin-mocha', 'one-dark-pro', 'everforest-moss', 'starship', 'kyoto-autumn']) {
    assert.match(listOut, new RegExp(`\\b${id}\\b`));
  }

  // Flagship & Developer Classic sweep (explicitly includes --theme one-dark-pro --mode light)
  const cases = [
    { theme: 'one-dark-pro', mode: 'light' },
    { theme: 'catppuccin-mocha', mode: 'dark' },
    { theme: 'tokyo-night-storm', mode: 'dark' },
    { theme: 'rose-pine-moon', mode: 'dark' },
    { theme: 'nord-aurora', mode: 'dark' },
    { theme: 'gruvbox-warm', mode: 'light' },
    { theme: 'dracula-prism', mode: 'dark' },
    { theme: 'solarized-dusk', mode: 'dark' },
    { theme: 'monokai-pro', mode: 'dark' },
    { theme: 'everforest-moss', mode: 'dark' },
    { theme: 'starship', mode: 'dark' },
    { theme: 'tokyo-rain', mode: 'dark' },
    { theme: 'kyoto-autumn', mode: 'light' },
  ];

  for (const { theme, mode } of cases) {
    const css = execFileSync(
      process.execPath,
      [TAILWIND_CLI, '--theme', theme, '--mode', mode],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    assert.match(css, new RegExp(`Theme ID: ${theme}`));
    assert.match(css, /@theme\s*\{/);
    assert.match(css, /--color-chat-canvas:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--color-chat-user:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--color-chat-assistant:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--color-chat-composer:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--color-chat-accent:\s*#[0-9a-f]{6};/i);
    assert.match(css, /--radius-chat:\s*\d+px;/);
    assert.match(css, /--blur-chat:\s*\d+px;/);
    assert.match(css, new RegExp(`:root\\s*\\{[\\s\\S]*color-scheme:\\s*${mode};`));
    assert.match(css, /--ab-canvas:\s*#[0-9a-f]{6};/i);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.equal(css.includes('data:image/webp'), false, `${theme}: must not embed WebP blobs`);
    assert.doesNotMatch(css, /https?:\/\//i, `${theme}: must not reference external URLs`);

    const openBraces = (css.match(/\{/g) || []).length;
    const closeBraces = (css.match(/\}/g) || []).length;
    assert.equal(openBraces, closeBraces, `${theme}: CSS braces must be balanced`);
  }

  // --out atomic write, --slug scoping, --tailwind-only, and --recipe custom JSON
  const tempDir = makeTempDir(t, 'ab-tailwind-cli-');
  const outFile = join(tempDir, 'nested', 'one-dark-pro-light.css');
  execFileSync(
    process.execPath,
    [TAILWIND_CLI, '--theme', 'one-dark-pro', '--mode', 'light', '--slug', 'onedark-light', '--out', outFile],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  assert.equal(existsSync(outFile), true);
  const nestedFiles = readdirSync(dirname(outFile));
  assert.deepEqual(nestedFiles, ['one-dark-pro-light.css'], 'Atomic write must leave zero .tmp files');
  const written = readFileSync(outFile, 'utf8');
  assert.match(written, /@theme\s*\{/);
  assert.match(written, /\[data-theme="onedark-light"\]\s*\{/);
  assert.match(written, /color-scheme:\s*light;/);

  const tailwindOnly = execFileSync(
    process.execPath,
    [TAILWIND_CLI, '--theme', 'catppuccin-mocha', '--mode', 'dark', '--tailwind-only'],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  assert.match(tailwindOnly, /@theme\s*\{/);
  assert.doesNotMatch(tailwindOnly, /:root\s*\{/, '--tailwind-only must omit :root css-vars block');

  const customRecipePath = join(tempDir, 'custom-theme.json');
  writeFileSync(
    customRecipePath,
    JSON.stringify({
      schemaVersion: 2,
      meta: { id: 'midnight-mint', name: 'Midnight Mint' },
      basePreset: 'imessage',
      surface: { palette: 'firefly-forest', blur: 10 },
      policy: { scope: 'bubbles+composer' },
    }),
  );
  const customOut = execFileSync(
    process.execPath,
    [TAILWIND_CLI, '--recipe', customRecipePath, '--mode', 'dark'],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  assert.match(customOut, /Midnight Mint \(dark\)/);
  assert.match(customOut, /@theme\s*\{/);

  // Security: reject path traversal / prototype pollution / invalid mode
  for (const badArgs of [
    ['--theme', '../../etc/passwd'],
    ['--theme', '__proto__'],
    ['--theme', 'catppuccin-mocha', '--mode', 'sepia'],
  ]) {
    assert.throws(
      () => execFileSync(process.execPath, [TAILWIND_CLI, ...badArgs], { cwd: REPO_ROOT, stdio: 'pipe' }),
      `Expected CLI to reject invalid args: ${badArgs.join(' ')}`,
    );
  }

  // Security: refuse writing inside .app bundles (direct and via symlink)
  const fakeAppOut = join(tempDir, 'FakeEditor.app', 'Contents', 'Resources', 'chat-theme.css');
  assert.throws(
    () => execFileSync(
      process.execPath,
      [TAILWIND_CLI, '--theme', 'catppuccin-mocha', '--out', fakeAppOut],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    ),
    'Must refuse writing inside a .app bundle',
  );
  assert.equal(existsSync(fakeAppOut), false);

  const fakeAppDir = join(tempDir, 'RealTarget.app', 'Contents');
  mkdirSync(fakeAppDir, { recursive: true });
  const linkToAppDir = join(tempDir, 'innocent-link');
  symlinkSync(fakeAppDir, linkToAppDir);
  assert.throws(
    () => execFileSync(
      process.execPath,
      [TAILWIND_CLI, '--theme', 'catppuccin-mocha', '--out', join(linkToAppDir, 'tokens.css')],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    ),
    'Must refuse writing through a symlink pointing into a .app bundle',
  );
  assert.equal(existsSync(join(fakeAppDir, 'tokens.css')), false);

  // Security: refuse overwriting existing symlink and dangling symlink
  const protectedFile = join(tempDir, 'protected.css');
  writeFileSync(protectedFile, '/* untouched */');
  const existingLink = join(tempDir, 'existing-link.css');
  symlinkSync(protectedFile, existingLink);
  assert.throws(
    () => execFileSync(
      process.execPath,
      [TAILWIND_CLI, '--theme', 'one-dark-pro', '--out', existingLink],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    ),
    'Must refuse overwriting existing symlink',
  );
  assert.equal(readFileSync(protectedFile, 'utf8'), '/* untouched */');

  const danglingLink = join(tempDir, 'dangling-link.css');
  symlinkSync(join(tempDir, 'nonexistent-target.css'), danglingLink);
  assert.throws(
    () => execFileSync(
      process.execPath,
      [TAILWIND_CLI, '--theme', 'one-dark-pro', '--out', danglingLink],
      { cwd: REPO_ROOT, stdio: 'pipe' },
    ),
    'Must refuse overwriting dangling symlink',
  );
  assert.equal(existsSync(join(tempDir, 'nonexistent-target.css')), false);
});

// ---------------------------------------------------------------------------
// 5. Headless Chromium Smoke Test: Tailwind v4 Demo + Real-DOM Svelte Action
// ---------------------------------------------------------------------------

test('Headless Chromium: tailwind-v4-starter/index.html live theme switching, @theme preview, and real-DOM agentBubblesAction lifecycle with zero errors', browserRequired, async t => {
  const baseUrl = await startStaticRepoServer(t);
  const url = `${baseUrl}/examples/tailwind-v4-starter/index.html`;
  const { evaluate, waitFor, errors } = await openTestPage(t, url, { monitor: true });

  await waitFor(`document.getElementById('engine-stage')?.getAttribute('data-ab-runtime') === 'mounted'`);

  // 1. Verify initial Tailwind v4 demo render
  const initial = await evaluate(`(() => {
    const stage = document.getElementById('engine-stage');
    const code = document.getElementById('tailwind-theme-output').textContent;
    const badge = document.getElementById('contrast-badge');
    const swatches = document.querySelectorAll('#swatch-grid .swatch').length;
    const canvasVar = getComputedStyle(document.documentElement).getPropertyValue('--color-chat-canvas').trim();
    return {
      skin: stage.getAttribute('data-ab-skin'),
      mode: stage.getAttribute('data-ab-mode'),
      managedCount: stage.querySelectorAll('[data-ab-managed="true"]').length,
      hasThemeBlock: code.includes('@theme {'),
      hasCanvasToken: /--color-chat-canvas:\\s*#[0-9a-f]{6};/i.test(code),
      hasRadiusToken: /--radius-chat:\\s*\\d+px;/.test(code),
      hasThemeTitle: code.includes('Catppuccin Mocha (dark)'),
      contrastOk: badge.dataset.ok,
      swatches,
      canvasVar,
    };
  })()`);

  assert.equal(initial.skin, 'qq-chibi');
  assert.equal(initial.mode, 'dark');
  assert.ok(initial.managedCount > 0, 'Expected live engine managed slots');
  assert.equal(initial.hasThemeBlock, true);
  assert.equal(initial.hasCanvasToken, true);
  assert.equal(initial.hasRadiusToken, true);
  assert.equal(initial.hasThemeTitle, true);
  assert.equal(initial.contrastOk, 'true');
  assert.equal(initial.swatches, 12);
  assert.match(initial.canvasVar, /^#[0-9a-f]{6}$/i);

  // 2. Switch across Developer Classic & Flagship themes + Light/Dark mode + code tabs
  const afterOneDarkLight = await evaluate(`(() => {
    const select = document.getElementById('theme-select');
    select.value = 'one-dark-pro';
    select.dispatchEvent(new Event('change'));
    document.getElementById('mode-toggle').click();
    const code = document.getElementById('tailwind-theme-output').textContent;
    return {
      mode: document.getElementById('engine-stage').getAttribute('data-ab-mode'),
      canvasVar: getComputedStyle(document.documentElement).getPropertyValue('--color-chat-canvas').trim(),
      hasTitle: code.includes('One Dark Pro (light)'),
      hasThemeBlock: code.includes('@theme {'),
      contrastOk: document.getElementById('contrast-badge').dataset.ok,
    };
  })()`);

  assert.equal(afterOneDarkLight.mode, 'light');
  assert.notEqual(afterOneDarkLight.canvasVar, initial.canvasVar, 'Canvas token should update on theme/mode switch');
  assert.equal(afterOneDarkLight.hasTitle, true);
  assert.equal(afterOneDarkLight.hasThemeBlock, true);
  assert.equal(afterOneDarkLight.contrastOk, 'true');

  const afterTokyoRain = await evaluate(`(() => {
    const select = document.getElementById('theme-select');
    select.value = 'tokyo-rain';
    select.dispatchEvent(new Event('change'));
    document.getElementById('mode-toggle').click(); // back to dark
    document.getElementById('tab-css-vars').click();
    const cssVarsCode = document.getElementById('tailwind-theme-output').textContent;
    document.getElementById('tab-tailwind').click();
    const tailwindCode = document.getElementById('tailwind-theme-output').textContent;
    document.getElementById('sample-send-btn').click();
    return {
      palette: document.getElementById('engine-stage').getAttribute('data-ab-palette'),
      mode: document.getElementById('engine-stage').getAttribute('data-ab-mode'),
      cssVarsHasRoot: cssVarsCode.includes(':root {') && cssVarsCode.includes('--ab-canvas:'),
      tailwindHasTheme: tailwindCode.includes('Tokyo Rain (dark)') && tailwindCode.includes('@theme {'),
      userBubbles: document.querySelectorAll('#transcript [data-ab-role="user"]').length,
    };
  })()`);

  assert.equal(afterTokyoRain.palette, 'tokyo-rain');
  assert.equal(afterTokyoRain.mode, 'dark');
  assert.equal(afterTokyoRain.cssVarsHasRoot, true);
  assert.equal(afterTokyoRain.tailwindHasTheme, true);
  assert.equal(afterTokyoRain.userBubbles, 2);

  // 3. Real-DOM Svelte 5 action lifecycle test (`mount` -> `update` -> `destroy` leaves 0 managed DOM nodes)
  const svelteLifecycle = await evaluate(`(async () => {
    const { agentBubbles } = await import('/examples/svelte-starter/agentBubblesAction.mjs');

    const host = document.createElement('section');
    host.id = 'svelte-action-probe';
    host.style.position = 'relative';
    host.style.isolation = 'isolate';

    const user = document.createElement('div');
    user.setAttribute('data-ab-role', 'user');
    user.textContent = 'Svelte 5 action probe';

    const assistant = document.createElement('article');
    assistant.setAttribute('data-ab-role', 'assistant');
    assistant.setAttribute('data-ab-badge-host', 'true');
    assistant.textContent = 'Live action verification';

    const composer = document.createElement('form');
    composer.setAttribute('data-ab-role', 'composer');
    const textarea = document.createElement('textarea');
    composer.append(textarea);

    host.append(user, assistant, composer);
    document.body.append(host);

    const events = [];
    const reports = [];
    const onChange = (recipe, meta) => events.push({ reason: meta.reason, palette: recipe.surface.palette, mode: recipe.mode, status: recipe.status });
    const onContrast = report => reports.push({ ok: report.ok, grade: report.grade, minRatio: report.minRatio });

    const handle = agentBubbles(host, {
      theme: 'catppuccin-mocha',
      mode: 'dark',
      status: 'idle',
      model: 'claude',
      mascot: 'builtin-svg',
      onChange,
      onContrast,
    });

    const afterMount = {
      runtime: host.getAttribute('data-ab-runtime'),
      skin: host.getAttribute('data-ab-skin'),
      mode: host.getAttribute('data-ab-mode'),
      managedCount: host.querySelectorAll('[data-ab-managed="true"]').length,
      eventsCount: events.length,
      contrastOk: reports.at(-1)?.ok,
    };

    handle.update({
      theme: 'one-dark-pro',
      mode: 'light',
      status: 'thinking',
      model: 'Gemini 2.5',
      mascot: 'builtin-svg',
      zen: true,
      onChange,
      onContrast,
    });

    const afterUpdate1 = {
      skin: host.getAttribute('data-ab-skin'),
      mode: host.getAttribute('data-ab-mode'),
      status: host.getAttribute('data-ab-status'),
      persona: host.getAttribute('data-ab-persona'),
      zen: host.getAttribute('data-ab-zen'),
      managedCount: host.querySelectorAll('[data-ab-managed="true"]').length,
      eventsCount: events.length,
      contrastOk: reports.at(-1)?.ok,
    };

    handle.update({
      theme: 'kyoto-autumn',
      mode: 'dark',
      status: 'done',
      model: 'deepseek',
      mascot: 'builtin-svg',
      zen: false,
      onChange,
      onContrast,
    });

    const afterUpdate2 = {
      palette: host.getAttribute('data-ab-palette'),
      mode: host.getAttribute('data-ab-mode'),
      status: host.getAttribute('data-ab-status'),
      persona: host.getAttribute('data-ab-persona'),
      zen: host.getAttribute('data-ab-zen'),
      eventsCount: events.length,
      contrastOk: reports.at(-1)?.ok,
    };

    handle.destroy();

    const afterDestroy = {
      runtime: host.getAttribute('data-ab-runtime'),
      skin: host.getAttribute('data-ab-skin'),
      mode: host.getAttribute('data-ab-mode'),
      managedCount: host.querySelectorAll('[data-ab-managed="true"]').length,
      slotCount: host.querySelectorAll('[data-ab-slot]').length,
      inlineAbVars: Array.from(host.style).filter(prop => prop.startsWith('--ab-')).length,
    };

    host.remove();
    return { afterMount, afterUpdate1, afterUpdate2, afterDestroy };
  })()`);

  assert.equal(svelteLifecycle.afterMount.runtime, 'mounted');
  assert.equal(svelteLifecycle.afterMount.skin, 'qq-chibi');
  assert.equal(svelteLifecycle.afterMount.mode, 'dark');
  assert.ok(svelteLifecycle.afterMount.managedCount > 0, 'Expected managed DOM nodes after mount');
  assert.equal(svelteLifecycle.afterMount.eventsCount, 1);
  assert.equal(svelteLifecycle.afterMount.contrastOk, true);

  assert.equal(svelteLifecycle.afterUpdate1.skin, 'imessage');
  assert.equal(svelteLifecycle.afterUpdate1.mode, 'light');
  assert.equal(svelteLifecycle.afterUpdate1.status, 'thinking');
  assert.equal(svelteLifecycle.afterUpdate1.persona, 'gemini');
  assert.equal(svelteLifecycle.afterUpdate1.zen, 'true');
  assert.equal(svelteLifecycle.afterUpdate1.eventsCount, 2);
  assert.equal(svelteLifecycle.afterUpdate1.contrastOk, true);

  assert.equal(svelteLifecycle.afterUpdate2.palette, 'kyoto-autumn');
  assert.equal(svelteLifecycle.afterUpdate2.mode, 'dark');
  assert.equal(svelteLifecycle.afterUpdate2.status, 'done');
  assert.equal(svelteLifecycle.afterUpdate2.persona, 'deepseek');
  assert.equal(svelteLifecycle.afterUpdate2.zen, null);
  assert.equal(svelteLifecycle.afterUpdate2.eventsCount, 3);
  assert.equal(svelteLifecycle.afterUpdate2.contrastOk, true);

  assert.equal(svelteLifecycle.afterDestroy.runtime, null);
  assert.equal(svelteLifecycle.afterDestroy.skin, null);
  assert.equal(svelteLifecycle.afterDestroy.mode, null);
  assert.equal(svelteLifecycle.afterDestroy.managedCount, 0, 'destroy() must leave 0 managed DOM nodes');
  assert.equal(svelteLifecycle.afterDestroy.slotCount, 0, 'destroy() must leave 0 data-ab-slot elements');
  assert.equal(svelteLifecycle.afterDestroy.inlineAbVars, 0, 'destroy() must restore inline --ab-* CSS vars');

  assert.deepEqual(errors, [], `Expected zero console/HTTP/CSP errors, got: ${JSON.stringify(errors)}`);
});

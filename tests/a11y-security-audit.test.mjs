import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { TARGETS } from '../src/adapters/hosts.mjs';
import { compileThemeCss } from '../src/core/compile.mjs';
import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { BUILTIN_PRESETS } from '../src/core/recipe.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { marketPage, themePage } from '../bin/studio-pages.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';
import { runBenchmarks } from '../scripts/benchmark.mjs';
import { buildExtension } from '../scripts/build-extension.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));

function walkFiles(dir, pattern) {
  const abs = join(REPO_ROOT, dir);
  if (!existsSync(abs)) return [];
  const results = [];
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(rel, pattern));
    } else if (pattern.test(entry.name)) {
      results.push(rel.replaceAll('\\', '/'));
    }
  }
  return results.sort();
}

function makeTempDir(t, prefix = 'ab-audit-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Strip JS comments and replace string/template contents with spaces so regex
 * scans inspect executable code while preserving exact 1:1 character indices
 * and line numbers against `code`.
 */
function stripJsCommentsAndStrings(code, { preserveImportSpecifiers = false } = {}) {
  const len = code.length;
  const out = new Array(len);
  let i = 0;

  function blankRange(start, end) {
    for (let k = start; k < end; k++) {
      out[k] = code[k] === '\n' ? '\n' : ' ';
    }
  }

  const REGEX_PREV_KEYWORDS = new Set([
    'return', 'case', 'throw', 'in', 'of', 'typeof', 'void', 'delete',
    'await', 'yield', 'new', 'else', 'do', 'instanceof',
  ]);

  function canStartRegex(prevNonWsIdx) {
    if (prevNonWsIdx < 0) return true;
    const prev = code[prevNonWsIdx];
    if ('([{,;:?=!&|+-*%^~<>'.includes(prev)) return true;
    if (prev === ')' || prev === ']') return false;
    if (/[A-Za-z0-9_$]/.test(prev)) {
      let start = prevNonWsIdx;
      while (start > 0 && /[A-Za-z0-9_$]/.test(code[start - 1])) start--;
      return REGEX_PREV_KEYWORDS.has(code.slice(start, prevNonWsIdx + 1));
    }
    return true;
  }

  function scanCode(stopOnCloseBrace = false) {
    let braceDepth = 0;
    let lastNonWsIdx = -1;
    while (i < len) {
      const ch = code[i];
      const next = code[i + 1];

      if (stopOnCloseBrace) {
        if (ch === '{') {
          braceDepth++;
        } else if (ch === '}') {
          if (braceDepth === 0) return;
          braceDepth--;
        }
      }

      // Line comment
      if (ch === '/' && next === '/') {
        const start = i;
        while (i < len && code[i] !== '\n') i++;
        blankRange(start, i);
        continue;
      }
      // Block comment
      if (ch === '/' && next === '*') {
        const start = i;
        i += 2;
        while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i++;
        if (i + 1 < len) i += 2;
        blankRange(start, i);
        continue;
      }
      // Regex literal
      if (ch === '/' && canStartRegex(lastNonWsIdx)) {
        const start = i;
        i++;
        let inClass = false;
        while (i < len && code[i] !== '\n') {
          if (code[i] === '\\' && i + 1 < len) {
            i += 2;
            continue;
          }
          if (code[i] === '[') {
            inClass = true;
          } else if (code[i] === ']') {
            inClass = false;
          } else if (code[i] === '/' && !inClass) {
            i++;
            while (i < len && /[a-z]/i.test(code[i])) i++;
            break;
          }
          i++;
        }
        blankRange(start, i);
        lastNonWsIdx = i - 1;
        continue;
      }
      // Single or double quoted string
      if (ch === "'" || ch === '"') {
        const quote = ch;
        out[i] = quote;
        i++;
        const start = i;
        while (i < len && code[i] !== quote) {
          if (code[i] === '\\' && i + 1 < len) i += 2;
          else i++;
        }
        if (preserveImportSpecifiers) {
          for (let k = start; k < i; k++) out[k] = code[k];
        } else {
          blankRange(start, i);
        }
        if (i < len) {
          out[i] = quote;
          i++;
        }
        lastNonWsIdx = i - 1;
        continue;
      }
      // Template literal
      if (ch === '`') {
        out[i] = '`';
        i++;
        while (i < len && code[i] !== '`') {
          if (code[i] === '\\' && i + 1 < len) {
            blankRange(i, i + 2);
            i += 2;
            continue;
          }
          if (code[i] === '$' && code[i + 1] === '{') {
            out[i] = '$';
            out[i + 1] = '{';
            i += 2;
            scanCode(true);
            if (i < len && code[i] === '}') {
              out[i] = '}';
              i++;
            }
            continue;
          }
          out[i] = code[i] === '\n' ? '\n' : ' ';
          i++;
        }
        if (i < len) {
          out[i] = '`';
          i++;
        }
        lastNonWsIdx = i - 1;
        continue;
      }

      out[i] = ch;
      if (!/\s/.test(ch)) lastNonWsIdx = i;
      i++;
    }
  }

  scanCode(false);
  return out.join('');
}

/**
 * Extract ESM static import/export specifiers and dynamic import() specifiers
 * from executable JS code (ignoring comments and template-string code snippets).
 */
function extractModuleSpecifiers(code) {
  const cleaned = stripJsCommentsAndStrings(code, { preserveImportSpecifiers: true });
  const specs = [];
  const staticRe = /(?:^|[;\n}])\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?(['"])([^'"]+)\1/g;
  const dynamicRe = /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  const requireRe = /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g;

  for (const re of [staticRe, dynamicRe, requireRe]) {
    let m;
    while ((m = re.exec(cleaned))) {
      specs.push(m[2]);
    }
  }
  return specs;
}

/**
 * Scan a JS source string for prohibited security sinks (`eval(`, `new Function(`,
 * `document.write(`, `outerHTML =`, `insertAdjacentHTML(`, and `innerHTML =`).
 */
function scanSecuritySinks(source) {
  const cleaned = stripJsCommentsAndStrings(source);
  const findings = [];
  const patterns = [
    { kind: 'eval', re: /\beval\s*\(/g },
    { kind: 'Function', re: /\b(?:new\s+)?Function\s*\(/g },
    { kind: 'document.write', re: /\bdocument\.write(?:ln)?\s*\(/g },
    { kind: 'outerHTML', re: /\.outerHTML\s*[+]?=/g },
    { kind: 'insertAdjacentHTML', re: /\.insertAdjacentHTML\s*\(/g },
    { kind: 'innerHTML', re: /\.innerHTML\s*[+]?=/g },
  ];

  for (const { kind, re } of patterns) {
    let match;
    while ((match = re.exec(cleaned))) {
      const line = cleaned.slice(0, match.index).split('\n').length;
      findings.push({ kind, index: match.index, line });
    }
  }
  return findings;
}

/**
 * Extract template literal RHS and its `${...}` interpolation expressions for
 * an audited `.innerHTML = \`...\`` assignment, correctly handling nested
 * quotes and template literals inside expressions.
 */
function extractInnerHtmlTemplate(source, assignmentIndex) {
  const afterEq = source.slice(assignmentIndex).match(/^\.innerHTML\s*=\s*/);
  if (!afterEq) return null;
  let pos = assignmentIndex + afterEq[0].length;
  if (source[pos] !== '`') return null;

  function readExpression() {
    let depth = 1;
    let expr = '';
    while (pos < source.length && depth > 0) {
      const ch = source[pos];
      if (ch === "'" || ch === '"') {
        const quote = ch;
        expr += quote;
        pos++;
        while (pos < source.length && source[pos] !== quote) {
          if (source[pos] === '\\' && pos + 1 < source.length) {
            expr += source[pos] + source[pos + 1];
            pos += 2;
          } else {
            expr += source[pos++];
          }
        }
        if (pos < source.length) expr += source[pos++];
        continue;
      }
      if (ch === '`') {
        expr += '`';
        pos++;
        while (pos < source.length && source[pos] !== '`') {
          if (source[pos] === '\\' && pos + 1 < source.length) {
            expr += source[pos] + source[pos + 1];
            pos += 2;
          } else if (source[pos] === '$' && source[pos + 1] === '{') {
            expr += '${';
            pos += 2;
            expr += readExpression() + '}';
          } else {
            expr += source[pos++];
          }
        }
        if (pos < source.length) expr += source[pos++];
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          pos++;
          return expr;
        }
      }
      expr += source[pos++];
    }
    return expr;
  }

  pos++;
  let staticMarkup = '';
  const expressions = [];
  while (pos < source.length && source[pos] !== '`') {
    if (source[pos] === '\\' && pos + 1 < source.length) {
      staticMarkup += source[pos] + source[pos + 1];
      pos += 2;
      continue;
    }
    if (source[pos] === '$' && source[pos + 1] === '{') {
      pos += 2;
      expressions.push(readExpression().trim());
      staticMarkup += '${EXPR}';
      continue;
    }
    staticMarkup += source[pos++];
  }
  return { staticMarkup, expressions };
}

// ---------------------------------------------------------------------------
// 1. Browser-Safety Graph Check (Zero transitive node:* imports)
// ---------------------------------------------------------------------------

test('browser-safety graph: zero transitive node:* imports across all browser-shipped modules', () => {
  // extension/icons.mjs is a Node build-time PNG generator imported only by scripts/build-extension.mjs
  // and is explicitly NOT copied into the shipped MV3 extension bundle.
  const extensionBrowserFiles = walkFiles('extension', /\.mjs$/).filter(f => f !== 'extension/icons.mjs');
  const playgroundFiles = walkFiles('playground', /\.mjs$/);

  const entrypoints = [
    'src/core/recipe.mjs',
    'src/core/engine.mjs',
    'src/core/contrast.mjs',
    'src/core/validate.mjs',
    'src/core/share.mjs',
    'src/web-component.mjs',
    ...playgroundFiles,
    ...extensionBrowserFiles,
  ];

  assert.ok(playgroundFiles.length >= 15, `Expected >= 15 playground modules, found ${playgroundFiles.length}`);
  assert.ok(extensionBrowserFiles.length >= 4, `Expected >= 4 browser extension modules, found ${extensionBrowserFiles.length}`);

  const visited = new Set();
  const nodeViolations = [];
  const iconsImports = [];
  const unexpectedMissing = [];

  function walkGraph(relPath, chain = []) {
    const normalized = normalize(relPath).replaceAll('\\', '/');
    if (visited.has(normalized)) return;
    visited.add(normalized);

    const absPath = join(REPO_ROOT, normalized);
    if (!existsSync(absPath)) {
      // extension/catalog.mjs is generated into popup/catalog.mjs by scripts/build-extension.mjs.
      if (normalized !== 'extension/catalog.mjs') {
        unexpectedMissing.push({ missing: normalized, chain });
      }
      return;
    }

    const code = readFileSync(absPath, 'utf8');
    for (const spec of extractModuleSpecifiers(code)) {
      if (spec.startsWith('node:')) {
        nodeViolations.push({ file: normalized, spec, chain: [...chain, normalized] });
      } else if (spec.startsWith('.')) {
        const nextRel = relative(REPO_ROOT, resolve(dirname(absPath), spec)).replaceAll('\\', '/');
        if (nextRel === 'extension/icons.mjs') {
          iconsImports.push({ from: normalized, spec });
        }
        walkGraph(nextRel, [...chain, normalized]);
      }
    }
  }

  for (const entry of entrypoints) {
    walkGraph(entry, []);
  }

  assert.ok(visited.size >= 50, `Expected broad transitive browser graph (>= 50 modules), walked ${visited.size}`);
  assert.deepEqual(unexpectedMissing, [], `Unexpected missing local imports: ${JSON.stringify(unexpectedMissing)}`);
  assert.deepEqual(iconsImports, [], `Build-only extension/icons.mjs must never be imported by browser modules: ${JSON.stringify(iconsImports)}`);
  assert.deepEqual(nodeViolations, [], `Browser-shipped module graph must contain zero node:* imports: ${JSON.stringify(nodeViolations)}`);
});

// ---------------------------------------------------------------------------
// 2. Static Security Sink Audit
// ---------------------------------------------------------------------------

test('static security sink audit: zero eval, Function, document.write, or unsanitized innerHTML across src/, playground/, extension/', () => {
  // Self-test: prove our scanner catches synthetic dangerous sinks, including after complex regex literals.
  assert.equal(scanSecuritySinks('const x = eval(userInput);').some(f => f.kind === 'eval'), true);
  assert.equal(scanSecuritySinks('if (/["\'`]/u.test(v)) eval(userInput);').some(f => f.kind === 'eval'), true);
  assert.equal(scanSecuritySinks('const fn = new Function("a", payload);').some(f => f.kind === 'Function'), true);
  assert.equal(scanSecuritySinks('document.write(raw);').some(f => f.kind === 'document.write'), true);
  assert.equal(scanSecuritySinks('el.innerHTML = untrusted;').some(f => f.kind === 'innerHTML'), true);
  assert.equal(scanSecuritySinks('el.insertAdjacentHTML("beforeend", x);').some(f => f.kind === 'insertAdjacentHTML'), true);

  const STATIC_T_CALL = "t\\(\\s*'[^']*'\\s*,\\s*'[^']*'\\s*\\)";
  const STATIC_T_CALL_RE = new RegExp(`^${STATIC_T_CALL}$`);
  const LOCAL_T_TERNARY_RE = new RegExp(`^local\\s*\\?\\s*${STATIC_T_CALL}\\s*:\\s*${STATIC_T_CALL}$`);

  // Only these 3 audited playground UI dialog/card template files may use innerHTML,
  // and ONLY with template literals whose interpolations contain zero untrusted input.
  const AUDITED_INNER_HTML_ALLOWLIST = new Map([
    [
      'playground/setup.mjs',
      {
        maxCount: 1,
        allowedExpr: expr => {
          if (STATIC_T_CALL_RE.test(expr) || LOCAL_T_TERNARY_RE.test(expr)) return true;
          if (/^local\s*\?\s*''\s*:\s*'open'$/.test(expr)) return true;
          const branchMatch = expr.match(/^local(?:\s*&&\s*installedApps)?\s*\?\s*`([\s\S]*)`\s*:\s*''$/);
          if (!branchMatch) return false;
          const nested = extractInnerHtmlTemplate(`.innerHTML = \`${branchMatch[1]}\``, 0);
          return Boolean(
            nested &&
            !ACTIVE_MARKUP_RE.test(nested.staticMarkup) &&
            nested.expressions.every(sub => STATIC_T_CALL_RE.test(sub)),
          );
        },
      },
    ],
    [
      'playground/share-card.mjs',
      {
        maxCount: 1,
        allowedExpr: expr => /^(?:t\.[a-zA-Z]+|optionsMarkup|aspectPillsMarkup)$/.test(expr),
      },
    ],
    [
      'playground/try-compare.mjs',
      {
        maxCount: 1,
        allowedExpr: expr =>
          /^(?:app|slug|recipe\.backdrop\.effect)$/.test(expr) ||
          /^zh\s*\?\s*(?:page\.titleZh\s*:\s*page\.title|persona\.labelZh\s*:\s*persona\.label|'[^']+'\s*:\s*'[^']+')$/.test(expr),
      },
    ],
  ]);

  const UNTRUSTED_EXPR_RE = /\b(?:location|search|hash|href|prompt|localStorage|sessionStorage|cookie|error|customAvatars|wallpaper|query|params|authorUrl|homepage)\b/i;
  const ACTIVE_MARKUP_RE = /<script\b|\bon[a-z]+\s*=|javascript:/i;

  const files = [
    ...walkFiles('src', /\.mjs$/),
    ...walkFiles('playground', /\.mjs$/),
    ...walkFiles('extension', /\.mjs$/),
  ];
  assert.ok(files.length >= 60, `Expected >= 60 source files to audit, found ${files.length}`);

  const hardViolations = [];
  const innerHtmlViolations = [];

  for (const rel of files) {
    const source = readFileSync(join(REPO_ROOT, rel), 'utf8');
    const findings = scanSecuritySinks(source);

    const innerHits = [];
    for (const hit of findings) {
      if (hit.kind === 'innerHTML') {
        innerHits.push(hit);
      } else {
        hardViolations.push({ file: rel, kind: hit.kind, line: hit.line });
      }
    }

    if (innerHits.length === 0) continue;

    // src/ and extension/ must have strictly ZERO innerHTML assignments.
    const rule = AUDITED_INNER_HTML_ALLOWLIST.get(rel);
    if (!rule) {
      innerHtmlViolations.push({ file: rel, reason: 'Unallowlisted innerHTML assignment', lines: innerHits.map(h => h.line) });
      continue;
    }
    if (innerHits.length > rule.maxCount) {
      innerHtmlViolations.push({ file: rel, reason: `Expected at most ${rule.maxCount} innerHTML assignment(s), found ${innerHits.length}` });
      continue;
    }

    for (const hit of innerHits) {
      const parsed = extractInnerHtmlTemplate(source, hit.index);
      if (!parsed) {
        innerHtmlViolations.push({ file: rel, line: hit.line, reason: 'innerHTML RHS must be a static template literal' });
        continue;
      }
      if (ACTIVE_MARKUP_RE.test(parsed.staticMarkup)) {
        innerHtmlViolations.push({ file: rel, line: hit.line, reason: 'innerHTML template contains active script/handler markup' });
      }
      for (const expr of parsed.expressions) {
        if (UNTRUSTED_EXPR_RE.test(expr)) {
          innerHtmlViolations.push({ file: rel, line: hit.line, reason: `Untrusted identifier in innerHTML interpolation: ${expr}` });
        }
        if (!rule.allowedExpr(expr)) {
          innerHtmlViolations.push({ file: rel, line: hit.line, reason: `Unexpected innerHTML interpolation expression: ${expr}` });
        }
      }
    }
  }

  assert.deepEqual(hardViolations, [], `Prohibited dynamic execution/DOM sinks found: ${JSON.stringify(hardViolations)}`);
  assert.deepEqual(innerHtmlViolations, [], `Unsanitized or unexpected innerHTML assignments found: ${JSON.stringify(innerHtmlViolations)}`);
});

// ---------------------------------------------------------------------------
// 3. Extension Least-Privilege & CSP Invariant (Chromium + Firefox MV3)
// ---------------------------------------------------------------------------

test('extension least-privilege & CSP invariant: Chromium and Firefox MV3 builds enforce strict permissions, CSP, and browser-only code', async t => {
  const dir = makeTempDir(t, 'ab-ext-audit-');
  const expectedPermissions = ['activeTab', 'scripting', 'storage'];

  for (const target of ['chromium', 'firefox']) {
    const outDir = join(dir, `ext-${target}`);
    const built = await buildExtension({ target, out: outDir });
    assert.equal(built.target, target);

    const manifestPath = join(outDir, 'manifest.json');
    const rawManifest = readFileSync(manifestPath, 'utf8');
    const manifest = JSON.parse(rawManifest);

    assert.equal(manifest.manifest_version, 3, `${target}: must be MV3`);
    assert.deepEqual(manifest.permissions, expectedPermissions, `${target}: permissions must be strictly ${expectedPermissions.join(', ')}`);
    assert.equal(manifest.host_permissions, undefined, `${target}: must have zero host_permissions`);
    assert.equal(manifest.optional_permissions, undefined, `${target}: must have zero optional_permissions`);
    assert.equal(manifest.optional_host_permissions, undefined, `${target}: must have zero optional_host_permissions`);
    assert.equal(manifest.content_scripts, undefined, `${target}: must not declare ambient content_scripts`);
    assert.equal(manifest.background, undefined, `${target}: must not declare persistent/background service worker`);
    assert.doesNotMatch(rawManifest, /<all_urls>|\*:\/\/\*|https?:\/\/\*/i, `${target}: manifest must not contain wildcard URL permissions`);

    const csp = manifest.content_security_policy?.extension_pages;
    assert.equal(typeof csp, 'string', `${target}: must declare extension_pages CSP`);
    const directives = Object.fromEntries(
      csp.split(';').map(part => part.trim()).filter(Boolean).map(part => {
        const [name, ...values] = part.split(/\s+/);
        return [name.toLowerCase(), values];
      }),
    );

    assert.deepEqual(directives['default-src'], ["'self'"], `${target}: default-src must be 'self'`);
    assert.deepEqual(directives['script-src'], ["'self'"], `${target}: script-src must be strictly 'self'`);
    assert.deepEqual(directives['connect-src'], ["'none'"], `${target}: connect-src must be 'none' (zero network calls)`);
    assert.deepEqual(directives['object-src'], ["'none'"], `${target}: object-src must be 'none'`);
    assert.doesNotMatch(csp, /unsafe-eval|unsafe-inline|wasm-unsafe-eval/i, `${target}: CSP must forbid unsafe-eval and unsafe-inline`);

    if (target === 'firefox') {
      assert.ok(manifest.browser_specific_settings?.gecko?.id, 'firefox: gecko id required');
      assert.deepEqual(manifest.browser_specific_settings?.gecko?.data_collection_permissions?.required, ['none']);
    } else {
      assert.equal(manifest.browser_specific_settings, undefined, 'chromium: must omit Firefox-only browser_specific_settings');
    }

    // Verify shipped extension bundle excludes Node-only icons.mjs and has zero node:* imports.
    assert.equal(built.files.some(f => f.endsWith('icons.mjs')), false, `${target}: must not ship Node-only icons.mjs`);
    for (const file of built.files.filter(f => /\.(?:mjs|js)$/.test(f))) {
      const code = readFileSync(join(outDir, file), 'utf8');
      const nodeSpecs = extractModuleSpecifiers(code).filter(s => s.startsWith('node:'));
      assert.deepEqual(nodeSpecs, [], `${target}: shipped ${file} must have zero node:* imports`);
    }
  }
});

// ---------------------------------------------------------------------------
// 4. WCAG 2.1 AA Universal Conformance (7 presets, 30 THEME_PAGES, 23 recipes)
// ---------------------------------------------------------------------------

test('WCAG 2.1 AA universal conformance: all 7 presets, all 30 THEME_PAGES, and all 23 example recipes pass dark & light contrast', () => {
  const presetEntries = Object.entries(BUILTIN_PRESETS);
  assert.equal(presetEntries.length, 7, `Expected 7 builtin presets, found ${presetEntries.length}`);

  for (const [id, preset] of presetEntries) {
    const audit = auditRecipeContrast(preset, { mode: 'both' });
    assert.deepEqual(audit.modes, ['light', 'dark']);
    assert.equal(audit.ok, true, `Preset "${id}" failed WCAG AA contrast: ${JSON.stringify(audit.checks.filter(c => !c.pass))}`);
    assert.ok(audit.minRatio >= 4.5, `Preset "${id}" minRatio ${audit.minRatio} < 4.5`);
    assert.ok(['AA', 'AAA'].includes(audit.grade), `Preset "${id}" grade must be AA or AAA, got ${audit.grade}`);
  }

  const recipeFiles = walkFiles('examples/recipes', /\.json$/);
  assert.equal(recipeFiles.length, 23, `Expected 23 example recipes, found ${recipeFiles.length}`);

  for (const relPath of recipeFiles) {
    const raw = JSON.parse(readFileSync(join(REPO_ROOT, relPath), 'utf8'));
    const validation = validateRecipe(raw, { strict: true });
    assert.equal(validation.valid, true, `${relPath} failed strict validation: ${JSON.stringify(validation.errors)}`);
    assert.deepEqual(validation.warnings, [], `${relPath} should emit zero strict warnings`);

    const audit = auditRecipeContrast(raw, { mode: 'both' });
    assert.deepEqual(audit.modes, ['light', 'dark']);
    assert.equal(audit.ok, true, `${relPath} failed WCAG AA contrast: ${JSON.stringify(audit.checks.filter(c => !c.pass))}`);
    assert.ok(audit.minRatio >= 4.5, `${relPath} minRatio ${audit.minRatio} < 4.5`);
  }

  assert.equal(THEME_PAGES.length, 30, `Expected 30 THEME_PAGES, found ${THEME_PAGES.length}`);
  for (const page of THEME_PAGES) {
    const recipe = page.preset
      ? { basePreset: page.id, mode: 'auto', persona: 'auto', status: 'auto', policy: { scope: 'bubbles+composer' } }
      : JSON.parse(readFileSync(join(REPO_ROOT, 'examples', 'recipes', `${page.id}.json`), 'utf8'));
    const audit = auditRecipeContrast(recipe, { mode: 'both' });
    assert.deepEqual(audit.modes, ['light', 'dark']);
    assert.equal(audit.ok, true, `Catalog page "${page.id}" failed WCAG AA contrast: ${JSON.stringify(audit.checks.filter(c => !c.pass))}`);
    assert.ok(audit.minRatio >= 4.5, `Catalog page "${page.id}" minRatio ${audit.minRatio} < 4.5`);
  }
});

// ---------------------------------------------------------------------------
// 5. Reduced Motion & Accessibility CSS / HTML Entrypoint Audit
// ---------------------------------------------------------------------------

test('reduced-motion CSS audit: every animation stylesheet respects prefers-reduced-motion via CSS media query or manageLayer runtime gating', () => {
  const cssFiles = [
    ...walkFiles('src/modules', /\.css$/),
    ...walkFiles('playground', /\.css$/),
    'extension/popup.css',
  ];

  // Runtime modules whose CSS animations target exclusively managed layers hidden via
  // manageLayer() when prefers-reduced-motion: reduce matches.
  const RUNTIME_GATED_MODULES = new Map([
    [
      'src/modules/backdrop/flagship.css',
      {
        ownerJs: 'src/modules/backdrop/backdrop.mjs',
        allowedSelectors: /^\[data-ab-particles="[^"]+"\]\s*>\s*i\b/,
      },
    ],
    [
      'src/modules/ornaments/ornaments.css',
      {
        ownerJs: ['src/modules/ornaments/snow-drift.mjs', 'src/modules/ornaments/sakura-twig.mjs'],
        allowedSelectors: /^\[data-ab-ornament="(?:snow-drift|sakura-twig)"\]/,
      },
    ],
  ]);

  // Verify the shared runtime reduced-motion infrastructure exists and hides paused layers.
  const signalsJs = readFileSync(join(REPO_ROOT, 'src/core/signals.mjs'), 'utf8');
  const layerJs = readFileSync(join(REPO_ROOT, 'src/modules/layer.mjs'), 'utf8');
  const backdropCss = readFileSync(join(REPO_ROOT, 'src/modules/backdrop/backdrop.css'), 'utf8');
  assert.match(signalsJs, /prefers-reduced-motion:\s*reduce/);
  assert.match(layerJs, /respectReducedMotion\s*=\s*true/);
  assert.match(layerJs, /slot\.hidden\s*=\s*paused/);
  assert.match(backdropCss, /\[data-ab-managed="true"\]\[hidden\]\s*\{\s*display:\s*none\s*!important;/);

  for (const rel of cssFiles) {
    const css = readFileSync(join(REPO_ROOT, rel), 'utf8');
    const hasAnimation = /@keyframes\b|\banimation(?:-name)?\s*:/.test(css);
    if (!hasAnimation) continue;

    const hasMediaReducedMotion = /@media[^{]*prefers-reduced-motion\s*:\s*(?:reduce|no-preference)/.test(css);
    if (hasMediaReducedMotion) continue;

    // Playground and extension stylesheets with animations MUST always carry a CSS @media guard.
    assert.ok(
      RUNTIME_GATED_MODULES.has(rel),
      `${rel} defines CSS animations without a @media (prefers-reduced-motion) rule`,
    );

    const gate = RUNTIME_GATED_MODULES.get(rel);
    const owners = Array.isArray(gate.ownerJs) ? gate.ownerJs : [gate.ownerJs];
    for (const owner of owners) {
      const js = readFileSync(join(REPO_ROOT, owner), 'utf8');
      assert.match(js, /\bmanageLayer\s*\(/, `${owner} must gate animated layers via manageLayer()`);
    }

    // Verify every rule block in the file containing `animation` targets ONLY managed gated selectors.
    const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
    let m;
    while ((m = ruleRe.exec(css))) {
      const selectorList = m[1].trim();
      const body = m[2];
      if (!/\banimation(?:-name|-direction|-timing-function)?\s*:/.test(body)) continue;
      for (const sel of selectorList.split(',').map(s => s.trim()).filter(Boolean)) {
        assert.match(
          sel,
          gate.allowedSelectors,
          `${rel}: animated selector "${sel}" is outside the manageLayer()-gated layer scope`,
        );
      }
    }
  }

  // Compiled theme CSS must include reduced-motion media queries and pause rules.
  const compiledCss = compileThemeCss({ target: 'generic', bundleAllModules: true });
  const mediaMatches = compiledCss.match(/@media[^{]*prefers-reduced-motion/g) ?? [];
  assert.ok(mediaMatches.length >= 3, `Expected >= 3 prefers-reduced-motion rules in compiled CSS, found ${mediaMatches.length}`);
});

test('HTML entrypoint a11y audit: lang, title, main landmark, and accessible labels on icon-only controls', () => {
  const htmlEntries = [
    {
      path: 'playground/index.html',
      companionJs: 'playground/playground.mjs',
      dynamicIconButtonIds: new Map([
        ['refresh-host-status', /\$\('refresh-host-status'\)\.setAttribute\('aria-label'/],
      ]),
    },
    {
      path: 'playground/market.html',
      companionJs: 'playground/market.mjs',
      renderTitle: html => marketPage(html, 'https://example.com/agent-bubbles/'),
      dynamicIconButtonClasses: new Map([
        ['bookmark', /button\.setAttribute\('aria-label'/],
      ]),
    },
    {
      path: 'playground/try.html',
      companionJs: 'playground/try.mjs',
      renderTitle: html => themePage(html, THEME_PAGES[0], 'https://example.com/agent-bubbles/'),
      dynamicIconButtonIds: new Map([
        ['try-mode', /\$\('mode'\)\.setAttribute\('aria-label'/],
      ]),
    },
    {
      path: 'extension/popup.html',
      companionJs: 'extension/popup.mjs',
    },
  ];

  // Visible text extractor: strips hidden icons (<svg>, aria-hidden="true" spans) and tags.
  function visibleButtonLabel(innerHtml) {
    return innerHtml
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
      .replace(/<[^>]*\baria-hidden\s*=\s*["']true["'][^>]*>[\s\S]*?<\/[^>]+>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z]+;|&#\d+;/gi, ' ')
      .trim();
  }

  const hasReadableWord = text => /[\p{L}\p{N}]/u.test(text);

  for (const entry of htmlEntries) {
    const rawHtml = readFileSync(join(REPO_ROOT, entry.path), 'utf8');
    const renderedHtml = entry.renderTitle ? entry.renderTitle(rawHtml) : rawHtml;
    const companionJs = readFileSync(join(REPO_ROOT, entry.companionJs), 'utf8');

    // 1. <html lang="...">
    const langMatch = renderedHtml.match(/<html\b[^>]*\blang\s*=\s*["']([a-z]{2}(?:-[A-Z]{2})?)["']/i);
    assert.ok(langMatch, `${entry.path}: <html> must specify a valid lang attribute`);

    // 2. Non-empty <title>
    const titleMatch = renderedHtml.match(/<title>([^<]+)<\/title>/i);
    assert.ok(titleMatch && titleMatch[1].trim().length > 0, `${entry.path}: rendered document must include a non-empty <title>`);

    // 3. <main> landmark or role="main"
    assert.match(renderedHtml, /<main\b|role\s*=\s*["']main["']/i, `${entry.path}: must include a <main> landmark`);

    // 4. Every icon-only <button> must have an accessible name (static aria-label/aria-labelledby
    //    or verified dynamic aria-label assignment in its companion module).
    const buttonRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
    let btn;
    let buttonCount = 0;
    while ((btn = buttonRe.exec(renderedHtml))) {
      buttonCount++;
      const attrs = btn[1];
      const inner = btn[2];
      const visible = visibleButtonLabel(inner);
      if (hasReadableWord(visible)) continue;

      // Skip dynamic placeholder buttons whose textContent is populated at runtime via data-text / data-i18n / data-label
      // or intentionally empty hidden buttons (e.g. .remix in template / #market-share-author).
      if (/\b(?:data-text|data-i18n|data-label)\s*=/.test(attrs)) continue;
      if (visible === '' && !/<svg\b/i.test(inner)) continue;

      const hasStaticAria = /\baria-label\s*=\s*["'][^"']+["']|\baria-labelledby\s*=\s*["'][^"']+["']/i.test(attrs);
      if (hasStaticAria) continue;

      const idMatch = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
      const classMatch = attrs.match(/\bclass\s*=\s*["']([^"']+)["']/i);
      const idRule = idMatch && entry.dynamicIconButtonIds?.get(idMatch[1]);
      const classRule = classMatch && classMatch[1].split(/\s+/).map(c => entry.dynamicIconButtonClasses?.get(c)).find(Boolean);

      if (idRule) {
        assert.match(companionJs, idRule, `${entry.path}: #${idMatch[1]} missing expected dynamic aria-label in ${entry.companionJs}`);
      } else if (classRule) {
        assert.match(companionJs, classRule, `${entry.path}: .${classMatch[1]} missing expected dynamic aria-label in ${entry.companionJs}`);
      } else {
        assert.fail(`${entry.path}: icon-only <button${attrs}>${inner}</button> lacks an accessible aria-label`);
      }
    }
    assert.ok(buttonCount > 0, `${entry.path}: expected interactive buttons to audit`);
  }
});

// ---------------------------------------------------------------------------
// 6. Benchmark Suite Smoke Test
// ---------------------------------------------------------------------------

test('benchmark smoke test: runBenchmarks({ iterations: 50 }) returns finite positive metrics and pure-SVG lean savings with 0 WebP', async () => {
  const report = await runBenchmarks({ iterations: 50 });

  assert.equal(report.meta.iterations, 50);
  assert.ok(Number.isFinite(report.meta.totalElapsedMs) && report.meta.totalElapsedMs > 0);
  assert.equal(report.hotPaths.length, 5);

  for (const row of report.hotPaths) {
    assert.ok(Number.isFinite(row.iterations) && row.iterations > 0, `${row.id}: iterations`);
    assert.ok(Number.isFinite(row.totalMs) && row.totalMs > 0, `${row.id}: totalMs`);
    assert.ok(Number.isFinite(row.usPerOp) && row.usPerOp > 0, `${row.id}: usPerOp`);
    assert.ok(Number.isFinite(row.opsPerSec) && row.opsPerSec > 0, `${row.id}: opsPerSec`);
  }

  assert.ok(Number.isFinite(report.shareCodec.avgHashBytes) && report.shareCodec.avgHashBytes > 0);
  assert.equal(report.catalogSweep.themeCount, THEME_PAGES.length);
  assert.equal(report.catalogSweep.validCount, THEME_PAGES.length);
  assert.equal(report.catalogSweep.contrastPassedCount, THEME_PAGES.length);
  assert.ok(report.catalogSweep.minRatio >= 4.5);
  assert.ok(Number.isFinite(report.catalogSweep.msPerSweep) && report.catalogSweep.msPerSweep > 0);

  assert.equal(report.bundles.length, TARGETS.length * 3);

  for (const target of TARGETS) {
    const full = report.bundles.find(b => b.target === target && b.profile === 'default-chibi');
    const svg = report.bundles.find(b => b.target === target && b.profile === 'lean-svg');
    const off = report.bundles.find(b => b.target === target && b.profile === 'lean-off');

    assert.ok(full && svg && off, `Missing bundle profiles for target "${target}"`);

    for (const bundle of [full, svg, off]) {
      assert.ok(Number.isFinite(bundle.css.bytes) && bundle.css.bytes > 0);
      assert.ok(Number.isFinite(bundle.css.gzipBytes) && bundle.css.gzipBytes > 0);
      assert.ok(Number.isFinite(bundle.css.usPerOp) && bundle.css.usPerOp > 0);
      assert.ok(Number.isFinite(bundle.js.bytes) && bundle.js.bytes > 0);
      assert.ok(Number.isFinite(bundle.js.gzipBytes) && bundle.js.gzipBytes > 0);
      assert.ok(Number.isFinite(bundle.js.usPerOp) && bundle.js.usPerOp > 0);
      assert.equal(bundle.combined.bytes, bundle.css.bytes + bundle.js.bytes);
      assert.equal(bundle.combined.gzipBytes, bundle.css.gzipBytes + bundle.js.gzipBytes);
    }

    assert.equal(full.combined.hasWebp, true, `${target}: default-chibi should include WebP assets`);
    assert.equal(svg.css.hasWebp, false, `${target}: lean-svg CSS must contain 0 data:image/webp`);
    assert.equal(svg.js.hasWebp, false, `${target}: lean-svg JS must contain 0 data:image/webp`);
    assert.equal(svg.combined.hasWebp, false, `${target}: lean-svg combined must contain 0 data:image/webp`);
    assert.equal(off.combined.hasWebp, false, `${target}: lean-off must contain 0 data:image/webp`);

    assert.ok(svg.combined.bytes < full.combined.bytes, `${target}: lean-svg raw bytes must be strictly smaller than default-chibi`);
    assert.ok(svg.combined.gzipBytes < full.combined.gzipBytes, `${target}: lean-svg gzip bytes must be strictly smaller than default-chibi`);
    assert.ok(off.combined.bytes < svg.combined.bytes, `${target}: lean-off raw bytes must be strictly smaller than lean-svg`);
    assert.ok(off.combined.gzipBytes < svg.combined.gzipBytes, `${target}: lean-off gzip bytes must be strictly smaller than lean-svg`);
  }
});

import assert from 'node:assert/strict';
import { execFile, execFileSync, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { auditRecipeContrast } from '../src/core/contrast.mjs';
import { exportNativeTheme } from '../src/core/native-theme.mjs';
import { validateRecipe } from '../src/core/validate.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import {
  DEFAULT_CATALOG_URL,
  filterCatalogThemes,
  formatAlfredItems,
  formatFzfLines,
  resolveThemeContrast,
} from '../examples/catalog-api-consumer/index.mjs';
import { syncRiceTheme } from '../examples/dotfiles-rice-workflow/sync-rice.mjs';
import { browserRequired, openTestPage } from './chromium.mjs';

const execFileAsync = promisify(execFile);
const REPO_ROOT = resolve(fileURLToPath(new URL('../', import.meta.url)));
const PKG = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));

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

function makeTempDir(t, prefix = 'ab-pkg-starters-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function startStaticServer(t, rootDir) {
  const server = createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
      if (!relPath || relPath.endsWith('/')) relPath += 'index.html';
      const absPath = resolve(rootDir, relPath);
      if (absPath !== rootDir && !absPath.startsWith(rootDir + sep)) {
        res.writeHead(403).end('Forbidden');
        return;
      }
      const data = await readFile(absPath);
      const mime = MIME_TYPES[extname(absPath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime });
      res.end(data);
    } catch {
      res.writeHead(404).end('Not Found');
    }
  });
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
  t.after(() => new Promise(resolveClose => server.close(resolveClose)));
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

/**
 * Validate Nix delimiter balance (`{}`, `[]`, `()`, `"..."`, and `''...''`)
 * while respecting `#` line comments, `/* ... *\/` block comments, and escapes.
 */
function assertBalancedNixSyntax(source) {
  const stack = [];
  const pairs = { '{': '}', '[': ']', '(': ')' };
  const closers = new Set(['}', ']', ')']);
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    // Line comment
    if (ch === '#') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      let closed = false;
      while (i < source.length - 1) {
        if (source[i] === '*' && source[i + 1] === '/') {
          i += 2;
          closed = true;
          break;
        }
        i += 1;
      }
      assert.ok(closed, 'flake.nix has an unclosed block comment');
      continue;
    }
    // Indented multiline string '' ... ''
    if (ch === "'" && next === "'") {
      i += 2;
      let closed = false;
      while (i < source.length) {
        if (source[i] === "'" && source[i + 1] === "'") {
          // Escaped '' inside indented string (''' or ''$)
          if (source[i + 2] === "'" || source[i + 2] === '$') {
            i += 3;
            continue;
          }
          i += 2;
          closed = true;
          break;
        }
        i += 1;
      }
      assert.ok(closed, "flake.nix has an unclosed '' multiline string");
      continue;
    }
    // Double-quoted string
    if (ch === '"') {
      i += 1;
      let closed = false;
      while (i < source.length) {
        if (source[i] === '\\' && i + 1 < source.length) {
          i += 2;
          continue;
        }
        if (source[i] === '"') {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      assert.ok(closed, 'flake.nix has an unclosed double-quoted string');
      continue;
    }

    if (Object.hasOwn(pairs, ch)) {
      stack.push(pairs[ch]);
    } else if (closers.has(ch)) {
      const expected = stack.pop();
      assert.equal(ch, expected, `flake.nix mismatched delimiter "${ch}", expected "${expected}"`);
    }
    i += 1;
  }

  assert.deepEqual(stack, [], `flake.nix has unclosed delimiters: ${stack.join(', ')}`);
}

// ---------------------------------------------------------------------------
// 1. Cross-Platform Packaging Templates (Nix Flake, Homebrew, Scoop, README)
// ---------------------------------------------------------------------------

test('flake.nix is syntactically balanced, zero-dep, and synced to package.json', () => {
  assert.equal(PKG.version, '0.2.0');
  assert.match(PKG.description, /modular AI chat bubble/i);
  assert.match(PKG.description, /theme customization engine/i);
  assert.match(PKG.description, /color sync/i);
  for (const kw of ['ai-chat', 'chat-bubbles', 'theme-engine', 'glassmorphism', 'typing-fx', 'browser-extension']) {
    assert.ok(PKG.keywords.includes(kw), `package.json keywords missing "${kw}"`);
  }

  const flakePath = join(REPO_ROOT, 'flake.nix');
  assert.ok(existsSync(flakePath), 'Missing flake.nix');
  const flake = readFileSync(flakePath, 'utf8');

  assertBalancedNixSyntax(flake);

  assert.match(flake, /github:NixOS\/nixpkgs\/nixos-unstable/);
  for (const sys of ['x86_64-linux', 'aarch64-linux', 'x86_64-darwin', 'aarch64-darwin']) {
    assert.ok(flake.includes(`"${sys}"`), `flake.nix missing system "${sys}"`);
  }
  assert.ok(flake.includes(`version = "${PKG.version}";`), 'flake.nix version out of sync with package.json');
  assert.ok(flake.includes(PKG.description), 'flake.nix description out of sync with package.json');
  assert.ok(flake.includes(PKG.homepage), 'flake.nix homepage out of sync with package.json');
  assert.match(flake, /\bnodejs_22\b/);
  assert.match(flake, /bin\/cli\.mjs/);
  assert.match(flake, /\$out\/bin\/agent-bubbles/);
  assert.match(flake, /\bpackages\s*=/);
  assert.match(flake, /\bapps\s*=/);
  assert.match(flake, /\bdevShells\s*=/);
  assert.match(flake, /\bdontBuild\s*=\s*true\s*;/);
  assert.doesNotMatch(flake, /\bnpm\s+(?:install|ci)\b/, 'flake.nix must stay pure zero-dep without npm fetches');
});

test('packaging/homebrew/agent-bubbles.rb passes ruby -c, syncs with package.json, and uses working CLI test commands', () => {
  const formulaPath = join(REPO_ROOT, 'packaging', 'homebrew', 'agent-bubbles.rb');
  assert.ok(existsSync(formulaPath), 'Missing packaging/homebrew/agent-bubbles.rb');

  const rubyOut = execFileSync('ruby', ['-c', formulaPath], { encoding: 'utf8' });
  assert.match(rubyOut, /Syntax OK/);

  const formula = readFileSync(formulaPath, 'utf8');
  assert.match(formula, /class AgentBubbles < Formula/);
  assert.ok(formula.includes(`desc "${PKG.description}"`), 'Homebrew desc out of sync with package.json');
  assert.ok(formula.includes(`homepage "${PKG.homepage}"`), 'Homebrew homepage out of sync with package.json');
  assert.ok(formula.includes(`version "${PKG.version}"`), 'Homebrew version out of sync with package.json');
  assert.ok(formula.includes(`license "${PKG.license}"`), 'Homebrew license out of sync with package.json');
  assert.match(formula, /depends_on "node@22"/);
  assert.match(formula, /bin\/cli\.mjs/);
  assert.match(formula, /bin\/"agent-bubbles"/);
  assert.match(formula, /test do[\s\S]*agent-bubbles info[\s\S]*agent-bubbles info --json[\s\S]*end/);

  // Verify the exact CLI commands used in `test do` work cleanly against bin/cli.mjs
  const infoText = execFileSync(process.execPath, [join(REPO_ROOT, 'bin', 'cli.mjs'), 'info'], { encoding: 'utf8' });
  assert.ok(infoText.includes(PKG.version), 'bin/cli.mjs info should output package version');
  const infoJson = JSON.parse(
    execFileSync(process.execPath, [join(REPO_ROOT, 'bin', 'cli.mjs'), 'info', '--json'], { encoding: 'utf8' }),
  );
  assert.equal(infoJson.name, PKG.name);
  assert.equal(infoJson.version, PKG.version);
});

test('packaging/scoop/agent-bubbles.json is valid JSON synced to package.json with checkver & autoupdate', () => {
  const scoopPath = join(REPO_ROOT, 'packaging', 'scoop', 'agent-bubbles.json');
  assert.ok(existsSync(scoopPath), 'Missing packaging/scoop/agent-bubbles.json');

  const manifest = JSON.parse(readFileSync(scoopPath, 'utf8'));
  assert.equal(manifest.version, PKG.version);
  assert.equal(manifest.description, PKG.description);
  assert.equal(manifest.homepage, PKG.homepage);
  assert.equal(manifest.license, PKG.license);
  assert.ok(Array.isArray(manifest.depends) && manifest.depends.includes('nodejs-lts'));
  assert.ok(manifest.bin, 'Scoop manifest must define bin wrapper');
  assert.ok(
    Array.isArray(manifest.pre_install) && manifest.pre_install.some(line => line.includes('bin\\cli.mjs')),
    'Scoop pre_install must wire wrapper to bin\\cli.mjs',
  );
  assert.equal(manifest.checkver?.github, 'https://github.com/Fly-Pluche/agent-bubbles');
  assert.match(manifest.autoupdate?.url || '', /\$version/);
  assert.match(manifest.autoupdate?.extract_dir || '', /\$version/);
});

test('packaging/README.md, examples/README.md (16 starters), and tarball hygiene checks pass', t => {
  const readmes = [
    'packaging/README.md',
    'examples/README.md',
    'examples/dotfiles-rice-workflow/README.md',
    'examples/catalog-api-consumer/README.md',
    'examples/htmx-alpine-starter/README.md',
  ];

  const linkRe = /\[[^\]]+\]\(([^)\s#]+)(?:#[^)\s]*)?\)/g;
  for (const rel of readmes) {
    const abs = join(REPO_ROOT, rel);
    assert.ok(existsSync(abs), `Missing README: ${rel}`);
    const content = readFileSync(abs, 'utf8');
    let count = 0;
    let match;
    while ((match = linkRe.exec(content))) {
      const target = match[1];
      if (/^[\w+.-]+:/.test(target)) continue;
      count += 1;
      const resolvedTarget = resolve(dirname(abs), target);
      assert.ok(existsSync(resolvedTarget), `${rel}: broken relative link "${target}"`);
    }
    assert.ok(count >= 3, `${rel}: expected >= 3 valid relative links, found ${count}`);
  }

  // Verify examples/README.md catalogs all 16 official starters
  const examplesReadme = readFileSync(join(REPO_ROOT, 'examples', 'README.md'), 'utf8');
  const expectedAll16 = [
    './web-embed/',
    './web-component-demo/',
    './htmx-alpine-starter/',
    './react-starter/',
    './nextjs-app-router/',
    './vercel-ai-sdk-starter/',
    './vue-starter/',
    './svelte-starter/',
    './solid-starter/',
    './astro-starter/',
    './tailwind-v4-starter/',
    './open-webui-theme/',
    './dotfiles-rice-workflow/',
    './catalog-api-consumer/',
    './recipes/',
    './codex-theme-host-integration.mjs',
  ];
  for (const entry of expectedAll16) {
    assert.ok(examplesReadme.includes(entry), `examples/README.md missing catalog entry "${entry}"`);
  }
  assert.match(examplesReadme, /\b16\b/);

  // Verify packaging/README.md marks Homebrew and Scoop as unreleased templates
  const packagingReadme = readFileSync(join(REPO_ROOT, 'packaging', 'README.md'), 'utf8');
  assert.match(packagingReadme, /unreleased template/i, 'packaging/README.md should mark Homebrew/Scoop as unreleased templates');

  // Verify flake.nix, packaging/, heavy PNGs/covers, and non-recipe starters stay out of npm tarball, while the 13 credited chibi WebPs ship inside assets/chibi/
  const cache = makeTempDir(t, 'ab-pack-check-');
  const [pack] = JSON.parse(
    execSync('npm pack --dry-run --json --ignore-scripts', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, npm_config_cache: cache },
    }),
  );
  const paths = new Set(pack.files.map(file => file.path));
  assert.equal(paths.has('flake.nix'), false, 'flake.nix must NOT leak into npm tarball');
  assert.equal([...paths].some(p => p.startsWith('packaging/')), false, 'packaging/ must NOT leak into npm tarball');
  const packedWebps = [...paths].filter(p => /\.webp$/i.test(p));
  assert.equal(packedWebps.length, 13, `Expected 13 credited assets/chibi/*.webp files in npm tarball (got ${packedWebps.length})`);
  assert.ok(packedWebps.every(p => p.startsWith('assets/chibi/')), 'Only assets/chibi/*.webp may ship in npm tarball');
  assert.ok(paths.has('assets/chibi/ATTRIBUTION.md'), 'assets/chibi/ATTRIBUTION.md must ship with npm tarball');
  assert.ok(paths.has('examples/README.md'), 'examples/README.md should ship with npm tarball');
  assert.ok(paths.has('examples/recipes/harness-focus.json'), 'examples/recipes/ must ship with npm tarball');
  for (const starterFile of [
    'examples/dotfiles-rice-workflow/sync-rice.mjs',
    'examples/dotfiles-rice-workflow/README.md',
    'examples/catalog-api-consumer/index.mjs',
    'examples/catalog-api-consumer/README.md',
    'examples/htmx-alpine-starter/index.html',
    'examples/htmx-alpine-starter/README.md',
  ]) {
    assert.ok(existsSync(join(REPO_ROOT, starterFile)), `Missing starter file in repo: ${starterFile}`);
    assert.equal(paths.has(starterFile), false, `Starter file should stay out of slim npm tarball: ${starterFile}`);
  }
});

// ---------------------------------------------------------------------------
// 2. Dotfiles Rice Workflow Starter (OKLCH AAA + All 12 Native Formats)
// ---------------------------------------------------------------------------

test('examples/dotfiles-rice-workflow/sync-rice.mjs synthesizes AAA recipe + SUMMARY.md + all 12 native configs', t => {
  const outDir = makeTempDir(t, 'ab-rice-');
  const scriptPath = join(REPO_ROOT, 'examples', 'dotfiles-rice-workflow', 'sync-rice.mjs');

  const stdout = execFileSync(
    process.execPath,
    [
      scriptPath,
      '--seed', '#0ea5e9',
      '--harmony', 'triadic',
      '--vibe', 'midnight',
      '--contrast', 'AAA',
      '--mode', 'dark',
      '--out', outDir,
      '--json',
    ],
    { encoding: 'utf8' },
  );

  const report = JSON.parse(stdout);
  assert.equal(report.ok, true);
  assert.equal(report.seed, '#0ea5e9');
  assert.equal(report.harmony, 'triadic');
  assert.equal(report.vibe, 'midnight');
  assert.equal(report.contrastTarget, 'AAA');
  assert.equal(report.mode, 'dark');
  assert.equal(report.nativeCount, 12);
  assert.equal(report.exportedFiles.length, 12);
  assert.ok(report.contrast.dark.minRatio >= 7, `Expected dark minRatio >= 7, got ${report.contrast.dark.minRatio}`);
  assert.ok(report.contrast.light.minRatio >= 7, `Expected light minRatio >= 7, got ${report.contrast.light.minRatio}`);

  // Validate recipe.json strictly & verify AAA contrast
  const recipePath = join(outDir, 'recipe.json');
  assert.ok(existsSync(recipePath), 'Missing recipe.json');
  const recipe = JSON.parse(readFileSync(recipePath, 'utf8'));
  const validation = validateRecipe(recipe, { strict: true });
  assert.equal(validation.valid, true, `recipe.json failed strict validation: ${JSON.stringify(validation.errors)}`);
  assert.deepEqual(validation.warnings, [], 'recipe.json should have zero strict warnings');

  const contrastAudit = auditRecipeContrast(recipe, { mode: 'both', minRatio: 7 });
  assert.equal(contrastAudit.ok, true, 'Synthesized AAA recipe must pass WCAG AAA in dark & light');
  assert.ok(contrastAudit.minRatio >= 7);

  // Validate SUMMARY.md
  const summaryPath = join(outDir, 'SUMMARY.md');
  assert.ok(existsSync(summaryPath), 'Missing SUMMARY.md');
  const summary = readFileSync(summaryPath, 'utf8');
  assert.ok(summary.includes('#0ea5e9'));
  assert.ok(summary.includes('triadic'));
  assert.ok(summary.includes('midnight'));
  assert.ok(summary.includes('AAA'));

  // Validate all 12 native format files exist and parse cleanly
  const byFormat = new Map(report.exportedFiles.map(item => [item.format, item]));
  assert.deepEqual([...byFormat.keys()], [...exportNativeTheme.formats]);

  for (const format of exportNativeTheme.formats) {
    const item = byFormat.get(format);
    assert.ok(item, `Missing format entry: ${format}`);
    const filePath = join(outDir, item.filename);
    assert.ok(existsSync(filePath), `Missing exported file for ${format}: ${item.filename}`);
    assert.ok(summary.includes(item.filename), `SUMMARY.md missing filename ${item.filename}`);
    const content = readFileSync(filePath, 'utf8');
    assert.ok(content.trim().length > 20, `Empty native file for ${format}`);

    if (format === 'codex') {
      assert.ok(content.startsWith('codex-theme-v1:'), 'codex export must start with codex-theme-v1:');
      const payload = JSON.parse(content.slice('codex-theme-v1:'.length));
      assert.equal(payload.variant, 'dark');
      assert.ok(payload.theme?.accent && payload.theme?.surface && payload.theme?.ink);
    } else if (format === 'opencode') {
      const parsed = JSON.parse(content);
      assert.equal(parsed.$schema, 'https://opencode.ai/theme.json');
      assert.ok(parsed.dark?.hue);
    } else if (format === 'vscode') {
      const parsed = JSON.parse(content);
      assert.ok(parsed['workbench.colorCustomizations']?.['editor.background']);
    } else if (format === 'zed') {
      const parsed = JSON.parse(content);
      assert.equal(parsed.themes?.[0]?.appearance, 'dark');
    } else if (format === 'css-vars') {
      assert.match(content, /:root\s*\{[\s\S]*--ab-canvas:/);
    } else if (format === 'tailwind') {
      assert.match(content, /@theme\s*\{[\s\S]*--color-chat-canvas:/);
    } else if (format === 'base16') {
      assert.match(content, /system:\s*"base16"/);
      assert.match(content, /base00:\s*"#[0-9a-f]{6}"/);
      assert.match(content, /base0F:\s*"#[0-9a-f]{6}"/);
    } else if (format === 'ghostty') {
      assert.match(content, /^background = #[0-9a-f]{6}/m);
      assert.match(content, /^palette = 15=#[0-9a-f]{6}/m);
    } else if (format === 'alacritty') {
      assert.match(content, /\[colors\.primary\]/);
      assert.match(content, /\[colors\.bright\]/);
    } else if (format === 'wezterm') {
      assert.match(content, /\[colors\]/);
      assert.match(content, /ansi = \[/);
      assert.match(content, /brights = \[/);
    } else if (format === 'kitty') {
      assert.match(content, /^foreground #[0-9a-f]{6}/m);
      assert.match(content, /^color15 #[0-9a-f]{6}/m);
    } else if (format === 'warp') {
      assert.match(content, /^terminal_colors:/m);
      assert.match(content, /details:\s*darker/);
    }
  }

  // Symlink safety: refuse to overwrite a symbolic link target inside --out
  const symDir = makeTempDir(t, 'ab-rice-sym-');
  const dummyTarget = join(symDir, 'outside.txt');
  writeFileSync(dummyTarget, 'keep-safe');
  symlinkSync(dummyTarget, join(symDir, 'recipe.json'));
  assert.throws(
    () => syncRiceTheme({ seed: '#0ea5e9', harmony: 'triadic', vibe: 'midnight', contrast: 'AAA', mode: 'dark', out: symDir }),
    /symbolic link/i,
  );
  assert.equal(readFileSync(dummyTarget, 'utf8'), 'keep-safe');
});

// ---------------------------------------------------------------------------
// 3. Catalog API Consumer Starter (buildStudio catalog.json + CLI + Helpers)
// ---------------------------------------------------------------------------

test('examples/catalog-api-consumer/index.mjs consumes real buildStudio catalog.json across json, alfred, fzf, and filters', async t => {
  const studioDir = join(makeTempDir(t, 'ab-studio-cat-'), 'site');
  await buildStudio({ out: studioDir });
  const catalogPath = join(studioDir, 'catalog.json');
  assert.ok(existsSync(catalogPath), 'buildStudio should emit catalog.json');

  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  assert.equal(catalog.themeCount, 31);
  assert.equal(DEFAULT_CATALOG_URL, 'https://fly-pluche.github.io/agent-bubbles/catalog.json');

  // Pure helper unit assertions
  const catppuccin = filterCatalogThemes(catalog.themes, { search: 'catppuccin' });
  assert.equal(catppuccin.length, 1);
  assert.equal(catppuccin[0].slug, 'catppuccin-mocha');

  const aaaThemes = filterCatalogThemes(catalog.themes, { minContrast: 7 });
  assert.ok(aaaThemes.length >= 2, `Expected >= 2 AAA themes in catalog, found ${aaaThemes.length}`);
  for (const theme of aaaThemes) {
    const contrast = resolveThemeContrast(theme);
    assert.ok(contrast.minRatio >= 7, `${theme.slug} contrast ${contrast.minRatio} < 7`);
  }

  const alfredItems = formatAlfredItems(catppuccin);
  assert.equal(alfredItems.length, 1);
  assert.equal(alfredItems[0].uid, 'catppuccin-mocha');
  assert.equal(alfredItems[0].arg, 'npx agent-bubbles apply catppuccin-mocha');
  assert.ok(alfredItems[0].mods?.cmd?.arg?.includes('/themes/catppuccin-mocha/'));
  assert.ok(alfredItems[0].mods?.alt?.arg?.includes('<agent-bubbles-chat'));

  const fzfLines = formatFzfLines(catppuccin);
  assert.equal(fzfLines.length, 1);
  assert.equal(fzfLines[0].split('\t').length, 6);
  assert.equal(fzfLines[0].split('\t')[0], 'catppuccin-mocha');

  const scriptPath = join(REPO_ROOT, 'examples', 'catalog-api-consumer', 'index.mjs');

  // CLI --format json (all 31)
  const jsonAll = JSON.parse(
    execFileSync(process.execPath, [scriptPath, '--file', catalogPath, '--format', 'json'], { encoding: 'utf8' }),
  );
  assert.equal(jsonAll.total, 31);
  assert.equal(jsonAll.count, 31);
  assert.equal(jsonAll.themes.length, 31);

  // CLI --format alfred
  const alfredOut = JSON.parse(
    execFileSync(process.execPath, [scriptPath, '--file', catalogPath, '--format', 'alfred'], { encoding: 'utf8' }),
  );
  assert.equal(Array.isArray(alfredOut.items), true);
  assert.equal(alfredOut.items.length, 31);

  // CLI --format fzf
  const fzfOut = execFileSync(process.execPath, [scriptPath, '--file', catalogPath, '--format', 'fzf'], { encoding: 'utf8' });
  const fzfParsedLines = fzfOut.trim().split('\n');
  assert.equal(fzfParsedLines.length, 31);
  for (const line of fzfParsedLines) {
    assert.equal(line.split('\t').length, 6, `Expected 6 tab-delimited columns in fzf line: ${line}`);
  }

  // CLI --min-contrast 7 --format json
  const jsonAaa = JSON.parse(
    execFileSync(
      process.execPath,
      [scriptPath, '--file', catalogPath, '--min-contrast', '7', '--format', 'json'],
      { encoding: 'utf8' },
    ),
  );
  assert.equal(jsonAaa.count, aaaThemes.length);
  assert.ok(jsonAaa.themes.every(theme => resolveThemeContrast(theme).minRatio >= 7));

  // CLI --search catppuccin --format json
  const jsonSearch = JSON.parse(
    execFileSync(
      process.execPath,
      [scriptPath, '--file', catalogPath, '--search', 'catppuccin', '--format', 'json'],
      { encoding: 'utf8' },
    ),
  );
  assert.equal(jsonSearch.count, 1);
  assert.equal(jsonSearch.themes[0].slug, 'catppuccin-mocha');

  // CLI --category classics --mode dark --format table
  const tableOut = execFileSync(
    process.execPath,
    [scriptPath, '--file', catalogPath, '--category', 'classics', '--mode', 'dark', '--format', 'table'],
    { encoding: 'utf8' },
  );
  assert.match(tableOut, /SLUG\s+TITLE\s+CATEGORY\s+MODE\s+WCAG\s+CLI/);
  assert.ok(tableOut.includes('catppuccin-mocha'));

  // CLI remote HTTP fetch over local loopback server (--url)
  // Must use async execFile so the parent test process's HTTP server event loop stays responsive.
  const baseUrl = await startStaticServer(t, studioDir);
  const { stdout: remoteStdout } = await execFileAsync(
    process.execPath,
    [scriptPath, '--url', `${baseUrl}/catalog.json`, '--search', 'starship', '--format', 'json'],
    { encoding: 'utf8' },
  );
  const remoteJson = JSON.parse(remoteStdout);
  assert.equal(remoteJson.count, 1);
  assert.equal(remoteJson.themes[0].slug, 'starship');

  // Reject unsafe URL protocol
  assert.throws(
    () => execFileSync(process.execPath, [scriptPath, '--url', 'file:///etc/passwd'], { stdio: 'pipe' }),
    /Command failed/,
  );
});

// ---------------------------------------------------------------------------
// 4. HTMX / Alpine / SSR HTML Starter (Static Security Audit + Chromium E2E)
// ---------------------------------------------------------------------------

test('examples/htmx-alpine-starter/index.html has zero innerHTML, zero CDN URLs, and full a11y landmarks', () => {
  const htmlPath = join(REPO_ROOT, 'examples', 'htmx-alpine-starter', 'index.html');
  assert.ok(existsSync(htmlPath), 'Missing examples/htmx-alpine-starter/index.html');
  const html = readFileSync(htmlPath, 'utf8');

  // Extract inline script bodies and enforce strict zero dangerous DOM sinks
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  assert.ok(scripts.length > 100, 'Expected module script in htmx-alpine-starter/index.html');
  assert.doesNotMatch(scripts, /\.innerHTML\b/, 'index.html script must have ZERO innerHTML usage');
  assert.doesNotMatch(scripts, /\.outerHTML\b/, 'index.html script must have ZERO outerHTML usage');
  assert.doesNotMatch(scripts, /\.insertAdjacentHTML\b/, 'index.html script must have ZERO insertAdjacentHTML usage');
  assert.doesNotMatch(scripts, /\bdocument\.write(?:ln)?\s*\(/, 'index.html script must not use document.write');
  assert.doesNotMatch(scripts, /\beval\s*\(|\bnew\s+Function\s*\(/, 'index.html script must not use eval/Function');

  // Zero CDN / external resource URLs in head/script/link tags
  assert.doesNotMatch(html, /<(?:script|link|img)\b[^>]+(?:src|href)\s*=\s*["']https?:\/\//i, 'Must have zero external CDN assets');

  // Accessibility & reduced motion
  assert.match(html, /<html\b[^>]*\blang="en"/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<main\b/);
  assert.match(html, /prefers-reduced-motion:\s*reduce/);
  assert.match(html, /<agent-bubbles-chat\b/);
});

test('Headless Chromium E2E: htmx-alpine-starter upgrades <agent-bubbles-chat>, switches preset & mode, and appends progressive messages with 0 errors', browserRequired, async t => {
  const baseUrl = await startStaticServer(t, REPO_ROOT);
  const url = `${baseUrl}/examples/htmx-alpine-starter/index.html`;
  const { evaluate, waitFor, errors } = await openTestPage(t, url, { monitor: true });

  await waitFor(`document.getElementById('chat')?.getAttribute('data-ab-runtime') === 'mounted'`);

  // 1. Verify <agent-bubbles-chat> upgraded cleanly
  const initial = await evaluate(`(() => {
    const chat = document.getElementById('chat');
    const ctor = customElements.get('agent-bubbles-chat');
    return {
      upgraded: Boolean(ctor && chat instanceof ctor),
      hasShadow: Boolean(chat.shadowRoot),
      runtime: chat.getAttribute('data-ab-runtime'),
      preset: chat.getAttribute('preset'),
      mode: chat.getAttribute('data-ab-mode'),
      skin: chat.getAttribute('data-ab-skin'),
      contrastOk: document.getElementById('contrast-badge')?.dataset.ok,
      statusState: document.getElementById('status-indicator')?.dataset.state,
      userBubbles: document.querySelectorAll('#transcript [data-ab-role="user"]').length,
      assistantBubbles: document.querySelectorAll('#transcript [data-ab-role="assistant"]').length,
    };
  })()`);

  assert.equal(initial.upgraded, true);
  assert.equal(initial.hasShadow, true);
  assert.equal(initial.runtime, 'mounted');
  assert.equal(initial.preset, 'catppuccin-mocha');
  assert.equal(initial.mode, 'dark');
  assert.equal(initial.contrastOk, 'true');
  assert.equal(initial.statusState, 'idle');
  assert.equal(initial.userBubbles, 1);
  assert.equal(initial.assistantBubbles, 1);

  // 2. Switch preset via #preset-select
  await evaluate(`(() => {
    const sel = document.getElementById('preset-select');
    sel.value = 'nord-aurora';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitFor(`document.getElementById('chat')?.getAttribute('preset') === 'nord-aurora'`);

  const afterPreset = await evaluate(`(() => {
    const chat = document.getElementById('chat');
    return {
      preset: chat.getAttribute('preset'),
      skin: chat.getAttribute('data-ab-skin'),
      contrastOk: document.getElementById('contrast-badge')?.dataset.ok,
    };
  })()`);
  assert.equal(afterPreset.preset, 'nord-aurora');
  assert.equal(afterPreset.skin, 'winter-snow');
  assert.equal(afterPreset.contrastOk, 'true');

  // 3. Toggle Dark -> Light mode via #mode-toggle
  await evaluate(`document.getElementById('mode-toggle').click()`);
  await waitFor(`document.getElementById('chat')?.getAttribute('data-ab-mode') === 'light'`);

  const afterLight = await evaluate(`(() => ({
    chatMode: document.getElementById('chat').getAttribute('mode'),
    abMode: document.getElementById('chat').getAttribute('data-ab-mode'),
    docMode: document.documentElement.dataset.demoMode,
    pressed: document.getElementById('mode-toggle').getAttribute('aria-pressed'),
    contrastOk: document.getElementById('contrast-badge')?.dataset.ok,
  }))()`);
  assert.equal(afterLight.chatMode, 'light');
  assert.equal(afterLight.abMode, 'light');
  assert.equal(afterLight.docMode, 'light');
  assert.equal(afterLight.pressed, 'false');
  assert.equal(afterLight.contrastOk, 'true');

  // 4. Typing indicator reacts to composer input, then progressive form submit appends user + assistant bubbles
  const typingState = await evaluate(`(() => {
    const input = document.getElementById('prompt-input');
    input.value = 'Hello from HTMX progressive form!';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return document.getElementById('status-indicator').dataset.state;
  })()`);
  assert.equal(typingState, 'typing');

  await evaluate(`document.getElementById('chat-form').requestSubmit()`);
  await waitFor(`document.getElementById('status-indicator')?.dataset.state === 'done'`);

  const afterSubmit = await evaluate(`(() => {
    const users = [...document.querySelectorAll('#transcript [data-ab-role="user"]')];
    const assistants = [...document.querySelectorAll('#transcript [data-ab-role="assistant"]')];
    return {
      userCount: users.length,
      assistantCount: assistants.length,
      lastUser: users.at(-1)?.textContent?.trim(),
      lastAssistant: assistants.at(-1)?.querySelector('p')?.textContent?.trim(),
      chatStatus: document.getElementById('chat').getAttribute('status'),
    };
  })()`);
  assert.equal(afterSubmit.userCount, 2);
  assert.equal(afterSubmit.assistantCount, 2);
  assert.equal(afterSubmit.lastUser, 'Hello from HTMX progressive form!');
  assert.ok(afterSubmit.lastAssistant.includes('Hello from HTMX progressive form!'));
  assert.ok(afterSubmit.lastAssistant.includes('nord-aurora'));
  assert.equal(afterSubmit.chatStatus, 'done');

  // 5. Simulate SSE partial append button
  await evaluate(`document.getElementById('sse-append-btn').click()`);
  await waitFor(`document.querySelectorAll('#transcript [data-ab-role="assistant"]').length === 3`);

  const afterSse = await evaluate(`(() => {
    const assistants = [...document.querySelectorAll('#transcript [data-ab-role="assistant"]')];
    return {
      assistantCount: assistants.length,
      lastAssistant: assistants.at(-1)?.querySelector('p')?.textContent?.trim(),
      statusText: document.getElementById('status-text')?.textContent?.trim(),
    };
  })()`);
  assert.equal(afterSse.assistantCount, 3);
  assert.ok(afterSse.lastAssistant.includes('SSE event #1'));
  assert.ok(afterSse.statusText.includes('done'));

  assert.deepEqual(errors, [], `Expected 0 console/network/security errors, got: ${JSON.stringify(errors)}`);
});

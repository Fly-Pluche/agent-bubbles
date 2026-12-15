import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildWebManifest } from '../bin/studio-pages.mjs';
import { buildExtension } from '../scripts/build-extension.mjs';
import { packageExtension, verifyZipBuffer } from '../scripts/package-extension.mjs';
import { buildStudio } from '../scripts/build-studio.mjs';
import { planNativeSync } from '../src/adapters/native-sync.mjs';
import { compileRuntimeScript, compileThemeCss } from '../src/core/compile.mjs';
import { hasDefaultChibiAssets, resolveBuildOptions, runtimeAssets } from '../src/core/compile-options.mjs';
import { generateHarmonyTheme } from '../src/core/harmony.mjs';
import { browserBuiltinAvatars } from '../src/modules/mascot/builtin-assets.mjs';

const root = new URL('../', import.meta.url);
const repoRoot = fileURLToPath(root);
const pkg = JSON.parse(readFileSync(new URL('package.json', root)));
const MAX_TARBALL_BYTES = 1024 * 1024; // 1 MB compressed budget

function makeTempDir(t, prefix = 'ab-pack-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function matchesFilesEntry(path, entry) {
  if (entry.endsWith('/')) return path.startsWith(entry);
  if (entry.includes('*')) {
    const escaped = entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*');
    return new RegExp('^' + escaped + '$').test(path);
  }
  return path === entry;
}

function isRepoOnlyReadmeLink(cleanPath) {
  if (/\.(?:png|jpe?g|gif|webp|mp4|mov|webm)$/i.test(cleanPath)) return true;
  if (cleanPath === 'packaging' || cleanPath.startsWith('packaging/')) return true;
  if (cleanPath.startsWith('examples/') && cleanPath !== 'examples/README.md' && !cleanPath.startsWith('examples/recipes/')) {
    return true;
  }
  return false;
}

test('npm tarball includes the public API, Studio, recipes, credited default chibi pack and docs while staying < 1 MB', t => {
  const cache = makeTempDir(t, 'ab-pack-');
  const [pack] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', {
    cwd: root, encoding: 'utf8', env: { ...process.env, npm_config_cache: cache },
  }));
  assert.ok(
    typeof pack.size === 'number' && pack.size > 0 && pack.size < MAX_TARBALL_BYTES,
    `npm tarball compressed size must be < 1 MB (got ${pack.size} bytes)`,
  );

  const paths = new Set(pack.files.map(file => file.path));
  const readme = readFileSync(new URL('README.md', root), 'utf8');
  const relativeLinks = [...readme.matchAll(/\[[^\]]*\]\(([^)\s#]+)(?:#[^)\s]*)?\)/g)]
    .map(match => match[1])
    .filter(link => !/^[\w+.-]+:/.test(link));

  for (const link of relativeLinks) {
    const clean = link.replace(/^\.\//, '').replace(/\/$/, '');
    assert.ok(existsSync(new URL(clean, root)), 'Broken relative link in README.md: ' + link);
  }

  const tarballReadmeLinks = relativeLinks.filter(link => !isRepoOnlyReadmeLink(link.replace(/^\.\//, '').replace(/\/$/, '')));
  const exportTargets = Object.values(pkg.exports).flatMap(entry =>
    typeof entry === 'string' ? [entry] : Object.values(entry),
  );
  for (const path of [
    pkg.types, ...exportTargets, ...Object.values(pkg.bin), ...tarballReadmeLinks,
    'playground/index.html', 'playground/theme-pages.mjs', 'playground/share-link.mjs', 'playground/swatches.mjs',
    'examples/recipes/harness-focus.json', 'examples/recipes/catppuccin-mocha.json',
    'assets/chibi/ATTRIBUTION.md', 'assets/chibi/character-pack.json', 'CHANGELOG.md', 'LICENSE',
    'types/index.d.ts', 'schemas/recipe.schema.json', 'docs/architecture.md', 'docs/sdk.md',
    'docs/native-themes.md', 'docs/benchmarks.md', 'docs/extension.md',
    'SECURITY.md', 'CODE_OF_CONDUCT.md',
  ]) {
    const clean = path.replace(/^\.\//, '').replace(/\/$/, '');
    assert.ok(paths.has(clean) || [...paths].some(file => file.startsWith(clean + '/')), 'Missing from tarball: ' + path);
  }

  // Verify exactly the 13 credited assets/chibi/*.webp files ship inside the < 1 MB npm tarball, while heavy PNGs/covers and non-recipe starters stay excluded.
  const packedWebps = [...paths].filter(file => /\.webp$/i.test(file)).sort();
  assert.equal(packedWebps.length, 13, `Expected 13 credited assets/chibi/*.webp files in npm tarball (got ${packedWebps.length})`);
  assert.ok(
    packedWebps.every(file => /^assets\/chibi\/[a-z]+-[a-z]+\.webp$/.test(file)),
    `Unexpected .webp file outside assets/chibi/: ${packedWebps.join(', ')}`,
  );
  assert.deepEqual([...paths].filter(file => /^docs\/.*\.png$/i.test(file)), [], 'npm tarball must exclude docs/*.png');
  assert.deepEqual([...paths].filter(file => file.startsWith('playground/covers/')), [], 'npm tarball must exclude playground/covers/');
  assert.deepEqual(
    [...paths].filter(file => file.startsWith('examples/') && file !== 'examples/README.md' && !file.startsWith('examples/recipes/')),
    [],
    'npm tarball must exclude non-recipe examples/* starters',
  );

  const unexpectedInlineWebp = [];
  for (const path of paths) {
    assert.ok(
      pkg.files.some(entry => matchesFilesEntry(path, entry)) || path === 'package.json',
      'File outside the allowlist: ' + path,
    );
    assert.doesNotMatch(path, /(?:^|\/)(?:tests|scripts|node_modules|\.git|dist|\.DS_Store)(?:\/|$)|^docs\/retro(?:\/|$)|(?:\.log|\.tmp|~)$/i);
    if (path.endsWith('.webp')) continue;
    const content = readFileSync(new URL(path, root), 'utf8');
    if (/data:image\/webp[;,]/i.test(content)) {
      if (path !== 'src/modules/ornaments/ornaments.css') unexpectedInlineWebp.push(path);
    }
  }
  assert.deepEqual(unexpectedInlineWebp, [], 'Only ornaments.css ab-webp-only block may contain inline data:image/webp');
  assert.equal(
    compileThemeCss({ recipe: { mascot: { enabled: true, assetPack: 'builtin-svg' } }, lean: true }).includes('data:image/webp'),
    false,
    '--mascot builtin-svg --lean CSS must emit 0 data:image/webp',
  );
  assert.equal(
    compileRuntimeScript({ recipe: { mascot: { enabled: true, assetPack: 'builtin-svg' } }, lean: true }).includes('data:image/webp'),
    false,
    '--mascot builtin-svg --lean JS must emit 0 data:image/webp',
  );
});

test('missing default chibi WebPs gracefully fall back to pure-MIT SVG in CSS and JS without crashing', t => {
  const dir = makeTempDir(t, 'ab-missing-webp-');
  const packOnlyPath = join(dir, 'character-pack.json');
  copyFileSync(join(repoRoot, 'assets/chibi/character-pack.json'), packOnlyPath);

  assert.equal(hasDefaultChibiAssets(packOnlyPath), false);
  assert.equal(hasDefaultChibiAssets(join(dir, 'does-not-exist.json')), false);

  const settings = resolveBuildOptions({ target: 'generic', bundleAllModules: false });
  assert.deepEqual(runtimeAssets(settings, { defaultPackPath: packOnlyPath }), {});

  for (const target of ['generic', 'antigravity', 'codex', 'dsh']) {
    const css = compileThemeCss({ target, defaultPackPath: packOnlyPath });
    const js = compileRuntimeScript({ target, defaultPackPath: packOnlyPath });
    assert.equal(css.includes('data:image/webp'), false, `${target}: fallback CSS must emit 0 data:image/webp`);
    assert.equal(js.includes('data:image/webp'), false, `${target}: fallback JS must emit 0 data:image/webp`);
    assert.equal(js.includes('Bundled WebP portraits: AI Gijinka'), false, `${target}: fallback JS must omit WebP credit`);
    assert.match(css, /--ab-qq-tail:\s*url\("data:image\/svg\+xml,/, `${target}: fallback CSS keeps SVG DeepSeek tail`);
  }

  // Browser ESM builtin avatars map the default 4 chibi personas to assets/chibi/*.webp when shipped.
  assert.equal(hasDefaultChibiAssets(), true);
  const browserMap = browserBuiltinAvatars();
  for (const id of ['gemini', 'claude', 'chatgpt', 'deepseek']) {
    assert.match(browserMap[id]?.idle ?? '', new RegExp(`assets/chibi/${id}-idle\\.webp$`));
    assert.equal(browserMap[id]?.default, browserMap[id]?.idle);
  }
});

test('distributable builds (Studio, Chromium & Firefox extensions + packaged ZIPs) include credited chibi assets, ATTRIBUTION.md & LICENSE', async t => {
  const dir = makeTempDir(t, 'ab-dist-chibi-');

  const manifest = buildWebManifest('https://example.org/studio');
  assert.ok(manifest.icons.some(icon => icon.src === './icon.svg' && icon.type === 'image/svg+xml'));
  assert.ok(manifest.icons.some(icon => icon.src === './assets/chibi/gemini-idle.webp' && icon.type === 'image/webp'));

  const studioOut = join(dir, 'dist-studio');
  const studio = await buildStudio({ out: studioOut, shareBase: '' });
  const studioWebps = studio.files.filter(f => /\.webp$/i.test(f)).sort();
  assert.ok(studio.files.every(f => !f.includes('\\')), 'dist-studio file list must use POSIX forward slashes');
  assert.equal(studioWebps.length, 13, `dist-studio must include all 13 assets/chibi/*.webp files (got ${studioWebps.length})`);
  assert.ok(studio.files.includes('assets/chibi/ATTRIBUTION.md'));
  assert.equal(
    readFileSync(join(studioOut, 'playground/theme.css'), 'utf8'),
    compileThemeCss({ target: 'generic', bundleAllModules: true }),
  );
  assert.equal(readFileSync(join(studioOut, 'src/modules/ornaments/ornaments.css'), 'utf8').includes('ab-webp-only:start'), true);

  for (const target of ['chromium', 'firefox']) {
    const extOut = join(dir, `dist-extension-${target}`);
    const built = await buildExtension({ target, out: extOut });
    const extWebps = built.files.filter(f => /\.webp$/i.test(f)).sort();
    assert.deepEqual(
      extWebps,
      [
        'assets/avatars/chatgpt-idle.webp',
        'assets/avatars/claude-idle.webp',
        'assets/avatars/deepseek-idle.webp',
        'assets/avatars/gemini-idle.webp',
      ],
      `dist-extension (${target}) must include the 4 default chibi idle WebP avatars`,
    );
    assert.ok(built.files.includes('LICENSE'), `${target} extension must include LICENSE`);
    assert.ok(built.files.includes('ATTRIBUTION.md'), `${target} extension must include ATTRIBUTION.md`);
    const zipPath = join(dir, target === 'firefox' ? 'agent-bubbles-extension-firefox.zip' : 'agent-bubbles-extension.zip');
    const packaged = await packageExtension({ target, extensionDir: extOut, out: zipPath });
    const archived = verifyZipBuffer(readFileSync(zipPath), built.files);
    assert.ok(archived.includes('LICENSE'));
    assert.ok(archived.includes('ATTRIBUTION.md'));
    assert.deepEqual(archived.filter(f => /\.webp$/i.test(f)).sort(), extWebps);
    assert.equal(packaged.files.length, built.files.length);
  }
});

test('native-sync activation names match exact emitted Zed JSON themes[0].name and WezTerm [metadata].name', t => {
  const home = makeTempDir(t, 'ab-sync-activation-');

  // 1. OKLCH seed theme whose raw meta.name contains `#6366F1` (sanitized inside native-theme.mjs)
  const harmony = generateHarmonyTheme({
    seed: '#6366f1',
    harmony: 'analogous',
    vibe: 'midnight',
    mode: 'dark',
    contrastTarget: 'AAA',
  });
  const seedPlan = planNativeSync(harmony.recipe, {
    targets: 'zed,wezterm',
    mode: 'both',
    homeDir: home,
  });

  for (const item of seedPlan.writes) {
    if (item.target === 'zed') {
      const emittedName = JSON.parse(item.text).themes[0].name;
      assert.ok(
        item.activation.includes(`"${emittedName}"`),
        `Zed activation (${item.activation}) must match exact themes[0].name (${emittedName})`,
      );
      assert.equal(item.activation.includes('#6366F1'), false);
      assert.equal(item.activation.includes('(Dark)'), false);
      assert.equal(item.activation.includes('(Light)'), false);
    }
    if (item.target === 'wezterm') {
      const match = item.text.match(/^\[metadata\][\s\S]*?^name\s*=\s*"([^"]+)"/m);
      assert.ok(match, 'WezTerm TOML must contain [metadata] name');
      const emittedName = match[1];
      assert.ok(
        item.activation.includes(`config.color_scheme = "${emittedName}"`),
        `WezTerm activation (${item.activation}) must match exact [metadata].name (${emittedName})`,
      );
    }
  }

  // 2. Catalog preset (Catppuccin Mocha) with dark + light modes
  const catRecipe = JSON.parse(readFileSync(join(repoRoot, 'examples/recipes/catppuccin-mocha.json'), 'utf8'));
  const catPlan = planNativeSync(catRecipe, {
    targets: 'zed,wezterm',
    mode: 'both',
    slug: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    homeDir: home,
  });

  for (const item of catPlan.writes) {
    if (item.target === 'zed') {
      const emittedName = JSON.parse(item.text).themes[0].name;
      assert.equal(emittedName, `Agent Bubbles — Catppuccin Mocha ${item.mode === 'light' ? 'Light' : 'Dark'}`);
      assert.ok(item.activation.includes(`select "${emittedName}"`));
    }
    if (item.target === 'wezterm') {
      const emittedName = item.text.match(/^\[metadata\][\s\S]*?^name\s*=\s*"([^"]+)"/m)?.[1];
      assert.equal(emittedName, `Agent Bubbles — Catppuccin Mocha ${item.mode === 'light' ? 'Light' : 'Dark'}`);
      assert.ok(item.activation.includes(`config.color_scheme = "${emittedName}"`));
    }
  }
});

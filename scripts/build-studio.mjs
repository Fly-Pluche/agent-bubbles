import { cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileThemeCss } from '../src/core/compile.mjs';
import {
  buildCatalogPayload,
  buildRobotsTxt,
  buildSitemapXml,
  buildWebManifest,
  loadThemePageRecipe,
  marketPage,
  studioBase,
  studioHeadMeta,
  studioIconSvg,
  themePage,
} from '../bin/studio-pages.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';

const rootUrl = new URL('../', import.meta.url);
const root = fileURLToPath(rootUrl);
const inputs = ['src', 'playground', 'assets/chibi', 'examples/recipes'];

// Resolve existing parents too (e.g. /var -> /private/var on macOS).
async function physicalPath(path) {
  try {
    return await realpath(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return join(await physicalPath(dirname(path)), basename(path));
  }
}

async function outputPath(out) {
  if (typeof out !== 'string' || !out.trim() || out.split(/[\\/]/).includes('..')) throw new Error('Invalid Studio output path');
  const requested = resolve(out);
  const stat = await lstat(requested).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (stat && !stat.isDirectory()) throw new Error('Studio output must be a directory');
  const path = await physicalPath(requested);
  const repo = await realpath(root);
  const first = relative(repo, path).split(sep)[0];
  if (repo === path || repo.startsWith(path.endsWith(sep) ? path : path + sep) ||
      ['src', 'playground', 'assets', 'examples', 'scripts', 'bin', 'docs', 'tests', '.git', '.github'].includes(first)) {
    throw new Error('Refusing to replace a repository directory');
  }
  const existing = stat ? await readdir(path) : [];
  if (existing.length) {
    const index = await readFile(join(path, 'index.html'), 'utf8').catch(() => '');
    if (!index.includes('<html lang="en" data-studio-mode="online">') || !existing.includes('.nojekyll')) {
      throw new Error('Studio output contains files from outside a previous Studio build');
    }
  }
  return path;
}

function onlineIndex(template, assetDir, base) {
  const manifestHref = assetDir === './' ? '../manifest.webmanifest' : './manifest.webmanifest';
  const headMeta = studioHeadMeta(base, { canonicalPath: '', manifestHref }).join('\n  ');
  return template.replace('<html lang="en">', '<html lang="en" data-studio-mode="online">')
    .replace('<meta charset="utf-8">', () => '<meta charset="utf-8">\n  ' + headMeta)
    .replaceAll('href="/playground/', 'href="' + assetDir)
    .replaceAll('href="/themes/', assetDir === './' ? 'href="../themes/' : 'href="./themes/')
    .replaceAll('href="/market/', assetDir === './' ? 'href="../market/' : 'href="./market/')
    .replace(/<script>[\s\S]*?<\/script>/, '<script type="module" src="' + assetDir + 'boot.mjs"></script>');
}

export async function buildStudio({ out = 'dist-studio', shareBase = process.env.AGENT_BUBBLES_SHARE_BASE } = {}) {
  const base = studioBase(shareBase);
  out = await outputPath(out);
  await mkdir(dirname(out), { recursive: true });
  const work = await mkdtemp(join(dirname(out), '.studio-build-'));
  const stage = join(work, 'site');
  try {
    // A normal directory inherits the build user's umask and can be served by another user.
    await mkdir(stage);
    for (const input of inputs) {
      await cp(join(root, input), join(stage, input), {
        recursive: true,
        filter: source => !/\.webp$/i.test(source),
      });
    }
    const stageOrnamentsCss = join(stage, 'src/modules/ornaments/ornaments.css');
    const cleanedOrnamentsCss = (await readFile(stageOrnamentsCss, 'utf8'))
      .replace(/[ \t]*\/\* ab-webp-only:start \*\/[\s\S]*?\/\* ab-webp-only:end \*\/[ \t]*\r?\n?/g, '');
    await writeFile(stageOrnamentsCss, cleanedOrnamentsCss);
    const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    const template = await readFile(join(stage, 'playground/index.html'), 'utf8');
    const bootstrap = template.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    if (!bootstrap?.includes("import('/playground/playground.mjs')")) throw new Error('Missing local Studio bootstrap');
    await writeFile(join(stage, 'playground/boot.mjs'), bootstrap.trim().replace("'/playground/playground.mjs'", "'./playground.mjs'") + '\n');
    await writeFile(join(stage, 'playground/theme.css'), compileThemeCss({ target: 'generic', bundleAllModules: true, characterPack: false }));
    await writeFile(join(stage, 'index.html'), onlineIndex(template, './playground/', base));
    await writeFile(join(stage, 'playground/index.html'), onlineIndex(template, './', base));
    const demo = await readFile(join(stage, 'playground/try.html'), 'utf8');
    const recipesDir = join(stage, 'recipes');
    await mkdir(recipesDir, { recursive: true });
    const loadedRecipes = new Map();
    for (const page of THEME_PAGES) {
      const dir = join(stage, 'themes', page.slug);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'index.html'), themePage(demo, page, base, { manifestHref: '../../manifest.webmanifest' }));
      const recipe = await loadThemePageRecipe(page, { rootUrl });
      loadedRecipes.set(page.slug, recipe);
      await writeFile(join(recipesDir, page.slug + '.json'), JSON.stringify(recipe, null, 2) + '\n');
    }
    await rm(join(stage, 'playground/try.html'));
    const marketTemplate = join(stage, 'playground/market.html');
    await mkdir(join(stage, 'market'));
    await writeFile(join(stage, 'market/index.html'), marketPage(await readFile(marketTemplate, 'utf8'), base, { manifestHref: '../manifest.webmanifest' }));
    await rm(marketTemplate);
    const catalog = await buildCatalogPayload({
      pages: THEME_PAGES,
      base,
      version: pkg.version,
      loadRecipe: page => loadedRecipes.get(page.slug),
    });
    await writeFile(join(stage, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
    await writeFile(join(stage, 'sitemap.xml'), buildSitemapXml(THEME_PAGES, base));
    await writeFile(join(stage, 'robots.txt'), buildRobotsTxt(base));
    await writeFile(join(stage, 'manifest.webmanifest'), JSON.stringify(buildWebManifest(base), null, 2) + '\n');
    await writeFile(join(stage, 'icon.svg'), studioIconSvg());
    await writeFile(join(stage, '.nojekyll'), '');
    const entries = await readdir(stage, { recursive: true, withFileTypes: true });
    const files = entries.filter(entry => entry.isFile()).map(entry => relative(stage, join(entry.parentPath, entry.name))).sort();
    await rm(out, { recursive: true, force: true });
    await rename(stage, out);
    return { out, files };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--out')) throw new Error('Usage: node scripts/build-studio.mjs [--out <dir>]');
  const { out, files } = await buildStudio({ out: args[1] });
  console.log(`Built Online Studio: ${files.length} files in ${out}`);
}

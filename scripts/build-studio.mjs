import { cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { compileThemeCss } from '../src/core/compile.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const inputs = ['src', 'playground', 'assets/chibi', 'examples/recipes'];
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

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

function onlineIndex(template, assetDir) {
  return template.replace('<html lang="en">', '<html lang="en" data-studio-mode="online">')
    .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">')
    .replaceAll('href="/playground/', 'href="' + assetDir)
    .replace(/<script>[\s\S]*?<\/script>/, '<script type="module" src="' + assetDir + 'boot.mjs"></script>');
}

export async function buildStudio({ out = 'dist-studio' } = {}) {
  out = await outputPath(out);
  await mkdir(dirname(out), { recursive: true });
  const work = await mkdtemp(join(dirname(out), '.studio-build-'));
  const stage = join(work, 'site');
  try {
    // A normal directory inherits the build user's umask and can be served by another user.
    await mkdir(stage);
    for (const input of inputs) await cp(join(root, input), join(stage, input), { recursive: true });
    const template = await readFile(join(stage, 'playground/index.html'), 'utf8');
    const bootstrap = template.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    if (!bootstrap?.includes("import('/playground/playground.mjs')")) throw new Error('Missing local Studio bootstrap');
    await writeFile(join(stage, 'playground/boot.mjs'), bootstrap.trim().replace("'/playground/playground.mjs'", "'./playground.mjs'") + '\n');
    await writeFile(join(stage, 'playground/theme.css'), compileThemeCss({ target: 'generic', bundleAllModules: true }));
    await writeFile(join(stage, 'index.html'), onlineIndex(template, './playground/'));
    await writeFile(join(stage, 'playground/index.html'), onlineIndex(template, './'));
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

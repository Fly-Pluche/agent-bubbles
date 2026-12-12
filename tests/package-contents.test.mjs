import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', root)));

test('npm tarball includes the public API, Studio, gallery and linked documentation', t => {
  const cache = mkdtempSync(join(tmpdir(), 'ab-pack-'));
  t.after(() => rmSync(cache, { recursive: true, force: true }));
  const [pack] = JSON.parse(execSync('npm pack --dry-run --json --ignore-scripts', {
    cwd: root, encoding: 'utf8', env: { ...process.env, npm_config_cache: cache },
  }));
  const paths = new Set(pack.files.map(file => file.path));
  const readme = readFileSync(new URL('README.md', root), 'utf8');
  const relativeLinks = [...readme.matchAll(/\[[^\]]*\]\(([^)\s#]+)(?:#[^)\s]*)?\)/g)]
    .map(match => match[1]).filter(link => !/^[\w+.-]+:/.test(link));
  const exportTargets = Object.values(pkg.exports).flatMap(entry =>
    typeof entry === 'string' ? [entry] : Object.values(entry),
  );
  for (const path of [
    pkg.types, ...exportTargets, ...Object.values(pkg.bin), ...relativeLinks,
    'playground/index.html', 'assets/chibi/ATTRIBUTION.md', 'CHANGELOG.md', 'LICENSE',
    'types/index.d.ts', 'schemas/recipe.schema.json', 'docs/architecture.md', 'docs/sdk.md',
    'SECURITY.md', 'CODE_OF_CONDUCT.md',
  ]) {
    const clean = path.replace(/^\.\//, '').replace(/\/$/, '');
    assert.ok(paths.has(clean) || [...paths].some(file => file.startsWith(clean + '/')), 'Missing from tarball: ' + path);
  }
  assert.equal([...paths].filter(file => /^assets\/chibi\/[^/]+\.webp$/.test(file)).length, 13);
  for (const path of paths) {
    assert.ok(pkg.files.some(entry => entry.endsWith('/') ? path.startsWith(entry) : path === entry) ||
      path === 'package.json', 'File outside the allowlist: ' + path);
    assert.doesNotMatch(path, /(?:^|\/)(?:tests|scripts|node_modules|\.git|dist|\.DS_Store)(?:\/|$)|^docs\/retro(?:\/|$)|(?:\.log|\.tmp|~)$/i);
  }
});

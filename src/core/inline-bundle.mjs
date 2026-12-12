// Link the project's small, static browser ESM graph without a build tool.
// Each module gets its own lexical scope. Only local, static ESM imports are
// accepted. Unexpected syntax fails at build time instead of leaking into custom.js.
import { readFileSync } from 'node:fs';
import { leanModuleIds } from './bundle-profile.mjs';
import { getHost } from '../adapters/hosts.mjs';
const sourceRoot = new URL('../', import.meta.url);
const bindings = list => list.split(',').map(item => item.trim()).filter(Boolean)
  .map(item => item.split(/\s+as\s+/));
const exportedObject = list => bindings(list).map(([name, alias = name]) => alias + ': ' + name);

const effectLeaves = new Set([
  'snowfall', 'sakura-rain', 'starlight', 'sparkles', 'sakura-burst', 'frost-melt',
  'pixel-pop', 'neon-pulse', 'corner-frost', 'sakura-twig', 'snow-drift',
  'starship', 'whale-fall', 'tokyo-rain', 'kyoto-autumn', 'firefly-forest', 'liquid-glass',
  'bubble-rise', 'maple-fall', 'prism', 'aurora-ribbon', 'matrix-glyph', 'ink-ripple',
]);

function omitModule(path, capabilities) {
  if (!capabilities) return false;
  if (path === 'modules/mascot/mascot.mjs') return !capabilities.has('mascot');
  if (path === 'modules/typing-fx/typing-fx.mjs') return ![...capabilities].some(id => id.startsWith('typing-fx/'));
  if (path === 'modules/ornaments/svg-ornaments.mjs') return ![...capabilities].some(id => id.startsWith('ornaments/'));
  const leaf = path.match(/^modules\/(backdrop|typing-fx|ornaments)\/([\w-]+)\.mjs$/);
  return leaf && effectLeaves.has(leaf[2]) && !capabilities.has(leaf[1] + '/' + leaf[2]);
}

export function bundleRuntime(options = {}) {
  const modules = new Map();
  const active = new Set();
  const blocks = [];
  const lean = options.lean && !options.bundleAllModules ? new Set(leanModuleIds(options.recipe)) : null;

  function link(url) {
    if (active.has(url.href)) throw new Error('Circular inline module: ' + url.pathname);
    if (modules.has(url.href)) return modules.get(url.href);
    if (!url.href.startsWith(sourceRoot.href) || !url.pathname.endsWith('.mjs')) {
      throw new TypeError('Expected a local browser module: ' + url.href);
    }
    const id = 'abModule' + modules.size;
    modules.set(url.href, id);
    active.add(url.href);
    const exports = [];
    const path = url.href.slice(sourceRoot.href.length);
    let source = readFileSync(url, 'utf8');
    if (path === 'modules/mascot/builtin-assets.mjs') {
      // The Node compiler embeds these assets for hosts without a module URL.
      source = 'export function browserBuiltinAvatars() { return {}; }';
    }
    const use = relative => link(new URL(relative, url));

    // Exclude entire feature leaves, including their private imports, in lean builds.
    if (omitModule(path, lean)) {
      // Disabled descriptors are never mounted. Keep their named bindings
      // present for registry construction and reject incompatible live patches.
      const names = [...source.matchAll(/^export (?:function|const) (\w+)/gm)].map(match => match[1]);
      source = names.map(name => 'export const ' + name + ' = null;').join('\n');
    }

    source = source.replace(/^import (\w+) from ['"]([^'"]+)['"];?/gm,
      (_, name, relative) => 'const ' + name + ' = ' + use(relative) + '.default;');
    source = source.replace(/^export default /gm,
      () => { exports.push('default: defaultValue'); return 'const defaultValue = '; });
    source = source.replace(/^import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"];?/gm,
      (_, names, relative) => {
        const members = bindings(names).map(([name, alias = name]) => name === alias ? name : name + ': ' + alias);
        return 'const { ' + members.join(', ') + ' } = ' + use(relative) + ';';
      });
    source = source.replace(/^export\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"];?/gm,
      (_, names, relative) => {
        const origin = use(relative);
        for (const [name, alias = name] of bindings(names)) exports.push(alias + ': ' + origin + '.' + name);
        return '';
      });
    source = source.replace(/^export\s*\*\s*from\s*['"]([^'"]+)['"];?/gm,
      (_, relative) => { exports.push('...' + use(relative)); return ''; });
    source = source.replace(/^export\s*\{([^}]*)\};?/gm,
      (_, names) => { exports.push(...exportedObject(names)); return ''; });
    source = source.replace(/^export (const|let|function|class) (\w+)/gm,
      (_, type, name) => { exports.push(name); return type + ' ' + name; });
    if (/^\s*(import|export)\b/m.test(source) || /\bimport\.meta\b/.test(source)) {
      throw new SyntaxError('Unsupported inline module syntax in ' + path);
    }
    active.delete(url.href);
    blocks.push('const ' + id + ' = (() => {\n' + source.trim() + '\nreturn { ' + exports.join(', ') + ' };\n})();');
    return id;
  }
  const { id, attach } = getHost(options.target ?? 'generic');
  const entry = options.browserExtension && id === 'generic' ? './browser/attach.mjs' : attach;
  const main = link(new URL('../adapters/' + entry, import.meta.url));
  return blocks.join('\n') + '\nconst attachRuntime = ' + main + '.attachRuntime;';
}

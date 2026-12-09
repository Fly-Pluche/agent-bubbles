import fs from 'node:fs';
import { defaultUserDir } from '../desktop-files.mjs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { compileThemeCss, compileRuntimeScript } from '../../core/compile.mjs';

export function getCodexThemeIntegrationPayload(options = {}) {
  const settings = { ...options, target: 'antigravity' };
  return { css: compileThemeCss(settings), js: compileRuntimeScript(settings) };
}

function readMarkedFile(userDir, type) {
  const path = join(userDir, `custom.${type}`);
  const stat = fs.statSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error(`Expected a regular file at ${path}`);
  if (!stat && fs.lstatSync(path, { throwIfNoEntry: false })) throw new Error(`Broken symlink at ${path}`);
  const source = stat ? fs.readFileSync(path, 'utf8') : '';
  const comment = (text) => type === 'css' ? `/* ${text} */` : `// ${text}`;
  const start = comment('>>> agent-bubbles:start >>>');
  const end = comment('<<< agent-bubbles:end <<<');
  const starts = [];
  const ends = [];
  for (const line of source.matchAll(/^[^\r\n]+/gm)) {
    if (line[0] === start) starts.push(line.index);
    if (line[0] === end) ends.push(line.index);
  }
  const [first] = starts;
  const [last] = ends;
  const installed = starts.length === 1;
  if (starts.length !== ends.length || starts.length > 1 || first > last) throw new Error(`Ambiguous agent-bubbles markers in ${path}; repair the marked block before retrying.`);

  return { path, stat, source, comment, start, end, first, last, installed };
}

export function inspectIntegrationFile(userDir, type) {
  try {
    const { path, stat, installed } = readMarkedFile(userDir, type);
    return { path, exists: Boolean(stat), installed, error: null };
  } catch (error) {
    return { path: join(userDir, 'custom.' + type), installed: false, error: error.message };
  }
}

function planFile(userDir, type, body) {
  const { path, stat, source, comment, start, end, first, last, installed } = readMarkedFile(userDir, type);
  let prefix = installed ? source.slice(0, first) : source;
  let suffix = installed ? source.slice(last + end.length) : '';
  // Record only bytes we added so files without a final newline round-trip exactly.
  let addedBreak = Boolean(prefix && !prefix.endsWith('\n'));
  let created = !stat;
  if (installed) {
    const metadata = source.slice(first + start.length, last).split(/\r?\n/, 3)[1] || '';
    const match = metadata.match(/agent-bubbles file=(created|existing) separator=(added|none)/);
    if (match) {
      created = match[1] === 'created';
      addedBreak = match[2] === 'added';
      if (addedBreak && prefix.endsWith('\n')) prefix = prefix.slice(0, -1);
      suffix = suffix.replace(/^\r?\n/, '');
    } else {
      addedBreak = false;
    }
  }
  let next = prefix + suffix;
  if (body != null) {
    const metadata = comment(`agent-bubbles file=${created ? 'created' : 'existing'} separator=${addedBreak ? 'added' : 'none'}`);
    next = prefix + (addedBreak ? '\n' : '') + [start, metadata, type === 'js' ? ';\n' + body : body, end, ''].join('\n') + suffix;
  }
  const remove = body == null && installed && created && !next;
  return { path, stat, source, next, remove, changed: remove || next !== source };
}

function atomicWrite(path, contents, mode) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, contents, { flag: 'wx', mode });
    fs.renameSync(temp, path);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function rejectSymlink(path) {
  if (fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error(`Studio cannot modify a symbolic link at ${path}.`);
  }
}

function planSavedRecipe(userDir, recipe) {
  const path = join(userDir, 'agent-bubbles.recipe.json');
  rejectSymlink(path);
  const stat = fs.statSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error(`Expected a regular file at ${path}`);
  const source = stat ? fs.readFileSync(path, 'utf8') : '';
  const next = JSON.stringify(recipe, null, 2) + '\n';
  return { path, stat, source, next, changed: source !== next };
}

function apply(userDir, payload, options) {
  userDir = resolve(userDir);
  if (options.studio) rejectSymlink(userDir);
  if (payload) fs.mkdirSync(userDir, { recursive: true });
  if (!fs.existsSync(userDir)) return { userDir, changed: [] };
  const lock = join(userDir, '.agent-bubbles.lock');
  try {
    fs.mkdirSync(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Theme installation is locked. Wait for the active install or uninstall. If it was interrupted, stop all writers, then remove the empty lock directory ${lock} and retry.`);
  }
  try {
    const edits = ['css', 'js'].map(type => {
      if (options.studio) rejectSymlink(join(userDir, `custom.${type}`));
      return planFile(userDir, type, payload?.[type]);
    });
    // The recipe is committed last, under the same lock and rollback as both host files.
    if (options.studio && payload) edits.push(planSavedRecipe(userDir, options.recipe));
    const applied = [];
    try {
      for (const edit of edits) {
        if (!edit.changed) continue;
        // Keep any existing user-managed symlink intact.
        const destination = !options.studio && edit.stat ? fs.realpathSync(edit.path) : edit.path;
        if (edit.remove) fs.unlinkSync(edit.path);
        else atomicWrite(destination, edit.next, edit.stat?.mode);
        applied.push({ ...edit, destination });
      }
    } catch (err) {
      for (const edit of applied.reverse()) {
        if (edit.stat) atomicWrite(edit.destination, edit.source, edit.stat.mode);
        else fs.rmSync(edit.path, { force: true });
      }
      throw err;
    }
    return { userDir, changed: applied.map(edit => edit.path) };
  } finally {
    fs.rmdirSync(lock);
  }
}

export function installToCodexTheme(options = {}) {
  return apply(options.userDir ?? defaultUserDir(), getCodexThemeIntegrationPayload(options), options);
}

export function uninstallFromCodexTheme(options = {}) {
  return apply(options.userDir ?? defaultUserDir(), null, options);
}

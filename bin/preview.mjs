import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { defaultUserDir, codexThemeInstalled, recipePathForTarget } from '../src/adapters/desktop-files.mjs';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { compileThemeCss } from '../src/core/compile.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { installToCodexTheme, uninstallFromCodexTheme } from '../src/adapters/antigravity/codex-theme.mjs';
import { getAutostartStatus } from '../src/adapters/autostart.mjs';
import { getHost } from '../src/adapters/hosts.mjs';
import { createBackup, listBackups, restoreBackup } from '../src/adapters/backup.mjs';
import { injectIntoHost, parsePort, probeHost } from '../src/adapters/cdp.mjs';
import { detectInstalledApp, runDoctor } from '../src/adapters/doctor.mjs';
import { exportDesktopBundle, importDesktopBundle } from '../src/adapters/export-bundle.mjs';
import { launchHost } from '../src/adapters/launch.mjs';
import { studioBase, shareMeta, themePage, marketPage } from './studio-pages.mjs';
import { DEFAULT_SHARE_BASE } from '../playground/share-link.mjs';
import { THEME_PAGES } from '../playground/theme-pages.mjs';

const DESKTOP_TARGETS = ['antigravity', 'codex', 'dsh'];

const root = fileURLToPath(new URL('../', import.meta.url));
const cliPath = resolve(root, 'bin/cli.mjs');
const MAX_BODY_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_BUNDLE_BYTES = 512 * 1024;
const MAX_EXPORT_BUNDLE_BYTES = 16 * 1024;
const BUNDLE_EXPORT_FILENAME = 'agent-bubbles-desktop.ab-bundle.json';
const types = {
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

function readSavedRecipes(userDir) {
  const savedRecipes = {};
  const savedRecipePaths = {};
  for (const target of DESKTOP_TARGETS) {
    const file = recipePathForTarget(userDir, target);
    savedRecipePaths[target] = file;
    try {
      const lst = lstatSync(file, { throwIfNoEntry: false });
      if (!lst || lst.isSymbolicLink() || !lst.isFile()) continue;
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      savedRecipes[target] = normalizeRecipe(parsed, { strict: false });
    } catch { /* Ignore unreadable or malformed recipe files */ }
  }
  return { savedRecipes, savedRecipePaths };
}

async function writeSavedRecipeAtomic(userDir, target, recipe) {
  const file = recipePathForTarget(userDir, target);
  await mkdir(userDir, { recursive: true });
  const lst = lstatSync(file, { throwIfNoEntry: false });
  if (lst?.isSymbolicLink()) throw new Error(`Refusing to write recipe through symbolic link: ${file}`);
  if (lst && !lst.isFile()) throw new Error(`Expected a regular file at ${file}`);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(recipe, null, 2) + '\n', { flag: 'wx', encoding: 'utf8' });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true }).catch(() => {});
  }
  return file;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let total = 0;
  let exceeded = false;
  const drainCap = Math.max(maxBytes, MAX_BODY_BYTES) + 64 * 1024;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    total += chunk.length;
    if (exceeded) {
      if (total > drainCap) {
        req.resume();
        break;
      }
      continue;
    }
    if (total > maxBytes) {
      exceeded = true;
      chunks.length = 0;
      if (total > drainCap) {
        req.resume();
        break;
      }
      continue;
    }
    chunks.push(chunk);
  }
  if (exceeded) {
    throw Object.assign(new Error('Request payload too large'), { statusCode: 413 });
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return JSON.parse(raw);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': types['.json'],
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(status === 413 && { Connection: 'close' }),
  });
  res.end(JSON.stringify(payload));
}

function serializeAutostartStatus(raw, target, fallbackPlatform) {
  if (!raw || typeof raw !== 'object') {
    return {
      target: String(target),
      platform: String(fallbackPlatform),
      installed: false,
      running: false,
      healthy: false,
      label: null,
      servicePath: null,
      recipeExists: false,
      recipeValid: false,
      recipeError: null,
      matchesTarget: false,
      matchesUserDir: false,
      targets: [],
      error: null,
      summary: '',
    };
  }
  const installed = Boolean(raw.installed);
  return {
    target: String(raw.target ?? target),
    platform: String(raw.platform ?? fallbackPlatform),
    installed,
    running: Boolean(raw.running),
    healthy: Boolean(raw.healthy),
    label: raw.label != null ? String(raw.label) : null,
    servicePath: raw.servicePath != null ? String(raw.servicePath) : null,
    recipeExists: Boolean(raw.recipeExists),
    recipeValid: Boolean(raw.recipeValid),
    recipeError: raw.recipeError != null ? String(raw.recipeError) : null,
    matchesTarget: raw.matchesTarget !== undefined ? Boolean(raw.matchesTarget) : installed,
    matchesUserDir: raw.matchesUserDir !== undefined ? Boolean(raw.matchesUserDir) : installed,
    targets: Array.isArray(raw.targets) ? raw.targets.map(item => String(item)) : [],
    error: raw.error != null ? String(raw.error) : null,
    summary: raw.summary != null ? String(raw.summary) : '',
  };
}

function serializeDoctorReport(report, fallbackPlatform, autostartByHost = null) {
  const rawHosts = Array.isArray(report?.hosts) ? report.hosts : [];
  const reportPlatform = report?.platform ?? fallbackPlatform;
  const hosts = rawHosts.map(entry => {
    const id = entry?.target ?? entry?.id ?? '';
    const name = entry?.name ?? (DESKTOP_TARGETS.includes(id) ? getHost(id).name : String(id));
    const rawHints = Array.isArray(entry?.fixHints)
      ? entry.fixHints
      : Array.isArray(entry?.hints)
        ? entry.hints
        : [];
    const rawAutostart = autostartByHost && Object.hasOwn(autostartByHost, id)
      ? autostartByHost[id]
      : entry?.autostart;
    return {
      id,
      name,
      installed: Boolean(entry?.installed),
      appPath: entry?.appPath ?? null,
      reachable: Boolean(entry?.cdp?.reachable ?? entry?.reachable),
      port: entry?.cdp?.port ?? entry?.port ?? null,
      savedRecipe: entry?.savedRecipe && typeof entry.savedRecipe === 'object'
        ? {
            exists: Boolean(entry.savedRecipe.exists),
            valid: Boolean(entry.savedRecipe.valid),
            path: entry.savedRecipe.path ?? null,
            error: entry.savedRecipe.error ?? null,
          }
        : null,
      autostart: serializeAutostartStatus(rawAutostart, id, reportPlatform),
      hints: rawHints.map(hint => ({
        category: String(hint?.category ?? 'general'),
        severity: String(hint?.severity ?? 'info'),
        title: String(hint?.title ?? ''),
        reason: String(hint?.reason ?? ''),
        commands: Array.isArray(hint?.commands) ? hint.commands.map(cmd => String(cmd)) : [],
      })),
    };
  });
  return {
    ok: Boolean(report?.ok ?? true),
    platform: reportPlatform,
    node: report?.node && typeof report.node === 'object'
      ? {
          ok: Boolean(report.node.ok),
          current: String(report.node.current ?? process.versions.node),
          required: String(report.node.required ?? '22.13.0'),
        }
      : null,
    hosts,
  };
}

export async function preview(port = 4173, { userDir = defaultUserDir(), shareBase = process.env.AGENT_BUBBLES_SHARE_BASE,
  platform = process.platform, launch = launchHost, detectApp = detectInstalledApp, doctor = runDoctor,
  autostartStatus = getAutostartStatus } = {}) {
  const base = studioBase(shareBase) || DEFAULT_SHARE_BASE;
  const studioToken = randomBytes(24).toString('hex');
  const recipePath = join(userDir, 'agent-bubbles.recipe.json');
  async function readInstalledApps() {
    const apps = {};
    for (const target of DESKTOP_TARGETS) {
      try {
        const result = await detectApp(target, { platform });
        apps[target] = {
          installed: Boolean(result?.installed),
          appPath: result?.appPath ?? null,
        };
      } catch {
        apps[target] = { installed: false, appPath: null };
      }
    }
    return apps;
  }
  const server = createServer({ requireHostHeader: false }, async (req, res) => {
    try {
      if (req.headersDistinct.host?.length !== 1 || !authorities.has(req.headers.host.toLowerCase())) {
        sendJson(res, 403, { ok: false, error: 'Invalid Studio host.' });
        return;
      }
      const url = new URL(req.url, 'http://localhost');
      const path = decodeURIComponent(url.pathname);
      if (path === '/api/host-status' && req.method === 'GET') {
        try {
          const target = url.searchParams.get('target');
          if (!DESKTOP_TARGETS.includes(target)) throw new Error('Unsupported target host: ' + target);
          const port = url.searchParams.has('port') ? parsePort(url.searchParams.get('port')) : undefined;
          const cdp = await probeHost({ target, port });
          sendJson(res, 200, target === 'antigravity'
            ? { ok: true, target, codexThemeInstalled: codexThemeInstalled(userDir), cdp }
            : { ok: true, defaultPort: getHost(target).defaultPort, ...cdp });
        } catch (error) {
          sendJson(res, 400, { ok: false, error: error.message });
        }
        return;
      }
      if (path === '/api/studio-info' && req.method === 'GET') {
        const installed = codexThemeInstalled(userDir);
        const { savedRecipes, savedRecipePaths } = readSavedRecipes(userDir);
        const installedApps = await readInstalledApps();
        let backups = [];
        try {
          backups = listBackups({ userDir });
        } catch {
          backups = [];
        }
        sendJson(res, 200, {
          cliPath, platform, savedRecipePath: recipePath,
          savedRecipePaths, savedRecipes, codexThemeInstalled: installed, canApplyLive: installed,
          installedApps, backups,
        });
        return;
      }
      if (path === '/api/doctor-hints' && req.method === 'GET') {
        try {
          let target;
          if (url.searchParams.has('target')) {
            const targets = url.searchParams.getAll('target');
            if (targets.length !== 1 || !DESKTOP_TARGETS.includes(targets[0])) {
              throw Object.assign(new Error('Unsupported target host: ' + (targets[0] ?? '')), { statusCode: 400 });
            }
            target = targets[0];
          }
          const doctorOptions = { target, userDir, platform, fixHints: true };
          if (doctor === runDoctor && detectApp !== detectInstalledApp) {
            doctorOptions.detectApp = detectApp;
          }
          const report = await doctor(doctorOptions);
          const autostartByHost = {};
          for (const entry of Array.isArray(report?.hosts) ? report.hosts : []) {
            const id = entry?.target ?? entry?.id ?? '';
            if (!DESKTOP_TARGETS.includes(id)) continue;
            try {
              autostartByHost[id] = await autostartStatus({ target: id, userDir, platform });
            } catch (err) {
              autostartByHost[id] = {
                target: id,
                platform,
                installed: false,
                running: false,
                healthy: false,
                error: err?.message || 'Autostart status check failed.',
              };
            }
          }
          sendJson(res, 200, serializeDoctorReport(report, platform, autostartByHost));
        } catch (error) {
          sendJson(res, error.statusCode ?? 400, { ok: false, error: error.message || 'Diagnostics failed.' });
        }
        return;
      }
      const mutationRoutes = new Set([
        '/api/apply-codex-theme', '/api/uninstall-codex-theme',
        '/api/apply-host', '/api/uninstall-host', '/api/save-recipe', '/api/temporary-host',
        '/api/backup-host', '/api/restore-host',
        '/api/export-bundle', '/api/import-bundle',
      ]);
      if (mutationRoutes.has(path) && req.method === 'POST') {
        if (!origins.has(req.headers.origin) || req.headers['x-ab-studio-token'] !== studioToken) {
          sendJson(res, 403, { ok: false, error: 'Invalid Studio origin or session token.' });
          return;
        }
        if (req.headersDistinct['content-type']?.length !== 1 || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'])) {
          sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json.' });
          return;
        }
        try {
          const maxBytes = path === '/api/import-bundle'
            ? MAX_IMPORT_BUNDLE_BYTES
            : path === '/api/export-bundle'
              ? MAX_EXPORT_BUNDLE_BYTES
              : MAX_BODY_BYTES;
          const body = await readJsonBody(req, maxBytes);
          if (path === '/api/export-bundle') {
            if (!isPlainObject(body) || Object.getOwnPropertyNames(body).some(key => key !== 'includeInlineAssets')) {
              throw Object.assign(new TypeError('Export bundle request only accepts optional includeInlineAssets.'), { statusCode: 400 });
            }
            if (body.includeInlineAssets !== undefined && typeof body.includeInlineAssets !== 'boolean') {
              throw Object.assign(new TypeError('includeInlineAssets must be a boolean.'), { statusCode: 400 });
            }
            const exported = exportDesktopBundle({
              userDir,
              includeInlineAssets: body.includeInlineAssets === true,
              platform,
            });
            sendJson(res, 200, {
              ok: true,
              filename: BUNDLE_EXPORT_FILENAME,
              bundle: exported.bundle,
              hostCount: exported.targets.length,
              omittedAssets: exported.omittedAssets,
            });
            return;
          }
          if (path === '/api/import-bundle') {
            if (!isPlainObject(body) || Object.getOwnPropertyNames(body).some(key => key !== 'bundle' && key !== 'dryRun')) {
              throw Object.assign(new TypeError('Import bundle request only accepts bundle and optional dryRun.'), { statusCode: 400 });
            }
            if (body.dryRun !== undefined && typeof body.dryRun !== 'boolean') {
              throw Object.assign(new TypeError('dryRun must be a boolean.'), { statusCode: 400 });
            }
            let bundlePayload = body.bundle;
            if (typeof bundlePayload === 'string') {
              try {
                bundlePayload = JSON.parse(bundlePayload);
              } catch (error) {
                throw Object.assign(new TypeError('Bundle payload is not valid JSON: ' + error.message), { statusCode: 400 });
              }
            }
            if (!isPlainObject(bundlePayload)) {
              throw Object.assign(new TypeError('A desktop bundle JSON object is required.'), { statusCode: 400 });
            }
            const imported = importDesktopBundle(bundlePayload, {
              userDir,
              backup: true,
              dryRun: body.dryRun === true,
              platform,
            });
            const { savedRecipes } = readSavedRecipes(userDir);
            let backups = [];
            try {
              backups = listBackups({ userDir });
            } catch {
              backups = [];
            }
            const actions = Object.fromEntries(
              Object.entries(imported.hosts || {}).map(([targetId, info]) => [targetId, info.action]),
            );
            sendJson(res, 200, {
              ok: true,
              dryRun: Boolean(imported.dryRun),
              importedHosts: imported.targets,
              actions,
              diffs: imported.diffs,
              backup: imported.backup
                ? {
                    id: imported.backup.id,
                    path: imported.backup.path,
                    createdAt: imported.backup.createdAt,
                    fileCount: imported.backup.fileCount,
                  }
                : null,
              backups,
              savedRecipes,
            });
            return;
          }
          if (path === '/api/backup-host') {
            if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length > 0) {
              throw Object.assign(new TypeError('Backup request does not accept parameters.'), { statusCode: 400 });
            }
            const created = createBackup({ userDir, platform });
            const backups = listBackups({ userDir });
            sendJson(res, 200, {
              ok: true,
              id: created.id,
              backupPath: created.path,
              count: created.fileCount,
              backups,
            });
            return;
          }
          if (path === '/api/restore-host') {
            if (!body || typeof body !== 'object' || Array.isArray(body) ||
                Object.keys(body).some(key => key !== 'id')) {
              throw Object.assign(new TypeError('Restore request only accepts an optional snapshot id.'), { statusCode: 400 });
            }
            const requestedId = body.id;
            if (requestedId !== undefined && (typeof requestedId !== 'string' ||
                requestedId === '.' || requestedId === '..' || !/^[A-Za-z0-9._-]+$/.test(requestedId))) {
              throw Object.assign(new TypeError('Invalid backup snapshot id.'), { statusCode: 400 });
            }
            const backups = listBackups({ userDir });
            if (!backups.length) {
              throw Object.assign(new Error('No backups found.'), { statusCode: 404 });
            }
            const snapshot = requestedId !== undefined
              ? backups.find(item => item.id === requestedId)
              : backups[0];
            if (!snapshot) {
              throw Object.assign(new Error('Backup snapshot not found.'), { statusCode: 404 });
            }
            const restored = restoreBackup({ from: snapshot.path, userDir });
            sendJson(res, 200, {
              ok: true,
              id: snapshot.id,
              restoredCount: restored.restoredCount,
              from: restored.from,
            });
            return;
          }
          const target = body?.target ?? 'antigravity';
          if (!DESKTOP_TARGETS.includes(target)) {
            throw Object.assign(new Error(`Unsupported target host: ${target}`), { statusCode: 400 });
          }
          const port = body?.port == null || body.port === '' ? undefined : parsePort(body.port);
          // Never forward arbitrary request keys to the launcher. Only a deliberate
          // launch request can open an app, and only at its standard installation.
          if (path === '/api/temporary-host') {
            if (!body?.target || Object.keys(body).some(key => !['target', 'recipe', 'port', 'clean', 'launch'].includes(key)) ||
                [body.clean, body.launch].some(flag => flag !== undefined && typeof flag !== 'boolean') ||
                (body.clean && body.launch)) {
              throw new TypeError('Select a desktop host and a valid action.');
            }
            if (body.launch && platform !== 'darwin' && !(platform === 'win32' && target === 'antigravity')) {
              throw new TypeError('Use the terminal instructions with your application path.');
            }
            const clean = body.clean === true;
            if (!clean && !body.recipe) throw new TypeError('A preview recipe is required.');
            const recipe = clean ? undefined : normalizeRecipe(body.recipe, { strict: true });
            const result = body.launch
              ? (await launch({ target, port, recipe, platform })).injection
              : await injectIntoHost({ target, port, recipe, clean });
            const applied = result.updated.length > 0;
            const ok = result.failed.length === 0 && (clean || applied);
            sendJson(res, 200, { ok, target, ...result, partial: applied && !ok,
              ...(!ok && { error: result.failed[0]?.error || 'No matching chat window. Open a chat and check the port.' }) });
            return;
          }
          const installed = codexThemeInstalled(userDir);
          if (path === '/api/uninstall-codex-theme' || (path === '/api/uninstall-host' && target === 'antigravity')) {
            const result = uninstallFromCodexTheme({ userDir, studio: true });
            sendJson(res, 200, { ok: true, target: 'antigravity', codexThemeInstalled: installed, ...result });
            return;
          }
          if (path === '/api/uninstall-host') {
            const result = await injectIntoHost({ target, port, clean: true });
            sendJson(res, 200, { ok: true, target, ...result });
            return;
          }
          const recipe = normalizeRecipe(body?.recipe ?? body, { strict: true });
          if (path === '/api/save-recipe') {
            const savedPath = await writeSavedRecipeAtomic(userDir, target, recipe);
            sendJson(res, 200, { ok: true, target, recipePath: savedPath, recipe });
            return;
          }
          if (path === '/api/apply-codex-theme' || target === 'antigravity') {
            const result = installToCodexTheme({ userDir, recipe, studio: true });
            sendJson(res, 200, { ok: true, target: 'antigravity', recipePath, codexThemeInstalled: installed, recipe, ...result });
            return;
          }
          const savedPath = await writeSavedRecipeAtomic(userDir, target, recipe);
          const result = await injectIntoHost({ target, port, recipe });
          const applied = result.updated.length > 0;
          sendJson(res, 200, { ok: applied, applied, partial: applied && result.failed.length > 0,
            saved: true, target, recipePath: savedPath, recipe, ...result,
            ...(!applied && { error: 'No chat windows were updated. Open a chat and check the debugging port.' }) });
        } catch (error) {
          sendJson(res, error.statusCode ?? 400, { ok: false, error: error.message || 'Apply failed.' });
        }
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD, POST' }).end();
        return;
      }
      if (path === '/playground/theme.css') {
        const css = compileThemeCss({ target: 'generic', bundleAllModules: true });
        res.writeHead(200, { 'Content-Type': types['.css'], 'Cache-Control': 'no-store' });
        res.end(req.method === 'HEAD' ? undefined : css);
        return;
      }
      const demo = THEME_PAGES.find(page => path === '/themes/' + page.slug ||
        path === '/themes/' + page.slug + '/' || path === '/themes/' + page.slug + '/index.html');
      if (path === '/market' || (demo && path === '/themes/' + demo.slug)) {
        res.writeHead(308, { Location: path + '/' + url.search }).end();
        return;
      }
      const market = path === '/market/' || path === '/market/index.html';
      if (['/playground/try.html', '/playground/market.html'].includes(path)) throw new Error('Template only');
      const routePath = market ? '/playground/market.html' : demo ? '/playground/try.html' : path === '/' ? '/playground/index.html' : path;
      const type = types[extname(routePath)];
      const recipeRoute = /^\/examples\/recipes\/[a-z0-9-]+\.json$/.test(routePath);
      if (!type || (!recipeRoute && !/^\/(src|playground|assets)\//.test(routePath))) throw new Error('Missing route');
      const file = await realpath(resolve(root, '.' + routePath));
      if (recipeRoute && !file.endsWith('.json')) throw new Error('Missing recipe');
      const allowedDirs = recipeRoute ? ['examples/recipes'] : ['src', 'playground', 'assets'];
      if (!allowedDirs.some(dir => file.startsWith(resolve(root, dir) + sep))) throw new Error('Missing file');
      let data = await readFile(file);
      const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (type === types['.html']) {
        headers['Content-Security-Policy'] = "frame-ancestors 'none'";
        headers['X-Frame-Options'] = 'DENY';
        if (market) {
          data = marketPage(data.toString('utf8'), base);
        } else if (demo) {
          data = themePage(data.toString('utf8'), demo, base);
        } else if (routePath === '/playground/index.html') {
          data = data.toString('utf8').replace('<head>', () =>
            `<head>\n  ${shareMeta(base)}\n  <meta name="ab-platform" content="${platform}">\n  <meta name="ab-studio-token" content="${studioToken}">`);
        }
      }
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', ok);
  });
  const actualPort = server.address().port;
  const authorities = new Set([`127.0.0.1:${actualPort}`, `localhost:${actualPort}`]);
  const origins = new Set([...authorities].map(host => `http://${host}`));
  console.log(`Agent Bubbles Playground · http://127.0.0.1:${actualPort}/`);
  return server;
}

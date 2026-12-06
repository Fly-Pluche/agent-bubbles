import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { compileThemeCss } from '../src/core/compile.mjs';
import { normalizeRecipe } from '../src/core/recipe.mjs';
import { installToCodexTheme, uninstallFromCodexTheme } from '../src/adapters/antigravity/codex-theme.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cliPath = resolve(root, 'bin/cli.mjs');
const defaultUserDir = () => join(homedir(), '.gemini', 'antigravity', 'codex-theme', 'user');
const MAX_BODY_BYTES = 10 * 1024 * 1024;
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

function codexThemeInstalled(userDir) {
  // Studio itself creates user/custom.css. Only the host ships the core directory.
  return statSync(resolve(userDir, '../core'), { throwIfNoEntry: false })?.isDirectory() === true;
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      req.resume();
      throw Object.assign(new Error('Request payload too large'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return JSON.parse(raw);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': types['.json'],
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
}

export async function preview(port = 4173, { userDir = defaultUserDir() } = {}) {
  const studioToken = randomBytes(24).toString('hex');
  const recipePath = join(userDir, 'agent-bubbles.recipe.json');
  const server = createServer({ requireHostHeader: false }, async (req, res) => {
    try {
      if (req.headersDistinct.host?.length !== 1 || !authorities.has(req.headers.host.toLowerCase())) {
        sendJson(res, 403, { ok: false, error: 'Invalid Studio host.' });
        return;
      }
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (path === '/api/studio-info' && req.method === 'GET') {
        const installed = codexThemeInstalled(userDir);
        sendJson(res, 200, { cliPath, platform: process.platform, savedRecipePath: recipePath, codexThemeInstalled: installed, canApplyLive: installed });
        return;
      }
      if ((path === '/api/apply-codex-theme' || path === '/api/uninstall-codex-theme') && req.method === 'POST') {
        if (!origins.has(req.headers.origin) || req.headers['x-ab-studio-token'] !== studioToken) {
          sendJson(res, 403, { ok: false, error: 'Invalid Studio origin or session token.' });
          return;
        }
        if (req.headersDistinct['content-type']?.length !== 1 || !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'])) {
          sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json.' });
          return;
        }
        try {
          const body = await readJsonBody(req);
          const installed = codexThemeInstalled(userDir);
          if (path === '/api/uninstall-codex-theme') {
            const result = uninstallFromCodexTheme({ userDir, studio: true });
            sendJson(res, 200, { ok: true, codexThemeInstalled: installed, ...result });
            return;
          }
          const recipe = normalizeRecipe(body?.recipe ?? body, { strict: true });
          const result = installToCodexTheme({ userDir, recipe, studio: true });
          sendJson(res, 200, { ok: true, recipePath, codexThemeInstalled: installed, ...result });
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
      const routePath = path === '/' ? '/playground/index.html' : path;
      const type = types[extname(routePath)];
      if (!type || !/^\/(src|playground|assets)\//.test(routePath)) throw new Error('Missing route');
      const file = await realpath(resolve(root, '.' + routePath));
      if (!['src', 'playground', 'assets'].some(dir => file.startsWith(resolve(root, dir) + sep))) throw new Error('Missing file');
      let data = await readFile(file);
      const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (type === types['.html']) {
        headers['Content-Security-Policy'] = "frame-ancestors 'none'";
        headers['X-Frame-Options'] = 'DENY';
        if (routePath === '/playground/index.html') {
          data = data.toString('utf8').replace('<head>', `<head>\n  <meta name="ab-studio-token" content="${studioToken}">`);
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

import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveCompileRecipe } from '../core/compile-options.mjs';
import { injectIntoHost, parsePort } from './cdp.mjs';
import { defaultUserDir, desktopHost, inspectSavedRecipe } from './desktop-files.mjs';

export function watchHost(options = {}) {
  const { target = 'antigravity', port, portFile, userDir = defaultUserDir(), interval = 2000,
    intervalMs = interval, maxBackoffMs = Math.max(10000, Number(intervalMs)),
    cleanOnStop = false, onEvent = () => {}, lean = false, bundleAllModules = false, ...theme } = options;
  const targets = [...new Set(target.split(',').map(id => desktopHost(id.trim()).id))];
  if (targets.length > 1 && (port != null || portFile != null)) {
    throw new TypeError('--port and --port-file require a single --target.');
  }
  if (port != null && portFile != null) throw new TypeError('Choose either --port or --port-file.');
  if (port != null) parsePort(port);
  if (!/^\d+$/.test(intervalMs) || +intervalMs < 250 || +intervalMs > 60000) {
    throw new TypeError('--interval must be 250..60000 milliseconds.');
  }
  if (!Number.isSafeInteger(maxBackoffMs) || maxBackoffMs < +intervalMs || maxBackoffMs > 2147483647) {
    throw new TypeError('maxBackoffMs must be a valid timer interval at least as large as intervalMs.');
  }

  const followSaved = !Object.keys(theme).length;
  const initial = resolveCompileRecipe(theme);
  const bundle = { lean, bundleAllModules, builtinAvatars: theme.builtinAvatars,
    ...(theme.characterPack === false && { characterPack: false }) };
  const digestOf = recipe => createHash('sha256').update(JSON.stringify([recipe, bundle])).digest('hex');
  const initialDigest = digestOf(initial);
  const controller = new AbortController();
  const { signal } = controller;

  async function follow(target) {
    let recipe = initial, digest = initialDigest;
    let waiting = false, waitMs = +intervalMs, lastError, recipeError;
    while (!signal.aborted) {
      try {
        if (followSaved) {
          const saved = inspectSavedRecipe(userDir, target, { includeRecipe: true });
          if (saved.error && saved.error !== recipeError) onEvent({ type: 'error', target, error: saved.error });
          recipeError = saved.error;
          // A partially written file must not replace the last valid theme.
          if (!recipeError) {
            recipe = saved.recipe ?? initial;
            digest = saved.valid ? digestOf(recipe) : initialDigest;
          }
        }
        const result = await injectIntoHost({ ...bundle, recipe, target, port, portFile, watchDigest: digest, signal });
        if (signal.aborted) break;
        const noWindows = !result.updated.length && !result.unchanged.length && !result.failed.length;
        if (noWindows && !waiting) onEvent({ type: 'waiting', target, error: 'No matching chat window.' });
        waiting = noWindows;
        waitMs = +intervalMs;
        if (result.updated.length) onEvent({ type: 'applied', target, ...result });
        if (result.failed.length) throw new Error(result.failed.map(f => f.id + ': ' + f.error).join(', '));
        lastError = undefined;
      } catch (error) {
        if (signal.aborted) break;
        if (error.code === 'HOST_UNREACHABLE') {
          if (!waiting) onEvent({ type: 'waiting', target, error: error.message });
          waiting = true;
          waitMs = Math.min(maxBackoffMs, waitMs * 2);
          lastError = undefined;
        } else if (error.message !== lastError) {
          onEvent({ type: 'error', target, error: error.message });
          lastError = error.message;
        }
      }
      try { await delay(waitMs, undefined, { signal }); }
      catch (error) { if (!signal.aborted) throw error; }
    }
  }

  const done = Promise.all(targets.map(target => Promise.resolve().then(() => follow(target)))).then(async () => {
    if (cleanOnStop === true) {
      for (const target of targets) {
        try {
          const { failed } = await injectIntoHost({ target, port, portFile, clean: true });
          for (const failure of failed) onEvent({ type: 'error', target, error: failure.error });
        } catch (error) { onEvent({ type: 'error', target, error: error.message }); }
      }
    }
    onEvent({ type: 'stopped' });
  });
  return { targets: [...targets], done, stop() { controller.abort(); return done; } };
}

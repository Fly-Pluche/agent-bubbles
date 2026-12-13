import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveCompileRecipe } from '../core/compile-options.mjs';
import { createAntigravityRelaunchController } from './antigravity/relaunch.mjs';
import { injectIntoHost, parsePort } from './cdp.mjs';
import { defaultUserDir, desktopHost, inspectSavedRecipe } from './desktop-files.mjs';

function errorMessage(error) {
  if (error instanceof Error) return error.message || error.name;
  if (error && typeof error === 'object' && typeof error.message === 'string') return error.message;
  return String(error ?? 'Unknown error');
}

function errorCode(error) {
  return error && typeof error === 'object' ? error.code : undefined;
}

export function watchHost(options = {}) {
  const { target = 'antigravity', port, portFile, userDir = defaultUserDir(), interval = 2000,
    autoRelaunch = false, appPath, relaunchController, deferToHostIntegration = false,
    fastWatchMs = 400, fastWatchDurationMs = 20000,
    intervalMs = interval, maxBackoffMs = Math.max(autoRelaunch ? 3000 : 10000, Number(intervalMs)),
    cleanOnStop = false, onEvent = () => {}, lean = false, bundleAllModules = false,
    signal: externalSignal, ...theme } = options;
  if (typeof target !== 'string' || !target.trim()) {
    throw new TypeError('Choose a desktop host: antigravity, codex or dsh.');
  }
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
  if (!Number.isFinite(fastWatchMs) || fastWatchMs < 50 || fastWatchMs > 60000) {
    throw new TypeError('fastWatchMs must be 50..60000 milliseconds.');
  }
  if (!Number.isFinite(fastWatchDurationMs) || fastWatchDurationMs < 0 || fastWatchDurationMs > 300000) {
    throw new TypeError('fastWatchDurationMs must be 0..300000 milliseconds.');
  }
  if (typeof onEvent !== 'function') {
    throw new TypeError('onEvent must be a function.');
  }
  if (externalSignal !== undefined && (typeof externalSignal !== 'object' || externalSignal === null || typeof externalSignal.aborted !== 'boolean')) {
    throw new TypeError('signal must be an AbortSignal.');
  }

  const relaunchCtrl = autoRelaunch && targets.includes('antigravity')
    ? relaunchController ?? createAntigravityRelaunchController({ appPath }) : null;
  const followSaved = !Object.keys(theme).length;
  const initial = resolveCompileRecipe(theme);
  const bundle = { lean, bundleAllModules, builtinAvatars: theme.builtinAvatars,
    ...(theme.characterPack === false && { characterPack: false }) };
  const digestOf = recipe => createHash('sha256').update(JSON.stringify([recipe, bundle])).digest('hex');
  const initialDigest = digestOf(initial);
  const controller = new AbortController();
  const { signal } = controller;

  const emitEvent = payload => {
    try {
      onEvent(payload);
    } catch {
      // Keep the watcher loop alive and teardown clean if a caller's listener throws.
    }
  };

  let stopped = false;
  const abortController = reason => {
    if (stopped) return;
    stopped = true;
    controller.abort(reason);
  };
  let onExternalAbort = null;
  if (externalSignal) {
    if (externalSignal.aborted) {
      abortController(externalSignal.reason);
    } else {
      onExternalAbort = () => abortController(externalSignal.reason);
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  async function follow(target) {
    let recipe = initial, digest = initialDigest;
    let waitingState = null, waitMs = +intervalMs, lastError, recipeError, fastWatchUntil = 0;
    while (!signal.aborted) {
      try {
        if (followSaved) {
          const saved = inspectSavedRecipe(userDir, target, { includeRecipe: true });
          if (saved.error && saved.error !== recipeError) emitEvent({ type: 'error', target, error: saved.error });
          recipeError = saved.error;
          // A partially written file must not replace the last valid theme.
          if (!recipeError) {
            recipe = saved.recipe ?? initial;
            digest = saved.valid ? digestOf(recipe) : initialDigest;
          }
        }
        const result = await injectIntoHost({ ...bundle, recipe, target, port, portFile, appPath,
          watchDigest: digest, deferToHostIntegration, signal });
        if (signal.aborted) break;
        const updated = Array.isArray(result?.updated) ? result.updated : [];
        const unchanged = Array.isArray(result?.unchanged) ? result.unchanged : [];
        const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
        const failed = Array.isArray(result?.failed) ? result.failed : [];
        if (updated.length || unchanged.length) {
          if (target === 'antigravity') await relaunchCtrl?.markCdpAttached();
          fastWatchUntil = 0;
        }
        const noWindows = !updated.length && !unchanged.length && !failed.length;
        if (noWindows) {
          // Endpoint is reachable without a matching chat window: emit diagnostics, never blind-relaunch.
          const nextState = `reachable-no-window:${result.port}`;
          if (waitingState !== nextState) {
            const skippedCount = skipped.length;
            const autoRelaunchSkipped = Boolean(relaunchCtrl && target === 'antigravity');
            const detail = skippedCount
              ? `CDP reachable on port ${result.port}; ${skippedCount} non-chat target(s) skipped`
              : `CDP reachable on port ${result.port}; 0 open targets`;
            emitEvent({
              type: 'waiting',
              target,
              status: 'reachable-no-window',
              reachable: true,
              port: result.port,
              skippedCount,
              totalTargets: skippedCount,
              autoRelaunchSkipped,
              error: `No matching chat window (${detail}).`,
            });
            if (signal.aborted) break;
          }
          waitingState = nextState;
        } else {
          waitingState = null;
        }
        if (updated.length) emitEvent({ type: 'applied', target, ...result });
        if (signal.aborted) break;
        if (failed.length) throw new Error(failed.map(f => f.id + ': ' + f.error).join(', '));
        waitMs = +intervalMs;
        lastError = undefined;
      } catch (error) {
        if (signal.aborted) break;
        const code = errorCode(error);
        const msg = errorMessage(error);
        if (code === 'HOST_UNREACHABLE') {
          if (waitingState !== 'unreachable') {
            emitEvent({
              type: 'waiting',
              target,
              status: 'unreachable',
              reachable: false,
              port: port != null ? Number(port) : null,
              skippedCount: 0,
              totalTargets: 0,
              autoRelaunchSkipped: false,
              error: msg,
            });
          }
          if (signal.aborted) break;
          waitingState = 'unreachable';
          waitMs = Math.min(maxBackoffMs, Math.max(+intervalMs, waitMs * 2));
          let outcome = null;
          if (target === 'antigravity' && relaunchCtrl) {
            try {
              outcome = await relaunchCtrl.maybeAutoRelaunch({ hasActivePort: false });
            } catch (relaunchError) {
              outcome = { action: 'error', error: errorMessage(relaunchError) };
            }
          }
          if (signal.aborted) break;
          if (outcome?.action === 'relaunched') {
            emitEvent({ type: 'relaunched', target, pid: outcome.pid, elapsedSec: outcome.elapsedSec, reason: outcome.reason });
            fastWatchUntil = Date.now() + fastWatchDurationMs;
            waitMs = fastWatchMs;
            waitingState = null;
          } else if (outcome?.action === 'wait') {
            waitMs = Math.min(1000, +intervalMs);
          } else if (outcome?.action === 'exempt' && outcome.firstNotice) {
            emitEvent({ type: 'exempt', target, pid: outcome.pid, elapsedSec: outcome.elapsedSec, reason: outcome.reason });
          }
          if (outcome?.action === 'error' && outcome.error !== lastError) {
            emitEvent({ type: 'error', target, error: outcome.error });
          }
          lastError = outcome?.error;
        } else {
          // Transient CDP disconnect, socket reset, or unexpected tick error: emit deduplicated error and back off cleanly.
          waitMs = Math.min(maxBackoffMs, Math.max(+intervalMs, waitMs * 2));
          if (msg !== lastError) {
            emitEvent({ type: 'error', target, error: msg });
            lastError = msg;
          }
        }
      }
      if (signal.aborted) break;
      if (Date.now() < fastWatchUntil) waitMs = Math.min(waitMs, fastWatchMs);
      try { await delay(waitMs, undefined, { signal }); }
      catch (error) { if (!signal.aborted) throw error; }
    }
  }

  const done = Promise.all(targets.map(target => Promise.resolve().then(() => follow(target)))).then(async () => {
    if (cleanOnStop === true) {
      for (const target of targets) {
        try {
          const res = await injectIntoHost({ target, port, portFile, appPath, clean: true });
          const failed = Array.isArray(res?.failed) ? res.failed : [];
          for (const failure of failed) emitEvent({ type: 'error', target, error: failure.error });
        } catch (error) { emitEvent({ type: 'error', target, error: errorMessage(error) }); }
      }
    }
    emitEvent({ type: 'stopped' });
  }).finally(() => {
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  });
  return {
    targets: [...targets],
    done,
    stop() {
      abortController();
      return done;
    },
  };
}

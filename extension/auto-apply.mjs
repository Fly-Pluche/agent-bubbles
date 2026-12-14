export const STORAGE_KEY = 'agentBubblesExtensionState';
export const AUTO_APPLY_MAX_WAIT_MS = 8000;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isValidPersistedEntry(entry) {
  if (!isPlainObject(entry)) return false;
  if (!isPlainObject(entry.recipe)) return false;
  const recipe = entry.recipe;
  return typeof recipe.basePreset === 'string' && recipe.basePreset.length > 0 && recipe.basePreset.length <= 64;
}

export async function runAutoApply(options = {}) {
  const win = options.win ?? globalThis;
  const doc = options.doc ?? win.document ?? null;
  const api = options.api ?? win.browser ?? win.chrome ?? null;
  const origin = typeof options.locationOrigin === 'string'
    ? options.locationOrigin
    : (typeof win.location?.origin === 'string' ? win.location.origin : '');
  const maxWaitMs = typeof options.maxWaitMs === 'number' && Number.isFinite(options.maxWaitMs) && options.maxWaitMs > 0
    ? Math.min(options.maxWaitMs, AUTO_APPLY_MAX_WAIT_MS)
    : AUTO_APPLY_MAX_WAIT_MS;
  const ObserverCtor = options.MutationObserverCtor ?? win.MutationObserver ?? null;

  if (!origin || !origin.startsWith('https://')) {
    return { ok: false, status: 'unsupported-origin' };
  }
  if (!api?.storage?.local?.get || typeof win.__AB_EXT_MOUNT__ !== 'function') {
    return { ok: false, status: 'unavailable' };
  }

  let saved;
  try {
    const bag = await api.storage.local.get(STORAGE_KEY);
    saved = bag?.[STORAGE_KEY];
  } catch {
    return { ok: false, status: 'storage-error' };
  }

  if (!isPlainObject(saved) || !isPlainObject(saved.persistedOrigins) || saved.persistedOrigins[origin] !== true) {
    return { ok: false, status: 'not-persisted' };
  }

  const entry = isPlainObject(saved.persistedRecipes) && Object.hasOwn(saved.persistedRecipes, origin)
    ? saved.persistedRecipes[origin]
    : null;
  if (!isValidPersistedEntry(entry)) {
    return { ok: false, status: 'missing-recipe' };
  }

  const tryMount = () => {
    try {
      const mounted = Boolean(win.__AB_EXT_MOUNT__(entry.recipe));
      if (mounted) {
        if (typeof win.__AGENT_BUBBLES__?.setZen === 'function') {
          try {
            win.__AGENT_BUBBLES__.setZen(Boolean(entry.zen));
          } catch {}
        }
        return true;
      }
      try {
        win.__AGENT_BUBBLES__?.destroy?.();
      } catch {}
      return false;
    } catch {
      return false;
    }
  };

  if (tryMount()) {
    return { ok: true, status: 'mounted', immediate: true };
  }

  const targetNode = doc?.body ?? doc?.documentElement ?? null;
  if (!targetNode || typeof ObserverCtor !== 'function') {
    return { ok: false, status: 'no-chat', immediate: true };
  }

  return new Promise(resolve => {
    let settled = false;
    let scheduled = false;
    let timerId = null;
    let observer = null;

    const cleanup = () => {
      if (observer) {
        try {
          observer.disconnect();
        } catch {}
        observer = null;
      }
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const finish = result => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const attempt = () => {
      scheduled = false;
      if (settled) return;
      if (tryMount()) {
        finish({ ok: true, status: 'mounted', immediate: false });
      }
    };

    observer = new ObserverCtor(() => {
      if (settled || scheduled) return;
      scheduled = true;
      queueMicrotask(attempt);
    });

    try {
      observer.observe(targetNode, { childList: true, subtree: true });
    } catch {
      finish({ ok: false, status: 'observer-error', immediate: false });
      return;
    }

    timerId = setTimeout(() => {
      if (tryMount()) {
        finish({ ok: true, status: 'mounted', immediate: false });
      } else {
        finish({ ok: false, status: 'timeout', immediate: false });
      }
    }, maxWaitMs);
  });
}

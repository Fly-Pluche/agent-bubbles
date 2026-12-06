import { resolveBuildOptions } from '../../core/compile-options.mjs';
import { renderRuntimeScript } from '../runtime.mjs';

export { renderRuntimeScript };

export function generateRuntimeScript(options = {}) {
  return renderRuntimeScript(resolveBuildOptions({ target: 'antigravity', ...options }), options);
}

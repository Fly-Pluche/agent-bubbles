import { attachHostRuntime } from '../attach-host.mjs';

export function attachRuntime(config = {}, host) {
  return attachHostRuntime(config, host);
}

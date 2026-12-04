import { matchModel } from '../modules/mascot/matcher.mjs';

export function resolvePersona(input, fallback = 'gemini', modelBindings = []) {
  return matchModel(input, modelBindings, fallback)?.id ?? fallback;
}

export function normalizeStatus(raw, fallback = 'idle') {
  const value = String(raw ?? '').trim().toLowerCase();
  if (/^(error|failed|failure)$/.test(value)) return 'error';
  if (/^(done|completed|complete|success)$/.test(value)) return 'done';
  if (/^(thinking|running|slow|streaming|generating)$/.test(value)) return 'thinking';
  return value === 'idle' ? 'idle' : fallback;
}

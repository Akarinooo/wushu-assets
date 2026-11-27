// App settings, kept in the IndexedDB meta store under 'settings'.
// { mode: 'demo' | 'live' | '', backendUrl, apiKey, userName }

import { getMeta, putMeta } from './db.js';

const DEFAULTS = { mode: '', backendUrl: '', apiKey: '', userName: '' };

let current = Object.assign({}, DEFAULTS);

export async function loadSettings() {
  const saved = await getMeta('settings');
  current = Object.assign({}, DEFAULTS, saved || {});
  return Object.assign({}, current);
}

export async function writeSettings(s) {
  const next = Object.assign({}, DEFAULTS, s || {});
  next.backendUrl = String(next.backendUrl || '').trim();
  next.apiKey = String(next.apiKey || '').trim();
  next.userName = String(next.userName || '').trim();
  await putMeta('settings', next);
  current = next;
  return Object.assign({}, current);
}

// Last loaded or saved settings (sync).
export function currentSettings() {
  return Object.assign({}, current);
}

// Demo mode needs nothing else; live mode needs a backend URL and key.
export function isConfigured(s = current) {
  if (!s) return false;
  if (s.mode === 'demo') return true;
  return s.mode === 'live' && s.backendUrl !== '' && s.apiKey !== '';
}

// True when saving `next` points the app at different data, so the caller should confirm a reset.
export function needsReset(next, s = current) {
  return !!next && (next.mode !== s.mode || (next.mode === 'live' && String(next.backendUrl || '').trim() !== s.backendUrl));
}

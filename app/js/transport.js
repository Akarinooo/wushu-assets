// Sends one request to the backend (docs/SYNC_API.md) and returns the parsed JSON answer.
// Throws an Error with `.offline = true` when the network is down or the request times out.
// Other failures (not JSON, HTTP error) throw a plain Error.

import { currentSettings } from './settings.js';
import { demoSend } from './backend-demo.js';

export const CLIENT = 'wushu-assets/0.1.0';
const TIMEOUT_MS = 30000;

function offlineError(message) {
  const err = new Error(message);
  err.offline = true;
  return err;
}

// `s` defaults to the saved settings; pass other settings to test them before saving.
export async function send(body, s = currentSettings()) {
  const full = Object.assign({ key: s.apiKey, client: CLIENT }, body);
  if (s.mode === 'demo') return demoSend(full);
  if (s.mode !== 'live' || !s.backendUrl) throw new Error('Set up the app in Settings first.');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(s.backendUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(full),
      redirect: 'follow',
      signal: ctrl.signal
    });
  } catch (err) {
    throw offlineError(err && err.name === 'AbortError' ? 'The backend took too long to answer.' : 'No connection.');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error('The backend answered with an error (' + res.status + ').');
  let text;
  try {
    text = await res.text();
  } catch (err) {
    throw offlineError('Connection lost while reading the answer.');
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error('The backend address does not look right. Check Settings.');
  }
}

// The app-facing store. Screens read getState(), listen with subscribe(), and change data only
// through dispatch(op, data). Changes go to the outbox and are sent by syncNow().

import * as db from './db.js';
import { loadSettings, writeSettings, currentSettings, isConfigured } from './settings.js';
import { send } from './transport.js';
import { blobToBase64, base64ToObjectUrl } from './photos.js';
import { deriveLocal, planBatches, nextRetryDelay, processResults } from './state-core.js';

const SYNC_EVERY_MS = 60000;
const BAD_KEY = 'Backend key is wrong. Check Settings.';

let serverSnapshot = null;
let outbox = []; // [{seq, op}] in send order
let problems = []; // [{op_id, op, reason, at}]
let snapshot = null;
let lastSyncAt = '';
let syncing = false;
let lastError = '';
let keyBlocked = false; // bad key: no automatic syncs until settings change or "Sync now"
let retryAttempt = 0;
let retryTimer = null;
let again = false; // something changed while a sync was running
let generation = 0; // bumped on reset so an in-flight sync does not write old data
let started = false;
let progress = null; // {done, total} ops while a sync sends the outbox
let wakeLock = null; // screen wake lock held while the outbox is being sent
let wantWake = false;
const listeners = new Set();
const photoUrls = new Map();

function nowIso() {
  return new Date().toISOString();
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
}

function rederive() {
  snapshot = deriveLocal(serverSnapshot, outbox.map((r) => r.op), nowIso()).snapshot;
}

function notify() {
  const s = getState();
  listeners.forEach((fn) => {
    try { fn(s); } catch (err) { console.error(err); }
  });
}

async function loadFromDb() {
  serverSnapshot = (await db.getMeta('server_snapshot')) || null;
  lastSyncAt = (await db.getMeta('last_sync_at')) || '';
  outbox = (await db.getAll('outbox')).sort((a, b) => a.seq - b.seq);
  problems = (await db.getAll('problems')).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

// Keep the screen on while sending, so the phone does not sleep mid-sync. Best effort.
async function acquireWake() {
  wantWake = true;
  if (wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!wantWake || wakeLock) { lock.release().catch(() => {}); return; }
    wakeLock = lock;
    lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
  } catch (err) {
    // Not allowed (battery saver, no permission): sync anyway.
  }
}

function releaseWake() {
  wantWake = false;
  const lock = wakeLock;
  wakeLock = null;
  if (lock) lock.release().catch(() => {});
}

function clearRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

function scheduleRetry() {
  retryAttempt += 1;
  clearRetry();
  retryTimer = setTimeout(() => { retryTimer = null; syncNow(); }, nextRetryDelay(retryAttempt));
}

// Automatic sync triggers. The 60 s timer does not cut a backoff wait short.
function autoSync(reason) {
  if (keyBlocked || !started) return;
  if (reason === 'timer' && retryTimer) return;
  syncNow();
}

export async function init() {
  if (started) return getState();
  await loadSettings();
  await loadFromDb();
  rederive();
  started = true;
  window.addEventListener('online', () => { retryAttempt = 0; clearRetry(); notify(); autoSync('online'); });
  window.addEventListener('offline', notify);
  // The browser drops the wake lock when the app is hidden; take it again on return if still syncing.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && syncing && wantWake) acquireWake();
  });
  setInterval(() => { if (document.visibilityState === 'visible') autoSync('timer'); }, SYNC_EVERY_MS);
  notify();
  autoSync('init');
  return getState();
}

export function getState() {
  return {
    snapshot,
    settings: currentSettings(),
    pendingCount: outbox.length,
    problems: problems.slice(),
    lastSyncAt,
    online: navigator.onLine,
    syncing,
    syncProgress: progress ? Object.assign({}, progress) : null,
    lastError
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Validate against the local snapshot, then queue. Returns {ok, reason, warning}.
export async function dispatch(opName, data, { photoBlob } = {}) {
  const at = nowIso();
  const op = { op_id: uuid(), at, by: currentSettings().userName || '', op: opName, data: structuredClone(data) };
  const v = globalThis.Domain.validateOp(snapshot, op, at);
  if (!v.ok) return { ok: false, reason: v.reason, warning: '' };
  if (opName === 'photo.add') {
    if (!photoBlob) return { ok: false, reason: 'Take a photo first.', warning: '' };
    await db.put('photos', { photo_id: op.data.photo.photo_id, blob: photoBlob, uploaded: false });
  }
  if (opName === 'photo.remove') {
    const id = op.data.photo_id;
    const pendingAdd = outbox.find((r) => r.op.op === 'photo.add' && r.op.data.photo.photo_id === id);
    // A queued move of the same photo needs the add to reach the server first: then queue the remove too.
    const pendingMove = outbox.some((r) => r.op.op === 'photo.move' && r.op.data.photo_id === id);
    if (!pendingAdd) {
      await dropPhotoLocal(id);
    } else if (pendingMove) {
      // keep the add and the move; the remove follows them and the blob goes once it syncs.
    } else if (!syncing) {
      // The photo never reached the server: drop its add op and its blob instead of sending both.
      await db.del('outbox', pendingAdd.seq);
      outbox = outbox.filter((r) => r !== pendingAdd);
      await dropPhotoLocal(id);
      rederive();
      notify();
      return { ok: true, reason: '', warning: '' };
    }
    // else a sync is running and may be sending the add: queue the remove; the blob goes once it syncs.
  }
  const seq = await db.put('outbox', { op });
  outbox.push({ seq, op });
  rederive();
  notify();
  autoSync('dispatch');
  return { ok: true, reason: '', warning: v.warning || '' };
}

// Forget a photo's local copy: the stored blob and any cached object URL.
async function dropPhotoLocal(id) {
  await db.del('photos', id);
  const url = photoUrls.get(id);
  if (url) URL.revokeObjectURL(url);
  photoUrls.delete(id);
}

// A photo.add op travels with its JPEG; the stored op never holds the base64.
async function withPhoto(op) {
  if (op.op !== 'photo.add') return op;
  const rec = await db.get('photos', op.data.photo.photo_id);
  if (!rec || !rec.blob) return op;
  return Object.assign({}, op, { data: Object.assign({}, op.data, { jpeg_base64: await blobToBase64(rec.blob) }) });
}

async function storeServer(res, gen) {
  if (gen !== generation) return;
  if (res.snapshot) {
    serverSnapshot = res.snapshot;
    await db.putMeta('server_snapshot', serverSnapshot);
  }
  if (gen !== generation) return;
  lastSyncAt = res.server_time || nowIso();
  await db.putMeta('last_sync_at', lastSyncAt);
}

// Failed answer from the server ({ok:false, code, reason}).
function handleFailure(res) {
  const code = res && res.code;
  if (code === 'bad_key') {
    keyBlocked = true;
    clearRetry();
    lastError = BAD_KEY;
    return;
  }
  lastError = code === 'busy' ? '' : (res && res.reason) || 'Sync failed. Will try again.';
  scheduleRetry();
}

// -> list of ops the server asked to send again later ([] when none).
async function applyBatchResult(batch, res, gen) {
  const { remove, problems: probs, retry } = processResults(batch, res.results);
  if (gen !== generation) return retry;
  const problemIds = new Set(probs.map((p) => p.op.op_id));
  const at = nowIso();
  for (const p of probs) {
    const row = { op_id: p.op.op_id, op: p.op, reason: p.reason, at };
    if (gen !== generation) return retry;
    await db.put('problems', row);
    problems = problems.filter((x) => x.op_id !== row.op_id).concat([row]);
  }
  const removeSet = new Set(remove);
  for (const rec of outbox.filter((r) => removeSet.has(r.op.op_id))) {
    if (gen !== generation) return retry;
    await db.del('outbox', rec.seq);
    if (rec.op.op === 'photo.remove') await dropPhotoLocal(rec.op.data.photo_id);
    if (rec.op.op === 'photo.add' && !problemIds.has(rec.op.op_id)) {
      const ph = await db.get('photos', rec.op.data.photo.photo_id);
      if (ph && gen === generation) await db.put('photos', Object.assign({}, ph, { uploaded: true }));
    }
  }
  outbox = outbox.filter((r) => !removeSet.has(r.op.op_id));
  if (gen !== generation) return retry;
  await storeServer(res, gen);
  return retry;
}

// Send the outbox (or pull when it is empty). Safe to call any time.
export async function syncNow() {
  if (syncing) { again = true; return; }
  if (!isConfigured()) return;
  keyBlocked = false;
  clearRetry();
  syncing = true;
  again = false;
  notify();
  const gen = generation;
  let failed = false;
  try {
    if (outbox.length === 0) {
      const res = await send({ action: 'pull' });
      if (gen !== generation) return;
      if (!res || !res.ok) { failed = true; handleFailure(res); return; }
      await storeServer(res, gen);
    } else {
      acquireWake();
      const batches = planBatches(outbox.map((r) => r.op));
      const total = batches.reduce((n, b) => n + b.length, 0);
      progress = total > 5 ? { done: 0, total } : null;
      for (const batch of batches) {
        const ops = await Promise.all(batch.map(withPhoto));
        const res = await send({ action: 'sync', ops });
        if (gen !== generation) return;
        if (!res || !res.ok) { failed = true; handleFailure(res); return; }
        const retry = await applyBatchResult(batch, res, gen);
        if (gen !== generation) return;
        if (retry.length) {
          // A photo upload failed for now: keep it (and what follows) in the outbox, try again later.
          failed = true;
          lastError = retry[0].reason;
          scheduleRetry();
          return;
        }
        retryAttempt = 0; // progress made: the next failure starts the backoff from the short wait
        if (progress) progress.done += batch.length;
        rederive();
        notify();
      }
    }
    retryAttempt = 0;
    lastError = '';
  } catch (err) {
    if (gen === generation) {
      failed = true;
      lastError = err && err.offline ? '' : (err && err.message) || 'Sync failed. Will try again.';
      scheduleRetry();
    }
  } finally {
    syncing = false;
    progress = null;
    releaseWake();
    rederive();
    notify();
    if (again && !failed) { again = false; syncNow(); }
  }
}

export async function dismissProblem(opId) {
  const p = problems.find((x) => x.op_id === opId);
  await db.del('problems', opId);
  if (p && p.op && p.op.op === 'photo.add' && p.op.data && p.op.data.photo) {
    await db.del('photos', p.op.data.photo.photo_id);
  }
  problems = problems.filter((x) => x.op_id !== opId);
  notify();
}

// Save settings. With {reset: true} (caller confirmed) all local data is cleared:
// server snapshot, outbox, photos, sync problems and last sync time.
export async function saveSettings(s, { reset = false } = {}) {
  await writeSettings(s);
  keyBlocked = false;
  lastError = '';
  retryAttempt = 0;
  clearRetry();
  if (reset) {
    generation += 1;
    await db.del('meta', 'server_snapshot');
    await db.del('meta', 'last_sync_at');
    await db.clear('outbox');
    await db.clear('photos');
    await db.clear('problems');
    serverSnapshot = null;
    outbox = [];
    problems = [];
    lastSyncAt = '';
    photoUrls.forEach((u) => URL.revokeObjectURL(u));
    photoUrls.clear();
  }
  rederive();
  notify();
  autoSync('settings');
  return getState();
}

// Object URL for a photo row: the local copy if we have it, else fetched from the backend.
// Returns null when offline or not found.
export async function getPhotoUrl(photo) {
  const id = photo && photo.photo_id;
  if (!id) return null;
  if (photoUrls.has(id)) return photoUrls.get(id);
  let url = null;
  const rec = await db.get('photos', id);
  if (rec && rec.blob) {
    url = URL.createObjectURL(rec.blob);
  } else {
    if (!isConfigured() || !navigator.onLine) return null;
    try {
      const res = await send({ action: 'photo', photo_id: id });
      if (res && res.ok && res.photo && res.photo.base64) url = base64ToObjectUrl(res.photo.base64, res.photo.mime);
    } catch (err) {
      return null;
    }
  }
  if (url) photoUrls.set(id, url);
  return url;
}

// Ping the backend. Pass settings to test them before saving. Returns {ok, reason}.
export async function testConnection(s) {
  try {
    const res = await send({ action: 'ping' }, s ? Object.assign({}, currentSettings(), s) : undefined);
    if (res && res.ok) return { ok: true, reason: '' };
    if (res && res.code === 'bad_key') return { ok: false, reason: BAD_KEY };
    return { ok: false, reason: (res && res.reason) || 'The backend did not answer properly.' };
  } catch (err) {
    return { ok: false, reason: err.offline ? 'No connection to the backend.' : err.message };
  }
}

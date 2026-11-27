// Tiny promise wrapper around IndexedDB. Nothing runs until a helper is called.
//   meta     {k, v}             'server_snapshot', 'settings', 'last_sync_at'
//   outbox   {seq, op}          seq auto-increments, so order = send order
//   photos   {photo_id, blob, uploaded}
//   problems {op_id, op, reason, at}
//   demo     {k, v}             storage for the demo backend

const DB_NAME = 'wushu-assets';
const DB_VERSION = 1;

let opening = null;

export function openDb() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'photo_id' });
      if (!db.objectStoreNames.contains('problems')) db.createObjectStore('problems', { keyPath: 'op_id' });
      if (!db.objectStoreNames.contains('demo')) db.createObjectStore('demo', { keyPath: 'k' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}

function run(store, mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    let result;
    req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || req.error);
    tx.onabort = () => reject(tx.error || new Error('Storage write was cancelled.'));
  }));
}

export function get(store, key) {
  return run(store, 'readonly', (s) => s.get(key));
}

// Returns the record's key (the new seq for the outbox).
export function put(store, value) {
  return run(store, 'readwrite', (s) => s.put(value));
}

export function del(store, key) {
  return run(store, 'readwrite', (s) => s.delete(key));
}

export function getAll(store) {
  return run(store, 'readonly', (s) => s.getAll());
}

export function clear(store) {
  return run(store, 'readwrite', (s) => s.clear());
}

// Key/value helpers for the meta and demo stores.
export async function getMeta(k, store = 'meta') {
  const row = await get(store, k);
  return row ? row.v : undefined;
}

export function putMeta(k, v, store = 'meta') {
  return put(store, { k, v });
}

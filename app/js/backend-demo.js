// In-browser fake server for demo mode. Same request/response contract as docs/SYNC_API.md.
// handleRequest(storage, body, now) is pure apart from the storage adapter, so Node tests can run it.
// Storage adapter: { get(key) -> Promise<value|undefined>, put(key, value) -> Promise }.
// Keys used: 'snapshot', 'log' ({op_id: result}), 'photo:<photo_id>' (base64), 'export_records'.

import { buildDemoData } from './demo-data.js';
import { getMeta, putMeta, clear } from './db.js';

const LATENCY_MS = 300;

function clone(x) {
  return x === undefined ? undefined : JSON.parse(JSON.stringify(x));
}

function fail(code, reason) {
  return { ok: false, code, reason };
}

async function loadSnapshot(storage, now) {
  let snap = await storage.get('snapshot');
  if (!snap) {
    snap = clone(buildDemoData(now));
    await storage.put('snapshot', snap);
  }
  return snap;
}

export async function handleRequest(storage, body, now) {
  if (!body || typeof body !== 'object') return fail('bad_request', 'Empty request.');
  const D = globalThis.Domain;
  const base = { ok: true, server_time: now };

  switch (body.action) {
    case 'ping':
      return base;

    case 'pull':
      return Object.assign(base, { snapshot: await loadSnapshot(storage, now) });

    case 'sync': {
      if (!Array.isArray(body.ops)) return fail('bad_request', 'No changes were sent.');
      let snap = await loadSnapshot(storage, now);
      const log = (await storage.get('log')) || {};
      const results = [];
      for (const raw of body.ops) {
        const opId = raw && raw.op_id;
        if (!opId) {
          results.push({ op_id: '', ok: false, reason: 'Change has no id.', warning: '', duplicate: false });
          continue;
        }
        if (log[opId]) {
          results.push(Object.assign({}, log[opId], { duplicate: true }));
          continue;
        }
        let op = clone(raw);
        let photoB64 = '';
        if (op.op === 'photo.add' && op.data && typeof op.data === 'object') {
          photoB64 = op.data.jpeg_base64 || '';
          delete op.data.jpeg_base64;
          if (op.data.photo && typeof op.data.photo === 'object') {
            op.data.photo.drive_file_id = 'demo-' + op.data.photo.photo_id;
          }
        }
        let result;
        const v = D.validateOp(snap, op, now);
        if (!v.ok) {
          result = { op_id: opId, ok: false, reason: v.reason, warning: '', duplicate: false };
        } else {
          try {
            snap = clone(D.applyOp(snap, op, now));
            result = { op_id: opId, ok: true, reason: '', warning: v.warning || '', duplicate: false };
            if (photoB64) await storage.put('photo:' + op.data.photo.photo_id, photoB64);
          } catch (err) {
            result = { op_id: opId, ok: false, reason: err.message || 'Could not apply.', warning: '', duplicate: false };
          }
        }
        log[opId] = { op_id: opId, ok: result.ok, reason: result.reason, warning: result.warning };
        results.push(result);
      }
      await storage.put('snapshot', snap);
      await storage.put('log', log);
      return Object.assign(base, { results, snapshot: snap });
    }

    case 'photo': {
      const b64 = await storage.get('photo:' + body.photo_id);
      if (!b64) return fail('bad_request', 'Photo not found.');
      return Object.assign(base, { photo: { mime: 'image/jpeg', base64: b64 } });
    }

    case 'export': {
      const snap = await loadSnapshot(storage, now);
      const curr = clone(D.exportRecords(snap));
      const prev = (await storage.get('export_records')) || [];
      const changes = clone(D.diffRecords(prev, curr));
      await storage.put('export_records', curr);
      return Object.assign(base, { file_url: '', changes, note: 'Demo mode has no file. Use a live backend to export.' });
    }

    default:
      return fail('bad_request', 'Unknown action.');
  }
}

// Storage kept in memory (tests).
export function memoryStorage() {
  const m = new Map();
  return {
    get: async (k) => clone(m.get(k)),
    put: async (k, v) => { m.set(k, clone(v)); }
  };
}

// Storage in the IndexedDB 'demo' store (browser).
export const idbStorage = {
  get: (k) => getMeta(k, 'demo'),
  put: (k, v) => putMeta(k, v, 'demo')
};

// Browser entry point used by transport.js.
export async function demoSend(body) {
  await new Promise((r) => setTimeout(r, LATENCY_MS));
  return clone(await handleRequest(idbStorage, body, new Date().toISOString()));
}

// Wipe the demo server and load fresh sample data.
export async function resetDemo(storage = idbStorage, now = new Date().toISOString()) {
  if (storage === idbStorage) await clear('demo');
  else {
    await storage.put('log', {});
    await storage.put('export_records', []);
  }
  await storage.put('snapshot', clone(buildDemoData(now)));
}

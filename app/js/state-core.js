// Pure helpers for the phone's data layer. No browser APIs here, so Node tests can run them.
// Uses the global `Domain` (shared/domain.js), read at call time.

export const BATCH_LIMIT = 50;
const RETRY_DELAYS = [5000, 30000, 120000];
const RETRY_LONG = 300000;

function D() {
  return globalThis.Domain;
}

// A snapshot with every table empty.
export function emptySnapshot() {
  const snap = {};
  D().TABLES.forEach((name) => { snap[name] = []; });
  snap.settings = {};
  return snap;
}

// Local snapshot = server snapshot with outbox ops re-applied in order.
// Ops that no longer apply are skipped and reported. Inputs are never changed.
export function deriveLocal(serverSnapshot, outboxOps, now) {
  let snapshot = serverSnapshot || emptySnapshot();
  const failed = [];
  (outboxOps || []).forEach((op) => {
    try {
      snapshot = D().applyOp(snapshot, op, now);
    } catch (err) {
      failed.push({ op, reason: (err && err.message) || 'Could not apply.' });
    }
  });
  return { snapshot, failed };
}

// Split the outbox into requests: each photo.add alone, other ops in runs of up to 50.
// Order is kept; a batch never spans a photo op.
export function planBatches(outboxOps) {
  const batches = [];
  let current = [];
  (outboxOps || []).forEach((op) => {
    if (op.op === 'photo.add') {
      if (current.length) batches.push(current);
      current = [];
      batches.push([op]);
      return;
    }
    current.push(op);
    if (current.length === BATCH_LIMIT) {
      batches.push(current);
      current = [];
    }
  });
  if (current.length) batches.push(current);
  return batches;
}

// Wait before retry number `attempt` (1 = first retry): 5 s, 30 s, 2 min, then every 5 min.
export function nextRetryDelay(attempt) {
  const i = Math.max(1, Math.floor(Number(attempt) || 1)) - 1;
  return i < RETRY_DELAYS.length ? RETRY_DELAYS[i] : RETRY_LONG;
}

// Match server results to sent ops. Every op with a result leaves the outbox;
// rejected ones are also returned as problems. Ops with no result stay.
// A result with retry: true (photo upload failed for now) stays in the outbox and is
// returned in `retry`, not as a problem; the caller tries again later.
export function processResults(outboxOps, results) {
  const byId = new Map();
  (outboxOps || []).forEach((op) => byId.set(op.op_id, op));
  const remove = [];
  const problems = [];
  const retry = [];
  const seen = new Set();
  (results || []).forEach((r) => {
    if (!r || !byId.has(r.op_id) || seen.has(r.op_id)) return;
    seen.add(r.op_id);
    if (!r.ok && r.retry) {
      retry.push({ op: byId.get(r.op_id), reason: r.reason || 'Upload failed. It will try again.' });
      return;
    }
    remove.push(r.op_id);
    if (!r.ok) problems.push({ op: byId.get(r.op_id), reason: r.reason || 'Rejected by the server.' });
  });
  return { remove, problems, retry };
}

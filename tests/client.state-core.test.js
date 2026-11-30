import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, plain, deepFreeze, sampleSnap, op, T } from './fixtures.js';

globalThis.Domain = D;
const core = await import('../app/js/state-core.js');

const NOW = '2026-11-28T02:00:00Z';

function upd(short, changes) {
  return op('item.update', { tag: T(short), changes });
}

test('emptySnapshot has every table and settings', () => {
  const s = core.emptySnapshot();
  D.TABLES.forEach((t) => assert.deepEqual(s[t], []));
  assert.deepEqual(s.settings, {});
});

test('deriveLocal applies ops in order', () => {
  const server = deepFreeze(sampleSnap());
  const ops = [upd('18-001', { notes: 'first' }), upd('18-001', { notes: 'second' })];
  const { snapshot, failed } = core.deriveLocal(server, ops, NOW);
  assert.equal(failed.length, 0);
  const it = snapshot.items.find((i) => i.tag === T('18-001'));
  assert.equal(it.notes, 'second');
});

test('deriveLocal skips and reports a failing op, keeps going', () => {
  const server = deepFreeze(sampleSnap());
  const bad = upd('99-999', { notes: 'x' });
  const ops = [upd('18-001', { notes: 'a' }), bad, upd('18-002', { notes: 'b' })];
  const { snapshot, failed } = core.deriveLocal(server, ops, NOW);
  assert.equal(failed.length, 1);
  assert.equal(failed[0].op, bad);
  assert.equal(failed[0].reason, 'No item with that number.');
  assert.equal(snapshot.items.find((i) => i.tag === T('18-002')).notes, 'b');
});

test('deriveLocal does not mutate inputs', () => {
  const server = sampleSnap();
  const before = JSON.stringify(server);
  const ops = deepFreeze([upd('18-001', { notes: 'a' })]);
  core.deriveLocal(deepFreeze(server), ops, NOW);
  assert.equal(JSON.stringify(server), before);
});

test('deriveLocal with no server snapshot starts empty', () => {
  const { snapshot, failed } = core.deriveLocal(null, [], NOW);
  assert.deepEqual(plain(snapshot), plain(core.emptySnapshot()));
  assert.equal(failed.length, 0);
});

function fake(name, i) {
  return { op_id: name + i, op: name, data: {} };
}

test('planBatches isolates photo ops and keeps order', () => {
  const ops = [fake('item.update', 1), fake('item.update', 2), fake('photo.add', 3), fake('item.update', 4),
    fake('photo.add', 5), fake('photo.add', 6), fake('loan.out', 7)];
  const batches = core.planBatches(ops);
  assert.deepEqual(batches.map((b) => b.map((o) => o.op_id)),
    [['item.update1', 'item.update2'], ['photo.add3'], ['item.update4'], ['photo.add5'], ['photo.add6'], ['loan.out7']]);
});

test('planBatches caps batches at 50', () => {
  const ops = [];
  for (let i = 0; i < 120; i++) ops.push(fake('item.update', i));
  const batches = core.planBatches(ops);
  assert.deepEqual(batches.map((b) => b.length), [50, 50, 20]);
  assert.deepEqual(batches.flat().map((o) => o.op_id), ops.map((o) => o.op_id));
});

test('planBatches of nothing is empty', () => {
  assert.deepEqual(core.planBatches([]), []);
});

test('nextRetryDelay: 5 s, 30 s, 2 min, then 5 min (attempt counts from 1)', () => {
  assert.equal(core.nextRetryDelay(1), 5000);
  assert.equal(core.nextRetryDelay(2), 30000);
  assert.equal(core.nextRetryDelay(3), 120000);
  assert.equal(core.nextRetryDelay(4), 300000);
  assert.equal(core.nextRetryDelay(50), 300000);
  assert.equal(core.nextRetryDelay(0), 5000);
});

test('processResults removes ok and rejected ops, reports rejected', () => {
  const ops = [fake('a', 1), fake('a', 2), fake('a', 3), fake('a', 4)];
  const results = [
    { op_id: 'a1', ok: true, reason: '' },
    { op_id: 'a2', ok: false, reason: 'Already returned.' },
    { op_id: 'a3', ok: true, duplicate: true },
    { op_id: 'zz', ok: true }
  ];
  const { remove, problems } = core.processResults(ops, results);
  assert.deepEqual(remove, ['a1', 'a2', 'a3']);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].op, ops[1]);
  assert.equal(problems[0].reason, 'Already returned.');
});

test('processResults keeps retry:true ops in the outbox and does not report them as problems', () => {
  const ops = [fake('r', 1), fake('r', 2)];
  const results = [{ op_id: 'r1', ok: false, retry: true, reason: 'Photo upload failed. It will try again.' }];
  const { remove, problems, retry } = core.processResults(ops, results);
  assert.deepEqual(remove, []);
  assert.deepEqual(problems, []);
  assert.equal(retry.length, 1);
  assert.equal(retry[0].op, ops[0]);
  assert.equal(retry[0].reason, 'Photo upload failed. It will try again.');
  // No result for r2: it stays too.
  const ok = core.processResults(ops, [{ op_id: 'r1', ok: true }]);
  assert.deepEqual(ok.retry, []);
  assert.deepEqual(ok.remove, ['r1']);
});

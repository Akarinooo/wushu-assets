import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, plain } from './fixtures.js';

globalThis.Domain = D;
const { handleRequest, memoryStorage, resetDemo } = await import('../app/js/backend-demo.js');
const { buildDemoData } = await import('../app/js/demo-data.js');

const NOW = '2026-11-28T02:00:00Z';
const P = 'SSU-WUSH-';

function mkop(id, name, data) {
  return { op_id: id, at: NOW, by: 'Tester', op: name, data };
}

test('demo seed is consistent and has the expected issues', () => {
  const s = buildDemoData(NOW);
  const typeIds = new Set(s.types.map((t) => t.type_id));
  s.items.forEach((i) => assert.ok(typeIds.has(i.type_id), i.tag));
  D.TABLES.forEach((t) => assert.ok(Array.isArray(s[t]), t));
  const sum = plain(D.summary(s, NOW));
  assert.equal(sum.onLoan, 1);
  assert.equal(sum.overdue, 1);
  assert.equal(sum.breakdown.awaitingTag, 1);
  assert.equal(sum.breakdown.pendingDisposal, 2);
  assert.equal(sum.breakdown.tagOverdue, 0);
  const st = D.itemStatus(s, s.items.find((i) => i.tag === P + '18-003'), NOW);
  assert.equal(st.overdue, true);
  const ready = plain(D.disposalReadiness(s, P + '24-007'));
  assert.deepEqual(ready.steps.map((x) => x.done), [true, true, false, false, false]);
  assert.equal(s.items.find((i) => i.tag === P + '19-028').parts_missing, 'pants');
  assert.equal(s.stockChecks.filter((c) => c.finished_at !== '').length, 1);
  assert.deepEqual(s.borrowers.map((b) => [b.name, b.contact]),
    [['Demo member A', '@demo_a'], ['Demo member B', '@demo_b']]);
});

test('ping answers ok with server time', async () => {
  const r = await handleRequest(memoryStorage(), { action: 'ping' }, NOW);
  assert.deepEqual(r, { ok: true, server_time: NOW });
});

test('pull returns the seeded snapshot', async () => {
  const r = await handleRequest(memoryStorage(), { action: 'pull' }, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.snapshot.items.length, buildDemoData(NOW).items.length);
});

test('sync applies loan.out then loan.return', async () => {
  const st = memoryStorage();
  const out = mkop('o1', 'loan.out', { loan: { loan_id: 'L1', tag: P + '18-001', borrower_id: 'demo-b', purpose: 'Training', due_date: '2026-12-05' } });
  let r = await handleRequest(st, { action: 'sync', ops: [out] }, NOW);
  assert.equal(r.ok, true);
  assert.deepEqual(r.results, [{ op_id: 'o1', ok: true, reason: '', warning: '', duplicate: false }]);
  assert.ok(D.openLoan(r.snapshot, P + '18-001'));

  const back = mkop('r1', 'loan.return', { loan_id: 'L1', returned_at: NOW, return_condition: 'damaged', notes: '' });
  r = await handleRequest(st, { action: 'sync', ops: [back] }, NOW);
  assert.equal(r.results[0].ok, true);
  assert.equal(D.openLoan(r.snapshot, P + '18-001'), null);
  assert.equal(r.snapshot.items.find((i) => i.tag === P + '18-001').condition, 'damaged');

  const pulled = await handleRequest(st, { action: 'pull' }, NOW);
  assert.equal(pulled.snapshot.loans.find((l) => l.loan_id === 'L1').returned_at, NOW);
});

test('duplicate op_id returns the stored result and changes nothing', async () => {
  const st = memoryStorage();
  const o = mkop('d1', 'item.update', { tag: P + '18-002', changes: { notes: 'first' } });
  await handleRequest(st, { action: 'sync', ops: [o] }, NOW);
  const again = Object.assign({}, o, { data: { tag: P + '18-002', changes: { notes: 'second' } } });
  const r = await handleRequest(st, { action: 'sync', ops: [again] }, NOW);
  assert.deepEqual(r.results, [{ op_id: 'd1', ok: true, reason: '', warning: '', duplicate: true }]);
  assert.equal(r.snapshot.items.find((i) => i.tag === P + '18-002').notes, 'first');
});

test('invalid op is rejected with a reason; later ops still run, order kept', async () => {
  const st = memoryStorage();
  const bad = mkop('b1', 'loan.return', { loan_id: 'nope' });
  const good = mkop('g1', 'item.update', { tag: P + '18-004', changes: { notes: 'ok' } });
  const r = await handleRequest(st, { action: 'sync', ops: [bad, good] }, NOW);
  assert.deepEqual(r.results.map((x) => [x.op_id, x.ok, x.reason]), [['b1', false, 'No loan with that id.'], ['g1', true, '']]);
  assert.equal(r.snapshot.items.find((i) => i.tag === P + '18-004').notes, 'ok');
  // A rejected op_id is also remembered.
  const r2 = await handleRequest(st, { action: 'sync', ops: [bad] }, NOW);
  assert.equal(r2.results[0].duplicate, true);
  assert.equal(r2.results[0].ok, false);
});

test('photo.add stores the JPEG, sets drive_file_id, and photo returns it', async () => {
  const st = memoryStorage();
  const o = mkop('p1', 'photo.add', { photo: { photo_id: 'ph1', tag: P + '24-007', kind: 'disposal' }, jpeg_base64: 'QUJD' });
  const r = await handleRequest(st, { action: 'sync', ops: [o] }, NOW);
  assert.equal(r.results[0].ok, true);
  assert.equal(r.snapshot.photos[0].drive_file_id, 'demo-ph1');
  const log = await st.get('log');
  assert.ok(!JSON.stringify(log).includes('QUJD'));
  const ph = await handleRequest(st, { action: 'photo', photo_id: 'ph1' }, NOW);
  assert.deepEqual(ph.photo, { mime: 'image/jpeg', base64: 'QUJD' });
});

test('export returns changes since the last export and no file', async () => {
  const st = memoryStorage();
  const first = await handleRequest(st, { action: 'export' }, NOW);
  assert.equal(first.file_url, '');
  assert.ok(first.changes.added.length > 0);
  await handleRequest(st, { action: 'sync', ops: [mkop('x1', 'item.update', { tag: P + '18-005', changes: { condition: 'damaged' } })] }, NOW);
  const second = await handleRequest(st, { action: 'export' }, NOW);
  assert.deepEqual(second.changes.added, []);
  assert.deepEqual(second.changes.changed, [{ tag: P + '18-005', field: 'condition', from: 'ok', to: 'damaged' }]);
});

test('bad requests answer ok:false with a code', async () => {
  const st = memoryStorage();
  assert.equal((await handleRequest(st, { action: 'nope' }, NOW)).code, 'bad_request');
  assert.equal((await handleRequest(st, { action: 'sync' }, NOW)).code, 'bad_request');
});

test('resetDemo re-seeds', async () => {
  const st = memoryStorage();
  await handleRequest(st, { action: 'sync', ops: [mkop('z1', 'item.update', { tag: P + '18-006', changes: { notes: 'x' } })] }, NOW);
  await resetDemo(st, NOW);
  const r = await handleRequest(st, { action: 'pull' }, NOW);
  assert.equal(r.snapshot.items.find((i) => i.tag === P + '18-006').notes, '');
});

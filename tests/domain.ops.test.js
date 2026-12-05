import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, plain, deepFreeze, snap, item, loan, borrower, disposal, photo, type, op, T, sampleSnap } from './fixtures.js';

const NOW = '2026-11-28T02:00:00Z';

function frozen() {
  return deepFreeze(sampleSnap());
}

function rejects(s, o, re) {
  const v = D.validateOp(s, o, NOW);
  assert.equal(v.ok, false, JSON.stringify(o.data));
  assert.match(v.reason, re);
  assert.throws(() => D.applyOp(s, o, NOW), (e) => re.test(e.message));
}

test('validateOp rejects unknown ops and empty data', () => {
  const s = frozen();
  rejects(s, op('item.explode', {}), /Unknown action/);
  rejects(s, op('item.update', null), /no data/);
  assert.equal(D.validateOp(s, null, NOW).ok, false);
});

test('type.upsert inserts and replaces by type_id', () => {
  const s = frozen();
  let out = D.applyOp(s, op('type.upsert', { type: { type_id: 'fan', name: 'Fan', section: 'equipment' } }), NOW);
  assert.equal(out.types.length, 5);
  assert.equal(out.types[4].unit, 'piece');
  assert.equal(out.types[4].remark_override, '');
  assert.equal(out.items, s.items, 'untouched tables keep identity');
  assert.notEqual(out.types, s.types);
  out = D.applyOp(out, op('type.upsert', { type: { type_id: 'fan', name: 'Big Fan', section: 'equipment' } }), NOW);
  assert.equal(out.types.length, 5);
  assert.equal(out.types[4].name, 'Big Fan');
  rejects(s, op('type.upsert', { type: { type_id: 'fan', name: ' ' } }), /needs a name/);
  rejects(s, op('type.upsert', { type: { name: 'Fan' } }), /id is missing/);
  rejects(s, op('type.upsert', { type: { type_id: 'f', name: 'F', section: 'hats' } }), /Section/);
  rejects(s, op('type.upsert', { type: { type_id: 'f', name: 'F', unit: 'dozen' } }), /Unit/);
});

test('item.create: real tag, NEW id and the rejections', () => {
  const s = frozen();
  const out = D.applyOp(s, op('item.create', { item: { tag: '18 50', type_id: 'sword' } }), NOW);
  const created = out.items[out.items.length - 1];
  assert.equal(created.tag, T('18-050'));
  assert.equal(created.location, 'store');
  assert.equal(created.condition, 'ok');
  assert.equal(created.created_at, NOW);
  assert.equal(created.updated_by, 'tester');
  assert.equal(out.loans, s.loans);

  const temp = D.applyOp(s, op('item.create', { item: { tag: 'new 2', type_id: 'sword', received_date: '2026-11-28' } }), NOW);
  assert.equal(temp.items[temp.items.length - 1].tag, 'NEW-02');

  rejects(s, op('item.create', { item: { tag: '18-001', type_id: 'sword' } }), /already taken/);
  rejects(s, op('item.create', { item: { tag: 'NEW-1', type_id: 'sword' } }), /already used/);
  rejects(s, op('item.create', { item: { tag: '1850', type_id: 'sword' } }), /2-digit year/);
  rejects(s, op('item.create', { item: { tag: '18-060', type_id: 'nope' } }), /Pick a type/);
  rejects(s, op('item.create', { item: { tag: '18-060', type_id: 'sword', location: 'disposed' } }), /store or missing/);
  rejects(s, op('item.create', { item: { tag: '18-060', type_id: 'sword', received_date: '28/11/2026' } }), /YYYY-MM-DD/);
  const withDisposal = deepFreeze(snap({ types: [type('a')], disposals: [disposal('18-070')], settings: { reserved_tags: ['SSU-WUSH-18-071'] } }));
  rejects(withDisposal, op('item.create', { item: { tag: '18-070', type_id: 'a' } }), /already taken/);
  rejects(withDisposal, op('item.create', { item: { tag: '18-071', type_id: 'a' } }), /already taken/);
});

test('item.update: allowed fields only', () => {
  const s = frozen();
  const out = D.applyOp(s, op('item.update', { tag: T('18-001'), changes: { condition: 'damaged', notes: 'chipped', location: 'missing' } }), NOW);
  const it = out.items.find((i) => i.tag === T('18-001'));
  assert.equal(it.condition, 'damaged');
  assert.equal(it.location, 'missing');
  assert.equal(it.updated_at, NOW);
  assert.equal(s.items[0].condition, 'ok', 'input not mutated');
  assert.equal(out.items[1], s.items[1], 'unchanged rows keep identity');

  rejects(s, op('item.update', { tag: T('18-999'), changes: { notes: 'x' } }), /No item/);
  rejects(s, op('item.update', { tag: T('18-001'), changes: { tag: 'x' } }), /Cannot change tag/);
  rejects(s, op('item.update', { tag: T('18-001'), changes: { type_id: 'x' } }), /Cannot change type_id/);
  rejects(s, op('item.update', { tag: T('18-001'), changes: { location: 'disposed' } }), /disposal steps/);
  rejects(s, op('item.update', { tag: T('18-001'), changes: { location: 'garage' } }), /store or missing/);
  rejects(s, op('item.update', { tag: T('18-001'), changes: { condition: 'great' } }), /Condition/);
  rejects(s, op('item.update', { tag: T('18-001'), changes: { received_date: 'soon' } }), /YYYY-MM-DD/);
  const disposed = deepFreeze(snap({ items: [item('18-001', 'x', { location: 'disposed' })] }));
  rejects(disposed, op('item.update', { tag: T('18-001'), changes: { location: 'store' } }), /Already disposed/);
});

test('item.assignTag rewrites tag on item, loans, photos, scans and disposal row', () => {
  const s = deepFreeze(snap({
    types: [type('a')],
    items: [item('NEW-01', 'a'), item('18-001', 'a')],
    loans: [loan('L1', 'NEW-01', 'b1'), loan('L2', '18-001', 'b1')],
    photos: [photo('p1', 'NEW-01', 'condition')],
    stockScans: [{ check_id: 'C1', tag: 'NEW-01', kind: 'listed', note: '', at: '', by: '' }],
    disposals: [disposal('NEW-01', { reason: 'bent' })],
    borrowers: [borrower('b1')]
  }));
  const out = D.applyOp(s, op('item.assignTag', { temp_id: 'NEW-01', tag: '26-004', tagged_date: '2026-11-28' }), NOW);
  assert.equal(out.items[0].tag, T('26-004'));
  assert.equal(out.items[0].tagged_date, '2026-11-28');
  assert.equal(out.loans[0].tag, T('26-004'));
  assert.equal(out.loans[1], s.loans[1]);
  assert.equal(out.photos[0].tag, T('26-004'));
  assert.equal(out.stockScans[0].tag, T('26-004'));
  assert.equal(out.disposals[0].tag, T('26-004'));
  assert.equal(out.borrowers, s.borrowers);

  const noDisposal = deepFreeze(snap({ types: [type('a')], items: [item('NEW-01', 'a')] }));
  const out2 = D.applyOp(noDisposal, op('item.assignTag', { temp_id: 'NEW-01', tag: '26-004', tagged_date: '' }), NOW);
  assert.equal(out2.disposals, noDisposal.disposals, 'table untouched when nothing to rewrite');

  rejects(s, op('item.assignTag', { temp_id: 'NEW-09', tag: '26-004' }), /No new item/);
  rejects(s, op('item.assignTag', { temp_id: T('18-001'), tag: '26-004' }), /No new item/);
  rejects(s, op('item.assignTag', { temp_id: 'NEW-01', tag: '18-001' }), /already taken/);
  rejects(s, op('item.assignTag', { temp_id: 'NEW-01', tag: 'NEW-05' }), /real number/);
  rejects(s, op('item.assignTag', { temp_id: 'NEW-01', tag: 'x' }), /like 18-050/);
});

test('borrower.create', () => {
  const s = frozen();
  const out = D.applyOp(s, op('borrower.create', { borrower: { borrower_id: 'b2', name: 'A', contact: '@a', consent_at: NOW } }), NOW);
  const b = out.borrowers[1];
  assert.equal(b.created_at, NOW);
  assert.equal(b.purged_at, '');
  rejects(s, op('borrower.create', { borrower: { borrower_id: 'b1', name: 'A', contact: '@a', consent_at: NOW } }), /already exists/);
  rejects(s, op('borrower.create', { borrower: { borrower_id: 'b2', name: '', contact: '@a', consent_at: NOW } }), /Name/);
  rejects(s, op('borrower.create', { borrower: { borrower_id: 'b2', name: 'A', contact: '', consent_at: NOW } }), /Phone or Telegram/);
  rejects(s, op('borrower.create', { borrower: { borrower_id: 'b2', name: 'A', contact: '@a', consent_at: '' } }), /PDPA/);
});

test('loan.out: ok, warning when already on loan, rejections', () => {
  const s = frozen();
  const data = { loan: { loan_id: 'L1', tag: T('18-001'), borrower_id: 'b1', purpose: 'Training', due_date: '2026-12-05' } };
  const v = D.validateOp(s, op('loan.out', data), NOW);
  assert.deepEqual(plain(v), { ok: true, reason: '', warning: '' });
  const out = D.applyOp(s, op('loan.out', data), NOW);
  assert.equal(out.loans[0].out_at, NOW);
  assert.equal(out.loans[0].out_by, 'tester');
  assert.equal(out.loans[0].returned_at, '');
  assert.equal(out.items, s.items);

  const again = { loan: Object.assign({}, data.loan, { loan_id: 'L2' }) };
  const w = D.validateOp(out, op('loan.out', again), NOW);
  assert.equal(w.ok, true);
  assert.match(w.warning, /Already on loan/);
  assert.equal(D.applyOp(out, op('loan.out', again), NOW).loans.length, 2);

  rejects(out, op('loan.out', data), /already exists/);
  rejects(s, op('loan.out', { loan: Object.assign({}, data.loan, { tag: T('18-999') }) }), /No item/);
  rejects(s, op('loan.out', { loan: Object.assign({}, data.loan, { borrower_id: 'zz' }) }), /Pick a borrower/);
  rejects(s, op('loan.out', { loan: Object.assign({}, data.loan, { due_date: '' }) }), /Due date/);
  const odd = deepFreeze(snap({
    items: [item('18-001', 'x', { location: 'disposed' }), item('18-002', 'x', { location: 'missing' }), item('18-003', 'x')],
    borrowers: [borrower('b1'), borrower('b2', { purged_at: NOW })]
  }));
  rejects(odd, op('loan.out', { loan: Object.assign({}, data.loan, { tag: T('18-001') }) }), /disposed/);
  const m = D.validateOp(odd, op('loan.out', { loan: Object.assign({}, data.loan, { tag: T('18-002') }) }), NOW);
  assert.equal(m.reason, 'Marked missing. Mark it found first.');
  rejects(odd, op('loan.out', { loan: Object.assign({}, data.loan, { tag: T('18-003'), borrower_id: 'b2' }) }), /removed/);
});

test('loan.return: closes loan, sets last_return_at, damaged sets condition', () => {
  const s = deepFreeze(snap({
    items: [item('18-001', 'x'), item('18-002', 'x', { condition: 'for_disposal' })],
    loans: [loan('L1', '18-001', 'b1'), loan('L2', '18-002', 'b1')],
    borrowers: [borrower('b1', { last_return_at: '2026-01-01T00:00:00Z' })]
  }));
  let out = D.applyOp(s, op('loan.return', { loan_id: 'L1', returned_at: '2026-11-27T10:00:00Z', return_condition: 'ok', notes: '' }), NOW);
  assert.equal(out.loans[0].returned_at, '2026-11-27T10:00:00Z');
  assert.equal(out.loans[0].in_by, 'tester');
  assert.equal(out.borrowers[0].last_return_at, '2026-11-27T10:00:00Z');
  assert.equal(out.items, s.items, 'ok return leaves items untouched');
  assert.equal(D.openLoan(out, T('18-001')), null);

  out = D.applyOp(s, op('loan.return', { loan_id: 'L1', returned_at: '', return_condition: 'damaged', notes: 'bent tip' }), NOW);
  assert.equal(out.items[0].condition, 'damaged');
  assert.equal(out.loans[0].returned_at, NOW, 'defaults to op time');
  assert.equal(out.loans[0].notes, 'bent tip');

  out = D.applyOp(s, op('loan.return', { loan_id: 'L2', return_condition: 'damaged' }), NOW);
  assert.equal(out.items[1].condition, 'for_disposal', 'for_disposal is not downgraded');

  const closed = D.applyOp(s, op('loan.return', { loan_id: 'L1', return_condition: 'ok' }), NOW);
  rejects(closed, op('loan.return', { loan_id: 'L1', return_condition: 'ok' }), /Already returned/);
  rejects(s, op('loan.return', { loan_id: 'L9' }), /No loan/);
  rejects(s, op('loan.return', { loan_id: 'L1', return_condition: 'lost' }), /OK or damaged/);
});

test('stock.start, stock.mark, stock.finish', () => {
  const s = frozen();
  let out = D.applyOp(s, op('stock.start', { check: { check_id: 'C1', notes: '' } }), NOW);
  assert.equal(out.stockChecks[0].started_at, NOW);
  assert.equal(out.stockChecks[0].finished_at, '');
  rejects(out, op('stock.start', { check: { check_id: 'C1' } }), /already exists/);
  rejects(s, op('stock.start', { check: {} }), /id is missing/);

  out = D.applyOp(out, op('stock.mark', { check_id: 'C1', tag: T('18-001'), kind: 'listed', note: '' }), NOW);
  assert.equal(out.stockScans.length, 1);
  assert.equal(out.stockScans[0].by, 'tester');
  out = D.applyOp(out, op('stock.mark', { check_id: 'C1', tag: T('18-001'), kind: 'listed', note: '' }), NOW);
  assert.equal(out.stockScans.length, 1, 'marking twice is idempotent');
  out = D.applyOp(out, op('stock.mark', { check_id: 'C1', tag: '18-099', kind: 'unlisted', note: '' }), NOW);
  assert.equal(out.stockScans[1].tag, T('18-099'));
  out = D.applyOp(out, op('stock.mark', { check_id: 'C1', tag: '', kind: 'unmarked', note: 'red fan' }), NOW);
  out = D.applyOp(out, op('stock.mark', { check_id: 'C1', tag: '', kind: 'unmarked', note: 'blue fan' }), NOW);
  assert.equal(out.stockScans.length, 4);
  out = D.applyOp(out, op('stock.mark', { check_id: 'C1', tag: T('18-001'), kind: 'listed', unmark: true }), NOW);
  assert.equal(out.stockScans.length, 3);
  assert.ok(!out.stockScans.some((x) => x.tag === T('18-001')));
  out = D.applyOp(out, op('stock.mark', { check_id: 'C1', tag: '', kind: 'unmarked', note: 'red fan', unmark: true }), NOW);
  assert.deepEqual(out.stockScans.map((x) => x.note), ['', 'blue fan']);

  const m = D.validateOp(out, op('stock.mark', { check_id: 'C1', tag: T('18-099'), kind: 'listed' }), NOW);
  assert.equal(m.reason, 'Not on the list. Use Something not on the list.');
  rejects(out, op('stock.mark', { check_id: 'C1', tag: T('18-002'), kind: 'unlisted' }), /Already on the list/);
  rejects(out, op('stock.mark', { check_id: 'C1', tag: 'xx', kind: 'unlisted' }), /like 18-050/);
  rejects(out, op('stock.mark', { check_id: 'C1', tag: '', kind: 'unmarked', note: '' }), /Say what/);
  rejects(out, op('stock.mark', { check_id: 'C1', tag: T('18-001'), kind: 'seen' }), /listed, unlisted or unmarked/);
  rejects(out, op('stock.mark', { check_id: 'C9', tag: T('18-001'), kind: 'listed' }), /No stock check/);

  out = D.applyOp(out, op('stock.finish', { check_id: 'C1', finished_at: '2026-11-28T03:00:00Z' }), NOW);
  assert.equal(out.stockChecks[0].finished_at, '2026-11-28T03:00:00Z');
  rejects(out, op('stock.mark', { check_id: 'C1', tag: T('18-002'), kind: 'listed' }), /finished/);
  rejects(out, op('stock.finish', { check_id: 'C1' }), /finished/);
  rejects(out, op('stock.finish', { check_id: 'C9' }), /No stock check/);
});

test('disposal.update: steps in order, approval ref, photo, then disposed', () => {
  let s = frozen();
  const tag = T('18-001');
  rejects(s, op('disposal.update', { tag, step: 'form_filled', at: NOW }), /Reason and photos/);
  rejects(s, op('disposal.update', { tag, step: 'reason', at: NOW, reason: '' }), /Give a reason/);
  rejects(s, op('disposal.update', { tag, step: 'teleport', at: NOW }), /Unknown disposal step/);
  rejects(s, op('disposal.update', { tag: T('18-999'), step: 'reason', reason: 'x' }), /No item/);

  s = D.applyOp(s, op('disposal.update', { tag, step: 'reason', at: NOW, reason: 'Blade snapped' }), NOW);
  assert.equal(s.disposals.length, 1);
  assert.equal(s.disposals[0].reason, 'Blade snapped');
  assert.equal(s.items.find((i) => i.tag === tag).condition, 'for_disposal', 'starting sets for_disposal');

  rejects(s, op('disposal.update', { tag, step: 'manager_signed', at: NOW }), /Form filled/);
  s = D.applyOp(s, op('disposal.update', { tag, step: 'form_filled', at: '2026-11-28T03:00:00Z' }), NOW);
  assert.equal(s.disposals[0].form_filled_at, '2026-11-28T03:00:00Z');
  s = D.applyOp(s, op('disposal.update', { tag, step: 'manager_signed', at: NOW }), NOW);
  rejects(s, op('disposal.update', { tag, step: 'approved', at: NOW, approval_ref: 'x' }), /Sent to SSU Ops/);
  s = D.applyOp(s, op('disposal.update', { tag, step: 'sent', at: NOW }), NOW);
  rejects(s, op('disposal.update', { tag, step: 'approved', at: NOW }), /approval reference/);
  s = D.applyOp(s, op('disposal.update', { tag, step: 'approved', at: NOW, approval_ref: 'signed.pdf' }), NOW);
  assert.equal(s.disposals[0].approval_ref, 'signed.pdf');

  rejects(s, op('disposal.update', { tag, step: 'disposed', at: NOW }), /Finish all disposal steps/);
  s = D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag, kind: 'disposal' } }), NOW);
  assert.equal(D.disposalReadiness(s, tag).canMarkDisposed, true);
  s = D.applyOp(s, op('disposal.update', { tag, step: 'disposed', at: '2026-11-29T01:00:00Z' }), NOW);
  assert.equal(s.items.find((i) => i.tag === tag).location, 'disposed');
  assert.equal(s.disposals[0].disposed_at, '2026-11-29T01:00:00Z');
  rejects(s, op('disposal.update', { tag, step: 'reason', reason: 'again' }), /Already disposed/);
  assert.equal(D.isTagTaken(s, tag), true);
});

test('photo.add', () => {
  const s = frozen();
  const out = D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag: T('18-002'), kind: 'damage', caption: 'crack' } }), NOW);
  assert.equal(out.photos[0].drive_file_id, '');
  assert.equal(out.photos[0].taken_at, NOW);
  rejects(out, op('photo.add', { photo: { photo_id: 'p1', tag: T('18-002'), kind: 'damage' } }), /already exists/);
  rejects(s, op('photo.add', { photo: { photo_id: 'p2', tag: T('18-999'), kind: 'damage' } }), /No item/);
  rejects(s, op('photo.add', { photo: { photo_id: 'p2', tag: T('18-002'), kind: 'selfie' } }), /Photo kind/);
});

test('photo.add: loose evidence photo with no item needs a caption', () => {
  const s = frozen();
  const out = D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag: '', kind: 'evidence', caption: 'Not on list: Carpet: blue' } }), NOW);
  assert.equal(out.photos[0].tag, '');
  assert.equal(out.photos[0].caption, 'Not on list: Carpet: blue');
  rejects(s, op('photo.add', { photo: { photo_id: 'p2', tag: '', kind: 'evidence', caption: '  ' } }), /Say what the photo shows/);
  for (const kind of ['condition', 'damage', 'disposal']) {
    rejects(s, op('photo.add', { photo: { photo_id: 'p3', tag: '', kind, caption: 'x' } }), /No item/);
  }
});

test('photo.remove', () => {
  let s = frozen();
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag: T('18-002'), kind: 'damage' } }), NOW));
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p2', tag: T('18-002'), kind: 'condition' } }), NOW));
  const out = D.applyOp(s, op('photo.remove', { photo_id: 'p1', at: NOW }), NOW);
  assert.deepEqual(out.photos.map((p) => p.photo_id), ['p2']);
  assert.equal(s.photos.length, 2, 'input not mutated');
  assert.equal(out.items, s.items, 'other tables untouched');
  rejects(out, op('photo.remove', { photo_id: 'p1', at: NOW }), /No photo with that id/);
  rejects(s, op('photo.remove', { photo_id: 'nope', at: NOW }), /No photo with that id/);
});

test('photo.remove works on a loose evidence photo', () => {
  let s = frozen();
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag: '', kind: 'evidence', caption: 'Carpet' } }), NOW));
  const out = D.applyOp(s, op('photo.remove', { photo_id: 'p1', at: NOW }), NOW);
  assert.equal(out.photos.length, 0);
});

test('photo.move: item to item changes only the tag', () => {
  let s = frozen();
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag: T('18-002'), kind: 'damage', caption: 'crack', drive_file_id: 'f1', by: 'ann' } }), NOW));
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p2', tag: T('18-002'), kind: 'condition' } }), NOW));
  const before = plain(s);
  const out = D.applyOp(s, op('photo.move', { photo_id: 'p1', to_tag: T('18-001'), at: NOW }), NOW);
  assert.deepEqual(plain(out.photos[0]), Object.assign({}, before.photos[0], { tag: T('18-001') }));
  assert.equal(out.photos[1], s.photos[1], 'other photo rows keep identity');
  assert.deepEqual(plain(s), before, 'input not mutated');
  for (const name of Object.keys(s)) {
    if (name !== 'photos') assert.equal(out[name], s[name], name + ' keeps identity');
  }
  // Lower-case target is stored as the item's own tag.
  const low = D.applyOp(s, op('photo.move', { photo_id: 'p1', to_tag: T('18-001').toLowerCase(), at: NOW }), NOW);
  assert.equal(low.photos[0].tag, T('18-001'));
});

test('photo.move: rejections', () => {
  let s = frozen();
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag: T('18-002'), kind: 'damage' } }), NOW));
  rejects(s, op('photo.move', { photo_id: 'nope', to_tag: T('18-001'), at: NOW }), /No photo with that id/);
  rejects(s, op('photo.move', { photo_id: 'p1', to_tag: T('18-999'), at: NOW }), /No item with that number/);
  rejects(s, op('photo.move', { photo_id: 'p1', to_tag: T('18-002'), at: NOW }), /already on that item/);
  rejects(s, op('photo.move', { photo_id: 'p1', to_tag: T('18-002').toLowerCase(), at: NOW }), /already on that item/);
  const disposed = deepFreeze(Object.assign({}, s, {
    items: s.items.map((i) => (i.tag === T('18-001') ? Object.assign({}, i, { location: 'disposed' }) : i))
  }));
  rejects(disposed, op('photo.move', { photo_id: 'p1', to_tag: T('18-001'), at: NOW }), /No item with that number/);
});

test('photo.move: loose to item, item to loose', () => {
  let s = frozen();
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p1', tag: '', kind: 'evidence', caption: 'Carpet' } }), NOW));
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p2', tag: T('18-002'), kind: 'condition' } }), NOW));
  s = deepFreeze(D.applyOp(s, op('photo.add', { photo: { photo_id: 'p3', tag: T('18-002'), kind: 'evidence', caption: 'Blue carpet' } }), NOW));
  rejects(s, op('photo.move', { photo_id: 'p1', to_tag: '', at: NOW }), /already on that item/);

  const onItem = D.applyOp(s, op('photo.move', { photo_id: 'p1', to_tag: T('18-001'), at: NOW }), NOW);
  assert.equal(onItem.photos[0].tag, T('18-001'));
  assert.equal(onItem.photos[0].caption, 'Carpet');

  rejects(s, op('photo.move', { photo_id: 'p2', to_tag: '', at: NOW }), /Say what the photo shows/);
  const loose = D.applyOp(s, op('photo.move', { photo_id: 'p3', to_tag: '', at: NOW }), NOW);
  assert.deepEqual(plain(loose.photos[2]), Object.assign(plain(s.photos[2]), { tag: '' }));
  assert.equal(loose.items, s.items);
  assert.equal(loose.stockScans, s.stockScans);
});

function finishedCheck(extra = {}) {
  let s = deepFreeze(Object.assign(sampleSnap(), extra));
  s = D.applyOp(s, op('stock.start', { check: { check_id: 'c1', started_at: '2026-12-01T01:00:00Z' } }), NOW);
  s = D.applyOp(s, op('stock.mark', { check_id: 'c1', tag: T('18-001'), kind: 'listed', note: '' }, { at: '2026-12-01T02:00:00Z', by: 'ann' }), NOW);
  s = D.applyOp(s, op('stock.mark', { check_id: 'c1', tag: T('19-001'), kind: 'listed', note: '' }), NOW);
  s = D.applyOp(s, op('stock.finish', { check_id: 'c1', finished_at: '2026-12-01T05:00:00Z' }), NOW);
  return deepFreeze(s);
}

test('stock.correct moves one tick on a finished check, nothing else', () => {
  const s = finishedCheck();
  const before = plain(s);
  const out = D.applyOp(s, op('stock.correct', { check_id: 'c1', from_tag: T('18-001'), to_tag: T('21-001'), at: '2026-12-02T03:00:00Z', reason: 'wrong type' }), NOW);
  assert.deepEqual(plain(out.stockScans[0]), Object.assign({}, before.stockScans[0],
    { tag: T('21-001'), note: 'Corrected 02 Dec 2026: was 18-001 (wrong type)' }));
  assert.equal(out.stockScans[0].at, '2026-12-01T02:00:00Z');
  assert.equal(out.stockScans[0].by, 'ann');
  assert.equal(out.stockScans[1], s.stockScans[1], 'other scan rows keep identity');
  for (const name of Object.keys(s)) {
    if (name !== 'stockScans') assert.equal(out[name], s[name], name + ' keeps identity');
  }
  assert.equal(out.stockChecks[0].finished_at, '2026-12-01T05:00:00Z');
  assert.deepEqual(plain(s), before, 'input not mutated');

  const r = D.reconcileStockCheck(out, 'c1');
  assert.ok(r.found.includes(T('21-001')));
  assert.ok(!r.found.includes(T('18-001')));
  assert.ok(r.possiblyMissing.includes(T('18-001')));
  assert.equal(r.found.length, D.reconcileStockCheck(s, 'c1').found.length);

  // Blank reason reads "wrong type"; an existing note is kept.
  const noted = D.applyOp(out, op('stock.correct', { check_id: 'c1', from_tag: T('21-001'), to_tag: T('20-001'), at: '2026-12-03T03:00:00Z', reason: '' }), NOW);
  assert.equal(noted.stockScans[0].note, 'Corrected 02 Dec 2026: was 18-001 (wrong type); Corrected 03 Dec 2026: was 21-001 (wrong type)');
});

test('stock.correct works on an unfinished check too', () => {
  let s = deepFreeze(sampleSnap());
  s = D.applyOp(s, op('stock.start', { check: { check_id: 'c1', started_at: '2026-12-01T01:00:00Z' } }), NOW);
  s = deepFreeze(D.applyOp(s, op('stock.mark', { check_id: 'c1', tag: T('18-001'), kind: 'listed', note: '' }), NOW));
  const out = D.applyOp(s, op('stock.correct', { check_id: 'c1', from_tag: T('18-001'), to_tag: T('21-001'), at: NOW, reason: 'wrong type' }), NOW);
  assert.equal(out.stockScans[0].tag, T('21-001'));
  assert.equal(out.stockChecks, s.stockChecks);
});

test('stock.correct: the old item shows on loan if it is lent out', () => {
  const s = finishedCheck({ loans: [loan('L1', '18-001', 'b1')] });
  const out = D.applyOp(s, op('stock.correct', { check_id: 'c1', from_tag: T('18-001'), to_tag: T('21-001'), at: NOW, reason: 'wrong type' }), NOW);
  const r = D.reconcileStockCheck(out, 'c1');
  assert.ok(r.onLoan.includes(T('18-001')));
  assert.ok(r.found.includes(T('21-001')));
});

test('stock.correct: rejections', () => {
  const s = finishedCheck();
  const c = (data) => op('stock.correct', Object.assign({ check_id: 'c1', from_tag: T('18-001'), to_tag: T('21-001'), at: NOW, reason: 'wrong type' }, data));
  rejects(s, c({ check_id: 'nope' }), /No stock check/);
  rejects(s, c({ from_tag: T('18-002') }), /not ticked/);
  rejects(s, c({ to_tag: T('19-001') }), /already ticked/);
  rejects(s, c({ to_tag: T('18-999') }), /No item with that number/);
  rejects(s, c({ to_tag: T('18-001') }), /different item/);
  const disposed = deepFreeze(Object.assign({}, s, {
    items: s.items.map((i) => (i.tag === T('21-001') ? Object.assign({}, i, { location: 'disposed' }) : i))
  }));
  rejects(disposed, c({}), /No item with that number/);
});

test('borrower.purge', () => {
  const s = deepFreeze(snap({
    borrowers: [borrower('b1'), borrower('b2'), borrower('b3', { purged_at: NOW })],
    loans: [loan('L1', '18-001', 'b2')]
  }));
  const out = D.applyOp(s, op('borrower.purge', { borrower_id: 'b1', at: NOW }), NOW);
  assert.deepEqual([out.borrowers[0].name, out.borrowers[0].contact, out.borrowers[0].purged_at], ['', '', NOW]);
  assert.equal(out.borrowers[0].consent_at, s.borrowers[0].consent_at);
  rejects(s, op('borrower.purge', { borrower_id: 'b2', at: NOW }), /open loan/);
  rejects(s, op('borrower.purge', { borrower_id: 'b3', at: NOW }), /Already removed/);
  rejects(s, op('borrower.purge', { borrower_id: 'b9', at: NOW }), /No borrower/);
});

test('applyOp tolerates a snapshot with missing tables', () => {
  const s = deepFreeze({ settings: {} });
  const out = D.applyOp(s, op('type.upsert', { type: { type_id: 'a', name: 'A' } }), NOW);
  assert.equal(out.types.length, 1);
  assert.equal(D.nextTempId({}), 'NEW-01');
  assert.equal(D.summary({}, NOW).inStore, 0);
});

// ---- Removing mistakes: item.remove, type.remove, leftovers, emptyTypes ----

// The real case: during an unfinished count-only check, extras were added as NEW items (extra.js:
// item.create, tick 'listed', then an 'unmarked' row with the NEW tag), some in a duplicate section.
// "Wrong type?" (stock.correct) then moved their ticks onto the listed items.
function leftoverCase() {
  let s = deepFreeze(snap({
    types: [type('south', { name: 'Southern Broadsword', order: 1 }), type('nandao', { name: 'Nan Dao', order: 2 }),
      type('sword', { name: 'Sword', order: 3 })],
    items: [item('18-046', 'south'), item('18-047', 'south'), item('18-001', 'sword')],
    borrowers: [borrower('b1')]
  }));
  const ap = (name, data) => { s = deepFreeze(D.applyOp(s, op(name, data), NOW)); };
  ap('stock.start', { check: { check_id: 'c1', started_at: '2026-12-01T01:00:00Z' } });
  ap('stock.mark', { check_id: 'c1', tag: T('18-001'), kind: 'listed', note: '' });
  const extra = (tag, typeId) => {
    ap('item.create', { item: { tag, type_id: typeId, received_date: '2026-12-01' } });
    ap('stock.mark', { check_id: 'c1', tag, kind: 'listed', note: '' });
    ap('stock.mark', { check_id: 'c1', tag, kind: 'unmarked', note: tag });
  };
  extra('NEW-22', 'nandao'); // corrected below: a leftover
  extra('NEW-23', 'nandao'); // keeps a photo: not a leftover
  extra('NEW-24', 'sword'); // still ticked: not a leftover
  ap('photo.add', { photo: { photo_id: 'p23', tag: 'NEW-23', kind: 'evidence' } });
  ap('stock.correct', { check_id: 'c1', from_tag: 'NEW-22', to_tag: T('18-046'), at: NOW, reason: 'wrong type' });
  return s;
}

test('leftovers: a corrected NEW item with no photo is a leftover; one with a photo or still ticked is not', () => {
  const s = leftoverCase();
  const before = plain(s);
  const want = [{ tag: 'NEW-22', type_id: 'nandao', reason: 'No tick and no photo. Probably left behind after a correction.' }];
  assert.deepEqual(plain(D.leftovers(s, 'c1')), want);
  assert.deepEqual(plain(D.leftovers(s)), want, 'latest check, unfinished included');
  assert.deepEqual(plain(D.leftovers(s, 'nope')), []);
  assert.deepEqual(plain(D.leftovers(snap(), undefined)), [], 'no check, nothing');
  assert.deepEqual(plain(s), before, 'input not mutated');

  // The photo moved off NEW-23 too: now it is a leftover as well.
  const moved = D.applyOp(s, op('photo.move', { photo_id: 'p23', to_tag: T('18-047'), at: NOW }), NOW);
  const both = D.applyOp(moved, op('stock.correct', { check_id: 'c1', from_tag: 'NEW-23', to_tag: T('18-047'), at: NOW, reason: '' }), NOW);
  assert.deepEqual(plain(D.leftovers(both)).map((r) => r.tag), ['NEW-22', 'NEW-23']);

  // An open loan or a disposal row would block item.remove, so it is not offered.
  const lent = deepFreeze(Object.assign({}, s, { loans: [loan('L1', 'NEW-22', 'b1')] }));
  assert.deepEqual(plain(D.leftovers(lent)), []);
});

test('item.remove drops the item and all its scans; other tables keep identity', () => {
  const s = leftoverCase();
  const before = plain(s);
  const out = D.applyOp(s, op('item.remove', { tag: 'new-22', at: NOW, reason: 'leftover' }), NOW);
  assert.equal(out.items.some((i) => i.tag === 'NEW-22'), false);
  assert.equal(out.items.length, s.items.length - 1);
  assert.deepEqual(plain(out.stockScans), before.stockScans.filter((r) => r.tag !== 'NEW-22'));
  assert.equal(out.stockScans.length, s.stockScans.length - 1, 'only the unmarked NEW-22 row was left');
  for (const name of Object.keys(s)) {
    if (name !== 'items' && name !== 'stockScans') assert.equal(out[name], s[name], name + ' keeps identity');
  }
  out.items.forEach((i) => assert.equal(i, s.items.find((x) => x.tag === i.tag), 'other item rows keep identity'));
  assert.equal(D.reconcileStockCheck(out, 'c1').found.length, D.reconcileStockCheck(s, 'c1').found.length, 'found count unchanged');
  assert.deepEqual(plain(s), before, 'input not mutated');

  // No scan with that tag: StockScans keeps identity too.
  const fresh = deepFreeze(D.applyOp(sampleSnap(), op('item.create', { item: { tag: 'NEW-05', type_id: 'sword' } }), NOW));
  const out2 = D.applyOp(fresh, op('item.remove', { tag: 'NEW-05', at: NOW }), NOW);
  assert.equal(out2.stockScans, fresh.stockScans);
  assert.equal(out2.items.length, fresh.items.length - 1);
});

test('item.remove: rejections', () => {
  const s = leftoverCase();
  const rm = (tag) => op('item.remove', { tag, at: NOW, reason: '' });
  rejects(s, rm(T('18-046')), /Only items added during a check \(NEW numbers\) can be removed\. Listed SSU assets go through disposal\./);
  rejects(s, rm('NEW-99'), /No item/);
  rejects(s, rm('NEW-23'), /Move or remove its photos first/);
  const lent = deepFreeze(Object.assign({}, s, { loans: [loan('L1', 'NEW-22', 'b1')] }));
  rejects(lent, rm('NEW-22'), /on loan/);
  const returned = deepFreeze(Object.assign({}, s, { loans: [loan('L1', 'NEW-22', 'b1', { returned_at: NOW })] }));
  assert.equal(D.validateOp(returned, rm('NEW-22'), NOW).ok, true, 'a returned loan does not block');
  const disp = deepFreeze(Object.assign({}, s, { disposals: [disposal('NEW-22', { tag: 'NEW-22', reason: 'x' })] }));
  rejects(disp, rm('NEW-22'), /disposal/);
});

test('type.remove only for a type with no items at all; emptyTypes lists them', () => {
  let s = leftoverCase();
  assert.deepEqual(plain(D.emptyTypes(s)), []);
  rejects(s, op('type.remove', { type_id: 'nandao', at: NOW }), /This section still has items\./);
  s = deepFreeze(D.applyOp(s, op('item.remove', { tag: 'NEW-22', at: NOW }), NOW));
  rejects(s, op('type.remove', { type_id: 'nandao', at: NOW }), /still has items/);
  s = deepFreeze(D.applyOp(s, op('photo.remove', { photo_id: 'p23', at: NOW }), NOW));
  s = deepFreeze(D.applyOp(s, op('item.remove', { tag: 'NEW-23', at: NOW }), NOW));
  assert.deepEqual(plain(D.emptyTypes(s)).map((t) => t.type_id), ['nandao']);
  const out = D.applyOp(s, op('type.remove', { type_id: 'nandao', at: NOW }), NOW);
  assert.deepEqual(out.types.map((t) => t.type_id), ['south', 'sword']);
  for (const name of Object.keys(s)) {
    if (name !== 'types') assert.equal(out[name], s[name], name + ' keeps identity');
  }
  rejects(s, op('type.remove', { type_id: 'nope', at: NOW }), /No section/);
  rejects(s, op('type.remove', { type_id: '', at: NOW }), /No section/);

  // A disposed item still counts: its section cannot go and is not "empty".
  const disposed = deepFreeze(snap({ types: [type('old')], items: [item('18-013', 'old', { location: 'disposed' })] }));
  assert.deepEqual(plain(D.emptyTypes(disposed)), []);
  rejects(disposed, op('type.remove', { type_id: 'old', at: NOW }), /still has items/);
});

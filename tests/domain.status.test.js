import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, plain, snap, item, loan, disposal, photo, type, T, sampleSnap } from './fixtures.js';

// Singapore midnight between 28 and 29 Nov 2026 is 2026-11-28T16:00:00Z.
const BEFORE_MIDNIGHT = '2026-11-28T15:59:59Z';
const AFTER_MIDNIGHT = '2026-11-28T16:00:00Z';

test('sgDate shifts timestamps to the Singapore calendar date', () => {
  assert.equal(D.sgDate(BEFORE_MIDNIGHT), '2026-11-28');
  assert.equal(D.sgDate(AFTER_MIDNIGHT), '2026-11-29');
  assert.equal(D.sgDate('2026-11-28'), '2026-11-28');
  assert.equal(D.sgDate(''), '');
  assert.equal(D.formatDMY('2026-03-05'), '05/03/2026');
});

test('openLoan returns the open loan or null', () => {
  const s = snap({
    items: [item('18-001', 'x')],
    loans: [loan('L1', '18-001', 'b1', { returned_at: '2026-11-02T00:00:00Z' }), loan('L2', '18-001', 'b1')]
  });
  assert.equal(D.openLoan(s, T('18-001')).loan_id, 'L2');
  assert.equal(D.openLoan(s, T('18-002')), null);
  const closed = snap({ loans: [loan('L1', '18-001', 'b1', { returned_at: '2026-11-02T00:00:00Z' })] });
  assert.equal(D.openLoan(closed, T('18-001')), null);
});

test('itemStatus: loan overdue flips at Singapore midnight', () => {
  const it = item('18-001', 'x');
  const s = snap({ items: [it], loans: [loan('L1', '18-001', 'b1', { due_date: '2026-11-28' })] });
  let st = D.itemStatus(s, it, BEFORE_MIDNIGHT);
  assert.equal(st.location, 'on_loan');
  assert.equal(st.overdue, false, 'due today is not overdue');
  st = D.itemStatus(s, it, AFTER_MIDNIGHT);
  assert.equal(st.overdue, true);
});

test('itemStatus: tag due soon and overdue around Singapore midnight', () => {
  const it = item('NEW-01', 'x', { received_date: '2026-11-21' }); // due 2026-11-28
  const s = snap({ items: [it] });
  let st = D.itemStatus(s, it, '2026-11-25T15:59:59Z'); // SG 25 Nov, 3 days left
  assert.equal(st.awaitingTag, true);
  assert.equal(st.tagDueDate, '2026-11-28');
  assert.equal(st.tagDueSoon, false);
  assert.equal(st.tagOverdue, false);
  st = D.itemStatus(s, it, '2026-11-25T16:00:00Z'); // SG 26 Nov, 2 days left
  assert.equal(st.tagDueSoon, true);
  st = D.itemStatus(s, it, BEFORE_MIDNIGHT); // due today
  assert.equal(st.tagDueSoon, true);
  assert.equal(st.tagOverdue, false);
  st = D.itemStatus(s, it, AFTER_MIDNIGHT);
  assert.equal(st.tagOverdue, true);
  assert.equal(st.tagDueSoon, false);
});

test('itemStatus: tag deadline follows settings and handles missing received_date', () => {
  const it = item('NEW-01', 'x', { received_date: '2026-11-21' });
  const s = snap({ items: [it], settings: { tag_deadline_days: '10' } });
  assert.equal(D.itemStatus(s, it, AFTER_MIDNIGHT).tagDueDate, '2026-12-01');
  const noDate = item('NEW-02', 'x');
  const st = D.itemStatus(snap({ items: [noDate] }), noDate, AFTER_MIDNIGHT);
  assert.equal(st.awaitingTag, true);
  assert.equal(st.tagDueDate, '');
  assert.equal(st.tagOverdue, false);
  const real = item('18-001', 'x', { received_date: '2020-01-01' });
  assert.equal(D.itemStatus(snap({ items: [real] }), real, AFTER_MIDNIGHT).awaitingTag, false);
});

test('itemStatus: location, pendingDisposal and disposed', () => {
  const missing = item('18-001', 'x', { location: 'missing' });
  const forDisposal = item('18-002', 'x', { condition: 'for_disposal' });
  const disposed = item('18-003', 'x', { location: 'disposed', condition: 'for_disposal' });
  const s = snap({ items: [missing, forDisposal, disposed], disposals: [disposal('18-003', { disposed_at: '2026-01-01T00:00:00Z' })] });
  assert.equal(D.itemStatus(s, missing, AFTER_MIDNIGHT).location, 'missing');
  assert.equal(D.itemStatus(s, forDisposal, AFTER_MIDNIGHT).pendingDisposal, true);
  const st = D.itemStatus(s, disposed, AFTER_MIDNIGHT);
  assert.equal(st.location, 'disposed');
  assert.equal(st.pendingDisposal, false);
  assert.equal(D.itemStatus(s, item('18-009', 'x'), AFTER_MIDNIGHT).location, 'store');
});

test('summary counts an item with two issues once and skips disposed', () => {
  const s = snap({
    items: [
      item('18-001', 'x'),
      item('18-002', 'x', { location: 'missing', condition: 'damaged' }), // two issues
      item('18-003', 'x'),
      item('18-004', 'x', { condition: 'for_disposal' }),
      item('18-005', 'x', { location: 'disposed', condition: 'damaged' }),
      item('NEW-01', 'x', { received_date: '2026-11-01' })
    ],
    loans: [loan('L1', '18-003', 'b1', { due_date: '2026-11-20' })]
  });
  assert.deepEqual(plain(D.summary(s, AFTER_MIDNIGHT)), {
    inStore: 3, onLoan: 1, overdue: 1, issues: 3,
    breakdown: { missing: 1, damaged: 1, pendingDisposal: 1, awaitingTag: 1, tagOverdue: 1 }
  });
});

test('listItems groups by type order and filters', () => {
  const s = sampleSnap();
  s.loans = [loan('L1', '18-001', 'b1')];
  s.items.push(item('18-003', 'sword', { location: 'disposed' }));
  const all = D.listItems(s, 'all', AFTER_MIDNIGHT);
  assert.deepEqual(plain(all.map((g) => g.type.type_id)), ['sword', 'shoes', 'top', 'carpet']);
  assert.deepEqual(plain(all[0].rows.map((r) => r.item.tag)), [T('18-001'), T('18-002'), 'NEW-01']);
  const store = D.listItems(s, 'store', AFTER_MIDNIGHT);
  assert.deepEqual(plain(store[0].rows.map((r) => r.item.tag)), [T('18-002'), 'NEW-01']);
  const onLoan = D.listItems(s, 'loan', AFTER_MIDNIGHT);
  assert.equal(onLoan.length, 1);
  assert.equal(onLoan[0].rows[0].item.tag, T('18-001'));
  const issues = D.listItems(s, 'issues', AFTER_MIDNIGHT);
  assert.deepEqual(plain(issues.map((g) => g.rows.map((r) => r.item.tag))), [[T('18-002'), 'NEW-01']]);
});

test('listItems puts items of unknown types last', () => {
  const s = snap({ types: [type('a', { order: 1 })], items: [item('18-001', 'ghost'), item('18-002', 'a')] });
  const groups = D.listItems(s, 'all', AFTER_MIDNIGHT);
  assert.equal(groups[0].type.type_id, 'a');
  assert.equal(groups[1].type, null);
});

test('search by digits and by type name, non-disposed first, max 20', () => {
  const s = sampleSnap();
  s.items.push(item('18-010', 'sword', { location: 'disposed' }));
  assert.deepEqual(plain(D.search(s, '18-00', AFTER_MIDNIGHT).map((r) => r.item.tag)), [T('18-001'), T('18-002')]);
  assert.deepEqual(plain(D.search(s, '18 001', AFTER_MIDNIGHT).map((r) => r.item.tag)), [T('18-001')]);
  assert.deepEqual(plain(D.search(s, '001', AFTER_MIDNIGHT).map((r) => r.item.tag)),
    [T('18-001'), T('19-001'), T('20-001'), T('21-001')]);
  const swords = D.search(s, 'SWORD', AFTER_MIDNIGHT).map((r) => r.item.tag);
  assert.deepEqual(plain(swords), [T('18-001'), T('18-002'), 'NEW-01', T('18-010')], 'disposed last');
  assert.deepEqual(plain(D.search(s, '  ', AFTER_MIDNIGHT)), []);
  assert.deepEqual(D.search(s, 'zzz', AFTER_MIDNIGHT).length, 0);
  const many = snap({ types: [type('a')], items: Array.from({ length: 30 }, (_, i) => item('18-' + String(i + 1).padStart(3, '0'), 'a')) });
  assert.equal(D.search(many, '18', AFTER_MIDNIGHT).length, 20);
  assert.equal(D.search(many, '18', AFTER_MIDNIGHT, 25).length, 25, 'optional limit');
  assert.equal(D.search(many, '18', AFTER_MIDNIGHT, 0).length, 20, 'bad limit means 20');
});

test('search: digits in order, words in any order, NEW ids', () => {
  const s = snap({
    types: [type('dao', { name: 'Broadsword (Dao)' }), type('gui', { name: 'Gui Ding Broadsword (Gui Ding Dao)' })],
    items: [item('18-003', 'dao'), item('18-013', 'dao'), item('18-030', 'dao'), item('24-006', 'gui'), item('NEW-03', 'gui')]
  });
  const tags = (q) => plain(D.search(s, q, AFTER_MIDNIGHT).map((r) => r.item.tag));
  assert.deepEqual(tags('183'), [T('18-003'), T('18-013'), T('18-030')], 'in order with gaps when no exact match');
  assert.deepEqual(tags('003'), [T('18-003')], 'a run of digits wins over gaps');
  assert.deepEqual(tags('18-00'), [T('18-003')]);
  assert.deepEqual(tags('gui dao'), [T('24-006'), 'NEW-03']);
  assert.deepEqual(tags('DAO GUI'), [T('24-006'), 'NEW-03']);
  assert.deepEqual(tags('dao 13'), [T('18-013')], 'words and digits together');
  assert.deepEqual(tags('new 3'), ['NEW-03']);
  assert.deepEqual(tags('NEW-3'), ['NEW-03']);
  assert.deepEqual(tags('gui 99'), []);
});

test('untickedOfType and nextUnticked: lowest real tag not ticked in that check', () => {
  const s = snap({
    types: [type('dao'), type('jian')],
    items: [
      item('18-002', 'dao'), item('18-001', 'dao'), item('18-003', 'dao', { location: 'disposed' }),
      item('18-004', 'dao'), item('NEW-01', 'dao'), item('18-020', 'jian')
    ],
    stockChecks: [{ check_id: 'C1', started_at: 'x', finished_at: '', by: 't', notes: '' }],
    stockScans: [
      { check_id: 'C1', tag: T('18-001'), kind: 'listed', note: '', at: '', by: '' },
      { check_id: 'C0', tag: T('18-002'), kind: 'listed', note: '', at: '', by: '' },
      { check_id: 'C1', tag: T('18-004'), kind: 'unlisted', note: '', at: '', by: '' }
    ]
  });
  assert.deepEqual(plain(D.untickedOfType(s, 'C1', 'dao').map((i) => i.tag)), [T('18-002'), T('18-004')]);
  assert.equal(D.nextUnticked(s, 'C1', 'dao'), T('18-002'));
  assert.equal(D.nextUnticked(s, 'C1', 'nope'), null);
  const all = Object.assign({}, s, { stockScans: s.stockScans.concat([
    { check_id: 'C1', tag: T('18-002'), kind: 'listed', note: '', at: '', by: '' },
    { check_id: 'C1', tag: T('18-004'), kind: 'listed', note: '', at: '', by: '' }]) });
  assert.equal(D.nextUnticked(all, 'C1', 'dao'), null);
  assert.deepEqual(plain(D.untickedOfType(all, 'C1', 'dao')), []);
  // An item on loan is never suggested as the next number to write.
  const lent = Object.assign({}, s, { loans: [{ loan_id: 'L1', tag: T('18-002'), borrower_id: 'b', purpose: '', out_at: '', due_date: '', out_by: '', returned_at: '', in_by: '', return_condition: '', notes: '' }] });
  assert.equal(D.nextUnticked(lent, 'C1', 'dao'), T('18-004'));
});

test('reconcileStockCheck fills the four buckets', () => {
  const s = snap({
    items: [
      item('18-001', 'x'), item('18-002', 'x'), item('18-003', 'x'), item('18-004', 'x', { location: 'missing' }),
      item('18-005', 'x', { location: 'disposed' })
    ],
    loans: [loan('L1', '18-002', 'b1')],
    stockChecks: [{ check_id: 'C1', started_at: 'x', finished_at: '', by: 't', notes: '' }],
    stockScans: [
      { check_id: 'C1', tag: T('18-001'), kind: 'listed', note: '', at: '', by: '' },
      { check_id: 'C1', tag: T('18-099'), kind: 'unlisted', note: '', at: '', by: '' },
      { check_id: 'C1', tag: '', kind: 'unmarked', note: 'red fan', at: '', by: '' },
      { check_id: 'C0', tag: T('18-003'), kind: 'listed', note: '', at: '', by: '' }
    ]
  });
  const r = plain(D.reconcileStockCheck(s, 'C1'));
  assert.deepEqual(r.found, [T('18-001')]);
  assert.deepEqual(r.onLoan, [T('18-002')]);
  assert.deepEqual(r.possiblyMissing, [T('18-003'), T('18-004')]);
  assert.deepEqual(r.unlisted.map((x) => x.tag), [T('18-099')]);
  assert.deepEqual(r.unmarked.map((x) => x.note), ['red fan']);
});

test('disposalReadiness requires all steps, approval ref and a disposal photo', () => {
  const full = disposal('18-001', {
    reason: 'Broken blade', form_filled_at: 'a', manager_signed_at: 'b', sent_at: 'c', approved_at: 'd', approval_ref: 'signed.pdf'
  });
  let s = snap({ items: [item('18-001', 'x')], disposals: [full], photos: [photo('p1', '18-001', 'damage')] });
  let r = D.disposalReadiness(s, T('18-001'));
  assert.equal(r.canMarkDisposed, false);
  assert.equal(r.photoCount, 0);
  assert.deepEqual(plain(r.missing), ['At least 1 disposal photo']);
  s = Object.assign({}, s, { photos: [photo('p2', '18-001', 'disposal')] });
  r = D.disposalReadiness(s, T('18-001'));
  assert.equal(r.canMarkDisposed, true);
  assert.equal(r.steps.length, 5);
  assert.equal(r.steps[4].at, 'd');

  const none = D.disposalReadiness(snap(), T('18-001'));
  assert.equal(none.canMarkDisposed, false);
  assert.deepEqual(plain(none.missing), ['Reason and photos', 'Form filled', 'Club Manager signed', 'Sent to SSU Ops',
    'Approval received', 'At least 1 disposal photo', 'Approval reference']);

  const noRef = snap({ disposals: [Object.assign({}, full, { approval_ref: '' })], photos: [photo('p2', '18-001', 'disposal')] });
  assert.deepEqual(plain(D.disposalReadiness(noRef, T('18-001')).missing), ['Approval reference']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { D, plain, deepFreeze, snap, item, loan, borrower, disposal, type, T } from './fixtures.js';

function exportSnap() {
  return deepFreeze(snap({
    types: [
      type('sword', { name: 'Straight Sword', order: 1, first_inventory: '2018-03-05' }),
      type('shoes', { name: 'Shoes', unit: 'pair', order: 2, price_text: '$60' }),
      type('top', { name: 'Costume Top', section: 'costumes', order: 3 }),
      type('pants', { name: 'Costume Pants', section: 'costumes', order: 4, remark_override: 'Set of 3' }),
      type('carpet', { name: 'Carpet', section: 'equipment', order: 0, unit: 'set' }),
      type('empty', { name: 'Empty Type', order: 6 })
    ],
    items: [
      item('18-002', 'sword', { condition: 'damaged' }),
      item('18-001', 'sword', { vendor: 'Acme' }),
      item('18-003', 'sword', { location: 'disposed', condition: 'for_disposal' }),
      item('18-004', 'sword', { location: 'disposed', condition: 'for_disposal' }),
      item('18-005', 'sword', { location: 'disposed', condition: 'for_disposal' }),
      item('NEW-01', 'sword'),
      item('19-001', 'shoes'),
      item('19-002', 'shoes'),
      item('19-003', 'shoes', { location: 'disposed', condition: 'for_disposal', price_text: '$55' }),
      item('20-001', 'top', { parts_missing: 'sash' }),
      item('20-002', 'top', { condition: 'for_disposal' }),
      item('20-010', 'pants', { condition: 'damaged' }),
      item('21-001', 'carpet', { location: 'missing' })
    ],
    loans: [loan('L1', '19-002', 'b1')],
    borrowers: [borrower('b1')],
    disposals: [
      disposal('18-003', { reason: 'Broken', disposed_at: '2026-05-01T20:00:00Z' }),
      disposal('18-004', { reason: 'Broken', disposed_at: '2026-05-02T03:00:00Z' }),
      disposal('18-005', { reason: 'Rusted', disposed_at: '2026-06-01T03:00:00Z' }),
      disposal('19-003', { reason: 'Worn out', disposed_at: '2026-06-01T03:00:00Z' }),
      disposal('20-002', { reason: 'Torn', approved_at: '2026-11-01T00:00:00Z', approval_ref: 'x' })
    ],
    stockChecks: [
      { check_id: 'C2', started_at: '', finished_at: '2026-11-01T00:00:00Z', by: '', notes: '' },
      { check_id: 'C1', started_at: '', finished_at: '2026-10-01T00:00:00Z', by: '', notes: '' },
      { check_id: 'C3', started_at: '', finished_at: '', by: '', notes: '' }
    ],
    stockScans: [
      { check_id: 'C1', tag: T('18-001'), kind: 'listed', note: '', at: '', by: '' },
      { check_id: 'C2', tag: T('18-002'), kind: 'listed', note: '', at: '', by: '' },
      { check_id: 'C2', tag: T('19-001'), kind: 'listed', note: '', at: '', by: '' },
      { check_id: 'C2', tag: T('99-001'), kind: 'unlisted', note: '', at: '', by: '' },
      { check_id: 'C3', tag: T('21-001'), kind: 'listed', note: '', at: '', by: '' }
    ]
  }));
}

test('buildAssetsLayout header', () => {
  const s = exportSnap();
  const withDate = D.buildAssetsLayout(s, { checkDate: '2026-12-01' });
  assert.deepEqual(plain(withDate.header), ['Checked 01/12/2026', 'Loanability', 'Items', 'Quantity', 'Content/Remarks',
    'Date of First Inventory', 'Asset Identification No.', 'Vendor/Brand/Product Model No.', 'Approximate Price',
    'Storage Location', 'Purpose']);
  assert.equal(D.buildAssetsLayout(s, {}).header[0], 'Checked');
  assert.equal(D.buildAssetsLayout(s).header[0], 'Checked');
});

test('buildAssetsLayout rows, sections and merges', () => {
  const out = plain(D.buildAssetsLayout(exportSnap(), { checkDate: '2026-12-01' }));
  assert.deepEqual(out.rows, [
    [false, 'Loanable', 'Straight Sword', 2, '1 damaged', '05/03/2018', T('18-001'), 'Acme', '$100', 'Store', 'Training'],
    [true, '', '', '', '', '', T('18-002'), '', '', '', ''],
    [true, 'Loanable', 'Shoes', '2 Pairs', '1 on loan', '', T('19-001'), '', '$60', 'Store', 'Training'],
    [false, '', '', '', '', '', T('19-002'), '', '', '', ''],
    ['COSTUMES', '', '', '', '', '', '', '', '', '', ''],
    [false, 'Loanable', 'Costume Top', 2, '1 pending disposal approval; 20-001: sash', '', T('20-001'), '', '$100', 'Store', 'Training'],
    [false, '', '', '', '', '', T('20-002'), '', '', '', ''],
    [false, 'Loanable', 'Costume Pants', 1, 'Set of 3', '', T('20-010'), '', '$100', 'Store', 'Training'],
    [false, 'Loanable', 'Carpet', 1, '1 missing', '', T('21-001'), '', '$100', 'Store', 'Training']
  ]);
  assert.deepEqual(out.sectionRowIndexes, [4]);
  const cols = [1, 2, 3, 4, 5, 7, 8, 9, 10];
  const expected = []
    .concat(cols.map((col) => ({ row: 0, col, rows: 2, cols: 1 })))
    .concat(cols.map((col) => ({ row: 2, col, rows: 2, cols: 1 })))
    .concat([{ row: 4, col: 0, rows: 1, cols: 11 }])
    .concat(cols.map((col) => ({ row: 5, col, rows: 2, cols: 1 })));
  assert.deepEqual(out.merges, expected);
  assert.equal(typeof out.rows[0][0], 'boolean');
  assert.ok(!out.rows.some((r) => r[6] === 'NEW-01'), 'NEW items excluded');
  assert.ok(!out.rows.some((r) => r[6] === T('18-003')), 'disposed excluded');
  assert.ok(!out.rows.some((r) => r[2] === 'Empty Type'), 'empty types omitted');
});

test('buildAssetsLayout: no finished check means all false; no costumes means no COSTUMES row', () => {
  const s = snap({
    types: [type('a', { name: 'A', unit: 'pair' })],
    items: [item('18-001', 'a', { price_text: '$70' })],
    stockScans: [{ check_id: 'C1', tag: T('18-001'), kind: 'listed', note: '', at: '', by: '' }],
    stockChecks: [{ check_id: 'C1', started_at: '', finished_at: '', by: '', notes: '' }]
  });
  const out = plain(D.buildAssetsLayout(s, {}));
  assert.deepEqual(out.rows, [[false, 'Loanable', 'A', '1 Pair', '-', '', T('18-001'), '', '$70', 'Store', 'Training']]);
  assert.deepEqual(out.merges, []);
  assert.deepEqual(out.sectionRowIndexes, []);
});

test('buildDisposalLayout groups by type and Singapore disposal date', () => {
  const out = plain(D.buildDisposalLayout(exportSnap()));
  assert.deepEqual(out.header, ['Item', 'Quantity', 'Contents/Remarks', 'Date of First Inventory', 'Date of Disposal',
    'Asset Identification No.', 'Vendor/Brand/Product Model No.', 'Approximate Price', 'Storage Location', 'Reason for Disposal']);
  assert.deepEqual(out.rows, [
    ['Straight Sword', 2, '-', '05/03/2018', '02/05/2026', T('18-003'), '', '$100', 'Store', 'Broken'],
    ['', '', '', '', '', T('18-004'), '', '', '', ''],
    ['Straight Sword', 1, '-', '05/03/2018', '01/06/2026', T('18-005'), '', '$100', 'Store', 'Rusted'],
    ['Shoes', '1 Pair', '-', '', '01/06/2026', T('19-003'), '', '$55', 'Store', 'Worn out']
  ]);
  assert.deepEqual(out.merges, [0, 1, 2, 3, 4, 6, 7, 8, 9].map((col) => ({ row: 0, col, rows: 2, cols: 1 })));
  assert.ok(!out.rows.some((r) => r[5] === T('20-002')), 'approved but not disposed is not listed');
});

test('exportRecords and diffRecords', () => {
  const s = exportSnap();
  const prev = plain(D.exportRecords(s));
  assert.equal(prev.length, 8);
  assert.deepEqual(prev[0], {
    tag: T('18-001'), type: 'Straight Sword', condition: 'ok', location: 'store', parts_missing: '', price_text: '$100', loanability: 'Loanable'
  });
  assert.ok(!prev.some((r) => r.tag === 'NEW-01'));

  const next = Object.assign({}, s, {
    items: s.items
      .filter((i) => i.tag !== T('19-002'))
      .map((i) => (i.tag === T('18-001') ? Object.assign({}, i, { condition: 'damaged', parts_missing: 'tassel' }) : i))
      .concat([item('26-001', 'carpet')])
  });
  const curr = plain(D.exportRecords(next));
  const diff = plain(D.diffRecords(prev, curr));
  assert.deepEqual(diff.added.map((r) => r.tag), [T('26-001')]);
  assert.deepEqual(diff.removed.map((r) => r.tag), [T('19-002')]);
  assert.deepEqual(diff.changed, [
    { tag: T('18-001'), field: 'condition', from: 'ok', to: 'damaged' },
    { tag: T('18-001'), field: 'parts_missing', from: '', to: 'tassel' }
  ]);
  assert.deepEqual(plain(D.diffRecords([], [])), { added: [], removed: [], changed: [] });
  assert.equal(plain(D.diffRecords(null, curr)).added.length, curr.length);
});

test('dailyDigest: tags, overdue loans, long-pending disposals', () => {
  const now = '2026-11-28T16:00:00Z'; // SG 29 Nov
  const s = snap({
    items: [
      item('NEW-01', 'x', { received_date: '2026-11-21' }), // due 28 Nov: overdue
      item('NEW-02', 'x', { received_date: '2026-11-24' }), // due 1 Dec: soon
      item('NEW-03', 'x', { received_date: '2026-11-26' }), // due 3 Dec: neither
      item('18-001', 'x', { condition: 'for_disposal' }),
      item('18-002', 'x', { condition: 'for_disposal' }),
      item('18-003', 'x', { condition: 'for_disposal', updated_at: '2026-11-01T00:00:00Z' }),
      item('18-004', 'x', { location: 'disposed' })
    ],
    loans: [
      loan('L1', '18-010', 'b1', { due_date: '2026-11-28' }),
      loan('L2', '18-011', 'b1', { due_date: '2026-11-29' }),
      loan('L3', '18-012', 'b1', { due_date: '2026-11-01', returned_at: '2026-11-02T00:00:00Z' })
    ],
    disposals: [
      disposal('18-001', { reason: 'r', form_filled_at: '2026-11-01T00:00:00Z', sent_at: '2026-11-14T16:00:00Z' }), // SG 15 Nov: 14 days
      disposal('18-002', { reason: 'r', sent_at: '2026-11-15T16:00:00Z' }), // SG 16 Nov: 13 days
      disposal('18-003', { reason: 'r' }), // no step dates, falls back to item updated_at
      disposal('18-004', { reason: 'r', sent_at: '2026-01-01T00:00:00Z', disposed_at: '2026-02-01T00:00:00Z' })
    ]
  });
  const d = plain(D.dailyDigest(s, now));
  assert.deepEqual(d.tagOverdue, [{ tag: 'NEW-01', due_date: '2026-11-28' }]);
  assert.deepEqual(d.tagDueSoon, [{ tag: 'NEW-02', due_date: '2026-12-01' }]);
  assert.deepEqual(d.overdueLoans.map((l) => l.loan_id), ['L1']);
  assert.deepEqual(d.longPendingDisposals.map((x) => x.tag), [T('18-001'), T('18-003')]);
  assert.deepEqual(d.purgeBorrowerIds, []);
});

test('dailyDigest: borrower purge rules', () => {
  const now = '2026-11-28T16:00:00Z'; // SG 29 Nov, cutoff 29 May
  const s = snap({
    borrowers: [
      borrower('old', { last_return_at: '2026-05-28T00:00:00Z' }),
      borrower('edge', { last_return_at: '2026-05-29T00:00:00Z' }),
      borrower('sgShift', { last_return_at: '2026-05-28T16:00:00Z' }), // SG 29 May: kept
      borrower('never', { created_at: '2026-01-01T00:00:00Z' }),
      borrower('neverNew', { created_at: '2026-11-01T00:00:00Z' }),
      borrower('open', { last_return_at: '2025-01-01T00:00:00Z' }),
      borrower('gone', { last_return_at: '2025-01-01T00:00:00Z', purged_at: '2025-08-01T00:00:00Z' })
    ],
    loans: [
      loan('L1', '18-001', 'open'),
      loan('L2', '18-002', 'old', { returned_at: '2026-05-28T00:00:00Z' })
    ]
  });
  assert.deepEqual(plain(D.dailyDigest(s, now)).purgeBorrowerIds, ['old', 'never']);

  // Calendar months clamp at month end: 31 Aug minus 6 months = 28 Feb.
  const aug = snap({
    settings: { retention_months: '6' },
    borrowers: [
      borrower('a', { last_return_at: '2026-02-27T00:00:00Z' }),
      borrower('b', { last_return_at: '2026-02-28T00:00:00Z' })
    ]
  });
  assert.deepEqual(plain(D.dailyDigest(aug, '2026-08-31T02:00:00Z')).purgeBorrowerIds, ['a']);
});

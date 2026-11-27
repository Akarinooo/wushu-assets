// Sample data for demo mode. Types and tag numbers only; no real names or contacts.
// Dates are relative to `now` so the demo always shows an overdue loan and a new item.

const PREFIX = 'SSU-WUSH';
const DAY = 86400000;

function iso(nowMs, days, hours = 0) {
  return new Date(nowMs + days * DAY + hours * 3600000).toISOString();
}

function date(nowMs, days) {
  return globalThis.Domain.sgDate(iso(nowMs, days));
}

function range(year, from, to) {
  const out = [];
  for (let n = from; n <= to; n++) out.push(year + '-' + String(n).padStart(3, '0'));
  return out;
}

function type(type_id, name, section, unit, price_text, order, extra = {}) {
  return Object.assign({
    type_id, name, section, unit, loanability: section === 'equipment' ? 'Not loanable' : 'Loanable',
    price_text, storage: 'Store', purpose: 'Training', first_inventory: '', remark_override: '', order
  }, extra);
}

export function buildDemoData(now) {
  const nowMs = Date.parse(now);
  const created = iso(nowMs, -60);

  const types = [
    type('dao', 'Broadsword (Dao)', 'weapons', 'piece', '$70', 1),
    type('jian', 'Sword (Jian)', 'weapons', 'piece', '$80', 2),
    type('shuang-jian', 'Double Sword (Shuang Jian)', 'weapons', 'pair', '$150', 3),
    type('qiang', 'Spear (Qiang)', 'weapons', 'piece', '$60', 4),
    type('duilian-dao', 'Choreographed Sparring Broadsword (Duilian Dao)', 'weapons', 'piece', '$70', 5),
    type('gui-ding-dao', 'Gui Ding Broadsword (Gui Ding Dao)', 'weapons', 'piece', '$70', 6),
    type('sparring-spear', 'Sparring Spear', 'weapons', 'piece', '$60', 7),
    type('red-attire', 'Plain Red Competition Attire', 'costumes', 'set', '$120', 8, { purpose: 'Competition' }),
    type('carpet', 'Carpet', 'equipment', 'piece', '$900', 9)
  ];

  function item(short, type_id, extra = {}) {
    return Object.assign({
      tag: short.startsWith('NEW') ? short : PREFIX + '-' + short, type_id, location: 'store', condition: 'ok',
      parts_missing: '', notes: '', vendor: '', price_text: '', aem_ref: '', received_date: '', tagged_date: '',
      form1000_sent_date: '', created_at: created, updated_at: created, updated_by: 'Demo'
    }, extra);
  }

  const items = [
    ...range('18', 1, 8).map((t) => item(t, 'dao')),
    ...['18-018', '18-019', '18-020', '19-069'].map((t) => item(t, 'jian')),
    ...['18-030', '18-031'].map((t) => item(t, 'shuang-jian')),
    ...range('18', 38, 42).map((t) => item(t, 'qiang')),
    ...range('18', 50, 52).map((t) => item(t, 'duilian-dao')),
    item('24-006', 'gui-ding-dao'),
    item('24-007', 'gui-ding-dao', { condition: 'for_disposal' }),
    item('24-008', 'gui-ding-dao', { condition: 'for_disposal' }),
    ...range('19', 27, 30).map((t) => item(t, 'red-attire', t === '19-028' ? { parts_missing: 'pants' } : {})),
    ...range('25', 1, 3).map((t) => item(t, 'carpet')),
    item('NEW-01', 'sparring-spear', { received_date: date(nowMs, -5), created_at: iso(nowMs, -5), updated_at: iso(nowMs, -5) })
  ];

  const borrowers = [
    { borrower_id: 'demo-a', name: 'Demo member A', contact: '@demo_a', consent_at: iso(nowMs, -30),
      created_at: iso(nowMs, -30), last_return_at: '', purged_at: '' },
    { borrower_id: 'demo-b', name: 'Demo member B', contact: '@demo_b', consent_at: iso(nowMs, -30),
      created_at: iso(nowMs, -30), last_return_at: '', purged_at: '' }
  ];

  const loans = [
    { loan_id: 'demo-loan-1', tag: PREFIX + '-18-003', borrower_id: 'demo-a', purpose: 'Training',
      out_at: iso(nowMs, -10), due_date: date(nowMs, -3), out_by: 'Demo', returned_at: '', in_by: '',
      return_condition: '', notes: '' }
  ];

  const disposals = [
    { tag: PREFIX + '-24-007', reason: 'Blade bent', form_filled_at: iso(nowMs, -20), manager_signed_at: '',
      sent_at: '', approved_at: '', approval_ref: '', disposed_at: '', by: 'Demo' },
    { tag: PREFIX + '-24-008', reason: 'Handle cracked', form_filled_at: iso(nowMs, -20), manager_signed_at: '',
      sent_at: '', approved_at: '', approval_ref: '', disposed_at: '', by: 'Demo' }
  ];

  const checkStart = iso(nowMs, -21);
  const stockChecks = [
    { check_id: 'demo-check-1', started_at: checkStart, finished_at: iso(nowMs, -21, 1), by: 'Demo', notes: '' }
  ];
  // Everything was ticked except the last carpet and the item on loan; the new item did not exist yet.
  const stockScans = items
    .filter((i) => !i.tag.startsWith('NEW') && i.tag !== PREFIX + '-25-003' && i.tag !== PREFIX + '-18-003')
    .map((i) => ({ check_id: 'demo-check-1', tag: i.tag, kind: 'listed', note: '', at: checkStart, by: 'Demo' }));

  return {
    types, items, loans, borrowers, stockChecks, stockScans, disposals, photos: [], exports: [],
    settings: { tag_prefix: PREFIX, tag_deadline_days: 7, retention_months: 6, reserved_tags: [], email_to: '' }
  };
}

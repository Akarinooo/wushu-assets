// Reusable test fixtures for Domain tests. Tags only, no real data.
import { loadDomain } from './helpers.js';

export const D = loadDomain();

// Objects from the vm context have another realm's prototypes; compare as plain JSON.
export function plain(x) {
  return JSON.parse(JSON.stringify(x));
}

export function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.keys(o).forEach((k) => deepFreeze(o[k]));
  }
  return o;
}

export const P = 'SSU-WUSH';
export const T = (short) => (short.startsWith('NEW') ? short : `${P}-${short}`);

export function type(id, extra = {}) {
  return Object.assign({
    type_id: id, name: id, section: 'weapons', unit: 'piece', loanability: 'Loanable', price_text: '$100',
    storage: 'Store', purpose: 'Training', first_inventory: '', remark_override: '', order: ''
  }, extra);
}

export function item(short, typeId, extra = {}) {
  return Object.assign({
    tag: T(short), type_id: typeId, location: 'store', condition: 'ok', parts_missing: '', notes: '',
    vendor: '', price_text: '', aem_ref: '', received_date: '', tagged_date: '', form1000_sent_date: '',
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', updated_by: 'test'
  }, extra);
}

export function loan(id, short, borrowerId, extra = {}) {
  return Object.assign({
    loan_id: id, tag: T(short), borrower_id: borrowerId, purpose: 'Training', out_at: '2026-11-01T02:00:00Z',
    due_date: '2026-11-08', out_by: 'test', returned_at: '', in_by: '', return_condition: '', notes: ''
  }, extra);
}

export function borrower(id, extra = {}) {
  return Object.assign({
    borrower_id: id, name: 'Borrower ' + id, contact: '@b' + id, consent_at: '2026-01-01T00:00:00Z',
    created_at: '2026-01-01T00:00:00Z', last_return_at: '', purged_at: ''
  }, extra);
}

export function disposal(short, extra = {}) {
  return Object.assign({
    tag: T(short), reason: '', form_filled_at: '', manager_signed_at: '', sent_at: '', approved_at: '',
    approval_ref: '', disposed_at: '', by: 'test'
  }, extra);
}

export function photo(id, short, kind, extra = {}) {
  return Object.assign({
    photo_id: id, tag: T(short), kind, drive_file_id: '', caption: '', taken_at: '2026-01-01T00:00:00Z', by: 'test'
  }, extra);
}

export function snap(tables = {}) {
  return Object.assign({
    types: [], items: [], loans: [], borrowers: [], stockChecks: [], stockScans: [],
    disposals: [], photos: [], exports: [], settings: { tag_prefix: P, tag_deadline_days: 7, retention_months: 6, reserved_tags: [] }
  }, tables);
}

let seq = 0;
export function op(name, data, extra = {}) {
  seq += 1;
  return Object.assign({ op_id: 'op' + seq, at: '2026-11-28T02:00:00Z', by: 'tester', op: name, data }, extra);
}

// A small store: two weapon types, one pair type, one costume type, one equipment type.
export function sampleSnap() {
  return snap({
    types: [
      type('sword', { name: 'Straight Sword (Jian)', order: 1 }),
      type('shoes', { name: 'Shoes', unit: 'pair', order: 2, price_text: '$60' }),
      type('top', { name: 'Costume Top', section: 'costumes', order: 3 }),
      type('carpet', { name: 'Carpet', section: 'equipment', order: 4 })
    ],
    items: [
      item('18-001', 'sword'),
      item('18-002', 'sword', { condition: 'damaged' }),
      item('19-001', 'shoes'),
      item('20-001', 'top', { parts_missing: 'sash' }),
      item('21-001', 'carpet'),
      item('NEW-01', 'sword', { received_date: '2026-11-25' })
    ],
    borrowers: [borrower('b1')]
  });
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGas, plain } from './gas-fakes.js';

const P = 'SSU-WUSH';
const COLS = ['row_kind', 'type_name', 'section', 'unit', 'tag', 'loanability', 'price_text', 'first_inventory',
  'storage', 'purpose', 'old_remark', 'result', 'condition', 'parts_missing', 'notes', 'disposal_date',
  'disposal_reason', 'count'];
const STORE = 'SMUSA Store (Bencoolen)';

function r(o) {
  return COLS.map((c) => (o[c] === undefined ? '' : String(o[c])));
}

// Sheet rows 2..14 (header is row 1).
function fixture() {
  return [
    r({ row_kind: 'listed', type_name: 'Sword (Jian)', section: 'weapons', unit: 'piece', tag: `${P}-18-020`, loanability: 'No',
      price_text: '$70', first_inventory: '2018-03-28', storage: STORE, purpose: 'Training', result: 'found' }),
    r({ row_kind: 'listed', type_name: 'Sword (Jian)', section: 'weapons', unit: 'piece', tag: `${P}-18-021`, price_text: '$70',
      first_inventory: '2018-03-28', result: 'missing' }),
    r({ row_kind: 'listed', type_name: 'Double Sword', section: 'weapons', unit: 'pair', tag: `${P}-19-001`, price_text: '$120',
      first_inventory: '2019-05-24', result: 'Found', condition: 'damaged' }),
    r({ row_kind: 'listed', type_name: 'Changquan Costume', section: 'costumes', unit: 'set', tag: `${P}-19-010`,
      result: 'found', parts_missing: 'belt' }),
    r({ row_kind: 'listed', type_name: 'Kuan Dao', section: 'weapons', unit: 'piece', tag: `${P}-18-044`, price_text: '$80',
      first_inventory: '2018-03-28', result: 'found' }),
    r({ row_kind: 'pending_disposal', type_name: 'Broadsword (Dao)', section: 'weapons', unit: 'piece', tag: `${P}-18-009`,
      price_text: '$70', first_inventory: '2018-03-28', result: 'here', notes: 'kept apart' }),
    r({ row_kind: 'pending_disposal', type_name: 'Broadsword (Dao)', section: 'weapons', unit: 'piece', tag: `${P}-18-010`,
      price_text: '$70', first_inventory: '2018-03-28', result: 'gone' }),
    r({ row_kind: 'disposed', type_name: 'Spear (Qiang)', section: 'weapons', unit: 'piece', tag: `${P}-18-044`,
      first_inventory: '2018-03-28', disposal_date: '2024-07-02', disposal_reason: 'Spearhead loose' }),
    r({ row_kind: 'disposed', type_name: 'Broadsword (Dao)', section: 'weapons', unit: 'piece', tag: `${P}-18-013`,
      price_text: '$70', first_inventory: '2018-03-28', disposal_date: '2024-07-02', disposal_reason: 'Chipped blade' }),
    r({ row_kind: 'reserved', tag: `${P}-18-043` }),
    r({ row_kind: 'found_not_listed', type_name: 'sword (jian)', count: '2', condition: 'damaged', notes: 'no number' }),
    r({ row_kind: 'found_not_listed' }),
    r({ row_kind: 'listed', type_name: 'Sword (Jian)', section: 'weapons', unit: 'piece', tag: `${P}-18-022`, price_text: '$70',
      first_inventory: '2018-03-28', result: '' })
  ];
}

function ready() {
  const env = loadGas();
  env.g.setup();
  return env;
}

// Like File > Import with "Convert text..." unticked (plain text), unless asText is false.
function putSeed(env, rows, asText = true) {
  const sheet = env.ss.getSheetByName('Seed') || env.ss.insertSheet('Seed');
  const all = [COLS].concat(rows);
  const range = sheet.getRange(1, 1, all.length, COLS.length);
  if (asText) range.setNumberFormat('@');
  range.setValues(all);
  return sheet;
}

function setCell(env, row, col, value) {
  const c = env.ss.getSheetByName('Seed').getRange(row, COLS.indexOf(col) + 1);
  c.setNumberFormat('@');
  c.setValue(value);
}

function rowsAsObjects(sheet) {
  const [header, ...rows] = sheet.rows();
  return rows.map((x) => Object.fromEntries(header.map((h, i) => [h, x[i]])));
}

function issues(env) {
  return rowsAsObjects(env.ss.getSheetByName('Seed issues'));
}

function fixErrors(env) {
  // 18-044: the Kuan Dao is right; delete the disposed spear row (row 9). Fill in the blank result (row 14).
  env.ss.getSheetByName('Seed').getRange(9, 1, 1, COLS.length).clearContent();
  setCell(env, 14, 'result', 'found');
}

const last = (env) => env.ui.alerts[env.ui.alerts.length - 1];

test('checkSeed lists errors and warnings in the Seed issues tab', () => {
  const env = ready();
  putSeed(env, fixture());
  const out = plain(env.g.checkSeed());
  assert.equal(out.ok, false);
  const list = issues(env);
  assert.deepEqual(env.ss.getSheetByName('Seed issues').rows()[0], ['Severity', 'Row', 'Tag', 'Problem', 'How to fix']);
  const errors = list.filter((i) => i.Severity === 'Error');
  assert.equal(errors.length, 3, JSON.stringify(errors));
  const dup = errors.filter((i) => i.Tag === '18-044');
  assert.deepEqual(dup.map((i) => i.Row).sort(), ['6', '9']);
  assert.ok(dup.every((i) => i['How to fix'] === 'Decide which is right and change or delete the other row.'));
  assert.ok(dup.some((i) => i.Problem.includes('row 9 (disposed Spear (Qiang))')), dup[0].Problem);
  const blank = errors.find((i) => i.Row === '14');
  assert.equal(blank.Problem, 'Not filled in.');
  assert.equal(blank.Tag, '18-022');
  assert.deepEqual(list.slice(0, 3).map((i) => i.Severity), ['Error', 'Error', 'Error'], 'errors first');

  const warnings = list.filter((i) => i.Severity === 'Warning');
  assert.ok(warnings.some((w) => w.Problem.startsWith('1 item is marked missing: 18-021')), 'missing summary');
  const gone = warnings.find((w) => w.Tag === '18-010');
  assert.equal(gone.Problem, 'Thrown away before approval: they stay on the list as missing until the disposal is approved.');
  const found = warnings.find((w) => w.Row === '12');
  assert.match(found.Problem, /Becomes 2 NEW items of sword \(jian\)/);
  assert.match(found['How to fix'], /within 7 days/);
  assert.ok(warnings.some((w) => w.Row === '5' && w.Problem.includes('Changquan Costume has no first inventory date')));
  assert.equal(warnings.length, 4);
  assert.equal(out.errors, 3);
  assert.equal(out.warnings, 4);
  assert.match(last(env)[1], /^3 errors, 4 warnings\./);
  assert.equal(list.some((i) => i.Row === '13'), false, 'blank found_not_listed row is skipped');
});

test('loadSeed refuses while errors are left and writes nothing', () => {
  const env = ready();
  putSeed(env, fixture());
  const out = plain(env.g.loadSeed());
  assert.equal(out.ok, false);
  assert.equal(out.errors, 3);
  assert.match(last(env)[1], /^Nothing loaded\. 3 errors/);
  for (const tab of ['Items', 'Types', 'Disposals', 'Log']) {
    assert.equal(env.ss.getSheetByName(tab).getLastRow(), 1, tab + ' stays empty');
  }
  assert.equal(JSON.parse(env.ss.getSheetByName('Settings').rows()[4][1]).length, 0);
  assert.equal(issues(env).filter((i) => i.Severity === 'Error').length, 3, 'issues written');
  assert.equal(env.lock.held, false);
});

test('after fixing, loadSeed loads types, items, disposals and reserved numbers once', () => {
  const env = ready();
  putSeed(env, fixture());
  fixErrors(env);
  assert.equal(plain(env.g.checkSeed()).errors, 0);
  const out = plain(env.g.loadSeed());
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(last(env)[1].split('\n')[0],
    'Loaded 5 types, 8 items (2 missing), 2 pending disposal, 1 past disposal, 2 new items to tag.');
  assert.deepEqual(out.counts, { types: 5, items: 8, missing: 2, pending: 2, past_disposals: 1, new_items: 2, reserved: 1 });

  const types = rowsAsObjects(env.ss.getSheetByName('Types'));
  assert.deepEqual(types.map((t) => [t.name, t.section, t.unit, t.order]), [
    ['Sword (Jian)', 'weapons', 'piece', '1'],
    ['Double Sword', 'weapons', 'pair', '2'],
    ['Changquan Costume', 'costumes', 'set', '3'],
    ['Kuan Dao', 'weapons', 'piece', '4'],
    ['Broadsword (Dao)', 'weapons', 'piece', '5']
  ]);
  const sword = types[0];
  assert.match(sword.type_id, /^[0-9a-f-]{36}$/);
  assert.equal(sword.first_inventory, '2018-03-28', 'date kept as text');
  assert.equal(sword.loanability, 'No');
  assert.equal(sword.storage, STORE);
  assert.equal(sword.purpose, 'Training');
  const typeName = Object.fromEntries(types.map((t) => [t.type_id, t.name]));

  const items = rowsAsObjects(env.ss.getSheetByName('Items'));
  const byTag = Object.fromEntries(items.map((i) => [i.tag, i]));
  assert.equal(items.length, 11);
  assert.deepEqual([byTag[`${P}-18-020`].location, byTag[`${P}-18-020`].condition, byTag[`${P}-18-020`].price_text], ['store', 'ok', '$70']);
  assert.equal(byTag[`${P}-18-021`].location, 'missing');
  assert.equal(byTag[`${P}-19-001`].condition, 'damaged');
  assert.equal(typeName[byTag[`${P}-19-001`].type_id], 'Double Sword');
  assert.equal(byTag[`${P}-19-010`].parts_missing, 'belt');
  assert.equal(typeName[byTag[`${P}-18-044`].type_id], 'Kuan Dao');
  assert.deepEqual([byTag[`${P}-18-009`].location, byTag[`${P}-18-009`].condition, byTag[`${P}-18-009`].notes],
    ['store', 'for_disposal', 'kept apart']);
  assert.deepEqual([byTag[`${P}-18-010`].location, byTag[`${P}-18-010`].condition], ['missing', 'for_disposal']);
  assert.equal(byTag[`${P}-18-013`].location, 'disposed');
  const today = env.g.Domain.sgDate(new Date().toISOString());
  for (const id of ['NEW-01', 'NEW-02']) {
    const n = byTag[id];
    assert.ok(n, id);
    assert.equal(typeName[n.type_id], 'Sword (Jian)', 'existing name matched without case');
    assert.equal(n.condition, 'damaged');
    assert.equal(n.location, 'store');
    assert.equal(n.notes, 'Found on tagging day: no number');
    assert.equal(n.received_date, today);
  }

  const disposals = rowsAsObjects(env.ss.getSheetByName('Disposals'));
  assert.equal(disposals.length, 3);
  const d9 = disposals.find((d) => d.tag === `${P}-18-009`);
  assert.equal(d9.reason, 'Listed on the 2026 SMUSA disposal form (unsigned copy)');
  assert.match(d9.form_filled_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual([d9.manager_signed_at, d9.sent_at, d9.approved_at, d9.approval_ref, d9.disposed_at], ['', '', '', '', '']);
  const d13 = disposals.find((d) => d.tag === `${P}-18-013`);
  assert.deepEqual([d13.form_filled_at, d13.manager_signed_at, d13.sent_at, d13.approved_at, d13.disposed_at],
    ['2024-07-02', '2024-07-02', '2024-07-02', '2024-07-02', '2024-07-02']);
  assert.equal(d13.reason, 'Chipped blade');
  assert.equal(d13.approval_ref, 'Disposal tab of the 2026 asset workbook (approved before this app)');

  const snap = env.g.readSnapshot();
  assert.deepEqual(plain(snap.settings.reserved_tags), [`${P}-18-043`]);
  assert.equal(env.g.Domain.isTagTaken(snap, '18-043'), true, 'reserved number cannot be issued');
  assert.equal(env.g.Domain.nextFreeTag(snap, '18'), `${P}-18-045`);
  const layout = env.g.Domain.buildDisposalLayout(snap);
  assert.ok(layout.rows.some((row) => row.includes(`${P}-18-013`)), 'past disposal on the Disposal export');
  const st = env.g.Domain.disposalReadiness(snap, `${P}-18-009`);
  assert.deepEqual(plain(st.steps.map((s) => s.done)), [true, true, false, false, false]);

  const log = rowsAsObjects(env.ss.getSheetByName('Log'));
  assert.equal(log.length, 1);
  assert.equal(log[0].op, 'seed.load');
  assert.deepEqual(JSON.parse(log[0].data_json), out.counts);
  assert.equal(log[0].data_json.includes('no number') || log[0].data_json.includes('kept apart'), false, 'no notes in the Log');
  assert.equal(env.lock.held, false);

  // Second load is refused and changes nothing.
  const itemsBefore = env.ss.getSheetByName('Items').rows();
  const again = plain(env.g.loadSeed());
  assert.equal(again.ok, false);
  assert.match(last(env)[1], /^Nothing loaded/);
  assert.ok(issues(env).some((i) => i.Problem === 'Already loaded: the Items tab is not empty.'));
  assert.deepEqual(env.ss.getSheetByName('Items').rows(), itemsBefore);
  assert.equal(rowsAsObjects(env.ss.getSheetByName('Log')).length, 1);
});

test('reserved numbers merge with ones already in Settings', () => {
  const env = ready();
  env.ss.getSheetByName('Settings').getRange(5, 2).setValue(JSON.stringify([`${P}-17-001`]));
  putSeed(env, fixture());
  fixErrors(env);
  assert.equal(plain(env.g.loadSeed()).ok, true);
  assert.deepEqual(plain(env.g.readSnapshot().settings.reserved_tags), [`${P}-17-001`, `${P}-18-043`]);
});

test('a reserved row already in Settings is not an error and is kept once', () => {
  const env = ready();
  env.ss.getSheetByName('Settings').getRange(5, 2).setValue(JSON.stringify([`${P}-18-043`]));
  putSeed(env, fixture());
  fixErrors(env);
  assert.equal(plain(env.g.checkSeed()).errors, 0);
  assert.equal(plain(env.g.loadSeed()).ok, true);
  assert.deepEqual(plain(env.g.readSnapshot().settings.reserved_tags), [`${P}-18-043`]);
});

test('a found_not_listed row with a new name makes a weapons/piece type at the end', () => {
  const env = ready();
  const rows = fixture();
  rows.push(r({ row_kind: 'found_not_listed', type_name: 'Fan (Shan)', count: '1', notes: '' }));
  putSeed(env, rows);
  fixErrors(env);
  env.g.checkSeed();
  const w = issues(env).find((i) => i.Row === '15' && i.Problem.startsWith('Becomes'));
  assert.equal(w.Severity, 'Warning');
  assert.match(w.Problem, /Becomes 1 NEW item of a new type "Fan \(Shan\)"/);
  assert.equal(plain(env.g.loadSeed()).ok, true);
  const types = rowsAsObjects(env.ss.getSheetByName('Types'));
  const fan = types[types.length - 1];
  assert.deepEqual([fan.name, fan.section, fan.unit, fan.order], ['Fan (Shan)', 'weapons', 'piece', '6']);
  const item = rowsAsObjects(env.ss.getSheetByName('Items')).find((i) => i.tag === 'NEW-03');
  assert.equal(item.type_id, fan.type_id);
  assert.equal(item.notes, 'Found on tagging day');
  assert.equal(item.condition, 'ok');
});

test('checkSeed flags bad values, converted dates and a missing tab', () => {
  const env = ready();
  plain(env.g.checkSeed());
  assert.match(issues(env)[0].Problem, /no "Seed" tab/);

  putSeed(env, [
    r({ row_kind: 'listd', type_name: 'X', tag: `${P}-18-001`, result: 'found' }),
    r({ row_kind: 'listed', type_name: 'Sword', tag: '18-05O', result: 'found' }),
    r({ row_kind: 'listed', type_name: 'Sword', tag: 'NEW-01', result: 'found' }),
    r({ row_kind: 'listed', type_name: 'Sword', tag: `${P}-18-002`, result: 'lost', condition: 'broken' }),
    r({ row_kind: 'pending_disposal', type_name: 'Dao', tag: `${P}-18-003`, result: 'found' }),
    r({ row_kind: 'found_not_listed', type_name: '', count: '2' }),
    r({ row_kind: 'found_not_listed', type_name: 'Fan', section: 'props', unit: 'box', count: 'two' }),
    r({ row_kind: 'reserved', tag: '' }),
    r({ row_kind: 'disposed', type_name: 'Spear', tag: `${P}-18-004`, disposal_date: '' })
  ]);
  const out = plain(env.g.checkSeed());
  const e = issues(env).filter((i) => i.Severity === 'Error');
  const at = (row) => e.filter((i) => i.Row === String(row)).map((i) => i.Problem);
  assert.match(at(2)[0], /Unknown row_kind "listd"/);
  assert.match(at(3)[0], /not valid/);
  assert.match(at(4)[0], /not valid/);
  assert.equal(at(5).length, 2, 'bad result and bad condition');
  assert.match(at(6)[0], /not here or gone/);
  assert.deepEqual(at(7), ['Type name is missing.']);
  assert.equal(at(8).length, 3, 'count, section, unit');
  assert.deepEqual(at(9), ['The number (tag) is missing.']);
  assert.deepEqual(at(10), ['Disposal date is missing.']);
  assert.equal(out.errors, e.length);

  // An import with "Convert text..." ticked turns dates into the sheet's own format.
  const env2 = ready();
  const rows = fixture();
  putSeed(env2, rows, false);
  plain(env2.g.checkSeed());
  const dateErrors = issues(env2).filter((i) => i.Severity === 'Error' && /not YYYY-MM-DD/.test(i.Problem));
  assert.ok(dateErrors.length > 0);
  assert.match(dateErrors[0].Problem, /28\/3\/2018/);
  assert.match(dateErrors[0]['How to fix'], /Convert text to numbers, dates, and formulas/);
});

test('loadSeed answers busy when the lock is taken', () => {
  const env = ready();
  putSeed(env, fixture());
  env.lock.canLock = false;
  assert.equal(plain(env.g.loadSeed()).code, 'busy');
  assert.equal(env.ss.getSheetByName('Items').getLastRow(), 1);
});

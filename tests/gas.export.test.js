import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGas, post, plain } from './gas-fakes.js';

const P = 'SSU-WUSH';
const TABS = ['Assets', 'Safety', 'Disposal', 'Loanables', 'Changes'];

function ready() {
  const env = loadGas();
  env.g.setup();
  env.key = env.props.API_KEY;
  return env;
}

let seq = 0;
function op(name, data) {
  seq += 1;
  return { op_id: 'exp-op-' + seq, at: '2026-11-28T02:00:00Z', by: 'tester', op: name, data };
}

function sync(env, ops) {
  const r = post(env, { key: env.key, action: 'sync', client: 'test', ops });
  assert.ok(r.results.every((x) => x.ok), JSON.stringify(r.results));
  return r;
}

// Two swords (merged block), one costume (COSTUMES row), a finished stock check ticking 18-050.
function seed(env) {
  sync(env, [
    op('type.upsert', { type: { type_id: 'sword', name: 'Straight Sword', section: 'weapons', loanability: 'Loanable', order: '1', price_text: '$80', first_inventory: '2024-01-15' } }),
    op('type.upsert', { type: { type_id: 'top', name: 'Silk Top', section: 'costumes', unit: 'piece', order: '2', price_text: '007' } }),
    op('item.create', { item: { tag: '18-050', type_id: 'sword' } }),
    op('item.create', { item: { tag: '18-051', type_id: 'sword' } }),
    op('item.create', { item: { tag: '18-060', type_id: 'top' } }),
    op('stock.start', { check: { check_id: 'c1', started_at: '2026-11-20T01:00:00Z', by: 'tester' } }),
    op('stock.mark', { check_id: 'c1', tag: `${P}-18-050`, kind: 'listed' }),
    op('stock.finish', { check_id: 'c1', finished_at: '2026-11-20T17:30:00Z' }) // 21/11 in Singapore
  ]);
}

function doExport(env, by = 'tester') {
  return post(env, { key: env.key, action: 'export', by });
}

function exportRows(env) {
  const [header, ...rows] = env.ss.getSheetByName('Exports').rows();
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

test('export builds the five tabs from the Domain layouts and records the export', () => {
  const env = ready();
  seed(env);
  const r = doExport(env);
  assert.equal(r.ok, true, r.reason);
  assert.match(r.server_time, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(r.changes, { added: [], removed: [], changed: [] });

  assert.equal(env.created.length, 1);
  const file = env.created[0];
  assert.match(file.getName(), /^SMU Wushu Assets export \d{4}-\d{2}-\d{2} \d{4}$/);
  assert.equal(r.file_url, file.getUrl());
  assert.deepEqual(file.getSheets().map((s) => s.getName()), TABS, 'tab order, default sheet removed');
  const driveFile = env.drive.files.find((f) => f.id === file.getId());
  assert.equal(driveFile.folder.id, env.props.EXPORT_FOLDER_ID, 'moved into the exports folder');

  // Assets = Domain.buildAssetsLayout with the latest finished check's Singapore date.
  const snap = env.g.readSnapshot();
  const layout = plain(env.g.Domain.buildAssetsLayout(snap, { checkDate: '2026-11-21' }));
  assert.equal(layout.header[0], 'Checked 21/11/2026');
  const assets = file.getSheetByName('Assets');
  const values = assets.getRange(1, 1, layout.rows.length + 1, 11).getValues();
  assert.deepEqual(values, [layout.header].concat(layout.rows));
  assert.equal(values[1][0], true, '18-050 ticked, a real boolean');
  assert.equal(values[2][0], false);
  assert.equal(values[1][6], `${P}-18-050`);
  assert.equal(values[1][3], 2, 'quantity of the sword block');
  assert.equal(values[4][8], '007', 'price kept as text');

  // Merges at sheet row = layout index + 2, column = col + 1.
  const expected = layout.merges.map((m) => ({ r: m.row + 2, c: m.col + 1, nr: m.rows, nc: m.cols }));
  assert.deepEqual(plain(assets.merges), expected);
  assert.ok(assets.merges.some((m) => m.r === 2 && m.c === 2 && m.nr === 2), 'sword block B2:B3 merged');
  const costumesRow = layout.sectionRowIndexes[0] + 2;
  assert.equal(values[costumesRow - 1][0], 'COSTUMES');
  assert.ok(assets.merges.some((m) => m.r === costumesRow && m.c === 1 && m.nc === 11), 'COSTUMES across A:K');
  assert.equal(assets.bold[`${costumesRow - 1},0`], 'bold');
  assert.equal(assets.bold['0,0'], 'bold');
  assert.ok(assets.styles.some((s) => s.kind === 'background' && s.r === 1), 'header fill');
  assert.ok(assets.styles.some((s) => s.kind === 'border' && s.nr === layout.rows.length + 1 && s.nc === 11));
  assert.ok(assets.checkboxes['1,0'] && assets.checkboxes['2,0'] && assets.checkboxes[`${costumesRow},0`]);
  assert.equal(assets.checkboxes[`${costumesRow - 1},0`], undefined, 'no checkbox on the COSTUMES row');
  assert.ok(assets.columnWidths[3] > assets.columnWidths[1] && assets.columnWidths[5] > assets.columnWidths[1]);

  assert.deepEqual(file.getSheetByName('Safety').rows(), [['Item', 'Quantity', 'Contents/Remarks', 'Date of First Inventory',
    'Asset Identification No.', 'Vendor/Brand/Product Model No.', 'Approximate Price', 'Storage Location', 'Purpose']]);
  assert.deepEqual(file.getSheetByName('Disposal').rows(), [plain(env.g.Domain.buildDisposalLayout(snap).header)]);
  assert.deepEqual(file.getSheetByName('Loanables').rows(), [['Item', 'Quantity', 'Contents/Remarks',
    'Date of First Inventory', 'Asset Identification No.', 'Storage Location']]);
  assert.deepEqual(file.getSheetByName('Changes').rows(), [
    ['First export, nothing to compare', '', '', '', ''],
    ['Change', 'Tag', 'Field', 'Was', 'Now']
  ]);

  // Exports row holds only a pointer to the records file.
  const rows = exportRows(env);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].by, 'tester');
  assert.equal(rows[0].file_url, file.getUrl());
  const meta = JSON.parse(rows[0].snapshot_json);
  assert.deepEqual(Object.keys(meta), ['records_file_id']);
  const recFile = env.drive.files.find((f) => f.id === meta.records_file_id);
  assert.equal(recFile.name, `records-${rows[0].export_id}.json`);
  assert.equal(recFile.folder.id, env.props.EXPORT_FOLDER_ID);
  assert.deepEqual(JSON.parse(recFile.getBlob().getDataAsString()), plain(env.g.Domain.exportRecords(snap)));
  assert.equal(env.lock.held, false);
});

test('a second export reports changes since the first, in the Changes tab and the response', () => {
  const env = ready();
  seed(env);
  const first = doExport(env);
  assert.equal(first.ok, true);
  sync(env, [
    op('item.update', { tag: `${P}-18-051`, changes: { condition: 'damaged' } }),
    op('item.create', { item: { tag: '18-052', type_id: 'sword' } })
  ]);
  const r = doExport(env);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.changes.changed, [{ tag: `${P}-18-051`, field: 'condition', from: 'ok', to: 'damaged' }]);
  assert.deepEqual(r.changes.added.map((x) => x.tag), [`${P}-18-052`]);
  assert.deepEqual(r.changes.removed, []);

  const firstAt = exportRows(env)[0].at;
  const ch = env.created[1].getSheetByName('Changes').rows();
  const when = env.g.Domain.formatDMY(firstAt) + ' ' + env.g.sgStamp_(firstAt).slice(11);
  assert.match(when, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  assert.equal(ch[0][0], 'Compared with the export of ' + when);
  assert.deepEqual(ch.slice(1), [
    ['Change', 'Tag', 'Field', 'Was', 'Now'],
    ['Added', `${P}-18-052`, '', '', 'Straight Sword'],
    ['Changed', `${P}-18-051`, 'condition', 'ok', 'damaged']
  ]);
  assert.equal(exportRows(env).length, 2);
});

test('the Safety tab copies SafetyStatic as shown', () => {
  const env = ready();
  const src = env.ss.getSheetByName('SafetyStatic');
  src.getRange(1, 1, 2, 3).setValues([['Item', 'Quantity', 'Purpose'], ['First aid kit', '2', 'Training']]);
  assert.equal(doExport(env).ok, true);
  assert.deepEqual(env.created[0].getSheetByName('Safety').rows(), [['Item', 'Quantity', 'Purpose'], ['First aid kit', '2', 'Training']]);
});

test('export is busy when the lock is taken, and creates nothing', () => {
  const env = ready();
  env.lock.canLock = false;
  const r = doExport(env);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'busy');
  assert.equal(env.created.length, 0);
  assert.equal(exportRows(env).length, 0);
});

test('exportNow from the menu shows the link', () => {
  const env = ready();
  const r = env.g.exportNow();
  assert.equal(r.ok, true);
  const last = env.ui.alerts[env.ui.alerts.length - 1];
  assert.ok(last[1].includes(r.file_url));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGas, post, plain } from './gas-fakes.js';

const P = 'SSU-WUSH';

function ready() {
  const env = loadGas();
  env.g.setup();
  env.key = env.props.API_KEY;
  return env;
}

let seq = 0;
function op(name, data, extra = {}) {
  seq += 1;
  return Object.assign({ op_id: 'gas-op-' + seq, at: '2026-11-28T02:00:00Z', by: 'tester', op: name, data }, extra);
}

function baseOps() {
  return [
    op('type.upsert', { type: { type_id: 'sword', name: 'Straight Sword (Jian)', section: 'weapons', order: '1' } }),
    op('item.create', { item: { tag: '18-050', type_id: 'sword', received_date: '2026-11-25', price_text: '007' } }),
    op('borrower.create', { borrower: { borrower_id: 'b1', name: 'Borrower One', contact: '@b1', consent_at: '2026-11-28T02:00:00Z' } }),
    op('loan.out', { loan: { loan_id: 'l1', tag: `${P}-18-050`, borrower_id: 'b1', purpose: 'Training', out_at: '2026-11-28T02:00:00Z', due_date: '2026-12-05' } })
  ];
}

function sync(env, ops) {
  return post(env, { key: env.key, action: 'sync', client: 'test', ops });
}

function writeCounts(env) {
  const o = {};
  for (const s of env.ss.getSheets()) o[s.getName()] = s.writes;
  return o;
}

function rowsAsObjects(sheet) {
  const [header, ...rows] = sheet.rows();
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

test('doGet says the backend is running, with no data', () => {
  const env = ready();
  const out = env.g.doGet();
  assert.equal(out.text, 'SMU Wushu Assets backend is running.');
});

test('bad JSON, non-object bodies and unknown actions are bad_request', () => {
  const env = ready();
  assert.equal(post(env, '{not json').code, 'bad_request');
  assert.equal(post(env, 'null').code, 'bad_request');
  assert.equal(post(env, '[1,2]').code, 'bad_request');
  assert.equal(JSON.parse(env.g.doPost({}).text).code, 'bad_request', 'no postData');
  assert.equal(post(env, { key: env.key, action: 'explode' }).code, 'bad_request');
  assert.equal(post(env, { key: env.key, action: 'sync', ops: 'nope' }).code, 'bad_request');
});

test('wrong, missing or unset key is bad_key', () => {
  const env = ready();
  assert.equal(post(env, { key: 'wrong', action: 'ping' }).code, 'bad_key');
  assert.equal(post(env, { action: 'ping' }).code, 'bad_key');
  const fresh = loadGas(); // setup never ran: no key stored
  assert.equal(post(fresh, { action: 'ping' }).code, 'bad_key');
  assert.equal(post(fresh, { key: null, action: 'ping' }).code, 'bad_key');
});

test('ping answers ok with server_time', () => {
  const env = ready();
  const r = post(env, { key: env.key, action: 'ping' });
  assert.equal(r.ok, true);
  assert.match(r.server_time, /^\d{4}-\d{2}-\d{2}T/);
});

test('pull returns every table and parsed settings', () => {
  const env = ready();
  env.ss.getSheetByName('Settings').getRange(5, 2).setValue('["SSU-WUSH-18-999"]');
  const r = post(env, { key: env.key, action: 'pull' });
  assert.equal(r.ok, true);
  for (const t of ['types', 'items', 'loans', 'borrowers', 'stockChecks', 'stockScans', 'disposals', 'photos', 'exports']) {
    assert.deepEqual(r.snapshot[t], [], t);
  }
  assert.deepEqual(r.snapshot.settings, {
    tag_prefix: 'SSU-WUSH', tag_deadline_days: 7, retention_months: 6,
    reserved_tags: ['SSU-WUSH-18-999'], email_to: 'owner@example.com'
  });
  env.ss.getSheetByName('Settings').getRange(5, 2).setValue('not json');
  assert.deepEqual(post(env, { key: env.key, action: 'pull' }).snapshot.settings.reserved_tags, []);
});

test('sync applies ops and stores them as text, dates unchanged', () => {
  const env = ready();
  const ops = baseOps();
  const r = sync(env, ops);
  assert.equal(r.ok, true);
  assert.deepEqual(r.results.map((x) => [x.op_id, x.ok, x.duplicate]), ops.map((o) => [o.op_id, true, false]));

  const items = rowsAsObjects(env.ss.getSheetByName('Items'));
  assert.equal(items.length, 1);
  assert.equal(items[0].tag, `${P}-18-050`);
  assert.equal(items[0].received_date, '2026-11-25');
  assert.equal(items[0].price_text, '007', 'leading zeros kept');
  assert.match(items[0].created_at, /^\d{4}-\d{2}-\d{2}T/);
  const loans = rowsAsObjects(env.ss.getSheetByName('Loans'));
  assert.equal(loans.length, 1);
  assert.equal(loans[0].due_date, '2026-12-05');
  assert.equal(loans[0].out_at, '2026-11-28T02:00:00Z');
  assert.equal(rowsAsObjects(env.ss.getSheetByName('Types'))[0].order, '1');
  assert.equal(rowsAsObjects(env.ss.getSheetByName('Borrowers'))[0].borrower_id, 'b1');

  const log = rowsAsObjects(env.ss.getSheetByName('Log'));
  assert.deepEqual(log.map((l) => l.op_id), ops.map((o) => o.op_id));
  assert.equal(log[1].tag, '18-050', 'tag as sent in data.item.tag');
  assert.equal(log[3].tag, `${P}-18-050`);
  assert.deepEqual(JSON.parse(log[0].result), { ok: true, reason: '', warning: '' });

  // The response snapshot is what a fresh pull reads back.
  const pulled = post(env, { key: env.key, action: 'pull' }).snapshot;
  assert.deepEqual(pulled.items, plain(r.snapshot.items));
  assert.deepEqual(pulled.loans, plain(r.snapshot.loans));
  assert.equal(env.lock.held, false, 'lock released');
  assert.deepEqual(env.lock.tries, [20000]);
});

test('re-sending the same ops returns duplicate:true and changes nothing', () => {
  const env = ready();
  const ops = baseOps();
  sync(env, ops);
  const before = writeCounts(env);
  const logRows = env.ss.getSheetByName('Log').getLastRow();
  const r = sync(env, ops);
  assert.equal(r.ok, true);
  assert.ok(r.results.every((x) => x.duplicate === true && x.ok === true));
  assert.deepEqual(writeCounts(env), before, 'no tab written');
  assert.equal(env.ss.getSheetByName('Log').getLastRow(), logRows);
  assert.equal(r.snapshot.items.length, 1);
});

test('the same op_id twice in one batch is a duplicate; a rejected op stays rejected on resend', () => {
  const env = ready();
  const [t, i] = baseOps();
  const bad = op('item.create', { item: { tag: '18-051', type_id: 'nope' } });
  const r = sync(env, [t, i, i, bad]);
  assert.deepEqual(r.results.map((x) => [x.ok, x.duplicate]), [[true, false], [true, false], [true, true], [false, false]]);
  assert.equal(env.ss.getSheetByName('Log').getLastRow(), 1 + 3);
  const again = sync(env, [bad]);
  assert.deepEqual(plain(again.results[0]), { op_id: bad.op_id, ok: false, reason: 'Pick a type first.', warning: '', duplicate: true });
});

test('an invalid op is rejected with a reason and the next op still applies', () => {
  const env = ready();
  const [t, i] = baseOps();
  const bad = op('item.create', { item: { tag: '18-050', type_id: 'sword' } }); // tag already taken by i
  const next = op('item.create', { item: { tag: '18-051', type_id: 'sword' } });
  const r = sync(env, [t, i, bad, next]);
  assert.equal(r.results[2].ok, false);
  assert.match(r.results[2].reason, /already taken/);
  assert.equal(r.results[3].ok, true);
  assert.deepEqual(rowsAsObjects(env.ss.getSheetByName('Items')).map((x) => x.tag), [`${P}-18-050`, `${P}-18-051`]);
  const log = rowsAsObjects(env.ss.getSheetByName('Log'));
  assert.equal(JSON.parse(log[2].result).ok, false, 'rejected op is logged');
});

test('loan.out on an item already on loan is accepted with a warning', () => {
  const env = ready();
  const ops = baseOps();
  sync(env, ops);
  const second = op('loan.out', { loan: { loan_id: 'l2', tag: `${P}-18-050`, borrower_id: 'b1', due_date: '2026-12-06' } });
  const r = sync(env, [second]);
  assert.equal(r.results[0].ok, true);
  assert.match(r.results[0].warning, /Already on loan/);
});

test('untouched tabs are not rewritten', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  const before = writeCounts(env);
  sync(env, [op('item.update', { tag: `${P}-18-050`, changes: { notes: 'chipped' } })]);
  const after = writeCounts(env);
  for (const name of Object.keys(before)) {
    if (name === 'Items' || name === 'Log') assert.ok(after[name] > before[name], name + ' written');
    else assert.equal(after[name], before[name], name + ' untouched');
  }
});

test('emptying a table clears its rows; tables grow past the sheet size', () => {
  const env = ready();
  const items = env.ss.getSheetByName('Items');
  items.maxRows = 3; // header + 2 rows
  const ops = [baseOps()[0]];
  for (let n = 1; n <= 5; n++) ops.push(op('item.create', { item: { tag: `NEW-${n}`, type_id: 'sword' } }));
  const r = sync(env, ops);
  assert.ok(r.results.every((x) => x.ok));
  assert.equal(rowsAsObjects(items).length, 5);
  // Store with zero rows: writeChangedTables must not create a zero-size range.
  const snap = env.g.readSnapshot();
  env.g.writeChangedTables(snap, Object.assign({}, snap, { items: [] }));
  assert.equal(rowsAsObjects(items).length, 0);
  assert.equal(items.format(1, 0), '@', 'format survives clearing');
});

test('busy when the lock is not free', () => {
  const env = ready();
  env.lock.canLock = false;
  const r = sync(env, baseOps());
  assert.equal(r.ok, false);
  assert.equal(r.code, 'busy');
  assert.equal(env.ss.getSheetByName('Log').getLastRow(), 1);
});

test('server errors come back as JSON with code error, and the lock is released', () => {
  const env = loadGas();
  env.props.API_KEY = 'k';
  const r = post(env, { key: 'k', action: 'sync', ops: [] }); // setup never ran: tabs missing
  assert.equal(r.ok, false);
  assert.equal(r.code, 'error');
  assert.match(r.reason, /^Server error: .*Set up/);
  assert.equal(env.lock.held, false);
});

test('photo.add saves the JPEG to Drive, sets drive_file_id, keeps base64 out of the Log; photo returns it', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x80, 0x7f, 0xff, 0xd9]).toString('base64');
  const p = op('photo.add', {
    photo: { photo_id: 'p1', tag: `${P}-18-050`, kind: 'condition', caption: 'front', taken_at: '2026-11-28T02:00:00Z', by: 'tester' },
    jpeg_base64: jpeg
  });
  const r = sync(env, [p]);
  assert.equal(r.results[0].ok, true, r.results[0].reason);

  assert.equal(env.drive.files.length, 1);
  const file = env.drive.files[0];
  assert.equal(file.folder.id, env.props.PHOTO_FOLDER_ID);
  assert.equal(file.mime, 'image/jpeg');
  assert.equal(file.name, 'p1.jpg');

  const photos = rowsAsObjects(env.ss.getSheetByName('Photos'));
  assert.equal(photos.length, 1);
  assert.equal(photos[0].drive_file_id, file.id);
  assert.equal(r.snapshot.photos[0].drive_file_id, file.id);

  const log = rowsAsObjects(env.ss.getSheetByName('Log'));
  const last = log[log.length - 1];
  assert.equal(last.op, 'photo.add');
  assert.equal(last.tag, `${P}-18-050`);
  assert.equal(last.data_json.includes('jpeg_base64'), false);
  assert.equal(last.data_json.includes(jpeg), false);
  assert.equal(JSON.parse(last.data_json).photo.drive_file_id, file.id);

  const got = post(env, { key: env.key, action: 'photo', photo_id: 'p1' });
  assert.equal(got.ok, true);
  assert.deepEqual(got.photo, { mime: 'image/jpeg', base64: jpeg });

  assert.equal(post(env, { key: env.key, action: 'photo', photo_id: 'nope' }).code, 'bad_request');
  assert.equal(post(env, { key: env.key, action: 'photo' }).code, 'bad_request');

  // Resending the photo op is a duplicate and saves no second file.
  assert.equal(sync(env, [p]).results[0].duplicate, true);
  assert.equal(env.drive.files.length, 1);
});

test('photo.remove deletes the row, bins the Drive file, and is idempotent by op_id', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  const jpeg = Buffer.from([1, 2, 3]).toString('base64');
  sync(env, [op('photo.add', { photo: { photo_id: 'p1', tag: `${P}-18-050`, kind: 'condition' }, jpeg_base64: jpeg })]);
  assert.equal(env.ss.getSheetByName('Photos').getLastRow(), 2);
  const rm = op('photo.remove', { photo_id: 'p1', at: '2026-11-28T03:00:00Z' });
  const r = sync(env, [rm]);
  assert.equal(r.results[0].ok, true, r.results[0].reason);
  assert.equal(r.results[0].warning, '');
  assert.equal(env.ss.getSheetByName('Photos').getLastRow(), 1);
  assert.equal(r.snapshot.photos.length, 0);
  assert.equal(env.drive.files[0].trashed, true);
  assert.equal(sync(env, [rm]).results[0].duplicate, true);
  const again = sync(env, [op('photo.remove', { photo_id: 'p1', at: '2026-11-28T03:00:00Z' })]);
  assert.equal(again.results[0].ok, false);
  assert.match(again.results[0].reason, /No photo with that id/);
});

test('photo.remove still succeeds when the Drive file is already gone', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  const jpeg = Buffer.from([1, 2, 3]).toString('base64');
  sync(env, [op('photo.add', { photo: { photo_id: 'p1', tag: `${P}-18-050`, kind: 'condition' }, jpeg_base64: jpeg })]);
  env.drive.files.length = 0;
  const r = sync(env, [op('photo.remove', { photo_id: 'p1', at: '2026-11-28T03:00:00Z' })]);
  assert.equal(r.results[0].ok, true);
  assert.equal(r.results[0].warning, 'Photo file was already gone.');
  assert.equal(r.snapshot.photos.length, 0);
});

test('photo.move changes only the Photos tag; Drive, StockScans and Items stay byte-identical', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  sync(env, [
    op('item.create', { item: { tag: '18-051', type_id: 'sword' } }),
    op('stock.start', { check: { check_id: 'c1', started_at: '2026-11-28T02:00:00Z', by: 'tester' } }),
    op('stock.mark', { check_id: 'c1', tag: `${P}-18-050`, kind: 'listed', note: '' }),
    op('stock.mark', { check_id: 'c1', tag: `${P}-18-051`, kind: 'listed', note: '' }),
    op('stock.finish', { check_id: 'c1', finished_at: '2026-11-28T03:00:00Z' })
  ]).results.forEach((x) => assert.equal(x.ok, true, x.reason));
  const jpeg = Buffer.from([1, 2, 3]).toString('base64');
  const add = sync(env, [op('photo.add', { photo: { photo_id: 'p1', tag: `${P}-18-050`, kind: 'condition', caption: 'front' }, jpeg_base64: jpeg })]);
  assert.equal(add.results[0].ok, true, add.results[0].reason);
  const fileId = env.drive.files[0].id;
  const before = plain(env.g.readSnapshot());
  const rowsBefore = { scans: env.ss.getSheetByName('StockScans').rows(), items: env.ss.getSheetByName('Items').rows() };
  assert.equal(before.stockScans.length, 2);

  const mv = op('photo.move', { photo_id: 'p1', to_tag: `${P}-18-051`, at: '2026-11-28T04:00:00Z' });
  const r = sync(env, [mv]);
  assert.equal(r.results[0].ok, true, r.results[0].reason);
  const photos = rowsAsObjects(env.ss.getSheetByName('Photos'));
  assert.equal(photos.length, 1);
  assert.equal(photos[0].tag, `${P}-18-051`);
  assert.equal(photos[0].drive_file_id, fileId);

  const after = plain(env.g.readSnapshot());
  assert.deepEqual(after.photos, [Object.assign({}, before.photos[0], { tag: `${P}-18-051` })]);
  for (const t of Object.keys(before)) {
    if (t !== 'photos') assert.deepEqual(after[t], before[t], t + ' unchanged');
  }
  assert.deepEqual(env.ss.getSheetByName('StockScans').rows(), rowsBefore.scans);
  assert.deepEqual(env.ss.getSheetByName('Items').rows(), rowsBefore.items);
  assert.equal(env.drive.files.length, 1, 'no new Drive file');
  assert.ok(!env.drive.files[0].trashed, 'Drive file stays');

  const again = sync(env, [mv]);
  assert.equal(again.results[0].duplicate, true);
  assert.equal(again.results[0].ok, true);
  assert.deepEqual(plain(env.g.readSnapshot()), after);
});

test('stock.correct on a finished check moves the tick; StockChecks and Items stay; resend is a duplicate', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  sync(env, [
    op('item.create', { item: { tag: '18-051', type_id: 'sword' } }),
    op('stock.start', { check: { check_id: 'c1', started_at: '2026-12-01T01:00:00Z', by: 'tester' } }),
    op('stock.mark', { check_id: 'c1', tag: `${P}-18-050`, kind: 'listed', note: '' }),
    op('stock.finish', { check_id: 'c1', finished_at: '2026-12-01T03:00:00Z' })
  ]).results.forEach((x) => assert.equal(x.ok, true, x.reason));
  const before = plain(env.g.readSnapshot());
  const rowsBefore = { checks: env.ss.getSheetByName('StockChecks').rows(), items: env.ss.getSheetByName('Items').rows() };

  const fix = op('stock.correct', { check_id: 'c1', from_tag: `${P}-18-050`, to_tag: `${P}-18-051`, at: '2026-12-02T03:00:00Z', reason: 'wrong type' });
  const r = sync(env, [fix]);
  assert.equal(r.results[0].ok, true, r.results[0].reason);
  const scans = rowsAsObjects(env.ss.getSheetByName('StockScans'));
  assert.equal(scans.length, 1);
  assert.equal(scans[0].tag, `${P}-18-051`);
  assert.equal(scans[0].note, 'Corrected 02 Dec 2026: was 18-050 (wrong type)');
  assert.equal(scans[0].at, before.stockScans[0].at);
  assert.deepEqual(env.ss.getSheetByName('StockChecks').rows(), rowsBefore.checks);
  assert.deepEqual(env.ss.getSheetByName('Items').rows(), rowsBefore.items);
  const after = plain(env.g.readSnapshot());
  for (const t of Object.keys(before)) {
    if (t !== 'stockScans') assert.deepEqual(after[t], before[t], t + ' unchanged');
  }

  const again = sync(env, [fix]);
  assert.equal(again.results[0].duplicate, true);
  assert.deepEqual(plain(env.g.readSnapshot()), after);
});

test('item.remove and type.remove drop only their Items, StockScans and Types rows; resend is a duplicate', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  sync(env, [
    op('type.upsert', { type: { type_id: 'nandao', name: 'Nan Dao', section: 'weapons' } }),
    op('item.create', { item: { tag: '18-051', type_id: 'sword' } }),
    op('stock.start', { check: { check_id: 'c1', started_at: '2026-12-01T01:00:00Z', by: 'tester' } }),
    op('stock.mark', { check_id: 'c1', tag: `${P}-18-050`, kind: 'listed', note: '' }),
    op('item.create', { item: { tag: 'NEW-01', type_id: 'nandao', received_date: '2026-12-01' } }),
    op('stock.mark', { check_id: 'c1', tag: 'NEW-01', kind: 'listed', note: '' }),
    op('stock.mark', { check_id: 'c1', tag: 'NEW-01', kind: 'unmarked', note: 'NEW-01' }),
    op('stock.correct', { check_id: 'c1', from_tag: 'NEW-01', to_tag: `${P}-18-051`, at: '2026-12-02T03:00:00Z', reason: 'wrong type' })
  ]).results.forEach((x) => assert.equal(x.ok, true, x.reason));
  const jpeg = Buffer.from([1, 2, 3]).toString('base64');
  assert.equal(sync(env, [op('photo.add', { photo: { photo_id: 'p1', tag: `${P}-18-050`, kind: 'condition' }, jpeg_base64: jpeg })]).results[0].ok, true);
  const before = plain(env.g.readSnapshot());
  assert.deepEqual(before.stockScans.map((r) => [r.tag, r.kind]), [[`${P}-18-050`, 'listed'], [`${P}-18-051`, 'listed'], ['NEW-01', 'unmarked']]);
  assert.deepEqual(plain(env.g.Domain.leftovers(before)).map((r) => r.tag), ['NEW-01']);
  const names = ['StockChecks', 'Loans', 'Borrowers', 'Photos', 'Disposals'];
  const rowsBefore = Object.fromEntries(names.map((n) => [n, env.ss.getSheetByName(n).rows()]));
  const itemRowsBefore = env.ss.getSheetByName('Items').rows();

  const ops = [op('item.remove', { tag: 'NEW-01', at: '2026-12-03T03:00:00Z', reason: 'leftover' }),
    op('type.remove', { type_id: 'nandao', at: '2026-12-03T03:00:01Z' })];
  const r = sync(env, ops);
  r.results.forEach((x) => assert.equal(x.ok, true, x.reason));
  const after = plain(env.g.readSnapshot());
  assert.deepEqual(after.items, before.items.filter((i) => i.tag !== 'NEW-01'));
  assert.deepEqual(after.stockScans, before.stockScans.filter((x) => x.tag !== 'NEW-01'));
  assert.deepEqual(after.types, before.types.filter((t) => t.type_id !== 'nandao'));
  for (const t of Object.keys(before)) {
    if (!['items', 'stockScans', 'types'].includes(t)) assert.deepEqual(after[t], before[t], t + ' unchanged');
  }
  for (const n of names) assert.deepEqual(env.ss.getSheetByName(n).rows(), rowsBefore[n], n + ' rows byte-identical');
  assert.deepEqual(env.ss.getSheetByName('Items').rows(), itemRowsBefore.filter((row) => row[0] !== 'NEW-01'), 'other Items rows byte-identical');
  assert.equal(env.drive.files.length, 1);
  assert.ok(!env.drive.files[0].trashed);

  const again = sync(env, ops);
  again.results.forEach((x) => { assert.equal(x.duplicate, true); assert.equal(x.ok, true); });
  assert.deepEqual(plain(env.g.readSnapshot()), after);

  // A listed SSU asset cannot be removed on the server either.
  const listed = sync(env, [op('item.remove', { tag: `${P}-18-051`, at: '2026-12-03T04:00:00Z' })]);
  assert.equal(listed.results[0].ok, false);
  assert.match(listed.results[0].reason, /Listed SSU assets go through disposal/);
  assert.deepEqual(plain(env.g.readSnapshot()), after);
});

test('a rejected photo.add saves no Drive file', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  const jpeg = Buffer.from([1, 2, 3]).toString('base64');
  const noItem = op('photo.add', { photo: { photo_id: 'p9', tag: `${P}-18-099`, kind: 'condition' }, jpeg_base64: jpeg });
  const noBytes = op('photo.add', { photo: { photo_id: 'p8', tag: `${P}-18-050`, kind: 'condition' } });
  const r = sync(env, [noItem, noBytes]);
  assert.equal(r.results[0].ok, false);
  assert.match(r.results[0].reason, /No item/);
  assert.equal(r.results[1].ok, false);
  assert.match(r.results[1].reason, /photo file is missing/);
  assert.equal(env.drive.files.length, 0);
  assert.equal(env.ss.getSheetByName('Photos').getLastRow(), 1);
});

test('Log data_json is truncated to 45000 characters', () => {
  const env = ready();
  sync(env, baseOps().slice(0, 2));
  const long = 'x'.repeat(46000); // under the 50,000-character cell limit, over the Log cap
  sync(env, [op('item.update', { tag: `${P}-18-050`, changes: { notes: long } })]);
  const log = rowsAsObjects(env.ss.getSheetByName('Log'));
  assert.equal(log[log.length - 1].data_json.length, 45000);
});

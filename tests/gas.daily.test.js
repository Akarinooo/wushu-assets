import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGas, post, plain } from './gas-fakes.js';

const P = 'SSU-WUSH';
const CONTACT = '@secret_contact_123';

function ready() {
  const env = loadGas();
  env.g.setup();
  return env;
}

// Writes tables straight to the tabs (dates far in the past, so the real clock makes them due).
function put(env, tables) {
  const snap = env.g.readSnapshot();
  env.g.writeChangedTables(snap, Object.assign({}, snap, tables));
}

function rowsAsObjects(sheet) {
  const [header, ...rows] = sheet.rows();
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

function dueData(env) {
  put(env, {
    types: [{ type_id: 'sword', name: 'Straight Sword', section: 'weapons', order: '1' }],
    items: [
      { tag: `${P}-18-050`, type_id: 'sword', location: 'store', condition: 'ok' },
      { tag: 'NEW-01', type_id: 'sword', location: 'store', condition: 'ok', received_date: '2020-01-01' }
    ],
    borrowers: [
      { borrower_id: 'old', name: 'Old Borrower', contact: '@old_one', consent_at: '2020-01-01T00:00:00Z', created_at: '2020-01-01T00:00:00Z', last_return_at: '2020-01-05T00:00:00Z' },
      { borrower_id: 'late', name: 'Late Borrower', contact: CONTACT, consent_at: '2020-01-01T00:00:00Z', created_at: '2020-01-01T00:00:00Z' }
    ],
    loans: [{ loan_id: 'l1', tag: `${P}-18-050`, borrower_id: 'late', out_at: '2020-01-10T00:00:00Z', due_date: '2020-02-01' }]
  });
}

test('dailyJob purges an eligible borrower and sends one email without contacts', () => {
  const env = ready();
  dueData(env);
  const out = plain(env.g.dailyJob());
  assert.deepEqual(out.purged, ['old']);
  assert.equal(out.emailed, true);

  const borrowers = rowsAsObjects(env.ss.getSheetByName('Borrowers'));
  const old = borrowers.find((b) => b.borrower_id === 'old');
  assert.equal(old.name, '');
  assert.equal(old.contact, '');
  assert.match(old.purged_at, /^\d{4}-\d{2}-\d{2}T/);
  const late = borrowers.find((b) => b.borrower_id === 'late');
  assert.equal(late.contact, CONTACT, 'open loan: kept');
  assert.equal(late.purged_at, '');

  const log = rowsAsObjects(env.ss.getSheetByName('Log'));
  assert.equal(log.length, 1);
  const today = env.g.Domain.sgDate(new Date().toISOString());
  assert.equal(log[0].op_id, 'purge-old-' + today);
  assert.equal(log[0].by, 'daily job');
  assert.equal(log[0].op, 'borrower.purge');
  assert.equal(JSON.parse(log[0].result).ok, true);

  assert.equal(env.mail.length, 1);
  const mail = env.mail[0];
  assert.equal(mail.to, 'owner@example.com');
  assert.equal(mail.subject, 'SMU Wushu assets: 2 things to check');
  assert.ok(mail.body.includes('NEW-01 Straight Sword'), mail.body);
  assert.ok(mail.body.includes('01/01/2020'), 'received date');
  assert.ok(mail.body.includes('18-050 Straight Sword'), 'overdue loan tag');
  assert.ok(mail.body.includes('Late Borrower'));
  assert.ok(mail.body.includes('01/02/2020'), 'loan due date');
  assert.ok(mail.body.includes('1 borrower'), 'purge count');
  for (const s of [mail.body, mail.subject]) {
    assert.equal(s.includes(CONTACT), false, 'no contact in the email');
    assert.equal(s.includes('@old_one'), false);
  }
  assert.equal(env.lock.held, false);
});

test('dailyJob is idempotent on a second run the same day', () => {
  const env = ready();
  dueData(env);
  env.g.dailyJob();
  const before = env.ss.getSheetByName('Borrowers').rows();
  const second = plain(env.g.dailyJob());
  assert.deepEqual(second.purged, []);
  assert.deepEqual(env.ss.getSheetByName('Borrowers').rows(), before);
  assert.equal(rowsAsObjects(env.ss.getSheetByName('Log')).length, 1);

  // Even if the row came back (e.g. typed in again by hand), today's purge op is not re-applied.
  put(env, { borrowers: env.g.readSnapshot().borrowers.map((b) => (b.borrower_id === 'old' ? Object.assign({}, b, { name: 'Again', purged_at: '' }) : b)) });
  const third = plain(env.g.dailyJob());
  assert.deepEqual(third.skipped, ['old']);
  assert.equal(rowsAsObjects(env.ss.getSheetByName('Log')).length, 1);
});

test("dailyJob scrubs a purged borrower's name and contact from the Log, once", () => {
  const env = ready();
  const name = 'Pdpa Person';
  const contact = '@pdpa_handle_999';
  const r = post(env, { key: env.props.API_KEY, action: 'sync', client: 'test', ops: [
    { op_id: 'bc-1', at: '2026-11-28T02:00:00Z', by: 'tester', op: 'borrower.create',
      data: { borrower: { borrower_id: 'p1', name, contact, consent_at: '2026-11-28T02:00:00Z' } } },
    { op_id: 'bc-2', at: '2026-11-28T02:00:00Z', by: 'tester', op: 'borrower.create',
      data: { borrower: { borrower_id: 'keep', name: 'Kept Person', contact: '@kept', consent_at: '2026-11-28T02:00:00Z' } } }
  ] });
  assert.ok(r.results.every((x) => x.ok));
  const logSheet = env.ss.getSheetByName('Log');
  assert.ok(logSheet.rows().some((row) => row.some((c) => c.includes(contact))), 'precondition: contact is in the Log');

  // Age p1 past the 6-month retention.
  put(env, { borrowers: env.g.readSnapshot().borrowers.map((b) => (b.borrower_id === 'p1'
    ? Object.assign({}, b, { created_at: '2020-01-01T00:00:00Z' }) : b)) });
  const out = plain(env.g.dailyJob());
  assert.deepEqual(out.purged, ['p1']);
  assert.equal(out.scrubbedLogRows, 1);

  for (const sheet of env.ss.getSheets()) {
    for (const row of sheet.rows()) {
      for (const c of row) {
        assert.equal(c.includes(name), false, `${sheet.getName()} still holds the name`);
        assert.equal(c.includes(contact), false, `${sheet.getName()} still holds the contact`);
      }
    }
  }
  const log = rowsAsObjects(logSheet);
  const kept = JSON.parse(log.find((l) => l.op_id === 'bc-1').data_json).borrower;
  assert.deepEqual(kept, { borrower_id: 'p1', name: '', contact: '', consent_at: '2026-11-28T02:00:00Z' });
  assert.equal(JSON.parse(log.find((l) => l.op_id === 'bc-2').data_json).borrower.contact, '@kept', 'others untouched');

  const writes = logSheet.writes;
  const again = plain(env.g.dailyJob());
  assert.equal(again.scrubbedLogRows, 0);
  assert.equal(logSheet.writes, writes, 'second run writes no Log cells');
});

test('dailyJob sends no email when nothing is due', () => {
  const env = ready();
  put(env, {
    types: [{ type_id: 'sword', name: 'Straight Sword', section: 'weapons', order: '1' }],
    items: [{ tag: `${P}-18-050`, type_id: 'sword', location: 'store', condition: 'ok' }]
  });
  const out = plain(env.g.dailyJob());
  assert.equal(out.emailed, false);
  assert.equal(env.mail.length, 0);
});

test('dailyJob emails the email_to setting when set', () => {
  const env = ready();
  dueData(env);
  env.ss.getSheetByName('Settings').getRange(6, 2).setValue('club@example.com');
  env.g.dailyJob();
  assert.equal(env.mail[0].to, 'club@example.com');
});

test('installDailyTrigger leaves exactly one 08:00 trigger after two calls; removeDailyTrigger clears it', () => {
  const env = ready();
  env.g.installDailyTrigger();
  env.g.installDailyTrigger();
  assert.equal(env.triggers.length, 1);
  assert.equal(env.triggers[0].getHandlerFunction(), 'dailyJob');
  assert.equal(env.triggers[0].everyDays, 1);
  assert.equal(env.triggers[0].atHour, 8);
  env.g.removeDailyTrigger();
  assert.equal(env.triggers.length, 0);
});

test('installMonthlyTrigger replaces a daily trigger with one on the 1st at 08:00', () => {
  const env = ready();
  env.g.installDailyTrigger();
  env.g.installMonthlyTrigger();
  env.g.installMonthlyTrigger();
  assert.equal(env.triggers.length, 1);
  assert.equal(env.triggers[0].getHandlerFunction(), 'dailyJob');
  assert.equal(env.triggers[0].onMonthDay, 1);
  assert.equal(env.triggers[0].everyDays, undefined);
  assert.equal(env.triggers[0].atHour, 8);
});

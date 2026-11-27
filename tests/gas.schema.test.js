import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadGas, plain } from './gas-fakes.js';

const TABS = ['Types', 'Items', 'Loans', 'Borrowers', 'StockChecks', 'StockScans', 'Disposals', 'Photos',
  'Exports', 'Log', 'Settings', 'SafetyStatic'];

test('setup creates tabs, bold frozen headers, text format, settings, key and photos folder', () => {
  const env = loadGas();
  const out = env.g.setup();
  assert.deepEqual(env.ss.getSheets().map((s) => s.getName()).sort(), TABS.slice().sort());

  const items = env.ss.getSheetByName('Items');
  assert.deepEqual(items.rows()[0], plain(env.g.SCHEMA.Items));
  assert.equal(items.rows()[0][0], 'tag');
  assert.equal(items.getFrozenRows(), 1);
  assert.equal(items.bold['0,0'], 'bold');
  assert.equal(items.format(999, env.g.SCHEMA.Items.length - 1), '@', 'every data column is plain text');
  assert.deepEqual(env.ss.getSheetByName('Log').rows()[0], ['op_id', 'at', 'by', 'op', 'tag', 'data_json', 'result']);
  assert.equal(env.ss.getSheetByName('SafetyStatic').getLastRow(), 0, 'SafetyStatic is left empty');

  // Domain table keys map to tabs whose headers match the Domain defaults.
  for (const t of env.g.Domain.TABLES) assert.ok(env.g.TABLE_TABS[t], t);

  assert.deepEqual(env.ss.getSheetByName('Settings').rows(), [
    ['key', 'value'],
    ['tag_prefix', 'SSU-WUSH'],
    ['tag_deadline_days', '7'],
    ['retention_months', '6'],
    ['reserved_tags', '[]'],
    ['email_to', 'owner@example.com']
  ]);
  assert.match(env.props.API_KEY, /^[0-9a-f-]{36}$/);
  assert.equal(out.key, env.props.API_KEY);
  assert.equal(env.drive.folders.length, 2);
  assert.equal(env.drive.folders[0].name, 'SMU Wushu Assets photos');
  assert.equal(env.props.PHOTO_FOLDER_ID, env.drive.folders[0].id);
  assert.equal(env.drive.folders[1].name, 'SMU Wushu Assets exports');
  assert.equal(env.props.EXPORT_FOLDER_ID, env.drive.folders[1].id);
  assert.equal(env.ui.alerts.length, 1);
  assert.ok(env.ui.alerts[0][1].includes(env.props.API_KEY), 'dialog shows the key');
});

test('setup is idempotent and keeps edited settings, key and folder', () => {
  const env = loadGas();
  env.g.setup();
  const key = env.props.API_KEY;
  const folder = env.props.PHOTO_FOLDER_ID;
  const settings = env.ss.getSheetByName('Settings');
  settings.getRange(3, 2).setValue('10'); // tag_deadline_days edited by hand
  env.ss.getSheetByName('Items').getRange(2, 1, 1, 2).setValues([['SSU-WUSH-18-001', 'sword']]);

  const again = env.g.setup();
  assert.deepEqual(plain(again.done), []);
  assert.equal(env.ss.getSheets().length, TABS.length);
  assert.equal(env.props.API_KEY, key);
  assert.equal(env.props.PHOTO_FOLDER_ID, folder);
  assert.equal(env.drive.folders.length, 2);
  assert.equal(settings.rows().length, 6, 'no duplicate settings rows');
  assert.equal(settings.rows()[2][1], '10');
  assert.deepEqual(env.ss.getSheetByName('Items').rows()[1].slice(0, 2), ['SSU-WUSH-18-001', 'sword']);
  assert.ok(env.ui.alerts[1][1].includes('Nothing changed'));
});

test('setup reuses a photos folder found by name and works without a UI', () => {
  const env = loadGas({ noUi: true });
  const existing = env.g.DriveApp.createFolder('SMU Wushu Assets photos');
  env.g.setup();
  assert.equal(env.props.PHOTO_FOLDER_ID, existing.id);
  assert.equal(env.drive.folders.length, 2, 'photos reused, exports created');
  assert.equal(env.ss.toasts.length, 1, 'falls back to a toast');
});

test('onOpen adds the Wushu Assets menu', () => {
  const env = loadGas();
  env.g.onOpen();
  assert.equal(env.ui.menus.length, 1);
  assert.equal(env.ui.menus[0].name, 'Wushu Assets');
  assert.deepEqual(env.ui.menus[0].items, [['Set up', 'setup'], ['Show API key', 'showApiKey'],
    ['Export now', 'exportNow'], ['Run daily check now', 'dailyJob'], ['Install daily email', 'installDailyTrigger'],
    ['Check seed', 'checkSeed'], ['Load seed', 'loadSeed']]);
  for (const [, fn] of env.ui.menus[0].items) assert.equal(typeof env.g[fn], 'function', fn);
  env.g.setup();
  env.g.showApiKey();
  assert.ok(env.ui.alerts[env.ui.alerts.length - 1][1].includes(env.props.API_KEY));
});

// ES module syntax at the start of a line; plain words like "the export of" in strings are fine.
const MODULE_SYNTAX = /^\s*(export|import)\s/m;

test('the module-syntax guard catches real import/export and ignores the words', () => {
  assert.equal(MODULE_SYNTAX.test(['var a = 1;', 'export function x() {}'].join('\n')), true);
  assert.equal(MODULE_SYNTAX.test('  export default 1;'), true);
  assert.equal(MODULE_SYNTAX.test("import { x } from './y.js';"), true);
  assert.equal(MODULE_SYNTAX.test("var t = 'Compared with the export of ' + d;"), false);
  assert.equal(MODULE_SYNTAX.test('// the import step runs later'), false);
});

test('gas/*.js uses only syntax Apps Script V8 runs', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'gas');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(path.join(dir, f), 'utf8');
    assert.equal(MODULE_SYNTAX.test(src), false, `${f} must not use import/export`);
    for (const banned of ['?.', '??', 'structuredClone', 'require(', '.at(', 'Object.hasOwn',
      'flatMap(', 'Object.fromEntries', 'replaceAll(', '...']) {
      assert.equal(src.includes(banned), false, `${f} must not contain "${banned}"`);
    }
  }
});

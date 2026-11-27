// Sheet layout: one tab per table, header row = field names (docs/SPEC.md "Data model").
// Top level holds only literals and function declarations: Apps Script loads files in any order.

var SCHEMA = {
  Types: ['type_id', 'name', 'section', 'unit', 'loanability', 'price_text', 'storage', 'purpose',
    'first_inventory', 'remark_override', 'order'],
  Items: ['tag', 'type_id', 'location', 'condition', 'parts_missing', 'notes', 'vendor', 'price_text',
    'aem_ref', 'received_date', 'tagged_date', 'form1000_sent_date', 'created_at', 'updated_at', 'updated_by'],
  Loans: ['loan_id', 'tag', 'borrower_id', 'purpose', 'out_at', 'due_date', 'out_by', 'returned_at',
    'in_by', 'return_condition', 'notes'],
  Borrowers: ['borrower_id', 'name', 'contact', 'consent_at', 'created_at', 'last_return_at', 'purged_at'],
  StockChecks: ['check_id', 'started_at', 'finished_at', 'by', 'notes'],
  StockScans: ['check_id', 'tag', 'kind', 'note', 'at', 'by'],
  Disposals: ['tag', 'reason', 'form_filled_at', 'manager_signed_at', 'sent_at', 'approved_at',
    'approval_ref', 'disposed_at', 'by'],
  Photos: ['photo_id', 'tag', 'kind', 'drive_file_id', 'caption', 'taken_at', 'by'],
  Exports: ['export_id', 'at', 'by', 'file_url', 'snapshot_json'],
  Log: ['op_id', 'at', 'by', 'op', 'tag', 'data_json', 'result'],
  Settings: ['key', 'value'],
  SafetyStatic: [] // free-form: Safety tab rows copied as-is into each export
};

// Snapshot table key (Domain.TABLES) -> tab name.
var TABLE_TABS = {
  types: 'Types',
  items: 'Items',
  loans: 'Loans',
  borrowers: 'Borrowers',
  stockChecks: 'StockChecks',
  stockScans: 'StockScans',
  disposals: 'Disposals',
  photos: 'Photos',
  exports: 'Exports'
};

var PHOTO_FOLDER_NAME = 'SMU Wushu Assets photos';
var EXPORT_FOLDER_NAME = 'SMU Wushu Assets exports';

function defaultSettings_() {
  var email = '';
  try {
    email = Session.getEffectiveUser().getEmail() || '';
  } catch (e) {
    email = '';
  }
  return [
    ['tag_prefix', 'SSU-WUSH'],
    ['tag_deadline_days', '7'],
    ['retention_months', '6'],
    ['reserved_tags', '[]'],
    ['email_to', email]
  ];
}

// Creates anything missing; never deletes or overwrites existing data. Safe to run again.
function setup() {
  var ss = SpreadsheetApp.getActive();
  var done = [];

  Object.keys(SCHEMA).forEach(function (name) {
    var header = SCHEMA[name];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      done.push('Created tab ' + name);
    }
    if (header.length === 0) return;
    if (sheet.getMaxColumns() < header.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), header.length - sheet.getMaxColumns());
    }
    // Plain text everywhere, so Sheets never turns dates or numbers into something else.
    sheet.getRange(1, 1, sheet.getMaxRows(), header.length).setNumberFormat('@');
    var current = sheet.getRange(1, 1, 1, header.length).getDisplayValues()[0];
    var empty = current.every(function (v) { return v === ''; });
    if (empty) {
      sheet.getRange(1, 1, 1, header.length).setValues([header]);
      done.push('Wrote headers on ' + name);
    }
    sheet.getRange(1, 1, 1, header.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  });

  var settingsSheet = ss.getSheetByName('Settings');
  var existing = {};
  if (settingsSheet.getLastRow() > 1) {
    settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 1).getDisplayValues().forEach(function (r) {
      existing[String(r[0]).trim()] = true;
    });
  }
  var missing = defaultSettings_().filter(function (r) { return !existing[r[0]]; });
  if (missing.length > 0) {
    var start = Math.max(settingsSheet.getLastRow(), 1) + 1;
    ensureRows_(settingsSheet, start + missing.length - 1);
    var range = settingsSheet.getRange(start, 1, missing.length, 2);
    range.setNumberFormat('@');
    range.setValues(missing);
    done.push('Added settings: ' + missing.map(function (r) { return r[0]; }).join(', '));
  }

  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('API_KEY');
  if (!key) {
    key = Utilities.getUuid();
    props.setProperty('API_KEY', key);
    done.push('Created the API key');
  }

  ensureFolder_('PHOTO_FOLDER_ID', PHOTO_FOLDER_NAME, 'photos', done);
  ensureFolder_('EXPORT_FOLDER_ID', EXPORT_FOLDER_NAME, 'exports', done);

  var message = (done.length ? done.join('\n') : 'Everything was already set up. Nothing changed.') +
    '\n\nAPI key (paste it into the app):\n' + key;
  notify_('Set up done', message);
  return { done: done, key: key };
}

// Returns the Drive folder whose id is in Script Property `propKey`; finds it by name or creates it
// when the id is missing or stale. `done` (optional) collects what happened, for the setup dialog.
function ensureFolder_(propKey, name, label, done) {
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty(propKey);
  var folder = null;
  if (folderId) {
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (e) {
      folder = null;
    }
  }
  if (!folder) {
    var found = DriveApp.getFoldersByName(name);
    if (found.hasNext()) {
      folder = found.next();
      if (done) done.push('Using the existing ' + label + ' folder');
    } else {
      folder = DriveApp.createFolder(name);
      if (done) done.push('Created the ' + label + ' folder "' + name + '" in your Drive');
    }
    props.setProperty(propKey, folder.getId());
  }
  return folder;
}

function showApiKey() {
  var key = PropertiesService.getScriptProperties().getProperty('API_KEY');
  notify_('API key', key ? 'Paste this into the app:\n' + key : 'No key yet. Run Wushu Assets > Set up first.');
}

// Dialog when run from the Sheet menu; toast (and log) when run from the script editor.
function notify_(title, message) {
  try {
    var ui = SpreadsheetApp.getUi();
    ui.alert(title, message, ui.ButtonSet.OK);
  } catch (e) {
    SpreadsheetApp.getActive().toast(message, title, 30);
    Logger.log(title + ': ' + message);
  }
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Wushu Assets')
    .addItem('Set up', 'setup')
    .addItem('Show API key', 'showApiKey')
    .addItem('Export now', 'exportNow')
    .addItem('Run daily check now', 'dailyJob')
    .addItem('Install daily email', 'installDailyTrigger')
    .addItem('Check seed', 'checkSeed')
    .addItem('Load seed', 'loadSeed')
    .addToUi();
}

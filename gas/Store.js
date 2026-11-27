// Reads and writes the Sheet tabs as plain objects keyed by the header row.
// Every cell is read as displayed text and written as text, so dates stay YYYY-MM-DD.

var LOG_INDEX_ = null; // op_id -> stored result string; rebuilt on every request

function sheetOrFail_(name) {
  var sheet = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sheet) throw new Error('The "' + name + '" tab is missing. Open the Sheet and run Wushu Assets > Set up.');
  return sheet;
}

function headerOf_(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return [];
  var header = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function (h) { return String(h).trim(); });
  while (header.length > 0 && header[header.length - 1] === '') header.pop();
  return header;
}

// Grows the sheet so that row `lastRow` exists.
function ensureRows_(sheet, lastRow) {
  var max = sheet.getMaxRows();
  if (lastRow > max) sheet.insertRowsAfter(max, lastRow - max);
}

function readTab_(name) {
  var sheet = sheetOrFail_(name);
  var values = sheet.getDataRange().getDisplayValues();
  if (values.length < 2) return [];
  var header = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var empty = true;
    for (var j = 0; j < r.length; j++) {
      if (r[j] !== '') { empty = false; break; }
    }
    if (empty) continue;
    var obj = {};
    for (var k = 0; k < header.length; k++) {
      if (header[k] !== '') obj[header[k]] = r[k] === undefined ? '' : String(r[k]);
    }
    rows.push(obj);
  }
  return rows;
}

function parseSettings_(rows) {
  var s = {};
  rows.forEach(function (r) {
    var key = String(r.key || '').trim();
    if (key !== '') s[key] = r.value === undefined ? '' : String(r.value);
  });
  ['tag_deadline_days', 'retention_months'].forEach(function (k) {
    if (s[k] !== undefined && String(s[k]).trim() !== '' && !isNaN(Number(s[k]))) s[k] = Number(s[k]);
  });
  var reserved = [];
  try {
    var parsed = JSON.parse(s.reserved_tags);
    if (Array.isArray(parsed)) reserved = parsed.map(function (t) { return String(t); });
  } catch (e) {
    reserved = [];
  }
  s.reserved_tags = reserved;
  return s;
}

// -> {types, items, loans, borrowers, stockChecks, stockScans, disposals, photos, exports, settings}
function readSnapshot() {
  var snap = {};
  Domain.TABLES.forEach(function (t) {
    snap[t] = readTab_(TABLE_TABS[t]);
  });
  snap.settings = parseSettings_(readTab_('Settings'));
  return snap;
}

function cellText_(v) {
  if (v === undefined || v === null) return '';
  var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  // A leading apostrophe makes Sheets keep text that starts with '=' as text (it is not shown or read back).
  return s.charAt(0) === '=' ? "'" + s : s;
}

// Rewrites only the tabs whose table array changed (Domain.applyOp keeps untouched tables' identity).
function writeChangedTables(before, after) {
  Domain.TABLES.forEach(function (t) {
    if (before[t] === after[t]) return;
    var sheet = sheetOrFail_(TABLE_TABS[t]);
    var header = headerOf_(sheet);
    if (header.length === 0) throw new Error('The "' + TABLE_TABS[t] + '" tab has no header row. Run Wushu Assets > Set up.');
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, header.length).clearContent();
    var rows = (after[t] || []).map(function (obj) {
      return header.map(function (h) { return cellText_(obj[h]); });
    });
    if (rows.length === 0) return;
    ensureRows_(sheet, rows.length + 1);
    var range = sheet.getRange(2, 1, rows.length, header.length);
    range.setNumberFormat('@');
    range.setValues(rows);
  });
}

// rows: arrays in Log header order (op_id, at, by, op, tag, data_json, result).
function appendLog(rows) {
  if (!rows || rows.length === 0) return;
  var sheet = sheetOrFail_('Log');
  var start = Math.max(sheet.getLastRow(), 1) + 1;
  ensureRows_(sheet, start + rows.length - 1);
  var range = sheet.getRange(start, 1, rows.length, SCHEMA.Log.length);
  range.setNumberFormat('@');
  range.setValues(rows.map(function (r) { return r.map(cellText_); }));
  if (LOG_INDEX_) {
    rows.forEach(function (r) { LOG_INDEX_[String(r[0])] = String(r[6]); });
  }
}

function resetLogIndex_() {
  LOG_INDEX_ = null;
}

// Reads the op_id and result columns once per request.
function logIndex_() {
  if (LOG_INDEX_) return LOG_INDEX_;
  var index = {};
  var sheet = sheetOrFail_('Log');
  var header = headerOf_(sheet);
  var idCol = header.indexOf('op_id');
  var resCol = header.indexOf('result');
  var lastRow = sheet.getLastRow();
  if (idCol !== -1 && resCol !== -1 && lastRow > 1) {
    var ids = sheet.getRange(2, idCol + 1, lastRow - 1, 1).getDisplayValues();
    var results = sheet.getRange(2, resCol + 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i][0]);
      if (id !== '') index[id] = String(results[i][0]);
    }
  }
  LOG_INDEX_ = index;
  return index;
}

// Marks an op_id as processed within this request (so a repeat later in the same batch is a duplicate).
function rememberLoggedResult_(opId, resultJson) {
  logIndex_()[String(opId)] = resultJson;
}

// -> {ok, reason, warning} stored for that op_id, or null if never processed.
function findLoggedResult(opId) {
  var index = logIndex_();
  var key = String(opId);
  if (key === '' || !Object.prototype.hasOwnProperty.call(index, key)) return null;
  try {
    var r = JSON.parse(index[key]);
    return { ok: !!r.ok, reason: String(r.reason || ''), warning: String(r.warning || '') };
  } catch (e) {
    return { ok: false, reason: 'Already processed.', warning: '' };
  }
}

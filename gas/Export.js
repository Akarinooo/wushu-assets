// Builds the Drive spreadsheet with tabs Assets, Safety, Disposal, Loanables and Changes
// (docs/SPEC.md "Assets export format", docs/DOMAIN_API.md "Export and jobs").

var SAFETY_HEADER_ = ['Item', 'Quantity', 'Contents/Remarks', 'Date of First Inventory', 'Asset Identification No.',
  'Vendor/Brand/Product Model No.', 'Approximate Price', 'Storage Location', 'Purpose'];
var LOANABLES_HEADER_ = ['Item', 'Quantity', 'Contents/Remarks', 'Date of First Inventory', 'Asset Identification No.',
  'Storage Location'];
var CHANGES_HEADER_ = ['Change', 'Tag', 'Field', 'Was', 'Now'];
var HEADER_FILL_ = '#efefef';

// 'YYYY-MM-DD HH:mm' in Singapore time for an ISO timestamp (Singapore has no daylight saving).
function sgStamp_(iso) {
  var ms = Date.parse(iso);
  if (isNaN(ms)) return '';
  var s = new Date(ms + 8 * 3600 * 1000).toISOString();
  return s.slice(0, 10) + ' ' + s.slice(11, 16);
}

function exportFolder_() {
  return ensureFolder_('EXPORT_FOLDER_ID', EXPORT_FOLDER_NAME, 'exports', null);
}

// Latest Exports row (later row wins a tie on `at`), or null.
function latestExportRow_(rows) {
  var best = null;
  (rows || []).forEach(function (r) {
    if (!best || String(r.at) >= String(best.at)) best = r;
  });
  return best;
}

// -> array of records, or null when the file cannot be found or read.
function readExportRecords_(row) {
  try {
    var meta = JSON.parse(String(row.snapshot_json || ''));
    if (!meta || !meta.records_file_id) return null;
    var records = JSON.parse(DriveApp.getFileById(meta.records_file_id).getBlob().getDataAsString());
    return Array.isArray(records) ? records : null;
  } catch (e) {
    return null;
  }
}

// Writes header + rows at A1; returns the sheet. `textCols` (1-based) are formatted as plain text
// so Sheets keeps dd/mm/yyyy dates and prices like 007 exactly as written.
function writeTable_(sheet, header, rows, textCols) {
  var total = rows.length + 1;
  ensureRows_(sheet, total);
  if (sheet.getMaxColumns() < header.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), header.length - sheet.getMaxColumns());
  }
  textCols.forEach(function (col) {
    sheet.getRange(1, col, total, 1).setNumberFormat('@');
  });
  sheet.getRange(1, 1, total, header.length).setValues([header].concat(rows));
  var head = sheet.getRange(1, 1, 1, header.length);
  head.setFontWeight('bold');
  head.setBackground(HEADER_FILL_);
  sheet.setFrozenRows(1);
  return sheet;
}

function range1to_(n) {
  var out = [];
  for (var i = 1; i <= n; i++) out.push(i);
  return out;
}

// Applies layout merges (0-based within layout.rows, so sheet row = row + 2), borders and alignment.
function styleLayout_(sheet, layout) {
  var cols = layout.header.length;
  layout.merges.forEach(function (m) {
    var range = sheet.getRange(m.row + 2, m.col + 1, m.rows, m.cols);
    range.merge();
    range.setVerticalAlignment('middle');
    range.setWrap(true);
  });
  sheet.getRange(1, 1, layout.rows.length + 1, cols)
    .setBorder(true, true, true, true, true, true, '#000000', SpreadsheetApp.BorderStyle.SOLID);
}

function setWidths_(sheet, widths) {
  widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
}

function fillAssetsTab_(sheet, layout) {
  // Column A holds real booleans (checkboxes); B to K are plain text.
  writeTable_(sheet, layout.header, layout.rows, range1to_(layout.header.length).slice(1));
  styleLayout_(sheet, layout);

  var sections = {};
  layout.sectionRowIndexes.forEach(function (i) {
    sections[i] = true;
    var range = sheet.getRange(i + 2, 1, 1, layout.header.length);
    range.setFontWeight('bold');
    range.setHorizontalAlignment('center');
  });

  // Checkboxes on item rows only: a section row (COSTUMES) holds text, not a tick box.
  var start = -1;
  for (var i = 0; i <= layout.rows.length; i++) {
    var isItem = i < layout.rows.length && !sections[i];
    if (isItem && start === -1) start = i;
    if (!isItem && start !== -1) {
      var run = sheet.getRange(start + 2, 1, i - start, 1);
      run.insertCheckboxes(); // resets the cells to false, so write the ticks again
      run.setValues(layout.rows.slice(start, i).map(function (r) { return [r[0]]; }));
      start = -1;
    }
  }
  setWidths_(sheet, [90, 90, 220, 80, 260, 110, 160, 180, 100, 120, 120]);
}

function fillDisposalTab_(sheet, layout) {
  writeTable_(sheet, layout.header, layout.rows, range1to_(layout.header.length));
  styleLayout_(sheet, layout);
  setWidths_(sheet, [220, 80, 200, 110, 110, 160, 180, 100, 120, 220]);
}

function fillSafetyTab_(sheet) {
  var src = SpreadsheetApp.getActive().getSheetByName('SafetyStatic');
  var values = [];
  if (src && src.getLastRow() > 0 && src.getLastColumn() > 0) {
    values = src.getRange(1, 1, src.getLastRow(), src.getLastColumn()).getDisplayValues();
  }
  if (values.length === 0) {
    writeTable_(sheet, SAFETY_HEADER_, [], range1to_(SAFETY_HEADER_.length));
    return;
  }
  var cols = values[0].length;
  ensureRows_(sheet, values.length);
  if (sheet.getMaxColumns() < cols) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols - sheet.getMaxColumns());
  var range = sheet.getRange(1, 1, values.length, cols);
  range.setNumberFormat('@');
  range.setValues(values);
}

function changeRows_(diff) {
  var rows = [];
  diff.added.forEach(function (r) { rows.push(['Added', String(r.tag), '', '', String(r.type || '')]); });
  diff.removed.forEach(function (r) { rows.push(['Removed', String(r.tag), '', String(r.type || ''), '']); });
  diff.changed.forEach(function (c) { rows.push(['Changed', String(c.tag), String(c.field), String(c.from), String(c.to)]); });
  return rows;
}

function fillChangesTab_(sheet, note, diff) {
  var rows = changeRows_(diff);
  var total = rows.length + 2;
  ensureRows_(sheet, total);
  var all = sheet.getRange(1, 1, total, CHANGES_HEADER_.length);
  all.setNumberFormat('@');
  sheet.getRange(1, 1).setValue(note);
  sheet.getRange(1, 1).setFontWeight('bold');
  sheet.getRange(2, 1, rows.length + 1, CHANGES_HEADER_.length).setValues([CHANGES_HEADER_].concat(rows));
  var head = sheet.getRange(2, 1, 1, CHANGES_HEADER_.length);
  head.setFontWeight('bold');
  head.setBackground(HEADER_FILL_);
  setWidths_(sheet, [90, 160, 120, 200, 200]);
}

// Used by the API (action "export") and the Sheet menu. by = who asked.
// -> {ok:true, file_url, changes:{added, removed, changed}} or {ok:false, code:'busy', reason}.
function runExport_(by) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, code: 'busy', reason: 'The server is busy. Try again in a minute.' };
  try {
    var snap = readSnapshot();
    var nowIso = new Date().toISOString();

    var latestCheck = null;
    (snap.stockChecks || []).forEach(function (c) {
      if (String(c.finished_at || '') === '') return;
      if (!latestCheck || String(c.finished_at) > String(latestCheck.finished_at)) latestCheck = c;
    });
    var checkDate = latestCheck ? Domain.sgDate(latestCheck.finished_at) : '';
    var assets = Domain.buildAssetsLayout(snap, { checkDate: checkDate });
    var disposal = Domain.buildDisposalLayout(snap);

    var records = Domain.exportRecords(snap);
    var prevRow = latestExportRow_(snap.exports);
    var prevRecords = prevRow ? readExportRecords_(prevRow) : null;
    var diff;
    var note;
    if (!prevRow) {
      diff = { added: [], removed: [], changed: [] };
      note = 'First export, nothing to compare';
    } else if (!prevRecords) {
      diff = { added: [], removed: [], changed: [] };
      note = 'Could not read the previous export, nothing to compare';
    } else {
      diff = Domain.diffRecords(prevRecords, records);
      note = 'Compared with the export of ' + Domain.formatDMY(prevRow.at) + ' ' +
        sgStamp_(prevRow.at).slice(11);
    }

    var folder = exportFolder_();
    var title = 'SMU Wushu Assets export ' + sgStamp_(nowIso).replace(':', '');
    var file = SpreadsheetApp.create(title);
    DriveApp.getFileById(file.getId()).moveTo(folder);

    var blank = file.getSheets()[0];
    fillAssetsTab_(file.insertSheet('Assets', 0), assets);
    fillSafetyTab_(file.insertSheet('Safety', 1));
    fillDisposalTab_(file.insertSheet('Disposal', 2), disposal);
    writeTable_(file.insertSheet('Loanables', 3), LOANABLES_HEADER_, [], range1to_(LOANABLES_HEADER_.length));
    fillChangesTab_(file.insertSheet('Changes', 4), note, diff);
    file.deleteSheet(blank);

    var exportId = Utilities.getUuid();
    var recordsFile = folder.createFile('records-' + exportId + '.json', JSON.stringify(records), 'application/json');
    var row = {
      export_id: exportId,
      at: nowIso,
      by: String(by || ''),
      file_url: file.getUrl(),
      snapshot_json: JSON.stringify({ records_file_id: recordsFile.getId() })
    };
    var after = {};
    Object.keys(snap).forEach(function (k) { after[k] = snap[k]; });
    after.exports = (snap.exports || []).concat([row]);
    writeChangedTables(snap, after);

    return { ok: true, file_url: file.getUrl(), changes: diff };
  } finally {
    lock.releaseLock();
  }
}

// Sheet menu: Wushu Assets > Export now.
function exportNow() {
  var email = '';
  try {
    email = Session.getEffectiveUser().getEmail() || '';
  } catch (e) {
    email = '';
  }
  var r = runExport_(email || 'Sheet menu');
  if (!r.ok) {
    notify_('Not done', r.reason);
    return r;
  }
  var c = r.changes;
  notify_('Done', 'Open the new file:\n' + r.file_url + '\n\nChanges since last time: ' +
    c.added.length + ' added, ' + c.removed.length + ' removed, ' + c.changed.length + ' changed.');
  return r;
}

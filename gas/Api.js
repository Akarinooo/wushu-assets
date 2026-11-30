// Web app entry point. Contract: docs/SYNC_API.md.

var LOG_DATA_MAX = 45000; // a Sheet cell holds 50,000 characters

function doGet() {
  return ContentService.createTextOutput('SMU Wushu Assets backend is running.').setMimeType(ContentService.MimeType.TEXT);
}

function doPost(e) {
  try {
    return json_(route_(e));
  } catch (err) {
    return json_({ ok: false, code: 'error', reason: 'Server error: ' + (err && err.message ? err.message : String(err)) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, reason) {
  return { ok: false, code: code, reason: reason };
}

function nowIso_() {
  return new Date().toISOString();
}

function route_(e) {
  var body;
  try {
    body = JSON.parse(e && e.postData ? e.postData.contents : '');
  } catch (err) {
    return fail_('bad_request', 'The request was not valid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail_('bad_request', 'The request was not valid JSON.');

  var stored = PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!stored || typeof body.key !== 'string' || body.key !== stored) {
    return fail_('bad_key', 'Wrong key. Check the key in Settings.');
  }

  switch (body.action) {
    case 'ping':
      return { ok: true, server_time: nowIso_() };
    case 'pull':
      return { ok: true, server_time: nowIso_(), snapshot: readSnapshot() };
    case 'sync':
      return handleSync_(body);
    case 'photo':
      return handlePhoto_(body);
    case 'export':
      return handleExport_(body);
    default:
      return fail_('bad_request', 'Unknown action.');
  }
}

// Builds the spreadsheet with runExport_ (gas/Export.js). busy -> {ok:false, code:'busy', reason}.
function handleExport_(body) {
  var r = runExport_(body.by || '');
  if (!r.ok) return r;
  return { ok: true, server_time: nowIso_(), file_url: r.file_url, changes: r.changes };
}

function opTag_(data) {
  if (!data || typeof data !== 'object') return '';
  if (data.tag) return String(data.tag);
  var keys = ['item', 'loan', 'photo'];
  for (var i = 0; i < keys.length; i++) {
    var o = data[keys[i]];
    if (o && typeof o === 'object' && o.tag) return String(o.tag);
  }
  return '';
}

function handleSync_(body) {
  if (!Array.isArray(body.ops)) return fail_('bad_request', 'No changes were sent.');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return fail_('busy', 'The server is busy. Trying again soon.');
  try {
    resetLogIndex_();
    var original = readSnapshot();
    var snap = original;
    var results = [];
    var logRows = [];

    var stopped = false;
    body.ops.forEach(function (op) {
      if (stopped) return;
      var now = nowIso_();
      var opId = op && op.op_id !== undefined && op.op_id !== null ? String(op.op_id) : '';

      var previous = opId === '' ? null : findLoggedResult(opId);
      if (previous) {
        results.push({ op_id: opId, ok: previous.ok, reason: previous.reason, warning: previous.warning, duplicate: true });
        return;
      }

      var outcome = applyOne_(snap, op, now);
      if (outcome.retry) {
        // Drive hiccup: no Log row, so the same op_id can succeed next time. Later ops wait too.
        results.push({ op_id: opId, ok: false, retry: true, reason: outcome.reason, warning: '', duplicate: false });
        stopped = true;
        return;
      }
      snap = outcome.snapshot;
      var result = { ok: outcome.ok, reason: outcome.reason, warning: outcome.warning };
      var resultJson = JSON.stringify(result);
      results.push({ op_id: opId, ok: result.ok, reason: result.reason, warning: result.warning, duplicate: false });

      var dataJson = '';
      try {
        dataJson = JSON.stringify(outcome.logData === undefined ? null : outcome.logData);
      } catch (err) {
        dataJson = '';
      }
      if (dataJson.length > LOG_DATA_MAX) dataJson = dataJson.slice(0, LOG_DATA_MAX);
      logRows.push([opId, op && op.at ? op.at : now, op && op.by ? op.by : '', op && op.op ? op.op : '',
        opTag_(outcome.logData), dataJson, resultJson]);
      if (opId !== '') rememberLoggedResult_(opId, resultJson);
    });

    writeChangedTables(original, snap);
    appendLog(logRows);
    return { ok: true, server_time: nowIso_(), results: results, snapshot: snap };
  } finally {
    lock.releaseLock();
  }
}

// -> {ok, reason, warning, snapshot, logData, retry}. logData never contains the photo bytes.
// retry: true when saving the photo to Drive failed; the op is not logged and can be sent again.
function applyOne_(snap, op, now) {
  if (!op || typeof op !== 'object') {
    return { ok: false, reason: 'Empty action.', warning: '', snapshot: snap, logData: null };
  }
  var data = op.data;
  var logData = data;
  var toApply = op;
  var savedFile = null;

  if (op.op === 'photo.add' && data && typeof data === 'object') {
    logData = { photo: data.photo };
    var check = Domain.validateOp(snap, { op_id: op.op_id, at: op.at, by: op.by, op: op.op, data: logData }, now);
    if (!check.ok) return { ok: false, reason: check.reason, warning: '', snapshot: snap, logData: logData };
    if (typeof data.jpeg_base64 !== 'string' || data.jpeg_base64 === '') {
      return { ok: false, reason: 'The photo file is missing.', warning: '', snapshot: snap, logData: logData };
    }
    try {
      var bytes = Utilities.base64Decode(data.jpeg_base64);
      var blob = Utilities.newBlob(bytes, 'image/jpeg', String(data.photo.photo_id) + '.jpg');
      savedFile = photoFolder_().createFile(blob);
    } catch (err) {
      return { ok: false, retry: true, reason: 'Photo upload failed. It will try again.',
        warning: '', snapshot: snap, logData: logData };
    }
    logData = { photo: Object.assign({}, data.photo, { drive_file_id: savedFile.getId() }) };
    toApply = { op_id: op.op_id, at: op.at, by: op.by, op: op.op, data: logData };
  }

  var removedFileId = '';
  if (op.op === 'photo.remove' && data && typeof data === 'object') {
    var oldPhoto = (snap.photos || []).filter(function (p) { return String(p.photo_id) === String(data.photo_id); })[0];
    removedFileId = oldPhoto && oldPhoto.drive_file_id ? String(oldPhoto.drive_file_id) : '';
  }

  try {
    var v = Domain.validateOp(snap, toApply, now);
    var next = Domain.applyOp(snap, toApply, now);
    var warning = v.warning || '';
    if (removedFileId) {
      try {
        DriveApp.getFileById(removedFileId).setTrashed(true);
      } catch (ignore) {
        warning = 'Photo file was already gone.';
      }
    }
    return { ok: true, reason: '', warning: warning, snapshot: next, logData: logData };
  } catch (err) {
    if (savedFile) {
      try { savedFile.setTrashed(true); } catch (ignore) { /* best effort */ }
    }
    return { ok: false, reason: err && err.message ? err.message : String(err), warning: '', snapshot: snap, logData: logData };
  }
}

function photoFolder_() {
  var id = PropertiesService.getScriptProperties().getProperty('PHOTO_FOLDER_ID');
  if (!id) throw new Error('No photos folder. Run Wushu Assets > Set up.');
  return DriveApp.getFolderById(id);
}

function handlePhoto_(body) {
  var id = body.photo_id === undefined || body.photo_id === null ? '' : String(body.photo_id);
  if (id === '') return fail_('bad_request', 'No photo was asked for.');
  var rows = readTab_('Photos');
  var row = null;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].photo_id === id) { row = rows[i]; break; }
  }
  if (!row || !row.drive_file_id) return fail_('bad_request', 'Photo not found.');
  var blob = DriveApp.getFileById(row.drive_file_id).getBlob();
  return {
    ok: true,
    server_time: nowIso_(),
    photo: { mime: blob.getContentType() || 'image/jpeg', base64: Utilities.base64Encode(blob.getBytes()) }
  };
}

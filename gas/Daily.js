// Daily job (time trigger, 08:00 Singapore): removes old borrowers' details (PDPA) and emails one
// summary of things to check. Contents: Domain.dailyDigest (docs/DOMAIN_API.md "Export and jobs").

var DAILY_BY_ = 'daily job';

function typeNameOf_(snap, tag) {
  var item = null;
  (snap.items || []).forEach(function (i) {
    if (String(i.tag).toUpperCase() === String(tag).toUpperCase()) item = i;
  });
  if (!item) return '';
  var name = '';
  (snap.types || []).forEach(function (t) {
    if (String(t.type_id) === String(item.type_id)) name = String(t.name || '');
  });
  return name;
}

function receivedDateOf_(snap, tag) {
  var date = '';
  (snap.items || []).forEach(function (i) {
    if (String(i.tag).toUpperCase() === String(tag).toUpperCase()) date = String(i.received_date || '');
  });
  return date;
}

// Name only: the email never carries a borrower's contact.
function borrowerNameOf_(snap, id) {
  var name = '';
  (snap.borrowers || []).forEach(function (b) {
    if (String(b.borrower_id) === String(id)) name = String(b.name || '');
  });
  return name !== '' ? name : 'Former borrower #' + id;
}

function itemLine_(snap, tag, rest) {
  var type = typeNameOf_(snap, tag);
  return '- ' + Domain.shortTag(tag) + (type ? ' ' + type : '') + ': ' + rest;
}

function dailyEmailBody_(snap, digest, purgedCount) {
  var parts = [];
  function section(title, lines) {
    if (lines.length) parts.push(title + '\n' + lines.join('\n'));
  }
  section('Tag overdue:', digest.tagOverdue.map(function (x) {
    return itemLine_(snap, x.tag, 'was due ' + Domain.formatDMY(x.due_date) +
      ' (received ' + Domain.formatDMY(receivedDateOf_(snap, x.tag)) + ')');
  }));
  section('Tag due soon:', digest.tagDueSoon.map(function (x) {
    return itemLine_(snap, x.tag, 'due ' + Domain.formatDMY(x.due_date) +
      ' (received ' + Domain.formatDMY(receivedDateOf_(snap, x.tag)) + ')');
  }));
  section('Loans overdue:', digest.overdueLoans.map(function (l) {
    return itemLine_(snap, l.tag, 'with ' + borrowerNameOf_(snap, l.borrower_id) + ', was due ' + Domain.formatDMY(l.due_date));
  }));
  section('Disposals waiting 14 days or more:', digest.longPendingDisposals.map(function (d) {
    return itemLine_(snap, d.tag, 'last step ' + Domain.formatDMY(d.last_step_at));
  }));
  if (purgedCount > 0) {
    parts.push('Deleted the details of ' + purgedCount + (purgedCount === 1 ? ' borrower' : ' borrowers') +
      ' today (6 months after their last return).');
  }
  return parts.join('\n\n') + '\n';
}

// Runs from the trigger or the Sheet menu. Returns a summary (used by tests).
function dailyJob() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, code: 'busy' };
  var summary;
  try {
    resetLogIndex_();
    var original = readSnapshot();
    var snap = original;
    var now = new Date().toISOString();
    var today = Domain.sgDate(now);
    var digest = Domain.dailyDigest(snap, now);

    var purged = [];
    var skipped = [];
    var logRows = [];
    digest.purgeBorrowerIds.forEach(function (id) {
      var op = { op_id: 'purge-' + id + '-' + today, at: now, by: DAILY_BY_, op: 'borrower.purge',
        data: { borrower_id: id, at: now } };
      if (findLoggedResult(op.op_id)) {
        skipped.push(id);
        return;
      }
      var result;
      try {
        snap = Domain.applyOp(snap, op, now);
        result = { ok: true, reason: '', warning: '' };
        purged.push(id);
      } catch (err) {
        result = { ok: false, reason: err && err.message ? err.message : String(err), warning: '' };
      }
      var resultJson = JSON.stringify(result);
      logRows.push([op.op_id, op.at, op.by, op.op, '', JSON.stringify(op.data), resultJson]);
      rememberLoggedResult_(op.op_id, resultJson);
    });
    writeChangedTables(original, snap);
    appendLog(logRows);

    // PDPA: the Log keeps each op's data, so blank the name and contact there too. Covers every
    // purged borrower (not only today's), so details purged before this step existed are cleaned as well.
    var purgedIds = (snap.borrowers || []).filter(function (b) { return String(b.purged_at || '') !== ''; })
      .map(function (b) { return String(b.borrower_id); });
    var scrubbed = scrubBorrowersFromLog_(purgedIds);

    var count = digest.tagDueSoon.length + digest.tagOverdue.length + digest.overdueLoans.length +
      digest.longPendingDisposals.length;
    summary = { ok: true, purged: purged, skipped: skipped, scrubbedLogRows: scrubbed, emailed: false, to: '', subject: '', count: count };
    if (count > 0) {
      var to = String((snap.settings && snap.settings.email_to) || '').trim();
      if (to === '') to = Session.getEffectiveUser().getEmail();
      var subject = 'SMU Wushu assets: ' + count + (count === 1 ? ' thing' : ' things') + ' to check';
      MailApp.sendEmail(to, subject, dailyEmailBody_(snap, digest, purged.length));
      summary.emailed = true;
      summary.to = to;
      summary.subject = subject;
    }
  } finally {
    lock.releaseLock();
  }
  return summary;
}

// Ops whose data carries a borrower's personal details: op -> data key holding the borrower.
var BORROWER_LOG_OPS_ = { 'borrower.create': 'borrower', 'borrower.update': 'borrower' };

// Blanks name and contact in the Log data_json of those ops for the given borrower ids.
// Writes only the cells that change, so a second run writes nothing. Returns the number of rows changed.
function scrubBorrowersFromLog_(ids) {
  if (!ids || ids.length === 0) return 0;
  var wanted = {};
  ids.forEach(function (id) { wanted[String(id)] = true; });
  var sheet = sheetOrFail_('Log');
  var header = headerOf_(sheet);
  var opCol = header.indexOf('op');
  var dataCol = header.indexOf('data_json');
  var lastRow = sheet.getLastRow();
  if (opCol === -1 || dataCol === -1 || lastRow < 2) return 0;
  var ops = sheet.getRange(2, opCol + 1, lastRow - 1, 1).getDisplayValues();
  var data = sheet.getRange(2, dataCol + 1, lastRow - 1, 1).getDisplayValues();
  var changed = 0;
  for (var i = 0; i < ops.length; i++) {
    var key = BORROWER_LOG_OPS_[String(ops[i][0])];
    if (!key) continue;
    var parsed;
    try {
      parsed = JSON.parse(String(data[i][0]));
    } catch (e) {
      continue;
    }
    var b = parsed && typeof parsed === 'object' ? parsed[key] : null;
    if (!b || typeof b !== 'object' || !wanted[String(b.borrower_id)]) continue;
    if (String(b.name || '') === '' && String(b.contact || '') === '') continue;
    b.name = '';
    b.contact = '';
    var cell = sheet.getRange(i + 2, dataCol + 1);
    cell.setNumberFormat('@');
    cell.setValue(JSON.stringify(parsed));
    changed++;
  }
  return changed;
}

function deleteDailyTriggers_() {
  var removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyJob') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  return removed;
}

// Sheet menu: Wushu Assets > Install daily email. Safe to run again (keeps one trigger).
function installDailyTrigger() {
  deleteDailyTriggers_();
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(8).create();
  notify_('Daily email on', 'The daily check now runs every morning around 8 am.');
}

// Sheet menu: Wushu Assets > Install monthly email. Runs on the 1st of each month around 8 am.
// Replaces any daily timer (only one timer runs the check). Safe to run again.
function installMonthlyTrigger() {
  deleteDailyTriggers_();
  ScriptApp.newTrigger('dailyJob').timeBased().onMonthDay(1).atHour(8).create();
  notify_('Monthly email on', 'The check now runs on the 1st of every month around 8 am.');
}

function removeDailyTrigger() {
  var n = deleteDailyTriggers_();
  notify_('Email check off', n ? 'The scheduled check is turned off.' : 'The scheduled check was not on.');
}

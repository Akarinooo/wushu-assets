// One-time load of the tagging-day results (1 Dec 2026) into an empty Sheet.
// The Operations Director imports the filled seed.csv as a tab named "Seed" (tools/README.md),
// runs Wushu Assets > Check seed until there are no errors, then Wushu Assets > Load seed.
// Problems are listed in the "Seed issues" tab; nothing is loaded while any error is left.

var SEED_TAB_ = 'Seed';
var SEED_ISSUES_TAB_ = 'Seed issues';
var SEED_COLUMNS_ = ['row_kind', 'type_name', 'section', 'unit', 'tag', 'loanability', 'price_text',
  'first_inventory', 'storage', 'purpose', 'old_remark', 'result', 'condition', 'parts_missing', 'notes',
  'disposal_date', 'disposal_reason', 'count'];
var SEED_ISSUES_HEADER_ = ['Severity', 'Row', 'Tag', 'Problem', 'How to fix'];
var SEED_KINDS_ = ['listed', 'pending_disposal', 'disposed', 'reserved', 'found_not_listed'];
var SEED_TAGGED_KINDS_ = ['listed', 'pending_disposal', 'disposed', 'reserved'];
var SEED_SECTIONS_ = ['weapons', 'costumes', 'equipment'];
var SEED_UNITS_ = ['piece', 'pair', 'set'];
var SEED_CONDITIONS_ = ['ok', 'damaged', 'for_disposal'];
var SEED_BY_ = 'seed load';
var SEED_PENDING_REASON_ = 'Listed on the 2026 SMUSA disposal form (unsigned copy)';
var SEED_PAST_APPROVAL_REF_ = 'Disposal tab of the 2026 asset workbook (approved before this app)';
var SEED_DATE_FIX_ = 'Write the date as YYYY-MM-DD, like 2018-03-28. If many dates look like this, import seed.csv ' +
  'again with "Convert text to numbers, dates, and formulas" unticked.';

function seedIsDate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function seedIn_(list, v) {
  return list.indexOf(v) !== -1;
}

function seedIssue_(severity, row, tag, problem, fix) {
  return { severity: severity, row: row === '' || row === undefined ? '' : String(row),
    tag: tag ? Domain.shortTag(tag) : '', problem: problem, fix: fix };
}

// -> {issues, rows}. rows: [{row (Sheet row number), kind, v: {column: trimmed text}}], blank rows left out.
function seedReadRows_() {
  var sheet = SpreadsheetApp.getActive().getSheetByName(SEED_TAB_);
  if (!sheet) {
    return { rows: [], issues: [seedIssue_('Error', '', '', 'There is no "Seed" tab.',
      'Import seed.csv with File > Import (Insert new sheet), then rename the new tab to Seed.')] };
  }
  var values = sheet.getDataRange().getDisplayValues();
  var header = (values[0] || []).map(function (h) {
    return String(h).replace(/^/, '').trim().toLowerCase();
  });
  var missing = SEED_COLUMNS_.filter(function (c) { return header.indexOf(c) === -1; });
  if (missing.length > 0) {
    return { rows: [], issues: [seedIssue_('Error', 1, '', 'The Seed tab has no column ' + missing.join(', ') + '.',
      'Import the latest seed.csv again. Do not rename or delete its first row.')] };
  }
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var v = {};
    var any = false;
    SEED_COLUMNS_.forEach(function (c) {
      var cell = values[i][header.indexOf(c)];
      v[c] = cell === undefined || cell === null ? '' : String(cell).trim();
      if (v[c] !== '') any = true;
    });
    if (!any) continue;
    var kind = v.row_kind.toLowerCase();
    if (kind === 'found_not_listed') {
      var filled = SEED_COLUMNS_.some(function (c) { return c !== 'row_kind' && v[c] !== ''; });
      if (!filled) continue; // unused blank line from the paper sheet
    }
    rows.push({ row: i + 1, kind: kind, v: v });
  }
  return { rows: rows, issues: [] };
}

// Checks the rows against the current snapshot. -> {issues, plan}
// plan: {types: [{key, name, section, unit, loanability, price_text, storage, purpose, first_inventory}],
//        rows: [{row, kind, tag, typeKey, result, condition, count, v}], reserved: [tags]}
function seedAnalyse_(snap, read) {
  var issues = read.issues.slice();
  var plan = { types: [], rows: [], reserved: [] };
  if (issues.length > 0) return { issues: issues, plan: plan };

  if ((snap.items || []).length > 0) {
    issues.push(seedIssue_('Error', '', '', 'Already loaded: the Items tab is not empty.',
      'Load seed runs only once, on an empty Items tab. Nothing to do if the data is already in.'));
  }
  var checkTaken = (snap.items || []).length === 0;
  var settings = snap.settings || {};
  var noReserved = Object.assign({}, snap, { settings: Object.assign({}, settings, { reserved_tags: [] }) });
  var typeByKey = {};
  var tagRows = {};
  var missingTags = [];

  read.rows.forEach(function (r) {
    var v = r.v;
    var kind = r.kind;
    if (!seedIn_(SEED_KINDS_, kind)) {
      issues.push(seedIssue_('Error', r.row, '', v.row_kind === '' ? 'row_kind is blank.' : 'Unknown row_kind "' + v.row_kind + '".',
        'Use listed, pending_disposal, disposed, reserved or found_not_listed.'));
      return;
    }
    var p = { row: r.row, kind: kind, tag: '', typeKey: '', result: v.result.toLowerCase(),
      condition: v.condition.toLowerCase(), count: 0, v: v };
    var bad = false;

    if (seedIn_(SEED_TAGGED_KINDS_, kind)) {
      var n = Domain.normalizeTag(v.tag, settings);
      if (v.tag === '') {
        issues.push(seedIssue_('Error', r.row, '', 'The number (tag) is missing.', 'Write the full number, like SSU-WUSH-18-050.'));
        bad = true;
      } else if (!n.ok || /^NEW-/.test(n.tag)) {
        issues.push(seedIssue_('Error', r.row, '', 'The number "' + v.tag + '" is not valid' + (n.ok ? '' : ': ' + n.reason) + '.',
          'Write the full number, like SSU-WUSH-18-050.'));
        bad = true;
      } else {
        p.tag = n.tag;
        (tagRows[n.tag] = tagRows[n.tag] || []).push(p);
        // A reserved row may repeat a number already reserved in Settings (they are merged).
        var against = kind === 'reserved' ? noReserved : snap;
        if (checkTaken && Domain.isTagTaken(against, n.tag)) {
          issues.push(seedIssue_('Error', r.row, n.tag, 'This number is already used in the Sheet (Disposals tab or reserved numbers).',
            'Decide which is right and change or delete this row, or fix the Disposals tab or the reserved_tags setting.'));
          bad = true;
        }
      }
    }
    if (kind === 'reserved') {
      if (!bad) plan.reserved.push(p.tag);
      return;
    }

    if (kind === 'listed' && !seedIn_(['found', 'missing'], p.result)) {
      issues.push(seedIssue_('Error', r.row, p.tag, p.result === '' ? 'Not filled in.' : 'Result "' + v.result + '" is not found or missing.',
        'Write found or missing in the result column.'));
      bad = true;
    }
    if (kind === 'pending_disposal' && !seedIn_(['here', 'gone'], p.result)) {
      issues.push(seedIssue_('Error', r.row, p.tag, p.result === '' ? 'Not filled in.' : 'Result "' + v.result + '" is not here or gone.',
        'Write here (still in the store) or gone (already thrown away) in the result column.'));
      bad = true;
    }
    if (p.condition !== '' && !seedIn_(SEED_CONDITIONS_, p.condition)) {
      issues.push(seedIssue_('Error', r.row, p.tag, 'Condition "' + v.condition + '" is not valid.',
        'Write ok, damaged or for_disposal, or leave it blank (means ok).'));
      bad = true;
    }
    if (kind === 'found_not_listed') {
      if (!/^\d+$/.test(v.count) || Number(v.count) < 1) {
        issues.push(seedIssue_('Error', r.row, '', v.count === '' ? 'Count is missing.' : 'Count "' + v.count + '" is not a whole number.',
          'Write how many were found, like 2.'));
        bad = true;
      } else {
        p.count = Number(v.count);
      }
    }
    if (kind === 'disposed' && !seedIsDate_(v.disposal_date)) {
      issues.push(seedIssue_('Error', r.row, p.tag, v.disposal_date === '' ? 'Disposal date is missing.'
        : 'Disposal date "' + v.disposal_date + '" is not YYYY-MM-DD.', SEED_DATE_FIX_));
      bad = true;
    }

    if (v.type_name === '') {
      issues.push(seedIssue_('Error', r.row, p.tag, 'Type name is missing.',
        kind === 'found_not_listed' ? 'Write the type, using a name already in the file if it fits.' : 'Fill in type_name.'));
      bad = true;
    } else {
      var key = v.type_name.replace(/\s+/g, ' ').toLowerCase();
      p.typeKey = key;
      if (!typeByKey[key]) {
        // First row with this name introduces the type and gives its details.
        var t = { key: key, row: r.row, name: v.type_name.replace(/\s+/g, ' '), section: v.section.toLowerCase(),
          unit: v.unit.toLowerCase(), loanability: v.loanability, price_text: v.price_text, storage: v.storage,
          purpose: v.purpose, first_inventory: v.first_inventory, fromFound: kind === 'found_not_listed' };
        typeByKey[key] = t;
        plan.types.push(t);
        if (t.section !== '' && !seedIn_(SEED_SECTIONS_, t.section)) {
          issues.push(seedIssue_('Error', r.row, p.tag, 'Section "' + v.section + '" is not valid for the new type ' + t.name + '.',
            'Write weapons, costumes or equipment.'));
        }
        if (t.unit !== '' && !seedIn_(SEED_UNITS_, t.unit)) {
          issues.push(seedIssue_('Error', r.row, p.tag, 'Unit "' + v.unit + '" is not valid for the new type ' + t.name + '.',
            'Write piece, pair or set.'));
        }
        if (t.first_inventory !== '' && !seedIsDate_(t.first_inventory)) {
          issues.push(seedIssue_('Error', r.row, p.tag, 'First inventory date "' + t.first_inventory + '" of ' + t.name +
            ' is not YYYY-MM-DD.', SEED_DATE_FIX_));
        } else if (t.first_inventory === '') {
          issues.push(seedIssue_('Warning', r.row, p.tag, 'The type ' + t.name + ' has no first inventory date.',
            'Fine to leave. Add it in the Types tab later if you find it.'));
        }
      }
    }
    if (bad) return;

    if (kind === 'listed' && p.result === 'missing') missingTags.push(Domain.shortTag(p.tag));
    if (kind === 'pending_disposal' && p.result === 'gone') {
      issues.push(seedIssue_('Warning', r.row, p.tag,
        'Thrown away before approval: they stay on the list as missing until the disposal is approved.',
        'Nothing to fix here. Finish the disposal steps in the app.'));
    }
    if (kind === 'found_not_listed') {
      var newType = typeByKey[p.typeKey] && typeByKey[p.typeKey].fromFound && typeByKey[p.typeKey].row === r.row;
      issues.push(seedIssue_('Warning', r.row, '', 'Becomes ' + p.count + (p.count === 1 ? ' NEW item' : ' NEW items') +
        ' of ' + (newType ? 'a new type "' + v.type_name + '"' : v.type_name) + '.',
        'Tag ' + (p.count === 1 ? 'it' : 'them') + ' within 7 days and enter the numbers in the app.' +
        (newType ? ' Check the type name if you meant an existing type.' : '')));
    }
    plan.rows.push(p);
  });

  Object.keys(tagRows).forEach(function (tag) {
    var list = tagRows[tag];
    if (list.length < 2) return;
    list.forEach(function (p) {
      var others = list.filter(function (o) { return o !== p; }).map(function (o) {
        return 'row ' + o.row + ' (' + o.kind + (o.v.type_name ? ' ' + o.v.type_name : '') + ')';
      });
      issues.push(seedIssue_('Error', p.row, tag, 'This number is also on ' + others.join(', ') + '.',
        'Decide which is right and change or delete the other row.'));
    });
  });

  if (missingTags.length > 0) {
    issues.push(seedIssue_('Warning', '', '', missingTags.length + (missingTags.length === 1 ? ' item is' : ' items are') +
      ' marked missing: ' + missingTags.join(', ') + '.',
      'They stay on the list as missing until a disposal (lost) is approved. Check the result column if any was a mistake.'));
  }
  return { issues: issues, plan: plan };
}

function seedWriteIssues_(issues) {
  var ss = SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName(SEED_ISSUES_TAB_) || ss.insertSheet(SEED_ISSUES_TAB_);
  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(sheet.getLastColumn(), SEED_ISSUES_HEADER_.length);
  if (lastRow > 0) sheet.getRange(1, 1, lastRow, lastCol).clearContent();
  var ordered = issues.filter(function (i) { return i.severity === 'Error'; })
    .concat(issues.filter(function (i) { return i.severity !== 'Error'; }));
  var rows = [SEED_ISSUES_HEADER_.slice()].concat(ordered.map(function (i) {
    return [i.severity, i.row, i.tag, i.problem, i.fix];
  }));
  ensureRows_(sheet, rows.length);
  var range = sheet.getRange(1, 1, rows.length, SEED_ISSUES_HEADER_.length);
  range.setNumberFormat('@');
  range.setValues(rows.map(function (r) { return r.map(cellText_); }));
  sheet.getRange(1, 1, 1, SEED_ISSUES_HEADER_.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

function seedCount_(issues, severity) {
  return issues.filter(function (i) { return i.severity === severity; }).length;
}

function seedPlural_(n, word) {
  return n + ' ' + word + (n === 1 ? '' : 's');
}

// Reads, checks and writes the Seed issues tab. -> {issues, plan, errors, warnings, snap}
function seedCheck_() {
  var snap = readSnapshot();
  var result = seedAnalyse_(snap, seedReadRows_());
  seedWriteIssues_(result.issues);
  result.errors = seedCount_(result.issues, 'Error');
  result.warnings = seedCount_(result.issues, 'Warning');
  result.snap = snap;
  return result;
}

// Sheet menu: Wushu Assets > Check seed.
function checkSeed() {
  var r;
  try {
    r = seedCheck_();
  } catch (err) {
    notify_('Check seed', 'Could not check: ' + (err && err.message ? err.message : String(err)));
    return { ok: false, errors: -1, warnings: 0 };
  }
  var msg = seedPlural_(r.errors, 'error') + ', ' + seedPlural_(r.warnings, 'warning') + '.\n\n' +
    (r.errors > 0 ? 'Fix the errors in the Seed tab (see the Seed issues tab), then check again.'
      : 'Ready to load. Read the warnings in the Seed issues tab, then use Wushu Assets > Load seed.');
  notify_('Check seed', msg);
  return { ok: r.errors === 0, errors: r.errors, warnings: r.warnings };
}

function seedApply_(snap, counter, now, op, data) {
  counter.n += 1;
  return Domain.applyOp(snap, { op_id: 'seed-' + counter.n, at: now, by: SEED_BY_, op: op, data: data }, now);
}

// Builds the new snapshot from a checked plan. Throws (nothing written) if any row breaks a rule.
// -> {snap, counts}
function seedBuild_(snap0, plan, now) {
  var today = Domain.sgDate(now);
  var counter = { n: 0 };
  var reserved = [];
  (snap0.settings.reserved_tags || []).concat(plan.reserved).forEach(function (t) {
    var n = Domain.normalizeTag(t, snap0.settings);
    var tag = n.ok ? n.tag : String(t).trim().toUpperCase();
    if (tag !== '' && reserved.indexOf(tag) === -1) reserved.push(tag);
  });
  var snap = Object.assign({}, snap0, { settings: Object.assign({}, snap0.settings, { reserved_tags: reserved }) });

  var typeIds = {};
  var existingTypes = snap.types || [];
  existingTypes.forEach(function (t) {
    typeIds[String(t.name || '').replace(/\s+/g, ' ').trim().toLowerCase()] = String(t.type_id);
  });
  var order = existingTypes.length;
  var typesCreated = 0;
  plan.types.forEach(function (t) {
    if (typeIds[t.key]) return;
    order += 1;
    var id = Utilities.getUuid();
    snap = seedApply_(snap, counter, now, 'type.upsert', { type: {
      type_id: id, name: t.name, section: t.section || 'weapons', unit: t.unit || 'piece',
      loanability: t.loanability, price_text: t.price_text, storage: t.storage, purpose: t.purpose,
      first_inventory: t.first_inventory, remark_override: '', order: String(order) } });
    typeIds[t.key] = id;
    typesCreated += 1;
  });

  var counts = { types: typesCreated, items: 0, missing: 0, pending: 0, past_disposals: 0, new_items: 0,
    reserved: plan.reserved.length };
  var pastItems = [];
  var pastDisposals = [];

  plan.rows.forEach(function (p) {
    var v = p.v;
    var typeId = typeIds[p.typeKey];
    if (p.kind === 'listed' || p.kind === 'pending_disposal') {
      var pending = p.kind === 'pending_disposal';
      var location = (pending ? p.result === 'gone' : p.result === 'missing') ? 'missing' : 'store';
      snap = seedApply_(snap, counter, now, 'item.create', { item: {
        tag: p.tag, type_id: typeId, location: location,
        condition: pending ? 'for_disposal' : (p.condition || 'ok'),
        parts_missing: v.parts_missing, notes: v.notes, price_text: v.price_text } });
      counts.items += 1;
      if (location === 'missing') counts.missing += 1;
      if (pending) {
        snap = seedApply_(snap, counter, now, 'disposal.update', { tag: p.tag, step: 'reason', at: now, reason: SEED_PENDING_REASON_ });
        snap = seedApply_(snap, counter, now, 'disposal.update', { tag: p.tag, step: 'form_filled', at: now });
        counts.pending += 1;
      }
    } else if (p.kind === 'disposed') {
      // Approved before this app: no disposal photos exist, so Domain's disposed rule cannot be met.
      // Written directly, after the same number checks item.create makes.
      if (Domain.isTagTaken(snap, p.tag) || pastItems.some(function (i) { return i.tag === p.tag; })) {
        throw new Error(Domain.shortTag(p.tag) + ' is already taken.');
      }
      var item = {};
      SCHEMA.Items.forEach(function (f) { item[f] = ''; });
      Object.assign(item, { tag: p.tag, type_id: typeId, location: 'disposed', condition: p.condition || 'for_disposal',
        parts_missing: v.parts_missing, notes: v.notes, price_text: v.price_text,
        created_at: now, updated_at: now, updated_by: SEED_BY_ });
      pastItems.push(item);
      var d = v.disposal_date;
      pastDisposals.push({ tag: p.tag, reason: v.disposal_reason, form_filled_at: d, manager_signed_at: d, sent_at: d,
        approved_at: d, approval_ref: SEED_PAST_APPROVAL_REF_, disposed_at: d, by: SEED_BY_ });
      counts.past_disposals += 1;
    } else if (p.kind === 'found_not_listed') {
      for (var i = 0; i < p.count; i++) {
        snap = seedApply_(snap, counter, now, 'item.create', { item: {
          tag: Domain.nextTempId(snap), type_id: typeId, location: 'store', condition: p.condition || 'ok',
          parts_missing: v.parts_missing, notes: 'Found on tagging day' + (v.notes ? ': ' + v.notes : ''),
          price_text: v.price_text, received_date: today } });
        counts.new_items += 1;
      }
    }
  });

  if (pastItems.length > 0) {
    snap = Object.assign({}, snap, {
      items: (snap.items || []).concat(pastItems),
      disposals: (snap.disposals || []).concat(pastDisposals)
    });
  }
  return { snap: snap, counts: counts };
}

// Consistency check of a snapshot after the load. Throws with a plain message if something is off.
function seedSelfCheck_(snap, expectedItems) {
  var seen = {};
  (snap.items || []).forEach(function (i) {
    var t = String(i.tag).toUpperCase();
    if (seen[t]) throw new Error('The number ' + Domain.shortTag(t) + ' is on two items.');
    seen[t] = true;
  });
  if ((snap.items || []).length !== expectedItems) {
    throw new Error('Expected ' + expectedItems + ' items but found ' + (snap.items || []).length + '.');
  }
  (snap.disposals || []).forEach(function (d) {
    if (!seen[String(d.tag).toUpperCase()]) throw new Error('Disposal ' + Domain.shortTag(d.tag) + ' has no item.');
  });
  Domain.buildAssetsLayout(snap, {});
  Domain.buildDisposalLayout(snap);
}

function seedWriteReserved_(tags) {
  var sheet = sheetOrFail_('Settings');
  var value = JSON.stringify(tags);
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var keys = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0]).trim() === 'reserved_tags') {
        var cell = sheet.getRange(i + 2, 2);
        cell.setNumberFormat('@');
        cell.setValue(value);
        return;
      }
    }
  }
  var row = Math.max(lastRow, 1) + 1;
  ensureRows_(sheet, row);
  var range = sheet.getRange(row, 1, 1, 2);
  range.setNumberFormat('@');
  range.setValues([['reserved_tags', value]]);
}

function seedLoadMessage_(c) {
  return 'Loaded ' + seedPlural_(c.types, 'type') + ', ' + seedPlural_(c.items, 'item') + ' (' + c.missing + ' missing), ' +
    c.pending + ' pending disposal, ' + seedPlural_(c.past_disposals, 'past disposal') + ', ' +
    c.new_items + (c.new_items === 1 ? ' new item' : ' new items') + ' to tag.';
}

// Sheet menu: Wushu Assets > Load seed. -> {ok, counts?, errors, warnings, reason?}
function loadSeed() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) {
    notify_('Load seed', 'The app is busy syncing. Try again in a minute.');
    return { ok: false, code: 'busy' };
  }
  var out;
  try {
    out = loadSeedLocked_();
  } catch (err) {
    out = { ok: false, reason: 'Nothing loaded: ' + (err && err.message ? err.message : String(err)) };
  } finally {
    lock.releaseLock();
  }
  notify_('Load seed', out.message || out.reason);
  return out;
}

function loadSeedLocked_() {
  resetLogIndex_();
  var check = seedCheck_();
  if (check.errors > 0) {
    return { ok: false, errors: check.errors, warnings: check.warnings,
      reason: 'Nothing loaded. ' + seedPlural_(check.errors, 'error') + ', ' + seedPlural_(check.warnings, 'warning') +
        '.\n\nFix the errors in the Seed tab (see the Seed issues tab), then try again.' };
  }
  var snap0 = check.snap;
  var now = new Date().toISOString();
  var built = seedBuild_(snap0, check.plan, now);
  var c = built.counts;
  var expected = c.items + c.past_disposals + c.new_items;
  seedSelfCheck_(built.snap, expected); // before writing: a failure leaves the Sheet untouched

  writeChangedTables(snap0, built.snap);
  seedWriteReserved_(built.snap.settings.reserved_tags);
  appendLog([['seed-load-' + Utilities.getUuid(), now, SEED_BY_, 'seed.load', '', JSON.stringify(c),
    JSON.stringify({ ok: true, reason: '', warning: '' })]]);

  var message = seedLoadMessage_(c);
  try {
    seedSelfCheck_(readSnapshot(), expected);
  } catch (err) {
    message += '\n\nThe check after loading found a problem: ' + (err && err.message ? err.message : String(err)) +
      ' Look at the Items tab before using the app.';
    return { ok: false, counts: c, errors: 0, warnings: check.warnings, message: message, reason: message };
  }
  if (check.warnings > 0) {
    message += '\n\n' + seedPlural_(check.warnings, 'warning') + (check.warnings === 1 ? ' is' : ' are') +
      ' listed in the Seed issues tab.';
  }
  return { ok: true, counts: c, errors: 0, warnings: check.warnings, message: message };
}

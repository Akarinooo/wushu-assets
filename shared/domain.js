var Domain = (function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------

  var DEFAULT_PREFIX = 'SSU-WUSH';
  var TABLES = ['types', 'items', 'loans', 'borrowers', 'stockChecks', 'stockScans',
    'disposals', 'photos', 'exports'];
  var SECTIONS = ['weapons', 'costumes', 'equipment'];
  var UNITS = ['piece', 'pair', 'set'];
  var CONDITIONS = ['ok', 'damaged', 'for_disposal'];
  var SCAN_KINDS = ['listed', 'unlisted', 'unmarked'];
  var PHOTO_KINDS = ['condition', 'damage', 'disposal', 'evidence'];
  var DISPOSAL_STEPS = ['reason', 'form_filled', 'manager_signed', 'sent', 'approved'];
  var DISPOSAL_LABELS = {
    reason: 'Reason and photos',
    form_filled: 'Form filled',
    manager_signed: 'Club Manager signed',
    sent: 'Sent to SSU Ops',
    approved: 'Approval received'
  };
  var DISPOSAL_FIELDS = {
    form_filled: 'form_filled_at',
    manager_signed: 'manager_signed_at',
    sent: 'sent_at',
    approved: 'approved_at'
  };
  var ITEM_UPDATE_FIELDS = ['condition', 'parts_missing', 'notes', 'location', 'vendor',
    'price_text', 'aem_ref', 'form1000_sent_date', 'received_date'];
  var ASSETS_COLS = 11;
  var DISPOSAL_HEADER = ['Item', 'Quantity', 'Contents/Remarks', 'Date of First Inventory',
    'Date of Disposal', 'Asset Identification No.', 'Vendor/Brand/Product Model No.',
    'Approximate Price', 'Storage Location', 'Reason for Disposal'];
  var LONG_PENDING_DAYS = 14;
  var SG_OFFSET_MS = 8 * 3600 * 1000;
  var DAY_MS = 86400000;

  // ---------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------

  function str(v) {
    return v === undefined || v === null ? '' : String(v);
  }

  function table(snapshot, name) {
    var t = snapshot && snapshot[name];
    return Array.isArray(t) ? t : [];
  }

  function withTables(snapshot, changes) {
    return Object.assign({}, snapshot, changes);
  }

  function replaceWhere(rows, pred, fn) {
    return rows.map(function (r) { return pred(r) ? fn(r) : r; });
  }

  function settingsOf(snapshot) {
    var s = (snapshot && snapshot.settings) || {};
    var reserved = s.reserved_tags;
    if (typeof reserved === 'string') {
      reserved = reserved.split(/[,\n;]/).map(function (x) { return x.trim(); })
        .filter(function (x) { return x !== ''; });
    }
    if (!Array.isArray(reserved)) reserved = [];
    var deadline = Number(s.tag_deadline_days);
    var retention = Number(s.retention_months);
    return {
      tag_prefix: str(s.tag_prefix).trim() || DEFAULT_PREFIX,
      tag_deadline_days: s.tag_deadline_days === '' || s.tag_deadline_days === undefined ||
        s.tag_deadline_days === null || isNaN(deadline) ? 7 : deadline,
      retention_months: s.retention_months === '' || s.retention_months === undefined ||
        s.retention_months === null || isNaN(retention) ? 6 : retention,
      reserved_tags: reserved,
      email_to: str(s.email_to)
    };
  }

  function contains(list, v) {
    return list.indexOf(v) !== -1;
  }

  function pad(n, width) {
    var s = String(n);
    while (s.length < width) s = '0' + s;
    return s;
  }

  // ---------------------------------------------------------------------------
  // Dates (all UTC arithmetic; Singapore calendar date = UTC + 8h)
  // ---------------------------------------------------------------------------

  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

  function isDateString(s) {
    var m = DATE_RE.exec(str(s));
    if (!m) return false;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  // Singapore calendar date (YYYY-MM-DD) of a timestamp or date string; '' if unparseable.
  function sgDate(value) {
    var s = str(value).trim();
    if (s === '') return '';
    if (isDateString(s)) return s;
    var ms = Date.parse(s);
    if (isNaN(ms)) return '';
    return new Date(ms + SG_OFFSET_MS).toISOString().slice(0, 10);
  }

  function dayNumber(date) {
    var m = DATE_RE.exec(date);
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS;
  }

  function daysBetween(fromDate, toDate) {
    return dayNumber(toDate) - dayNumber(fromDate);
  }

  function addDays(date, n) {
    return new Date((dayNumber(date) + n) * DAY_MS).toISOString().slice(0, 10);
  }

  function subtractMonths(date, months) {
    var m = DATE_RE.exec(date);
    var y = +m[1];
    var mo = +m[2] - 1 - months;
    var d = +m[3];
    var first = new Date(Date.UTC(y, mo, 1));
    var lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, lastDay)))
      .toISOString().slice(0, 10);
  }

  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // "01 Dec 2026" (Singapore date); '' if unparseable.
  function formatDayMonYear(value) {
    var d = sgDate(value);
    if (d === '') return '';
    return d.slice(8, 10) + ' ' + MONTH_NAMES[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4);
  }

  function formatDMY(value) {
    var d = sgDate(value);
    if (d === '') return '';
    return d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
  }

  // ---------------------------------------------------------------------------
  // Tags
  // ---------------------------------------------------------------------------

  var TAG_HINT = 'Type the number like 18-050';

  function escapeRegex(s) {
    return s.replace(/[.*+^${}()|[\]\\]/g, '\\$&').replace(/\?/g, '\\?');
  }

  function prefixRegex(prefix) {
    var parts = prefix.toUpperCase().split(/[- ]+/).filter(function (p) { return p !== ''; })
      .map(escapeRegex);
    return new RegExp('^' + parts.join('[- ]*') + '[- ]*');
  }

  function normalizeTag(input, settings) {
    var prefix = settingsOf({ settings: settings || {} }).tag_prefix.toUpperCase();
    var s = str(input).trim().toUpperCase().replace(/\s+/g, ' ').replace(/ *- */g, '-');
    if (s === '') return { ok: false, tag: '', reason: TAG_HINT };

    var m = /^NEW[- ]*(\d{1,3})$/.exec(s);
    if (m) {
      var tn = parseInt(m[1], 10);
      if (tn < 1) return { ok: false, tag: '', reason: 'NEW numbers start at 1, like NEW-01' };
      return { ok: true, tag: 'NEW-' + pad(tn, 2), reason: '' };
    }

    var pre = prefixRegex(prefix).exec(s);
    var rest = s;
    if (pre && pre[0] !== '') {
      rest = s.slice(pre[0].length);
    } else if (/^[A-Z]/.test(s) && !/^\d/.test(s)) {
      return { ok: false, tag: '', reason: TAG_HINT };
    }

    var year;
    var num;
    var suffix = '';
    m = /^(\d{2})[- ](\d{1,3})(?:[- ]*([A-Z]+))?$/.exec(rest);
    if (!m) m = /^(\d{2})(\d{3})(?:[- ]*([A-Z]+))?$/.exec(rest);
    if (m) {
      year = m[1];
      num = parseInt(m[2], 10);
      suffix = m[3] || '';
    } else {
      if (/^\d{3,}[- ]\d/.test(rest)) return { ok: false, tag: '', reason: 'Year must be 2 digits, like 18-050' };
      if (/^\d{2}[- ]\d{4,}/.test(rest)) return { ok: false, tag: '', reason: 'Number must be 1 to 3 digits, like 18-050' };
      if (/^\d+$/.test(rest)) return { ok: false, tag: '', reason: 'Type 2-digit year and 3-digit number, like 18-050' };
      return { ok: false, tag: '', reason: TAG_HINT };
    }
    if (suffix !== '' && suffix !== 'SF') return { ok: false, tag: '', reason: 'Only SF can follow the number, like 18-001-SF' };
    if (num < 1) return { ok: false, tag: '', reason: 'Number cannot be 000' };
    return { ok: true, tag: prefix + '-' + year + '-' + pad(num, 3) + (suffix ? '-' + suffix : ''), reason: '' };
  }

  function parseTag(tag) {
    var s = str(tag).trim().toUpperCase();
    var m = /^NEW-(\d+)$/.exec(s);
    if (m) return { isTemp: true, number: parseInt(m[1], 10) };
    m = /-(\d{2})-(\d{3})(-SF)?$/.exec(s);
    if (!m) return null;
    return { year: m[1], number: parseInt(m[2], 10), suffix: m[3] ? 'SF' : '', isTemp: false };
  }

  function shortTag(tag) {
    var p = parseTag(tag);
    if (!p) return str(tag);
    if (p.isTemp) return 'NEW-' + pad(p.number, 2);
    return p.year + '-' + pad(p.number, 3) + (p.suffix ? '-' + p.suffix : '');
  }

  function isTemp(tag) {
    return /^NEW-/i.test(str(tag));
  }

  // Sort key: real tags by year, number, suffix; NEW ids after them.
  function compareTags(a, b) {
    var pa = parseTag(a);
    var pb = parseTag(b);
    function key(p, raw) {
      if (!p) return [3, 0, 0, str(raw)];
      if (p.isTemp) return [2, 0, p.number, ''];
      return [1, parseInt(p.year, 10), p.number, p.suffix];
    }
    var ka = key(pa, a);
    var kb = key(pb, b);
    for (var i = 0; i < 4; i++) {
      if (ka[i] < kb[i]) return -1;
      if (ka[i] > kb[i]) return 1;
    }
    return 0;
  }

  function canonicalTag(tag, settings) {
    var r = normalizeTag(tag, settings);
    return r.ok ? r.tag : str(tag).trim().toUpperCase();
  }

  function takenTags(snapshot) {
    var settings = (snapshot && snapshot.settings) || {};
    var all = [];
    table(snapshot, 'items').forEach(function (i) { all.push(str(i.tag).toUpperCase()); });
    table(snapshot, 'disposals').forEach(function (d) { all.push(str(d.tag).toUpperCase()); });
    settingsOf(snapshot).reserved_tags.forEach(function (t) { all.push(canonicalTag(t, settings)); });
    return all;
  }

  function isTagTaken(snapshot, tag) {
    var t = canonicalTag(tag, (snapshot && snapshot.settings) || {});
    return contains(takenTags(snapshot), t);
  }

  function nextFreeTag(snapshot, yy) {
    var year = pad(parseInt(str(yy), 10), 2);
    var max = 0;
    takenTags(snapshot).forEach(function (t) {
      var p = parseTag(t);
      if (p && !p.isTemp && p.year === year && p.number > max) max = p.number;
    });
    if (max >= 999) return null;
    return settingsOf(snapshot).tag_prefix.toUpperCase() + '-' + year + '-' + pad(max + 1, 3);
  }

  function nextTempId(snapshot) {
    var max = 0;
    table(snapshot, 'items').forEach(function (i) {
      var p = parseTag(i.tag);
      if (p && p.isTemp && p.number > max) max = p.number;
    });
    return 'NEW-' + pad(max + 1, 2);
  }

  // ---------------------------------------------------------------------------
  // SSU rules
  // ---------------------------------------------------------------------------

  function cents(v) {
    var n = Number(v);
    return isNaN(n) ? 0 : Math.round(n * 100);
  }

  function tagRequirement(input) {
    var o = input || {};
    var unit = cents(o.unitPrice);
    var qty = o.quantity === undefined || o.quantity === '' || o.quantity === null ? 1 : Number(o.quantity);
    if (isNaN(qty) || qty < 0) qty = 0;
    var total = unit * qty;
    var life = Number(o.lifeYears);
    if (isNaN(life)) life = 0;
    var reasons = [];
    var needsTag = false;
    var shareOneTag = false;
    if (unit >= 5000) {
      needsTag = true;
      reasons.push('Costs $50 or more each, so each piece needs its own tag.');
    } else if (life >= 1) {
      needsTag = true;
      reasons.push('Lasts 1 year or more, so it needs a tag.');
    }
    if (unit < 5000 && total >= 25000) {
      needsTag = true;
      shareOneTag = true;
      reasons.push('Bulk buy of $250 or more at under $50 each, so the batch may share one tag.');
    }
    var needsForm1000 = unit >= 100000 || total >= 100000;
    if (needsForm1000) reasons.push('$1000 or more, so the $1000 SSU Asset Tagging Form is needed.');
    if (!needsTag) reasons.push('Under $50 and lasts less than 1 year, so no tag is needed.');
    return { needsTag: needsTag, shareOneTag: shareOneTag, needsForm1000: needsForm1000, reasons: reasons };
  }

  function disposalRow(snapshot, tag) {
    var t = str(tag).toUpperCase();
    var rows = table(snapshot, 'disposals');
    for (var i = 0; i < rows.length; i++) {
      if (str(rows[i].tag).toUpperCase() === t) return rows[i];
    }
    return null;
  }

  function stepDone(row, key) {
    if (!row) return false;
    if (key === 'reason') return str(row.reason).trim() !== '';
    return str(row[DISPOSAL_FIELDS[key]]) !== '';
  }

  function disposalReadiness(snapshot, tag) {
    var row = disposalRow(snapshot, tag);
    var t = str(tag).toUpperCase();
    var photoCount = table(snapshot, 'photos').filter(function (p) {
      return str(p.tag).toUpperCase() === t && p.kind === 'disposal';
    }).length;
    var steps = DISPOSAL_STEPS.map(function (key) {
      return {
        key: key,
        label: DISPOSAL_LABELS[key],
        done: stepDone(row, key),
        at: row && key !== 'reason' ? str(row[DISPOSAL_FIELDS[key]]) : ''
      };
    });
    var missing = steps.filter(function (s) { return !s.done; }).map(function (s) { return s.label; });
    var hasRef = !!row && str(row.approval_ref).trim() !== '';
    if (photoCount < 1) missing.push('At least 1 disposal photo');
    if (!hasRef) missing.push('Approval reference');
    return {
      steps: steps,
      photoCount: photoCount,
      canMarkDisposed: missing.length === 0,
      missing: missing
    };
  }

  // ---------------------------------------------------------------------------
  // Status and queries
  // ---------------------------------------------------------------------------

  function findItem(snapshot, tag) {
    var t = str(tag).toUpperCase();
    var rows = table(snapshot, 'items');
    for (var i = 0; i < rows.length; i++) {
      if (str(rows[i].tag).toUpperCase() === t) return rows[i];
    }
    return null;
  }

  function findBy(rows, field, value) {
    for (var i = 0; i < rows.length; i++) {
      if (str(rows[i][field]) === str(value)) return rows[i];
    }
    return null;
  }

  function openLoan(snapshot, tag) {
    var t = str(tag).toUpperCase();
    var best = null;
    table(snapshot, 'loans').forEach(function (l) {
      if (str(l.tag).toUpperCase() !== t || str(l.returned_at) !== '') return;
      if (!best || str(l.out_at) >= str(best.out_at)) best = l;
    });
    return best;
  }

  function itemStatus(snapshot, item, now) {
    var settings = settingsOf(snapshot);
    var today = sgDate(now);
    var loan = openLoan(snapshot, item.tag);
    var disposed = item.location === 'disposed';
    var location = disposed ? 'disposed' : item.location === 'missing' ? 'missing' : loan ? 'on_loan' : 'store';
    var drow = disposalRow(snapshot, item.tag);
    var pendingDisposal = !disposed && (item.condition === 'for_disposal' || (!!drow && str(drow.disposed_at) === ''));
    var awaitingTag = !disposed && isTemp(item.tag);
    var tagDueDate = '';
    var tagOverdue = false;
    var tagDueSoon = false;
    if (awaitingTag && isDateString(item.received_date)) {
      tagDueDate = addDays(item.received_date, settings.tag_deadline_days);
      if (today !== '') {
        tagOverdue = today > tagDueDate;
        tagDueSoon = !tagOverdue && daysBetween(today, tagDueDate) <= 2;
      }
    }
    var overdue = !disposed && !!loan && isDateString(loan.due_date) && today !== '' && today > loan.due_date;
    return {
      location: location,
      condition: str(item.condition) || 'ok',
      overdue: overdue,
      pendingDisposal: pendingDisposal,
      awaitingTag: awaitingTag,
      tagDueDate: tagDueDate,
      tagOverdue: tagOverdue,
      tagDueSoon: tagDueSoon
    };
  }

  function hasIssue(st) {
    return st.location === 'missing' || st.condition === 'damaged' || st.pendingDisposal ||
      st.awaitingTag || st.tagOverdue;
  }

  function summary(snapshot, now) {
    var out = {
      inStore: 0, onLoan: 0, overdue: 0, issues: 0,
      breakdown: { missing: 0, damaged: 0, pendingDisposal: 0, awaitingTag: 0, tagOverdue: 0 }
    };
    table(snapshot, 'items').forEach(function (item) {
      var st = itemStatus(snapshot, item, now);
      if (st.location === 'disposed') return;
      if (st.location === 'store') out.inStore++;
      if (st.location === 'on_loan') out.onLoan++;
      if (st.overdue) out.overdue++;
      if (st.location === 'missing') out.breakdown.missing++;
      if (st.condition === 'damaged') out.breakdown.damaged++;
      if (st.pendingDisposal) out.breakdown.pendingDisposal++;
      if (st.awaitingTag) out.breakdown.awaitingTag++;
      if (st.tagOverdue) out.breakdown.tagOverdue++;
      if (hasIssue(st)) out.issues++;
    });
    return out;
  }

  function orderedTypes(snapshot) {
    return table(snapshot, 'types').slice().sort(function (a, b) {
      var oa = str(a.order) === '' || isNaN(Number(a.order)) ? Infinity : Number(a.order);
      var ob = str(b.order) === '' || isNaN(Number(b.order)) ? Infinity : Number(b.order);
      if (oa !== ob) return oa < ob ? -1 : 1;
      var na = str(a.name).toLowerCase();
      var nb = str(b.name).toLowerCase();
      return na < nb ? -1 : na > nb ? 1 : 0;
    });
  }

  function byTag(a, b) {
    return compareTags(a.item ? a.item.tag : a.tag, b.item ? b.item.tag : b.tag);
  }

  function listItems(snapshot, filter, now) {
    var f = filter || 'all';
    var groups = {};
    table(snapshot, 'items').forEach(function (item) {
      var st = itemStatus(snapshot, item, now);
      if (st.location === 'disposed') return;
      if (f === 'store' && st.location !== 'store') return;
      if (f === 'loan' && st.location !== 'on_loan') return;
      if (f === 'issues' && !hasIssue(st)) return;
      var key = str(item.type_id);
      (groups[key] = groups[key] || []).push({ item: item, status: st });
    });
    var out = [];
    orderedTypes(snapshot).forEach(function (type) {
      var rows = groups[str(type.type_id)];
      if (rows && rows.length) out.push({ type: type, rows: rows.sort(byTag) });
      delete groups[str(type.type_id)];
    });
    var orphans = [];
    Object.keys(groups).forEach(function (k) { orphans = orphans.concat(groups[k]); });
    if (orphans.length) out.push({ type: null, rows: orphans.sort(byTag) });
    return out;
  }

  // Query words: digit groups (spaces and '-' ignored) are joined into one number that must appear in
  // the short tag (in a row, or else in order with gaps: "183" finds 18-003); every other word must
  // appear in the type name or the short tag, in any order ("gui dao", "new 3").
  function search(snapshot, query, now, limit) {
    var q = str(query).trim().toLowerCase();
    if (q === '') return [];
    var tokens = q.replace(/-/g, ' ').replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2')
      .split(/\s+/).filter(function (t) { return t !== ''; });
    var digits = '';
    var words = [];
    tokens.forEach(function (t) {
      if (/^\d+$/.test(t)) digits += t;
      else words.push(t);
    });
    if (digits === '' && !words.length) return [];
    var typeNames = {};
    table(snapshot, 'types').forEach(function (t) { typeNames[str(t.type_id)] = str(t.name).toLowerCase(); });
    function inOrder(needle, hay) {
      var j = 0;
      for (var i = 0; i < hay.length && j < needle.length; i++) if (hay.charAt(i) === needle.charAt(j)) j++;
      return j === needle.length;
    }
    var exact = [];
    var loose = [];
    table(snapshot, 'items').forEach(function (item) {
      var short = shortTag(item.tag).toLowerCase();
      var name = str(typeNames[str(item.type_id)]);
      for (var w = 0; w < words.length; w++) {
        if (name.indexOf(words[w]) === -1 && short.indexOf(words[w]) === -1) return;
      }
      var tagDigits = short.replace(/\D/g, '');
      if (digits === '' || tagDigits.indexOf(digits) !== -1) exact.push(item);
      else if (inOrder(digits, tagDigits)) loose.push(item);
    });
    var hits = (exact.length ? exact : loose).map(function (item) {
      return { item: item, status: itemStatus(snapshot, item, now) };
    });
    hits.sort(function (a, b) {
      var da = a.status.location === 'disposed' ? 1 : 0;
      var db = b.status.location === 'disposed' ? 1 : 0;
      if (da !== db) return da - db;
      return byTag(a, b);
    });
    var max = Number(limit) > 0 ? Math.floor(Number(limit)) : 20;
    return hits.slice(0, max);
  }

  function isTicked(snapshot, checkId, tag) {
    return table(snapshot, 'stockScans').some(function (s) {
      return str(s.check_id) === str(checkId) && s.kind === 'listed' && sameTag(s.tag, tag);
    });
  }

  // Items of a type not yet ticked in a stock check: real tags only (no NEW ids), not disposed, by tag.
  function untickedOfType(snapshot, checkId, typeId) {
    return table(snapshot, 'items').filter(function (i) {
      return str(i.type_id) === str(typeId) && i.location !== 'disposed' && !isTemp(i.tag) &&
        parseTag(i.tag) !== null && !isTicked(snapshot, checkId, i.tag) &&
        !openLoan(snapshot, i.tag); // an item on loan is not in the store, so never suggest its number
    }).sort(function (a, b) { return compareTags(a.tag, b.tag); });
  }

  // Lowest unticked tag of that type in that check, or null.
  function nextUnticked(snapshot, checkId, typeId) {
    var rows = untickedOfType(snapshot, checkId, typeId);
    return rows.length ? rows[0].tag : null;
  }

  function reconcileStockCheck(snapshot, checkId) {
    var scans = table(snapshot, 'stockScans').filter(function (s) { return str(s.check_id) === str(checkId); });
    var listed = {};
    scans.forEach(function (s) { if (s.kind === 'listed') listed[str(s.tag).toUpperCase()] = true; });
    var out = { found: [], onLoan: [], possiblyMissing: [], unlisted: [], unmarked: [] };
    table(snapshot, 'items').filter(function (i) { return i.location !== 'disposed'; })
      .sort(function (a, b) { return compareTags(a.tag, b.tag); })
      .forEach(function (item) {
        var t = str(item.tag).toUpperCase();
        if (listed[t]) out.found.push(item.tag);
        else if (openLoan(snapshot, item.tag)) out.onLoan.push(item.tag);
        else out.possiblyMissing.push(item.tag);
      });
    out.unlisted = scans.filter(function (s) { return s.kind === 'unlisted'; });
    out.unmarked = scans.filter(function (s) { return s.kind === 'unmarked'; });
    return out;
  }

  // The stock check started last (finished or not), or null.
  function latestStartedCheck(snapshot) {
    var best = null;
    table(snapshot, 'stockChecks').forEach(function (c) {
      if (!best || str(c.started_at) >= str(best.started_at)) best = c;
    });
    return best;
  }

  var LEFTOVER_REASON = 'No tick and no photo. Probably left behind after a correction.';

  // NEW items with no tick (a 'listed' scan) in that check (default: the check started last) and no
  // photo: usually left behind after "Wrong type?" moved their tick. The 'unmarked' row "added as new
  // item" is not a tick. Only items that item.remove would accept are listed. Nothing is removed here.
  function leftovers(snapshot, checkId) {
    var check = str(checkId) === '' ? latestStartedCheck(snapshot) : findBy(table(snapshot, 'stockChecks'), 'check_id', checkId);
    if (!check) return [];
    var photoTags = {};
    table(snapshot, 'photos').forEach(function (p) { photoTags[str(p.tag).toUpperCase()] = true; });
    return table(snapshot, 'items').filter(function (i) {
      return isTemp(i.tag) && i.location !== 'disposed' && !isTicked(snapshot, check.check_id, i.tag) &&
        !photoTags[str(i.tag).toUpperCase()] && !openLoan(snapshot, i.tag) && !disposalRow(snapshot, i.tag);
    }).sort(function (a, b) { return compareTags(a.tag, b.tag); }).map(function (i) {
      return { tag: str(i.tag), type_id: str(i.type_id), reason: LEFTOVER_REASON };
    });
  }

  // Types with no item at all (any location, disposed included), in list order.
  function emptyTypes(snapshot) {
    var used = {};
    table(snapshot, 'items').forEach(function (i) { used[str(i.type_id)] = true; });
    return orderedTypes(snapshot).filter(function (t) { return !used[str(t.type_id)]; });
  }

  // ---------------------------------------------------------------------------
  // Ops: validation
  // ---------------------------------------------------------------------------

  function ok(warning) {
    return { ok: true, reason: '', warning: warning || '' };
  }

  function bad(reason) {
    return { ok: false, reason: reason, warning: '' };
  }

  function validDateOrBlank(v) {
    return str(v) === '' || isDateString(v);
  }

  var validators = {
    'type.upsert': function (snap, d) {
      var t = d.type;
      if (!t || typeof t !== 'object') return bad('Type details are missing.');
      if (str(t.type_id).trim() === '') return bad('Type id is missing.');
      if (str(t.name).trim() === '') return bad('Type needs a name.');
      if (str(t.section) !== '' && !contains(SECTIONS, t.section)) return bad('Section must be weapons, costumes or equipment.');
      if (str(t.unit) !== '' && !contains(UNITS, t.unit)) return bad('Unit must be piece, pair or set.');
      if (!validDateOrBlank(t.first_inventory)) return bad('First inventory date must be YYYY-MM-DD.');
      return ok();
    },

    'item.create': function (snap, d) {
      var it = d.item;
      if (!it || typeof it !== 'object') return bad('Item details are missing.');
      var n = normalizeTag(it.tag, snap.settings);
      if (!n.ok) return bad(n.reason);
      if (isTemp(n.tag)) {
        if (findItem(snap, n.tag)) return bad(n.tag + ' is already used. Use ' + nextTempId(snap) + '.');
      } else if (isTagTaken(snap, n.tag)) {
        return bad(shortTag(n.tag) + ' is already taken. Numbers are never reused.');
      }
      if (!findBy(table(snap, 'types'), 'type_id', it.type_id)) return bad('Pick a type first.');
      if (str(it.location) !== '' && !contains(['store', 'missing'], it.location)) return bad('New items must be in store or missing.');
      if (str(it.condition) !== '' && !contains(CONDITIONS, it.condition)) return bad('Condition must be ok, damaged or for disposal.');
      var dates = ['received_date', 'tagged_date', 'form1000_sent_date'];
      for (var i = 0; i < dates.length; i++) {
        if (!validDateOrBlank(it[dates[i]])) return bad('Dates must be YYYY-MM-DD.');
      }
      return ok();
    },

    // Only for a NEW item added by mistake or counted twice. Listed SSU assets go through disposal.
    'item.remove': function (snap, d) {
      var item = findItem(snap, d.tag);
      if (!item) return bad('No item with that number.');
      if (!isTemp(item.tag)) return bad('Only items added during a check (NEW numbers) can be removed. Listed SSU assets go through disposal.');
      if (openLoan(snap, item.tag)) return bad('This item is on loan. Return it first.');
      var hasPhoto = table(snap, 'photos').some(function (p) { return sameTag(p.tag, item.tag); });
      if (hasPhoto) return bad('Move or remove its photos first.');
      if (disposalRow(snap, item.tag)) return bad('This item has disposal steps, so it cannot be removed.');
      return ok();
    },

    'type.remove': function (snap, d) {
      var t = findBy(table(snap, 'types'), 'type_id', d.type_id);
      if (str(d.type_id) === '' || !t) return bad('No section with that id.');
      var used = table(snap, 'items').some(function (i) { return str(i.type_id) === str(t.type_id); });
      if (used) return bad('This section still has items.');
      return ok();
    },

    'item.update': function (snap, d) {
      var item = findItem(snap, d.tag);
      if (!item) return bad('No item with that number.');
      var ch = d.changes;
      if (!ch || typeof ch !== 'object') return bad('Nothing to change.');
      var keys = Object.keys(ch);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (!contains(ITEM_UPDATE_FIELDS, k)) return bad('Cannot change ' + k + ' here.');
        if (k === 'condition' && !contains(CONDITIONS, ch[k])) return bad('Condition must be ok, damaged or for disposal.');
        if (k === 'location') {
          if (ch[k] === 'disposed') return bad('Use the disposal steps to dispose of an item.');
          if (!contains(['store', 'missing'], ch[k])) return bad('Location must be store or missing.');
          if (item.location === 'disposed') return bad('Already disposed.');
        }
        if ((k === 'received_date' || k === 'form1000_sent_date') && !validDateOrBlank(ch[k])) return bad('Dates must be YYYY-MM-DD.');
      }
      return ok();
    },

    'item.assignTag': function (snap, d) {
      var item = findItem(snap, d.temp_id);
      if (!item || !isTemp(item.tag)) return bad('No new item with that NEW number.');
      var n = normalizeTag(d.tag, snap.settings);
      if (!n.ok) return bad(n.reason);
      if (isTemp(n.tag)) return bad('Give a real number, like 18-050.');
      if (isTagTaken(snap, n.tag)) return bad(shortTag(n.tag) + ' is already taken. Numbers are never reused.');
      if (!validDateOrBlank(d.tagged_date)) return bad('Tagged date must be YYYY-MM-DD.');
      return ok();
    },

    'borrower.create': function (snap, d) {
      var b = d.borrower;
      if (!b || typeof b !== 'object') return bad('Borrower details are missing.');
      if (str(b.borrower_id).trim() === '') return bad('Borrower id is missing.');
      if (findBy(table(snap, 'borrowers'), 'borrower_id', b.borrower_id)) return bad('This borrower already exists.');
      if (str(b.name).trim() === '') return bad('Name is needed.');
      if (str(b.contact).trim() === '') return bad('Phone or Telegram is needed.');
      if (str(b.consent_at).trim() === '') return bad('Borrower must agree to the PDPA note.');
      return ok();
    },

    'loan.out': function (snap, d) {
      var l = d.loan;
      if (!l || typeof l !== 'object') return bad('Loan details are missing.');
      if (str(l.loan_id).trim() === '') return bad('Loan id is missing.');
      if (findBy(table(snap, 'loans'), 'loan_id', l.loan_id)) return bad('This loan already exists.');
      var item = findItem(snap, l.tag);
      if (!item) return bad('No item with that number.');
      if (item.location === 'disposed') return bad('This item was disposed.');
      if (item.location === 'missing') return bad('Marked missing. Mark it found first.');
      var b = findBy(table(snap, 'borrowers'), 'borrower_id', l.borrower_id);
      if (!b) return bad('Pick a borrower.');
      if (str(b.purged_at) !== '') return bad('This borrower was removed. Add them again.');
      if (!isDateString(l.due_date)) return bad('Due date must be YYYY-MM-DD.');
      if (openLoan(snap, item.tag)) return ok('Already on loan. Saved anyway.');
      return ok();
    },

    'loan.return': function (snap, d) {
      var l = findBy(table(snap, 'loans'), 'loan_id', d.loan_id);
      if (!l) return bad('No loan with that id.');
      if (str(l.returned_at) !== '') return bad('Already returned.');
      if (str(d.return_condition) !== '' && !contains(['ok', 'damaged'], d.return_condition)) return bad('Condition must be OK or damaged.');
      return ok();
    },

    'stock.start': function (snap, d) {
      var c = d.check;
      if (!c || typeof c !== 'object') return bad('Stock check details are missing.');
      if (str(c.check_id).trim() === '') return bad('Stock check id is missing.');
      if (findBy(table(snap, 'stockChecks'), 'check_id', c.check_id)) return bad('This stock check already exists.');
      return ok();
    },

    'stock.mark': function (snap, d) {
      var c = findBy(table(snap, 'stockChecks'), 'check_id', d.check_id);
      if (!c) return bad('No stock check with that id.');
      if (str(c.finished_at) !== '') return bad('This stock check is finished.');
      if (!contains(SCAN_KINDS, d.kind)) return bad('Mark must be listed, unlisted or unmarked.');
      if (d.unmark) return ok();
      if (d.kind === 'listed') {
        var item = findItem(snap, d.tag);
        if (!item || item.location === 'disposed') return bad('Not on the list. Use Something not on the list.');
      } else if (d.kind === 'unlisted') {
        var n = normalizeTag(d.tag, snap.settings);
        if (!n.ok) return bad(n.reason);
        var existing = findItem(snap, n.tag);
        if (existing && existing.location !== 'disposed') return bad('Already on the list. Tick it there.');
      } else if (str(d.note).trim() === '') {
        return bad('Say what the item is.');
      }
      return ok();
    },

    'stock.finish': function (snap, d) {
      var c = findBy(table(snap, 'stockChecks'), 'check_id', d.check_id);
      if (!c) return bad('No stock check with that id.');
      if (str(c.finished_at) !== '') return bad('This stock check is finished.');
      return ok();
    },

    // Move one tick to another item (counted as the wrong type). Allowed on a finished check too.
    'stock.correct': function (snap, d) {
      if (!findBy(table(snap, 'stockChecks'), 'check_id', d.check_id)) return bad('No stock check with that id.');
      if (sameTag(d.from_tag, d.to_tag)) return bad('Pick a different item.');
      if (str(d.from_tag) === '' || !isTicked(snap, d.check_id, d.from_tag)) return bad('That item is not ticked in this check.');
      var target = findItem(snap, d.to_tag);
      if (!target || target.location === 'disposed') return bad('No item with that number.');
      if (isTicked(snap, d.check_id, target.tag)) return bad(shortTag(target.tag) + ' is already ticked in this check.');
      return ok();
    },

    'disposal.update': function (snap, d) {
      var item = findItem(snap, d.tag);
      if (!item) return bad('No item with that number.');
      if (item.location === 'disposed') return bad('Already disposed.');
      var row = disposalRow(snap, item.tag);
      if (d.step === 'disposed') {
        if (!disposalReadiness(snap, item.tag).canMarkDisposed) return bad('Finish all disposal steps first.');
        return ok();
      }
      var idx = DISPOSAL_STEPS.indexOf(d.step);
      if (idx === -1) return bad('Unknown disposal step.');
      for (var i = 0; i < idx; i++) {
        if (!stepDone(row, DISPOSAL_STEPS[i])) return bad('Do "' + DISPOSAL_LABELS[DISPOSAL_STEPS[i]] + '" first.');
      }
      if (d.step === 'reason' && str(d.reason).trim() === '') return bad('Give a reason.');
      if (d.step === 'approved' && str(d.approval_ref).trim() === '' && !(row && str(row.approval_ref).trim() !== '')) {
        return bad('Add the approval reference.');
      }
      return ok();
    },

    'photo.add': function (snap, d) {
      var p = d.photo;
      if (!p || typeof p !== 'object') return bad('Photo details are missing.');
      if (str(p.photo_id).trim() === '') return bad('Photo id is missing.');
      if (findBy(table(snap, 'photos'), 'photo_id', p.photo_id)) return bad('This photo already exists.');
      if (!contains(PHOTO_KINDS, p.kind)) return bad('Photo kind must be condition, damage, disposal or evidence.');
      if (str(p.tag) === '') {
        // A loose evidence photo (something found with no number) needs a caption saying what it is.
        if (p.kind !== 'evidence') return bad('No item with that number.');
        if (str(p.caption).trim() === '') return bad('Say what the photo shows.');
      } else if (!findItem(snap, p.tag)) {
        return bad('No item with that number.');
      }
      return ok();
    },

    'photo.remove': function (snap, d) {
      if (!findBy(table(snap, 'photos'), 'photo_id', d.photo_id)) return bad('No photo with that id.');
      return ok();
    },

    'photo.move': function (snap, d) {
      var p = findBy(table(snap, 'photos'), 'photo_id', d.photo_id);
      if (!p) return bad('No photo with that id.');
      var to = str(d.to_tag);
      if (to === '') {
        // Back to a loose photo: it needs a caption saying what it shows, as for photo.add.
        if (str(p.caption).trim() === '') return bad('Say what the photo shows.');
      } else {
        var target = findItem(snap, to);
        if (!target || target.location === 'disposed') return bad('No item with that number.');
        to = str(target.tag);
      }
      if (to.toUpperCase() === str(p.tag).toUpperCase()) return bad('The photo is already on that item.');
      return ok();
    },

    'borrower.purge': function (snap, d) {
      var b = findBy(table(snap, 'borrowers'), 'borrower_id', d.borrower_id);
      if (!b) return bad('No borrower with that id.');
      if (str(b.purged_at) !== '') return bad('Already removed.');
      var open = table(snap, 'loans').some(function (l) {
        return str(l.borrower_id) === str(b.borrower_id) && str(l.returned_at) === '';
      });
      if (open) return bad('Borrower still has an open loan.');
      return ok();
    }
  };

  function validateOp(snapshot, op, now) {
    if (!op || typeof op !== 'object') return bad('Empty action.');
    var v = validators[op.op];
    if (!v) return bad('Unknown action: ' + str(op.op));
    var data = op.data;
    if (!data || typeof data !== 'object') return bad('Action has no data.');
    return v(snapshot || {}, data, now);
  }

  // ---------------------------------------------------------------------------
  // Ops: apply
  // ---------------------------------------------------------------------------

  var ITEM_DEFAULTS = {
    tag: '', type_id: '', location: 'store', condition: 'ok', parts_missing: '', notes: '', vendor: '',
    price_text: '', aem_ref: '', received_date: '', tagged_date: '', form1000_sent_date: '',
    created_at: '', updated_at: '', updated_by: ''
  };
  var TYPE_DEFAULTS = {
    type_id: '', name: '', section: 'weapons', unit: 'piece', loanability: '', price_text: '', storage: '',
    purpose: '', first_inventory: '', remark_override: '', order: ''
  };
  var LOAN_DEFAULTS = {
    loan_id: '', tag: '', borrower_id: '', purpose: '', out_at: '', due_date: '', out_by: '',
    returned_at: '', in_by: '', return_condition: '', notes: ''
  };
  var BORROWER_DEFAULTS = { borrower_id: '', name: '', contact: '', consent_at: '', created_at: '', last_return_at: '', purged_at: '' };
  var CHECK_DEFAULTS = { check_id: '', started_at: '', finished_at: '', by: '', notes: '' };
  var DISPOSAL_DEFAULTS = {
    tag: '', reason: '', form_filled_at: '', manager_signed_at: '', sent_at: '', approved_at: '',
    approval_ref: '', disposed_at: '', by: ''
  };
  var PHOTO_DEFAULTS = { photo_id: '', tag: '', kind: '', drive_file_id: '', caption: '', taken_at: '', by: '' };

  function fill(defaults, row) {
    var out = {};
    Object.keys(defaults).forEach(function (k) {
      var v = row[k];
      out[k] = v === undefined || v === null || v === '' ? defaults[k] : v;
    });
    return out;
  }

  function sameTag(a, b) {
    return str(a).toUpperCase() === str(b).toUpperCase();
  }

  function touchItem(snap, tag, changes, op) {
    var stamp = { updated_at: str(op.at), updated_by: str(op.by) };
    return replaceWhere(table(snap, 'items'), function (i) { return sameTag(i.tag, tag); }, function (i) {
      return Object.assign({}, i, changes, stamp);
    });
  }

  var appliers = {
    'type.upsert': function (snap, d) {
      var t = fill(TYPE_DEFAULTS, d.type);
      var types = table(snap, 'types');
      var exists = types.some(function (x) { return str(x.type_id) === str(t.type_id); });
      var next = exists
        ? replaceWhere(types, function (x) { return str(x.type_id) === str(t.type_id); }, function () { return t; })
        : types.concat([t]);
      return withTables(snap, { types: next });
    },

    'item.create': function (snap, d, op) {
      var it = fill(ITEM_DEFAULTS, d.item);
      it.tag = normalizeTag(d.item.tag, snap.settings).tag;
      it.created_at = str(d.item.created_at) || str(op.at);
      it.updated_at = str(op.at);
      it.updated_by = str(op.by);
      return withTables(snap, { items: table(snap, 'items').concat([it]) });
    },

    // Drops the item row and every scan row with its tag (any check, any kind). Nothing else changes.
    'item.remove': function (snap, d) {
      var tag = findItem(snap, d.tag).tag;
      function match(r) { return sameTag(r.tag, tag); }
      var changes = { items: table(snap, 'items').filter(function (i) { return !match(i); }) };
      var scans = table(snap, 'stockScans');
      if (scans.some(match)) changes.stockScans = scans.filter(function (s) { return !match(s); });
      return withTables(snap, changes);
    },

    'type.remove': function (snap, d) {
      return withTables(snap, {
        types: table(snap, 'types').filter(function (t) { return str(t.type_id) !== str(d.type_id); })
      });
    },

    'item.update': function (snap, d, op) {
      var changes = {};
      Object.keys(d.changes).forEach(function (k) { changes[k] = str(d.changes[k]); });
      return withTables(snap, { items: touchItem(snap, d.tag, changes, op) });
    },

    'item.assignTag': function (snap, d, op) {
      var from = findItem(snap, d.temp_id).tag;
      var to = normalizeTag(d.tag, snap.settings).tag;
      function match(r) { return sameTag(r.tag, from); }
      function retag(r) { return Object.assign({}, r, { tag: to }); }
      var items = replaceWhere(table(snap, 'items'), match, function (i) {
        return Object.assign({}, i, { tag: to, tagged_date: str(d.tagged_date), updated_at: str(op.at), updated_by: str(op.by) });
      });
      var changes = { items: items };
      ['loans', 'photos', 'stockScans', 'disposals'].forEach(function (name) {
        var rows = table(snap, name);
        if (rows.some(match)) changes[name] = replaceWhere(rows, match, retag);
      });
      return withTables(snap, changes);
    },

    'borrower.create': function (snap, d, op) {
      var b = fill(BORROWER_DEFAULTS, d.borrower);
      b.created_at = str(d.borrower.created_at) || str(op.at);
      b.last_return_at = '';
      b.purged_at = '';
      return withTables(snap, { borrowers: table(snap, 'borrowers').concat([b]) });
    },

    'loan.out': function (snap, d, op) {
      var l = fill(LOAN_DEFAULTS, d.loan);
      l.tag = findItem(snap, d.loan.tag).tag;
      l.out_at = str(d.loan.out_at) || str(op.at);
      l.out_by = str(d.loan.out_by) || str(op.by);
      l.returned_at = '';
      l.in_by = '';
      l.return_condition = '';
      return withTables(snap, { loans: table(snap, 'loans').concat([l]) });
    },

    'loan.return': function (snap, d, op) {
      var loan = findBy(table(snap, 'loans'), 'loan_id', d.loan_id);
      var returnedAt = str(d.returned_at) || str(op.at);
      var cond = str(d.return_condition) || 'ok';
      var loans = replaceWhere(table(snap, 'loans'), function (l) { return l === loan; }, function (l) {
        return Object.assign({}, l, {
          returned_at: returnedAt, in_by: str(op.by), return_condition: cond,
          notes: str(d.notes) !== '' ? str(d.notes) : str(l.notes)
        });
      });
      var borrowers = replaceWhere(table(snap, 'borrowers'),
        function (b) { return str(b.borrower_id) === str(loan.borrower_id); },
        function (b) {
          var last = str(b.last_return_at);
          return Object.assign({}, b, { last_return_at: last > returnedAt ? last : returnedAt });
        });
      var changes = { loans: loans, borrowers: borrowers };
      var item = findItem(snap, loan.tag);
      if (cond === 'damaged' && item && item.condition !== 'for_disposal') {
        changes.items = touchItem(snap, loan.tag, { condition: 'damaged' }, op);
      }
      return withTables(snap, changes);
    },

    'stock.start': function (snap, d, op) {
      var c = fill(CHECK_DEFAULTS, d.check);
      c.started_at = str(d.check.started_at) || str(op.at);
      c.by = str(d.check.by) || str(op.by);
      c.finished_at = '';
      return withTables(snap, { stockChecks: table(snap, 'stockChecks').concat([c]) });
    },

    'stock.mark': function (snap, d, op) {
      var tag = '';
      var found = findItem(snap, d.tag);
      if (d.kind === 'listed' && found) tag = found.tag;
      else if (d.kind !== 'unmarked') tag = canonicalTag(d.tag, snap.settings);
      else tag = str(d.tag);
      var scans = table(snap, 'stockScans');
      function same(s) {
        return str(s.check_id) === str(d.check_id) && s.kind === d.kind && sameTag(s.tag, tag) &&
          (d.kind !== 'unmarked' || str(s.note) === str(d.note));
      }
      if (d.unmark) {
        if (!scans.some(same)) return withTables(snap, {});
        return withTables(snap, { stockScans: scans.filter(function (s) { return !same(s); }) });
      }
      if (d.kind !== 'unmarked' && scans.some(same)) return withTables(snap, {});
      var row = { check_id: str(d.check_id), tag: tag, kind: d.kind, note: str(d.note), at: str(op.at), by: str(op.by) };
      return withTables(snap, { stockScans: scans.concat([row]) });
    },

    'stock.finish': function (snap, d, op) {
      var at = str(d.finished_at) || str(op.at);
      return withTables(snap, {
        stockChecks: replaceWhere(table(snap, 'stockChecks'),
          function (c) { return str(c.check_id) === str(d.check_id); },
          function (c) { return Object.assign({}, c, { finished_at: at }); })
      });
    },

    // Only that one scan row changes: its tag, plus a line in its note. at, by and the check stay.
    'stock.correct': function (snap, d, op) {
      var to = findItem(snap, d.to_tag).tag;
      var reason = str(d.reason).trim() || 'wrong type';
      var line = 'Corrected ' + formatDayMonYear(str(d.at) || str(op.at)) + ': was ' + shortTag(d.from_tag) + ' (' + reason + ')';
      var done = false;
      return withTables(snap, {
        stockScans: replaceWhere(table(snap, 'stockScans'),
          function (s) {
            if (done || str(s.check_id) !== str(d.check_id) || s.kind !== 'listed' || !sameTag(s.tag, d.from_tag)) return false;
            done = true;
            return true;
          },
          function (s) {
            return Object.assign({}, s, { tag: to, note: str(s.note) === '' ? line : str(s.note) + '; ' + line });
          })
      });
    },

    'disposal.update': function (snap, d, op) {
      var item = findItem(snap, d.tag);
      var tag = item.tag;
      var at = str(d.at) || str(op.at);
      var disposals = table(snap, 'disposals');
      var row = disposalRow(snap, tag);
      var next = row ? Object.assign({}, row) : fill(DISPOSAL_DEFAULTS, { tag: tag });
      next.by = str(op.by);
      if (d.step === 'reason') next.reason = str(d.reason);
      else if (d.step === 'disposed') next.disposed_at = at;
      else next[DISPOSAL_FIELDS[d.step]] = at;
      if (str(d.approval_ref) !== '') next.approval_ref = str(d.approval_ref);
      var changes = {
        disposals: row
          ? replaceWhere(disposals, function (r) { return r === row; }, function () { return next; })
          : disposals.concat([next])
      };
      if (d.step === 'disposed') {
        changes.items = touchItem(snap, tag, { location: 'disposed' }, op);
      } else if (item.condition !== 'for_disposal') {
        changes.items = touchItem(snap, tag, { condition: 'for_disposal' }, op);
      }
      return withTables(snap, changes);
    },

    'photo.add': function (snap, d, op) {
      var p = fill(PHOTO_DEFAULTS, d.photo);
      p.tag = str(d.photo.tag) === '' ? '' : findItem(snap, d.photo.tag).tag;
      p.taken_at = str(d.photo.taken_at) || str(op.at);
      p.by = str(d.photo.by) || str(op.by);
      return withTables(snap, { photos: table(snap, 'photos').concat([p]) });
    },

    'photo.remove': function (snap, d) {
      return withTables(snap, {
        photos: table(snap, 'photos').filter(function (p) { return str(p.photo_id) !== str(d.photo_id); })
      });
    },

    // Only the photo's tag changes; the Drive file, the other photo fields and every other table stay.
    'photo.move': function (snap, d) {
      var to = str(d.to_tag) === '' ? '' : findItem(snap, d.to_tag).tag;
      return withTables(snap, {
        photos: replaceWhere(table(snap, 'photos'),
          function (p) { return str(p.photo_id) === str(d.photo_id); },
          function (p) { return Object.assign({}, p, { tag: to }); })
      });
    },

    'borrower.purge': function (snap, d, op) {
      var at = str(d.at) || str(op.at);
      return withTables(snap, {
        borrowers: replaceWhere(table(snap, 'borrowers'),
          function (b) { return str(b.borrower_id) === str(d.borrower_id); },
          function (b) { return Object.assign({}, b, { name: '', contact: '', purged_at: at }); })
      });
    }
  };

  function applyOp(snapshot, op, now) {
    var v = validateOp(snapshot, op, now);
    if (!v.ok) throw new Error(v.reason);
    return appliers[op.op](snapshot || {}, op.data, op);
  }

  // ---------------------------------------------------------------------------
  // Export layouts
  // ---------------------------------------------------------------------------

  function blankRow(n) {
    var r = [];
    for (var i = 0; i < n; i++) r.push('');
    return r;
  }

  function quantityText(type, n) {
    if (type && type.unit === 'pair') return n + (n === 1 ? ' Pair' : ' Pairs');
    return n;
  }

  function typeMap(snapshot) {
    var m = {};
    table(snapshot, 'types').forEach(function (t) { m[str(t.type_id)] = t; });
    return m;
  }

  function latestFinishedCheck(snapshot) {
    var best = null;
    table(snapshot, 'stockChecks').forEach(function (c) {
      if (str(c.finished_at) === '') return;
      if (!best || str(c.finished_at) > str(best.finished_at)) best = c;
    });
    return best;
  }

  // Items that appear on the Assets tab: not disposed and carrying a real tag.
  function listedItems(snapshot) {
    return table(snapshot, 'items').filter(function (i) {
      return i.location !== 'disposed' && !isTemp(i.tag) && str(i.tag) !== '';
    });
  }

  function generatedRemarks(snapshot, items) {
    var damaged = 0;
    var onLoan = 0;
    var missing = 0;
    var pending = 0;
    var parts = [];
    items.forEach(function (i) {
      if (i.condition === 'damaged') damaged++;
      if (i.condition === 'for_disposal') pending++;
      if (i.location === 'missing') missing++;
      else if (openLoan(snapshot, i.tag)) onLoan++;
      if (str(i.parts_missing).trim() !== '') parts.push(shortTag(i.tag) + ': ' + str(i.parts_missing).trim());
    });
    var out = [];
    if (damaged) out.push(damaged + ' damaged');
    if (onLoan) out.push(onLoan + ' on loan');
    if (missing) out.push(missing + ' missing');
    if (pending) out.push(pending + ' pending disposal approval');
    out = out.concat(parts);
    return out.length ? out.join('; ') : '-';
  }

  function buildAssetsLayout(snapshot, options) {
    var checkDate = options && options.checkDate ? sgDate(options.checkDate) : '';
    var header = [checkDate ? 'Checked ' + formatDMY(checkDate) : 'Checked', 'Loanability', 'Items', 'Quantity',
      'Content/Remarks', 'Date of First Inventory', 'Asset Identification No.', 'Vendor/Brand/Product Model No.',
      'Approximate Price', 'Storage Location', 'Purpose'];

    var check = latestFinishedCheck(snapshot);
    var ticked = {};
    if (check) {
      table(snapshot, 'stockScans').forEach(function (s) {
        if (str(s.check_id) === str(check.check_id) && s.kind === 'listed') ticked[str(s.tag).toUpperCase()] = true;
      });
    }

    var byType = {};
    listedItems(snapshot).forEach(function (i) {
      (byType[str(i.type_id)] = byType[str(i.type_id)] || []).push(i);
    });

    var rows = [];
    var merges = [];
    var sectionRowIndexes = [];

    function addBlock(type) {
      var items = (byType[str(type.type_id)] || []).slice().sort(function (a, b) { return compareTags(a.tag, b.tag); });
      if (!items.length) return;
      var start = rows.length;
      var first = items[0];
      var remark = str(type.remark_override).trim() !== '' ? str(type.remark_override) : generatedRemarks(snapshot, items);
      items.forEach(function (item, idx) {
        var r = blankRow(ASSETS_COLS);
        r[0] = !!ticked[str(item.tag).toUpperCase()];
        r[6] = str(item.tag);
        if (idx === 0) {
          r[1] = str(type.loanability);
          r[2] = str(type.name);
          r[3] = quantityText(type, items.length);
          r[4] = remark;
          r[5] = formatDMY(type.first_inventory);
          r[7] = str(first.vendor);
          r[8] = str(first.price_text) !== '' ? str(first.price_text) : str(type.price_text);
          r[9] = str(type.storage);
          r[10] = str(type.purpose);
        }
        rows.push(r);
      });
      if (items.length > 1) {
        [1, 2, 3, 4, 5, 7, 8, 9, 10].forEach(function (col) {
          merges.push({ row: start, col: col, rows: items.length, cols: 1 });
        });
      }
    }

    var types = orderedTypes(snapshot);
    function section(name) { return types.filter(function (t) { return (str(t.section) || 'weapons') === name; }); }

    section('weapons').forEach(addBlock);
    var costumes = section('costumes').filter(function (t) { return (byType[str(t.type_id)] || []).length > 0; });
    if (costumes.length) {
      var sr = blankRow(ASSETS_COLS);
      sr[0] = 'COSTUMES';
      sectionRowIndexes.push(rows.length);
      merges.push({ row: rows.length, col: 0, rows: 1, cols: ASSETS_COLS });
      rows.push(sr);
      costumes.forEach(addBlock);
    }
    section('equipment').forEach(addBlock);

    return { header: header, rows: rows, merges: merges, sectionRowIndexes: sectionRowIndexes };
  }

  function buildDisposalLayout(snapshot) {
    var types = typeMap(snapshot);
    var order = {};
    orderedTypes(snapshot).forEach(function (t, i) { order[str(t.type_id)] = i; });
    var groups = {};
    var keys = [];
    table(snapshot, 'items').forEach(function (item) {
      if (item.location !== 'disposed') return;
      var drow = disposalRow(snapshot, item.tag);
      var date = drow ? sgDate(drow.disposed_at) : '';
      var key = str(item.type_id) + '|' + date;
      if (!groups[key]) {
        groups[key] = { type_id: str(item.type_id), date: date, items: [] };
        keys.push(key);
      }
      groups[key].items.push(item);
    });
    keys.sort(function (a, b) {
      var ga = groups[a];
      var gb = groups[b];
      var oa = ga.type_id in order ? order[ga.type_id] : Infinity;
      var ob = gb.type_id in order ? order[gb.type_id] : Infinity;
      if (oa !== ob) return oa < ob ? -1 : 1;
      return ga.date < gb.date ? -1 : ga.date > gb.date ? 1 : 0;
    });

    var rows = [];
    var merges = [];
    keys.forEach(function (key) {
      var g = groups[key];
      var type = types[g.type_id] || {};
      var items = g.items.slice().sort(function (a, b) { return compareTags(a.tag, b.tag); });
      var first = items[0];
      var drow = disposalRow(snapshot, first.tag) || {};
      var start = rows.length;
      items.forEach(function (item, idx) {
        var r = blankRow(DISPOSAL_HEADER.length);
        r[5] = str(item.tag);
        if (idx === 0) {
          r[0] = str(type.name);
          r[1] = quantityText(type, items.length);
          r[2] = '-';
          r[3] = formatDMY(type.first_inventory);
          r[4] = formatDMY(g.date);
          r[6] = str(first.vendor);
          r[7] = str(first.price_text) !== '' ? str(first.price_text) : str(type.price_text);
          r[8] = str(type.storage);
          r[9] = str(drow.reason);
        }
        rows.push(r);
      });
      if (items.length > 1) {
        [0, 1, 2, 3, 4, 6, 7, 8, 9].forEach(function (col) {
          merges.push({ row: start, col: col, rows: items.length, cols: 1 });
        });
      }
    });
    return { header: DISPOSAL_HEADER.slice(), rows: rows, merges: merges, sectionRowIndexes: [] };
  }

  // ---------------------------------------------------------------------------
  // Export records and diff
  // ---------------------------------------------------------------------------

  var RECORD_FIELDS = ['type', 'condition', 'location', 'parts_missing', 'price_text', 'loanability'];

  function exportRecords(snapshot) {
    var types = typeMap(snapshot);
    return listedItems(snapshot).slice().sort(function (a, b) { return compareTags(a.tag, b.tag); })
      .map(function (i) {
        var t = types[str(i.type_id)] || {};
        return {
          tag: str(i.tag),
          type: str(t.name),
          condition: str(i.condition),
          location: str(i.location),
          parts_missing: str(i.parts_missing),
          price_text: str(i.price_text) !== '' ? str(i.price_text) : str(t.price_text),
          loanability: str(t.loanability)
        };
      });
  }

  function diffRecords(prev, curr) {
    var before = {};
    var after = {};
    (prev || []).forEach(function (r) { before[str(r.tag)] = r; });
    (curr || []).forEach(function (r) { after[str(r.tag)] = r; });
    var added = (curr || []).filter(function (r) { return !(str(r.tag) in before); });
    var removed = (prev || []).filter(function (r) { return !(str(r.tag) in after); });
    var changed = [];
    (curr || []).forEach(function (r) {
      var p = before[str(r.tag)];
      if (!p) return;
      RECORD_FIELDS.forEach(function (f) {
        if (str(p[f]) !== str(r[f])) changed.push({ tag: str(r.tag), field: f, from: str(p[f]), to: str(r[f]) });
      });
    });
    function sortTag(a, b) { return compareTags(a.tag, b.tag); }
    return { added: added.sort(sortTag), removed: removed.sort(sortTag), changed: changed };
  }

  // ---------------------------------------------------------------------------
  // Daily job
  // ---------------------------------------------------------------------------

  function dailyDigest(snapshot, now) {
    var settings = settingsOf(snapshot);
    var today = sgDate(now);
    var out = { tagDueSoon: [], tagOverdue: [], overdueLoans: [], longPendingDisposals: [], purgeBorrowerIds: [] };

    table(snapshot, 'items').forEach(function (item) {
      var st = itemStatus(snapshot, item, now);
      if (st.tagOverdue) out.tagOverdue.push({ tag: item.tag, due_date: st.tagDueDate });
      else if (st.tagDueSoon) out.tagDueSoon.push({ tag: item.tag, due_date: st.tagDueDate });
    });

    table(snapshot, 'loans').forEach(function (l) {
      if (str(l.returned_at) === '' && isDateString(l.due_date) && l.due_date < today) out.overdueLoans.push(l);
    });

    table(snapshot, 'disposals').forEach(function (d) {
      if (str(d.disposed_at) !== '') return;
      var item = findItem(snapshot, d.tag);
      if (item && item.location === 'disposed') return;
      var last = '';
      Object.keys(DISPOSAL_FIELDS).forEach(function (k) {
        var v = str(d[DISPOSAL_FIELDS[k]]);
        if (v > last) last = v;
      });
      if (last === '' && item) last = str(item.updated_at);
      var lastDate = sgDate(last);
      if (lastDate !== '' && daysBetween(lastDate, today) >= LONG_PENDING_DAYS) {
        out.longPendingDisposals.push({ tag: d.tag, last_step_at: last });
      }
    });

    var cutoff = subtractMonths(today, settings.retention_months);
    table(snapshot, 'borrowers').forEach(function (b) {
      if (str(b.purged_at) !== '') return;
      var loans = table(snapshot, 'loans').filter(function (l) { return str(l.borrower_id) === str(b.borrower_id); });
      if (loans.some(function (l) { return str(l.returned_at) === ''; })) return;
      var ref = sgDate(b.last_return_at) || sgDate(b.created_at);
      if (ref !== '' && ref < cutoff) out.purgeBorrowerIds.push(b.borrower_id);
    });

    out.tagDueSoon.sort(function (a, b) { return compareTags(a.tag, b.tag); });
    out.tagOverdue.sort(function (a, b) { return compareTags(a.tag, b.tag); });
    return out;
  }

  return {
    version: '0.2.0',
    DISPOSAL_STEPS: DISPOSAL_STEPS.slice(),
    DISPOSAL_LABELS: Object.assign({}, DISPOSAL_LABELS),
    TABLES: TABLES.slice(),
    normalizeTag: normalizeTag,
    parseTag: parseTag,
    shortTag: shortTag,
    compareTags: compareTags,
    isTagTaken: isTagTaken,
    nextFreeTag: nextFreeTag,
    nextTempId: nextTempId,
    tagRequirement: tagRequirement,
    disposalReadiness: disposalReadiness,
    openLoan: openLoan,
    itemStatus: itemStatus,
    summary: summary,
    listItems: listItems,
    search: search,
    untickedOfType: untickedOfType,
    nextUnticked: nextUnticked,
    reconcileStockCheck: reconcileStockCheck,
    leftovers: leftovers,
    emptyTypes: emptyTypes,
    validateOp: validateOp,
    applyOp: applyOp,
    buildAssetsLayout: buildAssetsLayout,
    buildDisposalLayout: buildDisposalLayout,
    exportRecords: exportRecords,
    diffRecords: diffRecords,
    dailyDigest: dailyDigest,
    sgDate: sgDate,
    formatDMY: formatDMY
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Domain;
}

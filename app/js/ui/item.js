// One item: status, details, actions, photos and loan history.

import { h, fill, go, replace, fmtDate, nowIso, today, itemHash, nav } from './dom.js';
import {
  chip, statusChips, findItem, typeOf, borrowerName, openSheet, confirmDialog, toast, errorLine,
  runOp, field, photoSheet, photoViewSheet, empty, removeItem
} from './components.js';
import { getState, getPhotoUrl } from '../state.js';

const D = () => globalThis.Domain;

export const live = true;
export function title(p) {
  return D().shortTag(p.tag);
}

function detail(label, value, cls) {
  if (value === '' || value === null || value === undefined) return null;
  return h('div', { class: 'detail' }, h('span', { class: 'detail-label' }, label), h('span', { class: 'detail-value ' + (cls || '') }, value));
}

// ---- Sheets ----

// Give a NEW item its tag number: big suggestion chip, year chips, live check of what is typed.
export function assignTagSheet(item) {
  const thisYear = Number(today().slice(2, 4));
  const years = [0, 1, 2, 3].map((n) => String((thisYear - n + 100) % 100).padStart(2, '0'));
  let year = (D().sgDate(item.received_date) || today()).slice(2, 4);
  openSheet('Write tag number', (close) => {
    const err = errorLine();
    const input = h('input', { type: 'text', inputmode: 'numeric', class: 'mono big-input', autocomplete: 'off' });
    const status = h('p', { class: 'hint', 'aria-live': 'polite' });
    const suggestBox = h('div');
    const yearBox = h('div', { class: 'section-filter', role: 'group', 'aria-label': 'Year bought' });
    const otherYear = h('input', { type: 'text', inputmode: 'numeric', maxlength: '2', class: 'mono', placeholder: 'e.g. 19', autocomplete: 'off', 'aria-label': 'Other year, 2 digits' });
    let other = !years.includes(year);
    if (other) otherYear.value = year;

    function check() {
      const s = getState().snapshot;
      const v = input.value.trim();
      if (!v) { status.textContent = ''; return null; }
      const n = D().normalizeTag(v, s.settings);
      let msg = '';
      if (!n.ok) msg = n.reason;
      else if (D().parseTag(n.tag).isTemp) msg = 'Give a real number, like 18-050.';
      else if (D().isTagTaken(s, n.tag)) msg = D().shortTag(n.tag) + ' is already taken. Numbers are never reused.';
      status.className = msg ? 'hint warn-text' : 'hint ok-text';
      status.textContent = msg || '✓ ' + D().shortTag(n.tag) + ' is free.';
      return msg ? { msg } : { tag: n.tag };
    }

    function paintYear() {
      const next = /^\d{2}$/.test(year) ? D().nextFreeTag(getState().snapshot, year) : null;
      fill(yearBox, years.map((y) => h('button', {
        type: 'button', class: 'filter-chip', 'aria-pressed': String(!other && y === year),
        onclick: () => { other = false; year = y; input.value = ''; paintYear(); }
      }, '20' + y)), h('button', {
        type: 'button', class: 'filter-chip', 'aria-pressed': String(other),
        onclick: () => { other = true; paintYear(); otherYear.focus(); }
      }, 'Other'));
      otherYear.hidden = !other;
      fill(suggestBox, next ? h('button', {
        type: 'button', class: 'suggest-chip mono',
        onclick: () => { input.value = D().shortTag(next); check(); }
      }, 'Use ' + D().shortTag(next)) : h('p', { class: 'hint' }, other && !/^\d{2}$/.test(year) ? 'Type the 2-digit year.' : 'No free number left in that year.'));
      if (!input.value && next) input.value = D().shortTag(next);
      check();
    }
    otherYear.addEventListener('input', () => { year = otherYear.value.trim(); input.value = ''; paintYear(); otherYear.focus(); });
    input.addEventListener('input', () => { err.set(''); check(); });

    const save = h('button', {
      type: 'button', class: 'btn-primary',
      onclick: async () => {
        const r = check();
        if (!r) { err.set('Type the number you wrote.'); return; }
        if (r.msg) { err.set(r.msg); return; }
        const ok = await runOp('item.assignTag', { temp_id: item.tag, tag: r.tag, tagged_date: today() }, err);
        if (!ok) return;
        close();
        toast('Tag number saved');
        replace(itemHash(r.tag));
      }
    }, 'Save number');
    paintYear();
    return [
      h('p', null, 'Pick the year it was bought, then any unused number. Write it on the item with the paint marker.'),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Year bought'), yearBox, otherYear),
      suggestBox,
      field('Tag number', input),
      status,
      err, save
    ];
  });
}

function textSheet(sheetTitle, label, initial, hint, saveLabel, onSave, { multiline = true, required = false } = {}) {
  openSheet(sheetTitle, (close) => {
    const err = errorLine();
    const input = multiline
      ? h('textarea', { rows: 4 }, initial || '')
      : h('input', { type: 'text', value: initial || '', autocomplete: 'off' });
    const save = h('button', {
      type: 'button', class: 'btn-primary',
      onclick: async () => {
        const v = input.value.trim();
        if (required && !v) { err.set('Type something first.'); return; }
        save.disabled = true;
        const ok = await onSave(v, err);
        save.disabled = false;
        if (ok) close();
      }
    }, saveLabel);
    return [field(label, input, hint), err, save];
  });
}

function appendNote(item, text) {
  const line = fmtDate(nowIso()) + ': ' + text;
  return item.notes ? item.notes + '\n' + line : line;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "05 Nov 2026" for a YYYY-MM-DD date.
function longDate(d) {
  return d.slice(8, 10) + ' ' + MON[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4);
}

// First number in a price like "$2,020" or "$1500 each"; NaN if none.
function priceNumber(text) {
  const m = String(text || '').replace(/,/g, '').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : NaN;
}

function repairedSheet(item) {
  openSheet('Mark as OK again', (close) => {
    const err = errorLine();
    const note = h('input', { type: 'text', placeholder: 'Optional', autocomplete: 'off' });
    const save = h('button', {
      type: 'button', class: 'btn-primary',
      onclick: async () => {
        const v = note.value.trim();
        const line = 'Repaired ' + longDate(today()) + (v ? ': ' + v : '');
        const changes = { condition: 'ok', notes: item.notes ? item.notes + '\n' + line : line };
        save.disabled = true;
        const ok = await runOp('item.update', { tag: item.tag, changes }, err);
        save.disabled = false;
        if (ok) { close(); toast('Marked as OK'); }
      }
    }, 'Mark as OK');
    return [
      h('p', null, 'Mark ' + D().shortTag(item.tag) + ' as OK again?'),
      field('Note about the repair', note, 'Saved in the notes with today’s date.'),
      err, save,
      h('button', { type: 'button', class: 'btn', onclick: close }, 'Cancel')
    ];
  });
}

function form1000Sheet(item) {
  openSheet('$1000 form sent', (close) => {
    const err = errorLine();
    const date = h('input', { type: 'date', value: today() });
    const save = h('button', {
      type: 'button', class: 'btn-primary',
      onclick: async () => {
        if (!date.value) { err.set('Pick a date first.'); return; }
        save.disabled = true;
        const ok = await runOp('item.update', { tag: item.tag, changes: { form1000_sent_date: date.value } }, err);
        save.disabled = false;
        if (ok) { close(); toast('$1000 form recorded'); }
      }
    }, 'Save date');
    return [field('Date the form was sent', date), err, save];
  });
}

// ---- Photos strip ----

function photoStrip(snap, item) {
  const photos = (snap.photos || []).filter((p) => String(p.tag).toUpperCase() === String(item.tag).toUpperCase())
    .sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1));
  if (!photos.length) return empty('No photos yet');
  return h('div', { class: 'photo-strip' }, photos.map((p) => {
    const label = (p.caption || p.kind) + ' · ' + fmtDate(p.taken_at);
    const box = h('button', { type: 'button', class: 'thumb', 'aria-label': 'Open photo, ' + p.kind + ', ' + fmtDate(p.taken_at) },
      h('span', { class: 'thumb-wait' }, '…'));
    getPhotoUrl(p).then((url) => {
      if (url) {
        fill(box, h('img', { src: url, alt: label }));
        box.onclick = () => photoViewSheet(p, url, label);
      } else {
        fill(box, h('span', { class: 'thumb-missing' }, 'Photo not on this phone'));
      }
    });
    return h('figure', { class: 'thumb-wrap' }, box, h('figcaption', null, label));
  }));
}

// ---- History ----

function history(snap, item) {
  const loans = (snap.loans || []).filter((l) => String(l.tag).toUpperCase() === String(item.tag).toUpperCase())
    .sort((a, b) => (a.out_at < b.out_at ? 1 : -1)).slice(0, 10);
  if (!loans.length) return empty('Never loaned out');
  return h('ul', { class: 'history' }, loans.map((l) => h('li', null,
    h('span', null, 'Out to ' + borrowerName(snap, l.borrower_id) + (l.purpose ? ' (' + l.purpose + ')' : '')),
    h('span', { class: 'hint' }, fmtDate(l.out_at) + ' → ' +
      (l.returned_at ? 'returned ' + fmtDate(l.returned_at) + (l.return_condition === 'damaged' ? ', damaged' : '') : 'not returned, due ' + fmtDate(l.due_date))))));
}

// ---- Screen ----

export function render(view, p) {
  const snap = getState().snapshot;
  const item = findItem(snap, p.tag);
  if (!item) {
    fill(view, h('div', { class: 'stack' },
      empty('This item is not on this phone. It may have a new number now.'),
      h('a', { class: 'btn', href: '#/' }, 'Go home')));
    return;
  }
  const now = nowIso();
  const st = D().itemStatus(snap, item, now);
  const type = typeOf(snap, item.type_id);
  const unit = type ? type.unit : '';
  const loan = D().openLoan(snap, item.tag);
  const drow = (snap.disposals || []).find((d) => String(d.tag).toUpperCase() === String(item.tag).toUpperCase());
  const enc = encodeURIComponent(item.tag);
  const err = errorLine();
  const disposed = st.location === 'disposed';

  // Primary action by state.
  let primary = null;
  if (!disposed) {
    if (st.awaitingTag) primary = h('button', { type: 'button', class: 'btn-primary', onclick: () => assignTagSheet(item) }, 'Write tag number');
    else if (st.location === 'missing') {
      primary = h('button', {
        type: 'button', class: 'btn-primary',
        onclick: async () => { if (await runOp('item.update', { tag: item.tag, changes: { location: 'store' } }, err)) toast('Marked as found'); }
      }, 'Mark as found');
    } else if (st.location === 'on_loan') primary = h('button', { type: 'button', class: 'btn-primary', onclick: () => go('#/return/' + enc) }, 'Return');
    else if (!st.pendingDisposal) primary = h('button', { type: 'button', class: 'btn-primary', onclick: () => go('#/checkout/' + enc) }, 'Check out');
  }

  const priceText = item.price_text || (type && type.price_text) || '';
  const needsForm1000 = priceNumber(item.price_text) >= 1000 || !!item.form1000_sent_date;
  const secondary = [];
  if (!disposed) {
    if (st.awaitingTag && st.location === 'store' && !st.pendingDisposal) {
      secondary.push(h('button', { type: 'button', class: 'btn', onclick: () => go('#/checkout/' + enc) }, 'Check out'));
    }
    secondary.push(h('button', { type: 'button', class: 'btn', onclick: () => photoSheet(item.tag, 'condition') }, 'Add photo'));
    if (item.condition === 'ok') {
      secondary.push(h('button', {
        type: 'button', class: 'btn',
        onclick: () => textSheet('Report damage', 'What is damaged?', '', 'Saved in the notes with today’s date.', 'Mark as damaged',
          async (v, e) => {
            const changes = { condition: 'damaged' };
            if (v) changes.notes = appendNote(item, 'Damaged: ' + v);
            const ok = await runOp('item.update', { tag: item.tag, changes }, e);
            if (ok) toast('Marked as damaged');
            return ok;
          })
      }, 'Report damage'));
    }
    if (item.condition === 'damaged' && !st.pendingDisposal) {
      secondary.push(h('button', { type: 'button', class: 'btn', onclick: () => repairedSheet(item) }, 'Mark as repaired'));
    }
    if (needsForm1000 && !item.form1000_sent_date) {
      secondary.push(h('button', { type: 'button', class: 'btn', onclick: () => form1000Sheet(item) }, 'Record $1000 form sent'));
    }
    if (unit === 'set' || unit === 'pair') {
      secondary.push(h('button', {
        type: 'button', class: 'btn',
        onclick: () => textSheet('Parts missing', 'Which parts are missing?', item.parts_missing, 'Leave empty if nothing is missing.', 'Save',
          async (v, e) => runOp('item.update', { tag: item.tag, changes: { parts_missing: v } }, e), { multiline: false })
      }, 'Parts missing'));
    }
    if (st.location === 'store') {
      secondary.push(h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          if (!(await confirmDialog('Mark as missing?', 'It stays on the Assets list until a disposal is approved.', 'Mark as missing'))) return;
          if (await runOp('item.update', { tag: item.tag, changes: { location: 'missing' } }, err)) toast('Marked as missing');
        }
      }, 'Mark as missing'));
    }
    secondary.push(h('button', { type: 'button', class: 'btn', onclick: () => go('#/disposal/' + enc) },
      st.pendingDisposal || drow ? 'Disposal steps' : 'Start disposal'));
    secondary.push(h('button', {
      type: 'button', class: 'btn',
      onclick: () => textSheet('Edit notes', 'Notes', item.notes, '', 'Save notes',
        async (v, e) => runOp('item.update', { tag: item.tag, changes: { notes: v } }, e))
    }, 'Edit notes'));
    if (st.awaitingTag) {
      // Only NEW items (added by mistake or counted twice). Asks first; listed SSU assets go through disposal.
      secondary.push(h('button', {
        type: 'button', class: 'btn btn-danger',
        onclick: async () => {
          const removed = await removeItem(item.tag, {
            openPhotos: () => { const el = document.getElementById('item-photos'); if (el) el.scrollIntoView({ block: 'start' }); }
          });
          // window.history: in this file `history` is the loan history list.
          if (removed) { if (nav.depth > 0) window.history.back(); else replace('#/'); }
        }
      }, 'Remove this item'));
    }
  }

  const conditionChip = st.pendingDisposal ? chip('Pending disposal', 'warn')
    : st.condition === 'damaged' ? chip('Damaged', 'warn') : chip('OK', 'ok');
  const chips = [statusChips(st)[0], disposed ? null : conditionChip];
  if (st.overdue) chips.push(chip('Overdue', 'danger'));
  if (st.awaitingTag) {
    chips.push(st.tagOverdue ? chip('Tag overdue since ' + fmtDate(st.tagDueDate), 'danger')
      : chip(st.tagDueDate ? 'Needs tag by ' + fmtDate(st.tagDueDate) : 'Needs a tag', 'warn'));
  }

  fill(view, h('div', { class: 'stack' },
    h('div', { class: 'item-head' },
      h('div', { class: 'big-tag mono' }, D().shortTag(item.tag)),
      h('div', null, (type ? type.name : 'Unknown type') + (unit ? ' · ' + unit : '')),
      h('div', { class: 'chips' }, chips)),
    err,
    primary,
    h('div', { class: 'card details' },
      loan ? detail('Borrower', borrowerName(snap, loan.borrower_id)) : null,
      loan ? detail('Since', fmtDate(loan.out_at)) : null,
      loan ? detail('Due', fmtDate(loan.due_date), st.overdue ? 'danger-text' : '') : null,
      loan && loan.purpose ? detail('Purpose', loan.purpose) : null,
      detail('Parts missing', item.parts_missing),
      detail('Notes', item.notes, 'pre'),
      detail('Price', priceText),
      needsForm1000 ? h('div', { class: 'detail' }, h('span', { class: 'detail-label' }, '$1000 form'),
        h('span', { class: 'detail-value' }, item.form1000_sent_date ? 'Sent ' + longDate(D().sgDate(item.form1000_sent_date)) : 'Not recorded yet')) : null,
      detail('AEM ref', item.aem_ref),
      detail('Vendor', item.vendor),
      detail('Received', fmtDate(item.received_date)),
      detail('Tagged', fmtDate(item.tagged_date)),
      drow && drow.disposed_at ? detail('Disposed', fmtDate(drow.disposed_at)) : null,
      detail('Full number', item.tag, 'mono')),
    secondary.length ? h('div', { class: 'stack' }, secondary) : null,
    h('h2', { class: 'label', id: 'item-photos' }, 'Photos'),
    photoStrip(snap, item),
    h('h2', { class: 'label' }, 'Loan history'),
    history(snap, item)));
}

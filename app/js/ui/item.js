// One item: status, details, actions, photos and loan history.

import { h, fill, go, replace, fmtDate, nowIso, today, itemHash } from './dom.js';
import {
  chip, statusChips, findItem, typeOf, borrowerName, openSheet, confirmDialog, toast, errorLine,
  runOp, field, photoSheet, empty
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

function assignTagSheet(item) {
  const snap = getState().snapshot;
  const year = (D().sgDate(item.received_date) || today()).slice(2, 4);
  const next = D().nextFreeTag(snap, year);
  openSheet('Write tag number', (close) => {
    const err = errorLine();
    const input = h('input', { type: 'text', inputmode: 'numeric', class: 'mono big-input', value: next ? D().shortTag(next) : '', autocomplete: 'off' });
    const save = h('button', {
      type: 'button', class: 'btn-primary',
      onclick: async () => {
        const s = getState().snapshot;
        const n = D().normalizeTag(input.value, s.settings);
        if (!n.ok) { err.set(n.reason); return; }
        if (D().parseTag(n.tag).isTemp) { err.set('Give a real number, like 18-050.'); return; }
        if (D().isTagTaken(s, n.tag)) { err.set(D().shortTag(n.tag) + ' is already taken. Numbers are never reused.'); return; }
        const ok = await runOp('item.assignTag', { temp_id: item.tag, tag: n.tag, tagged_date: today() }, err);
        if (!ok) return;
        close();
        toast('Tag number saved');
        replace(itemHash(n.tag));
      }
    }, 'Save number');
    return [
      h('p', null, 'Pick any unused number for the year it was bought (20' + year + '). Write it on the item with the paint marker.'),
      field('Tag number', input, next ? 'Suggested: next free number for 20' + year + '.' : ''),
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

// ---- Photos strip ----

function photoStrip(snap, item) {
  const photos = (snap.photos || []).filter((p) => String(p.tag).toUpperCase() === String(item.tag).toUpperCase())
    .sort((a, b) => (a.taken_at < b.taken_at ? 1 : -1));
  if (!photos.length) return empty('No photos yet');
  return h('div', { class: 'photo-strip' }, photos.map((p) => {
    const box = h('button', { type: 'button', class: 'thumb', 'aria-label': 'Photo: ' + p.kind },
      h('span', { class: 'thumb-wait' }, '…'));
    const label = (p.caption || p.kind) + ' · ' + fmtDate(p.taken_at);
    getPhotoUrl(p).then((url) => {
      if (url) {
        fill(box, h('img', { src: url, alt: label }));
        box.onclick = () => openSheet(p.kind.charAt(0).toUpperCase() + p.kind.slice(1) + ' photo', () => [
          h('img', { src: url, alt: label, class: 'photo-full' }), h('p', { class: 'hint' }, label)]);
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
      detail('Price', item.price_text || (type && type.price_text) || ''),
      detail('AEM ref', item.aem_ref),
      detail('Vendor', item.vendor),
      detail('Received', fmtDate(item.received_date)),
      detail('Tagged', fmtDate(item.tagged_date)),
      drow && drow.disposed_at ? detail('Disposed', fmtDate(drow.disposed_at)) : null,
      detail('Full number', item.tag, 'mono')),
    secondary.length ? h('div', { class: 'stack' }, secondary) : null,
    h('h2', null, 'Photos'),
    photoStrip(snap, item),
    h('h2', null, 'Loan history'),
    history(snap, item)));
}

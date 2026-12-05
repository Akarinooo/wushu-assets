// Stock check results. Nothing changes until the user picks an action per row.

import { h, fill, go, fmtDate, nowIso, itemHash } from './dom.js';
import { itemRow, findItem, errorLine, runOp, empty, toast, confirmDialog, photoViewSheet, moveToItem, sortedTypes, borrowerName, leftoversBanner } from './components.js';
import { itemThumb } from './pickers.js';
import { getState, getPhotoUrl } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Check results';
export const live = true;

function section(head, count, body) {
  return h('section', { class: 'group' },
    h('h2', { class: 'group-head' }, h('span', null, head), h('span', { class: 'count' }, String(count))),
    body);
}

// Type id guessed from an unmarked note "Type name: note".
function typeFromNote(snap, note) {
  const t = sortedTypes(snap).find((x) => String(note || '').startsWith(x.name));
  return t ? t.type_id : '';
}

// Loose evidence photos saved with "Just note it": no item, caption "Not on list: <note>".
function loosePhotos(snap, scan) {
  // Several old items can share one note: each photo goes with the latest such line saved before it.
  const caption = 'Not on list: ' + (scan.note || '');
  const same = (snap.stockScans || []).filter((x) => x.check_id === scan.check_id && x.kind === 'unmarked' && !x.tag && x.note === scan.note)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const check = (snap.stockChecks || []).find((c) => c.check_id === scan.check_id) || {};
  const owner = (p) => (check.finished_at && String(p.taken_at) > String(check.finished_at) ? null
    : same.filter((x) => String(x.at) <= String(p.taken_at)).pop() || null);
  const photos = (snap.photos || []).filter((p) => !p.tag && p.caption === caption && owner(p) === scan);
  if (!photos.length) return null;
  return h('div', { class: 'photo-strip' }, photos.map((p) => {
    const box = h('button', { type: 'button', class: 'thumb-sm thumb-tile', 'aria-label': 'Open photo, ' + p.kind + ', ' + fmtDate(p.taken_at) }, '…');
    getPhotoUrl(p).then((url) => {
      if (!url) { fill(box, h('span', { class: 'hint' }, 'Photo not on this phone')); return; }
      fill(box, h('img', { src: url, alt: caption }));
      box.onclick = () => photoViewSheet(p, url, caption);
    });
    return box;
  }));
}

export function render(view, p) {
  const snap = getState().snapshot;
  const check = (snap.stockChecks || []).find((c) => c.check_id === p.id);
  if (!check) { fill(view, empty('This stock check is not on this phone.')); return; }
  const r = D().reconcileStockCheck(snap, check.check_id);
  const hash = location.hash;
  const now = nowIso();
  const err = errorLine();
  const row = (tag, extra, action) => {
    const item = findItem(snap, tag);
    if (!item) return null;
    return h('div', { class: 'result-row' }, itemRow(snap, item, D().itemStatus(snap, item, now), extra, null, itemThumb(snap, item)), action);
  };

  // Photos of that item taken during this check (they move with its tick).
  const checkPhotos = (tag) => (snap.photos || []).filter((ph) => ph.kind === 'evidence' &&
    String(ph.tag).toUpperCase() === String(tag).toUpperCase() &&
    String(ph.taken_at) >= String(check.started_at) && (!check.finished_at || String(ph.taken_at) <= String(check.finished_at)));
  // No thumbnails here: a check can find 80+ items and each thumbnail may be a download.
  const foundRows = r.found.map((tag) => {
    const item = findItem(snap, tag);
    return h('div', { class: 'result-row' }, itemRow(snap, item, D().itemStatus(snap, item, now)), h('button', {
      type: 'button', class: 'btn small',
      onclick: () => moveToItem({ fromTag: tag, photos: checkPhotos(tag), checkId: check.check_id, title: 'Move this count?' })
    }, 'Wrong type?'));
  });

  const missingRows = r.possiblyMissing.map((tag) => {
    const item = findItem(snap, tag);
    const already = item && item.location === 'missing';
    return row(tag, null, already ? null : h('button', {
      type: 'button', class: 'btn small',
      onclick: async () => {
        if (!(await confirmDialog('Mark ' + D().shortTag(tag) + ' missing?', 'It stays on the Assets list until a disposal is approved.', 'Mark missing'))) return;
        if (await runOp('item.update', { tag, changes: { location: 'missing' } }, err)) toast(D().shortTag(tag) + ' marked missing');
      }
    }, 'Mark missing'));
  });

  const extraRows = [
    ...r.unlisted.map((s) => {
      const exists = findItem(snap, s.tag);
      return h('div', { class: 'card stack' },
        h('div', null, h('span', { class: 'mono strong' }, D().shortTag(s.tag)), s.note ? ' · ' + s.note : ''),
        exists ? h('p', { class: 'hint' }, 'Added to the list.')
          : h('button', { type: 'button', class: 'btn small', onclick: () => go('#/purchase?tag=' + encodeURIComponent(s.tag)) }, 'Add as new item'));
    }),
    ...r.unmarked.map((s) => {
      const added = s.tag ? findItem(snap, s.tag) : null;
      return h('div', { class: 'card stack' },
        h('div', null, added ? 'No number, added as a new item' : 'No number · ' + (s.note || 'no note')),
        loosePhotos(snap, s),
        added ? h('a', { class: 'btn small', href: itemHash(added.tag) }, 'Added as ' + D().shortTag(added.tag))
          : h('button', {
            type: 'button', class: 'btn small',
            onclick: () => {
              const t = typeFromNote(snap, s.note);
              go('#/purchase' + (t ? '?type=' + encodeURIComponent(t) : ''));
            }
          }, 'Add as new item'));
    })
  ];

  fill(view, h('div', { class: 'stack' },
    h('p', { class: 'hint' }, (check.finished_at ? 'Finished ' + fmtDate(check.finished_at) : 'Not finished') + (check.by ? ' · ' + check.by : '')),
    h('p', null, 'Nothing changes until you choose. Missing items stay on the Assets list until a disposal is approved.'),
    leftoversBanner(snap, check.check_id, () => { if (view.isConnected && location.hash === hash) render(view, p); }),
    err,
    h('details', { class: 'card type-section' },
      h('summary', null, h('span', null, 'Found'), h('span', { class: 'count ok-text' }, String(r.found.length))),
      r.found.length ? h('div', { class: 'stack' }, foundRows) : empty('Nothing ticked')),
    section('On loan', r.onLoan.length, r.onLoan.length ? r.onLoan.map((t) => {
      const loan = D().openLoan(snap, t);
      return row(t, loan ? borrowerName(snap, loan.borrower_id) + ' · due ' + fmtDate(loan.due_date) : null);
    }) : empty('Nothing on loan')),
    section('Possibly missing', r.possiblyMissing.length, missingRows.length ? missingRows : empty('Nothing missing')),
    section('Found but not on the list', extraRows.length, extraRows.length ? extraRows : empty('Nothing extra found'))));
}

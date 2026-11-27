// Stock check results. Nothing changes until the user picks an action per row.

import { h, fill, go, fmtDate, nowIso } from './dom.js';
import { itemRow, findItem, errorLine, runOp, empty, toast, confirmDialog, sortedTypes, borrowerName } from './components.js';
import { getState } from '../state.js';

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

export function render(view, p) {
  const snap = getState().snapshot;
  const check = (snap.stockChecks || []).find((c) => c.check_id === p.id);
  if (!check) { fill(view, empty('This stock check is not on this phone.')); return; }
  const r = D().reconcileStockCheck(snap, check.check_id);
  const now = nowIso();
  const err = errorLine();
  const row = (tag, extra, action) => {
    const item = findItem(snap, tag);
    if (!item) return null;
    return h('div', { class: 'result-row' }, itemRow(snap, item, D().itemStatus(snap, item, now), extra), action);
  };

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
    ...r.unmarked.map((s) => h('div', { class: 'card stack' },
      h('div', null, 'Unmarked · ' + (s.note || 'no note')),
      h('button', {
        type: 'button', class: 'btn small',
        onclick: () => {
          const t = typeFromNote(snap, s.note);
          go('#/purchase' + (t ? '?type=' + encodeURIComponent(t) : ''));
        }
      }, 'Add as new item')))
  ];

  fill(view, h('div', { class: 'stack' },
    h('p', { class: 'hint' }, (check.finished_at ? 'Finished ' + fmtDate(check.finished_at) : 'Not finished') + (check.by ? ' · ' + check.by : '')),
    h('p', null, 'Nothing changes until you choose. Missing items stay on the Assets list until a disposal is approved.'),
    err,
    h('details', { class: 'card type-section' },
      h('summary', null, h('span', null, 'Found'), h('span', { class: 'count ok-text' }, String(r.found.length))),
      r.found.length ? h('div', { class: 'tag-grid' }, r.found.map((t) => h('span', { class: 'tag-chip mono', 'aria-pressed': 'true' }, D().shortTag(t)))) : empty('Nothing ticked')),
    section('On loan', r.onLoan.length, r.onLoan.length ? r.onLoan.map((t) => {
      const loan = D().openLoan(snap, t);
      return row(t, loan ? borrowerName(snap, loan.borrower_id) + ' · due ' + fmtDate(loan.due_date) : null);
    }) : empty('Nothing on loan')),
    section('Possibly missing', r.possiblyMissing.length, missingRows.length ? missingRows : empty('Nothing missing')),
    section('Found but not on the list', extraRows.length, extraRows.length ? extraRows : empty('Nothing extra found'))));
}

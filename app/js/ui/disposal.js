// Disposal steps for one item (SSU rule R5), in order, then "Mark disposed".

import { h, fill, fmtDate, nowIso } from './dom.js';
import { findItem, typeName, openSheet, confirmDialog, errorLine, runOp, field, empty, toast, photoSheet } from './components.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const live = false; // has a text box; re-renders after each action
export function title(p) {
  return 'Disposal ' + D().shortTag(p.tag);
}

const NEXT_LABEL = {
  form_filled: 'Mark form filled',
  manager_signed: 'Mark signed by Club Manager',
  sent: 'Mark sent to SSU Ops',
  approved: 'Record approval'
};

function approvalSheet(tag, onDone) {
  openSheet('Record approval', (close) => {
    const err = errorLine();
    const ref = h('input', { type: 'text', placeholder: 'e.g. Signed copy in Drive, 3 Dec', autocomplete: 'off' });
    const save = h('button', { type: 'button', class: 'btn-primary' }, 'Save approval');
    save.addEventListener('click', async () => {
      if (!ref.value.trim()) { err.set('Add the approval reference.'); return; }
      if (await runOp('disposal.update', { tag, step: 'approved', at: nowIso(), approval_ref: ref.value.trim() }, err)) {
        close();
        onDone();
      }
    });
    return [h('p', null, 'Where can someone find the approval?'), field('Approval reference', ref), err, save];
  });
}

export function render(view, p) {
  const rerender = () => render(view, p);
  const snap = getState().snapshot;
  const item = findItem(snap, p.tag);
  if (!item) { fill(view, empty('This item is not on this phone.')); return; }
  const tag = item.tag;
  const err = errorLine();
  const drow = (snap.disposals || []).find((d) => String(d.tag).toUpperCase() === String(tag).toUpperCase()) || null;
  const head = h('p', null, h('span', { class: 'mono strong' }, D().shortTag(tag)), ' ', typeName(snap, item.type_id));

  if (item.location === 'disposed') {
    fill(view, h('div', { class: 'stack' }, head,
      h('p', null, 'Disposed' + (drow && drow.disposed_at ? ' on ' + fmtDate(drow.disposed_at) : '') + '.'),
      drow && drow.reason ? h('p', { class: 'hint' }, 'Reason: ' + drow.reason) : null,
      drow && drow.approval_ref ? h('p', { class: 'hint' }, 'Approval: ' + drow.approval_ref) : null));
    return;
  }

  const ready = D().disposalReadiness(snap, tag);
  const nextIdx = ready.steps.findIndex((s) => !s.done);

  const stepEls = ready.steps.map((s, i) => {
    const state = s.done ? 'done' : i === nextIdx ? 'next' : 'later';
    const mark = h('span', { class: 'step-mark', 'aria-hidden': 'true' }, s.done ? '✓' : String(i + 1));
    const body = [h('div', { class: 'step-title' }, s.label, s.done && s.at ? h('span', { class: 'hint step-date' }, '· ' + fmtDate(s.at)) : null)];

    if (s.key === 'reason') {
      const reason = h('textarea', { rows: 3, placeholder: 'e.g. Blade bent, cannot be fixed' }, drow ? drow.reason : '');
      const saveReason = h('button', { type: 'button', class: s.done ? 'btn small' : 'btn-primary' }, s.done ? 'Save reason' : 'Save reason');
      saveReason.addEventListener('click', async () => {
        if (await runOp('disposal.update', { tag, step: 'reason', at: nowIso(), reason: reason.value.trim() }, err)) {
          toast('Reason saved');
          rerender();
        }
      });
      body.push(
        field('Reason', reason),
        saveReason,
        h('p', null, ready.photoCount + (ready.photoCount === 1 ? ' disposal photo' : ' disposal photos')),
        h('button', { type: 'button', class: 'btn small', onclick: () => photoSheet(tag, 'disposal', { onDone: rerender }) }, 'Add disposal photo'));
    } else if (state === 'next') {
      const b = h('button', { type: 'button', class: 'btn-primary' }, NEXT_LABEL[s.key]);
      b.addEventListener('click', () => {
        if (s.key === 'approved') { approvalSheet(tag, rerender); return; }
        runOp('disposal.update', { tag, step: s.key, at: nowIso() }, err).then((ok) => { if (ok) rerender(); });
      });
      body.push(b);
    } else if (s.key === 'approved' && s.done && drow && drow.approval_ref) {
      body.push(h('p', { class: 'hint' }, 'Reference: ' + drow.approval_ref));
    }
    return h('li', { class: 'step step-' + state }, mark, h('div', { class: 'step-body stack' }, body));
  });

  const allDone = nextIdx === -1;
  const disposeBtn = h('button', { type: 'button', class: allDone ? 'btn-primary' : 'btn', disabled: !ready.canMarkDisposed }, 'Mark disposed');
  disposeBtn.addEventListener('click', async () => {
    if (!(await confirmDialog('Mark ' + D().shortTag(tag) + ' disposed?', 'It leaves the Assets list and moves to the Disposal list. This cannot be undone.', 'Mark disposed'))) return;
    if (await runOp('disposal.update', { tag, step: 'disposed', at: nowIso() }, err)) {
      toast(D().shortTag(tag) + ' disposed');
      rerender();
    }
  });

  fill(view, h('div', { class: 'stack' },
    head,
    h('p', { class: 'hint' }, 'The item stays on the Assets list until approval is recorded.'),
    err,
    h('ol', { class: 'steps' }, stepEls),
    disposeBtn,
    ready.canMarkDisposed ? null : h('div', { class: 'hint' }, 'Still needed: ' + ready.missing.join(', '))));
}

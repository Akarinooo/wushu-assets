// Return: condition, note, optional photo.

import { h, fill, backTo, fmtDate, nowIso, itemHash } from './dom.js';
import {
  findItem, typeName, borrowerName, errorLine, runOp, field, toggleGroup, empty, toast, savePhoto,
  confirmDialog, photoSheet
} from './components.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const live = false;
export function title(p) {
  return 'Return ' + D().shortTag(p.tag);
}

export function render(view, p) {
  const snap = getState().snapshot;
  const item = findItem(snap, p.tag);
  if (!item) { fill(view, empty('This item is not on this phone.')); return; }
  const loan = D().openLoan(snap, item.tag);
  if (!loan) {
    fill(view, h('div', { class: 'stack' }, empty('This item is not on loan.'), h('a', { class: 'btn', href: itemHash(item.tag) }, 'Back to item')));
    return;
  }
  const err = errorLine();
  const cond = toggleGroup([{ value: 'ok', label: 'OK' }, { value: 'damaged', label: 'Damaged' }], 'ok', null, 'toggles-2');
  const note = h('textarea', { rows: 3, placeholder: 'Optional' });
  const fileInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'file-input' });
  const photoBtn = h('button', { type: 'button', class: 'btn', onclick: () => fileInput.click() }, 'Add photo (optional)');
  const preview = h('div', { class: 'photo-preview', hidden: true });
  let file = null;
  fileInput.addEventListener('change', () => {
    file = fileInput.files && fileInput.files[0];
    if (!file) return;
    photoBtn.textContent = 'Choose another photo';
    fill(preview, h('img', { src: URL.createObjectURL(file), alt: 'Chosen photo' }));
    preview.hidden = false;
  });

  const done = () => backTo(itemHash(item.tag));
  const btn = h('button', { type: 'button', class: 'btn-primary' }, 'Return');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const damaged = cond.value === 'damaged';
    const ok = await runOp('loan.return', {
      loan_id: loan.loan_id, returned_at: nowIso(), return_condition: cond.value, notes: note.value.trim()
    }, err);
    if (!ok) { btn.disabled = false; return; }
    toast('Returned');
    if (file) {
      const res = await savePhoto(item.tag, file, damaged ? 'damage' : 'condition', note.value.trim());
      if (!res.ok) toast('Photo not saved: ' + res.reason);
      done();
    } else if (damaged && await confirmDialog('Add a damage photo?', 'A photo helps when the item is repaired or disposed.', 'Add photo')) {
      photoSheet(item.tag, 'damage', { onClose: done });
    } else {
      done();
    }
  });

  fill(view, h('div', { class: 'stack' },
    h('p', null, h('span', { class: 'mono strong' }, D().shortTag(item.tag)), ' ', typeName(snap, item.type_id)),
    h('p', { class: 'hint' }, 'Out to ' + borrowerName(snap, loan.borrower_id) + ' since ' + fmtDate(loan.out_at) + ', due ' + fmtDate(loan.due_date)),
    h('h2', { class: 'label' }, 'Condition'),
    cond,
    field('Note', note),
    fileInput, photoBtn, preview,
    err, btn));
}

// Not on the list: something found in the store that is not on the list (or has no number).
// Photo first, then type, condition and note; then "Add as new item" (NEW-xx) or "Just note it".
// #/extra, #/extra?type=<id>, #/extra?preset=old (old item from the 2026 disposal form)

import { h, fill, go, backTo, today, nowIso, fmtDate, itemHash } from './dom.js';
import { errorLine, runOp, toast, savePhoto, toggleGroup, field, typeOf, findItem } from './components.js';
import { typePicker, typeThumbEl } from './pickers.js';
import { assignTagSheet } from './item.js';
import { takePhoto as openCamera } from './camera.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Not on the list';
export const live = false;

const OLD_NOTE = 'On 2026 disposal form';

let handoff = null; // {file, typeId} from Identify by photo
let s = null; // {file, url, typeId, condition, note, choice, picking, added}
let viewEl = null;

// Open this screen with a photo already taken (and maybe the type known).
export function startExtra({ file, typeId }) {
  handoff = { file: file || null, typeId: typeId ? String(typeId) : '' };
  go('#/extra');
}

function unfinished(snap) {
  return (snap.stockChecks || []).filter((c) => !c.finished_at)
    .sort((a, b) => (a.started_at < b.started_at ? 1 : -1))[0] || null;
}

function setFile(file) {
  if (s.url) URL.revokeObjectURL(s.url);
  s.file = file;
  s.url = file ? URL.createObjectURL(file) : null;
}

function takePhoto() {
  openCamera().then((file) => {
    if (!file || !s || !viewEl) return;
    setFile(file);
    paint();
  });
}

function photoBlock() {
  if (!s.url) {
    return h('button', { type: 'button', class: 'btn-primary', onclick: takePhoto }, 'Take photo');
  }
  return h('div', { class: 'stack' },
    h('img', { class: 'id-photo', src: s.url, alt: 'Photo of the item' }),
    h('button', { type: 'button', class: 'btn small', onclick: takePhoto }, 'Take another photo'));
}

function typeBlock(snap) {
  const type = typeOf(snap, s.typeId);
  if (type && !s.picking) {
    return h('div', { class: 'chosen-type' },
      typeThumbEl(snap, type),
      h('span', { class: 'sum-name' }, type.name),
      h('button', { type: 'button', class: 'btn small inline', onclick: () => { s.picking = true; paint(); } }, 'Change'));
  }
  return typePicker({
    snapshot: () => getState().snapshot, includeOther: true, selected: s.typeId,
    onPick: (t) => { s.typeId = String(t.type_id); s.picking = false; paint(); }
  });
}

function donePanel(snap) {
  const item = findItem(snap, s.added);
  const check = unfinished(snap);
  return h('div', { class: 'stack' },
    s.url ? h('img', { class: 'id-photo', src: s.url, alt: 'Photo of ' + s.added }) : null,
    h('p', { class: 'strong ok-text', role: 'status' }, 'Added as ' + D().shortTag(s.added) + '. Give it a number within 7 days.'),
    item ? h('button', { type: 'button', class: 'btn-primary', onclick: () => assignTagSheet(item) }, 'Give it a number now') : null,
    check ? h('button', { type: 'button', class: 'btn', onclick: () => backTo('#/stock') }, 'Back to stock check') : null,
    item ? h('a', { class: 'btn', href: itemHash(item.tag) }, 'Open ' + D().shortTag(item.tag)) : null);
}

function paint() {
  if (!viewEl || !s) return;
  const snap = getState().snapshot;
  if (s.added) { fill(viewEl, donePanel(snap)); return; }
  const check = unfinished(snap);
  if (!check && s.choice === 'note') s.choice = 'item';
  const err = errorLine();

  const condition = toggleGroup([{ value: 'ok', label: 'OK' }, { value: 'damaged', label: 'Damaged' }], s.condition, (v) => { s.condition = v; }, 'toggles-2');
  const note = h('input', { type: 'text', autocomplete: 'off', value: s.note, placeholder: 'e.g. found in blue bag, maybe 2026 purchase' });
  note.addEventListener('input', () => { s.note = note.value; });
  const choices = [{ value: 'item', label: 'Add as new item' }];
  if (check) choices.push({ value: 'note', label: 'Just note it (no item)' });
  const choice = toggleGroup(choices, s.choice, (v) => { s.choice = v; save.textContent = saveLabel(); }, 'toggles-1');
  const preset = check ? h('button', {
    type: 'button', class: 'btn small',
    onclick: () => { s.note = OLD_NOTE; s.choice = 'note'; paint(); }
  }, 'Old item from the 2026 disposal form') : null;

  const saveLabel = () => (s.choice === 'note' ? 'Save note' : 'Add as new item');
  const save = h('button', { type: 'button', class: 'btn-primary' }, saveLabel());
  save.addEventListener('click', async () => {
    err.set('');
    const cur = getState().snapshot;
    const chk = unfinished(cur);
    const text = s.note.trim();
    save.disabled = true;
    try {
      if (s.choice === 'note') {
        const type = typeOf(cur, s.typeId);
        const what = [type ? type.name : '', s.condition === 'damaged' ? 'Damaged' : '', text].filter(Boolean).join(': ');
        if (!what) { err.set('Pick a type or write a note.'); return; }
        if (!chk) { err.set('No stock check is running.'); return; }
        if (!(await runOp('stock.mark', { check_id: chk.check_id, tag: '', kind: 'unmarked', note: what }, err))) return;
        if (s.file) {
          const res = await savePhoto('', s.file, 'evidence', 'Not on list: ' + what);
          toast(res.ok ? 'Noted. Photo saved on this phone' : 'Noted. Photo not saved: ' + res.reason);
        } else {
          toast('Noted');
        }
        backTo('#/stock');
        return;
      }
      if (!typeOf(cur, s.typeId)) { err.set('Pick what it is first.'); return; }
      const tag = D().nextTempId(cur);
      const item = {
        tag, type_id: s.typeId, location: 'store', condition: s.condition, received_date: today(),
        notes: text, created_at: nowIso()
      };
      if (!(await runOp('item.create', { item }, err))) return;
      if (s.file) {
        const res = await savePhoto(tag, s.file, s.condition === 'damaged' ? 'damage' : 'evidence', 'Not on the list ' + fmtDate(nowIso()));
        if (!res.ok) toast('Photo not saved: ' + res.reason);
      }
      if (chk) {
        // Seen in the store: tick it (so it is not "possibly missing") and keep it under "Not on the list".
        await runOp('stock.mark', { check_id: chk.check_id, tag, kind: 'listed', note: '' });
        await runOp('stock.mark', { check_id: chk.check_id, tag, kind: 'unmarked', note: tag });
      }
      s.added = tag;
      paint();
    } finally {
      save.disabled = false;
    }
  });

  fill(viewEl, h('div', { class: 'stack' },
    photoBlock(),
    h('h2', null, 'What is it?'),
    typeBlock(snap),
    field('Condition', condition),
    field('Note (optional)', note),
    preset,
    field('What to do', choice),
    err, save));
}

export function render(view, p) {
  viewEl = view;
  if (s && s.url) URL.revokeObjectURL(s.url);
  const preset = p.query.get('preset') === 'old';
  s = {
    file: null, url: null, typeId: (handoff && handoff.typeId) || p.query.get('type') || '', condition: 'ok',
    note: preset ? OLD_NOTE : '', choice: preset ? 'note' : 'item', picking: false, added: ''
  };
  const file = handoff && handoff.file;
  handoff = null;
  if (file) setFile(file);
  paint();
  if (!file) takePhoto();
  return () => { viewEl = null; };
}

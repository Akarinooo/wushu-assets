// Shared UI pieces: chips, item rows, sheets (dialogs), toast, form bits and the photo sheet.

import { h, fill, fmtDate, nowIso, uuid, go, itemHash } from './dom.js';
import { dispatch, getState } from '../state.js';
import { compressImage } from '../photos.js';

const D = () => globalThis.Domain;

// kind: ok | warn | info | danger | plain
export function chip(text, kind = 'plain') {
  return h('span', { class: 'chip chip-' + kind }, text);
}

export function findItem(snap, tag) {
  const t = String(tag || '').toUpperCase();
  return ((snap && snap.items) || []).find((i) => String(i.tag).toUpperCase() === t) || null;
}

export function typeOf(snap, typeId) {
  return ((snap && snap.types) || []).find((t) => String(t.type_id) === String(typeId)) || null;
}

export function typeName(snap, typeId) {
  const t = typeOf(snap, typeId);
  return t ? t.name : 'Unknown type';
}

// Types in their list order (same order as Domain lists).
export function sortedTypes(snap) {
  const key = (t) => (t.order === '' || t.order === undefined || isNaN(Number(t.order)) ? Infinity : Number(t.order));
  return ((snap && snap.types) || []).slice().sort((a, b) => key(a) - key(b) || String(a.name).localeCompare(String(b.name)));
}

export function borrowerName(snap, id) {
  const b = ((snap && snap.borrowers) || []).find((x) => String(x.borrower_id) === String(id));
  if (!b) return 'Unknown borrower';
  return b.purged_at ? 'Former borrower' : b.name;
}

// Location chip for a status.
export function locationChip(status) {
  if (status.location === 'on_loan') return chip('On loan', 'info');
  if (status.location === 'missing') return chip('Missing', 'danger');
  if (status.location === 'disposed') return chip('Disposed', 'plain');
  return chip('In store', 'ok');
}

// All chips that describe an item: location, condition, overdue, tag deadline.
export function statusChips(status) {
  const out = [locationChip(status)];
  if (status.overdue) out.push(chip('Overdue', 'danger'));
  if (status.pendingDisposal) out.push(chip('Pending disposal', 'warn'));
  else if (status.condition === 'damaged') out.push(chip('Damaged', 'warn'));
  if (status.awaitingTag) {
    if (status.tagOverdue) out.push(chip('Tag overdue', 'danger'));
    else if (status.tagDueDate) out.push(chip('Needs tag by ' + fmtDate(status.tagDueDate), 'warn'));
    else out.push(chip('Needs a tag', 'warn'));
  }
  return out;
}

// One button row per item: optional thumbnail, short tag, type name, chips, optional extra line.
export function itemRow(snap, item, status, extra, href, thumb) {
  return h('button', { type: 'button', class: 'item-row', onclick: () => go(href || itemHash(item.tag)) },
    thumb || null,
    h('span', { class: 'item-tag mono' }, D().shortTag(item.tag)),
    h('span', { class: 'item-main' },
      h('span', { class: 'item-type' }, typeName(snap, item.type_id)),
      h('span', { class: 'chips' }, statusChips(status)),
      extra ? h('span', { class: 'item-extra' }, extra) : null));
}

// ---- Dialogs ----

// Opens a sheet. build(close) returns the body nodes. Returns {close}.
export function openSheet(title, build, { onClose } = {}) {
  const dlg = h('dialog', { class: 'sheet' });
  const close = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener('close', () => { dlg.remove(); if (onClose) onClose(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  fill(dlg, h('div', { class: 'sheet-body' },
    h('div', { class: 'sheet-head' },
      h('h2', null, title),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '×')),
    build(close)));
  document.body.append(dlg);
  dlg.showModal();
  return { close, dialog: dlg };
}

// Resolves true when the user confirms.
export function confirmDialog(title, message, okLabel = 'Yes', { danger = false, cancelLabel = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    let answer = false;
    openSheet(title, (close) => [
      message ? h('p', null, message) : null,
      h('div', { class: 'stack' },
        h('button', { type: 'button', class: danger ? 'btn btn-danger' : 'btn-primary', onclick: () => { answer = true; close(); } }, okLabel),
        h('button', { type: 'button', class: 'btn', onclick: close }, cancelLabel))
    ], { onClose: () => resolve(answer) });
  });
}

let toastTimer = null;
export function toast(message) {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', class: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

// A danger-coloured line for errors. el.set('...') shows it, el.set('') hides it.
export function errorLine() {
  const el = h('p', { class: 'error', role: 'alert', hidden: true });
  el.set = (msg) => { el.textContent = msg || ''; el.hidden = !msg; };
  return el;
}

// dispatch + show reason inline (when not ok) and warning as toast (when ok). Returns ok.
export async function runOp(op, data, err, extra) {
  const res = await dispatch(op, data, extra);
  if (!res.ok) {
    if (err) err.set(res.reason);
    else toast(res.reason);
    return false;
  }
  if (err) err.set('');
  if (res.warning) toast(res.warning);
  return true;
}

// ---- Form bits ----

// A <label> only around a real form control: a label around a group of buttons would press
// the first button when the label text is tapped.
export function field(label, input, hint) {
  const control = input instanceof HTMLInputElement || input instanceof HTMLSelectElement || input instanceof HTMLTextAreaElement;
  return h(control ? 'label' : 'div', control ? { class: 'field' } : { class: 'field', role: 'group', 'aria-label': label },
    h('span', { class: 'field-label' }, label),
    input,
    hint ? h('span', { class: 'hint' }, hint) : null);
}

// Big toggle buttons. options: [{value, label}]. Returns element with .value getter.
export function toggleGroup(options, value, onChange, cls = '') {
  const wrap = h('div', { class: 'toggles ' + cls, role: 'group' });
  wrap.value = value;
  const buttons = options.map((o) => h('button', {
    type: 'button', class: 'toggle', 'aria-pressed': String(o.value === value),
    onclick: () => {
      wrap.value = o.value;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].value === o.value)));
      if (onChange) onChange(o.value);
    }
  }, o.label));
  fill(wrap, buttons);
  return wrap;
}

export function empty(text) {
  return h('p', { class: 'empty' }, text);
}

// ---- Photos ----

export const PHOTO_KINDS = [
  { value: 'condition', label: 'Condition' },
  { value: 'damage', label: 'Damage' },
  { value: 'disposal', label: 'Disposal' },
  { value: 'evidence', label: 'Evidence' }
];

// Compress and save one photo for an item. Returns {ok, reason}.
export async function savePhoto(tag, file, kind, caption) {
  let blob;
  try {
    blob = await compressImage(file);
  } catch (e) {
    return { ok: false, reason: 'Could not read the photo. Try again.' };
  }
  const photo = {
    photo_id: uuid(), tag, kind, caption: caption || '', taken_at: nowIso(),
    by: getState().settings.userName || '', drive_file_id: ''
  };
  return dispatch('photo.add', { photo }, { photoBlob: blob });
}

// Opens the camera (or the photo picker). Resolves with the File, or null when cancelled.
// Call it straight from a tap, before any await, or phones may block the camera.
// The input sits hidden in <body> while it waits; a newer call drops an older one.
let dropPending = null;
export function pickPhotoFile() {
  if (dropPending) dropPending();
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'file-input camera-input', 'aria-hidden': 'true', tabindex: '-1' });
    let done = false;
    const finish = (file) => {
      if (done) return;
      done = true;
      if (dropPending === drop) dropPending = null;
      input.remove();
      resolve(file || null);
    };
    const drop = () => finish(null);
    dropPending = drop;
    input.addEventListener('change', () => finish(input.files && input.files[0]));
    input.addEventListener('cancel', () => finish(null));
    document.body.append(input);
    input.click();
  });
}

// Camera, then compress and save the photo on this phone. Resolves {ok, reason, cancelled}.
export async function capturePhoto({ tag, kind = 'evidence', caption = '' }) {
  const file = await pickPhotoFile();
  if (!file) return { ok: false, reason: '', cancelled: true };
  const res = await savePhoto(tag, file, kind, caption);
  if (res.ok) toast('Photo saved on this phone');
  else toast('Photo not saved: ' + res.reason);
  return res;
}

// Sheet: pick a photo, kind and caption, then save.
export function photoSheet(tag, defaultKind = 'condition', { onDone, onClose } = {}) {
  openSheet('Add photo', (close) => {
    const err = errorLine();
    const preview = h('div', { class: 'photo-preview', hidden: true });
    const input = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'file-input' });
    const pick = h('button', { type: 'button', class: 'btn', onclick: () => input.click() }, 'Take or choose photo');
    let file = null;
    input.addEventListener('change', () => {
      file = input.files && input.files[0];
      if (!file) return;
      pick.textContent = 'Choose another photo';
      const url = URL.createObjectURL(file);
      fill(preview, h('img', { src: url, alt: 'Chosen photo' }));
      preview.hidden = false;
    });
    const kind = toggleGroup(PHOTO_KINDS, defaultKind, null, 'toggles-2');
    const caption = h('input', { type: 'text', placeholder: 'Optional', autocomplete: 'off' });
    const save = h('button', {
      type: 'button', class: 'btn-primary',
      onclick: async () => {
        if (!file) { err.set('Take or choose a photo first.'); return; }
        save.disabled = true;
        const res = await savePhoto(tag, file, kind.value, caption.value.trim());
        save.disabled = false;
        if (!res.ok) { err.set(res.reason); return; }
        if (res.warning) toast(res.warning);
        toast('Photo saved');
        close();
        if (onDone) onDone();
      }
    }, 'Save photo');
    return [input, pick, preview, field('What it shows', kind), field('Caption', caption), err, save];
  }, { onClose });
}

// Sheet with one photo shown large and a "Remove photo" button (asks first, works offline).
export function photoViewSheet(photo, url, alt) {
  const kind = String(photo.kind || '');
  openSheet(kind.charAt(0).toUpperCase() + kind.slice(1) + ' photo', (close) => [
    h('img', { src: url, alt, class: 'photo-full' }),
    photo.caption ? h('p', null, photo.caption) : null,
    h('p', { class: 'hint' }, 'Taken ' + fmtDate(photo.taken_at) + (photo.by ? ' by ' + photo.by : '')),
    h('button', {
      type: 'button', class: 'btn btn-danger',
      onclick: async () => {
        if (!(await confirmDialog('Remove this photo?',
          "It's moved to the bin in your Google Drive and can be restored there for 30 days.", 'Remove', { danger: true, cancelLabel: 'Keep' }))) return;
        if (await runOp('photo.remove', { photo_id: photo.photo_id, at: nowIso() })) {
          close();
          toast('Photo removed');
        }
      }
    }, 'Remove photo')
  ]);
}

// ---- Icons (simple line drawings, decorative: the button or tab carries the words) ----

export const ICONS = {
  camera: 'M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zm8 3.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  check: 'M4 4h16v16H4zM8 12l3 3 5-6',
  find: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L21 21',
  more: 'M4 6h16M4 12h16M4 18h16'
};

// The app's logo mark (same drawing as icons/icon.svg). Decorative: the text next to it names the app.
export function logo(size = 24) {
  const ns = 'http://www.w3.org/2000/svg';
  const el = (name, attrs) => {
    const n = document.createElementNS(ns, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };
  const svg = el('svg', { viewBox: '0 0 72 72', width: String(size), height: String(size), class: 'logo', 'aria-hidden': 'true', focusable: 'false' });
  svg.append(
    el('rect', { x: '4', y: '4', width: '64', height: '64', rx: '18', fill: '#12151B', stroke: '#FF3B5C', 'stroke-width': '1.5' }),
    el('path', { d: 'M20 22 L30 52 L36 34 L42 52 L52 22', fill: 'none', stroke: '#E8ECF1', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    el('path', { d: 'M26 30 H46', fill: 'none', stroke: '#FF3B5C', 'stroke-width': '2', 'stroke-linecap': 'round' }));
  return svg;
}

export function icon(d, size = 20) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

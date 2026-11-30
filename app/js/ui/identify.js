// Identify by photo: take a photo, pick what it is, and the app says which number to write on it.
// #/identify             step 1 camera -> step 2 type -> step 3 number (stock check) or "Which one is it?"
// #/identify?type=<id>   straight to step 3 for that type (from "Write and tick"), photo optional

import { h, fill, go, replace, backTo, nav, fmtDate, nowIso, itemHash } from './dom.js';
import { errorLine, runOp, toast, savePhoto, typeOf, statusChips, empty } from './components.js';
import { typePicker, itemThumb } from './pickers.js';
import { unfinished, photoOnTick } from './stock.js';
import { startExtra } from './extra.js';
import { takePhoto as openCamera } from './camera.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Identify by photo';
export const live = false;

let s = null; // {step, file, url, typeId, chosen, doneTag}
let viewEl = null;

function setFile(file) {
  if (s.url) URL.revokeObjectURL(s.url);
  s.file = file;
  s.url = file ? URL.createObjectURL(file) : null;
}

function leave() {
  if (nav.depth > 0) history.back();
  else replace(unfinished(getState().snapshot) ? '#/stock' : '#/');
}

// Must run inside a tap (or straight after one) so the phone opens the camera.
function takePhoto({ backOnCancel }) {
  openCamera().then((file) => {
    if (!s || !viewEl) return;
    if (!file) { if (backOnCancel) leave(); return; }
    setFile(file);
    s.step = 2;
    paint();
  });
}

function photoTop() {
  return s.url ? h('img', { class: 'id-photo', src: s.url, alt: 'Photo you just took' }) : null;
}

function step1() {
  return [
    h('p', null, 'Take a photo of the item. Then pick what it is.'),
    h('button', { type: 'button', class: 'btn-primary', onclick: () => takePhoto({ backOnCancel: true }) }, 'Take photo')
  ];
}

function step2() {
  return [
    photoTop(),
    h('h2', null, 'What is it?'),
    typePicker({
      snapshot: () => getState().snapshot, includeOther: true,
      onPick: (t) => { s.typeId = String(t.type_id); s.chosen = ''; s.step = 3; paint(); }
    })
  ];
}

function changeType() {
  return h('button', { type: 'button', class: 'link-btn', onclick: () => { s.step = 2; paint(); } }, 'Pick another type');
}

function addPhotoButton() {
  if (s.file) return null;
  return h('button', {
    type: 'button', class: 'btn',
    onclick: () => openCamera().then((f) => { if (f && s) { setFile(f); paint(); } })
  }, 'Add a photo (optional)');
}

function step3Check(snap, check, type) {
  const err = errorLine();
  const unticked = D().untickedOfType(snap, check.check_id, type.type_id);
  if (!unticked.length) {
    const ticked = (snap.items || []).filter((i) => String(i.type_id) === String(type.type_id) && i.location !== 'disposed' && D().parseTag(i.tag) && !D().parseTag(i.tag).isTemp).length;
    return [
      photoTop(),
      h('p', { class: 'strong' }, ticked ? 'All ' + ticked + ' ' + type.name + ' are already ticked. This one is extra.'
        : 'No ' + type.name + ' with a number is on the list. This one is extra.'),
      h('button', { type: 'button', class: 'btn-primary', onclick: () => startExtra({ file: s.file, typeId: type.type_id }) }, 'Add it as extra'),
      changeType()
    ];
  }
  const tag = unticked.some((i) => i.tag === s.chosen) ? s.chosen : unticked[0].tag;
  const short = D().shortTag(tag);
  const others = unticked.filter((i) => i.tag !== tag);
  const done = h('button', { type: 'button', class: 'btn-primary' }, 'Done, I wrote ' + short);
  done.addEventListener('click', async () => {
    done.disabled = true;
    // No photo yet and "Ask for a photo when I tick" is on: open the camera now, inside the tap.
    const later = !s.file && photoOnTick() ? openCamera() : null;
    const ok = await runOp('stock.mark', { check_id: check.check_id, tag, kind: 'listed', note: '' }, err);
    if (!ok) { done.disabled = false; return; }
    try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(15); } catch (e) { /* not supported */ }
    if (later) {
      toast(short + ' ticked');
      later.then(async (f) => {
        if (!f) return;
        const res = await savePhoto(tag, f, 'evidence', 'Stock check ' + fmtDate(nowIso()));
        toast(res.ok ? 'Photo saved on this phone' : 'Photo not saved: ' + res.reason);
      });
    } else if (s.file) {
      const res = await savePhoto(tag, s.file, 'evidence', 'Stock check ' + fmtDate(nowIso()));
      toast(res.ok ? short + ' ticked. Photo saved on this phone' : short + ' ticked. Photo not saved: ' + res.reason);
    } else {
      toast(short + ' ticked');
    }
    s.doneTag = tag;
    s.step = 4;
    paint();
  });
  return [
    photoTop(),
    h('p', null, type.name),
    h('p', { class: 'strong' }, 'Write this number on it:'),
    h('div', { class: 'write-number mono', 'aria-live': 'polite' }, short),
    done,
    err,
    others.length ? h('div', { class: 'stack' },
      h('p', { class: 'hint' }, 'or pick another'),
      h('div', { class: 'chips pick-chips' }, others.map((i) => h('button', {
        type: 'button', class: 'tag-chip mono', onclick: () => { s.chosen = i.tag; paint(); }
      }, D().shortTag(i.tag))))) : null,
    addPhotoButton(),
    changeType()
  ];
}

function step3NoCheck(snap, type) {
  const err = errorLine();
  const rows = D().listItems(snap, 'all', nowIso()).find((g) => g.type && String(g.type.type_id) === String(type.type_id));
  const pick = async (item) => {
    if (s.file) {
      const res = await savePhoto(item.tag, s.file, 'evidence', 'Identified ' + fmtDate(nowIso()));
      if (!res.ok) { err.set(res.reason); return; }
      toast('Photo saved on this phone');
    }
    go(itemHash(item.tag));
  };
  return [
    photoTop(),
    h('h2', null, 'Which one is it?'),
    h('p', { class: 'hint' }, type.name + '. No stock check is running.'),
    err,
    rows ? h('div', { class: 'stack' }, rows.rows.map((r) => h('button', { type: 'button', class: 'item-row', onclick: () => pick(r.item) },
      itemThumb(snap, r.item),
      h('span', { class: 'item-tag mono' }, D().shortTag(r.item.tag)),
      h('span', { class: 'item-main' }, h('span', { class: 'chips' }, statusChips(r.status)))))) : empty('No items of this type yet.'),
    h('button', { type: 'button', class: 'btn', onclick: () => startExtra({ file: s.file, typeId: type.type_id }) }, 'It is not on the list'),
    changeType()
  ];
}

function step4() {
  return [
    photoTop(),
    h('p', { class: 'strong ok-text', role: 'status' }, '✓ ' + D().shortTag(s.doneTag) + ' ticked'),
    h('button', {
      type: 'button', class: 'btn-primary',
      onclick: () => { setFile(null); s.step = 1; s.typeId = ''; s.chosen = ''; paint(); takePhoto({ backOnCancel: false }); }
    }, 'Next item'),
    h('button', { type: 'button', class: 'btn', onclick: () => backTo('#/stock') }, 'Back to stock check')
  ];
}

function paint() {
  if (!viewEl || !s) return;
  const snap = getState().snapshot;
  let body;
  if (s.step === 1) body = step1();
  else if (s.step === 2) body = step2();
  else if (s.step === 4) body = step4();
  else {
    const type = typeOf(snap, s.typeId);
    if (!type) { s.step = 2; body = step2(); }
    else {
      const check = unfinished(snap);
      body = check ? step3Check(snap, check, type) : step3NoCheck(snap, type);
    }
  }
  fill(viewEl, h('div', { class: 'stack' }, body));
  window.scrollTo(0, 0);
}

export function render(view, p) {
  viewEl = view;
  if (s && s.url) URL.revokeObjectURL(s.url);
  const typeId = p.query.get('type') || '';
  s = { step: typeId ? 3 : 1, file: null, url: null, typeId, chosen: '', doneTag: '' };
  paint();
  if (!typeId) takePhoto({ backOnCancel: true });
  return () => { viewEl = null; };
}

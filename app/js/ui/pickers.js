// Pick instead of type: thumbnails, the find-as-you-type box (autocomplete) and the type grid.

import { h, fill, nowIso, uuid } from './dom.js';
import { statusChips, typeName, sortedTypes, openSheet, errorLine, runOp, field, toggleGroup } from './components.js';
import { getState, getPhotoUrl } from '../state.js';

const D = () => globalThis.Domain;

// ---- Thumbnails ----

// Newest photo per item tag and per type, built once per snapshot. Loose photos (no tag) are skipped.
let indexSnap = null;
let index = null;
function photoIndex(snap) {
  if (snap === indexSnap && index) return index;
  const typeByTag = new Map(((snap && snap.items) || []).map((i) => [String(i.tag).toUpperCase(), String(i.type_id)]));
  const byTag = new Map();
  const byType = new Map();
  const newer = (a, b) => !b || String(a.taken_at) > String(b.taken_at);
  for (const p of (snap && snap.photos) || []) {
    const t = String(p.tag || '').toUpperCase();
    if (!t) continue;
    if (newer(p, byTag.get(t))) byTag.set(t, p);
    const ty = typeByTag.get(t);
    if (ty !== undefined && newer(p, byType.get(ty))) byType.set(ty, p);
  }
  indexSnap = snap;
  index = { byTag, byType };
  return index;
}

export function hasPhoto(snap, tag) {
  return photoIndex(snap).byTag.has(String(tag || '').toUpperCase());
}

// getPhotoUrl owns the object URLs; here we only share lookups that are still running.
const running = new Map();
function urlOf(photo) {
  if (!photo) return Promise.resolve(null);
  const id = photo.photo_id;
  if (!running.has(id)) {
    const p = getPhotoUrl(photo).catch(() => null);
    running.set(id, p);
    p.finally(() => running.delete(id));
  }
  return running.get(id);
}

// Object URL of the newest photo of an item, or null.
export function thumbFor(snap, tag) {
  return urlOf(photoIndex(snap).byTag.get(String(tag || '').toUpperCase()));
}

// Object URL of the newest photo of any item of that type, or null.
export function typeThumb(snap, typeId) {
  return urlOf(photoIndex(snap).byType.get(String(typeId)));
}

export function initials(name) {
  const words = String(name || '').split(/\s+/).map((w) => w.replace(/[^A-Za-z0-9]/g, '')).filter(Boolean);
  return (words.slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase();
}

// A square that shows initials at once and swaps in the photo when it is ready. Never blocks rendering.
function thumbBox(urlPromise, alt, label, cls) {
  const box = h('span', { class: 'thumb-sm ' + (cls || ''), 'aria-hidden': 'true' }, label);
  urlPromise.then((url) => {
    if (!url) return;
    box.removeAttribute('aria-hidden');
    fill(box, h('img', { src: url, alt }));
  });
  return box;
}

export function itemThumb(snap, item, cls) {
  const name = typeName(snap, item.type_id);
  return thumbBox(thumbFor(snap, item.tag), name + ' ' + D().shortTag(item.tag), initials(name), cls);
}

export function typeThumbEl(snap, type, cls) {
  return thumbBox(typeThumb(snap, type.type_id), type.name, initials(type.name), cls);
}

// ---- Autocomplete ----

let acSeq = 0;

// One big box with live matches below (max 8). Digits match anywhere in the short tag ("183",
// "18-00", "003"); words match the type name in any order ("gui dao"). Tap, or Enter, picks.
// snapshot: object or function returning the current one. filter(row) keeps a row.
// chips(row) replaces the status chips. extra(query, rows) adds a node above the matches.
// onPick(item, row); return false to keep the typed text. limit: most matches shown (default 8).
export function autocomplete({ snapshot, placeholder, label, filter, onPick, chips, extra, limit = 8 }) {
  const id = 'ac' + (++acSeq);
  const snapNow = () => (typeof snapshot === 'function' ? snapshot() : snapshot) || getState().snapshot;
  const input = h('input', {
    type: 'text', inputmode: 'text', class: 'ac-input', placeholder: placeholder || '', autocomplete: 'off',
    autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go', role: 'combobox', 'aria-autocomplete': 'list',
    'aria-expanded': 'false', 'aria-controls': id + '-list', 'aria-label': label || placeholder || 'Find'
  });
  const extraEl = h('div', { class: 'ac-extra' });
  const list = h('div', { class: 'ac-list', id: id + '-list', role: 'listbox', 'aria-label': 'Matches' });
  let rows = [];
  let active = 0;

  function mark() {
    Array.from(list.querySelectorAll('[role="option"]')).forEach((el, i) => {
      el.setAttribute('aria-selected', String(i === active));
      if (i === active) el.scrollIntoView({ block: 'nearest' });
    });
    if (rows.length) input.setAttribute('aria-activedescendant', id + '-o' + active);
    else input.removeAttribute('aria-activedescendant');
  }

  function pick(row) {
    if (!row) return;
    const keep = onPick(row.item, row) === false;
    if (!keep) { input.value = ''; input.dispatchEvent(new Event('input')); }
  }

  function render() {
    const q = input.value.trim();
    const snap = snapNow();
    if (!q) {
      rows = [];
      fill(list);
      fill(extraEl);
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      return;
    }
    rows = D().search(snap, q, nowIso(), limit > 8 ? limit + 20 : undefined).filter((r) => !filter || filter(r)).slice(0, limit);
    if (active >= rows.length) active = 0;
    fill(extraEl, extra ? extra(q, rows) : null);
    input.setAttribute('aria-expanded', String(rows.length > 0));
    fill(list, rows.length ? rows.map((r, i) => {
      const name = typeName(snap, r.item.type_id);
      return h('div', {
        role: 'option', id: id + '-o' + i, class: 'ac-row', 'aria-selected': String(i === active),
        onclick: () => pick(r)
      },
      itemThumb(snap, r.item),
      h('span', { class: 'ac-tag mono' }, D().shortTag(r.item.tag)),
      h('span', { class: 'ac-main' },
        h('span', { class: 'ac-type' }, name),
        h('span', { class: 'chips' }, chips ? chips(r) : statusChips(r.status))));
    }) : h('p', { class: 'empty ac-empty', role: 'status' }, 'No match. Check the number or try the weapon name.'));
    mark();
  }

  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); active = (active + 1) % rows.length; mark(); }
    else if (e.key === 'ArrowUp' && rows.length) { e.preventDefault(); active = (active - 1 + rows.length) % rows.length; mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(rows[active]); }
    else if (e.key === 'Escape' && input.value) { e.preventDefault(); input.value = ''; input.dispatchEvent(new Event('input')); }
  });

  const el = h('div', { class: 'ac' }, input, extraEl, list);
  el.input = input;
  el.refresh = render;
  el.focus = () => input.focus();
  el.setValue = (v) => { input.value = v; active = 0; render(); };
  return el;
}

// ---- Types ----

export const SECTIONS = [{ value: 'weapons', label: 'Weapons' }, { value: 'costumes', label: 'Costumes' }, { value: 'equipment', label: 'Equipment' }];
const UNITS = [{ value: 'piece', label: 'Piece' }, { value: 'pair', label: 'Pair' }, { value: 'set', label: 'Set' }];

export function sectionLabel(section) {
  const s = SECTIONS.find((x) => x.value === section);
  return s ? s.label : 'Other';
}

// Sheet: a new type (name, section, unit). onCreated(type) after it is saved.
export function newTypeSheet(onCreated, initialName = '') {
  openSheet('New type', (close) => {
    const err = errorLine();
    const name = h('input', { type: 'text', placeholder: 'e.g. Staff (Gun)', autocomplete: 'off', value: initialName });
    const section = toggleGroup(SECTIONS, 'weapons', null, 'toggles-3');
    const unit = toggleGroup(UNITS, 'piece', null, 'toggles-3');
    const save = h('button', { type: 'button', class: 'btn-primary' }, 'Add type');
    save.addEventListener('click', async () => {
      const snap = getState().snapshot;
      const maxOrder = Math.max(0, ...(snap.types || []).map((t) => Number(t.order) || 0));
      const type = { type_id: uuid(), name: name.value.trim(), section: section.value, unit: unit.value, order: maxOrder + 1 };
      if (await runOp('type.upsert', { type }, err)) { close(); onCreated(type); }
    });
    return [field('Name', name), field('Section', section), field('Counted as', unit), err, save];
  });
}

// Searchable grid of types: photo (or initials), name, section and count.
// includeOther adds a last tile "Something else" that makes a new type. onPick(type).
export function typePicker({ snapshot, onPick, includeOther, selected }) {
  const snapNow = () => (typeof snapshot === 'function' ? snapshot() : snapshot) || getState().snapshot;
  const filter = h('input', { type: 'search', class: 'tp-filter', placeholder: 'Filter, e.g. sword', autocomplete: 'off', 'aria-label': 'Filter types' });
  const grid = h('div', { class: 'type-grid' });

  function render() {
    const snap = snapNow();
    const words = filter.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const counts = new Map();
    (snap.items || []).forEach((i) => {
      if (i.location === 'disposed') return;
      counts.set(String(i.type_id), (counts.get(String(i.type_id)) || 0) + 1);
    });
    const types = sortedTypes(snap).filter((t) => {
      const hay = (String(t.name) + ' ' + sectionLabel(t.section)).toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const tiles = types.map((t) => {
      const n = counts.get(String(t.type_id)) || 0;
      return h('button', {
        type: 'button', class: 'type-tile', 'aria-pressed': selected ? String(String(selected) === String(t.type_id)) : null,
        onclick: () => onPick(t)
      },
      typeThumbEl(snap, t, 'thumb-tile'),
      h('span', { class: 'tile-name' }, t.name),
      h('span', { class: 'tile-meta' }, sectionLabel(t.section) + ' · ' + n));
    });
    if (includeOther) {
      tiles.push(h('button', {
        type: 'button', class: 'type-tile tile-other',
        onclick: () => newTypeSheet((t) => onPick(t), filter.value.trim())
      }, h('span', { class: 'thumb-sm thumb-tile', 'aria-hidden': 'true' }, '+'),
      h('span', { class: 'tile-name' }, 'Something else'),
      h('span', { class: 'tile-meta' }, 'New type')));
    }
    fill(grid, tiles.length ? tiles : h('p', { class: 'empty' }, 'No type matches.'));
  }

  filter.addEventListener('input', render);
  render();
  const el = h('div', { class: 'type-picker stack' }, filter, grid);
  el.refresh = render;
  return el;
}

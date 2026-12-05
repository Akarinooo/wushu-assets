// Stock check: tick every item seen (tap a number, or find it by number or name), photos as proof,
// "Identify by photo" for items with no number yet, and "Something not on the list".

import { h, fill, go, replace, fmtDate, fmtTime, nowIso, uuid } from './dom.js';
import {
  openSheet, confirmDialog, errorLine, runOp, field, empty, toast, chip, capturePhoto, icon, ICONS,
  leftoversBanner, removeType, sortedTypes
} from './components.js';
import { autocomplete, typeThumbEl, hasPhoto, SECTIONS } from './pickers.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Stock check';
export const live = true;

const PHOTO_KEY = 'wushu.photoOnTick';
const openTypes = new Set(); // sections the user expanded (kept across re-renders)
let sectionFilter = 'all';
let autoOpen = new Set(); // sections opened because the find box matches something in them
let flashTag = '';
let viewEl = null;
let ui = null; // {checkId, ac, bar, count, filters, body, err, leftovers}

export function photoOnTick() {
  try { return localStorage.getItem(PHOTO_KEY) !== 'off'; } catch (e) { return true; }
}
function setPhotoOnTick(on) {
  try { localStorage.setItem(PHOTO_KEY, on ? 'on' : 'off'); } catch (e) { /* private mode: keep default */ }
}

export function unfinished(snap) {
  return (snap.stockChecks || []).filter((c) => !c.finished_at)
    .sort((a, b) => (a.started_at < b.started_at ? 1 : -1))[0] || null;
}

function lastFinished(snap) {
  return (snap.stockChecks || []).filter((c) => c.finished_at)
    .sort((a, b) => (a.finished_at < b.finished_at ? 1 : -1))[0] || null;
}

const up = (t) => String(t || '').toUpperCase();

function foundSet(snap, check) {
  return new Set((snap.stockScans || [])
    .filter((s) => s.check_id === check.check_id && s.kind === 'listed').map((s) => up(s.tag)));
}

export function evidenceCaption() {
  return 'Stock check ' + fmtDate(nowIso());
}

function buzz() {
  try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(15); } catch (e) { /* not supported */ }
}

// Tick one item. Opens the camera first (inside the tap) when "Ask for a photo" is on.
function tick(item) {
  const snap = getState().snapshot;
  const check = unfinished(snap);
  if (!check) return;
  const short = D().shortTag(item.tag);
  flashTag = up(item.tag);
  if (foundSet(snap, check).has(up(item.tag))) {
    toast(short + ' is already ticked');
    paint();
    return;
  }
  if (photoOnTick()) capturePhoto({ tag: item.tag, kind: 'evidence', caption: evidenceCaption() });
  buzz();
  runOp('stock.mark', { check_id: check.check_id, tag: item.tag, kind: 'listed', note: '' }, ui && ui.err)
    .then((ok) => { if (ok) toast(short + ' ticked'); });
}

function untick(item) {
  const check = unfinished(getState().snapshot);
  if (!check) return;
  runOp('stock.mark', { check_id: check.check_id, tag: item.tag, kind: 'listed', note: '', unmark: true }, ui && ui.err);
}

// ---- "Something not on the list" ----

function numberStep(check, body, close) {
  const err = errorLine();
  const input = h('input', { type: 'text', inputmode: 'numeric', class: 'mono big-input', placeholder: '18050', autocomplete: 'off' });
  const note = h('input', { type: 'text', placeholder: 'Optional, e.g. "spear, red tassel"', autocomplete: 'off' });
  const check2 = h('p', { class: 'hint', 'aria-live': 'polite' });
  const noteBox = h('div', { class: 'stack', hidden: true },
    h('p', { class: 'warn-text' }, 'Not on the list. It will show under "Found but not on the list".'),
    field('Note', note));
  const save = h('button', { type: 'button', class: 'btn-primary' }, 'Save');
  function validate() {
    const snap = getState().snapshot;
    const v = input.value.trim();
    if (!v) { check2.textContent = ''; noteBox.hidden = true; return null; }
    const n = D().normalizeTag(v, snap.settings);
    if (!n.ok) { check2.textContent = n.reason; check2.className = 'hint warn-text'; noteBox.hidden = true; return null; }
    const item = (snap.items || []).find((i) => up(i.tag) === n.tag && i.location !== 'disposed');
    check2.className = 'hint ok-text';
    if (item) {
      check2.textContent = D().shortTag(n.tag) + ' is on the list. Saving ticks it.';
      noteBox.hidden = true;
      save.textContent = 'Tick ' + D().shortTag(n.tag);
    } else {
      check2.textContent = D().shortTag(n.tag) + ' looks right.';
      noteBox.hidden = false;
      save.textContent = 'Save ' + D().shortTag(n.tag);
    }
    return { n, item };
  }
  input.addEventListener('input', () => { err.set(''); validate(); });
  save.addEventListener('click', async () => {
    const r = validate();
    if (!r) { err.set(input.value.trim() ? D().normalizeTag(input.value, getState().snapshot.settings).reason : 'Type the number on the item.'); return; }
    if (r.item) { close(); tick(r.item); return; }
    if (await runOp('stock.mark', { check_id: check.check_id, tag: r.n.tag, kind: 'unlisted', note: note.value.trim() }, err)) {
      toast(D().shortTag(r.n.tag) + ' saved');
      close();
    }
  });
  [input, note].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } }));
  fill(body, field('Number written on it', input), check2, noteBox, err, save);
  input.focus();
}

function notOnListSheet(check) {
  openSheet('Something not on the list', (close) => {
    const body = h('div', { class: 'stack' },
      h('p', { class: 'strong' }, 'Does it have a number written on it?'),
      h('div', { class: 'toggles' },
        h('button', { type: 'button', class: 'toggle', onclick: () => numberStep(check, body, close) }, 'Yes'),
        h('button', { type: 'button', class: 'toggle', onclick: () => { close(); go('#/extra'); } }, 'No')),
      h('button', { type: 'button', class: 'btn', onclick: () => { close(); go('#/extra?preset=old'); } },
        'Old item from the 2026 disposal form'));
    return [body];
  });
}

// ---- Screen ----

function renderStart(view) {
  const snap = getState().snapshot;
  const err = errorLine();
  const last = lastFinished(snap);
  const start = h('button', { type: 'button', class: 'btn-primary' }, 'Start stock check');
  start.addEventListener('click', async () => {
    start.disabled = true;
    await runOp('stock.start', { check: { check_id: uuid(), started_at: nowIso(), by: getState().settings.userName || '' } }, err);
    start.disabled = false;
  });
  fill(view, h('div', { class: 'stack' },
    h('p', null, 'Tick every item you can see in the store. Nothing changes until you finish and choose what to do.'),
    leftoversBanner(snap, '', () => { if (viewEl) render(viewEl); }),
    err, start,
    h('button', { type: 'button', class: 'btn', onclick: () => go('#/identify') }, 'Identify by photo'),
    last ? h('a', { class: 'btn', href: '#/stock/result/' + encodeURIComponent(last.check_id) },
      'Last check: ' + fmtDate(last.finished_at) + ' — see results') : null));
}

export function render(view) {
  viewEl = view;
  const snap = getState().snapshot;
  const check = unfinished(snap);
  if (!check) { ui = null; renderStart(view); return () => { viewEl = null; }; }

  const err = errorLine();
  const bar = h('div', { class: 'progress-fill' });
  const barWrap = h('div', { class: 'progress-bar', role: 'progressbar', 'aria-label': 'Items found', 'aria-valuemin': '0' }, bar);
  const count = h('p', { class: 'progress', 'aria-live': 'polite' });
  const ac = autocomplete({
    placeholder: 'Find a number or name', label: 'Find a number or name to tick',
    filter: (r) => r.status.location !== 'disposed',
    chips: (r) => {
      const c = unfinished(getState().snapshot);
      const ticked = c && foundSet(getState().snapshot, c).has(up(r.item.tag));
      return [ticked ? chip('✓ Ticked', 'ok') : chip('Not ticked', 'plain'),
        r.status.location === 'on_loan' ? chip('On loan', 'info') : null];
    },
    onPick: (item) => {
      const it = (getState().snapshot.items || []).find((i) => up(i.tag) === up(item.tag));
      const typeSection = ((getState().snapshot.types || []).find((t) => String(t.type_id) === String(it.type_id)) || {}).section;
      if (sectionFilter !== 'all' && typeSection !== sectionFilter) sectionFilter = 'all';
      openTypes.add(String(it.type_id));
      tick(it);
    }
  });
  ac.input.addEventListener('input', () => {
    const q = ac.input.value.trim();
    autoOpen = new Set(q ? D().search(getState().snapshot, q, nowIso()).map((r) => String(r.item.type_id)) : []);
    applyOpen();
  });
  const photoBox = h('input', { type: 'checkbox', class: 'tick', checked: photoOnTick() });
  photoBox.addEventListener('change', () => setPhotoOnTick(photoBox.checked));
  const filters = h('div', { class: 'section-filter', role: 'group', 'aria-label': 'Show section' });
  const body = h('div', { class: 'stack' });
  const leftovers = h('div', { hidden: true });

  ui = { checkId: check.check_id, ac, bar, barWrap, count, filters, body, err, leftovers, details: new Map() };

  const finish = h('button', { type: 'button', class: 'btn-primary' }, 'Finish check');
  finish.addEventListener('click', async () => {
    const s = getState().snapshot;
    const c = unfinished(s);
    if (!c) return;
    const groups = D().listItems(s, 'all', nowIso());
    const found = foundSet(s, c);
    let missingCount = 0;
    groups.forEach((g) => g.rows.forEach((r) => { if (!found.has(up(r.item.tag))) missingCount++; }));
    if (!(await confirmDialog('Finish the check?', missingCount
      ? missingCount + ' items are not ticked. You can still decide what to do with each one.' : 'Everything is ticked.', 'Finish check'))) return;
    if (await runOp('stock.finish', { check_id: c.check_id, finished_at: nowIso() }, err)) {
      replace('#/stock/result/' + encodeURIComponent(c.check_id));
    }
  });

  fill(view, h('div', { class: 'stack' },
    h('div', { class: 'sticky-head' }, barWrap, count, ac),
    h('p', { class: 'hint' }, 'Started ' + fmtDate(check.started_at) + ' ' + fmtTime(check.started_at) + (check.by ? ' by ' + check.by : '')),
    h('button', { type: 'button', class: 'btn-primary', onclick: () => go('#/identify') }, 'Identify by photo'),
    h('label', { class: 'tick-row' }, photoBox, h('span', null, 'Ask for a photo when I tick')),
    leftovers,
    filters,
    err,
    body,
    h('div', { class: 'stack actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => notOnListSheet(unfinished(getState().snapshot)) }, 'Something not on the list'),
      finish)));
  paint();
  return () => { viewEl = null; ui = null; };
}

// Main re-render keeps the find box (and the keyboard) alive.
export function refresh() {
  if (!viewEl) return;
  const check = unfinished(getState().snapshot);
  if (!ui || !check || check.check_id !== ui.checkId) { render(viewEl); return; }
  paint();
}

function applyOpen() {
  if (!ui) return;
  ui.details.forEach((det, key) => { det.open = openTypes.has(key) || autoOpen.has(key); });
}

function paint() {
  if (!ui) return;
  const snap = getState().snapshot;
  const check = unfinished(snap);
  if (!check) return;
  const found = foundSet(snap, check);
  const groups = D().listItems(snap, 'all', nowIso());
  const sectionOf = (g) => (g.type && g.type.section) || '';

  // Totals per section.
  const tot = { all: [0, 0] };
  SECTIONS.forEach((s) => { tot[s.value] = [0, 0]; });
  groups.forEach((g) => g.rows.forEach((r) => {
    const f = found.has(up(r.item.tag)) ? 1 : 0;
    tot.all[0] += f; tot.all[1] += 1;
    if (tot[sectionOf(g)]) { tot[sectionOf(g)][0] += f; tot[sectionOf(g)][1] += 1; }
  }));

  const pct = tot.all[1] ? Math.round((tot.all[0] / tot.all[1]) * 100) : 0;
  ui.bar.style.width = pct + '%';
  ui.barWrap.setAttribute('aria-valuemax', String(tot.all[1]));
  ui.barWrap.setAttribute('aria-valuenow', String(tot.all[0]));
  fill(ui.count, h('strong', null, String(tot.all[0])), ' of ' + tot.all[1] + ' found');
  ui.ac.refresh();

  fill(ui.filters, [{ value: 'all', label: 'All' }].concat(SECTIONS).map((s) => h('button', {
    type: 'button', class: 'filter-chip', 'aria-pressed': String(sectionFilter === s.value),
    onclick: () => { sectionFilter = s.value; paint(); }
  }, s.label + ' ', h('span', { class: 'filter-count' }, tot[s.value][0] + '/' + tot[s.value][1]))));

  ui.details = new Map();
  const shown = groups.filter((g) => sectionFilter === 'all' || sectionOf(g) === sectionFilter);
  const sections = shown.map((g) => {
    const key = g.type ? String(g.type.type_id) : '_other';
    const name = g.type ? g.type.name : 'Other';
    const f = g.rows.filter((r) => found.has(up(r.item.tag))).length;
    const next = g.type ? D().nextUnticked(snap, check.check_id, g.type.type_id) : null;
    const det = h('details', { class: 'card type-section', open: openTypes.has(key) || autoOpen.has(key) },
      h('summary', null,
        g.type ? typeThumbEl(snap, g.type) : h('span', { class: 'thumb-sm', 'aria-hidden': 'true' }, '?'),
        h('span', { class: 'sum-name' }, name),
        h('span', { class: 'count' + (f === g.rows.length ? ' ok-text' : '') },
          (f === g.rows.length ? '✓ ' : '') + f + '/' + g.rows.length)),
      next ? h('div', { class: 'next-row' },
        h('span', null, 'Next number to write: ', h('span', { class: 'mono strong' }, D().shortTag(next))),
        h('button', { type: 'button', class: 'btn small', onclick: () => go('#/identify?type=' + encodeURIComponent(g.type.type_id)) }, 'Write and tick')) : null,
      h('div', { class: 'tag-grid' }, g.rows.map((r) => {
        const isFound = found.has(up(r.item.tag));
        const short = D().shortTag(r.item.tag);
        const photo = hasPhoto(snap, r.item.tag);
        const btn = h('button', {
          type: 'button', class: 'tag-chip mono', 'aria-pressed': String(isFound), 'data-tag': up(r.item.tag),
          'aria-label': short + (isFound ? ', ticked' : ', not ticked') + (photo ? ', has a photo' : '') + (r.status.location === 'on_loan' ? ', on loan' : ''),
          onclick: () => (isFound ? untick(r.item) : tick(r.item))
        },
        h('span', null, (isFound ? '✓ ' : '') + short),
        r.status.location === 'on_loan' ? h('small', null, 'on loan') : null,
        photo ? h('span', { class: 'photo-dot', 'aria-hidden': 'true' }) : null);
        const cam = h('button', {
          type: 'button', class: 'cam-btn', 'aria-label': 'Add photo of ' + short,
          onclick: () => capturePhoto({ tag: r.item.tag, kind: 'evidence', caption: evidenceCaption() })
        }, icon(ICONS.camera));
        return h('div', { class: 'tag-cell' }, btn, cam);
      })));
    det.addEventListener('toggle', () => {
      if (det.open) openTypes.add(key);
      else { openTypes.delete(key); autoOpen.delete(key); }
    });
    ui.details.set(key, det);
    return det;
  });

  const extras = (snap.stockScans || []).filter((s) => s.check_id === check.check_id && s.kind !== 'listed');
  const extraList = extras.length ? h('div', { class: 'stack' },
    h('h2', { class: 'label' }, 'Not on the list'),
    extras.map((s) => h('div', { class: 'row' },
      s.kind === 'unmarked' && s.tag
        ? h('span', null, 'Added as new item ', h('span', { class: 'mono strong' }, D().shortTag(s.tag)))
        : h('span', null, s.kind === 'unlisted' ? h('span', { class: 'mono strong' }, D().shortTag(s.tag)) : 'No number',
          s.note ? ' · ' + s.note : ''),
      h('button', {
        type: 'button', class: 'btn small inline',
        onclick: () => runOp('stock.mark', { check_id: check.check_id, tag: s.tag, kind: s.kind, note: s.note, unmark: true }, ui.err)
      }, 'Remove')))) : null;

  // Sections with no items at all (e.g. a duplicate made by mistake): in list order, with a remove action.
  const order = new Map(sortedTypes(snap).map((t, i) => [String(t.type_id), i]));
  const pos = (t) => (t && order.has(String(t.type_id)) ? order.get(String(t.type_id)) : Infinity);
  const blocks = shown.map((g, i) => ({ at: pos(g.type), el: sections[i] }));
  D().emptyTypes(snap).filter((t) => sectionFilter === 'all' || (t.section || '') === sectionFilter).forEach((t) => {
    blocks.push({ at: pos(t), el: h('div', { class: 'card type-section' },
      h('div', { class: 'next-row', style: 'padding: 12px 16px' },
        h('span', null, h('span', { class: 'strong' }, t.name), ' · no items'),
        h('button', { type: 'button', class: 'btn small inline', onclick: () => removeType(t) }, 'Remove empty section'))) });
  });
  blocks.sort((a, b) => a.at - b.at);
  const banner = leftoversBanner(snap, check.check_id, () => refresh());
  fill(ui.leftovers, banner);
  ui.leftovers.hidden = !banner; // no empty gap in the stack when there is nothing to show
  fill(ui.body, blocks.length ? blocks.map((b) => b.el) : empty('No items on the list yet'), extraList);

  if (flashTag) {
    const el = ui.body.querySelector('[data-tag="' + flashTag.replace(/"/g, '') + '"]');
    flashTag = '';
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1500);
    }
  }
}

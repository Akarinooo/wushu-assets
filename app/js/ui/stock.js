// Stock check: tick every item seen, add numbers not on the list, note unmarked items.

import { h, fill, replace, fmtDate, fmtTime, nowIso, uuid } from './dom.js';
import {
  openSheet, confirmDialog, errorLine, runOp, field, empty, toast, sortedTypes, typeName
} from './components.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Stock check';
export const live = true;

const openTypes = new Set(); // sections the user expanded (kept across re-renders)

function unfinished(snap) {
  return (snap.stockChecks || []).filter((c) => !c.finished_at)
    .sort((a, b) => (a.started_at < b.started_at ? 1 : -1))[0] || null;
}

function lastFinished(snap) {
  return (snap.stockChecks || []).filter((c) => c.finished_at)
    .sort((a, b) => (a.finished_at < b.finished_at ? 1 : -1))[0] || null;
}

function addNumberSheet(check) {
  openSheet('Add number', (close) => {
    const err = errorLine();
    const input = h('input', { type: 'text', inputmode: 'numeric', class: 'mono big-input', placeholder: '18050', autocomplete: 'off' });
    const note = h('input', { type: 'text', placeholder: 'Optional, e.g. "spear, red tassel"', autocomplete: 'off' });
    const noteBox = h('div', { class: 'stack', hidden: true },
      h('p', { class: 'warn-text' }, 'Not on the list. It will show under "Found but not on the list".'),
      field('Note', note));
    let pendingTag = '';
    input.addEventListener('input', () => { noteBox.hidden = true; pendingTag = ''; save.textContent = 'Add'; });
    const save = h('button', { type: 'button', class: 'btn-primary' }, 'Add');
    save.addEventListener('click', async () => {
      const snap = getState().snapshot;
      const n = D().normalizeTag(input.value, snap.settings);
      if (!n.ok) { err.set(n.reason); return; }
      err.set('');
      const item = (snap.items || []).find((i) => String(i.tag).toUpperCase() === n.tag && i.location !== 'disposed');
      if (item) {
        const seen = (snap.stockScans || []).some((s) => s.check_id === check.check_id && s.kind === 'listed' && String(s.tag).toUpperCase() === n.tag);
        if (seen) { toast(D().shortTag(n.tag) + ' was already ticked'); close(); return; }
        if (await runOp('stock.mark', { check_id: check.check_id, tag: item.tag, kind: 'listed', note: '' }, err)) {
          toast(D().shortTag(n.tag) + ' ticked');
          close();
        }
        return;
      }
      if (pendingTag !== n.tag) {
        pendingTag = n.tag;
        noteBox.hidden = false;
        save.textContent = 'Save ' + D().shortTag(n.tag);
        note.focus();
        return;
      }
      if (await runOp('stock.mark', { check_id: check.check_id, tag: n.tag, kind: 'unlisted', note: note.value.trim() }, err)) {
        toast(D().shortTag(n.tag) + ' saved');
        close();
      }
    });
    [input, note].forEach((el) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } }));
    return [field('Number on the item', input), noteBox, err, save];
  });
  setTimeout(() => { const i = document.querySelector('dialog .big-input'); if (i) i.focus(); }, 50);
}

function unmarkedSheet(check, snap) {
  openSheet('Unmarked item', (close) => {
    const err = errorLine();
    const types = sortedTypes(snap);
    const sel = h('select', null,
      h('option', { value: '' }, 'Pick a type'),
      types.map((t) => h('option', { value: t.type_id }, t.name)),
      h('option', { value: '?' }, 'Not sure'));
    const note = h('input', { type: 'text', placeholder: 'e.g. no number, blue handle', autocomplete: 'off' });
    const save = h('button', { type: 'button', class: 'btn-primary' }, 'Save');
    save.addEventListener('click', async () => {
      if (!sel.value) { err.set('Pick a type, or "Not sure".'); return; }
      const what = sel.value === '?' ? '' : typeName(snap, sel.value);
      const text = [what, note.value.trim()].filter(Boolean).join(': ');
      if (await runOp('stock.mark', { check_id: check.check_id, tag: '', kind: 'unmarked', note: text }, err)) {
        toast('Unmarked item saved');
        close();
      }
    });
    return [h('p', null, 'An item with no number on it.'), field('Type', sel), field('Note', note), err, save];
  });
}

export function render(view) {
  const snap = getState().snapshot;
  const check = unfinished(snap);
  const err = errorLine();

  if (!check) {
    const last = lastFinished(snap);
    const start = h('button', { type: 'button', class: 'btn-primary' }, 'Start stock check');
    start.addEventListener('click', async () => {
      start.disabled = true;
      await runOp('stock.start', { check: { check_id: uuid(), started_at: nowIso(), by: getState().settings.userName || '' } }, err);
      start.disabled = false;
    });
    fill(view, h('div', { class: 'stack' },
      h('p', null, 'Tick every item you can see in the store. Nothing changes until you finish and choose what to do.'),
      err, start,
      last ? h('a', { class: 'btn', href: '#/stock/result/' + encodeURIComponent(last.check_id) },
        'Last check: ' + fmtDate(last.finished_at) + ' — see results') : null));
    return;
  }

  const scans = (snap.stockScans || []).filter((s) => s.check_id === check.check_id);
  const found = new Set(scans.filter((s) => s.kind === 'listed').map((s) => String(s.tag).toUpperCase()));
  const groups = D().listItems(snap, 'all', nowIso());
  let total = 0;
  let foundCount = 0;
  groups.forEach((g) => g.rows.forEach((r) => { total++; if (found.has(String(r.item.tag).toUpperCase())) foundCount++; }));

  const sections = groups.map((g) => {
    const key = g.type ? String(g.type.type_id) : '_other';
    const f = g.rows.filter((r) => found.has(String(r.item.tag).toUpperCase())).length;
    const det = h('details', { class: 'card type-section', open: openTypes.has(key) },
      h('summary', null,
        h('span', null, g.type ? g.type.name : 'Other'),
        h('span', { class: 'count' + (f === g.rows.length ? ' ok-text' : '') }, f + '/' + g.rows.length)),
      h('div', { class: 'tag-grid' }, g.rows.map((r) => {
        const isFound = found.has(String(r.item.tag).toUpperCase());
        return h('button', {
          type: 'button', class: 'tag-chip mono', 'aria-pressed': String(isFound),
          onclick: () => runOp('stock.mark', { check_id: check.check_id, tag: r.item.tag, kind: 'listed', note: '', unmark: isFound }, err)
        }, D().shortTag(r.item.tag), r.status.location === 'on_loan' ? h('small', null, 'on loan') : null);
      })));
    det.addEventListener('toggle', () => { if (det.open) openTypes.add(key); else openTypes.delete(key); });
    return det;
  });

  const extras = scans.filter((s) => s.kind !== 'listed');
  const extraList = extras.length ? h('div', { class: 'stack' },
    h('h2', null, 'Not on the list'),
    extras.map((s) => h('div', { class: 'row' },
      h('span', null, s.kind === 'unlisted' ? h('span', { class: 'mono strong' }, D().shortTag(s.tag)) : 'Unmarked',
        s.note ? ' · ' + s.note : ''),
      h('button', {
        type: 'button', class: 'btn small inline',
        onclick: () => runOp('stock.mark', { check_id: check.check_id, tag: s.tag, kind: s.kind, note: s.note, unmark: true }, err)
      }, 'Remove')))) : null;

  const finish = h('button', { type: 'button', class: 'btn-primary' }, 'Finish check');
  finish.addEventListener('click', async () => {
    const missingCount = total - foundCount;
    if (!(await confirmDialog('Finish the check?', missingCount
      ? missingCount + ' items are not ticked. You can still decide what to do with each one.' : 'Everything is ticked.', 'Finish check'))) return;
    if (await runOp('stock.finish', { check_id: check.check_id, finished_at: nowIso() }, err)) {
      replace('#/stock/result/' + encodeURIComponent(check.check_id));
    }
  });

  fill(view, h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'Started ' + fmtDate(check.started_at) + ' ' + fmtTime(check.started_at) + (check.by ? ' by ' + check.by : '')),
    h('p', { class: 'progress' }, h('strong', null, String(foundCount)), ' of ' + total + ' found'),
    err,
    sections.length ? sections : empty('No items on the list yet'),
    extraList,
    h('div', { class: 'stack actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => addNumberSheet(check) }, 'Add number'),
      h('button', { type: 'button', class: 'btn', onclick: () => unmarkedSheet(check, snap) }, 'Unmarked item'),
      finish)));
}

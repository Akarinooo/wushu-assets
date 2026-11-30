// Check out: pick or add a borrower, purpose, due date.

import { h, fill, backTo, fmtDate, nowIso, today, plusDays, uuid, itemHash } from './dom.js';
import { findItem, typeName, errorLine, runOp, field, toggleGroup, empty, toast } from './components.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const live = false;
export function title(p) {
  return 'Check out ' + D().shortTag(p.tag);
}

const PDPA = 'They agreed that SMU Wushu may keep their name and contact for this loan, under the club’s PDPA notice. Details are deleted 6 months after their last return.';
const PURPOSES = ['Training', 'Performance', 'Competition', 'Other'].map((v) => ({ value: v, label: v }));

export function render(view, p) {
  const snap = getState().snapshot;
  const item = findItem(snap, p.tag);
  if (!item) { fill(view, empty('This item is not on this phone.')); return; }
  const st = D().itemStatus(snap, item, nowIso());
  if (st.location !== 'store') {
    fill(view, h('div', { class: 'stack' },
      empty(st.location === 'on_loan' ? 'This item is on loan. Return it first.' : 'Only items in store can be checked out.'),
      h('a', { class: 'btn', href: itemHash(item.tag) }, 'Back to item')));
    return;
  }

  let selected = ''; // borrower_id picked from the list
  let createdId = ''; // borrower created on this screen (kept so a retry does not add them twice)
  let mode = 'pick';
  const err = errorLine();

  // --- Borrower picker ---
  const search = h('input', { type: 'search', placeholder: 'Type a name or contact', autocomplete: 'off', 'aria-label': 'Find borrower by name or contact' });
  const results = h('div', { class: 'pick-list' });
  const recentBox = h('div', { class: 'stack' });
  // Last 5 different borrowers by loan date, newest first.
  function recent(snap) {
    const live = new Map((snap.borrowers || []).filter((b) => !b.purged_at).map((b) => [String(b.borrower_id), b]));
    const out = [];
    (snap.loans || []).slice().sort((a, b) => (a.out_at < b.out_at ? 1 : -1)).forEach((l) => {
      const b = live.get(String(l.borrower_id));
      if (b && !out.includes(b) && out.length < 5) out.push(b);
    });
    return out;
  }
  const choose = (b) => { selected = b.borrower_id; renderResults(); };
  let matches = [];
  function renderResults() {
    const snap = getState().snapshot;
    const q = search.value.trim().toLowerCase();
    const rec = recent(snap);
    const picked = (snap.borrowers || []).find((b) => b.borrower_id === selected);
    fill(recentBox, !q && rec.length ? [
      h('p', { class: 'hint' }, 'Recent'),
      h('div', { class: 'chips pick-chips' }, rec.map((b) => h('button', {
        type: 'button', class: 'filter-chip', 'aria-pressed': String(b.borrower_id === selected), onclick: () => choose(b)
      }, b.name)))
    ] : null);
    const words = q.split(/\s+/).filter(Boolean);
    matches = (snap.borrowers || [])
      .filter((b) => !b.purged_at)
      .filter((b) => words.every((w) => (String(b.name) + ' ' + String(b.contact)).toLowerCase().includes(w)))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
      .slice(0, 20);
    if (!q && rec.length) {
      fill(results, picked && !rec.includes(picked) ? pickRow(picked) : null);
      return;
    }
    fill(results, matches.length ? matches.map(pickRow) : empty(q ? 'No one by that name. Tap "New borrower".' : 'No borrowers yet'));
  }
  function pickRow(b) {
    return h('button', {
      type: 'button', class: 'pick', 'aria-pressed': String(b.borrower_id === selected),
      onclick: () => choose(b)
    }, h('span', { class: 'strong' }, (b.borrower_id === selected ? '✓ ' : '') + b.name), h('span', { class: 'hint' }, b.contact));
  }
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter' && matches.length) { e.preventDefault(); choose(matches[0]); } });
  search.addEventListener('input', renderResults);

  // --- New borrower ---
  const name = h('input', { type: 'text', autocomplete: 'off' });
  const contact = h('input', { type: 'text', autocomplete: 'off' });
  const consent = h('input', { type: 'checkbox', class: 'tick' });
  const newForm = h('div', { class: 'card stack', hidden: true },
    field('Name', name),
    field('Phone or Telegram handle', contact),
    h('label', { class: 'tick-row' }, consent, h('span', null, PDPA)));

  const pickWrap = h('div', { class: 'stack' }, search, recentBox, results);
  const modeBtn = h('button', { type: 'button', class: 'btn' }, 'New borrower');
  modeBtn.addEventListener('click', () => {
    mode = mode === 'pick' ? 'new' : 'pick';
    newForm.hidden = mode !== 'new';
    pickWrap.hidden = mode === 'new';
    modeBtn.textContent = mode === 'new' ? 'Pick an existing borrower' : 'New borrower';
    if (mode === 'new') name.focus();
  });

  // --- Purpose ---
  const other = h('input', { type: 'text', placeholder: 'What for?', autocomplete: 'off', hidden: true, 'aria-label': 'Other purpose' });
  const purpose = toggleGroup(PURPOSES, 'Training', (v) => { other.hidden = v !== 'Other'; }, 'toggles-2');

  // --- Due date ---
  const due = h('input', { type: 'date', value: plusDays(today(), 7), 'aria-label': 'Due back date' });
  const quick = h('div', { class: 'quick' }, [1, 7, 14].map((n) => h('button', {
    type: 'button', class: 'btn small', onclick: () => { due.value = plusDays(today(), n); }
  }, '+' + n + (n === 1 ? ' day' : ' days'))));

  const confirm = h('button', { type: 'button', class: 'btn-primary' }, 'Check out');
  confirm.addEventListener('click', async () => {
    err.set('');
    confirm.disabled = true;
    try {
      let borrowerId = selected;
      if (mode === 'new') {
        if (!consent.checked) { err.set('Tick the box to confirm they agreed.'); return; }
        if (!createdId) {
          const id = uuid();
          const ok = await runOp('borrower.create', {
            borrower: { borrower_id: id, name: name.value.trim(), contact: contact.value.trim(), consent_at: nowIso() }
          }, err);
          if (!ok) return;
          createdId = id;
        }
        borrowerId = createdId;
      } else if (!borrowerId) {
        err.set('Pick a borrower or add a new one.');
        return;
      }
      let purp = purpose.value;
      if (purp === 'Other') purp = other.value.trim() ? 'Other: ' + other.value.trim() : 'Other';
      const loan = {
        loan_id: uuid(), tag: item.tag, borrower_id: borrowerId, purpose: purp, out_at: nowIso(),
        due_date: due.value, out_by: getState().settings.userName || '', notes: ''
      };
      if (!(await runOp('loan.out', { loan }, err))) return;
      toast('Checked out, due ' + fmtDate(due.value));
      backTo(itemHash(item.tag));
    } finally {
      confirm.disabled = false;
    }
  });

  renderResults();
  fill(view, h('div', { class: 'stack' },
    h('p', null, h('span', { class: 'mono strong' }, D().shortTag(item.tag)), ' ', typeName(snap, item.type_id)),
    h('h2', { class: 'label' }, 'Borrower'),
    pickWrap, newForm, modeBtn,
    h('h2', { class: 'label' }, 'Purpose'),
    purpose, other,
    h('h2', { class: 'label' }, 'Due back'),
    due, quick,
    err, confirm));
}

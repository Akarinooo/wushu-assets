// Lists grouped by type: in store, on loan, issues, all.

import { h, fill, fmtDate, nowIso } from './dom.js';
import { itemRow, empty, borrowerName } from './components.js';
import { itemThumb } from './pickers.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

const TITLES = { store: 'In store', loan: 'On loan', issues: 'Issues', all: 'All items' };
const EMPTY = { store: 'Nothing in store', loan: 'Nothing on loan', issues: 'No issues', all: 'No items yet' };

export const live = true;
export function title(p) {
  return TITLES[p.filter] || 'Items';
}

// The chips already name each issue; add what they cannot show.
function issueText(st, item) {
  return item.parts_missing ? 'Parts missing: ' + item.parts_missing : '';
}

export function render(view, p) {
  const snap = getState().snapshot;
  const groups = D().listItems(snap, p.filter, nowIso());
  if (!groups.length) { fill(view, empty(EMPTY[p.filter] || 'Nothing here')); return; }
  fill(view, groups.map((g) => h('section', { class: 'group' },
    h('h2', { class: 'group-head' },
      h('span', null, g.type ? g.type.name : 'Other'),
      h('span', { class: 'count' }, String(g.rows.length))),
    g.rows.map((r) => {
      let extra = null;
      if (p.filter === 'loan') {
        const loan = D().openLoan(snap, r.item.tag);
        if (loan) {
          extra = [borrowerName(snap, loan.borrower_id), ' · ',
            h('span', { class: r.status.overdue ? 'danger-text' : '' }, 'due ' + fmtDate(loan.due_date))];
        }
      } else if (p.filter === 'issues') {
        extra = issueText(r.status, r.item);
      }
      return itemRow(snap, r.item, r.status, extra, null, itemThumb(snap, r.item));
    }))));
}

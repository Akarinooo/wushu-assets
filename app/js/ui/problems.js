// Changes the backend refused, with the reason. The user can dismiss each one.

import { h, fill, fmtDate, fmtTime } from './dom.js';
import { empty } from './components.js';
import { getState, dismissProblem } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Not saved';
export const live = true;

// Plain words for an op, e.g. "Check out 18-003".
export function opLabel(op, snap) {
  const d = op.data || {};
  const t = (tag) => (tag ? D().shortTag(tag) : '');
  switch (op.op) {
    case 'type.upsert': return 'Add type ' + ((d.type && d.type.name) || '');
    case 'item.create': return 'Add item ' + t(d.item && d.item.tag);
    case 'item.update': {
      const c = d.changes || {};
      if (c.location === 'missing') return 'Mark ' + t(d.tag) + ' missing';
      if (c.location === 'store') return 'Mark ' + t(d.tag) + ' found';
      if (c.condition === 'damaged') return 'Report damage on ' + t(d.tag);
      return 'Change ' + t(d.tag);
    }
    case 'item.assignTag': return 'Write tag number ' + t(d.tag) + ' on ' + t(d.temp_id);
    case 'borrower.create': return 'Add borrower';
    case 'loan.out': return 'Check out ' + t(d.loan && d.loan.tag);
    case 'loan.return': {
      const loan = ((snap && snap.loans) || []).find((l) => l.loan_id === d.loan_id);
      return 'Return ' + (loan ? t(loan.tag) : 'an item');
    }
    case 'stock.start': return 'Start stock check';
    case 'stock.mark': return d.kind === 'unmarked' ? 'Stock check: unmarked item' : (d.unmark ? 'Stock check: untick ' : 'Stock check: tick ') + t(d.tag);
    case 'stock.finish': return 'Finish stock check';
    case 'disposal.update': return (d.step === 'disposed' ? 'Mark disposed ' : 'Disposal step for ') + t(d.tag);
    case 'photo.add': return 'Photo of ' + t(d.photo && d.photo.tag);
    case 'photo.move': return d.to_tag ? 'Move photo to ' + t(d.to_tag) : 'Move photo off its item';
    case 'stock.correct': return 'Move count from ' + t(d.from_tag) + ' to ' + t(d.to_tag);
    default: return 'Change';
  }
}

export function render(view) {
  const st = getState();
  if (!st.problems.length) { fill(view, empty('No problems. Everything was saved.')); return; }
  fill(view, h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'These changes could not be saved. Check the item and do it again if needed.'),
    st.problems.map((p) => h('div', { class: 'card stack' },
      h('div', { class: 'strong' }, opLabel(p.op, st.snapshot)),
      h('div', { class: 'danger-text' }, p.reason),
      h('div', { class: 'hint' }, 'Made ' + fmtDate(p.op.at) + ' ' + fmtTime(p.op.at) + (p.op.by ? ' by ' + p.op.by : '')),
      h('button', { type: 'button', class: 'btn small', onclick: () => dismissProblem(p.op_id) }, 'Dismiss')))));
}

// Items with a disposal in progress and their next step.

import { h, fill, nowIso } from './dom.js';
import { itemRow, empty } from './components.js';
import { itemThumb } from './pickers.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Disposals';
export const live = true;

export function render(view) {
  const snap = getState().snapshot;
  const now = nowIso();
  const rows = (snap.items || [])
    .map((item) => ({ item, status: D().itemStatus(snap, item, now) }))
    .filter((r) => r.status.pendingDisposal)
    .sort((a, b) => (a.item.tag < b.item.tag ? -1 : 1));
  if (!rows.length) {
    fill(view, empty('No disposals in progress. Start one from an item’s page.'));
    return;
  }
  fill(view, h('div', { class: 'stack' },
    h('p', { class: 'hint' }, 'Items stay on the Assets list until approval is recorded.'),
    rows.map((r) => {
      const ready = D().disposalReadiness(snap, r.item.tag);
      const next = ready.steps.find((s) => !s.done);
      const text = next ? 'Next: ' + next.label : ready.canMarkDisposed ? 'Ready to mark disposed' : 'Still needed: ' + ready.missing.join(', ');
      return itemRow(snap, r.item, r.status, text, '#/disposal/' + encodeURIComponent(r.item.tag), itemThumb(snap, r.item));
    })));
}

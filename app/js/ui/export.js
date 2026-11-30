// Export: asks the backend to build the SSU spreadsheet and shows what changed since last time.

import { h, fill } from './dom.js';
import { errorLine, empty } from './components.js';
import { getState, syncNow } from '../state.js';
import { send } from '../transport.js';

const D = () => globalThis.Domain;

export const title = 'Export';
export const live = false;

const FIELD = {
  type: 'type', condition: 'condition', location: 'place', parts_missing: 'parts missing',
  price_text: 'price', loanability: 'loanability'
};
const VALUE = { ok: 'OK', damaged: 'damaged', for_disposal: 'pending disposal', store: 'in store', missing: 'missing', disposed: 'disposed' };
const val = (v) => (v === '' ? 'blank' : VALUE[v] || v);

function changesView(ch) {
  const added = ch.added || [];
  const removed = ch.removed || [];
  const changed = ch.changed || [];
  return h('div', { class: 'stack' },
    h('p', null, added.length + ' added · ' + removed.length + ' removed · ' + changed.length + ' changed'),
    added.length ? h('p', { class: 'hint' }, 'Added: ' + added.map((r) => D().shortTag(r.tag)).join(', ')) : null,
    removed.length ? h('p', { class: 'hint' }, 'Removed: ' + removed.map((r) => D().shortTag(r.tag)).join(', ')) : null,
    changed.length ? h('ul', { class: 'history' }, changed.map((c) => h('li', null,
      h('span', { class: 'mono strong' }, D().shortTag(c.tag)), ' ' + (FIELD[c.field] || c.field) + ': ' + val(c.from) + ' → ' + val(c.to)))) : null);
}

export function render(view) {
  const st = getState();
  const demo = st.settings.mode === 'demo';
  const err = errorLine();
  const out = h('div', { class: 'stack', 'aria-live': 'polite' });

  if (!demo && !st.online) {
    fill(view, empty('Export needs signal. Your changes are safe on this phone.'));
    return;
  }

  const btn = h('button', { type: 'button', class: 'btn-primary' }, 'Create export');
  btn.addEventListener('click', async () => {
    err.set('');
    btn.disabled = true;
    fill(out, h('p', { class: 'hint' }, 'Working…'));
    try {
      if (getState().pendingCount) await syncNow();
      const waiting = getState().pendingCount;
      const res = await send({ action: 'export', by: getState().settings.userName || '' });
      if (!res || !res.ok) { fill(out); err.set((res && res.reason) || 'Export failed. Try again.'); return; }
      fill(out,
        waiting ? h('p', { class: 'warn-text' }, waiting + ' changes were still waiting to sync, so they are not in this export.') : null,
        res.file_url ? h('a', { class: 'btn', href: res.file_url, target: '_blank', rel: 'noopener' }, 'Open in Google Sheets')
          : h('p', null, 'Demo mode makes no file. With your Google Sheet connected, this creates a spreadsheet in your Drive.'),
        h('h2', { class: 'label' }, 'Changes since the last export'),
        changesView(res.changes || {}));
    } catch (e) {
      fill(out);
      err.set(e.offline ? 'Export needs signal. Your changes are safe on this phone.' : e.message);
    } finally {
      btn.disabled = false;
    }
  });

  fill(view, h('div', { class: 'stack' },
    h('p', null, demo
      ? 'Shows what changed since the last export. In demo mode no file is made.'
      : 'Creates the SSU asset list (Assets, Safety, Disposal, Loanables and Changes) as a new Google Sheet.'),
    btn, err, out));
}

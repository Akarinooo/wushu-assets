// Settings: name, data source, sync status, demo reset, version, privacy note.

import { h, fill, fmtDate, fmtTime, go } from './dom.js';
import { field, errorLine, toast, confirmDialog, sortedTypes, removeType } from './components.js';
import { getState, subscribe, saveSettings, syncNow, testConnection } from '../state.js';
import { needsReset } from '../settings.js';
import { resetDemo } from '../backend-demo.js';

const D = () => globalThis.Domain;

export const title = 'Settings';
export const live = false; // has text boxes; the sync status block updates itself

function resetWarning() {
  const n = getState().pendingCount;
  return 'Data on this phone will be replaced.' + (n ? ' ' + n + ' changes not yet synced will be lost.' : '');
}

let unsub = null;

export function render(view) {
  if (unsub) unsub();
  const st = getState();
  const s = st.settings;
  const demo = s.mode === 'demo';
  const err = errorLine();

  // --- Name ---
  const name = h('input', { type: 'text', value: s.userName || '', autocomplete: 'name' });
  const saveName = h('button', { type: 'button', class: 'btn small' }, 'Save name');
  saveName.addEventListener('click', async () => {
    if (!name.value.trim()) { err.set('Type your name.'); return; }
    err.set('');
    await saveSettings(Object.assign({}, getState().settings, { userName: name.value.trim() }));
    toast('Name saved');
  });

  // --- Sync status (updates live) ---
  const status = h('div', { class: 'card details' });
  function renderStatus() {
    const g = getState();
    fill(status,
      h('div', { class: 'detail' }, h('span', { class: 'detail-label' }, 'Last synced'),
        h('span', { class: 'detail-value' }, g.lastSyncAt ? fmtDate(g.lastSyncAt) + ' ' + fmtTime(g.lastSyncAt) : 'Never')),
      h('div', { class: 'detail' }, h('span', { class: 'detail-label' }, 'Waiting to sync'),
        h('span', { class: 'detail-value' }, String(g.pendingCount))),
      h('div', { class: 'detail' }, h('span', { class: 'detail-label' }, 'Signal'),
        h('span', { class: 'detail-value' }, g.online ? 'Yes' : 'No')),
      g.lastError ? h('p', { class: 'error' }, g.lastError) : null,
      g.problems.length ? h('button', { type: 'button', class: 'btn small', onclick: () => go('#/problems') },
        g.problems.length + ' changes could not be saved') : null,
      h('button', { type: 'button', class: 'btn', disabled: g.syncing, onclick: () => syncNow() }, g.syncing ? 'Syncing…' : 'Sync now'));
  }
  renderStatus();
  unsub = subscribe(renderStatus);

  // --- Data source ---
  const url = h('input', { type: 'url', value: demo ? '' : s.backendUrl, placeholder: 'https://script.google.com/macros/s/.../exec', autocomplete: 'off' });
  const key = h('input', { type: 'password', value: demo ? '' : s.apiKey, autocomplete: 'off' });
  const testOut = h('p', { class: 'hint', 'aria-live': 'polite' });
  const saveLive = h('button', { type: 'button', class: 'btn', disabled: true }, 'Save connection');
  const clearTest = () => { saveLive.disabled = true; testOut.textContent = ''; testOut.className = 'hint'; };
  url.addEventListener('input', clearTest);
  key.addEventListener('input', clearTest);
  const test = h('button', { type: 'button', class: 'btn' }, 'Test connection');
  test.addEventListener('click', async () => {
    test.disabled = true;
    testOut.className = 'hint';
    testOut.textContent = 'Testing…';
    const r = await testConnection({ mode: 'live', backendUrl: url.value.trim(), apiKey: key.value.trim() });
    test.disabled = false;
    testOut.textContent = r.ok ? 'Connected' : r.reason;
    testOut.className = r.ok ? 'ok-text' : 'error';
    saveLive.disabled = !r.ok;
  });
  saveLive.addEventListener('click', async () => {
    const next = Object.assign({}, getState().settings, { mode: 'live', backendUrl: url.value.trim(), apiKey: key.value.trim() });
    const reset = needsReset(next);
    if (reset && !(await confirmDialog('Connect to this Google Sheet?', resetWarning(), 'Connect'))) return;
    await saveSettings(next, { reset });
    toast('Connection saved');
    render(view);
  });
  const liveForm = h('div', { class: 'stack', hidden: demo },
    field('Backend address', url),
    field('Backend key', key),
    test, testOut, saveLive);

  const dataBlock = demo
    ? h('div', { class: 'card stack' },
      h('p', null, 'Using demo data. Nothing is sent anywhere.'),
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          if (!(await confirmDialog('Reset demo data?', 'All demo changes are lost and the sample data comes back.', 'Reset demo data'))) return;
          await resetDemo();
          await saveSettings(getState().settings, { reset: true });
          toast('Demo data reset');
        }
      }, 'Reset demo data'),
      h('button', { type: 'button', class: 'btn', onclick: (e) => { liveForm.hidden = false; e.currentTarget.hidden = true; url.focus(); } }, 'Connect to Google Sheet'),
      liveForm)
    : h('div', { class: 'card stack' },
      h('p', null, 'Connected to your Google Sheet.'),
      liveForm,
      h('button', {
        type: 'button', class: 'btn',
        onclick: async () => {
          if (!(await confirmDialog('Switch to demo data?', resetWarning(), 'Switch to demo'))) return;
          await resetDemo();
          await saveSettings(Object.assign({}, getState().settings, { mode: 'demo' }), { reset: true });
          toast('Using demo data');
          render(view);
        }
      }, 'Switch to demo data'));

  // --- Sections: every type with its item count (all items, disposed too); empty ones can be removed ---
  const snap = st.snapshot || {};
  const counts = new Map();
  (snap.items || []).forEach((i) => counts.set(String(i.type_id), (counts.get(String(i.type_id)) || 0) + 1));
  const types = sortedTypes(snap);
  const sections = h('div', { class: 'card details' }, types.length ? types.map((t) => {
    const n = counts.get(String(t.type_id)) || 0;
    return h('div', { class: 'row' },
      h('span', null, t.name, h('br'), h('span', { class: 'hint' }, n === 0 ? 'No items' : n === 1 ? '1 item' : n + ' items')),
      n ? null : h('button', { type: 'button', class: 'btn small inline', onclick: async () => { if (await removeType(t)) render(view); } }, 'Remove'));
  }) : h('p', { class: 'hint' }, 'No sections yet.'));

  fill(view, h('div', { class: 'stack' },
    field('Your name', name), saveName, err,
    h('h2', { class: 'label' }, 'Sync'),
    status,
    h('h2', { class: 'label' }, 'Data'),
    dataBlock,
    h('h2', { class: 'label' }, 'Sections'),
    sections,
    h('h2', { class: 'label' }, 'Privacy'),
    h('p', { class: 'hint' }, 'Borrowers are stored with a name and one contact only, after they agree to the club’s PDPA notice. Their details are deleted 6 months after their last return. The data lives in the club’s Google Sheet; this phone keeps a copy so the app works without signal.'),
    h('p', { class: 'hint' }, 'App version ' + D().version)));

  return () => { if (unsub) unsub(); unsub = null; };
}

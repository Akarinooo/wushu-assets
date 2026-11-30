// Home: find box (autocomplete), Identify by photo, the three counts, main actions and warning banners.

import { h, fill, go, nowIso, itemHash } from './dom.js';
import { autocomplete } from './pickers.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Wushu Assets';
export const live = true;

let ac = null;
let lastQuery = ''; // kept while the app is open
let lowerEl = null;

// "Not on the list" card when the box holds a valid number nobody has.
function notListed(q) {
  const snap = getState().snapshot;
  const n = D().normalizeTag(q, snap.settings);
  if (!n.ok || (snap.items || []).some((i) => String(i.tag).toUpperCase() === n.tag)) return null;
  return h('div', { class: 'card stack' },
    h('p', null, h('span', { class: 'mono strong' }, D().shortTag(n.tag)), ' Not on the list'),
    h('button', { type: 'button', class: 'btn', onclick: () => go('#/purchase?tag=' + encodeURIComponent(n.tag)) }, 'Add as new item'));
}

function breakdownText(b) {
  const parts = [];
  if (b.missing) parts.push(b.missing + ' missing');
  if (b.damaged) parts.push(b.damaged + ' damaged');
  if (b.pendingDisposal) parts.push(b.pendingDisposal + ' pending disposal');
  if (b.awaitingTag) parts.push(b.awaitingTag + ' to tag');
  return parts.join(' · ');
}

// share: optional 0..1, drawn as a thin bar under the number (decorative).
function metric(label, value, href, extra, cls = '', share = null) {
  return h('button', { type: 'button', class: 'card metric ' + cls, onclick: () => go(href) },
    h('span', { class: 'metric-label label' }, label),
    h('span', { class: 'metric-value' }, String(value)),
    share === null ? null : h('span', { class: 'metric-bar', 'aria-hidden': 'true' },
      h('span', { class: 'metric-bar-fill', style: 'width:' + Math.round(Math.min(1, Math.max(0, share)) * 100) + '%' })),
    extra ? h('span', { class: 'metric-extra' }, extra) : null);
}

function renderLower() {
  if (!lowerEl) return;
  const st = getState();
  const snap = st.snapshot;
  const now = nowIso();
  const sum = D().summary(snap, now);
  const needTag = (snap.items || []).filter((i) => {
    const s = D().itemStatus(snap, i, now);
    return s.tagOverdue || s.tagDueSoon;
  }).length;
  // Total listed = every item that is not disposed (the "All items" list).
  const listed = D().listItems(snap, 'all', now).reduce((n, g) => n + g.rows.length, 0);
  const noData = !st.lastSyncAt && !(snap.items || []).length;
  fill(lowerEl,
    st.problems.length ? h('button', { type: 'button', class: 'banner banner-warn', onclick: () => go('#/problems') },
      st.problems.length + (st.problems.length === 1 ? ' change could not be saved' : ' changes could not be saved')) : null,
    needTag ? h('button', { type: 'button', class: 'banner banner-warn', onclick: () => go('#/list/issues') },
      needTag + (needTag === 1 ? ' item needs a tag this week' : ' items need a tag this week')) : null,
    noData ? h('p', { class: 'hint' }, st.syncing ? 'Getting your data…' : 'No data yet. Tap the sync button at the top when you have signal.') : null,
    metric('In store', sum.inStore, '#/list/store', null, 'metric-ok', listed ? sum.inStore / listed : 0),
    metric('On loan', sum.onLoan, '#/list/loan',
      sum.overdue ? h('span', { class: 'danger-text' }, '· ' + sum.overdue + ' overdue') : null, 'metric-info'),
    metric('Issues', sum.issues, '#/list/issues', breakdownText(sum.breakdown) || null, 'metric-warn'),
    h('div', { class: 'stack actions' },
      h('button', { type: 'button', class: 'btn-primary', onclick: () => go('#/stock') }, 'Stock check'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/purchase') }, 'New purchase'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/disposals') }, 'Disposals'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/export') }, 'Export'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/settings') }, 'Settings'),
      h('button', { type: 'button', class: 'link-btn', onclick: () => go('#/list/all') }, 'See all items')));
}

export function render(view, p) {
  ac = autocomplete({
    placeholder: 'Number or name', label: 'Find an item by number or name',
    onPick: (item) => { go(itemHash(item.tag)); return false; },
    extra: (q) => notListed(q)
  });
  ac.input.addEventListener('input', () => { lastQuery = ac.input.value; });
  if (lastQuery) ac.setValue(lastQuery);
  lowerEl = h('div', { class: 'stack' });
  fill(view, h('div', { class: 'stack' }, ac,
    h('button', { type: 'button', class: 'btn', onclick: () => go('#/identify') }, 'Identify by photo'),
    lowerEl));
  renderLower();
  if (p && p.query && p.query.get('find')) setTimeout(() => ac && ac.focus(), 0);
  return () => { ac = null; lowerEl = null; };
}

export function refresh() {
  if (ac) ac.refresh();
  renderLower();
}

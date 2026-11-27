// Home: find box, the three counts, main actions and warning banners.

import { h, fill, go, nowIso, itemHash } from './dom.js';
import { itemRow, empty } from './components.js';
import { getState } from '../state.js';

const D = () => globalThis.Domain;

export const title = 'Wushu assets';
export const live = true;

let query = ''; // kept while the app is open
let matchesEl = null;
let lowerEl = null;

function renderMatches() {
  if (!matchesEl) return;
  const snap = getState().snapshot;
  const q = query.trim();
  if (!q) { fill(matchesEl); return; }
  const hits = D().search(snap, q, nowIso()).slice(0, 8);
  const n = D().normalizeTag(q, snap.settings);
  const exact = n.ok && (snap.items || []).some((i) => String(i.tag).toUpperCase() === n.tag);
  const notListed = n.ok && !exact
    ? h('div', { class: 'card stack' },
      h('p', null, h('span', { class: 'mono strong' }, D().shortTag(n.tag)), ' Not on the list'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/purchase?tag=' + encodeURIComponent(n.tag)) }, 'Add as new item'))
    : null;
  fill(matchesEl,
    notListed,
    hits.map((r) => itemRow(snap, r.item, r.status)),
    !hits.length && !notListed ? empty('No match') : null);
}

function onEnter() {
  const snap = getState().snapshot;
  const hits = D().search(snap, query.trim(), nowIso());
  const n = D().normalizeTag(query.trim(), snap.settings);
  const exact = n.ok ? hits.find((r) => String(r.item.tag).toUpperCase() === n.tag) : null;
  if (exact) go(itemHash(exact.item.tag));
  else if (hits.length === 1) go(itemHash(hits[0].item.tag));
}

function breakdownText(b) {
  const parts = [];
  if (b.missing) parts.push(b.missing + ' missing');
  if (b.damaged) parts.push(b.damaged + ' damaged');
  if (b.pendingDisposal) parts.push(b.pendingDisposal + ' pending disposal');
  if (b.awaitingTag) parts.push(b.awaitingTag + ' to tag');
  return parts.join(' · ');
}

function metric(label, value, href, extra, cls = '') {
  return h('button', { type: 'button', class: 'card metric ' + cls, onclick: () => go(href) },
    h('span', { class: 'metric-label' }, label),
    h('span', { class: 'metric-value' }, String(value)),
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
  const noData = !st.lastSyncAt && !(snap.items || []).length;
  fill(lowerEl,
    st.problems.length ? h('button', { type: 'button', class: 'banner banner-warn', onclick: () => go('#/problems') },
      st.problems.length + (st.problems.length === 1 ? ' change could not be saved' : ' changes could not be saved')) : null,
    needTag ? h('button', { type: 'button', class: 'banner banner-warn', onclick: () => go('#/list/issues') },
      needTag + (needTag === 1 ? ' item needs a tag this week' : ' items need a tag this week')) : null,
    noData ? h('p', { class: 'hint' }, st.syncing ? 'Getting your data…' : 'No data yet. Tap the sync button at the top when you have signal.') : null,
    metric('In store', sum.inStore, '#/list/store'),
    metric('On loan', sum.onLoan, '#/list/loan',
      sum.overdue ? h('span', { class: 'danger-text' }, '· ' + sum.overdue + ' overdue') : null),
    metric('Issues', sum.issues, '#/list/issues', breakdownText(sum.breakdown) || null, 'metric-warn'),
    h('div', { class: 'stack actions' },
      h('button', { type: 'button', class: 'btn-primary', onclick: () => go('#/stock') }, 'Stock check'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/purchase') }, 'New purchase'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/disposals') }, 'Disposals'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/export') }, 'Export'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('#/settings') }, 'Settings'),
      h('button', { type: 'button', class: 'link-btn', onclick: () => go('#/list/all') }, 'See all items')));
}

export function render(view) {
  const input = h('input', {
    type: 'text', inputmode: 'numeric', placeholder: '18050', class: 'find mono',
    autocomplete: 'off', 'aria-label': 'Find item by number', value: query
  });
  input.addEventListener('input', () => { query = input.value; renderMatches(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter(); } });
  matchesEl = h('div', { class: 'matches' });
  lowerEl = h('div', { class: 'stack' });
  fill(view, h('div', { class: 'stack' }, input, matchesEl, lowerEl));
  renderMatches();
  renderLower();
  return () => { matchesEl = null; lowerEl = null; };
}

export function refresh() {
  renderMatches();
  renderLower();
}

// Boot and hash routing. Each screen module exports render(container, params) (may return a cleanup
// function), title(params, state) and live (re-render on data change). Optional refresh(state)
// updates a live screen in place instead of a full re-render.

import { init, getState, subscribe, syncNow } from './state.js';
import { isConfigured } from './settings.js';
import { h, fill, fmtTime, go, nav } from './ui/dom.js';
import * as setup from './ui/setup.js';
import * as home from './ui/home.js';
import * as list from './ui/list.js';
import * as item from './ui/item.js';
import * as checkout from './ui/checkout.js';
import * as ret from './ui/return.js';
import * as stock from './ui/stock.js';
import * as stockResult from './ui/stock-result.js';
import * as purchase from './ui/purchase.js';
import * as disposals from './ui/disposals.js';
import * as disposal from './ui/disposal.js';
import * as exportScreen from './ui/export.js';
import * as problems from './ui/problems.js';
import * as settings from './ui/settings.js';

const ROUTES = [
  [/^\/setup$/, setup, []],
  [/^\/?$/, home, []],
  [/^\/list\/(store|loan|issues|all)$/, list, ['filter']],
  [/^\/item\/([^/]+)$/, item, ['tag']],
  [/^\/checkout\/([^/]+)$/, checkout, ['tag']],
  [/^\/return\/([^/]+)$/, ret, ['tag']],
  [/^\/stock$/, stock, []],
  [/^\/stock\/result\/([^/]+)$/, stockResult, ['id']],
  [/^\/purchase$/, purchase, []],
  [/^\/disposals$/, disposals, []],
  [/^\/disposal\/([^/]+)$/, disposal, ['tag']],
  [/^\/export$/, exportScreen, []],
  [/^\/problems$/, problems, []],
  [/^\/settings$/, settings, []]
];

const view = document.getElementById('view');
const topbar = document.getElementById('topbar');
let current = null; // {mod, params, cleanup, hash}

function parse(hash) {
  const raw = (hash || '#/').replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  for (const [re, mod, names] of ROUTES) {
    const m = re.exec(path);
    if (!m) continue;
    const params = { query: new URLSearchParams(qs || '') };
    names.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); });
    return { mod, params };
  }
  return null;
}

function pillText(st) {
  if (st.syncing) return 'Syncing…';
  if (!st.online) return st.pendingCount ? 'Offline · ' + st.pendingCount + ' waiting' : 'Offline';
  if (st.pendingCount) return st.pendingCount + ' waiting';
  if (st.lastSyncAt) return 'Synced ' + fmtTime(st.lastSyncAt);
  return 'Not synced yet';
}

function renderTopbar() {
  if (!current) return;
  const st = getState();
  const isHome = current.mod === home;
  const isSetup = current.mod === setup;
  const back = isHome || isSetup ? null : h('button', {
    type: 'button', class: 'icon-btn back', 'aria-label': 'Back',
    onclick: () => { if (nav.depth > 0) history.back(); else go('#/'); }
  }, '←');
  const title = typeof current.mod.title === 'function' ? current.mod.title(current.params, st) : current.mod.title;
  const pill = isSetup ? null : h('button', {
    type: 'button', class: 'pill' + (st.lastError ? ' pill-warn' : ''), title: st.lastError || 'Sync now',
    onclick: () => syncNow()
  }, pillText(st));
  fill(topbar, back, h('h1', { class: 'title' }, title), pill);
}

function renderView() {
  if (current.cleanup) current.cleanup();
  const y = window.scrollY;
  const keep = current.rendered && current.hash === location.hash;
  fill(view);
  const c = current.mod.render(view, current.params);
  current.cleanup = typeof c === 'function' ? c : null;
  current.rendered = true;
  if (keep) window.scrollTo(0, y);
}

function route() {
  if (!isConfigured() && location.hash !== '#/setup') { location.replace('#/setup'); return; }
  const found = parse(location.hash);
  if (current && current.cleanup) current.cleanup();
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  if (!found) {
    current = { mod: { title: 'Not found', render: (el) => fill(el, h('p', null, 'Page not found.'), h('a', { href: '#/' }, 'Go home')) }, params: {}, hash: location.hash };
  } else {
    current = Object.assign({ hash: location.hash }, found);
  }
  renderTopbar();
  renderView();
  window.scrollTo(0, 0);
}

function onState(st) {
  if (!current) return;
  renderTopbar();
  if (!current.mod.live) return;
  if (document.querySelector('dialog[open]')) return;
  if (current.mod.refresh) current.mod.refresh(st);
  else renderView();
}

async function start() {
  await init();
  subscribe(onState);
  window.addEventListener('hashchange', () => { nav.depth += 1; route(); });
  route();
}

start().catch((err) => {
  console.error(err);
  fill(view, h('p', null, 'Could not start the app: ' + (err.message || err)));
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
}

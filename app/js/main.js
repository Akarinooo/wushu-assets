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
import * as identify from './ui/identify.js';
import * as extra from './ui/extra.js';
import { openSheet, icon, logo, ICONS } from './ui/components.js';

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
  [/^\/settings$/, settings, []],
  [/^\/identify$/, identify, []],
  [/^\/extra$/, extra, []]
];

const view = document.getElementById('view');
const topbar = document.getElementById('topbar');
const bottomnav = document.getElementById('bottomnav');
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
  if (st.syncing) return st.syncProgress ? 'Syncing ' + st.syncProgress.done + '/' + st.syncProgress.total : 'Syncing…';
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
  // Dot colour only: warn when something needs attention, ok when synced, plain otherwise.
  const tone = st.lastError ? ' pill-warn pill-error' : !st.online || st.pendingCount ? ' pill-warn'
    : (!st.syncing && st.lastSyncAt ? ' pill-ok' : '');
  const pill = isSetup ? null : h('button', {
    type: 'button', class: 'pill' + tone, title: st.lastError || 'Sync now',
    onclick: () => syncNow()
  }, h('span', { class: 'pill-dot', 'aria-hidden': 'true' }), pillText(st));
  fill(topbar, back, isHome ? logo(24) : null, h('h1', { class: 'title' }, title), pill);
}

// Bottom tabs: Home, Stock check, Find (Home with the find box focused), More.
function moreSheet() {
  const st = getState();
  openSheet('More', (close) => [h('nav', { class: 'stack', 'aria-label': 'More' },
    [['#/disposals', 'Disposals'], ['#/export', 'Export'], ['#/settings', 'Settings'],
      ['#/problems', 'Not saved' + (st.problems.length ? ' (' + st.problems.length + ')' : '')]]
      .map(([href, label]) => h('a', { class: 'btn', href, onclick: () => close() }, label)))]);
}

function tabOf(mod, hash) {
  if (mod === home) return /[?&]find=/.test(hash) ? 'find' : 'home';
  if (mod === stock || mod === stockResult || mod === identify || mod === extra) return 'stock';
  if (mod === disposals || mod === disposal || mod === exportScreen || mod === settings || mod === problems) return 'more';
  return '';
}

function renderNav() {
  if (!bottomnav || !current) return;
  const hide = current.mod === setup;
  bottomnav.hidden = hide;
  document.body.classList.toggle('has-nav', !hide);
  if (hide) { fill(bottomnav); return; }
  const active = tabOf(current.mod, location.hash);
  const tab = (key, label, ic, onclick) => h('button', {
    type: 'button', class: 'tab', 'aria-current': active === key ? 'page' : null, onclick
  }, icon(ic, 24), h('span', null, label));
  fill(bottomnav,
    tab('home', 'Home', ICONS.home, () => go('#/')),
    tab('stock', 'Check', ICONS.check, () => go('#/stock')),
    tab('find', 'Find', ICONS.find, () => {
      const box = document.querySelector('.ac-input');
      if (current.mod === home && box) { box.focus(); box.select(); } else go('#/?find=1');
    }),
    tab('more', 'More', ICONS.more, moreSheet));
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
  renderNav();
  renderView();
  window.scrollTo(0, 0);
}

function onState(st) {
  if (!current) return;
  renderTopbar();
  if (!current.mod.live) return;
  // The in-app camera is also a <dialog>; keep the screen behind it up to date (a tick under the camera).
  if (document.querySelector('dialog[open]:not(.camera)')) return;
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

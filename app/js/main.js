import { init, getState, subscribe, saveSettings, syncNow } from './state.js';

const view = document.getElementById('view');

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Temporary debug view; the screens task replaces it.
export function renderDebug() {
  const st = getState();
  const sum = Domain.summary(st.snapshot, new Date().toISOString());
  view.innerHTML =
    '<h1>SMU Wushu Assets</h1>' +
    '<p class="mono">Domain v' + esc(Domain.version) + ' | mode: ' + esc(st.settings.mode || 'not set') + '</p>' +
    '<ul class="mono">' +
    '<li>In store: ' + sum.inStore + '</li>' +
    '<li>On loan: ' + sum.onLoan + ' (overdue ' + sum.overdue + ')</li>' +
    '<li>Issues: ' + sum.issues + '</li>' +
    '<li>Waiting to sync: ' + st.pendingCount + '</li>' +
    '<li>Sync problems: ' + st.problems.length + '</li>' +
    '<li>' + (st.online ? 'Online' : 'Offline') + (st.syncing ? ', syncing' : '') + '</li>' +
    '<li>Last sync: ' + esc(st.lastSyncAt || 'never') + '</li>' +
    (st.lastError ? '<li>Error: ' + esc(st.lastError) + '</li>' : '') +
    '</ul>' +
    '<p><button type="button" id="dbg-demo">Use demo data</button> ' +
    '<button type="button" id="dbg-sync">Sync now</button></p>';
  document.getElementById('dbg-demo').onclick = () => saveSettings({ mode: 'demo', userName: 'Demo user' }, { reset: true });
  document.getElementById('dbg-sync').onclick = () => syncNow();
}

export function route(hash) {
  const h = hash || '#/';
  if (h === '#/' || h === '#') {
    renderDebug();
    return;
  }
  view.innerHTML = '<p>Page not found.</p>';
}

async function start() {
  await init();
  subscribe(() => route(location.hash));
  window.addEventListener('hashchange', () => route(location.hash));
  route(location.hash);
}

start().catch((err) => {
  console.error(err);
  view.innerHTML = '<p>Could not start the app: ' + esc(err.message || err) + '</p>';
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
}

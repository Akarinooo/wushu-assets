const view = document.getElementById('view');

export function route(hash) {
  const h = hash || '#/';
  if (h === '#/' || h === '#') {
    view.innerHTML = '<h1>SMU Wushu Assets</h1><p class="mono">Domain v' + Domain.version + '</p>';
    return;
  }
  view.innerHTML = '<p>Page not found.</p>';
}

window.addEventListener('hashchange', () => route(location.hash));
route(location.hash);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
}

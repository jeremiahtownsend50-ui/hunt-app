/* Offline: app shell precached; podcast episode data cached for offline use (network-first). */
const SHELL = 'swsf-shell-v10', DATA = 'swsf-data-v1';
const ASSETS = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'js/db.js', 'js/views.js', 'js/podcasts.js', 'js/draws.js', 'js/scoring.js', 'state_data.json', 'state_data_east_fallback.json', 'js/codes.js', 'js/packweight.js', 'state_data_east.json', 'js/app.js', 'design/theme.css', 'design/fonts/Oswald-Variable.ttf', 'design/fonts/Inter-Variable.ttf', 'design/fonts/Inter-Italic-Variable.ttf', 'design/icons/icon-192.png', 'design/icons/icon-512.png', 'design/icons/maskable-192.png', 'design/icons/maskable-512.png', 'design/icons/apple-touch-icon-180.png', 'design/icons/favicon-32.png', 'design/icons/favicon.ico', 'design/splash.png', 'design/splash-1080x1920.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon.png', 'icons/logo-header.png', 'icons/logo-large.png'];
const DATA_HOSTS = ['itunes.apple.com'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, DATA].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin && /state_data[\w-]*\.json$/.test(u.pathname)) { // data files: network-first so refreshes show up right away
    e.respondWith(fetch(req).then(r => { if (r.ok) { const cl = r.clone(); caches.open(SHELL).then(c => c.put(req, cl)); } return r; }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  if (u.origin === location.origin) { // shell: cache-first, refresh in background
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => { const net = fetch(req).then(r => { if (r.ok) caches.open(SHELL).then(c => c.put(req, r.clone())); return r; }).catch(() => hit); return hit || net; }));
    return;
  }
  if (DATA_HOSTS.includes(u.hostname)) { // network-first, fall back to cache when offline
    e.respondWith(fetch(req).then(r => { if (r.ok) { const cl = r.clone(); caches.open(DATA).then(c => c.put(req, cl)); } return r; }).catch(() => caches.match(req)));
  }
});

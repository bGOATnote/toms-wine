// Lets the site open with no Wi-Fi (in the cellar). Always tries the network first so
// updates show right away; uses the saved copy only if the network fails or is very slow.
const CACHE = 'toms-wine-v4'; // bump with app.js?v= in index.html
const FILES = ['./', 'index.html', 'app.js?v=3', 'wines.json', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2', 'fonts/atkinson-hyperlegible-next-latin-ext-wght-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Pages: pass the request through as is, so a redirect (for example to a new address) is followed by the browser.
    // Files: no-cache asks the server every time (GitHub Pages lets browsers keep files 10 minutes).
    const nav = req.mode === 'navigate';
    const net = (nav ? fetch(req) : fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }))
      .then(r => { if (r.ok && r.type === 'basic' && !r.redirected) cache.put(req, r.clone()); return r; });
    const slow = new Promise(res => setTimeout(res, 4000, null)); // weak signal: don't wait forever
    try {
      const r = await Promise.race([net, slow]);
      if (r) return r;
    } catch (err) { /* offline */ }
    const hit = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
    if (hit) return hit;
    return net;
  })());
});

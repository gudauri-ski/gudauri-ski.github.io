// Ski Diary helper: shows reminders sent from the diary's GitHub job, and keeps a copy of the page
// (plus its font and Supabase script) so the diary opens without internet, read only.
// The page itself is always fetched fresh first; the saved copy is used only when the network fails.
const C = 'diary-offline-v1';
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
const timeout = (p, ms) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('timeout')), ms))]);
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url), base = new URL('./', self.registration.scope);
  if (u.origin === base.origin && u.pathname.startsWith(base.pathname)) {
    const nav = r.mode === 'navigate', key = nav ? base.href : r;
    e.respondWith((async () => {
      try {
        const res = await timeout(fetch(r), nav ? 7000 : 15000);
        if (res.ok) { const c = await caches.open(C); c.put(key, res.clone()); }
        return res;
      } catch (err) {
        const c = await caches.open(C), hit = await c.match(key, { ignoreSearch: true });
        if (hit) return hit;
        throw err;
      }
    })());
  } else if (CDN.test(r.url)) {
    e.respondWith((async () => {
      const c = await caches.open(C), hit = await c.match(r);
      if (hit) return hit;
      const res = await fetch(r);
      if (res.ok || res.type === 'opaque') c.put(r, res.clone());
      return res;
    })());
  }
});
const PRE = ['./', 'manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png'];
const PRE_CDN = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.min.js',
  'https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700;800&family=Assistant:wght@400;500;700&display=swap'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(c => Promise.all([
    ...PRE.map(u => timeout(c.add(new Request(u, { cache: 'reload' })), 10000).catch(() => {})),
    ...PRE_CDN.map(u => timeout(fetch(new Request(u, { mode: 'no-cors' })).then(r => c.put(u, r)), 10000).catch(() => {}))
  ])));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'יומן שיעורי סקי', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', dir: 'rtl', lang: 'he',
    tag: d.tag || undefined, data: { url: d.url || './?tab=remind' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope) && 'focus' in w) { w.navigate(url); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});

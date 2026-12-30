// Network first: try the internet, fall back to the saved copy. New deploys show up whenever there is a connection;
// offline, a reload still opens the app. Same-origin GETs only: API data is saved by the app itself.
// scripts/sw-precache.mjs fills these two in after `expo export`, so every deploy installs a fresh worker.
const VERSION = 'dev';
const PRECACHE = [];
const CACHE = `kestrel-${VERSION}`;
const ALERTS = 'kestrel-alerts'; // notification settings from src/push.ts; kept across deploys

// Every screen is its own chunk, so all of them are saved up front; a screen never opened online still opens offline.
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', ...PRECACHE])));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== ALERTS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
        }
        return res;
      })
      // Every route is the same single page, so an offline navigation to any path gets the saved index.
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : Response.error()))),
  );
});

// Severe weather notifications. A push carries no text (supabase/functions/alerts), so ask the weather service what is active here.
// Every push must show something, or the browser takes the permission away: any failure still says to open the app.
self.addEventListener('push', (e) => e.waitUntil(showAlerts()));

// Same rule and key as isUrgent and alertKey in supabase/functions/alerts/handler.ts.
const isUrgent = (p) => p.messageType !== 'Cancel' && /Warning$|^Evacuation/.test(p.event);
const alertKey = (p) => {
  const m = p.parameters?.VTEC?.[0]?.match(/^\/\w\.\w{3}\.(\w{4}\.\w{2}\.\w\.\d{4})\./);
  return m ? `${m[1]}.${p.sent.slice(0, 4)}` : p.id;
};

async function showAlerts() {
  // shortcut: warnings are matched by county and zone, so one for another part of a big county still notifies; check the warning's own outline if people find it noisy.
  let s = { zones: [], place: '', lang: 'en', events: {}, title: 'Severe weather warning', body: 'Open Kestrel to see it and what to do.', until: 'Until {time}.' };
  let alerts = [];
  try {
    const saved = await caches.match('/alert-settings', { cacheName: ALERTS });
    if (saved) s = await saved.json();
    const res = await fetch(`https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe&zone=${s.zones.join(',')}`, { signal: AbortSignal.timeout(10_000) });
    if (res.ok) alerts = (await res.json()).features.map((f) => f.properties).filter(isUrgent);
  } catch (err) {
    console.warn('Could not read the warnings', err);
  }
  const base = { icon: '/icon.png', lang: s.lang };
  if (!alerts.length) return self.registration.showNotification(s.title, { ...base, body: s.body, tag: 'weather' });
  const time = (iso) => new Date(iso).toLocaleString(s.lang, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  // One notification per warning; the tag replaces an earlier copy instead of stacking a second one.
  await Promise.all(
    alerts.slice(0, 3).map((p) =>
      self.registration.showNotification(`${s.events[p.event] ?? p.event}: ${s.place}`, {
        ...base,
        body: `${p.ends ? `${s.until.replace('{time}', time(p.ends))} ` : ''}${s.body}`,
        tag: alertKey(p),
      }),
    ),
  );
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((open) => {
      const tab = open[0];
      return tab ? tab.navigate('/now').then((c) => (c ?? tab).focus()) : self.clients.openWindow('/now');
    }),
  );
});

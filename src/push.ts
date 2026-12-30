// Severe weather notifications in the browser: turning them on and off. The watcher is supabase/functions/alerts,
// and public/sw.js shows the notification. Only NWS zone codes and the push address leave the device.
// shortcut: web only. The phone apps need an Apple and a Google push account, so add Expo push when Rotary publishes them.
import { Platform } from 'react-native';

import { fetchJson } from './data/airQuality';
import { WARNING_EVENTS } from './data/nws';
import { getLang, known, t } from './i18n';
import { load, save } from './storage';

export type AlertPlace = { lat: number; lon: number; label: string };
type Registered = AlertPlace & { lang: string };

const KEY = process.env.EXPO_PUBLIC_VAPID_KEY;
const SETTINGS = ['kestrel-alerts', '/alert-settings'] as const; // where public/sw.js reads them

// 'install': iPhones and iPads allow notifications only once the site is on the home screen. null: not possible here, show nothing.
export function alertSupport(): 'yes' | 'install' | null {
  if (Platform.OS !== 'web' || !KEY || typeof navigator === 'undefined') return null;
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'yes';
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return ios ? 'install' : null;
}

async function server(method: 'POST' | 'DELETE', body: object) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error('Supabase is not configured');
  const res = await fetch(`${url}/functions/v1/alerts`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`alerts returned HTTP ${res.status}`);
}

const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

// The county plus the forecast and fire zones, which between them cover every kind of land warning.
export const zonesOf = (p: { county?: string; forecastZone?: string; fireWeatherZone?: string }) =>
  [...new Set([p.county, p.forecastZone, p.fireWeatherZone].flatMap((u) => u?.split('/').pop() ?? []))];

async function register(place: AlertPlace) {
  const point = await fetchJson(`https://api.weather.gov/points/${place.lat.toFixed(2)},${place.lon.toFixed(2)}`, 10_000);
  const zones = zonesOf(point.properties);
  // register() again is harmless when it already is, and says why when the first try at launch failed.
  const reg = await navigator.serviceWorker.register('/sw.js');
  if (!reg.active) await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: KEY }));
  const lang = getLang();
  const settings = {
    zones, lang, place: place.label,
    title: t('Severe weather warning'), body: t('Open Kestrel to see it and what to do.'), until: t('Until {time}.'),
    events: Object.fromEntries(WARNING_EVENTS.map((e) => [e, known(e)])),
  };
  await (await caches.open(SETTINGS[0])).put(SETTINGS[1], new Response(JSON.stringify(settings)));
  await server('POST', { endpoint: sub.endpoint, zones });
  await save('alertsFor', { ...place, lang } satisfies Registered);
}

// Call from a tap: browsers only show the permission question then. False when the answer was no.
export async function turnOnAlerts(place: AlertPlace): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false;
  await register(place);
  return true;
}

// Never throws. If the server can't be reached its copy goes the next time a push to this dead address fails.
export async function turnOffAlerts(): Promise<void> {
  if (alertSupport() !== 'yes') return;
  try {
    const sub = await current();
    await save('alertsFor', null);
    await caches.delete(SETTINGS[0]);
    if (!sub) return;
    await sub.unsubscribe();
    await server('DELETE', { endpoint: sub.endpoint });
  } catch (e) {
    console.warn('Could not fully turn off notifications', e);
  }
}

// Whether they are on, moving them along when the household moved or changed language.
export async function syncAlerts(place: AlertPlace): Promise<boolean> {
  const was = await load<Registered>('alertsFor');
  if (!was || Notification.permission !== 'granted' || !(await current())) return false;
  if (was.lat !== place.lat || was.lon !== place.lon || was.lang !== getLang()) await register(place);
  return true;
}

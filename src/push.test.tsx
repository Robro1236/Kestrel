import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { load } from './storage';

process.env.EXPO_PUBLIC_VAPID_KEY = 'public';
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
// After the env: push.ts reads the key when it loads.
const { WeatherAlerts } = require('./components/WeatherAlerts');

const LABEL = 'Notify me of severe weather warnings';
const g = globalThis as Record<string, unknown>;

// protects=turning notifications on sends the server only zone codes and the push address, moves with the household, and turning them off deletes both; a refusal says so and sends nothing; fails_when=a location, place name or household reaches the server, an old address keeps its zones after a move, or "off" leaves the server copy; no_claim=a real browser's permission prompt or delivery
test('WeatherAlerts: on sends zones only, follows a move, off deletes, refusal explains', async () => {
  let sub: object | null = null;
  let permission = 'denied';
  const made = { endpoint: 'https://fcm.googleapis.com/fcm/send/a', unsubscribe: async () => (sub = null) };
  const reg = { active: {}, pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = made) } };
  const nav = { userAgent: 'Chrome', language: 'en', serviceWorker: { getRegistration: async () => reg, register: async () => reg } };
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true });
  Object.assign(g, { PushManager: class {}, Notification: { requestPermission: async () => permission, get permission() { return permission; } }, caches: { open: async () => ({ put: async () => {} }), delete: async () => true } });
  if (!g.window) g.window = g;
  const calls: [string, string][] = [];
  g.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST' || init?.method === 'DELETE') calls.push([init.method, String(init.body)]);
    const n = url.includes('37.77') ? '077' : '001';
    return { ok: true, status: 200, json: async () => ({ properties: { county: `https://api.weather.gov/zones/county/CAC${n}`, forecastZone: 'https://api.weather.gov/zones/forecast/CAZ160', fireWeatherZone: 'https://api.weather.gov/zones/fire/CAZ160' } }) };
  });
  const os = Platform.OS;
  Platform.OS = 'web';
  try {
    const at = (lat: number, inUs = true) => <WeatherAlerts lat={lat} lon={-121.54} label="Tracy, CA" inUs={inUs} />;
    const { rerender } = await render(at(37.77));
    await fireEvent.press(await screen.findByText(LABEL));
    expect(await screen.findByText(/Notifications are blocked for Kestrel/)).toBeTruthy();
    expect(calls).toEqual([]);

    permission = 'granted';
    await fireEvent.press(screen.getByText(LABEL));
    expect(await screen.findByRole('switch', { checked: true })).toBeTruthy();
    expect(calls).toEqual([['POST', JSON.stringify({ endpoint: made.endpoint, zones: ['CAC077', 'CAZ160'] })]]);

    await rerender(at(40.1));
    await screen.findByRole('switch', { checked: true });
    expect(calls[1]).toEqual(['POST', JSON.stringify({ endpoint: made.endpoint, zones: ['CAC001', 'CAZ160'] })]);

    await fireEvent.press(screen.getByText(LABEL));
    expect(await screen.findByRole('switch', { checked: false })).toBeTruthy();
    expect(calls[2]).toEqual(['DELETE', JSON.stringify({ endpoint: made.endpoint })]);
    expect(await load('alertsFor')).toBeNull();
    expect(sub).toBeNull();

    await rerender(at(48.8, false));
    expect(screen.queryByText(LABEL)).toBeNull();
  } finally {
    Platform.OS = os;
  }
});

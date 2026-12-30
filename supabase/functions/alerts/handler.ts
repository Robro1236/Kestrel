// Severe weather notifications, kept free of Deno and Supabase imports so jest can test it.
//   POST   {endpoint, zones}  start notifying this browser
//   DELETE {endpoint}         stop, and forget it
//   GET                       when the watcher last finished (the daily health check reads this)
//   POST ?run=1               the watcher itself, called on a schedule with the cron secret (docs/NOTIFICATIONS.md)
// A push carries no text: it only wakes the browser, and public/sw.js asks the weather service what is active.

export type Sub = { endpoint: string; zones: string[]; seen: string[] };
export type Store = {
  areas(): Promise<string[]>; // states with a subscriber, e.g. ['CA']
  targets(zones: string[], after: string): Promise<Sub[]>; // one page, ordered by endpoint
  save(endpoint: string, zones: string[]): Promise<void>;
  remove(endpoint: string): Promise<void>;
  markSeen(endpoint: string, seen: string[]): Promise<void>;
  markRun(): Promise<void>;
  lastRun(): Promise<string | null>;
};
type Options = { cronSecret?: string; vapid?: JsonWebKey; f?: typeof fetch; now?: () => number };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// We POST to these addresses, so only the browsers' own push services are accepted, never a host a caller picks.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;
export function isPushEndpoint(s: unknown): s is string {
  if (typeof s !== 'string' || s.length > 1000 || !URL.canParse(s)) return false;
  const u = new URL(s);
  return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.test(u.hostname);
}
const isZones = (z: unknown): z is string[] =>
  Array.isArray(z) && z.length > 0 && z.length <= 4 && z.every((x) => typeof x === 'string' && /^[A-Z]{2}[CZ]\d{3}$/.test(x));

type AlertProps = {
  id: string; event: string; sent: string; messageType?: string;
  geocode?: { UGC?: string[] }; parameters?: { VTEC?: string[] };
};
// Warnings and evacuations only: watches and advisories come often enough that people would switch this off.
// public/sw.js repeats this rule and alertKey; alerts.test.ts checks that the two agree.
export const isUrgent = (p: AlertProps) => p.messageType !== 'Cancel' && /Warning$|^Evacuation/.test(p.event);
// Office, hazard, level and number stay the same through every update of one warning, and restart each year: "KSTO.TO.W.0012.2026".
export function alertKey(p: AlertProps): string {
  const m = p.parameters?.VTEC?.[0]?.match(/^\/\w\.\w{3}\.(\w{4}\.\w{2}\.\w\.\d{4})\./);
  return m ? `${m[1]}.${p.sent.slice(0, 4)}` : p.id;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const part = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

// VAPID (RFC 8292): a short-lived signature that proves to the push service the message is from us.
export async function vapidHeader(endpoint: string, jwk: JsonWebKey, now: number): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://kestrel-tan.vercel.app' };
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  const pub = b64url(new Uint8Array([4, ...unb64url(jwk.x!), ...unb64url(jwk.y!)]));
  return `vapid t=${unsigned}.${b64url(new Uint8Array(sig))}, k=${pub}`;
}

export function makeHandler(store: Store, { cronSecret, vapid, f = fetch, now = Date.now }: Options) {
  async function run() {
    let sent = 0;
    const areas = await store.areas();
    if (areas.length) {
      const res = await f(`https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe&area=${areas.join(',')}`, {
        headers: { 'User-Agent': 'Kestrel/1.0 (emergency-kit app)', Accept: 'application/geo+json' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`NWS returned HTTP ${res.status}`);
      const { features } = (await res.json()) as { features: { properties: AlertProps }[] };
      const keysByZone = new Map<string, string[]>();
      for (const { properties: p } of features) {
        if (!isUrgent(p)) continue;
        for (const z of p.geocode?.UGC ?? []) keysByZone.set(z, [...(keysByZone.get(z) ?? []), alertKey(p)]);
      }
      const headers = new Map<string, Promise<string>>(); // one signature per push service per run
      const notify = async (s: Sub) => {
        const fresh = [...new Set(s.zones.flatMap((z) => keysByZone.get(z) ?? []))].filter((k) => !s.seen.includes(k));
        if (!fresh.length) return;
        const origin = new URL(s.endpoint).origin;
        if (!headers.has(origin)) headers.set(origin, vapidHeader(s.endpoint, vapid!, now()));
        const push = await f(s.endpoint, {
          method: 'POST',
          // Topic: a phone that was off gets one wake-up, not one per warning. TTL: after an hour it is old news.
          headers: { Authorization: await headers.get(origin)!, TTL: '3600', Urgency: 'high', Topic: 'weather' },
          redirect: 'manual',
          signal: AbortSignal.timeout(10_000),
        });
        if (push.status === 404 || push.status === 410) return store.remove(s.endpoint); // the browser unsubscribed
        if (!push.ok) throw new Error(`${origin} returned HTTP ${push.status}`);
        sent++;
        // Marked only once accepted, so a failed push is tried again on the next run.
        await store.markSeen(s.endpoint, [...fresh, ...s.seen].slice(0, 50));
      };
      // shortcut: one run sends 50 at a time in one function call, good for tens of thousands of people; split runs by state past that.
      let after = '';
      while (keysByZone.size) {
        const page = await store.targets([...keysByZone.keys()], after);
        if (!page.length) break;
        for (let i = 0; i < page.length; i += 50) {
          const results = await Promise.allSettled(page.slice(i, i + 50).map(notify));
          for (const r of results) if (r.status === 'rejected') console.error('push failed', r.reason);
        }
        after = page[page.length - 1].endpoint;
      }
    }
    await store.markRun();
    return json({ sent });
  }

  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    try {
      if (req.method === 'GET') return json({ last_ok: await store.lastRun() });
      if (new URL(req.url).searchParams.has('run')) {
        if (!cronSecret || req.headers.get('authorization') !== `Bearer ${cronSecret}`) return json({ error: 'unauthorized' }, 401);
        if (!vapid) return json({ error: 'VAPID_PRIVATE_JWK is not set' }, 500);
        return await run();
      }
      const text = await req.text();
      let body: { endpoint?: unknown; zones?: unknown } | null = null;
      try {
        body = text.length > 2000 ? null : JSON.parse(text);
      } catch {
        return json({ error: 'bad_json' }, 400);
      }
      if (!isPushEndpoint(body?.endpoint)) return json({ error: 'bad_endpoint' }, 400);
      if (req.method === 'DELETE') {
        await store.remove(body.endpoint);
        return json({ ok: true });
      }
      if (req.method !== 'POST') return json({ error: 'bad_method' }, 405);
      if (!isZones(body.zones)) return json({ error: 'bad_zones' }, 400);
      // shortcut: anyone can add made-up addresses at a push service; each is under 1 kB and is deleted the first time a push to it fails. Add rate limiting if it gets abused.
      await store.save(body.endpoint, body.zones);
      return json({ ok: true });
    } catch (e) {
      console.error('alerts failed', e);
      return json({ error: 'unavailable' }, 502);
    }
  };
}

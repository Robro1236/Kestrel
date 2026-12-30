import { alertKey, isPushEndpoint, isUrgent, makeHandler, type Store, type Sub } from './handler';

const { Buffer } = require('buffer');
const { readFileSync } = require('fs');
const { runInNewContext } = require('vm');

const alert = (event: string, zones: string[], n = '0001', over = {}) => ({
  properties: {
    id: `urn:${event}`, event, sent: '2026-12-29T10:00:00-08:00', ends: '2026-12-29T20:00:00-08:00', messageType: 'Alert',
    geocode: { UGC: zones }, parameters: { VTEC: [`/O.NEW.KSTO.HW.W.${n}.261229T1800Z-261230T0400Z/`] }, ...over,
  },
});
const FCM = 'https://fcm.googleapis.com/fcm/send/';
const pair = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>;

function fakeStore(subs: Sub[]) {
  let last: string | null = null;
  const store: Store = {
    areas: async () => [...new Set(subs.flatMap((s) => s.zones.map((z) => z.slice(0, 2))))],
    // Two a page, so the paging is exercised.
    targets: async (zones, after) =>
      subs.filter((s) => s.endpoint > after && s.zones.some((z) => zones.includes(z))).sort((a, b) => (a.endpoint < b.endpoint ? -1 : 1)).slice(0, 2),
    save: async (endpoint, zones) => void subs.push({ endpoint, zones, seen: [] }),
    remove: async (endpoint) => void subs.splice(subs.findIndex((s) => s.endpoint === endpoint), 1),
    markSeen: async (endpoint, seen) => void (subs.find((s) => s.endpoint === endpoint)!.seen = seen),
    markRun: async () => void (last = 'now'),
    lastRun: async () => last,
  };
  return store;
}
const run = (handler: (r: Request) => Promise<Response>, secret = 'cron') =>
  handler(new Request('https://x.supabase.co/functions/v1/alerts?run=1', { method: 'POST', headers: { authorization: `Bearer ${secret}` } }));

// protects=each warning reaches the people in its zones once, updates stay quiet, a new warning gets through, dead addresses go and failed pushes are retried; fails_when=someone outside the zone is woken, an update sends again, one bad address stops the rest, or a failed push is marked as sent; no_claim=the push service delivers it
test('alerts run: notifies each zone once per warning, retries failures, drops dead addresses', async () => {
  const subs: Sub[] = ['a', 'b', 'dead', 'flaky', 'nv'].map((id) => ({ endpoint: FCM + id, zones: [id === 'nv' ? 'NVC001' : 'CAC077', 'CAZ160'].slice(0, id === 'nv' ? 1 : 2), seen: [] }));
  const store = fakeStore(subs);
  const keys = await pair();
  let alerts = [alert('High Wind Warning', ['CAC077', 'CAZ160']), alert('Flood Watch', ['CAC077']), alert('Tornado Warning', ['TXC001'], '0009')];
  let flaky = 500;
  const pushed: string[] = [];
  const f = jest.fn(async (url: string, init: RequestInit) => {
    if (url.startsWith('https://api.weather.gov')) return Response.json({ features: alerts });
    const id = url.replace(FCM, '');
    const status = id === 'dead' ? 410 : id === 'flaky' ? flaky : 201;
    if (status === 201) pushed.push(id);
    expect(init.signal).toBeTruthy();
    // The signature must check out against the public key the browser subscribed with.
    const [, jwt, k] = (init.headers as Record<string, string>).Authorization.match(/^vapid t=(.+), k=(.+)$/)!;
    const [head, claims, sig] = jwt.split('.');
    expect(Buffer.from(k, 'base64url')).toEqual(Buffer.from(await crypto.subtle.exportKey('raw', keys.publicKey)));
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, keys.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(`${head}.${claims}`))).toBe(true);
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString()).aud).toBe('https://fcm.googleapis.com');
    return new Response(null, { status });
  });
  const handler = makeHandler(store, { cronSecret: 'cron', vapid: await crypto.subtle.exportKey('jwk', keys.privateKey), f: f as unknown as typeof fetch });
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});

  expect(await (await run(handler)).json()).toEqual({ sent: 2 });
  expect(pushed.sort()).toEqual(['a', 'b']);
  expect(f.mock.calls[0][0]).toMatch(/area=CA,NV$/);
  expect(subs.map((s) => s.endpoint.replace(FCM, ''))).toEqual(['a', 'b', 'flaky', 'nv']);

  // The same warning updated: only the push that failed is tried again.
  flaky = 201;
  pushed.length = 0;
  alerts = [alert('High Wind Warning', ['CAC077'], '0001', { id: 'urn:new-id', messageType: 'Update' })];
  await run(handler);
  expect(pushed).toEqual(['flaky']);
  // A different warning goes to all three.
  alerts.push(alert('Flash Flood Warning', ['CAC077'], '0002'));
  await run(handler);
  expect(pushed.sort()).toEqual(['a', 'b', 'flaky', 'flaky']);
  log.mockRestore();
});

// protects=only the scheduler can start a run, we never post to a host a caller chose, and bad input stores nothing; fails_when=a missing secret lets anyone in, or an address off the browsers' push services is saved; no_claim=rate limiting
test('alerts requests: secret required, push services only, zones checked', async () => {
  const subs: Sub[] = [];
  const handler = makeHandler(fakeStore(subs), { cronSecret: 'cron' });
  expect((await run(handler, 'wrong')).status).toBe(401);
  expect((await run(makeHandler(fakeStore([]), {}), 'undefined')).status).toBe(401);
  for (const bad of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/x', 'https://169.254.169.254/x', 'https://evilpush.apple.com/x', 'https://a@fcm.googleapis.com/x', 7])
    expect([bad, isPushEndpoint(bad)]).toEqual([bad, false]);
  for (const ok of [`${FCM}a`, 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://db5p.notify.windows.com/w/?token=a'])
    expect([ok, isPushEndpoint(ok)]).toEqual([ok, true]);
  const send = async (method: string, body: string) => (await handler(new Request('https://x/alerts', { method, body }))).status;
  expect(await send('POST', '{')).toBe(400);
  expect(await send('POST', JSON.stringify({ endpoint: `${FCM}a`, zones: ["CA'; drop"] }))).toBe(400);
  expect(subs).toEqual([]);
  expect(await send('POST', JSON.stringify({ endpoint: `${FCM}a`, zones: ['CAC077'] }))).toBe(200);
  expect(subs).toHaveLength(1);
  expect(await send('DELETE', JSON.stringify({ endpoint: `${FCM}a` }))).toBe(200);
  expect(subs).toEqual([]);
});

// protects=a push always shows something: the warnings active in the saved zones in the reader's language, or a plain message when they can't be read, using the server's own rule; fails_when=sw.js and handler.ts drift apart, a watch is shown, or a failed fetch shows nothing (browsers then revoke permission); no_claim=how a phone draws it
test('sw.js push: shows active warnings, always shows something, and matches the server rule', async () => {
  const shown: [string, { body: string; tag: string }][] = [];
  const on: Record<string, (e: unknown) => void> = {};
  let api: () => Promise<unknown> = async () => ({ ok: false });
  let saved: object | undefined = { zones: ['CAC077', 'CAZ160'], place: 'Tracy, CA', lang: 'es', title: 'Aviso', body: 'Abra Kestrel.', until: 'Hasta {time}.', events: { 'High Wind Warning': 'Aviso de vientos fuertes' } };
  const f = jest.fn((_url: string) => api());
  const sw = {
    self: { addEventListener: (n: string, h: (e: unknown) => void) => (on[n] = h), registration: { showNotification: async (...a: [string, { body: string; tag: string }]) => void shown.push(a) } },
    caches: { match: async () => saved && { json: async () => saved } }, fetch: f, AbortSignal, console: { warn: () => {} }, Date, Promise,
  };
  const rule = runInNewContext(`${readFileSync('public/sw.js', 'utf8')}\n;({ isUrgent, alertKey })`, sw);
  const push = async () => {
    shown.length = 0;
    let done: unknown;
    on.push({ waitUntil: (p: unknown) => (done = p) });
    await done;
  };

  const list = [alert('High Wind Warning', ['CAC077']), alert('Flood Watch', ['CAC077']), alert('Tornado Warning', ['CAC077'], '0002', { parameters: {} }), alert('Evacuation Immediate', []), alert('Flood Warning', [], '0003', { messageType: 'Cancel' })];
  for (const { properties: p } of list) expect([rule.isUrgent(p), rule.alertKey(p)]).toEqual([isUrgent(p), alertKey(p)]);

  api = async () => ({ ok: true, json: async () => ({ features: list.slice(0, 2) }) });
  await push();
  expect(f.mock.calls[0][0]).toContain('zone=CAC077,CAZ160');
  expect(shown).toHaveLength(1);
  expect(shown[0][0]).toBe('Aviso de vientos fuertes: Tracy, CA');
  expect(shown[0][1]).toMatchObject({ tag: 'KSTO.HW.W.0001.2026', body: expect.stringMatching(/^Hasta .+\. Abra Kestrel\.$/) });

  api = () => Promise.reject(new Error('offline'));
  await push();
  expect(shown).toEqual([['Aviso', expect.objectContaining({ body: 'Abra Kestrel.' })]]);
  saved = undefined;
  await push();
  expect(shown[0][0]).toBe('Severe weather warning');
});

// Severe weather notifications. What it does: handler.ts. How to set it up: docs/NOTIFICATIONS.md.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { makeHandler, type Store } from './handler.ts';

// Service role bypasses RLS on alert_subs; both values are injected by Supabase.
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const must = <T>({ data, error }: { data: T; error: unknown }): T => {
  if (error) throw error;
  return data;
};

const store: Store = {
  areas: async () => must(await db.rpc('alert_areas')),
  targets: async (in_zones, after) => must(await db.rpc('alert_targets', { in_zones, after })),
  // seen is cleared too, so someone who moved hears about a warning already active in the new place.
  save: async (endpoint, zones) => void must(await db.from('alert_subs').upsert({ endpoint, zones, seen: [] })),
  remove: async (endpoint) => void must(await db.from('alert_subs').delete().eq('endpoint', endpoint)),
  markSeen: async (endpoint, seen) => void must(await db.from('alert_subs').update({ seen }).eq('endpoint', endpoint)),
  markRun: async () => void must(await db.from('alert_runs').update({ last_ok: new Date().toISOString() }).eq('id', 1)),
  lastRun: async () => must(await db.from('alert_runs').select('last_ok').eq('id', 1).single())?.last_ok ?? null,
};

const vapid = Deno.env.get('VAPID_PRIVATE_JWK');
Deno.serve(makeHandler(store, { cronSecret: Deno.env.get('ALERTS_CRON_SECRET'), vapid: vapid ? JSON.parse(vapid) : undefined }));

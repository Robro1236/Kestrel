-- Who asked to be told about severe weather (supabase/functions/alerts, docs/NOTIFICATIONS.md).
-- Holds the browser's push address and NWS zone codes, never a location, name or household.
-- Roll back: select cron.unschedule('weather-alerts'); drop function public.alert_areas, public.alert_targets;
-- drop table public.alert_subs, public.alert_runs;

create table public.alert_subs (
  endpoint text primary key,            -- the push service's address for one browser; whoever has it can only ring that browser
  zones text[] not null,                -- e.g. {CAC077,CAZ160}: the county and the forecast and fire zones
  seen text[] not null default '{}',    -- warnings already sent, so an update to the same warning stays quiet
  created_at timestamptz not null default now()
);
create index alert_subs_zones on public.alert_subs using gin (zones);
alter table public.alert_subs enable row level security;  -- no policies: only the alerts function (service role)

create table public.alert_runs (
  id int primary key default 1 check (id = 1),
  last_ok timestamptz
);
alter table public.alert_runs enable row level security;  -- no policies: service role only
insert into public.alert_runs default values;

-- The states with a subscriber, so the watcher only asks the weather service about those.
create function public.alert_areas() returns text[]
  language sql stable set search_path = public
  as $$ select coalesce(array_agg(distinct left(z, 2)), '{}') from public.alert_subs, unnest(zones) z $$;

-- One page of subscribers in any of these zones. A function rather than a REST filter: a big storm's zone list is too long for a URL.
create function public.alert_targets(in_zones text[], after text) returns setof public.alert_subs
  language sql stable set search_path = public
  as $$ select * from public.alert_subs where zones && in_zones and endpoint > after order by endpoint limit 500 $$;

-- New functions are callable by everyone unless told otherwise, and these two list subscribers.
revoke execute on function public.alert_areas(), public.alert_targets(text[], text) from public, anon, authenticated;
grant execute on function public.alert_areas(), public.alert_targets(text[], text) to service_role;

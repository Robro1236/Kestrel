# Severe weather notifications: setup

Off until you do this. With no `EXPO_PUBLIC_VAPID_KEY`, the app hides the switch, so merging the code changes nothing for users.

## How it works

1. Someone turns on the switch on their plan. The browser makes a push address, and the app sends that address and the National Weather Service zone codes for their place to the `alerts` function. Nothing else is sent.
2. Every 2 minutes the database calls the function. It reads the active severe and extreme alerts for the states people are in, keeps warnings and evacuation orders, and wakes the browsers in those zones once per warning.
3. The wake-up is empty. The browser (`public/sw.js`) asks the weather service itself what is active and shows it. If it can't reach the service, it shows a plain "Open Kestrel" message.

Web only. iPhones need Kestrel on the Home Screen first; the app says so. The store apps would need Apple and Google push accounts, and `enableRemoteNotifications` turned on in `app.json`.

## Turn it on

Do these in order: the last step is what makes the switch appear.

1. **Make the keys.** This prints one public value and two secrets. Don't commit or share the secrets.

   ```powershell
   node scripts/vapid-keys.mjs
   ```

2. **Add the two secrets** in the Supabase dashboard under Edge Functions > Secrets: `VAPID_PRIVATE_JWK` and `ALERTS_CRON_SECRET`. Use the dashboard, because PowerShell strips the quotes out of the first one.

3. **Create the tables** (migration `0003_weather_alerts.sql`):

   ```powershell
   npx supabase db push
   ```

4. **Deploy the function:**

   ```powershell
   npx supabase functions deploy alerts
   ```

5. **Start the schedule.** In the Supabase SQL editor, replace the two placeholders and run:

   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;
   select vault.create_secret('<ALERTS_CRON_SECRET>', 'alerts_cron_secret');
   select cron.schedule('weather-alerts', '*/2 * * * *', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/alerts?run=1',
       headers := jsonb_build_object('Authorization', 'Bearer ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'alerts_cron_secret')),
       body := '{}'::jsonb,
       timeout_milliseconds := 60000)
   $$);
   -- The scheduler logs every run; keep a week so the free database doesn't fill up.
   select cron.schedule('weather-alerts-log', '30 9 * * *',
     $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
   ```

6. **Check it runs.** After about 3 minutes, open `https://<project-ref>.supabase.co/functions/v1/alerts`. `last_ok` should be a recent time, not `null`.

7. **Show the switch.** Add `EXPO_PUBLIC_VAPID_KEY` to `.env`, to Vercel's environment variables, and to GitHub (Settings > Secrets and variables > Actions > Variables), then redeploy.

8. **Test on real devices before telling anyone about it.** An Android phone, an iPhone with Kestrel on the Home Screen, and Edge. Set the plan to a place with an active warning (see weather.gov), turn the switch on, close the app and wait 2 to 4 minutes. The automated tests can't prove that a push service delivers.

## Turn it off

```sql
select cron.unschedule('weather-alerts');
truncate public.alert_subs;  -- forgets everyone who signed up
```

Then remove `EXPO_PUBLIC_VAPID_KEY` from Vercel and redeploy.

Don't make new keys while people are signed up. Their browsers only accept the old key, so they would stop getting warnings without being told.

## Limits

- They can arrive late or not at all: a phone that is off, a push service delay, or a missed run. The app says so and tells people to keep their phone's own emergency alerts on.
- Someone can sign up fake addresses. Only addresses at the browsers' own push services are accepted, and dead ones are deleted the first time they fail.
- 21,600 function calls a month, out of the free 500,000.
- The daily health check fails if the schedule stops for more than 30 minutes.

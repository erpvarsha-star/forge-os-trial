-- PATCH_143_collections_reminder_escalation_cron_13Dec2026.sql
--
-- Cron registration for the Collections Accountability Module's daily
-- reminder + 24h SLA-breach escalation edge functions
-- (supabase/functions/collections-reminder, supabase/functions/
-- collections-escalation — see docs/collections/PLAN.md §6/§9 and
-- DIAGRAMS.md §2-3, and each function's own header comment for the exact
-- escalation-chain interpretation, flagged there for Yash's sign-off).
--
-- Same "dummy but PRESENT Authorization header" pattern as every other
-- cron in this project (PATCH_129/PATCH_135/PATCH_68) — both functions are
-- deployed --no-verify-jwt (supabase/functions/deploy.sh), so the gateway
-- only needs SOME Authorization header to avoid silently dropping the
-- request (the pune-attendance-reminder 9-day bug); the value itself is
-- never checked by either function.
--
-- ⚠ NOT YET RUN. This file is checked in as part of PR #119 (draft, against
-- claude/forge-os-backend-setup-7woj4t). Both edge functions deploy via CI
-- only once this PR merges (supabase/functions/deploy.sh now lists them).
-- Run this in the Supabase SQL editor (or via the Supabase tool) only AFTER
-- that merge/deploy has happened and the functions are confirmed live —
-- registering the cron before the functions exist would just 404 silently,
-- the exact class of bug this project has already been bitten by once.
--
-- Schedule picked after checking live `select jobname, schedule, active
-- from cron.job` (13 Dec 2026) for collisions — neither slot below was
-- taken:
--   collections-reminder:    08:30 IST daily = 03:00 UTC.
--   collections-escalation:  hourly at :20    = reassignment/notify-loop
--                            check: the 24h SLA window tolerates an hourly
--                            poll easily (same granularity idea as
--                            halfday-coff-auto-escalate's hourly check,
--                            offset to :20 instead of :07 so the two don't
--                            land in the same second).
--
-- Rollback:
--   select cron.unschedule('collections-reminder');
--   select cron.unschedule('collections-escalation');

do $$
begin
  if exists (select 1 from cron.job where jobname = 'collections-reminder') then
    perform cron.unschedule('collections-reminder');
  end if;
  if exists (select 1 from cron.job where jobname = 'collections-escalation') then
    perform cron.unschedule('collections-escalation');
  end if;
end $$;

select cron.schedule(
  'collections-reminder',
  '0 3 * * *',
  $$select net.http_post(
      url := 'https://odfwtdpvpfzdrznvurru.supabase.co/functions/v1/collections-reminder',
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer no-auth-required'),
      body := '{}'::jsonb
  )$$
);

select cron.schedule(
  'collections-escalation',
  '20 * * * *',
  $$select net.http_post(
      url := 'https://odfwtdpvpfzdrznvurru.supabase.co/functions/v1/collections-escalation',
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer no-auth-required'),
      body := '{}'::jsonb
  )$$
);

-- ---------------------------------------------------------------------------
-- VERIFICATION — run after applying
-- ---------------------------------------------------------------------------
-- select jobname, schedule, active from cron.job
--   where jobname in ('collections-reminder', 'collections-escalation');

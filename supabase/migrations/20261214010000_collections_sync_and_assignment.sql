-- ============================================================================
-- Collections Accountability Module — sync bridge + starting-owner assignment
-- (Agent 1's scope; see docs/collections/PLAN.md "Agent 1 — sync bridge
-- decision" for the full reasoning).
--
-- APPLIED LIVE, 22 Dec 2026. Parts 1 and 2 were applied 20 Dec 2026 (with a
-- real bug found and fixed on first live run — see the "assigned_to
-- ambiguous column" note on assign_collections_tasks() below, already
-- corrected in this file). Part 3 (the cron) was applied 22 Dec 2026 once
-- Yash created GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON — see CLAUDE.md's
-- Collections engine section for the live-verification steps taken.
--
-- This migration does NOT touch any attendance/payroll table (CLAUDE.md
-- guardrail) — everything here is scoped to collections_customers /
-- collections_tasks / collections_outcomes, already isolated, new tables.
-- No DELETE policy is added or touched (none existed, none added here).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. updated_at hygiene — every other table in this project gets this via
-- the shared trigger (see 20260803090000_initial_schema.sql); the original
-- collections migration gave all three tables an `updated_at default now()`
-- column but never wired the trigger, so an UPDATE (e.g. this file's own
-- assign_collections_tasks(), or collections-escalation's reassignment)
-- would silently leave updated_at stuck at creation time. Reusing the
-- existing function, not inventing a new one.
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['collections_customers', 'collections_tasks', 'collections_outcomes']
  loop
    execute format('drop trigger if exists trg_set_updated_at on %I;', t);
    execute format('create trigger trg_set_updated_at before update on %I for each row execute function set_updated_at();', t);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 2. assign_collections_tasks() — starting-owner assignment, run once after
-- every sync. Idempotent/safe to call repeatedly: it only ever considers
-- customers with NO existing open task (same check the partial unique index
-- already enforces as a DB-level safety net — this is the "check first"
-- half of that, per the brief).
--
-- Routing rules (PLAN.md §9 item 2, reproduced here so this function is
-- self-explaining without re-reading the whole doc):
--   - Coverage threshold: total_overdue >= 500000, and not disputed.
--   - Aging override (checked FIRST, highest priority):
--       amount_90_plus > 0        -> level 4 (Fazal / plant_head), sticky.
--       else amount_61_90 > 0     -> level 3 (Sanjeev / CON13), sticky.
--   - Otherwise, by amount:
--       total_overdue >= 1000000  -> shared pool, level 1 (Kajal) or level 2
--                                     (Bharat/Accounts), whichever currently
--                                     has fewer OPEN tasks (ties -> Kajal).
--       500000 <= total_overdue
--         < 1000000                -> level 1 (Kajal) only.
--
-- Identity resolution, deliberately asymmetric (documented, not an oversight):
--   - Fazal (level 4) and Bharat/Accounts (level 2) are looked up DYNAMICALLY
--     by role (role='plant_head'; role='manager' AND department='Accounts')
--     — exactly CLAUDE.md's existing "never a hardcoded emp_code" rule for
--     the Accounts stage, and the same pattern collections-escalation's own
--     Accounts lookup uses, extended here to plant_head for consistency.
--   - Kajal (level 1) and Sanjeev (level 3) have no such structural role to
--     key off (Kajal is Administration; Sanjeev/CON13 is a named
--     consultant) — there is no "collections officer" role in this schema.
--     These two are matched by emp_code, same as CLAUDE.md's own "Named
--     roles" table does for Yash/Fazal/Pallavi elsewhere in this project.
--     If either person's emp_code ever changes, this function must be
--     updated by hand — flagged here and in the PLAN.md writeup.
--
-- Deliberately out of scope here (owned by other agents per the brief):
--   - Escalation/reassignment after creation (collections-escalation).
--   - Which of a person's open tasks surface "today" / daily-4 / weekly
--     rotation (the call-list screen). This function only creates tasks; it
--     never looks at "today's" capacity.
-- ----------------------------------------------------------------------------
create or replace function public.assign_collections_tasks()
returns table(customer_id uuid, action text, assigned_to uuid, current_level smallint)
language plpgsql
security definer
set search_path = public
as $$
declare
  rec record;
  v_kajal uuid;
  v_bharat uuid;
  v_sanjeev uuid;
  v_fazal uuid;
  v_level smallint;
  v_sticky boolean;
  v_assignee uuid;
  v_kajal_open int;
  v_bharat_open int;
begin
  select id into v_kajal   from employees where emp_code = 'VFL1567' and is_active;
  select id into v_sanjeev from employees where emp_code = 'CON13'   and is_active;
  select id into v_bharat  from employees where role = 'manager'    and department = 'Accounts' and is_active
    order by emp_code limit 1;
  select id into v_fazal   from employees where role = 'plant_head' and is_active
    order by emp_code limit 1;

  for rec in
    select c.id, c.total_overdue, c.amount_61_90, c.amount_90_plus
    from collections_customers c
    where c.total_overdue >= 500000
      and c.is_disputed = false
      and not exists (
        select 1 from collections_tasks t
        where t.customer_id = c.id and t.status = 'open'
      )
    order by c.total_overdue desc
  loop
    -- Reset every loop-scoped variable each iteration — a prior customer's
    -- level/sticky must never leak into this one's diagnostic row if this
    -- customer ends up skipped_no_assignee.
    v_assignee := null;
    v_level := null;
    v_sticky := null;

    if rec.amount_90_plus > 0 then
      v_level := 4; v_sticky := true; v_assignee := v_fazal;
    elsif rec.amount_61_90 > 0 then
      v_level := 3; v_sticky := true; v_assignee := v_sanjeev;
    elsif rec.total_overdue >= 1000000 then
      v_sticky := false;
      if v_kajal is not null and v_bharat is not null then
        -- Qualified with a table alias (t.assigned_to / t.status) — the
        -- unqualified column names here collided with this function's own
        -- OUT parameters of the same names (assigned_to, ...), which errored
        -- on every call ("column reference is ambiguous") the first time
        -- this ran live, 20 Dec 2026. Fixed then; recorded here so the file
        -- matches what is actually deployed.
        select count(*) into v_kajal_open  from collections_tasks t where t.assigned_to = v_kajal  and t.status = 'open';
        select count(*) into v_bharat_open from collections_tasks t where t.assigned_to = v_bharat and t.status = 'open';
        if v_kajal_open <= v_bharat_open then
          v_level := 1; v_assignee := v_kajal;
        else
          v_level := 2; v_assignee := v_bharat;
        end if;
      elsif v_kajal is not null then
        v_level := 1; v_assignee := v_kajal;
      elsif v_bharat is not null then
        v_level := 2; v_assignee := v_bharat;
      end if;
    else
      v_level := 1; v_sticky := false; v_assignee := v_kajal;
    end if;

    if v_assignee is null then
      customer_id := rec.id; action := 'skipped_no_assignee'; assigned_to := null; current_level := v_level;
      return next;
      continue;
    end if;

    insert into collections_tasks (
      customer_id, assigned_to, status, starting_level, current_level, is_sticky, sla_deadline, opened_at
    ) values (
      rec.id, v_assignee, 'open', v_level, v_level, v_sticky, now() + interval '24 hours', now()
    );

    customer_id := rec.id; action := 'created'; assigned_to := v_assignee; current_level := v_level;
    return next;
  end loop;
end;
$$;

-- Service-role/cron only — same posture as mark_weekly_offs(). Returns
-- assigned_to (employee ids), so no app role should be able to call this
-- directly; it is only ever invoked from the collections-sync edge function
-- using the service-role client.
revoke all on function public.assign_collections_tasks() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Cron — pulls the AGING tab, upserts collections_customers, then runs
-- assign_collections_tasks(). Same net.http_post + dummy-but-present
-- Authorization header pattern as every other cron in this project (see
-- PATCH_129 / CLAUDE.md's "Check-in reliability" lesson on why that header
-- must never be fully omitted even though verify_jwt is off).
--
-- Schedule: once daily, 15:00 UTC = 20:30 IST — chosen as ~45 min after the
-- Collections Engine sheet's own daily rebuild (19:45 IST, per its README
-- tab: "19:45: rebuild AGING, OPEN_ITEMS, LIVE_POSITION..."), so this always
-- reads that day's freshest AGING data rather than racing it. The sheet
-- itself only rebuilds once a day, so syncing more often would just re-read
-- unchanged data.
--
-- Confirmed live, 22 Dec 2026: 15:00 UTC did not collide with any existing
-- job (checked `select jobname, schedule from cron.job order by schedule`
-- first). Authorization uses the same 'Bearer no-auth-required' value several
-- other crons here already use — verify_jwt is off for this function, so the
-- value itself is never checked; matches auto-checkout, plant-head-
-- efficiency-reminder, and others rather than inventing a new convention.
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'collections-sync') then
    perform cron.unschedule('collections-sync');
  end if;
end $$;

select cron.schedule(
  'collections-sync',
  '0 15 * * *',
  $$select net.http_post(
      url := 'https://odfwtdpvpfzdrznvurru.supabase.co/functions/v1/collections-sync',
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer no-auth-required'),
      body := '{}'::jsonb
  )$$
);

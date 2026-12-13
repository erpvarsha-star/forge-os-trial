-- ============================================================================
-- Collections call-list module — "which of a person's open collections_tasks
-- surface today" (see docs/collections/PLAN.md §9 item 2 and DIAGRAMS.md §1
-- node K). Additive only — no table is dropped or destructively altered.
--
-- Scope boundary (see the task brief this ships under): this migration owns
-- ONLY the daily selection/surfacing logic and its badge-count wiring.
-- Initial task assignment and the reminder/SLA-escalation job are separate,
-- parallel work and are untouched here.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- A. last_surfaced_at — additive column on collections_tasks.
-- Tracks the last IST calendar day a (non-sticky) task was actually shown to
-- its owner in their capped daily call list. This is the "weekly rotation"
-- bookkeeping: _collections_todays_task_ids() biases toward rows that are
-- NULL here or older than 7 days, so every >=5L account cycles through its
-- owner's list at least once a week instead of the same big accounts
-- permanently crowding out everything else. Sticky tasks (level 3/4,
-- Sanjeev/Fazal) never touch this column — they are uncapped, so there is
-- nothing to rotate.
-- ----------------------------------------------------------------------------
alter table public.collections_tasks add column if not exists last_surfaced_at timestamptz;

create index if not exists idx_collections_tasks_surfacing
  on public.collections_tasks(assigned_to, is_sticky, last_surfaced_at)
  where (status = 'open');

-- ----------------------------------------------------------------------------
-- B. _collections_todays_task_ids(p_me) — PURE/STABLE selection.
-- Computes, for one non-sticky (level 1/2) owner, which open task ids make up
-- "today's" capped list, WITHOUT writing anything. Two reasons this is kept
-- side-effect-free and separate from the display RPC below:
--   1. my_action_counts() is itself STABLE and must not have write side
--      effects just from a badge poll — a person who never opens the call
--      list screen should not have rotation timestamps stamped on their
--      behalf for tasks they never actually saw.
--   2. It has to be deterministic and idempotent within a single IST day:
--      anything already stamped "today" is kept (so the badge count and the
--      screen never disagree, and the list doesn't reshuffle on every poll);
--      remaining slots (up to 4 total) are filled by rotation-priority first
--      (never surfaced, or last surfaced 7+ days ago), then by the larger
--      overdue amount — PLAN.md §9 item 2's exact ordering.
-- ----------------------------------------------------------------------------
create or replace function public._collections_todays_task_ids(p_me uuid)
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  with pool as (
    select t.id, t.last_surfaced_at, c.total_overdue, t.opened_at
    from collections_tasks t
    join collections_customers c on c.id = t.customer_id
    where t.assigned_to = p_me and t.status = 'open' and not t.is_sticky
  ),
  already_today as (
    select id from pool
    where (last_surfaced_at at time zone 'Asia/Kolkata')::date
        = (now() at time zone 'Asia/Kolkata')::date
  ),
  fill as (
    select id from pool
    where id not in (select id from already_today)
    order by
      (last_surfaced_at is null or last_surfaced_at < now() - interval '7 days') desc,
      total_overdue desc,
      opened_at asc
    limit greatest(0, 4 - (select count(*)::int from already_today))
  )
  select coalesce(array_agg(id), array[]::uuid[])
  from (
    select id from already_today
    union
    select id from fill
  ) x;
$$;
revoke execute on function public._collections_todays_task_ids(uuid) from public, anon;
grant execute on function public._collections_todays_task_ids(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- C. my_collections_call_list_access() — gates the menu row/tab.
-- True once this employee has ever had a collections_tasks row assigned to
-- them. Deliberately derived from the data (never a hardcoded emp_code list,
-- matching CLAUDE.md's "Accounts stage is dynamic" convention) and
-- deliberately "ever assigned", not "currently open" — so the menu entry
-- doesn't flicker away just because today's queue happens to be empty.
-- ----------------------------------------------------------------------------
create or replace function public.my_collections_call_list_access()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from collections_tasks where assigned_to = current_employee_id()
  );
$$;
revoke execute on function public.my_collections_call_list_access() from public, anon;
grant execute on function public.my_collections_call_list_access() to authenticated;

-- ----------------------------------------------------------------------------
-- D. collections_call_list_for_me() — the screen's data source.
-- Sticky (level 3/4, Sanjeev/Fazal): ALL open tasks, uncapped, no rotation —
-- per PLAN.md §9 item 2 ("does NOT apply to Sanjeev/Fazal's sticky accounts").
-- Non-sticky (level 1/2, Kajal/Accounts): today's selection from
-- _collections_todays_task_ids(), and — only here, only on an actual screen
-- fetch — stamps last_surfaced_at for whichever of those ids aren't already
-- marked for today, so tomorrow's rotation sees them as "surfaced".
-- ----------------------------------------------------------------------------
create or replace function public.collections_call_list_for_me()
returns table(
  task_id uuid,
  customer_id uuid,
  customer_name text,
  total_overdue numeric,
  amount_1_30 numeric,
  amount_31_60 numeric,
  amount_61_90 numeric,
  amount_90_plus numeric,
  is_disputed boolean,
  current_level smallint,
  is_sticky boolean,
  sla_deadline timestamptz,
  opened_at timestamptz,
  last_surfaced_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := current_employee_id();
  v_ids uuid[];
begin
  if v_me is null then
    return;
  end if;

  v_ids := public._collections_todays_task_ids(v_me);

  update collections_tasks t
     set last_surfaced_at = now()
   where t.id = any(v_ids)
     and t.assigned_to = v_me
     and (t.last_surfaced_at is null
          or (t.last_surfaced_at at time zone 'Asia/Kolkata')::date
             <> (now() at time zone 'Asia/Kolkata')::date);

  return query
  select t.id, c.id, c.customer_name, c.total_overdue, c.amount_1_30, c.amount_31_60,
         c.amount_61_90, c.amount_90_plus, c.is_disputed, t.current_level, t.is_sticky,
         t.sla_deadline, t.opened_at, t.last_surfaced_at
  from collections_tasks t
  join collections_customers c on c.id = t.customer_id
  where t.assigned_to = v_me and t.status = 'open'
    and (t.is_sticky or t.id = any(v_ids))
  order by t.is_sticky desc, c.total_overdue desc;
end;
$$;
revoke execute on function public.collections_call_list_for_me() from public, anon;
grant execute on function public.collections_call_list_for_me() to authenticated;

-- ----------------------------------------------------------------------------
-- E. my_action_counts(): adds 'collections_call_list' — composable, additive.
-- Copied verbatim from PATCH_120's live definition (confirmed via
-- pg_get_functiondef against the deployed project before writing this) with
-- exactly one addition: a conditional block, gated by
-- my_collections_call_list_access(), that appends the one new key. Every
-- other branch, variable and returned key is untouched byte-for-byte, so no
-- other role's existing counts change shape or value.
-- ----------------------------------------------------------------------------
create or replace function public.my_action_counts()
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $function$
declare
  v_me   uuid := current_employee_id();
  v_role text := get_current_employee_role();
  v_kind text := _halfday_decider_kind();
  v_todo int := 0;
  v_conf int := 0;
  v_appr int := 0;
  v_salary int := 0;
  v_nyc  int := 0;
  v_fraud int := 0;
  v_halfday int := 0;
  v_review int := 0;
  v_conflicts int := 0;
  v_collections int := 0;
  v_out jsonb;
begin
  if v_me is null then
    return jsonb_build_object('tasks_todo',0,'tasks_to_confirm',0,'approvals',0,'needs_your_call',0,'fraud_alerts',0);
  end if;

  select count(*)::int into v_todo from assigned_tasks
   where assigned_to = v_me and status in ('open','in_progress');
  select count(*)::int into v_conf from assigned_tasks
   where assigned_by = v_me and status = 'submitted';

  select (select count(*) from my_turn_leave_requests())
       + (select count(*) from my_turn_advance_requests()) into v_appr;

  if v_role = 'owner' then
    select count(*)::int into v_salary from salary_change_requests where status = 'pending_owner';
    select count(*)::int into v_nyc from needs_your_call_shifts;
    select count(*)::int into v_fraud from fraud_alerts where status = 'open';
  elsif v_role = 'plant_head' then
    select count(*)::int into v_salary from salary_change_requests where status = 'pending_plant_head';
  end if;

  v_out := jsonb_build_object(
    'tasks_todo', v_todo,
    'tasks_to_confirm', v_conf,
    'approvals', v_appr + v_salary,
    'needs_your_call', v_nyc,
    'fraud_alerts', v_fraud
  );

  if v_kind is not null then
    select count(*)::int into v_halfday from leave_consumption lc
     where lc.source = 'half_day_pending_decision'
       and not exists (select 1 from half_day_coff_decisions d
                        where d.request_id = lc.request_id and d.decider_kind = v_kind);
    v_out := v_out || jsonb_build_object('halfday_coff', v_halfday);
  end if;

  if v_role = 'owner' then
    select count(*)::int into v_review from leave_consumption
     where source in ('half_day_decided_deduct','half_day_decided_no_deduction')
       and owner_reviewed_at is null;
    v_out := v_out || jsonb_build_object('halfday_review', v_review);
  end if;

  if v_role in ('owner','plant_head') then
    select count(*)::int into v_conflicts from leave_consumption lc
      join half_day_coff_decisions hd on hd.request_id = lc.request_id and hd.decider_kind = 'hr'
      join half_day_coff_decisions kd on kd.request_id = lc.request_id and kd.decider_kind = 'kajal'
      left join half_day_coff_conflicts cf on cf.request_id = lc.request_id
     where lc.source = 'half_day_pending_decision'
       and hd.outcome <> kd.outcome
       and coalesce(cf.stage, 'plant_head') = case when v_role = 'owner' then 'owner' else 'plant_head' end;
    v_out := v_out || jsonb_build_object('halfday_conflicts', v_conflicts);
  end if;

  -- Collections call-list count — only added for someone who has ever had a
  -- collections_tasks row (my_collections_call_list_access()), so every
  -- other role's jsonb keeps the exact same set of keys it had before.
  if public.my_collections_call_list_access() then
    select coalesce(array_length(public._collections_todays_task_ids(v_me), 1), 0)
         + (select count(*)::int from collections_tasks
             where assigned_to = v_me and status = 'open' and is_sticky)
      into v_collections;
    v_out := v_out || jsonb_build_object('collections_call_list', v_collections);
  end if;

  return v_out;
end;
$function$;
revoke execute on function public.my_action_counts() from public, anon;
grant execute on function public.my_action_counts() to authenticated;

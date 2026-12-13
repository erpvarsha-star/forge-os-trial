-- ============================================================================
-- Collections Accountability Module — DRAFT FOR REVIEW, NOT DEPLOYED.
-- Do not apply to the live Forge OS Supabase project without Yash's explicit
-- go-ahead (see docs/collections/PLAN.md §10 guardrails).
--
-- New, isolated tables only — never touches attendance/payroll tables or logic
-- (docs/collections/PLAN.md §7).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- collections_customers
-- One row per Collections Engine sheet account. The sheet has no stable
-- numeric customer ID (AGING tab keys by name only), so customer_name is the
-- natural key for the sync bridge (DIAGRAMS.md §4 — sync mechanism itself is
-- still an open item).
-- ----------------------------------------------------------------------------
create table collections_customers (
  id uuid primary key default gen_random_uuid(),
  customer_name text unique not null,
  amount_1_30 numeric default 0,
  amount_31_60 numeric default 0,
  amount_61_90 numeric default 0,
  amount_90_plus numeric default 0,
  total_overdue numeric not null default 0,
  is_disputed boolean default false,
  last_synced_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index idx_collections_customers_total_overdue on collections_customers(total_overdue);
create index idx_collections_customers_disputed on collections_customers(is_disputed);

-- ----------------------------------------------------------------------------
-- collections_tasks
-- At most one OPEN task per customer (enforced by the partial unique index
-- below) — PLAN.md §4 row 6 / §6 "no duplicate ownership."
--
-- starting_level / current_level: 1=Kajal, 2=Accounts(Bharat), 3=Sanjeev,
-- 4=Fazal, 5=Yash (owner). is_sticky=true for levels 3-4 (Sanjeev/Fazal): the
-- task never reassigns away from them — sla_deadline breach only notifies
-- Yash and resets the 24h window, current_level does not change.
-- For non-sticky tasks (levels 1-2), sla breach moves current_level to the
-- next level and reassigns assigned_to.
-- ----------------------------------------------------------------------------
create table collections_tasks (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references collections_customers(id),
  assigned_to uuid not null references employees(id),
  status text not null default 'open' check (status in ('open', 'closed')),
  starting_level smallint not null check (starting_level between 1 and 5),
  current_level smallint not null check (current_level between 1 and 5),
  is_sticky boolean not null default false,
  sla_deadline timestamptz not null,
  last_escalated_at timestamptz,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- One open task per customer at a time.
create unique index idx_collections_tasks_one_open_per_customer
  on collections_tasks(customer_id) where (status = 'open');

create index idx_collections_tasks_assigned_to on collections_tasks(assigned_to);
create index idx_collections_tasks_sla_deadline on collections_tasks(sla_deadline) where (status = 'open');
create index idx_collections_tasks_status on collections_tasks(status);

-- ----------------------------------------------------------------------------
-- collections_outcomes
-- One row per task close — the mandatory "feedback recorded" requirement
-- (PLAN.md §6). confirmation_sent_at / follow_up_sent_at / verification_result
-- are reserved now for the §12 fast-follow (deferred, not v1 — PLAN.md §12)
-- so this table doesn't need reshaping later.
-- ----------------------------------------------------------------------------
create table collections_outcomes (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references collections_tasks(id),
  logged_by uuid not null references employees(id),
  outcome_type text not null check (
    outcome_type in ('reached', 'no_answer', 'promise_to_pay', 'dispute', 'paid', 'other')
  ),
  promise_to_pay_date date,
  amount_committed numeric,
  notes text,
  -- Reserved for §12 fast-follow — unused until that ships:
  confirmation_sent_at timestamptz,
  follow_up_sent_at timestamptz,
  verification_result text check (verification_result in ('paid', 'not_paid')),
  created_at timestamptz default now()
);

create index idx_collections_outcomes_task_id on collections_outcomes(task_id);
create index idx_collections_outcomes_logged_by on collections_outcomes(logged_by);

-- ----------------------------------------------------------------------------
-- RLS — no DELETE policy on any table (audit trail, matches CLAUDE.md posture).
-- ----------------------------------------------------------------------------
alter table collections_customers enable row level security;
alter table collections_tasks enable row level security;
alter table collections_outcomes enable row level security;

create policy "collections_customers read all authenticated" on collections_customers
  for select using (auth.role() = 'authenticated');

create policy "collections_tasks read all authenticated" on collections_tasks
  for select using (auth.role() = 'authenticated');
create policy "collections_tasks insert authenticated" on collections_tasks
  for insert with check (auth.role() = 'authenticated');
create policy "collections_tasks update own or owner/plant_head" on collections_tasks
  for update using (
    auth.role() = 'authenticated' and (
      assigned_to in (select id from employees where auth_user_id = auth.uid())
      or exists (
        select 1 from employees
        where auth_user_id = auth.uid() and role in ('owner', 'plant_head')
      )
    )
  );

create policy "collections_outcomes read all authenticated" on collections_outcomes
  for select using (auth.role() = 'authenticated');
create policy "collections_outcomes insert own" on collections_outcomes
  for insert with check (
    auth.role() = 'authenticated'
    and logged_by in (select id from employees where auth_user_id = auth.uid())
  );

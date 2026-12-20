-- !!! DO NOT COPY THIS SCRIPT TO PROVISION OR RESET A LOGIN (warning added 20 Dec 2026) !!!
-- Its auth.users INSERT (VFL5467) has NO matching auth.identities insert -- the bug that locked Khwaja out 6-17 Dec 2026.
-- New hires: Add Employee screen -> plant head -> owner approval (approve_salary_change_request()),
-- the ONLY path that writes auth.users AND auth.identities correctly. Forgotten PIN: HR's
-- More -> Missing Data -> Reset PIN (reset_employee_pin()). See CLAUDE.md "Live code invariants".
--
-- PATCH_142_vfl5467_new_hire_06Dec2026.sql
-- Applied live 6 Dec 2026 via the Supabase MCP tool, on Yash's direct instruction.
-- Record only -- not re-runnable idempotently as a bare script (the designation/
-- date_of_joining columns are "add if not exists"; the INSERT and auth provisioning
-- below assume VFL5467 does not already exist -- it did not, verified before running).
--
-- New hire: VFL5467 Khwaja Moizuddin, QMS (Quality dept), Executive, DOJ 05/12/2026.

-- 1. Two new nullable columns on employees -- this schema had no way to store a
--    designation or a date of joining before this (the exact gap CLAUDE.md's
--    Payslip-format section already flagged: "designation/DOJ columns do not
--    exist, payslip header blank"). Additive, nothing else changed.
alter table employees add column if not exists designation text;
alter table employees add column if not exists date_of_joining date;

-- 2. The employee row itself. department = 'Quality' (the schema's real string;
--    "QMS" is Quality Management System, the dept's real-world name -- confirmed
--    against live employees.department values before writing this).
--    role='member', category='staff' -- matches every other non-managerial
--    Quality staffer (VFL1562, VFL5399, VFL5433, VFL5449, VFL5464, ...).
insert into employees (
  emp_code, name, department, role, category, designation, date_of_joining,
  is_active, must_change_pin, work_location, uses_app
) values (
  'VFL5467', 'Khwaja Moizuddin', 'Quality', 'member', 'staff', 'Executive',
  '2026-12-05', true, true, 'Aurangabad', true
);

-- 3. Login provisioning -- same synthetic-email + PIN-as-password pattern as
--    every other employee (PATCH_10). Starting PIN = emp_code digits padded to
--    6: '5467' -> '005467'. must_change_pin was already true from the insert.
do $$
declare
  v_emp_id uuid;
  v_auth_id uuid;
  v_email text := 'vfl5467@forgeos.local';
begin
  select id into v_emp_id from employees where emp_code = 'VFL5467';

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data
  ) values (
    gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    v_email, extensions.crypt('005467', extensions.gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}', '{}'
  ) returning id into v_auth_id;

  update employees set auth_user_id = v_auth_id where id = v_emp_id;
end $$;

-- Verified live after running: employees row present with designation/DOJ set;
-- auth.users row present, joined via auth_user_id, must_change_pin true.
-- Not done: phone, manager_id, supervisor_id -- not given, never guessed.
--
-- Also added the same facts to the live "VFL HR OS 2026 27" Google Sheet,
-- EMPLOYEE_MASTER tab (row 389), via the Google Sheets connector -- not a SQL
-- step, recorded here only for the full picture. See CLAUDE.md's Employee data
-- section for the full note.

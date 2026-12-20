-- !!! DO NOT COPY THIS SCRIPT TO PROVISION OR RESET A LOGIN (warning added 20 Dec 2026) !!!
-- Superseded by reset_employee_pin(): this hand-run version has no CON-prefix PIN formula and no auth.identities self-heal; it broke CON24's PIN once (30 Sep 2026).
-- New hires: Add Employee screen -> plant head -> owner approval (approve_salary_change_request()),
-- the ONLY path that writes auth.users AND auth.identities correctly. Forgotten PIN: HR's
-- More -> Missing Data -> Reset PIN (reset_employee_pin()). See CLAUDE.md "Live code invariants".
--
-- ============================================================================
-- HR utility — reset one employee back to their starting PIN
--
-- WHY YOU NEED THIS
-- Logging in as someone else (e.g. to check what a supervisor sees) forces a
-- PIN change, because must_change_pin gates every screen. Once you set a new
-- PIN, that employee's starting PIN no longer works and they cannot get in.
-- Run this afterwards to put their account back exactly as it was.
--
-- It is also the everyday "I forgot my PIN" fix for HR.
--
-- HOW TO USE
--   1. Edit the emp_code on the line marked  <<< CHANGE THIS
--   2. Run the whole block in the Supabase SQL Editor
--   3. Tell the employee their starting PIN (the NOTICE this prints says the
--      real value for their code — VFL-style vs consultant-style differ,
--      see the bug note below) and that the app will ask them to set a new one
--
-- ⚠ REAL BUG FOUND AND FIXED 30 Sep 2026 — do not revert to a single
-- formula. This script originally derived every starting PIN the same way
-- (digits of emp_code, left-padded to 6 — the VFL-style formula), but
-- PATCH_35/PATCH_62 provisioned every CON-prefixed (consultant) login with a
-- DIFFERENT formula: '20' + last 4 digits, padded to 4 ('20' || lpad(digits,
-- 4, '0') — CON24 -> '200024', not '000024'). Running this script on a
-- consultant silently overwrote their real starting PIN with the wrong
-- value and locked them out — this is exactly what happened to CON24
-- (Shriram Pawar) on 30 Sep 2026, fixed in PATCH_67. The branch below picks
-- the correct formula by emp_code prefix so this cannot recur.
--
-- Requires pgcrypto, already enabled by PATCH_10.
-- ============================================================================

do $$
declare
  target_code text := 'VFL1066';   -- <<< CHANGE THIS to the employee's code
  starting_pin text;
  target_auth_id uuid;
begin
  select auth_user_id into target_auth_id
  from employees
  where upper(emp_code) = upper(target_code);

  if target_auth_id is null then
    raise exception
      'No auth user for %. Either the code is wrong, the employee is inactive, or PATCH_10 has not been run for them.',
      target_code;
  end if;

  -- CON-prefixed (consultant) logins use PATCH_35/PATCH_62's formula;
  -- everyone else (VFL-prefixed) uses PATCH_10's digits-padded-to-6 formula.
  if upper(target_code) like 'CON%' then
    starting_pin := '20' || lpad(regexp_replace(target_code, '\D', '', 'g'), 4, '0');
  else
    starting_pin := lpad(regexp_replace(target_code, '\D', '', 'g'), 6, '0');
  end if;

  update auth.users
     set encrypted_password = crypt(starting_pin, gen_salt('bf')),
         updated_at = now()
   where id = target_auth_id;

  -- Re-arm the forced change, so they are pushed off the derived PIN again
  -- rather than being left sitting on a guessable one.
  update employees
     set must_change_pin = true,
         updated_at = now()
   where auth_user_id = target_auth_id;

  raise notice 'Reset % — starting PIN is now %', target_code, starting_pin;
end $$;

-- ----------------------------------------------------------------------------
-- Handy lookup: starting PIN for every active employee (does NOT reset
-- anything — read-only). Useful for HR when onboarding people to the app.
-- Note this only tells you the STARTING pin; once someone sets their own,
-- it cannot be read back, only reset with the block above.
-- ----------------------------------------------------------------------------
-- select emp_code, name, role,
--        case when upper(emp_code) like 'CON%'
--             then '20' || lpad(regexp_replace(emp_code,'\D','','g'),4,'0')
--             else lpad(regexp_replace(emp_code,'\D','','g'),6,'0')
--        end as starting_pin,
--        must_change_pin as still_on_starting_pin
-- from employees
-- where is_active = true
-- order by role, emp_code;

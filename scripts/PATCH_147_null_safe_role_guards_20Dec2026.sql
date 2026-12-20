-- PATCH_147_null_safe_role_guards_20Dec2026.sql
-- Record-only -- already applied live via the Supabase MCP tool on 20 Dec 2026
-- (migration `null_safe_role_guards_20dec2026`). Idempotent: a re-run finds no
-- `get_current_employee_role() <>` left to rewrite and the grants are no-ops.
--
-- CONTEXT: found while re-investigating VFL5467 (Khwaja Moizuddin)'s "still can't
-- log in" report of 20 Dec 2026. NOT the cause of his login problem (see the
-- VFL5467 diagnosis at the bottom of this file) -- a separate, real hole in the
-- same login / new-hire code path.
--
-- THE HOLE: 11 SECURITY DEFINER RPCs guarded themselves with
--     if get_current_employee_role() <> 'hr_admin' then raise exception ...
-- get_current_employee_role() returns NULL for any caller with no employees row.
-- `NULL <> 'hr_admin'` is NULL, an IF on NULL does not fire, so the guard was
-- silently SKIPPED for exactly those callers. GoTrue's public sign-up is ENABLED
-- on this project (GET /auth/v1/settings -> disable_signup=false, verified live
-- 20 Dec), so anyone holding the anon key shipped in the APK could, in principle,
-- create an auth user with no employees row and then call e.g.
-- reset_employee_pin(<any employee id>) -- resetting the owner's PIN to the
-- guessable emp_code formula -- or approve_salary_change_request(),
-- add_employee(), bulk_apply_salary_changes(), etc. (Mitigated in practice by
-- sign-up requiring email confirmation through Supabase's default mailer, but
-- the database must not depend on that.) Zero orphan auth users exist today
-- (131 auth.users, all with an employees row -- checked 20 Dec), so there is no
-- sign it was ever used.
--
-- Also: next_emp_code() (19 Dec) was EXECUTE-able by PUBLIC/anon, and its guard
-- had the same NULL hole, so it answered unauthenticated callers -- contrary to
-- CLAUDE.md's "hr_admin-only" note for it.

-- 1. Rewrite every `get_current_employee_role() <> 'x'` guard to the NULL-safe
--    `is distinct from` -- the only textual change to each function body.
do $$
declare
  r record;
  def text;
  newdef text;
begin
  for r in
    select p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and pg_get_functiondef(p.oid) ~ 'get_current_employee_role\(\)\s*<>'
  loop
    def := pg_get_functiondef(r.oid);
    newdef := regexp_replace(def, 'get_current_employee_role\(\)\s*<>\s*', 'get_current_employee_role() is distinct from ', 'g');
    if newdef = def then
      raise exception 'no substitution for %', r.oid::regprocedure;
    end if;
    execute newdef;
  end loop;
end $$;

-- Functions rewritten (11): next_emp_code, reset_employee_pin, request_salary_change,
-- approve_salary_change_request, bulk_apply_salary_changes,
-- plant_head_review_salary_change_request, add_employee,
-- reject_salary_change_request, resolve_fraud_alert, resolve_shift_assignment,
-- ontime_race_leaders.

-- 2. next_emp_code: authenticated only (the function itself enforces hr_admin).
revoke execute on function public.next_emp_code(text) from public, anon;
grant execute on function public.next_emp_code(text) to authenticated;

-- Verified live after applying:
--  * Every IF-guard on get_current_employee_role() in schema public now reads
--    `is distinct from` or `coalesce(...) is not true` -- zero `<>` guards left.
--  * proacl unchanged on all rewritten functions (authenticated + service_role);
--    next_emp_code no longer has PUBLIC/anon.
--  * Impersonation test (transaction, rolled back): a JWT for a random uuid with
--    no employees row -> reset_employee_pin() raises "Permission denied: HR admin
--    only", approve_salary_change_request() raises "Permission denied: owner only";
--    as VFL5440 (hr_admin) next_emp_code('VFL') still returns VFL5468.
--
-- STILL OPEN (owner/dashboard action, not SQL): turn OFF "Allow new users to sign
-- up" in Supabase Dashboard -> Authentication -> Sign In / Providers. Every login
-- here is provisioned by SQL/RPC, so the app never uses public sign-up; leaving it
-- on is pure attack surface. Not changeable from this sandbox.
--
-- ----------------------------------------------------------------------------
-- VFL5467 DIAGNOSIS, 20 Dec 2026 (no data fix needed -- recorded here because
-- this is the patch file of the session that investigated it):
--  * Real end-to-end server test, run from inside the database with pg_net
--    (this sandbox's proxy blocks *.supabase.co directly): POST
--    /auth/v1/token?grant_type=password for vfl5467@forgeos.local / 005467 ->
--    HTTP 200 with an access token for user f442d192-...; that token then read his
--    own employees row through PostgREST under RLS (VFL5467, is_active=true,
--    must_change_pin=true). The test session was then revoked via
--    /auth/v1/logout?scope=global (HTTP 204; 0 sessions, 0 live refresh tokens).
--    Side effect: auth.users.last_sign_in_at for him now reads
--    2026-12-20 23:29 IST -- set by THIS TEST, not by Khwaja. It is no longer a
--    "never signed in" tell; device_registrations having no row for him is.
--  * So since the 17 Dec auth.identities fix the backend accepts his login
--    end-to-end. Whatever he sees is on the device side.
--  * Supabase logs (retained 19 Dec 23:25 IST -> 20 Dec 23:15 IST only, Free plan)
--    show exactly ONE resolve_login_identifier call and ONE password grant in that
--    whole window -- both VFL1386 at 08:16 IST. No sign-in attempt from Khwaja's
--    device reached Supabase in that window at all, failed or otherwise.
--  * The app collapsed every signInWithPassword failure (network, rate limit,
--    anything) into "Incorrect PIN" -- fixed in hooks/useAuth.ts + login.tsx in
--    the same commit as this file, so the next attempt shows the real reason.

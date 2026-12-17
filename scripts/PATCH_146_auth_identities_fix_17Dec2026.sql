-- PATCH_146_auth_identities_fix_17Dec2026.sql
-- Record-only -- already applied live via the Supabase MCP tool on 17 Dec 2026.
-- Idempotent (NOT EXISTS / WHERE guards mean a re-run is a no-op).
--
-- ROOT CAUSE (the real one, finally): VFL5467 (Khwaja Moizuddin) could not log
-- in from 6 Dec 2026 through 17 Dec 2026 -- "Incorrect PIN" on every attempt,
-- across at least 3 PIN resets -- despite employees/auth.users always being
-- correctly configured (is_active, auth_user_id, correct password hash,
-- verified repeatedly with pgcrypto's crypt()). PATCH_145 (15 Dec) fixed two
-- real but secondary gaps (raw_user_meta_data, missing phone) and did NOT fix
-- his actual login problem, because the real cause was never in employees or
-- auth.users at all: he had ZERO rows in auth.identities.
--
-- Supabase's GoTrue auth server requires a matching auth.identities row
-- (provider='email', identity_data={"sub": user_id, "email": ...}) to resolve
-- a user for password-grant sign-in. Without it, sign-in fails indefinitely
-- as "Incorrect PIN" -- with zero diagnostic signal, since the password hash
-- itself is completely unaffected and verifies correctly. last_sign_in_at
-- stays null forever, which is the only server-side tell.
--
-- Isolated to manual, one-off SQL scripts that `insert into auth.users`
-- directly, bypassing the app's own `approve_salary_change_request()` RPC --
-- which has ALWAYS correctly inserted auth.identities for every in-app new
-- hire. PATCH_142 (VFL5467, 6 Dec 2026) is the script that caused this. A
-- system-wide audit on 17 Dec found a SECOND, older victim of the exact same
-- gap: CON24 (Shriram Pawar, provisioned by manual SQL ~28 Sep 2026). His
-- three "fixes" since then (PATCH_67, PATCH_69, PATCH_73 -- all Sep/Oct 2026)
-- only ever corrected his PIN *formula* (CON-style vs VFL-style); none of
-- them actually solved his login, because none touched auth.identities --
-- his last_sign_in_at was confirmed still null immediately before this patch.
-- He may never have successfully logged in before today.

-- 1. Insert the missing auth.identities row for both affected employees.
--    Shape matches a known-working employee's own identity row exactly.
insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), e.auth_user_id,
       jsonb_build_object('sub', e.auth_user_id::text, 'email', u.email),
       'email', e.auth_user_id::text, now(), now(), now()
from employees e
join auth.users u on u.id = e.auth_user_id
where e.emp_code in ('VFL5467', 'CON24')
  and not exists (select 1 from auth.identities i where i.user_id = e.auth_user_id);

-- Verified live after running: system-wide audit (every employee with
-- auth_user_id set but no matching auth.identities row) returned zero rows.
-- Both VFL5467 and CON24 individually confirmed: identity_count = 1,
-- is_active = true, correct PIN hash match (005467 / 200024 respectively).

-- 2. Hardened reset_employee_pin() so this can never again survive a PIN
--    reset undetected: it now self-heals a missing auth.identities row every
--    time HR uses "Reset Forgotten PIN", regardless of how the account was
--    originally provisioned. Full function body (for reference -- this was
--    applied via CREATE OR REPLACE FUNCTION, not re-run from this file, since
--    it also needed `returning email into target_email` added to the
--    existing password-update statement):
--
--   if not exists (select 1 from auth.identities i where i.user_id = target_auth_id) then
--     insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
--     values (gen_random_uuid(), target_auth_id,
--             jsonb_build_object('sub', target_auth_id::text, 'email', target_email),
--             'email', target_auth_id::text, now(), now(), now());
--   end if;
--
-- Verified live after applying: pg_get_functiondef() read back the full
-- function body -- the block above is present verbatim and syntactically
-- valid; proacl confirms original grants (authenticated, service_role)
-- survived the CREATE OR REPLACE unchanged. get_advisors(security) shows no
-- new findings beyond the same pre-existing, expected SECURITY DEFINER WARNs.
--
-- NOT verified from this sandbox: an actual end-to-end login attempt on
-- Khwaja's device (this session's network proxy blocks direct calls to
-- *.supabase.co, so the real GoTrue password-grant call can't be reproduced
-- here). Every server-side blocker that SQL can show is now confirmed
-- resolved; the only remaining confirmation is him actually trying to log in.

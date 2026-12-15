-- PATCH_145_vfl5467_metadata_and_phone_15Dec2026.sql
-- Record-only -- both statements were already applied live via the Supabase
-- MCP tool on 15 Dec 2026 while diagnosing a login report for VFL5467 Khwaja
-- Moizuddin. Idempotent (WHERE guards mean a re-run is a no-op), kept here so
-- neither fix is lost to history the way the first one originally was.
--
-- Context: HR reported VFL5467 unable to log in despite an earlier "registration
-- unblocked" confirmation (9 Dec 2026, PENDING.md). Investigated live and found
-- the account, auth link, RLS grants and reset-pin formula were all correct at
-- the time of investigation -- no server-side corruption. Two real gaps found
-- and closed instead:

-- 1. The 9 Dec 2026 fix for `raw_user_meta_data` being `{}` (missing the
--    `emp_code` key) was applied live via the Supabase MCP tool but never
--    captured as a script -- only a PENDING.md sentence said it happened.
--    Re-applying it here, guarded, so it's traceable and re-runnable.
update auth.users
   set raw_user_meta_data = jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{emp_code}', '"VFL5467"')
 where email = 'vfl5467@forgeos.local'
   and (raw_user_meta_data is null or raw_user_meta_data->>'emp_code' is distinct from 'VFL5467');

-- 2. PATCH_142 (6 Dec 2026) explicitly noted his phone was never given and
--    never guessed. Yash provided the real number this session (15 Dec 2026).
update employees
   set phone = '+919607757767'
 where emp_code = 'VFL5467'
   and phone is null;

-- Verified live after running (same session, before this file was written):
-- raw_user_meta_data = {"emp_code":"VFL5467"}; phone = '+919607757767'.
-- Nothing else on his record touched. is_active, auth_user_id, must_change_pin
-- were all already correct -- confirmed before concluding there was no
-- server-side bug left to fix for the login report itself.

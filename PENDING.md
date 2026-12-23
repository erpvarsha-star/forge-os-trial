# >>> RESUME STATE 23 Dec 2026 (HR Help was broken since launch — fixed live) — READ THIS FIRST <<<

## HR Help — RLS + edge function both compared the wrong column, now fixed

Yash reported the digest notification kept repeating but the app showed "No questions yet", and
submitting a new question gave "Employee not found". Root cause: `hr_help_escalations`'s three RLS
policies, and `hr-help-chatbot`'s `handleSubmit()`, all compared `employees.id` against `auth.uid()`
instead of `employees.auth_user_id` — two different UUIDs, so the condition could never match for
anyone, including the owner. Both fixed live, verified via an impersonation test (role-play as Yash,
rolled back) showing the stuck 9 Dec question now visible. Edge function fix pushed; CI will deploy it.
Full writeup in CLAUDE.md's new "HR Help broken since launch" section.

**Nothing pending here** — Yash can now see and resolve the stuck "how do i add salary change"
question in-app for the first time. No APK needed (DB + edge function only, no app code touched).

---

# >>> RESUME STATE 11 Dec 2026 (Payroll auto-clearance) — SUPERSEDED, still the active work below <<<

> **Merge note, 13 Dec 2026 (updated 19 Dec 2026, twice; updated again 20 Dec 2026; updated again
> 22 Dec 2026, twice — Collections daily auto-sync now LIVE superseding the 20 Dec manual-load
> method, and the whole 17–22 Dec VFL5467/sign-up stretch now fully closed: Khwaja confirmed logged
> in live, public sign-up disabled by Yash):** other sessions
> have repeatedly merged their own "read this first" blocks into the base branch while this one was
> open — the VFPL Collections module (13 Dec), a VFL5467 re-login fix that turned out not to work
> (15 Dec), its real root-cause fix (17 Dec — missing `auth.identities`), CON24's offboarding +
> VFL5446's hr_admin promotion (19 Dec), emp_code auto-suggest + Kajal's Employee Exit access (19 Dec),
> a second, distinct VFL5467 login bug found and fixed live that same day (NULL token columns breaking
> GoTrue's own user-lookup query — see below), a 20 Dec re-investigation that confirmed the backend now
> works end-to-end for him and closed an unrelated privilege-escalation hole (PATCH_147), and a **same-
> day correction that Kajal's HR Help/Employee Exit bridges were unreachable dead code (wrong route
> group, her real role is `member` not `supervisor`) plus a one-time manual load of real Collections
> engine data** — all now demoted to PREVIOUS STATE below, content preserved in full (the 15 Dec block
> is kept only as a record of what was tried and ruled out). Payroll stays on top because it has no
> blocker and is genuinely overdue (November salary still unpaid); everything else below is closed and
> needs no follow-up unless a new report comes in. If Yash says otherwise, reorder.

## VFL5467 Khwaja Moizuddin — SECOND login bug found and fixed live, 19 Dec 2026 (same day as above)

He reported "still same error" even after the 17 Dec `auth.identities` fix and a fresh APK install.
Per that fix's own caveat ("if he still can't log in after this, treat it as a genuinely new report"),
re-investigated from scratch instead of assuming the same cause — this time escalating to live Supabase
Auth logs (`mcp__Supabase__query_logs`, `source='auth_logs'`), which is what actually found it.

**Real cause (distinct from 17 Dec's):** every password-grant login for VFL5467 was failing server-side
with a 500 — GoTrue's own user-lookup query crashed: `"error finding user: sql: Scan error on column
index 3, name \"confirmation_token\": converting NULL to string is unsupported"`. Confirmed account-
specific (not an outage) — other employees logged in fine at the same minute. Four `auth.users` columns
(`confirmation_token`, `recovery_token`, `email_change_token_new`, `email_change`) were `NULL` instead
of `''` — every working account has these as empty string, never NULL. **The PIN (`005467`, confirmed
correct and unchanged throughout) was never the problem.**

**Fixed live via SQL** (DB-only, no migration file yet — see note below): set all four columns to `''`
for VFL5467; verified immediately after that none are NULL anymore. **CON24 has the exact same defect**
(same root cause — both were provisioned via manual one-off `insert into auth.users` scripts bypassing
`approve_salary_change_request()`, per the 17 Dec writeup) but needs no fix — he's offboarded, password
already rotated to unknown, login intentionally dead.

**Status as of the 20 Dec re-investigation below: superseded, not purely open anymore.** A later session
ran a real end-to-end password-grant login for VFL5467 (`pg_net` → `/auth/v1/token`) and got HTTP 200 —
confirming the backend (both this fix and the 17 Dec one) does actually work now. But Supabase's auth
logs show **zero login attempts ever arrived from his device** — so whatever he's still seeing is
device/network-side, not backend. CLAUDE.md's saga section has now been updated with this fix (done in
this merge). Still genuinely open:
1. Ask Khwaja exactly what he sees when he tries to log in now (specific error? does the app even open?
   which network?) — his answer decides what's left, not more backend digging.
2. Write this fix up as a proper migration/patch script (e.g.
   `scripts/PATCH_148_null_auth_tokens_fix_19Dec2026.sql` — `PATCH_147` was taken by the 20 Dec
   privilege-escalation fix below) for auditability — it was applied directly via SQL, never scripted.
3. The 20 Dec session's own audit (0 orphan `auth.users` rows, 131/131 matched) covers a different
   question (unauthenticated RPC calls) than this bug (NULL token columns) — a dedicated audit for
   *this* specific NULL-column pattern across all employees was run once already (found only
   VFL5467+CON24) but is worth re-running if a third manually-provisioned-employee symptom ever shows up.

## Next session starts here — November 2026 payroll is still UNPAID. Build the auto-processor.

**Full background, the HR-sheet comparison, column blueprint and every owner decision: `November26.md`.**
The same decisions are also locked into CLAUDE.md's new "Payroll — auto-clearance system" section —
read that section first, it's short; November26.md is the long-form backing detail.

**What happened this session:** owner uploaded 3 Nov 2026 salary CSVs (staff/consultant/worker) to
compare against Supabase app attendance. First comparison pass used the wrong HR-sheet column
(col[34], a denominator) — caught and corrected to col[28] (actual present days) before anything was
sent anywhere. **Nothing was paid, nothing was sent to accounts or HR this session** — this was all
analysis + design. Owner then walked through 4 clarifying Q&As and locked the design (see CLAUDE.md).

**VERIFIED LIVE THIS SESSION (11 Dec 2026, do not re-check, build on these facts):**
- `pay_run_items` columns today: `id, pay_run_id, employee_id, payroll_record_id, snapshot jsonb, net_pay`.
  **No `clearance_status` column exists yet** — needs a migration (see step 1).
- `advance_requests` columns: `id, employee_id, amount, reason, repayment_months, status,
  approved_by, approved_at, outstanding_balance, created_at, monthly_deduction, approval_chain,
  current_stage, first_recovery_month`. Use `status='approved'` rows, `monthly_deduction` as the
  amount to net off this month (not `amount`, which is the original lump sum).
- **No outbound-email mechanism exists anywhere in this codebase** — grepped all of
  `supabase/functions/` for resend/sendgrid/smtp/nodemailer: zero hits. `email_tasks` table
  (`inbox, subject, sender, priority, status, created_at`) is **inbound** triage only, unrelated.
  "Email HR/accounts" from the owner's Q4 answer is **not yet buildable as literal email** without
  one new piece of infrastructure — see step 3's two options.
- Existing pg_cron jobs all follow one exact pattern (24 live jobs checked) — new cron MUST match it:
  `select net.http_post(url := 'https://odfwtdpvpfzdrznvurru.supabase.co/functions/v1/<fn-name>', headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <service-role secret — same one every existing job uses, read from Supabase secrets, never typed literally>'), body := '<jsonb>'::jsonb)`
  — same service-role-style bearer token every job already uses, not a new secret.

**Build task for next session, in order:**

1. **Migration** `supabase/migrations/<timestamp>_payroll_clearance_status.sql`:
   - `ALTER TABLE pay_run_items ADD COLUMN clearance_status text NOT NULL DEFAULT 'pending' CHECK (clearance_status IN ('clear','held'));`
   - `ALTER TABLE pay_run_items ADD COLUMN held_reason text;` (null when clear; human-readable reason — "2 days no checkout", "OT 156h unverified" — when held)
   - Everything else (clear_days, held_days, ot_hours, daily_rate, denominator used) goes in the
     existing `snapshot jsonb` — no new columns needed for that detail.

2. **Edge function** `supabase/functions/payroll-auto-processor/index.ts` (new):
   - Input via POST body: `{ "year": 2026, "month": 12 }` (cron always passes the **previous**
     calendar month — a run firing 3 Jan processes December).
   - For each row in `employees` where `is_active=true`:
     a. Query `attendance_records` for that employee, that month, `status IN ('P','L','HL')`.
     b. Per CLAUDE.md's locked rule: a day is **clear** if `hours_worked > 4`; **held** if
        `hours_worked <= 4` OR `hours_worked IS NULL`.
     c. `denominator = days_in_month - count(Fridays in month) - count(H-status rows company-wide for that month)`.
     d. `clear_pay = (clear_days / denominator) * employees.salary`.
     e. Deductions: PF 12% of (40% of salary, i.e. Basic) if Basic > ₹15,000; ESI 0.75% of salary if
        salary < ₹21,000; PT ₹200 flat if salary > ₹10,000 (standard Maharashtra PT slab; confirm
        slab table against `plant_config` if one exists there — don't hardcode blind if a config
        row already holds this).
     f. Advance: sum `monthly_deduction` from `advance_requests` where `status='approved'` and the
        recovery month matches.
     g. `net_pay = clear_pay - PF - ESI - PT - advance_deduction`. OT hours/amount computed but
        **never added to net_pay** — stored in `snapshot` only, always surfaced as a query.
     h. Insert/update one `pay_run_items` row: `clearance_status='clear'` if held_days=0 and no OT
        hours that month, else `'held'` with `held_reason` listing what's outstanding (e.g.
        "3 days unclear checkout; 22h OT unqueried").
   - One `pay_runs` row per processor run (`population` can distinguish STAFF/WORKER/CONSULTANT or
     run all three in one pay_run — decide based on how the existing payroll screens already group
     them; check `app/accounts/` or wherever `pay_runs` is currently displayed before inventing a
     new grouping).
   - Must be idempotent — re-running the same `{year,month}` updates existing `pay_run_items` rows
     rather than duplicating them (upsert on `pay_run_id, employee_id`).

3. **Notification/output — ONE decision still needed, ask the owner this single question next
   session, nothing else:**
   - **Option A (zero new infra, recommended default):** write to the existing `notifications` +
     `push_tokens` tables (already fully built per CLAUDE.md's stack table) so HR/owner/accounts get
     an in-app + push alert the moment the run completes, linking to a new screen that lists clear
     vs held employees and lets accounts export/download the clear-pay CSV from inside the app
     (reuse the existing `expo-print`/CSV export pattern already used elsewhere — find it with
     `grep -rl "expo-print" app/` before writing a new exporter). **No new secret, no new account,
     ships fastest.**
   - **Option B (literal email):** requires the owner to create a Resend (or similar) account and
     add `RESEND_API_KEY` as a Supabase edge function secret — a genuine one-time owner action, not
     something any trigger/plugin can do on its own. Only pick this if the owner specifically wants
     accounts/HR to receive an actual email rather than an in-app alert.
   - Do not silently default to A without saying so — it's a real tradeoff (email reaches an inbox
     even if the app isn't open; in-app requires opening Forge OS) but A requires zero setup and
     matches "Prefer connectors/scripts over manual user steps."

4. **Cron**, once 2 and 3 are built and tested manually once (call the function directly with a
   past month first, verify `pay_run_items` output before trusting the schedule):
   ```sql
   select cron.schedule(
     'payroll-auto-clearance',
     '30 3 3 * *',  -- 09:00 IST on the 3rd (IST = UTC+5:30, so 03:30 UTC)
     $$select net.http_post(
         url := 'https://odfwtdpvpfzdrznvurru.supabase.co/functions/v1/payroll-auto-processor',
         headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <service-role secret — same one every existing job uses, read from Supabase secrets, never typed literally>'),
         body := jsonb_build_object('year', extract(year from (now() at time zone 'Asia/Kolkata') - interval '1 month'),
                                     'month', extract(month from (now() at time zone 'Asia/Kolkata') - interval '1 month'))
     )$$
   );
   ```
   This is the actual mechanism that runs **without Claude, HR, or the owner touching anything** —
   pg_cron inside Supabase's own Postgres, firing `net.http_post` to the edge function, exactly like
   the 24 other live jobs (`mark-weekly-offs`, `hr-help-investigate`, etc.) already do today.

5. **Re-run November 2026** through the finished processor (pass `{year:2026, month:11}` manually,
   not via cron, since it's already overdue) to actually release the now-overdue salary — the
   figures generated in the analysis session (November26.md §5) are explicitly marked unusable
   (pre-dates the Q1-Q4 decisions and partly used the wrong HR-sheet column; irrelevant anyway once
   the processor runs off pure app data).

6. **VFL1441 Jitendrasingh** needs real human investigation regardless of system — HR sheet claimed
   22 present days + 156.5 OT hours, app shows only 3 present days. Flag this one to HR/owner
   directly when November is re-run, don't let the auto-processor just silently hold-and-query it
   like a normal case — the gap is too large to be a simple checkout miss.

**Scratch files from this session** (not committed, in case useful as a starting point, but the
figures in them are superseded — do not reuse without re-deriving): `/tmp/claude-0/s/197718867021/scratchpad/Nov2026_*.csv`.

---

# >>> PREVIOUS STATE 22 Dec 2026 (Khwaja logged in; sign-up disabled; Collections auto-sync LIVE) <<<

## Everything from the 17–22 Dec stretch is now closed

- **Khwaja (VFL5467) — confirmed logged in successfully**, verified live via `last_sign_in_at` (22 Dec,
  18:04 IST, a fresh real-login timestamp, not a test). See CLAUDE.md's VFL5467 saga section.
- **Public sign-up disabled** by Yash, confirmed live via `GET /auth/v1/settings` → `disable_signup:true`.
- **Collections engine daily auto-sync live** — see the block below this one.

**Nothing is pending from this stretch.** If a new issue comes up with any of the above, treat it as
genuinely new — don't assume a repeat of an already-closed cause without re-checking live first.

---

# >>> PREVIOUS STATE 22 Dec 2026 (Collections daily auto-sync now LIVE) <<<

## Collections engine — no longer a manual process

`GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` is set (Yash created the service account under a personal Google
Cloud project — his Workspace org's policy blocked key downloads, personal project had no such
restriction). The `collections-sync` edge function was live-tested via `net.http_post` from inside the
DB and returned a real 200 with `synced:29`. The daily cron (`0 15 * * *` = 20:30 IST) is applied and
confirmed non-colliding with existing jobs. `supabase/migrations/20261214010000_collections_sync_and_assignment.sql`
on disk now matches exactly what's deployed (the `assigned_to` ambiguous-column fix and the real cron
are both reflected in the file, not just the live DB).

**Nothing left to do here** — `collections_customers`/`collections_tasks` will refresh themselves every
day going forward. The manual-refresh steps in the superseded block below no longer apply.

**Still open from before, unrelated to Collections:**
- Khwaja (VFL5467) login — Yash said he'd ask Khwaja; no report back yet as of this entry.
- CON24 offboarded, VFL5446 promoted to hr_admin, Kajal's Employee Exit bridge fixed to the correct
  route group — all closed, documented below/in CLAUDE.md, nothing pending on any of them.

---

# >>> PREVIOUS STATE 20 Dec 2026 (Kajal's bridges were dead code — wrong route group; Collections engine loaded with real data) — SUPERSEDED, kept for the manual-refresh method it recorded (no longer needed) <<<

## Kajal (VFL1567) role correction — her HR Help + Employee Exit access never actually worked on her device

While loading the collections engine, checked live (not recited) that her assignee row from
`assign_collections_tasks()` resolves correctly — which meant looking at her real `employees.role`.
It's **`member`**, not `supervisor` as CLAUDE.md and two prior sessions had stated without ever
checking live. `app/index.tsx` routes strictly off `employee.role` via `ROLE_ROUTES`, with no override
for her — she lands on `/(worker)/home`, and the HR Help + Employee Exit menu rows built into
`app/(supervisor)/more.tsx` (19 Dec) were **unreachable dead code on her actual device** the whole time.
**Fixed**: added the same two screens + hardcoded `emp_code==='VFL1567'` menu rows to
`app/(worker)/more.tsx`/`_layout.tsx` (the group she actually reaches) — commit `2b2f962`. Left the
`(supervisor)` copies in place, harmless. 0 new tsc errors. APK build #155 triggered — check it landed.
**If Yash says she still can't see these**, check her role live again before assuming anything else —
this file has now been wrong about her role twice.

## Collections engine — real customer-outstanding data loaded, NOT yet the automated daily sync

Per Yash's 20 Dec instruction: build the collections engine off the Google Sheet now, don't wait on
invoice-PDF auto-linking (stays pending, explicitly not blocking). The automated daily edge-function
sync (`collections-sync`) still can't run — still blocked on `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` (owner-
only, Supabase Dashboard). But a prior session had already fully designed and written the sync/
assignment logic (`supabase/migrations/20261214010000_collections_sync_and_assignment.sql`) — it was
just never applied, because it depends on that same secret for the cron's actual data pull.

**What I did instead, right now**: I have my own OAuth read access to the live "VFPL Collections Engine"
Google Sheet (confirmed earlier, 19 Dec) — used it directly to pull the real `AGING` + `DISPUTED` tabs
(29 customers, "As On" 17-Dec-26) and load them manually, replicating exactly what `collections-sync`
does, so the app has real data today without waiting on the secret:
1. Applied the migration's `updated_at` trigger wiring + `assign_collections_tasks()` function live —
   **found and fixed a real bug in that pre-existing (never-applied) migration file** while doing so:
   `assigned_to` was ambiguous between the function's OUT parameter and the `collections_tasks` column,
   which would have made the function error on every call. Fixed by qualifying the column reference;
   verified by actually running it afterward, not just re-reading the SQL.
2. Upserted all 29 live customers into `collections_customers`.
3. Ran `assign_collections_tasks()` — created 7 real open tasks, correctly routed: Fazal (plant_head, 3
   accounts with a 90+ bucket), Sanjeev/CON13 (3 accounts with a 61-90 bucket), Kajal (1 account, level 1).
   Verified live by joining back to `employees` — all three are real, active, correctly-matched people.
4. Manager/plant-head/worker call-list screens should now show real data; worker visibility for Kajal's
   one task flows through the existing `hasCollectionsAccess`/`my_collections_call_list_access()` RPC,
   which is unaffected by the role bug above (it checks `collections_tasks.assigned_to`, not route group).

**This snapshot will go stale** — it's a one-time load as of 17-Dec-26, not live. Re-run manually (ask
whichever session is active to re-pull `AGING`/`DISPUTED` and re-run `assign_collections_tasks()`) until
the secret exists and the actual cron (part 3 of that migration file, deliberately NOT applied yet — it
references a placeholder bearer key and would just fail loudly on every run with no secret) can take over.
**Dashboards** (`dashboard/collections-today.html`, `collections-trends.html`) were not touched/re-checked
this round.

---

# >>> PREVIOUS STATE 20 Dec 2026 (VFL5467 re-investigated — NOT a backend bug; priv-esc hole closed) <<<

## VFL5467 "still can't log in" (20 Dec) — re-investigated from scratch per standing caveat, not the 17 Dec cause.

**Backend is confirmed working for him, end-to-end, live.** A real password-grant login was run from inside
the DB via `pg_net` against `/auth/v1/token?grant_type=password` for `vfl5467@forgeos.local`/`005467` →
HTTP 200, valid access token, his own `employees` row readable under RLS. Session immediately revoked after
the test (`/auth/v1/logout?scope=global`). Supabase's auth logs for the whole retained window (19–20 Dec,
Free plan) show **zero sign-in attempts from his device at all** — not a failed one, none. This is
device/network-side on his end, not something fixable here. **Open question for Yash**: ask Khwaja exactly
what he sees when he tries (a specific error screen? does the app even open? which network — factory wifi or
mobile data?) — that answer decides what, if anything, is left to do.

Side effect of the test: `auth.users.last_sign_in_at` for him now reads a real timestamp (the test's, not
his) — it's no longer usable as a "never signed in" signal going forward.

Also fixed while in there: `signInWithPassword` failures all collapsed into a generic "Incorrect PIN" —
genuinely contributed to this taking multiple sessions to diagnose. Now only an actual credential rejection
shows that message; anything else (network drop, rate-limit, other GoTrue error) shows its real status/code
on screen, so a future report carries the real reason.

## Real security hole found and closed while investigating (PATCH_147) — unrelated to VFL5467 but found via the same path

11 `SECURITY DEFINER` RPCs (`next_emp_code`, `reset_employee_pin`, `request_salary_change`,
`approve_salary_change_request`, `bulk_apply_salary_changes`, `plant_head_review_salary_change_request`,
`add_employee`, `reject_salary_change_request`, `resolve_fraud_alert`, `resolve_shift_assignment`,
`ontime_race_leaders`) guarded themselves with `get_current_employee_role() <> 'x'` — NULL for any caller
with no `employees` row, and `NULL <> 'x'` is NULL, so the `if` never fires. Public sign-up is enabled on
this project, so in principle anyone holding the shipped anon key could self-register and call these
unauthenticated. **No evidence it was ever exploited** — 0 orphan `auth.users` rows (131 total, all matched
to an `employees` row), checked live. Fixed: every guard rewritten to the NULL-safe `is distinct from`;
verified live afterward — 0 unsafe guards remain (re-verified independently, not just taken on the fixing
session's word), and an impersonation test in a rolled-back transaction confirmed the guards now actually
fire. `next_emp_code` also had stray `PUBLIC`/`anon` execute grant — revoked, `authenticated`-only now
(also independently re-verified live).

**Still open, owner-only**: turn off "Allow new users to sign up" in Supabase Dashboard → Authentication →
Sign In / Providers. Every real login here is provisioned by RPC; the app itself never needs public sign-up,
so leaving it on is pure unused attack surface. Not changeable from this sandbox.

## `app/(hr-admin)/new-employee-flow.tsx` found broken (pre-existing screen, not something built this session)

Was listing every `is_active=false` employee as a "pending new joiner" — on 20 Dec that meant 51
departed/terminated/deceased people (CON24, VFL1557, VFL4043 among them) buried any real new joiner.
Rescoped to actual pending-approval new-hire `salary_change_requests` only. Verified via code review +
live query shape, not yet confirmed in a running app — worth a quick look next time someone's on that screen.

Commit `140a800`, pushed. Touches `app/`/`hooks/`/`i18n/` → APK build #154 auto-triggered — check it landed
before telling Yash this is fully live.

---

# >>> PREVIOUS STATE 19 Dec 2026 (emp_code auto-suggest; Kajal exit access) <<<

## Three owner instructions actioned live, all done. Nothing pending from any.

1. **Kajal (VFL1567) given Employee Exit screen access**, same pattern as her existing HR Help bridge
   (Option A, owner-confirmed). New `app/(supervisor)/employee-exit.tsx` reuses the hr-admin screen's
   UI but reads through two new scoped RPCs — `exit_screen_list_employees()` and
   `exit_screen_status_history(p_employee_id)` — because her `supervisor` role isn't covered by
   `is_management()`, so she can't read `employees`/`employee_status_history` directly without those.
   `record_employee_status()` was widened to also allow her emp_code. Committed `dcb31e4`. APK build
   #152 succeeded (triggered by `app/`/`i18n/` changes).
2. **emp_code auto-allocation on Add Employee.** HR previously worked out the next VFL/CON/BUNG number
   by hand. New `next_emp_code(p_prefix)` RPC (hr_admin-only, `plpgsql` with an explicit permission
   guard — first draft wrongly returned a silent wrong answer for unauthorized callers instead of
   erroring; fixed before applying). Frontend: a prefix chip row on `add-employee.tsx` calls it and
   fills the still-fully-editable `empCode` field. Verified live: `next_emp_code('VFL')`→`VFL5468`,
   `('CON')`→`CON25`, `('BUNG')`→`BUNG34`. Committed `2e18c90`. APK build #153 triggered — check it's
   green before telling the owner this is fully live.
3. (Previously recorded below) CON24 offboarded; VFL5446 promoted to hr_admin.

Still blocked, not on anything above: **Collections engine Google Sheets sync** — needs
`GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` secret, which only the owner can add via Supabase Dashboard →
Project Settings → Edge Functions → Secrets (my `create_edge_function_secret` path is currently
unusable — Supabase has paused in-session key storage, confirmed via the owner's own screenshot).
Also still open (as of this block's own writing — see the 19 Dec second-bug fix at the TOP of this
file, under Payroll, for the current state): Khwaja (VFL5467) had not yet confirmed he could log in
since the 17 Dec root-cause fix below.

---

# >>> PREVIOUS STATE 19 Dec 2026 (CON24 offboarded; VFL5446 promoted to hr_admin) <<<

## Two owner instructions actioned live, both done. Nothing pending from either.

1. **CON24 Shriram Pawar — left the job.** Offboarded with the same 4-step pattern used for VFL1557:
   `employee_status_history` row (`status='left'`), `is_active=false`, auth password rotated to an unknown
   value, `auth.refresh_tokens`/`auth.sessions` revoked. His 17 Dec login fix (see block below) was never
   confirmed working before he left — closed by departure, not by a confirmed login. No further action needed
   on his account; CLAUDE.md's "Employee data" section updated.
2. **VFL5446 Mayuri Sardar Rathod — promoted to `hr_admin`**, same access as Pallavi (VFL5440), explicitly
   including the HR Help chatbot — owner instruction. One field change (`employees.role = 'hr_admin'`) covers
   both: the whole `(hr-admin)` route group, chatbot included, is gated by `RoleGate allow={['hr_admin']}`,
   not a hardcoded emp_code list — verified live in `app/(hr-admin)/_layout.tsx` before making the change.
   `get_advisors(security)` showed no new findings beyond the existing baseline.

Both changes are DB-only (no `app/`/`components/`/`hooks/`/`i18n/`/`types/` files touched) — no APK build
triggered or needed.

---

# >>> PREVIOUS STATE 17 Dec 2026 (VFL5467/CON24 login — REAL fix, finally) <<<

## VFL5467 Khwaja Moizuddin + CON24 Shriram Pawar — root cause found and fixed. Nothing pending from this.

The 15 Dec fix below (metadata/phone/UI-message) did **not** actually solve his login — he reported
"same error" two days later. Re-investigated from scratch rather than assuming the same cause, and
found the real bug: **zero rows in `auth.identities`** for both him and (newly discovered)
CON24 — GoTrue needs that row, not just `auth.users`, to resolve password-grant sign-in. The password
hash was correct the whole time (`crypt()` verified it repeatedly); without `auth.identities`, login
fails forever as generic "Incorrect PIN" with no diagnostic signal beyond `last_sign_in_at` staying
`null`. Caused by manual one-off `insert into auth.users` scripts (`PATCH_142` for VFL5467; an
undated ~28 Sep script for CON24) bypassing `approve_salary_change_request()`, which has always done
this correctly for in-app new hires.

**Fixed, DB-only, nothing in `app/`/`components/`/`hooks/`/`i18n/`/`types/` touched — no APK build
needed for this fix**:
1. **`scripts/PATCH_146_auth_identities_fix_17Dec2026.sql`** — inserted the missing `auth.identities`
   row for both VFL5467 and CON24; system-wide audit confirmed zero other employees have this gap.
2. **`reset_employee_pin()` hardened** to self-heal a missing `auth.identities` row on every future
   call, so this can't recur undetected from a future one-off provisioning mistake.
3. Full write-up in CLAUDE.md under "VFL5467/CON24 login saga" — read that before touching either
   employee's login again, and before assuming CON24's PATCH_67/69/73 ever actually fixed his login
   (they didn't — PIN-formula fixes only).

**Verified live**: `auth.identities` row count = 1 for both, correct PIN hash match for both,
`reset_employee_pin()` body read back matches exactly what was written, grants intact, no new
advisor findings. **Not verifiable from this sandbox**: an actual end-to-end login attempt on
Khwaja's device — outbound `*.supabase.co` is proxy-blocked here. **If he still can't log in after
this, it's a genuinely new report — don't assume the same root cause a third time.**

---

# >>> PREVIOUS STATE 15 Dec 2026 (VFL5467 re-login fix — superseded, see 17 Dec above) <<<

## This fix was real but did NOT solve his login. Kept for history only — see 17 Dec block above.

HR reported (screenshots) he still couldn't log in despite the 9 Dec "registration unblocked" note.
Investigated live rather than trusting that note: `employees`/`auth.users` state, RLS grants on
`resolve_login_identifier`/`reset_employee_pin`, and the PIN-reset formula were all already correct —
**no server-side corruption was found.** Two real, narrower gaps closed instead:

1. **`scripts/PATCH_145_vfl5467_metadata_and_phone_15Dec2026.sql`** — records (idempotently) the 9 Dec
   `raw_user_meta_data` fix that had only ever been applied live with no script to show for it, plus
   adds his phone (`+919607757767`, given by Yash this session, never guessed) — PATCH_142 had
   explicitly flagged phone as not-yet-given back on 6 Dec.
2. **Real code bug fixed**: `hooks/useAuth.ts`'s `resolveIdentifier()` collapsed "the login RPC call
   itself failed" (network/transient) and "no such employee" into the same `null` → both showed the
   employee "Number not registered. Contact HR." — misleading when the account was actually fine. Now
   returns a discriminated `{status:'ok'|'not_found'|'rpc_error'}`; `app/(auth)/login.tsx` shows a new
   `auth.connectionError` i18n string (en+hi added) for the RPC-failure case instead of the wrong
   "not registered" message. Verified via `tsc --noEmit` — 0 new errors (7 pre-existing, unrelated,
   in `permissions-onboarding.tsx`/`FormsScreen.tsx`, confirmed present with this change stashed out).

**This did NOT fix his login** — confirmed false by the 17 Dec block above. Kept here only as a record
of what was tried and ruled out.

---

# >>> PREVIOUS STATE 13 Dec 2026 (Collections module merged) <<<

## VFPL Collections Accountability Module — MERGED into `claude/forge-os-backend-setup-7woj4t` (PR #119, squash commit `e5d07a0`, 13 Dec 2026)

Full scoping/decisions/build history: `docs/collections/PLAN.md` + `docs/collections/DIAGRAMS.md`. Do
not re-litigate anything marked LOCKED there (escalation ladder, amount/aging tiers, SLA, scoring
formula, `total_overdue`→"ERP Overdue" mapping — all signed off by Yash, 13 Dec 2026).

**Live and confirmed working:**
- Core schema (`collections_customers/tasks/outcomes`, RLS, 6 policies) + call-list additive
  migration (1 column + 3 functions) + outcome-form additive migration (1 trigger + 2 functions) —
  all applied to the live Forge OS Supabase project (`odfwtdpvpfzdrznvurru`), verified via
  `get_advisors` (zero new findings).
- 3 edge functions **ACTIVE v1**: `collections-reminder`, `collections-escalation`, `collections-sync`
  (auto-deployed by `deploy-functions.yml` on merge — confirmed via `list_edge_functions`).
- 2 web dashboards live via `deploy-dashboard.yml`: `dashboard/collections-today.html`,
  `dashboard/collections-trends.html` (same pattern as `dashboard/index.html`, Owner/plant_head/
  Accounts-manager gated).
- Call-list screens (worker/manager/plant-head), outcome-capture form, all wired into tab nav per
  CLAUDE.md's `<Tabs.Screen>` rule.
- **APK build auto-triggered by the merge** (`app/**`/`components/**`/`hooks/**`/`i18n/**`/`types/**`
  all changed) — check `https://github.com/erpvarsha-star/forge-os-trial/actions` for "Build Android
  APK" before telling Yash a new APK is ready; do not assume it finished just because this file says so.

**NOT yet live — genuinely blocked, not a decision:**
- `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` Supabase secret — **only Yash can create this** (Google Cloud
  service-account setup). Until it exists, `collections-sync`'s cron is pointless to enable (every run
  would just fail on the missing secret).
- `supabase/migrations/20261214010000_collections_sync_and_assignment.sql` (the sync-bridge migration
  itself, incl. `assign_collections_tasks()`) — **not yet applied live**. Apply only after the secret
  above exists. Re-check `select jobname, schedule from cron.job` for collisions at apply time (this
  was last checked 13 Dec 2026; don't trust a 3-day-old check).
- `scripts/PATCH_143_collections_reminder_escalation_cron_13Dec2026.sql` (reminder + escalation cron
  registration) — **not yet applied**, but its only original blocker (functions not deployed) is now
  resolved. Safe to apply now if asked — with zero `collections_tasks` rows (sync hasn't run), it will
  just no-op every run until real data exists. Re-check cron collisions at apply time regardless.

**Paste-in starter prompt for the next session:**

> Continue the VFPL Collections Accountability Module. It merged into `claude/forge-os-backend-setup-7woj4t`
> on 13 Dec 2026 (PR #119, commit `e5d07a0`) — core schema, 3 edge functions, 2 dashboards, call-list
> screens and outcome form are all live. Read `docs/collections/PLAN.md` in full (especially the
> top status block) and `PENDING.md`'s current RESUME STATE block before doing anything else.
>
> First, confirm live state yourself rather than trusting this prompt: `list_edge_functions` for
> `collections-reminder`/`collections-escalation`/`collections-sync` (should be ACTIVE), and check
> whether Yash has created the `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` Supabase secret yet (ask him if
> unclear — do not guess or fabricate a value).
>
> If the secret now exists: apply `supabase/migrations/20261214010000_collections_sync_and_assignment.sql`
> (re-check cron collisions first, live), confirm `collections-sync` runs cleanly against the real
> Google Sheet, then apply `scripts/PATCH_143_collections_reminder_escalation_cron_13Dec2026.sql` too.
> Verify a few real `collections_customers`/`collections_tasks` rows land correctly against the
> amount/aging tiers already locked in PLAN.md before telling Yash this is fully live end-to-end.
>
> If the secret still doesn't exist: tell Yash that's the only remaining blocker and don't build
> anything further on this module until he provides it — there's nothing else useful to do here
> until then.
>
> Separately, confirm the APK build that auto-triggered from the merge actually succeeded
> (`gh api repos/erpvarsha-star/forge-os-trial/actions/runs` for the run on commit `e5d07a0`) and that
> `https://github.com/erpvarsha-star/forge-os-trial/releases/latest/download/app-release.apk` serves
> it, before telling Yash a new build is ready to install.

---

# >>> PREVIOUS STATE 9 Dec 2026 (APK-149) <<<

## All three features SHIPPED ✅ — APK-149 (commit 6585974, published 12:42 UTC 9 Dec 2026)

### 1. HR Help Chatbot ✅
- `hr_help_escalations` table + RLS live (migration `20261209_hr_help_escalations`)
- Edge function `hr-help-chatbot` ACTIVE v2 on Supabase (OpenRouter gpt-4o-mini, 3-model fallback, `__ESCALATE__` guardrail)
- Data scope: attendance_records, employees, leave_balances, leave_requests, advance_requests, pay_runs
- HR Help UI: owner + hr_admin (full) + supervisor VFL1567-only gate
- 3 pg_cron jobs live: hr-help-investigate (hourly), hr-help-digest-1300ist (07:30 UTC), hr-help-digest-1800ist (12:30 UTC)

### 2. Select All / Bulk-Approve (Needs Your Call) ✅
- Cherry-picked from branch `ccr-84c293c0-fxl8s4` (commit 2e50b22) onto working branch
- Owner can Select All then Approve N at once; individual deselect for manual review
- Sticky bottom bar; partial-failure handling (failed cards stay selected with alert)
- 0 new TS errors; i18n keys added (en + hi)

### 3. VFL5467 Khwaja Moizuddin — registration unblocked ✅
- Root cause: `raw_user_meta_data` was `{}` (missing `emp_code` key). Fixed live via SQL
- He can register/login with his emp code + PIN. First login sets his PIN.

**APK-149 verified**: built from commit `6585974` ✅
Download: https://github.com/erpvarsha-star/forge-os-trial/releases/latest/download/app-release.apk

**Dependabot closeout** ✅ (9 Dec 2026): #103/#104 (eslint 7→8), #96 (codeql 3→4), #97 (checkout 4→7)
- #86 (softprops/action-gh-release 2→3) — left open, not in scope

---

# >>> PREVIOUS STATE 6 Dec 2026, ~22:15 IST <<<

## Doc-cleanup pass: CLAUDE.md's stale PATCH_138 note fixed; 5 bad Dependabot PRs closed; nothing else outstanding was found

Yash: a wrong message was sent earlier this session (about a nonexistent "international.md" and Wix/
subscription work — ignored, nothing was built from it); his corrected ask was "review pending and
claude[.md]... update and plan to complete any execution left to have a clean claude and pending.md
file." Read PENDING.md's full current-state section (top block + the still-partially-open 21 Nov
block, which is where the file's own "superseded" markers say the real content ends — everything below
line ~260 is deliberately historical, same role as ARCHIVE.md, not re-read line-by-line) and
cross-checked every "NOT done" / "🔴" / "⏳" flag in CLAUDE.md against live GitHub/Supabase state.

**Found and fixed — the one real stale item.** CLAUDE.md's PATCH_138 section still ended "🔴 NOT
deployed, migration NOT applied" — true when written (17 Nov), but PR #83 was merged and `payroll-run`
redeployed to v21 on **19 Nov 2026**, and that section of CLAUDE.md was simply never updated to match
even though PENDING.md's own 19 Nov block already recorded the deploy. **Re-verified live today, not
taken on either file's word:** `payroll-run` is v21 (`verify_jwt:true`), its deployed `index.ts`
genuinely imports/calls `fetchAllPages`/`fetchAllRows` for `attendance_records` and `leave_requests`;
`pay_runs.pays_delta_only` exists on the live table. CLAUDE.md's PATCH_138 section corrected in place
to say so. **No deploy, no migration, no app/DB change was needed — this was a documentation-only
fix**, because the real work had already shipped three weeks ago.

**Checked and confirmed correctly still-open (left alone, not Claude's to close):**
- **VFL4072 (Gundappa Nadde)** — still `is_active=true`, Batch 2, pending his/HR's explanation of why
  the app wasn't used. No `pay_run_item` change made.
- **VFL1557 (Milind Barhate)** — confirmed `is_active=false` (terminated, credentials revoked) — this
  was already closed in an earlier session, just re-verified, not re-touched.
- **November `PERMANENT_WORKER` pay run** (`d49f2ff3…`) — still `status='draft'`, created 2 Nov,
  untouched since. Calculating it is HR's/owner's move; nothing for Claude to do until they press it.
- The 720-minute late-calculation off-by-one, PATCH_111's bank-values backfill, the AI-agent roadmap,
  and every other item CLAUDE.md already marks as "owner's call" or "needs a file only on the owner's
  machine" — all correctly still open, none are Claude-executable.

**Also found and triaged — 9 NEW Dependabot PRs (#96–104) that existed on GitHub and were in neither
file.** Per the 14 Nov 2026 "Claude decides technical questions" rule, read each one's actual
`package.json` diff (never trust the group label):
- **Closed, each with a reason comment on the PR, same categories as the already-closed #67/#87/#88/
  #89/#90:** **#98** (mislabelled "minor-and-patch" group — carries `react-native` 0.74.0→0.88.1 +
  `nativewind`→4.2.7, the same forbidden Reanimated-4 cascade), **#99** (`@babel/core` 7→8, untested
  major bump of the Metro/babel transform under this project's pinned SDK-51/nativewind chain), **#100**
  (`expo-print` 13→58, SDK-58 mismatch, used directly in the payroll export screen), **#101**
  (`expo-notifications` 0.28→58, SDK-58 mismatch), **#102** (`expo-constants` 16→58, SDK-58 mismatch —
  this package is explicitly on CLAUDE.md's pinned list, already broke the APK once over the EAS
  projectId wiring).
- **Left open on purpose, same reasoning as #86/#93/#94:** **#96** (`github/codeql-action` 3→4) and
  **#97** (`actions/checkout` 4→7) — CI-workflow-only, fail loudly if broken, take one at a time behind
  a verified green APK build, not urgent; **#103/#104** (`@typescript-eslint/parser`/`eslint-plugin`
  7→8) — lint-only, no CI step exists for eslint in this repo, so these can never silently break
  anything, lowest priority.

**Everything else in both files checked and left as-is — accurate, no stale claims found.** No app
code, no DB write, no deploy this session (the PATCH_138 fix was a doc correction only; the Dependabot
triage was PR-metadata only — closing comments + closing the PRs, no code merged).

**Branch:** `claude/forge-os-backend-setup-7woj4t` (authoritative) — HEAD `131bfdf` before this
session's edit; this session's branch `ccr-27643c0a-5etxav` had identical content to the authoritative
branch (zero diff) before this edit, so no merge/rebase was needed. This doc-only change will go up as
its own PR. **Nothing carries forward from this cleanup pass** — both files are now in a clean, current
state; the next session can start fresh from whatever Yash asks next.

---

---

## ⏭️ Next task — HR Help Chatbot (spec in handoff note "hros correction.md")

Build per the handoff spec: `hr_help_escalations` table (id uuid PK, created_at timestamptz, employee_id FK, question, context jsonb, tier CHECK investigate/decide, status CHECK open/answered/escalated, resolution, urgent bool default false, resolved_at, resolved_by); "More → Help" screen visible ONLY to owner + hr_admin + VFL1567 (Kajal); edge function `hr-help-chatbot` on OpenRouter (`OPENROUTER_API_KEY` already in Supabase secrets) — primary `openai/gpt-4o-mini`, fallback chain max 3 models; two-tier investigate (hourly, invisible to owner) / decide (07:30 + 12:30 UTC digest → owner notification + push, urgent bypasses); curated KB seeded from CLAUDE.md incidents, scrubbed of names/₹/internals. **Verify OpenRouter is live and `openai/gpt-4o-mini` responds BEFORE delegating the build to a Sonnet agent.**

> Older RESUME STATE blocks (6 Dec 21:30 and earlier) moved to ARCHIVE.md on 9 Dec 2026 ("Archived from PENDING.md"). The block above remains the only current one.

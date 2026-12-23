# Forge OS — Claude Code Project Context · last updated 17 Dec 2026 · 199 lines

**Company**: Varsha Forgings Pvt Ltd (VFPL), Aurangabad · **App**: Forge OS — bilingual (EN/HI) React Native attendance + HR (Expo SDK 51 + Supabase). **Branch**: `claude/forge-os-backend-setup-7woj4t` (authoritative — still confirm yourself with `git log/status/branch -a` at session start).

---

## 🔒 Three-file contract
| File | Holds | Authority |
|---|---|---|
| **CLAUDE.md** (this file) | Active locked rules, architecture, schema, guardrails, standing owner decisions | **Binding.** |
| **PENDING.md** | RESUME STATE block, active work, open owner decisions | **Binding for what's next.** Top block only. |
| **ARCHIVE.md** | Closed / superseded history — the "why" record | **Never binding. Never a to-do.** |

**Archiving discipline (safety-critical):** before moving any section to ARCHIVE — (1) grep it for `- [ ]`/“still open”/“not yet”/“not done”/`⏳` and lift every hit to PENDING.md; (2) grep “never/must/do not/always/keep in sync” and promote every **live constraint** here; (3) prove conservation — every substantive line must exist in the destination; (4) leave a pointer. Keep the *reason* attached to the rule.

---

## 🚀 Session-start protocol
1. Read PENDING.md's **top RESUME STATE block** first — the only current one.
2. Confirm the branch yourself (`git log --oneline -3`, `git status`, `git branch -a`) — the Branch line above has been stale before.
3. **Verify live, never recite** — query before stating headcount / who's active / pending approvals / config / cron health / deployed function version.
4. Say what you're picking up and **get agreement before touching live state** (`pay_runs`, `attendance_records`, `advance_requests`, RLS, anything HR/Kajal may have open).
5. Don't read ARCHIVE.md unless a trigger fires — grep it for "why", never read whole.

(Full paste-in starter prompt text lives in ARCHIVE.md.)

---

## Working rules (🔒)
- **Delegate all code/research/deploy to Sonnet agents** (`model:"sonnet"`). Claude plans, briefs, verifies (diff / tsc / live SQL), and does git + doc bookkeeping. Never hand-edit code in-session.
- **End every job with a full brief**: what was asked · steps run (incl. agents) · what Claude verified vs an agent claimed · live/merged/draft/untested · numbered open questions.
- **Record a decision the moment Yash gives it**, in this file, before doing anything else with it.
- **IST everywhere (UTC+5:30):** `lib/istDate.ts` (frontend) / `supabase/functions/_shared/istDate.ts` (edge) / `AT TIME ZONE 'Asia/Kolkata'` (SQL). Never `new Date()` / local getters for calendar logic. Quote all times to Yash in IST, labelled "IST".
- **Commit + push after every completed step.**
- Prefer connectors/scripts over manual user steps.

---

## Stack
| Layer | Tech |
|---|---|
| App | React Native + Expo Router (SDK 51, file-based routing) |
| Styling | NativeWind v4 |
| i18n | i18next — `i18n/en.json`, `i18n/hi.json` |
| Backend | Supabase (ref `odfwtdpvpfzdrznvurru`), PostgreSQL, RLS enforced |
| Auth | Supabase Auth — employee code/mobile + 6-digit PIN (synthetic `<empcode>@forgeos.local`, password = PIN) |
| Edge | Deno (`supabase/functions/`) |
| Notifications / PDF | Expo Push + `notifications` table / expo-print |

---

## Supabase project
- URL `https://odfwtdpvpfzdrznvurru.supabase.co` · ref `odfwtdpvpfzdrznvurru` · Expo `@erp.varsha/forge-os`.
- **Staying on Free (Yash, 27 Sep 2026)** — closed decision; do not re-raise Pro unless usage approaches limits.
- `SUPABASE_ACCESS_TOKEN` GitHub secret valid to **25 Sep 2027** — when it expires, edge-function deploys fail silently; rotate the same way.
- Secrets only in env/GitHub secrets, never in chat; `.env` gitignored.

---

## AUTHORITATIVE SCHEMA
**`scripts/FINAL_SCHEMA_02Aug2026.sql` is the deployed schema.** Use `types/index.ts` — **never** `types/database.ts` (old schema).
Key columns: `employees`(emp_code, name, department TEXT, supervisor_id, manager_id, plant_head_id, category, salary, designation, date_of_joining) · `attendance_records`(date — not shift_date; status CHECK('P','A','L','WO','H','HL'); checkpoint2/3_confirmed_by) · `notifications`(user_id, read, related_entity_type/id TEXT) · `push_tokens`(user_id, token, platform) · `leave_balances`(earned/casual/sick_leave) · `mrm_reviews`(department TEXT, month TEXT) · `monthly_scores`(on_time_score, task_completion_score, eotm_badge, five_s_score).
Tables that **DO exist**: employees, departments, plant_config, attendance_records, shifts, employee_shifts, leave_balances, leave_requests, advance_requests, payroll_records, monthly_scores, maintenance_observations, "5s_challenges", "5s_submissions", casual_workers, data_collection_submissions, mrm_reviews, fraud_alerts, fraud_flags, vehicle_log, eod_confirmations, email_tasks, notifications, push_tokens, form_links, form_submissions, production_records, assigned_tasks, assigned_task_events.
Tables that **do NOT exist** (old-code references): `tasks` (orphan — use `assigned_tasks`), hourly_production, shift_reports, salary_advances, five_s_challenges, five_s_challenge_completions.

---

## Roles (7)
`owner` > `plant_head` > `hr_admin` + `manager` > `supervisor` > `security_guard` + `member`
**VFL1001** Yash Munot (owner) · **VFL1386** Fazal Ilahi Khan (plant_head) · **VFL5440** Pallavi Khade (hr_admin)

---

---

# 🔒 Standing decisions & invariants (locked — consolidated 8 Dec 2026)

> **Token-reduction split, 8 Dec 2026.** The dated owner-decision / PATCH / session-log sections
> that previously followed the schema are now in ARCHIVE.md **verbatim** (nothing dropped). Every
> binding rule and invariant from them is consolidated below. For the full "why" of any rule, grep
> ARCHIVE.md for the section title.

## Work week & weekly off
- Week = **Saturday–Thursday; Friday is the weekly off** unless urgent production.
- A weekly off is **not an absence** — excluded from attendance denominators, never scored absent.
- A worked weekly-off day = a **normal present day**.
- Friday off for everyone **except Kajal (VFL1567)**, whose weekly off is Sunday (`weekly_off_day=0`).
- `mark_weekly_offs()` cron (00:01 IST) pre-writes `WO` rows; a real check-in overwrites it to P/L. (PATCH_86)

## Check-in reliability (14 Oct 2026)
- QR / check-in time from the **server clock** (`server_now()` RPC), never the phone clock.
- Geofence tolerance = point radius + `min(reported accuracy, 25 m)` — capped, never unbounded.
- A **mock-location flag still hard-blocks** (policy). An unreachable `fraud-detector` **fails open** (see invariants).
- `attendance_records.check_in_accuracy_m` stores reported accuracy so future complaints are checkable from data.

## Shift rules
- **Unassigned check-in → infer the closest shift** (`findClosestShift()`): each shift owns the window
  `[own start − 15 min, next DISTINCT start − 15 min)`. It inserts/updates an `employee_shifts` row so the
  shift persists for that date.
- **Check-in time overrides HR's allocation** if the punch doesn't fit the assigned shift (fits = 60 min before
  start → its grace period). Temporary ("while HR gets used to planning Thursday").
- **Shift 3 (00:00–07:00) belongs to the PREVIOUS working day** — a check-in before 06:45 IST files under the
  prior date.
- **Test mode until 1 Oct 2026** — do NOT retro-fix pre-1-Oct attendance.
- **Shift 4 (07:00–19:00) & Shift 5 (19:00–07:00)** = 12 h OT-visibility variants; **visibility only, no rupee OT**.
  No-checkout default = 12 h for these.

## Attendance counting
- **Present = `P`, `L`, `HL`** (`PRESENT_STATUSES` / `isPresentStatus()` — never re-list inline). `L` = Late (present), NOT Leave.
- **Denominator = active headcount − WO/H rows**; absent = expected − present (a no-show has no row at all).

## Working hours (mapping, NOT salary)
- Hours mapping is **visibility/flagging only — never a payroll input**.
- Floor **8.5 h** for every shift; General nominal **9 h**; max sanity bound **14 h**.
- **No checkout = a normal full day** (General 9 h, others 8.5 h); `hours_worked` stays NULL (read-time convention).
- **Half-day = `hours_worked <= 4`** (`HALF_DAY_MAX_HOURS`), NOT lateness. **Absent is never applied after a check-in.**

## Payslip format (26 Oct 2026)
- Follow the owner's Drive templates: Staff `1T7kwVNmOczXk4_-4OstofWOPSWGuEQxg7hKFo-Jci_w`, Worker `1MSmi8qVRL8SI8-svVihasYbLFGNo8Xkzko4VUaIX8SU`.
- Payroll category by **emp_code**: BUNG→PUNE_STAFF, CON→CONSULTANT, worker→PERMANENT_WORKER, else STAFF.
- Employer contributions stay OFF the slip.

## Leave & Advance chains (frozen)
- **New joiners get NO EL/CL/SL until 1 year of service** — anniversary of `employees.created_at`, not calendar
  year. A missing `leave_balances` row for a recent hire is **correct, not a gap**.
- Chains: member/supervisor/security — Leave M→HR→PH, Advance M→HR→Accounts→PH→Owner. HR own: Leave PH only,
  Advance Accounts→PH→Owner. Manager own: Leave HR→PH, Advance HR→Accounts→PH→Owner. Plant head: Owner only.
  Owner: auto-recorded (no gate). Accounts manager (Bharat, VFL5462) skips the Accounts stage.
- Accounts stage = dynamic `role='manager' AND department='Accounts'`, **never a hardcoded emp_code**.

## RLS posture (ACTIVE — FINAL_SCHEMA is the schema, NOT the policy)
- PATCH_12 deliberately tightened 6 policies past FINAL_SCHEMA; diffing live vs FINAL_SCHEMA shows a mismatch —
  **do NOT revert it** (re-opens a privilege-escalation hole).
- **No DELETE policies on any table — intentional** (audit trail). Soft-delete or a SECURITY DEFINER RPC.

## Live code invariants (each was a real bug once — do not undo)
- Auth is **TWO layers**: `app/index.tsx` router **and** `components/RoleGate.tsx` on all 7 role groups. Never remove RoleGate.
- Device identity = persisted per-install **`lib/deviceId.ts`** (never `Constants.deviceId`/`sessionId`).
- `supervisor/casual-workers.tsx` upsert conflict key = **`supervisor_id,date`** (matches the unique constraint).
- `fraud-detector`'s `gps_check` **FAILS OPEN** on a network error; a mock-location *flag* hard-blocks.
- Cutting table's `Shift` column = **SUBMITTER NAME**, not a shift; responsibility is many-to-many (never one-owner-per-department).
- Photos via **`components/PhotoCapture`**, never a hardcoded/placeholder URL.
- **A manual `insert into auth.users` MUST also insert the matching `auth.identities` row** (17 Dec 2026, PATCH_146;
  see "VFL5467/CON24 login saga" below) — GoTrue needs it to resolve password-grant sign-in. Missing it gives a
  password hash that is 100% correct and verifiable (`crypt()` matches) but sign-in fails forever as "Incorrect
  PIN," with `last_sign_in_at` staying null as the only tell. Always provision new-hire login through
  `approve_salary_change_request()` (gets this right already) — never a one-off hand-written `auth.users` insert.
  `reset_employee_pin()` now self-heals a missing `auth.identities` row on every call, as a safety net.
- **Kajal (VFL1567)'s real `employees.role` is `member`, NOT `supervisor`** — this file and two prior
  sessions stated `supervisor` without ever checking live (corrected 20 Dec 2026; do not restate
  `supervisor` for her again without re-querying). She has a one-off HR Help + Employee Exit bridge
  (hardcoded `emp_code==='VFL1567'` menu rows) in **both** `app/(supervisor)/more.tsx` (19 Dec — built on
  the wrong-role assumption, unreachable on her real device) **and** `app/(worker)/more.tsx` (20 Dec fix
  — the group she actually routes to via `ROLE_ROUTES`/`app/index.tsx`; this is the one that works).
  Both screens read through two scoped RPCs — `exit_screen_list_employees()`,
  `exit_screen_status_history(p_employee_id)` — rather than raw `employees`/`employee_status_history`
  reads (she has no `is_management()` coverage either way, `member` or `supervisor`); don't "simplify"
  that back to raw table reads, it will break for her under RLS. `record_employee_status()` is widened
  to also accept her emp_code.
- **`next_emp_code(p_prefix)`** (19 Dec 2026) auto-suggests the next VFL/CON/BUNG employee number on
  Add Employee — hr_admin-only, `plpgsql` with an explicit `raise exception` guard at the top (a first
  draft embedded the role check inside the aggregate's WHERE clause instead, which silently returned a
  wrong-but-plausible code for an unauthorized caller rather than erroring — do not reintroduce that
  pattern). The `empCode` field stays fully editable; this only pre-fills it.
- **Collections engine routing (`assign_collections_tasks()`, live 20 Dec 2026)**: `amount_90_plus > 0`
  → Fazal (dynamic `role='plant_head'`), sticky; else `amount_61_90 > 0` → Sanjeev/CON13 (hardcoded
  emp_code — no "collections officer" role exists), sticky; else `>= ₹10L` → shared pool between
  Kajal/VFL1567 and Bharat/Accounts manager (whichever has fewer open tasks); else `>= ₹5L` → Kajal only.
  Below ₹5L or `is_disputed=true`: no task. Full reasoning in
  `supabase/migrations/20261214010000_collections_sync_and_assignment.sql`'s comments — that file had a
  real bug (an `assigned_to` column/OUT-parameter name collision that would error on every call), fixed
  live 20 Dec 2026 and the on-disk migration file corrected to match 22 Dec 2026.
- **Collections outcome-logging wired in, 22 Dec 2026** — until this, the three call-list screens
  (`app/(worker|manager|plant-head)/collections-call-list.tsx`, all identical) only ever *displayed* the
  list; `CollectionsOutcomeForm`/`close_collections_task()` existed but were never actually reachable from
  any screen — a task could never be closed from the app. Fixed by adding a "Log outcome" button to each
  card in `CollectionsCallListReview.tsx`, opening the existing form, and refreshing the list on close.
  No new backend needed — `close_collections_task()` was already correctly guarded (assignee or
  owner/plant_head only; verified live via its `prosrc`) and `authenticated`-executable.
  **Same-customer-by-two-people-same-day is already structurally impossible** — a partial unique index
  (`idx_collections_tasks_one_open_per_customer`) guarantees one open task per customer; confirmed live
  (0 duplicates) rather than assumed.
- **Collections daily auto-sync is LIVE (22 Dec 2026)** — `GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON` was set by
  Yash (service account under a personal Google Cloud project, since org policy blocked key creation
  under his Workspace org — key creation worked fine on the personal project with no policy change
  needed). Live-tested via `net.http_post` from inside the DB (not just checked the secret's name):
  `{"synced":29,"disputedCrossMatches":0,"tasksCreated":0,"tasksSkipped":0,"assignment":[]}` — 0 new tasks
  because the 7 created 20 Dec are all still open, as expected. `cron.schedule('collections-sync', '0 15
  * * *', ...)` applied (15:00 UTC = 20:30 IST, ~45 min after the Sheet's own 19:45 IST daily rebuild);
  confirmed no collision with any existing cron job first. `collections_customers`/`collections_tasks`
  now refresh themselves daily — no more manual pulls needed.

## App build
- Yash only installs the **latest** APK — `apk-N` must always download/install cleanly.
- Distribution (always newest): `https://github.com/erpvarsha-star/forge-os-trial/releases/latest/download/app-release.apk`
- CI builds **`assembleRelease`** (NOT debug). Pinned deps (nativewind `~4.1.23`, expo-linking `~6.3.0`,
  react-native-screens 3.31.0 + `npm --ignore-scripts`, reanimated `~3.10.0`, SDK 51) — each already broke the APK
  once; never bump without re-reading this section.

## What Claude must NEVER do
- Commit `.env` / a `service_role` key; use `drop schema public cascade`; guess employee phone numbers.
- Use old-schema names (`shift_date`, `full_name`, `employee_code`, `department_id`, `reporting_manager_id`,
  `salary_structure`) — always `types/index.ts`.
- Compute "today"/month/date-boundary from a plain `new Date()` / local getters — use `lib/istDate.ts` (frontend)
  or `supabase/functions/_shared/istDate.ts` (edge).
- Merge a dependency bump of the pinned packages without re-reading "App build".
- Add a DELETE policy or hard-delete rows; revert an RLS policy to match FINAL_SCHEMA.
- Remove `RoleGate` or create a role group without it.
- "Correct" attendance / late_minutes / payroll data for a month already **paid** (Sep & Oct 2026 are closed).
- Mutate a `pay_runs` status or any live workflow row without confirming no one has that screen open mid-action.

## Owner decisions (Nov 2026, all 🔒)
- **Friday working is PER-PERSON** (supervisor picks); build NOTHING around Friday allocation — check-in is the record.
- **ONE issue at a time, ONE question, with time estimates** (APK build ~20–30 min when app code changes).
- **5S generator → OpenRouter free tier** (`OPENROUTER_API_KEY`, owner-set): primary `google/gemma-4-31b-it:free`,
  fallback chain **exactly 3 models** (a 4th returns 400), `reasoning:{effort:'none'}` + `max_tokens:800`.
  **`nightly-scoring` STAYS on Gemini** (`GEMINI_API_KEY`, fail-soft) — do NOT delete that secret.
- **October 2026 late waiver STANDS FOR EVERYONE** — no late deduction; the warnings stage is CLOSED.
- **Claude DECIDES technical questions** (report in one line); only business/money/people/policy go to the owner.
- **Production sync is an ADD-ON** (Goal 2), never a payroll dependency; **no production questions** until
  HRMS + payroll is complete.
- **Record-keeping is SCORED** — the forms data exists as accountability evidence for increment review.
- **VFL1557 Milind Barhate — TERMINATED** (breach of information), access revoked; never describe him as active.
  **Lesson: `is_active=false` alone does NOT revoke** — a departure needs all four steps (status_history row,
  `is_active=false`, password rotate, revoke `refresh_tokens`/`sessions`).
- **VFL4043 Uttam Bhadgal — PASSED AWAY**, deactivated; October run keeps him HELD (102 items, 4 held:
  VFL1001 / VFL1557 / VFL4072 / VFL4043).

## Employee data — key facts (verify live, never recite)
- Named roles: VFL1001 Yash Munot (owner), VFL1386 Fazal Ilahi Khan (plant_head), VFL5440 Pallavi Khade (hr_admin),
  **VFL5446 Mayuri Sardar Rathod (hr_admin, promoted 19 Dec 2026** — owner instruction, "same rights and
  features as Pallavi, including the HR Help chatbot"; `role='hr_admin'` alone covers both, since the whole
  `(hr-admin)` route group — chatbot included — is gated by `RoleGate allow={['hr_admin']}`, not a hardcoded
  emp_code list).
- Never guess phones — leave NULL when not given.
- VFL1527 phone deliberately NULL (shares the company security number with VFL1520).
- VFL5463 = legitimate **rejoin** of VFL5337 (Manoj Wagh) — approve normally, not a duplicate.
- `ctc_annual` is **auto-derived = 12 × monthly total**; never typed by HR.
- VFL5467 Khwaja Moizuddin added 6 Dec 2026 (Quality, Executive); `employees.designation` + `employees.date_of_joining` columns added. Phone `+919607757767` added 15 Dec 2026 (given by Yash, not guessed). **Login root-caused and fixed 17 Dec 2026** — see "VFL5467/CON24 login saga" below; do not re-open as a new bug if it was reported again before 17 Dec.
- **CON24 Shriram Pawar — LEFT THE JOB, offboarded 19 Dec 2026** (owner instruction). `employee_status_history`
  row added (`status='left'`), `is_active=false`, auth password rotated to an unknown value, `auth.identities`
  refresh tokens/sessions revoked — same 4-step pattern as VFL1557. His login bug (missing `auth.identities`)
  was fixed 17 Dec alongside VFL5467, but **he never got to confirm it worked** before leaving — treat his case
  as closed by departure, not by a confirmed-working login. PATCH_67/69/73 (Sep/Oct 2026) only ever corrected
  his PIN *formula*, never his actual login.

## VFL5467/CON24 login saga — root cause, finally (17 Dec 2026)
**Why this took 6 sessions:** every earlier session correctly verified `employees`/`auth.users` state (is_active,
auth_user_id, password hash via `crypt()` — all genuinely fine every time) and concluded there was no server-side
bug, or fixed a real-but-secondary issue (9 Dec metadata, 15 Dec phone + `NOT_FOUND`/`CONNECTION_ERROR` UI
conflation in `hooks/useAuth.ts` / `app/(auth)/login.tsx`) — all true fixes, none of which touched the actual
cause, because it was never in a table any of those checks looked at.
- **Real cause**: zero rows in `auth.identities` for the affected user. GoTrue needs that row (not just
  `auth.users`) to resolve password-grant sign-in. A correct password hash with no `auth.identities` row still
  fails every login attempt, forever, as a generic "Incorrect PIN" — indistinguishable from a wrong PIN from the
  UI or from `auth.users` alone. The only server-side tell is `auth.users.last_sign_in_at` staying `null` no
  matter how many times the PIN is reset.
- **Isolated to**: manual one-off `insert into auth.users` scripts that bypass `approve_salary_change_request()`
  (the in-app new-hire RPC, which has always inserted `auth.identities` correctly). Caused by `PATCH_142`
  (VFL5467, 6 Dec) and an undated manual script for CON24 (~28 Sep).
- **Fixed** (`PATCH_146`, live via Supabase MCP): inserted the missing `auth.identities` row for both VFL5467
  and CON24 (shape matched to a known-working employee's own row); system-wide audit confirmed zero other
  employees have this gap. Hardened `reset_employee_pin()` to self-heal a missing `auth.identities` row on every
  future call, so a future one-off provisioning mistake can't survive a PIN reset undetected.
- **Verified live**: `auth.identities` row count = 1 for both, correct PIN hash match for both, function body
  read back via `pg_get_functiondef()` matches exactly what was written, `proacl` grants intact,
  `get_advisors(security)` shows no new findings. **Not verifiable from this sandbox**: an actual end-to-end
  login on Khwaja's device (outbound `*.supabase.co` calls are proxy-blocked here) — if he still can't log in
  after this, treat it as a genuinely new report, not a repeat, and don't assume the same root cause again.

## VFL5467 — SECOND login bug, found and fixed live, 19 Dec 2026 (night, between the 17 Dec and 20 Dec entries below)
Khwaja reported "still same error" even after the 17 Dec `auth.identities` fix and a fresh APK install.
Per that fix's own caveat, re-investigated from scratch rather than assuming the same cause — escalated
to live Supabase Auth logs (`source='auth_logs'`), which is what found it.
- **Real cause, distinct from 17 Dec's**: every password-grant login for him was failing server-side with
  a 500 — GoTrue's own user-lookup query crashed: `"error finding user: sql: Scan error on column index 3,
  name \"confirmation_token\": converting NULL to string is unsupported"`. Confirmed account-specific (not
  an outage) — other employees logged in fine at the same minute. Four `auth.users` columns
  (`confirmation_token`, `recovery_token`, `email_change_token_new`, `email_change`) were `NULL` instead of
  `''` — every working account has these as empty string, never NULL. The PIN was never the problem.
- **Fixed live via SQL**: set all four columns to `''` for VFL5467; verified immediately after that none
  are NULL anymore. **CON24 has the exact same defect** (same root cause — both provisioned via manual
  one-off `insert into auth.users` scripts) but needs no fix — he's offboarded, login intentionally dead.
- Not yet captured as a numbered `PATCH_*` script as of this writing — the fix was applied directly via
  SQL; if a future session finds other employees with this same NULL-column pattern, check for one first.
- This is very likely why the 20 Dec end-to-end test below succeeded (HTTP 200) — this fix landed first.

## Netlify (owner, 11 Dec 2026, 🔒)
- **Netlify deploy previews are costing the owner's build-minute credits and must be OFF.** Two
  sites are wired to this repo's GitHub App integration — `forge-os-review` and
  `forge-os-dashboard` — and both auto-build a preview on **every push to any open PR**, regardless
  of who pushed. This is Netlify's own GitHub integration firing, not something Claude calls.
- **Claude has no tool that can stop this.** The available Netlify MCP tools
  (`netlify-project-services-reader/updater`) cover project name/env-vars/forms/visitor-access only
  — no "stop builds" or "unlink repository" operation exists in them. **This is a netlify.com
  action only the owner can take**: Site settings → Build & deploy → either "Stop builds" (pauses,
  resumable) or unlink the GitHub repo entirely (permanent) — **on both sites**, since disabling
  only one still leaves the other firing (this is exactly what happened 11 Dec 2026 — owner had
  disabled it once but deploy previews still fired on PR #109).
- Until the owner confirms both sites are stopped on Netlify's side, assume every PR push will
  still trigger two Netlify preview-deploy comments — this is expected noise, not a bug to chase
  from the Claude side, and not something to "fix" by avoiding pushes (that breaks the
  commit+push-every-step rule above).

## VFL5467 — 20 Dec 2026 report re-investigated from scratch, NOT the same cause, backend confirmed working
Khwaja reported "still can't log in" on 20 Dec. Per this file's own caveat above, did **not** assume the
17 Dec fix had failed — re-investigated fully.
- **Backend is fine, proven live**: ran a real password-grant login from inside the DB via `pg_net` against
  `/auth/v1/token?grant_type=password` for `vfl5467@forgeos.local` / `005467` → HTTP 200, valid access
  token, his own `employees` row readable through PostgREST under RLS. Session revoked immediately after
  (`/auth/v1/logout?scope=global`).
- **Supabase's own auth logs for the whole retained window (19–20 Dec, Free plan retention) show zero
  sign-in attempts from his device at all** — not failing, simply never arriving. This is device/network-
  side on his end (app not reaching Supabase, wrong network, phone issue, etc.) — not fixable from this
  backend. Ask him exactly what he sees when he tries; that answer decides the next step, not more backend
  digging.
- Side effect: `auth.users.last_sign_in_at` for him is now a real timestamp **from this test**, not from a
  real login by him — stop treating "last_sign_in_at is null" as a signal for his account going forward.
- Separately, found and fixed a real diagnosability gap: every `signInWithPassword` failure (network drop,
  rate-limit, anything) used to collapse into a generic "Incorrect PIN" — a real contributor to this saga
  taking multiple sessions. Fixed in `hooks/useAuth.ts`/`app/(auth)/login.tsx`: only an actual credential
  rejection shows that message now; anything else shows its real status/code on screen.

## VFL5467 — CONFIRMED WORKING, 22 Dec 2026 — saga closed
Khwaja logged in successfully. Verified live, not just taken on report: `auth.users.last_sign_in_at` =
22 Dec 2026 12:34 UTC (18:04 IST) — a fresh timestamp from a real login on his own device, not from any
test run by a session. This closes the saga that started 6 Dec 2026; nothing further pending on his
account. (Whatever was blocking his device 19–20 Dec resolved on its own or on his end — never diagnosed,
and no longer needs to be, since it's working now.)

## Security hole found and closed, 20 Dec 2026 (PATCH_147) — found via the same investigation, unrelated to VFL5467
11 `SECURITY DEFINER` RPCs guarded themselves with `get_current_employee_role() <> 'x'` — NULL for any
caller with no `employees` row, and an `if` on NULL never fires, so the guard was **silently skipped** for
exactly those callers: `next_emp_code`, `reset_employee_pin`, `request_salary_change`,
`approve_salary_change_request`, `bulk_apply_salary_changes`, `plant_head_review_salary_change_request`,
`add_employee`, `reject_salary_change_request`, `resolve_fraud_alert`, `resolve_shift_assignment`,
`ontime_race_leaders`. Public sign-up is enabled on this project, so in principle anyone holding the
shipped anon key could self-register (no `employees` row) and call these unauthenticated.
**No evidence it was ever exploited**: 0 orphan `auth.users` rows, 131/131 matched to an `employees` row,
checked live. **Fixed**: every guard rewritten to `is distinct from` (NULL-safe); independently
re-verified live afterward (0 unsafe guards remain; impersonation test in a rolled-back transaction
confirms the guards now fire). `next_emp_code` also had a stray `PUBLIC`/`anon` execute grant, contrary to
its own "hr_admin-only" note below — revoked, `authenticated`-only now, also re-verified live.
**Closed 22 Dec 2026** — Yash turned off "Allow new users to sign up" in Supabase Dashboard →
Authentication → Sign In / Providers; confirmed live via `GET /auth/v1/settings` → `disable_signup:true`.
**When writing a new `SECURITY DEFINER` permission guard, never use `<>` against a role that can be
NULL** (any caller with no `employees` row) — always `is distinct from`, or an explicit NULL check first.

## Owner tabs & navigation
- Owner has **no KPI tab** (redundant with `dashboard/index.html`) and **no Forms tab** (no approval above him).
- Any new screen in a role group with a `_layout.tsx` Tabs list **must get an explicit `<Tabs.Screen>` entry**
  (real tab, or `href: null` if it's More-only) — otherwise it silently leaks into the tab bar.

## Payroll — auto-clearance system (owner decisions, 11 Dec 2026, all 🔒) — full detail in November26.md
**Problem that triggered this:** the payroll flow blocked ALL employees' pay if even one had a
discrepancy — as of 11 Dec 2026, November salary was unpaid for everyone. Fixed by moving to
per-employee clearance instead of an all-or-nothing gate.
- **No HR sheet, starting December 2026** — HR's manual sheet was a one-time bootstrap to compare
  against (see November26.md), never a recurring input. **The app (`attendance_records` +
  `employees` + `advance_requests`) is the sole source of truth going forward.** Never build a flow
  that waits for an HR upload again.
- **Clear day** (payable) = check-in + checkout with `hours_worked > 4h`. **Hold** (needs HR to
  clarify, pay later as full or half day) = `hours_worked ≤ 4h` OR no checkout at all
  (`hours_worked IS NULL`). This is a **payroll-specific** rule — it does not change the existing
  "no checkout = normal full day" hours-mapping/visibility convention elsewhere in this file.
- **Pay the clear portion now, hold the disputed portion, never hold the whole person's salary**
  for one or two bad days — the owner's explicit complaint was clean 24-of-26 days being blocked by
  2 bad days.
- **OT is always held**, never auto-paid — raised as a query to HR every time, but never blocks the
  base/clear-days payment from going out.
- **If app shows MORE present days than HR's one-time Nov sheet showed:** pay the lower (HR) figure,
  do not auto top-up, do not hold for arrears. (Moot from December — no HR sheet to compare against.)
- **Workers get the exact same clearance logic as staff** — no separate "trust manual sheet" carve-out.
- **Daily-rate denominator** = `calendar_days_in_month − Fridays_in_month − public_holidays_in_month`,
  computed live from the data every run, never hardcoded and never asked of a human.
- **Fully automatic, 3rd of every month, 09:00 IST, via pg_cron → `net.http_post`** — the exact
  mechanism every other scheduled job in this app already uses (`mark-weekly-offs`,
  `hr-help-investigate`, etc. — 24 live jobs, same pattern). No one presses a button for clear days
  to be calculated. **Verified 11 Dec 2026: no outbound-email capability exists anywhere in this
  codebase** (checked — zero Resend/SendGrid/SMTP calls in `supabase/functions/`); delivering the
  result to HR/accounts/owner is either (a) the existing `notifications`+`push_tokens` tables
  (already built, zero new secrets) or (b) a new Resend account + secret (genuine one-time owner
  action — a trigger can't create that account itself). Pick one before building — see PENDING.md
  step 3. Neither the edge function, the migration, nor the cron job has been written yet as of
  11 Dec 2026 — this is all design, not code.
- **HR sheet column mapping is locked forever** (format never changes) — full blueprint in
  November26.md §2. The one bug this session found and must never repeat: col[34] "Worked Days" is
  a **denominator** (Present+WO+PH), not a day count — **col[28] "Present Days" is the real figure**,
  whenever a historical HR sheet ever needs re-reading.

## HR Help broken since launch — RLS and edge function both compared the wrong column (23 Dec 2026)
Yash reported: digest notification repeats "1 question needs your decision" every cron run, but the
in-app HR Help screen shows "No questions yet"; typing a new question gives "Employee not found".
Root cause, found and fixed live — **two independent instances of the same mistake**, both comparing
`employees.id` against `auth.uid()` instead of `employees.auth_user_id` against `auth.uid()` (the
project's own standard pattern — see `current_employee_id()`, `select id from employees where
auth_user_id = auth.uid()`):
- All three RLS policies on `hr_help_escalations` (`select`/`insert`/`update`) used
  `e.id = auth.uid()` — can never match for anyone, including the owner, since those are different
  UUIDs. The app's own query always saw zero rows even though the row genuinely existed (confirmed:
  a `tier='decide'`, `status='open'` row from 9 Dec 2026, "how do i add salary change", had been
  silently invisible in-app the whole time while the digest cron kept re-notifying about it, correctly,
  every run since — the digest uses `supabaseAdmin()` service-role, which bypasses RLS entirely).
  Fixed: rewritten to `e.auth_user_id = auth.uid()` (and `employee_id = current_employee_id()` for the
  "see your own" half of the select policy, since `hr_help_escalations.employee_id` stores
  `employees.id`, not an auth id). Verified live via an impersonation test (`set_config
  request.jwt.claims` as Yash, rolled back): both rows now visible.
- `supabase/functions/hr-help-chatbot/index.ts`'s `handleSubmit()` did `.eq('id', user.id)` instead
  of `.eq('auth_user_id', user.id)` — same mistake in code, so every submission from every employee,
  including the owner, failed with "Employee not found" before ever reaching the insert. Fixed;
  `grep`'d the rest of `supabase/functions/` for the same `.eq('id', user.id)` pattern — isolated to
  this one spot.
- **The 9 Dec 2026 stuck question is now visible to Yash in-app for the first time** — he can finally
  actually resolve it there; nothing further to fix on it.
- **Lesson, same family as PATCH_147's NULL-unsafe-guard rule**: a permission check comparing a
  caller's identity against `employees.id` instead of `employees.auth_user_id` silently matches
  nobody, which looks like "no data" or "access denied" rather than an obvious error — always use
  `current_employee_id()` or `auth_user_id = auth.uid()`, never `employees.id = auth.uid()`.

## HR Help knowledge-base gap — "how do I add a new employee" — fixed 23 Dec 2026
Follow-up to the RLS/auth_user_id fix above. Once Yash could finally see the stuck question, the
bot's own answer to it was a correct "needs a decision" escalation, not a bug — `FORGE_OS_KB` (the
bot's knowledge base, in `supabase/functions/hr-help-chatbot/index.ts`) simply had no section on the
Add Employee process, even though it's fully documented elsewhere in this file and in ARCHIVE.md.
Added an "ADDING A NEW EMPLOYEE" section + a matching Q&A entry to `FORGE_OS_KB`, so the bot can now
answer this itself: Dashboard → Add Employee → prefix chip auto-fills emp_code → fill details +
salary breakup → submit → Plant Head review → Owner approval (only the Owner's approval activates
the employee and creates their login). The stuck 9 Dec 2026 question was manually marked `answered`
with this same text so the digest cron stops re-notifying about it.
**Lesson**: a "needs decision" escalation from this bot can mean either a genuine judgment call, or
simply a documented process that was never added to its own `FORGE_OS_KB` — check the KB before
assuming the bot can't answer something that's actually written up elsewhere in this repo.

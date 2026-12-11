# >>> RESUME STATE 11 Dec 2026 (Payroll auto-clearance) — READ THIS FIRST <<<

## Next session starts here — November 2026 payroll is still UNPAID. Build the auto-processor.

**Full background, the HR-sheet comparison, column blueprint and every owner decision: `November26.md`.**
The same decisions are also locked into CLAUDE.md's new "Payroll — auto-clearance system" section —
read that section first, it's short; November26.md is the long-form backing detail.

**What happened this session:** owner uploaded 3 Nov 2026 salary CSVs (staff/consultant/worker) to
compare against Supabase app attendance. First comparison pass used the wrong HR-sheet column
(col[34], a denominator) — caught and corrected to col[28] (actual present days) before anything was
sent anywhere. **Nothing was paid, nothing was sent to accounts or HR this session** — this was all
analysis + design. Owner then walked through 4 clarifying Q&As and locked the design (see CLAUDE.md).

**Build task for next session, in order:**
1. **Write `payroll-auto-processor` edge function.** Per-employee, independent (one person's issue
   never blocks another's). Logic exactly as CLAUDE.md's "Payroll — auto-clearance system" section
   and November26.md §4 specify: clear day = checkout + `hours_worked > 4h`; hold = `≤4h` or no
   checkout; OT always held/queried, never blocks; denominator computed live from calendar days −
   Fridays − public holidays; deductions (PF/ESI/PT) from salary master; advances from
   `advance_requests`. **No HR sheet input, ever, from December onward.**
2. **Build email sending** — not yet built. Gmail MCP is available this session; decide (or ask
   owner) whether the edge function should call a mailer directly (Resend, per CLAUDE.md's stack
   table) or whether a Claude session sends on its behalf each month. Owner's intent: fully
   automatic, "no one presses anything" — a Claude-session-in-the-loop approach does not meet that
   bar on its own, needs a real scheduled job.
3. **Wire the cron**: 3rd of every month, 09:00 IST (`AT TIME ZONE 'Asia/Kolkata'`, per CLAUDE.md's
   IST rule) → runs processor → emails accounts the clear-days pay CSV + emails HR/owner the query
   list (unclear days + all OT, by employee, with reason).
4. **Re-run November 2026 itself** through the finished processor once built, to actually release the
   now-overdue November salary — the figures generated this session (in November26.md §5) are
   explicitly marked unusable (pre-dates the Q1-Q4 decisions and partly used the wrong column).
5. **VFL1441 Jitendrasingh** needs real human investigation regardless of system — HR sheet claims
   22 present days + 156.5 OT hours, app shows only 3 present days. Flag this one to HR/owner directly,
   don't let the auto-processor just silently hold-and-query it like a normal case.

**Scratch files from this session** (not committed, in case useful as a starting point, but the
figures in them are superseded — do not reuse without re-deriving): `/tmp/claude-0/s/197718867021/scratchpad/Nov2026_*.csv`.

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

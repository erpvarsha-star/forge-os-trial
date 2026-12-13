# VFPL Collections Accountability Module — Scoping & Decisions Log

_Status: scoping complete, build not started. Last updated: 2026-12-14._
_This file exists because the scoping conversation ran long — read this instead of re-deriving context._

---

## 1. Why this exists

VFPL already has a working Google-Sheets-based "Collections Engine" that tracks overdue
receivables and drafts escalation emails. Two separate problems surfaced:

1. **Escalation emails sit as Gmail drafts and never send.**
2. **Even when alerts do go out (Telegram, draft emails), the team does not actually act on
   them.** There is no mechanism that forces or verifies follow-up, so overdue accounts stay
   overdue regardless of how many alerts fire. This is the real problem being solved — not
   "send better emails," but "make sure a human calls the right customer and something records
   that they did."

---

## 2. What's already confirmed working — no action needed here

- The Google Sheet accounts team updates (`OVER DUE OUTSTANDING - DEC 2026`,
  id `13V_iNWi6eEvojb2vZsAYVdL8kzy6oKYSMBTtDbxpX5I`) **is** syncing correctly into the
  "VFPL Collections Engine" sheet (id `1B7eI55FXwdPaSRX9MoZVLB9bx2sWdCBUBZlsLQiF7q0`).
  Verified by matching `AGING` tab figures and `RUN_LOG` timestamps for the 10-Dec-2026
  snapshot exactly against the uploaded file (₹16,51,46,515 vs ₹16,51,46,516 — ₹1 rounding).
- There is **no missing "stale data" email** because none was ever designed — the only
  staleness alert in `CONFIG` is Telegram-based (`STALE_DAYS`), not email. Not a bug.

## 3. What's broken today (root-caused)

- `CONFIG!ESC_AUTO_SEND = NO` — a deliberate dry-run switch, currently off.
- `CONFIG!DRAFT_FROM_ALIAS = erp.varsha@gmail.com` has **never been verified as a Gmail
  "Send mail as" alias**. Even if `ESC_AUTO_SEND` were flipped to `YES`, sending would still be
  blocked on this. Alias verification is a manual step inside Gmail's own Settings UI — no
  available tool can do it.
- Both are independent blockers; both need to be cleared before any auto-send works.
- Requested fix (not yet implemented): three-tier sender routing — level 1 from
  `erp.varsha@gmail.com`, level 2 from "Accounts", level 3/final from
  `ssupsande@varshaforgings.com` (note: CONFIG currently has a misspelling,
  `ssuspande@varshaforgings.com`). **Blocked**: the Apps Script version found in the
  `collectionengings.md` project doc is a stale/different architecture
  (`CURRENT_OVERDUE`/`RAW_BANK_INWARD`/`COLLECTIONS_CONFIG`) than what's actually live
  (`AGING`/`LIVE_POSITION`/`ERP_SNAPSHOTS`). The real live Apps Script source has not been
  obtained yet, so this patch cannot be written safely until it is.

## 4. Decisions locked so far

| # | Question | Decision |
|---|---|---|
| 1 | What's actually broken | All three: routing, ownership, and enforced accountability — build the full stack, not a point fix |
| 2 | Who owns chasing overdue customers | No sales team. Kajal, Sanjay, and an Accounts-department person — but today nothing checks whether they actually do it, and nothing escalates when they don't |
| 3 | What channel will get them to act daily | A simple web dashboard/app — not WhatsApp/Telegram, not a combination |
| 4 | Where does it live | **Not** a bare/generic web app (push notifications on plain web are unreliable). **Not** Lovable. Build inside one of the user's existing apps if one fits |
| 5 | Which existing app | **Forge OS**, and kept isolated from its HR/payroll data and logic (see §7–8) |
| 6 | Assignment integrity | One open task per overdue customer, owned by exactly one person at a time — no two people calling/reminding the same customer |
| 7 | Accountability mechanism | Every task closes with a mandatory outcome/feedback entry; from that, each person gets a monitored, scored record of whether they're doing their job |
| 8 | Reporting | Two dashboards: (a) a live "today's board" showing who has ticked off what, (b) a trend/improvement-graph dashboard tracking whether the system is working over time |

## 5. People & ownership

- **Kajal** — VFL1567 — confirmed existing Forge OS employee (Pune).
- **Accounts-department contact** — Bharat Salve, VFL5462, is the existing
  `role='manager', department='Accounts'` person found wired into Forge OS's current
  reminder flow. User has confirmed all three named people (Kajal, Sanjay, and the
  Accounts/escalation contact the sheet refers to as "ssupsande") **are already Forge OS
  users** — one based in Pune, two in Aurangabad.
- **Still open**: exact employee codes/names for Sanjay and for the Accounts/"ssupsande"
  contact have not been given yet (only "1 in Pune, 2 in Aurangabad" so far — Kajal is the
  Pune one, so the two Aurangabad-based people are Sanjay and the Accounts/escalation
  contact). These need to be confirmed — either the user supplies the exact names/employee
  codes, or Supabase read access to the Forge OS project is given so the roster can be
  queried directly — before task-assignment can be wired to real accounts.

## 6. Requirements (confirmed, to build against)

- No duplicate ownership: a customer in an open collections cycle has exactly one assignee.
- Reminders/notifications per assignee (native push, reusing Forge OS's FCM-direct delivery
  — not Expo's relay, which has known reliability issues).
- Mandatory outcome capture on every task close (call result, promise-to-pay date, dispute
  flag, or similar) — this is the "feedback recorded" requirement.
- Per-person monitoring/scoring derived from that outcome data (e.g. % tasks closed within
  SLA, average days-to-action, ₹ actually recovered vs. ₹ assigned).
- A live operational dashboard showing real-time completion ("ticking") per person, today.
- A separate trend dashboard showing improvement/degradation over time (weekly overdue
  totals, compliance %, collection speed) — the "does this system actually work" view.
- "YJM Power" (a Supabase-backed, manually CEO-assigned task delegation app the user built)
  is **not** being reused — it has no reminder/scoring infrastructure, so there's nothing
  there worth inheriting. Treated as unrelated unless it turns out to share the same Supabase
  project as Forge OS (unconfirmed — flag if so, otherwise no conflict).

## 7. Platform decision: why Forge OS

Three candidate repos were inspected on GitHub:

- `erpvarsha-star/yjm-power` — **empty repository**, nothing pushed. Not usable.
- `erpvarsha-star/yjm-ai-os` — top level contains a single stray file
  (`qwen-code-desktop.exe`), no app code, no README. Not usable.
- `erpvarsha-star/forge-os-trial` ("Forge OS") — mature, actively developed Expo/React
  Native app on Supabase, already running real HR/attendance/payroll operations in
  production, with directly reusable infrastructure (see §8). **This is the only viable
  candidate.**

Caveat stated plainly to the user: Forge OS is live production payroll/HR infrastructure
with its own active build queue (see `PENDING.md`). Building Collections into it means
extending its real database and notification pipeline, not a disposable bolt-on — hence the
explicit requirement to keep it isolated (new tables only, never touching attendance/payroll
tables or logic).

## 8. What gets reused from Forge OS vs. built new

**Reused (proven, production patterns already in this repo):**
- Native FCM-direct push notifications (`lib/notifications.ts`) — bypasses Expo's relay
  reliability problems, which is exactly the "web app notifications don't work" fix.
- The generic task model (`AssignedTask` type, `useAssignedTasks.ts`) — assignee, priority,
  due date, status, completion note. The collections task is a specialized instance of this
  shape.
- The daily reminder/escalation edge-function pattern
  (`supabase/functions/accounts-advance-recovery-reminder/index.ts`) — dynamic recipient
  lookup by role/department (never hardcoded), per-day dedupe via `app_notifications`,
  dispatch through `send-push-notification`. The collections reminder job will follow this
  same shape.
- The "Needs Your Call" review-queue UI pattern (`useNeedsYourCall.ts`,
  `NeedsYourCallReview.tsx`) as the template for the per-person collections call list screen.
- The per-role badge/action-count system (`useActionCountsStore`, `my_action_counts()` RPC)
  to surface "you have N overdue calls" on the home screen each person already opens daily.

**Built new, isolated:**
- `collections_customers`, `collections_tasks`, `collections_outcomes` tables (names
  indicative — final schema TBD), with a single-active-assignee constraint per customer.
- A scoring/SLA-compliance view or function derived from `collections_outcomes`.
- The two dashboards described in §6.
- The escalation ladder: what happens, and who sees it, when a task is not actioned in time
  (not yet designed — see §9).

## 9. Open items / not yet decided

1. Exact Forge OS identities (employee codes) for Sanjay and the Accounts/"ssupsande"
   contact.
2. Escalation ladder definition: if a task isn't actioned within X hours/days, does it
   auto-reassign, notify the owner (Yash), or just turn red on the dashboard?
3. Exact scoring formula (what weighting between speed, completion rate, and ₹ recovered).
4. Whether "Power" shares a Supabase project with Forge OS (only matters if yes).
5. Final schema design and migration plan for the new `collections_*` tables.
6. The separate, independent fix for 3-tier email sender routing in the Google Sheets
   Collections Engine — blocked on obtaining the actual live Apps Script source.

## 10. Explicit guardrails carried over from the parent conversation

- Do **not** flip `CONFIG!ESC_AUTO_SEND` to `YES`, or make any other live/customer-facing or
  persistent-configuration change, without the user's explicit confirmation at that specific
  step.
- No schema change or deploy to the live Forge OS Supabase project happens without the
  user's go-ahead on the final design.

## 11. Next steps

1. Resolve open item #1 (identities) so real `assigned_to` values exist.
2. Get agreement on the escalation ladder (open item #2) and scoring formula (open item #3).
3. Draft the `collections_*` schema and the escalation edge function, present for review
   before applying any migration.
4. Separately: obtain the live Collections Engine Apps Script source to safely patch the
   3-tier sender routing.

See `docs/collections/DIAGRAMS.md` for the visual build plan (DAG, process flow, decision
logic, and system architecture).

# November 2026 Payroll — Comparison, Decisions, Release Plan
*Session: 11 Dec 2026 · Branch `claude/compassionate-knuth-918qbg`*

This file is a point-in-time record for the November 2026 payroll cycle only — the HR-sheet
comparison that happened once, as a bootstrap, and will not repeat. It is **not** a template for
future months: from December onward the system (once built, see PENDING.md) works from Supabase
app data alone, no HR sheet involved. Keep this file for audit/reference; do not re-read it to run
December.

---

## 1. Files received

| File | Rows | Category |
|---|---|---|
| `VFPL_Consultant__Salary_Sheet_v1_-_Master_Data.csv` | 7 active | Consultants (CON codes) |
| `VFPL_Worker_Salary_Sheet_v1_-_Master_Data.csv` | all Non-Active | Worker master (not a payrun) |
| `VFL_Employee__Salary_Sheet_2026_Onwards_-_Nov_2026_1.csv` | 70 rows | Staff/employee Nov payrun |
| `VFPL_Worker_Salary_Sheet_v1_-_Nov_2026.csv` | 17 active | Worker Nov payrun |

## 2. Column blueprint — Employee/Staff sheet (LOCKED — format never changes)

**This mapping is now permanent.** The mistake this session: col[34] was read as "Worked Days" and
compared against app data — but col[34] is just the **denominator** (Present+WO+PH, usually equals the
month's calendar days). The column that actually holds HR's present-day count is **col[28]**.

```
IDENTITY
  [0]  EMP_CODE          [1] NAME            [4] STATUS         [5] DEPARTMENT
  [7]  BANK_NAME         [8] IFSC            [9] ACCOUNT_NO

SALARY MASTER (static, doesn't change month to month)
  [23] FIXED_GROSS_PM    [24] CTC_PM

ATTENDANCE (HR's manual count, this sheet only — not used from Dec onward)
  [27] TOTAL_WORKING_DAYS (calendar days, e.g. 30 for Nov)
  [28] PRESENT_DAYS      ← the real "worked days" — compare THIS to app, never col[34]
  [29] WEEK_OFF          [30] EL   [31] CL   [32] SL   [33] PH
  [34] WORKED_DAYS = Present+WO+PH  (⚠ denominator, NOT a day count to compare)

EARNINGS
  [45] ARREARS           [46] GROSS_EARNINGS (pro-rated gross)
  [63] OT_HOURS          [64] OT_AMOUNT
  [65] DISPATCH_INCENTIVE [66] OTHER_ALLOWANCE

DEDUCTIONS
  [47] EMPLOYEE_PF  [48] EMPLOYEE_ESIC  [49] PT  [54] CANTEEN  [55] SOCIETY
  [56] SALARY_ADVANCE  [57] TDS  [59] OTHER_DEDUCTION_PENALTY  [60] TOTAL_DEDUCTION

FINAL
  [62] PAYABLE_SALARY    ← what accounts actually pays
```

Worker sheet columns (separate file, same locked-format principle):
`[0]`=EMP_CODE · `[1]`=NAME · `[4]`=STATUS · `[7-9]`=bank · `[22]`=Gross(F) monthly base ·
`[31]`=Worked Days · `[42]`=Total Earning (gross+OT) · `[52]`=Salary Advance (₹1,500 flat, standard
for every worker, already netted — not discretionary) · `[57]`=Payable Salary · `[64]`=Total Deduction.

Consultant sheet: `[0]`=EMP_CODE · `[4]`=Status · `[7-9]`=bank · `[12]`=Gross PM (fixed monthly, no
day-based calculation, no app comparison needed, ever).

## 3. App-vs-HR comparison (corrected, using col[28])

Supabase `attendance_records` present-day counts (status IN P/L/HL) for Nov 2026, queried live,
compared against col[28] for all 68 active staff + 17 workers.

**Result: 26 agree (±1 day) · 38 app-shows-more-than-HR · 4 HR-shows-more-than-app · 1 zero-both · 1 not-in-app.**

### Genuinely disputed (HR present days > app present days, >1 day gap)
| Emp Code | Name | HR days | App days | Gap | OT hrs | Note |
|---|---|---|---|---|---|---|
| VFL1441 | Jitendrasingh Nainsingh | 22 | **3** | +19 | 156.5h | Needs real investigation — massive gap, large OT claimed on almost-no app presence |
| VFL5397 | Amol Ambhore | 10 | 7 | +3 | 42h | — |
| VFL1556 | — | 21 | 19 | +2 | 42h | — |
| VFL5439 | Bhanwar Singh | 8 | 6 | +2 | 46h | — |

### App shows MORE than HR (38 employees) — HR was conservative, not an overpayment risk
Examples: VFL1446 (HR 19d/App 27d), VFL1391 (HR 19d/App 25d), VFL1527 (HR 22d/App 27d), VFL5460
(HR 22d/App 27d) and 34 more. **Decision: pay HR's (lower) amount, no top-up, no delay** (see §4 Q2).

### Zero / excluded
- VFL1066 Ramnath — 0 days in both app and HR sheet, not paid, needs attendance explanation.
- VFL1001 Yash (owner) — intentional zero, no action.

## 4. Decisions made this session (owner, 11 Dec 2026 — now also in CLAUDE.md §ERP)

**Q1 — what counts as a "clear" (payable) day:**
- Check-in + checkout, `hours_worked > 4h` → **CLEAR, pay**
- Check-in + checkout, `hours_worked ≤ 4h` → **HOLD**, potential half-day, HR must clarify
- Check-in, no checkout (`hours_worked IS NULL`) → **HOLD**, HR must confirm full day vs absent
- *(This overrides, for payroll purposes only, the display convention "no checkout = normal full
  day" in CLAUDE.md's Working Hours section — that convention still governs app-facing
  hours-mapping/visibility; it does not govern what gets paid.)*

**Q2 — when app shows MORE present days than HR counted:** Pay HR's (lower/conservative) amount.
Do not auto top-up, do not hold for arrears. The extra app-days are simply not actioned.

**Q3 — workers:** Same rule as staff (A) — no separate logic, no "trust HR sheet for workers"
carve-out. App data governs workers exactly as it governs staff.

**Q4 — automation / no human dependency:**
- No HR sheet from December onward — pure Supabase app data.
- Denominator for daily rate = `calendar_days_in_month − Fridays_in_month − public_holidays_in_month`
  (all three counted live from the data — no one types a number in).
- Deductions (PF 12% basic if applicable, ESI 0.75% gross if gross < ₹21K, PT ₹200 flat) computed
  from the salary master, not from any sheet.
- Advances pulled from `advance_requests` (approved rows for the month).
- OT is **always** held and raised as a query — never auto-paid, never blocks the clear-days payment.
- Runs 3rd of every month, 09:00 IST, fully automatic — no HR, no owner, no Claude session needs to
  press anything for clear days to go out.

## 5. November 2026 release numbers (using this session's analysis)

| Category | Count | Pay now | Held |
|---|---|---|---|
| Staff | 68 | ₹13,11,685 (26 agree + 38 app>HR, HR amount) + genuinely-disputed base | ₹3,16,980-ish (disputed 4 + any half-day holds) — **superseded by §4 decisions, re-run before sending** |
| Consultants | 7 | ₹1,47,962 | ₹0 |
| Workers | 17 | ₹5,79,962 | ₹0 (pending re-check under Q3 rule) |

⚠ **The exact figures above were generated before Q1-Q4 were finalized and used the WRONG
column (col[34]) for part of the run.** Do not wire these numbers into any payment file. The
correct figures must be regenerated from col[28] + the locked Q1-Q4 rules before anything is sent
to accounts. See PENDING.md for the build task.

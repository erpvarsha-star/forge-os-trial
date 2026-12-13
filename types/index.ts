export type Role = 'member' | 'supervisor' | 'manager' | 'plant_head' | 'hr_admin' | 'owner' | 'security_guard'

export interface Employee {
  id: string
  emp_code: string
  name: string
  phone: string
  role: Role
  department: string
  category: string
  language_preference: 'en' | 'hi'
  supervisor_id?: string
  manager_id?: string
  plant_head_id?: string
  salary?: number
  is_active: boolean
  /** Set by PATCH_10. True until the employee replaces their derived starting PIN. */
  must_change_pin?: boolean
  /** False for owner and remote-office employees who have no gate QR to scan. */
  requires_qr: boolean
  /** PATCH_71. Used when no employee_shifts row exists for a date, checked
   *  before the generic closest-shift inference — e.g. Kajal's "General
   *  (Pune)" 10am shift, not every General employee's 9am. */
  default_shift_id?: string
  /** PATCH_71. 0=Sunday..6=Saturday. Null means the company default,
   *  Friday, for everyone except the few people this has been set for. */
  weekly_off_day?: number | null
  /** False for home workers (BUNG*) who have no login; excluded from app headcount/reminders. */
  uses_app?: boolean
  /** Set (e.g. 'Pune') for the clerk who enters attendance for that location's home workers. */
  attendance_clerk_location?: string | null
  /** PATCH_135, 12 Nov 2026. 'weekly' (default) or 'daily' — only VFL1560/
   *  VFL1566 are 'daily' as of this patch. Only meaningful for a
   *  shift_allocator_id target (a team member looks this up on themselves
   *  as allocator, not on the people they allocate for). */
  shift_allocation_mode?: 'weekly' | 'daily'
  created_at: string
  updated_at: string
}

export interface AttendanceRecord {
  id: string
  employee_id: string
  date: string
  status: 'P' | 'A' | 'L' | 'WO' | 'H' | 'HL'
  check_in_time?: string
  check_out_time?: string
  check_in_lat?: number
  check_in_lng?: number
  check_out_lat?: number
  check_out_lng?: number
  /** GPS accuracy (m) reported by the phone at check-in / check-out. */
  check_in_accuracy_m?: number
  check_out_accuracy_m?: number
  late_reason?: string
  late_minutes?: number
  hours_worked?: number
  /** PATCH_72. Visibility-only ("just a count for now", Yash 6 Oct 2026) —
   *  never fed into payroll. Set once the day is finalized (manual
   *  checkout or the 24h auto-checkout job) via
   *  lib/workingHours.ts's finalizeShiftAndOvertime(). */
  overtime_hours?: number
  qr_verified: boolean
  check_out_qr_verified?: boolean
  checkpoint2_confirmed_by?: string
  checkpoint2_at?: string
  created_at: string
}

export interface DeviceRegistration {
  id: string
  device_id: string
  employee_id: string
  registered_at: string
}

export interface Shift {
  id: string
  name: string
  start_time: string
  end_time: string
  department?: string
  is_night_shift: boolean
  late_grace_minutes?: number
}

export type ShiftAssignmentSource = 'hr_allocated' | 'system_inferred' | 'system_reclassified' | 'employee_override'
export type ShiftReviewOutcome = 'confirmed_correct' | 'corrected' | 'flagged_for_logic_review'

export interface EmployeeShift {
  id: string
  employee_id: string
  shift_id: string
  date: string
  shift: Shift
  assignment_source?: ShiftAssignmentSource
  review_outcome?: ShiftReviewOutcome | null
  review_note?: string | null
  reviewed_by?: string | null
  reviewed_at?: string | null
}

// Row shape returned by needs_your_call_shifts_for_me() — shift
// assignments the system guessed on (inferred or reclassified) rather
// than HR allocating, awaiting the owner's call. See
// app/(owner)/needs-your-call.tsx.
export interface NeedsYourCallShiftItem {
  item_id: string
  employee_id: string
  emp_code: string
  employee_name: string
  subtype: ShiftAssignmentSource
  description: string
  occurred_date: string
  shift_id: string
}

// Collections Accountability Module — row shape returned by
// collections_call_list_for_me() (supabase/migrations/20261215_collections_call_list.sql).
// current_level: 1=Kajal, 2=Accounts(Bharat), 3=Sanjeev (sticky), 4=Fazal
// (sticky), 5=Yash/owner (escalation visibility only, never a call-list caller).
// See app/(worker|manager|plant-head)/collections-call-list.tsx.
export type CollectionsLevel = 1 | 2 | 3 | 4 | 5

export interface CollectionsCallListItem {
  task_id: string
  customer_id: string
  customer_name: string
  total_overdue: number
  amount_1_30: number
  amount_31_60: number
  amount_61_90: number
  amount_90_plus: number
  is_disputed: boolean
  current_level: CollectionsLevel
  is_sticky: boolean
  sla_deadline: string
  opened_at: string
  last_surfaced_at: string | null
}

export interface LeaveBalance {
  id: string
  employee_id: string
  earned_leave: number
  casual_leave: number
  sick_leave: number
  year: number
}

export interface LeaveRequest {
  id: string
  employee_id: string
  type: 'EL' | 'CL' | 'SL' | 'LWP' | 'OD' | 'COFF'
  start_date: string
  end_date: string
  days: number
  reason: string
  status: 'pending' | 'approved' | 'rejected'
  approved_by?: string
  approved_at?: string
  rejection_reason?: string
  created_at: string
  employee?: Employee
  /** Added by PATCH_53 (staged approval chains). Null on rows inserted before it. */
  approval_chain?: string[]
  current_stage?: number
  /** Added by PATCH_113: APPROVED-DAYS override; null = as requested (days). */
  granted_days?: number | null
  /** Added by PATCH_113: half-day flags + OD fields + COFF extra-work blocks. */
  detail?: import('@/lib/leaveForm').LeaveDetail | null
}

export interface AdvanceRequest {
  id: string
  employee_id: string
  amount: number
  reason: string
  repayment_months: number
  status: 'pending' | 'approved' | 'rejected'
  approved_by?: string
  approved_at?: string
  outstanding_balance: number
  created_at: string
  employee?: Employee
  /** Added by PATCH_53 (staged approval chains). Null on rows inserted before it. */
  approval_chain?: string[]
  current_stage?: number
}

export interface MaintenanceObservation {
  id: string
  employee_id: string
  area: string
  issue_description: string
  photo_url?: string
  status: 'open' | 'in_progress' | 'resolved'
  created_at: string
}

export interface MonthlyScore {
  id: string
  employee_id: string
  month: string
  year: number
  composite_score: number
  attendance_score: number
  on_time_score: number
  task_completion_score: number
  kpi_score: number
  production_score?: number
  brownie_points: number
  eotm_badge?: 'bronze' | 'gold' | null
  created_at: string
}

export interface FiveSSubmission {
  id: string
  employee_id: string
  challenge_id: string
  photo_url: string
  status: 'pending' | 'approved' | 'rejected'
  points_awarded: number
  verified_by?: string
  verified_at?: string
  created_at: string
  employee?: { name: string; emp_code: string }
}

export interface FiveSChallenge {
  id: string
  date: string
  challenge_text_hi: string
  challenge_text_en: string
  department?: string
}

export interface PayrollRecord {
  id: string
  employee_id: string
  month: string
  year: number
  basic: number
  hra: number
  conveyance: number
  special_allowance: number
  overtime: number
  pf: number
  esic: number
  pt: number
  advance_recovery: number
  tds: number
  production_incentive?: number
  net_pay: number
  created_at: string
  status?: 'draft' | 'final'
  // Attendance, added when real HR payroll sheets were imported (PATCH_54/56,
  // 28 Sep 2026) — not populated by run-payroll's original draft rows.
  working_days?: number
  present_days?: number
  week_off?: number
  el?: number
  cl?: number
  sl?: number
  ph?: number
  days_payable?: number
  ot_hours?: number
  // Staff-only allowances (null for Worker/Consultant rows)
  education?: number
  medical?: number
  professional_development?: number
  communication?: number
  uniform?: number
  washing?: number
  // Worker-only allowances (null for Staff/Consultant rows)
  heat_allowance?: number
  vda?: number
  production_allowance?: number
  production_efficiency_deduction?: number
  // Shared deduction/earning line items the real sheets carry
  canteen?: number
  society?: number
  mlwf?: number
  other_deduction?: number
  arrears?: number
  dispatch_incentive?: number
  other_allowance?: number
  leave_encashment?: number
  // Employer-side contributions — informational only, never part of the
  // employee's own deduction total; shown separately if shown at all.
  employer_pf?: number
  employer_esi?: number
  bonus?: number
  gratuity?: number
  // Payslip format extension (pay_run_items snapshot via my_payslips()).
  // Raw per-key money lines — the source of truth for the slip layout;
  // the legacy columns above are kept for payroll_records rows.
  category?: string
  earnings_lines?: Record<string, number>
  deduction_lines?: Record<string, number>
  total_earnings?: number
  total_deductions?: number
  production_allowance_offset?: number
  extras?: PayslipExtras | null
}

/** Result of rpc('my_payslip_extras') — identity, attendance, IDs, leave balances. */
export interface PayslipExtras {
  designation?: string | null
  department?: string | null
  doj?: string | null // YYYY-MM-DD
  emp_code?: string | null
  uan?: string | null
  esi_no?: string | null
  pan_masked?: string | null
  attendance?: {
    working_days?: number | null
    present?: number | null
    weekly_off?: number | null
    el?: number | null
    cl?: number | null
    sl?: number | null
    ph?: number | null
    days_payable?: number | null
    source?: 'import' | 'live' | 'none'
  } | null
  leave_available?: { el?: number | null; cl?: number | null; sl?: number | null } | null
}

export interface PlantConfig {
  id: string
  plant_name: string
  latitude: number
  longitude: number
  geofence_radius_meters: number
  qr_secret_salt: string
}

export interface NotificationPayload {
  type: string
  title: string
  body: string
  data?: Record<string, unknown>
}

export interface Task {
  id: string
  title: string
  description?: string
  assignee_id: string
  assigner_id: string
  department?: string
  due_date?: string
  status: 'pending' | 'in_progress' | 'completed' | 'overdue'
  priority: 'low' | 'medium' | 'high'
  created_at: string
}

export interface CasualWorker {
  id: string
  supervisor_id: string
  date: string
  unskilled_count: number
  skilled_count: number
  operator_count: number
  created_at: string
}

export interface VehicleLogEntry {
  id: string
  vehicle_number: string
  driver_name?: string
  vendor_name?: string
  material?: string
  direction: 'inward' | 'outward'
  logged_by: string
  time_in?: string
  time_out?: string
  purpose?: string
  created_at: string
}

export interface EODConfirmation {
  id: string
  security_guard_id: string
  date: string
  inward_count: number
  outward_count: number
  mismatch_reason?: string
  confirmed_at: string
}

export interface DataCollectionSubmission {
  id: string
  supervisor_id: string
  shift_id: string
  date: string
  production_output: number
  quality_issues: number
  downtime_minutes: number
  operator_totals: number
  supervisor_total: number
  variance_percent: number
  created_at: string
}

export interface MRMReview {
  id: string
  department: string
  month: string
  year: number
  safety_score: number
  quality_score: number
  delivery_score: number
  cost_score: number
  morale_score: number
  submitted_by?: string
  submitted_at?: string
  status: 'pending' | 'submitted' | 'approved'
  created_at: string
}

export interface FraudAlert {
  id: string
  type: 'mock_location' | 'buddy_punching' | 'bulk_confirm'
  employee_id?: string
  description: string
  severity: 'low' | 'medium' | 'high'
  status: 'open' | 'investigating' | 'resolved'
  created_at: string
  occurrence_count: number
  last_occurred_at: string
  resolution?: 'confirmed' | 'false_positive' | 'needs_investigation' | null
  resolution_note?: string | null
  resolved_by?: string | null
  resolved_at?: string | null
}

export interface EmailTask {
  id: string
  inbox: string
  subject: string
  sender: string
  priority: number
  status: 'unread' | 'read' | 'actioned'
  created_at: string
}

export interface PushToken {
  id: string
  user_id: string
  token: string
  platform: 'ios' | 'android'
  updated_at: string
}

// ─── Collections Accountability Module ─────────────────────────────────────
// docs/collections/PLAN.md / DIAGRAMS.md. New, isolated tables — never joined
// to attendance/payroll. This agent built the outcome-capture form + scoring
// function only; task-assignment/escalation and both dashboards are separate
// work (see PLAN.md §9 item 3 for the scoring formula's open-item status).

export type CollectionsOutcomeType = 'reached' | 'no_answer' | 'promise_to_pay' | 'dispute' | 'paid' | 'other'

export interface CollectionsCustomer {
  id: string
  customer_name: string
  amount_1_30: number
  amount_31_60: number
  amount_61_90: number
  amount_90_plus: number
  total_overdue: number
  is_disputed: boolean
  last_synced_at: string | null
  created_at: string
  updated_at: string
}

export interface CollectionsTask {
  id: string
  customer_id: string
  assigned_to: string
  status: 'open' | 'closed'
  starting_level: number
  current_level: number
  is_sticky: boolean
  sla_deadline: string
  last_escalated_at: string | null
  opened_at: string
  closed_at: string | null
  created_at: string
  updated_at: string
  /** Filled in client-side when the call-list screen joins in the customer row. */
  customer_name?: string
  total_overdue?: number
}

export interface CollectionsOutcome {
  id: string
  task_id: string
  logged_by: string
  outcome_type: CollectionsOutcomeType
  promise_to_pay_date: string | null
  amount_committed: number | null
  notes: string | null
  created_at: string
  // Reserved for the PLAN.md §12 fast-follow (deferred, not v1) — always null today.
  confirmation_sent_at: string | null
  follow_up_sent_at: string | null
  verification_result: 'paid' | 'not_paid' | null
}

/**
 * One row per `public.collections_person_scorecard()` RPC result (PATCH_144).
 * `composite_score_v1`'s weighting is a DEFAULT PENDING YASH'S SIGN-OFF
 * (PLAN.md §9 item 3) — do not present it as an authoritative score.
 */
export interface CollectionsPersonScorecard {
  employee_id: string
  emp_code: string
  name: string
  tasks_closed: number
  tasks_closed_within_sla: number
  sla_compliance_pct: number | null
  avg_days_to_action: number | null
  recovered_amount: number
  assigned_amount: number
  recovery_pct: number | null
  composite_score_v1: number
}

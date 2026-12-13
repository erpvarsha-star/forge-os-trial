// collections-escalation — 24h SLA-breach escalation for OPEN
// `collections_tasks` rows (Collections Accountability Module,
// docs/collections/PLAN.md §9 open item 2 / DIAGRAMS.md §3). Built
// 13 Dec 2026 (one of 5 parallel build agents — PLAN.md top block).
//
// ============================================================================
// ESCALATION-CHAIN INTERPRETATION — flagged for Yash's sign-off
// ============================================================================
// PLAN.md and the migration's own comments say a breached task "moves to the
// next owner" / "reassigns" but never spell out the exact chain past level 2,
// nor what happens once level 5 (Yash) itself breaches. This function's
// reading, mirrored in docs/collections/PLAN.md under
// "## Agent 2 — escalation chain interpretation":
//
//   current_level 1 (non-sticky, e.g. Kajal)   --breach-->  current_level 2
//     (reassign assigned_to to whoever is role='manager' AND
//      department='Accounts' — dynamic lookup, today resolves to Bharat
//      Salve/VFL5462, never a hardcoded emp_code)
//   current_level 2 (non-sticky, Accounts)     --breach-->  current_level 5
//     (FINAL step for this tier — reassign assigned_to to whoever is
//      role='owner', today Yash/VFL1001 — dynamic lookup. Does NOT loop back
//      through levels 1/2, per the task brief.)
//   current_level 5, once reached (either via the above, or however the
//     assignment agent seeds it) and ALSO any repeat breach after that first
//     2->5 escalation: treated as a notify-only loop identical to the sticky
//     tiers below — there is no level 6, so a further reassignment makes no
//     sense. Only last_escalated_at is updated; assigned_to/current_level
//     are left alone.
//   current_level 3 or 4 (sticky, Sanjeev/Fazal) --breach-->  notify-only.
//     current_level and assigned_to never change; only Yash (role='owner',
//     dynamic) is notified and last_escalated_at is updated. The same 24h
//     check repeats indefinitely, timed off the new last_escalated_at, not
//     the original sla_deadline (see the query below).
//
// This is Claude's best reading of "reassign to next owner," not a decision
// Yash has explicitly made for the level-2-breach and level-5-repeat cases —
// flag this in any report back to him and get a yes/no before relying on it
// for a real customer-facing escalation.
// ============================================================================
//
// BREACH QUERY — one predicate covers both the "reassign" and "notify-loop"
// tiers without needing different code paths to find candidates:
//   status = 'open' AND sla_deadline < now()
//     AND (last_escalated_at IS NULL OR last_escalated_at < now() - 24h)
// For a reassigning tier, sla_deadline is RESET to now()+24h on every
// escalation, so "sla_deadline < now()" alone naturally gates the next check.
// For a sticky/notify-only tier, sla_deadline is NEVER updated (per the task
// brief) — once breached it would always satisfy "sla_deadline < now()"
// forever, so the second clause (last_escalated_at + 24h) is what actually
// rate-limits the repeat notification to once per 24h, exactly as specced.
//
// IST note: this function compares against absolute instants (`sla_deadline`
// / `last_escalated_at` timestamptz columns, "24 hours from now"), not a
// calendar day/month boundary — so plain `new Date()` arithmetic is correct
// here and is NOT the `_shared/istDate.ts` case CLAUDE.md warns about (that
// rule is about reading "today"/"this month" via UTC getters, e.g. Shift 3
// rolling to the previous calendar day; there is no calendar boundary in
// this function at all).
//
// Delivery: same FCM-direct path as collections-reminder — an in-app
// `notifications` row (via `_shared/push.ts`'s `notifyEmployees`, called
// through `send-push-notification`) plus a push, never Expo's relay
// directly. Escalation notifications are per-task and content differs per
// recipient (old owner vs new owner, customer name), so each is its own
// `send-push-notification` call rather than one batched call per run.
//
// verify_jwt FALSE, same dummy-but-present Authorization header pattern as
// every cron'd reminder in this project (see scripts/PATCH_143_*.sql).

import { handleOptions, jsonResponse } from '../_shared/cors.ts';
import { supabaseAdmin } from '../_shared/supabaseAdmin.ts';

const SLA_HOURS = 24;
const SLA_MS = SLA_HOURS * 60 * 60 * 1000;

type Db = ReturnType<typeof supabaseAdmin>;

interface BreachedTask {
  id: string;
  customer_id: string;
  assigned_to: string;
  current_level: number;
  is_sticky: boolean;
  sla_deadline: string;
  last_escalated_at: string | null;
  customer: { customer_name: string; total_overdue: number } | null;
}

async function pushOne(
  employeeCode: string,
  type: string,
  title: string,
  body: string,
  relatedEntityId: string
) {
  try {
    const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeCodes: [employeeCode], type, title, body,
        relatedEntityType: 'collections_tasks', relatedEntityId,
      }),
    });
    return res.ok;
  } catch (e) {
    console.error('collections-escalation push failed', String(e));
    return false;
  }
}

Deno.serve(async (req: Request) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;

  try {
    const db: Db = supabaseAdmin();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const escalationCutoffIso = new Date(nowMs - SLA_MS).toISOString();
    const nextDeadlineIso = new Date(nowMs + SLA_MS).toISOString();

    const { data: breached, error: bErr } = await db
      .from('collections_tasks')
      .select(`
        id, customer_id, assigned_to, current_level, is_sticky, sla_deadline, last_escalated_at,
        customer:collections_customers(customer_name, total_overdue)
      `)
      .eq('status', 'open')
      .lt('sla_deadline', nowIso)
      .or(`last_escalated_at.is.null,last_escalated_at.lt.${escalationCutoffIso}`);

    if (bErr) return jsonResponse({ error: bErr.message }, 500);
    if (!breached || breached.length === 0) return jsonResponse({ skipped: 'no breached tasks' });

    // Dynamic recipients for the two reassignment targets — never a
    // hardcoded emp_code, exact same shape as
    // accounts-advance-recovery-reminder's Accounts-stage lookup.
    const [{ data: accountsManagers, error: amErr }, { data: owners, error: ownErr }] = await Promise.all([
      db.from('employees').select('id, emp_code').eq('is_active', true)
        .eq('role', 'manager').eq('department', 'Accounts').order('emp_code'),
      db.from('employees').select('id, emp_code').eq('is_active', true).eq('role', 'owner').order('emp_code'),
    ]);
    if (amErr) return jsonResponse({ error: amErr.message }, 500);
    if (ownErr) return jsonResponse({ error: ownErr.message }, 500);

    const accountsTarget = (accountsManagers ?? [])[0] as { id: string; emp_code: string } | undefined;
    const ownerTarget = (owners ?? [])[0] as { id: string; emp_code: string } | undefined;

    // Resolve emp_code for every current assignee in this batch (for "notify
    // the old owner" messages and for the notify-only sticky/level-5 case).
    const assigneeIds = [...new Set((breached as BreachedTask[]).map((t) => t.assigned_to))];
    const { data: assigneeRows, error: asErr } = await db
      .from('employees').select('id, emp_code, name').in('id', assigneeIds);
    if (asErr) return jsonResponse({ error: asErr.message }, 500);
    const employeesById = new Map((assigneeRows ?? []).map((e: any) => [e.id as string, e]));

    let reassignedCount = 0;
    let notifyOnlyCount = 0;
    let skippedNoTarget = 0;
    const errors: string[] = [];

    for (const task of breached as BreachedTask[]) {
      const customerName = task.customer?.customer_name ?? 'this customer';
      const overdue = Number(task.customer?.total_overdue ?? 0);
      const oldOwner = employeesById.get(task.assigned_to) as { emp_code: string; name: string } | undefined;

      const sticky = task.is_sticky || task.current_level === 3 || task.current_level === 4;
      const atFinalLevel = task.current_level === 5;

      if (sticky || atFinalLevel) {
        // --- Notify-only loop: never changes current_level/assigned_to. ---
        if (!ownerTarget) { skippedNoTarget++; continue; }

        const { error: uErr } = await db
          .from('collections_tasks')
          .update({ last_escalated_at: nowIso, updated_at: nowIso })
          .eq('id', task.id)
          .eq('status', 'open')
          .lt('sla_deadline', nowIso); // optimistic guard against a concurrent run
        if (uErr) { errors.push(`task ${task.id}: ${uErr.message}`); continue; }

        notifyOnlyCount++;
        await pushOne(
          ownerTarget.emp_code,
          'collections_sla_overdue',
          'Collections task overdue / कलेक्शन टास्क अतिदेय',
          `${customerName} (₹${Math.round(overdue).toLocaleString('en-IN')} overdue) has sat past its ` +
            `24h SLA with ${oldOwner?.name ?? 'its current owner'} — no further reassignment at this level, ` +
            `flagging for your visibility.`,
          task.id
        );
      } else if (task.current_level === 1 || task.current_level === 2) {
        // --- Real reassignment: 1 -> 2 (Accounts), 2 -> 5 (Owner, final). ---
        const newLevel = task.current_level === 1 ? 2 : 5;
        const target = task.current_level === 1 ? accountsTarget : ownerTarget;
        if (!target) { skippedNoTarget++; continue; }

        const { error: uErr } = await db
          .from('collections_tasks')
          .update({
            assigned_to: target.id,
            current_level: newLevel,
            last_escalated_at: nowIso,
            sla_deadline: nextDeadlineIso,
            updated_at: nowIso,
          })
          .eq('id', task.id)
          .eq('status', 'open')
          .lt('sla_deadline', nowIso); // optimistic guard against a concurrent run
        if (uErr) { errors.push(`task ${task.id}: ${uErr.message}`); continue; }

        reassignedCount++;
        const levelLabel = newLevel === 5 ? 'the owner (final step)' : 'Accounts';

        // Skip the "reassigned away" notification in the (unexpected) case
        // the old and new owner are the same person — avoids sending them
        // two contradictory pushes for one reassignment.
        if (oldOwner?.emp_code && oldOwner.emp_code !== target.emp_code) {
          await pushOne(
            oldOwner.emp_code, 'collections_sla_reassigned_away',
            'Collections task reassigned / कलेक्शन टास्क पुनः सौंपा गया',
            `${customerName} missed its 24h SLA and has been reassigned to ${levelLabel}.`,
            task.id
          );
        }
        await pushOne(
          target.emp_code, 'collections_sla_reassigned_to_you',
          'Collections task assigned to you / आपको कलेक्शन टास्क सौंपा गया',
          `${customerName} (₹${Math.round(overdue).toLocaleString('en-IN')} overdue) missed its 24h SLA ` +
            `with ${oldOwner?.name ?? 'its previous owner'} and is now assigned to you.`,
          task.id
        );
      } else {
        // current_level outside 1-5 or an unexpected combination — skip, don't guess.
        errors.push(`task ${task.id}: unhandled current_level=${task.current_level} is_sticky=${task.is_sticky}`);
      }
    }

    return jsonResponse({
      breachedCount: breached.length,
      reassignedCount,
      notifyOnlyCount,
      skippedNoTarget,
      ...(errors.length ? { errors } : {}),
    });
  } catch (e) {
    console.error('collections-escalation failed', e);
    return jsonResponse({ error: String(e) }, 500);
  }
});

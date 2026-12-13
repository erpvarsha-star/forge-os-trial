// collections-reminder — daily nudge to everyone currently holding at least
// one OPEN collections_tasks row, so overdue-customer follow-ups actually
// get looked at every day (Collections Accountability Module,
// docs/collections/PLAN.md §6 "Reminders/notifications per assignee"; see
// docs/collections/DIAGRAMS.md §2 node W "Push notification to owner").
// Built 13 Dec 2026 (one of 5 parallel build agents — PLAN.md top block).
//
// SCOPE — dispatch only, nothing else:
//   - Does NOT decide who gets a task (another agent's assignment logic).
//   - Does NOT touch the per-role badge/action-count (`useActionCountsStore`
//     / `my_action_counts()`-style RPC) — a third agent wires that from the
//     same `collections_tasks` rows this reads. This function only fires the
//     underlying push notification + an in-app row; it never writes a badge
//     count anywhere.
//   - Does NOT build the call-list screen (a fourth agent's job).
//
// Recipients are read straight off `collections_tasks.assigned_to` — never
// a hardcoded emp_code list. Whoever currently holds an open task (Kajal,
// Sanjeev/CON13, Bharat/Accounts, or Yash after an escalation) gets nudged;
// if `collections-escalation` reassigns a task mid-day, the NEW holder is
// who this function sees on its next run, automatically. Same dynamic-
// recipient principle as `accounts-advance-recovery-reminder`
// (role/department queried live, never baked in).
//
// Delivery: writes a deduped `app_notifications` row per assignee per IST
// calendar day (same dedupe shape as every other reminder in this project:
// `type` + `payload->>date` + `employee_code`), then calls
// `send-push-notification` with `skipInApp: true` for the actual push. That
// function routes each registered device by token shape — native FCM
// token -> `_shared/fcm.ts` direct send, legacy Expo token -> Expo's relay
// as a fallback only for devices that never re-registered
// (`lib/notifications.ts`'s documented switch, 13 Aug 2026). This is the
// "FCM-direct, never Expo-relay-only" path PLAN.md §6 / CLAUDE.md calls for
// — this function never POSTs to Expo's API itself.
//
// verify_jwt FALSE, same as every reminder-style function here (see
// scripts/PATCH_*_cron*.sql comments on the pune-attendance-reminder bug:
// the cron's Authorization header only needs to be PRESENT for the gateway
// to forward the request — its value is never checked by this function).

import { handleOptions, jsonResponse } from '../_shared/cors.ts';
import { supabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { istDateStr } from '../_shared/istDate.ts';

const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

Deno.serve(async (req: Request) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;

  try {
    const db = supabaseAdmin();
    const today = istDateStr();

    // Every OPEN task, with its customer's total_overdue for the message.
    const { data: openTasks, error: tErr } = await db
      .from('collections_tasks')
      .select('assigned_to, customer:collections_customers(total_overdue)')
      .eq('status', 'open');
    if (tErr) return jsonResponse({ error: tErr.message }, 500);
    if (!openTasks || openTasks.length === 0) {
      return jsonResponse({ skipped: 'no open collections tasks' });
    }

    // Aggregate per assignee (employees.id) — how many open tasks, how much
    // overdue in total across them.
    const byAssigneeId = new Map<string, { count: number; totalOverdue: number }>();
    for (const t of openTasks as any[]) {
      const key = t.assigned_to as string;
      const overdue = Number(t.customer?.total_overdue ?? 0);
      const cur = byAssigneeId.get(key) ?? { count: 0, totalOverdue: 0 };
      cur.count += 1;
      cur.totalOverdue += overdue;
      byAssigneeId.set(key, cur);
    }

    const assigneeIds = [...byAssigneeId.keys()];
    const { data: assignees, error: eErr } = await db
      .from('employees').select('id, emp_code').in('id', assigneeIds);
    if (eErr) return jsonResponse({ error: eErr.message }, 500);

    const idToCode = new Map((assignees ?? []).map((e: any) => [e.id as string, e.emp_code as string]));
    const recipients = [...new Set([...idToCode.values()].filter(Boolean))];
    if (!recipients.length) return jsonResponse({ skipped: 'no resolvable recipients' });

    const { data: already, error: aErr } = await db.from('app_notifications').select('employee_code')
      .eq('type', 'collections_task_reminder').eq('payload->>date', today).in('employee_code', recipients);
    if (aErr) return jsonResponse({ error: aErr.message }, 500);
    const done = new Set((already ?? []).map((r: any) => r.employee_code));

    const todoCodes = recipients.filter((c) => !done.has(c));
    if (!todoCodes.length) {
      return jsonResponse({ skipped: 'already reminded', date: today, recipientCount: recipients.length });
    }

    const codeToStats = new Map<string, { count: number; totalOverdue: number }>();
    for (const [empId, stats] of byAssigneeId) {
      const code = idToCode.get(empId);
      if (code) codeToStats.set(code, stats);
    }

    const rows = todoCodes.map((employee_code) => {
      const stats = codeToStats.get(employee_code) ?? { count: 0, totalOverdue: 0 };
      const bodyEn = `${stats.count} overdue customer follow-up(s) need your call today ` +
        `(${inr(stats.totalOverdue)} total overdue).`;
      const bodyHi = `${stats.count} ओवरड्यू ग्राहकों को आज आपके कॉल की ज़रूरत है ` +
        `(कुल बकाया ${inr(stats.totalOverdue)})।`;
      return {
        employee_code, type: 'collections_task_reminder',
        title_en: 'Collections follow-up pending', title_hi: 'कलेक्शन फ़ॉलो-अप बाकी है',
        body_en: bodyEn, body_hi: bodyHi,
        payload: { date: today, openTaskCount: stats.count, totalOverdue: stats.totalOverdue },
      };
    });

    const { error: iErr } = await db.from('app_notifications').insert(rows);
    if (iErr) return jsonResponse({ error: iErr.message }, 500);

    // Push body is intentionally generic (per-person counts differ; the
    // personalised figures live in the app_notifications row above) — same
    // "aggregate push / personalised in-app row" split every other reminder
    // here uses (e.g. plant-head-efficiency-reminder).
    let pushed = 0, pushError: string | undefined;
    try {
      const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeCodes: todoCodes, type: 'collections_task_reminder',
          title: 'Collections follow-up pending / कलेक्शन फ़ॉलो-अप बाकी है',
          body: 'You have overdue customer follow-up(s) waiting — open your call list.',
          skipInApp: true,
        }),
      });
      if (res.ok) pushed = todoCodes.length; else pushError = `push http ${res.status}`;
    } catch (e) { pushError = String(e); }

    return jsonResponse({
      date: today, recipientCount: recipients.length, notified: todoCodes.length, pushed,
      ...(pushError ? { pushError } : {}),
    });
  } catch (e) {
    console.error('collections-reminder failed', e);
    return jsonResponse({ error: String(e) }, 500);
  }
});

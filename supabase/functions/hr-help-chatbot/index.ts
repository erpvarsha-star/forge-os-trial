/**
 * hr-help-chatbot
 *
 * Three actions (passed as ?action= query param or body.action):
 *   submit           — called by app (JWT required), classifies + immediately investigates
 *   investigate_batch — called by hourly cron, retries open investigate questions
 *   digest           — called by twice-daily cron, notifies owner of decide-tier questions
 *
 * verify_jwt: false — submit validates JWT manually; cron actions skip auth.
 *
 * HARD CAP: OpenRouter models array must have ≤ 3 items (undocumented HTTP 400 on 4+).
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleOptions, jsonResponse } from '../_shared/cors.ts';
import { supabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { istDateStr } from '../_shared/istDate.ts';

const MODELS = [
  'openai/gpt-4o-mini',
  'google/gemma-4-31b-it:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
];

const FORGE_OS_KB = `
Forge OS — HR/Attendance Knowledge Base (scrubbed of personal data)

ATTENDANCE STATUSES:
- P = Present (checked in on time or slightly late, not half-day)
- A = Absent (no check-in, not on weekly off or holiday)
- L = Late (arrived late — still PRESENT, not absent)
- WO = Weekly Off (not counted in denominator)
- H = Holiday (not counted in denominator)
- HL = Half-day leave (counts as present but partial)
PRESENT = P, L, or HL. Absent = A only. Never mark absent after a check-in exists.

WEEKLY OFF:
- Standard week = Saturday–Thursday; Friday is weekly off for most employees.
- One specific supervisor-level employee has Sunday as weekly off instead of Friday.
- A worked weekly-off day counts as a normal present day.
- Weekly off rows are pre-written at 00:01 IST by an automated cron. A real check-in overwrites them.

SHIFTS:
- Shift 3 (00:00–07:00) belongs to the PREVIOUS working day — a check-in before 06:45 IST files under yesterday.
- Shift 4 (07:00–19:00) and Shift 5 (19:00–07:00) are 12-hour OT-visibility variants — no payroll impact.
- If unassigned, the system infers the closest shift automatically.
- Check-in time overrides HR's shift allocation if the punch doesn't fit the assigned shift.

WORKING HOURS (visibility only, not payroll):
- Floor: 8.5 h for every shift. General nominal: 9 h.
- No checkout = treated as a full day. hours_worked stays NULL — this is correct, not a data gap.
- Half-day = hours_worked ≤ 4 h (determined by hours, not lateness).

LEAVE RULES:
- New joiners get NO earned/casual/sick leave until 1 year of service (anniversary of joining date).
- A missing leave_balances row for a recent hire is CORRECT, not a data error.
- Leave chain: member/supervisor — Mgr → HR → Plant Head. HR's own leave: Plant Head only.

ADVANCE RULES:
- Advance chain: member/supervisor — Mgr → HR → Accounts → Plant Head → Owner.
- Accounts stage is always the Accounts department manager (dynamic lookup), never hardcoded.

PAYROLL:
- Payroll categories: BUNG→PUNE_STAFF, CON→CONSULTANT, worker→PERMANENT_WORKER, else STAFF.
- Employer contributions do NOT appear on payslips.
- Pay runs with status='closed' are locked — their data must not be altered.
- A pay_run with status='draft' means it has not been run yet — HR/owner must initiate.

CHECK-IN RELIABILITY:
- Check-in time is from the SERVER clock, never the phone clock.
- Mock-location detected = hard block. GPS service unreachable = fails open (not blocked).

ADDING A NEW EMPLOYEE (step by step):
1. HR admin opens Dashboard → "Add Employee".
2. Tap a prefix chip (VFL / CON / BUNG) to auto-fill the next free employee code, or type one directly.
3. Fill in name, phone (optional), department, category (staff/worker/consultant), role
   (member/supervisor/manager/security_guard), gender (optional).
4. Fill in the salary breakup — CTC, basic, HRA, and conveyance are required; other allowances optional.
5. Submit.
What happens next: the employee record is created but stays inactive with no login yet. A new-hire
salary request goes to the Plant Head for review, then to the Owner for final approval. Only the
Owner's approval actually activates the employee (is_active=true) and creates their real login —
HR alone can never activate a login or set a final salary unilaterally; this is by design, not a bug.
HR can track where a pending new hire is in this chain from the "New Employee Flow" tab.

COMMON Q&A:
Q: How do I add a new employee?
A: HR admin: Dashboard → Add Employee → pick a prefix chip for the emp_code → fill in name, phone, department, category, role, gender → fill in the salary breakup (CTC/basic/HRA/conveyance required) → submit. It then goes to the Plant Head, then the Owner, for approval — only the Owner's approval activates the employee and creates their login.
Q: Why is an employee showing absent even though they checked in?
A: If attendance_records has a row with status=P/L/HL for that date, they are present. The viewer may be looking at a stale screen or wrong date.

Q: Why does an employee have no leave balance?
A: If joined less than 1 year ago, having no leave_balances row is correct — they haven't accrued leave yet.

Q: Why is the payroll run still in draft?
A: A draft pay_run hasn't been initiated yet. HR admin or owner must open the Payroll Run screen and start it.

Q: An employee's check-in shows the wrong shift.
A: The system infers the closest shift from check-in time. HR can manually correct if needed.

Q: How do I check if a specific employee is checked in today?
A: Look up their attendance_records row for today's date. If it exists with status P, L, or HL and check_in_time is set, they are checked in. If there is no row or status is A, they have not checked in.

Q: Why can't I find an employee in the system?
A: They may be inactive (is_active=false). Check whether they are terminated or on long leave. Active employee list excludes inactive records.
`.trim();

interface SubmitBody {
  question?: string;
  urgent?: boolean;
  action?: string;
}

async function callOpenRouter(systemPrompt: string, userContent: string): Promise<string> {
  const apiKey = Deno.env.get('OPENROUTER_API_KEY');
  if (!apiKey) throw new Error('OPENROUTER_API_KEY not set');

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': 'https://github.com/erpvarsha-star/forge-os-trial',
      'X-Title': 'Forge OS HR Help',
    },
    body: JSON.stringify({
      model: MODELS[0],
      models: MODELS,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
      max_tokens: 600,
    }),
  });

  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);

  const data = await res.json();
  const content: string | undefined = data?.choices?.[0]?.message?.content;
  if (!content) {
    const detail = data?.error ? JSON.stringify(data.error) : JSON.stringify(data).slice(0, 200);
    throw new Error(`OpenRouter returned no content: ${detail}`);
  }
  return content.trim();
}

async function classifyTier(question: string): Promise<'investigate' | 'decide'> {
  const result = await callOpenRouter(
    `You classify HR questions for a manufacturing plant.
Return ONLY the word "investigate" or "decide" (no other text, no punctuation).

investigate = question requires looking up live data (attendance, check-in, leave balance, payroll status, employee record)
decide = question requires a human judgment call (approve/reject, policy decision, resolve a conflict between people)`,
    question
  );
  return result.toLowerCase().includes('decide') ? 'decide' : 'investigate';
}

async function gatherContext(db: ReturnType<typeof supabaseAdmin>, question: string): Promise<string> {
  const q = question.toLowerCase();
  const parts: string[] = [];
  const today = istDateStr();

  const { count: presentCount } = await db
    .from('attendance_records')
    .select('*', { count: 'exact', head: true })
    .eq('date', today)
    .in('status', ['P', 'L', 'HL']);
  const { count: absentCount } = await db
    .from('attendance_records')
    .select('*', { count: 'exact', head: true })
    .eq('date', today)
    .eq('status', 'A');
  parts.push(`TODAY (${today}): ${presentCount ?? 0} present, ${absentCount ?? 0} absent`);

  const { data: employees } = await db
    .from('employees')
    .select('id, emp_code, name, role, department, is_active')
    .eq('is_active', true)
    .order('emp_code');

  if (employees) {
    const mentioned = employees.filter(emp =>
      q.includes(emp.name.toLowerCase()) || q.includes(emp.emp_code.toLowerCase())
    );
    for (const emp of mentioned.slice(0, 3)) {
      parts.push(`\nEmployee: ${emp.name} (${emp.emp_code}), Role: ${emp.role}, Dept: ${emp.department}`);

      const { data: att } = await db
        .from('attendance_records')
        .select('status, check_in_time, check_out_time, hours_worked')
        .eq('employee_id', emp.id)
        .eq('date', today)
        .maybeSingle();
      if (att) {
        parts.push(`  Attendance today: status=${att.status}, check_in=${att.check_in_time ?? 'none'}, check_out=${att.check_out_time ?? 'none'}, hours=${att.hours_worked ?? 'null (normal if no checkout)'}`);
      } else {
        parts.push(`  Attendance today: NO ROW (absent or not yet checked in)`);
      }

      const { data: lb } = await db
        .from('leave_balances')
        .select('earned_leave, casual_leave, sick_leave')
        .eq('employee_id', emp.id)
        .maybeSingle();
      parts.push(lb
        ? `  Leave balances: EL=${lb.earned_leave}, CL=${lb.casual_leave}, SL=${lb.sick_leave}`
        : `  Leave balances: none (correct if joined <1 year ago)`
      );

      const { data: lr } = await db
        .from('leave_requests')
        .select('status, leave_type, start_date, end_date')
        .eq('employee_id', emp.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(2);
      if (lr && lr.length > 0) parts.push(`  Pending leave: ${JSON.stringify(lr)}`);

      const { data: ar } = await db
        .from('advance_requests')
        .select('status, amount, created_at')
        .eq('employee_id', emp.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1);
      if (ar && ar.length > 0) parts.push(`  Pending advance: amount=${ar[0].amount}, created=${ar[0].created_at}`);
    }
  }

  if (q.includes('payroll') || q.includes('salary') || q.includes('pay run') || q.includes('pay_run')) {
    const { data: runs } = await db
      .from('pay_runs')
      .select('id, name, status, created_at')
      .order('created_at', { ascending: false })
      .limit(3);
    if (runs) parts.push(`\nRecent pay runs: ${runs.map(r => `${r.name} (${r.status})`).join(', ')}`);
  }

  return parts.join('\n');
}

async function investigateQuestion(db: ReturnType<typeof supabaseAdmin>, question: string): Promise<string | { escalate: true; reason: string }> {
  const dbContext = await gatherContext(db, question);
  const response = await callOpenRouter(
    `You are an HR assistant for Varsha Forgings, a manufacturing plant in India.
Answer HR and attendance questions using the knowledge base and live data.
Be concise (2–4 sentences). Never mention exact rupee figures or employee phone numbers.
Never reveal internal system implementation details.
If you cannot answer confidently from the knowledge base or live data — meaning the question requires a human judgment call, involves a person not in the data, or is outside HR/attendance scope — respond with EXACTLY the text: __ESCALATE__: <brief reason> and nothing else.

KNOWLEDGE BASE:
${FORGE_OS_KB}

LIVE DATA FROM DATABASE:
${dbContext}`,
    question
  );
  if (response.startsWith('__ESCALATE__:')) {
    return { escalate: true, reason: response.replace('__ESCALATE__:', '').trim() };
  }
  return response;
}

async function handleSubmit(
  headers: Headers,
  body: SubmitBody,
  db: ReturnType<typeof supabaseAdmin>
): Promise<Response> {
  const authHeader = headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Authorization header' }, 401);
  }
  const token = authHeader.split(' ')[1];

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return jsonResponse({ error: 'Invalid token' }, 401);

  const { data: emp } = await db
    .from('employees')
    .select('id, emp_code, role, name')
    .eq('auth_user_id', user.id)
    .maybeSingle();

  if (!emp) return jsonResponse({ error: 'Employee not found' }, 403);

  const allowedRoles = ['owner', 'hr_admin'];
  if (!allowedRoles.includes(emp.role) && emp.emp_code !== 'VFL1567') {
    return jsonResponse({ error: 'Access denied' }, 403);
  }

  const question = (body.question ?? '').trim();
  if (!question) return jsonResponse({ error: 'Question is required' }, 400);

  let tier: 'investigate' | 'decide' = 'investigate';
  try {
    tier = await classifyTier(question);
  } catch (err) {
    console.error('Tier classification failed, defaulting to investigate:', err);
  }

  const { data: row, error: insertError } = await db
    .from('hr_help_escalations')
    .insert({
      employee_id: emp.id,
      question,
      tier,
      status: 'open',
      urgent: body.urgent ?? false,
      context: { submitted_by: emp.emp_code, role: emp.role },
    })
    .select()
    .single();

  if (insertError || !row) {
    console.error('Insert failed:', insertError);
    return jsonResponse({ error: 'Failed to save question' }, 500);
  }

  if (tier === 'investigate') {
    try {
      const result = await investigateQuestion(db, question);
      if (typeof result === 'object' && result.escalate) {
        await db
          .from('hr_help_escalations')
          .update({ tier: 'decide', status: 'open' })
          .eq('id', row.id);
        return jsonResponse({ ...row, tier: 'decide', status: 'open', escalated_reason: result.reason });
      }
      const resolution = result;
      await db
        .from('hr_help_escalations')
        .update({
          status: 'answered',
          resolution,
          resolved_at: new Date().toISOString(),
          resolved_by: 'hr-help-chatbot',
        })
        .eq('id', row.id);
      return jsonResponse({ ...row, tier, status: 'answered', resolution });
    } catch (err) {
      console.error('Immediate investigation failed, cron will retry:', err);
      return jsonResponse({ ...row, tier, status: 'open' });
    }
  }

  return jsonResponse({ ...row, tier, status: 'open' });
}

async function handleInvestigateBatch(db: ReturnType<typeof supabaseAdmin>): Promise<Response> {
  const { data: openQs, error } = await db
    .from('hr_help_escalations')
    .select('id, question')
    .eq('status', 'open')
    .eq('tier', 'investigate')
    .order('created_at', { ascending: true })
    .limit(10);

  if (error) return jsonResponse({ error: 'DB error' }, 500);
  if (!openQs || openQs.length === 0) return jsonResponse({ processed: 0 });

  let processed = 0;
  for (const q of openQs) {
    try {
      const result = await investigateQuestion(db, q.question);
      if (typeof result === 'object' && result.escalate) {
        await db
          .from('hr_help_escalations')
          .update({ tier: 'decide', status: 'open' })
          .eq('id', q.id);
        processed++;
      } else {
        const resolution = result;
        await db
          .from('hr_help_escalations')
          .update({
            status: 'answered',
            resolution,
            resolved_at: new Date().toISOString(),
            resolved_by: 'hr-help-chatbot',
          })
          .eq('id', q.id);
        processed++;
      }
    } catch (err) {
      console.error(`Failed to investigate question ${q.id}:`, err);
    }
  }

  return jsonResponse({ processed });
}

async function handleDigest(db: ReturnType<typeof supabaseAdmin>): Promise<Response> {
  const { data: decideQs } = await db
    .from('hr_help_escalations')
    .select('id, question, urgent, created_at, employee_id')
    .eq('status', 'open')
    .eq('tier', 'decide')
    .order('urgent', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(20);

  if (!decideQs || decideQs.length === 0) {
    return jsonResponse({ notified: false, reason: 'no open decide questions' });
  }

  const urgentQs = decideQs.filter(q => q.urgent);
  const normalQs = decideQs.filter(q => !q.urgent);

  let digestBody = '';
  if (urgentQs.length > 0) {
    digestBody += `URGENT (${urgentQs.length}): ${urgentQs.map(q => q.question.slice(0, 60)).join(' | ')}\n`;
  }
  if (normalQs.length > 0) {
    digestBody += `Pending (${normalQs.length}): ${normalQs.slice(0, 3).map(q => q.question.slice(0, 60)).join(' | ')}`;
    if (normalQs.length > 3) digestBody += ` ...and ${normalQs.length - 3} more`;
  }

  const { data: ownerEmp } = await db
    .from('employees')
    .select('id')
    .eq('role', 'owner')
    .eq('is_active', true)
    .single();

  if (!ownerEmp) return jsonResponse({ notified: false, reason: 'owner not found' });

  await db.from('notifications').insert({
    user_id: ownerEmp.id,
    title: `HR Help — ${decideQs.length} question${decideQs.length > 1 ? 's' : ''} need your decision`,
    body: digestBody.slice(0, 300),
    type: 'hr_help_digest',
    related_entity_type: 'hr_help_escalation',
    related_entity_id: decideQs[0].id,
    read: false,
  }).then(() => {}).catch(e => console.error('Notification insert failed:', e));

  let pushDelivered = false;
  let pushError: string | null = null;
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (supabaseUrl && supabaseKey) {
    try {
      const pushRes = await fetch(`${supabaseUrl}/functions/v1/app-notify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({
          user_id: ownerEmp.id,
          title: `HR Help: ${decideQs.length} decision${decideQs.length > 1 ? 's' : ''} pending`,
          body: urgentQs.length > 0
            ? `${urgentQs.length} urgent — open HR Help to review`
            : 'Open HR Help to review',
          data: { screen: '/(owner)/hr-help' },
        }),
      });
      pushDelivered = pushRes.ok;
      if (!pushRes.ok) pushError = `HTTP ${pushRes.status}`;
    } catch (e) {
      pushError = String(e);
    }
  }

  // Delivery log — type 'digest_delivery_log' is filtered out of the app bell;
  // read:true ensures it never appears as an unread notification.
  await db.from('notifications').insert({
    user_id: ownerEmp.id,
    title: 'HR Help digest delivery log',
    body: JSON.stringify({
      questions: decideQs.length,
      push_delivered: pushDelivered,
      push_error: pushError,
      timestamp: new Date().toISOString(),
    }),
    type: 'digest_delivery_log',
    related_entity_type: 'digest_delivery_log',
    read: true,
  }).catch(e => console.error('Delivery log insert failed:', e));

  return jsonResponse({ notified: true, questions: decideQs.length, push_delivered: pushDelivered });
}

Deno.serve(async (req: Request) => {
  const optResp = handleOptions(req);
  if (optResp) return optResp;

  try {
    const db = supabaseAdmin();
    const url = new URL(req.url);

    let parsedBody: SubmitBody = {};
    if (req.method === 'POST') {
      const text = await req.text();
      try { parsedBody = JSON.parse(text); } catch { parsedBody = {}; }
    }

    const action = url.searchParams.get('action') ?? (parsedBody.action as string) ?? 'submit';

    switch (action) {
      case 'submit':
        return await handleSubmit(req.headers, parsedBody, db);
      case 'investigate_batch':
        return await handleInvestigateBatch(db);
      case 'digest':
        return await handleDigest(db);
      default:
        return jsonResponse({ error: `Unknown action: ${action}` }, 400);
    }
  } catch (err) {
    console.error('hr-help-chatbot error:', err);
    return jsonResponse({ error: String(err) }, 500);
  }
});

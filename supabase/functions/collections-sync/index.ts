// collections-sync — the undesigned edge in DIAGRAMS.md §4
// ("Collections Engine sheet -> Forge OS collections_customers"). Pulls the
// AGING + DISPUTED tabs from the "VFPL Collections Engine" Google Sheet on a
// schedule (see migration 20261214010000 for the cron) and upserts
// collections_customers, then runs assign_collections_tasks() for the
// starting-owner assignment.
//
// See docs/collections/PLAN.md "Agent 1 — sync bridge decision" for why pull
// (not push-from-Apps-Script) was chosen, and for why total_overdue maps to
// the sheet's "ERP Overdue" column rather than the sum of the four aging
// buckets. Both were decided after directly reading the live sheet's real
// headers and a live row (NEEL METAL PRODUCTS) during this build — not
// guessed from the column names alone.
//
// Auth: supabaseAdmin() (service role) — this is a cron job, not acting on
// behalf of any one user, same as every other scheduled function here.
// Google auth: see _shared/googleSheetsAuth.ts (service-account JWT,
// GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON secret, not yet set — see that file).

import { handleOptions, jsonResponse } from '../_shared/cors.ts';
import { supabaseAdmin } from '../_shared/supabaseAdmin.ts';
import { getGoogleSheetsAccessToken } from '../_shared/googleSheetsAuth.ts';

const SPREADSHEET_ID = '1B7eI55FXwdPaSRX9MoZVLB9bx2sWdCBUBZlsLQiF7q0'; // "VFPL Collections Engine"

// Exact header text on the live AGING/DISPUTED tabs, confirmed by reading
// the real sheet on 13-Dec-2026 (see PLAN.md writeup). Matched
// case-insensitively + trimmed below so a harmless re-casing doesn't break
// the sync, but a genuinely missing/renamed column still fails loudly
// rather than silently mis-mapping money into the wrong field.
const HEADER = {
  customer: 'customer',
  amount1_30: '1-30',
  amount31_60: '31-60',
  amount61_90: '61-90',
  amount90Plus: '>90',
  erpOverdue: 'erp overdue',
} as const;

function normalize(h: unknown): string {
  return String(h ?? '').trim().toLowerCase();
}

function findColumn(headers: string[], name: string): number {
  return headers.findIndex((h) => h === name);
}

async function fetchSheetValues(accessToken: string, range: string): Promise<unknown[][]> {
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}/values/${encodeURIComponent(range)}` +
    `?valueRenderOption=UNFORMATTED_VALUE`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) {
    throw new Error(`Sheets API ${range} failed (${res.status}): ${await res.text()}`);
  }
  const json = await res.json();
  return (json.values ?? []) as unknown[][];
}

/** Sheet cells come back as numbers with UNFORMATTED_VALUE; this is a defensive fallback only. */
function toNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  if (v === '' || v === null || v === undefined) return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

Deno.serve(async (req: Request) => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;

  try {
    const db = supabaseAdmin();
    const accessToken = await getGoogleSheetsAccessToken();

    const [agingRows, disputedRows] = await Promise.all([
      fetchSheetValues(accessToken, 'AGING!A1:N1000'),
      fetchSheetValues(accessToken, 'DISPUTED!A1:A1000'),
    ]);

    if (agingRows.length < 2) {
      return jsonResponse({ skipped: 'AGING tab returned no data rows' });
    }

    const headers = (agingRows[0] as unknown[]).map(normalize);
    const col = {
      customer: findColumn(headers, HEADER.customer),
      a1_30: findColumn(headers, HEADER.amount1_30),
      a31_60: findColumn(headers, HEADER.amount31_60),
      a61_90: findColumn(headers, HEADER.amount61_90),
      a90plus: findColumn(headers, HEADER.amount90Plus),
      erpOverdue: findColumn(headers, HEADER.erpOverdue),
    };
    const missing = Object.entries(col).filter(([, idx]) => idx === -1).map(([k]) => k);
    if (missing.length) {
      throw new Error(
        `AGING tab is missing expected column(s): ${missing.join(', ')} — refusing to sync rather than guess at a layout change.`
      );
    }

    // DISPUTED tab customer names — defensive cross-check only. On the live
    // sheet (confirmed 13-Dec-2026) disputed/bad-debt accounts are
    // maintained on an entirely separate list and none currently also
    // appear in AGING, so this set is normally empty of overlaps today.
    // Kept so a future customer that lands on both lists still routes to
    // "disputed" (no task) per DIAGRAMS.md §3, instead of silently getting
    // one. Deliberately NOT inserting DISPUTED-only customers into
    // collections_customers — they have no aging buckets to speak of and
    // the brief says not to build a separate disputed queue for v1.
    const disputedNames = new Set(
      disputedRows.slice(1).map((r) => String(r[0] ?? '').trim()).filter(Boolean)
    );

    const dataRows = agingRows.slice(1).filter((r) => String(r[col.customer] ?? '').trim());
    if (!dataRows.length) {
      return jsonResponse({ skipped: 'no customer rows parsed from AGING' });
    }

    // Absolute instant for "when did our sync last touch this row" — not a
    // calendar/date-boundary computation, so the IST-date rule does not
    // apply here (see also googleSheetsAuth.ts's identical note for iat/exp).
    const syncedAt = new Date().toISOString();

    const upsertRows = dataRows.map((r) => ({
      customer_name: String(r[col.customer]).trim(),
      amount_1_30: toNumber(r[col.a1_30]),
      amount_31_60: toNumber(r[col.a31_60]),
      amount_61_90: toNumber(r[col.a61_90]),
      amount_90_plus: toNumber(r[col.a90plus]),
      // Deliberately "ERP Overdue", NOT amount_1_30+31_60+61_90+90_plus
      // (that sum is the sheet's separate "Model Overdue" column instead).
      // The sheet's own README states ERP Overdue is "the official
      // outstanding figure". Concretely: NEEL METAL PRODUCTS LIMITED's
      // buckets sum to a large positive number but its ERP Overdue is
      // negative (in credit) — it must NOT get a collections task, which
      // only happens if total_overdue reads ERP Overdue here.
      total_overdue: toNumber(r[col.erpOverdue]),
      is_disputed: disputedNames.has(String(r[col.customer]).trim()),
      last_synced_at: syncedAt,
    }));

    const { error: upsertErr } = await db
      .from('collections_customers')
      .upsert(upsertRows, { onConflict: 'customer_name' });
    if (upsertErr) return jsonResponse({ error: upsertErr.message }, 500);

    const { data: assignResult, error: assignErr } = await db.rpc('assign_collections_tasks');
    if (assignErr) {
      return jsonResponse({ synced: upsertRows.length, assignError: assignErr.message }, 500);
    }

    const created = (assignResult ?? []).filter((r: { action: string }) => r.action === 'created').length;
    const skipped = (assignResult ?? []).filter((r: { action: string }) => r.action !== 'created').length;

    return jsonResponse({
      synced: upsertRows.length,
      disputedCrossMatches: upsertRows.filter((r) => r.is_disputed).length,
      tasksCreated: created,
      tasksSkipped: skipped,
      assignment: assignResult,
    });
  } catch (e) {
    console.error('collections-sync failed', e);
    return jsonResponse({ error: String((e as Error).message ?? e) }, 500);
  }
});

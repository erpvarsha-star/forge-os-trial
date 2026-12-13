import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { CollectionsOutcomeType, CollectionsPersonScorecard } from '@/types'

// Collections Accountability Module — outcome capture (docs/collections/PLAN.md §6).
// This is the ONLY sanctioned way to close a collections_tasks row from the
// app. The close_collections_task() RPC (scripts/PATCH_143) inserts the
// collections_outcomes row and flips the task to 'closed' in one transaction;
// a DB trigger independently re-checks an outcome row exists before any
// update can set status='closed', so a task cannot close without one even if
// some other code path tries a direct table update instead of this hook.

export interface CloseCollectionsTaskInput {
  taskId: string
  outcomeType: CollectionsOutcomeType
  /** Required by the RPC when outcomeType === 'promise_to_pay'; ignored otherwise. */
  promiseToPayDate?: string | null
  amountCommitted?: number | null
  notes?: string | null
}

const errText = (e: any) => (e?.message ? String(e.message) : String(e))

/** Usable outside a component (e.g. from a non-React call site). */
export async function closeCollectionsTask(
  input: CloseCollectionsTaskInput
): Promise<{ outcomeId: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc('close_collections_task', {
    p_task_id: input.taskId,
    p_outcome_type: input.outcomeType,
    p_promise_to_pay_date: input.outcomeType === 'promise_to_pay' ? input.promiseToPayDate || null : null,
    p_amount_committed: input.amountCommitted ?? null,
    p_notes: input.notes?.trim() ? input.notes.trim() : null,
  })
  if (error) return { outcomeId: null, error: errText(error) }
  return { outcomeId: (data as string) ?? null, error: null }
}

/** Thin stateful wrapper for the outcome-capture form component. */
export function useCloseCollectionsTask() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (input: CloseCollectionsTaskInput) => {
    setBusy(true)
    setError(null)
    const result = await closeCollectionsTask(input)
    setBusy(false)
    if (result.error) setError(result.error)
    return result
  }

  return { submit, busy, error, setError }
}

/**
 * Per-person scoring (scripts/PATCH_143, `collections_person_scorecard()`).
 * Owned by this agent only as a well-shaped, documented data source — the
 * two dashboards that render it are separate work (see the function's own
 * SQL comment for the full metric definitions and the composite score's
 * pending-sign-off status).
 */
export function useCollectionsScorecard() {
  const [rows, setRows] = useState<CollectionsPersonScorecard[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setIsLoading(true)
    const { data, error: err } = await supabase.rpc('collections_person_scorecard')
    if (err) {
      setError(errText(err))
    } else {
      setError(null)
      setRows((data || []) as CollectionsPersonScorecard[])
    }
    setIsLoading(false)
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { rows, isLoading, error, refresh }
}

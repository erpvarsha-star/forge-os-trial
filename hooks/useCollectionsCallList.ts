import { useState, useCallback, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { CollectionsCallListItem } from '@/types'

// Which of a person's OPEN collections_tasks surface in today's call list.
// All the selection logic (the max-4-per-day cap, the 7-day rotation bias,
// and the larger-overdue-amount-first ordering for level 1/2 — Kajal and
// Accounts/Bharat — plus the fully uncapped sticky list for level 3/4 —
// Sanjeev and Fazal) lives server-side in collections_call_list_for_me()
// (supabase/migrations/20261215_collections_call_list.sql), not here — this
// hook only fetches whatever that RPC decides. Mirrors useNeedsYourCall.ts's
// shape (the template named for this screen).
export function useCollectionsCallList() {
  const [items, setItems] = useState<CollectionsCallListItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const fetchItems = useCallback(async () => {
    const { data, error } = await supabase.rpc('collections_call_list_for_me')
    if (error) {
      setLoadError(error.message)
    } else {
      setLoadError(null)
      setItems((data || []) as CollectionsCallListItem[])
    }
    setIsLoading(false)
  }, [])

  useEffect(() => {
    fetchItems()
  }, [fetchItems])

  return { items, isLoading, loadError, refresh: fetchItems }
}

// True once this person has ever had a collections_tasks row assigned to
// them (my_collections_call_list_access() — derived from the data, never a
// hardcoded emp_code). Gates the More-menu row/tab independently of whether
// today's list happens to be empty, same spirit as useIsHalfDayCoffDecider().
export function useHasCollectionsAccess(): boolean {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    let alive = true
    supabase.rpc('my_collections_call_list_access').then(({ data, error }) => {
      if (alive && !error) setOk(data === true)
    })
    return () => {
      alive = false
    }
  }, [])
  return ok
}

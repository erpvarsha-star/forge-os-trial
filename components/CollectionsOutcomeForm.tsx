import React, { useEffect, useState } from 'react'
import { View, Text, Modal, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { istDateStr } from '@/lib/istDate'
import { normalizeDateInput } from '@/lib/leaveForm'
import { useCloseCollectionsTask } from '@/hooks/useCollectionsOutcome'
import { CollectionsOutcomeType } from '@/types'

// Collections Accountability Module — mandatory outcome-capture form
// (docs/collections/PLAN.md §6). This is the ONLY screen that closes a
// collections_tasks row: there is no other close path in this component, and
// the close_collections_task() RPC it calls is itself guarded by a DB
// trigger that refuses to close a task without a logged outcome — so a task
// cannot be closed without going through this form (or an equivalent that
// logs an outcome first), by app-level design AND by the database.
//
// Reused by whichever screen owns the per-person call list (separate agent's
// work, per the brief) — pass it the task being closed and it reports success
// via onClosed so the caller can refresh its list.

interface Props {
  visible: boolean
  taskId: string | null
  /** Shown in the header so the person is sure which account they're closing. */
  customerName?: string
  onClose: () => void
  /** Called after a successful close so the parent can refetch its list. */
  onClosed: () => void
}

const OUTCOME_TYPES: CollectionsOutcomeType[] = ['reached', 'no_answer', 'promise_to_pay', 'dispute', 'paid', 'other']

/** IST calendar date `days` after today, as YYYY-MM-DD — same helper shape as AssignTaskModal's istPlusDays. */
function istPlusDays(days: number): string {
  const [y, m, d] = istDateStr().split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

const PROMISE_DATE_CHIPS: { key: string; days: number }[] = [
  { key: 'tomorrow', days: 1 },
  { key: 'in2days', days: 2 },
  { key: 'in3days', days: 3 },
  { key: 'in7days', days: 7 },
]

export function CollectionsOutcomeForm({ visible, taskId, customerName, onClose, onClosed }: Props) {
  const { t } = useTranslation()
  const { submit, busy, error, setError } = useCloseCollectionsTask()

  const [outcomeType, setOutcomeType] = useState<CollectionsOutcomeType>('reached')
  const [promiseDateText, setPromiseDateText] = useState('')
  const [amountText, setAmountText] = useState('')
  const [notes, setNotes] = useState('')
  const [dateError, setDateError] = useState<string | null>(null)

  useEffect(() => {
    if (visible) {
      setOutcomeType('reached')
      setPromiseDateText('')
      setAmountText('')
      setNotes('')
      setDateError(null)
      setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, taskId])

  const needsPromiseDate = outcomeType === 'promise_to_pay'
  const normalizedPromiseDate = promiseDateText.trim() ? normalizeDateInput(promiseDateText) : null
  const promiseDateValid = !needsPromiseDate || !!normalizedPromiseDate
  const canSubmit = !!taskId && !busy && promiseDateValid

  const parsedAmount = (() => {
    const v = amountText.trim()
    if (!v) return null
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? n : null
  })()
  const amountInvalid = amountText.trim().length > 0 && parsedAmount === null

  const handleSubmit = async () => {
    if (!taskId) return
    setDateError(null)

    if (needsPromiseDate) {
      if (!promiseDateText.trim()) {
        setDateError(t('collectionsOutcome.promiseDateRequired'))
        return
      }
      if (!normalizedPromiseDate) {
        setDateError(t('collectionsOutcome.promiseDateInvalid'))
        return
      }
      if (normalizedPromiseDate < istDateStr()) {
        setDateError(t('collectionsOutcome.promiseDatePast'))
        return
      }
    }
    if (amountInvalid) return

    const { error: err } = await submit({
      taskId,
      outcomeType,
      promiseToPayDate: needsPromiseDate ? normalizedPromiseDate : null,
      amountCommitted: parsedAmount,
      notes,
    })
    if (err) return
    onClosed()
    onClose()
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <View className="flex-1 bg-black/50 justify-end">
          <View className="bg-white rounded-t-2xl p-5" style={{ maxHeight: '92%' }}>
            <Text className="text-lg font-bold text-ink-900 mb-1">{t('collectionsOutcome.title')}</Text>
            {customerName ? (
              <Text className="text-sm text-ink-500 mb-3">{customerName}</Text>
            ) : (
              <View className="mb-3" />
            )}
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text className="text-sm font-semibold text-ink-700 mb-1.5">
                {t('collectionsOutcome.outcomeLabel')}
                <Text className="text-status-rejected"> *</Text>
              </Text>
              <View className="flex-row flex-wrap gap-2 mb-3">
                {OUTCOME_TYPES.map(o => (
                  <TouchableOpacity
                    key={o}
                    onPress={() => setOutcomeType(o)}
                    className={`px-3 py-2 rounded-full border min-h-[40px] justify-center ${
                      outcomeType === o ? 'bg-brand-600 border-brand-600' : 'bg-white border-ink-200'
                    }`}
                  >
                    <Text className={`text-sm font-semibold ${outcomeType === o ? 'text-white' : 'text-ink-700'}`}>
                      {t(`collectionsOutcome.outcomeType.${o}`)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {needsPromiseDate && (
                <View className="mb-3">
                  <View className="flex-row flex-wrap gap-2 mb-2">
                    {PROMISE_DATE_CHIPS.map(c => {
                      const chipDate = istPlusDays(c.days)
                      const selected = normalizedPromiseDate === chipDate
                      return (
                        <TouchableOpacity
                          key={c.key}
                          onPress={() => { setPromiseDateText(chipDate); setDateError(null) }}
                          className={`px-3 py-2 rounded-full border min-h-[40px] justify-center ${
                            selected ? 'bg-brand-600 border-brand-600' : 'bg-white border-ink-200'
                          }`}
                        >
                          <Text className={`text-sm font-semibold ${selected ? 'text-white' : 'text-ink-700'}`}>
                            {t(`collectionsOutcome.promiseDateChips.${c.key}`)}
                          </Text>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                  <Input
                    label={t('collectionsOutcome.promiseDateLabel')}
                    required
                    value={promiseDateText}
                    onChangeText={text => { setPromiseDateText(text); setDateError(null) }}
                    placeholder="YYYY-MM-DD"
                    error={dateError || undefined}
                  />
                </View>
              )}

              <Input
                label={t('collectionsOutcome.amountLabel')}
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="numeric"
                placeholder="0"
                error={amountInvalid ? t('collectionsOutcome.amountInvalid') : undefined}
                className="mb-3"
              />

              <Input
                label={t('collectionsOutcome.notesLabel')}
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={3}
                placeholder={t('collectionsOutcome.notesPlaceholder')}
                className="mb-3"
              />

              {error ? <Text className="text-sm text-status-rejected mb-2">{error}</Text> : null}
            </ScrollView>
            <Button
              title="collectionsOutcome.submit"
              onPress={handleSubmit}
              loading={busy}
              disabled={!canSubmit || amountInvalid}
              className="mt-2 mb-2"
            />
            <Button title="common.cancel" variant="ghost" onPress={onClose} disabled={busy} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

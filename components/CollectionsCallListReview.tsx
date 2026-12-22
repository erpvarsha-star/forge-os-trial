import React, { useState } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/Card'
import { LoadingScreen } from '@/components/LoadingScreen'
import { CollectionsCallListItem, CollectionsLevel } from '@/types'
import { PhoneCall, AlertTriangle, Pin, CheckCircle2 } from 'lucide-react-native'
import { STATUS, BRAND } from '@/components/theme'
import { CollectionsOutcomeForm } from '@/components/CollectionsOutcomeForm'

interface Props {
  items: CollectionsCallListItem[]
  isLoading: boolean
  loadError?: string | null
  /** Refetches the list after a task is closed via the outcome form. */
  onTaskClosed: () => void
}

const fmtINR = (n: number) =>
  '₹' + Math.round(n).toLocaleString('en-IN')

const LEVEL_KEY: Record<CollectionsLevel, string> = {
  1: 'collectionsCallList.levels.1',
  2: 'collectionsCallList.levels.2',
  3: 'collectionsCallList.levels.3',
  4: 'collectionsCallList.levels.4',
  5: 'collectionsCallList.levels.5',
}

/** Hours remaining (negative once the SLA deadline is past). This is a plain
 *  elapsed-duration between two absolute timestamptz instants — timezone-
 *  invariant, unlike a "today"/calendar-boundary calculation — so a plain
 *  Date.now() is correct here; lib/istDate.ts's IST-everywhere rule is about
 *  deriving a *calendar day*, which this never does. */
function hoursRemaining(slaDeadline: string): number {
  const diffMs = new Date(slaDeadline).getTime() - Date.now()
  return diffMs / (1000 * 60 * 60)
}

function AgingChips({ item }: { item: CollectionsCallListItem }) {
  const { t } = useTranslation()
  const buckets: Array<{ key: string; label: string; amount: number }> = [
    { key: '1_30', label: t('collectionsCallList.aging.1_30'), amount: item.amount_1_30 },
    { key: '31_60', label: t('collectionsCallList.aging.31_60'), amount: item.amount_31_60 },
    { key: '61_90', label: t('collectionsCallList.aging.61_90'), amount: item.amount_61_90 },
    { key: '90_plus', label: t('collectionsCallList.aging.90_plus'), amount: item.amount_90_plus },
  ].filter(b => b.amount > 0)
  if (buckets.length === 0) return null
  return (
    <View className="flex-row flex-wrap gap-1.5 mt-2">
      {buckets.map(b => (
        <View key={b.key} className="bg-ink-100 rounded-full px-2 py-0.5">
          <Text className="text-xs text-ink-600">{b.label}: {fmtINR(b.amount)}</Text>
        </View>
      ))}
    </View>
  )
}

function CallListCard({ item, onLogOutcome }: { item: CollectionsCallListItem; onLogOutcome: () => void }) {
  const { t } = useTranslation()
  const hrs = hoursRemaining(item.sla_deadline)
  const slaOverdue = !item.is_sticky && hrs < 0
  const slaTone = slaOverdue ? STATUS.rejected : hrs < 6 ? STATUS.pending : STATUS.approved

  return (
    <Card className="mb-3">
      <View className="flex-row items-start justify-between mb-1">
        <Text className="text-base font-bold text-ink-900 flex-1 pr-2">{item.customer_name}</Text>
        <Text className="text-lg font-extrabold text-ink-900">{fmtINR(item.total_overdue)}</Text>
      </View>

      <View className="flex-row items-center gap-2 flex-wrap mt-1">
        <View className="bg-brand-50 rounded-full px-2 py-0.5">
          <Text className="text-xs font-semibold text-brand-700">{t(LEVEL_KEY[item.current_level])}</Text>
        </View>
        {item.is_sticky && (
          <View className="flex-row items-center gap-1 bg-ink-100 rounded-full px-2 py-0.5">
            <Pin size={11} color={BRAND[700]} />
            <Text className="text-xs font-semibold text-ink-600">{t('collectionsCallList.sticky')}</Text>
          </View>
        )}
        {item.is_disputed && (
          <View className="flex-row items-center gap-1 rounded-full px-2 py-0.5" style={{ backgroundColor: STATUS.rejected.bg }}>
            <AlertTriangle size={11} color={STATUS.rejected.fg} />
            <Text className="text-xs font-semibold" style={{ color: STATUS.rejected.fg }}>{t('collectionsCallList.disputed')}</Text>
          </View>
        )}
      </View>

      <AgingChips item={item} />

      {!item.is_sticky && (
        <View className="flex-row items-center gap-1.5 mt-3">
          <PhoneCall size={14} color={slaTone.fg} />
          <Text className="text-xs font-semibold" style={{ color: slaTone.fg }}>
            {slaOverdue
              ? t('collectionsCallList.slaOverdue', { hours: Math.abs(Math.round(hrs)) })
              : t('collectionsCallList.slaRemaining', { hours: Math.max(0, Math.round(hrs)) })}
          </Text>
        </View>
      )}

      <TouchableOpacity
        onPress={onLogOutcome}
        className="flex-row items-center justify-center gap-1.5 mt-3 pt-3 border-t border-ink-100 min-h-touch"
      >
        <CheckCircle2 size={16} color={BRAND[600]} />
        <Text className="text-sm font-semibold text-brand-600">{t('collectionsCallList.logOutcome')}</Text>
      </TouchableOpacity>
    </Card>
  )
}

export function CollectionsCallListReview({ items, isLoading, loadError, onTaskClosed }: Props) {
  const { t } = useTranslation()
  const [outcomeTaskId, setOutcomeTaskId] = useState<string | null>(null)
  const [outcomeCustomerName, setOutcomeCustomerName] = useState<string | undefined>(undefined)

  if (isLoading) return <LoadingScreen />

  if (loadError) {
    return (
      <Card className="items-center py-10">
        <AlertTriangle size={28} color={STATUS.rejected.fg} />
        <Text className="text-sm text-ink-500 mt-3 text-center">{loadError}</Text>
      </Card>
    )
  }

  if (items.length === 0) {
    return (
      <Card className="items-center py-10">
        <PhoneCall size={28} color={STATUS.approved.fg} />
        <Text className="text-sm text-ink-500 mt-3 text-center">{t('collectionsCallList.empty')}</Text>
        <Text className="text-xs text-ink-400 mt-1 text-center">{t('collectionsCallList.emptyBody')}</Text>
      </Card>
    )
  }

  // Sticky accounts (Sanjeev/Fazal) are uncapped per PLAN.md §9 item 2 —
  // shown in their own un-grouped section ahead of the capped daily picks,
  // since there's no "today" concept for them to group by.
  const sticky = items.filter(i => i.is_sticky)
  const daily = items.filter(i => !i.is_sticky)

  const openOutcomeForm = (item: CollectionsCallListItem) => {
    setOutcomeTaskId(item.task_id)
    setOutcomeCustomerName(item.customer_name)
  }

  return (
    <>
      {daily.length > 0 && (
        <>
          <Text className="text-xs font-semibold text-ink-500 uppercase tracking-wide mb-2">
            {t('collectionsCallList.todaysPicksHeading', { count: daily.length })}
          </Text>
          {daily.map(item => <CallListCard key={item.task_id} item={item} onLogOutcome={() => openOutcomeForm(item)} />)}
        </>
      )}
      {sticky.length > 0 && (
        <>
          <Text className="text-xs font-semibold text-ink-500 uppercase tracking-wide mb-2 mt-2">
            {t('collectionsCallList.stickyHeading', { count: sticky.length })}
          </Text>
          {sticky.map(item => <CallListCard key={item.task_id} item={item} onLogOutcome={() => openOutcomeForm(item)} />)}
        </>
      )}
      <CollectionsOutcomeForm
        visible={outcomeTaskId !== null}
        taskId={outcomeTaskId}
        customerName={outcomeCustomerName}
        onClose={() => setOutcomeTaskId(null)}
        onClosed={() => {
          setOutcomeTaskId(null)
          onTaskClosed()
        }}
      />
    </>
  )
}

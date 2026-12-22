import React from 'react'
import { View, Text, ScrollView } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { Header } from '@/components/Header'
import { LoadingScreen } from '@/components/LoadingScreen'
import { useCollectionsCallList } from '@/hooks/useCollectionsCallList'
import { CollectionsCallListReview } from '@/components/CollectionsCallListReview'

// Kajal's (level 1, capped+rotated) and Sanjeev's (level 3, sticky/uncapped)
// collections call list — both are role='member', so this one screen serves
// both. See docs/collections/PLAN.md §9 item 2.
export default function CollectionsCallListScreen() {
  const { t } = useTranslation()
  const { employee } = useAuth()
  const { items, isLoading, loadError, refresh } = useCollectionsCallList()

  if (!employee) return <LoadingScreen />

  return (
    <View className="flex-1 bg-ink-50">
      <Header empCode={employee.emp_code} role={employee.role} />
      <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 32 }}>
        <Text className="text-2xl font-bold text-ink-900 tracking-tight mb-1">{t('collectionsCallList.title')}</Text>
        <Text className="text-sm text-ink-500 mb-5">{t('collectionsCallList.subtitle')}</Text>
        <CollectionsCallListReview items={items} isLoading={isLoading} loadError={loadError} onTaskClosed={refresh} />
      </ScrollView>
    </View>
  )
}

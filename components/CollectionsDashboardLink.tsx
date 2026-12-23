import React from 'react'
import { View, Text, TouchableOpacity, Linking, Alert } from 'react-native'
import { useTranslation } from 'react-i18next'
import { ExternalLink, IndianRupee } from 'lucide-react-native'
import { useAuth } from '@/hooks/useAuth'
import { BRAND } from '@/components/theme'

/**
 * Opens the Collections engine's web dashboard (collections-today.html) in
 * the device browser — the only owner-facing view of the Collections module;
 * owner has no in-app Collections tab by design (same as no KPI/Forms tab).
 * The page requires the same emp_code/PIN login as the app, under RLS.
 *
 * VISIBILITY: owner only. Plant head/Kajal/Sanjeev already have their own
 * in-app Collections Call List for their assigned tasks — this is the
 * cross-everyone view, not a duplicate of theirs.
 */
const COLLECTIONS_DASHBOARD_URL = 'https://forge-os-review.netlify.app/collections-today.html'

export function CollectionsDashboardLink() {
  const { t } = useTranslation()
  const { employee } = useAuth()

  if (!employee) return null
  if (employee.role !== 'owner') return null

  const open = async () => {
    try {
      const supported = await Linking.canOpenURL(COLLECTIONS_DASHBOARD_URL)
      if (!supported) {
        Alert.alert(t('common.error'), t('common.cannotOpenLink'))
        return
      }
      await Linking.openURL(COLLECTIONS_DASHBOARD_URL)
    } catch {
      Alert.alert(t('common.error'), t('common.cannotOpenLink'))
    }
  }

  return (
    <TouchableOpacity
      onPress={open}
      className="bg-white rounded-xl px-4 py-3 mb-4 flex-row items-center justify-between border border-ink-100 shadow-sm min-h-touch"
    >
      <View className="flex-row items-center gap-3 flex-1 pr-2">
        <View className="w-9 h-9 rounded-full bg-brand-50 items-center justify-center">
          <IndianRupee size={18} color={BRAND[600]} />
        </View>
        <View className="flex-1">
          <Text className="text-sm font-bold text-ink-900">{t('common.collectionsDashboard')}</Text>
          <Text className="text-xs text-ink-500 mt-0.5">{t('common.collectionsDashboardHint')}</Text>
        </View>
      </View>
      <ExternalLink size={16} color={BRAND[600]} />
    </TouchableOpacity>
  )
}

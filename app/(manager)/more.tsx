import React from 'react'
import { View, Text, ScrollView, TouchableOpacity } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { useLanguage } from '@/hooks/useLanguage'
import { Header } from '@/components/Header'
import { Card } from '@/components/Card'
import { Button } from '@/components/Button'
import { LoadingScreen } from '@/components/LoadingScreen'
import { UpdateAppLink } from '@/components/UpdateAppLink'
import { NotificationsMenuRow } from '@/components/NotificationsMenuRow'
import { TaskMenuRows } from '@/components/TaskMenuRows'
import { CountPill } from '@/components/CountPill'
import { useActionCountsStore } from '@/hooks/useAssignedTasks'
import { useHasCollectionsAccess } from '@/hooks/useCollectionsCallList'
import { removePushToken } from '@/lib/notifications'
import { LogOut, Globe, Briefcase, ChevronRight, FileText, Calendar, PhoneCall } from 'lucide-react-native'
import { BRAND } from '@/components/theme'
import { router } from 'expo-router'

export default function ManagerMore() {
  const { t } = useTranslation()
  const { employee, logout } = useAuth()
  const { language, toggleLanguage } = useLanguage(employee)
  const hasCollectionsAccess = useHasCollectionsAccess()
  const collectionsCount = useActionCountsStore(s => s.counts.collections_call_list)
  if (!employee) return <LoadingScreen />
  const handleLogout = async () => { if (employee) await removePushToken(employee.id); await logout() }
  return (
    <View className="flex-1 bg-ink-50">
      <Header empCode={employee.emp_code} role={employee.role} />
      <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 32 }}>
        <Card className="mb-4">
          <View className="flex-row items-center gap-4">
            <View className="w-16 h-16 bg-brand-50 rounded-full items-center justify-center"><Briefcase size={28} color={BRAND[600]} /></View>
            <View className="flex-1">
              <Text className="text-lg font-bold text-ink-900">{employee.name}</Text>
              <Text className="text-sm text-brand-600 font-semibold capitalize mt-0.5">{employee.role.replace(/_/g, ' ')}</Text>
              <Text className="text-xs font-mono text-ink-500 mt-0.5">{employee.emp_code}</Text>
            </View>
          </View>
        </Card>

        <TaskMenuRows group="manager" canAssign={true} />

        <NotificationsMenuRow group="manager" />

        {hasCollectionsAccess && (
          <TouchableOpacity onPress={() => router.push('/(manager)/collections-call-list')} className="mb-2 min-h-touch">
            <Card className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-3"><PhoneCall size={20} color={BRAND[600]} /><Text className="text-base text-ink-900">{t('collectionsCallList.menuLabel')}</Text></View>
              <View className="flex-row items-center gap-2"><CountPill count={collectionsCount} /><ChevronRight size={18} color="#9CA3AF" /></View>
            </Card>
          </TouchableOpacity>
        )}

        <TouchableOpacity onPress={() => router.push('/(manager)/payslips')} className="mb-2 min-h-touch">
          <Card className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3"><FileText size={20} color={BRAND[600]} /><Text className="text-base text-ink-900">{t('common.payslip')}</Text></View>
            <ChevronRight size={18} color="#9CA3AF" />
          </Card>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push('/(manager)/shifts')} className="mb-2 min-h-touch">
          <Card className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3"><Calendar size={20} color={BRAND[600]} /><Text className="text-base text-ink-900">{t('shiftAllocator.tab')}</Text></View>
            <ChevronRight size={18} color="#9CA3AF" />
          </Card>
        </TouchableOpacity>

        <TouchableOpacity onPress={toggleLanguage} className="mb-2 min-h-touch">
          <Card className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3"><Globe size={20} color={BRAND[600]} /><Text className="text-base text-ink-900">{t('common.language')}</Text></View>
            <View className="flex-row items-center gap-1">
              <Text className="text-sm text-ink-500">{language === 'hi' ? 'हिंदी' : 'English'}</Text>
              <ChevronRight size={16} color="#B9C0CC" />
            </View>
          </Card>
        </TouchableOpacity>

        <UpdateAppLink />
        <Button title="common.logout" onPress={handleLogout} variant="danger" size="lg" className="mt-4" icon={<LogOut size={20} color="white" />} />
      </ScrollView>
    </View>
  )
}

import React, { useState, useCallback } from 'react'
import { View, Text, ScrollView, Alert, Modal } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { useLanguage } from '@/hooks/useLanguage'
import { Header } from '@/components/Header'
import { Card } from '@/components/Card'
import { Button } from '@/components/Button'
import { LoadingScreen } from '@/components/LoadingScreen'
import { UpdateAppLink } from '@/components/UpdateAppLink'
import { useUnifiedNotifications } from '@/hooks/useAppNotifications'
import { CountPill } from '@/components/CountPill'
import { TaskMenuRows } from '@/components/TaskMenuRows'
import { removePushToken } from '@/lib/notifications'
import { router, useFocusEffect } from 'expo-router'
import {
  FileText, User, Bell, Globe, LogOut, ChevronRight, Wallet, QrCode, ClipboardList, CalendarClock
} from 'lucide-react-native'
import { TouchableOpacity } from 'react-native'
import { useActionCountsStore } from '@/hooks/useAssignedTasks'
import { useIsHalfDayCoffDecider } from '@/hooks/useHalfDayCoff'
import { useHasCollectionsAccess } from '@/hooks/useCollectionsCallList'
import { PhoneCall, MessageCircle, UserMinus } from 'lucide-react-native'

export default function WorkerMore() {
  const { t } = useTranslation()
  const { employee, logout } = useAuth()
  const { language, toggleLanguage } = useLanguage(employee)
  const [showLangModal, setShowLangModal] = useState(false)
  // Unread across old + new bell stores; re-fetched whenever this tab regains focus
  const { unreadCount, refresh: refreshBell } = useUnifiedNotifications()
  useFocusEffect(useCallback(() => { refreshBell() }, [refreshBell]))
  const isCoffDecider = useIsHalfDayCoffDecider()
  const halfdayCoffCount = useActionCountsStore(s => s.counts.halfday_coff)
  const hasCollectionsAccess = useHasCollectionsAccess()
  const collectionsCount = useActionCountsStore(s => s.counts.collections_call_list)

  if (!employee) return <LoadingScreen />

  const handleLogout = async () => {
    if (employee) await removePushToken(employee.id)
    await logout()
  }

  const menuItems = [
    { icon: <FileText size={20} color="#E65C00" />, label: 'common.payslip', onPress: () => router.push('/(worker)/payslips') },
    { icon: <User size={20} color="#E65C00" />, label: 'common.profile', onPress: () => router.push('/(worker)/profile') },
    { icon: <Bell size={20} color="#E65C00" />, label: 'common.notifications', count: unreadCount, onPress: () => router.push('/(worker)/notifications') },
    { icon: <Wallet size={20} color="#E65C00" />, label: 'common.advance', onPress: () => router.push('/(worker)/advance') },
    { icon: <QrCode size={20} color="#E65C00" />, label: 'worker.qrCheckIn', onPress: () => router.push('/(worker)/qr') },
    ...(employee.attendance_clerk_location ? [{ icon: <ClipboardList size={20} color="#E65C00" />, label: 'hrAdmin.puneAttendance', onPress: () => router.push('/(worker)/pune-attendance') }] : []),
    ...(employee.attendance_clerk_location ? [{ icon: <ClipboardList size={20} color="#E65C00" />, label: 'puneBulk.menuLabel', onPress: () => router.push('/(worker)/pune-bulk-attendance') }] : []),
    ...(isCoffDecider ? [{ icon: <CalendarClock size={20} color="#E65C00" />, label: 'halfDayCoff.menuLabel', count: halfdayCoffCount, onPress: () => router.push('/(worker)/halfday-coff') }] : []),
    ...(hasCollectionsAccess ? [{ icon: <PhoneCall size={20} color="#E65C00" />, label: 'collectionsCallList.menuLabel', count: collectionsCount, onPress: () => router.push('/(worker)/collections-call-list') }] : []),
    // Kajal (VFL1567) is `role='member'` (not `supervisor` — that was a
    // standing but never-live-verified assumption two earlier sessions
    // made; corrected 20 Dec 2026), so she routes here, never into
    // `(supervisor)`. These two mirror the bridge already built there for
    // her (which stays, forward-compatible if her role is ever corrected)
    // but THIS copy is the one her real device actually renders.
    ...(employee.emp_code === 'VFL1567' ? [{ icon: <MessageCircle size={20} color="#E65C00" />, label: 'hrHelp.menuLabel', onPress: () => router.push('/(worker)/hr-help') }] : []),
    ...(employee.emp_code === 'VFL1567' ? [{ icon: <UserMinus size={20} color="#E65C00" />, label: 'payroll.exitTitle', onPress: () => router.push('/(worker)/employee-exit') }] : []),
    { icon: <Globe size={20} color="#E65C00" />, label: 'common.language', onPress: () => setShowLangModal(true), value: language === 'hi' ? 'हिंदी' : 'English' },
  ]

  return (
    <View className="flex-1 bg-ink-50">
      <Header empCode={employee.emp_code} role={employee.role} />
      <ScrollView className="flex-1 p-4">
        <Card className="mb-4">
          <View className="flex-row items-center gap-4">
            <View className="w-16 h-16 bg-brand-100 rounded-full items-center justify-center">
              <User size={28} color="#E65C00" />
            </View>
            <View>
              <Text className="text-lg font-bold text-ink-900">{employee.name}</Text>
              <Text className="text-sm text-ink-500">{employee.emp_code}</Text>
              <Text className="text-sm text-brand-600 capitalize">{employee.role}</Text>
            </View>
          </View>
        </Card>

        <TaskMenuRows group="worker" canAssign={false} />

        <View className="bg-white rounded-xl shadow-sm border border-ink-100 overflow-hidden">
          {menuItems.map((item, index) => (
            <TouchableOpacity
              key={index}
              onPress={item.onPress}
              className={`p-4 flex-row items-center justify-between ${
                index < menuItems.length - 1 ? 'border-b border-ink-100' : ''
              }`}
            >
              <View className="flex-row items-center gap-3 flex-1">
                {item.icon}
                <Text className="text-base text-ink-900 flex-1" numberOfLines={2}>{t(item.label)}</Text>
              </View>
              <View className="flex-row items-center gap-2">
                {'count' in item ? <CountPill count={item.count as number} /> : null}
                {item.value && <Text className="text-sm text-ink-500">{item.value}</Text>}
                <ChevronRight size={18} color="#9CA3AF" />
              </View>
            </TouchableOpacity>
          ))}
        </View>

        <View className="mt-4">
          <UpdateAppLink />
        </View>

        <Button
          title="common.logout"
          onPress={handleLogout}
          variant="danger"
          size="lg"
          className="mt-4"
          icon={<LogOut size={20} color="white" />}
        />
      </ScrollView>

      <Modal visible={showLangModal} transparent animationType="fade">
        <View className="flex-1 bg-black/50 justify-center items-center px-6">
          <View className="bg-white rounded-2xl p-6 w-full max-w-sm">
            <Text className="text-lg font-bold text-ink-900 mb-4">{t('common.language')}</Text>
            <TouchableOpacity
              onPress={() => { toggleLanguage(); setShowLangModal(false); }}
              className="p-4 rounded-lg bg-ink-50 mb-2"
            >
              <Text className="text-base text-ink-900">{language === 'hi' ? 'Switch to English' : 'हिंदी में बदलें'}</Text>
            </TouchableOpacity>
            <Button title="common.close" onPress={() => setShowLangModal(false)} variant="ghost" />
          </View>
        </View>
      </Modal>
    </View>
  )
}

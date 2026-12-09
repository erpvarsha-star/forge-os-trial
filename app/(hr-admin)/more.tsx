import React from 'react'
import { View, Text, ScrollView, TouchableOpacity } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useRouter } from 'expo-router'
import { useAuth } from '@/hooks/useAuth'
import { useLanguage } from '@/hooks/useLanguage'
import { Header } from '@/components/Header'
import { Card } from '@/components/Card'
import { Button } from '@/components/Button'
import { LoadingScreen } from '@/components/LoadingScreen'
import { UpdateAppLink } from '@/components/UpdateAppLink'
import { CountPill } from '@/components/CountPill'
import { useActionCountsStore } from '@/hooks/useAssignedTasks'
import { NotificationsMenuRow } from '@/components/NotificationsMenuRow'
import { TaskMenuRows } from '@/components/TaskMenuRows'
import { removePushToken } from '@/lib/notifications'
import { LogOut, Globe, Settings, ChevronRight, AlertCircle, CreditCard, Users, Eye, Clock, CheckSquare, FileText, Table2, IndianRupee, UtensilsCrossed, Percent, UserMinus, AlertTriangle, MapPin, ClipboardCheck, FileSpreadsheet, Landmark, CalendarClock, MessageCircle } from 'lucide-react-native'
import { router } from 'expo-router'
import { BRAND, INK } from '@/components/theme'

export default function HRAdminMore() {
  const { t } = useTranslation()
  const router = useRouter()
  const { employee, logout } = useAuth()
  const { language, toggleLanguage } = useLanguage(employee)
  const approvalsCount = useActionCountsStore(s => s.counts.approvals)
  const halfdayCoffCount = useActionCountsStore(s => s.counts.halfday_coff)
  if (!employee) return <LoadingScreen />
  const handleLogout = async () => { if (employee) await removePushToken(employee.id); await logout() }

  const links = [
    { key: 'approvals', label: t('common.approvals'), icon: <CheckSquare size={20} color={INK[500]} />, path: '/(hr-admin)/approvals' },
    { key: 'payroll-run', label: t('payroll.menuLabel'), icon: <IndianRupee size={20} color={INK[500]} />, path: '/(hr-admin)/payroll-run' },
    { key: 'statutory-reports', label: t('statutory.title'), icon: <FileSpreadsheet size={20} color={INK[500]} />, path: '/(hr-admin)/statutory-reports' },
    { key: 'payroll-feeds', label: t('payroll.feedsMenuLabel'), icon: <UtensilsCrossed size={20} color={INK[500]} />, path: '/(hr-admin)/payroll-feeds' },
    { key: 'payroll-rates', label: t('payroll.ratesMenuLabel'), icon: <Percent size={20} color={INK[500]} />, path: '/(hr-admin)/payroll-rates' },
    { key: 'employee-exit', label: t('payroll.exitMenuLabel'), icon: <UserMinus size={20} color={INK[500]} />, path: '/(hr-admin)/employee-exit' },
    { key: 'payroll-warnings', label: t('payroll.warnMenuLabel'), icon: <AlertTriangle size={20} color={INK[500]} />, path: '/(hr-admin)/payroll-warnings' },
    { key: 'pune-attendance', label: t('hrAdmin.puneAttendance'), icon: <MapPin size={20} color={INK[500]} />, path: '/(hr-admin)/pune-attendance' },
    { key: 'missing-data', label: t('hrAdmin.missingData'), icon: <AlertCircle size={20} color={INK[500]} />, path: '/(hr-admin)/missing-data' },
    { key: 'advance-ledger', label: t('hrAdmin.advanceLedger'), icon: <CreditCard size={20} color={INK[500]} />, path: '/(hr-admin)/advance-ledger' },
    { key: 'new-employee-flow', label: t('hrAdmin.newEmployeeFlow'), icon: <Users size={20} color={INK[500]} />, path: '/(hr-admin)/new-employee-flow' },
    { key: 'onboarding', label: t('onboarding.menuLabel'), icon: <ClipboardCheck size={20} color={INK[500]} />, path: '/(hr-admin)/onboarding' },
    { key: 'bank-details', label: t('bankDetails.menuLabel'), icon: <Landmark size={20} color={INK[500]} />, path: '/(hr-admin)/bank-details' },
    { key: 'halfday-coff', label: t('halfDayCoff.menuLabel'), icon: <CalendarClock size={20} color={INK[500]} />, path: '/(hr-admin)/halfday-coff' },
    { key: 'late-review', label: t('reports.lateComersReview'), icon: <Clock size={20} color={INK[500]} />, path: '/(hr-admin)/late-review' },
    { key: 'payslips', label: t('common.payslip'), icon: <FileText size={20} color={INK[500]} />, path: '/(hr-admin)/payslips' },
    { key: 'shift-summary', label: t('shiftCheckinSummary.tab'), icon: <Table2 size={20} color={INK[500]} />, path: '/(hr-admin)/shift-summary' },
  ] as const

  return (
    <View className="flex-1 bg-ink-50">
      <Header empCode={employee.emp_code} role={employee.role} />
      <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 32 }}>
        <Card className="mb-4">
          <View className="flex-row items-center gap-4">
            <View className="w-16 h-16 bg-brand-50 rounded-full items-center justify-center"><Settings size={28} color={BRAND[600]} /></View>
            <View className="flex-1">
              <Text className="text-lg font-bold text-ink-900">{employee.name}</Text>
              <Text className="text-sm text-brand-600 font-semibold capitalize mt-0.5">{employee.role.replace(/_/g, ' ')}</Text>
              <Text className="text-xs font-mono text-ink-500 mt-0.5">{employee.emp_code}</Text>
            </View>
          </View>
        </Card>

        <TaskMenuRows group="hr-admin" canAssign={true} teamTasksIsTab />

        <TouchableOpacity onPress={() => router.push('/(hr-admin)/hr-help')} className="mb-2 min-h-touch">
          <Card className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3"><MessageCircle size={20} color={BRAND[600]} /><Text className="text-base text-ink-900">{t('hrHelp.menuLabel')}</Text></View>
            <ChevronRight size={18} color="#9CA3AF" />
          </Card>
        </TouchableOpacity>

        <NotificationsMenuRow group="hr-admin" />

        <Text className="text-xs font-semibold uppercase tracking-wider text-ink-400 mb-2">{t('common.quickActions')}</Text>
        {links.map(link => (
          <TouchableOpacity key={link.key} onPress={() => router.push(link.path as any)} className="mb-2 min-h-touch">
            <Card className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-3">{link.icon}<Text className="text-base text-ink-900">{link.label}</Text></View>
              <View className="flex-row items-center gap-2">
                {link.key === 'approvals' ? <CountPill count={approvalsCount} /> : null}
                {link.key === 'halfday-coff' ? <CountPill count={halfdayCoffCount} /> : null}
                <ChevronRight size={16} color="#B9C0CC" />
              </View>
            </Card>
          </TouchableOpacity>
        ))}

        <TouchableOpacity onPress={toggleLanguage} className="mb-2 mt-2 min-h-touch">
          <Card className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3"><Globe size={20} color={BRAND[600]} /><Text className="text-base text-ink-900">{t('common.language')}</Text></View>
            <View className="flex-row items-center gap-1">
              <Text className="text-sm text-ink-500">{language === 'hi' ? 'हिंदी' : 'English'}</Text>
              <ChevronRight size={16} color="#B9C0CC" />
            </View>
          </Card>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push('/view-as')} className="mb-2 min-h-touch">
          <Card className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3"><Eye size={20} color={BRAND[600]} /><Text className="text-base text-ink-900">{t('viewAs.title')}</Text></View>
            <ChevronRight size={18} color="#9CA3AF" />
          </Card>
        </TouchableOpacity>

        <UpdateAppLink />
        <Button title="common.logout" onPress={handleLogout} variant="danger" size="lg" className="mt-4" icon={<LogOut size={20} color="white" />} />
      </ScrollView>
    </View>
  )
}

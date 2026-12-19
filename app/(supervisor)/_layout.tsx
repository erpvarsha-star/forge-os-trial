import { Tabs } from 'expo-router'
import { RoleGate } from '@/components/RoleGate'
import { useTaskBadgeSync } from '@/hooks/useAssignedTasks'
import { useTranslation } from 'react-i18next'
import { BarChart3, Users, ClipboardList, CheckCircle, ClipboardCheck, MoreHorizontal } from 'lucide-react-native'

export default function SupervisorLayout() {
  const { t } = useTranslation()
  // One badge sync per layout (not per screen) — drives the More tab count.
  const badges = useTaskBadgeSync('supervisor')
  return (
    <RoleGate allow={['supervisor']}>
  <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#E65C00', tabBarInactiveTintColor: '#9CA3AF', tabBarStyle: { paddingBottom: 8, height: 64 } }}>
        <Tabs.Screen name="dashboard" options={{ title: t('common.dashboard'), tabBarIcon: ({ color }) => <BarChart3 size={22} color={color} /> }} />
        <Tabs.Screen name="team" options={{ title: t('common.team'), tabBarIcon: ({ color }) => <Users size={22} color={color} /> }} />
        <Tabs.Screen name="tasks" options={{ title: t('common.tasks'), tabBarIcon: ({ color }) => <ClipboardList size={22} color={color} /> }} />
        <Tabs.Screen name="approvals" options={{ title: t('common.approvals'), tabBarIcon: ({ color }) => <CheckCircle size={22} color={color} /> }} />
        <Tabs.Screen name="forms" options={{ title: t('forms.tab'), tabBarIcon: ({ color }) => <ClipboardCheck size={22} color={color} /> }} />
        <Tabs.Screen name="more" options={{ tabBarBadge: badges.more, title: t('common.more'), tabBarIcon: ({ color }) => <MoreHorizontal size={22} color={color} /> }} />
        <Tabs.Screen name="shift-report" options={{ href: null }} />
        <Tabs.Screen name="casual-workers" options={{ href: null }} />
        <Tabs.Screen name="5s-verify" options={{ href: null }} />
        <Tabs.Screen name="leave" options={{ href: null }} />
        <Tabs.Screen name="advance" options={{ href: null }} />
        <Tabs.Screen name="payslips" options={{ href: null }} />
        <Tabs.Screen name="payslip" options={{ href: null }} />
        <Tabs.Screen name="shifts" options={{ href: null }} />
        <Tabs.Screen name="my-tasks" options={{ href: null }} />
        <Tabs.Screen name="team-tasks" options={{ href: null }} />
        <Tabs.Screen name="notifications" options={{ href: null }} />
        <Tabs.Screen name="hr-help" options={{ href: null }} />
        <Tabs.Screen name="employee-exit" options={{ href: null }} />
      </Tabs>
    </RoleGate>
  )
}

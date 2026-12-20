import { Tabs } from 'expo-router'
import { RoleGate } from '@/components/RoleGate'
import { useTaskBadgeSync } from '@/hooks/useAssignedTasks'
import { useTranslation } from 'react-i18next'
import { Home, Calendar, Trophy, ClipboardCheck, MoreHorizontal } from 'lucide-react-native'

export default function WorkerLayout() {
  const { t } = useTranslation()
  // One badge sync per layout (not per screen) — drives the More tab count.
  const badges = useTaskBadgeSync('worker')

  return (
    <RoleGate allow={['member']}>
  <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#E65C00',
          tabBarInactiveTintColor: '#9CA3AF',
          tabBarStyle: { paddingBottom: 8, height: 64 },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: t('common.home'),
            tabBarIcon: ({ color }) => <Home size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="attendance"
          options={{
            title: t('common.attendance'),
            tabBarIcon: ({ color }) => <Calendar size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="score"
          options={{
            title: t('common.score'),
            tabBarIcon: ({ color }) => <Trophy size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="forms"
          options={{
            title: t('forms.tab'),
            tabBarIcon: ({ color }) => <ClipboardCheck size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="more"
          options={{
            tabBarBadge: badges.more, title: t('common.more'),
            tabBarIcon: ({ color }) => <MoreHorizontal size={22} color={color} />,
          }}
        />
        {/* Hidden screens — navigated to programmatically */}
        <Tabs.Screen name="leave" options={{ href: null }} />
        <Tabs.Screen name="advance" options={{ href: null }} />
        <Tabs.Screen name="payslip" options={{ href: null }} />
        <Tabs.Screen name="payslips" options={{ href: null }} />
        <Tabs.Screen name="5s" options={{ href: null }} />
        <Tabs.Screen name="observation" options={{ href: null }} />
        <Tabs.Screen name="notifications" options={{ href: null }} />
        <Tabs.Screen name="qr" options={{ href: null }} />
        <Tabs.Screen name="profile" options={{ href: null }} />
        <Tabs.Screen name="my-tasks" options={{ href: null }} />
        <Tabs.Screen name="pune-attendance" options={{ href: null }} />
        <Tabs.Screen name="pune-bulk-attendance" options={{ href: null }} />
        <Tabs.Screen name="halfday-coff" options={{ href: null }} />
        <Tabs.Screen name="collections-call-list" options={{ href: null }} />
        <Tabs.Screen name="hr-help" options={{ href: null }} />
        <Tabs.Screen name="employee-exit" options={{ href: null }} />
      </Tabs>
    </RoleGate>
  )
}

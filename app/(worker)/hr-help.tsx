import React, { useState, useEffect, useRef, useCallback } from 'react'
import { View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Switch } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { Header } from '@/components/Header'
import { Card } from '@/components/Card'
import { LoadingScreen } from '@/components/LoadingScreen'
import { supabase } from '@/lib/supabase'
import { MessageCircle, Send, AlertTriangle } from 'lucide-react-native'
import { BRAND } from '@/components/theme'

interface Escalation {
  id: string
  created_at: string
  question: string
  tier: 'investigate' | 'decide'
  status: 'open' | 'answered' | 'escalated'
  resolution: string | null
  urgent: boolean
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

function TierBadge({ tier }: { tier: Escalation['tier'] }) {
  const { t } = useTranslation()
  const isInvestigate = tier === 'investigate'
  return (
    <View className={`px-2 py-0.5 rounded-full ${isInvestigate ? 'bg-blue-100' : 'bg-amber-100'}`}>
      <Text className={`text-xs font-semibold ${isInvestigate ? 'text-blue-700' : 'text-amber-700'}`}>
        {isInvestigate ? t('hrHelp.tierInvestigate') : t('hrHelp.tierDecide')}
      </Text>
    </View>
  )
}

function StatusBadge({ status }: { status: Escalation['status'] }) {
  const { t } = useTranslation()
  const colorMap = { open: 'bg-yellow-100 text-yellow-700', answered: 'bg-green-100 text-green-700', escalated: 'bg-orange-100 text-orange-700' }
  const labelMap = { open: t('hrHelp.statusOpen'), answered: t('hrHelp.statusAnswered'), escalated: t('hrHelp.statusEscalated') }
  return (
    <View className={`px-2 py-0.5 rounded-full ${colorMap[status].split(' ')[0]}`}>
      <Text className={`text-xs font-semibold ${colorMap[status].split(' ')[1]}`}>{labelMap[status]}</Text>
    </View>
  )
}

export default function HrHelp() {
  const { t } = useTranslation()
  const { employee } = useAuth()
  const [escalations, setEscalations] = useState<Escalation[]>([])
  const [loading, setLoading] = useState(true)
  const [question, setQuestion] = useState('')
  const [urgent, setUrgent] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const scrollRef = useRef<ScrollView>(null)

  const fetchEscalations = useCallback(async () => {
    const { data } = await supabase
      .from('hr_help_escalations')
      .select('id, created_at, question, tier, status, resolution, urgent')
      .order('created_at', { ascending: false })
      .limit(50)
    if (data) setEscalations(data as Escalation[])
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchEscalations()
    const interval = setInterval(() => {
      fetchEscalations()
    }, 30000)
    return () => clearInterval(interval)
  }, [fetchEscalations])

  const handleSend = async () => {
    if (!question.trim() || sending) return
    setSending(true)
    setSendError(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('Not authenticated')

      const res = await fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/hr-help-chatbot?action=submit`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ question: question.trim(), urgent }),
        }
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Unknown error' }))
        throw new Error(err.error || 'Server error')
      }
      setQuestion('')
      setUrgent(false)
      await fetchEscalations()
      setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 100)
    } catch (err: unknown) {
      setSendError(err instanceof Error ? err.message : t('hrHelp.errorSend'))
    } finally {
      setSending(false)
    }
  }

  if (!employee) return <LoadingScreen />

  return (
    <View className="flex-1 bg-ink-50">
      <Header empCode={employee.emp_code} role={employee.role} />
      <View className="px-4 pt-3 pb-2 flex-row items-center gap-2">
        <MessageCircle size={20} color={BRAND[600]} />
        <Text className="text-lg font-bold text-ink-900">{t('hrHelp.title')}</Text>
      </View>
      <Text className="px-4 pb-2 text-sm text-ink-500">{t('hrHelp.subtitle')}</Text>

      {loading ? (
        <View className="flex-1 items-center justify-center"><ActivityIndicator color={BRAND[600]} /></View>
      ) : (
        <ScrollView ref={scrollRef} className="flex-1 px-4" contentContainerStyle={{ paddingBottom: 16 }}>
          {escalations.length === 0 ? (
            <Card className="items-center py-8">
              <MessageCircle size={32} color="#9CA3AF" />
              <Text className="text-base font-semibold text-ink-700 mt-3">{t('hrHelp.emptyTitle')}</Text>
              <Text className="text-sm text-ink-500 mt-1 text-center px-4">{t('hrHelp.emptySubtitle')}</Text>
            </Card>
          ) : (
            escalations.map(item => (
              <Card key={item.id} className="mb-3">
                <View className="flex-row items-start justify-between gap-2 mb-1">
                  <View className="flex-row gap-2 flex-wrap flex-1">
                    <TierBadge tier={item.tier} />
                    <StatusBadge status={item.status} />
                    {item.urgent && (
                      <View className="flex-row items-center gap-1 bg-red-100 px-2 py-0.5 rounded-full">
                        <AlertTriangle size={10} color="#DC2626" />
                        <Text className="text-xs font-semibold text-red-700">{t('hrHelp.urgent')}</Text>
                      </View>
                    )}
                  </View>
                  <Text className="text-xs text-ink-400 shrink-0">{timeAgo(item.created_at)}</Text>
                </View>
                <Text className="text-sm font-semibold text-ink-900 mt-1">{item.question}</Text>
                {item.resolution ? (
                  <View className="mt-2 bg-green-50 rounded-lg p-3">
                    <Text className="text-sm text-ink-700">{item.resolution}</Text>
                  </View>
                ) : item.status === 'open' ? (
                  <Text className="text-xs text-ink-400 mt-2 italic">
                    {item.tier === 'investigate' ? 'Looking up data...' : 'Pending your decision'}
                  </Text>
                ) : null}
              </Card>
            ))
          )}
        </ScrollView>
      )}

      <View className="px-4 pt-3 pb-6 bg-white border-t border-ink-100">
        {sendError && (
          <Text className="text-xs text-red-600 mb-2">{sendError}</Text>
        )}
        <View className="flex-row items-center gap-2 mb-2">
          <Switch
            value={urgent}
            onValueChange={setUrgent}
            trackColor={{ false: '#E5E7EB', true: '#FEE2E2' }}
            thumbColor={urgent ? '#DC2626' : '#9CA3AF'}
          />
          <Text className="text-xs text-ink-600">{t('hrHelp.urgent')}</Text>
        </View>
        <View className="flex-row gap-2">
          <TextInput
            className="flex-1 bg-ink-50 border border-ink-200 rounded-xl px-3 py-2 text-sm text-ink-900"
            placeholder={t('hrHelp.placeholder')}
            value={question}
            onChangeText={setQuestion}
            multiline
            numberOfLines={2}
            style={{ maxHeight: 80 }}
            editable={!sending}
          />
          <TouchableOpacity
            onPress={handleSend}
            disabled={!question.trim() || sending}
            className={`w-11 h-11 rounded-xl items-center justify-center ${!question.trim() || sending ? 'bg-ink-200' : 'bg-brand-600'}`}
          >
            {sending
              ? <ActivityIndicator color="white" size="small" />
              : <Send size={18} color="white" />
            }
          </TouchableOpacity>
        </View>
      </View>
    </View>
  )
}

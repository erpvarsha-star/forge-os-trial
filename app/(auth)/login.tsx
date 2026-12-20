import React, { useState, useEffect } from 'react'
import { View, Text, ScrollView, KeyboardAvoidingView, Platform } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { LoadingScreen } from '@/components/LoadingScreen'
import { BrandLogo } from '@/components/BrandLogo'
import { APP_CONFIG } from '@/lib/config'
import { router } from 'expo-router'

/**
 * Employee code (or mobile number) + PIN login.
 *
 * Replaces Phone OTP, which requires an SMS provider and — for Indian numbers
 * — TRAI DLT registration. The OTP screen is preserved verbatim at
 * login-otp.tsx.bak (a .bak extension so expo-router does not route it) and
 * can be restored if PIN sharing becomes a problem; see
 * scripts/PATCH_10_pin_auth_11Aug2026.sql for the rollback notes.
 */
export default function LoginScreen() {
  const { t } = useTranslation()
  const { isLoading, isAuthenticated, employee, loadError, signInWithPin } = useAuth()
  const [identifier, setIdentifier] = useState('')
  const [pin, setPin] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [errorDetail, setErrorDetail] = useState('')

  useEffect(() => {
    if (!isAuthenticated || !employee) return
    // Employees still on their derived starting PIN must replace it before
    // reaching any real screen — those PINs are derived from emp_code and are
    // therefore guessable by anyone who has seen an ID card.
    if (employee.must_change_pin) {
      router.replace('/(auth)/change-pin')
    } else {
      router.replace('/')
    }
  }, [isAuthenticated, employee])

  if (isLoading) return <LoadingScreen />

  const handleLogin = async () => {
    setError('')
    setErrorDetail('')

    if (!identifier.trim()) {
      setError(t('auth.enterIdentifier'))
      return
    }
    if (!/^\d{6}$/.test(pin)) {
      setError(t('auth.invalidPin'))
      return
    }

    setIsSubmitting(true)
    const { error: signInError } = await signInWithPin(identifier, pin)

    if (signInError) {
      // Only BAD_PIN (a genuine credential rejection) says "Incorrect PIN".
      // Any other failure shows its raw status/code underneath, so a report
      // from the floor carries the real reason instead of a misleading one.
      const detail = 'detail' in signInError ? (signInError as { detail?: string }).detail : undefined
      setErrorDetail(signInError.message === 'BAD_PIN' ? '' : detail ?? '')
      setError(
        signInError.message === 'NOT_FOUND'
          ? t('auth.notRegistered')
          : signInError.message === 'CONNECTION_ERROR'
          ? t('auth.connectionError')
          : signInError.message === 'AUTH_ERROR'
          ? t('auth.loginFailed')
          : t('auth.wrongPin')
      )
      setIsSubmitting(false)
      return
    }

    // Push registration now happens in useAuth's loadEmployee (fired by the
    // onAuthStateChange listener right after signInWithPin resolves above),
    // not here — it needs employee.id (push_tokens.user_id references
    // employees, not auth.users), and loadEmployee already has that loaded.
    // Also means it re-registers on every app launch for an already-logged-
    // in session, not just a fresh login. See useAuth.ts for the full story.

    setIsSubmitting(false)
    // Redirect is handled by the isAuthenticated effect above, which also
    // routes first-time users to the change-PIN screen.
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-white"
    >
      <ScrollView className="flex-1" contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View className="flex-1 items-center justify-center px-6 py-12">
          <BrandLogo size="lg" />

          <Text className="text-2xl font-bold text-ink-900 mb-1 mt-6">{APP_CONFIG.appName}</Text>
          <Text className="text-sm text-ink-500 mb-8">{APP_CONFIG.companyName}</Text>

          <Text className="text-xl font-bold text-ink-900 mb-6">{t('auth.loginTitle')}</Text>

          <View className="w-full max-w-sm">
            <Input
              label={t('auth.identifierLabel')}
              value={identifier}
              onChangeText={setIdentifier}
              placeholder={t('auth.identifierHint')}
              className="mb-4"
            />

            <Input
              label={t('auth.pinLabel')}
              value={pin}
              onChangeText={(v: string) => setPin(v.replace(/\D/g, '').slice(0, 6))}
              placeholder={t('auth.pinHint')}
              keyboardType="numeric"
              secureTextEntry
              maxLength={6}
              className="mb-4"
            />

            {!!error && (
              <View className="mb-3">
                <Text className="text-sm text-red-600">{error}</Text>
                {!!errorDetail && <Text className="text-xs text-ink-400 mt-1">{errorDetail}</Text>}
              </View>
            )}

            {/* Credentials were accepted but the employee record could not be
                loaded — a backend/RLS problem, not something the employee can
                fix by retrying. Show it rather than stalling silently, and
                include the raw reason so it can be reported to whoever can
                actually fix it. */}
            {!error && loadError === 'DEVICE_TAKEN' && (
              <View className="mb-3 bg-red-50 rounded-xl p-3">
                <Text className="text-sm font-semibold text-red-700">{t('auth.deviceTaken')}</Text>
              </View>
            )}
            {!error && !!loadError && loadError !== 'DEVICE_TAKEN' && (
              <View className="mb-3">
                <Text className="text-sm text-red-600">{t('auth.profileLoadFailed')}</Text>
                <Text className="text-xs text-ink-400 mt-1">{loadError}</Text>
              </View>
            )}

            <Button
              title="auth.login"
              onPress={handleLogin}
              size="lg"
              loading={isSubmitting}
              disabled={isSubmitting}
            />

            <Text className="text-xs text-ink-400 text-center mt-6">
              {t('auth.pinHelp')}
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

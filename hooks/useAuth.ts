import { useEffect, useState } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { Employee } from '@/types'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { router } from 'expo-router'
import { registerForPushNotificationsAsync } from '@/lib/notifications'
import { getDeviceId } from '@/lib/deviceId'

interface AuthState {
  session: any | null
  employee: Employee | null
  isLoading: boolean
  isAuthenticated: boolean
  /**
   * Why the signed-in session could not be turned into an employee. Surfaced
   * so a backend failure can never again present as a silent dead end: the
   * RLS recursion bug fixed by PATCH_11 left users authenticated but with no
   * employee row, and because this error was swallowed the login screen just
   * sat there showing nothing at all.
   */
  loadError: string | null
}

/**
 * Turns whatever the employee typed — an employee code or a mobile number —
 * into the synthetic email their Supabase auth user was provisioned with
 * (see scripts/PATCH_10_pin_auth_11Aug2026.sql).
 *
 * The lookup has to happen while still signed out, and RLS correctly hides the
 * employees table from anonymous callers, so this goes through the
 * SECURITY DEFINER resolver that returns only the email string.
 *
 * Returns a discriminated result rather than `string | null` so the RPC call
 * itself failing (network blip, timeout, permission error) is never confused
 * with the RPC genuinely returning no match — the two used to collapse into
 * the same `null` and both surfaced to the user as "not registered", sending
 * HR on a wild goose chase for an account that was actually fine.
 */
type ResolveIdentifierResult =
  | { status: 'ok'; email: string }
  | { status: 'not_found' }
  | { status: 'rpc_error' }

async function resolveIdentifier(identifier: string): Promise<ResolveIdentifierResult> {
  const { data, error } = await supabase.rpc('resolve_login_identifier', {
    identifier: identifier.trim(),
  })
  if (error) return { status: 'rpc_error' }
  if (!data) return { status: 'not_found' }
  return { status: 'ok', email: data as string }
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    session: null,
    employee: null,
    isLoading: true,
    isAuthenticated: false,
    loadError: null,
  })

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user?.id) {
        await loadEmployee(session.user.id)
      } else {
        setState(s => ({ ...s, isLoading: false }))
      }
    }

    init()

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.id) {
        loadEmployee(session.user.id)
      } else {
        setState({ session: null, employee: null, isLoading: false, isAuthenticated: false, loadError: null })
      }
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  /**
   * Loads the employee row for a signed-in auth user.
   *
   * Keyed on auth_user_id, not phone: PIN login issues a JWT with no phone
   * claim at all, and roughly a third of employees have no phone number in the
   * database in the first place (see CLAUDE.md — VFL1527 is deliberately NULL
   * and only ~96 of 120 got numbers in PATCH_03), so phone was never a
   * workable identity key for everyone.
   */
  const loadEmployee = async (authUserId: string) => {
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('auth_user_id', authUserId)
      .single()

    if (error || !data) {
      // Signed in, but no employee row came back. Never fail silently here —
      // the user has valid credentials and would otherwise be left staring at
      // an unchanged login screen with nothing to report to anyone.
      console.warn('loadEmployee failed', error)
      setState(s => ({
        ...s,
        isLoading: false,
        isAuthenticated: false,
        loadError: error?.message ?? 'NO_EMPLOYEE_ROW',
      }))
      return
    }

    const employee = data as Employee

    // Device lock: one device ↔ one employee. register_device() is a
    // SECURITY DEFINER function — it upserts if the device is new or already
    // this employee's, and returns allowed=false if it belongs to someone else.
    // Fail open on any RPC error (network drop, first-time migration not yet
    // run) so a backend issue never permanently locks a legitimate employee out.
    const deviceId = await getDeviceId()
    const { data: deviceCheck, error: deviceError } = await supabase.rpc('register_device', {
      p_device_id: deviceId,
    })
    if (!deviceError && deviceCheck?.allowed === false) {
      await supabase.auth.signOut()
      await AsyncStorage.removeItem('employee')
      setState(s => ({
        ...s,
        isLoading: false,
        isAuthenticated: false,
        loadError: 'DEVICE_TAKEN',
      }))
      return
    }

    await AsyncStorage.setItem('employee', JSON.stringify(employee))

    setState({
      session: await supabase.auth.getSession().then(r => r.data.session),
      employee,
      isLoading: false,
      isAuthenticated: true,
      loadError: null,
    })

    // Non-throwing fire-and-forget: push is a nice-to-have, never a login blocker.
    registerForPushNotificationsAsync(employee.id)
  }

  /**
   * Employee code (or mobile number) + PIN.
   *
   * The PIN is the password on a real Supabase auth user, so sessions, refresh
   * and JWT handling are all stock Supabase rather than anything hand-rolled.
   */
  const signInWithPin = async (identifier: string, pin: string) => {
    const resolved = await resolveIdentifier(identifier)
    if (resolved.status === 'rpc_error') {
      return { error: { message: 'CONNECTION_ERROR' } as { message: string } }
    }
    if (resolved.status === 'not_found') {
      return { error: { message: 'NOT_FOUND' } as { message: string } }
    }

    const { error } = await supabase.auth.signInWithPassword({ email: resolved.email, password: pin })
    if (error) {
      // Only a genuine credential rejection may be reported as "Incorrect PIN".
      // Every failure used to collapse into BAD_PIN, so a network drop, a
      // rate-limit or any other GoTrue error looked exactly like a wrong PIN —
      // VFL5467's login took 4 sessions to diagnose partly because of this
      // (20 Dec 2026). Anything else now shows its real status/code on screen
      // so the next report is self-diagnosing.
      const code = error.code
      const detail = `${error.status ?? 'no-status'} ${code ?? error.name}`
      console.warn('signInWithPassword failed', detail, error.message)
      if (code === 'invalid_credentials' || (error.status === 400 && /invalid login credentials/i.test(error.message))) {
        return { error: { message: 'BAD_PIN', detail } as { message: string; detail?: string } }
      }
      if (isAuthRetryableFetchError(error) || !error.status) {
        return { error: { message: 'CONNECTION_ERROR', detail } as { message: string; detail?: string } }
      }
      return { error: { message: 'AUTH_ERROR', detail } as { message: string; detail?: string } }
    }
    return { error: null }
  }

  /** Sets a new PIN, then clears must_change_pin for this employee only. */
  const changePin = async (newPin: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPin })
    if (error) return { error }

    // SECURITY DEFINER function rather than a direct update: an RLS policy
    // permissive enough to let employees update their own row would also let
    // them edit their own role, salary or supervisor_id.
    const { error: rpcError } = await supabase.rpc('mark_pin_changed')
    if (rpcError) return { error: rpcError }

    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user?.id) await loadEmployee(session.user.id)
    return { error: null }
  }

  // ---------------------------------------------------------------------
  // Phone OTP — retained as the fallback login mechanism, deliberately not
  // deleted. Unused while PIN login is active. See PATCH_10's rollback notes
  // and app/(auth)/login-otp.tsx.bak for the original screen.
  // ---------------------------------------------------------------------
  const signInWithOtp = async (phone: string) => {
    const { error } = await supabase.auth.signInWithOtp({ phone: `+91${phone}` })
    return { error }
  }

  const verifyOtp = async (phone: string, token: string) => {
    const { data, error } = await supabase.auth.verifyOtp({
      phone: `+91${phone}`,
      token,
      type: 'sms',
    })

    if (!error && data.session) {
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        await supabase
          .from('employees')
          .update({ auth_user_id: session.user.id })
          .eq('phone', `+91${phone}`)
      }
    }

    return { data, error }
  }

  const logout = async () => {
    await supabase.auth.signOut()
    await AsyncStorage.removeItem('employee')
    setState({ session: null, employee: null, isLoading: false, isAuthenticated: false, loadError: null })
    router.replace('/(auth)/login')
  }

  return { ...state, signInWithPin, changePin, signInWithOtp, verifyOtp, logout, loadEmployee }
}

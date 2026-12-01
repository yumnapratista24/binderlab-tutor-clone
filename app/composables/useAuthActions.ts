import type { EmailOtpType } from '@supabase/supabase-js'
import { classifyAuthError, type AuthErrorKind } from '~/lib/auth/validation'

export type AuthResult = { ok: true } | { ok: false, kind: AuthErrorKind }

const OTP_TYPES: readonly EmailOtpType[] = ['signup', 'invite', 'magiclink', 'recovery', 'email_change', 'email']

export function otpTypeFrom(raw: unknown): EmailOtpType {
  const v = Array.isArray(raw) ? raw[0] : raw
  return OTP_TYPES.includes(v as EmailOtpType) ? (v as EmailOtpType) : 'signup'
}

const failure = (error: { code?: string, status?: number, message?: string } | null): AuthResult => ({
  ok: false,
  kind: classifyAuthError(error)
})

export function useAuthActions() {
  const config = useRuntimeConfig()

  const callbackUrl = () => {
    const base = String(config.public.baseUrl || '').replace(/\/$/, '') || window.location.origin
    return `${base}/auth/callback`
  }

  async function client() {
    return await getSupabase()
  }

  async function signUp(input: { name: string, email: string, password: string }): Promise<AuthResult | { ok: true, signedIn: boolean }> {
    const c = await client()
    if (!c) return { ok: false, kind: 'generic' }
    const { data, error } = await c.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: { data: { name: input.name.trim() }, emailRedirectTo: callbackUrl() }
    })
    if (error) return failure(error)
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { ok: false, kind: 'emailTaken' }
    }
    return { ok: true, signedIn: Boolean(data.session) }
  }

  async function signIn(input: { email: string, password: string }): Promise<AuthResult> {
    const c = await client()
    if (!c) return { ok: false, kind: 'generic' }
    const { error } = await c.auth.signInWithPassword({ email: input.email.trim(), password: input.password })
    return error ? failure(error) : { ok: true }
  }

  async function resendSignup(email: string): Promise<AuthResult> {
    const c = await client()
    if (!c) return { ok: false, kind: 'generic' }
    const { error } = await c.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: callbackUrl() } })
    return error ? failure(error) : { ok: true }
  }

  async function requestPasswordReset(email: string): Promise<AuthResult> {
    const c = await client()
    if (!c) return { ok: false, kind: 'generic' }
    const { error } = await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${callbackUrl()}?type=recovery` })
    return error && error.status !== 400 && error.status !== 422 ? failure(error) : { ok: true }
  }

  async function updatePassword(password: string): Promise<AuthResult> {
    const c = await client()
    if (!c) return { ok: false, kind: 'generic' }
    const { error } = await c.auth.updateUser({ password })
    return error ? failure(error) : { ok: true }
  }

  async function verifyEmailLink(input: { tokenHash?: string, type?: unknown, code?: string }): Promise<AuthResult> {
    const c = await client()
    if (!c) return { ok: false, kind: 'generic' }
    if (input.tokenHash) {
      const { error } = await c.auth.verifyOtp({ token_hash: input.tokenHash, type: otpTypeFrom(input.type) as Exclude<EmailOtpType, 'email'> })
      return error ? { ok: false, kind: 'linkExpired' } : { ok: true }
    }
    if (input.code) {
      const { error } = await c.auth.exchangeCodeForSession(input.code)
      return error ? { ok: false, kind: 'linkExpired' } : { ok: true }
    }
    return { ok: false, kind: 'linkExpired' }
  }

  return { signUp, signIn, resendSignup, requestPasswordReset, updatePassword, verifyEmailLink }
}

export const PASSWORD_MIN_LENGTH = 8

export function isValidEmail(email: string): boolean {
  const e = email.trim()
  if (e === '' || e.length > 254) return false
  const at = e.indexOf('@')
  if (at <= 0 || at > 64) return false
  return /^[a-zA-Z0-9][a-zA-Z0-9._+-]*@[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/.test(e)
}

export function isValidName(name: string): boolean {
  const n = name.trim()
  if (n === '') return false
  return /^[\p{L}\p{M}][\p{L}\p{M} '’.-]{1,49}$/u.test(n) && !n.includes('  ')
}

export function isValidPassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH
}

export function safeNext(next: unknown, fallback = '/'): string {
  const raw = Array.isArray(next) ? next[0] : next
  if (typeof raw !== 'string' || raw === '') return fallback
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback
  if (raw.startsWith('/login') || raw.startsWith('/register') || raw.startsWith('/auth/')) return fallback
  return raw
}

export type AuthErrorKind =
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'emailTaken'
  | 'linkExpired'
  | 'weakPassword'
  | 'generic'

export interface AuthErrorLike {
  code?: string | null
  status?: number | null
  message?: string | null
}

export function classifyAuthError(error: AuthErrorLike | null | undefined): AuthErrorKind {
  const code = error?.code ?? ''
  switch (code) {
    case 'invalid_credentials':
      return 'invalidCredentials'
    case 'email_not_confirmed':
      return 'emailNotConfirmed'
    case 'user_already_exists':
    case 'email_exists':
      return 'emailTaken'
    case 'otp_expired':
    case 'access_denied':
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'bad_jwt':
      return 'linkExpired'
    case 'weak_password':
      return 'weakPassword'
    default:
      break
  }
  const message = (error?.message ?? '').toLowerCase()
  if (message.includes('invalid login credentials')) return 'invalidCredentials'
  if (message.includes('email not confirmed')) return 'emailNotConfirmed'
  if (message.includes('already registered')) return 'emailTaken'
  return 'generic'
}

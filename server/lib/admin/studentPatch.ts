import { unprocessable } from '@/lib/admin/errors'
import type { StudentPatch } from '@/repositories/adminOps.repository'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function parseStudentPatch(body: unknown): StudentPatch {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw unprocessable('VALIDATION_ERROR', 'validation error', [{ path: '', message: 'object expected' }])
  }
  const input = body as Record<string, unknown>
  const errors: { path: string; message: string }[] = []
  const patch: StudentPatch = {}

  if (input.display_name !== undefined) {
    if (input.display_name === null) patch.displayName = null
    else if (typeof input.display_name === 'string' && input.display_name.trim().length <= 100) {
      patch.displayName = input.display_name.trim() === '' ? null : input.display_name.trim()
    } else errors.push({ path: 'display_name', message: 'string up to 100 characters or null' })
  }
  if (input.email !== undefined) {
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
    if (!EMAIL_PATTERN.test(email) || email.length > 254) errors.push({ path: 'email', message: 'invalid email' })
    else patch.email = email
  }
  if ('auth_user_id' in input) {
    if (input.auth_user_id !== null) errors.push({ path: 'auth_user_id', message: 'only null is accepted' })
    else patch.unlinkAuth = true
  }

  if (errors.length > 0) throw unprocessable('VALIDATION_ERROR', 'validation error', errors)
  return patch
}

export function parseStatsRange(query: Record<string, unknown>): { from?: Date; to?: Date } {
  const errors: { path: string; message: string }[] = []
  const read = (key: 'from' | 'to'): Date | undefined => {
    const raw = query[key]
    if (raw === undefined || raw === '') return undefined
    const date = typeof raw === 'string' ? new Date(raw) : new Date(Number.NaN)
    if (Number.isNaN(date.getTime())) {
      errors.push({ path: key, message: 'invalid date' })
      return undefined
    }
    return date
  }
  const range = { from: read('from'), to: read('to') }
  if (errors.length > 0) throw unprocessable('VALIDATION_ERROR', 'validation error', errors)
  return range
}

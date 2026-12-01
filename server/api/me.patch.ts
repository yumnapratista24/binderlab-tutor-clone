import { readBody } from 'h3'
import { unprocessable } from '@/lib/http/errors'
import { defineStudentSessionHandler, requireClaimedStudent } from '@/utils/auth/student'
import { StudentRepository } from '@/repositories/student.repository'

const MAX_NAME = 100

export default defineStudentSessionHandler(async (event, session) => {
  const body = ((await readBody(event).catch(() => ({}))) ?? {}) as Record<string, unknown>
  const raw = body.display_name
  if (raw !== null && typeof raw !== 'string') {
    throw unprocessable('validation error', { fields: [{ path: 'display_name', message: 'display_name must be a string' }] })
  }
  const name = typeof raw === 'string' ? raw.trim() : ''
  if (name.length > MAX_NAME) {
    throw unprocessable('validation error', { fields: [{ path: 'display_name', message: `display_name must be at most ${MAX_NAME} characters` }] })
  }
  const student = await requireClaimedStudent(session)
  const updated = await StudentRepository.updateDisplayName(student.id, name || null)
  return {
    student: { id: updated.id, email: updated.email, display_name: updated.displayName, auth_user_id: updated.authUserId }
  }
})

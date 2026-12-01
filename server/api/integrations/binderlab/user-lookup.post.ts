import { readBody } from 'h3'
import { integrationError } from '@/lib/http/errors'
import { defineBinderlabHandler } from '@/utils/auth/binderlab'
import { UserLookupService, InvalidLookupEmailError, InvalidLookupEmailsError } from '@/services/tutor/UserLookupService'

export default defineBinderlabHandler(async (event) => {
  const body: unknown = await readBody(event).catch(() => null)
  const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  try {
    if (fields.emails !== undefined) {
      if (fields.email !== undefined) {
        throw integrationError(400, 'Provide either email or emails, not both', 'INVALID_REQUEST')
      }
      const results = await UserLookupService.lookupExisting(fields.emails)
      return { results: results.map((r) => ({ email: r.email, binder_user_id: r.binderUserId })) }
    }
    const result = await UserLookupService.resolveOrCreate(fields.email)
    return { binder_user_id: result.binderUserId }
  } catch (error) {
    if (error instanceof InvalidLookupEmailsError) throw integrationError(400, error.message, 'INVALID_EMAILS')
    if (error instanceof InvalidLookupEmailError) throw integrationError(400, error.message, 'INVALID_EMAIL')
    throw error
  }
})

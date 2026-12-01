import { getRouterParam, readBody, type H3Event } from 'h3'
import { routeParam } from '@/lib/http/params'
import { tooManyRequests } from '@/lib/http/errors'
import { rateLimiter } from '@/lib/rate-limit'
import type { ConversationAccess } from '@/utils/auth/student'
import type { GapAction } from '@/lib/tutor/tutorStateMachine'
import { TutorConversationService } from './TutorConversationService'

const ACTION_LIMIT = { limit: 30, windowMs: 60_000 }

export async function handleGapAction(event: H3Event, access: ConversationAccess, action: GapAction) {
  const cid = access.conversation.id
  const verdict = rateLimiter.hit(`gap-action:${access.via}:${access.via === 'token' ? cid : access.ownerId}`, ACTION_LIMIT.limit, ACTION_LIMIT.windowMs)
  if (!verdict.ok) throw tooManyRequests('too many requests', verdict.retryAfterMs)
  const gapId = routeParam(event, 'gapId')
  let reason: string | null = null
  if (action === 'dispute') {
    const body = ((await readBody(event).catch(() => ({}))) ?? {}) as Record<string, unknown>
    reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 2000) : null
  }
  return TutorConversationService.applyAction(cid, gapId, action, reason)
}

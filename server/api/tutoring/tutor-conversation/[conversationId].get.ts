import { getCookie, getRouterParam } from 'h3'
import { routeParam } from '@/lib/http/params'
import { notFound } from '@/lib/http/errors'
import { defineApiHandler } from '@/utils/handlers'
import { authorizeConversation, bearerCredential } from '@/utils/auth/student'
import { ADMIN_COOKIE, adminAuth } from '@/utils/auth/admin'
import { TutorConversationService } from '@/services/tutor/TutorConversationService'

export default defineApiHandler(async (event) => {
  const cid = routeParam(event, 'conversationId')
  if (!cid) throw notFound('tutor conversation not found')
  if (!bearerCredential(event) && getCookie(event, ADMIN_COOKIE)) {
    await adminAuth().authenticate(event)
  } else {
    await authorizeConversation(event, cid)
  }
  return TutorConversationService.getState(cid)
})

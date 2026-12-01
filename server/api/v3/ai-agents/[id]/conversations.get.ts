import { getQuery, getRouterParam } from 'h3'
import { routeParam } from '@/lib/http/params'
import { defineStudentSessionHandler, requireClaimedStudent } from '@/utils/auth/student'
import { ConversationReadService, readPage } from '@/services/tutor/ConversationReadService'

export default defineStudentSessionHandler(async (event, session) => {
  const student = await requireClaimedStudent(session)
  const botId = routeParam(event, 'id')
  return ConversationReadService.listConversations(student.id, botId, readPage(getQuery(event)))
})

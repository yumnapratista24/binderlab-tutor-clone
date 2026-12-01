import { getQuery } from 'h3'
import { defineStudentHandler } from '@/utils/auth/student'
import { ConversationReadService, readQueryString } from '@/services/tutor/ConversationReadService'

export default defineStudentHandler(async (event, access) => {
  const query = getQuery(event)
  const limit = Math.min(Number(readQueryString(query.limit) ?? '50') || 50, 100)
  return ConversationReadService.listMessages(access.conversation.id, {
    cursor: readQueryString(query.cursor),
    before: readQueryString(query.before),
    limit: Math.max(1, limit)
  })
})

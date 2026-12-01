import { getQuery, getRouterParam } from 'h3'
import { listAdminMessages } from '@/lib/admin/conversationMessages'
import { toMessageDto } from '@/lib/admin/dto'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const query = getQuery(event)
  const messages = await listAdminMessages(getRouterParam(event, 'cid')!, {
    cursor: typeof query.cursor === 'string' && query.cursor ? query.cursor : undefined,
    before: typeof query.before === 'string' && query.before ? query.before : undefined,
    limit: Math.min(Number(query.limit ?? '50') || 50, 100)
  })
  return messages.map(toMessageDto)
})

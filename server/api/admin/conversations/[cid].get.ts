import { getRouterParam } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { toConversationDetailDto } from '@/lib/admin/dto'
import { tutorUrl } from '@/utils/auth/token'
import { AdminRepository } from '@/repositories/adminOps.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const cid = getRouterParam(event, 'cid')!
  const conversation = await AdminRepository.findConversationDetail(cid)
  if (!conversation?.tutorConversation) throw adminError(404, 'conversation not found')
  return toConversationDetailDto(
    { ...conversation, tutorConversation: conversation.tutorConversation },
    tutorUrl(cid, conversation.tutorConversation.tokenVersion)
  )
})

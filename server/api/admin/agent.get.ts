import { env } from '@/lib/env'
import { adminError } from '@/lib/admin/errors'
import { toAgentDto } from '@/lib/admin/dto'
import { AdminAgentRepository } from '@/repositories/adminAgent.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async () => {
  const bot = await AdminAgentRepository.get(env().tutorBotId)
  if (!bot) throw adminError(404, 'agent not found', 'AGENT_NOT_FOUND')
  return { agent: toAgentDto(bot) }
})

import { readBody } from 'h3'
import { parseAgentPatch } from '@/lib/admin/agentPatch'
import { env } from '@/lib/env'
import { adminError } from '@/lib/admin/errors'
import { toAgentDto } from '@/lib/admin/dto'
import { AdminAgentRepository } from '@/repositories/adminAgent.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const botId = env().tutorBotId
  const patch = parseAgentPatch(await readBody(event).catch(() => undefined))
  if (!(await AdminAgentRepository.get(botId))) throw adminError(404, 'agent not found', 'AGENT_NOT_FOUND')
  return { agent: toAgentDto(await AdminAgentRepository.update(botId, patch)) }
})

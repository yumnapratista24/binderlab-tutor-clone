import type { AgentMessage } from '@prisma/client'
import { adminError } from '@/lib/admin/errors'
import { auditLog } from '@/lib/admin/audit'
import { AgentChatRepository } from '@/repositories/agentChat.repository'
import { ObserverRepository } from '@/repositories/observer.repository'

export async function listAdminMessages(
  conversationId: string,
  opts: { cursor?: string; before?: string; limit: number }
): Promise<AgentMessage[]> {
  if (!(await ObserverRepository.conversationIsTutor(conversationId))) {
    throw adminError(404, 'conversation not found')
  }
  auditLog('admin.transcript.read', { cid: conversationId })
  return AgentChatRepository.listMessages(conversationId, opts)
}

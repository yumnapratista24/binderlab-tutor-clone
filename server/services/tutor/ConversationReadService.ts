import type { AgentConversation, AgentMessage } from '@prisma/client'
import { notFound } from '@/lib/http/errors'
import { AgentChatRepository, type ConversationPage } from '@/repositories/agentChat.repository'
import { BotRepository } from '@/repositories/bot.repository'

export const STUCK_PENDING_MS = 3 * 60 * 1000

export type ConversationListDto = AgentConversation & {
  classId: string | null
  classLabel: string | null
  isTutor: boolean
  tutorAssessmentId: string | null
  tutorAssessmentLabel: string | null
}

export type MessageDto = Omit<AgentMessage, 'ciphertext' | 'encryptionData'> & { attachments: never[] }

export function toMessageDto(row: AgentMessage): MessageDto {
  const { ciphertext: _c, encryptionData: _e, ...rest } = row as AgentMessage & Record<string, unknown>
  return { ...rest, attachments: [] } as MessageDto
}

export async function failStuckPending(cid: string, now: Date = new Date()): Promise<number> {
  return AgentChatRepository.failStuckPendingMessages(cid, new Date(now.getTime() - STUCK_PENDING_MS))
}

export class ConversationReadService {
  static async listConversations(ownerId: string, botId: string, page: ConversationPage): Promise<ConversationListDto[]> {
    const agent = await BotRepository.findLiveById(botId)
    if (!agent) throw notFound('agent not found')
    const rows = await AgentChatRepository.listConversations(botId, ownerId, page)
    return rows.map((row) => {
      const { tutorConversation, ...conversation } = row
      return {
        ...conversation,
        classId: tutorConversation?.classTutor?.externalClassId ?? null,
        classLabel: tutorConversation?.classTutor?.classLabel ?? null,
        isTutor: !!tutorConversation,
        tutorAssessmentId: tutorConversation?.tutorAssessment?.externalAssessmentId ?? null,
        tutorAssessmentLabel: tutorConversation?.tutorAssessment?.label ?? null
      }
    })
  }

  static async listMessages(cid: string, opts: { cursor?: string; before?: string; limit: number }): Promise<MessageDto[]> {
    await failStuckPending(cid)
    const rows = await AgentChatRepository.listMessages(cid, opts)
    return rows.map(toMessageDto)
  }
}

export function readPage(query: Record<string, unknown>, defaults = { limit: 50, max: 100 }): { limit: number; offset: number } {
  const limit = Math.min(Number(query.limit ?? defaults.limit) || defaults.limit, defaults.max)
  const offset = Math.max(0, Number(query.offset ?? 0) || 0)
  return { limit: Math.max(1, limit), offset }
}

export function readQueryString(value: unknown): string | undefined {
  if (Array.isArray(value)) return readQueryString(value[0])
  return typeof value === 'string' && value ? value : undefined
}

import { Prisma, type LlmCallRole } from '@prisma/client'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/logger'

export interface LlmCallRecord {
  conversationId: string
  messageId?: string | null
  role: LlmCallRole
  model: string
  upstreamProvider?: string | null
  inputTokens?: number | null
  outputTokens?: number | null
  cachedInputTokens?: number | null
  reasoningTokens?: number | null
  costUsd?: number | null
  latencyMs: number
  status: 'COMPLETE' | 'FAILED'
  estimated?: boolean
  error?: string | null
}

export class LlmCallRepository {
  static async record(call: LlmCallRecord): Promise<void> {
    logger.info('llm.call', {
      cid: call.conversationId,
      role: call.role,
      model: call.model,
      input_tokens: call.inputTokens ?? null,
      output_tokens: call.outputTokens ?? null,
      latency_ms: call.latencyMs,
      status: call.status
    })
    try {
      await prisma.llmCall.create({
        data: {
          conversationId: call.conversationId,
          messageId: call.messageId ?? null,
          role: call.role,
          model: call.model,
          upstreamProvider: call.upstreamProvider ?? null,
          inputTokens: call.inputTokens ?? null,
          outputTokens: call.outputTokens ?? null,
          cachedInputTokens: call.cachedInputTokens ?? null,
          reasoningTokens: call.reasoningTokens ?? null,
          costUsd: call.costUsd == null ? null : new Prisma.Decimal(call.costUsd),
          latencyMs: Math.max(0, Math.round(call.latencyMs)),
          status: call.status,
          estimated: call.estimated ?? false,
          error: call.error ?? null
        }
      })
    } catch (error) {
      logger.error('llm.call.record_failed', { cid: call.conversationId, error: String(error) })
    }
  }

  static async costSince(since: Date): Promise<number> {
    const agg = await prisma.llmCall.aggregate({ where: { createdAt: { gte: since } }, _sum: { costUsd: true } })
    return agg._sum.costUsd ? Number(agg._sum.costUsd) : 0
  }
}

export default LlmCallRepository

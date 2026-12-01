import type { LlmProfile } from '@prisma/client'
import prisma from '@/lib/prisma'
import { env } from '@/lib/env'

const ENSURE_DEFAULT_LOCK_KEY = 7_311_204_001

export class LlmProfileRepository {
  static async getActive(): Promise<LlmProfile | null> {
    return prisma.llmProfile.findFirst({ where: { isActive: true } })
  }

  static async ensureDefault(): Promise<LlmProfile> {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ENSURE_DEFAULT_LOCK_KEY})`
      const existing = await tx.llmProfile.findFirst({ where: { isDefault: true }, orderBy: { createdAt: 'asc' } })
      const hasActive = (await tx.llmProfile.count({ where: { isActive: true } })) > 0
      if (existing) {
        if (!hasActive) return tx.llmProfile.update({ where: { id: existing.id }, data: { isActive: true } })
        return existing
      }
      const e = env()
      return tx.llmProfile.create({
        data: {
          name: 'Default',
          isDefault: true,
          isActive: !hasActive,
          replyModel: e.tutorDefaultModel,
          replyReasoningEffort: e.tutorDefaultReasoningEffort,
          judgeModel: null,
          verifyModel: null
        }
      })
    })
  }
}

export default LlmProfileRepository

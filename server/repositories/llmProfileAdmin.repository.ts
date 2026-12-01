import type { LlmProfile } from '@prisma/client'
import prisma from '@/lib/prisma'
import type { ProfileInput } from '@/lib/llmCatalog/validateProfile'

export class LlmProfileAdminRepository {
  static list(): Promise<LlmProfile[]> {
    return prisma.llmProfile.findMany({ orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] })
  }

  static findById(id: string): Promise<LlmProfile | null> {
    return prisma.llmProfile.findUnique({ where: { id } })
  }

  static create(input: ProfileInput): Promise<LlmProfile> {
    return prisma.llmProfile.create({
      data: {
        name: input.name,
        replyModel: input.replyModel,
        replyReasoningEffort: input.replyReasoningEffort,
        judgeModel: input.judgeModel,
        verifyModel: input.verifyModel
      }
    })
  }

  static update(id: string, input: ProfileInput): Promise<LlmProfile> {
    return prisma.llmProfile.update({
      where: { id },
      data: {
        name: input.name,
        replyModel: input.replyModel,
        replyReasoningEffort: input.replyReasoningEffort,
        judgeModel: input.judgeModel,
        verifyModel: input.verifyModel
      }
    })
  }

  static async delete(id: string): Promise<boolean> {
    const { count } = await prisma.llmProfile.deleteMany({ where: { id, isActive: false, isDefault: false } })
    return count > 0
  }

  static async activate(id: string): Promise<void> {
    await prisma.$transaction([
      prisma.llmProfile.updateMany({ where: { isActive: true, NOT: { id } }, data: { isActive: false } }),
      prisma.llmProfile.update({ where: { id }, data: { isActive: true } })
    ])
  }
}

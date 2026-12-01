import type { Bot } from '@prisma/client'
import prisma from '@/lib/prisma'
import type { AgentPatch } from '@/lib/admin/agentPatch'

export class AdminAgentRepository {
  static get(botId: string): Promise<Bot | null> {
    return prisma.bot.findUnique({ where: { id: botId } })
  }

  static update(botId: string, patch: AgentPatch): Promise<Bot> {
    return prisma.bot.update({ where: { id: botId }, data: patch })
  }
}

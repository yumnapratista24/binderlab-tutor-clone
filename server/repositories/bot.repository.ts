import type { Bot } from '@prisma/client'
import prisma from '@/lib/prisma'
import { env } from '@/lib/env'

export const DEFAULT_AGENT = {
  name: 'Binder Tutor',
  username: 'binder-tutor'
}

export class BotRepository {
  static async findLiveById(id: string): Promise<Bot | null> {
    return prisma.bot.findFirst({ where: { id, deletedAt: null } })
  }

  static async getTutorAgent(): Promise<Bot | null> {
    const id = env().tutorBotId
    if (!id) return null
    return prisma.bot.findUnique({ where: { id } })
  }

  static async ensureSeeded(id: string = env().tutorBotId): Promise<Bot> {
    if (!id) throw new Error('NUXT_TUTOR_BOT_ID is required')
    const existing = await prisma.bot.findUnique({ where: { id } })
    if (existing) return existing
    const taken = await prisma.bot.findUnique({ where: { username: DEFAULT_AGENT.username } })
    return prisma.bot.upsert({
      where: { id },
      create: {
        id,
        name: DEFAULT_AGENT.name,
        username: taken ? `${DEFAULT_AGENT.username}-${id.slice(0, 8).toLowerCase()}` : DEFAULT_AGENT.username,
        kind: 'AI_AGENT',
        isActive: true
      },
      update: {}
    })
  }
}

export default BotRepository

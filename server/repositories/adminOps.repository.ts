import { Prisma } from '@prisma/client'
import prisma from '@/lib/prisma'

export interface StudentPatch {
  displayName?: string | null
  email?: string
  unlinkAuth?: boolean
}

export interface StatsRange {
  from?: Date
  to?: Date
}

export class AdminRepository {
  static async listStudents(opts: { q?: string; limit: number; offset: number }) {
    const q = opts.q?.trim()
    return prisma.student.findMany({
      where: q
        ? {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { displayName: { contains: q, mode: 'insensitive' } }
            ]
          }
        : undefined,
      include: { _count: { select: { conversations: true } } },
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'asc' }],
      take: opts.limit,
      skip: opts.offset
    })
  }

  static findStudent(id: string) {
    return prisma.student.findUnique({
      where: { id },
      include: { _count: { select: { conversations: true } } }
    })
  }

  static async updateStudent(id: string, patch: StudentPatch) {
    const data: Prisma.StudentUpdateInput = {}
    if (patch.displayName !== undefined) data.displayName = patch.displayName
    if (patch.email !== undefined) data.email = patch.email
    if (patch.unlinkAuth) {
      data.authUserId = null
      data.claimedAt = null
    }
    return prisma.student.update({
      where: { id },
      data,
      include: { _count: { select: { conversations: true } } }
    })
  }

  static findConversationDetail(conversationId: string) {
    return prisma.agentConversation.findUnique({
      where: { id: conversationId },
      include: {
        student: true,
        tutorConversation: { include: { classTutor: true, tutorAssessment: true } }
      }
    })
  }

  static async listEvents(conversationId: string) {
    const tutor = await prisma.tutorConversation.findUnique({
      where: { conversationId },
      select: { id: true }
    })
    if (!tutor) return null
    return prisma.tutorEvent.findMany({
      where: { tutorConversationId: tutor.id },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }]
    })
  }

  static async listLlmCalls(conversationId: string) {
    const exists = await prisma.tutorConversation.findUnique({
      where: { conversationId },
      select: { id: true }
    })
    if (!exists) return null
    return prisma.llmCall.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })
  }

  static async rotateToken(conversationId: string): Promise<number | null> {
    try {
      const row = await prisma.tutorConversation.update({
        where: { conversationId },
        data: { tokenVersion: { increment: 1 } },
        select: { tokenVersion: true }
      })
      return row.tokenVersion
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') return null
      throw error
    }
  }

  static async stats(range: StatsRange) {
    const createdAt = { gte: range.from, lt: range.to }
    const [turns, conversationsCreated, total, byModel] = await Promise.all([
      prisma.llmCall.count({ where: { role: 'REPLY', createdAt } }),
      prisma.tutorConversation.count({ where: { createdAt } }),
      prisma.llmCall.aggregate({ where: { createdAt }, _sum: { costUsd: true } }),
      prisma.llmCall.groupBy({
        by: ['model'],
        where: { createdAt },
        _count: { _all: true },
        _sum: { costUsd: true },
        orderBy: { _count: { model: 'desc' } }
      })
    ])
    return { turns, conversationsCreated, total: total._sum.costUsd, byModel }
  }
}

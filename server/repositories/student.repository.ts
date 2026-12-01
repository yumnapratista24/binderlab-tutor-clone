import { Prisma, type Student } from '@prisma/client'
import prisma from '@/lib/prisma'
import { conflict } from '@/lib/http/errors'
import { logger } from '@/lib/logger'

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

const MAX_MERGE_HOPS = 5

export class StudentRepository {
  static async findById(id: string): Promise<Student | null> {
    return prisma.student.findUnique({ where: { id } })
  }

  static async findByAuthUserId(authUserId: string): Promise<Student | null> {
    return prisma.student.findUnique({ where: { authUserId } })
  }

  static async followMerges(student: Student): Promise<Student> {
    let current = student
    for (let hop = 0; hop < MAX_MERGE_HOPS && current.mergedIntoId; hop++) {
      const next = await prisma.student.findUnique({ where: { id: current.mergedIntoId } })
      if (!next) break
      current = next
    }
    return current
  }

  static async upsertByEmail(email: string): Promise<Student> {
    const normalized = normalizeEmail(email)
    let row: Student
    try {
      row = await prisma.student.upsert({
        where: { email: normalized },
        create: { email: normalized },
        update: {}
      })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const existing = await prisma.student.findUnique({ where: { email: normalized } })
      if (!existing) throw error
      row = existing
    }
    return StudentRepository.followMerges(row)
  }

  static async findExistingByEmails(emails: string[]): Promise<Student[]> {
    if (emails.length === 0) return []
    const rows = await prisma.student.findMany({ where: { email: { in: emails.map(normalizeEmail) } } })
    return Promise.all(rows.map((row) => StudentRepository.followMerges(row)))
  }

  static async resolveHandoffOwner(ownerId: string): Promise<string> {
    const existing = await prisma.student.findUnique({ where: { id: ownerId } })
    if (existing) return (await StudentRepository.followMerges(existing)).id
    logger.warn('binderlab.handoff.legacy_owner', { ownerId })
    try {
      await prisma.student.create({ data: { id: ownerId, email: `legacy+${ownerId}@invalid` } })
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
    }
    return ownerId
  }

  static async countConversations(studentId: string): Promise<number> {
    return prisma.agentConversation.count({ where: { ownerId: studentId } })
  }

  static async updateDisplayName(id: string, displayName: string | null): Promise<Student> {
    return prisma.student.update({ where: { id }, data: { displayName } })
  }

  static async claimForAuthUser(input: {
    authUserId: string
    email: string
    name?: string | null
  }): Promise<{ student: Student; claimed: number }> {
    const email = normalizeEmail(input.email)
    const name = input.name?.trim() || null
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const done = await StudentRepository.claimOnce(input.authUserId, email, name)
        if (done) {
          const student = await prisma.student.update({
            where: { id: done.id },
            data: { lastSeenAt: new Date() }
          })
          return { student, claimed: await StudentRepository.countConversations(student.id) }
        }
      } catch (error) {
        if (!isUniqueViolation(error)) throw error
      }
    }
    throw conflict('claim did not settle, try again', 'CLAIM_RETRY')
  }

  private static async claimOnce(authUserId: string, email: string, name: string | null): Promise<Student | null> {
    const own = await prisma.student.findUnique({ where: { authUserId } })
    if (own) {
      if (own.email === email) return own
      return StudentRepository.changeEmail(own, email)
    }

    const byEmail = await prisma.student.findUnique({ where: { email } })
    if (!byEmail) {
      return prisma.student.create({
        data: { email, authUserId, displayName: name, claimedAt: new Date() }
      })
    }
    if (byEmail.authUserId === null && byEmail.mergedIntoId !== null) {
      await prisma.student.updateMany({
        where: { id: byEmail.id, authUserId: null, email },
        data: { email: `alias+${byEmail.id}@invalid` }
      })
      logger.warn('student.claim.alias_released', { aliasId: byEmail.id, mergedIntoId: byEmail.mergedIntoId })
      return null
    }
    if (byEmail.authUserId === null) {
      const { count } = await prisma.student.updateMany({
        where: { id: byEmail.id, authUserId: null },
        data: { authUserId, claimedAt: new Date(), displayName: byEmail.displayName ?? name }
      })
      return count === 1 ? prisma.student.findUnique({ where: { id: byEmail.id } }) : null
    }
    if (byEmail.authUserId === authUserId) return byEmail
    logger.warn('student.claim.email_claimed_by_other', { studentId: byEmail.id })
    throw conflict('email already claimed by another account', 'EMAIL_CLAIMED_BY_OTHER_ACCOUNT')
  }

  private static async changeEmail(own: Student, email: string): Promise<Student | null> {
    const other = await prisma.student.findUnique({ where: { email } })
    if (other?.id === own.id) return own
    if (other && other.authUserId !== null) {
      logger.warn('student.claim.email_change_conflict', { studentId: own.id, otherId: other.id })
      throw conflict('email already claimed by another account', 'EMAIL_CLAIMED_BY_OTHER_ACCOUNT')
    }
    const previousEmail = own.email
    return prisma.$transaction(async (tx) => {
      if (other && other.mergedIntoId === null) {
        const locked = await tx.student.updateMany({
          where: { id: other.id, authUserId: null, mergedIntoId: null },
          data: { mergedIntoId: own.id, email: `merged+${other.id}@invalid` }
        })
        if (locked.count !== 1) return null
        await tx.agentConversation.updateMany({ where: { ownerId: other.id }, data: { ownerId: own.id } })
      } else if (other) {
        const released = await tx.student.updateMany({
          where: { id: other.id, authUserId: null, email },
          data: { email: `alias+${other.id}@invalid` }
        })
        if (released.count !== 1) return null
      }
      const updated = await tx.student.update({ where: { id: own.id }, data: { email } })
      if (!previousEmail.endsWith('@invalid')) {
        await tx.student.create({ data: { email: previousEmail, mergedIntoId: own.id } })
      }
      return updated
    })
  }
}

export default StudentRepository

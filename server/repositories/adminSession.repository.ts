import prisma from '@/lib/prisma'

export interface AdminSessionRecord {
  id: string
  csrfToken: string
  fingerprint: string
  expiresAt: Date
}

export class AdminSessionRepository {
  static async create(data: AdminSessionRecord): Promise<void> {
    await prisma.adminSession.create({ data })
    await prisma.adminSession.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  }

  static async find(id: string): Promise<AdminSessionRecord | null> {
    const row = await prisma.adminSession.findUnique({ where: { id } })
    if (!row) return null
    return { id: row.id, csrfToken: row.csrfToken, fingerprint: row.fingerprint, expiresAt: row.expiresAt }
  }

  static async delete(id: string): Promise<void> {
    await prisma.adminSession.deleteMany({ where: { id } })
  }
}

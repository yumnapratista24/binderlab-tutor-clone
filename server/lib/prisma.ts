import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { __binderTutorPrisma?: PrismaClient }

function databaseUrl(): string | undefined {
  return process.env.NUXT_DATABASE_URL || process.env.DATABASE_URL || undefined
}

export function createPrismaClient(): PrismaClient {
  const url = databaseUrl()
  return new PrismaClient(url ? { datasources: { db: { url } } } : undefined)
}

export const prisma: PrismaClient = globalForPrisma.__binderTutorPrisma ?? createPrismaClient()
globalForPrisma.__binderTutorPrisma = prisma

export default prisma

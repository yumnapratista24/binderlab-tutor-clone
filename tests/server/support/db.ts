import type { PGlite } from '@electric-sql/pglite'
import type { PrismaClient } from '@prisma/client'
import { createTestDatabase, truncateAll } from './pglite'

const holder: { prisma: PrismaClient | null; db: PGlite | null } = { prisma: null, db: null }

export const prismaProxy = new Proxy({} as PrismaClient, {
  get(_target, key) {
    if (!holder.prisma) throw new Error('test database not initialised')
    const value = (holder.prisma as unknown as Record<PropertyKey, unknown>)[key]
    return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(holder.prisma) : value
  }
})

export const prismaModule = { default: prismaProxy, prisma: prismaProxy, createPrismaClient: () => prismaProxy }

export async function setupTestDatabase(): Promise<PrismaClient> {
  if (!holder.prisma) {
    const { db, prisma } = await createTestDatabase()
    holder.db = db
    holder.prisma = prisma
  }
  return holder.prisma
}

export async function resetTestDatabase(): Promise<void> {
  if (holder.db) await truncateAll(holder.db)
}

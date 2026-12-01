import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { PrismaPGlite } from 'pglite-prisma-adapter'
import { PrismaClient } from '@prisma/client'

const MIGRATIONS = join(__dirname, '../../../prisma/migrations')

export async function createTestDatabase(): Promise<{ db: PGlite; prisma: PrismaClient }> {
  const db = new PGlite()
  await db.exec('CREATE TABLE "_prisma_migrations" (id varchar(36) PRIMARY KEY)')
  for (const dir of readdirSync(MIGRATIONS).filter((d) => /^\d/.test(d)).sort()) {
    const sql = readFileSync(join(MIGRATIONS, dir, 'migration.sql'), 'utf8')
    await db.exec(sql)
  }
  const prisma = new PrismaClient({ adapter: new PrismaPGlite(db) } as never)
  return { db, prisma }
}

export async function truncateAll(db: PGlite): Promise<void> {
  const res = await db.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'"
  )
  if (res.rows.length === 0) return
  await db.exec(`TRUNCATE ${res.rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`)
}

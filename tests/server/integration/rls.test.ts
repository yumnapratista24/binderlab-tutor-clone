import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { createTestDatabase } from '../support/pglite'

let db: PGlite

beforeAll(async () => {
  db = (await createTestDatabase()).db
})

afterAll(async () => {
  await db.close()
})

describe('row level security', () => {
  it('every public table has RLS enabled after all migrations', async () => {
    const res = await db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity"
    )
    expect(res.rows.map((r) => r.tablename)).toEqual([])
  })
})

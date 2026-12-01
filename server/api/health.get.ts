import prisma from '@/lib/prisma'
import { defineApiHandler } from '@/utils/handlers'
import { httpError } from '@/lib/http/errors'
import { seedState } from '@/services/seedState'

export default defineApiHandler(async () => {
  const seeded = seedState.get()
  if (seeded === 'pending' || seeded === 'failed') throw httpError(503, `seed ${seeded}`)
  try {
    await prisma.$queryRaw`SELECT 1`
  } catch {
    throw httpError(503, 'database unavailable')
  }
  return { ok: true }
})

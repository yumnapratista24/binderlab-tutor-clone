import { logger, errorFields } from '@/lib/logger'
import { assertBootEnv } from '@/lib/env'
import { ensureSeeded } from '@/services/seed'
import { seedState } from '@/services/seedState'

function fail(event: string, fields: object) {
  seedState.set('failed')
  logger.error(event, fields)
  if (process.env.NODE_ENV === 'production') process.exit(1)
}

export default defineNitroPlugin(async () => {
  if (import.meta.prerender) return
  seedState.set('pending')
  const problems = assertBootEnv()
  if (problems.length > 0) return fail('boot.env_invalid', { problems })
  try {
    const seeded = await ensureSeeded()
    seedState.set('ready')
    logger.info('boot.seeded', seeded)
  } catch (error) {
    fail('boot.seed_failed', errorFields(error))
  }
})

import { readBody } from 'h3'
import { adminAuth } from '@/utils/auth/admin'
import { defineApiHandler } from '@/utils/handlers'

export default defineApiHandler(async (event) => {
  const body = (await readBody(event).catch(() => undefined)) as
    | { username?: unknown; password?: unknown }
    | undefined
  await adminAuth().login(event, body?.username, body?.password)
  return { ok: true }
})

import { readBody, setResponseStatus } from 'h3'
import { llmProfileService } from '@/lib/admin/services'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const profile = await llmProfileService().create(await readBody(event).catch(() => undefined))
  setResponseStatus(event, 201)
  return profile
})

import { getRouterParam, setResponseStatus } from 'h3'
import { llmProfileService } from '@/lib/admin/services'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  await llmProfileService().remove(getRouterParam(event, 'id')!)
  setResponseStatus(event, 204)
  return null
})

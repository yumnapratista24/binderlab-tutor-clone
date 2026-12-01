import { getRouterParam, readBody } from 'h3'
import { llmProfileService } from '@/lib/admin/services'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) =>
  llmProfileService().update(getRouterParam(event, 'id')!, await readBody(event).catch(() => undefined))
)

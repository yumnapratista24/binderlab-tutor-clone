import { getRouterParam } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { toLlmCallDto } from '@/lib/admin/dto'
import { AdminRepository } from '@/repositories/adminOps.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const calls = await AdminRepository.listLlmCalls(getRouterParam(event, 'cid')!)
  if (!calls) throw adminError(404, 'conversation not found')
  return { calls: calls.map(toLlmCallDto) }
})

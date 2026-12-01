import { getRouterParam } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { ObserverRepository } from '@/repositories/observer.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const lastReadAt = await ObserverRepository.markRead(getRouterParam(event, 'cid')!)
  if (!lastReadAt) throw adminError(404, 'conversation not found')
  return { last_read_at: lastReadAt }
})

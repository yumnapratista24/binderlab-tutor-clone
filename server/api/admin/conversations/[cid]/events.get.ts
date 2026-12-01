import { getRouterParam } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { toTutorEventDto } from '@/lib/admin/dto'
import { AdminRepository } from '@/repositories/adminOps.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const events = await AdminRepository.listEvents(getRouterParam(event, 'cid')!)
  if (!events) throw adminError(404, 'conversation not found')
  return { events: events.map(toTutorEventDto) }
})

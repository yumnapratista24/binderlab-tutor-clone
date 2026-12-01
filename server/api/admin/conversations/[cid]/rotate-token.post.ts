import { getRouterParam } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { auditLog } from '@/lib/admin/audit'
import { tutorUrl } from '@/utils/auth/token'
import { AdminRepository } from '@/repositories/adminOps.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const cid = getRouterParam(event, 'cid')!
  const version = await AdminRepository.rotateToken(cid)
  if (version === null) throw adminError(404, 'conversation not found')
  auditLog('admin.tutor_token.rotate', { cid })
  return { tutor_url: tutorUrl(cid, version) }
})

import { setResponseStatus } from 'h3'
import { adminAuth, defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  await adminAuth().logout(event)
  setResponseStatus(event, 204)
  return null
})

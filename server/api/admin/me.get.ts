import { env } from '@/lib/env'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler((_event, admin) => ({
  username: env().adminUsername,
  csrf_token: admin.csrfToken
}))

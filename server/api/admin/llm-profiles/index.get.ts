import { llmProfileService } from '@/lib/admin/services'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(() => llmProfileService().list())

import { getRouterParam } from 'h3'
import { llmProfileService } from '@/lib/admin/services'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler((event) => llmProfileService().activate(getRouterParam(event, 'id')!))

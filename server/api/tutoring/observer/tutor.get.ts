import { toObservedClassDto } from '@/lib/admin/dto'
import { ObserverRepository } from '@/repositories/observer.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async () => (await ObserverRepository.listClasses()).map(toObservedClassDto))

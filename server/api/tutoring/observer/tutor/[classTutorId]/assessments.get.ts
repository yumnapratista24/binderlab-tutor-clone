import { getRouterParam } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { toAssessmentRailDto } from '@/lib/admin/dto'
import { ObserverRepository } from '@/repositories/observer.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const classTutorId = getRouterParam(event, 'classTutorId')!
  if (!(await ObserverRepository.classExists(classTutorId))) throw adminError(404, 'class not found')
  return (await ObserverRepository.listAssessmentRail(classTutorId)).map(toAssessmentRailDto)
})

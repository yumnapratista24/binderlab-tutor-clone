import { getQuery, getRouterParam } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { toObservedStudentDto } from '@/lib/admin/dto'
import { ObserverRepository } from '@/repositories/observer.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const classTutorId = getRouterParam(event, 'classTutorId')!
  const groupKey = getQuery(event).group_key
  if (typeof groupKey !== 'string' || groupKey === '') throw adminError(400, 'group_key is required')
  if (!(await ObserverRepository.classExists(classTutorId))) throw adminError(404, 'class not found')
  return (await ObserverRepository.listStudentsForAssessment(classTutorId, groupKey)).map(toObservedStudentDto)
})

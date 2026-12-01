import { getQuery } from 'h3'
import { toStudentDto } from '@/lib/admin/dto'
import { AdminRepository } from '@/repositories/adminOps.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const query = getQuery(event)
  const students = await AdminRepository.listStudents({
    q: typeof query.q === 'string' ? query.q : undefined,
    limit: Math.min(Math.max(Number(query.limit ?? '100') || 100, 1), 500),
    offset: Math.max(Number(query.offset ?? '0') || 0, 0)
  })
  return { students: students.map(toStudentDto) }
})

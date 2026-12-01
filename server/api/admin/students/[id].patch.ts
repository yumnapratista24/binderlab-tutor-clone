import { Prisma } from '@prisma/client'
import { getRouterParam, readBody } from 'h3'
import { adminError } from '@/lib/admin/errors'
import { toStudentDto } from '@/lib/admin/dto'
import { parseStudentPatch } from '@/lib/admin/studentPatch'
import { AdminRepository } from '@/repositories/adminOps.repository'
import { defineAdminHandler } from '@/utils/auth/admin'

export default defineAdminHandler(async (event) => {
  const id = getRouterParam(event, 'id')!
  const patch = parseStudentPatch(await readBody(event).catch(() => undefined))
  if (!(await AdminRepository.findStudent(id))) throw adminError(404, 'student not found', 'STUDENT_NOT_FOUND')
  try {
    return { student: toStudentDto(await AdminRepository.updateStudent(id, patch)) }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw adminError(409, 'email already used by another student', 'EMAIL_TAKEN')
    }
    throw error
  }
})

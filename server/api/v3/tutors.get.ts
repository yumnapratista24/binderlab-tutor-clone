import { defineStudentSessionHandler, requireClaimedStudent } from '@/utils/auth/student'
import { ClassTutorRepository } from '@/repositories/classTutor.repository'

export default defineStudentSessionHandler(async (_event, session) => {
  const student = await requireClaimedStudent(session)
  return ClassTutorRepository.listTutorsForStudent(student.id)
})

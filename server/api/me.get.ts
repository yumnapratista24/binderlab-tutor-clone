import { defineStudentSessionHandler } from '@/utils/auth/student'
import { StudentRepository } from '@/repositories/student.repository'

export default defineStudentSessionHandler(async (_event, session) => {
  const { student, claimed } = await StudentRepository.claimForAuthUser({
    authUserId: session.authUserId,
    email: session.email,
    name: session.name
  })
  return {
    student: { id: student.id, email: student.email, display_name: student.displayName, auth_user_id: student.authUserId },
    claimed
  }
})

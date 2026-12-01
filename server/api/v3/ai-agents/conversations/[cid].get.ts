import { defineStudentHandler } from '@/utils/auth/student'

export default defineStudentHandler((_event, access) => access.conversation)

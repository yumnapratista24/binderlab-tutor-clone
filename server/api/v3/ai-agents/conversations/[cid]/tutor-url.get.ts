import { notFound } from '@/lib/http/errors'
import { defineStudentHandler } from '@/utils/auth/student'
import { tutorUrl } from '@/utils/auth/token'

export default defineStudentHandler((_event, access) => {
  if (!access.thread) throw notFound('conversation not found')
  return { tutor_url: tutorUrl(access.conversation.id, access.thread.tokenVersion) }
})

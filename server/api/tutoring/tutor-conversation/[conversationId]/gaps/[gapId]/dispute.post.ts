import { defineStudentHandler } from '@/utils/auth/student'
import { handleGapAction } from '@/services/tutor/gapAction'

export default defineStudentHandler((event, access) => handleGapAction(event, access, 'dispute'), { param: 'conversationId' })

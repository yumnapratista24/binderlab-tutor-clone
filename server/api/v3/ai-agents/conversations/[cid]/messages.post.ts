import { readBody } from 'h3'
import { defineStudentHandler } from '@/utils/auth/student'
import { prepareTurn, streamTurnResponse } from '@/services/tutor/turnRoute'

export default defineStudentHandler(
  async (event, access) => {
    const receivedAt = typeof event.context.receivedAt === 'number' ? event.context.receivedAt : Date.now()
    const body = await readBody(event).catch(() => undefined)
    const prepared = await prepareTurn(access, body)
    return streamTurnResponse(event, prepared, receivedAt)
  },
  { raw: true }
)

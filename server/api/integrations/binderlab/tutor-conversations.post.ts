import { readBody, setResponseStatus } from 'h3'
import { defineBinderlabBotHandler } from '@/utils/auth/binderlab'
import { TutorHandoffService } from '@/services/tutor/TutorHandoffService'

export default defineBinderlabBotHandler(async (event, bot) => {
  const body: unknown = await readBody(event).catch(() => ({}))
  const result = await TutorHandoffService.receive(bot, body ?? {})
  setResponseStatus(event, result.status)
  return result.body
})

import { getRouterParam, readBody } from 'h3'
import { routeParam } from '@/lib/http/params'
import { integrationError } from '@/lib/http/errors'
import { defineBinderlabBotHandler } from '@/utils/auth/binderlab'
import { ClassTutorRepository } from '@/repositories/classTutor.repository'

export default defineBinderlabBotHandler(async (event, bot) => {
  const botId = routeParam(event, 'botId', 'badRequest')
  const externalClassId = routeParam(event, 'externalClassId', 'badRequest')
  if (botId !== bot.id) throw integrationError(403, 'Bot ID mismatch', 'BOT_ID_MISMATCH')

  const body = ((await readBody(event).catch(() => ({}))) ?? {}) as Record<string, unknown>
  const reason = typeof body.reason === 'string' ? body.reason : null

  const existing = await ClassTutorRepository.findByExternalClassId(externalClassId)
  if (!existing || existing.botId !== bot.id) {
    throw integrationError(404, 'Class tutor not found for this bot', 'CLASS_TUTOR_NOT_FOUND')
  }

  const { classesServedByThisBot } = await ClassTutorRepository.archiveByExternalClassId({
    botId: bot.id,
    externalClassId
  })

  return {
    archived: true,
    external_class_id: externalClassId,
    reason,
    classes_served_by_this_bot: classesServedByThisBot
  }
})

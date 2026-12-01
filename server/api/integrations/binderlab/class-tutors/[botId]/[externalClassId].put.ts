import { getRouterParam, readBody } from 'h3'
import { routeParam } from '@/lib/http/params'
import { integrationError } from '@/lib/http/errors'
import { defineBinderlabBotHandler } from '@/utils/auth/binderlab'
import { ClassTutorRepository, type TutorReconcileDiff } from '@/repositories/classTutor.repository'

function presentDiff(diff: Omit<TutorReconcileDiff, 'archivedRefused'>) {
  return {
    granted: diff.granted,
    revoked: diff.revoked,
    unchanged: diff.unchanged,
    unknown_users: diff.unknownUsers,
    classes_served_by_this_bot: diff.classesServedByThisBot
  }
}

export default defineBinderlabBotHandler(async (event, bot) => {
  const botId = routeParam(event, 'botId', 'badRequest')
  const externalClassId = routeParam(event, 'externalClassId', 'badRequest')
  if (botId !== bot.id) throw integrationError(403, 'Bot ID mismatch', 'BOT_ID_MISMATCH')

  const body = ((await readBody(event).catch(() => ({}))) ?? {}) as Record<string, unknown>
  const status = typeof body.status === 'string' ? body.status : 'active'
  const classLabel = typeof body.class_label === 'string' ? body.class_label : ''

  if (status === 'inactive') {
    const { mismatch, classesServedByThisBot } = await ClassTutorRepository.archiveByExternalClassId({
      botId: bot.id,
      externalClassId
    })
    if (mismatch) {
      throw integrationError(409, 'Class tutor is assigned to a different bot', 'CLASS_TUTOR_BOT_MISMATCH')
    }
    return presentDiff({ granted: [], revoked: [], unchanged: [], unknownUsers: [], classesServedByThisBot })
  }

  const diff = await ClassTutorRepository.reconcileClassTutor({ botId: bot.id, externalClassId, classLabel })
  return presentDiff(diff)
})

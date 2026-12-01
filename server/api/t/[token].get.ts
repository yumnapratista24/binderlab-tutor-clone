import { getRouterParam } from 'h3'
import { routeParam } from '@/lib/http/params'
import prisma from '@/lib/prisma'
import { notFound } from '@/lib/http/errors'
import { defineApiHandler } from '@/utils/handlers'
import { limitTokenIp } from '@/utils/auth/student'
import { parseTutorToken, verifyTutorToken } from '@/utils/auth/token'
import { failStuckPending } from '@/services/tutor/ConversationReadService'

export default defineApiHandler(async (event) => {
  limitTokenIp(event)
  const raw = routeParam(event, 'token')
  const parsed = parseTutorToken(raw)
  const invalid = () => notFound('not found', 'TOKEN_INVALID')
  if (!parsed) throw invalid()
  const thread = await prisma.tutorConversation.findUnique({
    where: { conversationId: parsed.cid },
    include: {
      classTutor: { select: { classLabel: true } },
      conversation: { include: { bot: { select: { id: true, name: true, username: true, avatar: true } } } }
    }
  })
  if (!thread || !verifyTutorToken(parsed, thread.tokenVersion)) throw invalid()
  await failStuckPending(thread.conversationId)
  return {
    conversation_id: thread.conversationId,
    title: thread.conversation.title,
    class_label: thread.classTutor.classLabel,
    status: thread.status,
    locale: 'id',
    agent: thread.conversation.bot
  }
})

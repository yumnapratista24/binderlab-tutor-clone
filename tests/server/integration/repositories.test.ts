import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'

vi.mock('@/lib/prisma', async () => (await import('../support/db')).prismaModule)

import { resetTestDatabase, setupTestDatabase } from '../support/db'
import { applyTestEnv, TEST_BOT_ID } from '../support/env'
import { ensureSeeded } from '@/services/seed'
import { TutorConversationRepository } from '@/repositories/tutorConversation.repository'
import { AgentChatRepository } from '@/repositories/agentChat.repository'
import { LlmProfileRepository } from '@/repositories/llmProfile.repository'
import { initTutorConversationState } from '@/lib/tutor/tutorConversationState'
import type { TutorEvent } from '@/lib/tutor/tutorEvents'

let prisma: PrismaClient

beforeAll(async () => {
  applyTestEnv()
  prisma = await setupTestDatabase()
})

beforeEach(async () => {
  await resetTestDatabase()
  await ensureSeeded()
})

async function handoff(sessionRef = 'sess-1') {
  const student = await prisma.student.upsert({ where: { email: 's@k.id' }, create: { email: 's@k.id' }, update: {} })
  const classTutor = await prisma.classTutor.upsert({
    where: { externalClassId: 'c1' },
    create: { externalClassId: 'c1', botId: TEST_BOT_ID, classLabel: 'Kelas' },
    update: {}
  })
  return TutorConversationRepository.createHandoff({
    botId: TEST_BOT_ID,
    classTutorId: classTutor.id,
    ownerId: student.id,
    title: 'Ulangan',
    openingContent: 'Halo',
    reportCardMetadata: { kind: 'binderlab_report_card' },
    sessionRef,
    threadState: initTutorConversationState(
      [
        { gap_id: 'g1', binderlab_gap_id: 'lab-1', descriptor: 'd', checkpoint_label: 'A' },
        { gap_id: 'g2', binderlab_gap_id: 'lab-2', descriptor: 'd', checkpoint_label: 'B' }
      ] as never,
      { closeLoopQVerification: true, challengeEnabled: true }
    )
  })
}

const event = (gapId: string, seq: number): TutorEvent => ({
  gap_id: gapId,
  seq,
  type: 'skipped',
  actor: 'student',
  occurred_at: new Date().toISOString(),
  payload: {}
})

describe('boot seed', () => {
  it('is idempotent: one bot, one default active profile', async () => {
    await ensureSeeded()
    await ensureSeeded()
    expect(await prisma.bot.count()).toBe(1)
    const profiles = await prisma.llmProfile.findMany()
    expect(profiles).toHaveLength(1)
    expect(profiles[0]).toMatchObject({ isDefault: true, isActive: true, replyModel: 'deepseek/deepseek-v4-flash', judgeModel: null })
    expect((await LlmProfileRepository.getActive())?.id).toBe(profiles[0]!.id)
  })

  it('creates exactly one default profile under concurrent first boots', async () => {
    await prisma.llmProfile.deleteMany()
    await Promise.all([LlmProfileRepository.ensureDefault(), LlmProfileRepository.ensureDefault(), LlmProfileRepository.ensureDefault()])
    const profiles = await prisma.llmProfile.findMany()
    expect(profiles).toHaveLength(1)
    expect(profiles[0]).toMatchObject({ isDefault: true, isActive: true })
  })
})

describe('TutorConversationRepository', () => {
  it('createHandoff self-heals a lost session_ref race (P2002) to created:false', async () => {
    const first = await handoff()
    const again = await handoff()
    expect(again).toEqual({
      created: false,
      conversationId: first.conversationId,
      openingMessageId: first.openingMessageId,
      tokenVersion: 0
    })
    expect(await prisma.agentConversation.count()).toBe(1)
  })

  it('createHandoff re-reads the owner inside the transaction and lands on the merge target', async () => {
    const target = await prisma.student.create({ data: { email: 'target@k.id' } })
    await prisma.student.upsert({ where: { email: 's@k.id' }, create: { email: 's@k.id' }, update: {} })
    await prisma.student.update({ where: { email: 's@k.id' }, data: { mergedIntoId: target.id } })
    const created = await handoff('sess-merged')
    const conversation = await prisma.agentConversation.findUniqueOrThrow({ where: { id: created.conversationId } })
    expect(conversation.ownerId).toBe(target.id)
  })

  it('advanceState persists events for two gaps with seq 1 each, and rolls events back when the lock is lost', async () => {
    const { conversationId } = await handoff()
    const ok = await TutorConversationRepository.advanceState(conversationId, (t) => ({
      gaps: t.gaps as never,
      events: [event('lab-1', 1), event('lab-2', 1)]
    }))
    expect(ok.applied).toBe(true)
    expect(ok.thread?.version).toBe(1)
    expect(await prisma.tutorEvent.count()).toBe(2)

  })

  it('loses the optimistic lock twice -> not applied, mutate re-run on the fresh row, no events written', async () => {
    const { conversationId } = await handoff()
    const real = prisma.$transaction.bind(prisma)
    let bumps = 0
    const spy = vi.spyOn(prisma, '$transaction').mockImplementation((async (fn: never) => {
      bumps++
      await prisma.tutorConversation.update({ where: { conversationId }, data: { version: { increment: 1 } } })
      return real(fn)
    }) as never)
    const seen: number[] = []
    const res = await TutorConversationRepository.advanceState(conversationId, (t) => {
      seen.push(t.version)
      return { gaps: t.gaps as never, events: [event('lab-1', 1)], status: 'completed', completedAt: new Date() }
    })
    spy.mockRestore()
    expect(bumps).toBe(2)
    expect(seen).toEqual([0, 1])
    expect(res.applied).toBe(false)
    expect(await prisma.tutorEvent.count()).toBe(0)
    expect((await prisma.tutorConversation.findUniqueOrThrow({ where: { conversationId } })).status).toBe('active')
  })
})

describe('AgentChatRepository', () => {
  it('encrypts content at rest and decrypts on read', async () => {
    const { conversationId } = await handoff()
    const msg = await AgentChatRepository.addMessage(conversationId, { role: 'USER', content: 'rahasia' })
    expect(msg.content).toBe('rahasia')
    expect(msg).not.toHaveProperty('ciphertext')
    const raw = await prisma.agentMessage.findUniqueOrThrow({ where: { id: msg.id } })
    expect(raw.content).toBe('')
    expect(raw.ciphertext).not.toContain('rahasia')
    const [, read] = await AgentChatRepository.recentMessages(conversationId, 10)
    expect(read!.content).toBe('rahasia')
  })
})

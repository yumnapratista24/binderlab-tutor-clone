import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'

vi.mock('@/lib/prisma', async () => (await import('../support/db')).prismaModule)

import { resetTestDatabase, setupTestDatabase } from '../support/db'
import { applyTestEnv, TEST_BOT_ID, TEST_PLATFORM_SECRET } from '../support/env'
import { readNdjson, startTestServer, type TestServer } from '../support/app'
import { FakeLlmProvider } from '../support/fakeProvider'
import { rateLimiter } from '@/lib/rate-limit'
import { ensureSeeded } from '@/services/seed'
import { setProviderFactoryForTesting } from '@/services/ai/resolveProvider'
import { resetBudgetCache } from '@/services/ai/budget'
import { setPriceLookupForTesting } from '@/services/ai/estimateCost'
import { LlmCallRepository } from '@/repositories/llmCall.repository'
import { signTutorToken } from '@/utils/auth/token'
import { TUTOR_CLASS_INACTIVE_MESSAGE, TUTOR_FAIL_CLOSED_MESSAGE, TUTOR_JUDGE_UNAVAILABLE_MESSAGE } from '@/lib/tutor/tutorPolicy'
import { VERIFICATION_ASK_INTRO } from '@/lib/tutor/tutorVerification'

let prisma: PrismaClient
let server: TestServer
let provider: FakeLlmProvider
let cid: string
let token: string

const fixture = JSON.parse(readFileSync(join(__dirname, '../../fixtures/binderlab/topic-handoff.json'), 'utf8'))

async function api(method: string, path: string, body?: unknown, credential = token) {
  return fetch(`${server.url}${path}`, {
    method,
    headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
}

async function json(method: string, path: string, body?: unknown, credential = token) {
  const res = await api(method, path, body, credential)
  return { status: res.status, body: await res.json() }
}

async function send(content: string) {
  const res = await api('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content })
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toBe('application/x-ndjson')
  expect(res.headers.get('x-response-type')).toBe('stream')
  return readNdjson(res)
}

const textOf = (lines: Array<Record<string, unknown>>) => lines.filter((l) => l.type === 'text').map((l) => l.text).join('')

async function gaps() {
  const res = await json('GET', `/api/tutoring/tutor-conversation/${cid}`)
  expect(res.status).toBe(200)
  return res.body as { status: string; gaps: Array<Record<string, any>> }
}

async function calls() {
  return prisma.llmCall.findMany({ where: { conversationId: cid }, orderBy: { createdAt: 'asc' } })
}

beforeAll(async () => {
  applyTestEnv()
  setPriceLookupForTesting(async () => ({ prompt: 1e-6, completion: 2e-6 }))
  prisma = await setupTestDatabase()
  server = await startTestServer()
})

afterAll(async () => {
  setProviderFactoryForTesting(null)
  setPriceLookupForTesting(null)
  await server.close()
})

beforeEach(async () => {
  await resetTestDatabase()
  rateLimiter.reset()
  resetBudgetCache()
  await ensureSeeded()
  await prisma.bot.update({ where: { id: TEST_BOT_ID }, data: { systemPrompt: 'Kamu tutor fisika yang sabar.' } })
  provider = new FakeLlmProvider()
  setProviderFactoryForTesting(() => provider)
  const lookup = await fetch(`${server.url}/api/integrations/binderlab/user-lookup`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TEST_PLATFORM_SECRET}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'siswa@kampus.ac.id' })
  })
  const ownerId = (await lookup.json()).binder_user_id
  const res = await fetch(`${server.url}/api/integrations/binderlab/tutor-conversations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TEST_PLATFORM_SECRET}`, 'X-Bot-ID': TEST_BOT_ID, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...fixture, owner_id: ownerId })
  })
  const body = await res.json()
  cid = body.conversation_id
  token = signTutorToken(cid, 0)
})

describe('tutoring end-to-end (fake provider)', () => {
  it('runs the full ladder: drive -> fail -> pass + verify ask -> verify pass + next-topic -> dispute -> skip -> completed', async () => {
    const t = await json('GET', `/api/t/${token}`)
    expect(t).toEqual({
      status: 200,
      body: {
        conversation_id: cid,
        title: 'Ulangan Bab 3',
        class_label: 'Fisika 10A',
        status: 'active',
        locale: 'id',
        agent: { id: TEST_BOT_ID, name: 'Binder Tutor', username: 'binder-tutor', avatar: null }
      }
    })

    const drive = await send('halo, aku mau belajar')
    expect(drive[0]).toMatchObject({ type: 'meta', user_message_id: expect.any(String), assistant_message_id: expect.any(String) })
    expect(drive.some((l) => l.type === 'reasoning')).toBe(false)
    expect(textOf(drive)).toBe('Ayo kita bahas. Menurutmu kenapa? Coba jelaskan?')
    expect(drive.at(-1)).toEqual({ type: 'done', usage: { inputTokens: 1000, outputTokens: 50 }, stopReason: 'stop' })
    const replyParams = provider.streamCalls[0]!
    expect(replyParams.system).toContain('Kamu tutor fisika yang sabar.')
    expect(replyParams.system).toContain('# Mode tutor rubrik')
    expect(replyParams.system).not.toContain('# Memory tools')
    expect(replyParams.systemTail).toMatch(/^# Current time\n/)
    expect(replyParams.systemTail).toContain('# STATUS GAP')
    expect(replyParams.maxTokens).toBe(8000)
    expect(replyParams.model).toBe('deepseek/deepseek-v4-flash')
    let state = await gaps()
    expect(state.gaps[0]).toMatchObject({ gap_id: 'cp-1', status: 'in_progress', awaiting_evidence: true })
    expect(state.gaps[0]).not.toHaveProperty('binderlab_gap_id')

    provider.queueJudge('fail', ['hubungan F dan a'])
    const fail = await send('karena bendanya berat')
    expect(textOf(fail)).toBe('Ayo kita bahas. Menurutmu kenapa? Coba jelaskan?')
    expect(provider.chatCalls[0]!.model).toBe('deepseek/deepseek-v4-flash')
    state = await gaps()
    expect(state.gaps[0]).toMatchObject({ status: 'in_progress', attempts: 1, last_verdict: 'fail' })

    provider.queueJudge('pass').queueChat('{"question":"Kalau massanya dua kali lipat dengan gaya sama, apa yang terjadi pada percepatannya?"}')
    const pass = await send('percepatan sebanding gaya dan berbanding terbalik dengan massa, a = F/m')
    expect(textOf(pass)).toBe(
      `${VERIFICATION_ASK_INTRO}\n\nKalau massanya dua kali lipat dengan gaya sama, apa yang terjadi pada percepatannya?`
    )
    expect(provider.streamCalls).toHaveLength(2)
    state = await gaps()
    expect(state.gaps[0]).toMatchObject({ status: 'verifying' })
    expect(state.gaps[0]).not.toHaveProperty('verification_question')

    const dispute = await json('POST', `/api/tutoring/tutor-conversation/${cid}/gaps/cp-2/dispute`, { reason: 'soalnya ambigu' })
    expect(dispute.status).toBe(200)
    expect(dispute.body.status).toBe('active')

    provider.queueJudge('pass')
    const verified = await send('percepatannya jadi setengah')
    expect(textOf(verified)).toBe(
      'Jawabanmu tepat, konsep Hukum Newton sudah selesai kamu kerjakan.\n\nAda 1 konsep lagi yang belum kamu kuasai. Mau lanjut ke konsep itu sekarang?'
    )
    const messages = await json('GET', `/api/v3/ai-agents/conversations/${cid}/messages`)
    const last = messages.body.at(-1)
    expect(last).toMatchObject({ role: 'ASSISTANT', status: 'COMPLETE', attachments: [] })
    expect(last.metadata).toEqual({
      kind: 'tutor_next_topics',
      topics: [{ topic_id: 't-2', topic_label: 'Energi', topic_order: 1, checkpoints: [{ gap_id: 'cp-3', checkpoint_label: 'Energi kinetik' }] }]
    })
    expect(last).not.toHaveProperty('ciphertext')
    state = await gaps()
    expect(state.gaps[0]!.status).toBe('closed')

    const skip = await json('POST', `/api/tutoring/tutor-conversation/${cid}/gaps/cp-3/skip`, {})
    expect(skip.status).toBe(200)
    expect(skip.body.status).toBe('completed')
    const again = await json('POST', `/api/tutoring/tutor-conversation/${cid}/gaps/cp-3/skip`, {})
    expect(again).toEqual({ status: 409, body: { message: 'gap already terminal' } })
    const missing = await json('POST', `/api/tutoring/tutor-conversation/${cid}/gaps/nope/skip`, {})
    expect(missing).toEqual({ status: 404, body: { message: 'gap not found' } })

    const thread = await prisma.tutorConversation.findUniqueOrThrow({ where: { conversationId: cid } })
    expect(thread.status).toBe('completed')
    expect(thread.completedAt).toBeInstanceOf(Date)
    const events = await prisma.tutorEvent.findMany({ where: { tutorConversationId: thread.id }, orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }] })
    const types = events.map((e) => `${e.gapId}:${e.type}`)
    expect(types).toContain('lab-gap-1:judged')
    expect(types).toContain('lab-gap-1:verification_asked')
    expect(types).toContain('lab-gap-1:verification_judged')
    expect(types).toContain('lab-gap-2:disputed')
    expect(types).toContain('lab-gap-3:skipped')
    expect(events.find((e) => e.type === 'disputed')!.payload).toEqual({ reason: 'soalnya ambigu' })

    const roles = (await calls()).map((c) => c.role)
    expect(roles).toEqual(['REPLY', 'JUDGE', 'REPLY', 'JUDGE', 'VERIFY', 'JUDGE'])
    const reply = (await calls())[0]!
    expect(reply).toMatchObject({ model: 'deepseek/deepseek-v4-flash', inputTokens: 1000, outputTokens: 50, upstreamProvider: 'DeepSeek', status: 'COMPLETE', estimated: false })
    expect(Number(reply.costUsd)).toBeCloseTo(0.001)

    const done = await send('makasih')
    expect(done.at(-1)!.type).toBe('done')
  })

  it('fails closed with the judge-unavailable message when the judge output never parses', async () => {
    await send('halo')
    provider.queueChat('bukan json').queueChat('masih bukan json')
    const lines = await send('jawabanku begini')
    expect(textOf(lines)).toBe(TUTOR_JUDGE_UNAVAILABLE_MESSAGE)
    expect(lines.at(-1)).toEqual({ type: 'done' })
  })

  it('answers TUTOR_CLASS_INACTIVE_MESSAGE once the class is archived', async () => {
    await prisma.classTutor.updateMany({ data: { status: 'archived' } })
    const lines = await send('halo')
    expect(textOf(lines)).toBe(TUTOR_CLASS_INACTIVE_MESSAGE)
    expect(provider.streamCalls).toHaveLength(0)
  })

  it('fails closed when the daily LLM budget is spent', async () => {
    await prisma.llmCall.create({
      data: { conversationId: cid, role: 'REPLY', model: 'x', latencyMs: 1, status: 'COMPLETE', costUsd: 51 }
    })
    const lines = await send('halo')
    expect(textOf(lines)).toBe(TUTOR_FAIL_CLOSED_MESSAGE)
  })

  it('409 turn in-flight while a recent assistant row is still PENDING', async () => {
    await prisma.agentMessage.create({ data: { conversationId: cid, role: 'ASSISTANT', content: '', status: 'PENDING' } })
    const res = await json('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content: 'halo' })
    const pending = await prisma.agentMessage.findFirstOrThrow({ where: { conversationId: cid, status: 'PENDING' } })
    expect(res).toEqual({
      status: 409,
      body: { message: 'turn in-flight', code: 'TURN_IN_FLIGHT', assistant_message_id: pending.id }
    })
  })

  it('lazily fails a PENDING assistant row older than the in-flight window on read, and unblocks sending', async () => {
    const stale = await prisma.agentMessage.create({
      data: { conversationId: cid, role: 'ASSISTANT', content: '', status: 'PENDING', createdAt: new Date(Date.now() - 3 * 60 * 1000 - 1000) }
    })
    expect((await send('halo')).at(-1)).toMatchObject({ type: 'done' })
    await json('GET', `/api/v3/ai-agents/conversations/${cid}/messages`)
    const row = await prisma.agentMessage.findUniqueOrThrow({ where: { id: stale.id } })
    expect(row.status).toBe('FAILED')
    expect(row.metadata).toEqual({ error: 'interrupted' })
  })

  it('validates content and rejects unsupported fields with 422', async () => {
    expect((await json('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content: '   ' })).status).toBe(422)
    expect((await json('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content: 'x'.repeat(4001) })).status).toBe(422)
    expect((await json('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content: 'hai', attachmentIds: ['a'] })).status).toBe(422)
  })

  it('rate limits a token to 6 turns per 30 s', async () => {
    for (let i = 0; i < 6; i++) await send(`pesan ${i}`)
    const res = await json('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content: 'lagi' })
    expect(res.status).toBe(429)
    expect(res.body).toMatchObject({ message: 'You are sending messages too quickly. Wait a moment and try again.', retry_after_ms: expect.any(Number) })
  })

  it('a provider failure on the first token becomes an HTTP status and a FAILED row', async () => {
    const { ProviderError } = await import('@/services/ai/types')
    provider.chatStream = async function* () {
      throw new ProviderError('rate_limit', 'Provider rate limit', 429)
    } as never
    const res = await json('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content: 'halo' })
    expect(res).toEqual({ status: 429, body: { message: 'Provider rate limit', kind: 'rate_limit' } })
    const failed = await prisma.agentMessage.findFirstOrThrow({ where: { conversationId: cid, status: 'FAILED' } })
    expect(failed.metadata).toEqual({ error: 'rate_limit', message: 'Provider rate limit' })
    const [reply] = await calls()
    expect([reply!.role, reply!.status, reply!.estimated]).toEqual(['REPLY', 'FAILED', true])
    expect(Number(reply!.costUsd)).toBeGreaterThan(0)
  })

  it('records a FAILED, estimated and priced JUDGE row when the judge call throws', async () => {
    await send('halo')
    const { ProviderError } = await import('@/services/ai/types')
    const timeouts: Array<number | undefined> = []
    provider.chat = async (params) => {
      timeouts.push(params.timeoutMs)
      throw new ProviderError('timeout', 'Provider timeout')
    }
    const res = await json('POST', `/api/v3/ai-agents/conversations/${cid}/messages`, { content: 'jawabanku begini' })
    expect(res.status).toBe(504)
    expect(timeouts).toEqual([30_000])
    const judge = (await calls()).find((c) => c.role === 'JUDGE')!
    expect(judge).toMatchObject({ status: 'FAILED', estimated: true, error: 'Provider timeout' })
    expect(judge.inputTokens).toBeGreaterThan(0)
    expect(Number(judge.costUsd)).toBeGreaterThan(0)
  })

  it('fails closed when the budget query itself fails', async () => {
    const spy = vi.spyOn(LlmCallRepository, 'costSince').mockRejectedValue(new Error('db down'))
    try {
      const lines = await send('halo')
      expect(textOf(lines)).toBe(TUTOR_FAIL_CLOSED_MESSAGE)
      expect(provider.streamCalls).toHaveLength(0)
    } finally {
      spy.mockRestore()
    }
  })

  it('finishes the turn in the background when the client disconnects mid-stream, and a normal turn is not cut', async () => {
    provider.replyDelayMs = 150
    provider.queueReply('satu ', 'dua ', 'tiga ', 'empat?')
    const controller = new AbortController()
    const res = await fetch(`${server.url}/api/v3/ai-agents/conversations/${cid}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'halo' }),
      signal: controller.signal
    })
    const reader = res.body!.getReader()
    await reader.read()
    controller.abort()
    await new Promise((r) => setTimeout(r, 900))
    const rows = await calls()
    expect(rows.map((c) => [c.role, c.status, c.estimated])).toEqual([['REPLY', 'COMPLETE', false]])
    const finished = await prisma.agentMessage.findFirstOrThrow({
      where: { conversationId: cid, role: 'ASSISTANT' },
      orderBy: { createdAt: 'desc' }
    })
    expect(finished.status).toBe('COMPLETE')
    const transcript = await json('GET', `/api/v3/ai-agents/conversations/${cid}/messages`)
    expect(transcript.body.find((m: { id: string }) => m.id === finished.id)).toMatchObject({
      status: 'COMPLETE',
      content: 'satu dua tiga empat?'
    })

    provider.replyDelayMs = 20
    rateLimiter.reset()
    provider.queueReply('a ', 'b ', 'c ', 'd?')
    const full = await send('lagi')
    expect(textOf(full)).toBe('a b c d?')
    const assistant = await prisma.agentMessage.findFirstOrThrow({
      where: { conversationId: cid, role: 'ASSISTANT' },
      orderBy: { createdAt: 'desc' }
    })
    expect(assistant.status).toBe('COMPLETE')
  })
})

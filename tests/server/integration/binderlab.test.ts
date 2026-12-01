import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'

vi.mock('@/lib/prisma', async () => (await import('../support/db')).prismaModule)

import { resetTestDatabase, setupTestDatabase } from '../support/db'
import { applyTestEnv, TEST_BOT_ID, TEST_PLATFORM_SECRET } from '../support/env'
import { startTestServer, type TestServer } from '../support/app'
import { rateLimiter } from '@/lib/rate-limit'
import { ensureSeeded } from '@/services/seed'
import { signTutorToken } from '@/utils/auth/token'

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '../../fixtures/binderlab', name), 'utf8')) as Record<string, any>

let prisma: PrismaClient
let server: TestServer

const auth = (extra: Record<string, string> = {}) => ({
  Authorization: `Bearer ${TEST_PLATFORM_SECRET}`,
  'Content-Type': 'application/json',
  'X-Bot-ID': TEST_BOT_ID,
  ...extra
})

async function call(method: string, path: string, body?: unknown, headers = auth()) {
  const res = await fetch(`${server.url}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers }
}

async function lookup(email: string): Promise<string> {
  const res = await call('POST', '/api/integrations/binderlab/user-lookup', { email })
  expect(res.status).toBe(200)
  return res.body.binder_user_id
}

async function handoff(overrides: Record<string, unknown> = {}, ownerEmail = 'siswa@kampus.ac.id') {
  const payload = { ...fixture('topic-handoff.json'), owner_id: await lookup(ownerEmail), ...overrides }
  return call('POST', '/api/integrations/binderlab/tutor-conversations', payload)
}

beforeAll(async () => {
  applyTestEnv()
  prisma = await setupTestDatabase()
  server = await startTestServer()
})

afterAll(async () => {
  await server.close()
})

beforeEach(async () => {
  await resetTestDatabase()
  rateLimiter.reset()
  await ensureSeeded()
})

describe('binderlab auth', () => {
  it('rejects a missing or wrong platform token with 401 INVALID_PLATFORM_TOKEN', async () => {
    const res = await call('GET', '/api/integrations/binderlab/agents', undefined, { Authorization: 'Bearer nope' })
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Invalid platform credentials', code: 'INVALID_PLATFORM_TOKEN' })
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('does not spend the integration rate limit on unauthenticated calls', async () => {
    const before = rateLimiter.size()
    for (let i = 0; i < 5; i++) {
      const res = await call('GET', '/api/integrations/binderlab/agents', undefined, { Authorization: 'Bearer nope' })
      expect(res.status).toBe(401)
    }
    expect(rateLimiter.size()).toBe(before)
    expect((await call('GET', '/api/integrations/binderlab/agents')).status).toBe(200)
  })

  it('requires X-Bot-ID on bot-addressed routes and 404s any id other than the singleton', async () => {
    const missing = await call('POST', '/api/integrations/binderlab/tutor-conversations', {}, auth({ 'X-Bot-ID': '' }))
    expect(missing.status).toBe(401)
    expect(missing.body.code).toBe('MISSING_BOT_ID')
    const other = await call('POST', '/api/integrations/binderlab/tutor-conversations', {}, auth({ 'X-Bot-ID': 'old-binderr-bot' }))
    expect(other.status).toBe(404)
    expect(other.body).toEqual({ error: 'Bot not found', code: 'BOT_NOT_FOUND' })
  })
})

describe('GET /agents', () => {
  it('always returns the single tutor agent', async () => {
    for (const q of ['', '?owner_binder_user_ids=a,b']) {
      const res = await call('GET', `/api/integrations/binderlab/agents${q}`)
      expect(res.status).toBe(200)
      expect(res.body).toEqual({
        agents: [{ bot_id: TEST_BOT_ID, name: 'Binder Tutor', owner_binder_user_id: null, owner_name: null }]
      })
    }
  })
})

describe('POST /user-lookup', () => {
  it('upserts a student row on single lookup (normalized email, stable id, never 404)', async () => {
    const a = await lookup('  Siswa@Kampus.AC.ID ')
    const b = await lookup('siswa@kampus.ac.id')
    expect(a).toBe(b)
    expect(await prisma.student.count()).toBe(1)
    expect((await prisma.student.findUnique({ where: { id: a } }))?.email).toBe('siswa@kampus.ac.id')
  })

  it('batch returns only existing rows and creates nothing', async () => {
    const id = await lookup('ada@kampus.ac.id')
    const res = await call('POST', '/api/integrations/binderlab/user-lookup', {
      emails: ['ADA@kampus.ac.id', 'dosen@kampus.ac.id', 'not-an-email']
    })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      results: [
        { email: 'ADA@kampus.ac.id', binder_user_id: id },
        { email: 'dosen@kampus.ac.id', binder_user_id: null },
        { email: 'not-an-email', binder_user_id: null }
      ]
    })
    expect(await prisma.student.count()).toBe(1)
  })

  it('validates input like binderr_be', async () => {
    expect((await call('POST', '/api/integrations/binderlab/user-lookup', { email: 'x' })).body).toEqual({
      error: 'email must be a valid email address',
      code: 'INVALID_EMAIL'
    })
    expect((await call('POST', '/api/integrations/binderlab/user-lookup', { emails: [] })).body.code).toBe('INVALID_EMAILS')
    expect((await call('POST', '/api/integrations/binderlab/user-lookup', { email: 'a@b.co', emails: ['a@b.co'] })).body.code).toBe(
      'INVALID_REQUEST'
    )
  })
})

describe('POST /tutor-conversations (handoff)', () => {
  it('creates conversation + encrypted opening + thread and returns 201 with tutor_url', async () => {
    const res = await handoff()
    expect(res.status).toBe(201)
    expect(res.body).toEqual({
      conversation_id: expect.any(String),
      opening_message_id: expect.any(String),
      created: true,
      notified: true,
      tutor_url: `https://tutor.test/t/${signTutorToken(res.body.conversation_id, 0)}`
    })
    const msg = await prisma.agentMessage.findUniqueOrThrow({ where: { id: res.body.opening_message_id } })
    expect(msg.content).toBe('')
    expect(msg.ciphertext).toBeTruthy()
    expect((msg.metadata as any).kind).toBe('binderlab_report_card')
    const convo = await prisma.agentConversation.findUniqueOrThrow({ where: { id: res.body.conversation_id } })
    expect(convo).toMatchObject({ title: 'Ulangan Bab 3', unreadCount: 1, botId: TEST_BOT_ID })
    const thread = await prisma.tutorConversation.findUniqueOrThrow({ where: { conversationId: convo.id } })
    const gaps = (thread.gaps as any).gaps
    expect(gaps.map((g: any) => [g.gap_id, g.status])).toEqual([
      ['cp-1', 'open'],
      ['cp-2', 'open'],
      ['cp-3', 'passed']
    ])
    const classTutor = await prisma.classTutor.findUniqueOrThrow({ where: { externalClassId: 'class-fis-10a' } })
    expect(classTutor).toMatchObject({ classLabel: 'Fisika 10A', teacherName: 'Bu Sari', courseName: 'Fisika', status: 'active' })
    expect(await prisma.tutorAssessment.count()).toBe(1)
  })

  it('is idempotent on session_ref: 200 created:false, same ids and tutor_url', async () => {
    const first = await handoff()
    const second = await handoff()
    expect(second.status).toBe(200)
    expect(second.body).toEqual({ ...first.body, created: false, notified: false })
    expect(await prisma.agentConversation.count()).toBe(1)
  })

  it('validates required fields with binderr_be codes', async () => {
    const owner = await lookup('siswa@kampus.ac.id')
    const base = { ...fixture('topic-handoff.json'), owner_id: owner }
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ owner_id: undefined }, 'MISSING_OWNER_ID'],
      [{ external_class_id: undefined }, 'MISSING_EXTERNAL_CLASS_ID'],
      [{ session: { ...base.session, session_ref: undefined } }, 'MISSING_SESSION_REF'],
      [{ session: { ...base.session, topics: undefined } }, 'MISSING_TOPICS'],
      [{ bot_id: 'other-bot' }, 'BOT_ID_MISMATCH']
    ]
    for (const [patch, code] of cases) {
      const res = await call('POST', '/api/integrations/binderlab/tutor-conversations', { ...base, ...patch })
      expect(res.status).toBe(400)
      expect(res.body.code).toBe(code)
    }
  })

  it('409 CLASS_TUTOR_ARCHIVED when the class was unassigned', async () => {
    await handoff()
    const put = await call('PUT', `/api/integrations/binderlab/class-tutors/${TEST_BOT_ID}/class-fis-10a`, {
      ...fixture('enrollment-sync.json'),
      status: 'inactive'
    })
    expect(put.status).toBe(200)
    const res = await handoff({ session: { ...fixture('topic-handoff.json').session, session_ref: 'sess-2' } })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'Class tutor is archived', code: 'CLASS_TUTOR_ARCHIVED' })
  })

  it('supersedes the earlier active thread for the same assessment', async () => {
    const first = await handoff()
    const second = await handoff({ session: { ...fixture('topic-handoff.json').session, session_ref: 'sess-2' } })
    expect(second.status).toBe(201)
    const old = await prisma.tutorConversation.findUniqueOrThrow({ where: { conversationId: first.body.conversation_id } })
    expect(old.status).toBe('superseded')
  })

  it('accepts a legacy owner id with no students row by creating a placeholder student', async () => {
    const payload = { ...fixture('topic-handoff.json'), owner_id: 'legacy-binder-user' }
    const res = await call('POST', '/api/integrations/binderlab/tutor-conversations', payload)
    expect(res.status).toBe(201)
    const student = await prisma.student.findUniqueOrThrow({ where: { id: 'legacy-binder-user' } })
    expect(student.email).toBe('legacy+legacy-binder-user@invalid')
  })

  it('routes a handoff for a merged student id to the merge target', async () => {
    const target = await prisma.student.create({ data: { email: 'baru@kampus.ac.id' } })
    const merged = await prisma.student.create({ data: { email: 'merged+x@invalid', mergedIntoId: target.id } })
    const res = await call('POST', '/api/integrations/binderlab/tutor-conversations', {
      ...fixture('topic-handoff.json'),
      owner_id: merged.id
    })
    expect(res.status).toBe(201)
    const convo = await prisma.agentConversation.findUniqueOrThrow({ where: { id: res.body.conversation_id } })
    expect(convo.ownerId).toBe(target.id)
  })
})

describe('class-tutors PUT + unassign', () => {
  it('upserts active, archives on inactive, reports classes served', async () => {
    const put = await call('PUT', `/api/integrations/binderlab/class-tutors/${TEST_BOT_ID}/class-a`, fixture('enrollment-sync.json'))
    expect(put.status).toBe(200)
    expect(put.body).toEqual({ granted: [], revoked: [], unchanged: [], unknown_users: [], classes_served_by_this_bot: ['class-a'] })
    const off = await call('PUT', `/api/integrations/binderlab/class-tutors/${TEST_BOT_ID}/class-a`, { status: 'inactive' })
    expect(off.body.classes_served_by_this_bot).toEqual([])
    expect((await prisma.classTutor.findUniqueOrThrow({ where: { externalClassId: 'class-a' } })).status).toBe('archived')
  })

  it('403 BOT_ID_MISMATCH when the path bot differs from X-Bot-ID', async () => {
    const res = await call('PUT', '/api/integrations/binderlab/class-tutors/other/class-a', fixture('enrollment-sync.json'))
    expect(res.status).toBe(403)
    expect(res.body.code).toBe('BOT_ID_MISMATCH')
  })

  it('unassign archives an assigned class and 404s an unknown one', async () => {
    await call('PUT', `/api/integrations/binderlab/class-tutors/${TEST_BOT_ID}/class-a`, fixture('enrollment-sync.json'))
    const res = await call('POST', `/api/integrations/binderlab/class-tutors/${TEST_BOT_ID}/class-a/unassign`, { reason: 'semester over' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ archived: true, external_class_id: 'class-a', reason: 'semester over', classes_served_by_this_bot: [] })
    const missing = await call('POST', `/api/integrations/binderlab/class-tutors/${TEST_BOT_ID}/nope/unassign`, {})
    expect(missing.status).toBe(404)
    expect(missing.body.code).toBe('CLASS_TUTOR_NOT_FOUND')
  })
})

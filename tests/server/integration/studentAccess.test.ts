import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'

vi.mock('@/lib/prisma', async () => (await import('../support/db')).prismaModule)

import { resetTestDatabase, setupTestDatabase } from '../support/db'
import { applyTestEnv, TEST_BOT_ID, TEST_PLATFORM_SECRET, TEST_SUPABASE_URL } from '../support/env'
import { startTestServer, type TestServer } from '../support/app'
import { installTestJwks, signStudentJwt } from '../support/jwt'
import { rateLimiter } from '@/lib/rate-limit'
import { ensureSeeded } from '@/services/seed'
import { signTutorToken } from '@/utils/auth/token'

let prisma: PrismaClient
let server: TestServer
const fixture = JSON.parse(readFileSync(join(__dirname, '../../fixtures/binderlab/topic-handoff.json'), 'utf8'))

async function call(method: string, path: string, credential?: string, body?: unknown) {
  const res = await fetch(`${server.url}${path}`, {
    method,
    headers: { ...(credential ? { Authorization: `Bearer ${credential}` } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

async function handoffFor(email: string, sessionRef: string, classId = 'class-fis-10a') {
  const platform = { Authorization: `Bearer ${TEST_PLATFORM_SECRET}`, 'Content-Type': 'application/json' }
  const lookup = await fetch(`${server.url}/api/integrations/binderlab/user-lookup`, {
    method: 'POST',
    headers: platform,
    body: JSON.stringify({ email })
  })
  const ownerId = (await lookup.json()).binder_user_id as string
  const res = await fetch(`${server.url}/api/integrations/binderlab/tutor-conversations`, {
    method: 'POST',
    headers: { ...platform, 'X-Bot-ID': TEST_BOT_ID },
    body: JSON.stringify({
      ...fixture,
      owner_id: ownerId,
      external_class_id: classId,
      assessment: { ...fixture.assessment, id: `asm-${sessionRef}` },
      session: { ...fixture.session, session_ref: sessionRef }
    })
  })
  return { ownerId, cid: (await res.json()).conversation_id as string }
}

beforeAll(async () => {
  applyTestEnv()
  prisma = await setupTestDatabase()
  server = await startTestServer()
  await installTestJwks()
})

afterAll(async () => {
  await server.close()
})

beforeEach(async () => {
  await resetTestDatabase()
  rateLimiter.reset()
  await ensureSeeded()
})

describe('Supabase JWT verification', () => {
  it('accepts a valid ES256 token and rejects wrong aud/iss, anonymous, missing email, garbage', async () => {
    const sub = randomUUID()
    expect((await call('GET', '/api/me', await signStudentJwt({ sub, email: 'a@kampus.ac.id' }))).status).toBe(200)
    for (const bad of [
      await signStudentJwt({ sub, email: 'a@kampus.ac.id', aud: 'other' }),
      await signStudentJwt({ sub, email: 'a@kampus.ac.id', iss: 'https://evil.test/auth/v1' }),
      await signStudentJwt({ sub, email: 'a@kampus.ac.id', isAnonymous: true }),
      await signStudentJwt({ sub, email: 'a@kampus.ac.id', role: 'anon' }),
      await signStudentJwt({ sub }),
      await signStudentJwt({ sub: 'not-a-uuid', email: 'a@kampus.ac.id' }),
      'aaa.bbb.ccc'
    ]) {
      expect(await call('GET', '/api/me', bad)).toEqual({ status: 401, body: { message: 'unauthorized' } })
    }
    expect((await call('GET', '/api/me')).status).toBe(401)
  })

  it('accepts an HS256 token signed with the legacy secret', async () => {
    process.env.NUXT_SUPABASE_JWT_SECRET = 'legacy-hs256-secret-for-tests-0123456789'
    const jwt = await new SignJWT({ email: 'hs@kampus.ac.id', role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(randomUUID())
      .setAudience('authenticated')
      .setIssuer(`${TEST_SUPABASE_URL}/auth/v1`)
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(process.env.NUXT_SUPABASE_JWT_SECRET))
    expect((await call('GET', '/api/me', jwt)).status).toBe(200)
    delete process.env.NUXT_SUPABASE_JWT_SECRET
  })
})

describe('GET /api/me claim flow', () => {
  it('claims the handoff row for the confirmed email and fills display_name', async () => {
    const { ownerId } = await handoffFor('siswa@kampus.ac.id', 's1')
    const sub = randomUUID()
    const jwt = await signStudentJwt({ sub, email: 'Siswa@Kampus.ac.id', name: 'Siti' })
    const res = await call('GET', '/api/me', jwt)
    expect(res).toEqual({
      status: 200,
      body: { student: { id: ownerId, email: 'siswa@kampus.ac.id', display_name: 'Siti', auth_user_id: sub }, claimed: 1 }
    })
    expect((await call('GET', '/api/me', jwt)).body.claimed).toBe(1)
  })

  it('creates a student row when no handoff exists yet', async () => {
    const res = await call('GET', '/api/me', await signStudentJwt({ sub: randomUUID(), email: 'baru@kampus.ac.id' }))
    expect(res.status).toBe(200)
    expect(res.body.claimed).toBe(0)
    expect(await prisma.student.count()).toBe(1)
  })

  it('is idempotent under concurrent calls', async () => {
    await handoffFor('siswa@kampus.ac.id', 's1')
    const jwt = await signStudentJwt({ sub: randomUUID(), email: 'siswa@kampus.ac.id' })
    const results = await Promise.all([call('GET', '/api/me', jwt), call('GET', '/api/me', jwt), call('GET', '/api/me', jwt)])
    expect(results.map((r) => r.status)).toEqual([200, 200, 200])
    expect(new Set(results.map((r) => r.body.student.id)).size).toBe(1)
    expect(await prisma.student.count()).toBe(1)
  })

  it('409 EMAIL_CLAIMED_BY_OTHER_ACCOUNT when another account holds the email', async () => {
    await call('GET', '/api/me', await signStudentJwt({ sub: randomUUID(), email: 'siswa@kampus.ac.id' }))
    const res = await call('GET', '/api/me', await signStudentJwt({ sub: randomUUID(), email: 'siswa@kampus.ac.id' }))
    expect(res).toEqual({
      status: 409,
      body: { message: 'email already claimed by another account', code: 'EMAIL_CLAIMED_BY_OTHER_ACCOUNT' }
    })
  })

  it('changes email in place, or merges an unclaimed row that already holds the new email', async () => {
    const sub = randomUUID()
    const { ownerId } = await handoffFor('lama@kampus.ac.id', 's1')
    await call('GET', '/api/me', await signStudentJwt({ sub, email: 'lama@kampus.ac.id' }))
    const plain = await call('GET', '/api/me', await signStudentJwt({ sub, email: 'tengah@kampus.ac.id' }))
    expect(plain.body.student).toMatchObject({ id: ownerId, email: 'tengah@kampus.ac.id' })

    const other = await handoffFor('baru@kampus.ac.id', 's2', 'class-b')
    const merged = await call('GET', '/api/me', await signStudentJwt({ sub, email: 'baru@kampus.ac.id' }))
    expect(merged.body).toMatchObject({ student: { id: ownerId, email: 'baru@kampus.ac.id' }, claimed: 2 })
    const old = await prisma.student.findUniqueOrThrow({ where: { id: other.ownerId } })
    expect(old).toMatchObject({ mergedIntoId: ownerId, email: `merged+${other.ownerId}@invalid` })

    const lookup = await fetch(`${server.url}/api/integrations/binderlab/user-lookup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TEST_PLATFORM_SECRET}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'baru@kampus.ac.id' })
    })
    expect((await lookup.json()).binder_user_id).toBe(ownerId)
  })

  it('keeps the old email as an alias so later handoffs under it land in the account', async () => {
    const sub = randomUUID()
    const { ownerId } = await handoffFor('lama@kampus.ac.id', 's1')
    await call('GET', '/api/me', await signStudentJwt({ sub, email: 'lama@kampus.ac.id' }))
    await call('GET', '/api/me', await signStudentJwt({ sub, email: 'baru@kampus.ac.id' }))
    const later = await handoffFor('lama@kampus.ac.id', 's2', 'class-b')
    expect(later.ownerId).toBe(ownerId)
    const me = await call('GET', '/api/me', await signStudentJwt({ sub, email: 'baru@kampus.ac.id' }))
    expect(me.body).toMatchObject({ student: { id: ownerId, email: 'baru@kampus.ac.id' }, claimed: 2 })

    const back = await call('GET', '/api/me', await signStudentJwt({ sub, email: 'lama@kampus.ac.id' }))
    expect(back.body.student).toMatchObject({ id: ownerId, email: 'lama@kampus.ac.id' })
    expect((await handoffFor('baru@kampus.ac.id', 's3', 'class-c')).ownerId).toBe(ownerId)

    const stranger = await call('GET', '/api/me', await signStudentJwt({ sub: randomUUID(), email: 'baru@kampus.ac.id' }))
    expect(stranger.status).toBe(200)
    expect(stranger.body.student.id).not.toBe(ownerId)
    expect(stranger.body.claimed).toBe(0)
  })

  it('PATCH /api/me updates display_name', async () => {
    const jwt = await signStudentJwt({ sub: randomUUID(), email: 'a@kampus.ac.id' })
    const res = await call('PATCH', '/api/me', jwt, { display_name: '  Budi  ' })
    expect(res.status).toBe(200)
    expect(res.body.student.display_name).toBe('Budi')
    expect((await call('PATCH', '/api/me', jwt, { display_name: 5 })).status).toBe(422)
  })
})

describe('conversation authorization matrix', () => {
  it('token vs JWT owner vs other student', async () => {
    const mine = await handoffFor('siswa@kampus.ac.id', 's1')
    const theirs = await handoffFor('lain@kampus.ac.id', 's2', 'class-b')
    const myJwt = await signStudentJwt({ sub: randomUUID(), email: 'siswa@kampus.ac.id' })
    await call('GET', '/api/me', myJwt)
    const myToken = signTutorToken(mine.cid, 0)
    const theirToken = signTutorToken(theirs.cid, 0)

    for (const path of [`/api/tutoring/tutor-conversation/${mine.cid}`, `/api/v3/ai-agents/conversations/${mine.cid}`]) {
      expect((await call('GET', path, myToken)).status).toBe(200)
      expect((await call('GET', path, myJwt)).status).toBe(200)
      expect((await call('GET', path, theirToken)).status).toBe(404)
      expect((await call('GET', path)).status).toBe(401)
      expect((await call('GET', path, `${mine.cid}.AAAAAAAAAAAAAAAAAAAAAA`)).status).toBe(404)
    }
    expect((await call('GET', `/api/v3/ai-agents/conversations/${theirs.cid}`, myJwt))).toEqual({
      status: 404,
      body: { message: 'conversation not found' }
    })
    expect((await call('GET', `/api/v3/ai-agents/conversations/${theirs.cid}`, theirToken)).status).toBe(200)
    expect((await call('POST', `/api/v3/ai-agents/conversations/${theirs.cid}/messages`, myJwt, { content: 'hai' })).status).toBe(404)
  })

  it('a rotated token stops working', async () => {
    const { cid } = await handoffFor('siswa@kampus.ac.id', 's1')
    await prisma.tutorConversation.update({ where: { conversationId: cid }, data: { tokenVersion: 1 } })
    expect((await call('GET', `/api/t/${signTutorToken(cid, 0)}`)).body).toEqual({ message: 'not found', code: 'TOKEN_INVALID' })
    expect((await call('GET', `/api/t/${signTutorToken(cid, 1)}`)).status).toBe(200)
    expect((await call('GET', `/api/t/garbage`)).status).toBe(404)
  })
})

describe('account listing routes', () => {
  it('GET /api/v3/tutors and conversations list only my own classes/conversations', async () => {
    const mine = await handoffFor('siswa@kampus.ac.id', 's1')
    await handoffFor('lain@kampus.ac.id', 's2', 'class-b')
    const jwt = await signStudentJwt({ sub: randomUUID(), email: 'siswa@kampus.ac.id' })
    const tutors = await call('GET', '/api/v3/tutors', jwt)
    expect(tutors).toEqual({
      status: 200,
      body: [
        {
          bot_id: TEST_BOT_ID,
          external_class_id: 'class-fis-10a',
          class_label: 'Fisika 10A',
          bot_name: 'Binder Tutor',
          bot_username: 'binder-tutor',
          bot_avatar: null
        }
      ]
    })
    const list = await call('GET', `/api/v3/ai-agents/${TEST_BOT_ID}/conversations?limit=10`, jwt)
    expect(list.status).toBe(200)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).toMatchObject({
      id: mine.cid,
      bot_id: TEST_BOT_ID,
      owner_id: mine.ownerId,
      title: 'Ulangan Bab 3',
      unread_count: 1,
      purpose: 'CHAT',
      class_id: 'class-fis-10a',
      class_label: 'Fisika 10A',
      is_tutor: true,
      tutor_assessment_id: 'asm-s1',
      tutor_assessment_label: 'Ulangan Bab 3'
    })
    expect((await call('GET', '/api/v3/ai-agents/unknown-bot/conversations', jwt)).status).toBe(404)
    const read = await call('PUT', `/api/v3/ai-agents/conversations/${mine.cid}/read`, jwt, {})
    expect(read.body.unread_count).toBe(0)
    const url = await call('GET', `/api/v3/ai-agents/conversations/${mine.cid}/tutor-url`, jwt)
    expect(url.body).toEqual({ tutor_url: `https://tutor.test/t/${signTutorToken(mine.cid, 0)}` })
  })

  it('messages are oldest-first with before/cursor paging', async () => {
    const { cid } = await handoffFor('siswa@kampus.ac.id', 's1')
    const token = signTutorToken(cid, 0)
    const base = Date.now()
    for (let i = 0; i < 4; i++) {
      await prisma.agentMessage.create({
        data: { conversationId: cid, role: 'USER', content: `m${i}`, createdAt: new Date(base + (i + 1) * 1000) }
      })
    }
    const page = await call('GET', `/api/v3/ai-agents/conversations/${cid}/messages?limit=2`, token)
    expect(page.body.map((m: any) => m.content)).toEqual(['m2', 'm3'])
    const older = await call('GET', `/api/v3/ai-agents/conversations/${cid}/messages?limit=2&before=${page.body[0].id}`, token)
    expect(older.body.map((m: any) => m.content)).toEqual(['Halo! Hasil Ulangan Bab 3 sudah keluar.', 'm0', 'm1'].slice(1))
    const newer = await call('GET', `/api/v3/ai-agents/conversations/${cid}/messages?cursor=${older.body[1].id}`, token)
    expect(newer.body.map((m: any) => m.content)).toEqual(['m2', 'm3'])
  })
})

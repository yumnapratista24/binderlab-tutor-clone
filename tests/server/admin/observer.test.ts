import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineEventHandler } from 'h3'

const observer = vi.hoisted(() => ({
  classExists: vi.fn(),
  conversationIsTutor: vi.fn(),
  markRead: vi.fn(),
  listClasses: vi.fn(),
  listAssessmentRail: vi.fn(),
  listStudentsForAssessment: vi.fn()
}))
const chat = vi.hoisted(() => ({ listMessages: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ default: {} }))
vi.mock('@/repositories/observer.repository', () => ({ ObserverRepository: observer }))
vi.mock('@/repositories/agentChat.repository', () => ({ AgentChatRepository: chat }))
vi.mock('@/utils/auth/admin', () => ({
  defineAdminHandler: (handler: (event: unknown, admin: unknown) => unknown) =>
    defineEventHandler((event) => handler(event, { sessionId: 's', csrfToken: 'c' }))
}))

import classes from '../../../server/api/tutoring/observer/tutor.get'
import assessments from '../../../server/api/tutoring/observer/tutor/[classTutorId]/assessments.get'
import students from '../../../server/api/tutoring/observer/tutor/[classTutorId]/students.get'
import messages from '../../../server/api/tutoring/observer/conversations/[cid]/messages.get'
import read from '../../../server/api/tutoring/observer/conversations/[cid]/read.put'
import { serve, type TestServer } from './helpers'

let server: TestServer

beforeAll(async () => {
  server = await serve([
    { method: 'get', path: '/api/tutoring/observer/tutor', handler: classes },
    { method: 'get', path: '/api/tutoring/observer/tutor/:classTutorId/assessments', handler: assessments },
    { method: 'get', path: '/api/tutoring/observer/tutor/:classTutorId/students', handler: students },
    { method: 'get', path: '/api/tutoring/observer/conversations/:cid/messages', handler: messages },
    { method: 'put', path: '/api/tutoring/observer/conversations/:cid/read', handler: read }
  ])
})

afterAll(() => server.close())

beforeEach(() => {
  vi.clearAllMocks()
  observer.classExists.mockResolvedValue(true)
  observer.conversationIsTutor.mockResolvedValue(true)
})

const get = (path: string) => fetch(`${server.url}${path}`)

describe('observer routes (binderr_be shapes, snake_case)', () => {
  it('GET tutor returns a bare array of classes', async () => {
    observer.listClasses.mockResolvedValue([
      {
        classTutorId: 'ct1',
        externalClassId: 'ext1',
        classLabel: 'Kelas A',
        classStatus: 'active',
        botId: 'bot',
        botName: 'Tutor',
        botUsername: 'tutor',
        botAvatar: null,
        teacherName: 'Bu Ani',
        courseName: 'Kalkulus',
        unread: 3
      }
    ])
    const res = await get('/api/tutoring/observer/tutor')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      {
        class_tutor_id: 'ct1',
        external_class_id: 'ext1',
        class_label: 'Kelas A',
        class_status: 'active',
        bot_id: 'bot',
        bot_name: 'Tutor',
        bot_username: 'tutor',
        bot_avatar: null,
        teacher_name: 'Bu Ani',
        course_name: 'Kalkulus',
        teacher_avatar: null,
        unread: 3
      }
    ])
  })

  it('GET assessments maps the rail', async () => {
    observer.listAssessmentRail.mockResolvedValue([
      { groupKey: 'legacy:Quiz', isLegacy: true, label: 'Quiz', sortAt: new Date('2026-12-01T00:00:00Z'), unread: 1 }
    ])
    const res = await get('/api/tutoring/observer/tutor/ct1/assessments')
    expect(await res.json()).toEqual([
      { group_key: 'legacy:Quiz', is_legacy: true, label: 'Quiz', published_at: '2026-12-01T00:00:00.000Z', unread: 1 }
    ])
  })

  it('assessments 404 for an unknown class', async () => {
    observer.classExists.mockResolvedValue(false)
    expect((await get('/api/tutoring/observer/tutor/zzz/assessments')).status).toBe(404)
  })

  it('GET students requires group_key and maps rows', async () => {
    expect((await get('/api/tutoring/observer/tutor/ct1/students')).status).toBe(400)
    observer.listStudentsForAssessment.mockResolvedValue([
      {
        studentId: 's1',
        studentName: 'Sari',
        conversationId: 'c1',
        tutorStatus: 'active',
        sortAt: new Date('2026-12-02T00:00:00Z'),
        unread: 0
      }
    ])
    const res = await get('/api/tutoring/observer/tutor/ct1/students?group_key=ta1')
    expect(observer.listStudentsForAssessment).toHaveBeenCalledWith('ct1', 'ta1')
    expect(await res.json()).toEqual([
      {
        student_id: 's1',
        student_name: 'Sari',
        student_avatar: null,
        conversation_id: 'c1',
        tutor_status: 'active',
        sort_at: '2026-12-02T00:00:00.000Z',
        unread: 0
      }
    ])
  })

  it('GET messages returns AgentMessage[] without ciphertext and clamps limit', async () => {
    chat.listMessages.mockResolvedValue([
      {
        id: 'm1',
        conversationId: 'c1',
        role: 'ASSISTANT',
        content: 'halo',
        ciphertext: 'SECRET',
        encryptionData: { v: 1 },
        status: 'COMPLETE',
        metadata: { usage: {} },
        createdAt: new Date('2026-12-01T00:00:00Z')
      }
    ])
    const res = await get('/api/tutoring/observer/conversations/c1/messages?limit=999&before=m0')
    const body = (await res.json()) as Record<string, unknown>[]
    expect(chat.listMessages).toHaveBeenCalledWith('c1', { cursor: undefined, before: 'm0', limit: 100 })
    expect(body).toEqual([
      {
        id: 'm1',
        conversation_id: 'c1',
        role: 'ASSISTANT',
        content: 'halo',
        status: 'COMPLETE',
        metadata: { usage: {} },
        created_at: '2026-12-01T00:00:00.000Z',
        attachments: []
      }
    ])
  })

  it('messages 404 for a non-tutor conversation', async () => {
    observer.conversationIsTutor.mockResolvedValue(false)
    expect((await get('/api/tutoring/observer/conversations/x/messages')).status).toBe(404)
    expect(chat.listMessages).not.toHaveBeenCalled()
  })

  it('PUT read returns last_read_at, 404 when missing', async () => {
    observer.markRead.mockResolvedValueOnce(new Date('2026-12-03T00:00:00Z'))
    const ok = await fetch(`${server.url}/api/tutoring/observer/conversations/c1/read`, { method: 'PUT' })
    expect(await ok.json()).toEqual({ last_read_at: '2026-12-03T00:00:00.000Z' })
    observer.markRead.mockResolvedValueOnce(null)
    const missing = await fetch(`${server.url}/api/tutoring/observer/conversations/x/read`, { method: 'PUT' })
    expect(missing.status).toBe(404)
  })
})

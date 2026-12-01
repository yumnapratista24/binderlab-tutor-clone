import type { AgentConversation, Student, TutorConversation } from '@prisma/client'
import { safeDecode } from '@/lib/http/params'
import { getHeader, getRouterParam, type EventHandlerRequest, type H3Event } from 'h3'
import { notFound, tooManyRequests, unauthorized } from '@/lib/http/errors'
import { rateLimiter } from '@/lib/rate-limit'
import { clientIp } from '@/lib/http/clientIp'
import prisma from '@/lib/prisma'
import { StudentRepository } from '@/repositories/student.repository'
import { defineApiHandler, type ApiHandlerOptions } from '../handlers'
import { isLinkToken, parseTutorToken, verifyTutorToken } from './token'
import { verifySupabaseJwt, type SupabaseClaims } from './supabaseJwt'

export interface ConversationAccess {
  via: 'token' | 'jwt'
  conversation: AgentConversation
  thread: TutorConversation | null
  ownerId: string
  student: Student | null
}

export interface StudentSession {
  claims: SupabaseClaims
  authUserId: string
  email: string
  name: string | null
}

const TOKEN_IP_LIMIT = { limit: 120, windowMs: 60_000 }
const ACCOUNT_READ_LIMIT = { limit: 60, windowMs: 60_000 }

export function bearerCredential(event: H3Event): string | null {
  const header = getHeader(event, 'authorization') ?? ''
  if (!header.startsWith('Bearer ')) return null
  const credential = header.slice('Bearer '.length).trim()
  return credential || null
}

export function limitTokenIp(event: H3Event): void {
  const verdict = rateLimiter.hit(`token-ip:${clientIp(event)}`, TOKEN_IP_LIMIT.limit, TOKEN_IP_LIMIT.windowMs)
  if (!verdict.ok) throw tooManyRequests('too many requests', verdict.retryAfterMs)
}

export async function authorizeConversation(event: H3Event, cid: string): Promise<ConversationAccess> {
  const credential = bearerCredential(event)
  if (!credential) throw unauthorized()

  if (isLinkToken(credential)) {
    limitTokenIp(event)
    const parsed = parseTutorToken(credential)
    if (!parsed) throw notFound('conversation not found')
    if (parsed.cid !== cid) throw notFound('conversation not found')
    const thread = await prisma.tutorConversation.findUnique({
      where: { conversationId: cid },
      include: { conversation: true }
    })
    if (!thread || !verifyTutorToken(parsed, thread.tokenVersion)) throw notFound('conversation not found')
    const { conversation, ...rest } = thread
    return { via: 'token', conversation, thread: rest, ownerId: conversation.ownerId, student: null }
  }

  const claims = await verifySupabaseJwt(credential)
  const student = await StudentRepository.findByAuthUserId(claims.sub)
  if (!student) throw notFound('conversation not found')
  const conversation = await prisma.agentConversation.findFirst({
    where: { id: cid, ownerId: student.id },
    include: { tutorConversation: true }
  })
  if (!conversation) throw notFound('conversation not found')
  const { tutorConversation, ...rest } = conversation
  return { via: 'jwt', conversation: rest, thread: tutorConversation, ownerId: student.id, student }
}

export async function requireStudentSession(event: H3Event): Promise<StudentSession> {
  const credential = bearerCredential(event)
  if (!credential || isLinkToken(credential)) throw unauthorized()
  const claims = await verifySupabaseJwt(credential)
  const verdict = rateLimiter.hit(`account-read:${claims.sub}`, ACCOUNT_READ_LIMIT.limit, ACCOUNT_READ_LIMIT.windowMs)
  if (!verdict.ok) throw tooManyRequests('too many requests', verdict.retryAfterMs)
  const rawName = claims.user_metadata?.name
  return {
    claims,
    authUserId: claims.sub,
    email: claims.email,
    name: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null
  }
}

export async function requireClaimedStudent(session: StudentSession): Promise<Student> {
  const student = await StudentRepository.findByAuthUserId(session.authUserId)
  if (student) return student
  return (await StudentRepository.claimForAuthUser({ authUserId: session.authUserId, email: session.email, name: session.name })).student
}

export function defineStudentHandler<T>(
  handler: (event: H3Event<EventHandlerRequest>, access: ConversationAccess) => T | Promise<T>,
  options: ApiHandlerOptions & { param?: string } = {}
) {
  const param = options.param ?? 'cid'
  return defineApiHandler(async (event) => {
    const cid = getRouterParam(event, param)
    if (!cid) throw notFound('conversation not found')
    const access = await authorizeConversation(event, safeDecode(cid))
    return handler(event, access)
  }, options)
}

export function defineStudentSessionHandler<T>(
  handler: (event: H3Event<EventHandlerRequest>, session: StudentSession) => T | Promise<T>,
  options: ApiHandlerOptions = {}
) {
  return defineApiHandler(async (event) => handler(event, await requireStudentSession(event)), options)
}

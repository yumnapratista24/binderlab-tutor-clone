import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import bcrypt from 'bcryptjs'
import {
  deleteCookie,
  getCookie,
  getHeader,
  setCookie,
  setHeader,
  type EventHandlerRequest,
  type H3Event
} from 'h3'
import { decodePasswordHash, env } from '@/lib/env'
import { clientIp } from '@/lib/http/clientIp'
import { defineApiHandler } from '@/utils/handlers'
import { adminError } from '@/lib/admin/errors'
import { createLoginLimiter, type LoginLimiter } from '@/lib/admin/loginLimiter'
import { AdminSessionRepository, type AdminSessionRecord } from '@/repositories/adminSession.repository'

export const ADMIN_COOKIE = 'bt_admin'
export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000
const DUMMY_HASH = '$2b$10$hS1UUtjyG8I5S/uxoJ14/e/ADb7gGrCBCarZ6PUBIXFmF3lTLdWz6'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export interface AdminConfig {
  username: string
  passwordHash: string
  trustProxyHops: number
}

export interface AdminSessionStore {
  create(record: AdminSessionRecord): Promise<void>
  find(id: string): Promise<AdminSessionRecord | null>
  delete(id: string): Promise<void>
}

export interface AdminAuthDeps {
  config: () => AdminConfig
  store: AdminSessionStore
  limiter: LoginLimiter
  now: () => number
  secureCookie: () => boolean
}

export interface AdminContext {
  sessionId: string
  csrfToken: string
}

export { decodePasswordHash }

export function sessionKey(cookieValue: string): string {
  return createHash('sha256').update(cookieValue).digest('hex')
}

export function passwordFingerprint(passwordHash: string): string {
  return createHash('sha256').update(decodePasswordHash(passwordHash)).digest('hex').slice(0, 16)
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest()
}

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b))
}

export async function verifyAdminCredentials(
  username: string,
  password: string,
  config: Pick<AdminConfig, 'username' | 'passwordHash'>
): Promise<boolean> {
  const hash = config.passwordHash ? decodePasswordHash(config.passwordHash) : ''
  const usernameOk = config.username !== '' && safeEqual(username, config.username)
  const usable = hash.startsWith('$2')
  let passwordOk = false
  try {
    passwordOk = await bcrypt.compare(password, usable ? hash : DUMMY_HASH)
  } catch {
    passwordOk = false
  }
  return usernameOk && usable && passwordOk
}

function accountKey(username: unknown): string | undefined {
  if (typeof username !== 'string') return undefined
  return createHash('sha256').update(username.trim().toLowerCase()).digest('hex').slice(0, 32)
}

export function createAdminAuth(deps: AdminAuthDeps) {
  function cookieOptions(maxAge: number) {
    return {
      httpOnly: true,
      secure: deps.secureCookie(),
      sameSite: 'lax' as const,
      path: '/',
      maxAge
    }
  }

  async function login(event: H3Event, username: unknown, password: unknown) {
    const config = deps.config()
    const ip = clientIp(event, config.trustProxyHops)
    const account = accountKey(username)
    const verdict = deps.limiter.check(ip, account)
    if (!verdict.allowed) {
      setHeader(event, 'Retry-After', Math.ceil(verdict.retryAfterMs / 1000))
      throw adminError(429, 'too many login attempts', 'RATE_LIMITED', {
        retry_after_ms: verdict.retryAfterMs
      })
    }
    const ok =
      typeof username === 'string' &&
      typeof password === 'string' &&
      (await verifyAdminCredentials(username, password, config))
    if (!ok) {
      deps.limiter.recordFailure(ip, account)
      throw adminError(401, 'unauthorized')
    }
    deps.limiter.recordSuccess(ip, account)
    const cookieValue = randomBytes(32).toString('base64url')
    const record: AdminSessionRecord = {
      id: sessionKey(cookieValue),
      csrfToken: randomBytes(32).toString('base64url'),
      fingerprint: passwordFingerprint(config.passwordHash),
      expiresAt: new Date(deps.now() + ADMIN_SESSION_TTL_MS)
    }
    await deps.store.create(record)
    setCookie(event, ADMIN_COOKIE, cookieValue, cookieOptions(ADMIN_SESSION_TTL_MS / 1000))
    return record
  }

  async function authenticate(event: H3Event): Promise<AdminSessionRecord> {
    const cookieValue = getCookie(event, ADMIN_COOKIE)
    if (!cookieValue) throw adminError(401, 'unauthorized')
    const id = sessionKey(cookieValue)
    const session = await deps.store.find(id)
    if (!session) throw adminError(401, 'unauthorized')
    if (
      session.expiresAt.getTime() <= deps.now() ||
      session.fingerprint !== passwordFingerprint(deps.config().passwordHash)
    ) {
      await deps.store.delete(id)
      throw adminError(401, 'unauthorized')
    }
    return session
  }

  function assertCsrf(event: H3Event, session: AdminSessionRecord) {
    const header = getHeader(event, 'x-csrf-token')
    if (!header || !safeEqual(header, session.csrfToken)) {
      throw adminError(403, 'invalid csrf token', 'CSRF_INVALID')
    }
  }

  async function logout(event: H3Event) {
    const cookieValue = getCookie(event, ADMIN_COOKIE)
    if (cookieValue) await deps.store.delete(sessionKey(cookieValue))
    deleteCookie(event, ADMIN_COOKIE, { path: '/' })
  }

  function defineHandler<T, R = unknown>(
    handler: (event: H3Event<EventHandlerRequest>, admin: AdminContext) => T | Promise<T>,
    options: { csrf?: boolean } = {}
  ) {
    return defineApiHandler(async (event): Promise<R> => {
      const session = await authenticate(event)
      const needsCsrf = options.csrf ?? !SAFE_METHODS.has(event.method)
      if (needsCsrf) assertCsrf(event, session)
      return (await handler(event, {
        sessionId: session.id,
        csrfToken: session.csrfToken
      })) as unknown as R
    })
  }

  return { login, logout, authenticate, assertCsrf, defineHandler }
}

let instance: ReturnType<typeof createAdminAuth> | undefined

export function adminAuth() {
  instance ??= createAdminAuth({
    config: () => {
      const e = env()
      return { username: e.adminUsername, passwordHash: e.adminPasswordHash, trustProxyHops: e.trustProxyHops }
    },
    store: AdminSessionRepository,
    limiter: createLoginLimiter(),
    now: Date.now,
    secureCookie: () => process.env.NODE_ENV !== 'development'
  })
  return instance
}

export function defineAdminHandler<T>(
  handler: (event: H3Event<EventHandlerRequest>, admin: AdminContext) => T | Promise<T>,
  options: { csrf?: boolean } = {}
) {
  return adminAuth().defineHandler(handler, options)
}

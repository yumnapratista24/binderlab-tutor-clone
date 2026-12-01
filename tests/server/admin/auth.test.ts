import bcrypt from 'bcryptjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineEventHandler, readBody, setResponseStatus } from 'h3'

vi.mock('@/lib/prisma', () => ({ default: {} }))

import { createLoginLimiter } from '@/lib/admin/loginLimiter'
import {
  createAdminAuth,
  decodePasswordHash,
  sessionKey,
  verifyAdminCredentials,
  type AdminSessionStore
} from '@/utils/auth/admin'
import type { AdminSessionRecord } from '@/repositories/adminSession.repository'
import { cookieFrom, serve, type TestServer } from './helpers'

const PASSWORD = 'correct horse'
const HASH = bcrypt.hashSync(PASSWORD, 4)
const HASH_B64 = Buffer.from(HASH).toString('base64')

function memoryStore(): AdminSessionStore & { rows: Map<string, AdminSessionRecord> } {
  const rows = new Map<string, AdminSessionRecord>()
  return {
    rows,
    async create(r) {
      rows.set(r.id, r)
    },
    async find(id) {
      return rows.get(id) ?? null
    },
    async delete(id) {
      rows.delete(id)
    }
  }
}

describe('password hash handling', () => {
  it('decodes base64 and raw hashes', () => {
    expect(decodePasswordHash(HASH_B64)).toBe(HASH)
    expect(decodePasswordHash(HASH)).toBe(HASH)
  })

  it('verifies the right credentials only', async () => {
    const config = { username: 'admin', passwordHash: HASH_B64 }
    expect(await verifyAdminCredentials('admin', PASSWORD, config)).toBe(true)
    expect(await verifyAdminCredentials('admin', 'nope', config)).toBe(false)
    expect(await verifyAdminCredentials('root', PASSWORD, config)).toBe(false)
  })

  it('rejects everything when env is unset or malformed', async () => {
    expect(await verifyAdminCredentials('admin', PASSWORD, { username: '', passwordHash: '' })).toBe(false)
    expect(await verifyAdminCredentials('admin', PASSWORD, { username: 'admin', passwordHash: 'garbage' })).toBe(false)
  })
})

describe('login limiter', () => {
  it('blocks after 5 attempts per window and recovers', () => {
    let t = 0
    const limiter = createLoginLimiter({ now: () => t })
    for (let i = 0; i < 5; i++) expect(limiter.check('ip').allowed).toBe(true)
    const blocked = limiter.check('ip')
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterMs).toBeGreaterThan(0)
    t += 61_000
    expect(limiter.check('ip').allowed).toBe(true)
  })

  it('locks out for 15 minutes after 10 failures', () => {
    let t = 0
    const limiter = createLoginLimiter({ now: () => t })
    for (let i = 0; i < 10; i++) {
      t += 20_000
      expect(limiter.check('ip').allowed).toBe(true)
      limiter.recordFailure('ip')
    }
    t += 20_000
    const verdict = limiter.check('ip')
    expect(verdict.allowed).toBe(false)
    expect(verdict.retryAfterMs).toBeGreaterThan(14 * 60_000)
    t += 15 * 60_000
    expect(limiter.check('ip').allowed).toBe(true)
  })

  it('success clears failures', () => {
    const limiter = createLoginLimiter()
    limiter.check('ip')
    limiter.recordFailure('ip')
    limiter.recordSuccess('ip')
    expect(limiter.check('ip').allowed).toBe(true)
  })

  it('caps failures per account across rotating IPs, except for a known IP', () => {
    let t = 0
    const limiter = createLoginLimiter({ now: () => t })
    limiter.check('home', 'admin')
    limiter.recordSuccess('home', 'admin')
    for (let i = 0; i < 20; i++) {
      t += 1000
      expect(limiter.check(`spoof-${i}`, 'admin').allowed).toBe(true)
      limiter.recordFailure(`spoof-${i}`, 'admin')
    }
    const blocked = limiter.check('spoof-new', 'admin')
    expect(blocked.allowed).toBe(false)
    expect(blocked.retryAfterMs).toBeGreaterThan(14 * 60_000)
    expect(limiter.check('home', 'admin').allowed).toBe(true)
    t += 15 * 60_000
    expect(limiter.check('spoof-new', 'admin').allowed).toBe(true)
  })

  it('caps failures globally across usernames', () => {
    let t = 0
    const limiter = createLoginLimiter({ now: () => t })
    for (let i = 0; i < 50; i++) {
      t += 100
      limiter.check(`ip-${i}`, `user-${i}`)
      limiter.recordFailure(`ip-${i}`, `user-${i}`)
    }
    expect(limiter.check('ip-x', 'admin').allowed).toBe(false)
  })

  it('keeps the per-IP table bounded', () => {
    let t = 0
    const limiter = createLoginLimiter({ now: () => t, maxEntries: 10, globalFailureLimit: 1e9, accountFailureLimit: 1e9 })
    for (let i = 0; i < 100; i++) {
      t += 1
      limiter.check(`ip-${i}`)
      limiter.recordFailure(`ip-${i}`)
    }
    for (let i = 0; i < 9; i++) limiter.recordFailure('ip-99')
    expect(limiter.check('ip-99').allowed).toBe(false)
    expect(limiter.check('ip-0').allowed).toBe(true)
  })
})

describe('admin session + CSRF over HTTP', () => {
  let server: TestServer
  let store: ReturnType<typeof memoryStore>
  let now: number
  let hashInUse = HASH_B64

  beforeEach(async () => {
    store = memoryStore()
    now = Date.now()
    hashInUse = HASH_B64
    const auth = createAdminAuth({
      config: () => ({ username: 'admin', passwordHash: hashInUse, trustProxyHops: 0 }),
      store,
      limiter: createLoginLimiter({ now: () => now }),
      now: () => now,
      secureCookie: () => true
    })
    server = await serve([
      {
        method: 'post',
        path: '/login',
        handler: defineEventHandler(async (event) => {
          const body = await readBody(event)
          await auth.login(event, body?.username, body?.password)
          return { ok: true }
        })
      },
      {
        method: 'get',
        path: '/me',
        handler: auth.defineHandler((_e, admin) => ({ csrf_token: admin.csrfToken }))
      },
      { method: 'post', path: '/mutate', handler: auth.defineHandler(() => ({ done: true })) },
      {
        method: 'post',
        path: '/logout',
        handler: auth.defineHandler(async (event) => {
          await auth.logout(event)
          setResponseStatus(event, 204)
          return null
        })
      }
    ])
  })

  afterEach(() => server.close())

  async function login(password = PASSWORD) {
    return fetch(`${server.url}/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password })
    })
  }

  it('sets an httpOnly, secure, lax cookie and 12h session', async () => {
    const res = await login()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const setCookie = res.headers.getSetCookie()[0]!.toLowerCase()
    expect(setCookie).toContain('bt_admin=')
    expect(setCookie).toContain('httponly')
    expect(setCookie).toContain('secure')
    expect(setCookie).toContain('samesite=lax')
    expect(setCookie).toContain('max-age=43200')
    expect(store.rows.size).toBe(1)
  })

  it('rejects wrong password with 401', async () => {
    const res = await login('wrong')
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ message: 'unauthorized' })
    expect(store.rows.size).toBe(0)
  })

  it('rate limits login to 5 per minute with 429 and retry_after_ms', async () => {
    for (let i = 0; i < 5; i++) expect((await login('wrong')).status).toBe(401)
    const res = await login()
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ retry_after_ms: expect.any(Number) })
    expect(res.headers.get('retry-after')).toBeTruthy()
  })

  it('requires a session cookie', async () => {
    expect((await fetch(`${server.url}/me`)).status).toBe(401)
    const res = await fetch(`${server.url}/me`, { headers: { cookie: 'bt_admin=forged' } })
    expect(res.status).toBe(401)
  })

  it('exposes csrf token on GET and enforces it on non-GET', async () => {
    const cookie = cookieFrom(await login())!
    const me = await fetch(`${server.url}/me`, { headers: { cookie } })
    const { csrf_token } = (await me.json()) as { csrf_token: string }
    expect(csrf_token).toBeTruthy()

    const missing = await fetch(`${server.url}/mutate`, { method: 'POST', headers: { cookie } })
    expect(missing.status).toBe(403)
    expect(await missing.json()).toMatchObject({ code: 'CSRF_INVALID' })

    const wrong = await fetch(`${server.url}/mutate`, {
      method: 'POST',
      headers: { cookie, 'x-csrf-token': 'x'.repeat(csrf_token.length) }
    })
    expect(wrong.status).toBe(403)

    const ok = await fetch(`${server.url}/mutate`, {
      method: 'POST',
      headers: { cookie, 'x-csrf-token': csrf_token }
    })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ done: true })
  })

  it('expires sessions after 12 hours', async () => {
    const cookie = cookieFrom(await login())!
    now += 12 * 60 * 60 * 1000 + 1000
    expect((await fetch(`${server.url}/me`, { headers: { cookie } })).status).toBe(401)
    expect(store.rows.size).toBe(0)
  })

  it('stores only a hash of the cookie value', async () => {
    const cookie = cookieFrom(await login())!
    const value = cookie.split('=')[1]!
    expect(store.rows.has(value)).toBe(false)
    expect(store.rows.has(sessionKey(value))).toBe(true)
  })

  it('invalidates live sessions when the admin password hash changes', async () => {
    const cookie = cookieFrom(await login())!
    expect((await fetch(`${server.url}/me`, { headers: { cookie } })).status).toBe(200)
    hashInUse = Buffer.from(bcrypt.hashSync('rotated', 4)).toString('base64')
    expect((await fetch(`${server.url}/me`, { headers: { cookie } })).status).toBe(401)
  })

  it('logout deletes the session row', async () => {
    const cookie = cookieFrom(await login())!
    const { csrf_token } = (await (await fetch(`${server.url}/me`, { headers: { cookie } })).json()) as {
      csrf_token: string
    }
    const res = await fetch(`${server.url}/logout`, {
      method: 'POST',
      headers: { cookie, 'x-csrf-token': csrf_token }
    })
    expect(res.status).toBe(204)
    expect(store.rows.size).toBe(0)
    expect((await fetch(`${server.url}/me`, { headers: { cookie } })).status).toBe(401)
  })
})

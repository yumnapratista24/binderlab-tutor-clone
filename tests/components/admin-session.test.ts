import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'

const h = vi.hoisted(() => ({ navigate: vi.fn(async () => undefined) }))
mockNuxtImport('navigateTo', () => h.navigate)

let csrf = 'old'
const seen: string[] = []

registerEndpoint('/api/admin/me', () => ({ username: 'admin', csrf_token: csrf }))
registerEndpoint('/api/admin/mutate', {
  method: 'POST',
  handler: async (event) => {
    await readBody(event).catch(() => undefined)
    const sent = event.node.req.headers['x-csrf-token'] as string
    seen.push(sent)
    if (sent !== 'new') {
      setResponseStatus(event, 403)
      return { message: 'invalid csrf token', code: 'CSRF_INVALID' }
    }
    return { ok: true }
  }
})
registerEndpoint('/api/admin/logout', {
  method: 'POST',
  handler: (event) => {
    setResponseStatus(event, 403)
    return { message: 'invalid csrf token', code: 'CSRF_INVALID' }
  }
})

beforeEach(() => {
  seen.length = 0
  csrf = 'old'
  useState('admin-session').value = null
})

describe('admin session staleness', () => {
  it('refreshes the csrf token and retries a mutation once on CSRF_INVALID', async () => {
    const { api, session } = useAdminApi()
    await session.ensure()
    csrf = 'new'
    const result = await api('/api/admin/mutate', { method: 'POST', body: {} })
    expect(result).toEqual({ ok: true })
    expect(seen).toEqual(['old', 'new'])
  })

  it('logout clears local state even when the server refuses', async () => {
    const session = useAdminSession()
    await session.ensure()
    await expect(session.logout()).resolves.toBeUndefined()
    expect(session.state.value).toBeNull()
  })
})

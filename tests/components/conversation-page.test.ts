import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import ConversationPage from '~/pages/c/[cid].vue'
import { mockTutorApi } from './tutor-api'
import { MOCK_BOT_ID, openingMessage, tutorClasses } from '../fixtures/mock-tutor-api'

const { sessionState } = vi.hoisted(() => ({ sessionState: { signedIn: true, wide: false } }))

mockNuxtImport('useIsWideWeb', () => () => ref(sessionState.wide))

mockNuxtImport('useSession', () => () => {
  const session = ref(sessionState.signedIn ? { access_token: 'jwt-abc', user: { email: 's@x.id' } } : null)
  return {
    session,
    ready: ref(true),
    init: async () => {},
    markReady: () => {},
    whenReady: async () => session.value,
    accessToken: async () => session.value?.access_token ?? null,
    signOut: async () => {
      session.value = null
    }
  }
})

let disposers: (() => void)[] = []
afterEach(() => {
  disposers.forEach(d => d())
  disposers = []
  sessionState.signedIn = true
  sessionState.wide = false
})

async function until(check: () => boolean, ms = 2000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await flushPromises()
    await new Promise(r => setTimeout(r, 5))
  }
}

function common(cid: string, status = 200) {
  const reads: string[] = []
  disposers.push(
    registerEndpoint('/api/v3/tutors', { method: 'GET', handler: () => tutorClasses() }),
    registerEndpoint(`/api/v3/ai-agents/conversations/${cid}`, {
      method: 'GET',
      handler: (event) => {
        event.node.res.statusCode = status
        return status === 200 ? { id: cid, bot_id: MOCK_BOT_ID, title: 'UTS · Matematika Diskrit 1' } : { message: 'conversation not found' }
      }
    }),
    registerEndpoint(`/api/v3/ai-agents/conversations/${cid}/read`, {
      method: 'PUT',
      handler: (event) => {
        reads.push(event.headers.get('authorization') ?? '')
        return { id: cid, unread_count: 0 }
      }
    })
  )
  return reads
}

describe('/c/[cid]', () => {
  it('loads the agent from the tutors list, uses the session JWT and marks the chat read', async () => {
    const cid = 'mock-md1'
    const reads = common(cid)
    const api = mockTutorApi(cid, { messages: () => [openingMessage(cid)] })
    disposers.push(api.dispose)
    const w = await mountSuspended(ConversationPage, { route: `/c/${cid}` })
    disposers.push(() => w.unmount())
    await until(() => w.find('[data-testid="navbar-subtitle"]').exists() && w.get('[data-testid="navbar-subtitle"]').text() === 'MATHai · UTS')
    expect(w.find('a[aria-label="Kembali"]').attributes('href')).toBe('/')
    await until(() => api.calls.length > 0 && reads.length === 1)
    expect(reads).toEqual(['Bearer jwt-abc'])
    for (const call of api.calls) expect(call.authorization).toBe('Bearer jwt-abc')
  })

  it('drops the back link when the chat sits in the wide right panel', async () => {
    sessionState.wide = true
    const cid = 'mock-md1'
    common(cid)
    const api = mockTutorApi(cid, { messages: () => [openingMessage(cid)] })
    disposers.push(api.dispose)
    const w = await mountSuspended(ConversationPage, { route: `/c/${cid}` })
    disposers.push(() => w.unmount())
    await until(() => w.find('[data-testid="navbar-primary"]').exists())
    expect(w.find('a[aria-label="Kembali"]').exists()).toBe(false)
  })

  it('404 shows "Sesi tidak ditemukan" with a link home', async () => {
    common('gone-cid', 404)
    const w = await mountSuspended(ConversationPage, { route: '/c/gone-cid' })
    disposers.push(() => w.unmount())
    await until(() => w.text().includes('Sesi tidak ditemukan.'))
    expect(w.get('a').attributes('href')).toBe('/')
    expect(w.get('a').text()).toBe('Semua sesi saya')
  })
})

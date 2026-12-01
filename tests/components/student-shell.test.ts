import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { h as render } from 'vue'
import StudentLayout from '~/layouts/student.vue'
import HomePage from '~/pages/index.vue'

const view = vi.hoisted(() => ({ wide: true }))

mockNuxtImport('useIsWideWeb', () => () => ref(view.wide))
mockNuxtImport('useSession', () => () => ({
  session: ref({ access_token: 'jwt', user: { email: 'a@x.id' } }),
  ready: ref(true),
  init: async () => {},
  markReady: () => {},
  whenReady: async () => ({ access_token: 'jwt' }),
  accessToken: async () => 'jwt',
  signOut: async () => {}
}))

const tutorClass = (bot: string, label: string) => ({ bot_id: bot, external_class_id: `x-${bot}`, class_label: label, bot_name: `Tutor ${label}`, bot_username: null, bot_avatar: null })
const conv = (id: string, title: string) => ({ id, title, last_message_at: null, unread_count: 0, class_id: 'k1', class_label: 'Kalkulus A', is_tutor: true })

registerEndpoint('/api/me', { method: 'GET', handler: () => ({ student: { id: 's1', email: 'ani@kampus.id', display_name: 'Ani', auth_user_id: 'u' }, claimed: 0 }) })
registerEndpoint('/api/v3/tutors', { method: 'GET', handler: () => [tutorClass('bot-1', 'Kalkulus'), tutorClass('bot-2', 'Fisika')] })
registerEndpoint('/api/v3/ai-agents/bot-1/conversations', { method: 'GET', handler: () => [conv('c1', 'Limit'), conv('c2', 'Turunan')] })
registerEndpoint('/api/v3/ai-agents/bot-2/conversations', { method: 'GET', handler: () => [conv('f1', 'Gaya')] })
registerEndpoint('/api/v3/ai-agents/conversations/f1', { method: 'GET', handler: () => ({ id: 'f1', bot_id: 'bot-2', title: 'Gaya' }) })

const chatSlot = { default: () => render('div', { 'data-testid': 'chat-slot' }, 'chat') }

beforeEach(() => {
  view.wide = true
  ;(useNuxtApp().$queryClient as { clear: () => void }).clear()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('student shell, wide', () => {
  it('renders the session list in the left card and the page in the right card', async () => {
    const w = await mountSuspended(StudentLayout, { route: '/', slots: chatSlot })
    await vi.waitFor(() => expect(w.find('[data-testid="left-panel"] a[href="/c/c1"]').exists()).toBe(true))
    expect(w.find('[data-testid="web-canvas"]').exists()).toBe(true)
    expect(w.find('[data-testid="right-panel"] [data-testid="chat-slot"]').exists()).toBe(true)
    expect(w.find('[data-testid="left-panel"]').text()).toContain('Sesi saya')
    expect(w.find('[data-testid="left-panel"] a[aria-current="page"]').exists()).toBe(false)
  })

  it('highlights the open conversation and expands its agent', async () => {
    const w = await mountSuspended(StudentLayout, { route: '/c/f1', slots: chatSlot })
    await vi.waitFor(() => expect(w.find('a[href="/c/f1"]').exists()).toBe(true))
    const row = w.get('a[href="/c/f1"]')
    expect(row.attributes('aria-current')).toBe('page')
    expect(row.classes()).toContain('bg-bg-secondary')
    expect(w.find('a[href="/c/c1"]').exists()).toBe(false)
    expect(w.findAll('button[aria-current="true"]').map(b => b.text())).toEqual([expect.stringContaining('Tutor Fisika')])
  })

  it('shows the Flutter "select an agent" hint on / instead of the list', async () => {
    const w = await mountSuspended(HomePage)
    expect(w.get('[data-testid="select-hint"]').text()).toBe('Pilih agent')
    expect(w.find('[data-testid="student-sessions"]').exists()).toBe(false)
  })
})

describe('student shell, narrow', () => {
  beforeEach(() => {
    view.wide = false
  })

  it('renders the page alone with no canvas or list', async () => {
    const w = await mountSuspended(StudentLayout, { route: '/c/f1', slots: chatSlot })
    expect(w.find('[data-testid="chat-slot"]').exists()).toBe(true)
    expect(w.find('[data-testid="web-canvas"]').exists()).toBe(false)
    expect(w.find('[data-testid="student-sessions"]').exists()).toBe(false)
  })

  it('keeps the full-page session list on /', async () => {
    const w = await mountSuspended(HomePage)
    await vi.waitFor(() => expect(w.find('a[href="/c/c1"]').exists()).toBe(true))
    expect(w.find('[data-testid="select-hint"]').exists()).toBe(false)
  })
})

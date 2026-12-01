import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { readBody } from 'h3'
import StudentList from '~/components/admin/StudentList.vue'
import HomePage from '~/pages/index.vue'
import StudentsPage from '~/pages/admin/students.vue'
import { observedStudentFromJson } from '~/lib/admin/observer'

const h = vi.hoisted(() => ({ navigate: vi.fn(async () => undefined) }))

mockNuxtImport('navigateTo', () => h.navigate)
mockNuxtImport('useIsWideWeb', () => () => ref(false))
mockNuxtImport('useSession', () => () => ({
  session: ref({ access_token: 'jwt', user: { email: 'a@x.id' } }),
  ready: ref(true),
  init: async () => {},
  markReady: () => {},
  whenReady: async () => ({ access_token: 'jwt' }),
  accessToken: async () => 'jwt',
  signOut: async () => {}
}))

const state = {
  tutors: [] as unknown[],
  tutorsStatus: 200,
  conversations: [] as unknown[],
  conversationsStatus: 200,
  students: [] as unknown[],
  patches: [] as Array<{ id: string, body: unknown, csrf: string | null }>
}

registerEndpoint('/api/me', { method: 'GET', handler: () => ({ student: { id: 's1', email: 'ani@kampus.id', display_name: 'Ani', auth_user_id: 'u' }, claimed: 0 }) })
registerEndpoint('/api/v3/tutors', {
  method: 'GET',
  handler: (e) => ((e.node.res.statusCode = state.tutorsStatus), state.tutorsStatus === 200 ? state.tutors : { message: 'boom' })
})
registerEndpoint('/api/v3/ai-agents/bot-1/conversations', {
  method: 'GET',
  handler: (e) => ((e.node.res.statusCode = state.conversationsStatus), state.conversationsStatus === 200 ? state.conversations : { message: 'boom' })
})
registerEndpoint('/api/admin/students', { method: 'GET', handler: () => ({ students: state.students }) })
registerEndpoint('/api/admin/students/s2', {
  method: 'PATCH',
  handler: async (e) => {
    state.patches.push({ id: 's2', body: await readBody(e), csrf: e.headers.get('x-csrf-token') })
    return { student: {} }
  }
})

const tutorClass = { bot_id: 'bot-1', external_class_id: 'x1', class_label: 'Kalkulus A', bot_name: 'Tutor Kalkulus', bot_username: 'tutor', bot_avatar: null }

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(state, { tutors: [tutorClass], tutorsStatus: 200, conversations: [], conversationsStatus: 200, students: [], patches: [] })
  useState('admin-session').value = { username: 'admin', csrfToken: 'csrf-7' }
  ;(useNuxtApp().$queryClient as { clear: () => void }).clear()
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('home page', () => {
  it('lists conversations grouped by class and links to /c/{cid}', async () => {
    state.conversations = [
      { id: 'c1', title: 'Percakapan 1', last_message_at: '2026-11-01T10:00:00Z', unread_count: 3, class_id: 'k1', class_label: 'Kalkulus A', is_tutor: true, tutor_assessment_label: 'UTS Limit' },
      { id: 'c2', title: null, last_message_at: null, unread_count: 0, class_id: null, class_label: null, is_tutor: true }
    ]
    const wrapper = await mountSuspended(HomePage)
    await vi.waitFor(() => expect(wrapper.findAll('a[href^="/c/"]')).toHaveLength(2))
    const text = wrapper.text()
    expect(text).toContain('Sesi saya')
    expect(text).toContain('Kalkulus A')
    expect(text).toContain('Lainnya')
    expect(text).toContain('UTS Limit')
    expect(text).toContain('Chat baru')
    expect(wrapper.find('a[href="/c/c1"]').text()).toContain('3')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Masuk sebagai Ani'))
  })

  it('shows the empty state when there are no tutors', async () => {
    state.tutors = []
    const wrapper = await mountSuspended(HomePage)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Belum ada sesi tutor.'))
  })

  it('shows a retryable error when tutors fail to load', async () => {
    state.tutorsStatus = 500
    const wrapper = await mountSuspended(HomePage)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Daftar agent Kakak tidak bisa dimuat.'))
    expect(wrapper.text()).toContain('Coba lagi')
  })

  it('shows an empty conversation note and a conversation error separately', async () => {
    const wrapper = await mountSuspended(HomePage)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Belum ada percakapan.'))
    state.conversationsStatus = 500
    const failing = await mountSuspended(HomePage)
    await vi.waitFor(() => expect(failing.text()).toContain('Chat tidak bisa dimuat.'))
  })
})

describe('StudentList', () => {
  const students = [
    observedStudentFromJson({ student_id: 'a', conversation_id: 'ca', student_name: 'Budi', tutor_status: 'completed', unread: 0 }),
    observedStudentFromJson({ student_id: 'b', conversation_id: 'cb', student_name: 'Ani', tutor_status: 'active', unread: 4 })
  ]

  it('sorts "Belum dibaca dulu" and shows unread and status', async () => {
    const wrapper = await mountSuspended(StudentList, { props: { students, selectedCid: 'ca', to: (id: string) => `/admin/x/${id}` } })
    expect(wrapper.findAll('li').map(li => li.find('a').attributes('href'))).toEqual(['/admin/x/ca', '/admin/x/cb'])
    expect(wrapper.find('select').findAll('option').map(o => o.text())).toEqual(['Bawaan', 'Nama A–Z', 'Belum dibaca dulu', 'Status'])
    await wrapper.find('select').setValue('unreadFirst')
    const rows = wrapper.findAll('li')
    expect(rows.map(li => li.find('a').attributes('href'))).toEqual(['/admin/x/cb', '/admin/x/ca'])
    expect(rows[0]!.text()).toContain('4')
    expect(rows[0]!.text()).toContain('Sedang berjalan')
    expect(rows[1]!.find('a').attributes('aria-current')).toBe('true')
  })
})

describe('admin students page', () => {
  it('unlinks an account after confirmation with the CSRF header', async () => {
    state.students = [
      { id: 's1', email: 'a@x.id', display_name: 'Ani', auth_user_id: null, claimed_at: null, conversations_total: 1, last_seen_at: null },
      { id: 's2', email: 'b@x.id', display_name: 'Budi', auth_user_id: 'u2', claimed_at: '2026-11-01T00:00:00Z', conversations_total: 2, last_seen_at: null }
    ]
    const wrapper = await mountSuspended(StudentsPage)
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(2))
    const unlinkButtons = wrapper.findAll('tbody button').filter(b => b.text() === 'Lepas akun')
    expect(unlinkButtons).toHaveLength(1)
    await unlinkButtons[0]!.trigger('click')
    await flushPromises()
    const confirm = [...document.body.querySelectorAll('button')].find(b => b.textContent === 'Lepas akun')!
    confirm.click()
    await vi.waitFor(() => expect(state.patches).toHaveLength(1))
    expect(state.patches[0]).toEqual({ id: 's2', body: { auth_user_id: null }, csrf: 'csrf-7' })
  })
})

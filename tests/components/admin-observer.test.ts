import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { getQuery } from 'h3'
import TranscriptPage from '~/pages/admin/tutors/[classTutorId]/[groupKey]/[cid].vue'
import TutorsPage from '~/pages/admin/tutors.vue'

mockNuxtImport('navigateTo', () => vi.fn(async () => undefined))

const seen = { reads: 0, rotateCsrf: null as string | null, messageQueries: [] as Array<Record<string, unknown>> }

const detail = {
  conversation: { id: 'c1', bot_id: 'bot', title: 'Sesi', owner_id: 's1' },
  tutor: {
    status: 'active',
    session_ref: 'sess',
    version: 2,
    completed_at: null,
    gaps: [
      { gap_id: 'cp-1', binderlab_gap_id: 'ext-1', checkpoint_label: 'Menghitung limit', status: 'disputed', topic_id: 't1', topic_label: 'Limit', attempts: 2, turn_no: 5 }
    ]
  },
  class_tutor: { id: 'ct1', class_label: 'Kalkulus A', status: 'active', teacher_name: 'Pak Budi', course_name: 'Kalkulus' },
  student: { id: 's1', email: 'ani@kampus.id', display_name: 'Ani' },
  tutor_url: 'https://tutor.test/t/abc.def'
}

registerEndpoint('/api/admin/conversations/c1', { method: 'GET', handler: () => detail })
registerEndpoint('/api/admin/conversations/c1/events', {
  method: 'GET',
  handler: () => ({
    events: [{ seq: 1, gap_id: 'ext-1', type: 'disputed', actor: 'student', payload: { reason: 'Soalnya ambigu' }, occurred_at: '2026-12-01T10:00:00Z' }]
  })
})
registerEndpoint('/api/admin/conversations/c1/llm-calls', {
  method: 'GET',
  handler: () => ({ calls: [{ id: 'l1', role: 'REPLY', model: 'deepseek/deepseek-v4-flash', input_tokens: 10, output_tokens: 20, cost_usd: 0.0012, latency_ms: 800, status: 'ok', estimated: false, error: null, created_at: '2026-12-01T10:00:00Z' }] })
})
registerEndpoint('/api/admin/conversations/c1/rotate-token', {
  method: 'POST',
  handler: (e) => ((seen.rotateCsrf = e.headers.get('x-csrf-token')), { tutor_url: 'https://tutor.test/t/new.token' })
})
registerEndpoint('/api/tutoring/observer/conversations/c1/messages', {
  method: 'GET',
  handler: (e) => (
    seen.messageQueries.push(getQuery(e)),
    [
      { id: 'm1', conversation_id: 'c1', role: 'ASSISTANT', content: 'Halo, mau mulai dari mana?', status: 'COMPLETE', metadata: {}, created_at: '2026-12-01T09:00:00Z', attachments: [] },
      { id: 'm2', conversation_id: 'c1', role: 'USER', content: 'Dari limit', status: 'COMPLETE', metadata: {}, created_at: '2026-12-01T09:01:00Z', attachments: [] }
    ]
  )
})
registerEndpoint('/api/tutoring/observer/conversations/c1/read', { method: 'PUT', handler: () => (seen.reads++, { last_read_at: 'now' }) })
registerEndpoint('/api/tutoring/observer/tutor', {
  method: 'GET',
  handler: () => [
    { class_tutor_id: 'ct1', external_class_id: 'e1', class_label: 'Kalkulus A', class_status: 'active', bot_id: 'bot', bot_name: 'Tutor Kalkulus', bot_username: 'tutor', bot_avatar: null, teacher_name: 'Pak Budi', course_name: 'Kalkulus', unread: 2 }
  ]
})
registerEndpoint('/api/tutoring/observer/tutor/ct1/assessments', {
  method: 'GET',
  handler: () => [
    { group_key: 'g1', is_legacy: false, label: 'UTS', published_at: '2026-11-01T00:00:00Z', unread: 1 },
    { group_key: 'legacy:x', is_legacy: true, label: null, published_at: null, unread: 0 }
  ]
})

beforeEach(() => {
  seen.reads = 0
  seen.rotateCsrf = null
  seen.messageQueries = []
  useState('admin-session').value = { username: 'admin', csrfToken: 'csrf-3' }
  ;(useNuxtApp().$queryClient as { clear: () => void }).clear()
})

describe('admin transcript page', () => {
  const route = '/admin/tutors/ct1/g1/c1'

  it('renders the read-only transcript with the header and marks it read', async () => {
    const wrapper = await mountSuspended(TranscriptPage, { route })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Halo, mau mulai dari mana?'))
    expect(wrapper.find('[data-testid="transcript-header"]').text()).toContain('Kalkulus')
    expect(wrapper.find('[data-testid="transcript-header"]').text()).toContain('Pak Budi')
    expect(wrapper.text()).toContain('Dari limit')
    expect(wrapper.text()).toContain('Percakapan ini hanya dapat dibaca.')
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.find('[data-testid="topic-chips"]').exists()).toBe(false)
    await vi.waitFor(() => expect(seen.reads).toBe(1))
    expect(seen.messageQueries[0]).toMatchObject({ limit: '50' })
  })

  it('gap status shows the dispute reason from events and the tutor link', async () => {
    const wrapper = await mountSuspended(TranscriptPage, { route })
    await vi.waitFor(() => expect(wrapper.find('[role="tab"]').exists()).toBe(true))
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Soalnya ambigu'))
    expect(wrapper.text()).toContain('Menghitung limit')
    expect(wrapper.text()).toContain('Ke dosen')
    expect((wrapper.find('#tutor-url').element as HTMLInputElement).value).toBe('https://tutor.test/t/abc.def')
  })

  it('rotates the token after confirmation using the CSRF header', async () => {
    const wrapper = await mountSuspended(TranscriptPage, { route })
    await vi.waitFor(() => expect(wrapper.find('[role="tab"]').exists()).toBe(true))
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    await flushPromises()
    const open = wrapper.findAll('button').find(b => b.text() === 'Putar token')!
    await open.trigger('click')
    await flushPromises()
    const confirm = [...document.body.querySelectorAll('button')].filter(b => b.textContent === 'Putar token').at(-1)!
    confirm.click()
    await vi.waitFor(() => expect((wrapper.find('#tutor-url').element as HTMLInputElement).value).toBe('https://tutor.test/t/new.token'))
    expect(seen.rotateCsrf).toBe('csrf-3')
  })

  it('lists LLM calls on demand', async () => {
    const wrapper = await mountSuspended(TranscriptPage, { route })
    await vi.waitFor(() => expect(wrapper.find('[role="tab"]').exists()).toBe(true))
    await wrapper.findAll('[role="tab"]')[3]!.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('deepseek/deepseek-v4-flash'))
    expect(wrapper.text()).toContain('$0.0012')
  })
})

describe('admin tutors page', () => {
  it('lists tutors, and expands the assessment rail with the legacy fallback label', async () => {
    const wrapper = await mountSuspended(TutorsPage, { route: '/admin/tutors' })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Tutor Kalkulus'))
    expect(wrapper.text()).toContain('AI Tutor')
    await vi.waitFor(() => expect(wrapper.text()).toContain('UTS'))
    expect(wrapper.text()).toContain('Percakapan sebelumnya')
    const link = wrapper.find('a[href="/admin/tutors/ct1/g1"]')
    expect(link.exists()).toBe(true)
    expect(link.text()).toContain('1')
  })
})

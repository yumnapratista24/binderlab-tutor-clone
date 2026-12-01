import { afterEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import TutorChatScreen from '~/components/tutor/TutorChatScreen.vue'
import AppToastHost from '~/components/ui/AppToastHost.vue'
import { mockTutorApi, ndjsonResponse, serverPage, type Call } from './tutor-api'
import { nextTopicsMessage, openingMessage, streamReply, tutorState } from '../fixtures/mock-tutor-api'

const agent = { id: 'mathai-bot', name: 'MATHai', username: 'mathai', avatar: null, isTutor: true }
let disposers: (() => void)[] = []
let counter = 0

afterEach(() => {
  disposers.forEach(d => d())
  disposers = []
})

function cidFor(name: string) {
  return `flow-${name}-${++counter}`
}

async function until(check: () => boolean, ms = 2000) {
  const end = Date.now() + ms
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out')
    await flushPromises()
    await new Promise(r => setTimeout(r, 5))
  }
}

async function mountChat(cid: string, api: ReturnType<typeof mockTutorApi>, chatOptions = {}) {
  disposers.push(api.dispose)
  const toast = await mountSuspended(AppToastHost, { attachTo: document.body })
  const w = await mountSuspended(TutorChatScreen, {
    props: { conversationId: cid, agent, chatOptions },
    attachTo: document.body
  })
  disposers.push(() => {
    w.unmount()
    toast.unmount()
  })
  await until(() => !w.find('[data-testid="chat-loading"]').exists())
  return w
}

const posts = (calls: Call[]) => calls.filter(c => c.method === 'POST' && c.path.endsWith('/messages'))
const sentContents = (calls: Call[]) => posts(calls).map(c => (c.body as { content: string }).content)
const assistantBubbles = (w: Awaited<ReturnType<typeof mountChat>>) => w.findAll('[data-testid="bubble-assistant"]')

function opening(cid: string) {
  return { ...openingMessage(cid), conversation_id: cid }
}

describe('tutor chat flow', () => {
  it('opens on the newest page with the report-card header, pill and chips', async () => {
    const cid = cidFor('open')
    const api = mockTutorApi(cid, {
      messages: () => [opening(cid)],
      state: () => ({ body: tutorState('mock-md1') })
    })
    const w = await mountChat(cid, api)
    expect(api.calls.find(c => c.method === 'GET' && c.path.endsWith('/messages'))?.query).toEqual({ limit: '50' })
    expect(w.get('[data-testid="navbar-primary"]').text()).toBe('Matematika Diskrit 1 · Mendampingi Dr. Rina Kartika')
    await until(() => w.get('[data-testid="score-pill-text"]').text() === '78/100  1/3')
    expect(w.findAll('[data-testid="topic-chips"] button').map(b => b.text())).toEqual([
      'Fungsi Surjektif & Bijektif',
      'Tabel Kebenaran',
      'Induksi Matematika'
    ])
    expect(w.get('[data-testid="composer-input"]').attributes('placeholder')).toBe('Kirim pesan ke MATHai…')
  })

  it('tapping a chip sends the topic select message, streams, reconciles and refetches the tutor state', async () => {
    const cid = cidFor('chip')
    const serverAfter = [
      opening(cid),
      { id: 'srv-user-1', conversation_id: cid, role: 'USER', content: 'Ayo mulai dari topik: Tabel Kebenaran.', status: 'COMPLETE', created_at: '2026-09-15T09:02:00Z' },
      nextTopicsMessage(cid, 'srv-asst-1', '2026-09-15T09:02:01Z')
    ]
    let sent = false
    const api = mockTutorApi(cid, {
      messages: () => (sent ? serverAfter : [opening(cid)]),
      send: () => {
        sent = true
        return ndjsonResponse(streamReply('Baik, kita mulai dari situ.'))
      }
    })
    const w = await mountChat(cid, api)
    const statesBefore = api.count('GET', `/api/tutoring/tutor-conversation/${cid}`)
    await w.findAll('[data-testid="topic-chips"] button')[1]!.trigger('click')
    await until(() => sentContents(api.calls).length === 1 && api.count('GET', `/api/v3/ai-agents/conversations/${cid}/messages`) >= 2)
    expect(sentContents(api.calls)).toEqual(['Ayo mulai dari topik: Tabel Kebenaran.'])
    await until(() => w.text().includes('Mantap! Mau lanjut ke topik mana?'))
    expect(w.findAll('[data-testid="bubble-user"]').map(b => b.text())).toEqual(['Ayo mulai dari topik: Tabel Kebenaran.'])
    const chipsGroups = w.findAll('[data-testid="topic-chips"]')
    expect(chipsGroups).toHaveLength(2)
    expect(chipsGroups[1]!.findAll('button').map(b => b.text())).toEqual(['Induksi Matematika'])
    await until(() => api.count('GET', `/api/tutoring/tutor-conversation/${cid}`) > statesBefore)
  })

  it('keeps the streamed reply when the server page looks stale', async () => {
    const cid = cidFor('stale')
    const api = mockTutorApi(cid, {
      messages: () => [opening(cid)],
      send: () => ndjsonResponse(streamReply('Jawaban **tebal** di sini.'))
    })
    const w = await mountChat(cid, api)
    await w.get('[data-testid="composer-input"]').setValue('  halo  ')
    await w.get('form').trigger('submit')
    await until(() => assistantBubbles(w).some(b => b.attributes('data-status') === 'COMPLETE' && b.text().includes('Jawaban')))
    expect(sentContents(api.calls)).toEqual(['halo'])
    const last = assistantBubbles(w).at(-1)!
    expect(last.find('strong').text()).toBe('tebal')
    expect(last.text()).toContain('Salin')
  })

  it('an error chunk fails the bubble; Retry resends the same turn', async () => {
    const cid = cidFor('error')
    let attempt = 0
    const api = mockTutorApi(cid, {
      messages: () => [opening(cid)],
      send: () =>
        ++attempt === 1
          ? ndjsonResponse([{ type: 'meta', user_message_id: 'u1', assistant_message_id: 'a1' }, { type: 'error', kind: 'provider', message: 'Model sedang sibuk.' }])
          : ndjsonResponse(streamReply('Berhasil.'))
    })
    const w = await mountChat(cid, api)
    await w.get('[data-testid="composer-input"]').setValue('tolong')
    await w.get('form').trigger('submit')
    await until(() => assistantBubbles(w).some(b => b.attributes('data-status') === 'FAILED'))
    const failed = assistantBubbles(w).at(-1)!
    expect(failed.get('[role="alert"]').text()).toBe('Agent gagal menjawab.')
    const retry = failed.findAll('button').find(b => b.text() === 'Coba lagi')!
    await retry.trigger('click')
    await until(() => assistantBubbles(w).at(-1)!.attributes('data-status') === 'COMPLETE')
    expect(sentContents(api.calls)).toEqual(['tolong', 'tolong'])
    expect(w.findAll('[data-testid="bubble-user"]')).toHaveLength(1)
  })

  it.each([
    [409, { message: 'turn in-flight' }, 'Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.'],
    [422, { message: 'API key missing or invalid' }, 'API key agent ini tidak ada atau tidak valid. Kalau ini agent milik Kakak, tambahkan key yang valid lewat Edit.'],
    [429, { message: 'slow down', retry_after_ms: 1000 }, 'Agent ini sudah mencapai batas pemakaian. Coba lagi nanti ya, Kak.'],
    [503, { message: 'upstream' }, 'Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.'],
    [404, { message: 'conversation not found' }, 'Agent ini sudah tidak tersedia.']
  ])('pre-stream %i shows the mapped failure line', async (status, body, text) => {
    const cid = cidFor(`pre-${status}`)
    const api = mockTutorApi(cid, { messages: () => [opening(cid)], send: () => ({ status, body }) })
    const w = await mountChat(cid, api)
    await w.get('[data-testid="composer-input"]').setValue('hai')
    await w.get('form').trigger('submit')
    await until(() => assistantBubbles(w).some(b => b.attributes('data-status') === 'FAILED'))
    expect(assistantBubbles(w).at(-1)!.get('[role="alert"]').text()).toBe(text)
  })

  it('a stream cut after meta keeps the reply pending, adopts the server ids and resolves it by cursor polling without a duplicate user bubble', async () => {
    const cid = cidFor('poll')
    const rows: Record<string, unknown>[] & { id: string, created_at: string }[] = [opening(cid)]
    let polls = 0
    const api = mockTutorApi(cid, {
      messages: (query) => {
        if (query.cursor && ++polls === 2) rows[2] = { ...rows[2]!, content: 'Jawaban dari server.', status: 'COMPLETE' }
        return serverPage(rows, query)
      },
      send: () => {
        rows.push(
          { id: 'srv-user-9', conversation_id: cid, role: 'USER', content: 'lanjut', status: 'COMPLETE', created_at: '2026-09-15T09:05:00Z' },
          { id: 'srv-asst-9', conversation_id: cid, role: 'ASSISTANT', content: '', status: 'PENDING', created_at: '2026-09-15T09:05:00.001Z' }
        )
        return ndjsonResponse([{ type: 'meta', user_message_id: 'srv-user-9', assistant_message_id: 'srv-asst-9' }, { type: 'text', text: 'Sebag' }], { cut: true })
      }
    })
    const w = await mountChat(cid, api, { pollIntervalMs: 20, pollTimeoutMs: 2000 })
    await w.get('[data-testid="composer-input"]').setValue('lanjut')
    await w.get('form').trigger('submit')
    await until(() => assistantBubbles(w).at(-1)!.text().includes('Jawaban dari server.'))
    const pollCall = api.calls.find(c => c.method === 'GET' && c.query.cursor)
    expect(pollCall?.query.cursor).toBe('srv-user-9')
    expect(assistantBubbles(w).at(-1)!.attributes('data-status')).toBe('COMPLETE')
    expect(w.findAll('[data-testid="bubble-user"]').map(b => b.text())).toEqual(['lanjut'])
  })

  it('a 409 turn in-flight keeps the draft, shows no error, waits for the pending reply, then allows resend', async () => {
    const cid = cidFor('in-flight')
    const rows: Record<string, unknown>[] & { id: string, created_at: string }[] = [opening(cid)]
    let gets = 0
    const api = mockTutorApi(cid, {
      messages: (query) => {
        gets++
        if (query.cursor && rows[2]?.status === 'PENDING' && gets > 4) rows[2] = { ...rows[2]!, content: 'Balasan tab lain.', status: 'COMPLETE' }
        return serverPage(rows, query)
      },
      send: () => {
        rows.push(
          { id: 'other-user', conversation_id: cid, role: 'USER', content: 'dari tab lain', status: 'COMPLETE', created_at: '2026-09-15T09:05:00Z' },
          { id: 'other-asst', conversation_id: cid, role: 'ASSISTANT', content: '', status: 'PENDING', created_at: '2026-09-15T09:05:00.001Z' }
        )
        return { status: 409, body: { message: 'turn in-flight', code: 'TURN_IN_FLIGHT', assistant_message_id: 'other-asst' } }
      }
    })
    const w = await mountChat(cid, api, { pollIntervalMs: 20, pollTimeoutMs: 2000 })
    const input = w.get<HTMLTextAreaElement>('[data-testid="composer-input"]')
    await input.setValue('hai')
    await w.get('form').trigger('submit')
    await until(() => w.text().includes('dari tab lain'))
    expect(input.element.value).toBe('hai')
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="bubble-user"]').map(b => b.text())).toEqual(['dari tab lain'])
    expect(w.get('[data-testid="composer-send"]').attributes('disabled')).toBeDefined()
    await until(() => w.text().includes('Balasan tab lain.'))
    await until(() => w.get('[data-testid="composer-send"]').attributes('disabled') === undefined)
    expect(input.element.value).toBe('hai')
    expect(posts(api.calls)).toHaveLength(1)
  })

  it('keeps the report card when the opening message is older than the newest page', async () => {
    const cid = 'mock-md1'
    const rows = [
      opening(cid),
      ...Array.from({ length: 120 }, (_, i) => ({
        id: `m${String(i).padStart(3, '0')}`,
        conversation_id: cid,
        role: i % 2 ? 'ASSISTANT' : 'USER',
        content: `pesan ${i}`,
        status: 'COMPLETE',
        created_at: new Date(Date.UTC(2026, 8, 15, 10, i)).toISOString()
      }))
    ]
    const api = mockTutorApi(cid, { messages: q => serverPage(rows, q) })
    const w = await mountChat(cid, api)
    await until(() => w.get('[data-testid="navbar-primary"]').text() === 'Matematika Diskrit 1 · Mendampingi Dr. Rina Kartika')
    await until(() => w.find('[data-testid="score-pill-text"]').exists())
    const scans = api.calls.filter(c => c.query.before)
    expect(scans.map(c => [c.query.before, c.query.limit])).toEqual([['m070', '100']])
    expect(w.findAll('[data-testid="bubble-user"]')).toHaveLength(25)
    expect(w.find('[data-testid="load-more"]').exists()).toBe(true)
  })

  it('a FAILED row from the server shows the stream-failed line and retries the preceding user message', async () => {
    const cid = cidFor('failed-reload')
    const rows: Record<string, unknown>[] & { id: string, created_at: string }[] = [
      opening(cid),
      { id: 'old-u', conversation_id: cid, role: 'USER', content: 'pertama', status: 'COMPLETE', created_at: '2026-09-15T09:03:00Z' },
      { id: 'old-a', conversation_id: cid, role: 'ASSISTANT', content: '', status: 'FAILED', created_at: '2026-09-15T09:03:00.001Z' },
      { id: 'u2', conversation_id: cid, role: 'USER', content: 'soal dua', status: 'COMPLETE', created_at: '2026-09-15T09:04:00Z' },
      { id: 'a2', conversation_id: cid, role: 'ASSISTANT', content: '', status: 'FAILED', created_at: '2026-09-15T09:04:00.001Z' }
    ]
    const api = mockTutorApi(cid, {
      messages: q => serverPage(rows, q),
      send: () => {
        rows.push(
          { id: 'u3', conversation_id: cid, role: 'USER', content: 'soal dua', status: 'COMPLETE', created_at: '2026-09-15T09:06:00Z' },
          { id: 'a3', conversation_id: cid, role: 'ASSISTANT', content: 'Sudah dijawab.', status: 'COMPLETE', created_at: '2026-09-15T09:06:00.001Z' }
        )
        return ndjsonResponse(streamReply('Sudah dijawab.', { user: 'u3', assistant: 'a3' }))
      }
    })
    const w = await mountChat(cid, api)
    const failed = assistantBubbles(w).filter(b => b.attributes('data-status') === 'FAILED')
    expect(failed.map(b => b.get('[role="alert"]').text())).toEqual(['Agent gagal menjawab.', 'Agent gagal menjawab.'])
    expect(failed[0]!.findAll('button').some(b => b.text() === 'Coba lagi')).toBe(false)
    await failed[1]!.findAll('button').find(b => b.text() === 'Coba lagi')!.trigger('click')
    await until(() => assistantBubbles(w).at(-1)!.attributes('data-status') === 'COMPLETE')
    expect(sentContents(api.calls)).toEqual(['soal dua'])
    await until(() => w.findAll('[data-testid="bubble-user"]').map(b => b.text()).join('|') === 'pertama|soal dua|soal dua')
    expect(assistantBubbles(w).at(-1)!.text()).toContain('Sudah dijawab.')
    expect(w.findAll('button').some(b => b.text() === 'Coba lagi')).toBe(false)
  })

  it('polling gives up after the timeout and offers Retry', async () => {
    const cid = cidFor('poll-timeout')
    const api = mockTutorApi(cid, {
      messages: (query) => (query.cursor ? [] : [opening(cid)]),
      send: () => ndjsonResponse([{ type: 'meta', user_message_id: 'u', assistant_message_id: 'srv-a' }], { cut: true })
    })
    const w = await mountChat(cid, api, { pollIntervalMs: 10, pollTimeoutMs: 60 })
    await w.get('[data-testid="composer-input"]').setValue('x')
    await w.get('form').trigger('submit')
    await until(() => assistantBubbles(w).at(-1)!.attributes('data-status') === 'FAILED')
    expect(assistantBubbles(w).at(-1)!.text()).toContain('Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.')
    expect(assistantBubbles(w).at(-1)!.text()).toContain('Coba lagi')
  })

  it('shows the thinking line while the reply is pending', async () => {
    const cid = cidFor('thinking')
    let release!: () => void
    const gate = new Promise<void>(r => (release = r))
    const api = mockTutorApi(cid, {
      messages: () => [opening(cid)],
      send: () =>
        new Response(
          new ReadableStream({
            async start(c) {
              c.enqueue(new TextEncoder().encode('{"type":"heartbeat"}\n'))
              await gate
              c.enqueue(new TextEncoder().encode('{"type":"text","text":"hai"}\n{"type":"done"}\n'))
              c.close()
            }
          }),
          { headers: { 'content-type': 'application/x-ndjson' } }
        )
    })
    const w = await mountChat(cid, api)
    await w.get('[data-testid="composer-input"]').setValue('p')
    await w.get('form').trigger('submit')
    await until(() => w.text().includes('Sedang berpikir…'))
    expect(w.get('[data-testid="composer-send"]').attributes('disabled')).toBeDefined()
    release()
    await until(() => !w.text().includes('Sedang berpikir…'))
  })

  it('load failure shows only the error text (no retry control); empty chat says hi', async () => {
    const cid = cidFor('load')
    let fail = true
    const api = mockTutorApi(cid, {
      messages: () => {
        if (fail) throw createError({ statusCode: 500, statusMessage: 'boom' })
        return []
      }
    })
    const w = await mountChat(cid, api)
    expect(w.get('[data-testid="chat-error"]').text()).toContain('Server mengembalikan error internal. Coba lagi ya, Kak.')
    expect(w.find('[data-testid="chat-error"] button').exists()).toBe(false)
    fail = false
    await w.vm.chat.load()
    await until(() => w.find('[data-testid="chat-empty"]').exists())
    expect(w.get('[data-testid="chat-empty"]').text()).toBe('Sapa MATHai')
  })

  it('load more pages back with before = oldest settled id', async () => {
    const cid = cidFor('more')
    const page = Array.from({ length: 50 }, (_, i) => ({
      id: `m${i + 10}`,
      conversation_id: cid,
      role: i % 2 ? 'ASSISTANT' : 'USER',
      content: `pesan ${i + 10}`,
      status: 'COMPLETE',
      created_at: new Date(Date.UTC(2026, 8, 15, 10, i + 10)).toISOString()
    }))
    const older = [{ id: 'm1', conversation_id: cid, role: 'USER', content: 'paling lama', status: 'COMPLETE', created_at: new Date(Date.UTC(2026, 8, 15, 9)).toISOString() }]
    const api = mockTutorApi(cid, { messages: (q) => (q.before ? older : page) })
    const w = await mountChat(cid, api)
    await w.get('[data-testid="message-list"]').trigger('scroll')
    await until(() => w.text().includes('paling lama'))
    expect(api.calls.find(c => c.query.before)?.query.before).toBe('m10')
    expect(w.find('[data-testid="load-more"]').exists()).toBe(false)
  })

  it('skip on the active checkpoint applies the returned state; a 409 toasts and refetches', async () => {
    const cid = 'mock-md1'
    let conflict = false
    const api = mockTutorApi(cid, {
      messages: () => [opening(cid)],
      action: (action, gapId) =>
        conflict ? { status: 409, body: { message: 'gap already terminal' } } : { body: tutorState(cid, { [gapId]: action === 'skip' ? 'skipped' : 'disputed' }) }
    })
    const w = await mountChat(cid, api)
    await until(() => w.get('[data-testid="score-pill-text"]').text() === '78/100  1/3')
    await w.get('[data-testid="score-pill"]').trigger('click')
    const actions = () => [...document.body.querySelectorAll<HTMLButtonElement>('[data-testid="focus-actions"] button')]
    actions()[0]!.click()
    await until(() => api.calls.some(c => c.path.endsWith('/md1-t1-c1/skip')))
    await until(() => document.body.querySelector('[data-testid="focus-actions"]') === null)

    conflict = true
    const api2 = mockTutorApi('mock-al', { messages: () => [opening('mock-al')], state: () => ({ body: tutorState('mock-al', { 'al-t1-c1': 'in_progress' }) }), action: () => ({ status: 409, body: { message: 'gap in-flight' } }) })
    disposers.push(api2.dispose)
    const w2 = await mountSuspended(TutorChatScreen, { props: { conversationId: 'mock-al', agent }, attachTo: document.body })
    disposers.push(() => w2.unmount())
    await until(() => w2.find('[data-testid="score-pill-text"]').exists() && w2.get('[data-testid="score-pill-text"]').text() === '64/100  0/2')
    await w2.get('[data-testid="score-pill"]').trigger('click')
    const before = api2.count('GET', '/api/tutoring/tutor-conversation/mock-al')
    ;[...document.body.querySelectorAll<HTMLButtonElement>('[data-testid="focus-actions"] button')].at(-2)!.click()
    await until(() => document.body.textContent!.includes('Gap itu baru saja berubah — sudah kami perbarui.'))
    await until(() => api2.count('GET', '/api/tutoring/tutor-conversation/mock-al') > before)
  })
})

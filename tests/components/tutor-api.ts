import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus, type H3Event, type HTTPMethod } from 'h3'
import { ndjsonBody, openingMessage, tokenResolution, tutorState } from '../fixtures/mock-tutor-api'

export interface Call {
  method: string
  path: string
  query: Record<string, unknown>
  body: unknown
  authorization: string | undefined
}

type Reply = { status?: number, body?: unknown } | Response

export interface TutorApiOptions {
  messages?: (query: Record<string, unknown>, calls: Call[]) => unknown[]
  send?: (body: unknown, calls: Call[]) => Reply
  state?: (calls: Call[]) => Reply
  action?: (action: string, gapId: string) => Reply
  token?: string
}

export function mockTutorApi(cid: string, options: TutorApiOptions = {}) {
  const calls: Call[] = []
  const unregister: (() => void)[] = []
  const base = `/api/v3/ai-agents/conversations/${cid}`
  const stateUrl = `/api/tutoring/tutor-conversation/${cid}`

  async function record(event: H3Event) {
    const method = event.method
    const call: Call = {
      method,
      path: event.path.split('?')[0]!.replace(/^\/_/, ''),
      query: getQuery(event),
      body: method === 'GET' ? undefined : await readBody(event).catch(() => undefined),
      authorization: event.headers.get('authorization') ?? undefined
    }
    calls.push(call)
    return call
  }

  function reply(event: H3Event, r: Reply) {
    if (r instanceof Response) return r
    setResponseStatus(event, r.status ?? 200)
    return r.body ?? {}
  }

  const on = (url: string, method: HTTPMethod, handler: (event: H3Event, call: Call) => unknown) =>
    unregister.push(
      registerEndpoint(url, {
        method,
        handler: async (event: H3Event) => handler(event, await record(event))
      })
    )

  on(`${base}/messages`, 'GET', (_e, call) => (options.messages ? options.messages(call.query, calls) : [openingMessage(cid)]))
  on(`${base}/messages`, 'POST', (event, call) => {
    const r = options.send
      ? options.send(call.body, calls)
      : new Response(ndjsonBody([{ type: 'meta', user_message_id: 'u1', assistant_message_id: 'a1' }, { type: 'text', text: 'ok' }, { type: 'done' }]), {
          headers: { 'content-type': 'application/x-ndjson' }
        })
    return reply(event, r)
  })
  on(stateUrl, 'GET', event => reply(event, options.state ? options.state(calls) : { body: tutorState(cid) }))
  for (const action of ['skip', 'dispute']) {
    for (const gap of tutorState(cid).gaps) {
      on(`${stateUrl}/gaps/${gap.gap_id}/${action}`, 'POST', event =>
        reply(
          event,
          options.action
            ? options.action(action, gap.gap_id)
            : { body: tutorState(cid, { [gap.gap_id]: action === 'skip' ? 'skipped' : 'disputed' }) }
        )
      )
    }
  }
  if (options.token) {
    on(`/api/t/${options.token}`, 'GET', () => tokenResolution(cid))
  }

  return {
    calls,
    count: (method: string, path: string) => calls.filter(c => c.method === method && c.path === path).length,
    dispose: () => unregister.forEach(fn => fn())
  }
}

export function ndjsonResponse(lines: unknown[], opts: { cut?: boolean } = {}) {
  return new Response(ndjsonBody(lines, opts), { headers: { 'content-type': 'application/x-ndjson' } })
}

export function serverPage<T extends { id: string, created_at: string }>(rows: T[], query: Record<string, unknown>): T[] {
  const sorted = [...rows].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
  const limit = Math.min(Number(query.limit ?? 50) || 50, 100)
  const at = (id: unknown) => sorted.findIndex(r => r.id === id)
  if (query.before) {
    const end = at(query.before)
    return end < 0 ? [] : sorted.slice(Math.max(0, end - limit), end)
  }
  if (query.cursor) {
    const start = at(query.cursor)
    return start < 0 ? [] : sorted.slice(start + 1, start + 1 + limit)
  }
  return sorted.slice(-limit)
}

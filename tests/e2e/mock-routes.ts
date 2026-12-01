import type { Page, Route } from '@playwright/test'
import { openingMessage, streamReply, tokenResolution, tutorState, nextTopicsMessage } from '../fixtures/mock-tutor-api'

export interface MockOptions {
  cid: string
  token: string
  actionStatus?: number
  cutStream?: boolean
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

export async function mockTutorRoutes(page: Page, opts: MockOptions) {
  const sent: string[] = []
  let flipped: Record<string, string> = {}
  const base = `/api/v3/ai-agents/conversations/${opts.cid}`

  await page.route(`**/api/t/${opts.token}`, route => json(route, tokenResolution(opts.cid)))
  await page.route(`**/api/t/invalid-token`, route => json(route, { message: 'not found', code: 'TOKEN_INVALID' }, 404))
  await page.route(`**${base}/messages**`, async (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      sent.push((req.postDataJSON() as { content: string }).content)
      const lines = opts.cutStream
        ? [{ type: 'meta', user_message_id: 'srv-u', assistant_message_id: 'srv-a' }]
        : streamReply('Baik, kita mulai dari situ.', { user: 'srv-u', assistant: 'srv-a' })
      return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: lines.map(l => JSON.stringify(l)).join('\n') + '\n' })
    }
    const url = new URL(req.url())
    if (url.searchParams.get('before')) return json(route, [])
    if (sent.length === 0) return json(route, [openingMessage(opts.cid)])
    const rows = [
      openingMessage(opts.cid),
      { id: 'srv-u', conversation_id: opts.cid, role: 'USER', content: sent.at(-1), status: 'COMPLETE', created_at: '2026-09-15T09:02:00Z' },
      { ...nextTopicsMessage(opts.cid, 'srv-a', '2026-09-15T09:02:01Z'), content: 'Baik, kita mulai dari situ.' }
    ]
    if (url.searchParams.get('cursor')) return json(route, rows.slice(1))
    return json(route, rows)
  })
  await page.route(`**/api/tutoring/tutor-conversation/${opts.cid}`, route => json(route, tutorState(opts.cid, flipped)))
  await page.route(`**/api/tutoring/tutor-conversation/${opts.cid}/gaps/*/*`, (route) => {
    if (opts.actionStatus) return json(route, { message: 'gap already terminal' }, opts.actionStatus)
    const [, gapId, action] = /gaps\/([^/]+)\/(skip|dispute)$/.exec(new URL(route.request().url()).pathname) ?? []
    flipped = { ...flipped, [gapId!]: action === 'skip' ? 'skipped' : 'disputed' }
    return json(route, tutorState(opts.cid, flipped))
  })
  return { sent }
}

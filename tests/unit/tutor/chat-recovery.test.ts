import { describe, expect, it } from 'vitest'
import { agentMessage, type AgentMessage } from '~~/app/lib/tutor/agent-message'
import { isTurnInFlight } from '~~/app/lib/tutor/chat-turn'
import { retryableTurn } from '~~/app/lib/tutor/chat-updates'
import { scanOlderForReportCard } from '~~/app/lib/tutor/message-paging'
import { reportCardFromMetadata } from '~~/app/lib/tutor/report-card'
import { HttpStatusError } from '~~/app/lib/tutor/send-error'

const card = reportCardFromMetadata({
  kind: 'binderlab_report_card',
  session_ref: 's',
  submission_id: 'sub-1',
  assessment: { title: 'Quiz 1', teacher_name: 'T', course_name: 'K', score: 67, max_score: 100 },
  gaps: [{ gap_id: 'g1', criterion_name: 'a', topic_id: 't1' }]
})!

const msg = (id: string, minute: number, o: Partial<{ role: string, status: string, content: string, card: typeof card }> = {}) =>
  agentMessage({
    id,
    conversationId: 'c-1',
    role: o.role ?? 'ASSISTANT',
    content: o.content ?? id,
    status: o.status ?? 'COMPLETE',
    createdAt: new Date(Date.UTC(2026, 8, 1, 10, minute)),
    reportCard: o.card ?? null
  })

describe('scanOlderForReportCard', () => {
  it('pages back with the oldest settled id until a card is found', async () => {
    const pages: Record<string, AgentMessage[]> = {
      m10: [msg('m5', 5), msg('m6', 6)],
      m5: [msg('open', 1, { card }), msg('m2', 2)]
    }
    const asked: string[] = []
    const found = await scanOlderForReportCard(async (before) => {
      asked.push(before)
      return pages[before] ?? []
    }, 'm10', 2, 5)
    expect(found).toBe(card)
    expect(asked).toEqual(['m10', 'm5'])
  })

  it('stops on a short page and after maxPages', async () => {
    expect(await scanOlderForReportCard(async () => [msg('a', 1)], 'x', 2, 5)).toBeNull()
    let calls = 0
    const endless = async () => {
      calls++
      return [msg(`p${calls}`, calls), msg(`q${calls}`, calls)]
    }
    expect(await scanOlderForReportCard(endless, 'x', 2, 3)).toBeNull()
    expect(calls).toBe(3)
  })
})

describe('retryableTurn', () => {
  it('needs a trailing FAILED assistant row preceded by a USER row', () => {
    const user = msg('u', 1, { role: 'USER', content: '  soal  ' })
    expect(retryableTurn([user, msg('a', 2, { status: 'FAILED', content: '' })])).toEqual({ assistantId: 'a', content: 'soal' })
    expect(retryableTurn([user, msg('a', 2)])).toBeNull()
    expect(retryableTurn([msg('o', 0), msg('a', 2, { status: 'FAILED' })])).toBeNull()
    expect(retryableTurn([user, msg('a', 2, { status: 'FAILED' }), msg('b', 3)])).toBeNull()
    expect(retryableTurn([])).toBeNull()
  })
})

describe('isTurnInFlight', () => {
  it('matches 409 with code TURN_IN_FLIGHT only', () => {
    expect(isTurnInFlight(new HttpStatusError(409, { message: 'turn in-flight', code: 'TURN_IN_FLIGHT', assistant_message_id: 'a' }))).toBe(true)
    expect(isTurnInFlight(new HttpStatusError(409, { message: 'turn in-flight' }))).toBe(false)
    expect(isTurnInFlight(new HttpStatusError(503, { code: 'TURN_IN_FLIGHT' }))).toBe(false)
    expect(isTurnInFlight(new Error('x'))).toBe(false)
  })
})

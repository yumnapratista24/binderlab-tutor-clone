import { describe, expect, it } from 'vitest'
import { agentMessage } from '~~/app/lib/tutor/agent-message'
import { firstSettledMessageId, mergeOlderAgentMessages, openingReportCard } from '~~/app/lib/tutor/message-paging'
import { reportCardFromMetadata } from '~~/app/lib/tutor/report-card'

const card = reportCardFromMetadata({
  kind: 'binderlab_report_card',
  session_ref: 's',
  submission_id: 'sub-1',
  assessment: { title: 'Quiz 1', teacher_name: 'From metadata', course_name: 'Kalkulus', score: 67, max_score: 100 },
  gaps: [
    { gap_id: 'g1', criterion_name: 'a', topic_id: 't1' },
    { gap_id: 'g2', criterion_name: 'b', topic_id: 't2' }
  ]
})!

const msg = (id: string, minute: number, o: { status?: string, card?: typeof card } = {}) =>
  agentMessage({
    id,
    conversationId: 'c-1',
    role: 'ASSISTANT',
    content: id,
    status: o.status ?? 'COMPLETE',
    createdAt: new Date(Date.UTC(2026, 8, 1, 10, minute)),
    reportCard: o.card ?? null
  })

describe('agent message paging', () => {
  it('firstSettledMessageId skips temp and pending rows', () => {
    expect(firstSettledMessageId(null)).toBeNull()
    expect(
      firstSettledMessageId([
        msg('temp-1', 1),
        msg('p', 2, { status: 'PENDING' }),
        msg('m3', 3)
      ])
    ).toBe('m3')
    expect(firstSettledMessageId([msg('temp-1', 1)])).toBeNull()
  })

  it('mergeOlderAgentMessages dedupes by id and sorts by time', () => {
    const merged = mergeOlderAgentMessages(
      [msg('m3', 3), msg('m4', 4)],
      [msg('m1', 1), msg('m3', 3), msg('m2', 2)]
    )
    expect(merged.map(m => m.id)).toEqual(['m1', 'm2', 'm3', 'm4'])
  })

  it('openingReportCard returns the first carried card', () => {
    expect(openingReportCard(null)).toBeNull()
    expect(openingReportCard([msg('a', 1)])).toBeNull()
    expect(openingReportCard([msg('a', 1), msg('b', 2, { card })])).toBe(card)
  })
})

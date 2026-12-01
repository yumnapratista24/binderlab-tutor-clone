import { describe, expect, it } from 'vitest'
import { agentMessage, type AgentMessage } from '~~/app/lib/tutor/agent-message'
import { tutorGap, type TutorGapStatus } from '~~/app/lib/tutor/conversation'
import {
  tutorGapActionOutcome,
  tutorGapActionable,
  tutorGapProgress,
  tutorGapWorkMessage,
  tutorTurnSettled
} from '~~/app/lib/tutor/gap-tracker'
import { makeT } from './l10n'

const gap = (status: TutorGapStatus, o: { id?: string, name?: string } = {}) =>
  tutorGap({ gapId: o.id ?? 'g', criterionName: o.name ?? 'c', status })

const msg = (id: string, o: { role?: string, status?: string, at?: number } = {}): AgentMessage =>
  agentMessage({
    id,
    conversationId: 'cid',
    role: o.role ?? 'ASSISTANT',
    content: '',
    status: o.status ?? 'COMPLETE',
    createdAt: new Date(o.at ?? 0)
  })

describe('tutorGapProgress', () => {
  it('counts only closed gaps toward N, all gaps toward M', () => {
    const progress = tutorGapProgress([
      gap('closed'),
      gap('closed'),
      gap('inProgress'),
      gap('skipped'),
      gap('disputed')
    ])
    expect(progress.closed).toBe(2)
    expect(progress.total).toBe(5)
  })

  it('is 0/0 for no gaps', () => {
    const progress = tutorGapProgress([])
    expect(progress.closed).toBe(0)
    expect(progress.total).toBe(0)
  })
})

describe('tutorGapActionable', () => {
  it('open and in_progress are actionable', () => {
    expect(tutorGapActionable(gap('open'))).toBe(true)
    expect(tutorGapActionable(gap('inProgress'))).toBe(true)
  })

  it('every terminal status (and unknown) is not actionable', () => {
    for (const s of ['closed', 'exhausted', 'skipped', 'disputed', 'abandoned', 'unknown'] as const) {
      expect(tutorGapActionable(gap(s)), s).toBe(false)
    }
  })
})

describe('tutorGapActionOutcome', () => {
  it('409 and 404 are conflicts', () => {
    expect(tutorGapActionOutcome(409)).toBe('conflict')
    expect(tutorGapActionOutcome(404)).toBe('conflict')
  })

  it('503, other statuses, and no status (network/non-Dio) are unavailable', () => {
    expect(tutorGapActionOutcome(503)).toBe('unavailable')
    expect(tutorGapActionOutcome(500)).toBe('unavailable')
    expect(tutorGapActionOutcome(null)).toBe('unavailable')
  })
})

describe('tutorTurnSettled', () => {
  it('fires when a streaming reply flips PENDING -> COMPLETE', () => {
    const prev = [msg('u', { role: 'USER', at: 1 }), msg('a', { status: 'PENDING', at: 2 })]
    const next = [msg('u', { role: 'USER', at: 1 }), msg('a', { status: 'COMPLETE', at: 2 })]
    expect(tutorTurnSettled(prev, next)).toBe(true)
  })

  it('fires when a brand-new settled assistant message appears', () => {
    const prev = [msg('a1', { at: 1 })]
    const next = [msg('a1', { at: 1 }), msg('a2', { at: 2 })]
    expect(tutorTurnSettled(prev, next)).toBe(true)
  })

  it('does not fire while a reply is still pending', () => {
    const prev = [msg('u', { role: 'USER', at: 1 })]
    const next = [msg('u', { role: 'USER', at: 1 }), msg('a', { status: 'PENDING', at: 2 })]
    expect(tutorTurnSettled(prev, next)).toBe(false)
  })

  it('does not fire on a FAILED reply', () => {
    const prev = [msg('u', { role: 'USER', at: 1 }), msg('a', { status: 'PENDING', at: 2 })]
    const next = [msg('u', { role: 'USER', at: 1 }), msg('a', { status: 'FAILED', at: 2 })]
    expect(tutorTurnSettled(prev, next)).toBe(false)
  })

  it('does not fire when the newest message is unchanged and settled', () => {
    const list = [msg('u', { role: 'USER', at: 1 }), msg('a', { status: 'COMPLETE', at: 2 })]
    expect(tutorTurnSettled(list, list)).toBe(false)
  })

  it('does not fire when only older history is prepended (load more)', () => {
    const prev = [msg('a2', { status: 'COMPLETE', at: 5 })]
    const next = [msg('old', { role: 'USER', at: 1 }), msg('a2', { status: 'COMPLETE', at: 5 })]
    expect(tutorTurnSettled(prev, next)).toBe(false)
  })

  it('does not fire on the initial data emission (previous is null)', () => {
    const next = [msg('u', { role: 'USER', at: 1 }), msg('a', { status: 'COMPLETE', at: 2 })]
    expect(tutorTurnSettled(null, next)).toBe(false)
  })

  it('does not fire when the newest message is the user turn', () => {
    const prev: AgentMessage[] = []
    const next = [msg('u', { role: 'USER', at: 1 })]
    expect(tutorTurnSettled(prev, next)).toBe(false)
  })
})

describe('tutorGapWorkMessage', () => {
  const en = makeT('en')
  const id = makeT('id')

  it('names the criterion when present', () => {
    const m = tutorGapWorkMessage(gap('open', { name: 'Thesis' }), en)
    expect(m).toContain('Thesis')
    expect(m).not.toBe(en('student.tutorGapWorkMessageGeneric'))
  })

  it('falls back to the generic line when the criterion is blank', () => {
    const blank = tutorGap({ gapId: 'g', criterionName: '   ', status: 'open' })
    expect(tutorGapWorkMessage(blank, en)).toBe(en('student.tutorGapWorkMessageGeneric'))
    expect(tutorGapWorkMessage(blank, id)).toBe(id('student.tutorGapWorkMessageGeneric'))
  })

  it('localises the criterion template', () => {
    const m = tutorGapWorkMessage(gap('open', { name: 'Bukti' }), id)
    expect(m).toContain('Bukti')
    expect(m).toContain('kriteria')
  })

  it('names the question number when one is given, still carrying the criterion verbatim for the backend to match', () => {
    const m = tutorGapWorkMessage(gap('open', { name: 'Thesis' }), en, 3)
    expect(m).toContain('3')
    expect(m).toContain('Thesis')
    expect(m).not.toBe(en('student.tutorGapWorkMessage', { criterion: 'Thesis' }))
  })

  it('a null question number falls back to the un-numbered template', () => {
    const m = tutorGapWorkMessage(gap('open', { name: 'Thesis' }), en, null)
    expect(m).toBe(en('student.tutorGapWorkMessage', { criterion: 'Thesis' }))
  })

  it('a blank criterion is generic even when a number is given', () => {
    const blank = tutorGap({ gapId: 'g', criterionName: '   ', status: 'open' })
    expect(tutorGapWorkMessage(blank, en, 2)).toBe(en('student.tutorGapWorkMessageGeneric'))
  })
})

import { describe, expect, it } from 'vitest'
import { tutorGapFromJson } from '~~/app/lib/tutor/conversation'
import { reportGapFromJson } from '~~/app/lib/tutor/report-card'
import {
  activeTutorCheckpoint,
  tutorTopicProgress,
  tutorTopicProgressFromReport,
  tutorTopicStatus
} from '~~/app/lib/tutor/topic-progress'

const gap = (topicId: string, status: string, o: { label?: string, miss?: string } = {}) =>
  tutorGapFromJson({
    gap_id: `${topicId}-${status}`,
    checkpoint_label: 'cp',
    status,
    topic_id: topicId,
    topic_label: o.label ?? `Topic ${topicId}`,
    ...(o.miss !== undefined ? { topic_miss_summary: o.miss } : {})
  })

describe('tutorTopicStatus', () => {
  it('all open -> notStarted', () => {
    expect(tutorTopicStatus([gap('a', 'open'), gap('a', 'open')])).toBe('notStarted')
  })

  it('all terminal (mixed closed/skipped) -> done', () => {
    expect(tutorTopicStatus([gap('a', 'closed'), gap('a', 'skipped')])).toBe('done')
  })

  it('any in_progress -> inProgress', () => {
    expect(tutorTopicStatus([gap('a', 'open'), gap('a', 'in_progress')])).toBe('inProgress')
  })

  it('mix of open and terminal (no in_progress) -> inProgress', () => {
    expect(tutorTopicStatus([gap('a', 'closed'), gap('a', 'open')])).toBe('inProgress')
  })

  it('empty -> notStarted', () => {
    expect(tutorTopicStatus([])).toBe('notStarted')
  })

  it('unknown status is neither open nor terminal -> inProgress', () => {
    expect(tutorTopicStatus([gap('a', 'open'), gap('a', 'weird_new')])).toBe('inProgress')
  })
})

describe('tutorTopicProgress', () => {
  it('counts done topics and total, keeps first miss summary per topic', () => {
    const p = tutorTopicProgress([
      gap('a', 'closed', { label: 'Functions', miss: 'Forgot codomain' }),
      gap('a', 'skipped', { label: 'Functions' }),
      gap('b', 'in_progress', { label: 'Sets' }),
      gap('c', 'open', { label: 'Relations' })
    ])
    expect(p.total).toBe(3)
    expect(p.done).toBe(1)
    const a = p.topics.find(t => t.topicId === 'a')!
    expect(a.status).toBe('done')
    expect(a.missSummary).toBe('Forgot codomain')
    expect(a.label).toBe('Functions')
    const b = p.topics.find(t => t.topicId === 'b')!
    expect(b.status).toBe('inProgress')
    expect(b.missSummary).toBeNull()
  })

  it('empty gaps -> empty progress', () => {
    const p = tutorTopicProgress([])
    expect(p.topics).toHaveLength(0)
    expect(p.done).toBe(0)
    expect(p.total).toBe(0)
  })
})

describe('tutorTopicProgressFromReport', () => {
  it('all notStarted, done=0, miss summaries preserved', () => {
    const gaps = [
      reportGapFromJson({
        gap_id: 'g1',
        criterion_name: 'c1',
        topic_id: 'a',
        topic_label: 'Functions',
        topic_miss_summary: 'Forgot codomain'
      })
    ]
    const p = tutorTopicProgressFromReport(gaps)
    expect(p.total).toBe(1)
    expect(p.done).toBe(0)
    expect(p.topics).toHaveLength(1)
    expect(p.topics[0]!.status).toBe('notStarted')
    expect(p.topics[0]!.missSummary).toBe('Forgot codomain')
  })
})

describe('activeTutorCheckpoint', () => {
  it('returns the first in_progress checkpoint, else null', () => {
    expect(activeTutorCheckpoint([gap('a', 'open'), gap('b', 'in_progress')])?.gapId).toBe('b-in_progress')
    expect(activeTutorCheckpoint([gap('a', 'open')])).toBeNull()
  })
})

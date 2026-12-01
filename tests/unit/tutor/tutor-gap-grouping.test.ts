import { describe, expect, it } from 'vitest'
import { tutorGap, type TutorGapStatus } from '~~/app/lib/tutor/conversation'
import {
  activeTutorGroupIndex,
  groupTutorGapsByTopic,
  groupTutorReportGapsByTopic,
  isOtherGroup
} from '~~/app/lib/tutor/grouping'
import { reportGapFromJson } from '~~/app/lib/tutor/report-card'

function gap(o: {
  id: string
  topicId?: string | null
  topicLabel?: string | null
  topicOrder?: number | null
  name?: string
  status?: TutorGapStatus
}) {
  return tutorGap({
    gapId: o.id,
    criterionName: o.name ?? 'c',
    status: o.status ?? 'open',
    topicId: o.topicId ?? null,
    topicLabel: o.topicLabel ?? null,
    topicOrder: o.topicOrder ?? null
  })
}

describe('groupTutorGapsByTopic', () => {
  it('collapses several checkpoints from one topic into a single group', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'g1', topicId: 't1', topicLabel: 'OOP Concepts', name: 'Thesis' }),
      gap({ id: 'g2', topicId: 't1', topicLabel: 'OOP Concepts', name: 'Evidence' }),
      gap({ id: 'g3', topicId: 't1', topicLabel: 'OOP Concepts', name: 'Clarity' })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.topicId).toBe('t1')
    expect(groups[0]!.topicLabel).toBe('OOP Concepts')
    expect(isOtherGroup(groups[0]!)).toBe(false)
    expect(groups[0]!.gaps.map(g => g.gapId)).toEqual(['g1', 'g2', 'g3'])
  })

  it('without explicit orders, groups keep first-seen order and are numbered 1..N by appearance', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'a1', topicId: 't2', topicLabel: 'Second seen' }),
      gap({ id: 'b1', topicId: 't1', topicLabel: 'First seen' }),
      gap({ id: 'a2', topicId: 't2', topicLabel: 'Second seen' }),
      gap({ id: 'b2', topicId: 't1', topicLabel: 'First seen' })
    ])
    expect(groups.map(g => g.topicId)).toEqual(['t2', 't1'])
    expect(groups[0]!.gaps.map(g => g.gapId)).toEqual(['a1', 'a2'])
    expect(groups[groups.length - 1]!.gaps.map(g => g.gapId)).toEqual(['b1', 'b2'])
    expect(groups.map(g => g.topicOrder)).toEqual([null, null])
    expect(groups.map(g => g.displayOrder)).toEqual([1, 2])
  })

  it('orders groups by explicit topic_order ascending, not appearance', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'a1', topicId: 't2', topicOrder: 2, topicLabel: 'B' }),
      gap({ id: 'b1', topicId: 't1', topicOrder: 1, topicLabel: 'A' }),
      gap({ id: 'a2', topicId: 't2', topicOrder: 2, topicLabel: 'B' })
    ])
    expect(groups.map(g => g.topicId)).toEqual(['t1', 't2'])
    expect(groups.map(g => g.topicOrder)).toEqual([1, 2])
    expect(groups.map(g => g.displayOrder)).toEqual([1, 2])
    expect(groups[groups.length - 1]!.gaps.map(g => g.gapId)).toEqual(['a1', 'a2'])
  })

  it('a group takes the first non-null order its gaps carry', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'g1', topicId: 't1' }),
      gap({ id: 'g2', topicId: 't1', topicOrder: 7 })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.topicOrder).toBe(7)
    expect(groups[0]!.displayOrder).toBe(7)
  })

  it('gaps without a topic fall into a single trailing "Other" group', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 't-1', topicId: 't1', topicLabel: 'A real topic' }),
      gap({ id: 'o-1' }),
      gap({ id: 'o-2', topicId: '   ' }),
      gap({ id: 'o-3', topicId: '' })
    ])
    expect(groups).toHaveLength(2)
    expect(groups[0]!.topicId).toBe('t1')
    const other = groups[groups.length - 1]!
    expect(isOtherGroup(other)).toBe(true)
    expect(other.topicId).toBeNull()
    expect(other.topicLabel).toBeNull()
    expect(other.topicOrder).toBeNull()
    expect(other.displayOrder).toBeNull()
    expect(other.gaps.map(g => g.gapId)).toEqual(['o-1', 'o-2', 'o-3'])
  })

  it('Other group is always last even when a topic appears after', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'o-1' }),
      gap({ id: 't-1', topicId: 't1', topicLabel: 'Later topic' })
    ])
    expect(groups.map(g => g.topicId)).toEqual(['t1', null])
  })

  it('picks the first non-empty label when one gap in a group lacks it', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'g1', topicId: 't1' }),
      gap({ id: 'g2', topicId: 't1', topicLabel: '  Recovered label  ' })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.topicLabel).toBe('Recovered label')
  })

  it('topic group with no label at all resolves to a null label', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'g1', topicId: 't1' }),
      gap({ id: 'g2', topicId: 't1', topicLabel: '   ' })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.topicId).toBe('t1')
    expect(groups[0]!.topicLabel).toBeNull()
    expect(isOtherGroup(groups[0]!)).toBe(false)
  })

  it('empty input yields no groups', () => {
    expect(groupTutorGapsByTopic([])).toEqual([])
  })

  it('the "Other" group sorts after ordered topics', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'o-1' }),
      gap({ id: 't-1', topicId: 't5', topicOrder: 5, topicLabel: 'T' })
    ])
    expect(groups.map(g => g.topicId)).toEqual(['t5', null])
    expect(groups[0]!.displayOrder).toBe(5)
    expect(groups[groups.length - 1]!.displayOrder).toBeNull()
  })
})

describe('activeTutorGroupIndex', () => {
  it('returns the index of the group holding an in_progress gap', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'g1', topicId: 't1', topicOrder: 1 }),
      gap({ id: 'g2', topicId: 't2', topicOrder: 2, status: 'inProgress' })
    ])
    expect(activeTutorGroupIndex(groups)).toBe(1)
  })

  it('returns null when no gap is in_progress', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'g1', topicId: 't1', topicOrder: 1 }),
      gap({ id: 'g2', topicId: 't2', topicOrder: 2, status: 'closed' })
    ])
    expect(activeTutorGroupIndex(groups)).toBeNull()
  })

  it('the "Other" group can be the active one', () => {
    const groups = groupTutorGapsByTopic([
      gap({ id: 'g1', topicId: 't1', topicOrder: 1 }),
      gap({ id: 'o1', status: 'inProgress' })
    ])
    expect(activeTutorGroupIndex(groups)).toBe(1)
  })
})

describe('groupTutorReportGapsByTopic', () => {
  const reportGap = (o: { id: string, topicId?: string, topicLabel?: string, topicOrder?: number }) =>
    reportGapFromJson({
      gap_id: o.id,
      criterion_name: 'c',
      topic_id: o.topicId,
      topic_label: o.topicLabel,
      topic_order: o.topicOrder
    })

  it('groups report gaps by topic and orders by topic order', () => {
    const groups = groupTutorReportGapsByTopic([
      reportGap({ id: 'a', topicId: 't2', topicOrder: 2, topicLabel: 'B' }),
      reportGap({ id: 'b', topicId: 't1', topicOrder: 1, topicLabel: 'A' }),
      reportGap({ id: 'c', topicId: 't2', topicOrder: 2, topicLabel: 'B' })
    ])
    expect(groups.map(g => g.topicId)).toEqual(['t1', 't2'])
    expect(groups.map(g => g.displayOrder)).toEqual([1, 2])
    expect(groups[0]!.topicLabel).toBe('A')
    expect(groups[groups.length - 1]!.gaps.map(g => g.gapId)).toEqual(['a', 'c'])
  })

  it('report gaps with no topic fall into a trailing "Other" group', () => {
    const groups = groupTutorReportGapsByTopic([
      reportGap({ id: 'a', topicId: 't1', topicOrder: 1, topicLabel: 'A' }),
      reportGap({ id: 'b' })
    ])
    expect(groups).toHaveLength(2)
    expect(isOtherGroup(groups[groups.length - 1]!)).toBe(true)
    expect(groups[groups.length - 1]!.displayOrder).toBeNull()
  })
})

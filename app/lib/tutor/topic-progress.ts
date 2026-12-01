import { nonBlank } from './dart'
import type { TutorGap, TutorGapStatus } from './conversation'
import { groupTutorGapsByTopic, groupTutorReportGapsByTopic } from './grouping'
import type { TutorReportGap } from './report-card'

export type TutorTopicStatus = 'notStarted' | 'inProgress' | 'done'

export interface TutorTopicView {
  topicId: string | null
  label: string | null
  status: TutorTopicStatus
  missSummary: string | null
  gaps: TutorGap[]
}

export interface TutorTopicProgress {
  topics: TutorTopicView[]
  done: number
  total: number
}

function isTerminal(s: TutorGapStatus): boolean {
  return s === 'closed' || s === 'exhausted' || s === 'skipped' || s === 'disputed' || s === 'abandoned'
}

export function tutorTopicStatus(gaps: Iterable<TutorGap>): TutorTopicStatus {
  const list = [...gaps]
  if (list.length === 0) return 'notStarted'
  if (list.every(g => g.status === 'open')) return 'notStarted'
  if (list.every(g => isTerminal(g.status))) return 'done'
  return 'inProgress'
}

function firstMiss(gaps: Iterable<{ topicMissSummary: string | null }>): string | null {
  for (const gap of gaps) {
    const m = nonBlank(gap.topicMissSummary)
    if (m !== null) return m
  }
  return null
}

export function tutorTopicProgress(gaps: Iterable<TutorGap>): TutorTopicProgress {
  const groups = groupTutorGapsByTopic(gaps)
  const topics: TutorTopicView[] = []
  let done = 0
  for (const g of groups) {
    const status = tutorTopicStatus(g.gaps)
    if (status === 'done') done++
    topics.push({
      topicId: g.topicId,
      label: nonBlank(g.topicLabel),
      status,
      missSummary: firstMiss(g.gaps),
      gaps: g.gaps
    })
  }
  return { topics, done, total: groups.length }
}

export function tutorTopicProgressFromReport(gaps: Iterable<TutorReportGap>): TutorTopicProgress {
  const groups = groupTutorReportGapsByTopic(gaps)
  const topics: TutorTopicView[] = groups.map(g => ({
    topicId: g.topicId,
    label: nonBlank(g.topicLabel),
    status: 'notStarted' as const,
    missSummary: firstMiss(g.gaps),
    gaps: []
  }))
  return { topics, done: 0, total: groups.length }
}

export function activeTutorCheckpoint(gaps: Iterable<TutorGap>): TutorGap | null {
  for (const gap of gaps) {
    if (gap.status === 'inProgress') return gap
  }
  return null
}

export function tutorLiveOrReportProgress(
  liveGaps: TutorGap[],
  reportGaps: Iterable<TutorReportGap>
): TutorTopicProgress {
  return liveGaps.length > 0 ? tutorTopicProgress(liveGaps) : tutorTopicProgressFromReport(reportGaps)
}

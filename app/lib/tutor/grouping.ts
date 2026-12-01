import { nonBlank } from './dart'
import type { TutorGap } from './conversation'
import type { TutorReportGap } from './report-card'

export interface TopicGroup<T> {
  topicId: string | null
  topicOrder: number | null
  displayOrder: number | null
  topicLabel: string | null
  gaps: T[]
}

export type TutorGapGroup = TopicGroup<TutorGap>
export type TutorReportGapGroup = TopicGroup<TutorReportGap>

export function isOtherGroup(group: TopicGroup<unknown>): boolean {
  return group.topicId === null
}

export function groupByQuestion<T>(
  items: Iterable<T>,
  selectors: {
    questionId: (item: T) => string | null | undefined
    questionNumber: (item: T) => number | null | undefined
    questionPrompt: (item: T) => string | null | undefined
  }
): TopicGroup<T>[] {
  const byQuestion = new Map<string, T[]>()
  const appearance = new Map<string, number>()
  const other: T[] = []

  for (const item of items) {
    const key = nonBlank(selectors.questionId(item))
    if (key === null) {
      other.push(item)
    } else {
      if (!appearance.has(key)) appearance.set(key, appearance.size + 1)
      const list = byQuestion.get(key)
      if (list) list.push(item)
      else byQuestion.set(key, [item])
    }
  }

  const firstNumber = (group: T[]): number | null => {
    for (const item of group) {
      const n = selectors.questionNumber(item)
      if (n !== null && n !== undefined) return n
    }
    return null
  }

  const firstPrompt = (group: T[]): string | null => {
    for (const item of group) {
      const p = nonBlank(selectors.questionPrompt(item))
      if (p !== null) return p
    }
    return null
  }

  const built: { appearance: number, sortKey: number, group: TopicGroup<T> }[] = []
  for (const [key, gaps] of byQuestion) {
    const app = appearance.get(key)!
    const explicit = firstNumber(gaps)
    const display = explicit ?? app
    built.push({
      appearance: app,
      sortKey: display,
      group: { topicId: key, topicOrder: explicit, displayOrder: display, topicLabel: firstPrompt(gaps), gaps }
    })
  }
  built.sort((a, b) => (a.sortKey !== b.sortKey ? a.sortKey - b.sortKey : a.appearance - b.appearance))

  const groups = built.map(b => b.group)
  if (other.length > 0) {
    groups.push({ topicId: null, topicOrder: null, displayOrder: null, topicLabel: null, gaps: other })
  }
  return groups
}

export function groupTutorGapsByTopic(gaps: Iterable<TutorGap>): TutorGapGroup[] {
  return groupByQuestion(gaps, {
    questionId: g => g.topicId,
    questionNumber: g => g.topicOrder,
    questionPrompt: g => g.topicLabel
  })
}

export function groupTutorReportGapsByTopic(gaps: Iterable<TutorReportGap>): TutorReportGapGroup[] {
  return groupByQuestion(gaps, {
    questionId: g => g.topicId,
    questionNumber: g => g.topicOrder,
    questionPrompt: g => g.topicLabel
  })
}

export function activeTutorGroupIndex(groups: TutorGapGroup[]): number | null {
  for (let i = 0; i < groups.length; i++) {
    if (groups[i]!.gaps.some(g => g.status === 'inProgress')) return i
  }
  return null
}

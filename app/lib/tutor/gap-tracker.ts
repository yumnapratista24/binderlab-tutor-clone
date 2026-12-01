import type { Translate } from './dart'
import { isAssistant, isFailed, isPending, type AgentMessage } from './agent-message'
import type { TutorGap } from './conversation'

export interface TutorGapProgress {
  closed: number
  total: number
}

export function tutorGapProgress(gaps: Iterable<TutorGap>): TutorGapProgress {
  let closed = 0
  let total = 0
  for (const gap of gaps) {
    total++
    if (gap.status === 'closed') closed++
  }
  return { closed, total }
}

export function tutorGapActionable(gap: TutorGap): boolean {
  return gap.status === 'open' || gap.status === 'inProgress'
}

export function tutorGapWorkMessage(gap: TutorGap, t: Translate, questionNumber?: number | null): string {
  const name = gap.criterionName.trim()
  if (name === '') return t('student.tutorGapWorkMessageGeneric')
  return questionNumber === null || questionNumber === undefined
    ? t('student.tutorGapWorkMessage', { criterion: name })
    : t('student.tutorGapWorkMessageForQuestion', { number: questionNumber, criterion: name })
}

export function tutorTopicSelectMessage(topicLabel: string | null | undefined): string {
  const label = topicLabel?.trim() ?? ''
  return label === '' ? 'Aku mau lanjut ke topik berikutnya.' : `Ayo mulai dari topik: ${label}.`
}

export type TutorGapRowAction = 'skip' | 'dispute'

export type TutorGapActionOutcome = 'success' | 'conflict' | 'unavailable'

export function tutorGapActionOutcome(statusCode: number | null | undefined): TutorGapActionOutcome {
  return statusCode === 409 || statusCode === 404 ? 'conflict' : 'unavailable'
}

function newest(list: readonly AgentMessage[] | null | undefined): AgentMessage | null {
  return !list || list.length === 0 ? null : list[list.length - 1]!
}

export function tutorTurnSettled(
  previous: readonly AgentMessage[] | null | undefined,
  next: readonly AgentMessage[] | null | undefined
): boolean {
  const settled = newest(next)
  if (settled === null || !isAssistant(settled) || isPending(settled) || isFailed(settled)) return false
  if (previous === null || previous === undefined) return false
  const before = newest(previous)
  if (before === null) return true
  if (before.id !== settled.id) return true
  return isPending(before)
}

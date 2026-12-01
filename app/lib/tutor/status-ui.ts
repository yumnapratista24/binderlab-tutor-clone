import type { TutorGapStatus } from './conversation'
import type { TutorTopicStatus } from './topic-progress'

export type BadgeVariant = 'neutral' | 'primary' | 'success' | 'danger'

const gapLabelKeys: Record<TutorGapStatus, string> = {
  open: 'student.tutorGapStatusOpen',
  passed: 'student.tutorGapStatusPassed',
  inProgress: 'student.tutorGapStatusInProgress',
  verifying: 'student.tutorGapStatusVerifying',
  closed: 'student.tutorGapStatusClosed',
  exhausted: 'student.tutorGapStatusExhausted',
  skipped: 'student.tutorGapStatusSkipped',
  disputed: 'student.tutorGapStatusDisputed',
  abandoned: 'student.tutorGapStatusAbandoned',
  unknown: 'student.tutorGapStatusUnknown'
}

const gapVariants: Record<TutorGapStatus, BadgeVariant> = {
  open: 'neutral',
  passed: 'neutral',
  inProgress: 'primary',
  verifying: 'primary',
  closed: 'success',
  exhausted: 'danger',
  skipped: 'neutral',
  disputed: 'primary',
  abandoned: 'neutral',
  unknown: 'neutral'
}

const topicLabelKeys: Record<TutorTopicStatus, string> = {
  notStarted: 'student.tutorTopicStatusChipNotStarted',
  inProgress: 'student.tutorTopicStatusChipInProgress',
  done: 'student.tutorTopicStatusChipDone'
}

const topicVariants: Record<TutorTopicStatus, BadgeVariant> = {
  notStarted: 'neutral',
  inProgress: 'primary',
  done: 'success'
}

export const gapStatusLabelKey = (s: TutorGapStatus) => gapLabelKeys[s]
export const gapStatusBadgeVariant = (s: TutorGapStatus) => gapVariants[s]
export const topicStatusLabelKey = (s: TutorTopicStatus) => topicLabelKeys[s]
export const topicStatusBadgeVariant = (s: TutorTopicStatus) => topicVariants[s]

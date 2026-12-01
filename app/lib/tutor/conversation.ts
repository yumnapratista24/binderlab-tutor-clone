import { maps, pick, str, toInt, type Json } from './dart'
import { weakSourceRefsFrom, type TutorWeakSourceRef } from './source-ref'

export type TutorGapStatus =
  | 'open'
  | 'passed'
  | 'inProgress'
  | 'verifying'
  | 'closed'
  | 'exhausted'
  | 'skipped'
  | 'disputed'
  | 'abandoned'
  | 'unknown'

export const TUTOR_GAP_STATUSES: readonly TutorGapStatus[] = [
  'open',
  'passed',
  'inProgress',
  'verifying',
  'closed',
  'exhausted',
  'skipped',
  'disputed',
  'abandoned',
  'unknown'
]

export function tutorGapStatusFromString(raw: string | null | undefined): TutorGapStatus {
  switch (raw) {
    case 'open':
      return 'open'
    case 'passed':
      return 'passed'
    case 'in_progress':
      return 'inProgress'
    case 'verifying':
      return 'verifying'
    case 'closed':
      return 'closed'
    case 'exhausted':
      return 'exhausted'
    case 'skipped':
      return 'skipped'
    case 'disputed':
      return 'disputed'
    case 'abandoned':
      return 'abandoned'
    default:
      return 'unknown'
  }
}

export interface TutorLevelDescription {
  score: number | null
  description: string | null
}

export interface TutorGap {
  gapId: string
  criterionName: string
  status: TutorGapStatus
  statusRaw: string
  questionId: string | null
  questionPrompt: string | null
  questionNumber: number | null
  topicId: string | null
  topicLabel: string | null
  topicOrder: number | null
  topicMissSummary: string | null
  descriptor: string | null
  weakSourceRefs: TutorWeakSourceRef[]
  levelDescriptions: TutorLevelDescription[]
  turnNo: number
  attempts: number
  awaitingEvidence: boolean
  lastVerdict: string | null
  lastMissing: string[] | null
}

export interface TutorConversation {
  status: string
  gaps: TutorGap[]
}

function stringList(v: unknown): string[] | null {
  if (Array.isArray(v)) return v.map(e => str(e) ?? 'null')
  if (typeof v === 'string' && v !== '') return [v]
  return null
}

export function levelDescriptionFromJson(j: Json): TutorLevelDescription {
  return {
    score: toInt(pick(j, ['score'])),
    description: str(pick(j, ['description']))
  }
}

export function tutorGap(partial: Partial<TutorGap> & Pick<TutorGap, 'gapId' | 'status'>): TutorGap {
  return {
    criterionName: '',
    statusRaw: '',
    questionId: null,
    questionPrompt: null,
    questionNumber: null,
    topicId: null,
    topicLabel: null,
    topicOrder: null,
    topicMissSummary: null,
    descriptor: null,
    weakSourceRefs: [],
    levelDescriptions: [],
    turnNo: 0,
    attempts: 0,
    awaitingEvidence: false,
    lastVerdict: null,
    lastMissing: null,
    ...partial
  }
}

export function tutorGapFromJson(j: Json): TutorGap {
  const rawStatus = str(pick(j, ['status'])) ?? ''
  return {
    gapId: str(pick(j, ['gap_id', 'gapId'])) ?? '',
    criterionName: str(pick(j, ['checkpoint_label', 'checkpointLabel', 'criterion_name', 'criterionName'])) ?? '',
    status: tutorGapStatusFromString(rawStatus),
    statusRaw: rawStatus,
    questionId: str(pick(j, ['question_id', 'questionId'])),
    questionPrompt: str(pick(j, ['question_prompt', 'questionPrompt'])),
    questionNumber: toInt(pick(j, ['question_number', 'questionNumber'])),
    topicId: str(pick(j, ['topic_id', 'topicId'])),
    topicLabel: str(pick(j, ['topic_label', 'topicLabel'])),
    topicOrder: toInt(pick(j, ['topic_order', 'topicOrder'])),
    topicMissSummary: str(pick(j, ['topic_miss_summary', 'topicMissSummary'])),
    descriptor: str(pick(j, ['descriptor'])),
    weakSourceRefs: weakSourceRefsFrom(pick(j, ['weak_source_refs', 'weakSourceRefs'])),
    levelDescriptions: maps(pick(j, ['level_descriptions', 'levelDescriptions'])).map(levelDescriptionFromJson),
    turnNo: toInt(pick(j, ['turn_no', 'turnNo'])) ?? 0,
    attempts: toInt(pick(j, ['attempts'])) ?? 0,
    awaitingEvidence: pick(j, ['awaiting_evidence', 'awaitingEvidence']) === true,
    lastVerdict: str(pick(j, ['last_verdict', 'lastVerdict'])),
    lastMissing: stringList(pick(j, ['last_missing', 'lastMissing']))
  }
}

export function tutorConversationFromJson(j: Json): TutorConversation {
  return {
    status: str(pick(j, ['status'])) ?? '',
    gaps: maps(pick(j, ['gaps'])).map(tutorGapFromJson)
  }
}

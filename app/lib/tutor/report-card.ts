import { asMap, maps, nonBlank, pick, str, toInt, toNum, tryParseDate, type Json } from './dart'
import { weakSourceRefsFrom, type TutorWeakSourceRef } from './source-ref'

export const TUTOR_REPORT_CARD_KIND = 'binderlab_report_card'
export const TUTOR_NEXT_TOPICS_KIND = 'tutor_next_topics'

export interface TutorReportAssessment {
  title: string | null
  classLabel: string | null
  teacherName: string | null
  courseName: string | null
  gradedAt: Date | null
  score: number | null
  maxScore: number | null
}

export interface TutorReportLevel {
  score: number | null
  description: string | null
}

export interface TutorReportGap {
  gapId: string
  criterionName: string
  questionId: string | null
  questionPrompt: string | null
  questionNumber: number | null
  topicId: string | null
  topicLabel: string | null
  topicOrder: number | null
  topicMissSummary: string | null
  descriptor: string | null
  weakSourceRefs: TutorWeakSourceRef[]
  awardedLevel: number | null
  targetLevel: number | null
  maxLevel: number | null
  criterionFeedback: string | null
  targetLevelDescription: string | null
  levelDescriptions: TutorReportLevel[]
}

export interface TutorReportCard {
  sessionRef: string
  submissionId: string
  assessment: TutorReportAssessment
  gaps: TutorReportGap[]
}

export function emptyAssessment(): TutorReportAssessment {
  return {
    title: null,
    classLabel: null,
    teacherName: null,
    courseName: null,
    gradedAt: null,
    score: null,
    maxScore: null
  }
}

export function assessmentHasScore(a: TutorReportAssessment): boolean {
  return a.score !== null && a.maxScore !== null
}

export function reportAssessmentFromJson(
  j: Json | null,
  fallbackTeacherName?: string | null,
  fallbackCourseName?: string | null
): TutorReportAssessment {
  const map = j ?? {}
  return {
    title: str(pick(map, ['title'])),
    classLabel: str(pick(map, ['class_label', 'classLabel'])),
    teacherName: nonBlank(str(pick(map, ['teacher_name', 'teacherName']))) ?? nonBlank(fallbackTeacherName),
    courseName: nonBlank(str(pick(map, ['course_name', 'courseName']))) ?? nonBlank(fallbackCourseName),
    gradedAt: tryParseDate(pick(map, ['graded_at', 'gradedAt'])),
    score: toNum(pick(map, ['score'])),
    maxScore: toNum(pick(map, ['max_score', 'maxScore']))
  }
}

export function reportLevelFromJson(j: Json): TutorReportLevel {
  return {
    score: toInt(pick(j, ['score'])),
    description: str(pick(j, ['description']))
  }
}

function baseGap(gapId: string, criterionName: string): TutorReportGap {
  return {
    gapId,
    criterionName,
    questionId: null,
    questionPrompt: null,
    questionNumber: null,
    topicId: null,
    topicLabel: null,
    topicOrder: null,
    topicMissSummary: null,
    descriptor: null,
    weakSourceRefs: [],
    awardedLevel: null,
    targetLevel: null,
    maxLevel: null,
    criterionFeedback: null,
    targetLevelDescription: null,
    levelDescriptions: []
  }
}

export function reportGapFromCheckpoint(
  cp: Json,
  topic: { topicId?: string | null, topicLabel?: string | null, topicOrder?: number | null } = {}
): TutorReportGap {
  const sources = maps(pick(cp, ['source_questions', 'sourceQuestions']))
  const firstSource = sources[0] ?? {}
  return {
    ...baseGap(
      str(pick(cp, ['gap_id', 'gapId'])) ?? '',
      str(pick(cp, ['checkpoint_label', 'checkpointLabel', 'criterion_name', 'criterionName'])) ?? ''
    ),
    questionId: str(pick(firstSource, ['question_id', 'questionId'])),
    questionPrompt: str(pick(firstSource, ['question_prompt', 'questionPrompt'])),
    topicId: topic.topicId ?? null,
    topicLabel: topic.topicLabel ?? null,
    topicOrder: topic.topicOrder ?? null,
    topicMissSummary: str(pick(cp, ['topic_miss_summary', 'topicMissSummary'])),
    descriptor: str(pick(cp, ['descriptor'])),
    weakSourceRefs: weakSourceRefsFrom(pick(cp, ['weak_source_refs', 'weakSourceRefs'])),
    criterionFeedback: str(pick(cp, ['criterion_feedback', 'criterionFeedback']))
  }
}

export function reportGapFromJson(j: Json): TutorReportGap {
  return {
    gapId: str(pick(j, ['gap_id', 'gapId'])) ?? '',
    criterionName: str(pick(j, ['criterion_name', 'criterionName'])) ?? '',
    questionId: str(pick(j, ['question_id', 'questionId'])),
    questionPrompt: str(pick(j, ['question_prompt', 'questionPrompt'])),
    questionNumber: toInt(pick(j, ['question_number', 'questionNumber'])),
    topicId: str(pick(j, ['topic_id', 'topicId'])),
    topicLabel: str(pick(j, ['topic_label', 'topicLabel'])),
    topicOrder: toInt(pick(j, ['topic_order', 'topicOrder'])),
    topicMissSummary: str(pick(j, ['topic_miss_summary', 'topicMissSummary'])),
    descriptor: str(pick(j, ['descriptor'])),
    weakSourceRefs: weakSourceRefsFrom(pick(j, ['weak_source_refs', 'weakSourceRefs'])),
    awardedLevel: toInt(pick(j, ['awarded_level', 'awardedLevel'])),
    targetLevel: toInt(pick(j, ['target_level', 'targetLevel'])),
    maxLevel: toInt(pick(j, ['max_level', 'maxLevel'])),
    criterionFeedback: str(pick(j, ['criterion_feedback', 'criterionFeedback'])),
    targetLevelDescription: str(pick(j, ['target_level_description', 'targetLevelDescription'])),
    levelDescriptions: maps(pick(j, ['level_descriptions', 'levelDescriptions'])).map(reportLevelFromJson)
  }
}

export function resolvedTargetDescription(gap: TutorReportGap): string | null {
  const explicit = gap.targetLevelDescription?.trim()
  if (explicit) return explicit
  if (gap.targetLevel === null) return null
  for (const l of gap.levelDescriptions) {
    if (l.score === gap.targetLevel) {
      const d = l.description?.trim()
      if (d) return d
    }
  }
  return null
}

function gapsFromMeta(meta: Json): TutorReportGap[] {
  const flat = maps(pick(meta, ['gaps'])).map(reportGapFromJson)
  if (flat.length > 0) return flat

  const out: TutorReportGap[] = []
  for (const topic of maps(pick(meta, ['topics']))) {
    const topicId = str(pick(topic, ['topic_id', 'topicId']))
    const topicLabel = str(pick(topic, ['topic_label', 'topicLabel']))
    const topicOrder = toInt(pick(topic, ['topic_order', 'topicOrder']))
    for (const c of maps(pick(topic, ['checkpoints']))) {
      out.push(reportGapFromCheckpoint(c, { topicId, topicLabel, topicOrder }))
    }
  }
  return out
}

export function reportCardFromMetadata(meta: Json | null | undefined): TutorReportCard | null {
  if (!meta) return null
  if (str(pick(meta, ['kind'])) !== TUTOR_REPORT_CARD_KIND) return null
  return {
    sessionRef: str(pick(meta, ['session_ref', 'sessionRef'])) ?? '',
    submissionId: str(pick(meta, ['submission_id', 'submissionId'])) ?? '',
    assessment: reportAssessmentFromJson(
      asMap(pick(meta, ['assessment'])),
      str(pick(meta, ['teacher_name', 'teacherName'])),
      str(pick(meta, ['course_name', 'courseName']))
    ),
    gaps: gapsFromMeta(meta)
  }
}

export function nextTopicsFromMetadata(meta: Json | null | undefined): TutorReportCard | null {
  if (!meta) return null
  if (str(pick(meta, ['kind'])) !== TUTOR_NEXT_TOPICS_KIND) return null
  const gaps = gapsFromMeta(meta)
  if (gaps.length === 0) return null
  return { sessionRef: '', submissionId: '', assessment: emptyAssessment(), gaps }
}

import { maps, pick, str, toNum, type Json } from './dart'

export interface TutorWeakSourceRef {
  questionId: string | null
  questionPrompt: string | null
  score: number | null
  criterionFeedback: string | null
}

export function weakSourceRefFromJson(j: Json): TutorWeakSourceRef {
  return {
    questionId: str(pick(j, ['question_id', 'questionId'])),
    questionPrompt: str(pick(j, ['question_prompt', 'questionPrompt'])),
    score: toNum(pick(j, ['score'])),
    criterionFeedback: str(pick(j, ['criterion_feedback', 'criterionFeedback']))
  }
}

export function weakSourceRefsFrom(v: unknown): TutorWeakSourceRef[] {
  return Array.isArray(v) ? maps(v).map(weakSourceRefFromJson) : []
}

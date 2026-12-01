import { asMap, maps, pick, str, toInt, tryParseDate, type Json } from '../tutor/dart'
import { tutorGapFromJson, type TutorGap } from '../tutor/conversation'

export interface AdminGap {
  gap: TutorGap
  binderlabGapId: string
}

export interface AdminClassTutor {
  id: string
  externalClassId: string
  classLabel: string
  status: string
  teacherName: string | null
  courseName: string | null
}

export interface AdminConversationDetail {
  conversationId: string
  title: string | null
  botId: string
  tutorStatus: string
  sessionRef: string
  gaps: AdminGap[]
  completedAt: Date | null
  version: number
  classTutor: AdminClassTutor
  studentName: string | null
  studentEmail: string | null
  tutorUrl: string
}

export function adminConversationDetailFromJson(body: unknown): AdminConversationDetail {
  const b = asMap(body) ?? {}
  const conv = asMap(b.conversation) ?? {}
  const tutor = asMap(b.tutor) ?? {}
  const ct = asMap(b.class_tutor) ?? {}
  const student = asMap(b.student) ?? {}
  const rawGaps = Array.isArray(tutor.gaps) ? maps(tutor.gaps) : []
  return {
    conversationId: str(conv.id) ?? '',
    title: str(conv.title),
    botId: str(conv.bot_id) ?? '',
    tutorStatus: str(tutor.status) ?? '',
    sessionRef: str(tutor.session_ref) ?? '',
    gaps: rawGaps.map(raw => ({
      gap: tutorGapFromJson(raw),
      binderlabGapId: str(pick(raw, ['binderlab_gap_id', 'binderlabGapId', 'gap_id', 'gapId'])) ?? ''
    })),
    completedAt: tryParseDate(tutor.completed_at),
    version: toInt(tutor.version) ?? 0,
    classTutor: {
      id: str(ct.id) ?? '',
      externalClassId: str(ct.external_class_id) ?? '',
      classLabel: str(ct.class_label) ?? '',
      status: str(ct.status) ?? '',
      teacherName: str(ct.teacher_name),
      courseName: str(ct.course_name)
    },
    studentName: str(student.display_name),
    studentEmail: str(student.email),
    tutorUrl: str(b.tutor_url) ?? ''
  }
}

export interface TutorEventView {
  seq: number
  gapId: string
  type: string
  actor: string
  payload: Json
  occurredAt: Date | null
}

export function tutorEventsFromJson(body: unknown): TutorEventView[] {
  const events = asMap(body)?.events
  return maps(events).map(e => ({
    seq: toInt(e.seq) ?? 0,
    gapId: str(e.gap_id) ?? '',
    type: str(e.type) ?? '',
    actor: str(e.actor) ?? '',
    payload: asMap(e.payload) ?? {},
    occurredAt: tryParseDate(e.occurred_at)
  })).sort((a, b) => (a.occurredAt?.getTime() ?? 0) - (b.occurredAt?.getTime() ?? 0))
}

export function disputeReasonByGap(events: TutorEventView[]): Map<string, string> {
  const reasons = new Map<string, string>()
  for (const e of events) {
    if (e.type !== 'disputed') continue
    const reason = str(e.payload.reason)?.trim()
    if (reason) reasons.set(e.gapId, reason)
  }
  return reasons
}

export function checkpointLabelForEvent(gapId: string, gaps: AdminGap[]): string {
  const hit = gaps.find(g => g.binderlabGapId === gapId || g.gap.gapId === gapId)
  const label = hit?.gap.criterionName.trim()
  return label ? label : gapId
}

export function eventSummary(e: TutorEventView): string {
  if (e.type === 'disputed') return str(e.payload.reason)?.trim() ?? ''
  const parts: string[] = []
  const verdict = str(e.payload.verdict)
  if (verdict) parts.push(verdict)
  const missing = e.payload.missing_elements
  if (Array.isArray(missing) && missing.length > 0) parts.push(missing.map(m => String(m)).join(', '))
  if (parts.length > 0) return parts.join(' — ')
  const keys = Object.keys(e.payload)
  return keys.length === 0 ? '' : JSON.stringify(e.payload)
}

export interface LlmCallView {
  id: string
  role: string
  model: string
  inputTokens: number | null
  outputTokens: number | null
  cachedInputTokens: number | null
  reasoningTokens: number | null
  costUsd: number | null
  latencyMs: number | null
  status: string
  estimated: boolean
  error: string | null
  createdAt: Date | null
}

export function llmCallsFromJson(body: unknown): LlmCallView[] {
  return maps(asMap(body)?.calls).map(c => ({
    id: str(c.id) ?? '',
    role: str(c.role) ?? '',
    model: str(c.model) ?? '',
    inputTokens: toInt(c.input_tokens),
    outputTokens: toInt(c.output_tokens),
    cachedInputTokens: toInt(c.cached_input_tokens),
    reasoningTokens: toInt(c.reasoning_tokens),
    costUsd: typeof c.cost_usd === 'number' ? c.cost_usd : null,
    latencyMs: toInt(c.latency_ms),
    status: str(c.status) ?? '',
    estimated: c.estimated === true,
    error: str(c.error),
    createdAt: tryParseDate(c.created_at)
  }))
}

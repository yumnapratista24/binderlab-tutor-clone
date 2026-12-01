import { pick, str, tryParseDate, type Json } from '../tutor/dart'
import { formatTutorClassSubtitle } from '../tutor/sessions'

export const LEGACY_GROUP_KEY_PREFIX = 'legacy:'

export function isLegacyGroupKey(groupKey: string): boolean {
  return groupKey.startsWith(LEGACY_GROUP_KEY_PREFIX)
}

function text(j: Json, keys: string[]): string {
  return str(pick(j, keys)) ?? ''
}

function textOrNull(j: Json, keys: string[]): string | null {
  const s = str(pick(j, keys))
  return s === null || s === '' ? null : s
}

function unreadOf(j: Json): number {
  const v = pick(j, ['unread'])
  if (typeof v === 'number') return Math.trunc(v)
  if (typeof v === 'boolean') return v ? 1 : 0
  const n = Number.parseInt(String(v ?? ''), 10)
  return Number.isNaN(n) ? 0 : n
}

export interface ObservedClass {
  classTutorId: string
  externalClassId: string
  classLabel: string
  classStatus: string
  botId: string
  botName: string
  botUsername: string
  botAvatar: string | null
  teacherName: string | null
  courseName: string | null
  unread: number
}

export function observedClassFromJson(j: Json): ObservedClass {
  return {
    classTutorId: text(j, ['class_tutor_id', 'classTutorId']),
    externalClassId: text(j, ['external_class_id', 'externalClassId']),
    classLabel: text(j, ['class_label', 'classLabel']),
    classStatus: text(j, ['class_status', 'classStatus']),
    botId: text(j, ['bot_id', 'botId']),
    botName: text(j, ['bot_name', 'botName']),
    botUsername: text(j, ['bot_username', 'botUsername']),
    botAvatar: textOrNull(j, ['bot_avatar', 'botAvatar']),
    teacherName: textOrNull(j, ['teacher_name', 'teacherName']),
    courseName: textOrNull(j, ['course_name', 'courseName']),
    unread: unreadOf(j)
  }
}

export const isArchivedClass = (c: ObservedClass) => c.classStatus.toLowerCase() === 'archived'

export interface AssessmentRailItem {
  groupKey: string
  label: string | null
  publishedAt: Date | null
  unread: number
}

export function assessmentRailItemFromJson(j: Json): AssessmentRailItem {
  return {
    groupKey: text(j, ['group_key', 'groupKey']),
    label: textOrNull(j, ['label']),
    publishedAt: tryParseDate(pick(j, ['published_at', 'publishedAt'])),
    unread: unreadOf(j)
  }
}

export interface ObservedStudent {
  studentId: string
  conversationId: string
  studentName: string
  tutorStatus: string
  unread: number
}

export function observedStudentFromJson(j: Json): ObservedStudent {
  return {
    studentId: text(j, ['student_id', 'studentId']),
    conversationId: text(j, ['conversation_id', 'conversationId']),
    studentName: text(j, ['student_name', 'studentName']),
    tutorStatus: text(j, ['tutor_status', 'tutorStatus']),
    unread: unreadOf(j)
  }
}

export interface ObservedTutorAgent {
  botId: string
  name: string
  username: string
  avatar: string | null
  classes: ObservedClass[]
}

function firstNonEmpty(candidates: Array<string | null | undefined>): string {
  for (const c of candidates) {
    const t = (c ?? '').trim()
    if (t !== '') return t
  }
  return ''
}

export const isArchivedAgent = (a: ObservedTutorAgent) => a.classes.every(isArchivedClass)

export function observedAgentSubtitle(a: ObservedTutorAgent): string {
  const labels: string[] = []
  for (const c of a.classes) {
    const label = firstNonEmpty([c.courseName, c.classLabel])
    if (label !== '' && !labels.includes(label)) labels.push(label)
  }
  return formatTutorClassSubtitle(labels) ?? ''
}

export function synthesizeObservedTutorAgents(classes: Iterable<ObservedClass>): ObservedTutorAgent[] {
  const seen = new Set<string>()
  const grouped = new Map<string, ObservedClass[]>()
  for (const c of classes) {
    const id = c.classTutorId.trim()
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    const bot = c.botId.trim()
    const key = bot === '' ? `class:${c.classTutorId}` : bot
    const list = grouped.get(key)
    if (list) list.push(c)
    else grouped.set(key, [c])
  }
  const active: ObservedTutorAgent[] = []
  const archived: ObservedTutorAgent[] = []
  for (const [key, members] of grouped) {
    const first = members[0]!
    const agent: ObservedTutorAgent = {
      botId: key,
      name: firstNonEmpty([...members.map(c => c.botName), first.classLabel, first.courseName]),
      username: firstNonEmpty(members.map(c => c.botUsername)),
      avatar: firstNonEmpty(members.map(c => c.botAvatar)) || null,
      classes: members
    }
    ;(isArchivedAgent(agent) ? archived : active).push(agent)
  }
  return [...active, ...archived]
}

export interface ObserverRailEntry {
  observedClass: ObservedClass
  item: AssessmentRailItem
  classHint: string | null
}

export const railEntryKey = (e: ObserverRailEntry) => `${e.observedClass.classTutorId}/${e.item.groupKey}`

function compareDatesDesc(a: Date | null, b: Date | null): number {
  if (a && b) return b.getTime() - a.getTime()
  if (a) return -1
  if (b) return 1
  return 0
}

function sortNewestFirst<T>(items: T[], publishedAt: (t: T) => Date | null): T[] {
  return items
    .map((value, index) => ({ value, index }))
    .sort((a, b) => compareDatesDesc(publishedAt(a.value), publishedAt(b.value)) || a.index - b.index)
    .map(e => e.value)
}

export function mergeObserverRails(perClass: Array<{ observedClass: ObservedClass, items: AssessmentRailItem[] }>): ObserverRailEntry[] {
  const flat = perClass.flatMap(({ observedClass, items }) =>
    items.map(item => ({ observedClass, item, classHint: null }) satisfies ObserverRailEntry)
  )
  return sortNewestFirst(flat, e => e.item.publishedAt)
}

function primaryHint(c: ObservedClass): string | null {
  return firstNonEmpty([c.courseName, c.classLabel]) || null
}

function detailedHint(c: ObservedClass): string | null {
  const course = (c.courseName ?? '').trim()
  const label = c.classLabel.trim()
  if (course !== '' && label !== '') return `${course} — ${label}`
  return primaryHint(c)
}

export function withObserverClassHints(
  entries: ObserverRailEntry[],
  labelOf: (item: AssessmentRailItem) => string
): ObserverRailEntry[] {
  const keys = entries.map(e => labelOf(e.item).trim().toLowerCase())
  const classesByLabel = new Map<string, Set<string>>()
  entries.forEach((e, i) => {
    const set = classesByLabel.get(keys[i]!) ?? new Set<string>()
    set.add(e.observedClass.classTutorId)
    classesByLabel.set(keys[i]!, set)
  })
  const hintsByLabel = new Map<string, Map<string, Set<string>>>()
  entries.forEach((e, i) => {
    if (classesByLabel.get(keys[i]!)!.size < 2) return
    const hint = primaryHint(e.observedClass)
    if (hint === null) return
    const byHint = hintsByLabel.get(keys[i]!) ?? new Map<string, Set<string>>()
    const set = byHint.get(hint.toLowerCase()) ?? new Set<string>()
    set.add(e.observedClass.classTutorId)
    byHint.set(hint.toLowerCase(), set)
    hintsByLabel.set(keys[i]!, byHint)
  })
  return entries.map((e, i) => {
    if (classesByLabel.get(keys[i]!)!.size < 2) return { ...e, classHint: null }
    const hint = primaryHint(e.observedClass)
    if (hint === null) return { ...e, classHint: null }
    const shared = hintsByLabel.get(keys[i]!)!.get(hint.toLowerCase())!.size > 1
    return { ...e, classHint: shared ? detailedHint(e.observedClass) : hint }
  })
}

export function observerRailEntryLabel(e: ObserverRailEntry, labelOf: (item: AssessmentRailItem) => string): string {
  const label = labelOf(e.item)
  return e.classHint === null ? label : `${label} · ${e.classHint}`
}

export type ObservedStudentStatus = 'notStarted' | 'inProgress' | 'completed' | 'abandoned' | 'unknown'

export function observedStudentStatusFrom(raw: string): ObservedStudentStatus {
  switch (raw.trim().toLowerCase()) {
    case 'not_started':
    case 'pending':
      return 'notStarted'
    case 'active':
    case 'in_progress':
    case 'completing':
      return 'inProgress'
    case 'completed':
    case 'done':
    case 'closed':
      return 'completed'
    case 'abandoned':
      return 'abandoned'
    default:
      return 'unknown'
  }
}

export type ObservedStudentSort = 'serverOrder' | 'nameAz' | 'unreadFirst' | 'status'

export const OBSERVED_STUDENT_SORTS: readonly ObservedStudentSort[] = ['serverOrder', 'nameAz', 'unreadFirst', 'status']

const statusRank: Record<ObservedStudentStatus, number> = {
  inProgress: 0,
  notStarted: 1,
  completed: 2,
  abandoned: 3,
  unknown: 4
}

function compareName(a: ObservedStudent, b: ObservedStudent): number {
  const an = a.studentName.trim().toLowerCase()
  const bn = b.studentName.trim().toLowerCase()
  if (an === '' && bn === '') return 0
  if (an === '') return 1
  if (bn === '') return -1
  return an < bn ? -1 : an > bn ? 1 : 0
}

export function sortObservedStudents(list: ObservedStudent[], sort: ObservedStudentSort): ObservedStudent[] {
  if (sort === 'serverOrder') return [...list]
  return list
    .map((value, index) => ({ value, index }))
    .sort((a, b) => {
      let c = 0
      if (sort === 'nameAz') c = compareName(a.value, b.value)
      else if (sort === 'unreadFirst') c = b.value.unread - a.value.unread
      else c = statusRank[observedStudentStatusFrom(a.value.tutorStatus)] - statusRank[observedStudentStatusFrom(b.value.tutorStatus)]
      return c || a.index - b.index
    })
    .map(e => e.value)
}

export const studentStatusLabelKey: Record<ObservedStudentStatus, string | null> = {
  notStarted: 'admin.observer.statusNotStarted',
  inProgress: 'admin.observer.statusInProgress',
  completed: 'admin.observer.statusCompleted',
  abandoned: 'admin.observer.statusAbandoned',
  unknown: null
}

export const studentSortLabelKey: Record<ObservedStudentSort, string> = {
  serverOrder: 'admin.observer.sortServerOrder',
  nameAz: 'admin.observer.sortName',
  unreadFirst: 'admin.observer.sortUnread',
  status: 'admin.observer.sortStatus'
}

export function assessmentRailLabelKey(item: AssessmentRailItem): string | null {
  if (item.label && item.label.trim() !== '') return null
  return isLegacyGroupKey(item.groupKey) ? 'admin.observer.legacyAssessment' : 'admin.observer.assessmentUntitled'
}

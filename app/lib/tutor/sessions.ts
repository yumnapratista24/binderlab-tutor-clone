import { nonBlank, pick, str, tryParseDate, type Json } from './dart'
import type { Agent } from './agent-message'

export interface TutorClass {
  botId: string
  externalClassId: string
  classLabel: string
  botName: string
  botUsername: string
  botAvatar: string | null
}

export function tutorClassFromJson(j: Json): TutorClass {
  return {
    botId: str(pick(j, ['bot_id', 'botId'])) ?? '',
    externalClassId: str(pick(j, ['external_class_id', 'externalClassId'])) ?? '',
    classLabel: str(pick(j, ['class_label', 'classLabel'])) ?? '',
    botName: str(pick(j, ['bot_name', 'botName'])) ?? '',
    botUsername: str(pick(j, ['bot_username', 'botUsername'])) ?? '',
    botAvatar: str(pick(j, ['bot_avatar', 'botAvatar']))
  }
}

export function tutorClass(partial: Partial<TutorClass> & Pick<TutorClass, 'botId' | 'externalClassId' | 'classLabel'>): TutorClass {
  return { botName: '', botUsername: '', botAvatar: null, ...partial }
}

export function synthesizeTutorAgents(classes: Iterable<TutorClass>): Agent[] {
  const byBot = new Map<string, Agent>()
  for (const c of classes) {
    const botId = c.botId.trim()
    if (botId === '' || byBot.has(botId)) continue
    const name = c.botName.trim() !== '' ? c.botName.trim() : c.classLabel.trim() !== '' ? c.classLabel.trim() : 'AI Tutor'
    const username = c.botUsername.trim()
    const avatar = c.botAvatar?.trim()
    byBot.set(botId, {
      id: botId,
      name,
      username: username === '' ? null : username,
      avatar: avatar === undefined || avatar === '' ? null : avatar,
      isTutor: true
    })
  }
  return [...byBot.values()]
}

export function mergeTutorAgents(owned: Agent[], classes: Iterable<TutorClass>): Agent[] {
  const ids = new Set(owned.map(a => a.id))
  const extra = synthesizeTutorAgents(classes).filter(a => !ids.has(a.id))
  if (extra.length === 0) return owned
  return [...owned, ...extra]
}

export function tutorClassLabelsByBot(classes: Iterable<TutorClass>): Map<string, string[]> {
  const byBot = new Map<string, string[]>()
  for (const c of classes) {
    const botId = c.botId.trim()
    if (botId === '') continue
    const label = c.classLabel.trim()
    let labels = byBot.get(botId)
    if (!labels) {
      labels = []
      byBot.set(botId, labels)
    }
    if (label !== '' && !labels.includes(label)) labels.push(label)
  }
  return byBot
}

export function formatTutorClassSubtitle(labels: string[], maxShown = 3): string | null {
  const shown = labels.filter(l => l.trim() !== '')
  if (shown.length === 0) return null
  if (shown.length <= maxShown) return shown.join(', ')
  return `${shown.slice(0, maxShown).join(', ')}…`
}

export function tutorSubtitleFor(botId: string, classes: Iterable<TutorClass>, maxShown = 3): string | null {
  const labels = tutorClassLabelsByBot(classes).get(botId.trim()) ?? []
  return formatTutorClassSubtitle(labels, maxShown)
}

export interface AgentConversation {
  id: string
  title: string | null
  lastMessageAt: Date | null
  unreadCount: number
  purpose: 'CHAT' | 'SETUP'
  classId: string | null
  classLabel: string | null
  isTutor: boolean
  botId: string | null
  tutorAssessmentId: string | null
  tutorAssessmentLabel: string | null
}

export function agentConversation(partial: Partial<AgentConversation> & Pick<AgentConversation, 'id'>): AgentConversation {
  return {
    title: null,
    lastMessageAt: null,
    unreadCount: 0,
    purpose: 'CHAT',
    classId: null,
    classLabel: null,
    isTutor: false,
    botId: null,
    tutorAssessmentId: null,
    tutorAssessmentLabel: null,
    ...partial
  }
}

export function agentConversationFromJson(j: Json): AgentConversation {
  const unread = pick(j, ['unreadCount', 'unread_count'])
  return {
    id: str(pick(j, ['id'])) ?? '',
    title: str(pick(j, ['title'])),
    lastMessageAt: tryParseDate(pick(j, ['lastMessageAt', 'last_message_at'])),
    unreadCount: typeof unread === 'number' ? Math.trunc(unread) : 0,
    purpose: (str(pick(j, ['purpose'])) ?? '').toUpperCase() === 'SETUP' ? 'SETUP' : 'CHAT',
    classId: str(pick(j, ['class_id', 'classId'])),
    classLabel: str(pick(j, ['class_label', 'classLabel'])),
    isTutor: pick(j, ['is_tutor', 'isTutor']) === true,
    botId: str(pick(j, ['bot_id', 'botId'])),
    tutorAssessmentId: str(pick(j, ['tutor_assessment_id', 'tutorAssessmentId'])),
    tutorAssessmentLabel: str(pick(j, ['tutor_assessment_label', 'tutorAssessmentLabel']))
  }
}

export interface AgentConversationGroup {
  classId: string | null
  classLabel: string | null
  conversations: AgentConversation[]
}

type Indexed = { index: number, conversation: AgentConversation }

function compareByLastMessageDesc(a: Indexed, b: Indexed): number {
  const ta = a.conversation.lastMessageAt
  const tb = b.conversation.lastMessageAt
  if (ta === null && tb !== null) return 1
  if (ta !== null && tb === null) return -1
  if (ta !== null && tb !== null) {
    const c = tb.getTime() - ta.getTime()
    if (c !== 0) return c
  }
  return a.index - b.index
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function groupAgentConversationsByClass(conversations: Iterable<AgentConversation>): AgentConversationGroup[] {
  const byClass = new Map<string, Indexed[]>()
  const other: Indexed[] = []
  let index = 0
  for (const conversation of conversations) {
    const entry = { index: index++, conversation }
    const classId = nonBlank(conversation.classId)
    if (classId === null) {
      other.push(entry)
    } else {
      const list = byClass.get(classId)
      if (list) list.push(entry)
      else byClass.set(classId, [entry])
    }
  }

  const firstLabel = (rows: Indexed[]): string | null => {
    for (const row of rows) {
      const label = nonBlank(row.conversation.classLabel)
      if (label !== null) return label
    }
    return null
  }

  const groups: AgentConversationGroup[] = []
  for (const [classId, rows] of byClass) {
    const sorted = [...rows].sort(compareByLastMessageDesc)
    groups.push({ classId, classLabel: firstLabel(rows), conversations: sorted.map(r => r.conversation) })
  }

  groups.sort((a, b) => {
    const la = nonBlank(a.classLabel)
    const lb = nonBlank(b.classLabel)
    if (la === null && lb !== null) return 1
    if (la !== null && lb === null) return -1
    if (la !== null && lb !== null) {
      const c = compareStrings(la.toLowerCase(), lb.toLowerCase())
      if (c !== 0) return c
    }
    return compareStrings(a.classId!, b.classId!)
  })

  if (other.length > 0) {
    const sorted = [...other].sort(compareByLastMessageDesc)
    groups.push({ classId: null, classLabel: null, conversations: sorted.map(r => r.conversation) })
  }
  return groups
}

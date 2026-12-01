import { asMap, maps, pick, str, tryParseDate, type Json } from './dart'
import { nextTopicsFromMetadata, reportCardFromMetadata, type TutorReportCard } from './report-card'

export interface Citation {
  url: string
  title: string | null
}

export function citationDomain(c: Citation): string {
  try {
    return new URL(c.url).host.replace('www.', '')
  } catch {
    return c.url
  }
}

export function citationFromJson(j: Json): Citation {
  return { url: str(j.url) ?? '', title: str(j.title) }
}

export type AgentMessageRole = 'USER' | 'ASSISTANT' | 'SYSTEM' | 'TOOL_CALL' | 'TOOL_RESULT' | (string & {})
export type AgentMessageStatus = 'COMPLETE' | 'PENDING' | 'FAILED' | (string & {})

export interface AgentMessage {
  id: string
  conversationId: string
  role: AgentMessageRole
  content: string
  status: AgentMessageStatus
  createdAt: Date
  reasoning: string | null
  citations: Citation[]
  attachments: Json[]
  reportCard: TutorReportCard | null
  nextTopics: TutorReportCard | null
}

export interface Agent {
  id: string
  name: string
  username: string | null
  avatar: string | null
  isTutor: boolean
}

export function agentMessage(
  partial: Partial<AgentMessage> & Pick<AgentMessage, 'id' | 'role' | 'createdAt'>
): AgentMessage {
  return {
    conversationId: '',
    content: '',
    status: 'COMPLETE',
    reasoning: null,
    citations: [],
    attachments: [],
    reportCard: null,
    nextTopics: null,
    ...partial
  }
}

export const isUser = (m: AgentMessage) => m.role === 'USER'
export const isAssistant = (m: AgentMessage) => m.role === 'ASSISTANT'
export const isSystem = (m: AgentMessage) => m.role === 'SYSTEM'
export const isPending = (m: AgentMessage) => m.status === 'PENDING'
export const isFailed = (m: AgentMessage) => m.status === 'FAILED'

export function topicChoices(m: AgentMessage): TutorReportCard | null {
  return m.reportCard ?? m.nextTopics
}

export function copyMessage(
  m: AgentMessage,
  patch: Partial<Pick<AgentMessage, 'id' | 'content' | 'status' | 'reasoning' | 'citations' | 'attachments'>>
): AgentMessage {
  return {
    ...m,
    id: patch.id ?? m.id,
    content: patch.content ?? m.content,
    status: patch.status ?? m.status,
    reasoning: patch.reasoning ?? m.reasoning,
    citations: patch.citations ?? m.citations,
    attachments: patch.attachments ?? m.attachments
  }
}

export function agentMessageFromJson(j: Json): AgentMessage {
  const meta = asMap(pick(j, ['metadata']))
  const citations = meta && Array.isArray(meta.citations) ? maps(meta.citations).map(citationFromJson) : []
  const rawAttachments = pick(j, ['attachments'])
  return {
    id: str(pick(j, ['id'])) ?? '',
    conversationId: str(pick(j, ['conversationId', 'conversation_id'])) ?? '',
    role: str(pick(j, ['role'])) ?? 'ASSISTANT',
    content: str(pick(j, ['content'])) ?? '',
    status: str(pick(j, ['status'])) ?? 'COMPLETE',
    createdAt: tryParseDate(pick(j, ['createdAt', 'created_at'])) ?? new Date(0),
    reasoning: meta ? str(meta.reasoning) : null,
    citations,
    attachments: Array.isArray(rawAttachments) ? maps(rawAttachments) : [],
    reportCard: reportCardFromMetadata(meta),
    nextTopics: nextTopicsFromMetadata(meta)
  }
}

export function agentMessagesFromJson(data: unknown): AgentMessage[] {
  return Array.isArray(data) ? maps(data).map(agentMessageFromJson) : []
}

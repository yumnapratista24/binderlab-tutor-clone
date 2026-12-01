import { isPending, type AgentMessage } from './agent-message'
import type { TutorReportCard } from './report-card'

export function firstSettledMessageId(messages: Iterable<AgentMessage> | null | undefined): string | null {
  if (!messages) return null
  for (const m of messages) {
    if (!m.id.startsWith('temp-') && !isPending(m)) return m.id
  }
  return null
}

export function mergeOlderAgentMessages(current: AgentMessage[], older: AgentMessage[]): AgentMessage[] {
  const seen = new Set(current.map(m => m.id))
  const merged = [...current]
  for (const m of older) {
    if (!seen.has(m.id)) {
      seen.add(m.id)
      merged.push(m)
    }
  }
  return merged.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
}

export function openingReportCard(messages: Iterable<AgentMessage> | null | undefined): TutorReportCard | null {
  if (!messages) return null
  for (const m of messages) {
    if (m.reportCard) return m.reportCard
  }
  return null
}

export async function scanOlderForReportCard(
  fetchOlder: (before: string) => Promise<AgentMessage[]>,
  before: string,
  pageSize: number,
  maxPages: number
): Promise<TutorReportCard | null> {
  let cursor: string | null = before
  for (let i = 0; i < maxPages && cursor !== null; i++) {
    const page = await fetchOlder(cursor)
    const card = openingReportCard(page)
    if (card) return card
    if (page.length < pageSize) return null
    cursor = firstSettledMessageId(page)
  }
  return null
}

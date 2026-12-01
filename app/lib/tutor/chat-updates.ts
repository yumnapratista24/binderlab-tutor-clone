import { copyMessage, isAssistant, isFailed, isPending, type AgentMessage } from './agent-message'

const time = (m: AgentMessage) => m.createdAt.getTime()

export function upsertAgentMessage(current: AgentMessage[], incoming: AgentMessage): AgentMessage[] {
  const idx = current.findIndex(m => m.id === incoming.id)
  if (idx >= 0) {
    const out = [...current]
    out[idx] = incoming
    return out
  }
  let insertAt = current.length
  while (insertAt > 0 && time(current[insertAt - 1]!) > time(incoming)) insertAt--
  const out = [...current]
  out.splice(insertAt, 0, incoming)
  return out
}

export function mergeServerHistory(current: AgentMessage[], server: AgentMessage[]): AgentMessage[] {
  if (server.length === 0) return current
  const serverIds = new Set(server.map(m => m.id))
  const windowStart = time(server[0]!)
  const older = current.filter(m => !m.id.startsWith('temp-') && !serverIds.has(m.id) && !(time(m) > windowStart))
  return [...older, ...server]
}

export function serverPageLooksStale(local: AgentMessage[], server: AgentMessage[]): boolean {
  if (server.length === 0) return true
  const chat = (m: AgentMessage) => m.role === 'USER' || m.role === 'ASSISTANT'
  const serverIds = new Set(server.map(m => m.id))
  const windowStart = time(server[0]!)
  const localInWindow = local.filter(
    m => chat(m) && (m.id.startsWith('temp-') || serverIds.has(m.id) || time(m) > windowStart)
  ).length
  return server.filter(chat).length < localInWindow
}

export function withStreamingTurn(
  current: AgentMessage[],
  previous: AgentMessage[],
  next: AgentMessage[]
): AgentMessage[] {
  const previousIds = new Set(previous.map(m => m.id))
  const out: AgentMessage[] = []
  let placed = false
  for (const m of current) {
    if (!previousIds.has(m.id)) {
      out.push(m)
    } else if (!placed) {
      out.push(...next)
      placed = true
    }
  }
  if (!placed) out.push(...next)
  return out
}

export function adoptUserMessageId(current: AgentMessage[], id: string): AgentMessage[] {
  for (let i = current.length - 1; i >= 0; i--) {
    const m = current[i]!
    if (m.role !== 'USER') continue
    if (!m.id.startsWith('temp-')) return current
    const out = [...current]
    out[i] = copyMessage(m, { id })
    return out
  }
  return current
}

export function hasPendingAssistant(messages: readonly AgentMessage[]): boolean {
  return messages.some(m => isAssistant(m) && isPending(m))
}

export interface RetryableTurn {
  assistantId: string
  content: string
}

export function retryableTurn(messages: readonly AgentMessage[]): RetryableTurn | null {
  const last = messages[messages.length - 1]
  const prev = messages[messages.length - 2]
  if (!last || !isAssistant(last) || !isFailed(last)) return null
  if (!prev || prev.role !== 'USER' || prev.content.trim() === '') return null
  return { assistantId: last.id, content: prev.content.trim() }
}

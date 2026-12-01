import { isMap, str, type Json, type Translate } from './dart'
import { agentMessage, copyMessage, type AgentMessage, type Citation } from './agent-message'
import { HttpStatusError, streamErrorMessage } from './send-error'

export interface ChatTurn {
  user: AgentMessage
  assistant: AgentMessage
  buf: string
  reasoning: string
  citations: Citation[]
}

export function startChatTurn(conversationId: string, content: string, now: Date, tag: string): ChatTurn {
  return {
    user: agentMessage({
      id: `temp-user-${tag}`,
      conversationId,
      role: 'USER',
      content,
      status: 'COMPLETE',
      createdAt: now
    }),
    assistant: agentMessage({
      id: `temp-asst-${tag}`,
      conversationId,
      role: 'ASSISTANT',
      content: '',
      status: 'PENDING',
      createdAt: new Date(now.getTime() + 1)
    }),
    buf: '',
    reasoning: '',
    citations: []
  }
}

export interface ChunkResult {
  turn: ChatTurn
  changed: boolean
}

export function applyStreamChunk(turn: ChatTurn, chunk: Json, t: Translate): ChunkResult {
  switch (chunk.type) {
    case 'meta': {
      const uid = str(chunk.user_message_id)
      const aid = str(chunk.assistant_message_id)
      if (uid === null && aid === null) return { turn, changed: false }
      return {
        turn: {
          ...turn,
          user: uid === null ? turn.user : copyMessage(turn.user, { id: uid }),
          assistant: aid === null ? turn.assistant : copyMessage(turn.assistant, { id: aid })
        },
        changed: true
      }
    }
    case 'text': {
      const buf = turn.buf + (str(chunk.text) ?? '')
      return { turn: { ...turn, buf, assistant: copyMessage(turn.assistant, { content: buf }) }, changed: true }
    }
    case 'reasoning': {
      const reasoning = turn.reasoning + (str(chunk.text ?? chunk.reasoning) ?? '')
      return { turn: { ...turn, reasoning, assistant: copyMessage(turn.assistant, { reasoning }) }, changed: true }
    }
    case 'citation': {
      const c = isMap(chunk.citation) ? chunk.citation : chunk
      const url = str(c.url) ?? ''
      if (url === '' || turn.citations.some(x => x.url === url)) return { turn, changed: false }
      const citations = [...turn.citations, { url, title: str(c.title) }]
      return { turn: { ...turn, citations, assistant: copyMessage(turn.assistant, { citations }) }, changed: true }
    }
    case 'done':
      return { turn: { ...turn, assistant: copyMessage(turn.assistant, { status: 'COMPLETE' }) }, changed: true }
    case 'error':
      return {
        turn: {
          ...turn,
          assistant: copyMessage(turn.assistant, { status: 'FAILED', content: streamErrorMessage(chunk, turn.buf, t) })
        },
        changed: true
      }
    default:
      return { turn, changed: false }
  }
}

export const TURN_IN_FLIGHT_CODE = 'TURN_IN_FLIGHT'

export function isTurnInFlight(error: unknown): boolean {
  return error instanceof HttpStatusError && error.status === 409 && isMap(error.data) && error.data.code === TURN_IN_FLIGHT_CODE
}

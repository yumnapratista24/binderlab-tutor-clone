import { isError, sendStream, setResponseHeaders, setResponseStatus, type H3Event } from 'h3'
import * as yup from 'yup'
import { httpError, notFound, tooManyRequests, unprocessable } from '@/lib/http/errors'
import { rateLimitAll } from '@/lib/rate-limit'
import { requestLog } from '@/utils/handlers'
import type { ConversationAccess } from '@/utils/auth/student'
import { AgentChatRepository } from '@/repositories/agentChat.repository'
import { STUCK_PENDING_MS } from './ConversationReadService'
import { PRESTREAM_WAIT_MS, STREAM_HEARTBEAT_MS, awaitWithHeartbeat } from '@/lib/ai/streamHeartbeat'
import { ProviderError, providerErrorStatus } from '@/services/ai/types'
import { TutorTurnService, type ChatStreamDelta, type StreamingTurn } from './TutorTurnService'

export const MAX_MESSAGE_LENGTH = 4000
export const TURN_IN_FLIGHT_MS = STUCK_PENDING_MS
export const TOO_FAST_MESSAGE = 'You are sending messages too quickly. Wait a moment and try again.'

const WINDOW_MS = 30 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const sendMessageSchema = yup
  .object({
    content: yup.string().trim().max(MAX_MESSAGE_LENGTH).min(1).required()
  })
  .noUnknown(false)

const UNSUPPORTED_FIELDS = ['attachmentIds', 'agentCommand', 'confirmActionId'] as const

export interface PreparedTurn {
  cid: string
  start: () => Promise<StreamingTurn>
}

async function validateContent(body: unknown): Promise<string> {
  const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
  const unsupported = UNSUPPORTED_FIELDS.filter((key) => fields[key] !== undefined && fields[key] !== null)
  if (unsupported.length > 0) {
    throw unprocessable('Validation error', {
      fields: unsupported.map((path) => ({ path, message: `${path} is not supported` }))
    })
  }
  try {
    const parsed = await sendMessageSchema.validate(fields, { abortEarly: false })
    return parsed.content
  } catch (error) {
    if (error instanceof yup.ValidationError) {
      throw unprocessable('Validation error', {
        fields: error.inner.length
          ? error.inner.map((e) => ({ path: e.path ?? 'content', message: e.message }))
          : [{ path: error.path ?? 'content', message: error.message }]
      })
    }
    throw error
  }
}

export async function prepareTurn(access: ConversationAccess, body: unknown, now: Date = new Date()): Promise<PreparedTurn> {
  const content = await validateContent(body)
  const thread = access.thread
  if (!thread) throw notFound('conversation not found')
  const cid = access.conversation.id

  const checks = [
    { key: `turn:owner:${access.ownerId}`, limit: 6, windowMs: WINDOW_MS },
    { key: `turn:owner-day:${access.ownerId}`, limit: 500, windowMs: DAY_MS }
  ]
  if (access.via === 'token') {
    checks.push(
      { key: `turn:token:${cid}`, limit: 6, windowMs: WINDOW_MS },
      { key: `turn:token-day:${cid}`, limit: 300, windowMs: DAY_MS }
    )
  }
  const verdict = rateLimitAll(checks)
  if (!verdict.ok) throw tooManyRequests(TOO_FAST_MESSAGE, verdict.retryAfterMs)

  const inFlight = await AgentChatRepository.findPendingAssistantSince(cid, new Date(now.getTime() - TURN_IN_FLIGHT_MS))
  if (inFlight) {
    throw httpError(409, 'turn in-flight', { code: 'TURN_IN_FLIGHT', assistant_message_id: inFlight })
  }

  return {
    cid,
    start: () =>
      TutorTurnService.streamTutorTurn({ cid, botId: access.conversation.botId, content, thread })
  }
}

export function inBandError(err: unknown): Record<string, unknown> {
  if (err instanceof ProviderError) {
    return { type: 'error', kind: err.kind, message: err.message, status: providerErrorStatus(err.kind) }
  }
  if (isError(err)) {
    const data = (err.data ?? {}) as Record<string, unknown>
    const code = data.code
    return {
      type: 'error',
      kind: 'upstream',
      message: typeof data.message === 'string' ? data.message : err.statusMessage || err.message,
      status: err.statusCode,
      ...(typeof code === 'string' ? { code } : {})
    }
  }
  return { type: 'error', kind: 'upstream', message: err instanceof Error ? err.message : 'Provider error' }
}

export async function streamTurnResponse(event: H3Event, prepared: PreparedTurn, receivedAt: number) {
  const log = requestLog(event).with({ cid: prepared.cid })

  const ready = prepared.start().then(async (turn) => {
    const iterator = turn.stream[Symbol.asyncIterator]()
    const first = await iterator.next().then(
      (result) => ({ ok: true as const, result }),
      (error: unknown) => ({ ok: false as const, error })
    )
    return { turn, iterator, first }
  })
  ready.catch(() => undefined)

  const logPrestreamFailure = (err: unknown, inBand: boolean) => {
    if (isError(err)) log.warn('tutor turn refused before stream', { status: err.statusCode, message: err.message, inBand })
    else if (err instanceof ProviderError) log.warn('tutor turn failed before stream', { kind: err.kind, message: err.message, inBand })
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  const early = await Promise.race([
    ready.then(
      (value) => ({ state: 'ready' as const, value }),
      (error: unknown) => ({ state: 'refused' as const, error })
    ),
    new Promise<{ state: 'slow' }>((resolve) => {
      timer = setTimeout(() => resolve({ state: 'slow' }), Math.max(0, PRESTREAM_WAIT_MS - (Date.now() - receivedAt)))
    })
  ])
  clearTimeout(timer)
  if (early.state === 'refused') {
    logPrestreamFailure(early.error, false)
    if (early.error instanceof ProviderError) {
      setResponseStatus(event, providerErrorStatus(early.error.kind))
      return { message: early.error.message, kind: early.error.kind }
    }
    throw early.error
  }
  if (early.state === 'ready' && !early.value.first.ok) {
    const err = early.value.first.error
    if (err instanceof ProviderError) {
      logPrestreamFailure(err, false)
      setResponseStatus(event, providerErrorStatus(err.kind))
      return { message: err.message, kind: err.kind }
    }
    throw err
  }

  const encoder = new TextEncoder()
  const line = (obj: unknown) => encoder.encode(JSON.stringify(obj) + '\n')
  let delivered = false
  let clientGone = false

  async function* events(): AsyncGenerator<unknown> {
    const { turn, iterator, first } = yield* awaitWithHeartbeat(ready, STREAM_HEARTBEAT_MS)
    yield { type: 'meta', user_message_id: turn.userMessage.id, assistant_message_id: turn.assistantMessageId }
    if (!first.ok) throw first.error
    let next: IteratorResult<ChatStreamDelta> = first.result
    let lastEmit = Date.now()
    while (!next.done) {
      if (next.value.type !== 'reasoning') {
        delivered = true
        yield next.value.type === 'done' ? publicDone(next.value) : next.value
        lastEmit = Date.now()
      } else if (Date.now() - lastEmit >= STREAM_HEARTBEAT_MS) {
        yield { type: 'heartbeat' }
        lastEmit = Date.now()
      }
      next = yield* awaitWithHeartbeat(iterator.next(), STREAM_HEARTBEAT_MS)
    }
  }

  let ended: Promise<void> | null = null
  const endTurn = () => {
    ended ??= ready.then(
      async ({ iterator }) => {
        try {
          if (clientGone) {
            while (!(await iterator.next()).done) {
              continue
            }
          } else {
            await iterator.return(undefined)
          }
        } catch {
          void 0
        }
      },
      () => undefined
    )
    return ended
  }

  const res = event.node.res
  res.on('close', () => {
    if (!res.writableFinished) {
      clientGone = true
      const pending = endTurn()
      try {
        event.waitUntil(pending)
      } catch {
        void pending
      }
    }
  })

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const item of events()) {
          if (clientGone) break
          controller.enqueue(line(item))
        }
      } catch (err) {
        if (!delivered) logPrestreamFailure(err, true)
        if (!clientGone) {
          try {
            controller.enqueue(line(inBandError(err)))
          } catch {
            void 0
          }
        }
      } finally {
        await endTurn()
        try {
          controller.close()
        } catch {
          void 0
        }
      }
    }
  })

  setResponseStatus(event, 200)
  setResponseHeaders(event, {
    'Content-Type': 'application/x-ndjson',
    'Cache-Control': 'no-cache, no-transform',
    'X-Response-Type': 'stream',
    'X-Accel-Buffering': 'no'
  })
  return sendStream(event, body)
}

function publicDone(delta: Extract<ChatStreamDelta, { type: 'done' }>) {
  return {
    type: 'done',
    ...(delta.usage ? { usage: { inputTokens: delta.usage.inputTokens, outputTokens: delta.usage.outputTokens } } : {}),
    ...(delta.stopReason ? { stopReason: delta.stopReason } : {})
  }
}

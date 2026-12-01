import { defineEventHandler, setResponseHeader } from 'h3'
import { randomUUID } from 'node:crypto'
import { createLogger } from '@/lib/logger'
import { redactPath } from '@/lib/http/params'

export default defineEventHandler((event) => {
  const requestId = randomUUID()
  event.context.receivedAt = Date.now()
  event.context.requestId = requestId
  event.context.log = createLogger({ requestId, method: event.method, path: redactPath(event.path) })
  setResponseHeader(event, 'X-Request-ID', requestId)
})

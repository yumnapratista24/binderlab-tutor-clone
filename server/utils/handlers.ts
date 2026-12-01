import {
  defineEventHandler,
  setResponseHeader,
  setResponseStatus,
  type EventHandlerRequest,
  type H3Event
} from 'h3'
import { createLogger, errorFields, type Logger } from '@/lib/logger'
import { toSnakeCase } from '@/lib/http/case'
import { integrationError, renderError } from '@/lib/http/errors'

export interface ApiHandlerOptions {
  raw?: boolean
}

export function requestLog(event: H3Event): Logger {
  return (event.context.log as Logger | undefined) ?? createLogger({ method: event.method, path: event.path })
}

function sendRendered(event: H3Event, error: unknown, fallback: () => unknown): unknown {
  const rendered = renderError(error)
  if (!rendered) {
    requestLog(event).error('unhandled error', errorFields(error))
    return fallback()
  }
  if (rendered.statusCode >= 500) requestLog(event).error('http error', { status: rendered.statusCode, ...rendered.body })
  setResponseStatus(event, rendered.statusCode)
  for (const [name, value] of Object.entries(rendered.headers)) setResponseHeader(event, name, value)
  return rendered.body
}

export function defineApiHandler<T>(
  handler: (event: H3Event<EventHandlerRequest>) => T | Promise<T>,
  options: ApiHandlerOptions = {}
) {
  return defineEventHandler(async (event) => {
    try {
      const result = await handler(event)
      if (options.raw || result === undefined || result === null) return result
      return toSnakeCase(result)
    } catch (error) {
      return sendRendered(event, error, () => {
        setResponseStatus(event, 500)
        return { message: 'internal server error' }
      })
    }
  })
}

export function defineIntegrationHandler<T>(handler: (event: H3Event<EventHandlerRequest>) => T | Promise<T>) {
  return defineEventHandler(async (event) => {
    try {
      return await handler(event)
    } catch (error) {
      return sendRendered(event, error, () => {
        const rendered = renderError(integrationError(500, 'Internal server error', 'INTERNAL_ERROR'))!
        setResponseStatus(event, rendered.statusCode)
        return rendered.body
      })
    }
  })
}

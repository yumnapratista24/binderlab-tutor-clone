import { createError, isError, type H3Error } from 'h3'

export function httpError(statusCode: number, message: string, extra?: Record<string, unknown>): H3Error {
  return createError({ statusCode, statusMessage: sanitize(message), data: { message, ...extra } })
}

export function integrationError(statusCode: number, error: string, code: string): H3Error {
  return createError({ statusCode, statusMessage: sanitize(error), data: { error, code } })
}

export const badRequest = (message: string, extra?: Record<string, unknown>) => httpError(400, message, extra)
export const unauthorized = (message = 'unauthorized') => httpError(401, message)
export const notFound = (message: string, code?: string) => httpError(404, message, code ? { code } : undefined)
export const conflict = (message: string, code?: string) => httpError(409, message, code ? { code } : undefined)
export const unprocessable = (message: string, extra?: Record<string, unknown>) => httpError(422, message, extra)
export const serviceUnavailable = (message = 'service unavailable') => httpError(503, message)
export const tooManyRequests = (message: string, retryAfterMs: number) =>
  httpError(429, message, { retry_after_ms: Math.max(0, Math.ceil(retryAfterMs)) })

export interface RenderedError {
  statusCode: number
  body: Record<string, unknown>
  headers: Record<string, string>
}

export function renderError(error: unknown): RenderedError | null {
  if (!isError(error)) return null
  const statusCode = error.statusCode || 500
  const data = error.data
  const body =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : { message: error.statusMessage || error.message }
  const headers: Record<string, string> = {}
  const retryAfterMs = body.retry_after_ms
  if (statusCode === 429 && typeof retryAfterMs === 'number') {
    headers['Retry-After'] = String(Math.max(1, Math.ceil(retryAfterMs / 1000)))
  }
  return { statusCode, body, headers }
}

function sanitize(message: string): string {
  return message.replace(/[^\x20-\x7e]/g, ' ').slice(0, 200)
}

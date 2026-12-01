import { httpError } from '@/lib/http/errors'

export function adminError(
  statusCode: number,
  message: string,
  code?: string,
  extra?: Record<string, unknown>
) {
  return httpError(statusCode, message, { ...(code ? { code } : {}), ...extra })
}

export function unprocessable(
  code: string,
  message: string,
  fields?: { path: string; message: string }[]
) {
  return adminError(422, message, code, fields ? { fields } : undefined)
}

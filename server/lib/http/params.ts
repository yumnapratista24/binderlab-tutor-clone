import { getRouterParam, type H3Event } from 'h3'
import { badRequest, notFound } from '@/lib/http/errors'

export function safeDecode(raw: string, onInvalid: 'badRequest' | 'notFound' = 'notFound'): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw onInvalid === 'badRequest' ? badRequest('invalid path parameter') : notFound('not found')
  }
}

export function routeParam(event: H3Event, name: string, onInvalid: 'badRequest' | 'notFound' = 'notFound'): string {
  return safeDecode(getRouterParam(event, name) ?? '', onInvalid)
}

export function redactPath(path: string): string {
  return path.split('?')[0]!.replace(/\/t\/[^/]+/, '/t/[redacted]')
}

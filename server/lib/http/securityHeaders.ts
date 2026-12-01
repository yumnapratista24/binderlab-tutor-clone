import { randomBytes } from 'node:crypto'

export const HSTS_VALUE = 'max-age=31536000; includeSubDomains'

export function createNonce(): string {
  return randomBytes(16).toString('base64')
}

export function originOf(url: string | undefined | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null
  } catch {
    return null
  }
}

export function contentSecurityPolicy(nonce: string, connectOrigins: Array<string | null | undefined> = []): string {
  const connect = ["'self'", ...new Set(connectOrigins.filter((o): o is string => !!o))]
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    `connect-src ${connect.join(' ')}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ')
}

export function addScriptNonce(chunks: string[], nonce: string): string[] {
  return chunks.map((chunk) => chunk.replace(/<script(?![^>]*\snonce=)(?=[\s>])/gi, `<script nonce="${nonce}"`))
}

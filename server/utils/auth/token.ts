import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '@/lib/env'

const MAC_LENGTH = 22

export interface ParsedTutorToken {
  cid: string
  mac: string
}

function tokenSecret(): string {
  const secret = env().tutorTokenSecret
  if (!secret) throw new Error('NUXT_TUTOR_TOKEN_SECRET is not configured')
  return secret
}

export function tutorTokenMac(cid: string, tokenVersion: number, secret: string = tokenSecret()): string {
  return createHmac('sha256', secret).update(`${cid}:${tokenVersion}`).digest('base64url').slice(0, MAC_LENGTH)
}

export function signTutorToken(cid: string, tokenVersion: number, secret?: string): string {
  return `${cid}.${tutorTokenMac(cid, tokenVersion, secret)}`
}

export function parseTutorToken(raw: string): ParsedTutorToken | null {
  const parts = raw.split('.')
  if (parts.length !== 2) return null
  const [cid, mac] = parts as [string, string]
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(cid) || mac.length !== MAC_LENGTH || !/^[A-Za-z0-9_-]+$/.test(mac)) return null
  return { cid, mac }
}

export function verifyTutorToken(token: ParsedTutorToken, tokenVersion: number, secret?: string): boolean {
  const expected = Buffer.from(tutorTokenMac(token.cid, tokenVersion, secret))
  const provided = Buffer.from(token.mac)
  return expected.length === provided.length && timingSafeEqual(expected, provided)
}

export function tutorUrl(cid: string, tokenVersion: number): string {
  return `${env().publicBaseUrl}/t/${signTutorToken(cid, tokenVersion)}`
}

export function isLinkToken(credential: string): boolean {
  return credential.split('.').length === 2
}

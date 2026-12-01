import {
  createRemoteJWKSet,
  decodeProtectedHeader,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey
} from 'jose'
import { env } from '@/lib/env'
import { httpError, unauthorized } from '@/lib/http/errors'

export interface SupabaseClaims extends JWTPayload {
  sub: string
  email: string
  role?: string
  is_anonymous?: boolean
  user_metadata?: { name?: unknown; [key: string]: unknown }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let remoteJwks: { url: string; keys: JWTVerifyGetKey } | null = null
let jwksOverride: JWTVerifyGetKey | null = null

export function setJwksForTesting(keys: JWTVerifyGetKey | null): void {
  jwksOverride = keys
}

function jwks(supabaseUrl: string): JWTVerifyGetKey {
  if (jwksOverride) return jwksOverride
  if (!supabaseUrl) throw httpError(500, 'SUPABASE_URL is not configured', { code: 'config_error' })
  if (!remoteJwks || remoteJwks.url !== supabaseUrl) {
    remoteJwks = {
      url: supabaseUrl,
      keys: createRemoteJWKSet(new URL('/auth/v1/.well-known/jwks.json', supabaseUrl))
    }
  }
  return remoteJwks.keys
}

export async function verifySupabaseJwt(token: string): Promise<SupabaseClaims> {
  const { supabaseUrl, supabaseJwtSecret } = env()
  let alg: string
  try {
    const header = decodeProtectedHeader(token)
    if (typeof header.alg !== 'string') throw new Error('no alg')
    alg = header.alg
  } catch {
    throw unauthorized()
  }

  const options = {
    audience: 'authenticated',
    ...(supabaseUrl ? { issuer: `${supabaseUrl}/auth/v1` } : {})
  }

  let payload: JWTPayload
  if (alg === 'ES256' || alg === 'RS256') {
    const keys = jwks(supabaseUrl)
    try {
      payload = (await jwtVerify(token, keys, { ...options, algorithms: ['ES256', 'RS256'] })).payload
    } catch {
      throw unauthorized()
    }
  } else if (alg === 'HS256') {
    if (!supabaseJwtSecret) throw unauthorized()
    try {
      const secret = new TextEncoder().encode(supabaseJwtSecret)
      payload = (await jwtVerify(token, secret, { ...options, algorithms: ['HS256'] })).payload
    } catch {
      throw unauthorized()
    }
  } else {
    throw unauthorized()
  }

  if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) throw unauthorized()
  if (payload.role === 'anon') throw unauthorized()
  if (payload.is_anonymous === true) throw unauthorized()
  if (typeof payload.email !== 'string' || !payload.email.trim()) throw unauthorized()
  return payload as SupabaseClaims
}

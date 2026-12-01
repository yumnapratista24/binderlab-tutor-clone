import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose'
import { setJwksForTesting } from '@/utils/auth/supabaseJwt'
import { TEST_SUPABASE_URL } from './env'

let privateKey: CryptoKey | null = null

export async function installTestJwks(): Promise<void> {
  const pair = await generateKeyPair('ES256', { extractable: true })
  privateKey = pair.privateKey
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'ES256', use: 'sig' }
  setJwksForTesting(createLocalJWKSet({ keys: [jwk] }))
}

export async function signStudentJwt(claims: {
  sub: string
  email?: string
  name?: string
  aud?: string
  iss?: string
  isAnonymous?: boolean
  role?: string
}): Promise<string> {
  if (!privateKey) throw new Error('installTestJwks first')
  return new SignJWT({
    ...(claims.email === undefined ? {} : { email: claims.email }),
    role: claims.role ?? 'authenticated',
    ...(claims.isAnonymous ? { is_anonymous: true } : {}),
    user_metadata: claims.name ? { name: claims.name } : {}
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'test-key' })
    .setSubject(claims.sub)
    .setAudience(claims.aud ?? 'authenticated')
    .setIssuer(claims.iss ?? `${TEST_SUPABASE_URL}/auth/v1`)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey)
}

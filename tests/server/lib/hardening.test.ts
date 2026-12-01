import { APIConnectionTimeoutError } from 'openai'
import { afterEach, describe, expect, it } from 'vitest'
import { assertBootEnv, env } from '@/lib/env'
import { redactPath, safeDecode } from '@/lib/http/params'
import { providerErrorFromHttp } from '@/services/ai/types'

describe('safeDecode', () => {
  it('decodes valid params and maps bad escapes to 404 or 400', () => {
    expect(safeDecode('a%20b')).toBe('a b')
    expect(() => safeDecode('%E0')).toThrowError(expect.objectContaining({ statusCode: 404 }))
    expect(() => safeDecode('%E0', 'badRequest')).toThrowError(expect.objectContaining({ statusCode: 400 }))
  })
})

describe('redactPath', () => {
  it('drops the capability token and the query string', () => {
    expect(redactPath('/api/t/abc.def?x=1')).toBe('/api/t/[redacted]')
    expect(redactPath('/t/abc.def')).toBe('/t/[redacted]')
    expect(redactPath('/api/admin/students?q=a@b.c')).toBe('/api/admin/students')
  })
})

describe('providerErrorFromHttp', () => {
  it('classifies an SDK timeout as timeout/504', () => {
    expect(providerErrorFromHttp(new APIConnectionTimeoutError()).kind).toBe('timeout')
  })

  it('reads a numeric code from a mid-stream error when there is no status', () => {
    expect(providerErrorFromHttp({ code: 429, message: 'slow' }).kind).toBe('rate_limit')
    expect(providerErrorFromHttp({ code: '402', message: 'x' }).status).toBe(402)
    expect(providerErrorFromHttp({ code: 'weird', message: 'x' }).kind).toBe('upstream')
  })

  it('maps a 403 moderation refusal to bad_request, other 403 to auth', () => {
    expect(providerErrorFromHttp({ status: 403, message: 'Input flagged by moderation' }).kind).toBe('bad_request')
    expect(providerErrorFromHttp({ status: 403, message: 'forbidden' }).kind).toBe('auth')
  })
})

describe('assertBootEnv in production', () => {
  const good = () => ({
    ...env(),
    nodeEnv: 'production',
    tutorBotId: 'b',
    publicBaseUrl: 'https://tutor.example',
    tutorTokenSecret: 'x'.repeat(40),
    binderlabPlatformSecret: 'p',
    openrouterApiKey: 'k',
    supabaseUrl: 'https://p.supabase.co',
    adminUsername: 'admin',
    adminPasswordHash: Buffer.from('$2a$12$' + 'a'.repeat(53)).toString('base64'),
    messageEncryptionKeyVersion: 1
  })

  afterEach(() => {
    delete process.env.NUXT_MESSAGE_ENCRYPTION_KEY_V1
  })

  it('passes with everything configured', () => {
    process.env.NUXT_MESSAGE_ENCRYPTION_KEY_V1 = 'a'.repeat(64)
    expect(assertBootEnv(good())).toEqual([])
  })

  it('reports each missing or malformed secret', () => {
    process.env.NUXT_MESSAGE_ENCRYPTION_KEY_V1 = 'short'
    const problems = assertBootEnv({
      ...good(),
      publicBaseUrl: '',
      tutorTokenSecret: 'short',
      binderlabPlatformSecret: '',
      openrouterApiKey: '',
      supabaseUrl: '',
      adminUsername: '',
      adminPasswordHash: Buffer.from('$argon2id$v=19$m=65536').toString('base64')
    }).join('\n')
    for (const needle of ['NUXT_PUBLIC_BASE_URL', 'NUXT_TUTOR_TOKEN_SECRET', 'NUXT_MESSAGE_ENCRYPTION_KEY_V1', 'NUXT_BINDERLAB_PLATFORM_SECRET', 'NUXT_OPENROUTER_API_KEY', 'NUXT_SUPABASE_URL', 'NUXT_ADMIN_USERNAME', 'NUXT_ADMIN_PASSWORD_HASH']) {
      expect(problems).toContain(needle)
    }
  })

  it('does not enforce the secrets outside production', () => {
    expect(assertBootEnv({ ...env(), nodeEnv: 'development', tutorBotId: 'b' })).toEqual([])
  })
})

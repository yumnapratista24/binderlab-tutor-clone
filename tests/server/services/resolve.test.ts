import { afterEach, describe, expect, it } from 'vitest'
import { resolveModels } from '@/services/ai/resolveProvider'
import { assertBootEnv, env } from '@/lib/env'
import { parseTutorToken, signTutorToken, verifyTutorToken, isLinkToken } from '@/utils/auth/token'

const profile = (patch: Record<string, unknown> = {}) => ({
  id: 'p1',
  replyModel: 'anthropic/claude-sonnet-4.5',
  replyReasoningEffort: 'medium',
  judgeModel: null,
  verifyModel: null,
  ...patch
})

describe('resolveModels', () => {
  it('derives judge from the reply vendor and verify from judge', () => {
    expect(resolveModels(profile())).toEqual({
      profileId: 'p1',
      reply: { model: 'anthropic/claude-sonnet-4.5', reasoningEffort: 'medium' },
      judgeModel: 'anthropic/claude-haiku-4.5',
      verifyModel: 'anthropic/claude-haiku-4.5'
    })
  })

  it('honours explicit judge/verify models', () => {
    const r = resolveModels(profile({ judgeModel: 'openai/gpt-4o-mini', verifyModel: 'deepseek/deepseek-v4-flash' }))
    expect([r.judgeModel, r.verifyModel]).toEqual(['openai/gpt-4o-mini', 'deepseek/deepseek-v4-flash'])
  })
})

describe('env', () => {
  afterEach(() => {
    delete process.env.NUXT_OPENROUTER_ALLOW_PRIVATE_BASE_URL
  })

  it('refuses the private-base-url flag outside NODE_ENV=test', () => {
    process.env.NUXT_OPENROUTER_ALLOW_PRIVATE_BASE_URL = 'true'
    expect(assertBootEnv({ ...env(), tutorBotId: 'b', nodeEnv: 'production' })).toContain(
      'NUXT_OPENROUTER_ALLOW_PRIVATE_BASE_URL is only allowed when NODE_ENV=test'
    )
    expect(assertBootEnv({ ...env(), tutorBotId: 'b', nodeEnv: 'test' })).toEqual([])
  })

  it('defaults the timezone to Asia/Jakarta and allows an explicit empty value', () => {
    const saved = process.env.NUXT_TUTOR_TIMEZONE
    delete process.env.NUXT_TUTOR_TIMEZONE
    expect(env().tutorTimezone).toBe('Asia/Jakarta')
    process.env.NUXT_TUTOR_TIMEZONE = ''
    expect(env().tutorTimezone).toBeNull()
    if (saved === undefined) delete process.env.NUXT_TUTOR_TIMEZONE
    else process.env.NUXT_TUTOR_TIMEZONE = saved
  })
})

describe('tutor link token', () => {
  const secret = 'x'.repeat(32)
  it('is <cid>.<22-char mac>, versioned, and distinguishable from a JWT', () => {
    const token = signTutorToken('ckabc123', 0, secret)
    expect(token).toMatch(/^ckabc123\.[A-Za-z0-9_-]{22}$/)
    const parsed = parseTutorToken(token)!
    expect(verifyTutorToken(parsed, 0, secret)).toBe(true)
    expect(verifyTutorToken(parsed, 1, secret)).toBe(false)
    expect(verifyTutorToken(parsed, 0, 'y'.repeat(32))).toBe(false)
    expect(isLinkToken(token)).toBe(true)
    expect(isLinkToken('a.b.c')).toBe(false)
    expect(parseTutorToken('a.b')).toBeNull()
  })
})

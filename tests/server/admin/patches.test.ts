import { describe, expect, it } from 'vitest'
import { parseAgentPatch } from '@/lib/admin/agentPatch'
import { parseStatsRange, parseStudentPatch } from '@/lib/admin/studentPatch'

function fail(fn: () => unknown) {
  try {
    fn()
  } catch (e) {
    return e as { statusCode: number; data: { code: string; fields?: { path: string }[] } }
  }
  throw new Error('expected failure')
}

describe('agent patch', () => {
  it('maps snake_case input to repository fields', () => {
    expect(
      parseAgentPatch({ name: ' Bot ', username: 'binder-tutor', system_prompt: 'p', is_active: false, avatar: null })
    ).toEqual({ name: 'Bot', username: 'binder-tutor', systemPrompt: 'p', isActive: false, avatar: null })
  })

  it('ignores absent fields', () => {
    expect(parseAgentPatch({})).toEqual({})
  })

  it('422 on a system_prompt over 20000 characters', () => {
    const err = fail(() => parseAgentPatch({ system_prompt: 'x'.repeat(20001) }))
    expect(err.statusCode).toBe(422)
    expect(err.data.fields?.[0]?.path).toBe('system_prompt')
  })

  it('422 on bad username, avatar scheme, and boolean type', () => {
    const err = fail(() => parseAgentPatch({ username: 'Has Space', avatar: 'javascript:alert(1)', is_active: 'yes' }))
    expect(err.data.fields?.map((f) => f.path).sort()).toEqual(['avatar', 'is_active', 'username'])
  })
})

describe('student patch', () => {
  it('normalizes email and supports unlink', () => {
    expect(parseStudentPatch({ email: ' A@B.com ', display_name: ' Sari ', auth_user_id: null })).toEqual({
      email: 'a@b.com',
      displayName: 'Sari',
      unlinkAuth: true
    })
  })

  it('rejects linking an arbitrary auth_user_id', () => {
    expect(fail(() => parseStudentPatch({ auth_user_id: 'abc' })).statusCode).toBe(422)
  })

  it('rejects invalid email', () => {
    expect(fail(() => parseStudentPatch({ email: 'nope' })).statusCode).toBe(422)
  })
})

describe('stats range', () => {
  it('parses ISO dates and rejects garbage', () => {
    const range = parseStatsRange({ from: '2026-12-01', to: '2026-12-31T00:00:00Z' })
    expect(range.from?.toISOString()).toBe('2026-12-01T00:00:00.000Z')
    expect(parseStatsRange({})).toEqual({ from: undefined, to: undefined })
    expect(fail(() => parseStatsRange({ from: 'yesterday' })).statusCode).toBe(422)
  })
})

import type { LlmProfile } from '@prisma/client'
import { describe, expect, it } from 'vitest'
import { toLlmProfileDto } from '@/lib/admin/dto'
import { createLlmProfileService, type ProfileStore } from '@/lib/admin/llmProfileService'
import type { ProfileInput } from '@/lib/llmCatalog/validateProfile'

const models = [
  { id: 'deepseek/deepseek-v4-flash', supports_reasoning: true },
  { id: 'openai/gpt-4o-mini', supports_reasoning: false },
  { id: 'anthropic/claude-sonnet-4.5', supports_reasoning: true }
].map((m) => ({
  ...m,
  name: m.id,
  context_length: 1,
  pricing: { prompt: '0', completion: '0' },
  supports_cache_control: false
}))

function row(partial: Partial<LlmProfile> & { id: string }): LlmProfile {
  return {
    name: 'p',
    isDefault: false,
    replyModel: 'deepseek/deepseek-v4-flash',
    replyReasoningEffort: null,
    judgeModel: null,
    verifyModel: null,
    isActive: false,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...partial
  }
}

function memoryStore(initial: LlmProfile[]): ProfileStore & { rows: LlmProfile[] } {
  const rows = [...initial]
  let seq = 0
  return {
    rows,
    async list() {
      return rows
    },
    async findById(id) {
      return rows.find((r) => r.id === id) ?? null
    },
    async create(input: ProfileInput) {
      const created = row({
        id: `new${++seq}`,
        name: input.name,
        replyModel: input.replyModel,
        replyReasoningEffort: input.replyReasoningEffort,
        judgeModel: input.judgeModel,
        verifyModel: input.verifyModel
      })
      rows.push(created)
      return created
    },
    async update(id, input) {
      const i = rows.findIndex((r) => r.id === id)
      rows[i] = {
        ...rows[i]!,
        name: input.name,
        replyModel: input.replyModel,
        replyReasoningEffort: input.replyReasoningEffort,
        judgeModel: input.judgeModel,
        verifyModel: input.verifyModel
      }
      return rows[i]!
    },
    async delete(id) {
      rows.splice(rows.findIndex((r) => r.id === id), 1)
    },
    async activate(id) {
      for (const r of rows) r.isActive = r.id === id
    }
  }
}

function service(opts: { stale?: boolean } = {}) {
  const store = memoryStore([
    row({ id: 'def', name: 'default', isDefault: true, isActive: true }),
    row({ id: 'custom', name: 'custom' })
  ])
  const svc = createLlmProfileService({
    store,
    catalog: async () => ({ models, stale: opts.stale ?? false })
  })
  return { svc, store }
}

async function code(promise: Promise<unknown>) {
  try {
    await promise
  } catch (e) {
    const err = e as { statusCode: number; data: { code?: string } }
    return { status: err.statusCode, code: err.data.code }
  }
  return null
}

const valid = {
  name: 'Strong',
  roles: {
    reply: { model: 'anthropic/claude-sonnet-4.5', reasoning_effort: 'high' },
    judge: { model: 'openai/gpt-4o-mini' }
  }
}

describe('profile validation', () => {
  it('accepts a valid profile and shapes the DTO', async () => {
    const { svc } = service()
    const dto = await svc.create(valid)
    expect(dto).toMatchObject({
      name: 'Strong',
      is_default: false,
      active: false,
      roles: {
        reply: { model: 'anthropic/claude-sonnet-4.5', reasoning_effort: 'high' },
        judge: { model: 'openai/gpt-4o-mini' }
      }
    })
    expect(dto.roles).not.toHaveProperty('verify')
  })

  it('MODEL_ID_FORMAT for malformed slugs', async () => {
    const { svc } = service()
    const bad = { name: 'x', roles: { reply: { model: 'Not A Slug' } } }
    expect(await code(svc.create(bad))).toEqual({ status: 422, code: 'MODEL_ID_FORMAT' })
    const badJudge = { name: 'x', roles: { reply: { model: 'openai/gpt-4o-mini' }, judge: { model: 'nodash' } } }
    expect(await code(svc.create(badJudge))).toEqual({ status: 422, code: 'MODEL_ID_FORMAT' })
  })

  it('MODEL_UNKNOWN when the slug is not in a fresh catalog', async () => {
    const { svc } = service()
    const body = { name: 'x', roles: { reply: { model: 'acme/ghost-1' } } }
    expect(await code(svc.create(body))).toEqual({ status: 422, code: 'MODEL_UNKNOWN' })
    const judge = { name: 'x', roles: { reply: { model: 'openai/gpt-4o-mini' }, verify: { model: 'acme/ghost-1' } } }
    expect(await code(svc.create(judge))).toEqual({ status: 422, code: 'MODEL_UNKNOWN' })
  })

  it('REASONING_UNSUPPORTED when effort is set on a non-reasoning model', async () => {
    const { svc } = service()
    const body = { name: 'x', roles: { reply: { model: 'openai/gpt-4o-mini', reasoning_effort: 'low' } } }
    expect(await code(svc.create(body))).toEqual({ status: 422, code: 'REASONING_UNSUPPORTED' })
  })

  it('REASONING_EFFORT_INVALID for values outside low|medium|high', async () => {
    const { svc } = service()
    const body = { name: 'x', roles: { reply: { model: 'anthropic/claude-sonnet-4.5', reasoning_effort: 'max' } } }
    expect(await code(svc.create(body))).toEqual({ status: 422, code: 'REASONING_EFFORT_INVALID' })
  })

  it('null or empty effort is fine on any model', async () => {
    const { svc } = service()
    const body = { name: 'x', roles: { reply: { model: 'openai/gpt-4o-mini', reasoning_effort: null } } }
    const dto = await svc.create(body)
    expect(dto.roles.reply).toEqual({ model: 'openai/gpt-4o-mini' })
  })

  it('skips catalog checks but keeps format checks when the catalog is stale', async () => {
    const { svc } = service({ stale: true })
    const ghost = { name: 'x', roles: { reply: { model: 'acme/ghost-1', reasoning_effort: 'low' } } }
    expect((await svc.create(ghost)).roles.reply.model).toBe('acme/ghost-1')
    expect(await code(svc.create({ name: 'x', roles: { reply: { model: 'bad' } } }))).toEqual({
      status: 422,
      code: 'MODEL_ID_FORMAT'
    })
  })

  it('requires name and reply model', async () => {
    const { svc } = service()
    expect(await code(svc.create({ roles: { reply: { model: 'openai/gpt-4o-mini' } } }))).toEqual({
      status: 422,
      code: 'VALIDATION_ERROR'
    })
    expect(await code(svc.create({ name: 'x', roles: {} }))).toEqual({ status: 422, code: 'VALIDATION_ERROR' })
    expect(await code(svc.create(undefined))).toEqual({ status: 422, code: 'VALIDATION_ERROR' })
  })

  it('update revalidates and 404s unknown ids', async () => {
    const { svc } = service()
    expect((await svc.update('custom', valid)).name).toBe('Strong')
    expect(await code(svc.update('custom', { name: 'x', roles: { reply: { model: 'acme/ghost-1' } } }))).toEqual({
      status: 422,
      code: 'MODEL_UNKNOWN'
    })
    expect(await code(svc.update('nope', valid))).toEqual({ status: 404, code: 'PROFILE_NOT_FOUND' })
  })
})

describe('profile delete + activate rules', () => {
  it('refuses to delete the default profile (even when active)', async () => {
    const { svc } = service()
    expect(await code(svc.remove('def'))).toEqual({ status: 409, code: 'PROFILE_DEFAULT' })
  })

  it('refuses to delete the active non-default profile', async () => {
    const { svc } = service()
    await svc.activate('custom')
    expect(await code(svc.remove('custom'))).toEqual({ status: 409, code: 'PROFILE_ACTIVE' })
  })

  it('deletes an inactive custom profile', async () => {
    const { svc, store } = service()
    await svc.remove('custom')
    expect(store.rows.map((r) => r.id)).toEqual(['def'])
  })

  it('activation keeps exactly one active profile and reports it', async () => {
    const { svc } = service()
    expect(await svc.activate('custom')).toEqual({ active_profile_id: 'custom' })
    const list = await svc.list()
    expect(list.active_profile_id).toBe('custom')
    expect(list.profiles.filter((p) => p.active)).toHaveLength(1)
    expect(await code(svc.activate('ghost'))).toEqual({ status: 404, code: 'PROFILE_NOT_FOUND' })
  })
})

describe('toLlmProfileDto', () => {
  it('omits unset optional roles and effort', () => {
    expect(toLlmProfileDto(row({ id: 'a' })).roles).toEqual({
      reply: { model: 'deepseek/deepseek-v4-flash' }
    })
  })
})

describe('profile races', () => {
  it('maps a unique-index race on activate to 409 PROFILE_CONFLICT and a vanished row to 404', async () => {
    const { svc, store } = service()
    store.activate = async () => {
      throw Object.assign(new Error('unique'), { code: 'P2002' })
    }
    expect(await code(svc.activate('custom'))).toEqual({ status: 409, code: 'PROFILE_CONFLICT' })
    store.activate = async () => {
      throw Object.assign(new Error('gone'), { code: 'P2025' })
    }
    expect(await code(svc.activate('custom'))).toEqual({ status: 404, code: 'PROFILE_NOT_FOUND' })
  })

  it('answers 409 when the guarded delete removes nothing because the row became active', async () => {
    const { svc, store } = service()
    store.delete = async () => {
      store.rows.find((r) => r.id === 'custom')!.isActive = true
      return false
    }
    expect(await code(svc.remove('custom'))).toEqual({ status: 409, code: 'PROFILE_ACTIVE' })
  })
})

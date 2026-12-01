import { describe, expect, it } from 'vitest'
import { apiErrorInfo } from '~~/app/lib/admin/api-error'
import {
  buildProfilePayload,
  catalogFromResponse,
  emptyProfileForm,
  filterCatalog,
  formFromProfile,
  mapProfileError,
  pricePerMillion,
  profileFromJson,
  validateProfileForm
} from '~~/app/lib/admin/llm-profile'

const fetchError = (statusCode: number, data: Record<string, unknown>) => ({ statusCode, data })

describe('llm profile form', () => {
  it('requires name and a vendor/name reply model', () => {
    expect(validateProfileForm(emptyProfileForm())).toEqual({
      name: 'admin.llm.errors.nameRequired',
      replyModel: 'admin.llm.errors.modelRequired'
    })
    expect(validateProfileForm({ ...emptyProfileForm(), name: 'x', replyModel: 'Bad Model' }).replyModel).toBe('admin.llm.errors.modelFormat')
  })

  it('validates judge and verify only when not automatic', () => {
    const form = { ...emptyProfileForm(), name: 'p', replyModel: 'a/b', judgeAuto: false, judgeModel: '' }
    expect(validateProfileForm(form)).toEqual({ judgeModel: 'admin.llm.errors.modelRequired' })
  })

  it('omits automatic roles and empty effort from the payload', () => {
    expect(buildProfilePayload({ ...emptyProfileForm(), name: ' p ', replyModel: ' a/b ' })).toEqual({ name: 'p', roles: { reply: { model: 'a/b' } } })
    expect(
      buildProfilePayload({ ...emptyProfileForm(), name: 'p', replyModel: 'a/b', replyEffort: 'high', judgeAuto: false, judgeModel: 'c/d' })
    ).toEqual({ name: 'p', roles: { reply: { model: 'a/b', reasoning_effort: 'high' }, judge: { model: 'c/d' } } })
  })

  it('round-trips a profile into the form', () => {
    const profile = profileFromJson({ id: '1', name: 'P', is_default: false, active: true, roles: { reply: { model: 'a/b', reasoning_effort: 'low' }, verify: { model: 'c/d' } } })
    expect(formFromProfile(profile)).toMatchObject({ replyModel: 'a/b', replyEffort: 'low', judgeAuto: true, verifyAuto: false, verifyModel: 'c/d' })
  })
})

describe('error code to field mapping', () => {
  const form = { ...emptyProfileForm(), name: 'p', replyModel: 'a/b', judgeAuto: false, judgeModel: 'x/unknown' }

  it('attaches MODEL_UNKNOWN to the role whose model is named in the message', () => {
    const info = apiErrorInfo(fetchError(422, { code: 'MODEL_UNKNOWN', message: 'model "x/unknown" is not in the OpenRouter catalog' }))
    expect(mapProfileError(info, form)).toEqual({ fieldErrors: { judgeModel: 'admin.llm.errors.modelUnknown' }, toast: null })
  })

  it('falls back to the reply model', () => {
    const info = apiErrorInfo(fetchError(422, { code: 'MODEL_ID_FORMAT', message: 'nope' }))
    expect(mapProfileError(info, form).fieldErrors).toEqual({ replyModel: 'admin.llm.errors.modelFormat' })
  })

  it('maps reasoning errors to the effort field', () => {
    expect(mapProfileError(apiErrorInfo(fetchError(422, { code: 'REASONING_UNSUPPORTED' })), form).fieldErrors).toEqual({ replyEffort: 'admin.llm.errors.reasoningUnsupported' })
    expect(mapProfileError(apiErrorInfo(fetchError(422, { code: 'REASONING_EFFORT_INVALID' })), form).fieldErrors).toEqual({ replyEffort: 'admin.llm.errors.reasoningInvalid' })
  })

  it('maps VALIDATION_ERROR field paths and conflicts to toasts', () => {
    const v = apiErrorInfo(fetchError(422, { code: 'VALIDATION_ERROR', fields: [{ path: 'roles.reply.model', message: 'required' }] }))
    expect(mapProfileError(v, form).fieldErrors).toEqual({ replyModel: 'admin.llm.errors.modelRequired' })
    expect(mapProfileError(apiErrorInfo(fetchError(409, { code: 'PROFILE_ACTIVE' })), form).toast).toBe('admin.llm.errors.active')
    expect(mapProfileError(apiErrorInfo(fetchError(500, {})), form).toast).toBe('admin.llm.errors.generic')
  })
})

describe('catalog helpers', () => {
  const catalog = catalogFromResponse({
    fetched_at: '2026-12-01T00:00:00Z',
    models: [
      { id: 'deepseek/deepseek-v4-flash', name: 'DeepSeek V4 Flash', context_length: 128000, pricing: { prompt: '0.0000003', completion: '0.0000012' }, supports_reasoning: true },
      { id: 'openai/gpt-4o-mini', name: 'GPT-4o mini', context_length: null, pricing: { prompt: null, completion: null }, supports_reasoning: false }
    ]
  })

  it('parses and filters by id or name', () => {
    expect(catalog.stale).toBe(false)
    expect(filterCatalog(catalog.models, 'GPT').map(m => m.id)).toEqual(['openai/gpt-4o-mini'])
    expect(filterCatalog(catalog.models, 'deepseek').map(m => m.id)).toEqual(['deepseek/deepseek-v4-flash'])
    expect(filterCatalog(catalog.models, '').length).toBe(2)
  })

  it('formats price per million tokens', () => {
    expect(pricePerMillion('0.0000003')).toBe('$0.3')
    expect(pricePerMillion('0.000003')).toBe('$3')
    expect(pricePerMillion(null)).toBeNull()
  })
})

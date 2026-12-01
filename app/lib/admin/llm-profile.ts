import type { ApiErrorInfo } from './api-error'

export const MODEL_SLUG_PATTERN = /^[a-z0-9-]+\/[a-z0-9.:-]+$/
export const REASONING_EFFORTS = ['low', 'medium', 'high'] as const
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number]
export const PROFILE_NAME_MAX = 100

export interface CatalogModel {
  id: string
  name: string
  contextLength: number | null
  pricePrompt: string | null
  priceCompletion: string | null
  supportsReasoning: boolean
  supportsCacheControl: boolean
}

export interface Catalog {
  fetchedAt: string | null
  stale: boolean
  models: CatalogModel[]
}

export interface LlmProfile {
  id: string
  name: string
  isDefault: boolean
  active: boolean
  replyModel: string
  replyEffort: ReasoningEffort | null
  judgeModel: string | null
  verifyModel: string | null
  createdAt: string | null
}

type Rec = Record<string, unknown>

function rec(v: unknown): Rec {
  return typeof v === 'object' && v !== null ? (v as Rec) : {}
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null
}

export function catalogFromResponse(body: unknown): Catalog {
  const b = rec(body)
  const models = (Array.isArray(b.models) ? b.models : []).map((raw): CatalogModel => {
    const m = rec(raw)
    const pricing = rec(m.pricing)
    return {
      id: String(m.id ?? ''),
      name: String(m.name ?? m.id ?? ''),
      contextLength: typeof m.context_length === 'number' ? m.context_length : null,
      pricePrompt: strOrNull(pricing.prompt),
      priceCompletion: strOrNull(pricing.completion),
      supportsReasoning: m.supports_reasoning === true,
      supportsCacheControl: m.supports_cache_control === true
    }
  })
  return { fetchedAt: strOrNull(b.fetched_at), stale: b.stale === true, models: models.filter(m => m.id !== '') }
}

export function profileFromJson(raw: unknown): LlmProfile {
  const p = rec(raw)
  const roles = rec(p.roles)
  const reply = rec(roles.reply)
  const effort = reply.reasoning_effort
  return {
    id: String(p.id ?? ''),
    name: String(p.name ?? ''),
    isDefault: p.is_default === true,
    active: p.active === true,
    replyModel: String(reply.model ?? ''),
    replyEffort: (REASONING_EFFORTS as readonly unknown[]).includes(effort) ? (effort as ReasoningEffort) : null,
    judgeModel: strOrNull(rec(roles.judge).model),
    verifyModel: strOrNull(rec(roles.verify).model),
    createdAt: strOrNull(p.created_at)
  }
}

export function filterCatalog(models: CatalogModel[], query: string, limit = 50): CatalogModel[] {
  const q = query.trim().toLowerCase()
  const hits = q === '' ? models : models.filter(m => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q))
  return hits.slice(0, limit)
}

export function formatContextLength(n: number | null): string | null {
  if (n === null) return null
  return n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)
}

export function pricePerMillion(price: string | null): string | null {
  if (price === null) return null
  const n = Number(price)
  if (!Number.isFinite(n)) return null
  const perM = n * 1_000_000
  return `$${perM >= 100 ? perM.toFixed(0) : perM >= 1 ? perM.toFixed(2).replace(/\.?0+$/, '') : perM.toFixed(3).replace(/\.?0+$/, '')}`
}

export interface ProfileForm {
  name: string
  replyModel: string
  replyEffort: ReasoningEffort | ''
  judgeAuto: boolean
  judgeModel: string
  verifyAuto: boolean
  verifyModel: string
}

export type ProfileField = 'name' | 'replyModel' | 'replyEffort' | 'judgeModel' | 'verifyModel'

export function emptyProfileForm(): ProfileForm {
  return { name: '', replyModel: '', replyEffort: '', judgeAuto: true, judgeModel: '', verifyAuto: true, verifyModel: '' }
}

export function formFromProfile(p: LlmProfile): ProfileForm {
  return {
    name: p.name,
    replyModel: p.replyModel,
    replyEffort: p.replyEffort ?? '',
    judgeAuto: p.judgeModel === null,
    judgeModel: p.judgeModel ?? '',
    verifyAuto: p.verifyModel === null,
    verifyModel: p.verifyModel ?? ''
  }
}

export function buildProfilePayload(form: ProfileForm) {
  const reply: { model: string, reasoning_effort?: ReasoningEffort } = { model: form.replyModel.trim() }
  if (form.replyEffort !== '') reply.reasoning_effort = form.replyEffort
  const roles: { reply: typeof reply, judge?: { model: string }, verify?: { model: string } } = { reply }
  if (!form.judgeAuto) roles.judge = { model: form.judgeModel.trim() }
  if (!form.verifyAuto) roles.verify = { model: form.verifyModel.trim() }
  return { name: form.name.trim(), roles }
}

export type FieldErrorKey =
  | 'admin.llm.errors.nameRequired'
  | 'admin.llm.errors.nameTooLong'
  | 'admin.llm.errors.modelRequired'
  | 'admin.llm.errors.modelFormat'
  | 'admin.llm.errors.modelUnknown'
  | 'admin.llm.errors.reasoningUnsupported'
  | 'admin.llm.errors.reasoningInvalid'
  | 'admin.llm.errors.generic'

export type FieldErrors = Partial<Record<ProfileField, FieldErrorKey>>

export function validateProfileForm(form: ProfileForm): FieldErrors {
  const errors: FieldErrors = {}
  const name = form.name.trim()
  if (name === '') errors.name = 'admin.llm.errors.nameRequired'
  else if (name.length > PROFILE_NAME_MAX) errors.name = 'admin.llm.errors.nameTooLong'
  const check = (field: ProfileField, value: string) => {
    const v = value.trim()
    if (v === '') errors[field] = 'admin.llm.errors.modelRequired'
    else if (!MODEL_SLUG_PATTERN.test(v)) errors[field] = 'admin.llm.errors.modelFormat'
  }
  check('replyModel', form.replyModel)
  if (!form.judgeAuto) check('judgeModel', form.judgeModel)
  if (!form.verifyAuto) check('verifyModel', form.verifyModel)
  return errors
}

export interface ProfileErrorMapping {
  fieldErrors: FieldErrors
  toast: FieldErrorKey | 'admin.llm.errors.active' | 'admin.llm.errors.default' | 'admin.llm.errors.notFound' | null
}

const modelFields: ProfileField[] = ['replyModel', 'judgeModel', 'verifyModel']

function fieldForModelError(message: string | null, form: ProfileForm): ProfileField {
  const quoted = message ? /"([^"]+)"/.exec(message)?.[1] : undefined
  if (quoted) {
    const values: Record<string, string> = {
      replyModel: form.replyModel.trim(),
      judgeModel: form.judgeAuto ? '' : form.judgeModel.trim(),
      verifyModel: form.verifyAuto ? '' : form.verifyModel.trim()
    }
    const hit = modelFields.find(f => values[f] === quoted)
    if (hit) return hit
  }
  return 'replyModel'
}

export function mapProfileError(info: ApiErrorInfo, form: ProfileForm): ProfileErrorMapping {
  switch (info.code) {
    case 'MODEL_ID_FORMAT':
      return { fieldErrors: { [fieldForModelError(info.message, form)]: 'admin.llm.errors.modelFormat' }, toast: null }
    case 'MODEL_UNKNOWN':
      return { fieldErrors: { [fieldForModelError(info.message, form)]: 'admin.llm.errors.modelUnknown' }, toast: null }
    case 'REASONING_UNSUPPORTED':
      return { fieldErrors: { replyEffort: 'admin.llm.errors.reasoningUnsupported' }, toast: null }
    case 'REASONING_EFFORT_INVALID':
      return { fieldErrors: { replyEffort: 'admin.llm.errors.reasoningInvalid' }, toast: null }
    case 'VALIDATION_ERROR': {
      const fieldErrors: FieldErrors = {}
      for (const f of info.fields) {
        if (f.path === 'name') fieldErrors.name = form.name.trim() === '' ? 'admin.llm.errors.nameRequired' : 'admin.llm.errors.nameTooLong'
        else if (f.path.startsWith('roles.reply')) fieldErrors.replyModel = 'admin.llm.errors.modelRequired'
        else if (f.path.startsWith('roles.judge')) fieldErrors.judgeModel = 'admin.llm.errors.modelRequired'
        else if (f.path.startsWith('roles.verify')) fieldErrors.verifyModel = 'admin.llm.errors.modelRequired'
      }
      return Object.keys(fieldErrors).length > 0
        ? { fieldErrors, toast: null }
        : { fieldErrors, toast: 'admin.llm.errors.generic' }
    }
    case 'PROFILE_ACTIVE':
      return { fieldErrors: {}, toast: 'admin.llm.errors.active' }
    case 'PROFILE_DEFAULT':
      return { fieldErrors: {}, toast: 'admin.llm.errors.default' }
    case 'PROFILE_NOT_FOUND':
      return { fieldErrors: {}, toast: 'admin.llm.errors.notFound' }
    default:
      return { fieldErrors: {}, toast: 'admin.llm.errors.generic' }
  }
}

export function profileActionErrorKey(info: ApiErrorInfo): NonNullable<ProfileErrorMapping['toast']> {
  switch (info.code) {
    case 'PROFILE_ACTIVE':
      return 'admin.llm.errors.active'
    case 'PROFILE_DEFAULT':
      return 'admin.llm.errors.default'
    case 'PROFILE_NOT_FOUND':
      return 'admin.llm.errors.notFound'
    default:
      return 'admin.llm.errors.generic'
  }
}

import { adminError, unprocessable } from '@/lib/admin/errors'
import type { CatalogSnapshot } from './catalog'

export const MODEL_ID_PATTERN = /^[a-z0-9-]+\/[a-z0-9.:-]+$/
export const REASONING_EFFORTS = ['low', 'medium', 'high'] as const
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number]

export interface ProfileInput {
  name: string
  replyModel: string
  replyReasoningEffort: ReasoningEffort | null
  judgeModel: string | null
  verifyModel: string | null
}

const NAME_MAX = 100

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function modelOf(role: unknown, path: string, required: boolean): string | null {
  if (role === undefined || role === null) {
    if (required) throw unprocessable('VALIDATION_ERROR', 'validation error', [{ path, message: 'required' }])
    return null
  }
  if (!isRecord(role) || typeof role.model !== 'string' || role.model.trim() === '') {
    throw unprocessable('VALIDATION_ERROR', 'validation error', [{ path: `${path}.model`, message: 'required' }])
  }
  return role.model.trim()
}

export function parseProfileBody(body: unknown): {
  name: string
  roles: { reply: unknown; judge: unknown; verify: unknown }
} {
  if (!isRecord(body)) throw adminError(422, 'validation error', 'VALIDATION_ERROR')
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (name === '' || name.length > NAME_MAX) {
    throw unprocessable('VALIDATION_ERROR', 'validation error', [
      { path: 'name', message: `required, max ${NAME_MAX} characters` }
    ])
  }
  const roles = isRecord(body.roles) ? body.roles : {}
  return { name, roles: { reply: roles.reply, judge: roles.judge, verify: roles.verify } }
}

export function buildProfileInput(body: unknown): ProfileInput {
  const { name, roles } = parseProfileBody(body)
  const replyModel = modelOf(roles.reply, 'roles.reply', true)!
  const effortRaw = isRecord(roles.reply) ? roles.reply.reasoning_effort : undefined
  let replyReasoningEffort: ReasoningEffort | null = null
  if (effortRaw !== undefined && effortRaw !== null && effortRaw !== '') {
    if (!(REASONING_EFFORTS as readonly unknown[]).includes(effortRaw)) {
      throw unprocessable('REASONING_EFFORT_INVALID', 'reasoning_effort must be low, medium or high')
    }
    replyReasoningEffort = effortRaw as ReasoningEffort
  }
  return {
    name,
    replyModel,
    replyReasoningEffort,
    judgeModel: modelOf(roles.judge, 'roles.judge', false),
    verifyModel: modelOf(roles.verify, 'roles.verify', false)
  }
}

export function validateProfileAgainstCatalog(
  input: ProfileInput,
  catalog: Pick<CatalogSnapshot, 'models' | 'stale'>,
  onUnverified?: () => void
): void {
  const models = [input.replyModel, input.judgeModel, input.verifyModel].filter(
    (m): m is string => m !== null
  )
  for (const id of models) {
    if (!MODEL_ID_PATTERN.test(id)) {
      throw unprocessable('MODEL_ID_FORMAT', `model id "${id}" must look like vendor/name`)
    }
  }
  if (catalog.stale) {
    onUnverified?.()
    return
  }
  const byId = new Map(catalog.models.map((m) => [m.id, m]))
  for (const id of models) {
    if (!byId.has(id)) throw unprocessable('MODEL_UNKNOWN', `model "${id}" is not in the OpenRouter catalog`)
  }
  if (input.replyReasoningEffort !== null && !byId.get(input.replyModel)!.supports_reasoning) {
    throw unprocessable('REASONING_UNSUPPORTED', `model "${input.replyModel}" does not support reasoning`)
  }
}

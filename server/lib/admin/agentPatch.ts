import { unprocessable } from '@/lib/admin/errors'

export const SYSTEM_PROMPT_MAX = 20000
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/

export interface AgentPatch {
  name?: string
  username?: string
  avatar?: string | null
  description?: string | null
  systemPrompt?: string | null
  isActive?: boolean
}

type FieldError = { path: string; message: string }

function nullableText(
  value: unknown,
  path: string,
  max: number,
  errors: FieldError[]
): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'string') {
    errors.push({ path, message: 'must be a string or null' })
    return undefined
  }
  if (value.length > max) {
    errors.push({ path, message: `max ${max} characters` })
    return undefined
  }
  return value
}

export function parseAgentPatch(body: unknown): AgentPatch {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw unprocessable('VALIDATION_ERROR', 'validation error', [{ path: '', message: 'object expected' }])
  }
  const input = body as Record<string, unknown>
  const errors: FieldError[] = []
  const patch: AgentPatch = {}

  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || input.name.trim() === '' || input.name.trim().length > 100) {
      errors.push({ path: 'name', message: 'required, max 100 characters' })
    } else patch.name = input.name.trim()
  }
  if (input.username !== undefined) {
    if (typeof input.username !== 'string' || !USERNAME_PATTERN.test(input.username)) {
      errors.push({ path: 'username', message: 'lowercase slug, max 50 characters' })
    } else patch.username = input.username
  }
  if (input.avatar !== undefined) {
    const avatar = nullableText(input.avatar, 'avatar', 2048, errors)
    if (typeof avatar === 'string' && !/^(https?:\/\/|\/)/i.test(avatar)) {
      errors.push({ path: 'avatar', message: 'must be an http(s) URL or absolute path' })
    } else if (avatar !== undefined) patch.avatar = avatar === '' ? null : avatar
  }
  const description = nullableText(input.description, 'description', 2000, errors)
  if (description !== undefined) patch.description = description
  const systemPrompt = nullableText(input.system_prompt, 'system_prompt', SYSTEM_PROMPT_MAX, errors)
  if (systemPrompt !== undefined) patch.systemPrompt = systemPrompt
  if (input.is_active !== undefined) {
    if (typeof input.is_active !== 'boolean') errors.push({ path: 'is_active', message: 'must be boolean' })
    else patch.isActive = input.is_active
  }

  if (errors.length > 0) throw unprocessable('VALIDATION_ERROR', 'validation error', errors)
  return patch
}

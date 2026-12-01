import type { ApiErrorInfo } from './api-error'

export const AGENT_PROMPT_MAX = 20_000
export const AGENT_DESCRIPTION_MAX = 2000
export const AGENT_USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{0,49}$/

export interface AgentForm {
  name: string
  username: string
  avatar: string
  description: string
  systemPrompt: string
  isActive: boolean
}

type Rec = Record<string, unknown>

export function agentFromResponse(body: unknown): { id: string, form: AgentForm } {
  const agent = ((body as Rec | null)?.agent ?? {}) as Rec
  return {
    id: String(agent.id ?? ''),
    form: {
      name: String(agent.name ?? ''),
      username: String(agent.username ?? ''),
      avatar: typeof agent.avatar === 'string' ? agent.avatar : '',
      description: typeof agent.description === 'string' ? agent.description : '',
      systemPrompt: typeof agent.system_prompt === 'string' ? agent.system_prompt : '',
      isActive: agent.is_active !== false
    }
  }
}

const bodyKey: Record<keyof AgentForm, string> = {
  name: 'name',
  username: 'username',
  avatar: 'avatar',
  description: 'description',
  systemPrompt: 'system_prompt',
  isActive: 'is_active'
}

export function agentPatch(original: AgentForm, current: AgentForm): Record<string, string | boolean | null> {
  const patch: Record<string, string | boolean | null> = {}
  for (const key of Object.keys(bodyKey) as Array<keyof AgentForm>) {
    if (original[key] === current[key]) continue
    const value = current[key]
    patch[bodyKey[key]] = key === 'avatar' && value === '' ? null : typeof value === 'string' && key !== 'systemPrompt' ? value.trim() : value
  }
  return patch
}

export type AgentFieldErrors = Partial<Record<keyof AgentForm, string>>

export function validateAgentForm(form: AgentForm): AgentFieldErrors {
  const errors: AgentFieldErrors = {}
  if (form.name.trim() === '' || form.name.trim().length > 100) errors.name = 'admin.agent.errors.required'
  if (!AGENT_USERNAME_PATTERN.test(form.username.trim())) errors.username = 'admin.agent.errors.username'
  const avatar = form.avatar.trim()
  if (avatar !== '' && !/^https?:\/\//i.test(avatar) && !avatar.startsWith('/')) errors.avatar = 'admin.agent.errors.avatar'
  if (form.description.length > AGENT_DESCRIPTION_MAX) errors.description = 'admin.agent.errors.description'
  if (form.systemPrompt.length > AGENT_PROMPT_MAX) errors.systemPrompt = 'admin.agent.errors.systemPrompt'
  return errors
}

const pathToField: Record<string, keyof AgentForm> = {
  name: 'name',
  username: 'username',
  avatar: 'avatar',
  description: 'description',
  system_prompt: 'systemPrompt',
  is_active: 'isActive'
}

const fieldErrorKey: Record<keyof AgentForm, string> = {
  name: 'admin.agent.errors.required',
  username: 'admin.agent.errors.username',
  avatar: 'admin.agent.errors.avatar',
  description: 'admin.agent.errors.description',
  systemPrompt: 'admin.agent.errors.systemPrompt',
  isActive: 'admin.agent.errors.required'
}

export function mapAgentErrors(info: ApiErrorInfo): AgentFieldErrors {
  const errors: AgentFieldErrors = {}
  if (info.code !== 'VALIDATION_ERROR') return errors
  for (const f of info.fields) {
    const field = pathToField[f.path]
    if (field) errors[field] = fieldErrorKey[field]
  }
  return errors
}

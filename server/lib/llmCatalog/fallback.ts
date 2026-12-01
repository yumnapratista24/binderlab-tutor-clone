export interface CatalogModel {
  id: string
  name: string
  context_length: number | null
  pricing: { prompt: string | null; completion: string | null }
  supports_reasoning: boolean
  supports_cache_control: boolean
}

export const DEFAULT_MODEL_IDS = [
  'deepseek/deepseek-v4-flash',
  'deepseek/deepseek-v4-pro',
  'anthropic/claude-sonnet-4.5',
  'anthropic/claude-haiku-4.5',
  'openai/gpt-4o-mini',
  'openai/gpt-5',
  'openai/gpt-5-mini',
  'google/gemini-2.5-flash'
] as const

const REASONING_IDS = new Set<string>([
  'deepseek/deepseek-v4-flash',
  'deepseek/deepseek-v4-pro',
  'anthropic/claude-sonnet-4.5',
  'anthropic/claude-haiku-4.5',
  'openai/gpt-5',
  'openai/gpt-5-mini',
  'google/gemini-2.5-flash'
])

export function supportsCacheControl(id: string): boolean {
  return id.startsWith('anthropic/') || id.startsWith('google/')
}

export function curatedModels(): CatalogModel[] {
  return DEFAULT_MODEL_IDS.map((id) => ({
    id,
    name: id,
    context_length: null,
    pricing: { prompt: null, completion: null },
    supports_reasoning: REASONING_IDS.has(id),
    supports_cache_control: supportsCacheControl(id)
  }))
}

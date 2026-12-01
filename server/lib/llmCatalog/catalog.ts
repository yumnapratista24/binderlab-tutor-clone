import { env } from '@/lib/env'
import { errorFields, logger } from '@/lib/logger'
import { assertUrlIsSafe } from '@/lib/security/ssrf'
import { pinnedFetch } from '@/lib/security/pinned-fetch'
import { curatedModels, supportsCacheControl, type CatalogModel } from './fallback'

export const CATALOG_TTL_MS = 10 * 60 * 1000
const FETCH_TIMEOUT_MS = 8000
export const CATALOG_FAILURE_BACKOFF_MS = 60 * 1000

export interface CatalogSnapshot {
  fetched_at: string
  stale: boolean
  models: CatalogModel[]
}

interface UpstreamModel {
  id?: unknown
  name?: unknown
  context_length?: unknown
  pricing?: { prompt?: unknown; completion?: unknown }
  supported_parameters?: unknown
}

export function normalizeUpstream(raw: unknown): CatalogModel[] {
  const data = (raw as { data?: unknown })?.data
  if (!Array.isArray(data)) throw new Error('unexpected /models payload')
  const models: CatalogModel[] = []
  for (const item of data as UpstreamModel[]) {
    if (typeof item?.id !== 'string' || item.id === '') continue
    const params = Array.isArray(item.supported_parameters) ? item.supported_parameters : []
    models.push({
      id: item.id,
      name: typeof item.name === 'string' ? item.name : item.id,
      context_length: typeof item.context_length === 'number' ? item.context_length : null,
      pricing: {
        prompt: item.pricing?.prompt != null ? String(item.pricing.prompt) : null,
        completion: item.pricing?.completion != null ? String(item.pricing.completion) : null
      },
      supports_reasoning: params.includes('reasoning'),
      supports_cache_control: supportsCacheControl(item.id)
    })
  }
  if (models.length === 0) throw new Error('empty /models payload')
  return models
}

export interface CatalogDeps {
  fetch: typeof fetch
  now: () => number
  baseUrl: () => string
  apiKey?: () => string
  failureBackoffMs?: number
  ttlMs?: number
  onError?: (error: unknown) => void
}

export function createLlmCatalog(deps: CatalogDeps) {
  const ttlMs = deps.ttlMs ?? CATALOG_TTL_MS
  let cached: { models: CatalogModel[]; fetchedAt: number } | undefined
  let inflight: Promise<CatalogSnapshot> | undefined
  let failedAt: number | undefined
  const backoffMs = deps.failureBackoffMs ?? CATALOG_FAILURE_BACKOFF_MS

  function staleSnapshot(): CatalogSnapshot {
    if (cached) return snapshot(cached.models, cached.fetchedAt, true)
    return snapshot(curatedModels(), deps.now(), true)
  }

  function snapshot(models: CatalogModel[], fetchedAt: number, stale: boolean): CatalogSnapshot {
    return { fetched_at: new Date(fetchedAt).toISOString(), stale, models }
  }

  async function refresh(): Promise<CatalogSnapshot> {
    try {
      const url = `${deps.baseUrl().replace(/\/+$/, '')}/models`
      const res = await deps.fetch(url, {
        headers: {
          Accept: 'application/json',
          ...(deps.apiKey?.() ? { Authorization: `Bearer ${deps.apiKey()}` } : {})
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
      })
      if (!res.ok) throw new Error(`openrouter /models responded ${res.status}`)
      const models = normalizeUpstream(await res.json())
      cached = { models, fetchedAt: deps.now() }
      failedAt = undefined
      return snapshot(models, cached.fetchedAt, false)
    } catch (error) {
      deps.onError?.(error)
      failedAt = deps.now()
      return staleSnapshot()
    }
  }

  async function get(): Promise<CatalogSnapshot> {
    if (cached && deps.now() - cached.fetchedAt < ttlMs) {
      return snapshot(cached.models, cached.fetchedAt, false)
    }
    if (failedAt !== undefined && deps.now() - failedAt < backoffMs) return staleSnapshot()
    inflight ??= refresh().finally(() => {
      inflight = undefined
    })
    return inflight
  }

  return {
    get,
    reset() {
      cached = undefined
      inflight = undefined
      failedAt = undefined
    }
  }
}

export type LlmCatalog = ReturnType<typeof createLlmCatalog>

let instance: LlmCatalog | undefined

export function llmCatalog(): LlmCatalog {
  instance ??= createLlmCatalog({
    fetch: async (input, init) => {
      const privateOk = env().openrouterAllowPrivateBaseUrl
      if (privateOk) return fetch(input, init)
      await assertUrlIsSafe(String(input), { allowedProtocols: ['https:'] })
      return pinnedFetch(input, init)
    },
    apiKey: () => env().openrouterApiKey,
    now: Date.now,
    baseUrl: () => env().openrouterBaseUrl,
    onError: (error) => logger.warn('llm catalog fetch failed', errorFields(error))
  })
  return instance
}

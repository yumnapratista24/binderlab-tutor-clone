import { describe, expect, it, vi } from 'vitest'
import { createLlmCatalog, normalizeUpstream } from '@/lib/llmCatalog/catalog'
import { DEFAULT_MODEL_IDS } from '@/lib/llmCatalog/fallback'

const upstream = {
  data: [
    {
      id: 'anthropic/claude-sonnet-4.5',
      name: 'Claude Sonnet 4.5',
      context_length: 200000,
      pricing: { prompt: '0.000003', completion: '0.000015' },
      supported_parameters: ['temperature', 'reasoning']
    },
    {
      id: 'meta-llama/llama-3.1-8b',
      name: 'Llama',
      context_length: 8000,
      pricing: { prompt: '0', completion: '0' },
      supported_parameters: ['temperature']
    },
    { name: 'no id' }
  ]
}

function okResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200 })
}

function setup(fetchImpl: ReturnType<typeof vi.fn>) {
  let t = 1_000_000
  const catalog = createLlmCatalog({
    fetch: fetchImpl as unknown as typeof fetch,
    now: () => t,
    baseUrl: () => 'https://openrouter.test/api/v1/'
  })
  return { catalog, advance: (ms: number) => (t += ms) }
}

describe('normalizeUpstream', () => {
  it('maps reasoning support and cache-control by vendor', () => {
    const models = normalizeUpstream(upstream)
    expect(models).toHaveLength(2)
    expect(models[0]).toEqual({
      id: 'anthropic/claude-sonnet-4.5',
      name: 'Claude Sonnet 4.5',
      context_length: 200000,
      pricing: { prompt: '0.000003', completion: '0.000015' },
      supports_reasoning: true,
      supports_cache_control: true
    })
    expect(models[1]).toMatchObject({ supports_reasoning: false, supports_cache_control: false })
  })

  it('rejects malformed payloads', () => {
    expect(() => normalizeUpstream({})).toThrow()
    expect(() => normalizeUpstream({ data: [] })).toThrow()
  })
})

describe('llm catalog cache', () => {
  it('fetches once within 10 minutes and refetches after', async () => {
    const fetchMock = vi.fn(async () => okResponse(upstream))
    const { catalog, advance } = setup(fetchMock)
    const first = await catalog.get()
    expect(first.stale).toBe(false)
    await catalog.get()
    advance(9 * 60_000)
    await catalog.get()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![0]).toBe('https://openrouter.test/api/v1/models')
    advance(2 * 60_000)
    await catalog.get()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('shares one in-flight request across concurrent callers', async () => {
    const fetchMock = vi.fn(async () => okResponse(upstream))
    const { catalog } = setup(fetchMock)
    await Promise.all([catalog.get(), catalog.get(), catalog.get()])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to the curated list (stale) when OpenRouter is down and nothing is cached', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('ECONNREFUSED')
    })
    const { catalog } = setup(fetchMock)
    const snapshot = await catalog.get()
    expect(snapshot.stale).toBe(true)
    expect(snapshot.models.map((m) => m.id)).toEqual([...DEFAULT_MODEL_IDS])
  })

  it('does not refetch for 60 s after a failure, then retries', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(okResponse(upstream))
    const { catalog, advance } = setup(fetchMock)
    expect((await catalog.get()).stale).toBe(true)
    advance(30_000)
    expect((await catalog.get()).stale).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    advance(31_000)
    expect((await catalog.get()).stale).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('sends the API key as a bearer token when configured', async () => {
    const fetchMock = vi.fn(async () => okResponse(upstream))
    const catalog = createLlmCatalog({
      fetch: fetchMock as unknown as typeof fetch,
      now: () => 1,
      baseUrl: () => 'https://openrouter.test/api/v1',
      apiKey: () => 'sk-test'
    })
    await catalog.get()
    const init = fetchMock.mock.calls[0]![1] as { headers: Record<string, string> }
    expect(init.headers.Authorization).toBe('Bearer sk-test')
  })

  it('falls back on non-2xx responses', async () => {
    const fetchMock = vi.fn(async () => new Response('nope', { status: 503 }))
    const { catalog } = setup(fetchMock)
    expect((await catalog.get()).stale).toBe(true)
  })

  it('serves the last good snapshot as stale when a refresh fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse(upstream))
      .mockRejectedValueOnce(new Error('boom'))
    const { catalog, advance } = setup(fetchMock)
    await catalog.get()
    advance(11 * 60_000)
    const snapshot = await catalog.get()
    expect(snapshot.stale).toBe(true)
    expect(snapshot.models.map((m) => m.id)).toEqual(['anthropic/claude-sonnet-4.5', 'meta-llama/llama-3.1-8b'])
  })

  it('recovers after an outage once the TTL-less fallback is retried', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(okResponse(upstream))
    const { catalog, advance } = setup(fetchMock)
    expect((await catalog.get()).stale).toBe(true)
    advance(61_000)
    expect((await catalog.get()).stale).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { OpenRouterProvider, supportsCacheControl } from '@/services/ai/openrouter.provider'
import { ProviderError, providerErrorStatus } from '@/services/ai/types'

interface Captured {
  url: string
  headers: Record<string, string>
  body: Record<string, any>
}

function sse(chunks: unknown[]): string {
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'
}

function stubFetch(respond: (captured: Captured) => Response) {
  const calls: Captured[] = []
  const fetchImpl = (async (input: any, init?: any) => {
    const req = input instanceof Request ? input : new Request(String(input), init)
    const headers: Record<string, string> = {}
    req.headers.forEach((v, k) => (headers[k] = v))
    const captured = { url: req.url, headers, body: JSON.parse(await req.text()) }
    calls.push(captured)
    return respond(captured)
  }) as typeof fetch
  return { fetchImpl, calls }
}

function provider(fetchImpl: typeof fetch, baseUrl = 'https://openrouter.ai/api/v1') {
  return new OpenRouterProvider({
    apiKey: 'sk-or-test',
    baseUrl,
    referer: 'https://tutor.test',
    allowPrivateBaseUrl: true,
    fetch: fetchImpl
  })
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('OpenRouterProvider request shape', () => {
  it('sends headers, provider prefs, usage include, reasoning effort, and a joined system for non-caching vendors', async () => {
    const { fetchImpl, calls } = stubFetch(() =>
      jsonResponse({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 2, cost: 0.0004 }, provider: 'DeepSeek' })
    )
    const res = await provider(fetchImpl).chat({
      model: 'deepseek/deepseek-v4-flash',
      system: 'SYS',
      systemTail: 'TAIL',
      messages: [{ role: 'user', content: 'hai' }],
      maxTokens: 512,
      reasoningEffort: 'high'
    })
    expect(res).toEqual({ text: 'ok', usage: { inputTokens: 10, outputTokens: 2, costUsd: 0.0004, upstreamProvider: 'DeepSeek' }, finishReason: 'stop' })
    const call = calls[0]!
    expect(call.url).toBe('https://openrouter.ai/api/v1/chat/completions')
    expect(call.headers.authorization).toBe('Bearer sk-or-test')
    expect(call.headers['http-referer']).toBe('https://tutor.test')
    expect(call.headers['x-title']).toBe('binder-tutor')
    expect(call.body).toMatchObject({
      model: 'deepseek/deepseek-v4-flash',
      max_tokens: 512,
      reasoning: { effort: 'high' },
      provider: { data_collection: 'deny' },
      usage: { include: true }
    })
    expect(call.body.messages).toEqual([
      { role: 'system', content: 'SYS\n\nTAIL' },
      { role: 'user', content: 'hai' }
    ])
    expect(call.body).not.toHaveProperty('reasoning_effort')
  })

  it.each(['anthropic/claude-sonnet-4.5', 'google/gemini-2.5-pro'])('puts cache_control on the system prefix only for %s', async (model) => {
    const { fetchImpl, calls } = stubFetch(() => jsonResponse({ choices: [{ message: { content: '' } }] }))
    await provider(fetchImpl).chat({ model, system: 'PREFIX', systemTail: 'TAIL', messages: [{ role: 'user', content: 'x' }] })
    expect(calls[0]!.body.messages[0]).toEqual({
      role: 'system',
      content: [
        { type: 'text', text: 'PREFIX', cache_control: { type: 'ephemeral' } },
        { type: 'text', text: 'TAIL' }
      ]
    })
  })

  it('never sends cache_control or reasoning when not asked', async () => {
    const { fetchImpl, calls } = stubFetch(() => jsonResponse({ choices: [{ message: { content: '' } }] }))
    await provider(fetchImpl).chat({ model: 'openai/gpt-4o-mini', system: 'S', messages: [{ role: 'user', content: 'x' }] })
    expect(JSON.stringify(calls[0]!.body)).not.toContain('cache_control')
    expect(calls[0]!.body).not.toHaveProperty('reasoning')
    expect(supportsCacheControl('deepseek/deepseek-v4-flash')).toBe(false)
  })
})

describe('OpenRouterProvider streaming', () => {
  it('yields text and reasoning deltas and a done with cached/reasoning tokens and cost', async () => {
    const body = sse([
      { provider: 'Anthropic', choices: [{ delta: { reasoning: 'thinking...' } }] },
      { choices: [{ delta: { reasoning_content: 'more' } }] },
      { choices: [{ delta: { content: 'Halo ' } }] },
      { choices: [{ delta: { content: 'dunia' }, finish_reason: 'stop' }] },
      {
        choices: [],
        usage: {
          prompt_tokens: 120,
          completion_tokens: 30,
          prompt_tokens_details: { cached_tokens: 100 },
          completion_tokens_details: { reasoning_tokens: 12 },
          cost: 0.0021
        }
      }
    ])
    const { fetchImpl, calls } = stubFetch(() => new Response(body, { headers: { 'content-type': 'text/event-stream' } }))
    const out = []
    for await (const d of provider(fetchImpl).chatStream({ model: 'anthropic/claude-haiku-4.5', messages: [{ role: 'user', content: 'x' }] })) out.push(d)
    expect(out).toEqual([
      { type: 'reasoning', text: 'thinking...' },
      { type: 'reasoning', text: 'more' },
      { type: 'text', text: 'Halo ' },
      { type: 'text', text: 'dunia' },
      {
        type: 'done',
        usage: { inputTokens: 120, outputTokens: 30, cachedInputTokens: 100, reasoningTokens: 12, costUsd: 0.0021, upstreamProvider: 'Anthropic' },
        stopReason: 'stop'
      }
    ])
    expect(calls[0]!.body).toMatchObject({ stream: true, stream_options: { include_usage: true } })
  })
})

describe('OpenRouterProvider errors', () => {
  it.each([
    [402, 'auth', 422],
    [401, 'auth', 422],
    [429, 'rate_limit', 429],
    [400, 'bad_request', 502],
    [503, 'upstream', 502]
  ])('maps HTTP %i to %s (client %i)', async (status, kind, clientStatus) => {
    const { fetchImpl } = stubFetch(() => jsonResponse({ error: { message: 'nope' } }, status))
    const err = await provider(fetchImpl)
      .chat({ model: 'deepseek/deepseek-v4-flash', messages: [{ role: 'user', content: 'x' }] })
      .catch((e) => e)
    expect(err).toBeInstanceOf(ProviderError)
    expect(err.kind).toBe(kind)
    expect(providerErrorStatus(err.kind)).toBe(clientStatus)
    if (status === 402) expect(err.message).toBe('insufficient credits')
  })

  it('refuses a private base URL unless the test-only flag is set', async () => {
    const strict = new OpenRouterProvider({ apiKey: 'k', baseUrl: 'http://127.0.0.1:9/v1' })
    const err = await strict.chat({ model: 'x/y', messages: [{ role: 'user', content: 'x' }] }).catch((e) => e)
    expect(err).toBeInstanceOf(ProviderError)
    expect(err.kind).toBe('bad_request')
    expect(err.message).toMatch(/Refusing to call unsafe baseUrl/)
  })
})

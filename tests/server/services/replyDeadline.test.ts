import { afterEach, describe, expect, it, vi } from 'vitest'
import { REPLY_IDLE_TIMEOUT_MS, REPLY_MAX_MS, withReplyDeadline } from '@/services/tutor/TutorTurnService'
import { ProviderError, type StreamDelta } from '@/services/ai/types'

function abortable(signal: AbortSignal, plan: Array<{ afterMs: number; text: string }>): AsyncIterable<StreamDelta> {
  return (async function* () {
    for (const step of plan) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, step.afterMs)
        signal.addEventListener('abort', () => {
          clearTimeout(timer)
          reject(new Error('aborted'))
        })
      })
      yield { type: 'text', text: step.text }
    }
  })()
}

async function drain(iterable: AsyncIterable<StreamDelta>) {
  const seen: string[] = []
  for await (const delta of iterable) if (delta.type === 'text') seen.push(delta.text)
  return seen
}

afterEach(() => {
  vi.useRealTimers()
})

describe('withReplyDeadline', () => {
  it('aborts the provider and throws a timeout when no chunk arrives within the idle window', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const run = drain(
      withReplyDeadline((s) => {
        signal = s
        return abortable(s, [{ afterMs: 10, text: 'a' }, { afterMs: REPLY_IDLE_TIMEOUT_MS + 1, text: 'b' }])
      })
    )
    const outcome = run.catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(REPLY_IDLE_TIMEOUT_MS + 20)
    const error = await outcome
    expect(error).toBeInstanceOf(ProviderError)
    expect((error as ProviderError).kind).toBe('timeout')
    expect(signal?.aborted).toBe(true)
  })

  it('caps the total reply time even while chunks keep flowing', async () => {
    vi.useFakeTimers()
    const plan = Array.from({ length: 400 }, (_, i) => ({ afterMs: 1000, text: String(i) }))
    const outcome = drain(withReplyDeadline((s) => abortable(s, plan))).catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(REPLY_MAX_MS + 1000)
    expect((await outcome as ProviderError).message).toBe('Reply timed out')
  })

  it('passes a normal stream through untouched', async () => {
    const seen = await drain(withReplyDeadline((s) => abortable(s, [{ afterMs: 1, text: 'x' }, { afterMs: 1, text: 'y' }])))
    expect(seen).toEqual(['x', 'y'])
  })
})

import { createNdjsonDecoder, decodeErrorBody } from '~/lib/tutor/ndjson'
import { HttpStatusError, NetworkError } from '~/lib/tutor/send-error'
import type { Json } from '~/lib/tutor/dart'

export interface NdjsonRequest {
  body: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  idleTimeoutMs?: number
}

export async function* streamNdjson(url: string, req: NdjsonRequest): AsyncGenerator<Json> {
  const abort = new AbortController()
  const onOuterAbort = () => abort.abort()
  req.signal?.addEventListener('abort', onOuterAbort)
  const idleMs = req.idleTimeoutMs ?? 60_000
  let idle: ReturnType<typeof setTimeout> | undefined
  const arm = () => {
    clearTimeout(idle)
    idle = setTimeout(() => abort.abort(), idleMs)
  }

  let response: Response
  try {
    arm()
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Accept': 'application/x-ndjson', 'Content-Type': 'application/json', ...req.headers },
      body: JSON.stringify(req.body),
      credentials: 'same-origin',
      signal: abort.signal
    })
  } catch (e) {
    clearTimeout(idle)
    req.signal?.removeEventListener('abort', onOuterAbort)
    if (req.signal?.aborted) throw e
    throw new NetworkError(e instanceof Error ? e.message : String(e))
  }

  if (!response.ok) {
    clearTimeout(idle)
    let data: unknown = null
    try {
      data = decodeErrorBody(await response.text())
    } catch {
      data = null
    }
    req.signal?.removeEventListener('abort', onOuterAbort)
    throw new HttpStatusError(response.status, data)
  }

  const body = response.body
  if (!body) {
    clearTimeout(idle)
    req.signal?.removeEventListener('abort', onOuterAbort)
    return
  }

  const reader = body.getReader()
  const decoder = createNdjsonDecoder()
  try {
    while (true) {
      arm()
      let result: ReadableStreamReadResult<Uint8Array>
      try {
        result = await reader.read()
      } catch (e) {
        if (req.signal?.aborted) throw e
        throw new NetworkError(e instanceof Error ? e.message : String(e))
      }
      if (result.done) break
      if (result.value) yield* decoder.push(result.value)
    }
    yield* decoder.end()
  } finally {
    clearTimeout(idle)
    req.signal?.removeEventListener('abort', onOuterAbort)
    abort.abort()
    await reader.cancel().catch(() => undefined)
  }
}

export function useNdjsonStream() {
  return { stream: streamNdjson }
}

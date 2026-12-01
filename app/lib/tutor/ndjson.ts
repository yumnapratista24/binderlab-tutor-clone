import { isMap, type Json } from './dart'

function tryDecode(line: string): Json | null {
  try {
    const obj: unknown = JSON.parse(line)
    return isMap(obj) ? obj : null
  } catch {
    return null
  }
}

export function createNdjsonDecoder() {
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  function drain(final: boolean): Json[] {
    const out: Json[] = []
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (line === '') continue
      const obj = tryDecode(line)
      if (obj) out.push(obj)
    }
    if (final) {
      const line = buffer.trim()
      buffer = ''
      if (line !== '') {
        const obj = tryDecode(line)
        if (obj) out.push(obj)
      }
    }
    return out
  }

  return {
    push(bytes: Uint8Array): Json[] {
      buffer += decoder.decode(bytes, { stream: true })
      return drain(false)
    },
    end(): Json[] {
      buffer += decoder.decode()
      return drain(true)
    }
  }
}

export function decodeErrorBody(text: string): unknown {
  if (text === '') return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

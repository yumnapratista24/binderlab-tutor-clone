import { describe, expect, it } from 'vitest'
import { createNdjsonDecoder, decodeErrorBody } from '~~/app/lib/tutor/ndjson'

const bytes = (s: string) => new TextEncoder().encode(s)

describe('ndjson decoder', () => {
  it('splits complete lines and skips blank and malformed ones', () => {
    const d = createNdjsonDecoder()
    expect(d.push(bytes('{"type":"heartbeat"}\n\nnot json\n[1,2]\n{"type":"text","text":"a"}\n'))).toEqual([
      { type: 'heartbeat' },
      { type: 'text', text: 'a' }
    ])
    expect(d.end()).toEqual([])
  })

  it('holds a line cut mid-way until its newline arrives', () => {
    const d = createNdjsonDecoder()
    expect(d.push(bytes('{"type":"te'))).toEqual([])
    expect(d.push(bytes('xt","text":"b"}\n{"type"'))).toEqual([{ type: 'text', text: 'b' }])
    expect(d.push(bytes(':"done"}'))).toEqual([])
    expect(d.end()).toEqual([{ type: 'done' }])
  })

  it('reassembles a multi-byte character split across chunks', () => {
    const all = bytes('{"type":"text","text":"é…"}\n')
    const d = createNdjsonDecoder()
    expect(d.push(all.slice(0, 25))).toEqual([])
    expect(d.push(all.slice(25))).toEqual([{ type: 'text', text: 'é…' }])
  })

  it('decodes an error body as JSON when possible, else text, empty as null', () => {
    expect(decodeErrorBody('{"message":"turn in-flight"}')).toEqual({ message: 'turn in-flight' })
    expect(decodeErrorBody('Bad Gateway')).toBe('Bad Gateway')
    expect(decodeErrorBody('')).toBeNull()
  })
})

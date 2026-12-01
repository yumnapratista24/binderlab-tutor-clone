import { describe, expect, it } from 'vitest'
import { splitThinking } from '~~/app/lib/tutor/thinking-split'

describe('splitThinking', () => {
  it('no think tag passes content through untouched', () => {
    const s = splitThinking('  plain answer ')
    expect(s.reasoning).toBe('')
    expect(s.answer).toBe('  plain answer ')
    expect(s.thinking).toBe(false)
  })

  it('closed think tag splits reasoning from the answer', () => {
    const s = splitThinking('<think> why </think>\n  Answer')
    expect(s.reasoning).toBe('why')
    expect(s.answer).toBe('Answer')
    expect(s.thinking).toBe(false)
  })

  it('text before the tag is kept ahead of the trailing answer', () => {
    const s = splitThinking('  Lead <think>r</think> tail')
    expect(s.reasoning).toBe('r')
    expect(s.answer).toBe('Lead  tail')
    expect(s.thinking).toBe(false)
  })

  it('unclosed think tag is still thinking', () => {
    const s = splitThinking('  Lead<think> partial ')
    expect(s.reasoning).toBe('partial')
    expect(s.answer).toBe('Lead')
    expect(s.thinking).toBe(true)
  })
})

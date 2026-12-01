import { describe, expect, it } from 'vitest'
import { applyStreamChunk, startChatTurn } from '~~/app/lib/tutor/chat-turn'
import { makeT } from './l10n'

const t = makeT('id')
const start = () => startChatTurn('c1', 'halo', new Date(1000), 'x')

describe('chat turn reducer', () => {
  it('starts with an optimistic user row and a pending assistant 1 ms later', () => {
    const turn = start()
    expect(turn.user).toMatchObject({ id: 'temp-user-x', role: 'USER', content: 'halo', status: 'COMPLETE' })
    expect(turn.assistant).toMatchObject({ id: 'temp-asst-x', role: 'ASSISTANT', content: '', status: 'PENDING' })
    expect(turn.assistant.createdAt.getTime() - turn.user.createdAt.getTime()).toBe(1)
  })

  it('meta adopts the server user and assistant ids and republishes', () => {
    const r = applyStreamChunk(start(), { type: 'meta', user_message_id: 'u9', assistant_message_id: 'a9' }, t)
    expect(r.turn.user).toMatchObject({ id: 'u9', content: 'halo', status: 'COMPLETE' })
    expect(r.turn.assistant).toMatchObject({ id: 'a9', status: 'PENDING' })
    expect(r.changed).toBe(true)
    const onlyAssistant = applyStreamChunk(start(), { type: 'meta', assistant_message_id: 'a9' }, t)
    expect(onlyAssistant.turn.user.id).toBe('temp-user-x')
    const empty = applyStreamChunk(start(), { type: 'meta' }, t)
    expect(empty.changed).toBe(false)
  })

  it('text chunks append; done completes', () => {
    let turn = start()
    turn = applyStreamChunk(turn, { type: 'text', text: 'Ha' }, t).turn
    turn = applyStreamChunk(turn, { type: 'text', text: 'lo' }, t).turn
    expect(turn.assistant.content).toBe('Halo')
    turn = applyStreamChunk(turn, { type: 'done', usage: { inputTokens: 1 } }, t).turn
    expect(turn.assistant.status).toBe('COMPLETE')
  })

  it('reasoning and citations accumulate; duplicate citation urls are ignored', () => {
    let turn = start()
    turn = applyStreamChunk(turn, { type: 'reasoning', text: 'a' }, t).turn
    turn = applyStreamChunk(turn, { type: 'reasoning', reasoning: 'b' }, t).turn
    expect(turn.assistant.reasoning).toBe('ab')
    turn = applyStreamChunk(turn, { type: 'citation', citation: { url: 'https://x.dev', title: 'X' } }, t).turn
    const dup = applyStreamChunk(turn, { type: 'citation', url: 'https://x.dev' }, t)
    expect(dup.changed).toBe(false)
    expect(dup.turn.assistant.citations).toEqual([{ url: 'https://x.dev', title: 'X' }])
  })

  it('error keeps streamed text, else uses the chunk message, else agentStreamFailed', () => {
    const withText = applyStreamChunk(applyStreamChunk(start(), { type: 'text', text: 'sebagian' }, t).turn, { type: 'error', message: 'x' }, t)
    expect(withText.turn.assistant).toMatchObject({ status: 'FAILED', content: 'sebagian' })
    expect(applyStreamChunk(start(), { type: 'error', message: 'Model sibuk.' }, t).turn.assistant.content).toBe('Agent gagal menjawab.')
    expect(applyStreamChunk(start(), { type: 'error', status: 503, message: 'Provider error' }, t).turn.assistant.content).toBe('Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.')
    expect(applyStreamChunk(start(), { type: 'error' }, t).turn.assistant.content).toBe('Agent gagal menjawab.')
  })

  it('heartbeat and unknown chunk types are ignored', () => {
    const turn = start()
    expect(applyStreamChunk(turn, { type: 'heartbeat' }, t)).toEqual({ turn, changed: false })
    expect(applyStreamChunk(turn, { type: 'space_consent_required' }, t)).toEqual({ turn, changed: false })
  })
})

import { describe, expect, it } from 'vitest'
import { agentMessage, copyMessage, type AgentMessage } from '~~/app/lib/tutor/agent-message'
import {
  adoptUserMessageId,
  hasPendingAssistant,
  mergeServerHistory,
  serverPageLooksStale,
  upsertAgentMessage,
  withStreamingTurn
} from '~~/app/lib/tutor/chat-updates'

const msg = (id: string, o: { role?: string, status?: string, content?: string, t?: number } = {}): AgentMessage =>
  agentMessage({
    id,
    conversationId: 'c1',
    role: o.role ?? 'ASSISTANT',
    content: o.content ?? '',
    status: o.status ?? 'COMPLETE',
    createdAt: new Date(o.t ?? 0)
  })

describe('upsertAgentMessage', () => {
  it('replaces by id in place — a PENDING row flips to COMPLETE', () => {
    const current = [msg('u1', { role: 'USER', t: 1 }), msg('a1', { status: 'PENDING', t: 2 })]
    const next = upsertAgentMessage(current, msg('a1', { status: 'COMPLETE', content: 'hello', t: 2 }))
    expect(next.length).toBe(2)
    expect(next[1]!.id).toBe('a1')
    expect(next[1]!.status).toBe('COMPLETE')
    expect(next[1]!.content).toBe('hello')
    expect(current[1]!.status).toBe('PENDING')
  })

  it('inserts a new message in createdAt order', () => {
    const current = [msg('m1', { t: 1 }), msg('m3', { t: 3 })]
    const next = upsertAgentMessage(current, msg('m2', { t: 2 }))
    expect(next.map(m => m.id)).toEqual(['m1', 'm2', 'm3'])
  })

  it('appends after equal timestamps (send order preserved)', () => {
    const current = [msg('u1', { role: 'USER', t: 5 })]
    const next = upsertAgentMessage(current, msg('a1', { t: 5 }))
    expect(next.map(m => m.id)).toEqual(['u1', 'a1'])
  })
})

describe('mergeServerHistory', () => {
  it('keeps paged-in history older than the server window', () => {
    const current = [
      msg('m1', { t: 1 }),
      msg('m2', { t: 2 }),
      msg('m3', { t: 3 }),
      msg('m4', { t: 4 }),
      msg('m5', { t: 5 }),
      msg('temp-u', { role: 'USER', t: 6 }),
      msg('temp-a', { status: 'PENDING', t: 7 })
    ]
    const server = [
      msg('m4', { t: 4 }),
      msg('m5', { t: 5 }),
      msg('u6', { role: 'USER', t: 6 }),
      msg('a7', { content: 'reply', t: 7 })
    ]
    const next = mergeServerHistory(current, server)
    expect(next.map(m => m.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'u6', 'a7'])
  })

  it('drops every optimistic row — the server page replaces them', () => {
    const current = [msg('temp-u', { role: 'USER', t: 1 }), msg('temp-a', { t: 2 })]
    const server = [msg('u1', { role: 'USER', t: 1 }), msg('a1', { t: 2 })]
    expect(mergeServerHistory(current, server).map(m => m.id)).toEqual(['u1', 'a1'])
  })

  it('an empty server page keeps the current list', () => {
    const current = [msg('m1', { t: 1 })]
    expect(mergeServerHistory(current, [])).toBe(current)
  })

  it('keeps an older row that shares the window start but was cut off', () => {
    const current = [msg('m0', { t: 4 }), msg('temp-u', { role: 'USER', t: 6 })]
    const server = [msg('m4', { t: 4 }), msg('u6', { role: 'USER', t: 6 })]
    expect(mergeServerHistory(current, server).map(m => m.id)).toEqual(['m0', 'm4', 'u6'])
  })
})

describe('serverPageLooksStale', () => {
  it('paged-in history does not count against the newest page', () => {
    const local = [
      msg('m1', { t: 1 }),
      msg('m2', { t: 2 }),
      msg('m3', { t: 3 }),
      msg('m4', { t: 4 }),
      msg('m5', { t: 5 }),
      msg('temp-u', { role: 'USER', t: 6 }),
      msg('temp-a', { t: 7 })
    ]
    const server = [
      msg('m4', { t: 4 }),
      msg('m5', { t: 5 }),
      msg('u6', { role: 'USER', t: 6 }),
      msg('a7', { t: 7 })
    ]
    expect(serverPageLooksStale(local, server)).toBe(false)
  })

  it('a replica that has not seen the turn yet is stale', () => {
    const local = [
      msg('m4', { t: 4 }),
      msg('temp-u', { role: 'USER', t: 6 }),
      msg('temp-a', { t: 7 })
    ]
    const server = [msg('m4', { t: 4 })]
    expect(serverPageLooksStale(local, server)).toBe(true)
  })

  it('an empty page is stale', () => {
    expect(serverPageLooksStale([msg('m1', { t: 1 })], [])).toBe(true)
  })
})

describe('adoptUserMessageId', () => {
  it('gives the newest optimistic USER bubble its server id', () => {
    const current = [
      msg('u-old', { role: 'USER', t: 1 }),
      msg('temp-user-1', { role: 'USER', t: 2 }),
      msg('temp-asst-1', { status: 'PENDING', t: 3 })
    ]
    const next = adoptUserMessageId(current, 'u-server')
    expect(next[1]!.id).toBe('u-server')
    expect(next[0]!.id).toBe('u-old')
  })

  it('no-op when the newest USER row is already server-backed', () => {
    const current = [msg('u-server', { role: 'USER', t: 1 })]
    expect(adoptUserMessageId(current, 'other')).toBe(current)
  })

  it('no-op when there is no USER row', () => {
    const current = [msg('a1', { t: 1 })]
    expect(adoptUserMessageId(current, 'u1')).toBe(current)
  })
})

describe('withStreamingTurn', () => {
  it('the first call appends the turn after what is on screen', () => {
    const older = msg('m1', { t: 1 })
    const turn = [
      msg('temp-user-1', { role: 'USER', t: 2 }),
      msg('temp-asst-1', { status: 'PENDING', t: 3 })
    ]
    const out = withStreamingTurn([older], [], turn)
    expect(out.map(m => m.id)).toEqual(['m1', 'temp-user-1', 'temp-asst-1'])
  })

  it('replaces the rows it laid down last time, in place, by their old ids', () => {
    const user = msg('temp-user-1', { role: 'USER', t: 2 })
    const first = [user, msg('temp-asst-1', { status: 'PENDING', t: 3 })]
    const onScreen = withStreamingTurn([msg('m1', { t: 1 })], [], first)

    const second = [
      msg('u-server', { role: 'USER', t: 2 }),
      msg('a-server', { status: 'PENDING', content: 'Hi', t: 3 })
    ]
    const out = withStreamingTurn(onScreen, first, second)
    expect(out.map(m => m.id)).toEqual(['m1', 'u-server', 'a-server'])
    expect(out[out.length - 1]!.content).toBe('Hi')
  })

  it('keeps a change made to an older row since the last call', () => {
    const turn = [msg('temp-asst-1', { status: 'PENDING', t: 3 })]
    const onScreen = withStreamingTurn([msg('m1', { t: 1 })], [], turn)
    const changed = [...onScreen]
    changed[0] = copyMessage(onScreen[0]!, { content: 'edited' })

    const out = withStreamingTurn(changed, turn, [msg('temp-asst-1', { status: 'PENDING', content: 'more', t: 3 })])
    expect(out[0]!.content).toBe('edited')
    expect(out[out.length - 1]!.content).toBe('more')
  })

  it('a row deleted since the last call stays deleted', () => {
    const turn = [msg('temp-asst-1', { status: 'PENDING', t: 3 })]
    const onScreen = withStreamingTurn([msg('m1', { t: 1 }), msg('m2', { t: 2 })], [], turn)
    const withoutM1 = onScreen.filter(m => m.id !== 'm1')

    const out = withStreamingTurn(withoutM1, turn, turn)
    expect(out.map(m => m.id)).toEqual(['m2', 'temp-asst-1'])
  })

  it('a turn row that is gone (reloaded list) is appended again', () => {
    const turn = [msg('temp-asst-1', { status: 'PENDING', t: 3 })]
    const out = withStreamingTurn([msg('m1', { t: 1 })], turn, turn)
    expect(out.map(m => m.id)).toEqual(['m1', 'temp-asst-1'])
  })

  it('a row that arrived meanwhile keeps its place before the turn', () => {
    const turn = [msg('temp-asst-1', { status: 'PENDING', t: 3 })]
    const onScreen = withStreamingTurn([msg('m1', { t: 1 })], [], turn)
    const arrived = [onScreen[0]!, msg('m9', { t: 2 }), onScreen[1]!]

    const out = withStreamingTurn(arrived, turn, turn)
    expect(out.map(m => m.id)).toEqual(['m1', 'm9', 'temp-asst-1'])
  })
})

describe('hasPendingAssistant', () => {
  it('true only for a PENDING ASSISTANT row', () => {
    expect(hasPendingAssistant([msg('a1', { status: 'PENDING' })])).toBe(true)
    expect(hasPendingAssistant([msg('a1')])).toBe(false)
    expect(hasPendingAssistant([msg('u1', { role: 'USER', status: 'PENDING' })])).toBe(false)
    expect(hasPendingAssistant([])).toBe(false)
  })
})

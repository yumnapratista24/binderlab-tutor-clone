import { describe, expect, it } from 'vitest'
import type { Agent } from '~~/app/lib/tutor/agent-message'
import { mergeTutorAgents, synthesizeTutorAgents, tutorClass } from '~~/app/lib/tutor/sessions'

const tc = (
  botId: string,
  classLabel: string,
  o: { botName?: string, botUsername?: string, botAvatar?: string | null } = {}
) =>
  tutorClass({
    botId,
    externalClassId: `ext-${classLabel}`,
    classLabel,
    botName: o.botName ?? '',
    botUsername: o.botUsername ?? '',
    botAvatar: o.botAvatar ?? null
  })

describe('synthesizeTutorAgents', () => {
  it('one agent per distinct bot, in first-seen order, with bot identity', () => {
    const agents = synthesizeTutorAgents([
      tc('bot-a', 'Matematika', { botName: 'MATHai', botUsername: 'mathai', botAvatar: 'a.png' }),
      tc('bot-a', 'Aljabar', { botName: 'MATHai' }),
      tc('bot-b', 'Fisika', { botName: 'PHYSai', botUsername: 'physai' })
    ])
    expect(agents).toHaveLength(2)
    expect(agents[0]!.id).toBe('bot-a')
    expect(agents[0]!.name).toBe('MATHai')
    expect(agents[0]!.username).toBe('mathai')
    expect(agents[0]!.avatar).toBe('a.png')
    expect(agents[0]!.isTutor).toBe(true)
    expect(agents[1]!.id).toBe('bot-b')
    expect(agents[1]!.name).toBe('PHYSai')
  })

  it('falls back to class label then a generic name when bot_name is absent', () => {
    const agents = synthesizeTutorAgents([
      tc('bot-a', 'Matematika Diskrit'),
      tc('bot-b', '')
    ])
    expect(agents[0]!.name).toBe('Matematika Diskrit')
    expect(agents[1]!.name).toBe('AI Tutor')
  })

  it('skips blank bot ids and normalises empty username/avatar to null', () => {
    const agents = synthesizeTutorAgents([
      tc('  ', 'Ignored'),
      tc('bot-a', 'Kelas', { botName: 'Tut', botUsername: '   ', botAvatar: '' })
    ])
    expect(agents).toHaveLength(1)
    expect(agents[0]!.username).toBeNull()
    expect(agents[0]!.avatar).toBeNull()
  })

  it('empty input → no agents', () => {
    expect(synthesizeTutorAgents([])).toEqual([])
  })
})

describe('mergeTutorAgents', () => {
  const owned = (id: string): Agent => ({ id, name: id, username: null, avatar: null, isTutor: false })

  it('appends synthesised tutors after owned, preserving owned order', () => {
    const merged = mergeTutorAgents(
      [owned('o1'), owned('o2')],
      [tc('bot-a', 'K', { botName: 'Tut' })]
    )
    expect(merged.map(a => a.id)).toEqual(['o1', 'o2', 'bot-a'])
    expect(merged[merged.length - 1]!.isTutor).toBe(true)
  })

  it('does NOT duplicate a bot already present in owned (dedup by id)', () => {
    const merged = mergeTutorAgents(
      [owned('bot-a')],
      [tc('bot-a', 'K', { botName: 'Tut' })]
    )
    expect(merged).toHaveLength(1)
    expect(merged[0]!.id).toBe('bot-a')
  })

  it('returns the owned list unchanged when there are no tutor classes', () => {
    const owns = [owned('o1')]
    expect(mergeTutorAgents(owns, [])).toBe(owns)
  })
})

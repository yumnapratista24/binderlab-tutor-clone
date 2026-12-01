import { describe, expect, it } from 'vitest'
import {
  agentConversation,
  agentConversationFromJson,
  groupAgentConversationsByClass
} from '~~/app/lib/tutor/sessions'

const convo = (id: string, o: { classId?: string | null, classLabel?: string | null, lastMessageAt?: Date | null } = {}) =>
  agentConversation({
    id,
    classId: o.classId ?? null,
    classLabel: o.classLabel ?? null,
    lastMessageAt: o.lastMessageAt ?? null
  })

const at = (day: number) => new Date(Date.UTC(2026, 8, day))

describe('groupAgentConversationsByClass', () => {
  it('groups rows under their class id and takes the header label', () => {
    const groups = groupAgentConversationsByClass([
      convo('a', { classId: 'c1', classLabel: 'Fisika 10A' }),
      convo('b', { classId: 'c1', classLabel: 'Fisika 10A' }),
      convo('c', { classId: 'c2', classLabel: 'Matematika 10B' })
    ])

    expect(groups).toHaveLength(2)
    expect(groups[0]!.classId).toBe('c1')
    expect(groups[0]!.classLabel).toBe('Fisika 10A')
    expect(groups[0]!.conversations.map(c => c.id)).toEqual(['a', 'b'])
    expect(groups[groups.length - 1]!.classId).toBe('c2')
    expect(groups[groups.length - 1]!.conversations).toHaveLength(1)
    expect(groups[groups.length - 1]!.conversations[0]!.id).toBe('c')
  })

  it('a row missing the label does not blank the header', () => {
    const groups = groupAgentConversationsByClass([
      convo('a', { classId: 'c1' }),
      convo('b', { classId: 'c1', classLabel: 'Fisika 10A' })
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]!.classLabel).toBe('Fisika 10A')
  })

  it('orders classes alphabetically by label, case-insensitively', () => {
    const groups = groupAgentConversationsByClass([
      convo('m', { classId: 'cm', classLabel: 'matematika' }),
      convo('f', { classId: 'cf', classLabel: 'Fisika' }),
      convo('b', { classId: 'cb', classLabel: 'Biologi' })
    ])

    expect(groups.map(g => g.classLabel)).toEqual(['Biologi', 'Fisika', 'matematika'])
  })

  it('label-less classes sort after labelled ones, ties broken by id', () => {
    const groups = groupAgentConversationsByClass([
      convo('z', { classId: 'zz' }),
      convo('b', { classId: 'c2', classLabel: 'Sama' }),
      convo('a', { classId: 'c1', classLabel: 'Sama' })
    ])

    expect(groups.map(g => g.classId)).toEqual(['c1', 'c2', 'zz'])
    expect(groups[groups.length - 1]!.classLabel).toBeNull()
  })

  it('free chats (no class id) go to a trailing "Other" group', () => {
    const groups = groupAgentConversationsByClass([
      convo('free1'),
      convo('a', { classId: 'c1', classLabel: 'Fisika 10A' })
    ])

    expect(groups).toHaveLength(2)
    const last = groups[groups.length - 1]!
    expect(last.classId).toBeNull()
    expect(last.classLabel).toBeNull()
    expect(last.conversations.map(c => c.id)).toEqual(['free1'])
  })

  it('blank class ids collapse into "Other"', () => {
    const groups = groupAgentConversationsByClass([
      convo('a', { classId: '' }),
      convo('b', { classId: '   ' }),
      convo('c', { classId: null })
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]!.classId).toBeNull()
    expect(groups[0]!.conversations).toHaveLength(3)
  })

  it('within a group, newest lastMessageAt first, undated last', () => {
    const groups = groupAgentConversationsByClass([
      convo('old', { classId: 'c1', classLabel: 'Fisika', lastMessageAt: at(1) }),
      convo('undated', { classId: 'c1', classLabel: 'Fisika' }),
      convo('new', { classId: 'c1', classLabel: 'Fisika', lastMessageAt: at(9) }),
      convo('mid', { classId: 'c1', classLabel: 'Fisika', lastMessageAt: at(5) })
    ])

    expect(groups).toHaveLength(1)
    expect(groups[0]!.conversations.map(c => c.id)).toEqual(['new', 'mid', 'old', 'undated'])
  })

  it('equal timestamps keep the caller order (a refetch never shuffles)', () => {
    const groups = groupAgentConversationsByClass([
      convo('first', { classId: 'c1', classLabel: 'Fisika', lastMessageAt: at(3) }),
      convo('second', { classId: 'c1', classLabel: 'Fisika', lastMessageAt: at(3) })
    ])

    expect(groups[0]!.conversations.map(c => c.id)).toEqual(['first', 'second'])
  })

  it('never returns an empty group and handles an empty list', () => {
    expect(groupAgentConversationsByClass([])).toEqual([])

    const groups = groupAgentConversationsByClass([convo('only', { classId: 'c1', classLabel: 'Fisika' })])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.conversations.length).toBeGreaterThan(0)
  })
})

describe('AgentConversation class fields', () => {
  it('parses class_id / class_label / is_tutor (snake_case wire)', () => {
    const c = agentConversationFromJson({
      id: 'c1',
      title: 'Fisika 10A',
      class_id: 'ext-123',
      class_label: 'Fisika 10A',
      is_tutor: true,
      last_message_at: '2026-09-20T10:00:00Z'
    })

    expect(c.classId).toBe('ext-123')
    expect(c.classLabel).toBe('Fisika 10A')
    expect(c.isTutor).toBe(true)
    expect(c.lastMessageAt).toEqual(new Date(Date.UTC(2026, 8, 20, 10)))
  })

  it('tolerates camelCase and a pre-class server (null/false)', () => {
    const camel = agentConversationFromJson({
      id: 'c2',
      classId: 'ext-9',
      classLabel: 'Biologi',
      isTutor: true
    })
    expect(camel.classId).toBe('ext-9')
    expect(camel.classLabel).toBe('Biologi')
    expect(camel.isTutor).toBe(true)

    const old = agentConversationFromJson({ id: 'c3', title: 'Free chat' })
    expect(old.classId).toBeNull()
    expect(old.classLabel).toBeNull()
    expect(old.isTutor).toBe(false)
  })
})

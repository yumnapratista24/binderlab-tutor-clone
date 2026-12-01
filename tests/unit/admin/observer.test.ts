import { describe, expect, it } from 'vitest'
import {
  assessmentRailItemFromJson,
  mergeObserverRails,
  observedClassFromJson,
  observedStudentFromJson,
  observerRailEntryLabel,
  sortObservedStudents,
  synthesizeObservedTutorAgents,
  withObserverClassHints
} from '~~/app/lib/admin/observer'

const student = (name: string, unread: number, status: string) =>
  observedStudentFromJson({ student_id: name, conversation_id: `c-${name}`, student_name: name, tutor_status: status, unread })

describe('student sort', () => {
  const list = [student('Budi', 0, 'completed'), student('Ani', 2, 'active'), student('', 5, 'not_started'), student('Cici', 2, 'abandoned')]

  it('keeps server order by default', () => {
    expect(sortObservedStudents(list, 'serverOrder').map(s => s.studentId)).toEqual(['Budi', 'Ani', '', 'Cici'])
  })

  it('unread first is stable and puts the highest unread on top', () => {
    expect(sortObservedStudents(list, 'unreadFirst').map(s => s.studentId)).toEqual(['', 'Ani', 'Cici', 'Budi'])
  })

  it('name A-Z puts unnamed students last', () => {
    expect(sortObservedStudents(list, 'nameAz').map(s => s.studentId)).toEqual(['Ani', 'Budi', 'Cici', ''])
  })

  it('status ranks in progress, not started, completed, abandoned', () => {
    expect(sortObservedStudents(list, 'status').map(s => s.studentId)).toEqual(['Ani', '', 'Budi', 'Cici'])
  })

  it('does not mutate the input', () => {
    const copy = [...list]
    sortObservedStudents(list, 'nameAz')
    expect(list).toEqual(copy)
  })
})

describe('observer agents and rail', () => {
  const cls = (id: string, over: Record<string, unknown> = {}) =>
    observedClassFromJson({ class_tutor_id: id, class_label: `Kelas ${id}`, bot_id: 'bot', bot_name: 'Tutor', class_status: 'active', unread: 1, ...over })

  it('groups classes by bot and moves archived agents last', () => {
    const agents = synthesizeObservedTutorAgents([
      cls('1'),
      cls('2', { bot_id: 'old', class_status: 'archived' }),
      cls('3'),
      cls('3')
    ])
    expect(agents.map(a => [a.botId, a.classes.length])).toEqual([['bot', 2], ['old', 1]])
  })

  it('merges rails newest first and hints classes when labels collide', () => {
    const a = cls('1', { course_name: 'Kalkulus' })
    const b = cls('2', { course_name: 'Aljabar' })
    const item = (key: string, at: string | null) => assessmentRailItemFromJson({ group_key: key, label: 'UTS', published_at: at })
    const merged = mergeObserverRails([
      { observedClass: a, items: [item('a1', '2026-01-01T00:00:00Z')] },
      { observedClass: b, items: [item('b1', '2026-02-01T00:00:00Z'), item('b2', null)] }
    ])
    expect(merged.map(e => e.item.groupKey)).toEqual(['b1', 'a1', 'b2'])
    const hinted = withObserverClassHints(merged, i => i.label ?? '')
    expect(hinted.map(e => observerRailEntryLabel(e, i => i.label ?? ''))).toEqual(['UTS · Aljabar', 'UTS · Kalkulus', 'UTS · Aljabar'])
  })
})

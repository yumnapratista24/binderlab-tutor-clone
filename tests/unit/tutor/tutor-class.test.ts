import { describe, expect, it } from 'vitest'
import { tutorClassFromJson } from '~~/app/lib/tutor/sessions'

describe('TutorClass.fromJson', () => {
  it('parses snake_case rows from GET /api/v3/tutors', () => {
    const c = tutorClassFromJson({
      bot_id: 'bot-1',
      external_class_id: 'class-9',
      class_label: 'Biology 101'
    })
    expect(c.botId).toBe('bot-1')
    expect(c.externalClassId).toBe('class-9')
    expect(c.classLabel).toBe('Biology 101')
  })

  it('accepts camelCase and tolerates missing fields', () => {
    const c = tutorClassFromJson({ botId: 'bot-2', classLabel: 'Math' })
    expect(c.botId).toBe('bot-2')
    expect(c.externalClassId).toBe('')
    expect(c.classLabel).toBe('Math')
  })
})

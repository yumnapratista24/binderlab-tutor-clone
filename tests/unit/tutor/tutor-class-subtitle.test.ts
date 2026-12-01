import { describe, expect, it } from 'vitest'
import { formatTutorClassSubtitle, tutorClass, tutorClassLabelsByBot, tutorSubtitleFor } from '~~/app/lib/tutor/sessions'

const c = (botId: string, label: string) => tutorClass({ botId, externalClassId: 'x', classLabel: label })

describe('tutorClassLabelsByBot', () => {
  it('groups rows by bot, dedupes labels, drops blanks/blank bots', () => {
    const map = tutorClassLabelsByBot([
      c('bot-1', 'Discrete Math'),
      c('bot-1', 'Linear Algebra'),
      c('bot-1', 'Discrete Math'),
      c('bot-2', 'Statistics'),
      c('', 'Orphan'),
      c('bot-1', '   ')
    ])
    expect(map.get('bot-1')).toEqual(['Discrete Math', 'Linear Algebra'])
    expect(map.get('bot-2')).toEqual(['Statistics'])
    expect(map.has('')).toBe(false)
  })
})

describe('formatTutorClassSubtitle', () => {
  it('joins with comma when within maxShown', () => {
    expect(formatTutorClassSubtitle(['A', 'B'])).toBe('A, B')
  })

  it('truncates with trailing ellipsis when over maxShown', () => {
    expect(formatTutorClassSubtitle(['Discrete Math', 'Linear Algebra', 'Statistics', 'Calculus'], 3))
      .toBe('Discrete Math, Linear Algebra, Statistics…')
  })

  it('null when empty', () => {
    expect(formatTutorClassSubtitle([])).toBeNull()
    expect(formatTutorClassSubtitle(['  '])).toBeNull()
  })
})

describe('tutorSubtitleFor', () => {
  it('resolves a bot subtitle from the class list', () => {
    const classes = [c('bot-1', 'Discrete Math'), c('bot-1', 'Algebra')]
    expect(tutorSubtitleFor('bot-1', classes)).toBe('Discrete Math, Algebra')
    expect(tutorSubtitleFor('bot-unknown', classes)).toBeNull()
  })
})

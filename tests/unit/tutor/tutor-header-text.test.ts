import { describe, expect, it } from 'vitest'
import { tutorHeaderPrimaryLine } from '~~/app/lib/tutor/header-text'
import { makeT } from './l10n'

const t = makeT('en')

const line = (a: { courseName?: string | null, teacherName?: string | null, classLabel?: string | null }) =>
  tutorHeaderPrimaryLine(
    { courseName: a.courseName ?? null, teacherName: a.teacherName ?? null, classLabel: a.classLabel ?? null },
    'Agent',
    t
  )

describe('tutorHeaderPrimaryLine', () => {
  it('course and teacher', () => {
    expect(line({ courseName: ' Math ', teacherName: ' Prof X ' }))
      .toBe(`Math · ${t('student.tutorHeaderAssisting', { teacher: 'Prof X' })}`)
  })

  it('teacher only', () => {
    expect(line({ teacherName: 'Prof X' })).toBe(t('student.tutorHeaderAssisting', { teacher: 'Prof X' }))
  })

  it('course only', () => {
    expect(line({ courseName: 'Math' })).toBe('Math')
  })

  it('class label when course and teacher are blank', () => {
    expect(line({ courseName: ' ', teacherName: '', classLabel: ' Class A ' })).toBe('Class A')
  })

  it('fallback when nothing is present', () => {
    expect(line({ classLabel: '  ' })).toBe('Agent')
  })
})

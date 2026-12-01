import type { Translate } from './dart'
import type { TutorReportAssessment } from './report-card'

export function tutorHeaderPrimaryLine(
  a: Pick<TutorReportAssessment, 'courseName' | 'teacherName' | 'classLabel'>,
  fallback: string,
  t: Translate
): string {
  const course = a.courseName?.trim()
  const teacher = a.teacherName?.trim()
  const hasCourse = course !== undefined && course !== ''
  const hasTeacher = teacher !== undefined && teacher !== ''
  if (hasCourse && hasTeacher) return `${course} · ${t('student.tutorHeaderAssisting', { teacher })}`
  if (hasTeacher) return t('student.tutorHeaderAssisting', { teacher })
  if (hasCourse) return course
  const classLabel = a.classLabel?.trim()
  return classLabel ? classLabel : fallback
}
